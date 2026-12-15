// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint8, euint16, euint64, externalEbool, externalEuint8, externalEuint16} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";
import {HollowmereSilver} from "./HollowmereSilver.sol";

/// @title Hollowmere: a social-deduction game whose secrets live encrypted on chain.
/// @notice Every role, slate, night blade, botch, candle and red letter is an FHE ciphertext.
///         Each seat (human or AI bot, the contract can't tell) can decrypt only what a player in that seat may know.
///         The contract computes outcomes on ciphertexts and publishes only the result, proven by the KMS.
/// @dev Day: every living seat sends ONE submitDay (botch, candles, slate, letter answer). Night: ONE submitNight
///      (blade, letter). Keepers send dummies, so "who sent what" leaks nothing about roles.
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
        bool letterLive; // someone has been banished (public anyway): from now on the letter machinery runs every phase
        ebool letterUsedE; // a letter has gone out (encrypted: who got it, and whether one did, stays sealed)
        ebool letterOk; // a Hollow was banished and no letter has gone out yet. Encrypted: banished roles stay sealed
        uint16 seanced; // who has held their Séance (once a game each; anyone may, so it says nothing about roles)
        ebool spareCall; // tonight a Hollow called a kill without candles (the dagger or the poison struck by day)
        euint8 spares; // kills without candles the Hollow have left this game (encrypted: whether they spent one stays sealed)
        address[MAX_SEATS] seat;
        ebool[MAX_SEATS] hollow; // the deal
        euint16[MAX_SEATS] mates; // a Hollow's partner bitmask; a Keeper's is 0 (so the handle itself says nothing)
        ebool[MAX_SEATS] lettered; // you received the red letter
        ebool[MAX_SEATS] join; // your answer to it
        euint8[MAX_SEATS] tally; // slate votes per seat
        euint8[MAX_SEATS] chalk; // altar chalk (blade votes) per seat
        euint8 blanks;
        euint8 botches;
        euint8 altar;
        euint8[MAX_SEATS] relic; // the relic each seat holds (0 none), readable by that seat only
        euint8[MAX_SEATS] found; // what your latest search turned up, so you decrypt just that draw
        euint8[MAX_SEATS] lit; // your last Lantern reading: 0 no Lantern in your pocket, 1 a Keeper, 2 Hollow
        euint8[MAX_SEATS] spirit; // your Séance answer: 0 refused (not 1-3 guests), 1 none of them Hollow, 2 at least one
        uint8[MAX_SEATS] searches; // searches today (public: everyone searches, Hollow too)
        euint8[MAX_SEATS] bag; // what you bought (item bits), readable by you alone
        euint8 arms; // daggers and poisons the Hollow hold between them (a kill by day spends one)
        euint8[4] stock; // the Steward's shelf: shields, antidotes, daggers, poisons left. Nobody can count it down to a buyer
        bytes32[] pending; // handles awaiting public decryption, in order
    }

    uint8 public constant SEARCHES_PER_DAY = 3;
    uint8 public constant WARD = 1; // relic kinds: 1 Ward (stops one blade, on chain), 2 Vote Seal, 3 Lantern (on chain), 4 Silver
    uint8 public constant LANTERN = 3;
    /// @notice A Hollow's blade of SPARE + seat calls a kill without candles: the dagger or the poison already struck by day.
    ///         At most SPARES a game; a Ward or a shield can't stop it (the victim fell in daylight).
    uint8 public constant SPARE = 32;
    uint8 public constant SPARES = 2;
    /// @notice The Steward's shop, on chain. Item bits in a seat's encrypted bag. A dagger or poison (Hollow only) is what
    ///         lets a SPARE blade count: a kill by day must be paid for. A shield in the bag turns the ritual like a Ward.
    uint8 public constant SHIELD = 1;
    uint8 public constant ANTIDOTE = 2;
    uint8 public constant DAGGER = 4;
    uint8 public constant POISON = 8;
    /// @notice The Steward's prices in cSILVER, the same as the castle's (SHIELD_COST .. POISON_COST in the engine).
    function price(uint8 k) public pure returns (uint64) { return [uint64(20), 20, 25, 20][k]; }
    /// @notice Most silver one seat can bank in a day. The engine's busiest simulated day is 60; this stops a dishonest tab
    ///         from minting freely while leaving room for a human who sweeps the castle.
    uint16 public constant EARN_CAP = 250;
    /// @notice The castle's coins: an ERC-7984 confidential token. The game mints each day's silver and takes the shop's price.
    HollowmereSilver public immutable silver;

    constructor(HollowmereSilver silver_) { silver = silver_; }
    function shelf(uint8 k) public pure returns (uint8) { return [uint8(3), 2, 1, 1][k]; }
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
    event SlateResolved(uint256 indexed id, uint8 day, uint8 banished, uint8 botches); // the banished seat's role stays sealed
    event NightResolved(uint256 indexed id, uint8 day, uint8 victim, bool held);
    event RelicDrawn(uint256 indexed id, uint8 indexed seat, uint8 day, uint8 score);
    event LanternRaised(uint256 indexed id, uint8 indexed seat, uint8 day);
    event SeanceHeld(uint256 indexed id, uint8 indexed seat, uint8 day);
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
    error SeanceUsed();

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
        G.letterOk = FHE.asEbool(false);
        G.letterUsedE = FHE.asEbool(false);
        G.spares = FHE.asEuint8(SPARES);
        for (uint8 k = 0; k < 4; k++) { G.stock[k] = FHE.asEuint8(shelf(k)); FHE.allowThis(G.stock[k]); }
        G.arms = FHE.asEuint8(0);
        FHE.allowThis(G.arms);
        for (uint8 i = 0; i < n; i++) {
            G.bag[i] = FHE.asEuint8(0);
            FHE.allowThis(G.bag[i]);
            FHE.allow(G.bag[i], seats[i]);
        }
        FHE.allowThis(G.letterOk);
        FHE.allowThis(G.letterUsedE);
        FHE.allowThis(G.spares);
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
    /// @param earned coins you earned today (client-reported, like a task score; capped by its 16 bits)
    /// @param order low 4 bits: items to buy; high 4 bits: items used up today (a shield that turned a dagger)
    function submitDay(
        uint256 id,
        externalEbool botch,
        externalEuint8 candles,
        externalEuint8 slate,
        externalEbool joinHollow,
        externalEuint16 earned,
        externalEuint8 order,
        bytes calldata proof
    ) external {
        Game storage G = g[id];
        uint8 me = _seatFor(id, G, Phase.Day);
        _day(id, G, me, botch, candles, slate, joinHollow, proof);
        _shop(G, me, earned, order, proof);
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
        externalEuint16 earned,
        externalEuint8 order,
        bytes calldata proof
    ) external {
        Game storage G = g[id];
        uint8 me = _seatAt(id, G, Phase.Day, seat);
        _day(id, G, me, botch, candles, slate, joinHollow, proof);
        _shop(G, me, earned, order, proof);
    }

    /// @dev Under encryption: mint today's silver (capped) to the seat's wallet as cSILVER, price the order (each item
    ///      ordered, in stock, not held yet; a dagger or poison only if you are Hollow, so a Keeper's order for one costs
    ///      nothing), take that price from the wallet in one ERC-7984 burn, and fill the order only if it was paid in full.
    ///      Then drop what you used up. Nobody, the buyer's neighbours included, sees the balance, the bag or the shelf.
    /// @dev Item k is ordered, in stock and not held yet; a dagger or poison only for a Hollow.
    function _wants(Game storage G, uint8 me, euint8 o, uint8 k) private returns (ebool w) {
        uint8 bit = uint8(1) << k;
        w = FHE.and(FHE.and(FHE.ne(FHE.and(o, bit), 0), FHE.eq(FHE.and(G.bag[me], bit), 0)), FHE.gt(G.stock[k], 0));
        if (bit >= DAGGER) w = FHE.and(w, G.hollow[me]);
    }

    /// @dev Under encryption: mint today's silver (capped) to the seat's wallet as cSILVER, price the order (each item
    ///      ordered, in stock, not held yet; a dagger or poison only if you are Hollow, so a Keeper's order for one costs
    ///      nothing), take that price from the wallet in one ERC-7984 burn, and fill the order only if it was paid in full.
    ///      Then drop what you used up. Nobody, the buyer's neighbours included, sees the balance, the bag or the shelf.
    function _shop(Game storage G, uint8 me, externalEuint16 earned, externalEuint8 order, bytes calldata proof) private {
        _bank(G.seat[me], FHE.fromExternal(earned, proof));
        euint8 o = FHE.fromExternal(order, proof);
        (ebool[4] memory w, euint64 cost) = _price(G, me, o);
        FHE.allowTransient(cost, address(silver));
        _fill(G, me, w, FHE.eq(silver.spend(G.seat[me], cost), cost));
        euint8 bag = FHE.and(G.bag[me], FHE.not(FHE.shr(o, 4))); // bookkeeping for your own view: the night already spent a blade from arms
        G.bag[me] = bag;
        FHE.allowThis(bag);
        FHE.allow(bag, G.seat[me]);
    }

    /// @dev Today's silver, capped, minted to the seat's wallet.
    function _bank(address who, euint16 earned) private {
        euint64 e = FHE.asEuint64(FHE.min(earned, EARN_CAP));
        FHE.allowTransient(e, address(silver));
        silver.mint(who, e);
    }

    /// @dev What the order can buy (each item wanted) and its total price.
    function _price(Game storage G, uint8 me, euint8 o) private returns (ebool[4] memory w, euint64 cost) {
        cost = FHE.asEuint64(0);
        for (uint8 k = 0; k < 4; k++) {
            w[k] = _wants(G, me, o, k);
            cost = FHE.add(cost, FHE.select(w[k], FHE.asEuint64(price(k)), FHE.asEuint64(0)));
        }
    }

    /// @dev Hand over what was paid for: off the shelf, into the bag, and a dagger or poison into the Hollow's arms.
    function _fill(Game storage G, uint8 me, ebool[4] memory w, ebool paid) private {
        euint8 bag = G.bag[me];
        for (uint8 k = 0; k < 4; k++) {
            uint8 bit = uint8(1) << k;
            ebool got = FHE.and(w[k], paid);
            if (bit >= DAGGER) G.arms = FHE.add(G.arms, FHE.asEuint8(got));
            G.stock[k] = FHE.select(got, FHE.sub(G.stock[k], 1), G.stock[k]);
            bag = FHE.or(bag, FHE.select(got, FHE.asEuint8(bit), FHE.asEuint8(0)));
            FHE.allowThis(G.stock[k]);
        }
        FHE.allowThis(G.arms);
        G.bag[me] = bag;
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

        if (G.letterLive) {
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

    /// @notice Hold your Lantern up to one guest. If a Lantern is in your pocket, it burns out and the contract
    ///         writes that guest's true role where only you can read it (litHandle: 1 Keeper, 2 Hollow). With no
    ///         Lantern it writes 0 and nothing burns. Anyone may call it, so a call shows nobody that you held one.
    function raiseLantern(uint256 id, uint8 target) external {
        Game storage G = g[id];
        if (G.phase != Phase.Day && G.phase != Phase.Night) revert WrongPhase();
        uint8 s = seatPlus1[id][msg.sender];
        if (s == 0) revert NotSeated();
        uint8 me = s - 1;
        if (G.alive & (uint16(1) << me) == 0) revert Dead();
        if (target >= G.n || target == me || G.alive & (uint16(1) << target) == 0) revert BadSetup();
        ebool has = FHE.eq(G.relic[me], LANTERN);
        euint8 seen = FHE.select(has, FHE.select(G.hollow[target], FHE.asEuint8(2), FHE.asEuint8(1)), FHE.asEuint8(0));
        G.lit[me] = seen;
        G.relic[me] = FHE.select(has, FHE.asEuint8(0), G.relic[me]);
        FHE.allowThis(G.lit[me]);
        FHE.allow(G.lit[me], msg.sender);
        FHE.allowThis(G.relic[me]);
        FHE.allow(G.relic[me], msg.sender);
        emit LanternRaised(id, me, G.day);
    }

    /// @notice The Séance, once a game: ask the spirits whether ANY of 1 to 3 guests, living or banished or dead,
    ///         is Hollow. The question (an encrypted bitmask of seats) and the answer (spiritHandle, readable by you
    ///         alone) never show: the chain sees only that you held a Séance, which any guest may.
    function seance(uint256 id, externalEuint16 guests, bytes calldata proof) external {
        Game storage G = g[id];
        if (G.phase != Phase.Day && G.phase != Phase.Night) revert WrongPhase();
        uint8 s = seatPlus1[id][msg.sender];
        if (s == 0) revert NotSeated();
        uint8 me = s - 1;
        if (G.alive & (uint16(1) << me) == 0) revert Dead();
        if (G.seanced & (uint16(1) << me) != 0) revert SeanceUsed();
        G.seanced |= uint16(1) << me;
        euint16 m = FHE.fromExternal(guests, proof);
        euint8 count = FHE.asEuint8(0);
        ebool any = FHE.asEbool(false);
        for (uint8 i = 0; i < G.n; i++) {
            ebool asked = FHE.ne(FHE.and(m, uint16(1) << i), 0);
            count = FHE.add(count, FHE.asEuint8(asked));
            any = FHE.or(any, FHE.and(asked, G.hollow[i]));
        }
        ebool fair = FHE.and(FHE.ge(count, 1), FHE.le(count, 3)); // asking about the whole table would be a free census
        G.spirit[me] = FHE.select(fair, FHE.select(any, FHE.asEuint8(2), FHE.asEuint8(1)), FHE.asEuint8(0));
        FHE.allowThis(G.spirit[me]);
        FHE.allow(G.spirit[me], msg.sender);
        emit SeanceHeld(id, me, G.day);
    }

    /// @notice Close the slates. Anyone may call once every living seat has sent, or after the deadline.
    ///         Computes, still encrypted: the banished seat (or none on a tie / blank majority), the day's botch
    ///         count and whether the game is over. Only those three are made publicly decryptable: the banished
    ///         seat's role stays sealed (it only opens the red letter, under encryption) until the game ends.
    function closeDay(uint256 id) external {
        Game storage G = g[id];
        _canClose(G, Phase.Day);
        if (G.letterLive) _recruit(G);

        (euint8 top, euint8 best, ebool tie) = _argmax(G, G.tally);
        tie = FHE.or(tie, FHE.or(FHE.eq(best, 0), FHE.gt(G.blanks, best))); // more blanks than any name: nobody leaves
        euint8 out = FHE.select(tie, FHE.asEuint8(NONE), top);
        G.letterOk = FHE.or(G.letterOk, FHE.and(_roleAt(G, out), FHE.not(G.letterUsedE)));
        FHE.allowThis(G.letterOk);
        euint8 status = _status(G, out);
        _publish(id, G, out, G.botches, status);
    }

    /// @notice Apply the decrypted slate result. Anyone may call with the KMS proof; it is checked on chain.
    function resolveDay(uint256 id, bytes calldata cleartexts, bytes calldata proof) external {
        Game storage G = g[id];
        if (!G.awaiting || G.phase != Phase.Day) revert NothingPending();
        FHE.checkSignatures(G.pending, cleartexts, proof);
        (uint8 out, uint8 botches, uint8 status) = abi.decode(cleartexts, (uint8, uint8, uint8));
        G.awaiting = false;
        if (out != NONE) {
            G.alive &= ~(uint16(1) << out);
            G.letterLive = true;
        }
        emit SlateResolved(id, G.day, out, botches);
        if (!_ended(id, G, status)) _openNight(id, G);
    }

    // ------------------------------------------------------------------ night

    function _openNight(uint256 id, Game storage G) private {
        G.phase = Phase.Night;
        G.sent = 0;
        G.spareCall = FHE.asEbool(false);
        FHE.allowThis(G.spareCall);
        for (uint8 i = 0; i < G.n; i++) {
            G.chalk[i] = FHE.asEuint8(0);
            FHE.allowThis(G.chalk[i]);
            if (G.letterLive) {
                G.lettered[i] = FHE.asEbool(false);
                FHE.allowThis(G.lettered[i]);
            }
        }
        G.deadline = uint64(block.timestamp) + G.phaseSecs;
        emit PhaseOpened(id, Phase.Night, G.day, G.deadline);
    }

    /// @notice Your whole night in one encrypted transaction. Every living seat sends both.
    /// @param blade the seat you chalk on the altar (counts only if you are Hollow; a partner is refused)
    /// @param letter whom you send the red letter (counts only if you are Hollow and the letter is open, which is encrypted)
    function submitNight(uint256 id, externalEuint8 blade, externalEuint8 letter, bytes calldata proof)
        external
    {
        Game storage G = g[id];
        _night(id, G, _seatFor(id, G, Phase.Night), blade, letter, proof);
    }

    /// @notice An operator sends one seat's night (see submitDayFor).
    function submitNightFor(
        uint256 id,
        uint8 seat,
        externalEuint8 blade,
        externalEuint8 letter,
        bytes calldata proof
    ) external {
        Game storage G = g[id];
        _night(id, G, _seatAt(id, G, Phase.Night, seat), blade, letter, proof);
    }

    function _night(
        uint256 id,
        Game storage G,
        uint8 me,
        externalEuint8 blade,
        externalEuint8 letter,
        bytes calldata proof
    ) private {
        ebool h = G.hollow[me];
        euint8 b = _spare(G, h, FHE.fromExternal(blade, proof));
        euint8 l = FHE.fromExternal(letter, proof);
        ebool writer = G.letterLive ? FHE.and(h, G.letterOk) : h; // a Hollow, while the (encrypted) letter is open
        for (uint8 t = 0; t < G.n; t++) {
            if (G.alive & (uint16(1) << t) == 0) continue;
            ebool notMate = FHE.not(G.hollow[t]); // the ritual refuses its own
            G.chalk[t] = FHE.add(G.chalk[t], FHE.asEuint8(FHE.and(FHE.and(h, notMate), FHE.eq(b, t))));
            FHE.allowThis(G.chalk[t]);
            if (G.letterLive) {
                G.lettered[t] = FHE.or(G.lettered[t], FHE.and(FHE.and(writer, notMate), FHE.eq(l, t)));
                FHE.allowThis(G.lettered[t]);
            }
        }
        _sent(id, G, me);
    }

    /// @dev A Hollow's blade of SPARE + seat calls a kill without candles; returns the seat it names.
    function _spare(Game storage G, ebool h, euint8 b) private returns (euint8) {
        ebool spare = FHE.and(FHE.ge(b, SPARE), FHE.lt(b, 2 * SPARE));
        G.spareCall = FHE.or(G.spareCall, FHE.and(h, spare));
        FHE.allowThis(G.spareCall);
        return FHE.rem(b, SPARE);
    }

    /// @notice Close the night. The blade falls on the most-chalked seat only if the altar has enough candles
    ///         and no Ward or shield turns it. Only the victim (or none), the held bit and the game status are published.
    function closeNight(uint256 id) external {
        Game storage G = g[id];
        _canClose(G, Phase.Night);
        (euint8 top, euint8 best, ebool tie) = _argmax(G, G.chalk);
        // a split chalk spares everyone, as a split slate does: no seat dies for its number
        ebool spare = FHE.and(FHE.and(G.spareCall, FHE.gt(G.spares, 0)), FHE.gt(G.arms, 0)); // a kill by day must have been paid for
        ebool ready = FHE.and(FHE.and(FHE.gt(best, 0), FHE.or(FHE.ge(G.altar, G.candleNeed), spare)), FHE.not(tie));
        ebool spent = FHE.and(ready, spare);
        G.spares = FHE.select(spent, FHE.sub(G.spares, 1), G.spares);
        G.arms = FHE.select(spent, FHE.sub(G.arms, 1), G.arms);
        FHE.allowThis(G.spares);
        FHE.allowThis(G.arms);
        ebool ritual = FHE.and(ready, FHE.not(spare)); // only the night's own blade can be turned
        ebool held = _turn(G, top, spare, ritual);
        ebool falls = FHE.and(ready, FHE.not(held));
        euint8 victim = FHE.select(falls, top, FHE.asEuint8(NONE));
        held = FHE.and(ready, held); // only "held" if a blade was coming
        euint8 status = _status(G, victim);
        if (G.letterLive) { // a letter, if one went out, reaches its reader (only they can open it), and closes for good
            ebool sent = FHE.asEbool(false);
            for (uint8 i = 0; i < G.n; i++) {
                if (G.alive & (uint16(1) << i) == 0) continue;
                sent = FHE.or(sent, G.lettered[i]);
                FHE.allow(G.lettered[i], G.seat[i]);
            }
            G.letterUsedE = FHE.or(G.letterUsedE, sent);
            G.letterOk = FHE.and(G.letterOk, FHE.not(sent));
            FHE.allowThis(G.letterUsedE);
            FHE.allowThis(G.letterOk);
        }
        _publish(id, G, victim, FHE.asEuint8(held), status);
    }

    /// @dev What turns the night's blade at the chalked seat (a Ward, else a bought shield; each used up).
    function _turn(Game storage G, euint8 top, ebool spare, ebool ritual) private returns (ebool held) {
        held = FHE.asEbool(false);
        for (uint8 i = 0; i < G.n; i++) {
            if (G.alive & (uint16(1) << i) == 0) continue;
            ebool here = FHE.and(FHE.eq(top, i), FHE.not(spare));
            ebool turn = FHE.and(here, ritual);
            ebool ward = FHE.and(turn, FHE.eq(G.relic[i], WARD)); // a Ward in the victim's pocket
            ebool shield = FHE.and(FHE.and(turn, FHE.not(ward)), FHE.ne(FHE.and(G.bag[i], SHIELD), 0));
            held = FHE.or(held, FHE.or(ward, shield));
            G.relic[i] = FHE.select(ward, FHE.asEuint8(0), G.relic[i]); // it shatters, used up (the holder sees it gone)
            FHE.allowThis(G.relic[i]);
            FHE.allow(G.relic[i], G.seat[i]);
            G.bag[i] = FHE.select(shield, FHE.and(G.bag[i], ~SHIELD), G.bag[i]);
            FHE.allowThis(G.bag[i]);
            FHE.allow(G.bag[i], G.seat[i]);
        }
    }

    function resolveNight(uint256 id, bytes calldata cleartexts, bytes calldata proof) external {
        Game storage G = g[id];
        if (!G.awaiting || G.phase != Phase.Night) revert NothingPending();
        FHE.checkSignatures(G.pending, cleartexts, proof);
        (uint8 victim, uint8 held, uint8 status) = abi.decode(cleartexts, (uint8, uint8, uint8));
        G.awaiting = false;
        if (victim != NONE) G.alive &= ~(uint16(1) << victim);
        emit NightResolved(id, G.day, victim, held == 1);
        if (!_ended(id, G, status)) _openDay(id, G);
    }

    // ------------------------------------------------------------------ shared rules

    /// @dev A Keeper who received the letter and said yes turns Hollow. Re-deals the partner masks, so the new
    ///      Hollow learns their partners and the old ones learn the newcomer, and nobody else learns anything.
    function _recruit(Game storage G) private {
        for (uint8 i = 0; i < G.n; i++) if (G.alive & (uint16(1) << i) != 0) G.hollow[i] = FHE.or(G.hollow[i], G.join[i]);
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

    function _publish(uint256 id, Game storage G, euint8 a, euint8 b, euint8 c) private {
        FHE.makePubliclyDecryptable(a);
        FHE.makePubliclyDecryptable(b);
        FHE.makePubliclyDecryptable(c);
        delete G.pending;
        G.pending.push(FHE.toBytes32(a));
        G.pending.push(FHE.toBytes32(b));
        G.pending.push(FHE.toBytes32(c));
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
        returns (Phase phase, uint8 day, uint16 alive, uint16 sent, Winner winner, bool awaiting, uint16 seanced, uint64 deadline)
    {
        Game storage G = g[id];
        return (G.phase, G.day, G.alive, G.sent, G.winner, G.awaiting, G.seanced, G.deadline);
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
    function spiritHandle(uint256 id, uint8 seat) external view returns (euint8) { return g[id].spirit[seat]; }
    function litHandle(uint256 id, uint8 seat) external view returns (euint8) { return g[id].lit[seat]; }
    function bagHandle(uint256 id, uint8 seat) external view returns (euint8) { return g[id].bag[seat]; }
    function pendingHandles(uint256 id) external view returns (bytes32[] memory) { return g[id].pending; }
}
