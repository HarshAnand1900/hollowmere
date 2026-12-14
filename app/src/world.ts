// The castle as one tile grid holding four floors side by side (cellars, ground, upper, tower).
// Every floor shares one footprint: the stair hall, lift and back stair sit at the same x,y on each,
// so the Vault is under the Round Table, the Crypt under the Chapel, and so on.
// Staircases are real walkable flights; their top or bottom tread is a "link" that carries you to the next floor.
import type { Room } from './engine.ts'

export type Area = Room | 'hall' | 'entrance' | 'garden' | 'turret' | 'stairhall' | 'landing0' | 'landing2' | 'landing3' | 'spiral2' | 'parlour' | 'cistern'
export const T = 48 // tile size in world px
export const FW = 60, FH = 40 // one floor, in tiles
export const FLOORS = 4
export const COLS = FW * FLOORS
export const ROWS = FH
export const W = COLS * T
export const H = ROWS * T

export const FLOOR = 0, WALL = 1, LOCKED = 2, PROP = 3, DECO = 4, VOID = 5 // DECO = solid furniture, VOID = open drop to the floor below

export interface Rect { x: number; y: number; w: number; h: number }
export interface Deco extends Rect { kind: string; solid: boolean }
export interface RoomDef extends Rect { // x,y,w,h include the walls; the interior is x+1 .. x+w-2
  id: Area
  floor: number
  label: string
  icon: string // pixel icon name (icons.ts)
  tint: [string, string]
  outdoor?: boolean
  prop: Rect & { kind: string; verb: string }
  decos: Deco[]
}

type D = [kind: string, x: number, y: number, w?: number, h?: number, solid?: boolean]
const s = (kind: string, x: number, y: number, w = 1, h = 1): D => [kind, x, y, w, h, true]
const f = (kind: string, x: number, y: number, w = 1, h = 1): D => [kind, x, y, w, h, false]

/** A room by its interior (floor-local x, y, w, h). Prop and deco offsets are relative to the interior; y = -1 is the wall above. */
function room(id: Area, floor: number, x: number, y: number, w: number, h: number, label: string, icon: string, tint: [string, string],
  prop: [kind: string, x: number, y: number, w: number, h: number, verb: string], decos: D[], outdoor = false): RoomDef {
  const ix = floor * FW + x, iy = y
  return {
    id, floor, label, icon, tint, outdoor, x: ix - 1, y: iy - 1, w: w + 2, h: h + 2,
    prop: { kind: prop[0], x: ix + prop[1], y: iy + prop[2], w: prop[3], h: prop[4], verb: prop[5] },
    decos: decos.map(([kind, dx, dy, w = 1, h = 1, solid = true]) => ({ kind, x: ix + dx, y: iy + dy, w, h, solid })),
  }
}

// Every floor shares one plan: west rooms x1–16, a 3-wide hall x18–20, the centre x22–37 (gallery, stair hall, entrance),
// a 3-wide hall x39–41, east rooms x43–58, and 3-wide cross halls at y15–17 on each side.
// The Guest Wing is the garret under the tower roof: fifteen real bedrooms on two corridors, a lounge and the lift landing
// between them, a storage attic at the south end. Floor-local tiles; the garret's interior is x4–34, y4–35 on the tower floor.
// Each chamber: a 3×3 room (bed, rug, trunk) and a front wall with its door in the middle. Seats are dealt across both
// corridors, so the night's traffic is spread out.
export const CHAMBERS = 15
const GX = 4, GY = 4 // the garret interior's origin
type Ch = { x: number; y: number; south: boolean } // interior top-left; south: the door is in the wall below
const NTOP = 4, NBOT = 12, STOP = 25, LEFT = [4, 8, 12], RIGHT = [22, 26, 30]
const CH: Ch[] = []
for (let k = 0; k < 3; k++) CH.push({ x: LEFT[k], y: NTOP, south: true }, { x: LEFT[k], y: STOP, south: true }, { x: RIGHT[k], y: NTOP, south: true }, { x: RIGHT[k], y: STOP, south: true }, { x: LEFT[k], y: NBOT, south: false })
const garret = () => {
  const d: D[] = [], at = (kind: string, x: number, y: number, w = 1, h = 1, solid = true): D => [kind, x - GX, y - GY, w, h, solid]
  const wall = (x: number, y: number, w = 1, h = 1) => d.push(at('partition', x, y, w, h))
  for (const c of CH) {
    const front = c.south ? c.y + 3 : c.y - 1, top = c.south ? c.y : c.y - 1
    wall(c.x - 1, top, 1, 4); wall(c.x + 3, top, 1, 4) // side walls (shared with the neighbour)
    wall(c.x, front); wall(c.x + 2, front); d.push(at('cdoor', c.x + 1, front, 1, 1, false))
    const by = c.south ? c.y : c.y + 1 // the bed sits against the back wall
    d.push(at('bed', c.x, by, 1, 2), at('crug', c.x + 1, by, 1, 2, false), at('crate', c.x + 2, c.south ? c.y : c.y + 2))
    d.push(at(c.south ? 'painting' : 'shoes', c.x + 1, c.south ? c.y - 1 : c.y + 2, 1, 1, false))
  }
  wall(33, NTOP, 2, 4); wall(33, STOP, 2, 4) // the eaves past the last chamber
  wall(4, NBOT + 3, 12, 1) // the north chambers' back wall above the lounge
  wall(4, STOP - 1, 12, 1); wall(21, STOP - 1, 14, 1) // the lounge's south wall; the spine runs through at x16–20
  return d
}
/** Guest i's chamber interior, in world px. Seen from outside it is dark. */
export function chamberRect(i: number) { const c = CH[i]; return { x: (3 * FW + c.x) * T, y: c.y * T, w: 3 * T, h: 3 * T } }
/** The middle of guest i's door, in world px: stand here to guard it. */
export function chamberDoor(i: number) { const c = CH[i]; return { x: (3 * FW + c.x + 1.5) * T, y: (c.south ? c.y + 3.5 : c.y - 0.5) * T, south: c.south } }
const wineCasks: D[] = [[4, 4], [6, 4], [8, 4], [11, 4], [13, 4], [3, 8], [7, 8], [10, 8], [13, 9], [5, 12], [9, 12], [12, 13], [3, 15], [7, 16], [11, 17]].map(([x, y]) => s('barrel', x, y))

