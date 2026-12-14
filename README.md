# Hollowmere

**A walkable pixel-art castle where some guests are secretly Hollow, and the secrets live encrypted on Zama's FHEVM.**

Every guest gets a sealed letter: Keeper or Hollow. By day you walk the castle, do room tasks, read the ledgers and watch who lingers by the red candles. At the Round Table you accuse, defend and chalk a slate. At night the Hollow carry candles to the altar and choose a blade. The contract deals the roles, counts the votes and weighs the blade **under encryption**, then publishes only the verdict, with a KMS proof checked on chain.

- **Play:** https://hollowmere-fhe.duckdns.org (no wallet needed; the house pays the gas; also at https://16-179-118-232.sslip.io)
- **Contract (Sepolia):** [`0xF169C618A5F511363B1c6e49890EA02EAe6D36f3`](https://sepolia.etherscan.io/address/0xF169C618A5F511363B1c6e49890EA02EAe6D36f3#code), source verified on Etherscan (also on [Blockscout](https://eth-sepolia.blockscout.com/address/0xF169C618A5F511363B1c6e49890EA02EAe6D36f3)).
- **Code:** `chain/contracts/Hollowmere.sol` (the contract), `app/` (the game)
- **Verify a finished game, no wallet:** [game #37](https://hollowmere-fhe.duckdns.org/?verify=37) · [game #45](https://hollowmere-fhe.duckdns.org/?verify=45). The page reads every verdict's proof transaction from Sepolia, asks Zama's KMS to publicly decrypt the roles, and checks each banishment and the winner against them. Same check in a terminal: `cd app && node --experimental-strip-types tools/verify.ts 45`. Every Chronicle links its own game's page.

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

1. **Open the link** → ENTER THE CASTLE → *Alone, with the house* → *Quick play* → pick a guest → TAKE YOUR SEAT. A wallet is made in your tab and the table is sealed on Sepolia. That takes about a minute; the Steward gives you a tour meanwhile, or skip it.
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
| Blade (`chalk`; the `guarded` vigil input is kept but always empty: the game has no door guarding) | `euint8` / `ebool` | Nobody | Only "who died" or "a Ward held" |
| Candles on the altar (`altar`) | `euint8` | Nobody | Only whether the blade can fall |
| Relic found (`relic`, `found`) | `euint8`, rolled with `FHE.randEuint8` against public odds | The finder only | Never |
| Red letter (`lettered`, `join`, `letterOk`) | `ebool`; even whether the letter is open is encrypted, since banished roles are | The lettered seat | Never; only its effect |
| Séance (`spirit`) | the question is an encrypted `euint16` seat mask (1–3 guests, living or gone); the answer an `euint8` | The asker only | Never. Once a game for every guest, so asking says nothing about your role |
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

| Suite | Count | Command |
|---|---|---|
| Contract on the mock FHEVM, including HCU budgets | 34 | `cd chain && npx hardhat test` |
| Game engine and castle world | 32 | `cd app && npm test` |
| End to end against a running chain | 4 | `cd app && npm run test:chain` (needs `npm run chain` and `npm run dev`) |

## Honest limits

- **Solo games simulate the bots in your tab.** Their walking and table talk depend on their roles, so your browser holds them, like peeking at the AI's cards in a single-player game. The chain still guarantees what matters: nobody chose the deal, every vote and blade is counted under encryption, the bots' wallets can't read your role, and the final reveal is KMS-proven.
- **With friends, the host's tab runs the castle**, so it learns each friend's role. Each friend still decrypts their own letter with their own key, and every verdict comes from the contract.
- **Room-task scores are reported by the browser.** The contract caps them at 3, so a false claim gets at most the published 50% odds, and a Hollow gets nothing whatever they claim.
- **The Ward and Lantern relics act on chain.** The Vote Seal and Silver are drawn privately on chain, but the game applies their effects.
- **Friends games still wait at night** while the chain weighs it: the host's tab can't know a friend's encrypted night move (a Hollow friend's mark, a red-letter answer) in advance, so only solo nights are instant.
- **Instant nights need to know which bots hold a Ward.** The server runs the bots' wallets, reads that at dawn and tells the castle. The contract still decides the night, and the castle's result is checked against it.
- Voice is browser-to-browser audio with a public STUN server only; two players behind strict networks may not hear each other.

More: `design/contract-design.md`, `design/zama-integration.md`, `design/decision-log.md`, `GAME_DESIGN.md`.

Optional AI voices for the bots: put your own `GEMINI_API_KEY` in `app/.env.local`. The key stays on the server.
