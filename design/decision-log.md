# Hollowmere decision log

Each entry: what was decided, why, and which angle it was judged from (Keeper player, Hollow player, new player, balance, bounty/FHE story).

## Round 1 — rooms and structure (2026-12-12)

**Problem found in play:** 24 rooms, each a separate lottery (coins, an item, or "60%: here is a random Hollow's name"). Nothing links rooms together, so a room task never feels like a step toward an answer. Random reveals (Tunnels, Battlements) skip deduction entirely.

**D1. Keep the physical castle (4 floors, 24 rooms).**
- Why: walking, hiding, stairs, the night walk and the chambers already work and were approved. The problem is what rooms *do*, not where they are.
- Rejected: redrawing the map into fewer rooms. It costs the most and fixes the wrong thing.

**D2. Every room becomes a Bell room (the core rule).**
- The day has 4 bells. Each room's ledger records who stood in it at each bell (you included).
- A room task = coins for the Hoard **plus** that room's ledger for the bells rung so far.
- Candles vanish at a bell: a Hollow took it or a Keeper snuffed it, in that room at that bell.
- So: "Kitchen candle taken at bell 2" + Kitchen ledger "bell 2: Mira, Theo" = one of them is Hollow.
- Angles:
  - Keeper: a real chain of reasoning; every task matters.
  - Hollow: take candles when alone or only with partners, smudge ledgers, lie about rooms.
  - New player: one rule explains every room.
  - FHE story: the ledger is the encrypted state, and a task is a permitted decryption.

**D3. The Clock room holds the Bell Board:** which rooms lost a candle, at which bell, and how (taken or snuffed). It tells you which ledgers are worth a torch.

**D4. Cut the luck reveals.** Tunnels and Battlements no longer name a random Hollow; they give coins and their ledger. The Library's "three names, one is Hollow" stays, because it's a constraint you combine with ledgers.

**D5. Lies are catchable.** A Hollow's claim at the table ("I was in the Library") is checked against any ledger you've read. A proven lie becomes a CAUGHT LIE card at the table, the strongest move in the game.

**D6. Keeper bots learn from bells too.** A Keeper who shared a room with someone when its candle vanished grows suspicious of them. This also threatens a careless Hollow player.

## Round 2 — the rest of the agreed pieces (2026-12-12)

**D7. Table = a ring of portraits.** Each guest shows their alibi (bell number + room) and whom they point at. Click a guest to hear them, and every move acts on that guest: ask, CATCH THE LIE, show a clue, accuse, defend (or stay quiet). Angle: the user disliked boxed lists; the alibi chips make the Bell Clock visible at the table.

**D8. Bedroom search finds come from the guest's day**, so they can be checked against alibis: red wax (handled a candle), soot (cellars), wet hem (outdoors), a diary in someone else's hand (a forgery = probably framed), a cold bed (out at night, Hollow only). Rare: the wax splitter relic.

**D9. Night has a closing beat:** a scream and a cracked portrait, a blade turned (steel on steel), or a quiet night with footsteps passing your door when you slept.

**D10. Hollow card "Plant a fake clue":** ink a Keeper's name into one room's ledger for tomorrow. Bot Hollow do it too (35% a night each).

**D11. Relics and milestones:**
- Lantern: a Keeper's snuffed stub, lit at the Chapel. Shows every cloaked face near you for one night.
- Audit seal: the Hoard reaches half.
- Ward charm: the Hoard reaches three quarters. Blocks the next blade for the whole wing.
- Wax splitter: found in a chamber. Cracks one altar candle.
- Why: the Hoard needed mid-game rewards, or botching a task means nothing.

**D12. Poison is an object.** Setting 2 candles on the altar in one day earns one vial. Place it at a guest's cup in the Dining Hall. It is no longer bought with coins.

**D13. Ghosts only watch.** No cold-spot vote. Once a game, a murdered guest's cracked portrait turns its eyes toward someone (a Hollow 2 times in 3).

**D14. Nameplates.** Guests get a plate edged in their colour; staff get a grey badge.

**Bug found on the way:** the night "Forge a letter" card ran the paid shop forge, because two `case 'forge'` handlers existed. Fixed (night card is now its own action).

## Round 3 — judged by playing (simulated players + browser)

**Keeper angle (browser):** two of my three torches hit ledgers that were fully smeared. That felt like wasted turns. → **D15:** a smear hides one name and keeps the head-count ("one name smeared out, 2 guests in all").

**Keeper angle:** a ledger showing Mira in the Dining Room at bell 1, while she claims the Wine Cellar, didn't count as a lie. → **D16:** a lie is proven either way: absent from the claimed room's ledger, or seen in another room's ledger at that bell.

**Balance angle (400 games per size; careful player vs. careless player):**

| Step | Keeper win at 7 / 9 / 12 / 15 guests | Your votes that hit a Hollow |
|---|---|---|
| First build, careful Keeper | 53 / 79 / 83 / 87% | 81% (too easy; careless Keeper 16 / 48 / 35 / 37%) |
| After D17 | 53 / 74 / 77 / 87% | 80% (still too easy) |
| After D18 | 45 / 67 / 73 / 84% | 72% (careless Keeper 18 / 42 / 33 / 37%) |
| After D19 | 7 guests: 53% careful, 24% careless | |