export const ROOMS: RoomDef[] = [
  // ======== 1 · ground floor
  room('hall', 1, 1, 1, 16, 13, 'Great Hall', 'bell', ['#3a1c20', '#401f24'], ['table', 5, 4, 6, 4, 'Ring the bell: call the Round Table'],
    [f('rug', 3, 2, 10, 9), s('fireplace', 6, 0, 4, 1), s('armor', 0, 0), s('armor', 15, 0), s('armor', 0, 12), s('armor', 15, 12),
      s('candelabra', 2, 2), s('candelabra', 13, 2), s('candelabra', 2, 10), s('candelabra', 13, 10),
      f('banner', 2, -1), f('banner', 13, -1), f('rosewindow', 7, -1, 2, 1), f('portrait', 0, -1), f('portrait', 15, -1)]),
  room('gallery', 1, 22, 1, 16, 5, 'Portrait Gallery', 'frame', ['#2e2430', '#332836'], ['portraits', 5, 0, 6, 1, 'Spot what changed in the portrait'],
    [s('statue', 0, 0), s('statue', 15, 0), f('runner', 0, 2, 16, 1), s('bench', 2, 4, 2, 1), s('bench', 12, 4, 2, 1), f('curtain', 1, -1), f('curtain', 14, -1)]),
  room('library', 1, 43, 1, 16, 13, 'Library', 'book', ['#3a2a1c', '#40301f'], ['shelf', 3, 0, 7, 1, 'Search the shelves'],
    [s('bookcase', 0, 8, 1, 4), s('bookcase', 15, 3, 1, 5), f('rug', 3, 4, 9, 5), s('desk', 6, 6, 3, 1), s('globe', 2, 11), s('chair', 10, 9),
      s('candelabra', 14, 12), f('secretcase', 11, -1), f('papers', 7, 9, 2, 1), f('books', 12, 1)]),
  // the Great Stair's core: left arm up to the upper floor, right arm down to the cellars, the cage lift between
  room('stairhall', 1, 22, 7, 16, 12, 'Grand Stair Hall', 'stairs', ['#2b2830', '#302c36'], ['gclock', 15, 0, 1, 1, ''],
    [f('archwindow', 5, -1, 6, 1), s('cagetop', 7, 5, 2, 1), f('chandelier', 5, 9, 6, 2), s('statue', 0, 11), s('statue', 15, 11), s('plant', 0, 0)]),
  room('kitchen', 1, 1, 19, 16, 9, 'Kitchen', 'cup', ['#3b2519', '#42291c'], ['cups', 9, 0, 4, 1, 'Lend the cook a hand'],
    [s('barrel', 15, 0), s('worktable', 6, 3, 4, 2), s('cauldron', 12, 6), s('sacks', 9, 7), f('herbs', 5, -1, 3, 1), s('crate', 15, 8), f('hay', 4, 7, 2, 1)]),
  room('dining', 1, 1, 29, 16, 10, 'Dining Room', 'plate', ['#33231c', '#382720'], ['dining', 5, 3, 6, 3, 'Seat the place cards'],
    [s('candelabra', 0, 0), s('candelabra', 15, 0), s('cabinet', 0, 9), s('cabinet', 15, 9), f('painting', 7, -1), f('rug', 3, 2, 10, 5)]),
  // the foyer under the Great Stair: everyone crosses it, all day
  room('entrance', 1, 22, 20, 16, 19, 'Entrance Hall', 'board', ['#2b2830', '#302c36'], ['board', 6, 3, 4, 1, 'Read the servants’ bell board'],
    [f('runner', 6, 2, 4, 16), s('statue', 0, 0), s('statue', 15, 0), f('chandelier', 6, 7, 4, 2), s('candelabra', 0, 7), s('candelabra', 15, 7),
      s('bench', 2, 11, 2, 1), s('bench', 12, 11, 2, 1), s('plant', 0, 14), s('plant', 15, 14), f('rug', 2, 13, 3, 3), f('rug', 11, 13, 3, 3), s('statue', 0, 18), s('statue', 15, 18), f('gate', 6, 18, 4, 1)]),
  room('chapel', 1, 43, 19, 16, 10, 'Chapel', 'candle', ['#3a3836', '#403e3b'], ['votive', 6, 0, 4, 1, 'Tend the chapel'],
    [s('pew', 2, 3, 4, 1), s('pew', 10, 3, 4, 1), s('pew', 2, 6, 4, 1), s('pew', 10, 6, 4, 1), f('aisle', 6, 1, 4, 9), s('confessional', 15, 0, 1, 2),
      f('stained', 1, -1), f('stained', 13, -1), f('fresco', 6, -1, 4, 1)]),
  room('garden', 1, 43, 30, 8, 9, 'Rose Cloister', 'rose', ['#1f3322', '#233826'], ['knight', 3, 3, 2, 3, 'Place a rose in the knight’s gauntlet (5 coins)'],
    [s('rosebush', 0, 0), s('rosebush', 7, 0), s('rosebush', 0, 8), s('rosebush', 7, 8), f('roses', 1, 7, 6, 1), f('path', 1, 1, 6, 1)], true),
  room('well', 1, 52, 30, 7, 9, 'Courtyard Well', 'bucket', ['#2c2f2a', '#31342e'], ['well', 2, 3, 2, 2, ''],
    [s('barrel', 0, 0), s('crate', 6, 0), f('hay', 0, 7, 2, 1), f('puddle', 5, 5), f('ladder', 4, 7)], true),

  // ======== 2 · upper floor
  room('tapestry', 2, 1, 1, 37, 5, 'Tapestry Gallery', 'needle', ['#2c2a3a', '#312e40'], ['loom', 16, 0, 4, 1, 'Stitch the torn patch'],
    [...[1, 6, 11, 23, 28, 33].map(x => f('tapestry', x, -1, 3, 1)), s('armor', 0, 0), s('armor', 36, 0), s('bench', 4, 4, 2, 1), s('bench', 30, 4, 2, 1), f('runner', 0, 2, 37, 1)]),
  // a warm sitting room off the gallery stairs: somewhere to be seen, or not
  room('parlour', 2, 1, 7, 16, 7, 'Withdrawing Room', 'cup', ['#3a2420', '#40281f'], ['gclock', 15, 0, 1, 1, ''],
    [s('fireplace', 6, 0, 4, 1), f('rug', 3, 2, 10, 4), s('chair', 4, 3), s('chair', 11, 3), s('desk', 7, 4, 2, 1), s('bookcase', 0, 0, 1, 3), s('plant', 0, 6), f('portrait', 2, -1), f('portrait', 12, -1)]),
  room('linen', 2, 1, 19, 16, 9, 'Linen Room', 'key', ['#30302a', '#35352e'], ['linen', 6, 0, 5, 1, 'Find the drafty panel'],
    [s('basket', 15, 0), s('basket', 15, 2), f('sheets', 6, 3, 4, 2), f('chute', 14, 7)]),
  room('music', 2, 1, 29, 16, 10, 'Music Room', 'note', ['#2e2228', '#33262c'], ['organ', 5, 0, 6, 1, 'Play the organ'],
    [s('harp', 13, 3), s('chair', 2, 3), f('rug', 5, 3, 6, 4), s('candelabra', 15, 9), f('skull', 12, -1)]),
  room('landing2', 2, 22, 7, 16, 12, 'Balcony', 'stairs', ['#2b2830', '#302c36'], ['plaque', 9, 10, 2, 1, 'Read the notice'],
    [s('cagetop', 7, 5, 2, 1), s('statue', 15, 0)]),
  // an open-air colonnade over the flooded lake: ten pillars ring a brass weather station
  room('bath', 2, 22, 20, 16, 19, 'Rain Loggia', 'drop', ['#2a3238', '#2e363c'], ['station', 7, 8, 2, 2, 'Wipe the rain off the barometer'],
    [...[[1, 0], [5, 0], [10, 0], [14, 0], [1, 18], [5, 18], [10, 18], [14, 18], [1, 5], [14, 5], [1, 12], [14, 12]].map(([x, y]) => s('pillar', x, y)),
      f('forecast', 3, -1, 2, 1), f('lakemark', 11, -1), s('telescope', 15, 8), f('wetstone', 2, 1, 12, 16),
      f('puddle', 4, 4), f('puddle', 12, 10), f('puddle', 9, 15), f('puddle', 3, 14)], true),
  room('study', 2, 43, 1, 16, 13, 'Lord’s Study', 'dial', ['#33261a', '#382a1d'], ['deskdial', 6, 2, 3, 1, 'Crack the safe dial'],
    [s('bookcase', 0, 8, 1, 4), s('bookcase', 15, 0, 1, 4), f('rug', 4, 4, 8, 5), s('globe', 14, 11), s('chair', 7, 4), s('fireplace', 2, 12, 3, 1), f('painting', 7, -1), f('curtain', 14, -1)]),
  room('armory', 2, 43, 19, 16, 10, 'Armory', 'shield', ['#272b31', '#2c3037'], ['rack', 5, 0, 6, 1, 'Strap the armour on the stand'],
    [s('armor', 0, 0), s('armor', 0, 9), s('crate', 15, 0), s('dummy', 7, 5), s('anvil', 11, 6), s('barrel', 15, 9), f('crack', 9, 3)]),
  room('spiral2', 2, 43, 30, 16, 9, 'Tower Stair', 'stairs', ['#26242c', '#2a2830'], ['gclock', 0, 0, 1, 1, ''],
    [s('statue', 15, 8), s('candelabra', 15, 0), f('runner', 2, 4, 8, 1)]),

  // ======== 0 · cellars
  room('vault', 0, 1, 1, 16, 13, 'The Vault', 'chest', ['#33301a', '#39351d'], ['hoard', 6, 4, 4, 2, 'Stack the Hoard on the scales'],
    [s('pillar', 1, 1), s('pillar', 14, 1), s('pillar', 1, 11), s('pillar', 14, 11), s('gold', 3, 9), s('gold', 12, 9), s('scales', 12, 4)]),
  room('dungeon', 0, 22, 1, 16, 5, 'Dungeon', 'ghost', ['#222024', '#262428'], ['cell', 5, 0, 6, 1, 'Hold a séance'],
    [s('cage', 0, 4), s('cage', 15, 4), f('chains', 5, -1, 6, 1), f('skeleton', 3, 3, 2, 1), f('bones', 11, 2)]),
  room('landing0', 0, 22, 7, 16, 12, 'Cellar Landing', 'stairs', ['#24222a', '#28262e'], ['plaque', 9, 10, 2, 1, 'Read the notice'],
    [s('cagetop', 7, 5, 2, 1), s('barrel', 15, 0), s('barrel', 15, 11), s('candles', 0, 0)]),
  // a pillared vault of standing water: the cellars' dark hub, the Drowned Boy's haunt
  room('cistern', 0, 22, 20, 16, 11, 'Cistern', 'drop', ['#1c2428', '#20292e'], ['well', 7, 4, 2, 2, ''],
    [...[[2, 2], [6, 1], [9, 1], [13, 2], [2, 8], [6, 9], [9, 9], [13, 8]].map(([x, y]) => s('pillar', x, y)),
      f('puddle', 4, 5), f('puddle', 11, 3), f('puddle', 10, 7), f('puddle', 3, 9), f('puddle', 14, 5), f('web', 0, -1), f('web', 15, -1), f('rats', 12, 10)]),
  room('icehouse', 0, 43, 1, 16, 13, 'Ice House', 'snow', ['#1e2a33', '#223039'], ['iceblock', 6, 4, 4, 2, 'Chip the ice before it refreezes'],
    [s('ice', 0, 0), s('ice', 15, 0), s('ice', 1, 11), s('ice', 14, 11), s('ice', 3, 2), s('ice', 12, 8), f('frost', 4, 8, 8, 2), f('frozenrose', 12, 1)]),
  room('crypt', 0, 43, 19, 16, 10, 'Crypt', 'skull', ['#1d2a24', '#213029'], ['tomb', 6, 3, 4, 2, 'Slide the tomb lid'],
    [s('coffin', 0, 0, 1, 2), s('coffin', 15, 0, 1, 2), s('coffin', 1, 6, 1, 2), s('coffin', 14, 6, 1, 2), f('bones', 4, 8), s('candles', 4, 1), s('candles', 11, 1), f('web', 0, -1), f('web', 15, -1)]),
  room('wine', 0, 1, 19, 16, 20, 'Wine Cellar', 'bottle', ['#2a1e1e', '#2f2222'], ['casks', 9, 0, 5, 1, 'Mind the casks'],
    [...wineCasks, s('winerack', 15, 10, 1, 3), f('web', 0, -1), f('puddle', 8, 18)]),
  room('tunnels', 0, 22, 32, 37, 7, 'Smugglers’ Tunnels', 'boot', ['#24201c', '#28231f'], ['grate', 14, 0, 3, 1, 'Find the way by the candle’s lean'],
    [s('pillar', 4, 2), s('pillar', 4, 5), s('pillar', 20, 3), s('pillar', 28, 2), s('pillar', 28, 5), s('crate', 12, 4), s('crate', 12, 5), s('barrel', 22, 1),
      f('pipes', 0, 6, 6, 1), f('rats', 16, 6), f('web', 36, 0), f('ladder', 34, 5)]),

  // ======== 3 · tower and roof
  room('battlements', 3, 1, 1, 37, 38, 'Battlements', 'flag', ['#2a2c30', '#2e3034'], ['lookout', 16, 0, 4, 1, 'Watch the arrow slits'],
    [s('gargoyle', 0, 0), s('gargoyle', 0, 37), s('gargoyle', 36, 37), f('flag', 6, -1), f('flag', 28, -1), s('brazier', 1, 10)], true),
  room('wing', 3, GX, GY, 31, 32, 'Guest Wing', 'bed', ['#2f2633', '#342a38'], ['chambers', 25, 17, 3, 1, 'Pick a guest’s drawer lock'],
    [...garret(), s('cagetop', 25, 8, 2, 1), f('runner', 0, 5, 31, 1), f('runner', 0, 26, 31, 1), f('runner', 13, 0, 3, 32)]),
  // the Turret: the Hollow's hall, the whole north-east block. Three ways in, none of them for Keepers: the bookcase
  // from the Library, a locked door off the east hall, and a locked door off the cross hall to the south
  room('turret', 3, 43, 1, 9, 13, 'Turret', 'dagger', ['#2a1d33', '#2f2139'], ['altar', 3, 3, 3, 1, 'The ritual altar'],
    [f('rug', 1, 2, 7, 5), s('candelabra', 0, 0), s('candelabra', 8, 0), s('candelabra', 0, 12), s('candelabra', 8, 12), s('bench', 1, 8, 3, 1), s('bench', 5, 8, 3, 1), f('bones', 1, 11), f('secretcase', 4, -1)]),
  room('belltower', 3, 53, 1, 6, 13, 'Bell Tower', 'bell', ['#2c2a26', '#312e2a'], ['bell', 1, 0, 4, 2, 'Pull the rope on the swing'],
    [f('beams', 0, -1, 6, 1), f('rope', 1, 3), s('crate', 0, 12), s('crate', 5, 12), f('feathers', 3, 6)]),
  room('rookery', 3, 43, 19, 9, 10, 'Rookery', 'feather', ['#24242a', '#28282e'], ['perch', 3, 0, 4, 1, ''],
    [s('birdcage', 0, 3), s('birdcage', 8, 3), s('birdcage', 0, 8), f('feathers', 4, 4, 2, 2), f('raven', 6, 8)]),
  room('clock', 3, 53, 19, 6, 10, 'Clock Room', 'clock', ['#2e2a22', '#332e26'], ['clockface', 1, 0, 4, 1, 'Set the stopped clock'],
    [f('gears', 0, 3, 2, 2), f('gears', 4, 5, 2, 2), f('pendulum', 3, 2, 1, 2)]),
  room('observatory', 3, 43, 30, 8, 9, 'Observatory', 'star', ['#161c33', '#1a2140'], ['telescope', 3, 3, 2, 2, 'Join the constellation'],
    [f('starrug', 0, 1, 8, 7), s('globe', 0, 0), s('desk', 6, 0, 2, 1), s('books', 0, 8), f('papers', 6, 8)]),
  room('landing3', 3, 52, 30, 7, 9, 'Tower Landing', 'stairs', ['#26242c', '#2a2830'], ['plaque', 4, 8, 2, 1, 'Read the notice'],
    [s('candelabra', 6, 0), s('statue', 0, 8)]),
]
export const ROOM = Object.fromEntries(ROOMS.map(r => [r.id, r])) as Record<Area, RoomDef>

