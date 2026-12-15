# Hollowmere: guide for judges

Hollowmere is a castle social-deduction game. A few guests are secretly **Hollow** and kill at night; the rest are **Keepers** who must find them. Every secret lives on chain under **Zama FHE**: the deal, every vote, every night move, the relics. The contract decides who is banished and who dies **without ever seeing a role or a vote**, and each decision comes with a Zama KMS proof that anyone can re-check.

| | |
|---|---|
| Play (no wallet, no faucet) | https://hollowmere-fhe.duckdns.org |
| This guide, as a page | https://hollowmere-fhe.duckdns.org/?judge |
| How to play, from zero, with pictures | https://hollowmere-fhe.duckdns.org/?guide |
| Every game, re-checked live | https://hollowmere-fhe.duckdns.org/?proof |
| One game, line by line | `https://hollowmere-fhe.duckdns.org/?verify=<game id>` |
| Silver token (ERC-7984, source verified) | cSILVER: [`0xc26a46a58D736fF73bb409Aa48979F17e800C260`](https://sepolia.etherscan.io/address/0xc26a46a58D736fF73bb409Aa48979F17e800C260#code) · [Blockscout](https://eth-sepolia.blockscout.com/address/0xc26a46a58D736fF73bb409Aa48979F17e800C260) |
| Contract (Sepolia, source verified) | [`0xd148b5f967FA9A15726dbf541d2dfcC3267028E2`](https://sepolia.etherscan.io/address/0xd148b5f967FA9A15726dbf541d2dfcC3267028E2) |
| Demo video | [YouTube](https://youtu.be/xMibvoRz80Q) · [X](https://x.com/harsh1900h/status/2132535377647038489) |

**What to look for in five minutes:** one proof cycle. Private role → room task with a private relic roll → encrypted vote → KMS-proven banishment → encrypted night → KMS-proven victim. Silver, the shop, relics and the Séance are optional depth; skip them on a first game.

Desktop with a keyboard is best. Phones work (drag to walk, on-screen buttons).

---

## The bounty's requirements, and where each one is

| Requirement | Where |
|---|---|
| A functioning game on the Zama Protocol | `Hollowmere.sol` on FHEVM: the deal, slates, nights and relics are all encrypted |
| Deployed on Sepolia | the contracts above, source verified |
| ERC-7984 confidential tokens | silver is **cSILVER** (`HollowmereSilver.sol`, OpenZeppelin `ERC7984`) |
| Could not exist on a transparent chain | README, "Would it break if it were public?" |
| Smart contract + frontend | `chain/` and `app/` |
| Clear documentation | README, this file, the [judge page](https://hollowmere-fhe.duckdns.org/?judge), [How to play](https://hollowmere-fhe.duckdns.org/?guide), `design/` |
| 3-minute video | [on YouTube](https://youtu.be/xMibvoRz80Q) · [on X](https://x.com/harsh1900h/status/2132535377647038489) |

## Pick your path

| Time | What to do | What it shows |
|---|---|---|
| **3 min** | Watch the demo video, then open [Every game](https://hollowmere-fhe.duckdns.org/?proof). | Every game on the contract, re-read from Sepolia and re-checked in your browser: verdicts proven, ended games replayed against the KMS-decrypted roles, 0 mismatches. |
| **10 min** | Play one day: letter → a task → the Round Table → a verdict with its **proof ↗** link. Then open the game's verify page. | Private deal, private votes, a proven verdict, a banished role that stays sealed. |
| **25 min** | Play a whole game to the Chronicle, then verify it. | All of the above, plus nights, relics, and the final public reveal replayed against every verdict. |

**Do I need a judge mode?** No. You play the same game everyone plays; bots fill the empty seats so one person can play alone. A special mode would make you wonder whether it's the same game you're judging.

---

## One game, step by step

Each step: what you do, what the contract does, and what to look for.

### 1. Enter the castle
- **You:** ENTER THE CASTLE → **QUICK PLAY** → pick a guest → take your seat.
- **On chain:** a wallet is made and funded inside your tab. `createGame` seats you and every bot, one wallet per seat.
- **Look for:** the *sealing* screen. It takes about a minute while Sepolia takes the deal. The Steward gives a short tour meanwhile.

### 2. Open your letter
- **You:** click the wax seal.
- **On chain:** roles were dealt with `FHE.randEuint16` (a shuffle under encryption), so nobody picked them, not even the host. Your tab decrypts **only your own** role with your own key (EIP-712 user decryption).
- **Look for:** Keeper ("the page is blank") or Hollow (a red letter naming your partners, read from an encrypted bitmask). The top bar shows the game number (`#N`).

### 3. Work the day
- **You:** walk four floors (`WASD`, `E` to use, `G` walks you to your next task), play room tasks, pick up silver, buy from the Steward.
- **On chain:** a task score asks `searchRoom` for a relic. The contract rolls `FHE.randEuint8` against the public odds table `relicOdds` (0 / 12.5 / 31 / 50%). A Hollow's roll is zeroed under encryption, so faking tasks can't be spotted from the chain.
- **Look for:** a relic (Ward, Vote Seal, Lantern, Silver) that only you can read. The Lantern (`raiseLantern`) asks the contract an encrypted question; only the asker can decrypt the answer.

### 3b. Silver and the shop
- **You:** grab stray coins and purses, buy from the Steward (`E` beside him, or the **SHOP** chip in the top bar).
- **On chain:** your silver is **cSILVER, an ERC-7984 confidential token**. Each day move mints that day's silver to your wallet (capped at 250 a day under encryption). The shop prices your order under encryption and burns it in one call, paid in full or not at all.
- **Look for:** the Items drawer's "cSILVER in your wallet" line, read with your key, and the token's page on Etherscan.

### 4. Watch the halls
- **You:** three bells a day record who stood where. Hollow can stab unseen (`K`), poison stations (`P`), bar doors (`B`) or flood the castle (`F`).
- **On chain:** nothing; this is the evidence you argue from.
- **Look for:** the Bell Board in the Clock room, hatch sightings, red candles going missing.

### 5. The Round Table
- **You:** give an alibi, talk (type with `ENTER`, or hold `V` with friends), chalk a name on your slate.
- **On chain:** every slate is encrypted in the tab and sent with `submitDay`. The contract adds them without reading one. **Every seat sends a move, Keepers included**, so who sent what leaks nothing.
- **Look for:** slates turn face down. No player reads another's slate: each is encrypted in its own tab, and the chain only ever adds them up.

### 6. The verdict
- **On chain:** `closeDay` marks the result for public decryption; `resolveDay` accepts it only with valid KMS signatures (`FHE.checkSignatures`). Only the banished seat comes out; **their role stays sealed** until the game ends.
- **Look for:** the top-bar chip turns **PROVEN ✓**, and the verdict has a **proof ↗** link to the Sepolia transaction that carried the signed decryption.

### 7. Night
- **You:** Keepers sleep (`E` at your bed) or sneak the halls. The Hollow pick a victim at the Turret altar.
- **On chain:** the blade, the red candles on the altar and any Ward go in encrypted via `submitNight`; `closeNight` / `resolveNight` weigh them under encryption and prove only who died, or that the door held.
- **Look for:** a scream, or a door that held. A red letter may arrive: the Hollow trying to turn you.

### 8. The Chronicle
- **You:** play until one side wins.
- **On chain:** at game over every role is publicly decrypted by the KMS. The Chronicle reads each role back from the contract and checks it against what the castle showed.
- **Look for:** every seal breaks at once (who was Hollow, who voted for whom), each day and night with its proof link.

---

## Check it yourself

1. **Every game:** [`/?proof`](https://hollowmere-fhe.duckdns.org/?proof). It reads every `GameCreated`, `SlateResolved`, `NightResolved` and `GameOver` event from a public Sepolia RPC. Then, for each ended game, it asks the KMS to publicly decrypt the roles and replays each banishment and the winner against them. No wallet and no game server are involved. Earlier contract deploys are included and marked.
2. **One game:** click any card, or open `/?verify=<id>`. Each line links its transaction.
3. **From a terminal:**
   ```bash
   cd app && node --experimental-strip-types tools/verify.ts all   # or a game id
   ```
4. **On Etherscan:** each game is `createGame`, then `submitDay` / `closeDay` / `resolveDay`, and the night equivalents.

---

## What stays secret, and who can read it

| Secret | Lives as | Who can read it | What comes out |
|---|---|---|---|
| Your role | `ebool` per seat | you, with your key | nothing, until game over |
| Hollow partners | `euint16` bitmask (a Keeper's is 0) | each Hollow, for themselves | nothing |
| Your slate (vote) | `euint8` per seat, added homomorphically | nobody, ever | only the banished seat |
| The banished guest's role | stays encrypted | nobody | revealed at game over |
| Night blade, candles, Wards | encrypted inputs | nobody | only who died, or that the door held |
| Relics, Lantern | encrypted results | the player who asked | nothing |
| Séance (earned by a perfect first Dungeon task) | 1 to 3 seats in, encrypted; "none" or "at least one Hollow" out | the asker only | nothing; nobody sees whom you asked |
| Red letter (recruit) | `ebool` | the one who got it | nothing; only its effect |
| Your silver | **cSILVER, an ERC-7984 confidential token** (`euint64` balance) | you, with your key | nothing; the shop burns its price under encryption, all or nothing |

The full map with types is in the [README](README.md#fhe-map).

---

## Honest limits

- **In solo games, the bots think in your tab.** To walk and accuse like people, the bots need their own roles, so a solo player who opens dev tools can read them. That only spoils your own game, like reading the AI's cards in single-player. It can't change any outcome:
  - the deal is random on chain;
  - every verdict is the contract's, with a KMS proof;
  - `/?proof` re-checks all of it.

  With friends, each human decrypts only their own letter with their own key. The host's tab runs the castle, so it learns every role; each friend's tab gets only its own (a Hollow also gets their partners) until the game ends.
- **Silver is reported by the browser** too. The contract caps it at 250 a day, which stops absurd claims but not a determined cheat (a side's whole kit costs less). The chain still enforces stock, one of each item, Hollow-only weapons and payment in full.
- **Task scores come from the browser.** They set relic odds and fill the castle's bar, so a Keeper win by the bar is decided in the castle, not on chain. On `/?proof` those games show as **SEALED** (the contract never ended them, so their roles stay encrypted). Verdicts, deaths and the final roles of contract-ended games are on chain.
- **Testnet speed.** Sealing a table takes about a minute. Solo nights resolve at once in the castle, and their proof lands in the background.
- **Voice chat** is browser-to-browser (WebRTC, STUN only). On some strict networks two players may not hear each other; typing always works.

---

## Playing with friends

1. Sign in (Google or your own wallet) → your lobby → **HOST A TABLE**. You get a four-letter room code and a link.
2. Friends open the link, or choose ENTER THE CASTLE → **HAVE A ROOM CODE?** Each friend's own wallet is seated on chain.
3. Bots fill every empty chair.
4. Voice opens at the Round Table once two humans sit at it: hold `V` (or HOLD TO TALK), or flip the mic switch in the TABLE TALK header. In a solo game, voice stays off because bots can't hear.
5. **To test it alone:** open the site in two browsers (or a normal and a private window), host in one, join the code from the other, and talk at the Round Table.

---

## Code map

| Where | What |
|---|---|
| `chain/contracts/Hollowmere.sol` | The game contract: deal, slates, nights, relics, Lantern, the shop, KMS-checked resolution |
| `chain/contracts/HollowmereSilver.sol` | cSILVER, the castle's coins as an OpenZeppelin ERC-7984 confidential token |
| `chain/test/` | Contract tests (41), including a fair-deal chi-square test and the token |
| `app/src/engine.ts` | Game rules, shared by the castle and the bots |
| `app/src/chain/` | FHE client: encrypting moves, user and public decryption, the sealed table |
| `app/src/verify.ts` | The `?proof` and `?verify` checks (also run by `app/tools/verify.ts`) |
| `app/tools/balance.ts` | The 10,000-game balance simulation (`design/balance.md`) |
| `app/test/` | Engine and world tests |
| `design/decision-log.md` | Every design decision, numbered |

---

## Troubleshooting

- **Sealing seems slow:** Sepolia plus the FHE coprocessor take about a minute. The Steward's tour runs meanwhile.
- **`/?proof` takes a while:** it reads every block of every deploy (four so far) from a public RPC, then asks the KMS for each ended game. A live progress bar shows each step. Going back to it in the same visit is instant.
- **No sound:** music starts with your first click or key press (browsers block sound before that); the ♪ button turns it off or on.
- **Mic not working with friends:** allow the microphone when the browser asks, or type instead.
