# Hollowmere

A walkable pixel-art castle and a social-deduction game: Keepers against the Hollow. You can play it in practice mode, which runs entirely in the browser, or as a **sealed game**, where roles, slates and the blade live encrypted on a Zama FHEVM contract.

## Run it

Practice mode (no chain):

```bash
cd app && npm install && npm run dev
```

Sealed mode: start the local FHE chain in one terminal. It runs a Hardhat node with Zama's mock FHEVM and deploys Hollowmere.

```bash
cd chain && npm install && npm run chain
```

Then start the game in a second terminal:

```bash
cd app && npm run dev
```

In the lobby, pick **SEALED · ZAMA FHE**.

## Tests

```bash
cd chain && npx hardhat test
```

That runs the contract's 23 unit tests on the mock FHEVM, including HCU budgets.

```bash
cd app && npm test
```

That runs the engine and world unit tests.

```bash
cd app && npm run test:chain
```

That runs the integration tests. They need `npm run chain` and `npm run dev` running; otherwise they skip.

## What FHE does here

See `design/contract-design.md` and decisions D47–D48 in `design/decision-log.md`:
- an encrypted deal;
- per-seat ACL, so bots can't peek either;
- slates and the blade counted homomorphically;
- only verdicts decrypted, with KMS proofs checked on chain;
- every role public at the end;
- **relics with public odds and private results:** a room task's score (0–3) rolls `FHE.randEuint8()` against a
  published table (`relicOdds`: 0%, 12.5%, 31%, 50%). Only the finder can decrypt what turned up. A Hollow's roll is
  zeroed under encryption, so faking tasks can't be spotted. A **Ward** is held encrypted on chain and turns one blade
  at night; the table only sees "the door held", never whether it was a vigil or a Ward.

### Honest limits
- **Solo sealed games simulate the bots in your tab.** Their walking, candle runs and table talk depend on their roles,
  so your browser holds those roles to run them. Someone reading the page's memory can see them: it's like peeking at the
  AI's cards in a single-player card game. The chain still guarantees what matters: the deal is random and nobody
  chose it, every vote and blade is counted under encryption, the bots' wallets can't read your role, and the final
  reveal is KMS-proven. Fixing this fully means running the castle on a server, or sealed multiplayer where every human
  holds their own key.
- **Multiplayer (unsealed) trusts the host's tab,** which referees the game and sends the full state to guests.
- **Room-task scores are reported by the browser.** The contract caps them at 3, so a false claim gets at most the
  published 50% odds, and a Hollow gets nothing whatever they claim.

Optional AI voices: put your own `GEMINI_API_KEY` in `app/.env.local`. The key stays on the dev server.
