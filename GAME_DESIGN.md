> **History, not the current rules.** This is an early design note, kept for the record. The game as built: the README (rules, FHE map, honest limits) and `design/decision-log.md`.

# HOLLOWMERE — Game Design Doc (v0.1, 2026-12-06)

> Working title. Original setting and names on purpose: we build *in the hidden-traitor genre*,
> not a copy of any TV show or board game. Don't use "The Traitors" branding anywhere.

**Pitch:** Seven guests are trapped in a drowned manor. Some of them are *Hollow*, and so far
nobody can tell who. That includes you, the other players and the developer. The chain knows,
and it will only tell at the end.

**Why it needs FHE (the judges' "would it break if public?" question):**
On a public chain every role, vote and night kill is readable from block 1, so the whole game
falls apart. In Hollowmere roles get dealt, change hands, are protected and are voted on while
encrypted. Players only see the outcomes. At the end the **Chronicle** decrypts everything and
replays it, which is also how anyone can check the game was fair.

---

## 1. Design pillars

1. **Solo-playable, multiplayer-capable.** Judges play alone. Any seat a human doesn't take
   goes to a **Shade**, an NPC the contract runs whose role is encrypted like everyone else's.
   The contract is the same for 1 human or 7.
2. **Unlock as you go.** Every Act adds one new mechanic, and every Chapter adds a new rule set.
   The player learns gradually and the game keeps changing (this is the "levels and story" ask).
3. **Ambiguity is designed in.** Every public event should have more than one hidden
   explanation. "Nobody died tonight" could mean a Ward blocked the kill, or it could mean the
   Hollow *turned* someone. That doubt is the fun, and FHE is what makes it possible.
4. **Everything gets revealed at the end.** The Chronicle replays every secret move. That's the
   fairness proof and the best moment in the demo.

---

## 2. Cast & roles

| Side | Name | Goal |
|---|---|---|
| Good | **Keeper** | Banish every Hollow, or name them correctly at the Reckoning |
| Evil | **Hollow** | Reach parity with the Keepers (Hollow ≥ Keepers alive), or survive the Reckoning |

- 7 seats: 2 Hollow + 5 Keepers (Chapter 1 uses 5 seats, 1 Hollow).
- Seat order is public. Roles are an encrypted `ebool isHollow[seat]`.
- **Shades** are 7 written characters (the Ferryman, the Widow, the Twins, the Organist…). Their
  names, portraits and dialogue lines are frontend flavor only. Their *behavior* is driven by FHE
  randomness inside the contract (see §6), so even the Shades' own logic never leaks a role.

---

## 3. Game structure

```
Lobby → [ Act I ] → [ Act II ] → [ Act III ] → Reckoning → Chronicle
           each Act = Night → Dawn → Day → Dusk
```

| Phase | What happens | Encrypted input | Public output |
|---|---|---|---|
| **Night** | The Hollow pick a target. Relics get used. Keepers get a Whisper | target, relic use | — |
| **Dawn** | Death is resolved | — | victim seat, or "no one" |
| **Day** | Everyone votes to banish | vote (seat index, weight) | — |
| **Dusk** | Tally is resolved, win check | — | banished seat (+ role in early chapters), "game over?" bool |

Any wallet can call `advance()` once a phase deadline passes, or as soon as all humans have
acted. In solo play the frontend calls it straight away, so the game feels turn-based with no
waiting.

### The Acts: what unlocks when

**Act I — Arrival** (core loop only)
- Night kill, a Whisper for every living Keeper, encrypted banish vote.
- A banished player's role is revealed (Chapters 1–2).

**Act II — The Vault Opens** (relics)
Each living player is dealt one encrypted relic. Nobody else knows who holds what.

| Relic | Holder | Effect | Hidden because |
|---|---|---|---|
| **Lantern** | anyone | Pick a seat and learn whether it's Hollow. Always true, and only you can decrypt it | public would hand out free info |
| **Ward** | anyone | Protect one seat tonight. If the Hollow target it, nobody dies | public = the Hollow just pick someone else |
| **Silver Tongue** | anyone | Your vote counts double today | public = everyone knows whose vote mattered |
| **Forged Seal** | Hollow only (Keepers drawing it get a dud "Cracked Seal") | Tonight's Whisper to a chosen seat comes back flipped | public = Whispers would be worthless or fully trusted |

Holding a Cracked Seal tells a Keeper that a Forged Seal exists somewhere, which is a clue in
its own right.

**Act III — The Turning**
- Instead of killing, the Hollow can **Mark** one Keeper. The target's encrypted role flips to
  Hollow. They can't refuse. They find out by decrypting their own role.
- Every role ciphertext is recomputed every night (`FHE.select`), so the handles change for
  *everyone*. Watching handle changes leaks nothing.
- Public result: "No one died." Was it a Ward, or a Turning? Nobody can tell.

**Reckoning** (after Act III, or once ≤ 3 players remain)
- Every living player secretly submits an accusation: a bitmask of the seats they think are Hollow.
- Encrypted check: did the Keepers' accusations, merged, name *exactly* the living Hollow?
- Only a single bool gets decrypted: **Keepers win / Hollow win.** Individual accusations stay
  sealed until the Chronicle.

**Chronicle**
- `makePubliclyDecryptable` on every role history, vote, relic, Whisper truth flag and Mark.
- The frontend replays the game night by night: "Night 2: the Widow (Hollow) forged the
  Ferryman's Whisper. Day 2: your Silver Tongue vote banished the Organist, who was innocent."

---

## 4. Campaign: Chapters (levels)

One contract, one `createGame(config)` call. A Chapter is just a config preset plus story text,
so the progression adds no new contract logic.

| Chapter | Seats / Hollow | Unlocks | Twist |
|---|---|---|---|
| **1. The Ferry** (tutorial, ~3 min) | 5 / 1 | Act I only | roles revealed on banish |
| **2. The Vault** | 7 / 2 | + relics | Whispers can be forged |
| **3. The Drowning** | 7 / 2 | + Turning + Reckoning | **masked banishment**: banished roles stay hidden until the Chronicle |

- Unlocks are stored onchain per address (`chapterCleared[addr]`). Being public is fine, since
  it's progression, not a secret.
- A **"Judge's Key"** button on the landing page unlocks all chapters straight away, so judges can
  jump to Chapter 3. Say this in the README.
- Story: a short written intro and outro per Chapter, plus dialogue lines per Shade picked by
  public events ("The Twins avoid your eyes at breakfast." after a no-death night). It's all
  frontend text, so it's cheap and it's where most of the "vibes" come from.

**Meta-progression (Could, only if there's time):** the Ledger of Masks. Public per-address
counters (games played, Hollow wins, perfect Reckonings) that unlock cosmetic masks and
title cards.

---

## 5. Confidentiality design (judges score this directly)

| Data | Type | Who can decrypt (ACL) | When public |
|---|---|---|---|
| Role per seat | `ebool isHollow[seat]` | that seat's player (human) / contract | Chronicle (and on banish in Ch.1–2) |
| Hollow team list | — | each Hollow can decrypt their partners' roles (`FHE.allow`) | Chronicle |
| Night target | `euint8` | contract only | victim seat at Dawn |
| Ward target | `euint8` | holder | Chronicle |
| Relic | `euint8` | holder | Chronicle |
| Lantern answer | `ebool` | holder | Chronicle |
| Whisper | public seat index + `ebool` truth | receiving player | truth/forgery flag at Chronicle |
| Vote | `euint8` target, weight 1/2 | voter | Chronicle |
| Vote tally | `euint8[7]` | contract only | only the argmax seat |
| Win state | `ebool` | contract | decrypted every Dusk (1 bit) |
| Reckoning accusations | `euint8` bitmask | submitter | Chronicle |

Leaks we accept, by design: who died, who was banished, and "is the game over". Nothing else.

**Randomness and fairness:** roles, relics and Shade choices all come from `FHE.randEuint8`,
generated onchain, so nobody (including the developer) sees the values. The Chronicle decrypts
the whole history so anyone can re-check each Dawn and Dusk outcome against the inputs.

---

## 6. Contract mechanics (FHE recipes)

- **Deal roles:** for each seat, `r = FHE.randEuint8()`. Pick the top-k `r` as Hollow, using
  pairwise `FHE.gt` with plaintext loops over 7 seats. Measure the cost. Fallback: deal one
  Hollow per transaction.
- **Hollow kill target (Shade-run):** for each living seat, `score = select(isHollow[i], 0, rand_i)`,
  then argmax. Dead seats get skipped in a plaintext loop (who's dead is public). Ward:
  `dies = victim != ward`.
- **Human Hollow target:** an encrypted input from any living human Hollow, which overrides the
  Shade choice via `select`.
- **Vote:** each vote updates the tally inside its own transaction:
  `tally[i] += select(eq(vote, i), weight, 0)`, which is 7 eq/select/add per vote.
- **Shade votes:** argmax over `rand_i`, skipping itself. Hollow Shades zero out Hollow seats.
  ⚠ 6 Shades × 7 seats is too many ops for one tx. Run them **in batches of 2 Shades per
  `advance()` call**. The frontend loops these calls and the UI shows it as "The guests are
  deliberating…".
- **Whisper:** pick seat `j` publicly (block hash is fine, since the truth is the secret),
  `answer = isHollow[j] XOR forged[me]`, then grant ACL to the receiver.
- **Turning:** `isHollow[i] = select(and(markMode, eq(target, i)), TRUE, isHollow[i])` for every
  seat, re-encrypting all of them.
- **Win check at Dusk:** `hollowAlive = Σ select(isHollow[i] && alive[i], 1, 0)`, then
  `gameOver = (hollowAlive == 0) || (hollowAlive >= keepersAlive)` → public decrypt.
- **Public decryption flow (v0.9):** `FHE.makePubliclyDecryptable(handle)` → the frontend calls
  `publicDecrypt` through the relayer SDK → `resolve(cleartexts, proof)` verifies with
  `FHE.checkSignatures` and moves the phase on. The resolve step is **permissionless**, so
  anyone can push it.

**Limits to check on day 1:** at least 20M HCU per tx and a 5M HCU depth limit (devnet figures
from the [HCU docs](https://docs.zama.org/protocol/solidity-guides/development-guide/hcu)),
`randEuint8` ≈ 23k HCU ([random docs](https://docs.zama.org/protocol/solidity-guides/smart-contract/operations/random)).
Write a test that runs the heaviest tx (the Turning night with a Ward) and logs its HCU.

---

## 7. UX & vibes

- **Look:** drowned-gothic manor, candlelight, a 7-seat round table that dims a seat when its
  player dies. Your role card flips on decrypt. A sealed-wax 🔒 sits on every hidden thing.
- **Latency is drama:** waiting on a decryption plays out as narration ("The candles gutter…
  Dawn breaks."), not as a spinner.
- **One-click start:** in-app Sepolia faucet link, no token needed for the core game. (cUSDT /
  ERC-7984 stake pot is a *Could*. See §9.)
- **Notebook panel:** your private, auto-filled deduction log. It holds your Whispers, your
  Lantern result and the public deaths/banishes, and you can tag each seat as trusted, suspect
  or unknown.

---

## 8. The 3-minute video

1. 0:00–0:20: hook. "Seven guests. Two are Hollow. Not even I know who. Neither does the chain's
   public state." Show Etherscan: roles are just ciphertext handles.
2. 0:20–1:20: Chapter 3. Decrypt your role, use a Lantern, get a Whisper, vote. A night passes
   with **no death**: "Ward… or Turning?"
3. 1:20–2:20: the Reckoning. Submit your accusation, then the one-bit verdict.
4. 2:20–2:50: the Chronicle replay. "Night 2, the Organist was turned. That's why nobody died."
5. 2:50–3:00: links and the architecture slide.

Record it with your own voice (the rules say no AI voice).

---

## 9. Scope: what ships by Dec 14 (MoSCoW)

**Must:** createGame(config), deal roles, Shades, night kill, Dawn/Dusk public decrypt, encrypted
vote + tally, Whispers, win check, Chronicle, Chapter 1 + 2 playable end-to-end on Sepolia, README.
**Should:** relics (all 4), Turning, Reckoning, masked banishment (Chapter 3), Judge's Key.
**Could:** multiplayer seats by invite link (the contract supports it anyway, just test it with
2 wallets), cUSDT ERC-7984 stake pot, Ledger of Masks.
**Won't (this season):** chat, LLM-driven Shades, more than 7 seats, real-time play.

### Day plan (8 days)

| Day | Date | Goal | Done when |
|---|---|---|---|
| 1 | Dec 6–7 | Hardhat template, role deal, night kill, Dawn public decrypt, **HCU measurement** | tests pass on mock, HCU logged |
| 2 | Dec 8 | Votes, Shade vote batching, Dusk, win check, Whispers. Deploy to Sepolia | scripted Chapter 1 runs on Sepolia |
| 3 | Dec 9 | Frontend: wallet, role decrypt, night/day screens, table | Chapter 1 playable in the browser |
| 4 | Dec 10 | Relics + Chapter 2 + notebook | Chapter 2 playable |
| 5 | Dec 11 | Turning, Reckoning, masked banishment, Chronicle replay | Chapter 3 playable end-to-end |
| 6 | Dec 12 | Story text, art, sound, Judge's Key, deploy the frontend | stranger test: someone else finishes a game |
| 7 | Dec 13 | README (confidentiality table and FHE recipes from this doc), video, X thread | submitted draft |
| 8 | Dec 14 | Buffer, then submit before 23:59 AOE | — |

**Cut line:** if Day 3 slips, Chapter 3 becomes "Season 2" in the docs and the Chronicle moves
into Chapter 2. Never cut the Chronicle. It's the fairness proof.

---

## 10. Risks

| Risk | Mitigation |
|---|---|
| A tx goes over the HCU limit | measure on day 1, batch Shade work across `advance()` calls |
| Relayer or decryption is slow or down on demo day | narrated waits, plus record the video early (Day 6) |
| Solo deduction against Shades feels random | tune Whisper strength per Chapter. Ch.1 Whispers name a single seat, Ch.3 Whispers say "one of {A,B}" |
| Too close to existing work ([loup-garou-fhemv](https://github.com/Qtty/loup-garou-fhemv) is a plain FHE werewolf) | our differentiators: solo Shades, Turning/Ward ambiguity, Chapters, Chronicle replay |
| Scope creep | the MoSCoW list above. Anything not on it waits until after Dec 14 |

## 11. Wild card (after the deadline, strong for hiring)

**Shades played by AI agents.** Each agent gets its own wallet and can decrypt only its own role
through the ACL, so the chain stops agents from cheating. "AI agents that can't peek" makes a
strong post or demo for FHE and agent teams. Skip it for S5: it needs bots running while the
judges play.