// Set dressing: the clutter of people living here. Offsets are interior-relative like room(); y = -1 hangs on the top wall.
const DRESS: Partial<Record<Area, D[]>> = {
  hall: [f('swords', 1, -1), f('portrait', 4, -1), f('shield', 5, -1), f('antlers', 10, -1), f('portrait', 11, -1), f('shield', 12, -1), f('swords', 14, -1),
    s('grandclock', 0, 6), f('logs', 10, 1), f('dogbed', 3, 1, 2, 1), f('goblet', 1, 4), f('goblet', 14, 8), f('candlestub', 12, 11)],
  gallery: [f('portrait', 3, -1), f('portrait', 12, -1), f('ropepost', 4, 1), f('ropepost', 11, 1), f('candlestub', 4, 4), f('petals', 10, 3)],
  library: [s('bookcase', 0, 1, 1, 4), f('ladder2', 14, 1, 1, 2), f('booksstack', 4, 10), f('booksstack', 12, 10), f('scrolls', 1, 6), f('candlestub', 5, 2),
    f('map', 11, -1, 2, 1), f('inkspill', 9, 8)],
  stairhall: [f('banner', 1, -1), f('banner', 14, -1), f('portrait', 4, -1), f('portrait', 11, -1),
    s('vase', 15, 4), s('vase', 0, 4), f('petals', 6, 10)],
  kitchen: [f('pots', 13, -1, 2, 1), f('knives', 8, -1), s('oven', 13, 0, 2, 1), f('bread', 7, 1), f('onions', 3, 8), f('flourspill', 10, 6), f('bucket', 14, 7), f('logs', 12, 8)],
  dining: [f('portrait', 10, -1), f('plates', 12, -1, 2, 1), s('sideboard', 6, 9, 3, 1), f('winespill', 11, 7), f('candlestub', 2, 7), f('goblet', 13, 2)],
  entrance: [s('coatrack', 1, 0), s('umbrella', 14, 0), f('footprints', 3, 1, 2, 4), f('footprints', 11, 1, 2, 4), f('portrait', 2, -1), f('portrait', 13, -1), f('mud', 10, 5)],
  chapel: [s('font', 14, 8), s('pulpit', 0, 0), f('candlestub', 1, 8), f('candlestub', 14, 5), f('candlestub', 5, 9), f('stained', 11, -1), f('petals', 8, 5)],
  garden: [f('ivy', 0, -1, 8, 1), f('butterflybush', 5, 1)],
  well: [f('bucket', 5, 2), f('ivy', 0, -1, 7, 1), f('washline', 0, 6, 4, 1)],
  // the lounge (interior y12–19) and the attic (y28–31): a stove, a water tank, old trunks
  wing: [s('cabinet', 11, 4), s('cabinet', 11, 25), s('chimney2', 6, 13), s('tank', 21, 14, 2, 2), f('rug', 2, 14, 8, 4), s('bench', 3, 18, 2, 1), s('chair', 9, 15), s('chair', 2, 15), s('bookcase', 0, 12, 1, 3),
    s('crate', 0, 28), s('crate', 1, 28), s('barrel', 30, 28), s('barrel', 30, 29), s('crate', 24, 31), s('crate', 6, 31), f('web', 0, 27), f('web', 30, 27), f('feathers', 18, 30),
    f('candlestub', 15, 4), f('candlestub', 15, 25), f('puddle', 20, 30)],
  tapestry: [s('spinningwheel', 21, 4), f('yarn', 10, 3), f('yarn', 26, 3), f('candlestub', 35, 4)],
  parlour: [f('goblet', 7, 3), f('booksstack', 13, 5), f('candlestub', 1, 4), f('logs', 10, 1)],
  linen: [f('washline', 2, 1, 4, 1), s('mangle', 12, 0), s('tub', 12, 7), f('shelf2', 12, -1, 3, 1), f('soapsuds', 9, 6)],
  music: [s('piano', 1, 7, 3, 2), f('sheetmusic', 7, 7, 2, 1), f('lute', 14, 0), f('portrait', 1, -1), f('violin', 13, -1), f('candlestub', 10, 8)],
  landing2: [f('portrait', 1, -1), f('portrait', 14, -1), f('rug', 5, 10, 4, 1), s('bench', 1, 3, 2, 1), s('plant', 0, 0)],
  bath: [s('urn', 7, 14), f('lilies', 3, 10), f('lilies', 12, 3), s('bench', 4, 17, 2, 1), s('bench', 10, 17, 2, 1)],
  study: [f('portrait', 3, -1), f('map', 10, -1, 2, 1), s('chair', 1, 1), f('papers', 10, 10, 2, 1), f('booksstack', 12, 3), f('inkspill', 5, 6)],
  armory: [f('shield', 12, -1), f('swords', 13, -1), f('shield', 14, -1), s('weaponrack', 15, 4, 1, 2), s('grindstone', 3, 8), f('target', 6, -1)],
  spiral2: [f('portrait', 3, -1), f('portrait', 7, -1), s('armor', 15, 4), f('web', 15, -1)],
  vault: [s('chest', 1, 6), s('chest', 14, 9), f('coins', 4, 2), f('coins', 11, 10), f('shield', 7, -1)],
  dungeon: [f('shackles', 1, -1), f('tally', 13, -1), f('straw', 12, 3, 2, 1), f('bucket', 2, 1), f('puddle', 8, 3)],
  landing0: [f('runes', 1, -1), s('crate', 0, 11), f('straw', 3, 10, 2, 1)],
  cistern: [f('bones', 1, 5), s('barrel', 0, 0), s('crate', 15, 10)],
  icehouse: [f('icicles', 0, -1, 16, 1), f('hooks', 8, -1, 3, 1), f('snowpile', 7, 10, 2, 1)],
  crypt: [s('urn', 7, 9), f('skulls', 5, -1), f('skulls', 10, -1), f('candlestub', 8, 7), f('mushrooms', 13, 4)],
  wine: [f('mushrooms', 2, 12), f('rats', 6, 14), f('winespill', 9, 15), f('bottles', 12, 19)],
  tunnels: [f('bones', 8, 1), f('mushrooms', 18, 5), f('lanternhook', 10, -1), f('mushrooms', 30, 1), f('footprints', 24, 3, 4, 1), f('straw', 2, 1, 2, 1)],
  battlements: [f('banner', 10, -1), f('banner', 24, -1)],
  turret: [f('runes', 2, 5, 5, 2), f('blackwax', 4, 6), f('candlestub', 0, 6)],
  clock: [f('cogs', 2, 7), f('oilcan', 4, 8)],
  belltower: [f('feathers', 1, 9, 2, 2)],
  rookery: [f('nest', 7, 1), f('nest', 1, 1), f('droppings', 4, 6, 3, 2)],
  observatory: [f('starchart', 2, -1, 2, 1), f('papers', 2, 6)],
  landing3: [f('portrait', 2, -1), f('web', 0, -1)],
}
// curios: board-inspired set pieces you can walk up to and use (E)
DRESS.library!.push(s('reader', 13, 0), f('moonwindow', 13, -1))
DRESS.wing!.push(s('bonfire', 12, 15))
DRESS.tunnels!.push(s('campfire', 8, 3), f('bedroll', 6, 4, 2, 1))
DRESS.observatory!.push(s('tarottable', 6, 6))
DRESS.landing0!.push(f('sitskel', 5, 6))
DRESS.crypt!.push(s('boneking', 7, 0, 2, 1))
DRESS.garden!.push(f('mossknight', 1, 5, 2, 1))
DRESS.turret!.push(f('tarotframe', 2, -1), f('tarotframe', 6, -1))
DRESS.dining!.push(f('tarotframe', 14, -1))
DRESS.parlour!.push(s('teapot', 8, 3)) // on the desk
DRESS.cistern!.push(f('drownedbell', 10, 5, 2, 1), f('sluice', 7, -1, 2, 1)) // the Flood's cellar station is the sluice wheel
DRESS.belltower!.push(f('ropecleat', 5, 4))
for (const [id, ds] of Object.entries(DRESS) as [Area, D[]][]) {
  const r = ROOM[id], ix = r.x + 1, iy = r.y + 1
  for (const [kind, dx, dy, w = 1, h = 1, solid = true] of ds) r.decos.push({ kind, x: ix + dx, y: iy + dy, w, h, solid })
}