- **D17:** a candle is "gone by bell N", so the thief is anyone in the room at that bell or the one before (wider suspect list, not luck). Bot Hollow frame Keepers in the ink.
- **D18:** a Hollow alone with the candle smears the ledger 60% of the time (15% in a crowd). Hollow lie about their alibi 50% of the time (was 80%). A caught lie: +1.6 suspicion, not +2.2.
- **D19:** 7 guests need 5 candles (was 4), because the casual Keeper win rate was too low.

**Hollow angle (400 games per size):**
- Careful Hollow (takes candles only when no Keeper is in the room, frames Keepers at night, votes with the crowd): 77 / 53 / 42 / 50% wins at 7 / 9 / 12 / 15 guests.
- Careless Hollow: 48 / 26 / 16 / 14%.
- Skill roughly doubles the win rate on both sides. That is the goal: the game rewards thinking, not luck.

**New-player angle:** each room's title card now says what the room gives ("Clock Room — THE BELL BOARD: where candles vanished, and when · Task: Hoard + bell ledger"). The top bar shows BELL n/4, and a toast at each bell points to the Bell Board.

## Round 4 — second judging pass (browser games + 400-game sims)

**Keeper angle:** the ledger proved Clara alone at the Well when its candle vanished, but her accusation ("Jonah, you were in the Well") couldn't be caught. Only alibis were checkable. → **D20:** sightings carry a bell too ("…in the Well around bell 1"). A ledger can now prove a false sighting.

**Fairness angle:** with D20, a careful Keeper won 98% at 15 guests, because Hollow lied about *you*, and you always know where you were. → **D21:** a Hollow never invents a sighting about you, and makes one up only about a third of the time.

**Deduction angle:** a caught lie was pure proof. → **D22:** an honest Keeper muddles the order of their bells 1 time in 5 (right rooms, wrong bells). A LIE stamp is now strong evidence, not proof. "I must have mixed up the bells" is sometimes true.

**Table angle:** a caught lie moves each guest by temperament (open-minded +2.2, stubborn +1, contrary +0.4) instead of everyone by the same amount. The vote I caught Clara out on still went to Jonah, which is believable for a crowd.

**Balance check (400 games per size, after D20–D22):**

| Guests | Careless Keeper | Careful Keeper | Careless Hollow | Careful Hollow |
|---|---|---|---|---|
| 7 | 23% | 54% | 49% | 77% |
| 9 | 44% | 76% | 24% | 49% |
| 12 | 34% | 81% | 16% | 51% |
| 15 | 31% | 89% | 21% | 56% |

- **D23:** casual win rates at 10, 11, 13 and 14 guests sat at 35–41%. These sizes now need one more candle (10→6, 11→5, 13→6, 14→5), which brings them to 42–51%.
- Tried and rejected: two candles at 12 and 15 guests. It barely moved the careful Keeper rate and broke casual balance at 13 guests.
- 15 guests stays a skilled Keeper's best table on purpose: more guests means more ledgers and more witnesses.

**Bugs found by playing:**
- The table's ring was squeezed to 400px by an old `.ring` style. It now has its own class.
- A planted name could land beside a room with no candle and do nothing. It now always sits beside a ritual candle.
- Night 1 carried every extra candle forward (8 lit when 2 were needed). The carry now stops at what the ritual needs.
- A Hollow's quiet night read "you lie awake, footsteps pass your door". It now reads "you slip back into your chamber".
- Ghosts got bell toasts about ledgers they can't read. Muted.

**Full-flow plays (browser):**
- Keeper, 9 guests: read the Bell Board and ledgers, caught lies, banished both Hollow. Won on day 4.
- Hollow, 9 guests: carried 2 candles, earned the vial and set it, planted a name, chalked a partner by mistake (the smoke-red reveal), killed twice. Won on day 3.
- Keeper banished on day 2: became a ghost, drifted, watched the table. Moves were hidden; the only button was "Watch the slates turn".

## Round 5 — multiplayer, first version (2026-12-12)

