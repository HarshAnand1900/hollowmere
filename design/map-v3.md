> **History, not the current rules.** This is an early design note, kept for the record. The game as built: the README (rules, FHE map, honest limits) and `design/decision-log.md`.

# Hollowmere map v3: audit and redesign

## 1. Audit (measured from `world.ts`, before v3)

| Floor | Walkable | Rooms | What's wrong |
|---|---|---|---|
| Cellars | 82% of the 60×40 grid | Vault, Dungeon, Ice House, Crypt, Wine Cellar, Tunnels, Cellar Landing | Cellar Landing is 16×24 with no task and 2% furniture. Only a kitchen back stair, a well ladder and the lift lead down. |
| Ground | 83% | Great Hall, Gallery, Library, Grand Stair Hall, Kitchen, Dining, Entrance, Chapel, Cloister, Well | Grand Stair Hall is 16×24 with no task and 3% furniture. The Entrance is a cramped 16×7 strip. |
| Upper | 82% | Tapestry, Withdrawing Room, Linen, Music, Balcony, Rain Loggia, Study, Armory, Tower Stair | Balcony is 16×24 with no task and 2% furniture. The Rain Loggia, the best set piece, is squeezed into 16×7. |
| Garret & Tower | 83% | Guest Wing (garret), Battlements, Turret, Clock, Bell Tower, Rookery, Observatory | Fine since v2. The only stair up is a spiral hidden in the far corner of the floor below. |

- **Furniture:** rooms are 0–13% furnished. Most of the castle is empty floor.
- **Same plan on every floor:** west rooms, a 3-wide hall, a centre column, a 3-wide hall, east rooms. Floors are hard to tell apart.
- **Stairs (the main complaint):**
  - The grand staircase only joins the ground and upper floors.
  - To go down you need the kitchen back stair, the courtyard ladder or the lift.
  - To go up to the garret you need the one spiral stair in the Tower Stair room, or the lift.
  - Nothing obvious joins all four floors.

## 2. Principles

1. **One obvious way up and down.** A **Great Stair** in the centre of the castle joins all four floors:
   - its left arm climbs from the ground floor to the upper floor;
   - its right arm drops from the ground floor to the cellars;
   - on the upper floor the right arm climbs on to the garret landing.

   The lift runs beside it.
2. **One hidden way, for sneaking.** The **Servants' Stair** runs up the west wing: Wine Cellar ↔ Kitchen ↔ Linen Room ↔ garret attic. It is narrow, it's off the main corridors, and nobody patrols it. The Hollow and the curious will learn it.
3. **Shortcuts stay:**
   - the tower spiral (upper ↔ garret);
   - the courtyard ladder (well ↔ tunnels);
   - the linen chute (upper → cellars, one way);
   - the library bookcase (ground ↔ Turret, Hollow only).
4. **No space without a purpose.** The three centre columns shrink from 16×24 to a 16×12 **stair core** (flights, lift, landing). Each floor's freed 16×11 goes to something:

| Floor | Freed space becomes | Why |
|---|---|---|
| Ground | **Entrance Hall** grows to 16×19, a grand foyer under the Great Stair | the bell board, the arrivals and the coat racks get a real room, and it's the hub you cross all day |
| Upper | **Rain Loggia** grows to 16×19, an open colonnade over the foyer | the weather station, rain and lightning become a place, with pillars to hide behind |
| Cellars | **Cistern**, a new pillared vault of standing water between the stair and the tunnels | the cellars get a dark hub with pillars for cover. It's the Drowned Boy's haunt and floods first in Chapter 3. |

5. **Loops, not dead ends.** Every corridor end connects onward. The garret already loops onto the battlements (D41). The cellars loop through the Cistern to the tunnels.
6. **Each floor has a job:**
   - Cellars: cold, hidden work, the Hoard.
   - Ground: public and social (table, bell, meals).
   - Upper: private living and study.
   - Garret & Tower: sleep and the ritual.

## 3. Floor by floor (v3)

### Ground: the public floor

| Room | Change |
|---|---|
| Entrance Hall | **16×19 foyer** (was 16×7): bell board, coat racks, statues, benches, chandelier |
| Grand Stair Hall | **16×12 stair core**: left arm up, right arm down to the cellars, lift in the middle |
| Kitchen | Servants' Stair: up to Linen, down to Wine Cellar (as before) |
| Library | secret bookcase to the Turret (as before) |
| Courtyard Well | ladder to the tunnels (as before) |
| Great Hall, Dining, Chapel, Gallery, Cloister | unchanged |