// ---------------------------------------------------------------- staircases (drawn treads), links between floors

/** A flight of stairs on one floor: the treads you walk along. Its link tile is the end where it leaves this floor. */
export interface Flight extends Rect { floor: number; kind: 'grand' | 'back' | 'spiral' }
const fl = (floor: number, x: number, y: number, w: number, h: number, kind: Flight['kind']): Flight => ({ floor, x: floor * FW + x, y, w, h, kind })
export const FLIGHTS: Flight[] = [
  fl(1, 24, 9, 2, 8, 'grand'), fl(2, 24, 9, 2, 8, 'grand'), // the Great Stair, left arm: ground ↔ upper
  fl(0, 34, 9, 2, 8, 'grand'), fl(1, 34, 9, 2, 8, 'grand'), // right arm: cellars ↔ ground
  fl(2, 34, 9, 2, 8, 'grand'), fl(3, 33, 11, 2, 4, 'grand'), // right arm on: upper ↔ the garret landing
  fl(1, 1, 20, 1, 6, 'back'), fl(2, 1, 20, 1, 6, 'back'), // the Servants' Stair: kitchen ↔ linen room
  fl(1, 2, 20, 1, 6, 'back'), fl(0, 2, 20, 1, 6, 'back'), // kitchen ↔ wine cellar
  fl(2, 2, 20, 1, 6, 'back'), fl(3, 8, 32, 1, 4, 'back'), // linen room ↔ garret attic
  fl(2, 54, 33, 2, 2, 'spiral'), fl(3, 54, 33, 2, 2, 'spiral'),
]

