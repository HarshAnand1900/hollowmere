# Hollowmere — design brief (for the AI design review)

A browser social-deduction game in a pixel-art castle. Entry for the Zama "Confidential Gaming" bounty: hidden
roles and every secret move are encrypted on chain with FHE (fully homomorphic encryption), so no server or host
can peek. One full game is about 15–25 minutes. Players: 1 human plus bots (solo), or friends plus bots.

## Setup
- Landing page → Alone with the house / Host a table (4-letter code) / Join a friend.
- Pick one of 14 named guests (plain human names, no archetypes) and a table size of 7–12. At 7 seats there are 2 Hollow.
- Sealing (about 2 min on the Sepolia testnet): the contract deals roles with encrypted randomness; your tab reads only
  your own letter. A Hollow letter names their partners. The Steward gives an optional castle tour while it seals.

## Day (150 s, four bells)
- Keepers: 3 room tasks a day, each a short mini-game (25 kinds: ledger, organ, safe, lockpick, scales, séance…).
  Passing fills the castle's bar ("the Hoard"). A full bar = Keepers win. Each task also rolls an encrypted relic
  (Ward, Vote Seal, Lantern, Silver) only you can read.
- Hollow: fake tasks or botch shared ones, carry red ritual candles to the Turret altar via secret passages, forge letters.
- Everyone: each room's ledger records who stood in it at each bell. Keepers can snuff candles.
- Daily twist (storm, lockdown, fallen portrait, double candles) and a flood event (run to the sluice in 45 s).
- Coins (from tasks) buy: shield 20, extra torch 10, vote seal 25, lantern "see a role" 40; Hollow: forge 15, poison 30.
- Diary pages: 7 lore pages of the castle's old lord, one a day. No mechanical effect.
- Navigation: 4 floors, lifts, a compass to your next task, click-to-travel on the map, G to walk to a task.

## Round Table (end of day)
- Recap → bot testimony (accusations, per-bell alibis) → your turn: give your alibi (may lie), ask up to 2 questions,
  then ONE move: catch a lie (from a ledger or what you saw), show a clue, accuse, defend, or stay quiet.
- Secret slates: everyone chalks a name, encrypted in the tab. Most chalks = banished. Role stays sealed until the end.
- Reveal shows at once, greyed "waiting for proof", then flips to PROVEN ✓ when the on-chain count is decrypted.

## Night (55 s walk)
- Keepers: sleep, vigil at a door (blocks a blade there), sneak/walk (may see or be seen), or listen at the Turret
  door to count candles.
- Hollow: meet at the altar; with enough lit candles (5 at 7 seats) they kill one guest. No kill on night 1 with 2+ Hollow.
- Solo: result is instant, proven on chain in the background. Friends: night waits for the chain.

## Breakfast → next day. End
- Keepers win by banishing every Hollow or filling the bar; Hollow win at parity.
- The Chronicle: every role decrypted publicly from the contract; each day/night's rooms, slates and moves, with
  proof links to the blockchain explorer.

## Known open issues (from human play-tests)
Bots sometimes invent events and mix pronouns; "0 saboteurs" readouts; desktop overlaps; night story order;
"your slate is sealed" shown before you pick; landing copy overclaims; no watch-only mode.

## Constraints for suggestions
- Keep it a solo-playable game against bots that a judge can finish in one sitting.
- Every secret that matters should stay meaningfully on chain (that is the bounty's point), but chain calls are slow
  (seconds to minutes), so flows must not block on them more than necessary.
- Small team: prefer cuts and simplifications over new systems.
