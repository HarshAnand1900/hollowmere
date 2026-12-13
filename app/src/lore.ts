// Torn pages of Lord Aldren's diary, found one a day around the castle.
export const DIARY = [
  'The lake rose again tonight. The water has never reached the Great Hall before. I ordered the servants to move the silver to the Treasury.',
  'Seven guests arrived on the ferry. I did not invite seven. The boatman swears he carried only six.',
  'Someone has been in the Turret. There is black wax on the stairs, and the altar candles were lit by no hand of mine.',
  'The priest says the Hollow cannot be seen, only followed. Where they walk, the wax drips. Where they kill, it pools.',
  'I hid a spyglass in the Observatory. From the tower every candle in the castle can be counted. Every guest who carries one, too.',
  'The cook heard footsteps at midnight, then nothing. In the morning one chair at the Round Table stood empty.',
  'If you are reading this, the lake has taken me. Trust the ledger, not the faces. Banish them before the water reaches you.',
]

// One line of atmosphere per room, shown the first time each day you step in.
export const ROOM_MOOD: Record<string, string> = {
  hall: 'The fire never goes out. Nobody admits to feeding it.', gallery: 'Every portrait has your eyes on it. Or theirs on you.',
  library: 'Dust, ink and a draught from a shelf that should be a wall.', stairhall: 'The chandelier sways though there is no wind.',
  kitchen: 'Something is always simmering. Nobody eats it.', dining: 'Places set for more guests than there are guests.',
  entrance: 'Muddy boots in, none out. The doors are barred.', chapel: 'Candles lit by no hand you have seen.',
  garden: 'Roses in December. The gardener will not say how.', well: 'The rope is wet to the top. Somebody drew water at night.',
  wing: 'Fifteen doors under the eaves. The floorboards report every step.', tapestry: 'The woven tiger has been re-stitched. Recently.',
  linen: 'Warm sheets, a cold draught, a chute to the cellars.', music: 'The organ plays a note when the room is empty.',
  landing2: 'From the balcony you can see who sits where.', bath: 'Rain on the stone and a barometer that only falls.',
  study: 'The lord’s chair is still warm.', armory: 'One rack hook is empty. It was not yesterday.',
  spiral2: 'Two hundred steps. Somebody counts them out loud at night.', vault: 'The Hoard. Every coin a vote for leaving.',
  dungeon: 'Tally marks on the wall. The last set is unfinished.', landing0: 'The lift groans somewhere above you.',
  icehouse: 'Frost on the inside of the door.', crypt: 'More tombs than lords. Some lids sit crooked.',
  wine: 'One cask sounds hollow. So do some guests.', tunnels: 'The smugglers left. Their footprints did not.',
  battlements: 'The whole lake below, rising.', parlour: 'The chairs are still warm. Nobody admits to sitting in them.', cistern: 'Black water to the pillars’ knees. Something ripples when nobody moves.',
  turret: 'Black wax on the floor. The altar is warm.', clock: 'It runs slow when they are near.',
  belltower: 'The bell has rung once tonight already.', rookery: 'The ravens know every name. They will not say.',
  observatory: 'The stars over Hollowmere never move.', landing3: 'Wind under the door, and a voice in it.',
}

// "Familiar Stories": what the reading knight in the library reads aloud, one page a visit.
export const STORIES = [
  'A knight once guarded this library. He read every book but one. That one read him.',
  'The ferryman takes one coin from the living and two from the Hollow. Nobody knows why he can tell.',
  'Under the blood moon the portraits blink. Count the ones that do not.',
  'A wizard came for the stars and stayed for the soup. He has been late for ninety years.',
  'There was a bonfire on every tower once. The Hollow put them out, one by one, and called it mercy.',
  'The cat in chainmail was a knight. He lost a bet with the Grey Lady. He does not regret it.',
  'Seven guests sat at the first table. Six voted. The seventh was already Hollow and voted too.',
  'When the lake reaches the Great Hall, the castle will sink, and the Chronicle will float.',
]
/** Tarot cards in the observatory: one draw a day. [name, numeral, what it does]. */
export const TAROT: [string, string, string][] = [
  ['THE EMPEROR', 'IV', 'A purse of 8 coins falls from the deck.'],
  ['TIME', 'XIV', 'The clock forgets 20 seconds. Today runs longer.'],
  ['THE MOON', 'XVIII', 'Your torch drinks moonlight. It burns wider today.'],
  ['THE STAR', 'XVII', 'The star points the way to the gnome.'],
  ['THE FOOL', '0', 'A cat decides you are its fool. It follows you.'],
  ['THE TOWER', 'XVI', 'Something falls. Nothing breaks. Yet.'],
  ['DEATH', 'XIII', 'A cold hand on your shoulder. It lets go.'],
]