export type LinkKind = 'stair' | 'lift' | 'secret' | 'chute'
export interface Link { kind: LinkKind; x: number; y: number; ex: number; ey: number; floor: number; group: string; dead?: boolean }
// x,y: the tile that carries you away; ex,ey: where you appear when you arrive here from a partner
const L = (floor: number, x: number, y: number, ex: number, ey: number, kind: LinkKind, group: string, dead = false): Link =>
  ({ kind, group, floor, x: floor * FW + x, y, ex: floor * FW + ex, ey, dead })
export const LINKS: Link[] = [
  ...[24, 25].flatMap(x => [L(1, x, 9, x, 17, 'stair', `grand${x}`), L(2, x, 16, x, 8, 'stair', `grand${x}`)]),
  ...[34, 35].flatMap(x => [L(0, x, 9, x, 17, 'stair', `cellar${x}`), L(1, x, 16, x, 8, 'stair', `cellar${x}`)]),
  ...[34, 35].flatMap(x => [L(2, x, 9, x, 17, 'stair', `garret${x}`), L(3, x - 1, 14, x - 1, 10, 'stair', `garret${x}`)]),
  L(2, 2, 20, 2, 26, 'stair', 'servants'), L(3, 8, 35, 8, 31, 'stair', 'servants'),
  L(1, 1, 20, 1, 26, 'stair', 'backup'), L(2, 1, 25, 1, 19, 'stair', 'backup'),
  L(1, 2, 25, 2, 19, 'stair', 'backdown'), L(0, 2, 20, 2, 26, 'stair', 'backdown'),
  ...[54, 55].flatMap(x => [L(2, x, 33, x, 35, 'stair', `spiral${x}`), L(3, x, 34, x, 32, 'stair', `spiral${x}`)]),
  L(1, 56, 37, 56, 36, 'stair', 'ladder'), L(0, 56, 37, 55, 37, 'stair', 'ladder'),
  ...[0, 1, 2, 3].flatMap(f => [29, 30].map(x => L(f, x, 13, x, 14, 'lift', 'lift'))),
  L(1, 54, 1, 54, 2, 'secret', 'bookcase'), L(3, 47, 1, 47, 2, 'secret', 'bookcase'),
  // Hollow passages (like vents): a floor hatch anyone can see, only the Hollow can open. Each joins two far-apart rooms.
  L(1, 15, 26, 14, 26, 'secret', 'hole-priest'), L(1, 44, 20, 45, 20, 'secret', 'hole-priest'), // Kitchen ↔ Chapel
  L(1, 2, 30, 3, 30, 'secret', 'hole-crypt'), L(0, 57, 27, 56, 27, 'secret', 'hole-crypt'), // Dining Room ↔ Crypt
  L(2, 15, 37, 14, 37, 'secret', 'hole-wall'), L(2, 57, 27, 56, 27, 'secret', 'hole-wall'), // Music Room ↔ Armory
  L(0, 23, 33, 24, 33, 'secret', 'hole-drain'), L(0, 44, 2, 45, 2, 'secret', 'hole-drain'), // Smugglers' Tunnels ↔ Ice House
  L(2, 15, 26, 15, 25, 'chute', 'chute'), L(0, 15, 26, 15, 25, 'chute', 'chute', true),
]

