# Hollowmere contract design (FHE)

The castle walk, the talk and the art stay in the browser and the relay. The contract holds the **secrets that decide who wins**: who is Hollow, how people voted, who the blade went for, who botched, who answered the red letter. Players and bots only ever see outcomes. This replaces the older plan in `GAME_DESIGN.md` §5–6, which was written for an earlier version of the game (Shades, relics, whispers).

## 1. What goes on chain, and what doesn't

| Secret | Encrypted as | Who can decrypt | Made public |
|---|---|---|---|
| Role per seat | `ebool hollow[seat]` | that seat's address; each Hollow also gets their partners' | the banished seat's role at banish; everything at the Chronicle |
| Slate vote | `euint8 vote[seat]` | the voter | only the banished seat (or "tie") |
| Vote tally | `euint8 tally[seat]` | contract only | never (only the result) |
| Altar chalk (night victim) | `euint8 chalk[hollowSeat]` | that Hollow | the victim seat, if the blade lands |
| Night guard | `euint8 guard[keeperSeat]` | that Keeper | only "blocked" as one bit |
| Task botch | `ebool botch[seat]` per day | that seat | only the day's count |
| Candles delivered | `euint8 delivered[seat]` per day | that seat | never; only "ritual ready" as one bit |
| Red letter (recruit) | `euint8 letter` + `ebool join` | the writer and the target | "quiet night" only; the turn at the Chronicle |
| Win state | `ebool over`, `ebool keepersWon` | contract | one bit each dusk and dawn |

**Leaks we accept:** who died, who was banished and their role, the botch count, and whether the game is over. These are the same things the game already announces.

**Stays off chain:** movement, ledgers, sightings, table talk, AI lines, tasks and the Hoard. They are real-time or flavour, and none of them decide a role. The relay still carries them.

## 2. The key call: bots are players with their own keys

The AI bots need to know their own role to play it, and Hollow bots need to know their partners. If the browser held every bot's role, a human could open developer tools and read them, which is exactly the cheat FHE is meant to stop.

**Decision:** every bot seat gets its own wallet, held by the bot runner (the server that already makes the Gemini calls). The contract grants each bot address only what a human in that seat would get: its own role, plus its partners' roles if it is Hollow. The Keeper-mind call decrypts only Keeper bots' roles, and it never holds a key that can read a Hollow's role.

- The human's browser holds one key and can decrypt one role, the same as in a room-code game with friends.
- **Story for the judges: "AI players that can't peek."** The bots argue and vote under the same rules as you, enforced by the access rules on each encrypted value, not by trusting the code.
- Solo and multiplayer use the same contract. A seat is a human or a bot address, and the contract can't tell which.

## 3. Game flow on chain

```
createGame(seats[], hollowCount)        public seats, encrypted deal
  ↓ dealRoles()                         FHE.randEuint8 per seat → top-k → hollow[i]; ACL grants
Day n
  submitBotch(ebool)        each seat; Keepers' value is ignored: count += select(hollow[i] & botch, 1, 0)
  submitCandles(euint8)     each seat; altar += select(hollow[i], min(n, cap), 0)
  submitVote(euint8 target) each living seat; tally[t] += select(eq(vote, t), 1, 0) for living t
  closeSlate()              argmax over tally + tie flag → makePubliclyDecryptable
  resolveSlate(clear, proof) checkSignatures → banished seat; reveal its role publicly; win check
Night n
  submitChalk(euint8)       each living Hollow; Keepers may send a dummy so the transaction count leaks nothing
  submitGuard(euint8)       each living Keeper (Hollow send a dummy)
  submitLetter(euint8, ebool) optional; once per game after a Hollow is banished (as in the game today)
  closeNight()              victim = most-chalked; ritualReady = altar ≥ need;
                            blocked = any(guard == victim) (bots on about 1 night in 3 → see note);
                            dies = ritualReady & !blocked → makePubliclyDecryptable(victimOrNone)
  resolveNight(clear, proof) victim seat or none; win check
End
  chronicle()               makePubliclyDecryptable on every role, vote, chalk, guard, botch and letter
```

- **Every seat sends every transaction each phase**, Keepers included (with dummy values). Otherwise "who sent a chalk" would reveal the Hollow.
- **Resolve calls are permissionless.** Anyone can push the game forward with the decryption proof, so a quitting host can't stall it.
- **Bot vigil rule (D33):** on chain a bot's guard counts only on about 1 night in 3. The contract can't tell bots from humans, so the runner sends a dummy guard on the other nights. The contract rule stays simple: any matching guard blocks.

