> **History, not the current rules.** This is an early design note, kept for the record. The game as built: the README (rules, FHE map, honest limits) and `design/decision-log.md`.

# Hollowmere: mechanics v2 (proposal)

Status: proposal to discuss. Nothing here is built yet. Items marked **Pick** need your call.

---

## 0. How things work today (and why it feels loose)

| Thing | Today | Problem |
|---|---|---|
| Mission | A random mini-game at dawn. Score ≥85% excellent (+1 torch), 60% good (nothing), 35% poor (a room is sealed tomorrow), below that failed (one ritual candle jumps to the altar for the Hollow). | Random, disconnected from the day, four grades with unrelated effects. |
| Torches | Your 3 room searches per day. One torch = one room task. | Same "fire" theme as candles. |
| Ritual candles | Lit around the castle. Keepers snuff them; Hollow carry them to the Turret. Enough on the altar = the Hollow may kill tonight. | Good idea, but explained nowhere. |
| Steward's counter | The Great Hall table, any time during the day. The same table rings the bell to end the day. | Hidden in the same spot as the bell; nobody finds it. |
| Steward's recap | The butler reads a morning summary at the Round Table: who died, the mission, candles. | "Steward" is never introduced. |
| Partners | The Hollow see each other in the sealed letter. | No tension between them. |
| Day end | A timer runs out, and everyone is teleported to the table. | Sudden. |

---

## 1. Table size: 7 to 15 guests

| Guests | Hollow | Candles needed to kill |
|---|---|---|
| 7–9 | 2 | 2 |
| 10–15 | 3 | 3 |

- The Guest Wing grows to 15 chambers (two corridors).
- Bots get 14 plain names.
- Special Keeper roles (section 5): one at 7–9 guests, two at 10–15.

## 2. Hidden partners and the first-night conclave

- **The letter** only says *"You are Hollow. There are 2 (or 3) of you."* No names.
- **Night 1 is the conclave.** Every Hollow walks to the Turret through a secret door. Everyone there is **hooded**: you see how many came, not who.
- **Each Hollow picks a sigil** (raven, key, moon, rose…). From then on, partners talk and vote at the altar under their sigils.
- **Unmasking.** Any Hollow may unmask to their partners on any night. That builds trust, but if the unmasked one is banished, the others are exposed to suspicion.
- **What makes it interesting:** a Hollow might accuse, or vote out, their own partner by mistake. At the table they have to read each other, just like the Keepers do.
- **The Zama angle:** the contract alone knows who is behind each sigil. Real anonymous coordination, which a normal server can't promise.

## 3. Night murder rules (your Traitor questions)

| Question | Proposal |
|---|---|
| Separate room? | Yes: the **Turret**, reached through the Library bookcase. Hollow must actually walk there during the night walk. |
| Collective vote? | Each Hollow secretly picks a target at the altar, sent encrypted. **Majority** decides. |
| Can they disagree? | Yes. Everyone sees the split by sigil ("Raven and Moon chose Mira, Key chose Theo"), never by name. |
| No decision? | A tie, or nobody reaches the altar before dawn = **no murder**. The castle shows "the ritual faltered". |
| Shield? | A shield turns the blade. The Hollow learn only "the blade was turned", not by what. |
| Kill a Traitor? | The altar lists every living guest, because hiding partners means it can't filter. Choose a fellow Hollow and **the blade refuses**: no murder, but now they know that person is Hollow. Risky, and a way to find your partner. |
| Recruit | If a Hollow is **banished**, the survivors may send one recruit letter the next night (once per game). The Keeper chooses: join, or be attacked. |

## 4. Keeper nights (your Innocent questions)

Keepers are never idle. Each night, pick one:

- **Sleep:** safe. You hear footsteps past your door (a count, no names).
- **Guard a door:** protect one guest. Catch the attacker and you glimpse their **sigil**, not their face.
- **Follow:** trail one guest and learn which floor they went to.
- **Walk the halls:** a live 60 s walk in the dark. You may spot hooded figures heading to the Turret. Being seen marks you for death.

## 5. Special Keeper roles (encrypted, assigned with the letters)