/** Where you may hide (press E on the tile): you go dark until you move. */
export const HIDES: { x: number; y: number; floor: number; label: string }[] = [
  [1, 8, 9, 'under the Round Table'], [1, 23, 1, 'behind the gallery curtain'], [1, 57, 19, 'in the confessional'], [1, 44, 30, 'behind the rosebush'],
  [1, 2, 38, 'behind the sideboard'], [1, 16, 25, 'in the pantry'],
  [2, 37, 5, 'behind the last tapestry'], [2, 2, 12, 'behind the bookcase'], [2, 57, 1, 'behind the study curtains'], [2, 44, 19, 'beside the suit of armour'], [2, 24, 25, 'behind a pillar'], [2, 35, 32, 'behind a pillar'],
  [0, 24, 23, 'behind a cistern pillar'], [0, 35, 29, 'in the dark by the cistern'], [1, 23, 35, 'behind the foyer statue'], [0, 5, 31, 'among the casks'], [0, 13, 35, 'among the casks'], [0, 23, 1, 'in the empty cell'], [0, 45, 26, 'in the empty tomb'], [0, 44, 1, 'behind the ice'],
  [3, 11, 17, 'behind the stove'], [3, 25, 20, 'behind the water tank'], [3, 5, 33, 'among the old trunks'], [3, 16, 9, 'in the linen press'], [3, 34, 11, 'under the eaves'], [3, 16, 30, 'in the boot cupboard'], [3, 33, 33, 'behind the barrels'], [3, 8, 1, 'in a crenel'], [3, 44, 37, 'under the telescope cover'],
].map(([floor, x, y, label]) => ({ floor: floor as number, x: (floor as number) * FW + (x as number), y: y as number, label: label as string }))

/** Who may use what: floors open today, and whether secret doors (and the Turret door) open for you. */
export interface Access { open: (floor: number) => boolean; secret: boolean }
export const ALL: Access = { open: () => true, secret: true }

export function linkOk(a: Link, b: Link, acc: Access) {
  if (a.dead) return false
  if (a.kind === 'secret') return acc.secret
  return acc.open(a.floor) && acc.open(b.floor)
}

// ---------------------------------------------------------------- the grid

export const grid = new Uint8Array(COLS * ROWS).fill(WALL)
export const areaGrid: (Area | null)[] = new Array(COLS * ROWS).fill(null)
export const idx = (x: number, y: number) => y * COLS + x
export const linkAt = new Map<number, Link>()
export const flightAt = new Map<number, Flight>()

function carve(f: number, x0: number, y0: number, x1: number, y1: number, v = FLOOR, area: Area | null = null) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { grid[idx(f * FW + x, y)] = v; areaGrid[idx(f * FW + x, y)] = area }
}

for (const r of ROOMS) carve(0, r.x + 1, r.y + 1, r.x + r.w - 2, r.y + r.h - 2, FLOOR, r.id)