## 4. FHE recipes

- **Deal:** `r[i] = FHE.randEuint8()`. Seat `i` is Hollow if fewer than `k` other seats beat it: `hollow[i] = lt(Σ_j select(gt(r[j], r[i]), 1, 0), k)`. That is 9×8 compares for 9 seats; if it's too heavy for one transaction, deal in two calls. Ties are broken by seat index (`ge` for `j < i`).
- **Vote:** 9 × (eq, select, add) per vote, in the voter's own transaction.
- **Argmax with tie:** a plaintext loop over living seats with an encrypted running max, index and `tie` flag. One public decrypt for `(index, tie)`.
- **Night victim:** the same argmax over chalk counts, built from each Hollow's chalk. A chalk on a partner adds 0 (`select(hollow[t], 0, 1)`), matching the game rule "the ritual refuses its own".
- **Win check:** `h = Σ select(hollow[i] & alive[i], 1, 0)` over living seats; `over = eq(h, 0) | ge(h, livingKeepers)`.
- **Recruit:** `hollow[t] = select(eq(letter, t) & join, true, hollow[t])` for each seat, then re-grant ACL so the new Hollow can read their partners.

## 5. Build and test plan

- **Contract:** `contracts/Hollowmere.sol` on the Zama fhEVM Solidity library, using the Hardhat template with its local mock for tests. Check the library's current version and its public-decrypt flow before writing.
- **Tests:**
  - a full 9-seat game through the mock;
  - the transaction count is the same for both roles;
  - a seat can't decrypt another seat's role;
  - a partner chalk is refused;
  - tie, guard block and recruit;
  - log the gas and FHE cost of the heaviest transaction (deal, and a night with a recruit).
- **Frontend:** `engine.ts` stays the rules engine for everything off chain. A thin `chain.ts` swaps the engine's role and vote reads for contract calls and decrypts, behind the existing `run(op)` choke point. Solo games without a wallet keep working on the local engine, labelled as practice.
- **Bot runner:** extend `vite.config.ts`'s server side to hold the bot keys in `.env.local` (never sent to the browser) and to send each bot's encrypted inputs. Use Sepolia for the demo.

## 6. Limits we name

- **Candles are self-reported.** A Hollow's client could claim more candles than it carried. The contract caps each claim at the day's candle count. Proving pickups needs the walk on chain, which we've ruled out. The worst case is an extra kill, not a revealed role.
- **The bot runner is trusted to play its bots honestly**, as a human is trusted to play their own seat. It can't read secrets beyond its seats' permissions.
- **Timing:** every phase waits on transactions and a public decryption. The UI already narrates waits ("The castle stirs…"), so these become story beats.

## As built (D47–D48)

| Piece | Where |
|---|---|
| Contract | `chain/contracts/Hollowmere.sol` (`@fhevm/solidity` 0.11, `ZamaEthereumConfig`) |
| Unit tests (Hardhat mock FHEVM, 23) | `chain/test/Hollowmere.ts`: deal, ACL, slates, ties, blanks, botches, blade, vigil, candles, recruit, wins, turn rules, deadline, forged proof, HCU budget |
| Deploy (writes `app/public/chain.json` + ABI) | `chain/scripts/deploy.ts`; `npm run chain` starts a node and deploys |
| Seat client (encrypt, user-decrypt, close + publicDecrypt + resolve) | `app/src/chain/client.ts` |
| Bot runner (bot keys, server only) | `app/server/sealed.ts` at `/api/sealed/*` |
| Your side, in the browser | `app/src/chain/table.ts` |
| Integration tests | `app/test/chain.integration.test.ts` (ACL across real wallets, a day and night); `app/test/sealed.integration.test.ts` (whole games through the real engine and bot runner: chain and castle agree after every phase, and the final public roles match) |

The flow, per phase: each seat calls `submitDay` / `submitNight` with its encrypted inputs. Anyone may then call `closeDay` / `closeNight`, once everyone has sent or the deadline has passed. That emits `AwaitingDecryption` with handles. Off chain, `publicDecrypt(handles)` returns the values plus a KMS proof. `resolveDay` / `resolveNight` then check `FHE.checkSignatures` and apply the result.

**Sepolia:** `client.ts` has a relayer-SDK path (`SepoliaConfig`), but it is untested. It needs a funded deployer wallet, which only you can fund.
