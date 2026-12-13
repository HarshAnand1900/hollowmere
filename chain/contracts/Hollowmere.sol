// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, euint16, externalEbool, externalEuint8} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/// @title Hollowmere: a social-deduction game whose secrets live encrypted on chain.
/// @notice Every role, slate, night blade, vigil, botch, candle and red letter is an FHE ciphertext.
///         Each seat (human or AI bot, the contract can't tell) can decrypt only what a player in that seat may know.
///         The contract computes outcomes on ciphertexts and publishes only the result, proven by the KMS.
/// @dev Day: every living seat sends ONE submitDay (botch, candles, slate, letter answer). Night: ONE submitNight
///      (blade, vigil, letter). Keepers send dummies, so "who sent what" leaks nothing about roles.
contract Hollowmere is ZamaEthereumConfig {
    uint8 public constant MAX_SEATS = 12;
    uint8 public constant NONE = 255;

    enum Phase { None, Day, Night, Over }
    enum Winner { None, Keepers, Hollow }

    struct Game {
        uint8 n; // seats
        uint8 k; // Hollow dealt
        uint8 day;
        Phase phase;
        Winner winner;
        uint16 alive; // bitmask, public: deaths and banishments are announced anyway
        uint16 sent; // who has submitted this phase (everyone sends, so this leaks nothing)
        uint8 candleNeed; // candles on the altar before the blade can fall
        uint8 candleCap; // most candles one seat can claim in a day
        uint32 phaseSecs;
        uint64 deadline; // after it, anyone may close the phase without the stragglers
        bool awaiting; // results marked for public decryption, waiting for resolve*
        bool letterOpen; // a Hollow was banished: the red letter may go out tonight (once a game)
        bool letterUsed;
        bool answerDue; // the lettered Keeper answers during the next day
        address[MAX_SEATS] seat;
        ebool[MAX_SEATS] hollow; // the deal
        euint16[MAX_SEATS] mates; // a Hollow's partner bitmask; a Keeper's is 0 (so the handle itself says nothing)
        ebool[MAX_SEATS] lettered; // you received the red letter
        ebool[MAX_SEATS] join; // your answer to it
        euint8[MAX_SEATS] tally; // slate votes per seat
        euint8[MAX_SEATS] chalk; // altar chalk (blade votes) per seat
        ebool[MAX_SEATS] guarded; // someone kept vigil over this seat
        euint8 blanks;
        euint8 botches;
        euint8 altar;
        euint8[MAX_SEATS] relic; // the relic each seat holds (0 none), readable by that seat only
        euint8[MAX_SEATS] found; // what your latest search turned up, so you decrypt just that draw
        uint8[MAX_SEATS] searches; // searches today (public: everyone searches, Hollow too)
        bytes32[] pending; // handles awaiting public decryption, in order
    }

    uint8 public constant SEARCHES_PER_DAY = 3;
    uint8 public constant WARD = 1; // relic kinds: 1 Ward (stops one blade, on chain), 2 Vote Seal, 3 Lantern, 4 Silver
    /// @notice Public odds: a room task scored s (0 failed .. 3 perfect) finds a relic with chance RELIC_ODDS[s]/256.
    ///         Each kind is equally likely. Anyone can check these; only the finder learns the result.
    function relicOdds(uint8 score) public pure returns (uint8) { return [0, 32, 80, 128][score > 3 ? 3 : score]; }

    uint256 public games;
    mapping(uint256 => Game) private g;
    mapping(uint256 => mapping(address => uint8)) private seatPlus1;
    /// @notice A seat may let one operator send its moves (the bot runner plays bot seats). Set only by the seat itself.
    mapping(uint256 => mapping(uint8 => address)) public operatorOf;

    event GameCreated(uint256 indexed id, address[] seats, uint8 hollowCount);
    event PhaseOpened(uint256 indexed id, Phase phase, uint8 day, uint64 deadline);
    event Submitted(uint256 indexed id, uint8 seat, Phase phase);
    event AwaitingDecryption(uint256 indexed id, Phase phase, bytes32[] handles);
    event SlateResolved(uint256 indexed id, uint8 day, uint8 banished, bool wasHollow, uint8 botches);
    event NightResolved(uint256 indexed id, uint8 day, uint8 victim, bool vigilHeld);
    event RelicDrawn(uint256 indexed id, uint8 indexed seat, uint8 day, uint8 score);
    event GameOver(uint256 indexed id, Winner winner);
    event OperatorSet(uint256 indexed id, uint8 seat, address operator);

    error BadSetup();
    error NotSeated();
    error WrongPhase();
    error AlreadySent();
    error Dead();
    error NotReady();
    error NothingPending();
    error NoSearchesLeft();

    // ------------------------------------------------------------------ setup

    /// @notice Seats a game and deals the roles in one transaction. Nobody, the creator included, learns any role.
    /// @param seats one address per seat (humans' wallets and bots' own wallets alike)
    function createGame(address[] calldata seats, uint8 hollowCount, uint8 candleNeed, uint8 candleCap, uint32 phaseSecs)
        external
        returns (uint256 id)
    {
        uint8 n = uint8(seats.length);
        if (n < 4 || n > MAX_SEATS || hollowCount == 0 || hollowCount * 2 >= n) revert BadSetup();
        id = ++games;
        Game storage G = g[id];
        G.n = n;
        G.k = hollowCount;
        G.candleNeed = candleNeed;
        G.candleCap = candleCap;
        G.phaseSecs = phaseSecs;
        G.alive = uint16((1 << n) - 1);
        for (uint8 i = 0; i < n; i++) {
            if (seatPlus1[id][seats[i]] != 0 || seats[i] == address(0)) revert BadSetup();
            seatPlus1[id][seats[i]] = i + 1;
            G.seat[i] = seats[i];
        }
        _deal(G, n, hollowCount);
        emit GameCreated(id, seats, hollowCount);
        _openDay(id, G);
    }

    /// @dev k rounds; each picks a uniformly random seat among those not yet Hollow, by its encrypted rank.
    ///      Ranks are computed under encryption, so even the pick order never shows.
    function _deal(Game storage G, uint8 n, uint8 k) private {
        for (uint8 i = 0; i < n; i++) G.hollow[i] = FHE.asEbool(false);
        for (uint8 r = 0; r < k; r++) {
            // 16 random bits mod (n - r): bias under 1 in 5,000 for 12 seats
            euint16 pick = FHE.rem(FHE.randEuint16(), uint16(n - r));
            euint16 before = FHE.asEuint16(0); // Hollow seats so far, below seat i
            for (uint8 i = 0; i < n; i++) {
                ebool hit = FHE.and(FHE.not(G.hollow[i]), FHE.eq(pick, FHE.sub(uint16(i), before)));
                before = FHE.add(before, FHE.asEuint16(G.hollow[i]));
                G.hollow[i] = FHE.or(G.hollow[i], hit);
            }
        }
        _grantRoles(G, n);
    }

    /// @dev Each seat may decrypt its own role and its "mates" mask: the Hollow see their partners, Keepers see 0.
    function _grantRoles(Game storage G, uint8 n) private {
        euint16 mask = FHE.asEuint16(0);
        for (uint8 i = 0; i < n; i++) mask = FHE.or(mask, FHE.select(G.hollow[i], FHE.asEuint16(uint16(1) << i), FHE.asEuint16(0)));
        for (uint8 i = 0; i < n; i++) {
            G.mates[i] = FHE.select(G.hollow[i], mask, FHE.asEuint16(0));
            FHE.allowThis(G.hollow[i]);
            FHE.allow(G.hollow[i], G.seat[i]);
            FHE.allowThis(G.mates[i]);
            FHE.allow(G.mates[i], G.seat[i]);
        }
    }

    // ------------------------------------------------------------------ day

    function _openDay(uint256 id, Game storage G) private {
        G.day++;
        G.phase = Phase.Day;
        G.sent = 0;
        G.blanks = FHE.asEuint8(0);
        G.botches = FHE.asEuint8(0);
        G.altar = FHE.asEuint8(0); // candles burn down each night
        for (uint8 i = 0; i < G.n; i++) G.searches[i] = 0;
        for (uint8 i = 0; i < G.n; i++) {
            G.tally[i] = FHE.asEuint8(0);
            FHE.allowThis(G.tally[i]);
        }
        FHE.allowThis(G.blanks);
        FHE.allowThis(G.botches);
        FHE.allowThis(G.altar);
        G.deadline = uint64(block.timestamp) + G.phaseSecs;
        emit PhaseOpened(id, Phase.Day, G.day, G.deadline);
    }

    /// @notice Your whole day in one encrypted transaction.
    /// @param botch you botched your task (counts only if you are Hollow)
    /// @param candles ritual candles you carried to the altar (counts only if you are Hollow, capped)
    /// @param slate the seat you chalk at the Round Table (NONE = blank)
    /// @param joinHollow your answer to a red letter (counts only if you received one)
    function submitDay(
        uint256 id,
        externalEbool botch,
        externalEuint8 candles,
        externalEuint8 slate,
        externalEbool joinHollow,
        bytes calldata proof
    ) external {
        Game storage G = g[id];
        _day(id, G, _seatFor(id, G, Phase.Day), botch, candles, slate, joinHollow, proof);
    }

    /// @notice An operator sends one seat's day. The bot runner encrypts every bot's move in ONE input (one proof)
    ///         and sends them seat by seat with it: proving is the slow part, the per-seat FHE work stays per transaction.
    function submitDayFor(
        uint256 id,
        uint8 seat,
        externalEbool botch,
        externalEuint8 candles,
        externalEuint8 slate,
        externalEbool joinHollow,
        bytes calldata proof
    ) external {
        Game storage G = g[id];
        _day(id, G, _seatAt(id, G, Phase.Day, seat), botch, candles, slate, joinHollow, proof);
    }

    function _day(
        uint256 id,
        Game storage G,
        uint8 me,
        externalEbool botch,
        externalEuint8 candles,
        externalEuint8 slate,
        externalEbool joinHollow,
        bytes calldata proof
    ) private {
        ebool h = G.hollow[me];

        G.botches = FHE.add(G.botches, FHE.asEuint8(FHE.and(h, FHE.fromExternal(botch, proof))));
        G.altar = FHE.add(G.altar, FHE.select(h, FHE.min(FHE.fromExternal(candles, proof), G.candleCap), FHE.asEuint8(0)));
        FHE.allowThis(G.botches);
        FHE.allowThis(G.altar);

        euint8 v = FHE.fromExternal(slate, proof);
        euint8 named = FHE.asEuint8(0);
        for (uint8 t = 0; t < G.n; t++) {
            if (G.alive & (uint16(1) << t) == 0) continue;
            euint8 hit = FHE.asEuint8(FHE.eq(v, t));
            G.tally[t] = FHE.add(G.tally[t], hit);
            FHE.allowThis(G.tally[t]);
            named = FHE.or(named, hit);
        }
        G.blanks = FHE.add(G.blanks, FHE.xor(named, 1));
        FHE.allowThis(G.blanks);

        if (G.answerDue) {
            G.join[me] = FHE.and(FHE.fromExternal(joinHollow, proof), G.lettered[me]);
            FHE.allowThis(G.join[me]);
        }
        _sent(id, G, me);
    }

    /// @notice A finished room task rolls for a relic with on-chain encrypted randomness, at the public odds for
    ///         its score. The result is encrypted and only you can read it. A Hollow's search always finds nothing,
    ///         under encryption, so a Hollow can search (and fake tasks) and nobody can tell.
    /// @param score the room game's score, 0..3 (client-reported, capped here; a higher claim gains nothing past 3)
    function searchRoom(uint256 id, uint8 score) external {
        Game storage G = g[id];
        if (G.phase != Phase.Day || G.awaiting) revert WrongPhase();
        uint8 s = seatPlus1[id][msg.sender];
        if (s == 0) revert NotSeated();
        uint8 me = s - 1;
        if (G.alive & (uint16(1) << me) == 0) revert Dead();
        if (G.searches[me] >= SEARCHES_PER_DAY) revert NoSearchesLeft();
        G.searches[me]++;
        if (score > 3) score = 3;
        ebool hit = FHE.and(FHE.lt(FHE.randEuint8(), relicOdds(score)), FHE.not(G.hollow[me]));
        euint8 kind = FHE.add(FHE.randEuint8(4), 1); // bound is a power of 2, as the FHE RNG requires: uniform 1..4
        euint8 f = FHE.select(hit, kind, FHE.asEuint8(0));
        G.found[me] = f;
        G.relic[me] = FHE.select(hit, kind, G.relic[me]); // a new find replaces the one in your pocket
        FHE.allowThis(G.found[me]);
        FHE.allow(G.found[me], msg.sender);
        FHE.allowThis(G.relic[me]);
        FHE.allow(G.relic[me], msg.sender);
        emit RelicDrawn(id, me, G.day, score);
    }

    /// @notice Close the slates. Anyone may call once every living seat has sent, or after the deadline.
    ///         Computes, still encrypted: the banished seat (or none on a tie / blank majority), their role,
    ///         the day's botch count and whether the game is over. Only those four are made publicly decryptable.
    function closeDay(uint256 id) external {
        Game storage G = g[id];
        _canClose(G, Phase.Day);
        if (G.answerDue) _recruit(G);

        (euint8 top, euint8 best, ebool tie) = _argmax(G, G.tally);
        tie = FHE.or(tie, FHE.or(FHE.eq(best, 0), FHE.gt(G.blanks, best))); // more blanks than any name: nobody leaves
        euint8 out = FHE.select(tie, FHE.asEuint8(NONE), top);
        ebool role = _roleAt(G, out);
        euint8 status = _status(G, out);
        _publish(id, G, out, role, G.botches, status);
    }

    /// @notice Apply the decrypted slate result. Anyone may call with the KMS proof; it is checked on chain.
    function resolveDay(uint256 id, bytes calldata cleartexts, bytes calldata proof) external {
        Game storage G = g[id];
        if (!G.awaiting || G.phase != Phase.Day) revert NothingPending();
        FHE.checkSignatures(G.pending, cleartexts, proof);
        (uint8 out, bool wasHollow, uint8 botches, uint8 status) = abi.decode(cleartexts, (uint8, bool, uint8, uint8));
        G.awaiting = false;
        if (out != NONE) G.alive &= ~(uint16(1) << out);
        if (wasHollow && !G.letterUsed) G.letterOpen = true;
        emit SlateResolved(id, G.day, out, wasHollow, botches);
        if (!_ended(id, G, status)) _openNight(id, G);
    }

    // ------------------------------------------------------------------ night

    function _openNight(uint256 id, Game storage G) private {
        G.phase = Phase.Night;
        G.sent = 0;
        for (uint8 i = 0; i < G.n; i++) {
            G.chalk[i] = FHE.asEuint8(0);
            G.guarded[i] = FHE.asEbool(false);
            FHE.allowThis(G.chalk[i]);
            FHE.allowThis(G.guarded[i]);
            if (G.letterOpen) {
                G.lettered[i] = FHE.asEbool(false);
                FHE.allowThis(G.lettered[i]);
            }
        }
        G.deadline = uint64(block.timestamp) + G.phaseSecs;
        emit PhaseOpened(id, Phase.Night, G.day, G.deadline);
    }

    /// @notice Your whole night in one encrypted transaction. Every living seat sends all three.
    /// @param blade the seat you chalk on the altar (counts only if you are Hollow; a partner is refused)
    /// @param vigil the seat you sit up guarding (counts only if you are a Keeper)
    /// @param letter whom you send the red letter (counts only if you are Hollow and the letter is open)
    function submitNight(uint256 id, externalEuint8 blade, externalEuint8 vigil, externalEuint8 letter, bytes calldata proof)
        external
    {
        Game storage G = g[id];
        _night(id, G, _seatFor(id, G, Phase.Night), blade, vigil, letter, proof);
    }

    /// @notice An operator sends one seat's night (see submitDayFor).
    function submitNightFor(
        uint256 id,
        uint8 seat,
        externalEuint8 blade,
        externalEuint8 vigil,
        externalEuint8 letter,
        bytes calldata proof
    ) external {
        Game storage G = g[id];
        _night(id, G, _seatAt(id, G, Phase.Night, seat), blade, vigil, letter, proof);
    }

    function _night(
        uint256 id,
        Game storage G,
        uint8 me,
        externalEuint8 blade,
        externalEuint8 vigil,
        externalEuint8 letter,
        bytes calldata proof
    ) private {
        ebool h = G.hollow[me];
        ebool keeper = FHE.not(h);
        euint8 b = FHE.fromExternal(blade, proof);
        euint8 v = FHE.fromExternal(vigil, proof);
        euint8 l = FHE.fromExternal(letter, proof);
        for (uint8 t = 0; t < G.n; t++) {
            if (G.alive & (uint16(1) << t) == 0) continue;
            ebool notMate = FHE.not(G.hollow[t]); // the ritual refuses its own
            G.chalk[t] = FHE.add(G.chalk[t], FHE.asEuint8(FHE.and(FHE.and(h, notMate), FHE.eq(b, t))));
            FHE.allowThis(G.chalk[t]);
            G.guarded[t] = FHE.or(G.guarded[t], FHE.and(keeper, FHE.eq(v, t)));
            FHE.allowThis(G.guarded[t]);
            if (G.letterOpen) {
                G.lettered[t] = FHE.or(G.lettered[t], FHE.and(FHE.and(h, notMate), FHE.eq(l, t)));
                FHE.allowThis(G.lettered[t]);
            }
        }
        _sent(id, G, me);
    }

    /// @notice Close the night. The blade falls on the most-chalked seat only if the altar has enough candles
    ///         and no Keeper kept vigil there. Only the victim (or none), the vigil bit and the game status are published.
    function closeNight(uint256 id) external {
        Game storage G = g[id];
        _canClose(G, Phase.Night);
        (euint8 top, euint8 best, ) = _argmax(G, G.chalk);
        ebool ready = FHE.and(FHE.gt(best, 0), FHE.ge(G.altar, G.candleNeed));
        ebool held = FHE.asEbool(false);
        for (uint8 i = 0; i < G.n; i++) {
            if (G.alive & (uint16(1) << i) == 0) continue;
            ebool here = FHE.eq(top, i);
            ebool ward = FHE.and(FHE.and(here, ready), FHE.eq(G.relic[i], WARD)); // a Ward in the victim's pocket
            held = FHE.or(held, FHE.or(FHE.and(here, G.guarded[i]), ward));
            G.relic[i] = FHE.select(ward, FHE.asEuint8(0), G.relic[i]); // it shatters, used up (the holder sees it gone)
            FHE.allowThis(G.relic[i]);
            FHE.allow(G.relic[i], G.seat[i]);
        }
        ebool falls = FHE.and(ready, FHE.not(held));
        euint8 victim = FHE.select(falls, top, FHE.asEuint8(NONE));
        held = FHE.and(ready, held); // a vigil only "held" if a blade was coming
        euint8 status = _status(G, victim);
        if (G.letterOpen) { // the letter reaches its reader; only they can open it
            for (uint8 i = 0; i < G.n; i++) FHE.allow(G.lettered[i], G.seat[i]);
            G.letterOpen = false;
            G.letterUsed = true;
            G.answerDue = true;
        }
        _publish(id, G, victim, held, FHE.asEuint8(0), status);
    }

    function resolveNight(uint256 id, bytes calldata cleartexts, bytes calldata proof) external {
        Game storage G = g[id];
        if (!G.awaiting || G.phase != Phase.Night) revert NothingPending();
        FHE.checkSignatures(G.pending, cleartexts, proof);
        (uint8 victim, bool held, , uint8 status) = abi.decode(cleartexts, (uint8, bool, uint8, uint8));
        G.awaiting = false;
        if (victim != NONE) G.alive &= ~(uint16(1) << victim);
        emit NightResolved(id, G.day, victim, held);
        if (!_ended(id, G, status)) _openDay(id, G);
    }

    // ------------------------------------------------------------------ shared rules

    /// @dev A Keeper who received the letter and said yes turns Hollow. Re-deals the partner masks, so the new
    ///      Hollow learns their partners and the old ones learn the newcomer, and nobody else learns anything.
    function _recruit(Game storage G) private {
        for (uint8 i = 0; i < G.n; i++) if (G.alive & (uint16(1) << i) != 0) G.hollow[i] = FHE.or(G.hollow[i], G.join[i]);
        G.answerDue = false;
        _grantRoles(G, G.n);
    }

    /// @dev Most-chalked living seat, its count, and whether another living seat ties it.
    function _argmax(Game storage G, euint8[MAX_SEATS] storage counts) private returns (euint8 top, euint8 best, ebool tie) {
        bool first = true;
        for (uint8 i = 0; i < G.n; i++) {
            if (G.alive & (uint16(1) << i) == 0) continue;
            if (first) {
                top = FHE.asEuint8(i);
                best = counts[i];
                tie = FHE.asEbool(false);
                first = false;
                continue;
            }
            ebool more = FHE.gt(counts[i], best);
            tie = FHE.select(more, FHE.asEbool(false), FHE.or(tie, FHE.eq(counts[i], best)));
            top = FHE.select(more, FHE.asEuint8(i), top);
            best = FHE.max(best, counts[i]);
        }
    }

    /// @dev The role of the seat at an encrypted index (false for NONE).
    function _roleAt(Game storage G, euint8 at) private returns (ebool r) {
        r = FHE.asEbool(false);
        for (uint8 i = 0; i < G.n; i++) if (G.alive & (uint16(1) << i) != 0) r = FHE.or(r, FHE.and(FHE.eq(at, i), G.hollow[i]));
    }

    /// @dev 0 = play on, 1 = Keepers win (no Hollow left), 2 = Hollow win (as many Hollow as Keepers),
    ///      counted as if the encrypted seat `out` had already left.
    function _status(Game storage G, euint8 out) private returns (euint8) {
        euint8 h = FHE.asEuint8(0);
        euint8 living = FHE.asEuint8(0);
        for (uint8 i = 0; i < G.n; i++) {
            if (G.alive & (uint16(1) << i) == 0) continue;
            ebool stays = FHE.ne(out, i);
            living = FHE.add(living, FHE.asEuint8(stays));
            h = FHE.add(h, FHE.asEuint8(FHE.and(stays, G.hollow[i])));
        }
        return FHE.select(FHE.eq(h, 0), FHE.asEuint8(1), FHE.select(FHE.ge(FHE.add(h, h), living), FHE.asEuint8(2), FHE.asEuint8(0)));
    }

    function _publish(uint256 id, Game storage G, euint8 a, ebool b, euint8 c, euint8 d) private {
        FHE.makePubliclyDecryptable(a);
        FHE.makePubliclyDecryptable(b);
        FHE.makePubliclyDecryptable(c);
        FHE.makePubliclyDecryptable(d);
        delete G.pending;
        G.pending.push(FHE.toBytes32(a));
        G.pending.push(FHE.toBytes32(b));
        G.pending.push(FHE.toBytes32(c));
        G.pending.push(FHE.toBytes32(d));
        G.awaiting = true;
        emit AwaitingDecryption(id, G.phase, G.pending);
    }

    /// @dev On game over, every role becomes publicly decryptable: the Chronicle can show the whole truth.
    function _ended(uint256 id, Game storage G, uint8 status) private returns (bool) {
        if (status == 0) return false;
        G.phase = Phase.Over;
        G.winner = status == 1 ? Winner.Keepers : Winner.Hollow;
        for (uint8 i = 0; i < G.n; i++) FHE.makePubliclyDecryptable(G.hollow[i]);
        emit GameOver(id, G.winner);
        return true;
    }

    function _seatFor(uint256 id, Game storage G, Phase p) private view returns (uint8 me) {
        if (G.phase != p || G.awaiting) revert WrongPhase();
        uint8 s = seatPlus1[id][msg.sender];
        if (s == 0) revert NotSeated();
        me = s - 1;
        if (G.alive & (uint16(1) << me) == 0) revert Dead();
        if (G.sent & (uint16(1) << me) != 0) revert AlreadySent();
    }

    /// @notice Let `operator` send your moves (submitDayFor / submitNightFor). Only your own wallet can set this.
    function setOperator(uint256 id, address operator) external {
        uint8 s = seatPlus1[id][msg.sender];
        if (s == 0) revert NotSeated();
        operatorOf[id][s - 1] = operator;
        emit OperatorSet(id, s - 1, operator);
    }

    function _seatAt(uint256 id, Game storage G, Phase p, uint8 seat) private view returns (uint8) {
        if (G.phase != p || G.awaiting) revert WrongPhase();
        if (seat >= G.n || (msg.sender != G.seat[seat] && msg.sender != operatorOf[id][seat])) revert NotSeated();
        if (G.alive & (uint16(1) << seat) == 0) revert Dead();
        if (G.sent & (uint16(1) << seat) != 0) revert AlreadySent();
        return seat;
    }

    function _sent(uint256 id, Game storage G, uint8 me) private {
        G.sent |= uint16(1) << me;
        emit Submitted(id, me, G.phase);
    }

    function _canClose(Game storage G, Phase p) private view {
        if (G.phase != p || G.awaiting) revert WrongPhase();
        if (G.sent & G.alive != G.alive && block.timestamp < G.deadline) revert NotReady();
    }

    // ------------------------------------------------------------------ reads (handles only; decrypting needs the ACL)

    function state(uint256 id)
        external
        view
        returns (Phase phase, uint8 day, uint16 alive, uint16 sent, Winner winner, bool awaiting, bool letterOpen, bool answerDue, uint64 deadline)
    {
        Game storage G = g[id];
        return (G.phase, G.day, G.alive, G.sent, G.winner, G.awaiting, G.letterOpen, G.answerDue, G.deadline);
    }

    function seatsOf(uint256 id) external view returns (address[] memory out) {
        Game storage G = g[id];
        out = new address[](G.n);
        for (uint8 i = 0; i < G.n; i++) out[i] = G.seat[i];
    }

    function seatOf(uint256 id, address who) external view returns (uint8) {
        uint8 s = seatPlus1[id][who];
        if (s == 0) revert NotSeated();
        return s - 1;
    }

    function roleHandle(uint256 id, uint8 seat) external view returns (ebool) { return g[id].hollow[seat]; }
    function matesHandle(uint256 id, uint8 seat) external view returns (euint16) { return g[id].mates[seat]; }
    function letterHandle(uint256 id, uint8 seat) external view returns (ebool) { return g[id].lettered[seat]; }
    function relicHandle(uint256 id, uint8 seat) external view returns (euint8) { return g[id].relic[seat]; }
    function foundHandle(uint256 id, uint8 seat) external view returns (euint8) { return g[id].found[seat]; }
    function pendingHandles(uint256 id) external view returns (bytes32[] memory) { return g[id].pending; }
}