// halls (no area): two 3-wide north–south halls and the 3-wide cross halls on each side
const HALLS: [number, number, number, number, number][] = [
  [1, 18, 1, 20, 38], [1, 39, 1, 41, 38], [1, 1, 15, 16, 17], [1, 43, 15, 58, 17],
  [2, 18, 7, 20, 38], [2, 39, 1, 41, 38], [2, 1, 15, 16, 17], [2, 43, 15, 58, 17],
  [0, 18, 1, 20, 38], [0, 39, 1, 41, 30], [0, 1, 15, 16, 17], [0, 43, 15, 58, 17],
  [3, 39, 1, 41, 38], [3, 43, 15, 58, 17],
]
for (const [f, x0, y0, x1, y1] of HALLS) carve(f, x0, y0, x1, y1)

// the tower: an outer walk (battlements) around the garret, its outer wall between, a doorway on each side
carve(3, 3, 3, 35, 3, WALL); carve(3, 3, 36, 35, 36, WALL); carve(3, 3, 3, 3, 36, WALL); carve(3, 35, 3, 35, 36, WALL)
// the open atrium over the Grand Stair Hall
carve(2, 27, 7, 32, 11, VOID, 'landing2')

export const doorTiles: { x: number; y: number }[] = []
/** Doorways, three tiles wide: [floor, x, y, 'h' (in a wall running east–west) | 'v' (north–south)]. */
const DOORS: [number, number, number, 'h' | 'v'][] = [
  // ground
  [1, 17, 6, 'v'], [1, 7, 14, 'h'], [1, 17, 15, 'v'], [1, 4, 18, 'h'], [1, 17, 22, 'v'], [1, 4, 28, 'h'], [1, 17, 33, 'v'],
  [1, 21, 2, 'v'], [1, 38, 2, 'v'], [1, 28, 6, 'h'], [1, 21, 15, 'v'], [1, 38, 15, 'v'], [1, 28, 19, 'h'], [1, 21, 24, 'v'], [1, 38, 24, 'v'], [1, 21, 34, 'v'], [1, 38, 34, 'v'],
  [1, 42, 6, 'v'], [1, 49, 14, 'h'], [1, 42, 15, 'v'], [1, 45, 18, 'h'], [1, 42, 22, 'v'], [1, 42, 33, 'v'], [1, 51, 33, 'v'],
  // upper
  [2, 18, 6, 'h'], [2, 24, 6, 'h'], [2, 38, 2, 'v'], [2, 17, 9, 'v'], [2, 4, 14, 'h'], [2, 17, 15, 'v'], [2, 4, 18, 'h'], [2, 17, 22, 'v'],
  [2, 4, 28, 'h'], [2, 17, 33, 'v'], [2, 21, 15, 'v'], [2, 38, 15, 'v'], [2, 28, 19, 'h'], [2, 21, 24, 'v'], [2, 38, 24, 'v'], [2, 21, 34, 'v'], [2, 38, 34, 'v'],
  [2, 42, 6, 'v'], [2, 49, 14, 'h'], [2, 42, 15, 'v'], [2, 45, 18, 'h'], [2, 42, 22, 'v'], [2, 42, 33, 'v'],
  // cellars
  [0, 17, 6, 'v'], [0, 4, 14, 'h'], [0, 17, 15, 'v'], [0, 21, 2, 'v'], [0, 38, 2, 'v'], [0, 28, 6, 'h'], [0, 21, 15, 'v'], [0, 38, 15, 'v'], [0, 28, 19, 'h'], [0, 28, 31, 'h'], [0, 21, 24, 'v'],
  [0, 42, 6, 'v'], [0, 49, 14, 'h'], [0, 42, 15, 'v'], [0, 45, 18, 'h'], [0, 42, 22, 'v'], [0, 4, 18, 'h'], [0, 17, 25, 'v'], [0, 17, 34, 'v'], [0, 21, 34, 'v'], [0, 39, 31, 'h'],
  // tower
  [3, 18, 3, 'h'], [3, 3, 19, 'v'], [3, 18, 36, 'h'], [3, 35, 19, 'v'], [3, 3, 8, 'v'], [3, 35, 8, 'v'], [3, 3, 29, 'v'], [3, 35, 29, 'v'], [3, 38, 19, 'v'], [3, 42, 15, 'v'], [3, 54, 14, 'h'], [3, 54, 18, 'h'], [3, 52, 23, 'v'],
  [3, 45, 18, 'h'], [3, 42, 22, 'v'], [3, 42, 33, 'v'], [3, 51, 33, 'v'],
]
/** The three-wide doorways, each as its own tiles (the Hollow can bar one shut). */
export const doorways: { x: number; y: number }[][] = DOORS.map(([f, x, y, d]) => [0, 1, 2].map(i => ({ x: f * FW + x + (d === 'h' ? i : 0), y: y + (d === 'v' ? i : 0) })))
for (const w of doorways) for (const t of w) { grid[idx(t.x, t.y)] = FLOOR; areaGrid[idx(t.x, t.y)] = null; doorTiles.push(t) }
for (const [x, y] of [[42, 3], [47, 14]]) { grid[idx(3 * FW + x, y)] = LOCKED; doorTiles.push({ x: 3 * FW + x, y }) } // the Turret doors

for (const r of ROOMS) {
  for (const o of r.decos) if (o.solid) for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) grid[idx(x, y)] = DECO
  const p = r.prop
  for (let y = p.y; y < p.y + p.h; y++) for (let x = p.x; x < p.x + p.w; x++) grid[idx(x, y)] = PROP
}
for (const l of LINKS) linkAt.set(idx(l.x, l.y), l)
for (const f of FLIGHTS) for (let y = f.y; y < f.y + f.h; y++) for (let x = f.x; x < f.x + f.w; x++) if (grid[idx(x, y)] === FLOOR) flightAt.set(idx(x, y), f)
export const partners = (l: Link) => LINKS.filter(o => o !== l && o.group === l.group)

const blocked = (t: number, acc: Access) => t === WALL || t === PROP || t === DECO || t === VOID || (t === LOCKED && !acc.secret)