| Role | Ability |
|---|---|
| **Physician** | Each night, protect one guest (not the same one twice in a row). Replaces the shop shield. |
| **Astronomer** | Once per game, read one guest's true role. Replaces the lantern item. |
| **Night Watchman** (10+ guests) | Each night, learns how many guests left their rooms. |

Earned protection: hitting the daily mission target gives a **shield to a random Keeper**.

## 6. One shared mission instead of random ones

**The castle's project for the whole game: Ready the Ferry** (chapter 1), or *Shore up the Vault*, or *Hold back the Lake*.

- **Each day is one stage:** Day 1 mend the hull, Day 2 sew the sail, Day 3 forge the oarlocks, Day 4 light the beacon.
- **No dawn mini-game.** Every room task you do during the day adds to the **shared meter**. It's the same action as searching: a task gives you a clue and pushes the meter.
- **Hollow sabotage** while doing a task: their work is subtracted. Contributions are encrypted and only the day's total is revealed, so nobody knows whose hands failed.
- **One clear outcome:**

| Result | Effect |
|---|---|
| Target met | A shield goes to a random Keeper, plus the stage is done. |
| Target missed | One ritual candle starts tomorrow already on the altar. |

- **All stages done = Keepers win** (the ferry sails), even if Hollow remain. That gives Keepers a second way to win and pressures the Hollow to sabotage.

## 7. Renames and clean-ups

| Old | New |
|---|---|
| Torches | **Keys**: 3 a day, one per room you open. No more fire next to the candles. |
| Steward's recap | **The Morning Report**, read by the Steward, introduced on Day 1 as the castle's butler who runs the table. |
| Steward's counter | Gone. Items come from finds and mission rewards. Coins are your share of the treasure at the end. **Pick:** or keep a shop that opens only at noon, in its own room. |
| Four mission grades | Met / missed (above). |

## 8. Items: few, clear, each with a when

You hold at most 2 at a time. Each item says **when** you can use it.

| Item | Who | When | Effect |
|---|---|---|---|
| Shield | anyone | night, automatic | Turns one blade. |
| Ear trumpet | anyone | night | Hear the *sigils* that pass your door. |
| Seal breaker | anyone | Round Table | Read one sealed slate before votes turn. |
| Gavel | anyone | Round Table | Your slate counts double. |
| Forged letter | Hollow | day | Plants a fake clue naming a Keeper. |
| Poison cup | Hollow | breakfast | Kills once, with no altar needed. |

## 9. Clues and the board

**Pick:** keep them, or simplify. My proposal: keep clues, but only three clear kinds.

| Kind | Example |
|---|---|
| Sighting | "Theo was in the Kitchen around midday." |
| Trace | "Wax drips here: a candle was carried through the Library." |
| Contradiction | "Asha says she was in the Armory. The Armory was sealed." |

- The board turns into one **Journal** screen: each guest, what they claimed, and any contradictions in red.

## 10. Pacing: no sudden switches

| Beat | What happens |
|---|---|
| **Morning** | Breakfast reveal, then the Morning Report. |
| **Day (about 4 min)** | Explore, tasks, mission meter, candles. The clock tolls at **noon** and at **dusk −30 s**, with a 10 s countdown at the end. A majority can ring the bell early. |
| **Supper** | A short scene as everyone walks to the Great Hall. No teleport. |
| **Round Table** | Report, testimony, your move, slates, verdict. |
| **Night (60 s, live)** | Everyone moves at once in the dark. Hollow go to the Turret; Keepers sleep, guard, follow or walk. |
| **Dawn** | Bells, then the next morning. |

## 11. Telling guests from staff and curiosities

| Who | How they look |
|---|---|
| **Guests** (players and bots) | A coloured nameplate plus a ring under their feet in their colour. |
| **Staff** | A small grey plate with their job and icon ("Cook"). No ring. |
| **Curiosities** | No plate. A soft sparkle when you are near them. |

---

### Proposed build order
1. 7–15 guests, hidden partners, conclave, altar vote. *(Your direct asks.)*
2. Shared mission, keys, met/missed.
3. Keeper night choices, special roles, recruit after banishment.
4. Pacing (noon/dusk bells, supper walk, live night).
5. Items, Journal, nameplates.

