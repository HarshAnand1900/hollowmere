// The castle you walk through: a canvas world of four floors with a torch-lit camera, keyboard / mouse /
// thumb steering, stairs, a cage lift and secret doors, and bot guests who walk their (secret) routes.
// Movement is local; only the actions you take at a prop become game moves.
import {
  T, W, H, FW, COLS, ROWS, ROOMS, ROOM, grid, areaGrid, WALL, LOCKED, VOID, FLOOR, tileAt, doorTiles, doorways, idx, LINKS, FLIGHTS, partners, linkOk,
  slide, solidAt, areaAt, floorOf, CURIOS, rectDist, type Curio, linkUnder, flightUnder, hideNear, lineOfSight, HIDES, propDist, findPath, randomPointIn, tableSeat, bedSpot, ALL, chamberRect, chamberDoor, chamberAt, CHAMBERS,
  type Area, type RoomDef, type Deco, type Access, type Link, type Flight,
} from './world.ts'
import type { Room } from './engine.ts'
import { iconCanvas } from './icons.ts'
import { sprite, animal, SW, SH } from './sprites.ts'

export interface Actor {
  id: number; name: string; color: string; isYou: boolean
  x: number; y: number; face: 1 | -1; moving: boolean; step: number
  path: { x: number; y: number }[]
  plan: { area: Area; linger: number; at?: { x: number; y: number } }[]
  wait: number; linger: number
  hidden: boolean
  dx: number; dy: number // last walking direction: where a guest is looking
  seen: number // 0..1, fades guests in and out of your torchlight
  say?: string; sayFor?: number; chatCool?: number // a line over their head, and when they may speak again
  shy?: number // a Hollow bot's waits at a hatch because someone was looking
}
/** Castle staff and creatures: not players, no roles. They walk their rounds by day and by night. */
export type NpcKind = 'steward' | 'maid' | 'scullion' | 'watchman' | 'cat' | 'hound' | 'ghost'
  | 'cook' | 'gardener' | 'archivist' | 'chaplain' | 'smith' | 'astronomer' | 'ferryman' | 'boy' | 'wizard' | 'reaper'
const spirit = (k: NpcKind) => k === 'ghost' || k === 'boy'
export interface Npc extends Actor {
  kind: NpcKind
  day: [Area, number][]; dark: [Area, number][] // rounds: area and how long to linger
  watcher: boolean // carries a lantern and sends you back to bed if they catch you after dark
  speed: number; text: string; sayT: number; cool: number; asleep: boolean; wake: number
  follow: number // seconds left trailing after you (a petted cat)
}
const NPC_DEFS: [NpcKind, string, string, Area, [Area, number][], [Area, number][], boolean, number][] = [
  ['steward', 'Steward', '#2e2a3a', 'hall', [['hall', 1e9]], // by day he keeps his counter in the Great Hall (play-test: he walked off before E landed)
    [['wing', 3], ['parlour', 3], ['wing', 3], ['tapestry', 2]], true, 95],
  ['maid', 'Pell', '#5a3a5a', 'wing', [['wing', 5], ['linen', 6], ['parlour', 4], ['bath', 5], ['music', 4], ['tapestry', 4]], [['linen', 1e9]], false, 105],
  ['scullion', 'Scullion', '#6a5a3a', 'kitchen', [['kitchen', 6], ['wine', 6], ['dining', 3], ['kitchen', 4], ['well', 4]], [['kitchen', 1e9]], false, 125],
  ['watchman', 'Watchman', '#3a4a5a', 'battlements', [['battlements', 4], ['wing', 3]], [['battlements', 1e9]], true, 80],
  ['cat', 'Brindle', '#b0703a', 'library', [['library', 8], ['gallery', 5], ['hall', 6], ['chapel', 6], ['kitchen', 6], ['stairhall', 4]], [['stairhall', 5], ['hall', 6], ['wing', 6], ['tapestry', 5]], false, 140],
  ['hound', 'Hound', '#8a8478', 'entrance', [['well', 8], ['garden', 6], ['entrance', 8]], [], false, 130],
  ['hound', 'Hound', '#8a8478', 'entrance', [['entrance', 8], ['well', 8], ['garden', 6]], [], false, 130],
  ['ghost', 'Grey Lady', '#9aa4b0', 'crypt', [['crypt', 10], ['tunnels', 10]], [['crypt', 6], ['vault', 6], ['tunnels', 6], ['icehouse', 5]], false, 55],
  ['cook', 'Mrs Hobb', '#8a3a2a', 'kitchen', [['kitchen', 9], ['dining', 5], ['wine', 4], ['kitchen', 8], ['well', 3]], [['kitchen', 1e9]], false, 85],
  ['gardener', 'Old Tamsin', '#4a6a3a', 'garden', [['garden', 9], ['well', 6], ['entrance', 3], ['garden', 7], ['bath', 4]], [['well', 1e9]], false, 70],
  ['archivist', 'Quill', '#3a3a6a', 'library', [['library', 10], ['study', 6], ['gallery', 5], ['library', 8], ['observatory', 5]], [['library', 1e9]], false, 75],
  ['chaplain', 'Father Wend', '#2a2a2e', 'chapel', [['chapel', 10], ['crypt', 6], ['chapel', 6], ['hall', 3], ['dungeon', 3]], [['chapel', 1e9]], false, 70],
  ['smith', 'Brannoc', '#5a4030', 'armory', [['armory', 10], ['battlements', 4], ['armory', 7], ['vault', 3]], [['armory', 1e9]], false, 90],
  ['astronomer', 'Vesna', '#2a3a6a', 'observatory', [['observatory', 8], ['clock', 5], ['rookery', 5], ['observatory', 6]], [['observatory', 6], ['battlements', 4], ['clock', 3]], false, 75],
  ['ferryman', 'Ferryman', '#1a2a2a', 'entrance', [['entrance', 8], ['tunnels', 8], ['well', 5], ['entrance', 6]], [['tunnels', 8], ['wine', 5], ['tunnels', 8]], false, 60],
  ['wizard', 'Merrow', '#2a3a7a', 'observatory', [['observatory', 6], ['library', 6], ['clock', 4], ['battlements', 5], ['rookery', 3]], [['battlements', 5], ['observatory', 4]], false, 62],
  ['reaper', 'Mort', '#5a4a6a', 'crypt', [['crypt', 8], ['chapel', 5], ['kitchen', 4], ['dining', 4]], [['crypt', 6], ['dungeon', 4], ['tunnels', 5]], false, 58],
  ['cat', 'Sir Purrcival', '#8a929c', 'armory', [['armory', 8], ['battlements', 5], ['study', 5], ['spiral2', 3]], [['armory', 6], ['study', 6]], false, 130],
  ['boy', 'Drowned Boy', '#7a9aa8', 'wine', [['wine', 8], ['tunnels', 8], ['icehouse', 6]], [['tunnels', 6], ['cistern', 6], ['wine', 6], ['landing0', 5], ['icehouse', 5]], false, 65],
]

export interface Pickup { kind: 'coin' | 'page' | 'candle' | 'gnome' | 'purse'; x: number; y: number; value: number; room?: Room; pry?: number; sid?: number; told?: boolean }
/** Seconds of standing still on a coin purse to pry it loose: long enough to be seen doing it. */
export const PRY = 2
interface Particle { x: number; y: number; vx: number; vy: number; life: number; max: number; col: string; size: number; text?: string; g: number }

/** Usable spots that aren't room tasks: the compass never points at them. */
const DOOR_IDX = new Set(doorways.flat().map(d => idx(d.x, d.y)))
const STAFF: Access = { open: () => true, secret: false } // staff use every door and stair, never the Hollow's passages
const NOT_TASKS: string[] = ['hall', 'entrance', 'garden', 'wing', 'landing0', 'landing2', 'landing3', 'turret', 'well', 'rookery', 'cistern'] // the last three have no station
const CONE = 0.62, SIGHT = 230 // a guest's sight cone after dark: half-angle (rad) and reach (px)
const SPEED = 190, BOT_SPEED = 120, R = 13, LIGHT = 270, USE_DIST = 46
const MINT = '#f2c14e', MINT_D = '#c98a2a', INK = '#140e08' // accent: candle gold
const FLOOR_LABEL = ['CELLARS', 'GROUND FLOOR', 'UPPER FLOOR', 'TOWER']
/** Fills a block and, if it is big enough, lights its top-left edge and sinks its bottom-right into blue shadow. */
function shadeBox(c: CanvasRenderingContext2D, col: string, x: number, y: number, w: number, h: number) {
  c.fillStyle = col; c.fillRect(x, y, w, h)
  if (w < 8 || h < 8 || col.length > 7) return // skip tiny details and see-through overlays
  c.fillStyle = '#fff2c42e'; c.fillRect(x, y, w, 2); c.fillStyle = '#fff2c418'; c.fillRect(x, y + 2, 2, h - 2)
  c.fillStyle = '#0a103a48'; c.fillRect(x, y + h - 3, w, 3); c.fillStyle = '#0a103a30'; c.fillRect(x + w - 2, y, 2, h - 3)
}
function shadeDisc(c: CanvasRenderingContext2D, col: string, x: number, y: number, r: number) {
  c.fillStyle = col; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill()
  if (r < 6 || col.length > 7) return
  c.strokeStyle = '#0a103a55'; c.lineWidth = Math.max(2, r * 0.22); c.beginPath(); c.arc(x, y, r - c.lineWidth / 2, -0.3, Math.PI * 0.95); c.stroke()
  c.fillStyle = '#fff2c43a'; c.fillRect(Math.round(x - r * 0.5), Math.round(y - r * 0.55), Math.max(2, Math.round(r * 0.35)), Math.max(2, Math.round(r * 0.25)))
}
/** The left tile of a two-wide stair or lift speaks for both. */
const twin = (l: Link) => LINKS.some(o => o.floor === l.floor && o.kind === l.kind && o.y === l.y && o.x === l.x - 1)
const DOOR_SET = new Set(doorTiles.map(d => idx(d.x, d.y)))
const hash = (x: number, y: number) => (((x * 73856093) ^ (y * 19349663)) >>> 0) % 1000