export const floorOf = (px: number) => Math.max(0, Math.min(FLOORS - 1, Math.floor(px / T / FW)))
export function tileAt(px: number, py: number) {
  const x = Math.floor(px / T), y = Math.floor(py / T)
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return WALL
  return grid[idx(x, y)]
}
export function solidAt(px: number, py: number, acc: Access) { return blocked(tileAt(px, py), acc) }
export function areaAt(px: number, py: number): Area | null {
  const x = Math.floor(px / T), y = Math.floor(py / T)
  return x < 0 || y < 0 || x >= COLS || y >= ROWS ? null : areaGrid[idx(x, y)]
}
export function linkUnder(px: number, py: number) { return linkAt.get(idx(Math.floor(px / T), Math.floor(py / T))) ?? null }
export function flightUnder(px: number, py: number) { return flightAt.get(idx(Math.floor(px / T), Math.floor(py / T))) ?? null }
export function hideNear(px: number, py: number) {
  const x = Math.floor(px / T), y = Math.floor(py / T)
  return HIDES.find(h => h.x === x && h.y === y) ?? null
}

/** Moves a circle by (dx, dy), sliding along walls. Returns the new position. */
export function slide(x: number, y: number, dx: number, dy: number, r: number, acc: Access) {
  const hits = (cx: number, cy: number) =>
    solidAt(cx - r, cy - r, acc) || solidAt(cx + r, cy - r, acc) || solidAt(cx - r, cy + r, acc) || solidAt(cx + r, cy + r, acc)
  const stuck = hits(x, y) // already overlapping (a stair landing on furniture, a bar dropped on you): let any step to open floor through
  if (!hits(x + dx, y) || (stuck && !solidAt(x + dx, y, acc))) x += dx
  if (!hits(x, y + dy) || (stuck && !solidAt(x, y + dy, acc))) y += dy
  return { x, y }
}

/** Distance from a point to a rect in px (0 when touching it). */
export function rectDist(p: Rect, px: number, py: number) {
  const cx = Math.max(p.x * T, Math.min(px, (p.x + p.w) * T))
  const cy = Math.max(p.y * T, Math.min(py, (p.y + p.h) * T))
  return Math.hypot(px - cx, py - cy)
}
export const propDist = (r: RoomDef, px: number, py: number) => rectDist(r.prop, px, py)

/** True when nothing solid (wall, furniture) stands between two points on the same floor. */
export function lineOfSight(ax: number, ay: number, bx: number, by: number) {
  const n = Math.ceil(Math.hypot(bx - ax, by - ay) / (T / 3))
  for (let i = 1; i < n; i++) {
    const t = tileAt(ax + (bx - ax) * i / n, ay + (by - ay) * i / n)
    if (t === WALL || t === DECO || t === PROP || t === LOCKED) return false
  }
  return true
}

/** BFS over tiles (4-way, plus links between floors). Returns tile-centre waypoints, or [] if unreachable. */
export function findPath(fx: number, fy: number, tx: number, ty: number, acc: Access = ALL) {
  const s = idx(Math.floor(fx / T), Math.floor(fy / T)), g = idx(Math.floor(tx / T), Math.floor(ty / T))
  const prev = new Int32Array(COLS * ROWS).fill(-1)
  prev[s] = s
  const q = [s]
  for (let h = 0; h < q.length && prev[g] < 0; h++) {
    const c = q[h], cx = c % COLS, cy = (c / COLS) | 0
    const next: number[] = []
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
      if (nx >= 0 && ny >= 0 && nx < COLS && ny < ROWS) next.push(idx(nx, ny))
    }
    const l = linkAt.get(c)
    if (l) for (const p of partners(l)) if (linkOk(l, p, acc)) next.push(idx(p.ex, p.ey))
    for (const n of next) {
      if (prev[n] >= 0 || blocked(grid[n], acc)) continue
      prev[n] = c
      q.push(n)
    }
  }
  if (prev[g] < 0) return []
  const out: { x: number; y: number }[] = []
  for (let c = g; c !== s; c = prev[c]) out.push({ x: (c % COLS) * T + T / 2, y: ((c / COLS) | 0) * T + T / 2 })
  return out.reverse()
}

/** A random open floor point inside a room, or anywhere on a floor (never the Turret, never a link or stair tile). */
export function randomPointIn(area: Area | null, rand: () => number, floor = 1) {
  const r = area ? ROOM[area] : { x: floor * FW, y: 0, w: FW, h: FH }
  for (let k = 0; ; k++) {
    const x = r.x + 1 + Math.floor(rand() * (r.w - 2)), y = r.y + 1 + Math.floor(rand() * (r.h - 2))
    const i = idx(x, y)
    if (grid[i] === FLOOR && !linkAt.has(i) && !flightAt.has(i) && (area ? areaGrid[i] === area : areaGrid[i] !== 'turret')) return { x: x * T + T / 2, y: y * T + T / 2 }
    if (k > 5000) return { x: (r.x + r.w / 2) * T, y: (r.y + r.h / 2) * T }
  }
}

/** Seats around the Round Table, for gatherings. */
export function tableSeat(i: number, n: number) {
  const p = ROOM.hall.prop, cx = (p.x + p.w / 2) * T, cy = (p.y + p.h / 2) * T
  const a = -Math.PI / 2 + (i / n) * Math.PI * 2
  return { x: cx + Math.cos(a) * 240, y: cy + Math.sin(a) * 165 }
}

export function chamberAt(px: number, py: number) {
  for (let i = 0; i < CHAMBERS; i++) { const c = chamberRect(i); if (px >= c.x && px < c.x + c.w && py >= c.y && py < c.y + c.h) return i }
  return -1
}
/** Where each guest sleeps: the gap beside their bed, in their own chamber. */
export function bedSpot(i: number) {
  const c = chamberRect(i)
  return { x: c.x + T * 1.5, y: c.y + T * 1.5 }
}

/** Curios: things to walk up to and use, for lore, luck and a little rest. x,y is the tile you face. */
export interface Curio { id: string; x: number; y: number; floor: number; verb: string }
const cu = (id: string, area: Area, dx: number, dy: number, verb: string): Curio => ({ id, x: ROOM[area].x + 1 + dx, y: ROOM[area].y + 1 + dy, floor: ROOM[area].floor, verb })
export const CURIOS: Curio[] = [
  cu('reader', 'library', 13, 0, 'Listen to the reading knight'),
  cu('bonfire', 'wing', 12, 15, 'Rest by the garret stove'),
  cu('campfire', 'tunnels', 8, 3, 'Rest at the campfire'),
  cu('tarot', 'observatory', 6, 6, 'Draw a tarot card'),
  cu('skeleton', 'landing0', 5, 6, 'Talk to the skeleton'),
  cu('boneking', 'crypt', 7, 0, 'Kneel to the Bone King'),
  cu('mossknight', 'garden', 1, 5, 'Wake the mossy knight'),
  cu('teapot', 'parlour', 8, 3, 'Pour from the teapot'),
  cu('drownedbell', 'cistern', 10, 5, 'Ring the drowned bell'),
]
