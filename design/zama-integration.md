# Hollowmere × Zama: full integration design

Researched 2026-12-13 against the live docs (FHEVM Solidity API, ACL + delegation, `@zama-fhe/sdk`, OpenZeppelin
Confidential Contracts / ERC-7984, the Season 5 bounty page). Each item says what it is in Zama terms, what it becomes in
the game, and why a judge should care.

## 0. What the judges score (bounty page, verbatim criteria)

| Criterion | Their question | Where Hollowmere answers it |
|---|---|---|
| Gameplay / UX | "Does it make working with encrypted state feel simple?" | §3.1 session-key delegation, §3.7 in-world copy |
| Confidentiality design | "Would the game break if the state were public?" | §2 table, §3.2 sealed purses |
| Fairness | "Is randomness generated onchain and can players verify the outcome?" | §3.3 deal + relic odds, §3.6 Chronicle |
| Functionality | "Does the game work end-to-end on Sepolia? Can a full round be played and verified?" | §4 Sepolia plan |
| Code quality | "clean, well-tested, documented" | tests per item, CLAIMS labels |

"FHE working is the entry ticket, not the goal." So each feature below must change how the game *plays*, not only
how it's stored.

## 1. What we use today (`chain/contracts/Hollowmere.sol`)

| Zama feature | Used for |
|---|---|
| `ebool`, `euint8`, `euint16` | role, votes, tallies, Hollow mate mask |
| `FHE.randEuint16` + `rem` | the deal (who is Hollow) |
| `fromExternal` + input proof | sealed slates (vote + alibi), night blade/vigil/letter |
| `select / and / or / eq / gt / min / max` | tallies, argmax with tie, blade vs ward, recruit |
| `allow / allowThis` | each seat reads only its own role and mates |
| `makePubliclyDecryptable` → `publicDecrypt` → `checkSignatures` | dawn and dusk verdicts, end-of-game reveal |
| EIP-712 user decryption | the player's own role in the tab |

That covers the core. The gaps: no confidential token, no delegation, no encrypted odds, no selective one-viewer reveal,
and the bot roles leak to the browser (§3.0).

## 2. Would the game break if the state were public?

| Secret | If public | Encrypted as |
|---|---|---|
| Who is Hollow | No game | `ebool role[seat]` |
| Who the Hollow chalk at night | The victim hides; the Keepers know the killers | `euint8 blade` per Hollow, combined under FHE |
| Each slate (vote) | Bandwagons and revenge; Hollow coordinate openly | `euint8` ballot, only the tally is decrypted |
| **Purse balances (new)** | A Hollow's secret stipend shows up as wealth → role leak | ERC-7984 `euint64` |
| **Relic draws (new)** | Everyone knows who holds the Lantern / Ward | `euint8` relic, readable by the holder only |
| **Investigations (new)** | The Seer's discovery is broadcast | `ebool` answer, `allow`ed to the Seer only |

## 3. Integration items, in build order

### 3.0 Close the bot-role leak (prerequisite, no new Zama feature)
Today `/api/sealed/new` returns `botRoles` and `botMates` to the browser, so dev tools show the Hollow. Fix: the bot
runner keeps those maps and decides the bots' night and day moves server-side. The browser only gets what the chain
publishes. Without this the "nobody can peek" claim is false, and the judges have caught overstated claims before.
Test: the integration test asserts that no response from `/api/sealed/*` contains another seat's role.

### 3.1 Session keys + delegated decryption: no wallet popups mid-game
- **Zama:** user-decryption delegation, via `IACL.delegateForUserDecryption(delegate, contract, expiry)` from the
  player's wallet, or `sdk.delegations.delegateDecryption`. Expiry must be ≥ 1 h.
- **Game:** at "Enter the manor" the player signs once and delegates decryption for the Hollowmere contract to a
  session key held in the tab, for 2 h. After that, the role card, relics, purse and Seer answers decrypt silently.
  Revoke on game end.
- **Why it scores:** the bounty explicitly asks that encrypted state "feel simple". It's also the newest protocol
  feature (SDK 3.1+). Few entries will use it.
- **Test:** mock-chain test that the delegate decrypts the player's role and a stranger is refused.

### 3.2 Sealed purses: an ERC-7984 Hoard
- **Zama:** OpenZeppelin `ERC7984` (`@openzeppelin/confidential-contracts`, `fhevm/solidity` 0.11.1 compatible).
  A game token **HOARD** minted by the game contract.
- **Game:**
  - Each guest's coins become a confidential balance. Room tasks pay into it (the Keepers' shared Hoard target is the
    sum, publicly decrypted only at milestones).
  - **The Hollow get a hidden stipend each night** (`FHE.select(isHollow, stipend, 0)` minted to every seat, so every
    seat gets a transfer and the amounts look alike). Wealth can't reveal a role, which is the whole point.
  - **Bribes:** at the table, any guest can slip coins to another (`confidentialTransfer`). The receiver sees the
    amount, nobody else does. The Hollow buy silence, and the Keepers can fake a bribe to bait them.
  - End: payout is a confidential transfer of each winner's share; the end screen decrypts "your share" for you only.
