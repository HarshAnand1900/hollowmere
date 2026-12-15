# Plan: silver as an ERC-7984 confidential token

Status: plan, not built. Goal: tick the bounty's "uses ERC-7984 confidential tokens" requirement with a token the game really needs, and fix the price mismatch found while planning.

## What exists today

- `Hollowmere.sol` keeps `euint16 purse[seat]` and `euint8 bag[seat]` per game.
- `submitDay` / `submitDayFor` carry `earned` (euint16, client-reported) and `order` (items to buy | used up << 4).
- `_shop` adds `earned` to the purse, then buys each ordered item that is in stock, affordable, and not already held. Daggers and poison also need `hollow`.
- The app sends the coins it has, so the contract can always afford what the castle sold (`g.chainCoins`, tested in `engine.test.ts`).

**Bug found while planning (fix it in the same redeploy):**

| Item | Contract `price()` | Engine |
|---|---|---|
| Shield | 20 | 20 (`SHIELD_COST`) |
| Antidote | 15 | 20 (`ANTIDOTE_COST`) |
| Dagger | 40 | 25 (`DAGGER_COST`) |
| Poison | 30 | 20 (`POISON_COST`) |

A Hollow holding 25–39 silver buys a dagger in the castle, but the contract refuses it without a word. Its `arms` count never rises, so a paid kill by day may not count on chain. This should be confirmed with a test first.

## Design

### 1. New contract `HollowmereSilver`
- `ERC7984` from `@openzeppelin/confidential-contracts` 0.5.3 (built for `@fhevm/solidity` 0.11.1). Name "Hollowmere Silver", symbol `cSILVER`, decimals 0.
- `game` address, set once by the deployer, then locked.
- `mint(address to, euint64 amount)`, game only: mints the day's earnings.
- `spend(address from, euint64 amount) returns (euint64 spent)`, game only: moves `amount` to the Steward (burn).
  - Built on ERC-7984's `_update`, which moves **all of it or nothing** under encryption.
  - Nothing is ever revealed, and an overdraft simply spends 0.
- Everything else stays standard ERC-7984:
  - `confidentialBalanceOf` (readable by the holder only);
  - confidential transfers between players;
  - operators;
  - the standard events, so explorers and wallets see a token.

**Why a game-only `spend` and not operators:** with operators, every seat (bots included) must send `setOperator(game)` before the first day. That is 7–12 more transactions while the table seals, and sealing already takes about a minute. The game is the only minter anyway, so letting it debit for the shop adds no new trust.

### 2. `Hollowmere.sol` changes
- Remove `purse[]`. Keep `bag[]` (items are game-scoped).
- In `_shop`:
  1. Cap `earned` at a daily maximum under encryption (`FHE.min`), so a dishonest tab can't mint 65,535 silver. The cap is set from the balance sim's highest real day, plus a margin.
  2. `silver.mint(seatAddr, earned)` (cast to `euint64`, `FHE.allowTransient` to the token).
  3. Compute `wanted` per item (in stock, not held, Hollow-only rule) and `cost = Σ select(wanted_k, price_k, 0)`.
  4. `spent = silver.spend(seatAddr, cost)`; `paid = FHE.eq(spent, cost)`.
  5. Apply the whole order only if `paid`: bag bits, stock and `arms`.
     - This is all-or-nothing per day instead of per item.
     - That's fine because the castle only orders what it could afford.
     - It means one token call per day per seat, not four, which keeps the transaction under the FHE complexity (HCU) limit.