export class Scene {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D
  map = document.createElement('canvas')
  fog = document.createElement('canvas')
  lo = document.createElement('canvas') // the pixel-grid world buffer
  actors = new Map<number, Actor>()
  me!: Actor
  keys = new Set<string>()
  stick: { id: number; ox: number; oy: number; x: number; y: number } | null = null
  mouse: { id: number; x: number; y: number } | null = null
  paused = true
  access: Access = { open: f => f === 1, secret: false } // where you may walk
  botAccess: (id: number) => Access = () => ALL
  /** Visual tasks: if this bot should work the station in `area`, where to stand and whether the work is real (a Keeper). */
  taskAt: (id: number, area: Area) => { x: number; y: number; px: number; py: number; pw: number; real: boolean } | null = () => null
  /** Guests at a station: a ring fills over their head. Real work ends in light the whole room can see; a Hollow's pretence ends in nothing. */
  work = new Map<number, { t: number; dur: number; real: boolean; px: number; py: number; pw: number }>()
  finished = new Map<number, number>() // a bot that just finished a station: a ✓ floats up for a moment, the same for Keeper and Hollow
  private pending = new Map<number, { px: number; py: number; pw: number; real: boolean }>()
  lightsUp = false
  night = false
  nightWalk = false // you are out of bed after dark
  carrying = 0 // Hollow, by day: candles in your pocket. The compass and G then lead to the altar, not to tasks
  huntCandles = false // Hollow, by day, while the altar still needs candles: G leads to the nearest red candle before any (faked) task
  ghost = false
  storm = false
  temp = 12 // °C on the Rain Loggia, set by the game each day
  spyUntil = 0
  used = new Set<Area>() // props already used today
  pickups: Pickup[] = []
  parts: Particle[] = []
  shakeT = 0
  flashCol = ''
  flashT = 0
  fade = { t: 0, label: '' }
  rideFx: { t: number; dur: number; from: number; to: Link; mode?: 'lift' } | null = null
  usable: (r: Area) => boolean = () => false
  near: RoomDef | null = null
  lastLink = -1
  touch = matchMedia('(pointer: coarse)').matches
  top = 0 // px the HUD covers at the top of the screen
  auto: { x: number; y: number }[] | null = null // click-to-travel: the tiles still to walk
  sawAtNight = new Set<number>()
  caughtBy = new Set<number>()
  creepers = new Set<number>() // guests out of bed tonight; only they can see you
  /** Multiplayer: seats played by other people, and where their screens last put them. */
  remote = new Set<number>()
  remotePos = new Map<number, { x: number; y: number }>()
  private lastSpot: string | null = null
  hiding: string | null = null // the hiding spot you are tucked into
  noise = 0 // how far your footsteps carry, in px
  onHide: (spot: string | null, inSpot: boolean) => void = () => {}
  onUse: (r: Area) => void = () => {}
  onNear: (r: RoomDef | null) => void = () => {}
  onTick: (dt: number) => void = () => {}
  onLocked: (what: string) => void = () => {}
  onPickup: (p: Pickup) => void = () => {}
  /** Guests struck down by day, where they fell. */
  bodies: { x: number; y: number; color: string; id: number }[] = []
  /** A guest fell by day: leave the body where they stood, hide them, and shake the screen if you saw it. */
  fall(id: number) {
    const a = this.actors.get(id)
    if (!a) return false
    this.bodies.push({ x: a.x, y: a.y, color: a.color, id }); a.hidden = true; this.work.delete(id)
    const seen = !a.isYou && floorOf(a.x) === this.floor && Math.hypot(a.x - this.me.x, a.y - this.me.y) < SIGHT
    if (seen) this.shake(6)
    return seen
  }
  /** The guest within arm's reach, and whether anyone else could see the two of you. */
  reach(): { id: number; seen: boolean; ws: number[] } | null {
    const me = this.me
    const near = [...this.actors.values()].filter(a => !a.isYou && !a.hidden && floorOf(a.x) === floorOf(me.x) && Math.hypot(a.x - me.x, a.y - me.y) < T * 1.6)
      .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0]
    if (!near) return null
    const ws = [...new Set([...this.watchers(me.x, me.y, me.id), ...this.watchers(near.x, near.y, near.id)])].filter(id => id !== me.id && id !== near.id)
    return { id: near.id, seen: ws.length > 0, ws }
  }
  onKey: (k: string) => void = () => {}
  onLift: (l: Link) => void = () => {}
  /** Someone climbed through a Hollow passage while others could see: who did it, who saw, and where. */
  onHatch: (user: number, witnesses: number[], room: Area | null) => void = () => {}
  /** Doorways barred shut by the Hollow: their tiles and when they open again (scene time). */
  bars: { tiles: number[]; until: number }[] = []
  /** Bar the doorway you're standing by for `secs`. Blocks everyone, sight too. 'none' = no doorway in reach, 'busy' = someone's in it. */
  barDoor(secs: number, me: { x: number; y: number } = this.me): 'none' | 'busy' | 'self' | 'ok' {
    const near = (d: { x: number; y: number }) => Math.hypot((d.x + 0.5) * T - me.x, (d.y + 0.5) * T - me.y)
    const best = doorways.filter(w => w.every(d => grid[idx(d.x, d.y)] === FLOOR) && near(w[1]) < T * 2.6).sort((a, b) => near(a[1]) - near(b[1]))[0]
    if (!best) return 'none'
    const tiles = best.map(d => idx(d.x, d.y)), set = new Set(tiles)
    const on = (a: { x: number; y: number }) => set.has(idx(Math.floor(a.x / T), Math.floor(a.y / T)))
    if (on(me)) return 'self'
    if ([...this.actors.values(), ...this.npcs].some(on)) return 'busy'
    this.applyBar(tiles, secs)
    return 'ok'
  }
  /** Nail planks over these doorway tiles (yours, a bot's, or a bar dropped on another player's screen). */
  applyBar(tiles: number[], secs: number) {
    tiles = tiles.filter(i => grid[i] === FLOOR && DOOR_IDX.has(i)) // only an open doorway can be barred (a peer's message is untrusted)
    if (!tiles.length) return
    const set = new Set(tiles)
    const on = (a: { x: number; y: number }) => set.has(idx(Math.floor(a.x / T), Math.floor(a.y / T)))
    for (const i of tiles) grid[i] = WALL
    this.bars.push({ tiles, until: this.t + secs })
    // anyone whose route ran through it finds another way (or gives up on that leg)
    const reroute = (a: { x: number; y: number; path: { x: number; y: number }[] }, acc: Access) => {
      if (!a.path.some(on)) return
      const end = a.path[a.path.length - 1]; a.path = findPath(a.x, a.y, end.x, end.y, acc)
    }
    for (const a of this.actors.values()) if (!a.isYou) reroute(a, this.botAccess(a.id))
    for (const n of this.npcs) reroute(n, STAFF)
  }
  /** Hollow bots who may still bar a door today (main resets it each dawn). */
  barsLeft = new Map<number, number>()
  /** A Hollow bot just through a doorway, with someone coming up behind: it may bar the door on them. */
  private botBars() {
    if (this.night) return
    for (const a of this.actors.values()) {
      if (a.isYou || a.hidden || !a.moving || !(this.barsLeft.get(a.id) ?? 0) || !this.botAccess(a.id).secret) continue
      const w = doorways.find(w => { const d = w[1], dx = (d.x + 0.5) * T - a.x, dy = (d.y + 0.5) * T - a.y, m = Math.hypot(dx, dy); return m > T * 0.9 && m < T * 1.8 && dx * a.dx + dy * a.dy < 0 })
      if (!w) continue
      const door = { x: (w[1].x + 0.5) * T, y: (w[1].y + 0.5) * T }
      const chaser = [...this.actors.values()].some(b => b.id !== a.id && !b.hidden && !this.botAccess(b.id).secret
        && Math.hypot(b.x - door.x, b.y - door.y) < T * 6 && Math.hypot(b.x - a.x, b.y - a.y) > Math.hypot(door.x - a.x, door.y - a.y))
      if (!chaser || this.rand() > 0.02) continue // about a third of a second's chance per opportunity, not every frame
      const eyes = [...(this.ghost ? [] : [this.me]), ...this.remotePos.values()] // play-test: bots barred in plain sight, and the clue named both Hollow by day 3
      if (eyes.some(e => Math.hypot(e.x - a.x, e.y - a.y) < T * 9 && lineOfSight(e.x, e.y, a.x, a.y))) continue
      if (this.barDoor(20, a) === 'ok') { this.barsLeft.set(a.id, this.barsLeft.get(a.id)! - 1); this.onBotBar(a.id) }
    }
  }
  onBotBar: (id: number) => void = () => {}
  /** The Flood: the nearest few guests who aren't Hollow drop what they're doing and run to a station. */
  rush(area: Area, n: number) {
    const fl = floorOf(randomPointIn(area, this.rand).x), at = (a: Actor) => Math.abs(floorOf(a.x) - fl) * 4 + this.rand()
    const who = [...this.actors.values()].filter(a => !a.isYou && !a.hidden && !this.remote.has(a.id) && !this.botAccess(a.id).secret).sort((a, b) => at(a) - at(b)).slice(0, n)
    for (const a of who) { a.plan = [{ area, linger: 4 }, ...a.plan]; a.path = []; a.wait = 0 }
    return who.map(a => a.id)
  }
  /** Rooms with a Flood station still open, for the drawing and the map. */
  floodAreas: Area[] = []
  /** The flood's rise (0 just opened, 1 the Hoard is lost), your work on a station (0..1), and whether G leads to the stations. */
  floodFrac = 0; floodHold = 0; floodGuide = false
  /** Guests (you included) with a clear line to this spot, within sight. */
  watchers(x: number, y: number, except: number) {
    return [...this.actors.values()].filter(a => a.id !== except && !a.hidden && !(a.isYou && this.ghost) && Math.hypot(a.x - x, a.y - y) < SIGHT && lineOfSight(a.x, a.y, x, y)).map(a => a.id)
  }
  private hatchUsed(user: number, from: { x: number; y: number }, to: { x: number; y: number }) {
    // each witness names the room they saw it in: going down at one end, coming up at the other
    const down = this.watchers(from.x, from.y, user), up = this.watchers(to.x, to.y, user).filter(id => !down.includes(id))
    if (down.length) this.onHatch(user, down, areaAt(from.x, from.y))
    if (up.length) this.onHatch(user, up, areaAt(to.x, to.y))
  }
  private arrived(a: Actor, acc: Access) {
    const p = this.pending.get(a.id)
    if (p) { // at the station: work it
      this.pending.delete(a.id)
      const dur = 4.5 + this.rand() * 2
      this.work.set(a.id, { t: 0, dur, ...p }); a.wait = Math.max(a.wait, dur + 0.5); a.face = p.px > a.x ? 1 : -1
      return
    }
    const area = areaAt(a.x, a.y), tk = area && !this.night ? this.taskAt(a.id, area) : null
    if (!tk) return
    this.pending.set(a.id, { px: tk.px, py: tk.py, pw: tk.pw, real: tk.real })
    a.path = findPath(a.x, a.y, tk.x, tk.y, acc); a.wait = 0.4
    if (!a.path.length) this.arrived(a, acc)
  }
  private stepWork(dt: number) {
    for (const [id, w] of this.work) {
      w.t += dt
      if (w.t < w.dur) continue
      this.work.delete(id); this.finished.set(id, 0)
      if (w.real) this.react(w.px, w.py, w.pw, '#f2c14e')
    }
    for (const [id, t] of this.finished) { if (t + dt > 1.2) this.finished.delete(id); else this.finished.set(id, t + dt) }
  }
  /** One step along an actor's plan: pick the next room, path to it, walk, linger. */
  private walkActor(a: Actor, dt: number, speed: number, acc: Access) {
    if (a.wait > 0) { a.wait -= dt; a.moving = false; return }
    if (!a.path.length && a.plan.length) {
      const leg = a.plan.shift()!
      const p = leg.at ?? randomPointIn(leg.area, this.rand)
      a.path = findPath(a.x, a.y, p.x, p.y, acc)
      a.linger = leg.linger
    }
    const n = a.path[0]
    if (!n) { a.moving = false; return }
    const dx = n.x - a.x, dy = n.y - a.y, m = Math.hypot(dx, dy), s = speed * dt
    if (m > T * 2) { // took the stairs / lift / secret door
      const from = { x: a.x, y: a.y }, hole = linkUnder(a.x, a.y)?.group.startsWith('hole-')
      if (hole && !a.isYou && this.watchers(from.x, from.y, a.id).length) { // a Hollow bot won't climb in while watched
        a.shy = (a.shy ?? 0) + 1
        if (a.shy <= 3) { a.wait = 1.2 + this.rand(); a.moving = false; return }
        const end = a.path[a.path.length - 1]; a.shy = 0 // still watched: take the long way round
        a.path = findPath(a.x, a.y, end.x, end.y, { ...acc, secret: false }); return
      }
      a.shy = 0
      a.x = n.x; a.y = n.y; a.path.shift()
      if (hole) this.hatchUsed(a.id, from, a)
      return
    }
    if (m <= s) { a.x = n.x; a.y = n.y; a.path.shift(); if (!a.path.length) { a.wait = a.linger; if (!a.isYou && !('kind' in a)) this.arrived(a, acc) } }
    else { a.x += dx / m * s; a.y += dy / m * s }
    if (Math.abs(dx) > 1) a.face = dx > 0 ? 1 : -1
    if (m > 1) { a.dx = dx / m; a.dy = dy / m }
    a.moving = true
    a.step += dt
  }

  /** Guests by day: a word when you pass, and pairs who stop to talk when they meet. */
  private stepGuests(dt: number, me: Actor) {
    if (this.night || this.ghost) return
    const list = [...this.actors.values()].filter(a => !a.isYou && !a.hidden)
    for (const a of list) {
      const dx = a.x - me.x, dy = a.y - me.y, d = Math.hypot(dx, dy)
      if (d < R * 2.2 && d > 0.01) { const p = slide(a.x, a.y, dx / d * 90 * dt, dy / d * 90 * dt, R, ALL); a.x = p.x; a.y = p.y }
      a.sayFor = Math.max(0, (a.sayFor ?? 0) - dt); a.chatCool = Math.max(0, (a.chatCool ?? 0) - dt)
      // guests only talk at the Round Table now (where friends can talk too); no chatter while exploring
    }
  }
  guestLine: (id: number, to: number | null) => string | null = () => null

  /** Staff and creatures: walk their rounds, chat when you come close, and after dark watch, meow and bark. */
  private stepNpcs(dt: number, me: Actor) {
    for (const b of this.bars.filter(b => this.t >= b.until)) for (const i of b.tiles) grid[i] = FLOOR // a barred door swings open again
    this.bars = this.bars.filter(b => this.t < b.until)
    const dark = this.night
    if (dark !== this.npcNight) { // shifts change at dusk and dawn
      this.npcNight = dark
      for (const n of this.npcs) { n.plan = []; n.path = []; n.wait = this.rand() * 3; n.asleep = dark && n.kind === 'hound'; n.text = ''; n.sayT = 0 }
    }
    this.alarm = Math.max(0, this.alarm - dt)
    if (this.alarm > 0) this.noise = Math.max(this.noise, 520)
    for (const n of this.npcs) {
      n.sayT = Math.max(0, n.sayT - dt); n.cool = Math.max(0, n.cool - dt)
      const route = dark ? n.dark : n.day
      if (n.follow > 0) { // a petted cat trails you, even up the stairs
        n.follow -= dt
        if (floorOf(n.x) !== this.floor) { n.x = me.x - 30; n.y = me.y + 10 }
        const fd = Math.hypot(me.x - n.x, me.y - n.y)
        if (fd > 55) { const p = slide(n.x, n.y, (me.x - n.x) / fd * n.speed * 1.4 * dt, (me.y - n.y) / fd * n.speed * 1.4 * dt, 10, ALL); n.x = p.x; n.y = p.y; n.step += dt; n.face = me.x > n.x ? 1 : -1 }
        n.moving = fd > 55; n.path = []; n.plan = []
        if (n.follow <= 0) n.wait = 2
      } else if (n.asleep || !route.length) n.moving = false
      else {
        if (!n.plan.length && !n.path.length && n.wait <= 0) n.plan = route.map(([area, linger]) => ({ area, linger: linger * (0.6 + this.rand() * 0.8) }))
        this.walkActor(n, dt, n.speed * (dark && n.watcher ? 0.8 : 1), STAFF)
      }
      if (floorOf(n.x) !== this.floor || this.ghost) continue
      const d = Math.hypot(n.x - me.x, n.y - me.y)
      // after dark
      if (this.nightWalk && !this.hiding) {
        if (n.kind === 'cat' && n.follow <= 0 && d < 90 && this.noise >= 150 && n.cool <= 0) { n.text = 'MRROWW!'; n.sayT = 1.6; n.cool = 6; this.alarm = 1.2 }
        if (n.kind === 'hound' && n.asleep && d < 230 && this.noise >= 150 && n.cool <= 0) {
          n.asleep = false; n.wake = 5; n.text = 'WOOF! WOOF!'; n.sayT = 2; n.cool = 8; this.alarm = 1.8; this.shake(4)
          n.dx = (me.x - n.x) / d; n.dy = (me.y - n.y) / d; n.face = me.x > n.x ? 1 : -1
        }
        if (n.watcher && d < SIGHT * 1.3 && lineOfSight(n.x, n.y, me.x, me.y)) {
          const facing = (n.dx * (me.x - n.x) + n.dy * (me.y - n.y)) / Math.max(1, d) > Math.cos(CONE)
          if ((facing && d < SIGHT * 1.3) || d < this.noise) { n.text = 'YOU THERE! BACK TO BED!'; n.sayT = 3; this.onNpcCatch(n) }
        }
      }
      if (n.kind === 'hound' && dark && !n.asleep && (n.wake -= dt) <= 0) n.asleep = true
      // a word when you come close (never while you hide)
      if (!dark && d < 85 && n.cool <= 0 && !this.hiding && (!spirit(n.kind) || this.rand() < 0.5)) {
        n.text = this.npcLine(n); n.sayT = 4.5; n.cool = 22
        if (n.kind !== 'cat' && n.kind !== 'hound') { n.wait = Math.max(n.wait, 2.5); n.face = me.x > n.x ? 1 : -1 }
      }
      if (dark && spirit(n.kind) && d < 110 && n.cool <= 0) { n.text = this.npcLine(n); n.sayT = 5; n.cool = 25 }
    }
  }

  onFloor: (f: number) => void = () => {}
  onSeen: (id: number, caught: boolean) => void = () => {}
  onBed: () => void = () => {}
  /** What to call a guest over their head; hooded figures at night go by their sigil. */
  nameOf: (id: number) => string | null = () => null
  cam = { x: W / 2, y: H / 2, z: 1 }
  t = 0
  last = performance.now()
  w = 0; h = 0; dpr = 1
  flames: { x: number; y: number; s: number }[] = [] // every live flame in the castle
  windows: { x: number; y: number }[] = []
  eyes: { x: number; y: number }[] = [] // painted eyes that follow you
  blue: { x: number; y: number; s: number }[] = [] // the Bone King's cold fire
  curio: Curio | null = null
  curioUsed = new Set<string>() // curios touched today: they stop twinkling
  onCurio: (c: Curio | null) => void = () => {}
  onUseCurio: (c: Curio) => void = () => {}
  lightBoost = 1 // a bonfire rest or a tarot card widens your torchlight for the day
  moon = 0 // 0 new … 4 full, 5 blood
  gnomeAt: Area | null = null
  rand: () => number
  npcs: Npc[] = []
  private npcNight = false
  private alarm = 0 // seconds a bark or a meow keeps ringing through the floor
  npcLine: (n: Npc) => string = () => ''
  onNpcCatch: (n: Npc) => void = () => {}

  constructor(canvas: HTMLCanvasElement, rand: () => number) {
    this.rand = rand
    this.npcs = NPC_DEFS.map(([kind, name, color, start, day, dark, watcher, speed], i) => {
      const p = randomPointIn(start, rand)
      return { id: -1 - i, name, color, isYou: false, x: p.x, y: p.y, face: 1, moving: false, step: 0, path: [], plan: [], wait: rand() * 4, linger: 0,
        hidden: false, dx: 1, dy: 0, seen: 0, kind, day, dark, watcher, speed, text: '', sayT: 0, cool: 5, asleep: false, wake: 0, follow: 0 }
    })
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')!
    this.prerender()
    document.fonts?.ready.then(() => this.prerender()) // redraw room names once the pixel font is in
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.resize()
    window.addEventListener('keydown', this.key)
    window.addEventListener('keyup', this.key)
    window.addEventListener('blur', () => this.keys.clear())
    canvas.addEventListener('pointerdown', this.down)
    canvas.addEventListener('pointermove', this.move)
    canvas.addEventListener('pointerup', this.up)
    canvas.addEventListener('pointercancel', this.up)
    canvas.addEventListener('contextmenu', e => e.preventDefault())
    requestAnimationFrame(this.frame)
  }

  get spying() { return this.t < this.spyUntil }
  get floor() { return this.me ? floorOf(this.me.x) : 1 }

  // ---------------------------------------------------------------- cast & staging

  setCast(players: { id: number; name: string; color: string; isYou: boolean; alive: boolean }[]) {
    players.forEach((p, i) => {
      let a = this.actors.get(p.id)
      if (!a) {
        const s = tableSeat(i, players.length)
        a = { id: p.id, name: p.name, color: p.color, isYou: p.isYou, x: s.x, y: s.y, face: 1, moving: false, step: 0, path: [], plan: [], wait: 0, linger: 0, hidden: false, dx: 1, dy: 0, seen: 0 }
        this.actors.set(p.id, a)
      }
      a.name = p.name; a.isYou = p.isYou
      if (p.isYou) this.me = a
      a.hidden = !p.alive && !(p.isYou && this.ghost)
    })
  }

  /** Everyone alive takes a seat around the Round Table. */
  gather() {
    const list = [...this.actors.values()].filter(a => !a.hidden && !(a.isYou && this.ghost))
    list.forEach((a, i) => { const s = tableSeat(i, list.length); Object.assign(a, { x: s.x, y: s.y, path: [], plan: [], wait: 0, moving: false, sayFor: 0 }) })
    // the ghost floats on the open floor below the table (above the top seat is the fireplace, a solid tile)
    if (this.ghost) { const s = tableSeat(4, 8); Object.assign(this.me, { x: s.x, y: s.y + 60, path: [], moving: false }) }
    this.lastLink = -1
    this.snapCam()
  }

  /** Bots walk to their (secret) rooms for the day, across floors, then drift back to the hall. */
  planDay(slots: (Room | null)[][], bellLen: number) {
    this.sleepers.clear(); this.away.clear()
    for (const a of this.actors.values()) {
      if (a.isYou || a.hidden || this.remote.has(a.id)) continue
      // one leg per bell: stand in that bell's room until it rings, else loiter in the hall or garden
      a.plan = (slots[a.id] ?? []).map(r => r ? { area: r as Area, linger: bellLen * 0.55 } : { area: (this.rand() < 0.3 ? 'garden' : 'hall') as Area, linger: bellLen * 0.45 })
      a.plan.push({ area: 'hall', linger: 1e9 })
      a.wait = this.rand() * 3
    }
  }

  /** Night: everyone goes to bed in the Guest Wing. */
  /** Guests lying in bed tonight: drawn lying down under a blanket until they get up. */
  sleepers = new Set<number>()
  /** Out of bed tonight: their bed still shows a sleeper (pillows under the blanket), so an empty bed gives nobody away. */
  away = new Set<number>()
  sleepAll() {
    this.sleepers.clear(); this.away.clear()
    for (const a of this.actors.values()) {
      if (a.hidden) continue
      const s = bedSpot(a.id)
      this.sleepers.add(a.id)
      Object.assign(a, { x: s.x, y: s.y, path: [], plan: [], wait: 0, moving: false })
    }
    this.sawAtNight.clear(); this.caughtBy.clear(); this.creepers.clear(); this.hiding = null
    this.lastLink = -1
    this.snapCam()
  }

  /** The Hollow creep from their beds to the Turret. */
  /** Hollow partners climb to the altar; once you are in the Turret, the late ones are already there. */
  toAltar(ids: number[], now = false) {
    const r = ROOM.turret, spot = [[4, 2], [2, 2], [6, 2], [1, 4]] // behind the altar, facing whoever climbs the stair
    ids.forEach((id, k) => {
      const a = this.actors.get(id)
      if (!a || a.hidden || a.isYou || this.remote.has(id)) return
      if (now) { if (a.wait < 1e9) { const [sx, sy] = spot[k % spot.length]; Object.assign(a, { x: (r.x + 1 + sx + 0.5) * T, y: (r.y + 1 + sy + 0.5) * T, path: [], plan: [], wait: 1e9, moving: false, face: 1 }) } }
      else { a.plan = [{ area: 'turret', linger: 1e9 }]; a.wait = this.rand() * 2 }
    })
  }

  creep(ids: number[]) {
    this.creepers = new Set(ids)
    const spots = HIDES.filter(h => areaAt((h.x + 0.5) * T, (h.y + 0.5) * T) !== 'wing').map(h => ({ x: (h.x + 0.5) * T, y: (h.y + 0.5) * T }))
    for (const id of ids) {
      const a = this.actors.get(id)
      if (!a || a.hidden || a.isYou || this.remote.has(id) || !spots.length) continue
      // they were never seen leaving a door: the night finds them already out, hidden somewhere in the castle; to the altar, then into the dark again
      const from = spots[Math.floor(this.rand() * spots.length)], to = spots[Math.floor(this.rand() * spots.length)]
      this.slipOut(id, from.x, from.y)
      a.plan = [{ area: 'turret', linger: 6 + this.rand() * 6 }, { area: (areaAt(to.x, to.y) ?? 'hall') as Area, linger: 1e9, at: to }]
      a.wait = 3 + this.rand() * 8
    }
  }
  /** Out of bed before anyone stirred: standing somewhere else, their bed still showing a sleeper. */
  slipOut(id: number, x: number, y: number) {
    const a = this.actors.get(id)
    if (!a) return
    this.sleepers.delete(id); this.away.add(id)
    Object.assign(a, { x, y, path: [], moving: false })
    if (a.isYou) this.snapCam()
  }

  /** Scatter today's coins (and maybe a diary page) on open floors, and light the ritual candles. */
  scatter(strays: { id: number; room: Room; value: number }[], page: boolean, floors: number[], candles: Room[], purses: Room[] = []) {
    this.pickups = []; this.bodies = []
    for (const room of purses) { const p = randomPointIn(room, this.rand); this.pickups.push({ kind: 'purse', ...p, value: 0, room }) }
    for (const c of strays) { const p = randomPointIn(c.room, this.rand); this.pickups.push({ kind: 'coin', ...p, value: c.value, room: c.room, sid: c.id }) }
    // the room coins sit off most guests' paths: a few more lie in the open, the first in the Great Hall (play-test: a whole game at 10 silver)
    for (let i = 0; i < 2; i++) { const p = i ? randomPointIn(null, this.rand, floors[Math.floor(this.rand() * floors.length)]) : randomPointIn('hall', this.rand); this.pickups.push({ kind: 'coin', ...p, value: 3 + Math.floor(this.rand() * 4) }) }
    if (page) { const p = randomPointIn(null, this.rand, floors[Math.floor(this.rand() * floors.length)]); this.pickups.push({ kind: 'page', ...p, value: 0 }) }
    for (const room of candles) { const p = randomPointIn(room, this.rand); this.pickups.push({ kind: 'candle', ...p, value: 0, room }) }
    const gp = randomPointIn(null, this.rand, floors[Math.floor(this.rand() * floors.length)]) // Gnorbert hides somewhere new every day
    this.pickups.push({ kind: 'gnome', ...gp, value: 10 }); this.gnomeAt = areaAt(gp.x, gp.y)
    this.curioUsed.clear(); this.lightBoost = 1
  }
  dropCandle(room: Room) { this.pickups = this.pickups.filter(k => !(k.kind === 'candle' && k.room === room)) }

  /** Rides the cage lift to another floor: the shaft scrolls past, the dial swings, then you step out. */
  ride(to: Link) {
    if (to.floor === this.floor) return
    this.rideFx = { t: 0, dur: 1.4 + Math.abs(to.floor - this.floor) * 0.9, from: this.floor, to }
  }

  /** Puts you at a link's exit (stairs, lift, secret door), with a fade and the floor's name. */
  teleport(l: Link) {
    this.me.x = (l.ex + 0.5) * T; this.me.y = (l.ey + 0.5) * T
    this.lastLink = idx(l.x, l.y)
    this.fade = { t: 1, label: FLOOR_LABEL[l.floor] }
    this.snapCam()
    this.onFloor(l.floor)
  }

  // ---------------------------------------------------------------- effects

  burst(x: number, y: number, kind: 'coins' | 'silver' | 'sparks' | 'smoke' | 'frost' | 'blood' | 'mint' | 'love', n = 16) {
    const col = { coins: ['#f5d76f', '#c98a2a', '#fff1a8'], silver: ['#dfe6ef', '#9aa6b4', '#ffffff'], sparks: ['#fff1a8', '#ffb43a', MINT], smoke: ['#6a6470', '#4a4452', '#8a8490'], frost: ['#c9ffff', '#8ad8ff', '#ffffff'], blood: ['#ff5d6c', '#a3192e'], mint: [MINT, MINT_D, '#c9ffd9'], love: ['#ff7aa8', '#ff5d6c', '#ffd0e0'] }[kind]
    for (let i = 0; i < n; i++) {
      const a = this.rand() * Math.PI * 2, sp = 60 + this.rand() * 160
      this.parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (kind === 'smoke' ? 60 : 140), life: 0, max: 0.6 + this.rand() * 0.7, col: col[i % col.length], size: kind === 'coins' || kind === 'silver' ? 6 : 4, g: kind === 'smoke' ? -40 : 380 })
    }
  }
  floatText(x: number, y: number, text: string, col = MINT) {
    this.parts.push({ x, y, vx: 0, vy: -50, life: 0, max: 1.4, col, size: 16, text, g: 0 })
  }
  calm = false // player setting: no shakes or flashes
  shake(s = 8) { if (!this.calm) this.shakeT = s }
  reacts: { x: number; y: number; w: number; t: number; col: string }[] = []
  /** The room answers a finished task: a shaft of light over the prop and a ring rolling out across the floor. */
  react(x: number, y: number, w: number, col: string) { this.reacts.push({ x, y, w, t: 0, col }) }
  flash(col: string) { if (!this.calm) { this.flashCol = col; this.flashT = 1 } }

  // ---------------------------------------------------------------- input

  private key = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return
    const k = e.key.toLowerCase()
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
      if (k.startsWith('arrow')) e.preventDefault()
      e.type === 'keydown' ? this.keys.add(k) : this.keys.delete(k)
    } else if (e.type === 'keydown' && (k === 'e' || k === ' ' || k === 'enter') && !this.paused && (this.near || this.curio || this.hiding || this.hideSpot())) {
      e.preventDefault()
      this.use()
    } else if (e.type === 'keydown' && !e.repeat) this.onKey(k)
  }
  private down = (e: PointerEvent) => {
    e.preventDefault()
    this.canvas.setPointerCapture(e.pointerId)
    const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
    if (e.pointerType === 'mouse') this.mouse = { id: e.pointerId, x, y }
    else if (!this.stick) this.stick = { id: e.pointerId, ox: x, oy: y, x, y }
  }
  private move = (e: PointerEvent) => {
    const r = this.canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top
    if (this.mouse?.id === e.pointerId) Object.assign(this.mouse, { x, y })
    if (this.stick?.id === e.pointerId) Object.assign(this.stick, { x, y })
  }
  private up = (e: PointerEvent) => {
    if (this.mouse?.id === e.pointerId) this.mouse = null
    if (this.stick?.id === e.pointerId) this.stick = null
  }
  private dir() {
    let x = 0, y = 0
    if (this.keys.has('w') || this.keys.has('arrowup')) y--
    if (this.keys.has('s') || this.keys.has('arrowdown')) y++
    if (this.keys.has('a') || this.keys.has('arrowleft')) x--
    if (this.keys.has('d') || this.keys.has('arrowright')) x++
    if (x || y) { this.auto = null; const m = Math.hypot(x, y); return { x: x / m, y: y / m } }
    const s = this.stick
    if (s) {
      this.auto = null
      const dx = s.x - s.ox, dy = s.y - s.oy, m = Math.hypot(dx, dy)
      if (m < 6) return { x: 0, y: 0 }
      const k = Math.min(1, m / 50)
      return { x: dx / m * k, y: dy / m * k }
    }
    if (this.mouse) {
      this.auto = null
      const p = this.toScreen(this.me.x, this.me.y), dx = this.mouse.x - p.x, dy = this.mouse.y - p.y, m = Math.hypot(dx, dy)
      if (m < 12) return { x: 0, y: 0 }
      const k = Math.min(1, m / 120)
      return { x: dx / m * k, y: dy / m * k }
    }
    return this.autoDir()
  }
  /** Walks you to a spot on the map, stairs and secret doors included, until you touch a key or the stick. */
  goTo(x: number, y: number) { const p = findPath(this.me.x, this.me.y, x, y, this.access); this.auto = p.length ? p : null; return !!this.auto }
  private autoDir() {
    const a = this.auto, me = this.me
    if (!a) return { x: 0, y: 0 }
    const near = a.slice(0, 8).findIndex(p => Math.hypot(p.x - me.x, p.y - me.y) < T * 0.5)
    if (near >= 0) a.splice(0, near + 1)
    const p = a[0], dx = p ? p.x - me.x : 0, dy = p ? p.y - me.y : 0, m = Math.hypot(dx, dy)
    if (!p || m > T * 3) { this.auto = null; return { x: 0, y: 0 } } // arrived, or a door that didn't open: stop
    return { x: dx / m, y: dy / m }
  }
  /** Turns a click on the full map into a world point on that floor. */
  mapPoint(cv: HTMLCanvasElement, fl: number, cx: number, cy: number) {
    const w = cv.clientWidth, h = cv.clientHeight, ts = Math.floor(Math.min((w - 24) / FW, (h - 24) / ROWS))
    const ox = Math.round((w - FW * ts) / 2), oy = Math.round((h - ROWS * ts) / 2), tx = Math.floor((cx - ox) / ts), ty = Math.floor((cy - oy) / ts)
    return tx < 0 || ty < 0 || tx >= FW || ty >= ROWS ? null : { x: (fl * FW + tx) * T + T / 2, y: ty * T + T / 2 }
  }
  use() {
    if (this.paused) return
    if (this.hiding) { this.hiding = null; this.onHide(this.hideSpot(), false); return }
    if (this.nightWalk && chamberAt(this.me.x, this.me.y) === this.me.id) return this.onBed() // your own bed first: a guest or curio nearby stole the key
    if (this.near) return this.onUse(this.near.id)
    if (this.curio) return this.onUseCurio(this.curio)
    const h = this.hideSpot()
    if (h) { this.hiding = h; this.keys.clear(); this.burst(this.me.x, this.me.y, 'smoke', 6); this.onHide(h, true) }
  }
  /** The hiding spot you stand on, if any (only after dark). */
  hideSpot() { return this.me && this.nightWalk ? hideNear(this.me.x, this.me.y)?.label ?? null : null }

  // ---------------------------------------------------------------- simulation

  private frame = (now: number) => {
    requestAnimationFrame(this.frame)
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000))
    this.last = now
    this.t += dt
    if (this.rideFx && (this.rideFx.t += dt) >= this.rideFx.dur) { const l = this.rideFx.to; this.rideFx = null; this.teleport(l); this.fade.t = 0.6 }
    if (this.me && !this.paused && !this.rideFx) { this.step(dt); this.onTick(dt) }
    if (this.me && !this.paused) {
      const fl = this.floor, x0 = fl * FW * T
      for (const a of this.actors.values()) if (a.moving && !a.hidden && floorOf(a.x) === fl && this.rand() < dt * 6 && !(a.isYou && this.ghost))
        this.parts.push({ x: a.x + (this.rand() - 0.5) * 10, y: a.y + 12, vx: -a.face * 20, vy: -12, life: 0, max: 0.45, col: '#8a8478', size: 3, g: -10 })
      for (const f of this.flames) if (f.x >= x0 && f.x < x0 + FW * T && this.rand() < dt * 0.25 * f.s)
        this.parts.push({ x: f.x + (this.rand() - 0.5) * 6, y: f.y - 10, vx: (this.rand() - 0.5) * 16, vy: -30 - this.rand() * 25, life: 0, max: 1.2 + this.rand(), col: this.rand() < 0.5 ? '#ffb43a' : '#fff1a8', size: 2, g: -6 })
    }
    for (const r of this.reacts) r.t += dt
    this.reacts = this.reacts.filter(r => r.t < 1.2)
    for (const p of this.parts) { p.life += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.vx *= 0.98 }
    this.parts = this.parts.filter(p => p.life < p.max)
    this.shakeT = Math.max(0, this.shakeT - dt * 30)
    this.flashT = Math.max(0, this.flashT - dt * 2.5)
    this.fade.t = Math.max(0, this.fade.t - dt * 0.9)
    if (this.me) this.draw()
  }

  private step(dt: number) {
    const me = this.me
    if (!me.hidden) {
      const d = this.dir()
      if (this.hiding && (d.x || d.y)) { this.hiding = null; this.onHide(this.hideSpot(), false) }
      const sneak = this.nightWalk && this.keys.has('shift'), sprint = !this.night && this.keys.has('shift')
      const sp = this.hiding ? 0 : SPEED * (this.ghost ? 1.15 : 1) * (sneak ? 0.45 : sprint ? 1.6 : 1)
      const p = slide(me.x, me.y, d.x * sp * dt, d.y * sp * dt, R, this.access)
      if ((d.x || d.y) && !this.access.secret && tileAt(me.x + d.x * (R + 6), me.y + d.y * (R + 6)) === LOCKED) this.onLocked('turret')
      me.moving = Math.hypot(p.x - me.x, p.y - me.y) > 0.3
      if (Math.abs(d.x) > 0.1) me.face = d.x > 0 ? 1 : -1
      if (me.moving) me.step += dt
      me.x = p.x; me.y = p.y
      const wood = ['library', 'dining', 'study', 'music', 'linen', 'rookery', 'kitchen', 'tapestry', 'clock'].includes(areaAt(me.x, me.y) ?? '')
      this.noise = this.hiding ? 0 : !me.moving ? 30 : sneak ? 50 : wood ? 300 : 150
      if (this.nightWalk && me.moving && !sneak && wood && this.rand() < dt * 1.5) this.floatText(me.x + (this.rand() - 0.5) * 30, me.y - 20, 'creak', '#c9a35a')
      const spot = this.hideSpot()
      if (spot !== this.lastSpot) { this.lastSpot = spot; this.onHide(spot, !!this.hiding) }
      // stairs, lift and secret doors
      const l = linkUnder(me.x, me.y), li = l ? idx(l.x, l.y) : -1
      if (l && li !== this.lastLink && !l.dead) {
        this.lastLink = li
        const exit = l.kind === 'lift' && this.auto ? partners(l).find(p => this.auto!.some(w => Math.hypot(w.x - (p.ex + 0.5) * T, w.y - (p.ey + 0.5) * T) < 2)) : undefined
        if (exit) this.ride(exit) // travelling by map: the lift takes you straight to your floor
        else if (l.kind === 'lift') this.onLift(l)
        else {
          const to = partners(l)[0]
          if (linkOk(l, to, this.access)) {
            const from = { x: me.x, y: me.y }
            this.teleport(to); if (l.kind === 'stair') this.fade.t = 0.35
            if (l.group.startsWith('hole-')) this.hatchUsed(me.id, from, me)
          }
          else this.onLocked(l.kind === 'secret' ? 'secret' : 'stairs')
        }
      } else if (!l) this.lastLink = -1
      if (!this.ghost) for (let i = this.pickups.length - 1; i >= 0; i--) {
        const k = this.pickups[i]
        const d = Math.hypot(k.x - me.x, k.y - me.y), on = d < (k.kind === 'purse' ? 40 : 26) // play-test: a purse wanted you pixel-exact on it, and said nothing
        if (k.kind === 'purse') {
          if (d < 80 && !k.told) { k.told = true; this.floatText(k.x, k.y - 30, 'STAND STILL ON IT TO PRY IT LOOSE', '#dfe6ef') }
          k.pry = on && !me.moving ? (k.pry ?? 0) + dt : 0; if (k.pry < PRY) continue // wedged tight: stand still to work it loose
        }
        if (on) { this.pickups.splice(i, 1); this.onPickup(k) }
      }
    }
    for (const a of this.actors.values()) {
      if (a.isYou || a.hidden) continue
      const rp = this.remote.has(a.id) ? this.remotePos.get(a.id) : null
      if (rp) { // another person: glide to where their own screen says they are
        const dx = rp.x - a.x, dy = rp.y - a.y, d = Math.hypot(dx, dy)
        if (d > T * 6) Object.assign(a, { x: rp.x, y: rp.y }) // a stair or lift jump
        else if (d > 1) { const k = Math.min(1, dt * 8); a.x += dx * k; a.y += dy * k; a.dx = dx / d; a.dy = dy / d; if (Math.abs(dx) > 1) a.face = dx < 0 ? -1 : 1 }
        a.moving = d > 2; if (a.moving) a.step += dt * 8
        continue
      }
      if (this.remote.has(a.id)) continue
      if (this.night && !this.nightWalk) { a.moving = false; continue }
      this.walkActor(a, dt, BOT_SPEED, this.botAccess(a.id))
    }
    this.stepWork(dt)
    this.stepNpcs(dt, me)
    this.stepGuests(dt, me)
    this.botBars()
    // after dark: you spot a creeping guest if they are in your light with a clear view;
    // they catch you if you are in their sight cone, or close enough to hear your footsteps
    if (this.nightWalk) for (const a of this.actors.values()) {
      if (!this.creepers.has(a.id) || a.hidden || floorOf(a.x) !== this.floor) continue
      const d = Math.hypot(a.x - me.x, a.y - me.y)
      if (d > LIGHT * 1.2 || !lineOfSight(a.x, a.y, me.x, me.y)) continue
      if (!this.sawAtNight.has(a.id) && d < this.light * 0.75) { this.sawAtNight.add(a.id); this.onSeen(a.id, false) }
      if (this.caughtBy.has(a.id) || this.hiding) continue
      const facing = (a.dx * (me.x - a.x) + a.dy * (me.y - a.y)) / Math.max(1, d) > Math.cos(CONE)
      if ((facing && d < SIGHT) || d < this.noise) { this.caughtBy.add(a.id); a.dx = (me.x - a.x) / d; a.dy = (me.y - a.y) / d; this.onSeen(a.id, true) }
    }
    let near: RoomDef | null = null
    if (!me.hidden) for (const r of ROOMS) if (r.floor === this.floor && r.prop.verb && this.usable(r.id) && propDist(r, me.x, me.y) < USE_DIST) near = r // no verb: scenery, no station
    if (near !== this.near) { this.near = near; this.onNear(near) }
    let cur: Curio | null = null
    if (!near && !me.hidden && !this.ghost) {
      cur = CURIOS.find(k => k.floor === this.floor && rectDist({ x: k.x, y: k.y, w: 1, h: 1 }, me.x, me.y) < USE_DIST) ?? null
      const cat = cur ? null : this.npcs.find(n => n.kind === 'cat' && n.follow <= 0 && floorOf(n.x) === this.floor && Math.hypot(n.x - me.x, n.y - me.y) < 60)
      if (cat) cur = { id: `cat:${cat.id}`, x: 0, y: 0, floor: this.floor, verb: `Pet ${cat.name}` }
    }
    if (cur?.id !== this.curio?.id) { this.curio = cur; this.onCurio(cur) }
  }

  get light() { return LIGHT * (this.storm ? 0.6 : 1) * (this.ghost ? 1.6 : 1) * this.lightBoost }
  /** Pet a cat (or the nearest one): hearts, a purr, and it follows you for a while. */
  petCat(id?: number) {
    const cat = this.npcs.filter(n => n.kind === 'cat' && (id === undefined || n.id === id)).sort((a, b) => Math.hypot(a.x - this.me.x, a.y - this.me.y) - Math.hypot(b.x - this.me.x, b.y - this.me.y))[0]
    if (!cat) return null
    cat.follow = 45; cat.text = 'Prrrrr…'; cat.sayT = 2.5
    this.burst(cat.x, cat.y - 10, 'love', 12)
    return cat
  }

  // ---------------------------------------------------------------- camera

  private resize() {
    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    this.w = this.canvas.clientWidth; this.h = this.canvas.clientHeight
    this.canvas.width = this.fog.width = Math.round(this.w * this.dpr)
    this.canvas.height = this.fog.height = Math.round(this.h * this.dpr)
    this.cam.z = Math.max(0.6, Math.min(1.6, Math.min(this.w / 760, this.h / 560)))
  }
  private snapCam() { if (this.me) { this.cam.x = this.me.x; this.cam.y = this.me.y } }
  toScreen(x: number, y: number) { return { x: (x - this.cam.x) * this.cam.z + this.w / 2, y: (y - this.cam.y) * this.cam.z + this.h / 2 } }

  // ---------------------------------------------------------------- the static castle

  /** The castle is painted once at half resolution and shown at ×2, so it sits on the same chunky pixel grid as the guests. */
  private prerender() {
    this.map.width = W / 2; this.map.height = H / 2
    this.flames = []; this.windows = []; this.eyes = []; this.blue = []
    const c = this.map.getContext('2d')!
    c.setTransform(0.5, 0, 0, 0.5, 0, 0)
    c.imageSmoothingEnabled = false
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) this.tile(c, x, y)
    for (const dt of doorTiles) if (grid[idx(dt.x, dt.y)] !== LOCKED) this.threshold(c, dt.x, dt.y)
    for (const f of FLIGHTS) this.flight(c, f)
    for (const l of LINKS) if (l.kind === 'lift') this.shaft(c, l.x * T, l.y * T)
    for (const r of ROOMS) {
      for (const o of r.decos) if (!o.solid) this.deco(c, o, r)
      for (const o of r.decos) if (o.solid) this.stamp(c, o.x * T, o.y * T, o.w * T, o.h * T, k => this.deco(k, o, r))
      const p = r.prop
      this.stamp(c, p.x * T, p.y * T, p.w * T, p.h * T, k => this.prop(k, r))
    }
    c.globalCompositeOperation = 'multiply'; c.fillStyle = '#c9cfe8'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over' // moonlit night tone
    c.font = '700 16px "HM Digits", Silkscreen, monospace'
    c.fillStyle = '#ffffff2a'
    for (const r of ROOMS) c.fillText(r.label.toUpperCase(), (r.x + 1) * T + 8, (r.y + r.h - 1) * T - 10)
  }

  /** Draws one object on its own small canvas, then gives it the guests' finish: a dark outline,
   *  a moonlit rim on its top-left edge and a soft contact shadow on the floor. */
  private stamp(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, draw: (k: CanvasRenderingContext2D) => void) {
    const pad = 24, bx = x - pad, by = y - pad - T, bw = w + pad * 2, bh = h + pad * 2 + T
    const cv = document.createElement('canvas')
    cv.width = Math.ceil(bw / 2); cv.height = Math.ceil(bh / 2)
    const k = cv.getContext('2d')!
    k.setTransform(0.5, 0, 0, 0.5, -bx / 2, -by / 2)
    k.imageSmoothingEnabled = false
    draw(k)
    const img = k.getImageData(0, 0, cv.width, cv.height), d = img.data, CW = cv.width, CH = cv.height
    const solid = (px: number, py: number) => px >= 0 && py >= 0 && px < CW && py < CH && d[(py * CW + px) * 4 + 3] > 150
    const out: number[] = [], rim: number[] = []
    for (let py = 0; py < CH; py++) for (let px = 0; px < CW; px++) {
      const i = py * CW + px
      if (!solid(px, py)) { if (solid(px + 1, py) || solid(px - 1, py) || solid(px, py + 1) || solid(px, py - 1)) out.push(i) }
      else if (!solid(px - 1, py) || !solid(px, py - 1)) rim.push(i)
    }
    for (const i of rim) { d[i * 4] = d[i * 4] * 0.6 + 150 * 0.4; d[i * 4 + 1] = d[i * 4 + 1] * 0.6 + 186 * 0.4; d[i * 4 + 2] = d[i * 4 + 2] * 0.6 + 240 * 0.4 }
    for (const i of out) { d[i * 4] = 9; d[i * 4 + 1] = 9; d[i * 4 + 2] = 18; d[i * 4 + 3] = 235 }
    k.putImageData(img, 0, 0)
    c.drawImage(cv, bx, by, cv.width * 2, cv.height * 2)
  }

  /** A flight of stairs seen from above. Grand: carpeted treads with brass rods and an iron-and-gold balustrade.
   *  Back: a narrow, worn stone servants' stair that winds at its top. Spiral: a round stone well around a newel post. */
  private flight(c: CanvasRenderingContext2D, f: Flight) {
    const link = LINKS.find(l => l.floor === f.floor && l.x >= f.x && l.x < f.x + f.w && l.y >= f.y && l.y < f.y + f.h)!
    const up = partners(link)[0].floor > f.floor, x = f.x * T, y = f.y * T, w = f.w * T, h = f.h * T
    if (f.kind === 'spiral') {
      const cx = x + w / 2, cy = y + h / 2, R = w / 2, n = 14
      c.fillStyle = '#4a4650'; c.beginPath(); c.arc(cx, cy, R, 0, 7); c.fill() // the stone wall of the well, block joints
      c.strokeStyle = '#2a2630'; c.lineWidth = 1; for (let i = 0; i < 16; i++) { const a = i / 16 * 7; c.beginPath(); c.moveTo(cx + Math.cos(a) * (R - 7), cy + Math.sin(a) * (R - 7)); c.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); c.stroke() }
      c.fillStyle = '#0c0a10'; c.beginPath(); c.arc(cx, cy, R - 7, 0, 7); c.fill()
      for (let i = 0; i < n; i++) { // wedge treads, worn pale in the middle where feet go, lighter the higher they climb
        const a0 = i / n * Math.PI * 2 - Math.PI / 2, a1 = a0 + Math.PI * 2 / n - 0.04, k = up ? i / n : 1 - i / n
        c.fillStyle = `rgb(${70 + k * 80} ${66 + k * 72} ${62 + k * 62})`
        c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R - 8, a0, a1); c.closePath(); c.fill()
        c.fillStyle = '#ffffff22'; c.beginPath(); c.arc(cx, cy, R * 0.55, a0 + 0.08, a1 - 0.08); c.arc(cx, cy, R * 0.75, a1 - 0.08, a0 + 0.08, true); c.closePath(); c.fill()
        c.fillStyle = '#00000070'; c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R - 8, a1 - 0.07, a1); c.closePath(); c.fill()
      }
      c.strokeStyle = '#8a6a3a'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, R - 11, -Math.PI / 2, Math.PI * 1.3); c.stroke() // the rope handrail on iron pins
      for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + i * 0.6; c.fillStyle = '#1a1418'; c.fillRect(cx + Math.cos(a) * (R - 11) - 2, cy + Math.sin(a) * (R - 11) - 2, 4, 4) }
      c.fillStyle = '#8a8490'; c.beginPath(); c.arc(cx, cy, 11, 0, 7); c.fill(); c.fillStyle = '#b0aab4'; c.beginPath(); c.arc(cx - 3, cy - 3, 5, 0, 7); c.fill() // the newel
      c.fillStyle = '#ffe8a855'; c.fillRect(cx + R - 7, cy - 6, 7, 12) // a slit window lets in a blade of light
      return
    }
    const top = link.y === f.y, highNorth = top === up // which end of the flight is higher
    this.treads(c, x, y, w, h, f.h, highNorth, f.kind === 'grand', !up)
  }

  /** Steps seen from above and a little to the south: each step is a lit tread and, where it faces you, a shaded riser.
   *  Side walls (stringers) thicken toward the high end and cast a shadow on the floor, so the flight reads as rising,
   *  not as a ladder laid flat. Grand: a red runner with brass rods and a balustrade. Down: the far end sinks into the dark. */
  private treads(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, n: number, highNorth: boolean, grand: boolean, down: boolean) {
    const sh = h / n, rail = grand ? 10 : 6
    if (!down) { // the flight's shadow on the floor to its right, deepest where it is highest
      c.fillStyle = '#00000055'; c.beginPath()
      c.moveTo(x + w, highNorth ? y : y + h); c.lineTo(x + w + 30, highNorth ? y + 10 : y + h - 10); c.lineTo(x + w + 6, highNorth ? y + h : y); c.lineTo(x + w, highNorth ? y + h : y); c.fill()
    }
    for (let i = 0; i < n; i++) {
      const k = highNorth ? 1 - i / n : (i + 1) / n, ty = y + i * sh // k: 1 at the high end
      const lit = down ? 1 - k * 0.1 : 0.55 + k * 0.45
      const col = (r: number, g: number, b: number, m = 1) => `rgb(${r * lit * m | 0} ${g * lit * m | 0} ${b * lit * m | 0})`
      const tr = highNorth ? sh * 0.58 : sh * 0.85 // risers face you only when the stair climbs away from you
      c.fillStyle = grand ? col(176, 150, 118) : col(150, 144, 134); c.fillRect(x, ty, w, sh)
      if (highNorth) { // tread on top, riser below it in shade
        const g = c.createLinearGradient(0, ty + tr, 0, ty + sh); g.addColorStop(0, grand ? col(110, 88, 66) : col(92, 86, 80)); g.addColorStop(1, grand ? col(70, 54, 40) : col(56, 52, 50))
        c.fillStyle = g; c.fillRect(x, ty + tr, w, sh - tr)
        c.fillStyle = '#ffffff30'; c.fillRect(x, ty + tr - 2, w, 2) // the nosing catches the light
      } else { c.fillStyle = '#00000066'; c.fillRect(x, ty, w, sh - tr); c.fillStyle = '#ffffff22'; c.fillRect(x, ty + sh - 2, w, 2) }
      c.fillStyle = '#00000018'; for (let j = 1; j < 3; j++) c.fillRect(x, ty + tr * j / 3, w, 1) // grain in the stone
      if (!grand) { c.fillStyle = '#ffffff14'; c.beginPath(); c.ellipse(x + w / 2, ty + tr / 2, w * 0.28, tr * 0.3, 0, 0, 7); c.fill() } // worn in the middle
      if (grand) { // the runner, carried over tread and riser, held by a brass rod in the angle
        const rx = x + w * 0.22, rw = w * 0.56
        c.fillStyle = col(150, 30, 44); c.fillRect(rx, ty, rw, highNorth ? tr : sh)
        if (highNorth) { c.fillStyle = col(96, 18, 28); c.fillRect(rx, ty + tr, rw, sh - tr) }
        c.fillStyle = col(200, 150, 70, 0.9); c.fillRect(rx, ty + 2, 3, (highNorth ? tr : sh) - 4); c.fillRect(rx + rw - 3, ty + 2, 3, (highNorth ? tr : sh) - 4) // border
        if (highNorth) { c.fillStyle = '#d8b05a88'; c.fillRect(rx, ty + tr - 1, rw, 2) }
      }
      // stringer walls: thicker toward the high end (for a stair going down, toward the low end: you look into a well)
      const sw = rail + (down ? (1 - k) : k) * 8
      for (const sx of [x, x + w - sw]) {
        c.fillStyle = grand ? col(74, 48, 30) : col(84, 78, 74); c.fillRect(sx, ty, sw, sh)
        c.fillStyle = grand ? '#a07a4866' : '#ffffff22'; c.fillRect(sx === x ? sx + sw - 2 : sx, ty, 2, sh)
      }
      if (grand) for (const sx of [x + 2, x + w - 6]) { c.fillStyle = '#1a1418'; c.fillRect(sx, ty + 3, 4, sh * 0.5) } // a baluster per step
    }
    if (grand) for (const sx of [x + 3, x + w - 5]) { c.fillStyle = '#c9a35a'; c.fillRect(sx, y, 2, h) } // the handrail
    if (down) { const g = c.createLinearGradient(0, highNorth ? y + h : y, 0, highNorth ? y : y + h); g.addColorStop(0, '#000000c8'); g.addColorStop(0.7, '#00000000'); c.fillStyle = g; c.fillRect(x, y, w, h) }
  }

  /** The lift cage's floor: an iron grate over the dark shaft. */
  private shaft(c: CanvasRenderingContext2D, x: number, y: number) {
    c.fillStyle = '#07080a'; c.fillRect(x, y, T, T)
    c.fillStyle = '#3a3e44'; for (let i = 0; i < 6; i++) { c.fillRect(x + 2 + i * 8, y + 2, 3, T - 4); c.fillRect(x + 2, y + 2 + i * 8, T - 4, 3) }
    c.fillStyle = '#5a6068'; c.fillRect(x, y, T, 3); c.fillRect(x, y + T - 3, T, 3)
  }

  private threshold(c: CanvasRenderingContext2D, x: number, y: number) {
    const px = x * T, py = y * T
    c.fillStyle = '#2a241e'; c.fillRect(px, py, T, T)
    for (let i = 0; i < 4; i++) { c.fillStyle = i % 2 ? '#3a3128' : '#342b23'; c.fillRect(px + 2, py + 2 + i * 11, T - 4, 10) }
    c.fillStyle = '#ffffff14'; c.fillRect(px + 2, py + 2, T - 4, 2)
    c.fillStyle = '#0a103a40'; c.fillRect(px + 2, py + T - 4, T - 4, 2)
  }

  private tile(c: CanvasRenderingContext2D, x: number, y: number) {
    const t = grid[idx(x, y)], area = areaGrid[idx(x, y)], px = x * T, py = y * T, hv = hash(x, y)
    const isWall = (tx: number, ty: number) => tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS || grid[idx(tx, ty)] === WALL
    if (t === VOID) {
      c.fillStyle = '#040408'; c.fillRect(px, py, T, T)
      c.fillStyle = '#ffffff08'; c.fillRect(px + (hv % 30), py + (hv % 20), 3, 3) // dust motes over the drop
      for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const n = grid[idx(x + dx, y + dy)]
        if (n === VOID || n === WALL) continue
        c.fillStyle = '#3a2414'; c.fillRect(dx > 0 ? px + T - 8 : px, dy > 0 ? py + T - 8 : py, dx ? 8 : T, dy ? 8 : T)
        c.fillStyle = '#8a6a3a'; c.fillRect(dx > 0 ? px + T - 6 : px + 2, dy > 0 ? py + T - 6 : py + 2, dx ? 3 : T - 4, dy ? 3 : T - 4)
      }
      return
    }
    if (t === WALL) {
      const below = y + 1 < ROWS ? grid[idx(x, y + 1)] : WALL
      // the wall's top: dark slate with a lit lip where it meets the face below
      c.fillStyle = '#0c0e0c'; c.fillRect(px, py, T, T)
      c.fillStyle = (x + y) % 2 ? '#121512' : '#101310'; c.fillRect(px + 2, py + 2, T - 4, T - 4)
      if (below === WALL) return
      const belowArea = areaGrid[idx(x, y + 1)]
      const fl = Math.floor(x / FW)
      const base = [[44, 50, 48], [54, 58, 52], [56, 52, 58], [48, 52, 62]][fl]
      // bricks: each one its own shade, lit along the top, shadowed below
      const top = py + Math.round(T * 0.3)
      c.fillStyle = '#3a4038'; c.fillRect(px, top - 4, T, 4) // cap stone
      c.fillStyle = '#ffffff22'; c.fillRect(px, top - 4, T, 1)
      for (let row = 0; row < 4; row++) {
        const yy = top + row * 9, off = row % 2 ? -12 : 0
        for (let b = off; b < T; b += 24) {
          const v = (hash(x * 7 + b, y * 5 + row) % 22) - 11, bx = px + Math.max(0, b), bw = Math.min(b + 23, T) - Math.max(0, b)
          if (bw <= 0) continue
          c.fillStyle = `rgb(${base[0] + v} ${base[1] + v} ${base[2] + v})`; c.fillRect(bx, yy, bw, 8)
          c.fillStyle = '#ffffff16'; c.fillRect(bx, yy, bw, 1)
          c.fillStyle = '#00000030'; c.fillRect(bx, yy + 7, bw, 1)
        }
      }
      c.fillStyle = '#0000004d'; c.fillRect(px, py + T - 4, T, 4) // the wall's foot
      if (hv % 5 === 0 && hash(y, x) % 3 !== 0) { c.fillStyle = '#2f5a2a'; c.fillRect(px + (hv % 30), py + T - 10, 10, 4); c.fillStyle = '#3f7a34'; c.fillRect(px + (hv % 30) + 2, py + T - 12, 5, 3) } // moss
      if (hv % 9 === 1) { c.fillStyle = '#00000040'; c.fillRect(px + 14, top + 10, 2, 12); c.fillRect(px + 16, top + 20, 6, 2) } // a crack
      if (belowArea && ROOM[belowArea].decos.some(o => o.y === y && o.x <= x && x < o.x + o.w)) return // something hangs here already
      const pick = hv % 11
      if (pick === 0 || pick === 6) this.flames.push({ x: px + T / 2, y: py + T * 0.55, s: 1 }), this.sconce(c, px, py)
      else if (pick === 2 && fl !== 0) this.window(c, px, py)
      else if (pick === 4 && belowArea) this.banner(c, px, py, ROOM[belowArea].tint[1])
      else if (!belowArea && grid[idx(x, y + 1)] === FLOOR && [1, 3, 5, 8, 9].includes(pick)) { // corridor walls get their own hangings
        const kind = (fl === 0 ? ['lanternhook', 'tally', 'shackles', 'lanternhook', 'skulls'] : fl === 3 ? ['shield', 'map', 'swords', 'lanternhook', 'banner']
          : ['portrait', 'painting', 'swords', 'mirror', fl === 1 ? 'antlers' : 'shield'])[[1, 3, 5, 8, 9].indexOf(pick)]
        this.deco(c, { kind, x, y, w: 1, h: 1, solid: false }, ROOM.hall)
      }
      return
    }
    const room = area ? ROOM[area] : null
    const pal = room ? room.tint : ['#232620', '#262a23']
    const WOOD = ['library', 'dining', 'study', 'music', 'linen', 'rookery', 'kitchen', 'tapestry', 'clock']
    if (area && WOOD.includes(area)) {
      // planks: three per tile, staggered ends, a lit edge and a dark seam
      for (let i = 0; i < 3; i++) {
        const yy = py + i * 16, v = (hash(x + i * 31, y) % 14) - 7
        c.fillStyle = pal[(i + x) % 2]; c.fillRect(px, yy, T, 16)
        c.fillStyle = v > 0 ? `#ffffff${(v * 2).toString(16).padStart(2, '0')}` : `#000000${(-v * 3).toString(16).padStart(2, '0')}`; c.fillRect(px, yy, T, 16)
        c.fillStyle = '#ffffff12'; c.fillRect(px, yy, T, 1)
        c.fillStyle = '#00000048'; c.fillRect(px, yy + 15, T, 1)
        const end = (hash(y * 3 + i, x) % 4) * 12
        if ((x + i) % 3 === 0) { c.fillStyle = '#00000048'; c.fillRect(px + end, yy, 1, 15); c.fillStyle = '#00000060'; c.fillRect(px + end + 4, yy + 7, 2, 2) }
        if (hv % 4 === i) { c.fillStyle = '#00000022'; c.fillRect(px + (hv % 30), yy + 6, 10, 1) } // grain
      }
    } else {
      c.fillStyle = pal[(x + y) % 2]; c.fillRect(px, py, T, T)
      // flagstone: inset slab, lit top-left, dark joint, a few specks
      c.fillStyle = '#ffffff0d'; c.fillRect(px + 2, py + 2, T - 4, 2); c.fillRect(px + 2, py + 2, 2, T - 4)
      c.fillStyle = '#0a103a33'; c.fillRect(px + 2, py + T - 4, T - 4, 2); c.fillRect(px + T - 4, py + 2, 2, T - 4)
      c.fillStyle = '#00000040'; c.fillRect(px, py + T - 2, T, 2); c.fillRect(px + T - 2, py, 2, T)
      for (let i = 0; i < 4; i++) { const sx = (hv * (i + 3) * 7) % 40 + 4, sy = (hv * (i + 5) * 3) % 40 + 4; c.fillStyle = i % 2 ? '#ffffff0e' : '#00000022'; c.fillRect(px + sx, py + sy, 2, 2) }
      if (area === 'garden') { for (let i = 0; i < 7; i++) { c.fillStyle = i % 2 ? '#2e5a2e' : '#3e6a34'; c.fillRect(px + ((hv * (i + 3)) % 44), py + ((hv * (i + 7)) % 42), 2, 5) } }
      else if (area === 'observatory' && hv % 3 === 0) { c.fillStyle = '#c8d4ff'; c.fillRect(px + (hv % 40), py + ((hv >> 3) % 40), 2, 2) }
      else if (area === 'icehouse') { c.fillStyle = '#ffffff18'; c.fillRect(px + (hv % 30), py + ((hv >> 2) % 30), 14, 2) }
      else if (!area && hv % 13 === 0) { c.fillStyle = '#1b2a3366'; c.fillRect(px + 10, py + 24, 26, 6); c.fillStyle = '#8ab0ff22'; c.fillRect(px + 14, py + 25, 8, 2) } // a puddle
      if (hv % 17 === 0) { c.fillStyle = '#0000002a'; c.fillRect(px + 10, py + 14, 14, 2); c.fillRect(px + 22, py + 14, 2, 10) }
      if (!area && t === FLOOR) { // corridors: a runner down the middle and the odd thing left lying about
        const fl = Math.floor(x / FW), col = ['', '#5a1f28', '#22305a', ''][fl]
        const edge = (tx: number, ty: number) => isWall(tx, ty) || DOOR_SET.has(idx(tx, ty))
        const ns = !isWall(x - 1, y) && !isWall(x + 1, y) && edge(x - 2, y) && edge(x + 2, y)
        const ew = !isWall(x, y - 1) && !isWall(x, y + 1) && edge(x, y - 2) && edge(x, y + 2)
        if (col && ns) { c.fillStyle = col; c.fillRect(px + 6, py, T - 12, T); c.fillStyle = '#c9a35a55'; c.fillRect(px + 9, py, 2, T); c.fillRect(px + T - 11, py, 2, T); if (y % 3 === 0) { c.fillStyle = '#c9a35a33'; c.fillRect(px + 20, py + 20, 8, 8) } }
        else if (col && ew) { c.fillStyle = col; c.fillRect(px, py + 6, T, T - 12); c.fillStyle = '#c9a35a55'; c.fillRect(px, py + 9, T, 2); c.fillRect(px, py + T - 11, T, 2); if (x % 3 === 0) { c.fillStyle = '#c9a35a33'; c.fillRect(px + 20, py + 20, 8, 8) } }
        else if (hv % 23 === 5) {
          const kind = [['bones', 'rats', 'mushrooms', 'straw'], ['candlestub', 'petals', 'goblet', 'footprints'], ['candlestub', 'yarn', 'shoes', 'petals'], ['feathers', 'droppings', 'puddle', 'feathers']][fl][hv % 4]
          this.deco(c, { kind, x, y, w: 1, h: 1, solid: false }, ROOM.hall)
        }
      }
    }
    // small things lying about, themed per room (visual only)
    if (hv % 5 === 0 && t !== LOCKED) {
      const dx = px + 6 + (hv % 28), dy = py + 8 + ((hv >> 4) % 26), dot = (col: string, a: number, b2: number, w = 2, h = 2) => { c.fillStyle = col; c.fillRect(dx + a, dy + b2, w, h) }
      switch (area) {
        case 'library': case 'study': dot('#d8d0bc', 0, 0, 8, 6); dot('#8a7a5a', 1, 2, 6, 1); dot('#00000040', 0, 6, 8, 1); break // a dropped page
        case 'kitchen': case 'dining': dot('#7a4a2a', 0, 0, 3, 3); dot('#c8a040', 5, 2, 2, 2); dot('#5a8a3a', 2, 5, 3, 2); break // crumbs, a pea
        case 'garden': dot('#ff5d6c', 0, 0, 3, 3); dot('#c0283a', 1, 1); dot('#2e6a38', 3, 3, 2, 3); break // a fallen petal
        case 'crypt': case 'dungeon': case 'tunnels': dot('#d8d0bc', 0, 0, 6, 2); dot('#d8d0bc', 4, -2, 2, 6); dot('#5a5a60', 8, 4, 3, 2); break // a bone, a pebble
        case 'wine': dot('#5a1a2a', 0, 0, 8, 3); dot('#8a2a3a', 2, 0, 3, 1); break // a wine stain
        case 'rookery': case 'belltower': dot('#1c1c2a', 0, 0, 7, 2); dot('#3a3e5a', 0, 0, 3, 1); break // a feather
        case 'icehouse': dot('#e8ffff', 0, 0, 3, 3); dot('#a8e0f0', 4, 2, 2, 2); break // ice chips
        case 'armory': case 'battlements': dot('#8a929c', 0, 0, 6, 2); dot('#c8d0da', 0, 0, 2, 1); break // a rivet, a shard
        case 'chapel': dot('#e8dcc0', 0, 0, 3, 2); dot('#c8b890', 0, 2, 3, 1); break // wax drips
        case 'music': case 'tapestry': dot('#c9a35a', 0, 0, 1, 8); dot('#7a1e2e', 2, 3, 4, 1); break // a loose thread
        case 'vault': case 'clock': dot('#d6a83a', 0, 0, 3, 3); dot('#fff1a8', 0, 0); break // a stray coin / cog
        default: if (!area) { dot('#5a5a50', 0, 0, 3, 2); dot('#00000033', 0, 2, 3, 1) } // grit
      }
    }
    // ambient occlusion: floors darken where they meet a wall
    if (isWall(x, y - 1)) { c.fillStyle = '#00000066'; c.fillRect(px, py, T, 6); c.fillStyle = '#00000030'; c.fillRect(px, py + 6, T, 6) }
    if (isWall(x - 1, y)) { c.fillStyle = '#00000044'; c.fillRect(px, py, 6, T) }
    if (isWall(x + 1, y)) { c.fillStyle = '#00000044'; c.fillRect(px + T - 6, py, 6, T) }
    if (t === LOCKED) {
      c.fillStyle = '#5a3a22'; c.fillRect(px + 2, py + 4, T - 4, T - 8)
      c.fillStyle = '#6e4a2c'; c.fillRect(px + 2, py + 4, T - 4, 2)
      c.fillStyle = '#2a1c12'; c.fillRect(px + 2, py + 14, T - 4, 4); c.fillRect(px + 2, py + 30, T - 4, 4)
      c.fillStyle = '#c9a35a'; c.fillRect(px + T / 2 - 3, py + 21, 6, 6)
    }
  }

  private sconce(c: CanvasRenderingContext2D, px: number, py: number) {
    c.fillStyle = '#2a2420'; c.fillRect(px + T / 2 - 4, py + T * 0.55, 8, 12)
    c.fillStyle = '#5a4a3a'; c.fillRect(px + T / 2 - 6, py + T * 0.55, 12, 3)
  }
  private window(c: CanvasRenderingContext2D, px: number, py: number) {
    c.fillStyle = '#1c2a44'; c.fillRect(px + 12, py + 18, 24, 26)
    c.fillStyle = '#7fa6d8'; c.fillRect(px + 14, py + 20, 9, 10); c.fillRect(px + 25, py + 20, 9, 10)
    c.fillStyle = '#5a7fb0'; c.fillRect(px + 14, py + 32, 9, 10); c.fillRect(px + 25, py + 32, 9, 10)
    c.fillStyle = '#d8e6ff'; c.fillRect(px + 15, py + 21, 3, 3)
    this.windows.push({ x: px + T / 2, y: py + T })
  }
  private banner(c: CanvasRenderingContext2D, px: number, py: number, col: string) {
    c.fillStyle = '#2a1c12'; c.fillRect(px + 10, py + 14, 28, 3)
    c.fillStyle = '#7a1e2e'; c.fillRect(px + 14, py + 17, 20, 26)
    c.fillStyle = col; c.fillRect(px + 14, py + 37, 20, 6)
    c.fillStyle = MINT; c.fillRect(px + 22, py + 22, 4, 10); c.fillRect(px + 19, py + 25, 10, 3)
  }

  /** A bed whose wall is below it (chambers that open to the north) lies head-down: its headboard and pillow go at the bottom. */
  private headDown(o: { x: number; y: number; h: number }) { return grid[idx(o.x, o.y + o.h)] !== FLOOR && grid[idx(o.x, o.y - 1)] === FLOOR }
  private deco(c: CanvasRenderingContext2D, o: Deco, r: RoomDef) {
    const x = o.x * T, y = o.y * T, w = o.w * T, h = o.h * T, cx = x + w / 2, cy = y + h / 2
    const box = (col: string, a: number, b: number, ww: number, hh: number) => shadeBox(c, col, a, b, ww, hh)
    const disc = (col: string, a: number, b: number, rr: number) => shadeDisc(c, col, a, b, rr)
    const shadow = () => { c.fillStyle = '#00000055'; c.fillRect(x + 4, y + h - 6, w - 4, 8) }
    const BOOKS = ['#8c3b3b', '#3b5f8c', '#6b8c3b', '#8c7a3b', '#5a3b8c']
    switch (o.kind) {
      case 'rug':
        box('#4a1a2a', x + 4, y + 4, w - 8, h - 8); box('#7a2a3a', x + 10, y + 10, w - 20, h - 20)
        c.strokeStyle = '#c9a35a88'; c.lineWidth = 2; c.strokeRect(x + 14, y + 14, w - 28, h - 28)
        for (let i = 0; i < o.w; i++) { box('#c9a35a66', x + 8 + i * T, y + 2, 3, 6); box('#c9a35a66', x + 8 + i * T, y + h - 8, 3, 6) }
        break
      case 'runner': box('#5a1f28', x, y + 10, w, h - 20); box('#c9a35a55', x, y + 14, w, 3); box('#c9a35a55', x, y + h - 17, w, 3); break
      case 'aisle': box('#5a1f28', x + 6, y, w - 12, h); box('#c9a35a44', x + 10, y, 2, h); box('#c9a35a44', x + w - 12, y, 2, h); break
      case 'starrug':
        c.fillStyle = '#0c1430'; c.beginPath(); c.ellipse(cx, cy, w / 2 - 4, h / 2 - 4, 0, 0, 7); c.fill()
        c.strokeStyle = '#c9a35a66'; c.lineWidth = 2; c.beginPath(); c.ellipse(cx, cy, w / 2 - 12, h / 2 - 12, 0, 0, 7); c.stroke()
        c.fillStyle = '#e8eeff'; for (let i = 0; i < 30; i++) c.fillRect(x + 20 + (i * 53) % (w - 40), y + 16 + (i * 37) % (h - 32), 2, 2)
        break
      case 'candelabra':
        shadow(); box('#2a2420', cx - 10, y + h - 14, 20, 6); box('#3a3028', cx - 2, y + 10, 4, h - 22); box('#3a3028', cx - 14, y + 12, 28, 4)
        for (const fx of [-12, 0, 12]) { box('#e8dcc0', cx + fx - 2, y + 4, 4, 8); this.flames.push({ x: cx + fx, y: y + 4, s: 0.7 }) }
        break
      case 'candles': for (const [fx, fy] of [[-10, 6], [6, -4], [10, 10]]) { box('#e8dcc0', cx + fx - 2, cy + fy, 4, 10); this.flames.push({ x: cx + fx, y: cy + fy, s: 0.6 }) } break
      case 'bones':
        box('#d8d0bc', cx - 12, cy, 18, 3); box('#d8d0bc', cx - 4, cy + 6, 14, 3)
        box('#d8d0bc', cx + 6, cy - 10, 10, 9); box('#1a1214', cx + 8, cy - 7, 2, 2); box('#1a1214', cx + 12, cy - 7, 2, 2)
        break
      case 'skeleton':
        box('#d8d0bc', x + 10, cy - 8, 12, 10); box('#1a1214', x + 12, cy - 5, 2, 2); box('#1a1214', x + 17, cy - 5, 2, 2)
        box('#d8d0bc', x + 24, cy - 2, 40, 3); for (let i = 0; i < 4; i++) box('#d8d0bc', x + 30 + i * 7, cy - 8, 2, 14)
        box('#d8d0bc', x + 64, cy - 6, 3, 14); box('#d8d0bc', x + 64, cy + 6, 20, 3)
        break
      case 'cage': shadow(); c.strokeStyle = '#6a6470'; c.lineWidth = 2; for (let i = 0; i < 5; i++) { c.beginPath(); c.moveTo(x + 8 + i * 8, y + 6); c.lineTo(x + 8 + i * 8, y + h - 6); c.stroke() } box('#6a6470', x + 6, y + 6, w - 12, 3); box('#6a6470', x + 6, y + h - 8, w - 12, 3); break
      case 'birdcage':
        shadow(); c.strokeStyle = '#c9a35a'; c.lineWidth = 2
        c.beginPath(); c.arc(cx, cy - 2, 16, Math.PI, 0); c.stroke()
        for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(cx + i * 7, cy - 2 - Math.sqrt(256 - (i * 7) ** 2)); c.lineTo(cx + i * 7, cy + 16); c.stroke() }
        box('#c9a35a', cx - 18, cy + 16, 36, 4); box('#111', cx - 4, cy + 4, 8, 6)
        break
      case 'bookcase':
        box('#3a2414', x + 4, y, w - 8, h)
        for (let i = 0; i < o.h * 6; i++) box(BOOKS[i % 5], x + 8 + (i % 2) * 2, y + 4 + i * 8, w - 18, 5)
        break
      case 'secretcase': // a bookcase on the wall that is really a door
        box('#3a2414', x + 4, y + 8, w - 8, h - 8)
        for (let i = 0; i < 4; i++) box(BOOKS[(i + 2) % 5], x + 8, y + 12 + i * 8, w - 16, 5)
        box('#00000055', x + w - 8, y + 8, 3, h - 8)
        break
      case 'secretdoor': c.strokeStyle = '#00000066'; c.lineWidth = 2; c.strokeRect(x + 8, y + 6, w - 16, h - 12); box('#8a6a3a', x + w - 16, cy - 2, 4, 4); break
      case 'desk':
        shadow(); box('#5a3a20', x + 2, y + 8, w - 4, h - 14); box('#6e4828', x + 2, y + 8, w - 4, 6)
        box('#e8e0cc', x + 14, y + 16, 16, 12); box('#1a1214', x + w - 20, y + 14, 6, 8)
        break
      case 'papers': for (let i = 0; i < 4; i++) box('#d8d0bc', x + 6 + i * 9, y + 10 + (i % 2) * 14, 12, 9); break
      case 'globe':
        shadow(); box('#5a3a20', cx - 3, cy, 6, 18); box('#5a3a20', cx - 10, y + h - 10, 20, 4)
        disc('#2a5a8c', cx, cy - 4, 13); box('#4a8c4a', cx - 8, cy - 10, 7, 6); box('#4a8c4a', cx + 2, cy - 2, 6, 5)
        break
      case 'pew': shadow(); box('#4a2e18', x, y + 6, w, 12); box('#5b3a20', x, y + 20, w, 18); box('#3a2414', x, y + 36, w, 4); break
      case 'stained': {
        const cols = ['#c0392b', '#2980b9', '#f1c40f', '#27ae60', '#8e44ad']
        box('#1a1620', x + 8, y + 14, w - 16, h - 14)
        for (let i = 0; i < 6; i++) box(cols[(i + o.x) % 5], x + 11 + (i % 3) * 9, y + 17 + Math.floor(i / 3) * 13, 7, 11)
        break
      }
      case 'fresco': // a fallen figure with torn wings, painted on the wall
        box('#3a5a8a', x + 4, y + 12, w - 8, h - 12); box('#8ab0d8', x + 8, y + 16, w - 16, 10)
        box('#e8d8b8', cx - 4, y + 22, 8, 14); box('#c9a35a', cx - 24, y + 18, 20, 6); box('#c9a35a', cx + 4, y + 18, 20, 6)
        box('#6a5a4a', cx - 30, y + 26, 10, 4); box('#6a5a4a', cx + 20, y + 26, 10, 4)
        break
      case 'rosewindow': {
        const rx = cx, ry = y + 28
        disc('#1a1620', rx, ry, 22)
        for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#c0392b' : '#2fb56a'; c.beginPath(); c.moveTo(rx, ry); c.arc(rx, ry, 18, i * Math.PI / 4, (i + 1) * Math.PI / 4); c.fill() }
        disc('#f1c40f', rx, ry, 6)
        this.windows.push({ x: rx, y: y + T })
        break
      }
      case 'banner': this.banner(c, x, y, r.tint[1]); break
      case 'flag': box('#4a3a2a', x + 10, y + 8, 3, h - 8); box(MINT, x + 13, y + 10, 24, 16); box(MINT_D, x + 13, y + 20, 24, 6); break
      case 'portrait': case 'painting':
        box('#c9a35a', x + 8, y + 14, 32, 28); box(['#3a4a5a', '#4a3a3a', '#2a4a3a'][o.x % 3], x + 11, y + 17, 26, 22)
        if (o.kind === 'portrait') { this.eyes.push({ x: x + 22, y: y + 26 }); box('#d8c9a8', x + 19, y + 21, 10, 10); box('#000', x + 21, y + 25, 2, 2); box('#000', x + 25, y + 25, 2, 2); box('#5a2a2a', x + 16, y + 31, 16, 8) }
        else { box('#2a5a3a', x + 11, y + 30, 26, 9); box('#e8d8a8', x + 28, y + 19, 5, 5) }
        break
      case 'notice': box('#5a3a20', x + 6, y + 14, 36, 28); box('#e8dcc0', x + 9, y + 17, 14, 18); box('#e8dcc0', x + 25, y + 19, 14, 14); box('#ff5d6c', x + 13, y + 17, 3, 3); box('#ff5d6c', x + 30, y + 19, 3, 3); break
      case 'herbs': for (let i = 0; i < o.w * 2; i++) { box('#4a3a2a', x + 10 + i * 22, y + 14, 2, 10); box(['#3a7a3a', '#5a8a3a', '#7a5a3a'][i % 3], x + 6 + i * 22, y + 24, 10, 14) } break
      case 'chains': for (let i = 0; i < o.w * 2; i++) for (let k = 0; k < 4; k++) { c.strokeStyle = '#7a7480'; c.lineWidth = 2; c.strokeRect(x + 10 + i * 22, y + 12 + k * 9, 5, 8) } break
      case 'beams': for (let i = 0; i < o.w; i += 2) box('#4a3420', x + i * T, y + 20, T * 1.6, 10); break
      case 'tapestry':
        box('#2a1c12', x + 4, y + 8, w - 8, 4)
        box('#7a1e2e', x + 8, y + 12, w - 16, h - 12)
        for (let i = 0; i < (w - 16) / 6; i++) box(i % 3 ? '#c9a35a' : '#1f5a3a', x + 8 + i * 6, y + 14 + (i % 4) * 6, 4, 4)
        box('#f5a04a', cx - 10, y + 22, 20, 12); box('#111', cx - 6, y + 25, 3, 3); box('#111', cx + 3, y + 25, 3, 3) // a woven tiger's face
        break
      case 'armor':
        shadow(); box('#2a2a30', cx - 12, y + h - 10, 24, 6)
        box('#8a929c', cx - 10, y + 14, 20, 22); box('#a8b0ba', cx - 8, y + 2, 16, 14); box('#1a1a20', cx - 6, y + 8, 12, 3)
        box('#8a929c', cx - 14, y + 16, 4, 16); box('#8a929c', cx + 10, y + 16, 4, 16); box('#c9a35a', cx + 12, y - 6, 2, 38)
        break
      case 'statue':
        shadow(); box('#5a5a5e', cx - 14, y + h - 14, 28, 10)
        box('#9a9a9e', cx - 8, y + 12, 16, 24); box('#b0b0b4', cx - 6, y + 2, 12, 12); box('#7a7a7e', cx - 12, y + 16, 4, 14); box('#7a7a7e', cx + 8, y + 16, 4, 14)
        break
      case 'gargoyle':
        shadow(); box('#4a4a50', cx - 14, y + h - 12, 28, 8)
        box('#6a6a70', cx - 10, y + 16, 20, 18); box('#7a7a80', cx - 8, y + 6, 16, 12); box('#ff5d6c', cx - 5, y + 10, 3, 3); box('#ff5d6c', cx + 2, y + 10, 3, 3)
        box('#5a5a60', cx - 20, y + 12, 10, 6); box('#5a5a60', cx + 10, y + 12, 10, 6)
        break
      case 'dummy': shadow(); box('#5a3a20', cx - 2, y + 18, 4, 26); box('#c9a35a', cx - 12, y + 10, 24, 16); box('#d8b86a', cx - 7, y, 14, 12); box('#8a1e2e', cx - 3, y + 14, 6, 6); break
      case 'anvil': shadow(); box('#3a3a40', cx - 14, y + 18, 28, 10); box('#4a4a50', cx - 6, y + 28, 12, 10); box('#3a3a40', cx - 12, y + 38, 24, 4); box('#ff9a3a', cx - 4, y + 16, 8, 2); break
      case 'barrel':
        shadow(); disc('#6b4a2a', cx, cy, w / 2 - 6)
        c.strokeStyle = '#2a1c12'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, w / 2 - 9, 0, 7); c.stroke(); c.beginPath(); c.arc(cx, cy, w / 2 - 15, 0, 7); c.stroke()
        break
      case 'crate': shadow(); box('#7a5a32', x + 6, y + 6, w - 12, h - 12); c.strokeStyle = '#4a3418'; c.lineWidth = 3; c.strokeRect(x + 8, y + 8, w - 16, h - 16); c.beginPath(); c.moveTo(x + 8, y + 8); c.lineTo(x + w - 8, y + h - 8); c.stroke(); break
      case 'crack': c.strokeStyle = '#00000055'; c.lineWidth = 2; c.beginPath(); c.moveTo(x + 8, y + 10); c.lineTo(x + 20, y + 22); c.lineTo(x + 16, y + 36); c.moveTo(x + 20, y + 22); c.lineTo(x + 36, y + 26); c.stroke(); break
      case 'basket': disc('#a88a4a', cx, cy, 15); box('#e8e0cc', cx - 8, cy - 6, 14, 8); break
      case 'hay': for (let i = 0; i < 24; i++) box('#c9a84a', x + (i * 37) % (w - 10), y + (i * 23) % (h - 6), 8, 2); break
      case 'cart': shadow(); box('#6b4a2a', x + 4, y + 10, w - 8, 18); disc('#3a2a1a', x + 18, y + 32, 8); disc('#3a2a1a', x + w - 18, y + 32, 8); box('#c9a84a', x + 10, y + 4, w - 20, 8); break
      case 'puddle': c.fillStyle = '#2a4a6a66'; c.beginPath(); c.ellipse(cx, cy, 18, 7, 0, 0, 7); c.fill(); break
      case 'wetstone': c.fillStyle = '#5a8aaa14'; c.fillRect(x, y, w, h); c.fillStyle = '#9ac8e822'; for (let i = 0; i < 30; i++) c.fillRect(x + (i * 53) % w, y + (i * 31) % h, 10, 2); break
      case 'imperial': { // half-landing across the top row, a wide carpeted flight rising to it from below
        const lh = T, fx = x + 4 * T, fw = 4 * T, fy = y + lh, fh = h - lh
        // the landing: patterned carpet with a gold border, newel posts and lamps at the corners
        box('#2a1418', x, y, w, lh); box('#6a1a26', x + 6, y + 6, w - 12, lh - 12)
        for (let i = 0; i < o.w * 2; i++) { c.fillStyle = i % 2 ? '#c9a35a55' : '#3a2a5a88'; c.fillRect(x + 12 + i * (w - 24) / (o.w * 2), y + lh / 2 - 4, 8, 8) }
        c.strokeStyle = '#c9a35a'; c.lineWidth = 2; c.strokeRect(x + 8, y + 8, w - 16, lh - 16)
        this.treads(c, fx, fy, fw, fh, o.h - 1, true, true, false)
        // the flight's flared bottom steps spill wider, like the imperial stair's first treads
        for (let i = 0; i < 2; i++) { const ww = fw + (i + 1) * 24; box(i ? '#6a5a4a' : '#7a6a58', fx - (ww - fw) / 2, y + h - 10 + i * 8, ww, 8) }
        // wrought-iron balustrades with a gold rail along both sides of the flight and the landing's front edge
        const rail = (x0: number, y0: number, x1: number, y1: number) => {
          c.strokeStyle = '#141018'; c.lineWidth = 6; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke()
          c.strokeStyle = '#c9a35a'; c.lineWidth = 2; c.stroke()
          const len = Math.hypot(x1 - x0, y1 - y0); for (let d = 6; d < len; d += 9) { const px = x0 + (x1 - x0) * d / len, py = y0 + (y1 - y0) * d / len; c.fillStyle = '#2a2430'; c.fillRect(px - 1, py - 1, 3, 3) }
        }
        rail(fx - 2, fy, fx - 2, y + h - 12); rail(fx + fw + 2, fy, fx + fw + 2, y + h - 12)
        rail(x + 2 * T, y + lh, fx - 2, y + lh); rail(fx + fw + 2, y + lh, x + w - 2 * T, y + lh)
        for (const [px, py] of [[fx - 2, y + h - 12], [fx + fw + 2, y + h - 12], [fx - 2, fy], [fx + fw + 2, fy]]) { // newel posts topped with lamps
          box('#3a2a1a', px - 6, py - 6, 12, 12); disc('#fff1c0', px, py - 10, 6); c.fillStyle = '#ffd27a33'; c.beginPath(); c.arc(px, py - 10, 16, 0, 7); c.fill()
        }
        break
      }
      case 'archwindow': { // the tall arched window over the stair, mullions and leaded lights
        box('#4a3a2a', x + 4, y - 18, w - 8, h + 14)
        c.fillStyle = '#9ab8d8'; c.beginPath(); c.moveTo(x + 14, y + h - 6); c.lineTo(x + 14, y - 4); c.arc(cx, y - 4, w / 2 - 14, Math.PI, 0); c.lineTo(x + w - 14, y + h - 6); c.fill()
        c.fillStyle = '#c8dcf0'; c.fillRect(x + 18, y - 6, 10, h)
        c.fillStyle = '#4a3a2a'; for (let i = 1; i < 4; i++) c.fillRect(x + 14 + i * (w - 28) / 4 - 2, y - 14, 4, h + 8); c.fillRect(x + 14, y + h / 2 - 8, w - 28, 3)
        break
      }
      case 'forecast': // a slate board on the wall, chalked with tomorrow's weather
        box('#3a2414', x + 2, y + 6, w - 4, h - 10); box('#2a3a30', x + 6, y + 10, w - 12, h - 18)
        c.fillStyle = '#e8e0cc'; c.font = '700 9px "HM Digits", Silkscreen, monospace'; c.fillText('FORECAST', x + 12, y + 22); c.fillRect(x + 12, y + 28, w - 30, 2); c.fillRect(x + 12, y + 34, w - 44, 2); break
      case 'lakemark': // a painted gauge: the lake creeps up it day by day
        box('#d8d0bc', cx - 6, y + 2, 12, h - 4); for (let i = 0; i < 4; i++) box(['#5aa06a', '#c9a35a', '#c8703a', '#a3192e'][i], cx - 6, y + 4 + i * 10, 12, 8); break
      case 'throne': box('#8a1e2e', x + 30, y + 10, w - 60, h - 10); box('#c9a35a', x + 26, y + 8, w - 52, 5); box('#c9a35a', cx - 3, y + 2, 6, 8); break
      case 'tree':
        c.fillStyle = '#00000066'; c.beginPath(); c.ellipse(cx + 4, cy + 14, 22, 9, 0, 0, 7); c.fill()
        box('#4a3020', cx - 4, cy, 8, 18); disc('#1f4a28', cx, cy - 6, 22); disc('#2e6a38', cx - 6, cy - 12, 13)
        break
      case 'rosebush': disc('#1f4a28', cx, cy, 19); disc('#2e6a38', cx - 5, cy - 5, 10); for (let i = 0; i < 6; i++) box('#ff5d6c', cx - 12 + (i * 9) % 24, cy - 10 + (i * 7) % 20, 4, 4); break
      case 'roses': case 'frozenrose':
        for (let i = 0; i < o.w * 5; i++) { box('#2e6a38', x + 6 + i * 9, y + 24, 2, 10); box('#ff5d6c', x + 4 + i * 9, y + 18, 6, 6) }
        if (o.kind === 'frozenrose') { c.fillStyle = '#c9ffff55'; c.fillRect(x + 2, y + 12, w - 4, h - 20) }
        break
      case 'path': for (let i = 0; i < o.w * o.h * 3; i++) box('#5a5a5a', x + 4 + (i * 31) % (w - 16), y + 4 + (i * 19) % (h - 14), 14, 10); break
      case 'bench': shadow(); box('#6a5a4a', x + 4, y + 14, w - 8, 14); box('#4a3a2a', x + 8, y + 28, 6, 10); box('#4a3a2a', x + w - 14, y + 28, 6, 10); break
      case 'chair': shadow(); box('#5a3a20', x + 12, y + 6, 24, 8); box('#6e4828', x + 12, y + 14, 24, 16); box('#3a2414', x + 14, y + 30, 4, 10); box('#3a2414', x + 30, y + 30, 4, 10); break
      case 'cabinet': shadow(); box('#4a2e18', x + 6, y + 2, w - 12, h - 8); for (let i = 0; i < 3; i++) disc('#e8e0cc', cx, y + 10 + i * 11, 4); break
      case 'vase': shadow(); disc('#e8eef8', cx, cy + 4, 12); box('#e8eef8', cx - 5, cy - 14, 10, 10); box('#2a5a9a', cx - 10, cy + 2, 20, 3); box('#2e6a38', cx - 2, cy - 22, 4, 10); box('#ff5d6c', cx - 5, cy - 26, 10, 6); break
      case 'bed': { // a four-poster seen from above: carved headboard, pillow, turned-down sheet, quilt, footboard
        const q = ['#7a2a3a', '#2a3a7a', '#2e6a3a', '#6a5a2a'][(o.x + o.y) % 4], flip = this.headDown(o)
        if (flip) { c.save(); c.translate(0, 2 * y + h); c.scale(1, -1) } // mirror it so the headboard meets the wall
        shadow(); box('#2a1a0e', x + 3, y + 6, w - 6, h - 10) // frame
        box('#d8ccb0', x + 6, y + 16, w - 12, h - 30) // mattress
        box('#f4ecda', x + 9, y + 19, w - 18, 12); box('#d6caae', x + 9, y + 28, w - 18, 3); box('#ffffff', x + 11, y + 21, 6, 2) // pillow
        box(q, x + 6, y + 34, w - 12, h - 50); box('#00000033', x + w - 10, y + 34, 4, h - 50) // quilt and its shaded edge
        for (let i = 0; i < 3; i++) for (let k = 0; k < Math.floor((h - 58) / 12); k++) if ((i + k) % 2) box('#ffffff1f', x + 8 + i * 11, y + 42 + k * 12, 9, 9)
        box('#efe6d2', x + 6, y + 34, w - 12, 6); box('#cfc4aa', x + 6, y + 39, w - 12, 1) // turned-down sheet
        box('#6e4828', x + 2, y + 2, w - 4, 14); box('#8a5a30', x + 6, y + 5, w - 12, 3); box('#4a2e18', x + 2, y + 13, w - 4, 3) // headboard
        box('#5a3a20', x + 2, y + h - 16, w - 4, 10); box('#7a4e2a', x + 4, y + h - 15, w - 8, 3) // footboard
        for (const px of [x + 1, x + w - 7]) { box('#4a2e18', px, y, 6, 18); box('#4a2e18', px, y + h - 18, 6, 14) } // posts
        disc('#c9a35a', x + 4, y + 1, 3); disc('#c9a35a', x + w - 4, y + 1, 3); if (flip) c.restore(); break }
      case 'partition': box('#3a3038', x, y, w, h); box('#4a3e48', x, y, w, 8); box('#2a2228', x, y + h - 6, w, 6); for (let i = 1; i < o.h * 2; i++) box('#2e262c', x, y + i * 24, w, 2); break
      case 'wardrobe': shadow(); box('#4a2e18', x + 4, y + 2, w - 8, h - 6); box('#5a3a20', x + 6, y + 4, w / 2 - 7, h - 12); box('#5a3a20', cx + 1, y + 4, w / 2 - 7, h - 12); disc('#c9a35a', cx - 3, cy, 2); disc('#c9a35a', cx + 3, cy, 2); break
      case 'cdoor': box('#00000033', x, y, w, 6); box('#6e4828', x + 2, y, 4, h); box('#6e4828', x + w - 6, y, 4, h); box('#5a3a20', x, y, w, 4); break
      case 'crug': box('#4a2a3a', x + 8, y + 10, w - 16, h - 20); box('#6a3a4a', x + 12, y + 14, w - 24, h - 28); break
      case 'screen': shadow(); for (let i = 0; i < 3; i++) { box(i % 2 ? '#5a3a20' : '#6e4828', x + 6 + i * 12, y + 6 + (i % 2) * 4, 12, h - 16); box('#c9a35a55', x + 8 + i * 12, y + 14, 8, h - 40) } break
      case 'curtain': box('#5a1a24', x + 2, y + 6, w - 4, h - 4); for (let i = 0; i < 4; i++) box('#3a0e16', x + 6 + i * 10, y + 8, 3, h - 8); box('#c9a35a', x, y + 4, w, 4); break
      case 'gate': for (let i = 0; i < o.w * 4; i++) box('#2a2a30', x + 4 + i * 12, y, 5, h - 6); box('#3a3a40', x, y + 14, w, 5); box('#3a3a40', x, y + 32, w, 5); break
      case 'confessional': shadow(); box('#3a2414', x + 2, y + 2, w - 4, h - 6); box('#5a3a20', x + 6, y + 6, w - 12, 30); for (let i = 0; i < 4; i++) for (let k = 0; k < 4; k++) box('#1a1008', x + 10 + i * 8, y + 46 + k * 8, 4, 4); box('#6a1a2a', x + 8, y + 40, w - 16, 4); break
      case 'chute': box('#1a1410', x + 6, y + 6, w - 12, h - 12); box('#000', x + 12, y + 12, w - 24, h - 24); box('#6a6470', x + 6, y + 6, w - 12, 4); box('#c9a35a', cx - 3, y + 2, 6, 6); break
      case 'ladder': box('#6e4828', x + 10, y, 5, h); box('#6e4828', x + w - 15, y, 5, h); for (let i = 0; i < 5; i++) box('#8a5a32', x + 10, y + 4 + i * 9, w - 20, 3); break
      case 'tank': shadow(); disc('#4a3420', cx, cy, w / 2 - 6); disc('#2a4a5a', cx, cy, w / 2 - 14); c.strokeStyle = '#2a1c10'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, w / 2 - 6, 0, 7); c.stroke(); break
      case 'chimney2': shadow(); box('#5a3a30', x + 8, y + 4, w - 16, h - 10); box('#6a4a3a', x + 6, y + 2, w - 12, 8); box('#111', x + 14, y + 4, w - 28, 4); this.flames.push({ x: cx, y: y + 2, s: 0.01 }); break
      case 'cagetop': // the lift's iron gate and winding wheel, seen from above
        box('#1a1c20', x, y + 8, w, h - 10)
        for (let i = 0; i < o.w * 6; i++) box('#4a5058', x + 4 + i * 8, y + 10, 3, h - 14)
        box('#6a7078', x, y + 8, w, 4); box('#6a7078', x, y + h - 6, w, 4)
        disc('#3a3e44', cx, y + 12, 12); disc('#8a9098', cx, y + 12, 5); box('#c9a35a', cx - 1, y - 30, 3, 34) // the cable
        break
      case 'chandelier':
        c.strokeStyle = '#c9a35a88'; c.lineWidth = 3; c.beginPath(); c.arc(cx, cy, 34, 0, 7); c.stroke()
        for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; this.flames.push({ x: cx + Math.cos(a) * 34, y: cy + Math.sin(a) * 34, s: 0.6 }) }
        break
      case 'lift':
        box('#1a1f1a', x + 4, y + 4, w - 8, h - 8)
        for (let i = 0; i < 5; i++) box('#5a6a5a', x + 8 + i * 8, y + 4, 2, h - 8)
        box(MINT, x + 6, y + 2, w - 12, 4)
        break
      case 'stairsup': case 'stairsdown':
        for (let i = 0; i < 5; i++) box(i % 2 ? '#4a5446' : '#3a4436', x + 2, y + 2 + i * 9, w - 4, 9)
        box('#00000044', x + 2, y + (o.kind === 'stairsdown' ? 30 : 2), w - 4, 14)
        c.fillStyle = MINT; c.beginPath()
        if (o.kind === 'stairsup') { c.moveTo(cx, y + 10); c.lineTo(cx - 9, y + 22); c.lineTo(cx + 9, y + 22) } else { c.moveTo(cx, y + 38); c.lineTo(cx - 9, y + 26); c.lineTo(cx + 9, y + 26) }
        c.fill()
        break
      case 'harp': shadow(); c.strokeStyle = '#c9a35a'; c.lineWidth = 4; c.beginPath(); c.moveTo(x + 12, y + 40); c.lineTo(x + 12, y + 4); c.quadraticCurveTo(x + 40, y + 8, x + 36, y + 40); c.closePath(); c.stroke(); c.lineWidth = 1; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(x + 16 + i * 5, y + 10 + i * 2); c.lineTo(x + 16 + i * 5, y + 38); c.stroke() } break
      case 'skull': box('#d8d0bc', cx - 8, y + 24, 16, 13); box('#1a1214', cx - 5, y + 28, 3, 3); box('#1a1214', cx + 2, y + 28, 3, 3); break
      case 'fireplace':
        box('#5a5a60', x, y, w, h); box('#140f0c', x + 18, y + 10, w - 36, h - 10)
        for (let i = 0; i < 3; i++) this.flames.push({ x: x + 40 + i * 30, y: y + 40, s: 1.4 })
        break
      case 'tub': shadow(); c.fillStyle = '#e8eef0'; c.beginPath(); c.ellipse(cx, cy, w / 2 - 6, h / 2 - 8, 0, 0, 7); c.fill(); c.fillStyle = '#5aa0c8'; c.beginPath(); c.ellipse(cx, cy, w / 2 - 16, h / 2 - 18, 0, 0, 7); c.fill(); box('#c9a35a', x + 10, cy - 4, 6, 8); break
      case 'plant': shadow(); box('#8a5a32', cx - 10, cy + 2, 20, 16); disc('#2e6a38', cx, cy - 6, 14); disc('#3a8a48', cx - 6, cy - 10, 8); break
      case 'towels': for (let i = 0; i < 4; i++) box(['#e8e0cc', MINT_D, '#c97a7a', '#e8e0cc'][i], x + 6 + i * 20, y + 10, 16, 28); break
      case 'tiles': for (let i = 0; i < o.w; i++) for (let k = 0; k < o.h; k++) if ((i + k) % 2) box('#ffffff0d', x + i * T, y + k * T, T, T); break
      case 'sheets': for (let i = 0; i < 6; i++) box(i % 2 ? '#e8e0cc' : '#d8d0bc', x + 8 + (i % 3) * 44, y + 8 + Math.floor(i / 3) * 40, 36, 30); break
      case 'winerack': box('#3a2414', x + 4, y, w - 8, h); for (let i = 0; i < o.h * 4; i++) { disc('#5a1a2a', x + 16, y + 8 + i * 12, 5); disc('#2a5a2a', x + 32, y + 8 + i * 12, 5) } break
      case 'ice': shadow(); box('#a8e0f0', x + 6, y + 8, w - 12, h - 14); box('#d8f8ff', x + 8, y + 10, 10, 6); box('#7ac0d8', x + 6, y + h - 14, w - 12, 4); break
      case 'frost': c.fillStyle = '#e8ffff33'; for (let i = 0; i < 40; i++) c.fillRect(x + (i * 37) % w, y + (i * 23) % h, 3, 3); break
      case 'pipes': box('#5a5a60', x, y + 16, w, 8); box('#5a5a60', x + 20, y, 8, h); box('#7a7a80', x, y + 16, w, 2); break
      case 'rats': for (let i = 0; i < 3; i++) { box('#4a4a50', x + 6 + i * 12, y + 26 + (i % 2) * 6, 9, 5); box('#ff8a9a', x + 14 + i * 12, y + 27 + (i % 2) * 6, 2, 2) } break
      case 'rope': box('#a8844a', cx - 2, y, 4, h - 4); box('#c9a35a', cx - 4, y + h - 10, 8, 8); break
      case 'feathers': for (let i = 0; i < o.w * o.h * 4; i++) box('#111', x + 6 + (i * 29) % (w - 12), y + 6 + (i * 17) % (h - 12), 8, 2); break
      case 'raven': box('#111', cx - 10, cy - 4, 18, 10); box('#111', cx + 6, cy - 10, 8, 8); box('#f5d76f', cx + 14, cy - 7, 5, 2); box('#ff5d6c', cx + 9, cy - 8, 2, 2); box('#222', cx - 16, cy - 2, 8, 4); break
      case 'gears': for (let i = 0; i < 2; i++) { const gx = x + 24 + i * 44, gy = y + 26 + i * 40; disc('#8a6a3a', gx, gy, 18); disc('#5a4a2a', gx, gy, 8); for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; box('#8a6a3a', gx + Math.cos(a) * 20 - 3, gy + Math.sin(a) * 20 - 3, 6, 6) } } break
      case 'pendulum': break // drawn live
      case 'crenel': for (let i = 0; i < o.w; i++) { box('#4a4c50', x + i * T, y + 14, T, 20); if (i % 2) box('#5a5c60', x + i * T + 6, y + 4, T - 12, 14) } break
      case 'brazier': shadow(); box('#3a3a40', cx - 14, y + 18, 28, 8); box('#2a2a30', cx - 4, y + 26, 8, 16); this.flames.push({ x: cx - 6, y: y + 18, s: 1 }, { x: cx + 6, y: y + 18, s: 1.1 }); break
      case 'web': {
        const right = o.x > r.x + r.w / 2, ox = right ? x + w : x
        c.strokeStyle = '#d8d8d855'; c.lineWidth = 1
        for (let i = 1; i < 5; i++) { c.beginPath(); c.arc(ox, y + T, i * 9, right ? Math.PI : -Math.PI / 2, right ? Math.PI * 1.5 : 0); c.stroke() }
        break
      }
      case 'books': for (let i = 0; i < 5; i++) box(BOOKS[i], x + 10 + (i % 2) * 4, y + 34 - i * 7, 26, 6); break
      case 'gold': for (let i = 0; i < 12; i++) disc(i % 3 ? '#d6a83a' : '#f1d36a', x + 10 + (i * 13) % 28, y + 14 + (i * 7) % 22, 6); break
      case 'scales': box('#c9a35a', cx - 2, y + 8, 4, 30); box('#c9a35a', cx - 16, y + 10, 32, 3); box('#c9a35a', cx - 18, y + 20, 10, 3); box('#c9a35a', cx + 8, y + 20, 10, 3); box('#5a3a20', cx - 10, y + 38, 20, 5); break
      case 'pillar': c.fillStyle = '#00000055'; c.beginPath(); c.ellipse(cx + 3, cy + 10, 20, 8, 0, 0, 7); c.fill(); disc('#7a7670', cx, cy, 18); disc('#9a968e', cx - 4, cy - 4, 10); break
      case 'sacks': c.fillStyle = '#b8a07a'; for (const [a, b] of [[14, 18], [30, 26], [20, 34]]) { c.beginPath(); c.arc(x + a, y + b, 11, 0, 7); c.fill() } break
      case 'worktable': shadow(); box('#5b3a20', x + 4, y + 4, w - 8, h - 10); box('#6e4828', x + 4, y + 4, w - 8, 6); box('#d8a85a', x + 20, y + 22, 26, 14); box('#c0c8d0', x + 70, y + 30, 22, 3); box('#8a1e2e', x + 120, y + 20, 18, 18); break
      case 'cauldron': shadow(); disc('#1a1a1a', cx, cy + 2, 18); c.fillStyle = '#3a8a3a'; c.beginPath(); c.ellipse(cx, cy - 2, 13, 6, 0, 0, 7); c.fill(); break
      case 'coffin':
        shadow(); c.fillStyle = '#4a2e18'; c.beginPath()
        c.moveTo(cx - 10, y + 4); c.lineTo(cx + 10, y + 4); c.lineTo(cx + 16, y + 22); c.lineTo(cx + 10, y + h - 4); c.lineTo(cx - 10, y + h - 4); c.lineTo(cx - 16, y + 22); c.fill()
        box('#8a6a3a', cx - 2, y + 16, 4, 30); box('#8a6a3a', cx - 8, y + 24, 16, 4)
        break
      // ---- set dressing: wall pieces (drawn on the wall face, y+14..y+44)
      case 'swords': c.save(); c.translate(cx, y + 30); for (const a of [0.7, -0.7]) { c.save(); c.rotate(a); box('#c8d0da', -2, -16, 4, 26); box('#c9a35a', -6, 8, 12, 3); box('#5a3a20', -2, 11, 4, 6); c.restore() } c.restore(); break
      case 'shield': box('#09091a', cx - 12, y + 15, 24, 26); box('#7a1e2e', cx - 10, y + 17, 20, 18); box(MINT, cx - 2, y + 17, 4, 18); box(MINT, cx - 10, y + 24, 20, 4); c.fillStyle = '#7a1e2e'; c.beginPath(); c.moveTo(cx - 10, y + 35); c.lineTo(cx + 10, y + 35); c.lineTo(cx, y + 43); c.fill(); break
      case 'antlers': box('#5a3a20', cx - 8, y + 26, 16, 12); box('#e8dcc0', cx - 4, y + 30, 8, 8); for (const sx of [-1, 1]) { box('#d8c9a8', cx + sx * 6 - 1, y + 16, 3, 12); box('#d8c9a8', cx + sx * 12 - 1, y + 14, 3, 8); box('#d8c9a8', cx + sx * 6, y + 18, sx * 8, 3) } break
      case 'mirror': box('#c9a35a', cx - 11, y + 14, 22, 30); box('#5a7a9a', cx - 8, y + 17, 16, 24); box('#c8e0ff55', cx - 6, y + 19, 4, 12); break
      case 'map': box('#3a2414', x + 6, y + 14, w - 12, 28); box('#d8c9a0', x + 9, y + 17, w - 18, 22); box('#5a8a6a', x + 14, y + 20, 18, 8); box('#5a8a6a', x + w - 30, y + 26, 14, 10); box('#2a5a8a', x + 34, y + 24, 12, 12); box('#a3192e', x + w / 2, y + 28, 3, 3); break
      case 'pots': for (let i = 0; i < o.w * 2; i++) { box('#2a1c12', x + 10 + i * 22, y + 14, 2, 8); disc(i % 2 ? '#b8703a' : '#8a5a3a', x + 11 + i * 22, y + 30, 8); box('#2a1c12', x + 3 + i * 22, y + 28, 16, 2) } break
      case 'knives': box('#5a3a20', x + 6, y + 18, 36, 4); for (let i = 0; i < 4; i++) { box('#c8d0da', x + 10 + i * 8, y + 22, 3, 14 - (i % 2) * 4); box('#3a2414', x + 10 + i * 8, y + 14, 3, 5) } break
      case 'plates': box('#3a2414', x + 4, y + 36, w - 8, 4); for (let i = 0; i < o.w * 2; i++) { disc('#e8eef8', x + 14 + i * 22, y + 26, 9); c.strokeStyle = '#2a5a9a'; c.lineWidth = 2; c.beginPath(); c.arc(x + 14 + i * 22, y + 26, 6, 0, 7); c.stroke() } break
      case 'violin': c.fillStyle = '#8a4a1a'; c.beginPath(); c.ellipse(cx, y + 34, 7, 8, 0, 0, 7); c.ellipse(cx, y + 24, 5, 6, 0, 0, 7); c.fill(); box('#1a1208', cx - 1, y + 12, 2, 28); box('#3a2414', cx - 2, y + 12, 4, 4); break
      case 'shelf2': box('#3a2414', x + 4, y + 36, w - 8, 4); for (let i = 0; i < o.w * 3; i++) box(['#e8e0cc', '#c9b8d8', '#d8c9a8'][i % 3], x + 8 + i * 14, y + 24 + (i % 2) * 2, 12, 12 - (i % 2) * 2); break
      case 'target': disc('#e8dcc0', cx, y + 28, 13); disc('#a3192e', cx, y + 28, 9); disc('#e8dcc0', cx, y + 28, 5); disc('#a3192e', cx, y + 28, 2); box('#5a3a20', cx + 6, y + 20, 10, 2); break
      case 'shackles': for (const sx of [-10, 8]) { box('#5a5a60', cx + sx, y + 16, 3, 12); c.strokeStyle = '#7a7480'; c.lineWidth = 2; c.beginPath(); c.arc(cx + sx + 1, y + 32, 5, 0, 7); c.stroke() } break
      case 'tally': c.fillStyle = '#d8d0bc88'; for (let g = 0; g < 3; g++) { for (let i = 0; i < 4; i++) c.fillRect(x + 6 + g * 14 + i * 3, y + 18, 1, 12); c.fillRect(x + 4 + g * 14, y + 24, 14, 1) } break
      case 'runes': if (o.y === r.y) { c.fillStyle = '#8fd0ff55'; for (let i = 0; i < 5; i++) c.fillRect(x + 6 + i * 8, y + 22 + (i % 2) * 6, 4, 8) } else { c.strokeStyle = '#e8e0cc66'; c.lineWidth = 2; c.beginPath(); c.ellipse(cx, cy, w / 2 - 10, h / 2 - 8, 0, 0, 7); c.stroke(); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28; c.fillStyle = '#e8e0cc88'; c.fillRect(cx + Math.cos(a) * (w / 2 - 10) - 2, cy + Math.sin(a) * (h / 2 - 8) - 2, 4, 4) } } break
      case 'icicles': for (let i = 0; i < o.w * 3; i++) { const l = 6 + (hash(o.x + i, o.y) % 14); c.fillStyle = '#c9f0ff'; c.beginPath(); c.moveTo(x + i * 16 + 2, y + T - 4); c.lineTo(x + i * 16 + 10, y + T - 4); c.lineTo(x + i * 16 + 6, y + T - 4 + l); c.fill() } break
      case 'hooks': box('#3a3a40', x + 4, y + 14, w - 8, 3); for (let i = 0; i < o.w * 2; i++) { box('#8a929c', x + 12 + i * 22, y + 17, 2, 8); box(i % 2 ? '#b85a5a' : '#c87a6a', x + 8 + i * 22, y + 25, 10, 14) } break
      case 'skulls': box('#1a1214', x + 4, y + 16, w - 8, 26); for (let i = 0; i < 3; i++) for (let k = 0; k < 2; k++) { box('#d8d0bc', x + 7 + i * 12, y + 18 + k * 12, 10, 9); box('#1a1214', x + 9 + i * 12, y + 21 + k * 12, 2, 2); box('#1a1214', x + 13 + i * 12, y + 21 + k * 12, 2, 2) } break
      case 'lanternhook': box('#3a3a40', cx - 1, y + 14, 2, 10); box('#2a2a30', cx - 6, y + 24, 12, 14); box('#ffd27a', cx - 4, y + 26, 8, 9); this.flames.push({ x: cx, y: y + 34, s: 0.4 }); break
      case 'starchart': box('#3a2414', x + 4, y + 14, w - 8, 28); box('#0c1430', x + 7, y + 17, w - 14, 22); c.fillStyle = '#e8eeff'; for (let i = 0; i < 14; i++) c.fillRect(x + 10 + (i * 29) % (w - 20), y + 19 + (i * 13) % 18, 2, 2); c.strokeStyle = '#c9a35a88'; c.lineWidth = 1; c.beginPath(); c.moveTo(x + 14, y + 22); c.lineTo(x + 40, y + 30); c.lineTo(x + 70, y + 24); c.stroke(); break
      case 'ivy': for (let i = 0; i < o.w * 4; i++) { const l = 8 + hash(o.x + i, 7) % 22; box(i % 2 ? '#2e5a2e' : '#3e6a34', x + i * 12 + 2, y + 16, 2, l); box('#4a8a3a', x + i * 12, y + 14 + l, 6, 5) } break
      // ---- set dressing: floor pieces
      case 'grandclock': shadow(); box('#3a2414', x + 10, y - 20, w - 20, h + 14); box('#5a3a20', x + 13, y - 17, w - 26, 18); disc('#e8e0cc', cx, y - 8, 8); box('#2a1a10', cx - 1, y - 14, 2, 6); box('#1a1008', x + 15, y + 4, w - 30, 22); break
      case 'logs': for (let i = 0; i < 4; i++) { const lx = x + 8 + (i % 2) * 14 + (i > 1 ? 6 : 0), ly = y + 30 - (i > 1 ? 9 : 0); box('#6b4a2a', lx, ly, 20, 9); disc('#c9a35a', lx + 2, ly + 4, 3) } break
      case 'dogbed': c.fillStyle = '#5a3a2a'; c.beginPath(); c.ellipse(cx, cy + 4, w / 2 - 10, 16, 0, 0, 7); c.fill(); c.fillStyle = '#8a5a4a'; c.beginPath(); c.ellipse(cx, cy + 4, w / 2 - 18, 10, 0, 0, 7); c.fill(); break
      case 'goblet': box('#c9a35a', cx - 4, cy - 6, 8, 7); box('#c9a35a', cx - 1, cy + 1, 2, 5); box('#c9a35a', cx - 4, cy + 6, 8, 2); box('#7a1e2e', cx - 3, cy - 5, 6, 2); break
      case 'candlestub': for (const [fx, fy, hh] of [[-6, 4, 8], [4, 0, 12], [8, 8, 5]]) { c.fillStyle = '#e8dcc0'; c.fillRect(cx + fx - 2, cy + fy, 4, hh); c.fillStyle = '#e8dcc066'; c.fillRect(cx + fx - 4, cy + fy + hh, 8, 2); this.flames.push({ x: cx + fx, y: cy + fy, s: 0.35 }) } break
      case 'petals': for (let i = 0; i < 9; i++) box(i % 3 ? '#ff5d6c' : '#c0283a', x + 6 + (i * 17) % 34, y + 8 + (i * 11) % 30, 3, 2); break
      case 'ropepost': shadow(); box('#c9a35a', cx - 2, y + 10, 4, 28); disc('#e0b860', cx, y + 10, 4); box('#7a1e2e', cx + 2, y + 16, 22, 3); break
      case 'ladder2': box('#6e4828', x + 10, y, 4, h); box('#6e4828', x + w - 14, y, 4, h); for (let i = 0; i < o.h * 4; i++) box('#8a5a32', x + 10, y + 6 + i * 12, w - 20, 3); break
      case 'booksstack': for (let i = 0; i < 5; i++) box(BOOKS[(i + o.x) % 5], cx - 12 + (i % 2) * 3, cy + 10 - i * 6, 22 - (i % 3) * 2, 6); break
      case 'scrolls': for (let i = 0; i < 3; i++) { box('#e8dcc0', x + 8 + i * 4, y + 14 + i * 8, 28, 7); disc('#c9b890', x + 8 + i * 4, y + 17 + i * 8, 4); disc('#c9b890', x + 36 + i * 4, y + 17 + i * 8, 4) } box('#a3192e', x + 22, y + 22, 3, 8); break
      case 'inkspill': c.fillStyle = '#1a1030cc'; c.beginPath(); c.ellipse(cx, cy, 14, 6, 0.3, 0, 7); c.fill(); box('#2a2a30', cx + 10, cy - 8, 6, 8); box('#e8dcc0', cx - 14, cy + 4, 4, 2); break
      case 'mosaic': {
        c.fillStyle = '#2a2430'; c.beginPath(); c.ellipse(cx, cy, w / 2 - 6, h / 2 - 6, 0, 0, 7); c.fill()
        for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28, rr = i % 2 ? w / 2 - 24 : w / 2 - 14; c.fillStyle = i % 4 === 0 ? MINT : i % 2 ? '#5a4a6a' : '#7a2a3a'; c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a - 0.12) * rr * 0.3, cy + Math.sin(a - 0.12) * rr * 0.3 * h / w); c.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * h / w); c.lineTo(cx + Math.cos(a + 0.12) * rr * 0.3, cy + Math.sin(a + 0.12) * rr * 0.3 * h / w); c.fill() }
        c.strokeStyle = '#c9a35a88'; c.lineWidth = 3; c.beginPath(); c.ellipse(cx, cy, w / 2 - 10, h / 2 - 10, 0, 0, 7); c.stroke(); disc('#e8dcc0', cx, cy, 8)
        break
      }
      case 'oven': shadow(); box('#5a3a30', x + 2, y + 2, w - 4, h - 8); box('#6a4a3a', x + 2, y + 2, w - 4, 6); c.fillStyle = '#140f0c'; c.beginPath(); c.arc(cx, y + 30, 16, Math.PI, 0); c.fill(); c.fillRect(cx - 16, y + 30, 32, 8); this.flames.push({ x: cx - 6, y: y + 36, s: 0.9 }, { x: cx + 6, y: y + 36, s: 0.8 }); break
      case 'bread': disc('#c9884a', cx - 4, cy, 9); disc('#d8a060', cx + 8, cy + 4, 6); box('#e8c890', cx - 8, cy - 3, 8, 2); break
      case 'onions': for (let i = 0; i < 5; i++) disc(i % 2 ? '#c89a6a' : '#a86a4a', x + 12 + (i * 9) % 26, y + 18 + (i * 7) % 16, 5); break
      case 'flourspill': c.fillStyle = '#e8e0d0aa'; c.beginPath(); c.ellipse(cx, cy, 16, 7, 0, 0, 7); c.fill(); box('#e8e0d0', cx + 8, cy - 10, 10, 12); break
      case 'bucket': shadow(); box('#6b5a4a', cx - 9, cy - 4, 18, 16); box('#2a4a6a', cx - 7, cy - 4, 14, 4); c.strokeStyle = '#3a3a40'; c.lineWidth = 2; c.beginPath(); c.arc(cx, cy - 4, 9, Math.PI, 0); c.stroke(); break
      case 'sideboard': shadow(); box('#4a2e18', x + 2, y + 6, w - 4, h - 12); box('#5a3a20', x + 2, y + 6, w - 4, 6); for (let i = 0; i < o.w; i++) { box('#3a2414', x + 8 + i * T, y + 16, T - 16, 18); disc('#c9a35a', x + i * T + T / 2, y + 25, 2) } box('#e8eef8', x + 20, y - 2, 10, 10); box('#c9a35a', x + w - 30, y - 4, 6, 12); break
      case 'winespill': c.fillStyle = '#5a1a2acc'; c.beginPath(); c.ellipse(cx, cy, 15, 6, -0.2, 0, 7); c.fill(); box('#2a5a2a', cx + 6, cy - 4, 14, 5); break
      case 'coatrack': shadow(); box('#5a3a20', cx - 2, y + 2, 4, 40); box('#5a3a20', cx - 10, y + 40, 20, 4); box('#3a3a5a', cx - 14, y + 6, 10, 18); box('#6a2a2a', cx + 4, y + 8, 10, 14); break
      case 'umbrella': shadow(); box('#5a3a20', cx - 8, y + 20, 16, 22); box('#1a1a2a', cx - 5, y + 2, 3, 20); box('#2a3a2a', cx + 2, y + 6, 3, 16); box('#c9a35a', cx - 6, y, 5, 3); break
      case 'footprints': c.fillStyle = '#3a2a1a88'; for (let i = 0; i < o.h * 2 + o.w; i++) c.fillRect(x + 10 + (i % 2) * 12 + (o.w > o.h ? i * 20 : 0), y + 8 + (o.w > o.h ? 0 : i * 22), 6, 9); break
      case 'mud': c.fillStyle = '#3a2a1aaa'; c.beginPath(); c.ellipse(cx, cy, 18, 8, 0, 0, 7); c.fill(); break
      case 'font': shadow(); box('#7a7670', cx - 6, cy, 12, 18); disc('#9a968e', cx, cy - 4, 17); disc('#3a6a8a', cx, cy - 4, 12); box('#c8e0ff', cx - 6, cy - 8, 4, 2); break
      case 'pulpit': shadow(); box('#4a2e18', x + 8, y + 10, w - 16, h - 14); box('#5a3a20', x + 4, y + 6, w - 8, 8); box('#e8dcc0', cx - 8, y + 2, 16, 6); box('#a3192e', cx - 1, y + 2, 2, 10); break
      case 'butterflybush': disc('#2e5a2e', cx, cy, 16); for (let i = 0; i < 7; i++) box(i % 2 ? '#c9a0e8' : '#a070c8', cx - 12 + (i * 7) % 24, cy - 12 + (i * 9) % 22, 4, 4); break
      case 'washline': box('#5a3a20', x + 2, y, 3, h); box('#5a3a20', x + w - 5, y, 3, h); box('#c8b890', x + 4, y + 6, w - 8, 1); for (let i = 0; i < o.w * 2; i++) box(['#e8e0cc', '#c97a7a', '#8fa8d8'][i % 3], x + 10 + i * 22, y + 7, 14, 16 + (i % 2) * 6); break
      case 'shoes': box('#2a1a10', cx - 9, cy + 4, 7, 10); box('#2a1a10', cx + 2, cy + 4, 7, 10); box('#5a3a20', cx - 9, cy + 4, 7, 3); box('#5a3a20', cx + 2, cy + 4, 7, 3); break
      case 'yarn': disc('#a3192e', cx - 4, cy, 7); disc('#2a5a9a', cx + 8, cy + 4, 6); c.strokeStyle = '#a3192e'; c.lineWidth = 1; c.beginPath(); c.moveTo(cx - 4, cy + 7); c.quadraticCurveTo(cx + 14, cy + 18, cx + 20, cy + 8); c.stroke(); break
      case 'spinningwheel': shadow(); c.strokeStyle = '#6e4828'; c.lineWidth = 3; c.beginPath(); c.arc(cx + 4, cy - 4, 15, 0, 7); c.stroke(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 4; c.beginPath(); c.moveTo(cx + 4 - Math.cos(a) * 15, cy - 4 - Math.sin(a) * 15); c.lineTo(cx + 4 + Math.cos(a) * 15, cy - 4 + Math.sin(a) * 15); c.stroke() } box('#5a3a20', x + 4, y + h - 12, w - 8, 5); break
      case 'mangle': shadow(); box('#3a3a40', x + 8, y + 14, w - 16, 20); disc('#8a929c', cx - 6, y + 24, 7); disc('#8a929c', cx + 6, y + 24, 7); c.strokeStyle = '#5a5a60'; c.lineWidth = 3; c.beginPath(); c.arc(x + w - 8, y + 18, 8, 0, 7); c.stroke(); break
      case 'soapsuds': c.fillStyle = '#e8f0ff88'; for (let i = 0; i < 8; i++) { c.beginPath(); c.arc(x + 10 + (i * 13) % 28, y + 14 + (i * 9) % 22, 3 + i % 3, 0, 7); c.fill() } break
      case 'piano': shadow(); box('#1a1010', x + 4, y + 4, w - 8, h - 12); box('#2a1a1a', x + 4, y + 4, w - 8, 10); for (let i = 0; i < 24; i++) box(i % 7 === 2 || i % 7 === 6 ? '#e8e0cc' : '#f4eedc', x + 10 + i * 5, y + h - 26, 4, 14); for (let i = 0; i < 24; i++) if (i % 7 !== 2 && i % 7 !== 6) box('#111', x + 13 + i * 5, y + h - 26, 3, 8); break
      case 'sheetmusic': for (let i = 0; i < 3; i++) { box('#e8dcc0', x + 6 + i * 26, y + 10 + (i % 2) * 8, 22, 26); for (let l = 0; l < 4; l++) box('#5a4a3a', x + 8 + i * 26, y + 15 + (i % 2) * 8 + l * 5, 18, 1); box('#1a1208', x + 12 + i * 26, y + 18 + (i % 2) * 8, 3, 3) } break
      case 'lute': c.fillStyle = '#a8703a'; c.beginPath(); c.ellipse(cx, cy + 6, 11, 13, 0, 0, 7); c.fill(); box('#5a3a20', cx - 2, cy - 20, 4, 16); disc('#2a1a10', cx, cy + 4, 4); break
      case 'urn': shadow(); c.fillStyle = '#6a6a70'; c.beginPath(); c.ellipse(cx, cy + 4, 13, 15, 0, 0, 7); c.fill(); box('#7a7a80', cx - 9, cy - 16, 18, 6); box('#5a5a60', cx - 7, cy + 16, 14, 5); box('#9a9aa0', cx - 8, cy - 4, 3, 10); break
      case 'lilies': for (let i = 0; i < 4; i++) { c.fillStyle = '#2e6a38'; c.beginPath(); c.arc(x + 12 + i * 8, y + 20 + (i % 2) * 10, 6, 0.4, 6); c.fill(); box('#f4c8d8', x + 10 + i * 8, y + 18 + (i % 2) * 10, 4, 3) } break
      case 'weaponrack': shadow(); box('#4a2e18', x + 6, y + 4, w - 12, 8); box('#4a2e18', x + 6, y + h - 12, w - 12, 6); for (let i = 0; i < 4; i++) { box('#8a929c', x + 10 + i * 8, y - 8, 3, h); box('#c9a35a', x + 9 + i * 8, y + h / 2, 5, 3) } break
      case 'grindstone': shadow(); box('#5a3a20', x + 8, y + 26, w - 16, 14); disc('#8a8478', cx, cy - 2, 15); disc('#6a6460', cx, cy - 2, 5); box('#ff9a3a', cx + 14, cy - 10, 3, 2); break
      case 'chest': shadow(); box('#5a3a20', x + 4, y + 12, w - 8, h - 18); box('#6e4828', x + 4, y + 8, w - 8, 10); box('#c9a35a', x + 4, y + 18, w - 8, 3); box('#c9a35a', cx - 4, y + 18, 8, 9); box('#1a1208', cx - 1, y + 22, 2, 3); break
      case 'coins': for (let i = 0; i < 6; i++) { disc(i % 2 ? '#d6a83a' : '#f1d36a', x + 12 + (i * 11) % 26, y + 16 + (i * 7) % 18, 4) } break
      case 'straw': for (let i = 0; i < o.w * 14; i++) box(i % 2 ? '#a8884a' : '#c9a84a', x + (i * 37) % (w - 8), y + 10 + (i * 23) % (h - 16), 7, 1); break
      case 'snowpile': c.fillStyle = '#e8f8ff'; for (let i = 0; i < 4; i++) { c.beginPath(); c.ellipse(x + 20 + i * 18, y + 30 - (i % 2) * 4, 16, 9, 0, 0, 7); c.fill() } break
      case 'mushrooms': for (let i = 0; i < 4; i++) { const mx = x + 10 + i * 8, my = y + 30 - (i % 2) * 8; box('#d8d0bc', mx, my, 2, 6); c.fillStyle = i % 2 ? '#8fdc8c' : '#6fb8a0'; c.beginPath(); c.arc(mx + 1, my, 4, Math.PI, 0); c.fill() } break
      case 'bottles': for (let i = 0; i < 4; i++) { box(i % 2 ? '#2a5a2a' : '#5a1a2a', x + 8 + i * 9, y + 18, 6, 16); box('#3a3a20', x + 9 + i * 9, y + 13, 4, 6) } break
      case 'blackwax': c.fillStyle = '#0a0810'; for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(x + 10 + (i * 13) % 30, y + 14 + (i * 9) % 24, 4 + i % 3, 2 + i % 2, 0, 0, 7); c.fill() } break
      case 'cogs': for (let i = 0; i < 3; i++) { disc('#8a6a3a', x + 14 + i * 10, y + 24 + (i % 2) * 8, 5); disc('#3a2a1a', x + 14 + i * 10, y + 24 + (i % 2) * 8, 2) } break
      case 'oilcan': box('#3a5a6a', cx - 7, cy - 2, 14, 12); box('#3a5a6a', cx + 5, cy - 10, 3, 10); box('#c9a35a', cx - 7, cy - 2, 14, 2); c.fillStyle = '#1a1a1a88'; c.beginPath(); c.ellipse(cx - 8, cy + 12, 8, 3, 0, 0, 7); c.fill(); break
      case 'nest': c.fillStyle = '#6a4a2a'; c.beginPath(); c.ellipse(cx, cy + 4, 15, 8, 0, 0, 7); c.fill(); c.fillStyle = '#3a2a1a'; c.beginPath(); c.ellipse(cx, cy + 2, 10, 5, 0, 0, 7); c.fill(); for (let i = 0; i < 3; i++) disc('#c8d8e0', cx - 5 + i * 5, cy + 2, 3); break
      // ---- curios (set pieces from the mood board)
      case 'reader': // a knight in green plate on a stool, reading by moonlight
        shadow(); box('#4a2e18', cx - 10, y + 30, 20, 6); box('#3a2414', cx - 8, y + 36, 3, 8); box('#3a2414', cx + 5, y + 36, 3, 8)
        box('#8a1e2e', cx - 15, y - 6, 30, 40); box('#5a1220', cx + 8, y - 4, 7, 38)
        box('#3a5a3a', cx - 10, y - 8, 20, 26); box('#5a7a4a', cx - 8, y - 6, 6, 18); box('#2a3a2a', cx - 10, y + 18, 9, 14); box('#2a3a2a', cx + 1, y + 18, 9, 14)
        box('#4a6a4a', cx - 8, y - 24, 16, 16); box('#111', cx - 4, y - 17, 10, 2); box('#6a8a5a', cx - 8, y - 24, 16, 3)
        box('#e8dcc0', cx - 13, y + 8, 12, 9); box('#f4eedc', cx + 1, y + 8, 12, 9); box('#8a6a3a', cx - 1, y + 8, 2, 9); box('#8a7a5a', cx - 10, y + 11, 7, 1); box('#8a7a5a', cx + 3, y + 11, 7, 1)
        break
      case 'moonwindow': box('#1a1620', x + 6, y + 12, w - 12, h - 12); c.fillStyle = '#0c1430'; c.fillRect(x + 9, y + 15, w - 18, h - 18); disc('#3a4a9a', cx, y + 27, 10); disc('#5a6ab8', cx - 2, y + 25, 5); c.fillStyle = '#e8eeff'; for (let i = 0; i < 5; i++) c.fillRect(x + 11 + (i * 7) % 24, y + 17 + (i * 5) % 22, 2, 2); this.windows.push({ x: cx, y: y + T }); break
      case 'bonfire': case 'campfire': {
        c.fillStyle = '#00000066'; c.beginPath(); c.ellipse(cx, cy + 10, 26, 10, 0, 0, 7); c.fill()
        for (let i = 0; i < 9; i++) { const a = i / 9 * 6.28; disc(i % 2 ? '#6a6a70' : '#5a5a60', cx + Math.cos(a) * 20, cy + 6 + Math.sin(a) * 9, 5) }
        if (o.kind === 'bonfire') { disc('#3a3430', cx, cy + 6, 14); c.save(); c.translate(cx, cy - 4); c.rotate(0.12); box('#9aa4b0', -2, -26, 5, 34); box('#c8d0da', -1, -26, 2, 30); box('#5a4a3a', -9, -30, 19, 4); box('#3a2a1a', -2, -40, 5, 10); c.restore() }
        else { c.save(); c.translate(cx, cy + 6); for (const a of [0.5, -0.5]) { c.save(); c.rotate(a); box('#6b4a2a', -16, -3, 32, 6); c.restore() } c.restore() }
        this.flames.push({ x: cx - 7, y: cy + 4, s: 1.3 }, { x: cx + 6, y: cy + 4, s: 1.1 }, { x: cx, y: cy + 2, s: 1.5 })
        break
      }
      case 'bedroll': box('#6a2a2a', x + 6, y + 14, w - 20, 20); box('#8a3a3a', x + 6, y + 14, w - 20, 4); box('#e8dcc0', x + w - 22, y + 16, 14, 16); break
      case 'tarottable':
        shadow(); disc('#3a1a4a', cx, cy, 20); disc('#5a2a6a', cx, cy - 2, 17); box('#c9a35a', cx - 20, cy + 12, 40, 3)
        for (let i = 0; i < 3; i++) { box('#f2e8d0', cx - 15 + i * 11, cy - 10 + (i % 2) * 3, 8, 12); box(['#a3192e', '#2a5a9a', MINT][i], cx - 13 + i * 11, cy - 8 + (i % 2) * 3, 4, 8) }
        disc('#a8c8f0', cx + 10, cy - 14, 6); box('#ffffff', cx + 8, cy - 17, 2, 2); box('#e8dcc0', cx - 18, cy - 18, 4, 9); this.flames.push({ x: cx - 16, y: cy - 18, s: 0.5 })
        break
      case 'sitskel': // knees up against the wall, waiting for the lift since forever
        box('#d8d0bc', cx - 6, y + 4, 12, 11); box('#1a1214', cx - 3, y + 8, 2, 3); box('#1a1214', cx + 2, y + 8, 2, 3); box('#1a1214', cx - 2, y + 13, 5, 1)
        box('#d8d0bc', cx - 1, y + 16, 3, 14); for (let i = 0; i < 4; i++) box('#d8d0bc', cx - 6, y + 18 + i * 3, 13, 1)
        box('#d8d0bc', cx - 10, y + 26, 8, 3); box('#d8d0bc', cx - 12, y + 18, 3, 10); box('#d8d0bc', cx + 4, y + 26, 10, 3); box('#d8d0bc', cx + 12, y + 18, 3, 10)
        box('#d8d0bc', cx - 12, y + 30, 3, 10); box('#d8d0bc', cx + 12, y + 30, 3, 10); box('#c9a35a', cx + 10, y + 34, 8, 6)
        break
      case 'boneking':
        shadow(); box('#2a2a3a', x + 12, y - 30, w - 24, h + 22); box('#3a3a4e', x + 18, y - 26, w - 36, 10); for (const sx of [x + 6, x + w - 18]) { box('#d8d0bc', sx, y - 34, 12, 10); box('#1a1214', sx + 3, y - 31, 2, 2); box('#1a1214', sx + 7, y - 31, 2, 2) }
        box('#3a5a8a', cx - 14, y - 4, 28, 34); box('#d8d0bc', cx - 8, y - 18, 16, 14); box('#00e0ff', cx - 5, y - 13, 3, 3); box('#00e0ff', cx + 2, y - 13, 3, 3)
        box(MINT, cx - 9, y - 24, 18, 5); for (let i = 0; i < 3; i++) box(MINT, cx - 9 + i * 7, y - 28, 3, 5)
        for (let i = 0; i < 3; i++) box('#d8d0bc', cx - 7, y + 4 + i * 4, 14, 2); box('#d8d0bc', cx - 18, y + 8, 5, 16); box('#d8d0bc', cx + 13, y + 8, 5, 16)
        for (const sx of [x - 6, x + w + 6]) { box('#3a3a40', sx - 7, y + 16, 14, 6); box('#2a2a30', sx - 2, y + 22, 4, 18); this.blue.push({ x: sx, y: y + 16, s: 1.2 }) }
        break
      case 'mossknight': // armour asleep in the roses, gone green
        box('#7a7a80', x + 14, y + 18, 54, 16); box('#8a929c', x + 8, y + 14, 16, 18); box('#1a1a20', x + 12, y + 20, 8, 2)
        for (let i = 0; i < 16; i++) box(i % 3 ? '#3e6a34' : '#5a8a3a', x + 10 + (i * 23) % 60, y + 14 + (i * 7) % 20, 6, 4)
        for (let i = 0; i < 5; i++) box(['#ff5d6c', '#f5d76f', '#ffffff'][i % 3], x + 16 + i * 12, y + 12 + (i % 2) * 18, 4, 4)
        box('#c8d0da', x + 70, y + 24, 22, 3)
        break
      case 'tarotframe': {
        const card = hash(o.x, o.y) % 3
        box('#c9a35a', cx - 11, y + 12, 22, 32); box('#f2e8d0', cx - 9, y + 14, 18, 28)
        box(['#a3192e', '#5a3a9a', '#2a5a9a'][card], cx - 7, y + 16, 14, 18); box('#1a1208', cx - 7, y + 36, 14, 4)
        if (card === 0) { box(MINT, cx - 4, y + 18, 8, 3); box('#d8c9a8', cx - 3, y + 22, 6, 6) } else if (card === 1) { disc('#f2e8d0', cx, y + 25, 5); box('#5a3a9a', cx + 1, y + 22, 4, 6) } else { box('#f2e8d0', cx - 1, y + 18, 2, 14); box('#f2e8d0', cx - 5, y + 24, 10, 2) }
        break
      }
      case 'teapot': // a silver pot that is somehow always warm
        box('#8a8a94', cx - 8, y + 18, 16, 12); box('#c8ccd6', cx - 6, y + 18, 6, 10); box('#6a6a74', cx - 3, y + 14, 6, 4); box('#8a8a94', cx + 8, y + 20, 6, 3); box('#8a8a94', cx - 13, y + 22, 5, 6)
        box('#f2e8d0', cx + 12, y + 28, 7, 5); box('#7a4a2a', cx + 13, y + 28, 5, 2)
        break
      case 'drownedbell': // a bronze bell sunk to its shoulders in the black water
        c.fillStyle = '#0a1418'; c.beginPath(); c.ellipse(cx, cy + 8, 30, 12, 0, 0, 7); c.fill()
        box('#7a5a2a', cx - 14, cy - 10, 28, 18); box('#a87a3a', cx - 10, cy - 14, 20, 6); box('#c9a35a', cx - 8, cy - 8, 4, 12); box('#5a4a2a', cx - 3, cy - 18, 6, 4)
        c.fillStyle = '#3a7bd566'; c.fillRect(cx - 30, cy + 6, 60, 2); this.blue.push({ x: cx, y: cy, s: 0.6 })
        break
      case 'sluice': // the iron wheel that shuts the Cistern's sluice (the Flood's cellar station)
        box('#2a2a30', x + 4, y + 20, w - 8, 18); disc('#5a5a64', cx, y + 24, 13); disc('#2a2a30', cx, y + 24, 9); disc('#8a8a94', cx, y + 24, 3)
        for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; box('#8a8a94', cx + Math.cos(a) * 9 - 1, y + 24 + Math.sin(a) * 9 - 1, 3, 3) }
        break
      case 'ropecleat': // where the bell rope is tied off (the Flood's tower station)
        box('#5a3a1a', cx - 3, y + 10, 6, 30); box('#7a5a2a', cx - 8, y + 18, 16, 4); box('#c9a35a', cx - 1, y - 20, 2, 38)
        break
      case 'droppings': c.fillStyle = '#e8e8e088'; for (let i = 0; i < 18; i++) c.fillRect(x + 6 + (i * 37) % (w - 12), y + 6 + (i * 23) % (h - 12), 3, 2); break
    }
  }

  private prop(c: CanvasRenderingContext2D, r: RoomDef) {
    const p = r.prop, x = p.x * T, y = p.y * T, w = p.w * T, h = p.h * T, cx = x + w / 2, cy = y + h / 2
    const box = (col: string, a: number, b: number, ww: number, hh: number) => shadeBox(c, col, a, b, ww, hh)
    const disc = (col: string, a: number, b: number, rr: number) => shadeDisc(c, col, a, b, rr)
    const BOOKS = ['#8c3b3b', '#3b5f8c', '#6b8c3b', '#8c7a3b', '#5a3b8c']
    switch (p.kind) {
      case 'shelf':
        box('#4a2f1a', x, y - 10, w, h + 6)
        for (let i = 0; i < w / 7; i++) box(BOOKS[i % 5], x + 4 + i * 7, y - 4 + (i % 3) * 2, 5, 18 - (i % 3) * 2)
        box('#2e1d10', x, y + 16, w, 4); box('#2e1d10', x, y + h - 8, w, 4)
        box('#e8dcc0', cx - 10, y + 22, 8, 10); box('#e8dcc0', cx + 4, y + 24, 9, 8) // torn pages
        break
      case 'portraits':
        for (let i = 0; i < p.w; i++) {
          const tilt = i === 3 ? 0.15 : 0
          c.save(); c.translate(x + i * T + T / 2, y + 22); c.rotate(tilt)
          box('#c9a35a', -18, -18, 36, 36); box(['#3a4a5a', '#4a3a3a', '#2a4a3a', '#3a3a4a'][i % 4], -14, -14, 28, 28)
          box('#d8c9a8', -5, -9, 10, 10); box('#5a2a2a', -9, 2, 18, 10)
          c.restore()
        }
        break
      case 'votive':
        box('#5a3a20', x, y + 20, w, 16); box('#3a2414', x, y + 34, w, 6)
        for (let i = 0; i < 7; i++) { box('#e8dcc0', x + 10 + i * 19, y + 8 + (i % 2) * 4, 5, 12); this.flames.push({ x: x + 12 + i * 19, y: y + 8 + (i % 2) * 4, s: 0.5 }) }
        break
      case 'cups':
        box('#5b3a20', x, y + 8, w, h - 10); box('#6e4828', x, y + 8, w, 6)
        for (let i = 0; i < 3; i++) { box('#c0c8d0', x + 50 + i * 60, y + 16, 16, 16); box('#a8b0ba', x + 54 + i * 60, y + 32, 8, 6) }
        break
      case 'table':
        c.fillStyle = '#00000055'; c.beginPath(); c.ellipse(cx, cy + 8, w / 2, h / 2.3, 0, 0, 7); c.fill()
        c.fillStyle = '#5b3a20'; c.beginPath(); c.ellipse(cx, cy, w / 2, h / 2.3, 0, 0, 7); c.fill()
        c.fillStyle = '#6e4828'; c.beginPath(); c.ellipse(cx, cy - 3, w / 2 - 12, h / 2.3 - 12, 0, 0, 7); c.fill()
        c.strokeStyle = '#c9a35a55'; c.lineWidth = 2; c.beginPath(); c.ellipse(cx, cy - 3, w / 2 - 24, h / 2.3 - 22, 0, 0, 7); c.stroke()
        for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.28; disc('#d8d8c8', cx + Math.cos(a) * (w / 2 - 34), cy + Math.sin(a) * (h / 2.3 - 30), 7) } // moon-phase inlays
        box('#c9a35a', cx - 6, cy - 30, 12, 20) // the bell
        for (let i = 0; i < 5; i++) this.flames.push({ x: cx - 60 + i * 30, y: cy + 4 + (i % 2) * 10, s: 0.8 })
        break
      case 'knight':
        c.fillStyle = '#00000055'; c.beginPath(); c.ellipse(cx, y + h - 10, 36, 10, 0, 0, 7); c.fill()
        box('#5a5a60', x + 8, y + h - 30, w - 16, 22)
        box('#a8b0ba', cx - 16, y + 40, 32, 50); box('#c8d0da', cx - 13, y + 10, 26, 30); box('#1a1a20', cx - 9, y + 22, 18, 4)
        box('#8a929c', cx - 26, y + 46, 10, 34); box('#8a929c', cx + 16, y + 46, 10, 24); box('#8a929c', cx + 24, y + 62, 14, 8) // the open gauntlet
        for (let i = 0; i < 8; i++) box('#ff5d6c', x + 6 + (i * 13) % (w - 12), y + h - 30 + (i % 3) * 6, 6, 6)
        break
      case 'dining':
        box('#4a2e18', x, y + 6, w, h - 12); box('#5b3a20', x + 4, y + 10, w - 8, h - 20)
        for (let i = 0; i < 4; i++) { disc('#e8e0cc', x + 34 + i * 54, y + 30, 9); disc('#e8e0cc', x + 34 + i * 54, y + h - 30, 9); box('#f2f2e8', x + 46 + i * 54, y + 22, 8, 6) }
        this.flames.push({ x: cx, y: cy - 4, s: 0.7 })
        break
      case 'board':
        box('#5a3a20', x, y + 6, w, h - 8)
        for (let i = 0; i < 8; i++) { disc('#c9a35a', x + 18 + i * 22, y + 20, 6); box('#e8dcc0', x + 12 + i * 22, y + 30, 12, 6) }
        break
      case 'well':
        c.fillStyle = '#00000055'; c.beginPath(); c.arc(cx + 4, cy + 6, w / 2, 0, 7); c.fill()
        disc('#7a7670', cx, cy, w / 2 - 4); disc('#0c1a2a', cx, cy, w / 2 - 16)
        box('#4a3020', x + 6, y - 6, 6, h - 10); box('#4a3020', x + w - 12, y - 6, 6, h - 10); box('#4a3020', x + 6, y - 8, w - 12, 6)
        box('#8a6a3a', cx - 8, cy - 14, 16, 12)
        break
      case 'chambers':
        for (let i = 0; i < p.w; i++) { box('#4a2e18', x + i * T + 8, y - 6, T - 16, h + 2); box('#c9a35a', x + i * T + T - 16, y + 18, 4, 4) }
        break
      case 'loom':
        box('#5a3a20', x, y - 8, 8, h + 4); box('#5a3a20', x + w - 8, y - 8, 8, h + 4); box('#5a3a20', x, y - 8, w, 6)
        for (let i = 0; i < 16; i++) box(['#7a1e2e', '#c9a35a', '#1f5a3a'][i % 3], x + 12 + i * 10, y, 4, h - 6)
        box('#0e110d', cx - 14, y + 8, 28, 18) // the missing patch
        break
      case 'organ':
        box('#3a2414', x, y - 14, w, h + 10)
        for (let i = 0; i < 14; i++) box('#b8c0c8', x + 8 + i * 16, y - 12 + Math.abs(7 - i) * 2, 10, 34 - Math.abs(7 - i) * 2)
        box('#f2f2e8', x + 30, y + 30, w - 60, 8); for (let i = 0; i < 20; i++) box('#111', x + 34 + i * 9, y + 30, 3, 5)
        break
      case 'deskdial':
        box('#5a3a20', x, y + 6, w, h - 8); box('#6e4828', x, y + 6, w, 6)
        disc('#9aa3ad', cx, cy, 14); disc('#5a6068', cx, cy, 9); box('#ff5d6c', cx - 1, cy - 12, 2, 8)
        box('#e8e0cc', x + 14, y + 14, 20, 14)
        break
      case 'rack':
        box('#3d3a36', x, y - 6, w, h)
        for (let i = 0; i < p.w * 2; i++) { box('#b8c0c8', x + 12 + i * 24, y - 2, 4, 34); box('#7a5a2a', x + 8 + i * 24, y + 26, 12, 4) }
        break
      case 'mirror':
        box('#c9a35a', x + 8, y - 10, w - 16, h + 4); box('#a8c8d8', x + 14, y - 4, w - 28, h - 8)
        c.fillStyle = '#ffffff66'; for (let i = 0; i < 10; i++) c.fillRect(x + 18 + (i * 23) % (w - 40), y + (i * 7) % 24, 12, 5)
        break
      case 'linen': box('#5a3a20', x, y - 6, w, h + 2); for (let i = 0; i < p.w * 2; i++) { box(['#e8e0cc', '#c9d8e8', '#e8c9c9'][i % 3], x + 6 + i * 23, y, 18, 12); box('#d8d0bc', x + 6 + i * 23, y + 20, 18, 12) } break
      case 'gclock': // a tall case clock
        box('#3a2414', cx - 14, y - 34, 28, h + 30); box('#5a3a20', cx - 12, y - 32, 24, 30); disc('#e8e0cc', cx, y - 18, 9)
        box('#1a1008', cx - 1, y - 24, 2, 7); box('#1a1008', cx - 1, y - 19, 6, 2); box('#c9a35a', cx - 6, y + 2, 12, 10); break
      case 'chimney': box('#5a3a30', x + 8, y + 6, w - 16, h - 12); for (let i = 0; i < 6; i++) box('#4a2e26', x + 8 + (i % 2) * 20, y + 12 + i * 12, 18, 3); box('#6a4a3a', x + 4, y + 2, w - 8, 10); box('#111', x + 14, y + 4, w - 28, 5); break
      case 'plaque': box('#4a3a2a', cx - 4, y + 20, 8, 24); box('#c9a35a', x + 10, y + 2, w - 20, 22); box('#8a6a2a', x + 16, y + 8, w - 32, 2); box('#8a6a2a', x + 16, y + 14, w - 40, 2); break
      case 'casks': for (let i = 0; i < p.w; i++) { disc('#6b4a2a', x + i * T + T / 2, y + 22, 20); c.strokeStyle = '#2a1c12'; c.lineWidth = 3; c.beginPath(); c.arc(x + i * T + T / 2, y + 22, 14, 0, 7); c.stroke(); box('#c9a35a', x + i * T + T / 2 - 2, y + 20, 4, 4) } break
      case 'tomb': box('#5a5f5c', x + 4, y + 4, w - 8, h - 8); box('#4a4e4c', x + 10, y + 10, w - 20, h - 20); box('#8a8f8c', cx - 3, y + 18, 6, h - 36); box('#8a8f8c', cx - 14, y + 30, 28, 6); break
      case 'hoard':
        box('#3a2410', x + 6, y + 20, w - 12, h - 26); box('#d6a83a', x + 6, y + 20, w - 12, 8)
        for (let i = 0; i < 18; i++) disc(i % 3 ? '#d6a83a' : '#f1d36a', x + 16 + (i * 17) % (w - 32), y + 12 + (i * 11) % 20, 7)
        box('#d6a83a', cx - 6, y + 40, 12, 12)
        break
      case 'cell': box('#1a1a1e', x, y - 10, w, h + 6); for (let i = 0; i < p.w * 3; i++) box('#6a6470', x + 6 + i * 16, y - 10, 4, h + 6); box('#6a6470', x, y + 4, w, 4); break
      case 'iceblock':
        box('#a8e0f0', x + 4, y + 4, w - 8, h - 8); box('#d8f8ff', x + 10, y + 10, w / 3, 12); box('#7ac0d8', x + 4, y + h - 14, w - 8, 10)
        box('#ff5d6c', cx - 6, cy - 6, 12, 12) // something frozen inside
        break
      case 'grate': box('#1a1a1e', x, y, w, h - 6); for (let i = 0; i < p.w * 4; i++) box('#5a5a60', x + 4 + i * 12, y, 4, h - 6); break
      case 'bell': box('#4a3420', x, y - 6, w, 8); box('#a8844a', cx - 2, y, 4, 12); break // the bell itself swings live
      case 'clockface': box('#3a2a1a', x, y - 12, w, h + 6); break // the face turns live
      case 'lookout': for (let i = 0; i < p.w; i++) { box('#4a4c50', x + i * T, y + 6, T, h - 6); if (i % 2 === 0) box('#5a5c60', x + i * T + 6, y - 8, T - 12, 16) } box('#1a1a1e', cx - 3, y + 14, 6, 18); break
      case 'perch': box('#5a3a20', x, y + 20, w, 6); box('#5a3a20', x + 6, y + 20, 6, 22); box('#5a3a20', x + w - 12, y + 20, 6, 22); break // ravens perch live
      case 'altar':
        box('#4a3458', x, y, w, h + 8); box('#8a1e2e', x + 10, y + 4, w - 20, h)
        for (let i = 0; i < 3; i++) box('#3a2414', x + w / 2 - 40 + i * 40, y + 10, 10, 8) // candle sockets
        break
      case 'station': { // the brass weather station: barometer dial, rain gauge, wind vane on a plinth
        c.fillStyle = '#00000066'; c.beginPath(); c.ellipse(cx + 4, cy + 30, w / 2, 14, 0, 0, 7); c.fill()
        box('#5a5f5c', x + 14, y + 30, w - 28, h - 36); box('#7a7f7c', x + 10, y + 26, w - 20, 8) // plinth
        disc('#8a6a2a', cx, y + 14, 26); disc('#c9a35a', cx, y + 14, 23); disc('#e8e0cc', cx, y + 14, 18) // barometer
        box('#c9a35a', cx + 30, y - 6, 4, 40); box('#a8c8d8', cx + 29, y + 4, 6, 26) // rain gauge tube
        box('#5a3a20', cx - 2, y - 30, 4, 28) // vane post
        break
      }
      case 'telescope':
        c.fillStyle = '#00000055'; c.beginPath(); c.ellipse(cx, cy + 20, 34, 10, 0, 0, 7); c.fill()
        c.strokeStyle = '#5a3a20'; c.lineWidth = 4
        c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx - 26, cy + 26); c.moveTo(cx, cy); c.lineTo(cx + 26, cy + 26); c.moveTo(cx, cy); c.lineTo(cx, cy + 30); c.stroke()
        c.save(); c.translate(cx, cy - 4); c.rotate(-0.7)
        box('#c9a35a', -10, -40, 20, 60); box('#a8843a', -12, -44, 24, 8); box('#1a1620', -6, -44, 12, 4)
        c.restore()
        break
    }
  }

  // ---------------------------------------------------------------- living things

  /** A four-tone pixel flame whose tip wavers. */
  private flame(c: CanvasRenderingContext2D, x: number, y: number, s = 1) {
    const f = Math.sin(this.t * 13 + x) * 0.5 + Math.sin(this.t * 7.3 + y) * 0.5, p = Math.max(1, Math.round(2 * s))
    const h = Math.round(5 + f * 1.5), lean = Math.round(Math.sin(this.t * 5 + x * 0.3) * 0.8)
    const X = Math.round(x), Y = Math.round(y)
    for (let r = 0; r < h; r++) { // r = 0 at the base
      const w = r < 2 ? 3 : r < h - 2 ? 2 : 1, ox = r > h - 3 ? lean : 0
      c.fillStyle = '#c2410c'; c.fillRect(X + (ox - w) * p, Y - (r + 1) * p, w * 2 * p, p)
      if (w > 1) { c.fillStyle = r < h - 3 ? '#ffb43a' : '#ff8a1f'; c.fillRect(X + (ox - w + 1) * p, Y - (r + 1) * p, (w - 1) * 2 * p, p) }
      if (r < h - 3 && w > 2) { c.fillStyle = '#fff1a8'; c.fillRect(X - p, Y - (r + 1) * p, 2 * p, p) }
    }
  }

  /** How far along a staircase an actor is: 0 at the foot of this floor's flight, toward 1 going up or -1 going down. */
  private climb(a: Actor) {
    const f = flightUnder(a.x, a.y)
    if (!f || f.kind === 'spiral') return f ? (Math.sin(this.t * 2) * 0.02) : 0
    const link = LINKS.find(l => l.floor === f.floor && l.x >= f.x && l.x < f.x + f.w && l.y >= f.y && l.y < f.y + f.h)!
    const toLink = 1 - Math.abs(a.y / T - (link.y + 0.5)) / f.h
    return partners(link)[0].floor > f.floor ? toLink : -toLink
  }

  /** A guest asleep: lying down, the blanket rising and falling, z's drifting up. */
  private lying(c: CanvasRenderingContext2D, a: Actor, x: number, y: number) {
    const breath = Math.sin(this.t * 1.6 + a.id) * 1.5
    // tucked into the bed beside the spot (head on the pillow, a breathing lump under the quilt), else where they stand
    const bed = ROOM.wing?.decos.filter(d => d.kind === 'bed').map(d => [d, Math.hypot((d.x + 0.5) * T - x, (d.y + 1) * T - y)] as const).sort((a, b) => a[1] - b[1]).find(([, dist]) => dist < T * 3)?.[0]
    const flip = !!bed && this.headDown(bed)
    if (bed) { x = (bed.x + 0.5) * T; y = bed.y * T; if (flip) { c.save(); c.translate(0, 2 * y + bed.h * T); c.scale(1, -1) } }
    else { y -= 30; c.fillStyle = '#00000055'; c.fillRect(x - 22, y + 10, 48, 72); c.fillStyle = '#7a6038'; c.fillRect(x - 21, y + 8, 42, 70); c.fillStyle = '#9a7c48'; for (let i = 0; i < 6; i++) c.fillRect(x - 19, y + 12 + i * 11, 38, 2) } // no bed here: a straw pallet
    // play-test: no face and no colour in bed, just a nightcapped lump, so a bed never tells you who (or that it's really them)
    c.fillStyle = '#d9cdb4'; c.fillRect(x - 10, y + 16, 20, 18); c.fillStyle = '#5a4a6a'; c.fillRect(x - 11, y + 12, 22, 9); c.fillRect(x + 8, y + 16, 6, 6) // the back of a capped head
    c.fillStyle = '#6a5a7a'; c.fillRect(x - 17, y + 34 - breath, 34, 40 + breath) // the castle's own quilt, rising and falling
    c.fillStyle = '#ffffff22'; c.fillRect(x - 17, y + 34 - breath, 34, 3)
    c.fillStyle = '#00000040'; c.fillRect(x + 11, y + 34 - breath, 6, 40 + breath)
    c.fillStyle = '#efe6d2'; c.fillRect(x - 17, y + 32 - breath, 34, 5) // the sheet turned over it
    if (flip) { c.restore(); y += bed!.h * T - 50 } // the z's float up from where the head lies
    c.font = '700 11px "HM Digits", Silkscreen, monospace'; c.fillStyle = '#8fd0ff'
    for (let k = 0; k < 3; k++) { const q = (this.t * 0.5 + k / 3 + a.id * 0.13) % 1; c.globalAlpha = Math.sin(q * Math.PI) * 0.9; c.fillText(k === 2 ? 'Z' : 'z', x + 14 + q * 10 + k * 3, y + 14 - q * 26) }
    c.globalAlpha = 1
  }
  private drawActor(c: CanvasRenderingContext2D, a: Actor) {
    const x = Math.round(a.x), y = Math.round(a.y)
    const npc = 'kind' in a ? a as Npc : null
    if (npc && (npc.kind === 'cat' || npc.kind === 'hound')) {
      const fr = npc.asleep ? 6 : a.moving ? 2 + (Math.floor(a.step * 10) % 4) : (Math.sin(this.t * 3 + a.id) > 0 ? 1 : 0)
      const img = animal(npc.kind, fr)
      c.fillStyle = '#00000060'; c.beginPath(); c.ellipse(x, y + 12, npc.kind === 'cat' ? 9 : 13, 4, 0, 0, 7); c.fill()
      c.save(); c.translate(x, y + 12 - (SH + 1) * 2); if (a.face < 0) c.scale(-1, 1)
      c.drawImage(img, -(SW + 2), 0, (SW + 2) * 2, (SH + 2) * 2); c.restore()
      if (npc.asleep && Math.sin(this.t * 2) > 0) { c.font = '700 12px "HM Digits", Silkscreen, monospace'; c.fillStyle = '#8fd0ff'; c.fillText('z', x + 14, y - 10 - (this.t * 8) % 10) }
      return
    }
    if (npc && spirit(npc.kind)) {
      const img = sprite(a.name, a.color, a.moving ? 2 + (Math.floor(a.step * 6) % 4) : 0, false, false)
      c.save(); c.globalAlpha *= 0.45 + Math.sin(this.t * 2.5) * 0.12; c.filter = 'grayscale(1) brightness(1.7) sepia(.2) hue-rotate(170deg)'
      c.translate(x, y + 12 - (SH + 1) * 2 + Math.sin(this.t * 1.8) * 4); if (a.face < 0) c.scale(-1, 1)
      c.drawImage(img, -(SW + 2), 0, (SW + 2) * 2, (SH + 2) * 2); c.restore()
      return
    }
    const ghost = a.isYou && this.ghost
    if (a.moving && this.sleepers.delete(a.id)) this.away.add(a.id) // up and about: the bed keeps a lump
    if (!npc && !ghost && this.night && this.sleepers.has(a.id)) return this.lying(c, a, x, y)
    const frame = a.moving ? 2 + (Math.floor(a.step * 9) % 4) : (Math.sin(this.t * 2.2 + a.id) > 0 ? 1 : 0)
    const blink = (this.t + a.id * 1.7) % 4 < 0.13
    const img = sprite(a.name, a.color, frame, blink, (this.night && !ghost && !npc) || npc?.kind === 'reaper')
    c.fillStyle = '#00000070'; c.beginPath(); c.ellipse(x, y + 12, 14, 5, 0, 0, 7); c.fill()
    if (a.isYou) { c.strokeStyle = MINT; c.lineWidth = 2; c.beginPath(); c.ellipse(x, y + 12, 18, 7, 0, 0, 7); c.stroke() }
    else if (!npc && !this.night) { // every guest (you, friends, bots) stands in a ring of their colour; the staff never do
      c.strokeStyle = a.color; c.lineWidth = 2; c.globalAlpha = 0.85; c.beginPath(); c.ellipse(x, y + 12, 17, 6.5, 0, 0, 7); c.stroke(); c.globalAlpha = 1
    }
    c.save()
    if (ghost) { c.globalAlpha *= 0.5 + Math.sin(this.t * 3) * 0.1; c.filter = 'grayscale(1) brightness(1.6) sepia(.3) hue-rotate(160deg)' }
    const climb = this.climb(a)
    if (climb) { // on the stairs: rise toward the light going up, sink into the dark going down
      c.translate(x, y + 12 - (a.moving ? Math.abs(Math.sin(a.step * 9)) * 3 : 0)); c.scale(1 + climb * 0.22, 1 + climb * 0.22); c.translate(-x, -(y + 12))
      if (climb < 0 && !ghost) c.filter = `brightness(${1 + climb * 0.8})`
    }
    c.translate(x, y + 12 - (SH + 1) * 2)
    if (a.face < 0) c.scale(-1, 1)
    c.drawImage(img, -(SW + 2), ghost ? Math.sin(this.t * 2) * 3 : 0, (SW + 2) * 2, (SH + 2) * 2)
    c.restore()
    if (npc?.kind === 'wizard') { // pointed hat and a staff with a glowing orb
      const hy = y + 12 - (SH + 1) * 2
      c.fillStyle = '#09091a'; c.beginPath(); c.moveTo(x - 13, hy + 9); c.lineTo(x + 13, hy + 9); c.lineTo(x + a.face * 8, hy - 20); c.fill()
      c.fillStyle = '#2a3a7a'; c.beginPath(); c.moveTo(x - 11, hy + 7); c.lineTo(x + 11, hy + 7); c.lineTo(x + a.face * 8, hy - 17); c.fill()
      c.fillStyle = MINT; c.fillRect(x - 2, hy - 2, 3, 3); c.fillStyle = '#1a2450'; c.fillRect(x - 14, hy + 6, 28, 4)
      const sx = x + a.face * 14; c.fillStyle = '#5a3a20'; c.fillRect(sx - 1, y - 34, 3, 48)
      c.fillStyle = '#09091a'; c.fillRect(sx - 5, y - 44, 11, 11); c.fillStyle = `rgb(${190 + Math.sin(this.t * 4) * 40} 230 255)`; c.fillRect(sx - 4, y - 43, 9, 9); c.fillStyle = '#ffffff'; c.fillRect(sx - 2, y - 41, 3, 3)
    }
    if (npc?.kind === 'reaper') { // a scythe over the shoulder, a mug of coffee in hand
      c.strokeStyle = '#3a2a1a'; c.lineWidth = 3; c.beginPath(); c.moveTo(x - a.face * 12, y + 10); c.lineTo(x - a.face * 6, y - 46); c.stroke()
      c.fillStyle = '#c8d0da'; c.beginPath(); c.moveTo(x - a.face * 6, y - 46); c.quadraticCurveTo(x + a.face * 22, y - 52, x + a.face * 28, y - 30); c.quadraticCurveTo(x + a.face * 16, y - 42, x - a.face * 6, y - 40); c.fill()
      const mx = x + a.face * 11, my = y - 10
      c.fillStyle = '#09091a'; c.fillRect(mx - 5, my - 1, 11, 11); c.fillStyle = '#f2e8d0'; c.fillRect(mx - 4, my, 9, 9); c.fillStyle = '#6a3a1a'; c.fillRect(mx - 3, my + 1, 7, 2)
      c.globalAlpha *= 0.5; c.fillStyle = '#e8e8f0'; c.fillRect(mx - 1 + Math.sin(this.t * 3) * 2, my - 6 - (this.t * 10) % 6, 2, 3); c.globalAlpha /= 0.5
    }
    if (npc?.watcher && this.night) { // a lantern on a pole
      const tx = x + a.face * 14, ty = y - 30
      c.fillStyle = '#3a2a1a'; c.fillRect(tx - 1, ty, 2, 24); c.fillStyle = '#2a2a30'; c.fillRect(tx - 5, ty - 10, 10, 11); c.fillStyle = '#ffd27a'; c.fillRect(tx - 3, ty - 8, 6, 7)
    }
    const wk = this.work.get(a.id)
    if (wk && !this.night) { // working a station: a ring fills over their head
      const k = Math.min(1, wk.t / wk.dur), hy = y - 62
      c.strokeStyle = '#000000aa'; c.lineWidth = 5; c.beginPath(); c.arc(x, hy, 8, 0, 7); c.stroke()
      c.strokeStyle = '#f2c14e'; c.lineWidth = 3; c.beginPath(); c.arc(x, hy, 8, -Math.PI / 2, -Math.PI / 2 + k * Math.PI * 2); c.stroke()
      const ph = Math.floor(wk.t * 8) % 4, hx = x + a.face * 12 // hands at work: little sparks where they touch the station
      c.fillStyle = '#ffe9a8'; if (ph < 2) { c.fillRect(hx - 1 + ph * 2, y - 26 - ph * 3, 2, 2); c.fillRect(hx + 3 - ph, y - 22 - ph * 2, 2, 2) }
    }
    const fin = this.finished.get(a.id)
    if (fin !== undefined && !this.night) { // done: a ✓ floats up and fades
      c.globalAlpha = Math.max(0, 1 - fin / 1.2); c.fillStyle = '#7fd08a'; c.font = 'bold 14px monospace'; c.textAlign = 'center'
      c.fillText('✓', x, y - 62 - fin * 18); c.globalAlpha = 1; c.textAlign = 'start'
    }
    if (a.isYou && !ghost) { // a torch in the front hand
      const tx = x + a.face * 10, ty = y - 14 + (frame === 3 || frame === 5 ? 2 : 0)
      c.fillStyle = '#3a2a1a'; c.fillRect(tx - 2, ty - 4, 4, 14); c.fillStyle = '#5a4a3a'; c.fillRect(tx - 3, ty - 6, 6, 3)
      this.flame(c, tx, ty - 6, 0.9)
    }
  }

  /** A closed chamber seen from the corridor: a plastered wall, a wooden door, a sconce, and lamplight under the door if someone is in. */
  private chamberFront(c: CanvasRenderingContext2D, i: number, fl: number, lit: boolean) {
    const r = chamberRect(i), d = chamberDoor(i)
    if (floorOf(r.x) !== fl) return
    const x = r.x - T, w = r.w + 2 * T, y = d.south ? r.y - 4 : r.y - T, h = r.h + T + 4
    const dx = d.x - T / 2, dy = d.south ? r.y + r.h - T : r.y - T // the door: the front-wall tile and the one inside it
    const box = (col: string, bx: number, by: number, bw: number, bh: number) => { c.fillStyle = col; c.fillRect(bx, by, bw, bh) }
    box('#2b2230', x, y, w, h) // plaster
    for (let k = 0; k < w; k += 24) box('#33293a', x + k, y + 10, 2, h - 20) // panel seams
    box('#1a1420', x, y, w, 10) // the wall's top edge
    const wy = d.south ? y + h - T - 4 : y + 10 // wainscot and skirting along the corridor side
    box('#4a3224', x, wy, w, T + 4); box('#6e4828', x, wy - 4, w, 6); box('#3a2418', x, wy + T - 4, w, 8)
    box('#1a0f08', x, y + 4, 4, h - 4); box('#1a0f08', x + w - 4, y + 4, 4, h - 4) // the walls between rooms
    box('#2a1a10', dx + 4, dy + 4, T - 8, 2 * T - 4) // door frame
    box('#5a3a20', dx + 8, dy + 10, T - 16, 2 * T - 14) // door
    for (let k = 0; k < 3; k++) box('#4a2e18', dx + 10 + k * 10, dy + 12, 2, 2 * T - 18) // planks
    box('#6e4828', dx + 8, dy + 10, T - 16, 4)
    box('#c9a35a', dx + T - 16, dy + T + 2, 4, 4) // handle
    if (lit) box(this.night ? '#ffcf7a' : '#ffcf7a66', dx + 10, d.south ? dy + 2 * T - 6 : dy + 4, T - 20, 3) // lamplight under the door
    const sx = dx - T * 0.4, sy = dy + T * 0.3 // a sconce beside the door
    box('#3a2a1a', sx - 3, sy, 6, 12); this.flame(c, sx, sy - 2, 0.6)
    const who = this.actors.get(i), tag = `${i + 1}${who ? ' · ' + who.name.toUpperCase() : ''}` // a brass name plate on the corridor side
    c.font = 'bold 9px monospace'; const pw = c.measureText(tag).width + 8, py = d.south ? wy - 14 : wy + T + 6
    box('#3a2418', d.x - pw / 2 - 1, py - 1, pw + 2, 13); box(who?.isYou ? '#e8c25a' : '#c9a35a', d.x - pw / 2, py, pw, 11)
    c.fillStyle = '#2a1a10'; c.textAlign = 'center'; c.fillText(tag, d.x, py + 9); c.textAlign = 'left'
  }

  private live(c: CanvasRenderingContext2D) {
    const t = this.t
    if (this.access.secret) for (const o of ROOM.library.decos) if (o.kind === 'secretcase') { // the Hollow can't miss their door
      const x = o.x * T, y = o.y * T, w = o.w * T, h = o.h * T, cx = x + w / 2, k = 0.5 + 0.5 * Math.sin(t * 4)
      c.strokeStyle = `rgba(255,93,108,${0.45 + 0.5 * k})`; c.lineWidth = 3; c.strokeRect(x + 2, y + 6, w - 4, h - 4)
      c.fillStyle = `rgba(255,93,108,${0.12 + 0.18 * k})`; c.fillRect(x + 4, y + 8, w - 8, h - 8)
      c.font = '700 9px "HM Digits", Silkscreen, monospace'; c.textAlign = 'center'; c.fillStyle = '#1a0608'; c.fillRect(cx - 32, y + h + 2, 64, 13)
      c.fillStyle = '#ff5d6c'; c.fillText('TO TURRET', cx, y + h + 12); c.textAlign = 'start'
    }
    { // the Rain Loggia: rain, the odd flash of lightning, a swinging vane, the barometer needle and the thermometer
      const L = ROOM.bath, lx = L.x * T, ly = L.y * T, lw = L.w * T, lh = L.h * T
      if (Math.sin(t * 0.37) > 0.995) { c.fillStyle = '#e8f0ff55'; c.fillRect(lx, ly, lw, lh) } // lightning
      c.strokeStyle = '#a8c8e866'; c.lineWidth = 1; c.beginPath()
      for (let i = 0; i < 90; i++) {
        const rx = lx + ((i * 97 + t * 60) % lw), ry = ly + ((i * 61 + t * 520) % lh)
        c.moveTo(rx, ry); c.lineTo(rx - 3, ry + 12)
      }
      c.stroke()
      const st = L.prop, sx = (st.x + st.w / 2) * T, sy = st.y * T + 14
      const na = -Math.PI / 2 + Math.sin(t * 0.3) * 0.25 - (12 - this.temp) * 0.06 // falling pressure as the days go
      c.strokeStyle = '#1a1208'; c.lineWidth = 2; c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx + Math.cos(na) * 15, sy + Math.sin(na) * 15); c.stroke()
      const va = Math.sin(t * 0.9) * 0.6
      c.strokeStyle = '#2a1a10'; c.lineWidth = 3; c.beginPath(); c.moveTo(sx - Math.cos(va) * 14, sy - 44 - Math.sin(va) * 4); c.lineTo(sx + Math.cos(va) * 14, sy - 44 + Math.sin(va) * 4); c.stroke()
      // the thermometer on the plinth, with today's reading
      const tx = sx - 44, ty = sy - 20
      c.fillStyle = '#e8e0cc'; c.fillRect(tx - 3, ty, 6, 44); c.fillStyle = '#a3192e'; c.fillRect(tx - 1, ty + 44 - this.temp * 3, 2, this.temp * 3); c.beginPath(); c.arc(tx, ty + 46, 5, 0, 7); c.fill()
      c.font = '700 11px "HM Digits", Silkscreen, monospace'; c.fillStyle = '#e8e0cc'; c.fillText(`${this.temp}°C`, tx - 14, ty - 6)
    }
    const P = (id: Area) => ROOM[id].prop
    const O = '#09091a'
    { // the Steward's counter in the Great Hall: a hanging sign, so the shop can be found
      const hp = P('hall'), hx = (hp.x + hp.w / 2) * T, hy = hp.y * T - 30, sway = Math.sin(t * 1.2) * 1.5
      c.fillStyle = '#3a2414'; c.fillRect(hx - 1, hy - 14, 2, 10)
      c.font = '700 9px "HM Digits", Silkscreen, monospace'; const hw = c.measureText('◉ STEWARD · SHOP').width / 2 + 8
      c.fillStyle = '#09091a'; c.fillRect(hx - hw - 2 + sway, hy - 5, hw * 2 + 4, 20); c.fillStyle = '#5a3a1e'; c.fillRect(hx - hw + sway, hy - 3, hw * 2, 16)
      c.textAlign = 'center'; c.fillStyle = '#f2c14e'; c.fillText('◉ STEWARD · SHOP', hx + sway, hy + 8); c.textAlign = 'start'
    }
    // the great bell swings: outlined bronze with a lit flank and a dark mouth
    const b = P('belltower'), bx = (b.x + b.w / 2) * T, by = b.y * T + 6, sw = Math.sin(t * 1.6) * 0.18
    c.save(); c.translate(bx, by); c.rotate(sw)
    const bell = (grow: number, col: string) => { c.fillStyle = col; c.beginPath(); c.moveTo(-14 - grow, 4 - grow); c.lineTo(14 + grow, 4 - grow); c.lineTo(30 + grow, 62 + grow); c.lineTo(-30 - grow, 62 + grow); c.fill() }
    bell(3, O); bell(0, '#b88a3a')
    c.fillStyle = '#e0b860'; c.beginPath(); c.moveTo(-12, 6); c.lineTo(-4, 6); c.lineTo(-10, 60); c.lineTo(-26, 60); c.fill() // lit flank
    c.fillStyle = '#7a5a2a'; c.beginPath(); c.moveTo(6, 6); c.lineTo(14, 6); c.lineTo(30, 60); c.lineTo(16, 60); c.fill() // shadow flank
    c.fillStyle = '#fff1a8'; c.fillRect(-14, 14, 3, 30)
    c.fillStyle = O; c.fillRect(-35, 56, 70, 14); c.fillStyle = '#a8843a'; c.fillRect(-32, 58, 64, 8); c.fillStyle = '#d8b060'; c.fillRect(-32, 58, 30, 2)
    c.fillStyle = O; c.fillRect(-6, 64, 12, 12); c.fillStyle = '#5a4a2a'; c.fillRect(-4, 64, 8, 10) // clapper
    c.restore()
    // the clock face: rim, hour marks, hands, and the pendulum
    const k = P('clock'), kx = (k.x + k.w / 2) * T, ky = k.y * T + 4
    c.fillStyle = O; c.beginPath(); c.arc(kx, ky, 40, 0, 7); c.fill()
    c.fillStyle = '#b88a3a'; c.beginPath(); c.arc(kx, ky, 38, 0, 7); c.fill()
    c.fillStyle = '#e8e0cc'; c.beginPath(); c.arc(kx, ky, 31, 0, 7); c.fill()
    c.fillStyle = '#c8bca0'; c.beginPath(); c.arc(kx + 4, ky + 4, 27, 0, 7); c.fill(); c.fillStyle = '#f4eedc'; c.beginPath(); c.arc(kx - 2, ky - 2, 25, 0, 7); c.fill()
    c.fillStyle = '#3a2a1a'
    for (let h = 0; h < 12; h++) { const a = h * Math.PI / 6; c.fillRect(kx + Math.cos(a) * 26 - 2, ky + Math.sin(a) * 26 - 2, h % 3 ? 3 : 5, h % 3 ? 3 : 5) }
    c.strokeStyle = '#2a1a10'; c.lineWidth = 3; c.beginPath(); c.moveTo(kx, ky); c.lineTo(kx + Math.cos(t * 0.5) * 22, ky + Math.sin(t * 0.5) * 22); c.stroke()
    c.lineWidth = 5; c.beginPath(); c.moveTo(kx, ky); c.lineTo(kx + Math.cos(t * 0.04) * 14, ky + Math.sin(t * 0.04) * 14); c.stroke()
    c.fillStyle = '#b88a3a'; c.fillRect(kx - 3, ky - 3, 6, 6)
    const pd = ROOM.clock.decos.find(o => o.kind === 'pendulum')!
    const px = (pd.x + 0.5) * T, py = pd.y * T, pa = Math.sin(t * 2.4) * 0.35, ex = px + Math.sin(pa) * 70, ey = py + Math.cos(pa) * 70
    c.strokeStyle = O; c.lineWidth = 6; c.beginPath(); c.moveTo(px, py); c.lineTo(ex, ey); c.stroke()
    c.strokeStyle = '#c9a35a'; c.lineWidth = 3; c.stroke()
    c.fillStyle = O; c.beginPath(); c.arc(ex, ey, 13, 0, 7); c.fill()
    c.fillStyle = '#c9a035'; c.beginPath(); c.arc(ex, ey, 10, 0, 7); c.fill()
    c.fillStyle = '#fff1a8'; c.fillRect(ex - 6, ey - 6, 5, 4)
    // ravens on the perch hop, peck and blink
    const rv = P('rookery')
    for (let i = 0; i < 3; i++) {
      const hop = Math.max(0, Math.sin(t * 3 + i * 2)) * 6, peck = Math.sin(t * 5 + i) > 0.85 ? 4 : 0
      const rx = rv.x * T + 30 + i * 40, ry = rv.y * T + 14 - hop
      c.fillStyle = O; c.fillRect(rx - 13, ry - 7, 22, 15); c.fillRect(rx + 2, ry - 13 + peck, 12, 11)
      c.fillStyle = '#1c1c2a'; c.fillRect(rx - 11, ry - 5, 18, 11); c.fillRect(rx + 4, ry - 11 + peck, 8, 7)
      c.fillStyle = '#3a3e5a'; c.fillRect(rx - 11, ry - 5, 10, 2); c.fillRect(rx + 4, ry - 11 + peck, 4, 2) // moonlit feathers
      c.fillStyle = '#2a2a3a'; c.fillRect(rx - 17, ry - 1, 8, 4) // tail
      c.fillStyle = '#e0b040'; c.fillRect(rx + 12, ry - 8 + peck, 6, 3)
      c.fillStyle = (t + i) % 3 < 0.15 ? '#1c1c2a' : '#ff5d6c'; c.fillRect(rx + 8, ry - 9 + peck, 2, 2)
    }
    // ripples in the well, bubbles in the cauldron, sparkles on the Hoard and the ice
    const wl = P('well'), wx = (wl.x + wl.w / 2) * T, wy = (wl.y + wl.h / 2) * T
    c.strokeStyle = '#6fb6f566'; c.lineWidth = 2
    for (let i = 0; i < 2; i++) { const q = (t * 0.5 + i / 2) % 1; c.globalAlpha = 1 - q; c.beginPath(); c.arc(wx, wy, 6 + q * 22, 0, 7); c.stroke() }
    c.globalAlpha = 1
    const cb = ROOM.kitchen.decos.find(o => o.kind === 'cauldron')!
    c.fillStyle = '#6ac46a'
    for (let i = 0; i < 3; i++) { const q = (t * 1.3 + i / 3) % 1; c.fillRect(cb.x * T + 18 + i * 6, cb.y * T + 20 - q * 16, 3, 3) }
    for (const [area, col] of [['vault', '#fff1a8'], ['icehouse', '#ffffff']] as const) {
      const p = P(area)
      for (let i = 0; i < 4; i++) {
        const q = (t * 0.8 + i * 0.27) % 1
        c.globalAlpha = Math.sin(q * Math.PI)
        c.fillStyle = col; c.fillRect(p.x * T + ((i * 53 + Math.floor(t * 0.8 + i * 0.27) * 31) % (p.w * T)), p.y * T + ((i * 29) % (p.h * T)), 3, 3)
      }
      c.globalAlpha = 1
    }
    // fireflies over the rose garden
    const gr = ROOM.garden
    c.fillStyle = '#e8f87a'
    for (let i = 0; i < 14; i++) {
      const fx = (gr.x + 1) * T + ((i * 97 + Math.sin(t * 0.7 + i) * 40) % ((gr.w - 2) * T))
      const fy = (gr.y + 1) * T + ((i * 61 + Math.cos(t * 0.9 + i * 2) * 30) % ((gr.h - 2) * T))
      c.globalAlpha = (Math.sin(t * 3 + i) + 1) / 2
      c.fillRect(fx, fy, 3, 3)
    }
    c.globalAlpha = 1
    this.ambient(c)
  }

  /** The castle breathing: eyes that follow you, dust, mist, drips, bats, snow, coloured light, notes, rats, moths, wind. */
  private ambient(c: CanvasRenderingContext2D) {
    const t = this.t, fl = this.floor, me = this.me, x0 = fl * FW * T, x1 = x0 + FW * T
    const here = (x: number) => x >= x0 && x < x1
    const near = (x: number, y: number, d = 700) => Math.abs(x - me.x) < d && Math.abs(y - me.y) < d
    const decos = (kind: string) => ROOMS.filter(r => r.floor === fl).flatMap(r => r.decos.filter(o => o.kind === kind))
    const roomOn = (id: Area) => ROOM[id].floor === fl && near((ROOM[id].x + ROOM[id].w / 2) * T, (ROOM[id].y + ROOM[id].h / 2) * T, 1200) ? ROOM[id] : null
    const px = (x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), w, h) }
    // painted eyes follow you; after dark they glint red
    for (const e of this.eyes) {
      if (!here(e.x) || !near(e.x, e.y, 420)) continue
      const ox = Math.max(-1, Math.min(1, Math.round((me.x - e.x) / 120))) * 2, oy = me.y > e.y + 60 ? 2 : 0
      for (const ex of [e.x - 2, e.x + 4]) { px(ex - 1, e.y - 1, 4, 4, '#e8e0cc'); px(ex + ox / 2, e.y - 1 + oy / 2, 2, 2, this.night ? '#ff2a3a' : '#140c10') }
    }
    // dust drifting through your torchlight
    for (let i = 0; i < 26; i++) {
      const mx = me.x - 260 + ((i * 137 + t * (6 + i % 4)) % 520), my = me.y - 220 + ((i * 89 + Math.sin(t * 0.4 + i) * 30 + t * 4) % 440)
      c.globalAlpha = 0.25 + 0.25 * Math.sin(t * 1.3 + i); px(mx, my, 2, 2, '#fff1c8')
    }
    c.globalAlpha = 1
    // the cellars: a cold mist rolls along the floor
    if (fl === 0) for (let i = 0; i < 16; i++) {
      const mx = x0 + ((i * 397 + t * 14 * (1 + i % 3)) % (FW * T)), my = (i * 211) % H + Math.sin(t * 0.3 + i) * 20
      if (!near(mx, my, 900)) continue
      c.fillStyle = '#9aa4b012'; c.beginPath(); c.ellipse(mx, my, 160, 36, 0, 0, 7); c.fill()
      c.fillStyle = '#9aa4b00c'; c.beginPath(); c.ellipse(mx + 60, my - 14, 110, 26, 0, 0, 7); c.fill()
    }
    // drips into puddles: a falling bead, then a ring
    for (const p of decos('puddle')) {
      const cx = (p.x + 0.5) * T, cy = (p.y + 0.5) * T, ph = (t * 0.45 + hash(p.x, p.y) / 1000) % 1
      if (!near(cx, cy)) continue
      if (ph < 0.25) px(cx, cy - 120 + ph * 480, 2, 4, '#8fd0ffaa')
      else { const k = (ph - 0.25) / 0.75; c.strokeStyle = `rgba(143,208,255,${0.6 * (1 - k)})`; c.lineWidth = 1.5; c.beginPath(); c.ellipse(cx, cy, 4 + k * 20, 2 + k * 7, 0, 0, 7); c.stroke() }
    }
    // spiders on their webs, climbing up and down a thread
    for (const w of decos('web')) {
      const r = ROOMS.find(q => q.decos.includes(w))!, right = w.x > r.x + r.w / 2, sx = right ? w.x * T + T - 14 : w.x * T + 14, sy = (w.y + 1) * T
      if (!near(sx, sy)) continue
      const drop = 10 + (Math.sin(t * 0.6 + w.x) + 1) * 22
      c.strokeStyle = '#d8d8d866'; c.lineWidth = 1; c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx, sy + drop); c.stroke()
      px(sx - 3, sy + drop - 2, 6, 5, '#111'); for (let l = 0; l < 3; l++) { px(sx - 6, sy + drop - 2 + l * 2, 3, 1, '#111'); px(sx + 3, sy + drop - 2 + l * 2, 3, 1, '#111') }
    }
    // stained glass throws coloured light on the floor
    for (const sg of decos('stained')) {
      const sx = (sg.x + 0.5) * T, sy = (sg.y + 1) * T
      if (!near(sx, sy)) continue
      const k = 0.5 + Math.sin(t * 0.5 + sg.x) * 0.2
      for (let i = 0; i < 3; i++) {
        c.fillStyle = ['#c0392b', '#2980b9', '#f1c40f'][i] + Math.round(k * 34).toString(16).padStart(2, '0')
        c.beginPath(); c.moveTo(sx - 12 + i * 8, sy); c.lineTo(sx - 4 + i * 8, sy); c.lineTo(sx + 20 + i * 18, sy + 150); c.lineTo(sx - 4 + i * 18, sy + 150); c.fill()
      }
    }
    // flags crack in the wind on the walls
    for (const f of decos('flag')) {
      const fx = f.x * T + 13, fy = f.y * T + 10
      if (!near(fx, fy)) continue
      for (let i = 0; i < 12; i++) { const wy = Math.sin(t * 6 - i * 0.6) * (i / 4); px(fx + i * 2, fy + wy, 2, 16, i % 4 < 2 ? MINT : MINT_D) }
    }
    // the clock room's gears turn
    for (const g of decos('gears')) for (let i = 0; i < 2; i++) {
      const gx = g.x * T + 24 + i * 44, gy = g.y * T + 26 + i * 40, a0 = t * (i ? -0.9 : 0.9)
      if (!near(gx, gy)) continue
      for (let k = 0; k < 8; k++) { const a = a0 + k * Math.PI / 4; px(gx + Math.cos(a) * 20 - 3, gy + Math.sin(a) * 20 - 3, 6, 6, '#c9a35a') }
      px(gx + Math.cos(a0) * 10 - 2, gy + Math.sin(a0) * 10 - 2, 4, 4, '#fff1a8')
    }
    // a shine slides across every mirror
    for (const m of decos('mirror')) { const k = (t * 0.3 + m.x * 0.1) % 1.6; if (k < 1) px(m.x * T + 16 + k * 12, m.y * T + 17, 3, 24, '#ffffff33') }
    // steam from the oven and the stew
    for (const o of [...decos('oven'), ...decos('cauldron')]) for (let i = 0; i < 4; i++) {
      const q = (t * 0.4 + i / 4) % 1, ox = (o.x + o.w / 2) * T + Math.sin(t * 2 + i) * 8, oy = o.y * T + 6 - q * 70
      c.globalAlpha = 0.35 * (1 - q); c.fillStyle = '#e8e8f0'; c.beginPath(); c.arc(ox, oy, 6 + q * 10, 0, 7); c.fill()
    }
    c.globalAlpha = 1
    // moths circle the nearest flames
    let moths = 0
    for (const f of this.flames) {
      if (moths >= 6 || !here(f.x) || f.s < 0.5 || Math.hypot(f.x - me.x, f.y - me.y) > 300) continue
      const a = t * (3 + moths) + moths * 2
      px(f.x + Math.cos(a) * 14, f.y - 10 + Math.sin(a * 1.3) * 8, 3, 2, '#e8dcc0')
      moths++
    }
    // bats flit under the belfry and through the crypt, dungeon and tunnels
    for (const id of ['belltower', 'crypt', 'dungeon', 'tunnels'] as Area[]) {
      const r = roomOn(id); if (!r) continue
      for (let i = 0; i < 3; i++) {
        const bx = (r.x + 1) * T + ((Math.sin(t * (0.7 + i * 0.2) + i * 2) + 1) / 2) * (r.w - 2) * T, by = (r.y + 1) * T + ((Math.sin(t * (1.1 + i * 0.3) + i) + 1) / 2) * (r.h - 2) * T
        const flap = Math.sin(t * 22 + i) > 0 ? -3 : 2
        px(bx - 3, by - 2, 6, 5, '#140c18'); px(bx - 11, by + flap - 2, 8, 3, '#1c1424'); px(bx + 3, by + flap - 2, 8, 3, '#1c1424'); px(bx - 2, by - 1, 1, 1, '#ff5d6c'); px(bx + 1, by - 1, 1, 1, '#ff5d6c')
      }
    }
    // rats scurry along the cellar walls
    for (const id of ['tunnels', 'wine', 'landing0'] as Area[]) {
      const r = roomOn(id); if (!r) continue
      for (let i = 0; i < 2; i++) {
        const span = (r.w - 2) * T, q = (t * (60 + i * 25) + i * 400) % (span * 2), dir = q < span ? 1 : -1, rx = (r.x + 1) * T + (dir > 0 ? q : span * 2 - q), ry = (r.y + r.h - 1) * T - 8 - i * (r.h - 3) * T
        px(rx - 6, ry - 3, 12, 6, '#4a4a50'); px(rx + dir * 6, ry - 2, 3, 3, '#5a5a60'); px(rx + dir * 8, ry - 2, 1, 1, '#ff8a9a'); px(rx - dir * 12, ry, 7, 1, '#ff8a9a99')
      }
    }
    // snow inside the ice house
    { const r = roomOn('icehouse'); if (r) for (let i = 0; i < 50; i++) px((r.x + 1) * T + ((i * 97 + Math.sin(t + i) * 12) % ((r.w - 2) * T)), (r.y + 1) * T + ((i * 53 + t * (24 + i % 5 * 6)) % ((r.h - 2) * T)), 2, 2, '#ffffffcc') }
    // butterflies over the rose cloister by day
    { const r = roomOn('garden'); if (r && !this.night) for (let i = 0; i < 5; i++) {
      const bx = (r.x + 1.5) * T + ((Math.sin(t * 0.5 + i * 1.7) + 1) / 2) * (r.w - 3) * T, by = (r.y + 1.5) * T + ((Math.cos(t * 0.7 + i) + 1) / 2) * (r.h - 3) * T, w = Math.abs(Math.sin(t * 14 + i)) * 4 + 1
      px(bx - w, by, w, 4, i % 2 ? '#c9a0e8' : '#f5d76f'); px(bx, by, w, 4, i % 2 ? '#c9a0e8' : '#f5d76f'); px(bx, by, 1, 4, '#1a1208')
    } }
    // notes drift up from the organ
    { const r = roomOn('music'); if (r) for (let i = 0; i < 4; i++) {
      const q = (t * 0.35 + i / 4) % 1, nx = (r.prop.x + 1 + i * 1.3) * T + Math.sin(t * 2 + i) * 10, ny = r.prop.y * T - q * 90
      c.globalAlpha = Math.sin(q * Math.PI); px(nx, ny, 5, 4, '#f2e8d0'); px(nx + 4, ny - 12, 2, 13, '#f2e8d0'); if (i % 2) px(nx + 5, ny - 12, 5, 2, '#f2e8d0')
    } c.globalAlpha = 1 }
    // stars twinkle on the observatory rug, and now and then one falls
    { const r = roomOn('observatory'); if (r) {
      for (let i = 0; i < 12; i++) { c.globalAlpha = (Math.sin(t * 3 + i * 1.9) + 1) / 2; px((r.x + 1.5) * T + (i * 53) % ((r.w - 3) * T), (r.y + 2) * T + (i * 37) % ((r.h - 4) * T), 3, 3, '#ffffff') }
      const q = (t * 0.25) % 1; if (q < 0.15) { const k = q / 0.15; c.globalAlpha = 1 - k; c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.beginPath(); const sx = (r.x + 2) * T + k * 200, sy = (r.y + 2) * T + k * 120; c.moveTo(sx, sy); c.lineTo(sx - 30, sy - 18); c.stroke() }
      c.globalAlpha = 1
    } }
    // now and then a dragon's shadow sweeps over the tower
    if (fl === 3) {
      const q = (t % 41) / 7
      if (q < 1) {
        const dx = x0 - 400 + q * (FW * T + 800), dy = me.y - 260 + q * 420, flap = Math.sin(t * 7) * 0.6
        c.save(); c.translate(dx, dy); c.rotate(0.45); c.fillStyle = '#0000004a'
        c.beginPath(); c.ellipse(0, 0, 70, 16, 0, 0, 7); c.fill(); c.beginPath(); c.ellipse(78, -4, 18, 9, 0, 0, 7); c.fill()
        c.beginPath(); c.moveTo(-60, 0); c.lineTo(-150, 10); c.lineTo(-60, 8); c.fill()
        for (const sy of [-1, 1]) { c.beginPath(); c.moveTo(-10, 0); c.lineTo(20, sy * (90 + flap * 30)); c.lineTo(-40, sy * (120 + flap * 40)); c.lineTo(-30, sy * 10); c.fill() }
        c.restore()
      }
    }
    // in a storm, lightning forks down near you on the tower and outdoors
    if (this.storm && (fl === 3 || ROOM[areaAt(me.x, me.y) ?? 'hall']?.outdoor)) {
      const k = Math.floor(t / 2.7), fr = (t / 2.7) % 1
      if (hash(k, 7) % 3 === 0 && fr < 0.12) {
        let bx = me.x + (hash(k, 3) % 600) - 300, by = me.y - 420
        c.strokeStyle = '#e8f0ff'; c.lineWidth = 3; c.beginPath(); c.moveTo(bx, by)
        for (let i = 0; i < 9; i++) { bx += (hash(k, i) % 60) - 30; by += 48; c.lineTo(bx, by) }
        c.stroke(); c.strokeStyle = '#8fd0ff88'; c.lineWidth = 8; c.stroke()
        c.fillStyle = '#ffffff22'; c.beginPath(); c.arc(bx, by, 60, 0, 7); c.fill()
      }
    }
    // cloud shadows sweep over the roof
    if (fl === 3) for (let i = 0; i < 5; i++) {
      const cx = x0 + ((i * 613 + t * 30) % (FW * T)), cy = (i * 331) % H
      if (!near(cx, cy, 1000)) continue
      c.fillStyle = '#00000018'; c.beginPath(); c.ellipse(cx, cy, 220, 90, 0, 0, 7); c.fill()
    }
  }

  private draw() {
    let c = this.ctx
    const { z } = this.cam, dpr = this.dpr, fl = this.floor
    const vw = this.w / z, vh = this.h / z, x0 = fl * FW * T, x1 = x0 + FW * T
    const tx = vw >= FW * T ? (x0 + x1) / 2 : Math.max(x0 + vw / 2, Math.min(x1 - vw / 2, this.me.x))
    const ty = vh >= H ? H / 2 : Math.max(vh / 2, Math.min(H - vh / 2, this.me.y - this.top / (2 * z))) // centred in the room the HUD leaves
    this.cam.x += (tx - this.cam.x) * 0.12; this.cam.y += (ty - this.cam.y) * 0.12
    const sx = (this.rand() - 0.5) * this.shakeT, sy = (this.rand() - 0.5) * this.shakeT

    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.fillStyle = '#080a07'; c.fillRect(0, 0, this.w, this.h)
    // the world is drawn on a buffer with one pixel per art pixel (2 world px), then scaled up crisp
    const bw = Math.ceil(this.w / (2 * z)) + 2, bh = Math.ceil(this.h / (2 * z)) + 2
    if (this.lo.width !== bw || this.lo.height !== bh) { this.lo.width = bw; this.lo.height = bh }
    const ex = this.w / (4 * z) - (this.cam.x - sx) / 2, ey = this.h / (4 * z) - (this.cam.y - sy) / 2, rx = Math.round(ex), ry = Math.round(ey)
    c = this.lo.getContext('2d')!
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, bw, bh)
    c.setTransform(0.5, 0, 0, 0.5, rx, ry)
    c.imageSmoothingEnabled = false
    c.save(); c.beginPath(); c.rect(x0, 0, FW * T, H); c.clip() // only this floor
    c.drawImage(this.map, 0, 0, W, H)
    for (const f of this.flames) if (f.x >= x0 && f.x < x1) this.flame(c, f.x, f.y, f.s)
    if (this.blue.some(f => f.x >= x0 && f.x < x1)) { c.save(); c.filter = 'hue-rotate(185deg) saturate(1.6) brightness(1.2)'; for (const f of this.blue) this.flame(c, f.x, f.y, f.s); c.restore() }
    this.live(c)
    for (const k of CURIOS) if (k.floor === fl && !this.curioUsed.has(k.id)) { // a twinkle says: something here wants touching
      const q = (Math.sin(this.t * 3 + k.x) + 1) / 2, sx = (k.x + 0.5) * T + 18, sy = k.y * T - 14 - q * 4
      c.fillStyle = `rgba(242,193,78,${0.4 + q * 0.6})`; c.fillRect(sx - 1, sy - 5, 2, 10); c.fillRect(sx - 5, sy - 1, 10, 2)
    }

    // props: used ones dimmed, usable ones get a bobbing marker
    for (const r of ROOMS) {
      if (r.floor !== fl) continue
      const p = r.prop, cx = (p.x + p.w / 2) * T, cy = p.y * T - 18
      if (this.used.has(r.id)) { c.fillStyle = '#00000088'; c.fillRect(p.x * T, p.y * T - 10, p.w * T, p.h * T + 10) }
      else if (this.usable(r.id)) {
        const k = (Math.sin(this.t * 4) + 1) / 2
        c.fillStyle = `rgba(242,193,78,${0.45 + k * 0.45})`
        c.fillRect(cx - 8, cy - 4 + k * 4, 16, 4); c.fillRect(cx - 5, cy + k * 4, 10, 4); c.fillRect(cx - 2, cy + 4 + k * 4, 4, 4)
      }
    }
    // closed stairs / doors you can't use show a small lock
    for (const b of this.bars) for (const i of b.tiles) { // a barred door: planks nailed across, and how long it holds
      const x = (i % COLS) * T, y = Math.floor(i / COLS) * T
      if (floorOf(x) !== fl) continue
      c.fillStyle = '#3a2618'; c.fillRect(x, y + 4, T, T - 8); c.fillStyle = '#7a5434'
      c.fillRect(x - 2, y + 10, T + 4, 9); c.fillRect(x - 2, y + T - 19, T + 4, 9); c.fillStyle = '#b0aab4'; c.fillRect(x + 6, y + 13, 3, 3); c.fillRect(x + T - 9, y + T - 16, 3, 3)
      if (i === b.tiles[1]) { c.fillStyle = '#ff5d6c'; c.font = '10px monospace'; c.fillText(`${Math.ceil(b.until - this.t)}s`, x + T / 2 - 8, y - 4) }
    }
    if (this.floodAreas.length) for (const r of ROOMS) if (r.floor === fl && !this.floodAreas.includes(r.id)) { // the whole floor takes water as the clock runs down
      const lvl = 0.05 + this.floodFrac * 0.25, x0 = r.x * T, y0 = r.y * T, w0 = r.w * T, h0 = r.h * T
      c.fillStyle = `rgba(40,96,170,${lvl})`; c.fillRect(x0, y0, w0, h0)
      c.strokeStyle = `rgba(160,205,255,${0.15 + this.floodFrac * 0.35})`; c.lineWidth = 2; c.beginPath()
      for (let yy = y0 + 18; yy < y0 + h0; yy += 36) for (let xx = x0 + ((yy / 36) % 2) * 24; xx < x0 + w0 - 24; xx += 48) { // ripples drifting across the floor
        const dx = Math.sin(this.t * 1.6 + yy * 0.05 + xx * 0.02) * 8
        c.moveTo(xx + dx, yy); c.quadraticCurveTo(xx + dx + 8, yy - 4, xx + dx + 16, yy)
      }
      c.stroke()
    }
    for (const a of this.floodAreas) { // the Flood: water rising in a station's room until someone reaches it
      const r = ROOM[a]; if (r.floor !== fl) continue
      const k = (Math.sin(this.t * 3) + 1) / 2
      c.fillStyle = `rgba(58,123,213,${0.12 + k * 0.1})`; c.fillRect((r.x + 1) * T, (r.y + 1) * T, (r.w - 2) * T, (r.h - 2) * T)
      c.strokeStyle = `rgba(143,192,255,${0.5 + k * 0.5})`; c.lineWidth = 4; c.strokeRect((r.x + 1) * T, (r.y + 1) * T, (r.w - 2) * T, (r.h - 2) * T)
      c.fillStyle = '#8fc0ff'; c.font = '12px monospace'; c.fillText(a === 'cistern' ? 'TURN THE SLUICE WHEEL' : 'SPLICE THE BELL ROPE', (r.x + 1.5) * T, (r.y + 1) * T - 6)
    }
    if (this.floodHold > 0) { // you, working a station: a ring fills
      c.strokeStyle = '#09091a'; c.lineWidth = 6; c.beginPath(); c.arc(this.me.x, this.me.y - 70, 11, 0, 7); c.stroke()
      c.strokeStyle = '#8fc0ff'; c.lineWidth = 4; c.beginPath(); c.arc(this.me.x, this.me.y - 70, 11, -Math.PI / 2, -Math.PI / 2 + this.floodHold * Math.PI * 2); c.stroke()
    }
    for (const l of LINKS) if (l.floor === fl && l.group.startsWith('hole-')) { // a Hollow passage: a plain hatch; the Hollow see it glow
      const x = l.x * T + 6, y = l.y * T + 8
      c.fillStyle = '#2a1e16'; c.fillRect(x, y, T - 12, T - 16); c.fillStyle = '#5a4030'; for (let i = 0; i < 3; i++) c.fillRect(x + 3, y + 3 + i * 10, T - 18, 6)
      c.fillStyle = '#8a8490'; c.fillRect(x + (T - 12) / 2 - 3, y + T / 2 - 12, 6, 4)
      if (this.access.secret) { c.strokeStyle = `rgba(255,93,108,${0.5 + Math.sin(this.t * 3) * 0.3})`; c.lineWidth = 2; c.strokeRect(x - 2, y - 2, T - 8, T - 12) }
    }
    for (const l of LINKS) if (l.floor === fl && !l.dead && !twin(l)) {
      const ok = l.kind === 'lift' ? true : linkOk(l, partners(l)[0], this.access)
      if (!ok && l.kind !== 'secret') { c.fillStyle = '#ff5d6c'; c.fillRect(l.x * T + 18, l.y * T + 16, 12, 10); c.strokeStyle = '#ff5d6c'; c.lineWidth = 3; c.strokeRect(l.x * T + 20, l.y * T + 8, 8, 10) }
      else if (l.kind !== 'secret') { // a bobbing gold arrow so open stairs and the lift are easy to spot
        const k = Math.abs(Math.sin(this.t * 3)) * 6, ax = (l.x + (LINKS.some(o => o.floor === l.floor && o.kind === l.kind && o.y === l.y && o.x === l.x + 1) ? 1 : 0.5)) * T, ay = l.y * T - 8 - k
        const up = l.kind === 'lift' || partners(l)[0].floor > l.floor
        c.fillStyle = MINT; c.beginPath()
        if (up) { c.moveTo(ax, ay - 12); c.lineTo(ax - 9, ay); c.lineTo(ax + 9, ay) } else { c.moveTo(ax, ay); c.lineTo(ax - 9, ay - 12); c.lineTo(ax + 9, ay - 12) }
        c.fill()
      }
    }

    // exits: every doorway near you glows, with an arrow naming what lies beyond (play-tests couldn't find the ways out)
    if (!this.night || this.nightWalk) for (const w of doorways) {
      const m = w[1], mx = (m.x + 0.5) * T, my = (m.y + 0.5) * T, d = Math.hypot(mx - this.me.x, my - this.me.y)
      if (floorOf(mx) !== fl || d > T * 6 || this.bars.some(b => b.tiles.includes(idx(m.x, m.y)))) continue
      const across = w[0].y === w[1].y // a run along x: you pass through north-south
      const sides = across ? [{ x: m.x, y: m.y - 1 }, { x: m.x, y: m.y + 1 }] : [{ x: m.x - 1, y: m.y }, { x: m.x + 1, y: m.y }]
      const far = sides.sort((p, q) => Math.hypot((q.x + 0.5) * T - this.me.x, (q.y + 0.5) * T - this.me.y) - Math.hypot((p.x + 0.5) * T - this.me.x, (p.y + 0.5) * T - this.me.y))[0]
      const ar = areaGrid[idx(far.x, far.y)] as Area | null, name = ar ? ROOM[ar]?.label.replace(/^The /, '') ?? 'Corridor' : 'Corridor'
      const k = Math.max(0, 1 - d / (T * 6)), x0 = Math.min(...w.map(t => t.x)) * T, y0 = Math.min(...w.map(t => t.y)) * T
      c.globalAlpha = 0.15 + 0.7 * k
      c.strokeStyle = '#f2c14e'; c.lineWidth = 2; c.strokeRect(x0 + 2, y0 + 2, (across ? 3 : 1) * T - 4, (across ? 1 : 3) * T - 4)
      const dx = Math.sign((far.x - m.x)), dy = Math.sign((far.y - m.y)), bob = Math.sin(this.t * 4) * 3
      c.fillStyle = '#f2c14e'; c.beginPath() // a chevron pointing through the door
      c.moveTo(mx + dx * (10 + bob) , my + dy * (10 + bob)); c.lineTo(mx - dy * 7 + dx * bob, my - dx * 7 + dy * bob); c.lineTo(mx + dy * 7 + dx * bob, my + dx * 7 + dy * bob); c.fill()
      if (this.access.secret && d < T * 1.9) { // the Hollow's own hint: this one can be barred (B)
        c.font = '700 9px "HM Digits", Silkscreen, monospace'; c.textAlign = 'center'; const bx = mx - dx * T * 1.2, by = my - dy * T * 1.2 + (across ? 0 : 18)
        c.fillStyle = '#09091acc'; c.fillRect(bx - 30, by - 9, 60, 13); c.fillStyle = '#ff5d6c'; c.fillText('B · BAR IT', bx, by + 1); c.textAlign = 'start'
      }
      if (k > 0.35) {
        c.font = '700 9px "HM Digits", Silkscreen, monospace'; c.textAlign = 'center'
        const lx = mx + dx * T * 1.3, ly = my + dy * T * 1.3 + (across ? 0 : -14), tw = c.measureText(name.toUpperCase()).width + 8
        c.fillStyle = '#09091acc'; c.fillRect(lx - tw / 2, ly - 9, tw, 13); c.fillStyle = '#f2e8d0'; c.fillText(name.toUpperCase(), lx, ly + 1); c.textAlign = 'start'
      }
      c.globalAlpha = 1
    }

    // pickups
    for (const k of this.pickups) {
      if (floorOf(k.x) !== fl) continue
      const b = Math.sin(this.t * 4 + k.x) * 3
      if (k.kind === 'coin' || k.kind === 'purse') { // a pulsing glow so silver can be spotted across a room (play-tests mistook dim coins for dust)
        const a = 0.5 + 0.3 * Math.sin(this.t * 3 + k.x), R = 46 + 6 * Math.sin(this.t * 2 + k.y)
        const gl = c.createRadialGradient(k.x, k.y, 2, k.x, k.y, R)
        gl.addColorStop(0, `rgba(235,245,255,${a})`); gl.addColorStop(0.4, `rgba(170,205,255,${a * 0.45})`); gl.addColorStop(1, 'rgba(170,205,255,0)')
        c.fillStyle = gl; c.fillRect(k.x - R, k.y - R, R * 2, R * 2)
        for (let s = 0; s < 3; s++) { // three motes drift up from it
          const ph = (this.t * 0.7 + s / 3 + k.x * 0.013) % 1, mx = k.x + Math.sin(ph * 6 + s * 2) * 9, my = k.y - 6 - ph * 30
          c.fillStyle = `rgba(235,245,255,${(1 - ph) * 0.9})`; c.fillRect(Math.round(mx) - 1, Math.round(my) - 1, 2, 2)
        }
        const tw = (this.t * 1.3 + k.x * 0.01) % 1.6 // a star twinkles above it every second or two
        if (tw < 0.35) { const s = 3 + 7 * Math.sin(tw / 0.35 * Math.PI), sy = k.y - 24; c.fillStyle = '#ffffff'; c.fillRect(k.x - s, sy - 1, s * 2, 2); c.fillRect(k.x - 1, sy - s, 2, s * 2) }
      }
      if (k.kind === 'coin') { // a polished silver coin, spinning: milled edge, a crowned keyhole struck in relief, light sweeping across
        const sp = this.t * 2.4 + k.y, cs = Math.cos(sp), y0 = k.y - 4 + b, w = Math.max(1.5, 11 * Math.abs(cs)), edge = w < 4
        c.fillStyle = '#00000066'; c.beginPath(); c.ellipse(k.x, k.y + 11, 11, 4, 0, 0, 7); c.fill()
        c.fillStyle = '#4e5868'; c.beginPath(); c.ellipse(k.x + (cs > 0 ? 1.5 : -1.5), y0, w + 1.5, 12, 0, 0, 7); c.fill() // its thickness
        if (edge) { c.fillStyle = '#c9d2de'; c.fillRect(k.x - w, y0 - 11, w * 2, 22); c.fillStyle = '#8a95a6'; for (let i = -10; i < 11; i += 3) c.fillRect(k.x - w, y0 + i, w * 2, 1) } // the milled edge
        else {
          const g = c.createLinearGradient(k.x - w, y0 - 11, k.x + w, y0 + 11), sh = (Math.sin(sp) + 1) / 2 // light moves across as it turns
          g.addColorStop(0, '#9aa6b8'); g.addColorStop(Math.max(0, sh - 0.25), '#e4eaf2'); g.addColorStop(sh, '#ffffff'); g.addColorStop(Math.min(1, sh + 0.25), '#d2dae6'); g.addColorStop(1, '#8a96a8')
          c.fillStyle = g; c.beginPath(); c.ellipse(k.x, y0, w, 11, 0, 0, 7); c.fill()
          c.strokeStyle = '#7f8b9c'; c.lineWidth = 1.5; c.beginPath(); c.ellipse(k.x, y0, w * 0.78, 8.6, 0, 0, 7); c.stroke() // the struck rim
          const f = w / 11 // the device: a keyhole under a crown, squeezed as the coin turns
          c.fillStyle = '#6f7b8e'; c.beginPath(); c.ellipse(k.x, y0 - 1, 2.6 * f, 2.6, 0, 0, 7); c.fill(); c.fillRect(k.x - 1.3 * f, y0, 2.6 * f, 5)
          c.fillRect(k.x - 3.5 * f, y0 - 7, 7 * f, 1.6); for (const d of [-3, 0, 3]) c.fillRect(k.x + d * f - 0.6 * f, y0 - 9, 1.2 * f, 2)
          c.fillStyle = '#ffffff'; c.fillRect(k.x - w * 0.55, y0 - 7, 2, 4); c.fillRect(k.x - w * 0.55 - 1, y0 - 6, 4, 2) // a hard glint
        }
        if (Math.abs(cs) > 0.97) { const s2 = 5; c.fillStyle = '#ffffff'; c.fillRect(k.x + 7 - s2, y0 - 9, s2 * 2, 1.5); c.fillRect(k.x + 7 - 0.75, y0 - 9 - s2, 1.5, s2 * 2) } // a star flashes face-on
      } else if (k.kind === 'purse') { // a fat leather pouch, cinched with a gold cord, silver spilling from its mouth; it shakes harder as you pry
        const pr = k.pry ? Math.min(1, k.pry / PRY) : 0, jig = Math.sin(this.t * (pr ? 30 : 2.2) + k.x) * (pr ? 1.5 + pr * 2 : 1)
        c.save(); c.translate(k.x, k.y); c.rotate(jig * 0.03); c.scale(1.4, 1.4)
        c.fillStyle = '#00000066'; c.beginPath(); c.ellipse(0, 11, 13, 4, 0, 0, 7); c.fill()
        const lg = c.createRadialGradient(-4, -1, 2, 0, 2, 14); lg.addColorStop(0, '#c88a50'); lg.addColorStop(0.55, '#8a5228'); lg.addColorStop(1, '#4a2810')
        c.fillStyle = lg; c.beginPath(); c.moveTo(-5, -6); c.bezierCurveTo(-15, -3, -14, 11, 0, 11); c.bezierCurveTo(14, 11, 15, -3, 5, -6); c.closePath(); c.fill(); c.strokeStyle = '#1a0c04'; c.lineWidth = 1.4; c.stroke() // the belly, outlined so it reads at pixel size
        c.fillStyle = '#ffffff22'; c.beginPath(); c.ellipse(-5, 1, 3, 5, -0.4, 0, 7); c.fill() // leather sheen
        c.fillStyle = '#d8b88a'; for (let i = -3; i <= 3; i++) c.fillRect(i * 3 - 0.5, 8 - Math.abs(i) * 0.6, 1, 1) // stitching
        c.fillStyle = '#5a3418'; c.beginPath(); c.moveTo(-5, -6); c.lineTo(-8, -12); c.lineTo(8, -12); c.lineTo(5, -6); c.closePath(); c.fill(); c.stroke() // the gathered neck
        for (const [cx2, cy2] of [[-4, -13], [1, -15.5], [5, -12.5]]) { // silver showing at the mouth
          c.fillStyle = '#4e5868'; c.beginPath(); c.ellipse(cx2, cy2 + 1, 4, 2.6, 0, 0, 7); c.fill()
          c.fillStyle = '#eef3f9'; c.beginPath(); c.ellipse(cx2, cy2, 3.6, 2.2, 0, 0, 7); c.fill(); c.fillStyle = '#ffffff'; c.fillRect(cx2 - 2, cy2 - 1, 1.5, 1) }
        c.fillStyle = '#e0a83a'; c.fillRect(-7, -7, 14, 2); c.fillStyle = '#ffe08a'; c.fillRect(-7, -7, 14, 1) // the gold cord
        c.fillStyle = '#e0a83a'; c.fillRect(5, -6, 1.5, 6); c.fillRect(4, 0, 3.5, 2.5); c.fillStyle = '#c98a2a'; c.fillRect(4.5, 2.5, 2.5, 1.5) // its tassel
        if ((this.t * 0.8 + k.x * 0.01) % 2 < 0.2) { c.fillStyle = '#ffffff'; c.fillRect(1, -16, 2, 2); c.fillRect(0, -15, 4, 0.8) } // a coin winks
        c.restore()
        if (pr) { // the prying ring: silver, with a bright head
          c.strokeStyle = '#00000088'; c.lineWidth = 5; c.beginPath(); c.arc(k.x, k.y - 28, 8, 0, 7); c.stroke()
          c.strokeStyle = '#dfe6ef'; c.lineWidth = 3; c.beginPath(); c.arc(k.x, k.y - 28, 8, -Math.PI / 2, -Math.PI / 2 + pr * Math.PI * 2); c.stroke()
          const an = -Math.PI / 2 + pr * Math.PI * 2; c.fillStyle = '#ffffff'; c.fillRect(k.x + Math.cos(an) * 8 - 1.5, k.y - 28 + Math.sin(an) * 8 - 1.5, 3, 3)
        }
      } else if (k.kind === 'candle') {
        c.fillStyle = '#00000055'; c.beginPath(); c.ellipse(k.x, k.y + 10, 8, 3, 0, 0, 7); c.fill()
        c.fillStyle = '#7a1e2e'; c.fillRect(k.x - 4, k.y - 8, 8, 18)
        this.flame(c, k.x, k.y - 8, 0.8)
      } else if (k.kind === 'gnome') { // red hat, white beard, guilty smile
        c.fillStyle = '#00000055'; c.beginPath(); c.ellipse(k.x, k.y + 12, 9, 3, 0, 0, 7); c.fill()
        c.fillStyle = '#2a5a9a'; c.fillRect(k.x - 7, k.y, 14, 12); c.fillStyle = '#f2e8d0'; c.fillRect(k.x - 6, k.y - 6, 12, 10)
        c.fillStyle = '#e8b890'; c.fillRect(k.x - 4, k.y - 10, 8, 5); c.fillStyle = '#ff9a8a'; c.fillRect(k.x - 1, k.y - 8, 3, 3)
        c.fillStyle = '#c0283a'; c.beginPath(); c.moveTo(k.x - 8, k.y - 10); c.lineTo(k.x + 8, k.y - 10); c.lineTo(k.x + 3 + Math.sin(this.t * 3) * 2, k.y - 28); c.fill()
        c.fillStyle = '#4a3a2a'; c.fillRect(k.x - 7, k.y + 11, 5, 3); c.fillRect(k.x + 2, k.y + 11, 5, 3)
      } else {
        c.fillStyle = '#e8dcc0'; c.fillRect(k.x - 9, k.y - 12 + b, 18, 22)
        c.fillStyle = '#8a7a5a'; for (let i = 0; i < 4; i++) c.fillRect(k.x - 6, k.y - 8 + b + i * 5, 12, 1)
        c.fillStyle = `rgba(255,241,168,${0.5 + Math.sin(this.t * 6) * 0.5})`; c.fillRect(k.x + 8, k.y - 16 + b, 3, 3); c.fillRect(k.x - 12, k.y + 4 + b, 2, 2)
      }
    }

    for (const d of this.bodies) if (floorOf(d.x) === fl) { // where a guest fell by day: they stay until dusk
      c.fillStyle = '#5a0a12aa'; c.beginPath(); c.ellipse(d.x + 4, d.y + 6, 16, 6, 0, 0, 7); c.fill()
      c.fillStyle = d.color; c.fillRect(d.x - 12, d.y - 2, 22, 9); c.fillStyle = '#e8c8a0'; c.fillRect(d.x + 10, d.y - 1, 7, 7)
      c.fillStyle = '#1a1210'; c.fillRect(d.x - 14, d.y + 1, 3, 5)
    }

    // guests on this floor, sorted by depth; only the ones in your light are drawn
    const myArea = areaAt(this.me.x, this.me.y)
    const myRoom = chamberAt(this.me.x, this.me.y), shut = (x: number, y: number) => { const k = chamberAt(x, y); return k >= 0 && k !== myRoom }
    const list: Actor[] = [...this.actors.values()].filter(a => !a.hidden && floorOf(a.x) === fl && (a.isYou || !this.night || this.nightWalk) && (a.isYou || !shut(a.x, a.y)))
    for (const n of this.npcs) if (floorOf(n.x) === fl && (!this.night || this.nightWalk || n.watcher)) list.push(n)
    for (const a of list) {
      const inLight = a.isYou || this.lightsUp || ('watcher' in a && (a as Npc).watcher && this.night) || this.ghost || (Math.hypot(a.x - this.me.x, a.y - this.me.y) < this.light * 0.85 && (areaAt(a.x, a.y) === myArea || this.nightWalk))
      a.seen += ((inLight ? 1 : 0) - a.seen) * 0.15
    }
    if (this.nightWalk) {
      for (const h of HIDES) if (h.floor === fl) { // hiding spots glint faintly after dark
        const k = (Math.sin(this.t * 2 + h.x) + 1) / 2
        c.fillStyle = `rgba(143,208,255,${0.12 + k * 0.12})`; c.fillRect(h.x * T + 6, h.y * T + 6, T - 12, T - 12)
        c.fillStyle = '#8fd0ff'; c.fillRect(h.x * T + 20, h.y * T + 20, 8, 8)
      }
      for (const a of list) if ((this.creepers.has(a.id) || ('watcher' in a && (a as Npc).watcher)) && a.seen > 0.02) { // each guest's sight cone, red once they have seen you
        const ang = Math.atan2(a.dy, a.dx), hot = this.caughtBy.has(a.id), reach = 'watcher' in a ? SIGHT * 1.3 : SIGHT // staff see further
        const gr = c.createRadialGradient(a.x, a.y, 10, a.x, a.y, reach)
        gr.addColorStop(0, hot ? '#ff5d6c88' : '#ffb43a55'); gr.addColorStop(1, '#ff5d6c00')
        c.globalAlpha = a.seen; c.fillStyle = gr
        c.beginPath(); c.moveTo(a.x, a.y); c.arc(a.x, a.y, reach, ang - CONE, ang + CONE); c.closePath(); c.fill(); c.globalAlpha = 1
        c.strokeStyle = hot ? '#ff5d6c' : '#ffb43a'; c.lineWidth = 2; c.globalAlpha = a.seen * 0.7; c.stroke(); c.globalAlpha = 1
      }
      // your noise: anyone inside this ring hears you, whichever way they face (sneak to shrink it)
      if (this.me && !this.hiding && this.noise > 40) {
        c.strokeStyle = this.noise >= 300 ? '#ff5d6c88' : '#f2c14e66'; c.lineWidth = 2; c.setLineDash([6, 6])
        c.beginPath(); c.arc(this.me.x, this.me.y, this.noise, 0, 7); c.stroke(); c.setLineDash([])
      }
    }
    for (let i = 0; i < CHAMBERS; i++) if (i !== myRoom) this.chamberFront(c, i, fl, [...this.actors.values()].some(a => !a.hidden && !a.isYou && chamberAt(a.x, a.y) === i))
    list.sort((a, b) => a.isYou ? 1 : b.isYou ? -1 : a.y - b.y)
    if (this.night) {
      for (const id of this.away) { // every bed looks slept in: back in bed and still, they sleep again
        const a = this.actors.get(id), b = bedSpot(id)
        if (!a || a.hidden) continue
        if (!a.moving && Math.hypot(a.x - b.x, a.y - b.y) < 10) { this.away.delete(id); this.sleepers.add(id); continue }
        if (floorOf(b.x) === this.floor) this.lying(c, a, b.x, b.y)
      }
    }
    for (const a of list) if (a.seen > 0.02) { c.globalAlpha = a.seen * (a.isYou && this.hiding ? 0.3 : 1); this.drawActor(c, a); c.globalAlpha = 1 }

    for (const r of this.reacts) { // light shafts and rings from finished tasks
      const k = r.t / 1.2, a = Math.max(0, 1 - k)
      const gr = c.createLinearGradient(0, r.y - 260, 0, r.y + 30)
      gr.addColorStop(0, r.col + '00'); gr.addColorStop(0.7, r.col + Math.round(a * 120).toString(16).padStart(2, '0')); gr.addColorStop(1, r.col + '00')
      c.fillStyle = gr; c.fillRect(r.x - r.w / 2 - 10 + k * 10, r.y - 260, r.w + 20 - k * 20, 290)
      c.strokeStyle = r.col; c.globalAlpha = a; c.lineWidth = 4
      for (const off of [0, 0.25]) { const rr = Math.max(0, k - off) * 180; if (rr > 0) { c.beginPath(); c.ellipse(r.x, r.y + 20, rr, rr * 0.45, 0, 0, 7); c.stroke() } }
      c.globalAlpha = 1
    }

    // particles and floating numbers
    for (const p of this.parts) {
      const k = 1 - p.life / p.max
      c.globalAlpha = Math.min(1, k * 2)
      if (p.text) { c.font = '700 16px "HM Digits", Silkscreen, monospace'; c.textAlign = 'center'; c.fillStyle = '#000'; c.fillText(p.text, p.x + 2, p.y + 2); c.fillStyle = p.col; c.fillText(p.text, p.x, p.y); c.textAlign = 'start' }
      else { c.fillStyle = p.col; c.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size) }
    }
    c.globalAlpha = 1
    c.restore()
    c = this.ctx
    c.setTransform(1, 0, 0, 1, 0, 0); c.imageSmoothingEnabled = false
    const k = 2 * z * dpr
    c.drawImage(this.lo, (ex - rx) * k, (ey - ry) * k, bw * k, bh * k)

    // darkness, with your torch, the fires and the moon cut out of it
    const f = this.fog.getContext('2d')!
    f.setTransform(1, 0, 0, 1, 0, 0)
    f.globalCompositeOperation = 'source-over'
    f.clearRect(0, 0, this.fog.width, this.fog.height)
    f.fillStyle = `rgba(4,7,4,${this.lightsUp ? 0.22 : this.night ? (this.moon === 4 ? 0.85 : 0.93) : this.ghost ? 0.55 : 0.8})`
    f.fillRect(0, 0, this.fog.width, this.fog.height)
    f.globalCompositeOperation = 'destination-out'
    const view = (wx: number, wy: number, pad: number) => { const s = this.toScreen(wx, wy); return s.x > -pad && s.y > -pad && s.x < this.w + pad && s.y < this.h + pad }
    const hole = (wx: number, wy: number, rad: number, a = 1) => {
      if (!view(wx, wy, rad * z)) return
      const s = this.toScreen(wx, wy), X = s.x * dpr, Y = s.y * dpr, Rr = rad * z * dpr
      const g = f.createRadialGradient(X, Y, Rr * 0.15, X, Y, Rr)
      g.addColorStop(0, `rgba(0,0,0,${a})`); g.addColorStop(0.55, `rgba(0,0,0,${a * 0.85})`); g.addColorStop(1, 'rgba(0,0,0,0)')
      f.fillStyle = g; f.fillRect(X - Rr, Y - Rr, Rr * 2, Rr * 2)
    }
    if (!this.me.hidden) hole(this.me.x, this.me.y - 10, this.light * (1 + Math.sin(this.t * 9) * 0.015))
    for (const fl2 of this.flames) if (fl2.x >= x0 && fl2.x < x1) hole(fl2.x, fl2.y + 10, 44 + fl2.s * 14, 0.8)
    for (const wdw of this.windows) if (wdw.x >= x0 && wdw.x < x1) hole(wdw.x, wdw.y + 20, 60, 0.45)
    for (const b of this.blue) if (b.x >= x0 && b.x < x1) hole(b.x, b.y + 10, 70, 0.8)
    for (const n of this.npcs) if (n.kind === 'wizard' && floorOf(n.x) === fl && (!this.night || this.nightWalk)) hole(n.x + n.face * 14, n.y - 34, 120, 0.85) // Merrow's staff lights his way
    for (const k of this.pickups) if (k.kind === 'candle' && floorOf(k.x) === fl) hole(k.x, k.y - 6, 60, 0.7)
    if (fl === 1) { const g = ROOM.garden; hole((g.x + g.w / 2) * T, (g.y + g.h / 2) * T, 300, 0.5) } // moonlight on the roses
    if (fl === 3) { const g = ROOM.battlements; hole((g.x + g.w / 2) * T, (g.y + g.h / 2) * T, 380, 0.5) }
    c.setTransform(1, 0, 0, 1, 0, 0)
    if (this.fog.width && this.fog.height) c.drawImage(this.fog, 0, 0) // a hidden tab can size the canvas to 0

    // warm firelight on top of the dark
    c.globalCompositeOperation = 'lighter'
    const glow = (wx: number, wy: number, rad: number, col: string) => {
      if (!view(wx, wy, rad * z)) return
      const s = this.toScreen(wx, wy), X = s.x * dpr, Y = s.y * dpr, Rr = rad * z * dpr
      const g2 = c.createRadialGradient(X, Y, 0, X, Y, Rr)
      g2.addColorStop(0, col); g2.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = g2; c.fillRect(X - Rr, Y - Rr, Rr * 2, Rr * 2)
    }
    const flick = 1 + Math.sin(this.t * 11) * 0.06
    for (const fl2 of this.flames) if (fl2.x >= x0 && fl2.x < x1) glow(fl2.x, fl2.y, (36 + fl2.s * 24) * flick, `rgba(255,150,50,${0.1 + fl2.s * 0.05})`)
    for (const wdw of this.windows) if (wdw.x >= x0 && wdw.x < x1) glow(wdw.x, wdw.y + 14, 50, this.moon === 5 && this.night ? 'rgba(255,60,70,0.14)' : 'rgba(110,150,255,0.10)')
    for (const b of this.blue) if (b.x >= x0 && b.x < x1) glow(b.x, b.y, 70, 'rgba(80,170,255,0.22)')
    for (const n of this.npcs) if (n.kind === 'wizard' && floorOf(n.x) === fl && (!this.night || this.nightWalk)) glow(n.x + n.face * 14, n.y - 34, 90, 'rgba(160,210,255,0.18)')
    for (const d of doorTiles) { const dx = (d.x + 0.5) * T; if (dx >= x0 && dx < x1 && grid[idx(d.x, d.y)] !== LOCKED) glow(dx, (d.y + 0.5) * T, 46, 'rgba(255,210,120,0.16)') }
    for (const l of LINKS) { const lx = (l.x + 0.5) * T; if (!l.dead && l.kind !== 'secret' && lx >= x0 && lx < x1) glow(lx, (l.y + 0.5) * T, 60, 'rgba(255,220,140,0.2)') }
    if (!this.me.hidden) glow(this.me.x, this.me.y - 10, 150 * flick, this.ghost ? 'rgba(140,220,255,0.10)' : 'rgba(255,150,50,0.07)')
    c.globalCompositeOperation = 'source-over'

    // storm lightning, effect flashes, floor fade
    if (this.night && this.moon === 5) { c.fillStyle = '#ff1a2a1c'; c.fillRect(0, 0, this.canvas.width, this.canvas.height) } // blood moon
    if (this.storm && !this.calm && Math.sin(this.t * 0.9) > 0.995 && this.me && (floorOf(this.me.x) === 3 || ROOM[areaAt(this.me.x, this.me.y) ?? 'hall']?.outdoor)) { c.fillStyle = '#dfe8ff1c'; c.fillRect(0, 0, this.canvas.width, this.canvas.height) } // lightning: only where you see the sky, and soft
    if (this.flashT > 0) { c.globalAlpha = this.flashT * 0.5; c.fillStyle = this.flashCol; c.fillRect(0, 0, this.canvas.width, this.canvas.height); c.globalAlpha = 1 }

    // labels on top of the dark
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    if ((!this.night && !this.lightsUp || this.nightWalk) && !this.paused && !this.ghost && this.me) this.pointer(c)
    c.textAlign = 'center'
    c.font = '700 11px "HM Digits", Silkscreen, monospace'
    for (const a of list) {
      if (a.seen < 0.3 || a.isYou) continue
      const s = this.toScreen(a.x, a.y - 58)
      c.globalAlpha = a.seen
      if ('kind' in a && (a as Npc).sayT > 0) this.bubble(c, s.x, s.y - 18, (a as Npc).text, spirit((a as Npc).kind) ? '#c9e8ff' : '#f2e8d0')
      else if (a.say && (a.sayFor ?? 0) > 0) this.bubble(c, s.x, s.y - 18, a.say, '#f2e8d0')
      const label = (('kind' in a) ? a.name : this.nameOf(a.id) ?? a.name).toUpperCase()
      const tw = c.measureText(label).width + 10
      if ('kind' in a) { // staff: a plain grey badge, so nobody mistakes them for a guest
        c.font = '700 9px "HM Digits", Silkscreen, monospace'; const sw2 = c.measureText(label).width + 8
        c.fillStyle = '#1c1c22cc'; c.fillRect(s.x - sw2 / 2, s.y - 9, sw2, 12)
        c.fillStyle = '#8a8a96'; c.fillText(label, s.x, s.y); c.font = '700 11px "HM Digits", Silkscreen, monospace'
      } else { // guests: a plate edged in their colour, with a colour pip
        c.fillStyle = '#140e08e6'; c.fillRect(s.x - tw / 2 - 8, s.y - 12, tw + 8, 16)
        c.strokeStyle = a.color; c.lineWidth = 2; c.strokeRect(s.x - tw / 2 - 8, s.y - 12, tw + 8, 16)
        c.fillStyle = a.color; c.fillRect(s.x - tw / 2 - 4, s.y - 7, 6, 6)
        c.fillStyle = '#f1e9dc'; c.fillText(label, s.x + 4, s.y)
      }
      c.globalAlpha = 1
    }
    c.font = '700 10px "HM Digits", Silkscreen, monospace'
    for (const l of LINKS) if (l.floor === fl && l.kind !== 'secret' && !l.dead && !twin(l)) {
      const to = l.kind === 'lift' ? 'LIFT' : `${partners(l)[0].floor > l.floor ? '▲' : '▼'} ${l.kind === 'chute' ? 'CHUTE · ' : ''}${FLOOR_LABEL[partners(l)[0].floor]}`
      const s = this.toScreen((l.x + (LINKS.some(o => o.floor === l.floor && o.kind === l.kind && o.y === l.y && o.x === l.x + 1) ? 1 : 0.5)) * T, l.y * T - 30), tw = c.measureText(to).width + 8
      c.fillStyle = '#140e08cc'; c.fillRect(s.x - tw / 2, s.y - 11, tw, 14)
      c.fillStyle = MINT; c.fillText(to, s.x, s.y)
    }
    if (this.near && !this.paused) {
      const p = this.near.prop, s = this.toScreen((p.x + p.w / 2) * T, p.y * T - 34)
      const txt = `E · ${p.verb}`
      c.font = '700 12px "HM Digits", Silkscreen, monospace'
      const tw = c.measureText(txt).width + 18
      c.fillStyle = INK; c.fillRect(s.x - tw / 2 - 2, s.y - 18, tw + 4, 26)
      c.fillStyle = MINT; c.fillRect(s.x - tw / 2, s.y - 16, tw, 22)
      c.fillStyle = INK; c.fillText(txt, s.x, s.y)
    }
    if (this.curio && !this.near && !this.paused) {
      const cat = this.curio.id.startsWith('cat:') ? this.npcs.find(n => `cat:${n.id}` === this.curio!.id) : null
      const s = cat ? this.toScreen(cat.x, cat.y - 44) : this.toScreen((this.curio.x + 0.5) * T, this.curio.y * T - 34), txt = `E · ${this.curio.verb}`
      c.font = '700 12px "HM Digits", Silkscreen, monospace'; c.textAlign = 'center'
      const tw = c.measureText(txt).width + 18
      c.fillStyle = INK; c.fillRect(s.x - tw / 2 - 2, s.y - 18, tw + 4, 26); c.fillStyle = '#c9a0e8'; c.fillRect(s.x - tw / 2, s.y - 16, tw, 22); c.fillStyle = INK; c.fillText(txt, s.x, s.y)
    }
    if (this.stick) {
      c.strokeStyle = '#f2c14e55'; c.lineWidth = 2
      c.beginPath(); c.arc(this.stick.ox, this.stick.oy, 50, 0, 7); c.stroke()
      const dx = this.stick.x - this.stick.ox, dy = this.stick.y - this.stick.oy, m = Math.min(50, Math.hypot(dx, dy)) / (Math.hypot(dx, dy) || 1)
      c.fillStyle = '#f2c14e88'; c.beginPath(); c.arc(this.stick.ox + dx * m, this.stick.oy + dy * m, 20, 0, 7); c.fill()
    }
    if (this.touch && !this.stick && this.w < 860) { // a resting move pad, so a phone player knows to drag
      const px = this.w - 74, py = this.h - 150
      c.strokeStyle = '#f2c14e44'; c.lineWidth = 2; c.beginPath(); c.arc(px, py, 44, 0, 7); c.stroke()
      c.fillStyle = '#f2c14e33'; c.beginPath(); c.arc(px, py, 18, 0, 7); c.fill()
      c.font = '700 9px "HM Digits", Silkscreen, monospace'; c.fillStyle = '#f2c14ebb'; c.textAlign = 'center'; c.fillText('DRAG TO WALK', px, py + 62); c.textAlign = 'start'
    }
    if (this.w < 640) { if (this.rideFx) this.drawRide(c, this.rideFx) } else { // phones: no minimap (the M map is a tap away)
    // minimap of this floor
    const fwpx = FW * T, ms = Math.min(170, this.w * 0.3) / fwpx, mw = fwpx * ms, mh = H * ms, mx = this.w - mw - 12, my = this.h - mh - 12
    c.globalAlpha = 0.9
    c.fillStyle = INK; c.fillRect(mx - 3, my - 3, mw + 6, mh + 6)
    c.imageSmoothingEnabled = true
    c.drawImage(this.map, x0 / 2, 0, fwpx / 2, H / 2, mx, my, mw, mh)
    c.imageSmoothingEnabled = false
    c.globalAlpha = 1
    c.strokeStyle = '#3a2e22'; c.lineWidth = 2; c.strokeRect(mx - 3, my - 3, mw + 6, mh + 6)
    c.font = '700 10px "HM Digits", Silkscreen, monospace'; c.fillStyle = MINT; c.textAlign = 'start'; c.fillText(FLOOR_LABEL[fl], mx, my - 8)
    this.dots(c, mx - x0 * ms, my, ms, 3, fl)
    if (this.rideFx) this.drawRide(c, this.rideFx)
    }
    if (this.fade.t > 0) {
      c.globalAlpha = Math.min(1, this.fade.t * 1.6)
      c.fillStyle = '#080a07'; c.fillRect(0, 0, this.w, this.h)
      c.globalAlpha = Math.min(1, this.fade.t * 2)
      c.textAlign = 'center'; c.font = '700 28px "HM Digits", Silkscreen, monospace'; c.fillStyle = MINT
      c.fillText(this.fade.label, this.w / 2, this.h / 2)
      c.globalAlpha = 1; c.textAlign = 'start'
    }
    c.textAlign = 'start'
  }

  /** You (and, while the spyglass lasts, everyone) as dots on a scaled map. */
  /** A speech bubble with a tail, wrapped to a few short lines. */
  /** A compass beside you: by day toward the nearest room task or red candle; on a night walk, up the stairs to the Turret door. */
  private pointer(c: CanvasRenderingContext2D) {
    const me = this.me, f = this.floor
    let goals: { x: number; y: number; what: string }[]
    if (this.nightWalk) goals = f === 3 ? [{ x: (3 * FW + 42.5) * T, y: 4 * T, what: 'Turret door' }]
      : LINKS.filter(l => l.floor === f && l.kind === 'stair' && !l.dead && partners(l)[0].floor > f).map(l => ({ x: (l.x + 0.5) * T, y: (l.y + 0.5) * T, what: 'Stairs up' }))
    else {
      const gd = this.guidePath() // your next task, along the real way there (stairs included), on any floor
      goals = gd ? [{ ...this.ahead(gd.path), what: gd.what }] : this.pickups.filter(k => k.kind === 'candle' && floorOf(k.x) === f).map(k => ({ x: k.x, y: k.y, what: 'Ritual candle' }))
      if (gd && !gd.path.length) return // you're there
    }
    if (!goals.length) return
    const g = goals.reduce((m, o) => Math.hypot(o.x - me.x, o.y - me.y) < Math.hypot(m.x - me.x, m.y - me.y) ? o : m)
    if (Math.hypot(g.x - me.x, g.y - me.y) < T * 1.5) return // you're there
    const s = this.toScreen(me.x, me.y - 20), a = Math.atan2(g.y - me.y, g.x - me.x), r = 58 * this.cam.z
    const ax = s.x + Math.cos(a) * r, ay = s.y + Math.sin(a) * r
    c.save(); c.translate(ax, ay); c.rotate(a)
    const pulse = 1 + Math.sin(this.t * 6) * 0.08; c.scale(pulse, pulse)
    c.fillStyle = '#06120f'; c.beginPath(); c.moveTo(28, 0); c.lineTo(-16, -20); c.lineTo(-6, 0); c.lineTo(-16, 20); c.fill()
    c.fillStyle = '#5ee6c8'; c.beginPath(); c.moveTo(22, 0); c.lineTo(-11, -14); c.lineTo(-3, 0); c.lineTo(-11, 14); c.fill()
    c.fillStyle = '#c8fff0'; c.beginPath(); c.moveTo(22, 0); c.lineTo(-11, -14); c.lineTo(-6, -4); c.fill()
    c.restore()
    c.font = '700 10px "HM Digits", Silkscreen, monospace'; c.textAlign = 'center'
    c.font = '700 12px "HM Digits", Silkscreen, monospace'
    const tx = s.x + Math.cos(a) * (r + 40), ty = s.y + Math.sin(a) * (r + 30) + 4, label = g.what.toUpperCase(), tw = c.measureText(label).width + 10
    c.fillStyle = '#06120fdd'; c.fillRect(tx - tw / 2, ty - 12, tw, 17); c.fillStyle = '#5ee6c8'; c.fillText(label, tx, ty)
  }

  private guide: { at: number; path: { x: number; y: number }[]; what: string } | null = null
  /** Where a task is done: the floor tile in front of its station (or the middle of the room). */
  taskSpot(id: string) {
    const r = ROOMS.find(q => q.id === id)!, p = r.prop, cx = p.x + p.w / 2
    // the first open tile beside the station, below it first: the room's middle (the old fallback) left you out of E range
    const ring: [number, number][] = [[cx, p.y + p.h + 0.5], [cx, p.y - 0.5], [p.x - 0.5, p.y + p.h / 2], [p.x + p.w + 0.5, p.y + p.h / 2]]
    for (let i = 0; i < p.w; i++) ring.push([p.x + i + 0.5, p.y + p.h + 0.5], [p.x + i + 0.5, p.y - 0.5])
    const spot = ring.map(([tx, ty]) => ({ x: tx * T, y: ty * T })).find(q => !solidAt(q.x, q.y, this.access))
    return spot ?? randomPointIn(r.id as Area, () => 0.5)
  }
  /** The shortest walk to any task you still have, recomputed twice a second. */
  guidePath() {
    if (this.guide && this.t - this.guide.at < 0.5) return this.guide.path.length || this.guide.what ? this.guide : null
    const me = this.me
    let best: { path: { x: number; y: number }[]; what: string } | null = null
    if (this.floodGuide) for (const a of this.floodAreas) { // a flood outranks every task: the nearest unworked station
      const sp = this.taskSpot(a), here = areaAt(me.x, me.y) === a, path = here ? [] : findPath(me.x, me.y, sp.x, sp.y, this.access)
      if ((here || path.length) && (!best || path.length < best.path.length)) best = { path, what: here ? 'Stand still: work the station' : `FLOOD · ${ROOM[a].label}` }
    }
    if (!best && this.carrying) { // a pocketed candle only counts once it burns on the altar, so that comes first
      const sp = this.taskSpot('turret'), here = areaAt(me.x, me.y) === 'turret'
      const path = here ? [] : findPath(me.x, me.y, sp.x, sp.y, this.access)
      if (here || path.length) best = { path, what: here ? 'Light them: E at the altar' : `Altar · ${this.carrying} candle${this.carrying > 1 ? 's' : ''}` }
    }
    if (!best && this.huntCandles) for (const k of this.pickups) { // play-test #8: a Hollow found one candle in five days, so the kill never came
      if (k.kind !== 'candle') continue
      const path = findPath(me.x, me.y, k.x, k.y, this.access)
      if (path.length && (!best || path.length < best.path.length)) best = { path, what: floorOf(k.x) === this.floor ? 'Red candle' : `Red candle · ${FLOOR_LABEL[floorOf(k.x)]}` }
    }
    if (!best) for (const r of ROOMS) {
      if (NOT_TASKS.includes(r.id) || this.used.has(r.id) || !this.usable(r.id)) continue
      const sp = this.taskSpot(r.id), here = areaAt(me.x, me.y) === r.id && propDist(r, me.x, me.y) < USE_DIST
      const path = here ? [] : findPath(me.x, me.y, sp.x, sp.y, this.access)
      if (!here && !path.length) continue
      if (!best || path.length < best.path.length) best = { path, what: here || areaAt(me.x, me.y) === r.id ? `Task: ${r.prop.verb}` : r.floor === this.floor ? r.label : `${r.label} · ${FLOOR_LABEL[r.floor]}` }
    }
    this.guide = { at: this.t, path: best?.path ?? [], what: best?.what ?? '' }
    return best
  }
  /** A point a few steps along a path, or the stair/door you must take first. */
  private ahead(p: { x: number; y: number }[]) {
    let q = { x: this.me.x, y: this.me.y }
    for (const w of p.slice(0, 5)) { if (Math.hypot(w.x - q.x, w.y - q.y) > T * 2.5) return q; q = w }
    return q
  }
  /** G, or a tap on a task: walk to your nearest task (or to that one). */
  walkToTask(id?: string) {
    if (id) { const sp = this.taskSpot(id); return this.goTo(sp.x, sp.y) }
    this.guide = null
    const gd = this.guidePath()
    if (gd?.path.length) this.auto = [...gd.path]
    return !!gd?.path.length
  }

  private bubble(c: CanvasRenderingContext2D, x: number, y: number, text: string, col: string) {
    c.save(); c.font = '400 12px "Pixelify Sans", monospace'; c.textAlign = 'center'
    const words = text.split(' '), lines: string[] = []
    for (const w of words) { const l = lines[lines.length - 1]; if (l && c.measureText(l + ' ' + w).width < 200) lines[lines.length - 1] = l + ' ' + w; else lines.push(w) }
    const bw = Math.max(...lines.map(l => c.measureText(l).width)) + 16, bh = lines.length * 15 + 8, bx = x - bw / 2, by = y - bh
    c.fillStyle = '#000'; c.fillRect(bx - 2, by - 2, bw + 4, bh + 4)
    c.fillStyle = col; c.fillRect(bx, by, bw, bh); c.fillRect(x - 4, y, 8, 4); c.fillRect(x - 2, y + 4, 4, 3)
    c.fillStyle = '#1a1208'; lines.forEach((l, i) => c.fillText(l, x, by + 15 + i * 15))
    c.restore()
  }

  /** The lift ride, drawn over the screen: brick shaft walls, passing floor slabs, the cage and a brass dial. */
  private drawRide(c: CanvasRenderingContext2D, r: { t: number; dur: number; from: number; to: Link }) {
    const W2 = this.w, H2 = this.h, cx = W2 / 2, k = Math.min(1, r.t / r.dur)
    const ease = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2, pos = r.from + (r.to.floor - r.from) * ease // floors, fractional
    const P = 8, sw = Math.min(360, W2 * 0.6), sx = cx - sw / 2
    const fade = Math.min(1, r.t * 4, (r.dur - r.t) * 4)
    c.globalAlpha = fade
    c.fillStyle = '#07080a'; c.fillRect(0, 0, W2, H2)
    const scroll = pos * H2 * 0.9 // a floor's height on screen
    const RH = P * 3, shift = Math.floor(scroll / RH), off = scroll - shift * RH
    for (let row = -2; row < H2 / RH + 2; row++) { // shaft bricks, scrolling as you move
      const y = row * RH + off, n = row - shift
      for (const side of [0, 1]) {
        const bx = side ? sx + sw : 0, bw = side ? W2 - sx - sw : sx
        for (let b = (n & 1) * P * 2 - P * 4; b < bw; b += P * 4) { c.fillStyle = (n * 7 + b) % 3 ? '#2a2620' : '#332e26'; c.fillRect(bx + b, y, P * 4 - 2, RH - 2) }
      }
    }
    for (let f = 0; f < 4; f++) { // each floor's slab and lit doorway slides past
      const y = H2 / 2 + (pos - f) * H2 * 0.9
      if (y < -80 || y > H2 + 80) continue
      c.fillStyle = '#4a4238'; c.fillRect(0, y + 60, sx, 24); c.fillRect(sx + sw, y + 60, W2 - sx - sw, 24)
      c.fillStyle = '#f2c14e22'; c.fillRect(sx - 120, y - 40, 110, 100)
      c.font = '700 14px "HM Digits", Silkscreen, monospace'; c.textAlign = 'center'; c.fillStyle = '#f2c14e'
      c.fillText(FLOOR_LABEL[f], sx - 66, y + 10)
    }
    // the cage: a floor, iron bars and you inside it
    const cy = H2 / 2, ch = 200
    c.fillStyle = '#14161a'; c.fillRect(sx + 20, cy - ch / 2, sw - 40, ch)
    c.fillStyle = '#5a6068'; c.fillRect(sx + 14, cy - ch / 2 - 8, sw - 28, 10); c.fillRect(sx + 14, cy + ch / 2 - 2, sw - 28, 12)
    c.fillStyle = '#c9a35a'; c.fillRect(cx - 2, 128, 4, cy - ch / 2 - 136) // the cable
    const me = this.me
    if (me) { const img = sprite(me.name, me.color, Math.sin(this.t * 2) > 0 ? 1 : 0, false, false); c.imageSmoothingEnabled = false; c.drawImage(img, cx - (SW + 2) * 3, cy + ch / 2 - (SH + 2) * 6 - 2, (SW + 2) * 6, (SH + 2) * 6) }
    for (let i = 0; i < 9; i++) { c.fillStyle = '#3a3e44'; c.fillRect(sx + 26 + i * ((sw - 58) / 8), cy - ch / 2, 6, ch) }
    // the folding gates: they close as the ride starts and open when you arrive
    const shut = k < 0.18 ? k / 0.18 : k > 0.82 ? (1 - k) / 0.18 : 1, gw = (sw - 40) / 2 * shut
    for (const [gx, dir] of [[sx + 20, 1], [sx + sw - 20, -1]] as const) {
      c.fillStyle = '#2a2d33'; c.fillRect(dir > 0 ? gx : gx - gw, cy - ch / 2, gw, ch)
      c.strokeStyle = '#8a8f98'; c.lineWidth = 2; c.beginPath()
      for (let d = 0; d < gw; d += 18) { const x0 = dir > 0 ? gx + d : gx - d; c.moveTo(x0, cy - ch / 2); c.lineTo(x0 + 9 * dir, cy + ch / 2) ; c.moveTo(x0 + 9 * dir, cy - ch / 2); c.lineTo(x0, cy + ch / 2) }
      c.stroke()
    }
    // the brass dial: four marks, a swinging needle
    const dx = cx, dy = 120, rr = 48
    c.fillStyle = '#1a1208'; c.beginPath(); c.arc(dx, dy, rr + 8, Math.PI, 0); c.fill()
    c.fillStyle = '#c9a35a'; c.beginPath(); c.arc(dx, dy, rr + 4, Math.PI, 0); c.lineTo(dx + rr + 4, dy + 4); c.lineTo(dx - rr - 4, dy + 4); c.fill()
    c.fillStyle = '#e8dcc0'; c.beginPath(); c.arc(dx, dy, rr, Math.PI, 0); c.fill()
    c.font = '700 10px "HM Digits", Silkscreen, monospace'; c.textAlign = 'center'
    for (let f = 0; f < 4; f++) { const a = Math.PI + (f + 0.5) / 4 * Math.PI; c.fillStyle = f === r.to.floor ? '#a3192e' : '#3a2414'; c.fillText('CGUT'[f], dx + Math.cos(a) * (rr - 12), dy + Math.sin(a) * (rr - 12) + 4) }
    const na = Math.PI + (pos + 0.5) / 4 * Math.PI + Math.sin(this.t * 30) * 0.02
    c.strokeStyle = '#1a1208'; c.lineWidth = 3; c.beginPath(); c.moveTo(dx, dy); c.lineTo(dx + Math.cos(na) * (rr - 6), dy + Math.sin(na) * (rr - 6)); c.stroke()
    c.fillStyle = '#1a1208'; c.beginPath(); c.arc(dx, dy, 5, 0, 7); c.fill()
    c.textAlign = 'start'; c.globalAlpha = 1
  }

  private dots(c: CanvasRenderingContext2D, ox: number, oy: number, s: number, r: number, fl: number | null) {
    if (this.spying && !this.night) for (const a of this.actors.values()) {
      if (a.isYou || a.hidden || (fl !== null && floorOf(a.x) !== fl)) continue
      c.fillStyle = a.color; c.fillRect(ox + a.x * s - r, oy + a.y * s - r, r * 2, r * 2)
    }
    const k = 1 + Math.sin(this.t * 6) * 0.25
    c.fillStyle = MINT; c.fillRect(ox + this.me.x * s - r * k, oy + this.me.y * s - r * k, r * 2 * k, r * 2 * k)
  }

  /** The castle map (M): a clean floor plan of one floor — rooms as labelled blocks, corridors, stairs and you. */
  drawFullMap(cv: HTMLCanvasElement, fl: number, lockNote: string | null) {
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight
    cv.width = w * dpr; cv.height = h * dpr
    const c = cv.getContext('2d')!
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.imageSmoothingEnabled = false
    c.fillStyle = '#0d0b09'; c.fillRect(0, 0, w, h)
    const ts = Math.floor(Math.min((w - 24) / FW, (h - 24) / ROWS)) // pixels per tile
    const ox = Math.round((w - FW * ts) / 2), oy = Math.round((h - ROWS * ts) / 2), x0 = fl * FW
    const X = (tx: number) => ox + (tx - x0) * ts, Y = (ty: number) => oy + ty * ts
    // corridors: a plain warm-grey path
    c.fillStyle = '#2c251e'
    for (let y = 0; y < ROWS; y++) for (let x = x0; x < x0 + FW; x++) if (grid[idx(x, y)] !== WALL && !areaGrid[idx(x, y)]) c.fillRect(X(x), Y(y), ts, ts)
    const pulse = (Math.sin(this.t * 4) + 1) / 2
    for (const r of ROOMS) {
      if (r.floor !== fl) continue
      const rx = X(r.x + 1), ry = Y(r.y + 1), rw = (r.w - 2) * ts, rh = (r.h - 2) * ts
      const done = this.used.has(r.id), canUse = !done && this.usable(r.id), locked = r.id === 'turret' && !this.access.secret
      // the block: room colour, lit top-left edge, shadowed bottom-right edge, black outline
      c.fillStyle = '#000'; c.fillRect(rx - 2, ry - 2, rw + 4, rh + 4)
      c.fillStyle = r.tint[0]; c.fillRect(rx, ry, rw, rh)
      c.fillStyle = '#ffffff22'; c.fillRect(rx, ry, rw, 3); c.fillRect(rx, ry, 3, rh)
      c.fillStyle = '#00000044'; c.fillRect(rx, ry + rh - 3, rw, 3); c.fillRect(rx + rw - 3, ry, 3, rh)
      // doors: notches into the corridor
      c.fillStyle = r.tint[0]
      for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) if (grid[idx(x, y)] !== WALL && (x === r.x || y === r.y || x === r.x + r.w - 1 || y === r.y + r.h - 1)) c.fillRect(X(x), Y(y), ts, ts)
      if (locked) { c.fillStyle = '#ff5d6c22'; for (let k = 0; k < rw + rh; k += 8) c.fillRect(rx + Math.min(k, rw - 2), ry + Math.max(0, k - rw), 2, 2) }
      if (canUse) { c.strokeStyle = `rgba(242,193,78,${0.5 + pulse * 0.5})`; c.lineWidth = 3; c.strokeRect(rx - 1, ry - 1, rw + 2, rh + 2) }
      c.fillStyle = '#0d0b09' // inner walls, so the garret's chambers read on the map
      for (const o of r.decos) if (o.kind === 'partition') c.fillRect(X(o.x), Y(o.y), o.w * ts, o.h * ts)
      if (r.id === 'wing') for (let i = 0; i < CHAMBERS; i++) { // whose door is whose
        const n = this.actors.get(i)?.name; if (!n) continue
        const k = chamberRect(i), kx = X(k.x / T) + 1.5 * ts, ky = Y(k.y / T) + 1.5 * ts
        c.font = `700 ${Math.max(7, Math.floor(ts * 0.5))}px "HM Digits", Silkscreen, monospace`; c.textAlign = 'center'
        c.fillStyle = i === this.me?.id ? '#f2c14e' : '#cbb89a'; c.fillText(i === this.me?.id ? 'YOU' : n.slice(0, 5).toUpperCase(), kx, ky + 3)
      }
      // icon + name, centred; dimmed when done
      const cx = rx + rw / 2, cy = ry + rh / 2
      const sz = Math.max(16, Math.min(32, Math.floor(Math.min(rw, rh) / 3 / 8) * 8))
      c.globalAlpha = done ? 0.4 : 1
      c.fillStyle = '#0d0b09aa'; c.fillRect(cx - sz / 2 - 3, cy - sz - 3, sz + 6, sz + 6)
      c.drawImage(iconCanvas(r.icon), cx - sz / 2, cy - sz, sz, sz)
      let fs = Math.max(8, Math.min(13, Math.floor(ts * 0.55)))
      const label = r.label.toUpperCase()
      c.font = `700 ${fs}px "HM Digits", Silkscreen, monospace`
      while (fs > 7 && c.measureText(label).width > rw - 8) { fs--; c.font = `700 ${fs}px "HM Digits", Silkscreen, monospace` }
      c.textAlign = 'center'
      c.fillStyle = '#000'; c.fillText(label, cx + 1, cy + fs + 7)
      c.fillStyle = locked ? '#ff5d6c' : canUse ? '#f2c14e' : '#f1e9dc'; c.fillText(label, cx, cy + fs + 6)
      c.globalAlpha = 1
      const tag = done ? 'DONE' : locked ? 'LOCKED' : canUse ? 'USE' : ''
      if (tag) {
        c.font = '700 8px "HM Digits", Silkscreen, monospace'
        const tw = c.measureText(tag).width + 8
        c.fillStyle = done ? '#3a3026' : locked ? '#ff5d6c' : '#f2c14e'; c.fillRect(rx + rw - tw - 4, ry + 4, tw, 12)
        c.fillStyle = done ? '#9a8c7a' : '#1a1208'; c.fillText(tag, rx + rw - tw / 2 - 4, ry + 13)
      }
    }
    // stairs, lift and secret doors, with where they lead
    for (const l of LINKS) {
      if (l.floor !== fl || l.dead || twin(l) || (l.kind === 'secret' && !this.access.secret)) continue
      const to = partners(l)[0], lx = X(l.x) + ts / 2, ly = Y(l.y) + ts / 2, b = Math.max(14, ts)
      const hatch = l.group.startsWith('hole-'), sym = l.kind === 'lift' ? 'L' : hatch ? 'H' : l.kind === 'secret' ? 'S' : l.kind === 'chute' ? 'C' : to.floor > fl ? '▲' : '▼'
      const ok = l.kind === 'lift' || linkOk(l, to, this.access)
      c.fillStyle = '#000'; c.fillRect(lx - b / 2 - 2, ly - b / 2 - 2, b + 4, b + 4)
      c.fillStyle = l.kind === 'secret' ? '#ff5d6c' : ok ? '#f2c14e' : '#5a4e42'; c.fillRect(lx - b / 2, ly - b / 2, b, b)
      c.font = `700 ${Math.round(b * 0.6)}px "HM Digits", Silkscreen, monospace`; c.textAlign = 'center'
      c.fillStyle = '#1a1208'; c.fillText(sym, lx, ly + b * 0.22)
      const txt = l.kind === 'lift' ? 'LIFT' : hatch ? `HATCH → ${(areaAt((to.x + 0.5) * T, (to.y + 0.5) * T) ? ROOM[areaAt((to.x + 0.5) * T, (to.y + 0.5) * T)!].label : FLOOR_LABEL[to.floor]).toUpperCase()}` : `${l.kind === 'secret' ? 'SECRET → ' : ''}${FLOOR_LABEL[to.floor]}${ok ? '' : ' (CLOSED)'}`
      c.font = '700 9px "HM Digits", Silkscreen, monospace'
      const tw = c.measureText(txt).width + 8
      c.fillStyle = '#0d0b09dd'; c.fillRect(lx - tw / 2, ly + b / 2 + 4, tw, 13)
      c.fillStyle = ok ? '#f2c14e' : '#9a8c7a'; c.fillText(txt, lx, ly + b / 2 + 14)
    }
    // barred doors (red cross) and open Flood stations (pulsing blue)
    for (const b of this.bars) for (const i of b.tiles) {
      const tx = i % COLS, ty = Math.floor(i / COLS); if (tx < x0 || tx >= x0 + FW) continue
      c.fillStyle = '#ff5d6c'; c.fillRect(X(tx), Y(ty) + ts / 2 - 1, ts, 3); c.fillRect(X(tx) + ts / 2 - 1, Y(ty), 3, ts)
    }
    for (const a of this.floodAreas) {
      const r = ROOM[a]; if (r.floor !== fl) continue
      c.strokeStyle = `rgba(58,123,213,${0.5 + pulse * 0.5})`; c.lineWidth = 4; c.strokeRect(X(r.x + 1) - 4, Y(r.y + 1) - 4, (r.w - 2) * ts + 8, (r.h - 2) * ts + 8)
      c.font = '700 10px "HM Digits", Silkscreen, monospace'; c.textAlign = 'center'; c.fillStyle = '#8fc0ff'; c.fillText('FLOOD STATION', X(r.x + r.w / 2), Y(r.y + 1) - 8)
    }
    // guests while the spyglass lasts, then you
    if (this.spying && !this.night) for (const a of this.actors.values()) {
      if (a.isYou || a.hidden || floorOf(a.x) !== fl) continue
      const ax = ox + (a.x / T - x0) * ts, ay = oy + a.y / T * ts
      c.fillStyle = '#000'; c.fillRect(ax - 5, ay - 5, 10, 10); c.fillStyle = a.color; c.fillRect(ax - 4, ay - 4, 8, 8)
    }
    if (this.floor === fl) {
      const ax = ox + (this.me.x / T - x0) * ts, ay = oy + this.me.y / T * ts, k = 6 + pulse * 3
      c.strokeStyle = '#f2c14e'; c.lineWidth = 2; c.strokeRect(ax - k - 4, ay - k - 4, (k + 4) * 2, (k + 4) * 2)
      c.fillStyle = '#000'; c.fillRect(ax - 7, ay - 7, 14, 14); c.fillStyle = '#f2c14e'; c.fillRect(ax - 5, ay - 5, 10, 10)
      c.font = '700 10px "HM Digits", Silkscreen, monospace'; c.textAlign = 'center'
      c.fillStyle = '#000'; c.fillRect(ax - 18, ay - 30, 36, 14); c.fillStyle = '#f2c14e'; c.fillText('YOU', ax, ay - 19)
    }
    if (lockNote) {
      c.fillStyle = '#0d0b09cc'; c.fillRect(0, 0, w, h)
      c.font = '700 20px "HM Digits", Silkscreen, monospace'; c.textAlign = 'center'
      c.fillStyle = '#f2c14e'; c.fillText(lockNote, w / 2, h / 2)
    }
    c.textAlign = 'start'
  }
}