- **Why it scores:** uses the standard the bounty pays out in (cUSDT is ERC-7984) and makes "game breaks if public"
  concrete. A stretch option: wrap Sepolia test cUSDT for a real buy-in. Keep that optional so play stays free.
- **Test:** balances stay private to the holder; a Hollow's balance is indistinguishable in size class after N nights.

### 3.3 Encrypted relic odds: provable odds, private result
- **Zama:** bounded `FHE.randEuint8(256)` (bound must be a power of 2), `lt`, `select`.
- **Game:** a room task's score (client-reported, contract-capped 0–10) sets public odds: `relic = rand < 25·score`.
  The relic (Lantern: see one night visitor; Ward: block one blade; Quill: read one sealed slate) is an `euint8`
  `allow`ed only to the finder. **The Hollow's score is multiplied by 0 under FHE**, so they can fake tasks and
  nobody can tell.
- **Why it scores:** this is the bounty's own example ("odds that are provable but results that are private").
- **Fairness note:** for the deal, replace `rand16 % n` with a draw from a power-of-2 range plus a documented bias bound
  (with n ≤ 9 and 16 bits, bias < 0.02%). State it in CLAIMS.
- **Test:** odds table holds over 2k mock draws; a Hollow never gets a relic; only the finder can decrypt.

### 3.4 The Seer: a one-viewer reveal
- **Zama:** `FHE.eq` on the role plus `FHE.allow(answer, seer)`, and nothing else. Tests also check
  `isAllowed(answer, other) == false`.
- **Game:** one Keeper per game is dealt a hidden Seer flag. Once per game at night they ask "is X Hollow?" The answer
  exists only for them. Their claim at the table is trusted or not, which is good table drama.
- **Why it scores:** shows ACL as a game mechanic, not plumbing.

### 3.5 The Audit Seal and the Quill: reading one slate
- **Zama:** `FHE.allow(ballot[target], holder)` on an existing handle.
- **Game:** the existing Audit Seal milestone and the Quill relic grant read access to one other seat's slate. Today
  the seal is engine-only; this moves it on chain.

### 3.6 The Chronicle as a verifiable record
- **Zama:** `FHE.isPublicDecryptionResultValid` (view) on stored handle + cleartext + proof triples.
- **Game:** each Chronicle line (deal, each verdict, each death, the final reveal) carries its tx link and a ✓ that the
  browser re-checks with the view call, so a judge verifies the whole game without trusting our server.
- **Test:** a tampered cleartext fails the ✓.

### 3.7 Honest in-world waits
Each FHE round-trip gets copy with real timing ("The candles gutter while the manor decides… about 15 s"), and every
🔒 opens a Steward line built from the ACL: who can read this, and when it opens to all.

## 4. Sepolia
1. Deployer wallet funded with Sepolia ETH, plus `$ZAMA` from `faucet.testnet.zama.org` if the relayer needs it.
2. `ZamaEthereumConfig` already selects Sepolia addresses. Deploy, write `chain.json`.
3. The browser uses the real relayer through `@zama-fhe/relayer-sdk/web` (works today). Moving to the new
   `@zama-fhe/sdk` is optional: it's a beta, and the legacy SDK is still supported. Only switch if delegation (§3.1)
   needs it.
4. Run one full sealed game on Sepolia, record its tx links in the README.

## 5. HCU budget (20M per tx, 5M depth)
The night resolve (argmax over 9 seats with tie, blade vs ward, recruit) is the heaviest step. Measure each tx with the
mock's HCU report before adding relics and the Seer, and split resolve into two txs if it passes ~70% of either limit.

## 6. Deliberately not used
- **`eaddress`:** seats are already indexes; addresses would cost more HCU for nothing.
- **ERC-7984 Observer, Freezable, RWA extensions:** compliance features with no game meaning.
- **Contract-level delegation** (`FHE.delegateUserDecryption`): it can't delegate a contract's own handles, which is
  what we'd need. The EOA path in §3.1 covers it.
- **Real-money buy-in by default:** it adds wallet friction to a social game. Optional at most.

## 7. Build order and size

Status 2026-12-13: 3.3 built (D51; relic kinds became Ward, Vote Seal, Lantern, Silver, mapped onto the castle's
existing items). 3.0 scoped down (D52): the full fix needs a server-run castle; the limit is in the README.

| # | Item | Size | Main criterion |
|---|---|---|---|
| 1 | 3.0 bot-role leak | small–medium | Confidentiality (honesty) |
| 2 | 3.3 relic odds | medium | Fairness, bounty example |
| 3 | 3.2 sealed purses (ERC-7984) | medium–large | Confidentiality, "breaks if public" |
| 4 | 3.1 delegation session key | medium | UX "feels simple" |
| 5 | 3.6 verifiable Chronicle | small | Fairness, functionality |
| 6 | 3.4 Seer, 3.5 Quill | small each | Confidentiality as mechanic |
| 7 | §4 Sepolia | depends on funding | Functionality (required) |