- `price()` matches the engine: `[20, 20, 25, 20]`. A chain test asserts `price(k)` equals the engine constants, so they can't drift again.
- `purseHandle` is replaced by `silver()` (the token's address). `submitDay`'s ABI and every event stay the same, so `?proof` / `?verify` and the old games keep working untouched.

### 3. Economy: silver stays per game in the castle
- In the castle, each game still starts at `START_SILVER = 10`, and the Steward's welcome is minted at the first day's move. Balance is unchanged: `tools/balance.ts` needs no retune.
- The token balance persists in your wallet across games: an on-chain record of all the silver you have earned. It only acts as the shop's guard. Leftovers can make the guard looser, never stricter, so a legitimate purchase never fails.
- Carrying silver over into the next game (start with your wallet balance) would be a replayability feature. It changes balance, so it's left as a later option: decision log D56.

### 4. App
- `chain.json` gains `silver` (the token address). `client.ts` reads `confidentialBalanceOf(seat)` instead of `purseHandle` in `myPurse()`.
- Items drawer: "Your silver on chain: N cSILVER (ERC-7984)", with a link to the token on Etherscan.
- Chronicle and the `?verify` footer link the token. The judge page and guide "what stays secret" tables gain a row: **Silver: ERC-7984 confidential balance, only you can read it.**
- `server/sealed.ts` (bot wallets) needs no change: bots spend through the game.

### 5. Tests
- **Contract (`chain/test/Hollowmere.ts`), new:**
  - a day's earnings are minted to the seat, and only the holder can decrypt them;
  - a purchase spends exactly the price;
  - an order you can't afford buys nothing and spends nothing;
  - a Keeper's dagger order costs nothing;
  - `earned` is capped;
  - only the game can mint or spend;
  - two players can transfer silver to each other (standard ERC-7984);
  - `price(k)` equals the engine's costs;
  - a dagger bought with exactly 25 silver lets a paid kill through (the bug's regression test).
- Existing shop tests move from `purseHandle` to the token balance.
- App tests: `chainCoins` follows the new prices; `dayMoves` is unchanged.
- Before writing the rest, a spike measures `submitDay`'s FHE complexity (HCU) with the token call in the mock. If it's over the limit, the shop moves to its own transaction (`shop(id, ...)`) so the day move stays light.

### 6. Deploy (you run these; no secrets in chat)
1. `npx hardhat run scripts/deploy.ts --network sepolia` deploys `HollowmereSilver`, then `Hollowmere(silver)`, then `silver.setGame(hollowmere)`.
2. Verify both on Etherscan.
3. `chain.json`: the new `hollowmere` and `silver`. `0xF22c…` moves into `earlier`, so its games stay on `?proof`.
4. Build and restart the VPS as usual.
5. Play one full sealed game, buy something, and check the token's Etherscan page shows the transfers.

### 7. Docs
- README: an FHE map row, a requirements line ("ERC-7984: silver"), and the contract table.
- JUDGE.md, the judge page and the guide: the silver row, and a link to the token.
- `design/decision-log.md`: D56 (silver as ERC-7984, game-only spend, per-game economy, all-or-nothing orders).

## Order of work
1. A failing test that proves the price bug, then the HCU spike.
2. The token contract and its tests.
3. Wire `_shop`, fix the prices, all contract tests green.
4. App: balance read, Items drawer, links. App tests and build.
5. Docs.
6. Hand over the deploy and verify commands. You deploy, then play one sealed game as the end-to-end check.

## Progress
- Built: `HollowmereSilver.sol` (ERC-7984 cSILVER), `_shop` mints (capped at 250 a day) and spends through it, all or nothing; prices equal the engine's; `purse` removed. Game contract 23,404 bytes (limit 24,576).
- Tests: 41 contract tests pass (new: prices read from `engine.ts` + the 25-silver dagger kill, the daily cap, all-or-nothing orders, only the game mints/spends, player-to-player confidential transfer). `submitDay` 7.0M HCU of 20M. 46 app tests pass; whole sealed games pass end to end on a fresh local chain (the mock node runs out of memory after a few games on this machine, so each run starts a fresh one).
- App: `mySilver()` reads `confidentialBalanceOf` with the same user-decryption signature; the Items drawer shows "cSILVER in your wallet" after each Round Table.
- Deploy: `scripts/deploy.ts` deploys the token, the game, then `setGame`; writes `silver` into `chain.json` and both ABIs; prints both verify commands (Etherscan and Blockscout).
- Docs: README, JUDGE.md, the judge page, the guide, D56; CI workflow added.
- Left for you: deploy on Sepolia, verify both, update the README contract address, push, play one sealed game.