### Upper: the living floor

| Room | Change |
|---|---|
| Rain Loggia | **16×19 colonnade** (was 16×7): a ring of pillars, the weather station in the middle |
| Balcony | **16×12 stair core**: left arm down to the ground, right arm **up to the garret**, lift, the open atrium |
| Linen Room | Servants' Stair **now also climbs to the garret attic** |
| Tower Stair | spiral to the tower (as before) |
| Tapestry, Withdrawing Room, Music, Study, Armory | unchanged (v2) |

### Garret & Tower: sleep and the ritual

- **Garret landing:** the Great Stair arrives beside the lift.
- **Attic:** the Servants' Stair arrives at the south attic.
- Everything else is as in v2 (D39, D41).

### Cellars: the hidden floor

| Room | Change |
|---|---|
| Cellar Landing | **16×12 stair core**: the Great Stair's foot, the lift |
| **Cistern** | new, 16×11: pillars, standing water, a well-head, hiding places |
| Wine Cellar | Servants' Stair to the kitchen (as before) |
| Vault, Dungeon, Ice House, Crypt, Tunnels | unchanged |

## 4. Your alibi (the bells)

The day has 4 bells, time slots that each last a quarter of the day. Until v3 every bot gave an alibi at the table, but you never did, so you couldn't lie and couldn't be caught.

**v3:**
- At the table, **Your alibi** shows one line per bell, filled in with where you really were.
- Change any bell to lie (for example, the Hollow hiding a candle run), then **Give alibi**. It doesn't use up your move.
- **Bots check it against what they saw:**
  - a bot that was in the room you name, at that bell, knows you weren't there;
  - a bot that saw you elsewhere says so.
- One callout per alibi, said out loud at the table. The table's suspicion of you rises.
- A Hollow bot never exposes its Hollow partner.
- The truth goes on the evidence board like everyone else's claims, so the Chronicle can show who lied.

## 5. Later passes (not in this build)

- Furnish every room to 10–20%: more set dressing and more cover.
- Give the Withdrawing Room and the Cistern a curio each (something to use).
- A map legend that names both staircases.

## 6. What Among Us maps teach (Skeld, MIRA HQ, Polus, Airship, Fungle)

| Among Us idea | Why it works there | In Hollowmere |
|---|---|---|
| **Central hub + meeting room** (Cafeteria, Polus office) | everyone passes through, so sightings pile up | Great Hall (table) on the ground floor, now with a big **foyer** under the Great Stair. **Done.** |
| **Loops, no dead ends** (Skeld's ring of corridors) | you can always run around and lose someone | garret corridors open onto the battlements (D41); cellars loop through the new Cistern. **Done.** |
| **Vents** (impostor-only, links 2–3 far-apart rooms, entrance visible to all) | impostors vanish and reappear, and being *seen* venting is proof | **Hollow passages**: floor hatches anyone can see but only the Hollow can open. Kitchen↔Chapel, Dining↔Crypt (drops a floor), Music↔Armory, Tunnels↔Ice House, plus the Library bookcase. **Done.** |
| **A few choke points** (Skeld's Electrical/MedBay corridors, Polus's long walk to Specimen) | kills happen where crew must pass alone | the stair cores and the Servants' Stair; the Smugglers' Tunnels. Already there. |
| **Tasks spread to the edges** | forces crew apart, out of each other's sight | every room has a task; the far rooms (Observatory, Ice House, Rookery) pay alone. Already there. |
| **Information rooms** (Security cameras, Admin map, Vitals, MIRA's door log) | gives the crew a counter-tool, and a place to be seen guarding | the Clock Room bell board, the bell ledgers, the Rain Loggia forecast. Already there. |
| **Sabotage that splits the crew** (Reactor, O2 two-panel, Lights) | pulls people to two places at once | candle runs pull Keepers to the Turret. Next: a two-place sabotage (e.g. "the Cistern floods" plus "the bell rope cut"). **Not built.** |
| **Doors the impostor can shut** (Skeld/Polus doors, Airship's ladders) | cuts a chase short and traps someone | the Hollow bar a doorway for 20s, twice a day (B key, D46). **Done.** |
| **Being seen using the secret way is proof** | balances vents | a guest who sees you use a hatch names you at the table (D45). **Done.** |
| **Vision radius in the dark** (Lights sabotage) | darkness makes sneaking possible | night lantern sight cone + footstep noise. Already there. |
