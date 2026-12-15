# Hollowmere

[![CI](https://github.com/HarshAnand1900/hollowmere/actions/workflows/ci.yml/badge.svg)](https://github.com/HarshAnand1900/hollowmere/actions/workflows/ci.yml) ![Contract tests: 43](https://img.shields.io/badge/contract%20tests-43-2ea44f) ![App tests: 55](https://img.shields.io/badge/app%20tests-55-2ea44f) ![Sepolia](https://img.shields.io/badge/live-Sepolia-6f42c1) ![ERC-7984](https://img.shields.io/badge/token-ERC--7984-c9a35a)

**On a normal blockchain, a traitor game is over in one second: anyone can look up who the traitor is.**<br>
**Hollowmere is a social-deduction game where the blockchain referees everything without ever seeing the secrets.**

A walkable pixel-art castle. 7 to 12 guests, a few of them secretly Hollow. Roles, votes, night kills and found relics are encrypted on chain with [Zama's FHEVM](https://docs.zama.ai/protocol), live on Sepolia. The contract deals, counts and judges **under encryption**, and publishes only each verdict, with a KMS proof it checks on chain. The castle's coins are **cSILVER, an ERC-7984 confidential token**: balances and purchases stay encrypted.

**[▶ Play free, no wallet](https://hollowmere-fhe.duckdns.org)** · **[🎬 Demo on YouTube](https://youtu.be/xMibvoRz80Q)** · **[𝕏 Demo on X](https://x.com/harsh1900h/status/2132535377647038489)** · **[🧭 Judge guide](https://hollowmere-fhe.duckdns.org/?judge)** · **[✓ Every game, proven](https://hollowmere-fhe.duckdns.org/?proof)** · **[Contract on Sepolia](https://sepolia.etherscan.io/address/0xd148b5f967FA9A15726dbf541d2dfcC3267028E2#code)**

**The core loop, one proof cycle a day:** private role → room task with a private relic roll → encrypted vote → KMS-proven banishment → encrypted night → KMS-proven victim. The shop, relics and the Séance are optional depth on top.

Built for the Zama Developer Program, Season 5: Confidential Gaming. *This project is not audited, endorsed or operated by Zama. Use at your own risk.*

## Hollowmere in 30 seconds

Social deduction with an encrypted referee.

- 7 to 12 guests; 2 or 3 are secretly **Hollow**, the rest are **Keepers**.
- By day, everyone walks the castle and does room tasks; the Hollow fake theirs and sabotage.
- At the Round Table everyone votes in secret. One guest is banished; their role stays sealed.
- At night the Hollow choose a victim in secret.
- Keepers win by banishing every Hollow or by filling the castle's task bar. The Hollow win when they equal the Keepers.
- Zama's FHE decides every one of those outcomes without revealing a single secret, and the KMS proves each verdict on chain.

## Judge scorecard

| Criterion | Where to check it |
|---|---|
| Gameplay and UX | [Play](https://hollowmere-fhe.duckdns.org) (no wallet) · [How to play](https://hollowmere-fhe.duckdns.org/?guide) · [A game in six pictures](#a-game-in-six-pictures) |
| Confidentiality | [FHE map](#fhe-map) · [Would it break if it were public?](#would-it-break-if-it-were-public) · [Trust model](#trust-model) |
| Fairness | [Fair-deal test](chain/test/FairDeal.ts) (5,000 encrypted deals, chi-square) · [Balance report](design/balance.md) (10,008 games) |
| Functionality | [Contract on Sepolia](https://sepolia.etherscan.io/address/0xd148b5f967FA9A15726dbf541d2dfcC3267028E2#code) · [cSILVER token](https://sepolia.etherscan.io/address/0xc26a46a58D736fF73bb409Aa48979F17e800C260#code) · [Every game, proven](https://hollowmere-fhe.duckdns.org/?proof) |
| Demo | [3-minute video](https://youtu.be/xMibvoRz80Q) · [Judge guide](https://hollowmere-fhe.duckdns.org/?judge) · [JUDGE.md](JUDGE.md) |
| Code quality | [CI](.github/workflows/ci.yml) · [Tests](#tests) · [Cost per transaction](#cost-and-speed) · [Decision log](design/decision-log.md) |

## For judges: 3 minutes

> **Start here:** the [judge guide](https://hollowmere-fhe.duckdns.org/?judge) walks one game step by step with what happens on chain at each step; [How to play](https://hollowmere-fhe.duckdns.org/?guide) teaches the game from zero with pictures; [JUDGE.md](JUDGE.md) is the same walkthrough in the repo, with a checklist, a code map and a FAQ.

1. **Open the link** → ENTER THE CASTLE → *Quick play* → pick a guest → take your seat. A wallet is made in your tab and the table is sealed on Sepolia. That takes about a minute; the Steward gives you a tour meanwhile, or skip it.
2. **Read your letter.** Your tab decrypted it with your own key (EIP-712 user decryption). The seal chip in the top bar shows the game number.
3. **Play a day.** Do a room task (it rolls a relic on chain, under encryption), go to the Round Table and chalk your slate. The verdict shows at once; the chip turns **PROVEN ✓** when the contract's KMS-proven count agrees. Nights work the same way: the castle works out the contract's verdict from the very moves it sends and shows it at once, and the chain proves it behind the play. If the chain ever disagrees, the game halts. A contract test plays random nights and checks the two always agree.
4. **At the end**, the Chronicle reads every role back from the contract (public decryption) and checks each one against what the castle showed. Each day and night links to the transaction that handed its KMS proof to the contract.
5. **Check it on Sepolia:** every game is `createGame`, then `submitDay` / `closeDay` / `resolveDay` and the night equivalents, on the contract above.

**Playing with friends, and voice chat.** Sign in, *Host a table*, and share the four-letter code; friends join from their own browsers and bots fill the empty seats. Each person's own wallet is seated on chain and decrypts only their own letter. A friend who drops keeps their seat for a minute and gets it back by proving their wallet; after that the server sends a blank move for them, but only because their own wallet named it as stand-in.
Voice chat opens at the Round Table once a second human sits down: hold **V** (or *HOLD TO TALK*), or flip the mic switch in the table talk header to stay on. In a solo game voice stays off, since the bots can't hear. To try it as a judge, open the site in two browsers (or a normal and a private window) and join one's code from the other.

## How it fits together

```text
Your browser tab (its own wallet)
  ├─ encrypts your moves: slate, blade, task score, shop order
  └─ decrypts only what is yours: role, partners, relics, cSILVER balance
        │
Game server ── runs the bots' wallets and pays seats' gas; never holds your key
        │
Hollowmere.sol + HollowmereSilver.sol (ERC-7984) on Sepolia
  ├─ encrypted deal, vote tally, night, relics, Séance, shop
        │
Zama FHE coprocessor + KMS
  ├─ computes on ciphertexts
  └─ signs each public verdict; the contract checks the proof before acting
        │
Proof page (/?proof) ── re-reads every game from Sepolia and checks it
```

**Public:** the phase, who was banished, who died, the winner, and (at the end) every role. **Private:** your role, your vote, the Hollow's target, relics found, silver balances.

## Trust model

**What is always guaranteed:** nobody chooses the deal, not even the developer; every vote and every night is counted under encryption by the contract; no other player and no observer of the chain can read a role, a vote, a target, a relic or a balance; every verdict carries a KMS proof the contract checks, and the proof page re-checks every game.

**What the game runtime is trusted with:**
- **Who runs the castle.** In solo games your tab simulates the bots, so it holds their roles (like the AI's cards in a single-player game). With friends, the host's tab runs the castle and learns each friend's role; each friend's tab gets only their own (a Hollow also gets their partners). Each person still decrypts their own letter with their own key.
- **Values the browser reports.** Room-task scores and silver collected come from the browser. The contract caps them (a score at 3, so a false claim gets at most the published 50% relic odds and a Hollow gets nothing; silver at 250 a day), and a full task bar ends the game in the castle, not on chain. The chain still enforces stock, one item each, Hollow-only weapons, and payment for every item.
- **The network.** Voice is browser-to-browser audio with a public STUN server only. A sealed table's bots take orders only from the tab that opened it, and friends' rooms are keyed so nobody can post as another seat.

Every design call behind these lines is in [the decision log](design/decision-log.md).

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

Keepers win when every Hollow is banished, or when the castle's task bar fills. The Hollow win when they equal the Keepers. The task bar is the Keepers' clock against the Hollow: when the night kills are winning, honest work can still save the castle, and Hollow sabotage (floods, poison) is how they slow that clock. Everything else (relics, the shop, the red letter) is a tool for reading or fooling the table, never a way to win.

### Optional depth

None of this is needed to play or to judge the core loop. It is there for players who come back.

**Silver and the shop.** Everyone starts with 10 silver. Glowing coins lie in rooms and halls (walk over them); a coin purse gives 15 if you stand still on it for two seconds. Spend at the Steward in the Great Hall, or from the ◉ SHOP chip in the top bar:

| Item | Who | Price | How it works |
|---|---|---|---|
| Shield | Keeper | 20 | Automatic: turns the next blade (a dagger by day, or the ritual while you're in bed), then breaks |
| Antidote | Keeper | 20 | Automatic: the first poisoned station you work can't kill you |
| Dagger | Hollow | 25 | `K` (or STAB) beside a lone guest with nobody watching; one daytime kill a day at most |
| Poison | Hollow | 20 | `P` (or POISON) at a room's station with nobody beside you; the next guest to work it dies |

In sealed games silver is **cSILVER**, an ERC-7984 confidential token in your own tab's wallet: each day's silver is minted to you and the shop burns its price, under encryption, at the Round Table. The top bar shows what you can spend now; the ITEMS button shows your on-chain balance (readable only with your key) and everything you carry. Gold is only the castle's task bar; a missed flood costs it 25.

**The Séance** (sealed games): a perfect first-try score on the Dungeon task earns it, once a game. Name 1 to 3 guests and the contract answers, for your key alone, whether any of them is Hollow. Nobody sees whom you asked.

**Why FHE.** Cards and dice can be hidden by a server. A social-deduction game needs the referee to judge the deception without learning who the deceivers are. Here the contract is that referee: the chain and the other players can't inspect any encrypted game state. (In solo and host mode the local game runtime is trusted; see [Trust model](#trust-model).)

## Proof: check every claim yourself

| Claim | Number | Check it |
|---|---|---|
| Every game on the contract matches its proofs | [all games, one page](https://hollowmere-fhe.duckdns.org/?proof): each verdict's KMS proof, each ended game replayed against its decrypted roles | `cd app && node --experimental-strip-types tools/verify.ts all` |
| The deal is fair | 5,000 encrypted deals on the FHE mock: every one has exactly 2 Hollow, and each of 9 seats came up Hollow 1,058–1,145 times against 1,111 expected (chi-square 4.64 on 8 df; a fair deal fails only above 26.1) | `cd chain && DEALS=5000 npx hardhat test test/FairDeal.ts` |
| Neither side is favoured, and the Hollow bite | 10,008 simulated games, 7 to 15 guests (the deployed contract seats 7 to 12; the simulator also stress-tests larger tables): Keepers win 49.0%, the Hollow 51.0%; every table size between 44.2% and 53.1% for the Keepers. The ritual kills on night one in 52–87% of games, depending on table size | `cd app && node --experimental-strip-types tools/balance.ts` · [report](design/balance.md) |
| No fixed strategy beats playing well | Random slates, never chalking, following the loudest accusation and killing your loudest accuser all win less than reading the table (Keeper 34–40% vs 48.8%, Hollow 6–22% vs 50.5%) | same report |
| Tests | 43 contract tests (mock FHEVM, HCU budgets, fair deal, the cSILVER token, randomized slates and shopping checked against a plain count), 48 engine and world tests, 2 relay tests, 5 end to end; CI runs them on every push | see Tests below |

![The proof page: every game re-checked, 0 mismatches](app/public/media/shots/proof.jpg)

**The proof page** ([/?proof](https://hollowmere-fhe.duckdns.org/?proof), no wallet) reads every game on every Hollowmere contract straight from Sepolia: each verdict's proof transaction, then Zama's KMS public decryption of the roles, then checks each banishment and the winner against them. A single game: [`?verify=37`](https://hollowmere-fhe.duckdns.org/?verify=37&c=0xA08FaC99927dCB21c34b27905d24A02d48B15128) or [`?verify=45`](https://hollowmere-fhe.duckdns.org/?verify=45&c=0xA08FaC99927dCB21c34b27905d24A02d48B15128) (both on the first contract); every Chronicle links its own.

- **Contract:** [`0xd148b5f967FA9A15726dbf541d2dfcC3267028E2`](https://sepolia.etherscan.io/address/0xd148b5f967FA9A15726dbf541d2dfcC3267028E2#code), source verified (also on [Blockscout](https://eth-sepolia.blockscout.com/address/0xd148b5f967FA9A15726dbf541d2dfcC3267028E2)). Deployed from commit [`4d62128`](https://github.com/HarshAnand1900/hollowmere/commit/4d62128); the contract source is unchanged since. Earlier contracts are listed in `app/public/chain.json` and still verify.
- **Silver:** the castle's coins are **cSILVER**, an [ERC-7984](https://docs.openzeppelin.com/confidential-contracts) confidential token (`chain/contracts/HollowmereSilver.sol`, OpenZeppelin `ERC7984`). Address: [`0xc26a46a58D736fF73bb409Aa48979F17e800C260`](https://sepolia.etherscan.io/address/0xc26a46a58D736fF73bb409Aa48979F17e800C260#code), source verified (also on [Blockscout](https://eth-sepolia.blockscout.com/address/0xc26a46a58D736fF73bb409Aa48979F17e800C260), which shows it as a confidential token). Etherscan labels it ERC-20 because it has no ERC-7984 type; balances are encrypted, so its activity is under Events (`ConfidentialTransfer`), not Token Transfers.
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
| Silver (**cSILVER, ERC-7984**) | `euint64` balance in an OpenZeppelin `ERC7984` token. Each day's silver is minted to your wallet (capped at 250 a day under encryption); the shop prices your order under encryption and burns it in one go, all or nothing | The holder only | Never. Players can also pass silver to each other with confidential transfers |
| Lantern relic (`lit`) | `euint8`: the contract reads one guest's role for the Lantern's holder | The holder only | Never |
| Séance (`spirit`) | encrypted bitmask of 1 to 3 seats in, `euint8` out (none, or at least one Hollow) | The asker only | Never |

Outcomes are computed with `select`, `and`, `or`, `eq`, `add`, `gt`, `min` and `max`, never with an `if` on a secret. **Every seat sends one move per phase, Keepers included** (dummies where needed), so who sent what leaks nothing. Results are marked publicly decryptable, and the contract checks the KMS proof with `FHE.checkSignatures` before acting on them.

**Relics: public odds, private results.** A room task scored 0–3 rolls `FHE.randEuint8()` against the published table `relicOdds` (0%, 12.5%, 31%, 50%). Only the finder can decrypt what turned up. A Hollow's roll is zeroed under encryption, so faking tasks can't be spotted from the chain. A **Ward** stays encrypted on chain and turns one blade; the table only ever sees "the door held".

## Cost and speed

FHE work per transaction, measured by the contract's budget test at the worst case (12 seats, everyone shopping, a recruit on the close). Zama's limit is 20M HCU per transaction.

| Call | HCU | Who sends it |
|---|---|---|
| `createGame` (encrypted deal) | 14.95M | the server, once |
| `submitDay` / `submitDayFor` (slate, candles, silver, shop order) | 7.02M / 7.17M | each seat / the bot runner |
| `closeDay` (tally, banishment, shop) | 10.19M | the runner |
| `submitNight` (blade, red letter) | 4.19M | each seat |
| `closeNight` (blade, altar, Wards) | 13.51M | the runner |
| `searchRoom` (relic roll) | 0.32M | the searcher |
| `seance` | 2.92M | the asker |
| `raiseLantern` | 0.22M | the holder |

**Speed on Sepolia:** sealing a table takes about a minute. Every verdict shows in the castle at once, and its KMS proof lands on chain a few minutes later, behind the play. Re-measure: `cd chain && npx hardhat test test/Hollowmere.ts --grep "HCU budget"`.

## Run it locally

You need Node 24 (CI uses it; the tools need `--experimental-strip-types`) and npm.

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

On Sepolia the server needs `DEPLOYER_KEY` in `chain/.env` to fund each seat's gas: copy [`chain/.env.example`](chain/.env.example). Keys never reach the browser.

## Tests

[CI](.github/workflows/ci.yml) runs the contract and engine suites, the type check and the build on every push.

| Suite | Count | Command |
|---|---|---|
| Contract on the mock FHEVM, including HCU budgets, a fair-deal check, the cSILVER token, and randomized days, nights and shopping checked against a plain count | 43 | `cd chain && npx hardhat test` |
| Game engine and castle world, including table balance and a friend leaving mid-night | 48 | `cd app && npm test` |
| Room relay: a per-address stream cap, keyed ids, a friend's action reaching only the host | 2 | `cd app && npm test` |
| End to end against a running chain, including the stand-in rule for a friend who left | 5 | `cd app && npm run test:chain` (needs `npm run chain` and `npm run dev`) |

More: `design/contract-design.md`, `design/zama-integration.md`, `design/decision-log.md` (every design call, D1–D64), `design/balance.md`.

Optional AI voices for the bots: put your own `GEMINI_API_KEY` in `app/.env.local`. The key stays on the server.
