# Hollowmere

**On a normal blockchain, a traitor game is over in one second: anyone can look up who the traitor is.**<br>
**Hollowmere is a social-deduction game where the blockchain referees everything without ever seeing the secrets.**

A walkable pixel-art castle. 7 to 12 guests, a few of them secretly Hollow. Roles, votes, night kills and found relics are encrypted on chain with [Zama's FHEVM](https://docs.zama.ai/protocol), live on Sepolia. The contract deals, counts and judges **under encryption**, and publishes only each verdict, with a KMS proof it checks on chain.

**[▶ Play free, no wallet](https://hollowmere-fhe.duckdns.org)** · **[🎬 3-minute demo](https://x.com/harsh1900h/status/2132535377647038489)** · **[🧭 Judge guide](https://hollowmere-fhe.duckdns.org/?judge)** · **[✓ Every game, proven](https://hollowmere-fhe.duckdns.org/?proof)** · **[Contract on Sepolia](https://sepolia.etherscan.io/address/0xd148b5f967FA9A15726dbf541d2dfcC3267028E2#code)**

Built for the Zama Developer Program, Season 5: Confidential Gaming.

![Hollowmere landing page: a castle at night](app/public/media/shots/landing.jpg)

## A game in six pictures

| | |
|---|---|
| ![Your sealed letter](app/public/media/shots/letter.jpg) | ![A relic found in a task](app/public/media/shots/relic.jpg) |
| **1. Your letter.** The contract deals roles with `FHE.randEuint16`, so nobody picks the Hollow, not even the developer. Your tab decrypts your letter with your own key; on chain only your seat may open it. | **2. The day.** Walk four floors and play a room task in each. Every task rolls for a relic on chain: public odds, private result. Fill the castle's bar and the Keepers win. |
| ![A Hollow stabs unseen](app/public/media/shots/stab.jpg) | ![The castle floods](app/public/media/shots/flood.jpg) |
| **3. The Hollow strike.** A knife in the dark, a poisoned task station, a flooded castle. Get seen doing it and a witness names you at the table. | **4. Sabotage.** A Hollow opens the sluice and the strongroom floods. Keepers have 45 seconds to reach the Cistern and the Bell Tower, or the castle's bar loses coin. Nobody is told who started it. |
| ![The Round Table](app/public/media/shots/table.jpg) | ![Ravi is banished](app/public/media/shots/banished.jpg) |
| **5. The Round Table.** Alibis, accusations, then everyone chalks a name. Each slate is encrypted before it leaves your tab; the contract adds them without reading one. | **6. The verdict.** Only the banished name is decrypted. **Their role stays sealed** until the game ends, so you never know if you got it right. Then night falls. |

![A scream in the dark](app/public/media/shots/night.jpg)

At night the Hollow's target, their candles on the altar and any Ward in a pocket are weighed together under encryption. The chain reveals one thing: who didn't wake up.

## The rules

Keepers win when every Hollow is banished, or when the castle's task bar fills. The Hollow win when they equal the Keepers. Everything else (relics, the shop, the Séance, the red letter) is a tool for reading or fooling the table, never a way to win.

**Why FHE.** Cards and dice can be hidden by a server. A social-deduction game needs the referee to judge the deception without learning who the deceivers are. Here the contract is that referee, and nobody (players, server, developer) can peek.

## Proof: check every claim yourself

| Claim | Number | Check it |
|---|---|---|
| Every game on the contract matches its proofs | [all games, one page](https://hollowmere-fhe.duckdns.org/?proof): each verdict's KMS proof, each ended game replayed against its decrypted roles | `cd app && node --experimental-strip-types tools/verify.ts all` |
| The deal is fair | 5,000 encrypted deals on the FHE mock: every one has exactly 2 Hollow, and each of 9 seats came up Hollow 1,058–1,145 times against 1,111 expected (chi-square 4.64 on 8 df; a fair deal fails only above 26.1) | `cd chain && DEALS=5000 npx hardhat test test/FairDeal.ts` |
| Neither side is favoured, and the Hollow bite | 10,008 simulated games, 7 to 15 guests: Keepers win 49.1%, the Hollow 50.9%; every table size between 44.2% and 54.1%. The ritual kills on night one in 52–87% of games, depending on table size | `cd app && node --experimental-strip-types tools/balance.ts` · [report](design/balance.md) |
| No fixed strategy beats playing well | Random slates, never chalking, following the loudest accusation and killing your loudest accuser all win less than reading the table (Keeper 32–39% vs 47.9%, Hollow 7–24% vs 51.1%) | same report |
| Tests | 41 contract tests (mock FHEVM, HCU budgets, fair deal, the cSILVER token), 46 engine tests, 4 end to end; CI runs them on every push | see Tests below |

![The proof page: 66 games, 70 verdicts proven, 0 mismatches](app/public/media/shots/proof.jpg)

**The proof page** ([/?proof](https://hollowmere-fhe.duckdns.org/?proof), no wallet) reads every game on every Hollowmere contract straight from Sepolia: each verdict's proof transaction, then Zama's KMS public decryption of the roles, then checks each banishment and the winner against them. A single game: [`?verify=37`](https://hollowmere-fhe.duckdns.org/?verify=37&c=0xA08FaC99927dCB21c34b27905d24A02d48B15128) or [`?verify=45`](https://hollowmere-fhe.duckdns.org/?verify=45&c=0xA08FaC99927dCB21c34b27905d24A02d48B15128) (both on the first contract); every Chronicle links its own.

- **Contract:** [`0xd148b5f967FA9A15726dbf541d2dfcC3267028E2`](https://sepolia.etherscan.io/address/0xd148b5f967FA9A15726dbf541d2dfcC3267028E2#code), source verified (also on [Blockscout](https://eth-sepolia.blockscout.com/address/0xd148b5f967FA9A15726dbf541d2dfcC3267028E2)). Earlier contracts are listed in `app/public/chain.json` and still verify.
- **Silver:** the castle's coins are **cSILVER**, an [ERC-7984](https://docs.openzeppelin.com/confidential-contracts) confidential token (`chain/contracts/HollowmereSilver.sol`, OpenZeppelin `ERC7984`). Its address is `silver` in `app/public/chain.json`.
- **Code:** `chain/contracts/Hollowmere.sol` (the game), `chain/contracts/HollowmereSilver.sol` (the token), `app/` (the game client).

## Would it break if it were public?

Yes, at every step. That is why it's on FHE.

| If this were public… | …the game is over |
|---|---|
| The deal | Everyone knows who the Hollow are |
| A Hollow's partners | Keepers read the whole team from one handle |
| Slates (votes) | Bandwagons and revenge votes replace deduction |
| The blade | Everyone sees whom the Hollow chose before it falls |
| Relics found in room tasks | A Hollow can't fake a task; a Keeper's Ward becomes a target |
| The red letter (the Turning) | Everyone sees which Keeper was asked to switch sides |
| A banished guest's role | Every later vote is solved by arithmetic; nobody has to read anyone |
| The Séance question | Everyone sees whom you suspect, and the Hollow know who is onto them |

## For judges: 3 minutes

> **Start here:** the [judge guide](https://hollowmere-fhe.duckdns.org/?judge) walks one game step by step with what happens on chain at each step; [How to play](https://hollowmere-fhe.duckdns.org/?guide) teaches the game from zero with pictures; [JUDGE.md](JUDGE.md) is the same walkthrough in the repo, with a checklist, a code map and a FAQ.

1. **Open the link** → ENTER THE CASTLE → *Quick play* → pick a guest → take your seat. A wallet is made in your tab and the table is sealed on Sepolia. That takes about a minute; the Steward gives you a tour meanwhile, or skip it.
2. **Read your letter.** Your tab decrypted it with your own key (EIP-712 user decryption). The seal chip in the top bar shows the game number.
3. **Play a day.** Do a room task (it rolls a relic on chain, under encryption), go to the Round Table and chalk your slate. The verdict shows at once; the chip turns **PROVEN ✓** when the contract's KMS-proven count agrees. Nights work the same way: the castle works out the contract's verdict from the very moves it sends and shows it at once, and the chain proves it behind the play. If the chain ever disagrees, the game halts. A contract test plays random nights and checks the two always agree.
4. **At the end**, the Chronicle reads every role back from the contract (public decryption) and checks each one against what the castle showed. Each day and night links to the transaction that handed its KMS proof to the contract.
5. **Check it on Sepolia:** every game is `createGame`, then `submitDay` / `closeDay` / `resolveDay` and the night equivalents, on the contract above.

With a friend: *Host a table* gives a four-letter code. Each person's own wallet is seated on chain and decrypts only their own letter. Push-to-talk voice at the Round Table.

## FHE map

| Secret | Type | Who can decrypt | When it opens |
|---|---|---|---|
| Your role (`hollow`) | `ebool`, dealt with `FHE.randEuint16` | That seat only | Publicly, at game end |
| Hollow partners (`mates`) | `euint16` bitmask; a Keeper's is 0, so the handle says nothing | That seat only | Never |
| Slates (`tally`) | `euint8` per seat, added homomorphically | Nobody | Only the banished seat is published; **their role stays sealed** until the game ends |
| Blade (`chalk`) | `euint8` | Nobody | Only "who died" or "a Ward held" |
| Candles on the altar (`altar`) | `euint8` | Nobody | Only whether the blade can fall |
| Relic found (`relic`, `found`) | `euint8`, rolled with `FHE.randEuint8` against public odds | The finder only | Never |
| Red letter (`lettered`, `join`, `letterOk`) | `ebool`; even whether the letter is open is encrypted, since banished roles are | The lettered seat | Never; only its effect |
| Séance (`spirit`) | the question is an encrypted `euint16` seat mask (1–3 guests, living or gone); the answer an `euint8` | The asker only | Never. Once a game for every guest, so asking says nothing about your role |
| Silver (**cSILVER, ERC-7984**) | `euint64` balance in an OpenZeppelin `ERC7984` token. Each day's silver is minted to your wallet (capped at 250 a day under encryption); the shop prices your order under encryption and burns it in one go, all or nothing | The holder only | Never. Players can also pass silver to each other with confidential transfers |
| Lantern relic (`lit`) | `euint8`: the contract reads one guest's role for the Lantern's holder | The holder only | Never |

Outcomes are computed with `select`, `and`, `or`, `eq`, `add`, `gt`, `min` and `max`, never with an `if` on a secret. **Every seat sends one move per phase, Keepers included** (dummies where needed), so who sent what leaks nothing. Results are marked publicly decryptable, and the contract checks the KMS proof with `FHE.checkSignatures` before acting on them.

**Relics: public odds, private results.** A room task scored 0–3 rolls `FHE.randEuint8()` against the published table `relicOdds` (0%, 12.5%, 31%, 50%). Only the finder can decrypt what turned up. A Hollow's roll is zeroed under encryption, so faking tasks can't be spotted from the chain. A **Ward** stays encrypted on chain and turns one blade; the table only ever sees "the door held".

## Run it locally

Practice mode (no chain):

```bash
cd app && npm install && npm run dev
```

Sealed mode on a local FHE chain (a Hardhat node with Zama's mock FHEVM; it deploys Hollowmere):

```bash
cd chain && npm install && npm run chain
```

```bash
cd app && npm run dev
```

On Sepolia the server needs `DEPLOYER_KEY` in `chain/.env` to fund each seat's gas. Keys never reach the browser.

## Tests

[CI](.github/workflows/ci.yml) runs the contract and engine suites, the type check and the build on every push.

| Suite | Count | Command |
|---|---|---|
| Contract on the mock FHEVM, including HCU budgets, a fair-deal check and the cSILVER token | 41 | `cd chain && npx hardhat test` |
| Game engine and castle world, including table balance | 46 | `cd app && npm test` |
| End to end against a running chain | 4 | `cd app && npm run test:chain` (needs `npm run chain` and `npm run dev`) |

## Honest limits

- **Solo games simulate the bots in your tab.** Their walking and table talk depend on their roles, so your browser holds them, like peeking at the AI's cards in a single-player game. The chain still guarantees what matters: nobody chose the deal, every vote and blade is counted under encryption, the bots' wallets can't read your role, and the final reveal is KMS-proven.
- **With friends, the host's tab runs the castle**, so it learns each friend's role. Each friend still decrypts their own letter with their own key, and every verdict comes from the contract.
- **Room-task scores are reported by the browser.** The contract caps them at 3, so a false claim gets at most the published 50% odds, and a Hollow gets nothing whatever they claim.
- **The Ward and Lantern relics act on chain.** The Vote Seal and Silver are drawn privately on chain, but the game applies their effects.
- **Friends games still wait at night** while the chain weighs it: the host's tab can't know a friend's encrypted night move (a Hollow friend's mark, a red-letter answer) in advance, so only solo nights are instant.
- **Instant nights need to know which bots hold a Ward.** The server runs the bots' wallets, reads that at dawn and tells the castle. The contract still decides the night, and the castle's result is checked against it.
- **A full task bar ends the game in the castle, not on chain.** Task scores come from the browser, so the contract can't verify the bar. Its winner covers banishment and parity. The bar is the Keepers' second road where the Hollow are strongest: in the 10,000-game balance run it ended about 0–17% of games at 8, 9 and 12 guests, but about a quarter at 11 and 35–50% at 7 and 10, where tables with candle needs low enough for most nights to kill would otherwise tip to the Hollow (`design/balance.md`, D55).
- **A room task's score is public** (it sets public relic odds; the result is private). A Hollow who fakes a task sends a perfect or a passing score at random, as a Keeper's falls, so the score doesn't single out the Hollow.
- **The silver you collect is reported by the browser**, like a task score. On chain it is capped at 250 a day (the busiest simulated day earns 60), so a forged tab can't mint its way to the whole shelf.
- Voice is browser-to-browser audio with a public STUN server only; two players behind strict networks may not hear each other.

More: `design/contract-design.md`, `design/zama-integration.md`, `design/decision-log.md` (every design call, D1–D56), `design/balance.md`.

Optional AI voices for the bots: put your own `GEMINI_API_KEY` in `app/.env.local`. The key stays on the server.
