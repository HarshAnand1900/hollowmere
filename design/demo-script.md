# Demo video: landing page, then one Quick Play game (about 3:30)

Record the screen at 1080p, with your voice over it. Facecam is optional (a small corner circle, intro and outro only).
Record the game in one long take, then cut it down in editing. Each beat below has four parts:
- **Show:** what's on screen.
- **Say:** the voiceover.
- **Edit:** speed-ups, text and pictures to add.

Two rules for the voice: one idea per sentence, and say "encrypted" only when it's shown on screen.

---

## 1. Hook (0:00–0:15)

**Show:** the landing page hero with the gameplay video playing. Slow zoom in.

**Say:**
> "This is Hollowmere. A castle full of guests, some of them secretly Hollow. The game only works if nobody can see the roles, not the players, not the server, and not the blockchain. Zama's FHE makes that possible."

**Edit:**
- Title card: **HOLLOWMERE**, with *Social deduction, judged on chain, under encryption* underneath.
- Small "Built on Zama FHEVM · Sepolia" badge in the corner.

---

## 2. Why it needs FHE (0:15–0:40)

**Show:** the *Would it break if it were public?* idea. Either cut to the README table, or put it up as a full-screen graphic.

**Say:**
> "On a normal blockchain everything is public. If the roles were public, the game would be over in the first second. If the votes were public, people would vote for revenge instead of reading each other. If the night's target were public, everyone would see the kill coming. So everything secret in Hollowmere is encrypted on chain, and the contract still runs the whole game on that encrypted data."

**Edit:** animated three-row graphic. Each row starts as a clear value, gets struck through red, then turns into a padlock:

| If this were public… | …then |
|---|---|
| Roles | game solved |
| Votes | bandwagons |
| Night blade | no surprise |

End the graphic on the line **"FHE: compute on data nobody can read."**

---

## 3. The rules in 20 seconds (0:40–1:00)

**Show:** scroll the landing page past the task bar section, then *KEEPERS WIN / HOLLOW WIN*, then *THE SEALED TRUTH* cards (YOUR LETTER · YOUR SLATE · THE NIGHT).

**Say:**
> "Every guest gets a sealed letter: Keeper or Hollow. By day you explore the castle and do tasks. At the Round Table everyone votes, secretly, to banish someone. At night the Hollow strike. Keepers win by banishing every Hollow, or by filling the castle's task bar. The Hollow win when they equal the Keepers."

**Edit:** a three-icon strip **DAY → ROUND TABLE → NIGHT**, with each icon lighting up as you say it.

---

## 4. Taking a seat (1:00–1:20)

**Show:**
1. ENTER THE CASTLE → *Alone, with the house* → *Quick play*.
2. Pick a guest → TAKE YOUR SEAT.
3. The sealing screen, with the Steward's tour.

**Say:**
> "No wallet to install. The game makes one in your tab and pays the gas. The empty seats go to AI guests, and each of them gets its own wallet too. Now the contract deals the roles, using Zama's encrypted randomness. No one picks who is Hollow: not me, not the server."

**Edit:**
- Speed up the sealing wait 8×, with a small "⏩ sealing the table on Sepolia" label.
- Cutaway (2 s): Etherscan showing the `createGame` transaction. Caption: **Roles dealt with `FHE.randEuint16`, encrypted.**

---

## 5. Your letter (1:20–1:35)

**Show:** the letter opens and your role is revealed. Hover the seal chip in the top bar (game number).

**Say:**
> "My browser just decrypted my role with my own key. On chain it's a ciphertext only my seat is allowed to open. A Hollow also learns their partners. A Keeper's partner list is simply empty, so even that gives nothing away."

**Edit:**
- Split screen for 2 s. Left: the letter. Right: the encrypted handle as a hex string.
- Caption: **Only this seat can decrypt (FHE access control + EIP-712).**

---

## 6. The day (1:35–2:05)