**D24. Room codes, with the host's browser as the referee.**
- One person hosts and gets a four-letter code (and a `?room=CODE` link). Friends type the code and take bot chairs; bots fill every empty seat, so 2 people can play a 9-guest game.
- The host's browser runs the real game. Each guest keeps a copy: their move runs on the copy at once (the dice state travels with the game, so the result is the same) and goes to the host, who runs it for real and sends the whole game back.
- Why not every browser equal (lockstep)? One stray dice roll would split the castle into two different games. With a referee, a mismatch heals itself on the next update.
- Why not the contract yet? Walking around the castle is live and many times a second, so it can never go on chain. The relay stays either way. Later, the contract takes over the *secrets* (roles, slates, the night's blade) and the host stops being trusted.
- **Honest limit:** today every copy of the game holds every role, so someone who opens developer tools can cheat. That is exactly the gap the FHE contract closes, and it's the bounty's "would it break if public?" answer.

**D25. Every person is a full player.** Torches, items, notes, ledgers read and night cards are kept per person (`L[seat]`). The slates turn when the last living person has chalked; the night resolves when the last living person has chosen. Waiting players see who is still out. Text the whole table sees uses names; text only you see says "you".

**D26. The host's clock is everyone's clock.** Bells, the table call and "begin the day" are the host's. A guest who rings the hall bell asks the host, and the same guest-count rule applies.

**D27. Leaving.**
- In the lobby, the chair goes back to a bot.
- Mid-game, a bot plays the seat from then on, and anything only waiting for that person goes ahead.
- If the host leaves, the game ends for everyone.

**The relay** (`app/server/relay.ts`) has no dependencies and no game logic. It runs on the dev and preview server, or alone with `node server/relay.ts`. Only connected members may post; codes and bodies are size-checked.

**Played (two browser tabs, 9 guests):**
- Hosting and joining by code and by link both worked.
- Both players read their own letter. Each kept their own torches, and the guest's snuffed candle and bell position showed on the host's screen.
- The guest's room discovery was identical on both screens.
- The host chalked first and waited ("YOU ✓ · BE …"). The guest's slate turned both screens to the reveal.
- Both went to bed in their own chambers and the night resolved for both. The tie verdict and night notes matched.
- A guest closed the tab mid-day: the host got "a bot plays their seat now" and the next slate went through alone.
- Solo play still runs day → table → night → breakfast unchanged, and all tests pass (including a new two-person engine test across 30 seeds).

**Not in this version:**
- A human Hollow recruiting a human Keeper: the Keeper can't answer the letter, so it counts as a refusal.
- Spoken table moves from other people appear only as their effect on the bots, not as lines on your screen.
- No reconnect after a dropped connection.

## Round 6 — bots that think (2026-12-12)

**D28. One AI call per side per table plays every bot of that side.**
- When the table sits, the game sends the Keeper bots in one call and the Hollow bots in another.
- For each bot the AI returns a private thought, what they say, who they suspect and how they'll vote. The Hollow call also picks tonight's victim.
- Two calls per day instead of one per line keeps the free tier (15 a minute, 500 a day on Lite) lasting about 50 games a day.
- The Keeper call never includes who the Hollow are, so the AI can't cheat for them.

**D29. The engine stays in charge.**
- AI choices are checked before they count:
  - Each bot must be alive and on the right side.
  - A line must name its suspect.
  - A drafted sighting keeps its person.
  - A new "I saw X in <room>" is refused, because the ledgers couldn't check it.
- Bots follow their AI vote 85% of the time (a little human noise remains). The Hollow AI's victim is used on both ritual and poisoned-cup nights.
- Each bot's private thoughts go into its notes for later days, so it remembers why it acted.

**D30. Fallbacks, in order.**
1. The AI mind.
2. A saved line: every AI line is stored in `app/server/lines.json` under its speaker and written line, up to 6 versions each, and replayed when the limit is hit.
3. The written script.
- Single reworded lines may use only 6 calls a minute, so the minds always get through.
- A busy model (503) retries once, then switches to the backup model, which has its own allowance.

**D31. Model: `gemini-3.5-flash-lite`, with `gemini-3.1-flash-lite` as backup.** Flash is better but allows only 20 free requests a day, and it took 50 s a line with thinking on.

**Played (3 games):**
- Keeper game: the Keepers won on day 4.
  - The Hollow privately agreed on a scapegoat ("Lena backed Elias, so I should lean into that too") and got a Keeper banished on day 1.
  - Keepers argued from their own notes and caught both Hollow from sightings.
  - On day 3 a Hollow voted out his own partner, who was clearly doomed.
- Keeper game 2: the two Hollow framed me on day 1 and the table banished me.
- Hollow game: my bot partner was caught from a real sighting.
- The day the limit ran out, the written and saved lines carried the table. Nothing broke.

**Fixed from play:**
- Per-line rewording was using up the per-minute limit before the minds could run.
- The first speaker reacted to people who hadn't spoken yet.
- The AI wrote names in front of lines ("Mira: …").
- "You looks" became "you look", and the written replies said "You worries".
- The poisoned-cup night ignored the AI's victim.
- A hidden tab could crash the fog drawing.

**Not done:** guests don't react to what you say at the table beyond the written replies (that would mean one more call per move). Free-tier text may be used by Google to train its models.

## Round 7 — bots that play the whole day (2026-12-12)

**D32. Morning plans.** At dawn each side gets one AI call. Keepers pick up to 3 rooms, or shadow one bot they suspect (they copy its route). The Hollow get the candle rooms, choose a route, and decide whether to botch their task. The day clock pauses (up to 11 s) while plans arrive. Bad room names or a late reply fall back to the old random routes. Plans can't change after the first bell, and the Keeper call can never move a Hollow.

**D33. Night choices.** The table call also returns each Keeper's guard and the Hollow's victim (plus a recruit when allowed). On some nights (about 1 in 3) one Keeper bot's guard stands watch and can turn the blade. Every night was too strong: in playtest it blocked 4 of 6 kills. The AI's victim is used on poisoned-cup nights and on ritual nights with no human Hollow. A recruit who refuses still dies, whoever the AI picked.

**D34. Free model chain.** Gemini 3.5 Flash Lite → 3.1 Flash Lite → 3 Flash preview → 4 Hydrogen → Gemma 4 26B → Gemma 4 31B. A model that hits its limit rests for 1, 2, 4… minutes, capped at an hour. A busy model rests 30 s. A garbled JSON reply gets one retry.

**D35. Fresh table lines.** Bots no longer see the game's draft line, only its hunch (who they lean towards), so they write their own words. A sighting is still passed through and must be reported. The table is numbered, so each bot reacts only to the people before it. On day 1 bots are told there is no history yet. "You is" is corrected to "you are".

**Played:** 3 full Keeper games (Keepers won twice, the Hollow won once with me and one Hollow bot left) and one Hollow game, cut short. Hollow bots planned candle runs, botched tasks and framed Keepers with false sightings. Keepers shadowed suspects and caught the Hollow from real sightings.

**Not done:** a speaker still sometimes agrees with someone who speaks after them, and a few lines come out garbled.

## Round 8 — the contract (design)

**D36. Bots get their own keys.** Every bot seat has its own wallet, held by the bot runner. The contract gives each one exactly what a human in that seat would get, so the AI plays under the same access rules as people ("AI players that can't peek"). The full design is in `contract-design.md`.

**D37. Every seat sends every transaction.** Keepers send dummy chalks and Hollow send dummy guards, so the number of transactions per seat reveals nothing.

**Played before this:** a visible Keeper game in the browser, won on day 3. Snuffing 4 candles on day 2 left the Hollow without a kill. Questioning exposed both Hollow: each claimed a route through three candle rooms, and one lied that a Keeper had been in the Chapel with him.

## Round 9 — the table and the castle, redrawn (2026-12-12)

**D38. The Round Table screen.** Guests sit around a round table as their own pixel sprites, on red chairs, with name plates. A brass compass rose is inlaid in the wood, and the Hoard sits in the middle as a gold pile that grows with the fare. Clicking a guest puts their card on the table: their line, alibi bells and any caught lie. The talk moves to a chat panel on the right, styled like a meeting chat: the Steward's recap as a system note, each guest's line as a bubble with a head portrait, a coloured name and tags (SAW for a sighting, → who they name, LIE). Your own questions and accusations show as gold bubbles on the right. The panel scrolls to the newest line and shows a typing indicator while the minds think. Inspired by the show's table and by crew-meeting chats, but drawn in our own pixel style.

**D39. The Guest Wing moves to the garret.** The tower floor's empty roof becomes the guests' quarters: 15 real 3×3 bedrooms (bed, rug, trunk, window), each with its own door. They line two corridors with a lounge between them (a stove to rest by, a water tank and a stove to hide behind, and the drawer-lock task), plus the lift landing and a storage attic at the south end. Seats are dealt across both corridors, so night traffic spreads out. The nights now happen one floor from the Turret door. The map shows each chamber's walls and owner.

**D40. The upper floor's freed strip.** The old chamber strip is now a long Tapestry Gallery. The old Tapestry block is a new Withdrawing Room (fireplace, chairs and a hiding place) on the servants' routes.

**Not done:** the central stair halls on each floor are still big and fairly empty. Their staircases fix their size, so they need their own pass.

**D41. The garret, made escapable (from your playtest).** Being caught "out of sight" was footsteps: bare boards carry about 6 tiles in every direction, and the garret counted as boards. It's now carpeted (normal floor noise). Only one lantern patrol, the Steward, walks the garret at night; the Watchman stays on the battlements and the wizard stays out. Both corridor ends now open onto the battlements walk, so the garret is a loop with five exits instead of two dead ends. Four new hiding spots: the linen press, under the eaves, the boot cupboard and behind the barrels. The alibi tags on a guest's card now read "Says they were at 🔔1 Library…", where the number is the bell, one of the day's four time slots.

**D42. Map v3 (from a full audit; see `map-v3.md`).**
- **The Great Stair** now joins all four floors. Its left arm goes from the ground floor up to the upper floor. Its right arm goes from the ground floor down to the cellars, and from the Balcony up to the garret landing. The lift sits beside it.
- **The Servants' Stair** runs Wine Cellar ↔ Kitchen ↔ Linen Room ↔ garret attic.
- **The three empty 16×24 centre halls** shrink to 16×12 stair cores, and the space goes to three rooms: a 16×19 **Entrance foyer**, a 16×19 **Rain Loggia** colonnade, and a new **Cistern** in the cellars (pillars, hiding places, the Drowned Boy's route).

**D43. You give your own alibi.** At the table you choose a room for each of the 4 bells, or say nothing. It's free and once a day, and it's filled in with where you really were. You may lie, but any guest who was in the room you name, or saw you somewhere else, calls it out, and suspicion of you rises. A Hollow never exposes its partner.

**D44. Hollow passages (from studying Among Us vents).** Four floor hatches join far-apart rooms: Kitchen↔Chapel, Dining↔Crypt, Music↔Armory and Tunnels↔Ice House. Everyone can see them; only the Hollow can open them. Staff and Keeper bots never use them.

**D45. Hatch sightings.** If a guest has a clear line of sight to a Hollow climbing into or out of a hatch, within sight range, they remember it. At the next Round Table they say it first, tagged SAW, and every Keeper's suspicion of that guest jumps sharply (+2.5). If you see it yourself, it goes into your notebook as a clue you can show at the table. A Hollow covers for its partner. You get a warning the moment you're seen.

**D46. Door barring (from Among Us door locks).** The Hollow press **B** beside a doorway to bar it shut for 20 seconds, twice a day (night counts toward the day before). Planks and a countdown show on the door. It blocks everyone, the Hollow too, and blocks sight as well. Guests and staff whose route ran through it find another way. You can't bar a door while someone is standing in it.

**D47. Sealed games (Zama FHEVM), as built.** One `Hollowmere` contract (`chain/contracts/Hollowmere.sol`) runs many games by id, for 5–12 seats.
- **The deal:** encrypted randomness (`FHE.randEuint16` + `FHE.rem`) picks the k Hollow seats by encrypted rank, so nobody, not the host and not the server, sees the deal. Each seat may decrypt only its own role. Each Hollow also gets an encrypted partner bitmask.
- **The day:** every living seat sends one transaction with encrypted inputs (`externalEuint8` / `externalEbool` with an input proof): its slate, its botch, and its candles carried to the altar. The contract keeps the tally, blanks, botches and the altar under encryption. `closeDay` computes the arg-max and tie/blank-majority checks homomorphically and makes only the verdict publicly decryptable: banished seat, that seat's role, the botch count, and the game status.
- **The night:** the Hollow chalk a victim, a Keeper may sit a vigil, and a red letter may go out. The contract counts only real Hollow chalk on Keeper seats, needs the altar to meet its threshold, and lets a vigil block the blade. Only the victim (or "held") is revealed.
- **Proofs:** results come back through `publicDecrypt` and are accepted only via `FHE.checkSignatures`; a forged result reverts.
- **The end:** every role becomes publicly decryptable for the Chronicle.
- **Budget:** the worst case at 12 seats / 3 Hollow stays under the per-transaction HCU limit of 20M (deal 15.0M, closeDay 9.4M) and the 5M depth limit (max 2.9M).

**D48. AI players that can't peek.** In a sealed game every bot seat gets its own fresh wallet, made and held by the bot runner on the dev server (`app/server/sealed.ts`), never in the browser. Each bot decrypts only its own role (and its partners if Hollow), because the contract's ACL says so. Your wallet is made in your own tab, and your role, slate and night move leave the tab encrypted. The castle engine still plays the bots' minds, but every banishment and every death comes from the contract's KMS-proven verdict. The end screen checks the chain's public roles against the castle's (✓). Off-chain extras that could kill or turn someone (the poisoned cup, the red letter) are shut in sealed games, so nothing dies outside the contract. Sealed is solo for now.

**D49. The Flood (split sabotage, from Among Us O2/Reactor).** From day 2, once a day, a Hollow (you with **F**, or a bot about every other day) opens the Cistern sluice and slips the bell rope. Two stations four floors apart, the Cistern (cellars) and the Bell Tower (tower), must both be reached by Keepers within 45 seconds, in any order. If not, the strongroom floods and the Hoard loses 40 coins. The nearest Keeper bots run for the stations once the alarm reaches them (6–16 seconds); Hollow bots stall. (The first playtest had 60 seconds and instant runners, and the Keepers held it 3 times out of 3.) Nobody is told who started it.

**D50. Hollow bots use the castle like you do.**
- **Hatches:** a Hollow bot won't climb through while someone can see it. It waits up to three times, then takes the long way round.
- **Bars:** a Hollow bot that has just stepped through a doorway, with a guest coming up behind, may bar the door on them (once a day). If you see who did it, it goes into your notebook as a clue.

In multiplayer, bars are sent to every screen, and the host checks that the tiles really are a doorway. Alibis, hatch sightings and the Flood go through the host. A guest may report only their own climbs and their own eyes; the host plays the bots.

**D51. Relics: public odds, private results.**
Each finished room task calls `searchRoom(score)` (up to 3 a day; bots search too). The contract rolls
`FHE.randEuint8()` against a public table by score (0/32/80/128 out of 256), then a uniform kind with
`FHE.randEuint8(4)`: Ward, Vote Seal, Lantern, Silver. The result is `allow`ed to the finder only. A Hollow's roll is
`and`ed with "not Hollow", so they find nothing and nobody can tell. The Ward lives on chain: in `closeNight` it turns the
blade like a vigil and is used up. The published "held" bit doesn't say which.
Why: the bounty's own example ("odds that are provable but results that are private"), and it gives Keepers a reason to
do tasks well that the Hollow can't share.

**D52. The bot-role leak, scoped honestly.**
The plan was to move the bots' decisions to the server. Reading the code showed that the bots' castle behaviour (routes,
candles, hatches, bars, talk) runs in the tab and needs their roles, so moving only their votes would hide nothing.
Done now: the runner no longer sends the Hollow bots' partner lists (unused), and a test checks it. The remaining limit
is written in the README. The full fix is a server-run castle or sealed multiplayer.

**D53. Proof numbers, and the vigil goes.**
- **Balance:** `app/tools/balance.ts` plays thousands of games with every seat run by the bots' minds, then plays one seat with fixed strategies (random slate, never chalk, follow the loudest accusation, kill your loudest accuser). Adding one Hollow swings a table from about 90% Keepers to about 35%, too coarse to tune with. So the Hollow count stays and two levers are set per table size: the candles the altar needs, and the task bar (`fare`). Result in `design/balance.md`: 10,008 games, Keepers 47.9%, each size 42.7–52.4%, and every fixed strategy does worse than playing well. Strategies that read the bots' hidden suspicion were dropped: that is cheating, not a strategy.
- **Fair deal:** `chain/test/FairDeal.ts` deals many games on the mock and runs a chi-square test on how often each seat is Hollow (60 deals in the suite, 5,000 for the published number).
- **`/?proof`:** every game on the contract checked on one page (and `tools/verify.ts all`). Earlier contracts stay listed: `deploy.ts` keeps them in `chain.json` under `earlier`, and `?verify=ID&c=ADDRESS` checks a game on one.
- **Vigil removed from the contract.** The game has had no door guarding since the night choices moved to the castle, so the `vigil` input was always NONE. It cost an encrypted input and an `FHE.or`/`FHE.eq` per seat each night. `submitNight` now takes a blade and a letter; `NightResolved`'s last field is renamed `held` (a Ward or a bought shield turned the blade). The event's signature is unchanged, so old games still verify.
- **Not done:** moving the bots' minds to the server (D52: it needs a server-run castle), and a pre-made pool of funded seats. Seat setup is about one block, the parallel funding already covers it, and idle wallets would hold gas.

**D54. A second review: what changed and what didn't.**
- **Kept:** the task bar as a second Keeper win. It decides about 1% of games at 7–9 and 12 guests. At 10 guests no Hollow count or candle need balances the table without it (3 Hollow: about 40% Keepers; 2 Hollow: 61% or more), so it stays and the README says plainly that it is the one ending the castle decides off chain.
- **Kept:** the relics, shop, Séance and red letter. They are tools, not win routes, and each runs on chain. The README now opens with the rules in two sentences, and the demo shows one round.
- **Fixed:** a room task's score is public (public odds), and a Hollow faking a task always sent a perfect 3 while a Keeper who retried sent 2. A fake now sends 2 or 3 at random. Bot scores were already role-blind.
- **Not done:** encrypting the score (every bot search would need its own input proof on the server, about 30 a day, for odds that are public by design); fixed game settings on chain (each table's settings are public in `createGame`, and the verify page shows them); a new evidence feature (the botch count, Lantern, Séance and ledgers already give private, partial evidence).
- **Marked as history:** `GAME_DESIGN.md`, `design/mechanics-v2.md`, `design/map-v3.md`.

## D55: the Hollow kill most nights (game #5 review)

- **Problem:** a play-test at 7 guests had two quiet nights and no deaths. The cause was the per-size candle need from D53: 6 candles at 7 guests and 7 at 10, against about 3 carried a day, so night one killed in 3–5% of games. Those sizes looked balanced only because the Hollow almost never struck.
- **Changed:** candle needs are now 3 at 7, 8 and 10 guests, 2 at 9, 4 at 11 and 3 at 12. Night one kills in 52–87% of games. Where that tips to the Hollow (7, 10, 11), a lighter task bar gives the Keepers their second road. Every guest starts with 10 silver, so the shop gets used.
- **Rejected:** one Hollow at 7 (Keepers won 85%+) and two at 10 (Keepers won 62–64% on chain at any candle need).
- **Cost:** the off-chain bar ending now decides more games at 7, 10 and 11 guests. The README's honest limits give the numbers.

## D56: silver is an ERC-7984 confidential token (cSILVER)
- **Problem:** the bounty asks for ERC-7984 tokens where they apply, and silver is the game's money. It lived as a per-game `euint16` purse inside the game contract. Two bugs sat there too: the contract's shop prices (antidote 15, dagger 40, poison 30) differed from the castle's (20, 25, 20), so a Hollow who spent down to a 25-silver dagger got nothing on chain; and the silver a tab reported was never capped, so a forged tab could claim 65,535 silver.
- **Changed:** `HollowmereSilver` is an OpenZeppelin `ERC7984` token (cSILVER, 0 decimals). The game is its only minter: each day move mints that day's silver to the seat's wallet, capped at 250 under encryption (`FHE.min`; the busiest of 89,973 simulated day moves earned 60). The shop prices the order under encryption and burns it in one `spend` call: paid in full or not at all, so a short order buys nothing and reveals nothing. Prices now equal the engine's, and a contract test reads them from `engine.ts` so they can't drift again.
- **Why game-only `spend`, not operators:** with operators every seat, bots included, sends `setOperator` before day one: 7–12 more transactions while the table seals. The game already mints every coin, so letting it debit for the shop adds no trust. Everything else is plain ERC-7984: holder-only balances, confidential transfers between players, the standard events.
- **Kept:** the castle's economy. Each game still starts at 10 silver; the wallet balance carries across games as a record and only guards the shop (leftovers can make it looser, never stricter). Carrying silver into the next game is a later option.
- **Not solved:** the cap stops absurd claims, not a determined cheat. 250 already covers a side's whole kit (a Hollow's dagger and poison cost 45), and a player can farm cSILVER in games of their own wallets, then carry it over. What the chain does enforce: the stock, one of each item per guest, weapons for the Hollow only, and payment in full. A real fix is a per-game purse with a tight cap (about 60) beside the token; it needs a redeploy.
- **Cost:** a redeploy (the old contract stays on `?proof` under earlier contracts); `submitDay` rises to 7.0M HCU of the 20M budget.

## D57: the Séance leaves the game (game #6 review)
- **Problem:** once a game, any guest could ask whether any of up to 3 guests was Hollow. At 7 to 9 seats with 2 Hollow, one question splits the table almost in half for free, so a careful player always asked and the table talk mattered less.
- **Changed:** the button, the sheet and the client call are gone. The contract keeps `seance` (deployed; changing it needs a redeploy) and its tests, but nothing in the game calls it. The Lantern stays as the encrypted question: it reads one guest, and it is a relic you have to find.

## D58: the Séance comes back as a reward; quiet nights feed the altar (game #7 play-test)

- **Séance:** a perfect first-try score on the Dungeon task (sealed games only) earns it once a game: name 1 to 3 guests, and the contract answers, for your key alone, whether any is Hollow. A popup says the answer will land in your notes, and it pops up again when it arrives, so a slow KMS never holds up the table. Free and every game, it named the Hollow too easily (D57); earned once, it is a clue, not a verdict. The contract's `seance` is unchanged.
- **Quiet nights:** a sim with your seat snuffing 2 candles a day quieted 64% of night ones. 8 candles a day was tried and dropped (it tipped the 7-guest balance test); 6 still burn, plus 2 the day after a quiet night. With you snuffing 2 a day, night one still goes quiet about half the time: your snuffing is meant to matter. The contract's need is fixed per game, but the count lit is the castle's, so this holds on chain too.
- **Economy sim** (400 games a size): Keeper bots now pick up 55% of coins and 45% of purses in reach (were 30% and 25%), so shields and antidotes get bought (0.3 to 2.5 a game, by size). The Hollow have bought a dagger by day 2 in 59–100% of games. A dagger kills at most once a game in every run (once a day, while the contract has spares; never two daylight kills on one day). Sides with 8 candles, bots in every seat: Keepers 47.6%, Hollow 52.4% over 2,700 games, 3.5 days a game. A real Keeper snuffs more than a bot, which pulls it back toward even.

## D59: the Chrome play-test review (live build)

- **Going to the table early starved the Hollow.** Bots only take candles at bells, and calling the table early cancels the bells still to ring, so a quick player got quiet nights. Now the cancelled time still gives the Hollow a fair chance at each lit candle. In a sim with your seat calling the table at 40% of the day and snuffing 2 a day, the Hollow still kill about 1.7 times a game. A keener Hollow (taking more when short) was tried and dropped: 7 guests fell under the 40% Keeper floor.
- **Fixes:** a flood miss costs 25 gold (was 40); G says "You're there: …" instead of "no task left" while you stand at one; the shop hides stock counts in sealed games (the contract keeps stock encrypted); an empty relic roll says it is separate from the room's own find; the wallet card says when its balance settles; the judge page says slates are hidden on chain, but a solo tab plays the bots and can show theirs.

## D60: break test

- **A friend's copy leaked the Hollow.** Besides roles and items (D56), it carried the sigil map (keyed by Hollow seats), past ballots, tonight's marked victim, the bots' suspicion rows (a Hollow's row was flat), who climbed a hatch, the red letter's writer, per-seat shop records and the dice state (a seeded generator can be rolled back to the deal). `forSeat` now blanks or scrambles each one: ballots keep their count but not who cast them. A test covers the sigils, suspicion and dice.
- **Anyone could drive a sealed table's bots.** Game ids are public on chain, and `/api/sealed/day|night|dawn` took bot moves from any caller. The table now gets a random secret at creation, given only to the opening tab (kept across reloads); other calls get 403. The Chronicle stays open, since it only reads what the contract already made public.
- **Checked and fine:** no API key, private key or session secret in the build; the dev server refuses `.env` files and the live site only ever serves its page; junk bodies get 400/404/413; every game on chain still verifies (71 games, 82 verdicts, 0 mismatches); headless full games as Keeper and Hollow end with no page errors.
- **Also:** the Round Table patches its DOM instead of rebuilding it, so a new chat line no longer reloads every portrait (64 image nodes per two lines before, 0 after).

## D61: two outside reviews and the game #8 Hollow play-test

- **Docs, from the reviews:** the README no longer says "nobody (players, server, developer) can peek". It says the chain and other players can't inspect encrypted state, and that solo and host mode trust the local runtime. The task bar is framed as the Keepers' clock against the Hollow, which Hollow sabotage slows. The balance claim says the deployed contract seats 7 to 12 while the simulator also stress-tests up to 15. Honest limits opens with the trust boundary in one line. Vote claims say no *player* reads another's slate, since a host's tab picks its bots' votes.
- **Not taken:** reshaping the judge guide around five steps (it already has 3, 10 and 25 minute paths), and moving cSILVER out of the opening pitch (it was never in it). No new mechanics.
- **Game #8 (Hollow, live build):**
  - a solo Hollow's letter always names their partner (the contract names them anyway);
  - while the altar still needs candles, G and the compass lead a Hollow to the nearest red candle;
  - a Hollow's faked task no longer shows Keeper relic odds or relic news, and the chapel stops counting Hollow for a Hollow;
  - a refused forge says why (price, partner or ghost);
  - the overnight altar line says plainly what carried over;
  - the ITEMS wallet card explains that forged letters and torches are paid in the castle only;
  - barring a door reaches a little farther;
  - the private note on paper cards is readable.
- **Then done:**
  - The bots' AI wording now speaks in the first person, and the server strips "Ravi here…" openers and turns down a line the bot already said today.
  - A guest who did a room's task has read its ledger, so they call out your alibi lie about that room even if they weren't standing in it.
  - While a flood is on, the bells add nothing to the bar (everyone is bailing); your tasks count at the next bell.
  - The Grey Lady no longer walks the Dungeon.
- **Left on purpose:** pausing the clock with the map open. A shared table has one clock.

## D62: second break test (live build 98c604c)

- **Friends relay seats could be hijacked.**
  - Client ids are announced to the room, and the relay let a newcomer reconnect under any id. That dropped the real friend and sent the impostor the friend's private copy of the game.
  - Posting only checked that the `from` id was in the room, so anyone with the code could also speak as a friend.
  - Fix: each tab now makes a secret key with its id. Reconnecting under an id, and posting as it, require that key. The relay strips the key before passing a message on.
  - The host also takes position updates only for the sender's own seat.
- **One visitor could use up the hour's sealed tables** (a global cap) and lock judges out. Now each IP may open 4 tables an hour, read from the proxy's own X-Forwarded-For entry, which can't be faked.
- **The Chronicle call is open without the table key**, so friends' tabs can read it. It no longer waits in the table's move queue: a stranger asking mid-game, which the KMS refuses until game over, can't stall a live table.
- **Checked and fine:**
  - the live build is current;
  - the only setting found in the build is the public Sepolia RPC;
  - a reload mid-day resumes the same day, role and silver;
  - a friend can host and join through the keyed relay;
  - random-input solo games end with no page errors on desktop and phone sizes, for both sides;
  - tests 47/47.

## D63: two more reviews, the calls

The reviews scored Hollowmere 82 (2nd) and 87 (2nd). Both said the same thing in different words: the engineering is there, and a judge should see one game, not every feature.

- **Taken:**
  - The docs (README, JUDGE.md, the judge page) now lead with one proof cycle: private role → encrypted task → encrypted vote → KMS-proven banishment → encrypted night → KMS-proven victim. Silver, the shop, relics and the Séance are marked as optional depth.
  - Two randomized contract tests check the encrypted rules against a plain count:
    - random slates over 3 games: majority, tie, blank-majority and dead-seat slates;
    - random shopping by 4 Keepers for 3 shields and 2 antidotes, including forged earnings, blade bits a Keeper can't buy, a refused order and a sold-out shelf.
    - Contract tests: 41 → 43.
  - **Vote Seal:** you now choose whose slate to read.
  - **Sleep:** the button sat under the open map, so a tap walked you off. It now sits above the map.
  - **The castle's bar** keeps its label on phones; breakfast showed it bare.
  - **Practice shop:** no more "N left in the castle". A dropping dagger count told Keepers a Hollow had bought it. Sealed games already hid the shelf.
- **Checked and already fine:**
  - G leads a Hollow to a candle, then to the altar (headless run).
  - The uncapped-`earned` contract finding in an older report is stale: `_bank` caps at `EARN_CAP`.
  - The bar is consistently named "the castle's task bar".
- **Not taken:**
  - **Running solo bots on the server so the tab never knows a role.** It is the one real confidentiality gap, but it moves the engine's bot logic, movement and timers off the tab. That is a rewrite of the game loop, too risky for a live, submitted build. It stays in Honest limits.
  - Video edits and more human players are the author's to do.

## D64: the first two-browser game with a friend

Harsh played a sealed game against himself in two browsers. Joining and voice worked; sync did not.

- **Fixed:**
  - **Start:** the friend now sees the sealing card the moment the host starts, and goes back to the room if sealing fails. The setup button reads START THE GAME · N PEOPLE.
  - **Night:** the host used to wait for the chain's proof (minutes) before anyone's night ended, and a friend's tab ran ahead. Now the friend's move travels with their night. Once every person has slept, the host shows the verdict the contract will reach, and the proof checks it behind, the same way solo does. A friend who stays awake holds the night until they sleep or the night clock ends.
  - **Friends' chain moves wait for the contract to open that phase.** A night move sent while the day was still being proven was refused (WrongPhase), and the table then waited five minutes for it.
  - **The "you saw Mira bar a door" clue is gone.** Bots barred doors when a human walked behind them, and the clue claimed a sighting that never happened. A bot now won't bar a door anyone can see. The bar thud stays.
  - **Silver:** ITEMS showed the on-chain cSILVER balance from the last Round Table, and the shop showed silver you can spend. ITEMS now leads with the spendable amount and names the on-chain one as the last Round Table's.
  - **Leaving and rejoining:**
    - a friend who drops keeps their seat for 60 s;
    - a reload rejoins the same seat by wallet;
    - after 60 s, or on LEAVE, a sealed seat is "away", and the runner (the seat's chosen operator) sends a blank move for it on chain, including mid-phase;
    - someone entering the code after the start is told the game has begun;
    - a host who drops is waited for 2 min.
  - **Host resume:** a reloaded host reopens the same room and holds each friend's seat.
  - **MENU** in the game: room code and link, music, resync (friends), how to play, reconnect help, and leave or end (two taps).
  - **History:** the lobby lists your last 20 games with a link to each proof. A friends game that never ended never counted; that is why the stats stayed at 0.
  - **Public pages** (judge, proof, guide) no longer flash the landing page while they load; a pixel seal and "OPENING THE RECORD…" show instead.
  - **Phones:** the HUD tabs are icon-only and your role and silver pills wrap instead of scrolling out of sight.
- **Checked (headless, two browsers, local FHE chain):**
  - start sync;
  - a full game with every day and night proven;
  - a friend leaving mid-game, after which the host plays on and the proofs still match;
  - a reload rejoining the same seat;
  - a late stranger turned away.
- **Not fixed, by design:** "Stopped" games on the proof page are abandoned or task-bar wins. The contract has no way to end a game by the bar or by abandonment, and adding one means a redeploy.

### D64, after review

- A friend coming back now proves the wallet with a signature (signed in the tab, no pop-up). An address alone is public on chain, so anyone with the room link could claim a dropped friend's seat and read that friend's role.
- A friend leaving mid-night counts as a blank night move first, the same blank the runner sends on chain. Without it the castle had no verdict to check the chain against, and logged a quiet night while the chain could kill.
- If the host is a ghost and the last living friend leaves mid-night, the night now ends. Before, it never did.
- Guests accept a new host only while the old one is gone. Before, any player could send `host` and take over the others' screens.
- Ending a game clears RESUME. The solo quit button did nothing, because its `else` sat inside a comment.
- Tests:
  - an engine test for the mid-night leave;
  - a chain integration test: the runner sends a blank for a person only after that person's own wallet named it stand-in.