---

## Decisions log (2026-12-12)
Decided:
- Names stay Hollowmere / Keepers / Hollow.
- 7–15 guests; Hollow count scales with table size.
- Hollow partners are hidden; they meet at a first-night conclave.
- One flow only: no chapters.
- Recruit a new Hollow after a Hollow is banished.
- 1 search a day; all rooms open from Day 1.
- Tie vote = nobody leaves, no penalty.
- Guests vs staff: coloured ring and nameplate for guests, grey badge for staff.
- No chat outside the Round Table.

Leaning:
- Keep ghosts.
- A shop in its own room.
- Poison as a trap on an object instead of a breakfast kill.

Open: shared-bar win or rewards; ritual candles; clue design; table chat; Hollow night cards and portraits; Keeper night (cloak, vision, sleeping); relics.

Decided (round 2):
- If no Hollow reaches the altar → no murder.
- The Hollow secret door must be obvious to Hollow.
- Ghosts can only watch. The bar target scales with how many guests are alive.
- Poison is a trap on an object, with a limit, earned by doing something.
- Shared bar = hybrid: milestone rewards, and a full bar means Keepers win.
- Bots: scripted lines only for now; no Gemini or AWS until the user says.

## Built: piece 1 (2026-12-12)
- 7–15 guests (lobby). 7–9 → 2 Hollow, 10–15 → 3. Chapter picker removed; one flow (Ferry: fill the Hoard to sail).
- Candles needed per size (tuned by sim, Keepers win 38–65%): 7:4 8:3 9:3 10:7 11:6 12:5 13:3 14:3 15:1.
- Over 8 guests, two share a chamber in the Guest Wing.
- Hidden partners: letter names nobody, only your sigil (Moon/Key/Rose/Raven). Night 1 conclave shows hooded figures; "Lower your hood" makes each partner unmask back at 60%.
- Partners also become known when: you chalk one at the altar, forge their drawer, send them a recruit letter, or (30%) they unhood at an altar vote.
- Altar vote: every Hollow chalks; most chalked dies, a split kills nobody. Chalking a partner smokes red (wasted, but reveals them). Staying away lets bot partners decide.
- Library secret bookcase glows red with "TO TURRET" for Hollow.
- (revised) Hollow night has no menu: you wake in bed, walk to the Turret altar and decide there (chalk, or silence/recruit/forge/listen/hide a candle). Dawn while away from the altar = your partners decide.
- (revised) One private chamber per guest: 12 in the Guest Wing, 3 off the Tapestry Gallery. No nameplates. Chambers are dark from outside; you only see inside the one you stand in.

## Built: playtest pass 1 (full flow, both roles)

Played Keeper (9 guests) and Hollow (9 and 13 guests) start to finish. Changes:

- **No dawn mini-game.** The day starts at once. Every finished room task pays into the Hoard at dusk; a Hollow can tick "secretly botch it" on a task (only the count of botched tasks is public). Full Hoard (40 coins a guest) = Keepers win.
- **Whole castle open from day 1.** No floors gated by day.
- **Ties and blank majorities cost nothing.** Nobody leaves; no hidden penalty.
- **Hollow carry candles.** A picked-up candle sits in your pocket and only counts once you set it on the Turret altar (by day or night). Banished with it = lost.
- **Keeper night is live, no menu.** You wake in your chamber. Cloaked figures have no names; a figure is named only when you see it at its own door (Hollow go back to their own chamber after the Turret). Standing at a guest's door at dawn = guarding it. E / Sleep at your bed = sleep.
- **Hollow count:** 7–9 guests 2, 10–12 guests 3, 13–15 guests 4. Candles needed per size: 7→4, 8→3, 9→2, 10→5, 11→4, 12→3, 13→5, 14→4, 15→3 (simulated: Keepers win 40–63% at every size).
- Bots no longer repeat the same vague line at one table; "you" is lower-case mid-sentence.
- Dead partners no longer appear hooded at the altar.
- Reveal and task screens are back to the plain panel (the letterbox look made them tiny).

Not built yet: Bell Clock clues, table redesign (portrait ring), relics, poison as an object, kill cut-scene, ghost portraits.