**Show:**
1. Walk to a room and do one task (show the mini-game for 3 seconds).
2. "RELIC" pops up, or the note that the roll came up empty.
3. A quick look at a ledger, and a bot lingering by the red candles.

**Say:**
> "Tasks fill the castle's bar, and each finished task rolls for a relic on chain. The odds are public, but the result is encrypted: only I learn what I found. A Hollow can fake a task, but the contract quietly makes sure they never find anything, and nobody can tell."

**Edit:**
- Run the walking at 4×, then normal speed for the task.
- Caption: **Public odds, private result (`FHE.randEuint8` + `FHE.allow`).**
- Optional: a 1-second flash of a clip from the landing grid (the stab or the flood) with the caption *the Hollow have their own tricks*.

---

## 7. The Round Table (2:05–2:35)

**Show:**
1. The table talk.
2. Chalk your slate.
3. The verdict appears.
4. The seal chip turns **PROVEN ✓**.

**Say:**
> "Now the vote. Every slate is encrypted before it leaves my tab. The contract adds them up without reading a single one, and Zama's key service decrypts only the result: who was banished. And look, the banished guest's role stays sealed. You still don't know if we got it right. That keeps the game alive."

**Edit:**
- Slow down slightly when PROVEN ✓ flips. Add a circle highlight and the caption **KMS-signed result, checked by the contract (`FHE.checkSignatures`).**
- Tiny diagram (3 s): *7 encrypted votes → ∑ under FHE → only the name comes out.*

---

## 8. The night (2:35–2:55)

**Show:** night falls. Morning shows who died, or that a Ward held.

**Say:**
> "At night the Hollow carry candles to the altar and choose a victim. The candles, the target, a Ward in someone's pocket: all encrypted. The contract weighs them together and publishes one thing, who died."

**Edit:**
- Speed up the night 4×.
- Caption: **Encrypted target + candles + Ward → one public result.**

---

## 9. The end and the proof (2:55–3:25)

**Show:**
1. Skip ahead to the end of the game (cut).
2. The Chronicle: every role revealed, with proof links per day.
3. Click *Verify this game ↗*: the checks tick green.
4. Then open `/?proof`, which shows every game and 0 mismatches.

**Say:**
> "When the game ends, every seal breaks. The roles are decrypted publicly and checked against every verdict. Anyone can verify a game straight from Sepolia, with no wallet and no trust in my server. And this page checks every game ever played on the contract."

**Edit:**
- Hard cut with a "…3 days later" title card.
- Zoom into the green ✓ list.
- Hold `/?proof` for 2 seconds, with the totals large on screen.

---

## 10. Close (3:25–3:40)

**Show:** back to the landing hero, or the castle at night.

**Say:**
> "Cards and dice can be hidden by a server. A social-deduction game needs a referee that judges the deception without learning who the deceivers are. With Zama FHE, the blockchain is that referee. This is Hollowmere."

**Edit:** end card with:
- the live link: hollowmere-fhe.duckdns.org;
- the GitHub repo;
- "Built on Zama FHEVM".

---

## Zama features to name on screen (one caption each, as above)

| Feature | Where in the game |
|---|---|
| `FHE.randEuint16` / `randEuint8` | the deal; relic rolls |
| Encrypted inputs (`externalEuint8` + proof) | slates, night moves, candles |
| Homomorphic `add` / `select` / `eq` | vote tally, night verdict |
| Access control (`FHE.allow`) + EIP-712 user decryption | your letter, your relic |
| Public decryption with KMS proof (`FHE.checkSignatures`) | verdicts, final roles |

## Recording tips
- Play 7 guests, so a game ends in about 4–5 days. Keep the raw take, and cut days 2–3 to a 5-second montage.
- Do one practice run first, so you know where PROVEN ✓ lands.
- Background music: a quiet loop from the game's own soundtrack, ducked under the voice.
- Captions in the game's gold accent on a dark plate, in the pixel font if your editor has it.
- Afterwards, run `cd app && node --experimental-strip-types tools/verify.ts all` and put the new total in the README's numbers table.
