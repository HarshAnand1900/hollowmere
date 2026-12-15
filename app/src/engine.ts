// Plain-JS mock of the game rules. Two sides: Keepers and Hollow (`traitor` = Hollow). Every `traitor`, visit, candle, ballot and item here is a value the
// FHEVM contract will keep encrypted; this file only lets us feel the game before building it.

export type Room =
  | 'library' | 'gallery' | 'chapel' | 'kitchen' | 'dining' | 'well'
  | 'wing' | 'tapestry' | 'music' | 'study' | 'armory' | 'bath' | 'linen'
  | 'wine' | 'crypt' | 'vault' | 'dungeon' | 'icehouse' | 'tunnels'
  | 'belltower' | 'clock' | 'observatory' | 'battlements' | 'rookery'

import { CHAT, HCHAT, readChat, type Mood, type HMood } from './chatlines.ts'
/** Free-talk messages you may send at one table. */
export const CHAT_MAX = 6

export type FloodStation = 'sluice' | 'rope'
/** The Flood's two stations, as far apart as the castle allows: the cellar cistern and the bell tower. */
export const FLOOD_AT = { sluice: { area: 'cistern', label: 'the Cistern sluice' }, rope: { area: 'belltower', label: 'the Bell Tower rope' } } as const
export const FLOOD_SECS = 45, FLOOD_COST = 25 // review: 40 dropped the bar 56% to 17% in one miss. playtest: at 60 s with instant runners the Keepers held it 3 times out of 3

/** Floors: 0 cellars, 1 ground, 2 upper, 3 tower. FLOOR_DAY[f] is the day that floor opens. */
export const FLOOR_NAME = ['Cellars', 'Ground floor', 'Upper floor', 'Garret & Tower']
export const FLOOR_DAY = [1, 1, 1, 1] // the whole castle is open from day 1
export const ROOM_FLOOR: Record<Room, number> = {
  library: 1, gallery: 1, chapel: 1, kitchen: 1, dining: 1, well: 1,
  wing: 3, tapestry: 2, music: 2, study: 2, armory: 2, bath: 2, linen: 2,
  wine: 0, crypt: 0, vault: 0, dungeon: 0, icehouse: 0, tunnels: 0,
  belltower: 3, clock: 3, observatory: 3, battlements: 3, rookery: 3,
}
export const SEARCH_ROOMS = Object.keys(ROOM_FLOOR) as Room[]
/** 'the Library', but 'The Vault' stays as it is */
const cap = (s: string) => s[0].toUpperCase() + s.slice(1)
const the = (r: Room) => ROOM_NAME[r].startsWith('The ') ? ROOM_NAME[r] : 'the ' + ROOM_NAME[r]
export const ROOM_NAME: Record<Room, string> = {
  library: 'Library', gallery: 'Portrait Gallery', chapel: 'Chapel', kitchen: 'Kitchen', dining: 'Dining Room', well: 'Courtyard Well',
  wing: 'Guest Wing', tapestry: 'Tapestry Gallery', music: 'Music Room', study: 'Lord’s Study', armory: 'Armory', bath: 'Rain Loggia', linen: 'Linen Room',
  wine: 'Wine Cellar', crypt: 'Crypt', vault: 'The Vault', dungeon: 'Dungeon', icehouse: 'Ice House', tunnels: 'Smugglers’ Tunnels',
  belltower: 'Bell Tower', clock: 'Clock Room', observatory: 'Observatory', battlements: 'Battlements', rookery: 'Rookery',
}
/** A spoken alibi in a bot's own words, "I was in the Kitchen at bell 2": the room and bell (0-based), or null. */
export function spokenAlibi(say: string): { room: Room; bell: number } | null {
  for (const part of say.toLowerCase().split(/[.!?;]/)) {
    if (!/\bi\s*(was|stood|['’]?m|spent)\b/.test(part)) continue
    const n = part.match(/bell\s*(\d)|\b(first|second|third|fourth)\s+bell/)
    if (!n) continue
    const bell = n[1] ? Number(n[1]) - 1 : ['first', 'second', 'third', 'fourth'].indexOf(n[2])
    const room = (Object.entries(ROOM_NAME) as [Room, string][]).find(([, r]) => part.includes(r.replace(/^the /i, '').toLowerCase()))?.[0]
    if (room && bell >= 0 && bell < BELLS) return { room, bell }
  }
  return null
}
export const openRooms = (day: number, chapter = 0) => SEARCH_ROOMS.filter(r => FLOOR_DAY[ROOM_FLOOR[r]] <= day && !(chapter === 3 && day >= 3 && ROOM_FLOOR[r] === 0))

export type Phase = 'lobby' | 'letter' | 'mission' | 'explore' | 'table' | 'night' | 'breakfast' | 'end'
export type Twist = 'storm' | 'lockdown' | 'portrait' | 'double' | null
export type NightOpts = { spare?: boolean; silence?: number; recruit?: number; join?: boolean; forge?: number; listen?: number; keep?: boolean; plant?: number }
export type NightChoice = { kind: 'sleep' } | { kind: 'vigil'; target: number } | { kind: 'follow'; target: number } | { kind: 'walk'; seen: boolean }

export interface Player {
  id: number
  name: string
  color: string
  isYou: boolean
  traitor: boolean
  alive: boolean
  shield: boolean
  coins: number
  out?: { day: number; how: 'murdered' | 'banished' | 'poisoned' | 'stabbed' }
  antidote?: boolean // a bot's antidote (yours lives in your items)
  trait: string // what a guard glimpses of an attacker in the dark
}

export type Fx = 'coins' | 'silver' | 'clue' | 'shield' | 'trap' | 'item' | 'nothing' | 'candle'
export interface Finding { day: number; room: string; lines: string[]; fx: Fx; n?: number; names?: number[] }

export interface DayLog {
  day: number
  visits: Room[][] // by player id
  slots: (Room | null)[][] // by player id, by bell (0..BELLS-1): where each guest stood at that bell
  mine: Room[][][] // by person, by bell: rooms each human passed through
  smudged: string[] // 'room:bell' ledger lines a Hollow smeared
  read: Room[][] // by person: ledgers each human has read today
  readTo: Partial<Record<Room, number>>[] // by person: how many bells each read ledger covered
  votes: (number | null)[] // by player id; null = blank slate (or not voting)
  peeked?: { who: number; target: number | null } // the slate a Vote Seal showed: that bot chalks exactly it
  letter?: { to: number; join: boolean } // a red letter answered when today's slates closed (the Chronicle tells it)
  candles: { room: Room; state: 'lit' | 'taken' | 'snuffed'; held?: number; bell?: number }[] // held: in this human Hollow's pocket (seat id), lit only once they reach the altar
  lit: number // candles that reached the Turret tonight
  barGain?: number // how far the castle's task bar rose today (it moves at each bell)
  banished: number | null
  murdered: number | null
  blocked: boolean // a shield, antidote or vigil turned the blade
  quiet: boolean // the ritual failed: nobody died
  mission: MissionResult | null
  verdict: 'banished' | 'tie' | 'noconfidence' | null // the vote's public result
  cost: VoteCost | null // what a failed vote cost the castle
  sealed: Room[] // rooms sealed today (a poor mission, or yesterday's failed vote)
  purses?: Room[] // coin purses still wedged somewhere today
  strays?: { id: number; room: Room; value: number }[] // loose coins on room floors today, first come first served
  talk: { who: number; target: number; text: string; strong: boolean; ai?: boolean }[] // today's testimony (ai: written by the guest's AI mind)
  twist: Twist
  marked: number | null // the portrait the Traitors tilted (their intended victim)
  lockedFloor: number | null
}

/** Chapters: Chapter 1 teaches the loop with one Hollow; later chapters add a second. */
export const CHAPTERS = [
  { n: 1, name: 'The Ferry', seats: 5, hollow: 1, rule: 'Pay the ferryman: if missions fill the Hoard to the fare, the Keepers sail away and win.' },
  { n: 2, name: 'The Vault', seats: 7, hollow: 2, rule: 'Sealed roles: the banished are never revealed until the Chronicle. Nobody learns from a vote.' },
  { n: 3, name: 'The Drowning', seats: 7, hollow: 2, rule: 'The lake rises: each day is 20 s shorter, and from Day 3 the cellars are under water.' },
]
export interface GameOpts { seats?: number; hollowCount?: number; chapter?: number }
/** Seats 4..8 (the Guest Wing has 8 chambers); Hollow: 1 up to 5 seats, then 2. Chapters switch rules, not the seat count. */
export const createGame = (o: GameOpts & { seed?: number } = {}) => new Game(o.seed ?? Date.now() >>> 0, o)

export type Grade = 'excellent' | 'good' | 'poor' | 'failed'
export interface MissionResult { name: string; gained: number; saboteurs: number; progress: number; goal: number; contributions: number; grade: Grade }
export type VoteCost = 'sealed' | 'candle' | 'flood'
export interface Memory { day: number; kind: 'searched' | 'accused' | 'defended' | 'challenged'; by: number; of: number }
export const START_SILVER = 10 // the Steward's welcome: with a coin or two found, the first purchase is in reach
export const SHIELD_COST = 20, WISH_COST = 5, TORCH_COST = 10, SEAL_COST = 25, FORGE_COST = 15, POISON_COST = 20, DAGGER_COST = 25, ANTIDOTE_COST = 20
/** The Steward's stock for a whole game, shared by every guest: once it's gone, it's gone. */
export const STOCK = { shield: 3, antidote: 2, dagger: 1, poison: 1 }
/** The contract's item bits and prices (Hollowmere.sol SHIELD..POISON, price()). */
export const BIT = { shield: 1, antidote: 2, dagger: 4, poison: 8 } as const
const costOf = (bits: number) => (bits & 1 ? SHIELD_COST : 0) + (bits & 2 ? ANTIDOTE_COST : 0) + (bits & 4 ? DAGGER_COST : 0) + (bits & 8 ? POISON_COST : 0)
/** The day's coins, shared by every guest (bots too), first come first served; nothing respawns until tomorrow.
 *  Purses: wedged in rooms, 15 each, stand still to pry. Strays: loose coins on room floors, 3-8 each, walk over them.
 *  Scaled to the table so each guest's share is about 15 a day: an antidote in a day, a dagger in about three. */
export const PURSE = 15
/** The bells of a day: each one records where every guest stands. */
export const BELLS = 3
export const pursesFor = (seats: number) => Math.ceil(seats * 0.6)
export const straysFor = (seats: number) => seats
export const TORCHES = 3
export const CANDLES = 6
const TAKE = 0.55, SNUFF = 0.25, BANDWAGON = 0.5
const FORECAST: Record<string, string> = { storm: 'a storm, lights out', lockdown: 'a floor sealed', portrait: 'a portrait turns', double: 'two candles will do', null: 'a quiet day', undefined: 'a quiet day' }
/** Something a guest said about where someone was. `denied` means the named witness said it never happened. */
export interface Claim { day: number; who: number; about: number; room: Room; witness?: number; denied?: boolean; truth: boolean; bell?: number }
/** One human's private state: what only they hold, know or chose. */
export interface Lens {
  chats?: number; hchats?: number; torches: number; stubs: number; asked: number; acted: boolean; spotted: boolean; unmasked: boolean; placedToday: number; wished: boolean
  tasksDone: number; botched: number; paid?: number; nightChoice: NightChoice; nightNote: string[]; known: Set<number>; findings: Finding[]
  items: { antidote: boolean; seal: boolean; key: boolean; double: boolean; lanternUsed: boolean; splitter: boolean; lantern: boolean; ward: boolean; vial: boolean; relicLantern?: boolean; dagger?: boolean }
}
export const newLens = (): Lens => ({
  torches: 0, stubs: 0, asked: 0, acted: false, spotted: false, unmasked: false, placedToday: 0, wished: false, tasksDone: 0, botched: 0,
  nightChoice: { kind: 'sleep' }, nightNote: [], known: new Set(), findings: [],
  items: { antidote: false, seal: false, key: false, double: false, lanternUsed: false, splitter: false, lantern: false, ward: false, vial: false },
})
export const TRAITS = ['a red scarf', 'a limp', 'a dark cloak', 'a soft cough', 'rings on every finger', 'muddy boots', 'a tall frame', 'the smell of pipe smoke',
  'a silver cane', 'ink-stained fingers', 'a hum under the breath', 'a missing glove', 'heavy boots', 'a lavender scent', 'a nervous whistle']
/** Hooded at the altar, the Hollow know each other only by these, until someone unmasks. */
export const SIGILS = ['Moon', 'Key', 'Rose', 'Raven', 'Thorn']
export const MISSIONS = ['Light the hall', 'Mend the tapestry', 'Raise the lift', 'Ring the bells', 'Count the Hoard']
// plain people, no archetypes; the third field is only which outfit the sprite draws
export const CAST: [name: string, color: string, look: string][] = [
  ['Mira', '#b04a5a', 'Widow'], ['Theo', '#3f8c8c', 'Poet'], ['Asha', '#8c6bb1', 'Seer'],
  ['Jonah', '#5c8a3a', 'Gardener'], ['Lena', '#c27c2c', 'Cook'], ['Ravi', '#b8a440', 'Bishop'], ['Clara', '#4a6fb0', 'Captain'],
  ['Elias', '#7a5a3a', 'Gentleman'], ['Nora', '#c25a8a', 'Lady'], ['Felix', '#3a8a6a', 'Scholar'], ['Ida', '#d0a070', 'Organist'],
  ['Silas', '#6a6a8a', 'Hermit'], ['Wren', '#a0b85a', 'Rogue'], ['Hugo', '#8a3a3a', 'Banker'],
]
export function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** What a guest can be seen doing that only the Hollow do. */
export type Deed = 'hatch' | 'stab' | 'flood'
export class Game {
  players: Player[] = []
  phase: Phase = 'lobby'
  day = 0
  logs: DayLog[] = []
  winner: 'keepers' | 'hollow' | null = null
  seats: number
  hollowCount: number
  chapter: number
  memory: Memory[] = [] // what each guest remembers you (or others) doing to them
  curse: VoteCost | null = null // a failed vote's cost, landing tomorrow
  hoard = 0
  sus: number[][] = [] // sus[a][b]: how much guest a suspects guest b
  reason: (number | null)[] = [] // who each guest has a hunch about today
  forged = new Set<number>() // bedchambers holding a forged letter
  /** What's left on the Steward's shelf this game. */
  stock = { ...STOCK }
  /** Today's kill without candles (a dagger or a poisoned station): the victim falls by day, the contract makes it official tonight. */
  strike: { victim: number; how: 'stabbed' | 'poisoned'; day: number; by: number } | null = null
  /** Kills without candles the Hollow have left; the contract keeps the same count, encrypted. */
  spares = 2
  /** What the Hollow bots carry between them (a human Hollow's are in their own items). */
  botKit = { dagger: false, vial: false }
  botKitBy = { dagger: -1, vial: -1 } // which bot Hollow bought the shared kit (the contract keeps it in their bag)
  /** Sealed games: the contract's copy of each seat's purse and bag (by engine id), as this castle last sent them;
   *  today's buys and used-up items (item bits, see BIT); the Hollow's daggers and poisons between them. */
  chainCoins: number[] = []; chainBag: number[] = []; buys: number[] = []; drops: number[] = []; arms = 0
  shopSent: { day: number; m: Record<number, { earned: number; order: number }> } | null = null
  /** The station a Hollow poisoned: the next Keeper to work it drinks it. */
  poisonedAt: Room | null = null
  poisonedBell = -1
  milestone = 0 // kept for old saves: the bar no longer hands out rewards
  newMilestone = 0
  ghostEyes = false
  pagesFit = false // the Library's torn pages name suspects once a game (play-test: every day it worked like a free Séance)
  coldSpot: number | null = null
  plan: { day: number; recruit?: number; altar?: { id: number; target: number }[] } = { day: 0 } // the Hollow bots' intent for tonight
  recruited = false // recruiting happens once per game
  /** Banished roles stay hidden: in the Vault chapter, and in every sealed game (the contract never publishes them). */
  get rolesSealed() { return this.chapter === 2 || this.sealed }
  silenced: number | null = null // loses their table move tomorrow
  claims: Claim[] = [] // every where-were-you claim, for the evidence board
  forecast: Twist | undefined = undefined // tomorrow's event, as the Loggia's board predicts it
  /** Out on the Loggia it gets colder every day: 12 °C on day 1, down to 4 °C. */
  get temperature() { return Math.max(4, 14 - this.day * 2) }
  rand!: () => number
  /** Multiplayer: the seats people sit in (solo: just 0). `seat` is whose private state is loaded: the acting or viewing human. */
  humans: number[] = [0]
  seat = 0
  L: Record<number, Lens> = { 0: newLens() }
  isHuman(id: number) { return this.humans.includes(id) }
  get me() { return this.L[this.seat] ??= newLens() }
  /** Act or view as a seat. `named` (multiplayer shared text): nobody is 'you', every line uses names. */
  view(seat: number, named = false) { this.seat = seat; for (const p of this.players) p.isYou = !named && p.id === seat }
  /** Run fn as a human seat, then go back. */
  as<T>(seat: number, fn: () => T, named = false): T {
    const was = this.seat, wasNamed = !this.players.some(p => p.isYou)
    this.view(seat, named)
    try { return fn() } finally { this.view(was, wasNamed && this.humans.length > 1) }
  }
  get torches() { return this.me.torches } set torches(v) { this.me.torches = v }
  get items() { return this.me.items } set items(v) { this.me.items = v }
  get stubs() { return this.me.stubs } set stubs(v) { this.me.stubs = v }
  get asked() { return this.me.asked } set asked(v) { this.me.asked = v }
  get acted() { return this.me.acted } set acted(v) { this.me.acted = v }
  get nightChoice() { return this.me.nightChoice } set nightChoice(v) { this.me.nightChoice = v }
  get spotted() { return this.me.spotted } set spotted(v) { this.me.spotted = v }
  get nightNote() { return this.me.nightNote } set nightNote(v) { this.me.nightNote = v }
  get known() { return this.me.known } set known(v) { this.me.known = v }
  get unmasked() { return this.me.unmasked } set unmasked(v) { this.me.unmasked = v }
  get placedToday() { return this.me.placedToday } set placedToday(v) { this.me.placedToday = v }
  get wished() { return this.me.wished } set wished(v) { this.me.wished = v }
  get tasksDone() { return this.me.tasksDone } set tasksDone(v) { this.me.tasksDone = v }
  get botched() { return this.me.botched } set botched(v) { this.me.botched = v }
  get findings() { return this.me.findings } set findings(v) { this.me.findings = v }
  /** The Ward charm hangs on the Guest Wing door for everyone. */
  ward = false

  /** The dice's state, so a saved game rolls exactly as the host's does. */
  rs = 0
  private dice() { // mulberry32, with its state on the game
    this.rand = () => {
      const seed = this.rs = (this.rs + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
  }
  constructor(seed: number, o: GameOpts = {}) {
    this.rs = seed | 0
    this.dice()
    const ch = CHAPTERS.find(c => c.n === o.chapter) ?? CHAPTERS[0]
    this.chapter = ch.n
    this.seats = Math.max(4, Math.min(15, o.seats ?? ch.seats))
    this.hollowCount = Math.max(1, Math.min(o.hollowCount ?? (o.seats ? (this.seats <= 5 ? 1 : this.seats <= 9 ? 2 : this.seats <= 12 ? 3 : 4) : ch.hollow), Math.floor((this.seats - 1) / 2)))
    this.players.push(this.mk('You', '#e8d9b0', true))
  }

  private mk(name: string, color: string, isYou = false): Player {
    return { id: this.players.length, name, color, isYou, traitor: false, alive: true, shield: false, coins: START_SILVER, trait: TRAITS[this.players.length] }
  }
  pick<T>(xs: T[]): T { return xs[Math.floor(this.rand() * xs.length)] }
  /** A line from opts not yet said this game; once all are used, the pool starts over. */
  rotate(used: Set<number>, opts: string[]) {
    let free = opts.map((_, i) => i).filter(i => !used.has(i))
    if (!free.length) { used.clear(); free = opts.map((_, i) => i) }
    const i = this.pick(free); used.add(i); return opts[i]
  }
  vagueUsed = new Set<number>(); backUsed = new Set<number>(); thanksUsed = new Set<number>()
  shuffle<T>(xs: T[]): T[] { return xs.map(x => [this.rand(), x] as const).sort((a, b) => a[0] - b[0]).map(p => p[1]) }
  get you() { return this.players[this.seat] }
  /** The whole game as text (multiplayer: the host sends this to every seat). Roles are in it: the FHE contract is what will hide them. */
  /** A friend's copy of the castle: other living guests' roles hidden (a Hollow still knows their partners) and the bots'
   *  private plans dropped, so a friend's dev tools show no more than their letter. Roles are public once the game ends.
   *  shortcut: a strike's doer and the bots' suspicion scores still ride along (the friend's screen needs them to see a
   *  stab it witnesses); a fully per-seat state would need the engine split by viewer. */
  forSeat(seat: number) {
    const o = JSON.parse(this.save()) as { players: Player[]; plan: { day: number; recruit?: number }; recruitPick?: number | null }
    if (this.phase === 'end') return JSON.stringify(o)
    const hollow = o.players[seat]?.traitor
    for (const p of o.players) if (p.alive && p.id !== seat && !(hollow && p.traitor)) p.traitor = false
    // other people's own lens (their items, clues, what they know) is theirs alone: a Hollow friend's dagger would name them
    const L = (o as unknown as { L: Record<string, unknown> }).L, blank = JSON.parse(JSON.stringify(newLens(), (_, v) => v instanceof Set ? { $set: [...v] } : v))
    for (const h of Object.keys(L)) if (Number(h) !== seat) L[h] = blank
    // break-test: these named or hinted at the Hollow in a friend's copy (only the host's tab runs the engine, so blanks are safe)
    const x = o as unknown as Record<string, any>, own = (r: Record<string, unknown> | unknown[]) => Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => Number(k) === seat))
    const anon = (v: Record<string, number | null> = {}) => { // the count stays (the reveal draws it), who chalked whom does not: values sorted onto seats in order
      const ks = Object.keys(v).filter(k => Number(k) !== seat).sort((a, b) => +a - +b), vs = ks.map(k => v[k]).sort((a, b) => (a ?? -1) - (b ?? -1))
      return { ...Object.fromEntries(ks.map((k, i) => [k, vs[i]])), ...(seat in v ? { [seat]: v[seat] } : {}) }
    }
    const mine = (lg: Record<string, any>) => { if (!lg) return lg; lg.votes = anon(lg.votes); if (!hollow) lg.marked = null; for (const c of lg.candles ?? []) if (c.held !== seat) delete c.held; return lg }
    x.logs = (x.logs ?? []).map(mine); if (x.log) x.log = mine(x.log)
    if (!hollow) { x.sigil = { $map: [] }; x.botKitBy = { dagger: -1, vial: -1 }; x.botKit = { dagger: false, vial: false }; x.planted = [] }
    x.sus = (x.sus ?? []).map((r: number[] | null) => r && r.map(() => 0)); x.reason = (x.reason ?? []).map(() => null)
    for (const k of ['buys', 'drops', 'chainBag', 'nightIn']) x[k] = own(x[k])
    x.hatches = (x.hatches ?? []).filter((h: { by: number; of: number }) => h.by === seat || h.of === seat)
    if (x.letter && x.letter.to !== seat && !hollow) x.letter = null; else if (x.letter && !hollow) x.letter.writer = null
    x.rs = 1 // the dice: a seeded generator's state could be rolled back to the deal
    return JSON.stringify({ ...o, thoughts: [], mindKill: null, lean: {}, botch: {}, guards: {},
      plan: { day: o.plan.day, ...(o.plan.recruit === seat ? { recruit: seat } : {}) }, // a red letter is only the one who gets it
      recruitPick: o.recruitPick === undefined ? undefined : o.recruitPick === seat ? seat : null })
  }
  save() { return JSON.stringify(this, (k, v) => k === 'rand' ? undefined : v instanceof Set ? { $set: [...v] } : v instanceof Map ? { $map: [...v] } : v) }
  static load(json: string): Game {
    const g = Object.create(Game.prototype) as Game
    Object.assign(g, JSON.parse(json, (_k, v) => v?.$set ? new Set(v.$set) : v?.$map ? new Map(v.$map) : v))
    g.dice()
    return g
  }
  get log() { return this.logs[this.logs.length - 1] }
  get alive() { return this.players.filter(p => p.alive) }
  get bots() { return this.alive.filter(p => !this.isHuman(p.id)) }
  name(id: number) { return this.players[id].isYou ? 'you' : this.players[id].name }
  /** Candles before the Hollow may strike at night, by table size. Six spawn a day. Tuned with the balance sim (tools/balance.ts)
   *  so most nights kill (night one: about 55-90% at 7-12 guests) and each size stays near even (D55). */
  get candleNeed() { return Math.max(1, [0, 0, 0, 0, 2, 1, 6, 3, 3, 2, 3, 4, 3, 4, 3, 4][this.seats] - (this.log?.twist === 'double' && !this.sealed ? 1 : 0)) } // the contract's need is fixed at the deal
  /** Candles on the altar: today's taken ones plus any left from a night when no ritual kill used them. */
  get lit() { return this.carry + this.log.candles.filter(c => c.state === 'taken' && c.held === undefined).length }
  get held() { return this.log?.candles.filter(c => c.held === this.seat).length ?? 0 }
  /** At the altar, a Hollow lights the candles they carried in. */
  placeHeld() {
    const n = this.held; for (const c of this.log.candles) if (c.held === this.seat) c.held = undefined
    this.placedToday += n
    return n
  }
  /** An item changed hands: bought (on chain at the next slate) or used up. */
  private shop(id: number, item: keyof typeof BIT, used = false) { const l = used ? this.drops : this.buys; l[id] = (l[id] ?? 0) | BIT[item] }
  private holds(id: number, item: keyof typeof BIT) { return !!(((this.chainBag[id] ?? 0) | (this.buys[id] ?? 0)) & ~(this.drops[id] ?? 0) & BIT[item]) }
  private kit(by: number) { return this.isHuman(by) ? this.L[by].items : this.botKit }
  /** Can a Hollow strike today (dagger or poison)? One kill a day without candles, and only while the contract has spares. */
  get canStrike() { return this.phase === 'explore' && !this.strike && this.spares > 0 }
  /** The dagger: a Hollow kills a Keeper by day, when nobody else can see (the castle checks the room before calling).
   *  A shield turns it, and its owner sees who held the blade. */
  stab(target: number, by = this.seat, room: Room | null = null): 'killed' | 'shielded' | null {
    const v = this.players[target], a = this.players[by], kit = a && this.kit(by)
    if (!this.canStrike || !a?.alive || !a.traitor || !kit?.dagger || !v?.alive || target === by) return null
    if (v.traitor) { if (this.isHuman(by)) this.as(by, () => this.known.add(target)); return null } // the blade refuses its own
    kit.dagger = false
    this.shop(this.isHuman(by) ? by : this.botKitBy.dagger, 'dagger', true)
    if (v.shield) {
      v.shield = false
      if (this.holds(target, 'shield')) this.shop(target, 'shield', true)
      if (this.isHuman(target)) this.as(target, () => this.note('Shield', [`A blade came at you by day, and your shield turned it. You saw the hand: ${a.isYou ? 'yours' : a.name}.`], 'shield'))
      else this.sus[target][by] += 5 // a Keeper bot who saw the blade will say so
      this.strikes.push({ day: this.day, bell: Math.min(BELLS - 1, this.bell), room, victim: target, how: 'shielded' })
      return 'shielded'
    }
    this.fall(target, 'stabbed', by, room)
    return 'killed'
  }
  /** Poison the task station in a room: the next Keeper to work it drinks it. */
  poisonStation(room: Room, by = this.seat) {
    const a = this.players[by], kit = a && this.kit(by)
    if (this.phase !== 'explore' || !a?.alive || !a.traitor || !kit?.vial || this.poisonedAt) return false
    kit.vial = false; this.shop(this.isHuman(by) ? by : this.botKitBy.vial, 'poison', true); this.poisonedAt = room; this.poisonedBell = Math.min(3, this.bell)
    return true
  }
  /** A guest worked a station: if it was poisoned, a Keeper drinks it (an antidote saves them). */
  drink(room: Room, who = this.seat): 'dead' | 'saved' | null {
    const v = this.players[who]
    if (this.poisonedAt !== room || !v?.alive || v.traitor || !this.canStrike) return null // a Hollow knows to fake it; a second kill today waits
    this.poisonedAt = null
    const hasCup = this.isHuman(who) ? this.L[who].items.antidote : !!v.antidote
    if (hasCup) {
      if (this.holds(who, 'antidote')) this.shop(who, 'antidote', true)
      if (this.isHuman(who)) { this.L[who].items.antidote = false; this.as(who, () => this.note(ROOM_NAME[room], ['The station was poisoned. Your antidote burns the nightshade out of you. Someone wanted you dead.'], 'trap')) } else v.antidote = false
      this.strikes.push({ day: this.day, bell: Math.min(BELLS - 1, this.bell), room, victim: who, how: 'saved' })
      return 'saved'
    }
    this.fall(who, 'poisoned', -1, room)
    return 'dead'
  }
  /** Struck by day: dead at once here; the contract makes it official tonight (a SPARE blade), so nothing else dies tonight. */
  private fall(victim: number, how: 'stabbed' | 'poisoned', by: number, room: Room | null) {
    const v = this.players[victim]
    v.alive = false; v.out = { day: this.day, how }
    this.strike = { victim, how, day: this.day, by }
    this.strikes.push({ day: this.day, bell: Math.min(BELLS - 1, this.bell), room, victim, how })
    if (room) { // the Keepers ask who was near that room around that bell (for poison, around when it was poured)
      const b = how === 'poisoned' ? Math.max(0, this.poisonedBell) : Math.min(3, this.bell)
      const near = new Set([b - 1, b].filter(k => k >= 0).flatMap(k => this.at(room, k)))
      for (const k of this.bots) if (k.alive && !k.traitor) for (const id of near) if (id !== k.id && id !== victim) this.sus[k.id][id] += 0.6
    }
  }
  /** At dawn the bots spend at the Steward's counter: Keepers on shields and antidotes, the Hollow on a blade or a vial. */
  private botShop() {
    for (const b of this.shuffle(this.bots.filter(p => p.alive))) {
      if (!b.traitor) {
        if (!b.shield && this.stock.shield > 0 && b.coins >= SHIELD_COST && this.rand() < 0.2) { b.coins -= SHIELD_COST; this.stock.shield--; b.shield = true; this.shop(b.id, 'shield') }
        else if (!b.antidote && this.stock.antidote > 0 && b.coins >= ANTIDOTE_COST && this.rand() < 0.25) { b.coins -= ANTIDOTE_COST; this.stock.antidote--; b.antidote = true; this.shop(b.id, 'antidote') }
      } else if (this.day >= 2) {
        const team = this.bots.filter(p => p.alive && p.traitor && p !== b) // the Hollow pool their coins into one buyer, so a weapon is in reach
        const need = !this.botKit.dagger && this.stock.dagger > 0 ? DAGGER_COST : !this.botKit.vial && this.stock.poison > 0 ? POISON_COST : 0
        for (const t of team) { if (b.coins >= need) break; const give = Math.min(t.coins, need - b.coins); t.coins -= give; b.coins += give }
        if (!this.botKit.dagger && this.stock.dagger > 0 && b.coins >= DAGGER_COST && this.rand() < 0.6) { b.coins -= DAGGER_COST; this.stock.dagger--; this.botKit.dagger = true; this.botKitBy.dagger = b.id; this.shop(b.id, 'dagger') }
        else if (!this.botKit.vial && this.stock.poison > 0 && b.coins >= POISON_COST && this.rand() < 0.5) { b.coins -= POISON_COST; this.stock.poison--; this.botKit.vial = true; this.botKitBy.vial = b.id; this.shop(b.id, 'poison') }
      }
    }
  }
  /** Picking up a loose coin (whoever gets there first). */
  stray(id: number, who = this.seat) {
    const l = this.log.strays ?? [], i = l.findIndex(c => c.id === id)
    if (i < 0 || !this.players[who]?.alive) return 0
    const [c] = l.splice(i, 1); this.players[who].coins += c.value
    return c.value
  }
  /** Prying a coin purse loose. */
  purse(room: Room, who = this.seat) {
    const l = this.log.purses ?? [], i = l.indexOf(room)
    if (i < 0 || !this.players[who]?.alive) return 0
    l.splice(i, 1); this.players[who].coins += PURSE
    return PURSE
  }
  /** Your Séance answer (sealed): whether either named guest is Hollow, decrypted for you alone. */
  seanceRead(guests: number[], any: boolean) {
    const names = guests.map(i => this.players[i].name).join(' and ')
    this.note('Séance', [`You asked the spirits about ${names}. ${any ? 'The candle gutters: at least one of them is HOLLOW.' : 'The candle burns steady: none of them is Hollow.'} The question and the answer stayed sealed; only you can read them.`], 'clue')
  }
  /** Keeper relic: crack one lit candle on the altar. */
  split() {
    if (!this.items.splitter || this.you.traitor || this.lit < 1) return false // nothing on the altar yet: keep it
    this.items.splitter = false
    if (this.carry > 0) { this.carry--; return true }
    const c = this.log.candles.find(k => k.state === 'taken' && k.held === undefined)
    if (c) c.state = 'snuffed'
    return true
  }
  /** The day's shared work: room tasks you finished, and how many you secretly botched (Hollow). */
  private tally = false
  private tallying = false
  /** No dawn mini-game: the day starts at once, and the shared work is totted up when the table is called. */
  startDay() { if (this.phase !== 'mission') return; this.tally = true; this.phase = 'explore' }
  carry = 0

  addBot(): boolean {
    if (this.players.length >= this.seats) return false
    const [n, c] = CAST[this.players.length - 1]
    this.players.push(this.mk(n, c))
    return true
  }

  /** A person takes a bot's chair (multiplayer lobby). Returns their seat, or null when the table is full of people. */
  join(name: string, prefer = ''): number | null {
    while (this.addBot());
    const free = this.players.filter(q => !this.isHuman(q.id)), p = free.find(q => q.name === prefer) ?? free[0] // the chair of the guest they picked, if it's free
    if (!p || this.phase !== 'lobby') return null
    p.name = name.trim().slice(0, 12) || p.name
    this.humans.push(p.id)
    this.L[p.id] = newLens()
    return p.id
  }
  /** A person leaves the lobby: their chair goes back to a bot. */
  leave(id: number) {
    if (this.phase !== 'lobby' || id === 0) return
    this.humans = this.humans.filter(h => h !== id)
    delete this.L[id]
    this.players[id].name = CAST[id - 1][0]
  }

  /** Sealed: friends who left. The runner sends a blank for them on chain, so the castle counts them blank too. */
  away: number[] = []
  isAway(id: number) { return !!this.away?.includes(id) }
  /** A friend gone from a sealed game: blank on chain from now on, and blank here, so both reach the same verdicts. */
  goAway(id: number) { if (!this.isAway(id)) (this.away ??= []).push(id); this.drop(id) }
  /** They came back: their seat is theirs again (their own tab sends their moves on chain). */
  rejoin(id: number) { const i = (this.away ??= []).indexOf(id); if (i >= 0) this.away.splice(i, 1); /* in place: a running chain phase reads this list */ if (!this.humans.includes(id)) this.humans.push(id); this.L[id] ??= newLens() }
  /** A person left mid-game: a bot plays their seat from now on, and anything that was only waiting for them goes ahead. */
  drop(id: number) {
    if (id === 0) return
    this.humans = this.humans.filter(h => h !== id)
    const waiting = (done: (h: number) => boolean) => this.humans.some(h => this.players[h].alive && !done(h))
    if (this.phase === 'table' && this.cast.length && !waiting(h => this.cast.includes(h))) { const h = this.cast[0]; this.as(h, () => this.vote(this.log.votes[h])) }
    const ins = Object.keys(this.nightIn).map(Number).filter(h => this.isHuman(h))
    if (this.phase === 'night' && !waiting(h => !!this.nightIn[h])) {
      const h = ins[0]
      if (h === undefined) this.night() // nobody living is left to wait for (the host is a ghost): the night goes ahead
      else { const x = this.nightIn[h]; this.as(h, () => { this.nightChoice = x.ch; this.night(x.victim, x.o) }) }
    }
  }
  /** Small per-person moves the screen makes: a night card picked, coins picked up. */
  choose(ch: NightChoice) { this.nightChoice = ch }
  gain(n: number) { if (n > 0 && n <= 50) this.you.coins += n }

  /** role: 'hollow' or 'keeper' forces yours (practice mode); otherwise the dice decide. */
  start(role?: 'hollow' | 'keeper', dealt?: boolean[]) {
    while (this.addBot());
    const ids = this.players.map(p => p.id)
    if (dealt) { // a sealed game: the contract dealt the roles under encryption; each seat decrypted its own
      if (dealt.length !== this.players.length || dealt.filter(Boolean).length !== this.hollowCount) throw new Error('bad deal')
      dealt.forEach((h, i) => { this.players[i].traitor = h })
    } else {
      if (role) { ids.splice(0, 1); if (role === 'hollow') this.you.traitor = true }
      for (let k = role === 'hollow' ? 1 : 0; k < this.hollowCount; k++) this.players[ids.splice(Math.floor(this.rand() * ids.length), 1)[0]].traitor = true
    }
    const signs = this.shuffle(SIGILS)
    for (const p of this.players) if (p.traitor) this.sigil.set(p.id, signs.shift()!)
    this.sus = this.players.map(() => this.players.map(() => this.rand() * 0.3))
    this.reason = this.players.map(() => null)
    this.missionShift = Math.floor(this.rand() * MISSIONS.length)
    this.phase = 'letter'
  }

  partners() { return this.players.filter(p => p.traitor && p.id !== this.seat) }
  /** A Hollow's partners are hooded: you know only those who unmasked to you, or whom the blade refused. */
  sigil = new Map<number, string>()
  knownPartners() { return this.partners().filter(p => this.known.has(p.id)) }
  /** Unmask at the altar: each hooded partner answers in kind, or keeps their hood. */
  unmask() {
    if (!this.you.traitor || this.unmasked) return [] as Player[]
    this.unmasked = true
    const shown = this.partners().filter(p => !this.known.has(p.id) && this.rand() < 0.6)
    for (const p of shown) this.known.add(p.id)
    return shown
  }
  /** Tonight's chalk at the altar from the Hollow bots, shown to you before you choose. Fixed once per night. */
  altarVotes(): { id: number; target: number }[] {
    if (this.plan.day !== this.day || !this.plan.altar) {
      this.planNight()
      const prey = this.alive.filter(p => !p.traitor), m = this.log.marked
      this.plan.altar = this.alive.filter(p => p.traitor && !this.isHuman(p.id)).map(p => ({
        id: p.id, target: this.mindKill !== null && prey.some(q => q.id === this.mindKill) ? this.mindKill : m !== null && prey.some(q => q.id === m) && this.rand() < 0.7 ? m : this.pick(prey).id,
      }))
    }
    return this.plan.altar
  }
  avgSus(t: number) {
    const f = this.bots.filter(b => !b.traitor && b.id !== t)
    return f.length ? f.reduce((s, b) => s + this.sus[b.id][t], 0) / f.length : 0
  }
  /** Each bot's temper, fixed for the game: open to persuasion, stubborn, or contrary. */
  private tempers: ('open' | 'stubborn' | 'contrary')[] = []
  temper(b: number) { return this.tempers[b] ??= this.pick(['open', 'open', 'stubborn', 'contrary'] as const) }
  topSuspect(b: number) {
    const o = this.alive.filter(p => p.id !== b)
    return o.reduce((m, p) => this.sus[b][p.id] > this.sus[b][m.id] ? p : m, o[0])
  }

  // ---------------------------------------------------------------- a new day

  beginDay() {
    this.day++
    this.lean = {}; this.mindKill = null; this.botch = {}; this.guards = {}; this.recruitPick = undefined
    if (this.letter && this.letter.day === this.day - 1 && !this.isHuman(this.letter.to)) { // a bot reads its red letter: a guest the table distrusts is likelier to take it
      const b = this.letter.to, row = this.sus.map(r => r[b] ?? 0), mean = row.reduce((a, c) => a + c, 0) / Math.max(1, row.length)
      this.letter.join = this.rand() < Math.min(0.75, 0.4 + mean * 0.1)
    }
    const open = openRooms(this.day, this.chapter)
    // lockdown never seals the ground floor or a floor that only opened today
    const floors = [...new Set(open.map(r => ROOM_FLOOR[r]))].filter(f => f !== 1 && FLOOR_DAY[f] < this.day)
    const roll: Twist = this.day < 2 ? null : this.pick(['storm', floors.length ? 'lockdown' : 'portrait', 'portrait', 'double', null] as Twist[])
    // the Loggia's forecast board called it yesterday, and it's right 7 times in 10
    let twist: Twist = this.day >= 2 && this.forecast !== undefined && this.rand() < 0.7 && (this.forecast !== 'lockdown' || floors.length) ? this.forecast : roll
    if (this.sealed && twist === 'double') twist = null // sealed: the contract's candle need can't change mid-game
    this.forecast = this.pick(['storm', 'lockdown', 'portrait', 'double', null] as Twist[])
    const lockedFloor = twist === 'lockdown' ? this.pick(floors) : null
    const usable = open.filter(r => ROOM_FLOOR[r] !== lockedFloor)
    const hungry = this.logs.at(-1)?.quiet ? 2 : 0 // after a quiet night the altar hungers: more candles burn, so a good snuffer can't blank every night (sim: 2 snuffs a day quieted 64% of night ones)
    const candles = this.shuffle(usable).slice(0, CANDLES + hungry).map(room => ({ room, state: 'lit' as 'lit' | 'taken' | 'snuffed' }))
    const visits: Room[][] = this.players.map(() => [])
    for (const p of this.bots) {
      // Traitors drift toward the rooms where ritual candles burn
      const want = p.traitor ? this.shuffle(candles.map(c => c.room)).slice(0, 3) : []
      const mine: Room[] = []
      for (const r of [...want, ...this.shuffle(usable)]) if (mine.length < 3 && !mine.includes(r)) mine.push(r)
      visits[p.id] = mine
    }
    for (const k of this.planted) if (k.day === this.day && !k.room) k.room = this.pick(candles).room // the forged line sits beside a candle
    // the bells in order: the room each guest stands in when that bell rings
    const slots: (Room | null)[][] = this.players.map(p => {
      const row: (Room | null)[] = Array(BELLS).fill(null)
      if (this.isHuman(p.id)) return row // a person's row is written by where they walk
      const bells = this.shuffle([...Array(BELLS).keys()]).slice(0, visits[p.id].length).sort()
      bells.forEach((b, i) => row[b] = visits[p.id][i])
      return row
    })
    // at dawn the Traitors tilt a portrait: the Faithful who suspects them most
    const prey = this.alive.filter(p => !p.traitor)
    const marked = prey.length ? prey.reduce((m, p) => this.danger(p.id) > this.danger(m.id) ? p : m, prey[0]).id : null
    for (const h of this.humans) this.L[h].spotted = false
    this.logs.push({
      day: this.day, visits, slots, mine: this.players.map(() => Array.from({ length: BELLS }, () => [])), smudged: [], read: this.players.map(() => []), readTo: this.players.map(() => ({})), votes: this.players.map(() => null), candles, purses: this.shuffle(usable.filter(u => !candles.some(c => c.room === u))).slice(0, pursesFor(this.seats)),
      strays: Array.from({ length: straysFor(this.seats) }, (_, id) => ({ id, room: this.pick(usable), value: 3 + Math.floor(this.rand() * 6) })), lit: 0, banished: null, murdered: null,
      blocked: false, quiet: false, mission: null, twist, marked, lockedFloor, verdict: null, cost: null, sealed: [], talk: [],
    })
    // yesterday's failed vote lands today
    if (this.curse === 'sealed') this.sealRoom()
    if (this.curse === 'candle') { const c = candles.find(k => k.state === 'lit'); if (c) c.state = 'taken' }
    this.curse = null
    this.investigate()
    this.botShop()
    for (const h of this.humans) Object.assign(this.L[h] ??= newLens(), { chats: 0, hchats: 0, torches: this.players[h].alive ? TORCHES : 0, tasksDone: 0, botched: 0, paid: 0, placedToday: 0, wished: false, acted: false, asked: 0, nightChoice: { kind: 'sleep' } })
    this.tally = false
    this.bell = 0
    this.coldSpot = null
    this.nightIn = {}
    this.phase = 'mission'
  }

  private danger(id: number) {
    const ts = this.alive.filter(p => p.traitor)
    if (this.isHuman(id)) return ts.reduce((s, t) => s + this.avgSus(t.id), 0) * 0.5 + this.rand() + (this.L[id]?.spotted ? 3 : 0)
    return ts.reduce((s, t) => s + this.sus[id][t.id], 0) + this.rand() * 0.8
  }

  /** Bots gather their own (noisy) evidence each morning; Traitor bots plant forged letters. */
  private investigate() {
    const traitors = this.alive.filter(p => p.traitor)
    for (const b of this.bots) {
      if (b.traitor) {
        const f = this.alive.filter(p => !p.traitor)
        // the Hollow coordinate: all of them lean on the Keeper the table already doubts most
        if (f.length) this.reason[b.id] = f.reduce((m, p) => this.avgSus(p.id) > this.avgSus(m.id) ? p : m, f[0]).id
        continue
      }
      if (this.rand() > (this.chapter === 2 ? 0.85 : 0.55) * Math.min(1, 8 / this.alive.length)) continue // a bigger table is noisier: about as many real leads a day at any size
      const others = this.alive.filter(p => p.id !== b.id)
      const t = traitors.length && this.rand() < Math.min(0.75, 0.3 + this.day * 0.08) ? this.pick(traitors) : this.pick(others)
      this.sus[b.id][t.id] += 1.2
      this.reason[b.id] = t.id
    }
    const f = this.alive.filter(p => !p.traitor)
    if (traitors.some(t => !this.isHuman(t.id)) && f.length && this.rand() < (this.hollowCount === 1 ? 0.8 : 0.5)) this.forge(this.pick(f).id)
  }

  forge(target: number) {
    this.forged.add(target)
    for (const b of this.bots) if (!b.traitor && b.id !== target && this.rand() < 0.3) this.sus[b.id][target] += 1
  }

  private sealRoom() {
    const open = openRooms(this.day, this.chapter).filter(r => ROOM_FLOOR[r] !== this.log.lockedFloor && !this.log.sealed.includes(r))
    if (!open.length) return
    const r = this.pick(open)
    this.log.sealed.push(r)
    for (const v of this.log.visits) { const i = v.indexOf(r); if (i >= 0) v.splice(i, 1) }
    for (const row of this.log.slots) row.forEach((x, k) => { if (x === r) row[k] = null })
  }

  /** The morning mission. Public: progress / goal, how many hands helped, how many sabotaged. Never who. */
  /** The castle's task bar moves at each bell: the Keepers' tasks finished since the last one. A Hollow's faked tasks add nothing. */
  private payBell(bots = true) {
    if (this.flood?.day === this.day) return // play-test #8: the bar kept rising mid-flood. Everyone is bailing: no bell share now, and your tasks count at the next bell
    let add = 0
    for (const p of this.alive) {
      if (this.isHuman(p.id)) { const k = this.L[p.id], done = p.traitor ? 0 : Math.min(4, k.tasksDone); add += Math.max(0, done - (k.paid ?? 0)) * 4; k.paid = done }
      else if (bots && !p.traitor) add += 2 + Math.floor(this.rand() * 2) // a Keeper bot's share of the bell (8-12 a day)
    }
    this.log.barGain = (this.log.barGain ?? 0) + add // shown at once; counted into the Hoard at dusk, where wins are checked
  }
  mission(score: number, youSabotage = false) {
    if (this.phase !== 'mission') throw new Error('no mission now')
    if (this.tallying) { // dusk: the last tasks pay in; the bar already moved bell by bell
      for (let b = this.bell; b < BELLS; b++) this.payBell() // bells the day never rang still pay the bots' share
      this.payBell(false) // and your tasks after the last bell
      this.hoard += this.log.barGain ?? 0
      const goal = this.alive.length * 12, gained = this.log.barGain ?? 0
      this.log.mission = { name: 'the day’s room tasks', gained, saboteurs: 0, progress: gained, goal, contributions: this.alive.length, grade: gained >= goal * 0.6 ? 'good' : 'poor' }
      this.phase = 'explore'
      this.fareCheck()
      return this.log.mission
    }
    const sab: number[] = []
    let progress = 0
    for (const p of this.alive) {
      if (this.isHuman(p.id)) {
        const k = this.L[p.id], mine = this.tallying ? Math.min(4, k.tasksDone - k.botched) : p.id === this.seat ? score : 0
        if ((this.tallying ? k.botched > 0 : youSabotage && p.id === this.seat) && p.traitor) sab.push(p.id); else { progress += mine * 4 }
      }
      else if (p.traitor && (this.botch?.[p.id] ?? this.rand() < 0.5)) sab.push(p.id)
      else progress += 8 + Math.floor(this.rand() * 5)
    }
    const goal = this.alive.length * 12
    progress = Math.max(0, Math.min(goal, progress - sab.length * 6))
    const r = progress / goal
    const grade: Grade = r >= 0.85 ? 'excellent' : r >= 0.6 ? 'good' : r >= 0.35 ? 'poor' : 'failed'
    // consequences: an extra room, a sealed room, or a candle quietly carried to the altar for the Hollow
    // tallied at dusk (the live game): the day is over, so only the Hoard and the saboteur count matter
    if (!this.tallying && grade === 'excellent' && this.you.alive) this.torches++
    if (!this.tallying && grade === 'poor') this.sealRoom()
    if (!this.tallying && grade === 'failed') { const c = this.log.candles.find(k => k.state === 'lit'); if (c) c.state = 'taken' }
    // suspicion: bots see exactly what you see, the count and nothing else. Who sabotaged stays sealed (the FHE promise),
    // so a sabotaged mission only makes each Keeper twitchy about someone at random.
    for (const b of this.bots) if (!b.traitor && sab.length) { const o = this.pick(this.alive.filter(p => p.id !== b.id)); this.sus[b.id][o.id] += 0.25 }
    this.hoard += progress
    this.log.mission = { name: this.tallying ? 'the day’s room tasks' : MISSIONS[this.missionIndex], gained: progress, saboteurs: sab.length, progress, goal, contributions: this.alive.length - sab.length, grade }
    this.phase = 'explore'
    this.fareCheck()
    return this.log.mission
  }

  // ---------------------------------------------------------------- rooms

  searched(room: Room) { return this.log.visits[this.seat].includes(room) }
  visitorsOf(room: Room, day = this.log) { return this.players.filter(p => p.alive && p.id !== this.seat && day.visits[p.id].includes(room)) }
  canSearch(room: Room) {
    return this.phase === 'explore' && this.you.alive && this.torches > 0 && !this.searched(room) && this.log.lockedFloor !== ROOM_FLOOR[room] && !this.log.sealed.includes(room)
      && openRooms(this.day, this.chapter).includes(room)
  }

  /** A candle you reach before anyone else: Faithful snuff it, Traitors carry it to the Turret. */
  candle(room: Room) {
    const c = this.log.candles.find(k => k.room === room && k.state === 'lit')
    if (!c) return null
    c.state = this.you.traitor ? 'taken' : 'snuffed'
    c.bell = Math.min(BELLS - 1, this.bell)
    if (!this.you.traitor) this.stubs++
    if (this.you.traitor) {
      c.held = this.seat
      for (const id of this.at(room, c.bell)) if (id !== this.seat && !this.players[id].traitor) this.sus[id][this.seat] += 0.9 // they saw you in there
    }
    return c.state
  }

  /** ok = you passed the room's mini-game. A failed task spends the torch and finds nothing. */
  search(room: Room, ok = true, botch = false): Finding {
    if (!this.canSearch(room) || room === 'wing') throw new Error('cannot search')
    const chapel2 = room === 'chapel' && this.day >= 3
    if (chapel2 && this.torches < 2) throw new Error('needs two torches')
    this.torches -= chapel2 ? 2 : 1
    this.log.visits[this.seat].push(room)
    if (ok) { this.tasksDone++; if (botch && this.you.traitor) this.botched++ } // every finished task is shared work toward the Hoard
    const you = this.you, vis = this.visitorsOf(room), trace = vis.some(p => p.traitor)
    const L: string[] = []
    let fx: Fx = 'clue', n = 0
    const names: number[] = []
    const coins = (lo: number, hi: number) => { n = Math.max(1, Math.round((lo + Math.floor(this.rand() * (hi - lo + 1))) / 4)); if (!you.traitor) this.log.barGain = (this.log.barGain ?? 0) + n; fx = 'coins'; return n } // task gold fills the castle's bar; shop coins come only from the floor
    const glimpse = () => {
      if (!vis.length) { L.push('Nobody else came here today.'); return }
      const p = this.pick(vis); names.push(p.id)
      L.push(`You find ${p.name}’s tracks here from today.`)
    }
    if (!ok) {
      const f: Finding = { day: this.day, room: ROOM_NAME[room], lines: ['You fumble the task. The torch gutters out and you find nothing.'], fx: 'nothing' }
      this.findings.unshift(f)
      return f
    }
    const bots = this.bots, t = bots.filter(p => p.traitor), f = bots.filter(p => !p.traitor)
    switch (room) {
      case 'library':
        if (!this.pagesFit && t.length && f.length >= 3 && this.rand() < 0.5) {
          this.pagesFit = true
          // old pages lie one time in three: then all three names are Keepers
          const tr = this.rand() < 2 / 3 ? this.pick(t) : null
          const three = this.shuffle(tr ? [tr, ...this.shuffle(bots.filter(p => p.id !== tr.id)).slice(0, 2)] : this.shuffle(f).slice(0, 3))
          three.forEach(p => names.push(p.id))
          L.push(`The ledger pages fit: “${three.map(p => p.name).join(', ')}”. One of them may be Hollow. (Old pages lie about one time in three.)`)
        } else { coins(6, 14); L.push(`The torn pages are blank stubs, but a gold seal was pressed in one: +${n} gold for the castle’s bar.`) }
        break
      case 'gallery': {
        coins(8, 20)
        L.push(`Behind a portrait, a hidden safe: +${n} gold for the castle’s bar.`)
        const dead = this.players.filter(p => p.out?.how === 'murdered' || p.out?.how === 'poisoned'), hol = this.alive.filter(p => p.traitor && p.id !== this.seat)
        if (!this.ghostEyes && dead.length && hol.length) { // once a game, a murdered guest's portrait looks at someone
          this.ghostEyes = true
          const d = this.pick(dead), at = this.rand() < 0.65 ? this.pick(hol) : this.pick(this.alive.filter(p => p.id !== this.seat))
          names.push(at.id); L.push(`${d.name}’s cracked portrait has changed: the painted eyes now stare at ${at.isYou ? 'you' : at.name}. (Ghosts are right about two times in three.)`)
        }
        const m = this.log.marked
        if (m !== null && this.players[m].alive && this.rand() < 0.7) { names.push(m); L.push(`${m === this.seat ? 'Your own' : `${this.players[m].name}’s`} portrait hangs crooked. Someone has marked them.`) }
        break
      }
      case 'chapel': {
        if (this.day < 3) { this.torches++; L.push('The votive candles refuse to light. Come back on day 3 (torch returned).'); fx = 'nothing'; break }
        const k = this.alive.filter(p => p.traitor).length
        L.push(you.traitor ? 'The chapel candles flare as you pass. They know what you are, and keep it to themselves.' : `The candles flare ${k} time${k === 1 ? '' : 's'}: ${k} Hollow still walk${k === 1 ? 's' : ''} these halls.`)
        break
      }
      case 'kitchen':
        if (!this.items.antidote && this.stock.antidote > 0 && this.rand() < 0.4) { this.stock.antidote--; this.items.antidote = true; fx = 'item'; L.push('Behind the spice jars: a clean cup, an ANTIDOTE. It saves you from one poisoned station.') }
        L.push(this.poisonedAt ? 'A vial of nightshade is missing from the shelf. Somewhere in the castle, a station is poisoned.' : this.stock.poison < STOCK.poison ? 'One vial is gone, and its stopper sits clean. The poison was used, or is still in someone’s pocket.' : 'Every vial is on its shelf.')
        break
      case 'dining': {
        const b = this.pick(bots), s = this.topSuspect(b.id)
        names.push(b.id, s.id)
        L.push(`${b.name}’s place card has a name scratched on the back: ${s.isYou ? 'yours' : s.name}.`)
        break
      }
      case 'well':
        coins(5, 20); L.push(`The bucket comes up heavy: +${n} gold for the castle’s bar.`)
        if (this.rand() < 0.5) glimpse()
        break
      case 'tapestry': {
        coins(10, 20); L.push(`A coin purse stitched into the hem: +${n} gold for the castle’s bar.`)
        const c = this.log.candles.find(k => k.state === 'lit')
        if (c && this.rand() < 0.4) { c.state = you.traitor ? 'taken' : 'snuffed'; fx = 'candle'; L.push(`A ritual candle tucked behind the weave. You ${you.traitor ? 'pocket' : 'snuff'} it.`) }
        break
      }
      case 'music': {
        const last = vis[vis.length - 1]
        if (last) { names.push(last.id); L.push(`The organ still hums. ${last.name} played it today.`) } else L.push('The organ is cold. Nobody played today.')
        break
      }
      case 'study': this.items.seal = true; fx = 'item'; L.push('The dial clicks open: a Vote Seal. At the Round Table, tap USE VOTE SEAL to see whom one guest will chalk.'); break
      case 'armory':
        if (vis.length) { names.push(vis[0].id); L.push(`The rack is empty. ${vis[0].name} took today’s shield.`) }
        else if (you.shield) { L.push('You already carry a shield. You leave this one.'); fx = 'nothing' }
        else { you.shield = true; fx = 'shield'; L.push('You buckle on a shield. It stops one murder.') }
        break
      case 'bath': {
        L.push(`${this.temperature} °C and raining. The forecast board reads: ${FORECAST[String(this.forecast)]} (right 7 times in 10).`)
        L.push(vis.length ? `${vis.length} pair${vis.length > 1 ? 's' : ''} of wet footprints crossed the terrace today.` : 'No wet footprints on the terrace today.')
        if (trace) L.push('One trail leaves drops of black wax.')
        glimpse()
        break
      }
      case 'linen':
        if (!this.items.key) { this.items.key = true; fx = 'item'; L.push('Behind a loose panel: a brass key. It opens the Hollow’s floor hatches (Kitchen ↔ Chapel, Dining Room ↔ Crypt, Music Room ↔ Armory, Tunnels ↔ Ice House), but anyone who sees you climb will take you for Hollow.') }
        else { L.push('Only sheets and moths.'); fx = 'nothing' }
        break
      case 'wine': {
        const r = this.rand()
        if (r < 0.4) { coins(15, 30); L.push(`A forgotten stash between the casks: +${n} gold for the castle’s bar.`) }
        else if (trace && r < 0.8) { const p = this.pick(vis); names.push(p.id); L.push(`A pot of black wax hidden behind a cask: a Hollow came here today. ${p.name}’s glove lies nearby, but ${p.name} was only one of the guests down here.`) } // anyone who stood here: a straight name was a free unmasking
        else { L.push('Empty casks and cobwebs.'); fx = 'nothing' }
        break
      }
      case 'crypt':
        if (trace) {
          const lost = Math.min(15, you.coins); you.coins -= lost; fx = 'trap'; n = lost
          L.push(`A tripwire! The Hollow trapped the crypt today. ${lost ? `You drop ${lost} silver in the dark.` : 'Lucky your purse was empty.'}`)
        } else { coins(30, 50); L.push(`You slide the tomb lid: +${n} gold for the castle’s bar.`) }
        break
      case 'vault': {
        const s = this.logs.reduce((k, l) => k + (l.mission?.saboteurs ?? 0), 0)
        L.push(`The Hoard holds ${this.hoard} gold. The ledger counts ${s} sabotaged hand${s === 1 ? '' : 's'} across the missions.`)
        break
      }
      case 'dungeon': {
        const lm = [...this.logs].reverse().find(l => l.murdered !== null && l.day < this.day)
        if (!lm) { L.push('The cells are silent. No ghost walks here yet.'); fx = 'nothing'; break }
        const v = lm.murdered!
        const met = this.players.filter(p => p.alive && p.id !== v && p.id !== this.seat && lm.visits[p.id].some(r => lm.visits[v].includes(r)))
        const tm = met.filter(p => p.traitor)
        const who = tm.length && this.rand() < 0.6 ? this.pick(tm) : met.length ? this.pick(met) : null
        if (who) { names.push(who.id); L.push(`${this.players[v].name}’s ghost: “On my last day I crossed paths with ${who.name}.”`) }
        else L.push(`${this.players[v].name}’s ghost only weeps.`)
        break
      }
      case 'icehouse': {
        const prev = this.logs[this.logs.length - 2]
        const ballots = prev ? prev.votes.map((v, i) => [i, v] as const).filter(([i, v]) => v !== null && i !== this.seat) : []
        if (!ballots.length) { L.push('Only ice. Come back after a vote.'); fx = 'nothing'; break }
        // sealed: slates live encrypted on chain until the Chronicle, so no room may read one (the castle would contradict the seal)
        if (this.sealed) { coins(6, 12); L.push(`Yesterday’s slates froze in the ice, still sealed. Not even the cold can read a chalk the contract keeps. You chip out a little gold for the castle’s bar: +${n}.`); break }
        for (const [i, v] of this.shuffle([...ballots]).slice(0, 2)) { names.push(i); L.push(`A frozen slate: ${this.players[i].name} chalked ${v === this.seat ? 'you' : this.players[v!].name}.`) }
        break
      }
      case 'tunnels': coins(6, 14); L.push(`Gold dropped in the dark: +${n} for the castle’s bar.`); break
      case 'belltower': // sealed: the contract counts every slate once, so the bell can't double one
        if (this.sealed) { coins(6, 12); L.push(`You ring the great bell. On a sealed table every slate counts once, but the bell-ringer's box held +${n} gold for the castle's bar.`); break }
        this.items.double = true; fx = 'item'; L.push('You ring the great bell. At the next table your slate counts twice.'); break
      case 'clock': L.push('The Bell Board, chalked by the clockwork after every bell:', ...this.candleBoard()); fx = 'clue'; break
      case 'observatory': L.push('Through the spyglass: every guest shows on your map for 20 seconds.'); fx = 'item'; break
      case 'battlements': coins(8, 16); L.push(`Gulls’ nests full of lost gold: +${n} for the castle’s bar.`); break
      case 'rookery': {
        const b = this.pick(bots), o = this.alive.filter(p => p.id !== b.id)
        const trust = o.reduce((m, p) => this.sus[b.id][p.id] < this.sus[b.id][m.id] ? p : m, o[0])
        names.push(b.id); L.push(`A raven drops ${b.name}’s note: “I trust ${trust.isYou ? 'you' : trust.name}.”`)
        break
      }
    }
    // every room keeps a ledger of who stood in it at each bell: the part of every task that adds up
    if (room !== 'clock') {
      L.push(`— The ${ROOM_NAME[room].replace(/^The /, '')} ledger —`, ...this.ledger(room))
      const gone = this.log.candles.find(k => k.room === room && k.state !== 'lit' && k.bell !== undefined && k.bell < this.bell)
      // only the bell the candle vanished at is evidence against anyone
      const fake = this.planted.find(k => k.day === this.day && k.room === room && this.players[k.id].alive)
      if (gone) {
        // whoever stood here at that bell, or the one before it: the candle went some time in between
        const span = [...new Set([...this.at(room, gone.bell!), ...gone.bell! > 0 ? this.at(room, gone.bell! - 1) : []])]
        const ids = [...span, ...fake ? [fake.id] : []], sm = this.log.smudged.includes(`${room}:${gone.bell}`)
        const hid = sm ? ids.find(i => this.players[i].traitor) ?? ids[0] : -1
        for (const id of ids) if (id && id !== hid && !names.includes(id)) names.push(id)
      }
    }
    if (this.you.traitor && names.some(i => i !== this.seat && this.players[i].traitor)) { // a clue against your own partner: the Hollow pocket it
      L.push('This points at your partner. You slip it into your sleeve: nobody else will ever read it. (Want it pointing elsewhere? Forge a letter tonight.)')
      names.splice(0, names.length, ...names.filter(i => !this.players[i].traitor))
    }
    const fnd: Finding = { day: this.day, room: ROOM_NAME[room], lines: L, fx, n, names }
    this.findings.unshift(fnd)
    return fnd
  }

  /** Guest Wing: search one guest's bedchamber. If they walk in, they will suspect you. */
  searchChamber(target: number, ok = true): Finding {
    if (!this.canSearch('wing') || target === this.seat) throw new Error('cannot search')
    this.torches--
    this.log.visits[this.seat].push('wing')
    const p = this.players[target], L: string[] = []
    let fx: Fx = 'clue'
    if (!ok) { L.push('A floorboard creaks and you flee empty-handed.'); fx = 'nothing' }
    else {
      // what their day left on them: each find is checkable against their alibi at the table
      const went = this.log.visits[target], CELLAR: Room[] = ['wine', 'crypt', 'vault', 'dungeon', 'icehouse', 'tunnels'], WET: Room[] = ['well', 'bath', 'battlements']
      const took = this.log.candles.some(c => c.state !== 'lit' && c.bell !== undefined && this.log.slots[target][c.bell] === c.room)
      if (this.forged.has(target)) L.push(`A diary in ${p.name}’s drawer, but the hand isn’t theirs. Someone wants it found. (A Hollow forgery?)`)
      if (took && this.rand() < 0.7) L.push(`Red ritual wax on ${p.name}’s gloves, still soft. They handled a ritual candle today.`)
      if (went.some(r => CELLAR.includes(r))) L.push(`Soot on ${p.name}’s cuffs: they were down in the cellars today.`)
      if (went.some(r => WET.includes(r))) L.push(`${p.name}’s hem is wet: they were out by the water today.`)
      const prev = this.logs[this.logs.length - 2]
      if (p.traitor && prev && prev.lit >= 0 && this.day > 2 && this.rand() < 0.4) L.push(`${p.name}’s bed was cold before dawn: they were out last night.`)
      if (!this.you.traitor && !this.items.splitter && this.rand() < (p.traitor ? 0.25 : 0.1)) { this.items.splitter = true; fx = 'item'; L.push('Wrapped in a stocking: a WAX SPLITTER. At the Round Table, tap WAX SPLITTER to crack one ritual candle on the altar.') }
      if (!L.length) { L.push(`${p.name}’s chamber: letters from home, clean boots, a made bed. Nothing today.`); fx = 'nothing' }
    }
    if (this.rand() < 0.3) { this.sus[target][this.seat] += 2; L.push(`${p.name} walks in on you! They will remember this.`); this.memory.push({ day: this.day, kind: 'searched', by: this.seat, of: target }) }
    else if (this.rand() < 0.5) { this.sus[target][this.seat] += 0.5; this.memory.push({ day: this.day, kind: 'searched', by: this.seat, of: target }) } // they notice the mess later
    const f: Finding = { day: this.day, room: `Guest Wing · ${p.name}`, lines: L, fx, names: [target] }
    this.findings.unshift(f)
    return f
  }

  /** The rose garden: a rose in the knight's gauntlet, 5 coins, once a day. */
  wish(): Finding | null {
    const y = this.you
    if (this.phase !== 'explore' || this.wished || y.coins < WISH_COST || !y.alive) return null
    this.wished = true
    y.coins -= WISH_COST
    const r = this.rand()
    const vis = this.bots.filter(() => this.rand() < 0.3)
    const f: Finding = r < 0.35 ? (y.coins += 20, { day: this.day, room: 'Rose Garden', lines: ['The knight’s gauntlet closes and opens: +20 silver.'], fx: 'silver', n: 20 })
      : r < 0.5 && !y.shield ? (y.shield = true, { day: this.day, room: 'Rose Garden', lines: ['A silver charm hangs on the rose. You have a shield.'], fx: 'shield' })
      : { day: this.day, room: 'Rose Garden', lines: [vis.length ? `Petals trail toward the gate: ${vis[0].name} passed by today.` : 'The rose wilts. Nothing.'], fx: vis.length ? 'clue' : 'nothing', names: vis.length ? [vis[0].id] : [] }
    this.findings.unshift(f)
    return f
  }

  /** Entrance Hall bell board: how often each open room was used today (counts only, never names). */
  bellBoard() {
    return openRooms(this.day, this.chapter).map(r => ({ room: r, n: this.players.filter(p => p.alive && this.log.visits[p.id].includes(r)).length })).filter(x => x.n)
  }

  note(room: string, lines: string[], fx: Fx = 'clue') { this.findings.unshift({ day: this.day, room, lines, fx }) }

  // ---------------------------------------------------------------- shop

  buy(item: 'shield' | 'torch' | 'seal' | 'forge' | 'poison' | 'dagger' | 'antidote', target?: number): boolean {
    const y = this.you
    const cost = { shield: SHIELD_COST, torch: TORCH_COST, seal: SEAL_COST, forge: FORGE_COST, poison: POISON_COST, dagger: DAGGER_COST, antidote: ANTIDOTE_COST }[item]
    if (y.coins < cost || !y.alive) return false
    if (item === 'shield') { if (y.shield || this.stock.shield < 1) return false; this.stock.shield--; y.shield = true }
    if (item === 'antidote') { if (this.items.antidote || this.stock.antidote < 1) return false; this.stock.antidote--; this.items.antidote = true }
    if (item === 'dagger') { if (!y.traitor || this.items.dagger || this.stock.dagger < 1) return false; this.stock.dagger--; this.items.dagger = true }
    if (item === 'torch') { if (this.phase !== 'explore') return false; this.torches++ }
    if (item === 'seal') { if (this.items.seal) return false; this.items.seal = true }
    if (item === 'forge') { if (!y.traitor || target === undefined || target === this.seat) return false; if (this.players[target].traitor) { this.known.add(target); return false } this.forge(target) }
    if (item === 'poison') { if (!y.traitor || this.items.vial || this.stock.poison < 1) return false; this.stock.poison--; this.items.vial = true }
    y.coins -= cost
    if (item in BIT) this.shop(this.seat, item as keyof typeof BIT)
    return true
  }

  /** The contract read a guest's role by your Lantern relic (sealed): it burnt out, and only you saw the answer. */
  lanternRead(target: number, hollow: boolean) {
    this.items.relicLantern = false
    this.note('Lantern', [`The contract held your Lantern to ${this.players[target].name}: ${hollow ? 'HOLLOW' : 'a Keeper'}. Nobody else can read it.`], 'item')
  }

  /** A relic the contract drew for you under encryption (sealed games): 1 Ward, 2 Vote Seal, 3 Lantern, 4 Silver. */
  relic(kind: number): Finding | null {
    const y = this.you, room = 'Sealed relic'
    const f: Finding | null =
      kind === 1 ? (y.shield = true, { day: this.day, room, lines: ['A WARD, drawn on chain: it stops one blade in the night. The contract holds it encrypted, so not even the Hollow know you carry it.'], fx: 'shield' })
      : kind === 2 ? (this.items.seal = true, { day: this.day, room, lines: ['A VOTE SEAL, drawn on chain. At the Round Table, tap USE VOTE SEAL to see whom one guest will chalk.'], fx: 'item' })
      : kind === 3 ? (this.items.relicLantern = true, { day: this.day, room, lines: ['A LANTERN, drawn on chain. At the Round Table, tap the lantern beside one guest: the contract shows their true role to you alone.'], fx: 'item' })
      : kind === 4 ? (y.coins += 15, { day: this.day, room, lines: ['SILVER, drawn on chain: +15 silver for the shop.'], fx: 'silver', n: 15 })
      : null
    if (f) this.findings.unshift(f)
    return f
  }



  // ---------------------------------------------------------------- the table

  /** Would the table agree to ring the bell now? Each bot wants a share of the day first. `frac` = share of the day gone. */
  bellVotes(frac: number) {
    const yes = 1 + this.bots.filter(b => b.alive && (b.traitor ? frac > 0.3 : frac > 0.35 + ((b.id * 37) % 40) / 100)).length
    return { yes, need: Math.floor(this.alive.length / 2) + 1 }
  }

  toTable(frac = 1) {
    if (this.phase === 'mission') this.mission(0)
    if (this.tally && this.phase === 'explore') { this.tally = false; this.phase = 'mission'; this.tallying = true; this.mission(0); this.tallying = false
      this.newMilestone = 0 // the bar has no milestone rewards: filling it is the win
    }
    if (this.phase !== 'explore') return
    // cut short: the bells that never rang never happened
    const rung = frac < 1 ? Math.max(this.bell, Math.min(BELLS, Math.ceil(frac * BELLS))) : BELLS
    if (rung < BELLS) for (const b of this.bots) {
      for (let k = rung; k < BELLS; k++) this.log.slots[b.id][k] = null
      this.log.visits[b.id] = this.log.slots[b.id].filter((r): r is Room => r !== null)
    }
    while (this.bell < rung) this.ringBell()
    if (rung < BELLS) { // play-test: hurrying to the table cancelled the bells the Hollow work at, so nights went quiet; the Hollow keep a fair share of that lost time
      const hol = this.bots.filter(p => p.alive && p.traitor).length, odds = (1 - (1 - TAKE * 0.6) ** hol) * (BELLS - rung) / BELLS
      for (const c of this.log.candles) if (c.state === 'lit' && this.rand() < odds) { c.state = 'taken'; c.bell = Math.max(0, rung - 1) }
    }
    if (this.silenced !== null && this.isHuman(this.silenced)) this.L[this.silenced].acted = true // silenced: no move today
    this.alibis()
    this.log.talk = this.speakUp()
    this.hear()
    this.phase = 'table'
  }

  // ---------------------------------------------------------------- the Bell Clock

  /** Fake ledger lines a Hollow inked in at night: on that day, that room names that guest. */
  planted: { day: number; id: number; room: Room | null }[] = [] // room is picked at dawn, beside a candle
  /** Bells rung today (0..4). Bell b covers the stretch of day before it rings. */
  bell = 0
  /** Who stood in a room at a bell: bots by schedule, you by where you walked. */
  at(room: Room, b: number) {
    const ids = this.alive.filter(p => !this.isHuman(p.id) && this.log.slots[p.id][b] === room).map(p => p.id)
    for (const h of [...this.humans].reverse()) if (this.players[h].alive && this.log.mine[h]?.[b]?.includes(room)) ids.unshift(h)
    return ids
  }
  /** Where you stood as a bell rang (null: the hall or a corridor): a person's row of the bell record, like a bot's. */
  stood(bell: number, room: Room | null) {
    if (this.phase === 'explore' && bell >= 0 && bell < BELLS && (room === null || room in ROOM_NAME)) this.log.slots[this.seat][bell] = room
  }
  /** You walked into a room: the ledger writes you down for the current bell. */
  here(room: Room) {
    const b = Math.min(3, this.bell), m = this.log?.mine[this.seat]?.[b]
    if (this.phase === 'explore' && m && !m.includes(room)) m.push(room)
  }
  /** A bell rings: candles in rooms where guests stood are taken (Hollow) or snuffed (Keepers). */
  ringBell() {
    if (this.bell >= BELLS) return []
    this.payBell()
    const b = this.bell++, out: { room: Room; state: 'taken' | 'snuffed' }[] = []
    for (const c of this.log.candles) {
      if (c.state !== 'lit') continue
      const v = this.at(c.room, b).filter(id => !this.isHuman(id)).map(id => this.players[id]) // people take or snuff candles by hand
      if (!v.length) continue
      const hol = v.filter(p => p.traitor), kee = v.filter(p => !p.traitor)
      // a careful Hollow takes a candle when the room is empty of Keepers; a crowd makes them hesitate
            const take = 1 - (1 - TAKE * (kee.length ? 0.75 : 1.3)) ** hol.length, snuff = 1 - (1 - SNUFF) ** kee.length
      const r = this.rand()
      if (r < take * (1 - snuff / 2)) c.state = 'taken'
      else if (r < take + snuff) c.state = 'snuffed'
      else continue
      c.bell = b; out.push({ room: c.room, state: c.state })
      if (c.state === 'taken') {
        // the Keepers who were there remember who else stood with them
        for (const k of kee) for (const o of v) if (o.id !== k.id) this.sus[k.id][o.id] += 0.5 / Math.max(1, v.length - 2) * Math.min(1, 8 / this.alive.length)
        if (hol.length && this.rand() < (v.length === 1 ? 0.6 : 0.15)) this.log.smudged.push(`${c.room}:${b}`) // alone with the candle, a Hollow covers its tracks // smeared the ink on their way out
      }
    }
    this.botsAct(b)
    return out
  }
  /** At each bell the bots act like guests with pockets: pry purses loose, drink from a poisoned station, and a Hollow
   *  with a blade uses it when alone with a Keeper (the same rules your own hand follows). */
  /** Every daylight strike, as it happened (bots' and people's alike): the screens show them from here. */
  strikes: { day: number; bell: number; room: Room | null; victim: number; how: 'stabbed' | 'poisoned' | 'shielded' | 'saved' }[] = []
  private botsAct(b: number) {
    const bots = (room: Room) => this.at(room, b).filter(id => !this.isHuman(id))
    for (const c of [...this.log.strays ?? []]) { const w = bots(c.room); if (w.length && this.rand() < 0.55) this.stray(c.id, this.pick(w)) } // the same loose coins you can find
    for (const p of this.bots) if (p.alive && p.traitor && this.log.strays?.length && this.rand() < 0.3) this.stray(this.pick(this.log.strays).id, p.id) // the Hollow only fake their tasks: spare time to hunt coins
    for (const room of [...this.log.purses ?? []]) { const w = bots(room); if (w.length && this.rand() < 0.45) this.purse(room, this.pick(w)) } // econ sim: at 0.3/0.25 a Keeper bot rarely reached a 20-silver shield
    if (this.poisonedAt && b > this.poisonedBell) for (const k of bots(this.poisonedAt)) if (!this.players[k].traitor && this.rand() < 0.6) {
      if (this.drink(this.poisonedAt, k)) break
    }
    const hol = this.shuffle(this.bots.filter(p => p.alive && p.traitor))
    if (this.botKit.vial && !this.poisonedAt) for (const h of hol) {
      const room = this.log.slots[h.id][b]
      if (room && this.rand() < 0.35 && this.poisonStation(room, h.id)) { this.poisonedBell = b; break }
    }
    if (this.botKit.dagger && this.canStrike) for (const h of hol) {
      const room = this.log.slots[h.id][b], there = room ? this.at(room, b).filter(id => id !== h.id) : []
      if (!room || there.length !== 1 || this.players[there[0]].traitor || this.rand() > 0.65) continue
      if (this.stab(there[0], h.id, room)) break
    }
  }
  /** A room's ledger for the bells rung so far, as lines. Reading it is what a room task buys. */
  ledger(room: Room) {
    const read = this.log.read[this.seat], to = this.log.readTo[this.seat]
    if (!read.includes(room)) read.push(room)
    to[room] = Math.max(to[room] ?? 0, this.bell)
    const L: string[] = [], c = this.log.candles.find(k => k.room === room)
    for (let b = 0; b < Math.min(BELLS, Math.max(1, this.bell)); b++) {
      if (b >= this.bell) break
      const ids = this.at(room, b), fake = this.planted.find(k => k.day === this.day && k.room === room && this.players[k.id].alive)
      if (fake && b === (c?.bell ?? 1) && !ids.includes(fake.id)) ids.push(fake.id)
      // the ledger counts signatures, never names: alibis are argued at the table, not looked up (play-tests: a named ledger ended every debate)
      const sm = this.log.smudged.includes(`${room}:${b}`), n = ids.length
      const who = !n ? 'nobody signed' : sm ? `a smeared line: ${n > 1 ? `${n - 1} or ${n}` : 'maybe one'} signature${n > 1 ? 's' : ''}` : `${n} signature${n > 1 ? 's' : ''}`
      L.push(`Bell ${b + 1}: ${who}.${c && c.bell === b ? ` ✦ The ritual candle here was gone by this bell${b ? ` (since bell ${b})` : ''}.` : ''}`)
    }
    if (!this.bell) L.push('No bell has rung yet today: the ledger is blank.')
    return L
  }
  /** The Clock room's Bell Board: every candle's fate so far. */
  candleBoard() {
    return this.log.candles.map(c => `${ROOM_NAME[c.room]}: ${c.state === 'lit' ? 'still burning' : `gone by bell ${(c.bell ?? 0) + 1}`}`)
  }
  /** At the table each guest gives an alibi: room by bell. Keepers tell the truth; a Hollow moves itself out of the rooms where candles vanished. */
  alibi: Record<number, { room: Room; bell: number }[]> = {}
  private alibis() {
    this.alibi = {}
    const open = openRooms(this.day, this.chapter).filter(r => r !== 'wing' && !this.log.sealed.includes(r))
    for (const b of this.bots) {
      if (!b.alive || b.id === this.silenced) continue
      const said: { room: Room; bell: number }[] = []
      // Keepers tell the exact truth, so a caught lie is proof: play-tests banished a Keeper over a "muddled" bell
      const row = [...this.log.slots[b.id]]
      row.forEach((r, bell) => {
        if (!r) return
        const hot = this.log.candles.some(c => c.room === r && c.state !== 'lit' && c.bell === bell)
        const room = b.traitor && hot && this.rand() < 0.5 ? this.pick(open.filter(o => o !== r)) : r
        said.push({ room, bell })
        this.claims.push({ day: this.day, who: b.id, about: b.id, room, bell, truth: room === this.log.slots[b.id][bell] })
      })
      this.alibi[b.id] = said
    }
  }
  /** The lies your ledgers can already prove today: guest id -> the room they could not have been in. */
  lies() {
    const out = new Map<number, Room>()
    for (const c of this.claims) if (c.day === this.day && this.players[c.who].alive && c.who !== this.seat && this.caught(c)
      && !(this.you.traitor && this.players[c.who].traitor)) out.set(c.who, c.room) // never hand a Hollow their partner's lie: play-tests chalked their own partner off it
    return out
  }
  /** Lay a proven lie on the table: the strongest move there is. */
  catchLie(target: number) {
    if (this.phase !== 'table' || this.acted || !this.you.alive) return []
    const room = this.lies().get(target)
    if (!room) return []
    this.acted = true
    this.memory.push({ day: this.day, kind: 'accused', by: this.seat, of: target })
    for (const b of this.bots) if (!b.traitor && b.id !== target) this.sus[b.id][target] += { open: 2.2, stubborn: 1, contrary: 0.4 }[this.temper(b.id)] // proof moves the open-minded most
    const t = this.players[target], w = this.pick(this.bots.filter(b => b.alive && b.id !== target)) ?? t
    return [
      { who: target, text: this.pick([`The ledger’s wrong. Ink smears, people misremember.`, `I… must have mixed up the bells.`, `So I wasn’t in ${the(room)}. That doesn’t make me Hollow.`]) },
      { who: w.id, text: `Then where were you, ${t.name}? Because the ledgers say it wasn’t ${the(room)}.` },
    ]
  }

  /** Hatch sightings: a guest saw someone use a Hollow passage. Only the Hollow can, so it's near-proof. */
  hatches: { day: number; by: number; of: number; room: Room; told?: boolean; what?: Deed }[] = []
  /** `by` watched `of` climb through a hatch in `room`. A Hollow covers for its partner; you get a notebook clue. */
  sawHatch(by: number, of: number, room: Room, what: Deed = 'hatch') {
    const w = this.players[by], u = this.players[of]
    if (!w?.alive || !u?.alive || by === of || (w.traitor && u.traitor) || this.hatches.some(h => h.by === by && h.of === of && h.day === this.day && (h.what ?? 'hatch') === what)) return false
    this.hatches.push({ day: this.day, by, of, room, what })
    if (!this.isHuman(by) && what !== 'hatch') this.sus[by][of] += what === 'stab' ? 9 : 4 // a bot who saw it is sure, and will say so
    if (by === this.seat) this.findings.unshift({ day: this.day, room, lines: [what === 'stab' ? `You saw ${u.name} strike a guest down in ${the(room)}. Nobody but the Hollow carries a blade.`
      : what === 'flood' ? `You saw ${u.name} pull the sluice chain in ${the(room)}, just before the castle flooded. Only the Hollow would.`
      : `You saw ${u.name} climb through a hatch in ${the(room)}. Only the Hollow know those passages.`], fx: what === 'stab' ? 'trap' : 'clue', names: [of] })
    return true
  }
  /** The rooms an alibi may name today. */
  alibiRooms() { return openRooms(this.day, this.chapter).filter(r => r !== 'wing') }
  /** You give your own alibi, bell by bell (null = say nothing for that bell). It's free, once a day, and may be a lie:
   *  a guest who was in the room you name, or who saw you elsewhere, says so out loud. A Hollow never exposes its partner. */
  giveAlibi(said: (Room | null)[]) {
    const me = this.seat
    if (this.phase !== 'table' || !this.you.alive || this.alibi[me]) return []
    const real = this.log.mine[me] ?? [], al: { room: Room; bell: number }[] = []
    said.forEach((room, bell) => {
      if (!room || bell >= BELLS) return
      al.push({ room, bell })
      this.claims.push({ day: this.day, who: me, about: me, room, bell, truth: !!real[bell]?.includes(room) })
    })
    this.alibi[me] = al
    for (const { room, bell } of al) {
      if (real[bell]?.includes(room)) continue
      const there = (b: Player) => this.log.slots[b.id][bell]
      const pool = this.shuffle(this.alive.filter(b => !this.isHuman(b.id) && !(b.traitor && this.you.traitor)))
      const w = pool.find(b => there(b) === room || (there(b) !== null && real[bell]?.includes(there(b)!)))
      const reader = w ? undefined : pool.find(b => this.log.visits[b.id]?.includes(room)) // play-test #8: they did that room's task, so they read its ledger
      if (reader) {
        for (const b of this.bots) if (b.alive && !b.traitor) this.sus[b.id][me] += b.id === reader.id ? 2 : 0.8
        this.memory.push({ day: this.day, kind: 'accused', by: reader.id, of: me })
        return [{ who: reader.id, text: `I read the ledger in ${the(room)} today. You’re not on it at bell ${bell + 1}.` }]
      }
      if (!w) continue
      for (const b of this.bots) if (b.alive && !b.traitor) this.sus[b.id][me] += b.id === w.id ? 2 : 1
      this.memory.push({ day: this.day, kind: 'accused', by: w.id, of: me })
      const saw = there(w)!
      return [{ who: w.id, text: saw === room ? `I was in ${the(room)} at bell ${bell + 1}. You weren’t.` : `At bell ${bell + 1} I saw you in ${the(saw)}, not ${the(room)}. Why lie about that?` }]
    }
    return []
  }
  /** Did something you know today prove this claim false? */
  caught(c: Claim) { return !!this.proof(c) }
  /** What proves the claim false, in words, naming the source (a ledger you read, or what you saw), or null. */
  proof(c: Claim): string | null {
    const l = this.logs.find(k => k.day === c.day)
    if (!l || c.truth) return null
    const P = this.players[c.about], who = P?.isYou ? 'you' : P?.name ?? 'they', at = (b: number) => `at bell ${b + 1}`
    if (c.about === this.seat) return c.bell !== undefined ? `You know where you were ${at(c.bell)}, and it wasn’t ${the(c.room)}.` : null
    if (c.bell !== undefined) {
      const b = c.bell, real = l.slots[c.about][b]
      if (real === c.room) return null
      // what you saw yourself: you stood in that room at that bell, or where they really were, or beside the guest who says they saw it
      const mine = l.mine[this.seat]?.[b] ?? [], by = l.slots[c.who]?.[b]
      if (mine.includes(c.room)) return `You were in ${the(c.room)} ${at(b)}, and ${who} wasn’t.`
      if (real && mine.includes(real)) return `You saw ${who} in ${the(real)} ${at(b)}, not ${the(c.room)}.`
      if (c.who !== c.about && by && by !== c.room && mine.includes(by)) return `You were beside ${this.players[c.who]?.name ?? 'the witness'} in ${the(by)} ${at(b)}, not in ${the(c.room)}.`
      return null
    }
    return null
  }
  /** Ledgers you read that hold fewer signatures than the guests who claim that room at that bell: somebody is lying, but not who. */
  disputes(day = this.day) {
    const l = this.logs.find(k => k.day === day)
    if (!l) return []
    const readTo = l.readTo[this.seat] ?? {}, out: { room: Room; bell: number; who: number[]; count: number }[] = []
    for (const room of l.read[this.seat] ?? []) for (let b = 0; b < (readTo[room] ?? 0); b++) {
      if (l.smudged.includes(`${room}:${b}`)) continue
      const who = [...new Set(this.claims.filter(c => c.day === day && c.who === c.about && c.room === room && c.bell === b).map(c => c.who))]
      const count = this.players.filter(p => (this.isHuman(p.id) ? l.mine[p.id]?.[b]?.includes(room) : l.slots[p.id][b] === room)).length + this.planted.filter(k => k.day === day && k.room === room).length
      if (who.length > count) out.push({ room, bell: b, who, count })
    }
    return out
  }
  /** The proof behind the lie you hold on this guest, for the table card. */
  lieProof(who: number) {
    for (const c of this.claims) if (c.day === this.day && c.who === who) { const p = this.proof(c); if (p) return p }
    return null
  }

  /** Public facts the Steward reads out: no secrets, only what everyone saw. */
  recap() {
    const out: string[] = [], prev = this.logs[this.logs.length - 2], m = this.log.mission
    if (prev?.murdered != null) out.push(`${this.name(prev.murdered).replace(/^you$/, 'You')} ${this.players[prev.murdered].isYou ? 'were' : 'was'} found dead at dawn.`)
    else if (prev?.blocked) out.push('A blade fell last night, and missed.')
    else if (prev) out.push('Nobody died last night.')
    for (const k of this.strikes) if (k.day === this.day && (k.how === 'stabbed' || k.how === 'poisoned')) { // a body by daylight: everyone saw it carried in
      const v = this.players[k.victim], who = v.isYou ? 'You were' : `${v.name} was`
      out.push(`${who} found ${k.how === 'stabbed' ? 'stabbed' : 'poisoned at a task station'} ${k.room ? `in the ${ROOM_NAME[k.room]}` : 'in a corridor'}${k.bell ? ` around bell ${k.bell}` : ' before the first bell'}. The Hollow didn’t wait for dark.`)
    }
    if (m && !MISSIONS.includes(m.name)) out.push(`Room tasks added ${Math.round(100 * m.gained / this.fare)}% to the castle’s bar today. It stands at ${this.barPct}%.`) // a flood or theft can take some back, so never call it the day's net rise
    else if (m) out.push(`The mission “${m.name}” reached ${m.progress} / ${m.goal}${m.saboteurs ? `, with ${m.saboteurs} pair${m.saboteurs > 1 ? 's' : ''} of hands working against it` : ''}.`)
    if (this.log.sealed.length) out.push(`Sealed today: ${this.log.sealed.map(r => ROOM_NAME[r]).join(', ')}.`)
    return out
  }

  /** A guest's real (or, for the Hollow, invented) sighting of a target today. */
  private sighting(b: Player, t: Player): { room: Room; gone: boolean; bell: number } | null {
    const sl = this.log.slots, gone = (r: Room) => this.log.candles.some(c => c.room === r && c.state !== 'lit')
    if (b.traitor) {
      // a lie: put the target where a candle vanished, at that bell (a ledger can prove it wrong), or a careless sealed room
      const taken = this.log.candles.filter(c => c.state !== 'lit' && c.bell !== undefined)
      if (this.log.sealed.length && this.rand() < 0.25) return { room: this.pick(this.log.sealed), gone: false, bell: 1 }
      const c = taken.length ? this.pick(taken) : null
      if (c) return { room: c.room, gone: true, bell: c.bell! }
      const k = sl[b.id].findIndex(r => r !== null)
      return k >= 0 ? { room: sl[b.id][k]!, gone: gone(sl[b.id][k]!), bell: k } : null
    }
    // a Keeper only reports what it saw: the same room at the same bell
    const k = sl[b.id].findIndex((r, i) => r !== null && sl[t.id]?.[i] === r)
    return k >= 0 ? { room: sl[b.id][k]!, gone: gone(sl[b.id][k]!), bell: k } : null
  }

  /** A sighting said out loud. Keepers and Hollow share the same phrasings, so wording never gives a role away. */
  private saySeen(t: Player, s: { room: Room; gone: boolean; bell?: number }, direct = true) {
    const T = this.name(t.id), w = t.isYou ? 'were' : 'was', r = the(s.room) + (s.bell !== undefined ? ` around bell ${s.bell + 1}` : '') // mid-sentence: 'you', never 'You'
    return this.pick([
      `I was in ${r} this morning and ${T} ${w} there too.${s.gone ? ' And now that candle’s gone. Just saying.' : ''}`,
      `Not accusing anyone yet, but ${T} ${w} in ${r} with me${s.gone ? ', and the candle in there is missing' : ''}.`,
      ...direct ? [`${t.isYou ? 'You' : T + ', you'} were in ${r} this morning, right? I saw you.${s.gone ? ' That candle’s gone now.' : ''}`] : [],
      `Pretty sure I saw ${this.name(t.id)} coming out of ${r}${s.gone ? '. Funny how that candle disappeared' : ''}.`,
    ])
  }

  /** Whom a guest points at today: its morning hunch, else whoever it suspects most. */
  hunch(b: number) {
    const h = this.reason[b]
    return h != null && this.players[h].alive && h !== b ? this.players[h] : this.topSuspect(b)
  }

  /** Everything a guest has lived through, in its own words: what the AI voice reads before it speaks. */
  diary(b: number) {
    const p = this.players[b], out: string[] = []
    if (p.traitor) out.push(`You are secretly Hollow. ${cap(this.players.filter(q => q.traitor && q.id !== b).map(q => this.isHuman(q.id) ? `the human player ${q.name}` : q.name).join(' and ') || 'nobody else')} ${this.hollowCount > 1 ? 'is on your side' : ''}. You lie to protect your side.`.replace(' .', '.'))
    for (const l of this.logs) {
      const bits = [`Day ${l.day}: you went to ${l.visits[b].map(the).join(', ') || 'no rooms'}`]
      if (l.day < this.day && l.votes[b] != null) bits.push(`you voted for ${this.name(l.votes[b]!)}`)
      if (l.banished != null) bits.push(this.rolesSealed ? `${this.name(l.banished)} was banished; nobody knows what they were` : `${this.name(l.banished)} was banished and turned out to be ${this.players[l.banished].traitor ? 'Hollow' : 'a Keeper'}`)
      if (l.murdered != null) bits.push(`${this.name(l.murdered)} was murdered that night`)
      out.push(bits.join('; '))
    }
    for (const t of (this.thoughts ?? []).filter(t => t.id === b).slice(-6)) out.push(`Day ${t.day}, you privately thought: ${t.text}`)
    for (const e of this.memory) if (e.of === b && this.isHuman(e.by)) out.push(`On day ${e.day} the human player ${this.players[e.by].name} ${e.kind} you.`)
    const top = this.alive.filter(q => q.id !== b).sort((x, y) => this.sus[b][y.id] - this.sus[b][x.id]).slice(0, 2)
    if (!p.traitor) out.push(`Right now you most suspect ${top.map(q => this.name(q.id)).join(', then ')}.`)
    return out
  }

  /** What a guest says in passing during the day: to you (to = null) or to another guest. Built from what it knows. */
  chat(id: number, to: number | null): string | null {
    // small talk is cosmetic: it must not use the game's seeded dice, or walking around would change the game
    const any = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]
    const b = this.players[id]
    if (!b.alive || this.phase !== 'explore') return null
    const h = this.hunch(id), H = h.isYou ? 'you' : h.name, rooms = this.log.visits[id].map(the)
    if (to === null) {
      const mem = [...this.memory].reverse().find(e => e.of === id && e.by === this.seat && e.day >= this.day - 1)
      if (mem?.kind === 'defended') return 'Thanks for having my back. I won’t forget it.'
      if (mem) return any(['Still not over that, just so you know.', 'Oh. It’s you.', 'Come to accuse me again?'])
      const m = this.log.mission
      return any([
        h.isYou ? 'Don’t take this the wrong way, but I’m watching you.' : `Keep an eye on ${H}. Something’s off.`,
        rooms.length ? `Heading to ${rooms[0]}. Want to come?` : 'Morning. Weird night, huh?',
        m ? (m.saboteurs ? `“${m.name}” was a mess. Someone wanted it to fail.` : `“${m.name}” went fine, at least.`) : 'Long day ahead.',
        `${this.alive.length} of us left. Who do you trust?`,
      ])
    }
    const o = this.players[to]
    return any([
      `${o.name}, where were you this morning?`,
      h.id === to ? `I don’t trust you, ${o.name}.` : `${o.name}, have you noticed ${H === 'you' ? 'how quiet our host is' : H}?`,
      'Did you hear footsteps last night?',
      rooms.length ? `I’m off to ${rooms[0]}.` : 'I’m staying near the hall today.',
      'Same, honestly.',
    ])
  }

  /** Today's testimony (decided once, when the table sits). */
  testimony() { return this.log.talk }

  /** Listening changes minds. A guest believes a speaker it trusts, and a sighting far more than a hunch.
   *  Being named breeds a grudge against the one who named you. */
  private hear() {
    for (const x of this.log.talk) {
      if (!this.isHuman(x.target) && this.players[x.target].alive) this.sus[x.target][x.who] += 0.15 // grudge
      for (const b of this.bots) {
        if (b.traitor || b.id === x.who || b.id === x.target) continue
        const trust = Math.max(0, 1 - this.sus[b.id][x.who] * 0.35)
        this.sus[b.id][x.target] += (x.strong ? 0.12 : 0.04) * trust
      }
    }
    // public tells, the same ones your evidence board shows: a claim in a sealed room can't be true
    for (const c of this.claims) if (c.day === this.day && this.log.sealed.includes(c.room))
      for (const b of this.bots) if (!b.traitor && b.id !== c.who) this.sus[b.id][c.who] += 0.8
  }

  // ---------------------------------------------------------------- AI minds
  // Once a table, an AI plays every bot of one side: it reads what that guest knows and decides what they say,
  // whom they suspect, how they vote and (Hollow) whom they kill. The engine's own choices stay as the fallback.
  /** Bots' slate choices from their minds today (null = blank). Missing = the engine decides. */
  lean: Record<number, number | null> = {}
  /** The Hollow minds' pick for tonight's blade. */
  mindKill: number | null = null
  /** Each bot's private reasoning, fed back to it on later days. */
  thoughts: { day: number; id: number; text: string }[] = []
  /** Hollow bots that chose (true) or refused (false) to botch today's task. Missing = the engine decides. */
  botch: Record<number, boolean> = {}
  /** Whom each Keeper bot would sit up and guard tonight. One of them keeps the vigil. */
  guards: Record<number, number> = {}
  /** The Hollow minds' recruit pick for tonight: a Keeper, null for nobody, undefined to let the engine decide. */
  recruitPick: number | null | undefined = undefined

  private usable() { return openRooms(this.day, this.chapter).filter(r => ROOM_FLOOR[r] !== this.log.lockedFloor && !this.log.sealed.includes(r)) }
  /** What one side's AI needs to plan a bot's morning. Keepers don't learn where candles burn; the Hollow do. */
  dawnBrief(side: 'keeper' | 'hollow') {
    return this.as(this.seat, () => ({
      day: this.day, phase: 'dawn' as const,
      alive: this.alive.map(p => p.name + (this.isHuman(p.id) ? ' (a human player)' : '')),
      dead: this.players.filter(p => !p.alive).map(p => p.name),
      recap: this.recap(),
      rooms: this.usable().map(r => ROOM_NAME[r]),
      candles: side === 'hollow' ? this.log.candles.filter(c => c.state === 'lit').map(c => ROOM_NAME[c.room]) : [],
      guests: this.bots.filter(b => b.traitor === (side === 'hollow')).map(b => ({ name: b.name, temper: this.temper(b.id), notes: this.diary(b.id) })),
    }), true)
  }
  /** Apply one side's morning plans before the first bell. A Keeper may shadow another guest (their rooms at two of the three bells). */
  dayPlan(day: number, side: 'keeper' | 'hollow', out: { id: number; rooms: string[]; follow: number | null; focus: number | null; botch?: boolean; thought: string }[]) {
    if (day !== this.day || this.bell > 0 || (this.phase !== 'explore' && this.phase !== 'mission')) return
    const usable = this.usable(), room = (n: string) => usable.find(r => ROOM_NAME[r].toLowerCase() === n.trim().toLowerCase())
    const mine = out.filter(o => { const b = this.players[o.id]; return b?.alive && !this.isHuman(b.id) && b.traitor === (side === 'hollow') })
    const shadows = mine.filter(o => side === 'keeper' && o.follow != null && o.follow !== o.id && this.players[o.follow]?.alive && !this.isHuman(o.follow))
    for (const o of mine) {
      if (!shadows.includes(o)) {
        const rooms = [...new Set(o.rooms.map(room).filter((r): r is Room => !!r))].slice(0, 3)
        if (rooms.length) {
          const row: (Room | null)[] = Array(BELLS).fill(null)
          this.shuffle([...Array(BELLS).keys()]).slice(0, rooms.length).sort().forEach((b, i) => row[b] = rooms[i])
          this.log.slots[o.id] = row; this.log.visits[o.id] = rooms
        }
      }
      if (o.focus != null && this.players[o.focus]?.alive && o.focus !== o.id) this.reason[o.id] = o.focus
      if (side === 'hollow' && typeof o.botch === 'boolean') this.botch[o.id] = o.botch
      if (o.thought) this.thoughts.push({ day, id: o.id, text: o.thought.slice(0, 200) })
    }
    // shadows last, so they copy the plan their target will really walk
    for (const o of shadows) { // they tail their target for two bells and keep their own room at the third: play-tests read whole days walked in identical pairs
      const own = this.log.slots[o.id], row = [...this.log.slots[o.follow!]], keep = this.rand() * BELLS | 0
      if (own[keep] !== row[keep]) row[keep] = own[keep] ?? row[keep]
      this.log.slots[o.id] = row; this.log.visits[o.id] = row.filter((r): r is Room => r !== null)
    }
  }

  /** What one side's AI needs to know, all in names. */
  brief(side: 'keeper' | 'hollow') {
    return this.as(this.seat, () => ({
      day: this.day,
      alive: this.alive.map(p => p.name + (this.isHuman(p.id) ? ' (a human player)' : '')),
      dead: this.players.filter(p => !p.alive).map(p => p.name),
      recap: this.recap(),
      table: this.log.talk.map(x => `${this.players[x.who].name}: ${x.text}`),
      canRecruit: side === 'hollow' && this.canRecruit && !this.humans.some(h => this.players[h].alive && this.players[h].traitor),
      guests: this.log.talk.filter(x => this.players[x.who].traitor === (side === 'hollow'))
        .map(x => ({ name: this.players[x.who].name, temper: this.temper(x.who), notes: this.diary(x.who), draft: x.text, sighting: x.strong, lean: this.players[x.target].name })),
    }), true)
  }

  /** Apply one side's AI choices. Anything invalid is ignored and the engine's choice stands. */
  mind(day: number, side: 'keeper' | 'hollow', out: { id: number; say: string; suspect: number; vote: number | null | undefined; thought: string; guard?: number | null }[], kill: number | null = null, recruit?: number | null) {
    if (this.phase !== 'table' || day !== this.day) return
    const ok = (id: number | null | undefined, not: number) => id != null && !!this.players[id]?.alive && id !== not
    for (const o of out) {
      const b = this.players[o.id]
      if (!b?.alive || this.isHuman(b.id) || b.traitor !== (side === 'hollow') || !ok(o.suspect, b.id)) continue
      const t = this.players[o.suspect], x = this.log.talk.find(x => x.who === b.id), say = o.say.toLowerCase()
      // the line must name its suspect, and a sighting (a checkable claim) keeps its target
      // a new sighting would be a claim the ledgers can't check: only a drafted sighting may say "I saw … in <room>"
      const invents = !x?.strong && /\b(saw|seen|spotted)\b/.test(say) && Object.values(ROOM_NAME).some(r => say.includes(r.replace(/^the /i, '').toLowerCase()))
      // "I was in the Kitchen at bell 2": a Keeper only says it if true; a Hollow's goes on record, so a ledger can catch it
      const own = spokenAlibi(say), fib = own && this.log.slots[b.id][own.bell] !== own.room
      if (x && !invents && !(fib && !b.traitor) && own) this.claims.push({ day: this.day, who: b.id, about: b.id, room: own.room, bell: own.bell, truth: !fib })
      // play-test: one guest echoed another word for word, and a bare "You?" read as a name: both keep the drafted line
      const flat = (v: string) => v.toLowerCase().replace(/[^a-z0-9]/g, ''), echo = this.log.talk.some(y => y !== x && flat(y.text) === flat(o.say))
      if (x && !invents && !echo && o.say.trim().length >= 15 && !(fib && !b.traitor) && o.say.length <= 260 && (say.includes(t.name.toLowerCase()) || (this.isHuman(t.id) && /\byou\b/.test(say))) && (!x.strong || x.target === t.id))
        Object.assign(x, { text: o.say, target: t.id, ai: true })
      if (!b.traitor) this.sus[b.id][t.id] += 0.5
      this.reason[b.id] = t.id // asked 'who do you suspect?', they say what they just argued
      if (!b.traitor && ok(o.guard, b.id)) this.guards[b.id] = o.guard! // Keepers don't know roles: they may guard anyone
      if (o.vote === null || ok(o.vote, b.id)) this.lean[b.id] = o.vote ?? null
      if (o.thought) this.thoughts.push({ day, id: b.id, text: o.thought.slice(0, 200) })
    }
    if (side === 'hollow' && ok(kill, -1) && !this.players[kill!].traitor) this.mindKill = kill
    if (side === 'hollow' && recruit !== undefined && (recruit === null || (ok(recruit, -1) && !this.players[recruit].traitor && !this.isHuman(recruit)))) this.recruitPick = recruit
  }

  private speakUp() {
    const m = this.log.mission
    // each vague line is said once a game before any guest repeats it (play-tests heard the same line every day)
    const fresh = (opts: string[]) => this.rotate(this.vagueUsed, opts)
    // challenges: a guest who really stood in a room calls out an alibi that claims it falsely. Keepers only call out real lies;
    // a Hollow sometimes bluffs one against a Keeper. Neither side can prove it: the table has to judge who to believe
    const challenge = new Map<number, { by: number; room: Room; bell: number }>()
    const hatchy = (id: number) => this.hatches.some(x => (x.by === id || x.of === id) && !x.told && x.day >= this.day - 1)
    for (const b of this.shuffle(this.bots.filter(x => x.alive && x.id !== this.silenced && !hatchy(x.id)))) {
      if ([...challenge.values()].some(c => c.by === b.id) || challenge.has(b.id)) continue
      const row = this.log.slots[b.id], others = this.bots.filter(x => x.alive && x.id !== b.id && !challenge.has(x.id) && !hatchy(x.id) && x.id !== this.silenced)
      for (let bell = 0; bell < BELLS && ![...challenge.values()].some(c => c.by === b.id); bell++) {
        const R = row[bell]
        if (!R || this.rand() > 0.55) continue
        const liar = others.find(x => (this.alibi[x.id] ?? []).some(c => c.bell === bell && c.room === R) && this.log.slots[x.id][bell] !== R)
        if (liar && !b.traitor) { challenge.set(liar.id, { by: b.id, room: R, bell }); continue }
        const mark = b.traitor && this.rand() < 0.15 ? others.find(x => !x.traitor && (this.alibi[x.id] ?? []).some(c => c.bell === bell && c.room !== R)) : undefined
        if (mark) { const c = this.alibi[mark.id].find(c => c.bell === bell && c.room !== R)!; challenge.set(mark.id, { by: b.id, room: c.room, bell }) }
      }
    }
    for (const [x, c] of challenge) for (const o of this.bots) if (o.alive && !o.traitor && o.id !== x && o.id !== c.by) {
      const there = this.log.slots[o.id][c.bell] === c.room, truth = this.log.slots[x][c.bell] !== c.room // was the challenge true?
      if (there) { if (truth) this.sus[o.id][x] += 1.6; else this.sus[o.id][c.by] += 1.8 } // they stood in that room too: they know who's lying
      else { this.sus[o.id][x] += 0.7; this.sus[o.id][c.by] += 0.2 } // word against word: lean on the accused, but note who accuses
    }
    return this.bots.filter(b => b.id !== this.silenced).map(b => {
      const ch = [...challenge].find(([, c]) => c.by === b.id)
      if (ch) {
        const [x, c] = ch, X = this.players[x].name
        return { who: b.id, target: x, strong: true, text: this.pick([
          `Hold on, ${X}. I was in ${the(c.room)} at bell ${c.bell + 1}. You weren’t.`,
          `${X}, you say ${the(c.room)} at bell ${c.bell + 1}? I was standing in it. I didn’t see you.`,
          `That alibi doesn’t work, ${X}. ${cap(the(c.room))}, bell ${c.bell + 1}: I was there, and you weren’t.`]) }
      }
      const vs = challenge.get(b.id)
      if (vs) { // called out: argue back, whatever the truth is
        const W = this.players[vs.by].name
        return { who: b.id, target: vs.by, strong: false, text: this.pick(b.traitor ? [
          `I was in ${the(vs.room)}, ${W}. You had your back to the door the whole time.`,
          `Funny, ${W}. You’re very sure about where I wasn’t. Where were YOU when that candle went?`,
          `${W} is lying and I think they know it. I was in ${the(vs.room)}.`] : [
          `I was in ${the(vs.room)} at bell ${vs.bell + 1}, ${W}. Ask anyone else who was there.`,
          `Why would ${W} say that? I was there. That’s exactly what a Hollow would try.`,
          `${W}, either you weren’t in ${the(vs.room)} yourself or you’re lying about me. Which is it?`]) }
      }
      // a hatch sighting outweighs anything else a guest could say
      const h = this.hatches.find(x => x.by === b.id && !x.told && x.day >= this.day - 1 && this.players[x.of].alive)
      if (h) {
        h.told = true
        for (const o of this.bots) if (o.alive && !o.traitor && o.id !== h.of) this.sus[o.id][h.of] += h.what === 'stab' ? 5 : 2.5
        const t = this.players[h.of], T = t.isYou ? 'you' : t.name
        return { who: b.id, target: h.of, strong: true, text: h.what === 'stab' ? `I saw ${T} do it. In ${the(h.room)}, a blade, and then they walked away like nothing happened.`
          : h.what === 'flood' ? `I saw ${T} pull the sluice chain in ${the(h.room)}, right before the water came. Explain that.`
          : `I saw ${T} climb through a hatch in ${the(h.room)}. A hatch nobody else can open. Only the Hollow know those passages.` }
      }
      const mem = [...this.memory].reverse().find(e => e.of === b.id && this.isHuman(e.by) && this.players[e.by].alive && e.day >= this.day - 1)
      const when = mem?.day === this.day ? 'today' : 'yesterday', to = mem && !this.players[mem.by].isYou ? `${this.players[mem.by].name}, ` : ''
      if (mem && mem.kind !== 'defended') return { who: b.id, target: mem.by, text: to + {
        searched: `Did you go through my room ${when}? Because someone did, and I’d like to know why.`,
        accused: `You came at me ${when} with zero proof. I haven’t forgotten.`,
        challenged: `You grilled me ${when}. Fine. So where were you?`,
      }[mem.kind], strong: false }
      const t = this.hunch(b.id), T = cap(this.name(t.id)), you = t.isYou, human = this.isHuman(t.id)
      // a careful Hollow doesn't always invent a sighting: a vague hunch is harder to catch out
      // a careful Hollow rarely invents a sighting, and never about you: you know where you were
      const seen = b.traitor && (human || this.rand() < 0.65) ? null : this.sighting(b, t)
      if (seen) this.claims.push({ day: this.day, who: b.id, about: t.id, room: seen.room, bell: seen.bell, truth: this.log.slots[t.id][seen.bell] === seen.room || (human && !!this.log.mine[t.id]?.[seen.bell]?.includes(seen.room)) })
      const text = seen ? this.saySeen(t, seen) : fresh([
          m?.saboteurs ? `Someone botched ${m.name} on purpose. No idea who, but my money’s on ${you ? 'you' : T}.` : `Nobody wants to say it, so I will: ${you ? 'you' : T}.`,
          `Honestly I’ve got nothing solid. ${T} just ${you ? 'feel' : 'feels'} off to me.`,
          `I don’t know. ${you ? 'You’ve' : T + '’s'} been really quiet today, that’s all.`,
          `Gut feeling? ${T}. Don’t ask me why.`,
          `I keep losing track of ${you ? 'you' : T} in the halls. Where do ${you ? 'you' : 'they'} go?`,
          `${T} ${you ? 'answer' : 'answers'} every question a little too fast. Rehearsed, if you ask me.`,
          `I’ll pass for now. If I had to pick, ${you ? 'you' : T}, but I don’t have to pick yet.`,
          `Every time something goes wrong, ${you ? 'you’re' : T + '’s'} somewhere nearby. Coincidence, maybe.`,
          `${you ? 'You' : T} agreed with everyone yesterday. Everyone. That’s a strategy, not an opinion.`,
          `I’m watching ${you ? 'you' : T}. Not accusing. Watching.`,
          `${you ? 'Your' : T + '’s'} story keeps getting tidier each time ${you ? 'you tell' : 'they tell'} it.`,
          `If I’m wrong about ${you ? 'you' : T}, I’ll say sorry at breakfast. I don’t think I’m wrong.`,
          `Small thing, but ${you ? 'you' : T} never once looked at the candles today.`,
        ])
      return { who: b.id, target: t.id, text, strong: !!seen }
    })
  }

  /** A free question (two per table). Hollow guests often squirm when asked where they were. */
  ask(target: number, q: 'where' | 'suspect' | 'vote') {
    if (this.phase !== 'table' || this.asked >= 2 || !this.you.alive) return []
    this.asked++
    const t = this.players[target]
    const out: { who: number; text: string }[] = []
    if (q === 'where') {
      this.memory.push({ day: this.day, kind: 'challenged', by: this.seat, of: target })
      // always a checkable claim: rooms and a witness. Keepers tell the truth; the Hollow hide the candle rooms and invent company
      const v = this.log.visits, mine = v[target]
      const candle = (r: Room) => this.log.candles.some(c => c.room === r && c.state !== 'lit')
      const open = openRooms(this.day, this.chapter).filter(r => !this.log.sealed.includes(r) && ROOM_FLOOR[r] !== this.log.lockedFloor)
      const said: Room[] = !t.traitor ? [...mine]
        : mine.map(r => !candle(r) ? r : this.log.sealed.length && this.rand() < 0.25 ? this.pick(this.log.sealed) : this.pick(open))
      if (!said.length && t.traitor && open.length) said.push(this.pick(open))
      const others = this.alive.filter(p => p.id !== target)
      const real = others.filter(p => said.some(r => v[p.id].includes(r)))
      const w = t.traitor ? (this.rand() < 0.6 ? this.pick(others) : null) : real.length ? this.pick(real) : null
      const wr = w ? said.find(r => v[w.id].includes(r)) ?? said[0] : null
      if (!said.length) { out.push({ who: target, text: 'I stayed in the Great Hall all morning. Didn’t go anywhere.' }); this.sus[target][this.seat] += 0.3; return out }
      out.push({ who: target, text: `${said.length > 1 ? `${cap(the(said[0]))}, then ${said.slice(1).map(the).join(', then ')}` : `${cap(the(said[0]))}, mostly`}.`
        + (w && wr ? ` ${w.isYou ? 'You were' : w.name + ' was'} in ${the(wr)} with me.` : ' I didn’t really see anyone.') })
      for (const r of said) this.claims.push({ day: this.day, who: target, about: target, room: r, truth: mine.includes(r) })
      if (w && wr) {
        const truth = v[w.id].includes(wr) && mine.includes(wr)
        // the witness answers: Keepers say what happened; a Hollow covers a partner and is careless otherwise
        const yes = this.isHuman(w.id) ? null : w.traitor ? (t.traitor || this.rand() < 0.5) : truth
        const c: Claim = { day: this.day, who: target, about: w.id, room: wr, witness: w.id, truth, denied: yes === false }
        this.claims.push(c)
        if (yes !== null) {
          out.push({ who: w.id, text: yes ? this.pick([`Yeah, I was there. That’s right.`, `True, we were both in ${the(wr)}.`]) : this.pick([`What? I was never in ${the(wr)}.`, `No. I didn’t see ${t.name} anywhere near ${the(wr)}.`]) })
          for (const b of this.bots) if (!b.traitor && b.id !== target && b.id !== w.id) this.sus[b.id][target] += yes ? -0.3 : 0.9
        }
      }
      this.sus[target][this.seat] += 0.3
    } else if (q === 'suspect') {
      const s = this.hunch(target), seen = this.sighting(t, s)
      out.push({ who: target, text: `${s.isYou ? 'Honestly? You.' : s.name + ', probably.'} ${seen ? this.saySeen(s, seen, false) : 'It’s a gut thing.'}` })
    } else {
      // slates stay sealed: this is only what they claim, and the Hollow lie about it half the time
      const prev = this.logs[this.logs.length - 2], real = prev?.votes[target]
      const v = t.traitor && real != null && this.rand() < 0.5 ? this.pick(this.players.filter(p => p.id !== target && p.id !== real)).id : real
      out.push({ who: target, text: !prev ? 'We haven’t voted yet.'
        : v == null ? 'I left it blank. Wasn’t sure.'
        : `${this.players[v].isYou ? 'You' : this.players[v].name}. I’d do it again.` })
    }
    return out
  }

  /** Your one move at the table. Evidence (a clue in your notebook naming them) makes it land harder. */
  speak(kind: 'accuse' | 'defend', target: number, evidence: boolean) {
    if (this.phase !== 'table' || this.acted || !this.you.alive) return []
    this.acted = true
    this.memory.push({ day: this.day, kind: kind === 'accuse' ? 'accused' : 'defended', by: this.seat, of: target })
    const out: { who: number; text: string }[] = []
    const t = this.players[target]
    for (const b of this.bots) {
      if (b.id === target) {
        this.sus[b.id][this.seat] += kind === 'accuse' ? 1 : -0.5
        const back = this.hunch(b.id) // what its own mind argued today
        const B = back.isYou ? 'yourself' : back.name
        out.push({ who: b.id, text: kind === 'accuse' ? this.rotate(this.backUsed, [
          `Me? Seriously? Look at ${B} before you look at me.`,
          `That’s it? No ledger, no candle, just my name? Try ${B}.`,
          `Fine. Chalk me and watch the Hollow laugh. ${cap(B)} is right there.`,
          `I’ll answer anything you ask. Will ${B}?`,
        ]) : this.rotate(this.thanksUsed, ['Thanks. Honestly, that means a lot.', 'Thank you. I won’t forget who spoke up.', 'Somebody at this table is thinking. Thank you.']) })
        continue
      }
      if (b.traitor) continue
      // your words are one input: open minds weigh them, stubborn ones barely, contrary ones push back on you
      const trust = Math.max(0.2, Math.min(1.2, 1 - this.sus[b.id][this.seat] * 0.3)), mood = this.temper(b.id)
      if (mood === 'contrary' && this.topSuspect(b.id).id !== target) { this.sus[b.id][this.seat] += 0.2; continue }
      this.sus[b.id][target] += (evidence ? 1.1 : 0.6) * trust * (mood === 'stubborn' ? 0.3 : 1) * (kind === 'accuse' ? 1 : -0.8)
    }
    // the table answers with its own minds: someone who already agreed, and someone who doesn't buy it
    const listeners = this.bots.filter(b => b.id !== target && b.alive)
    const agree = listeners.find(b => this.topSuspect(b.id).id === target && (kind === 'accuse') === (this.sus[b.id][target] > 1))
    if (agree) out.push({ who: agree.id, text: kind === 'accuse' ? `Yeah, I’ve been watching ${t.name} too.` : `Same. I don’t think it’s ${t.name}.` })
    const doubt = listeners.find(b => b !== agree && this.temper(b.id) !== 'open' && this.topSuspect(b.id).id !== target)
    if (doubt) {
      const mine = this.topSuspect(doubt.id), M = mine.isYou ? 'you' : mine.name
      out.push({ who: doubt.id, text: kind === 'accuse'
        ? this.pick([`I don’t buy it. I still think it’s ${M}.`, `Hm, maybe. But ${M} ${mine.isYou ? 'are' : 'is'} the one I keep coming back to.`, `That’s not proof. ${cap(M)} ${mine.isYou ? 'worry' : 'worries'} me more.`])
        : this.pick([`You’re defending ${t.name} pretty hard. Why?`, `Fine, but then who? Because I’m looking at ${M}.`]) })
    }
    return out
  }

  /** Free talk at the table: you type, one or two guests answer from their own minds. Words weigh less than a formal
   *  accusation, and a guest you name always answers. Capped so the table can't be talked forever. */
  talk(text: string): { who: number; text: string }[] {
    if (this.phase !== 'table' || !this.you.alive || (this.me.chats ?? 0) >= CHAT_MAX) return []
    this.me.chats = (this.me.chats ?? 0) + 1
    const bots = this.bots, read = readChat(text, bots.map(b => b.name)), out: { who: number; text: string }[] = []
    const say = (b: Player, mood: Mood, fill: Record<string, string> = {}) => out.push({ who: b.id, text: this.pick(CHAT[mood]).replace(/\{(\w)\}/g, (_, k) => fill[k] ?? '') })
    const top = (b: Player) => { const t = this.topSuspect(b.id); return t.isYou ? 'you' : t.name }
    const keeperTarget = (b: Player) => { const ks = this.alive.filter(p => !p.traitor && p.id !== b.id && !p.isYou); return ks.length ? ks.reduce((a, c) => this.sus[b.id][c.id] > this.sus[b.id][a.id] ? c : a).name : 'you' }
    const t = read.named.length ? bots.find(b => b.name === read.named[0])! : null
    if (t && read.accuse) {
      this.sus[t.id][this.seat] += 0.6
      if (t.traitor) say(t, this.rand() < 0.55 ? 'bluff' : 'counter', { t: keeperTarget(t) }) // a Hollow keeps calm and points at a Keeper, or bites back
      else {
        const al = this.alibi[t.id]?.[0]
        say(t, al && this.sus[t.id][this.seat] < 2 ? 'defend' : 'counter', { r: al ? ROOM_NAME[al.room] : '', b: String((al?.bell ?? 0) + 1) })
      }
      for (const b of bots) if (b !== t && !b.traitor) this.sus[b.id][t.id] += 0.3 * Math.max(0.2, 1 - this.sus[b.id][this.seat] * 0.3) * (this.temper(b.id) === 'stubborn' ? 0.3 : 1)
      const ally = bots.find(b => b !== t && this.topSuspect(b.id).id === t.id), skeptic = bots.find(b => b !== t && b !== ally && this.topSuspect(b.id).id !== t.id && this.temper(b.id) !== 'open')
      if (ally) say(ally, 'agree', { t: t.name })
      else if (skeptic && this.rand() < 0.6) say(skeptic, 'doubt', { t: t.name })
    } else if (t && read.defend) {
      this.sus[t.id][this.seat] = Math.max(0, this.sus[t.id][this.seat] - 0.4)
      say(t, 'thanks')
      for (const b of bots) if (b !== t && !b.traitor) this.sus[b.id][t.id] = Math.max(0, this.sus[b.id][t.id] - 0.15)
      const skeptic = bots.find(b => b !== t && this.topSuspect(b.id).id === t.id)
      if (skeptic) { this.sus[skeptic.id][this.seat] += 0.2; say(skeptic, 'doubt', { t: t.name }) }
    } else if (read.self) {
      const worst = bots.reduce<Player | null>((a, b) => !a || this.sus[b.id][this.seat] > this.sus[a.id][this.seat] ? b : a, null)
      for (const b of bots) if (!b.traitor) this.sus[b.id][this.seat] = Math.max(0, this.sus[b.id][this.seat] - 0.15)
      if (worst) say(worst, this.sus[worst.id][this.seat] > 1.2 ? 'press' : 'ease')
    } else if (t && /\bwhere\b|which room|\bbell\b/.test(text.toLowerCase())) { // "where were you?": they answer with their alibi card (a Hollow's may be a lie)
      const al = this.alibi[t.id] ?? []
      out.push({ who: t.id, text: al.length ? `I was in ${al.map(a => `${the(a.room)} at bell ${a.bell + 1}`).join(', ')}. Check the ledgers if you like.` : 'I kept to the hall and the corridors. No ledger has me.' })
    } else if (t) say(t, read.question ? 'opinion' : 'react', { t: top(t) }) // a name, no clear tone: they answer you
    else if (read.question && bots.length) { const b = this.pick(bots); say(b, 'opinion', { t: top(b) }) }
    else if (bots.length && this.rand() < 0.5) say(this.pick(bots), 'react')
    return out.map(o => ({ ...o, text: o.text.replace(/^you\b/, 'You') }))
  }

  /** Sealed: the reader answers the red letter (it travels in today's sealed move). */
  readLetter(join: boolean) {
    // answered the night it came (at dawn, before the day turns) or the next day; either way it rides in the next day's sealed move
    if (this.letter?.to !== this.seat || (this.letter.day !== this.day && this.letter.day !== this.day - 1)) return false
    this.letter.join = join
    return true
  }
  /** Sealed: today's slates close, and with them the red letter's answer (the contract turns the reader first thing). */
  private answerLetter() {
    const L = this.letter
    if (!L || L.day !== this.day - 1) return
    this.letter = null
    const t = this.players[L.to]
    if (!t.alive) return
    const w = L.writer
    this.log.letter = { to: t.id, join: !!L.join }
    if (L.join) {
      t.traitor = true
      this.sigil.set(t.id, SIGILS.find(x => ![...this.sigil.values()].includes(x)) ?? 'Raven')
      for (const h of this.humans) if (this.players[h].traitor && h !== t.id) this.L[h].known.add(t.id) // the contract re-deals the partner masks: every Hollow learns the newcomer
      if (this.isHuman(t.id)) for (const p of this.players) if (p.traitor && p.id !== t.id) this.L[t.id].known.add(p.id)
      if (w !== null) this.as(w, () => this.note('The red letter', [`${t.name} took the red letter. They are one of you now.`], 'clue'))
      if (this.isHuman(t.id)) this.as(t.id, () => this.note('The red letter', ['Your answer was sealed with the slates. You are Hollow now; your letter names your partners.'], 'trap'))
    } else if (w !== null) this.as(w, () => this.note('The red letter', [`${t.name} tore up your letter. The contract never told anyone it was sent.`], 'clue'))
  }

  /** The Hollow's table at the altar: your partner bots argue the night's name with you, and may follow your pick.
   *  `text` empty: each partner opens with its own chalk. Hooded partners speak too (their faces stay hidden). */
  hollowTalk(text: string): { who: number; text: string }[] {
    if (this.phase !== 'night' || !this.you.alive || !this.you.traitor) return []
    if (text && (this.me.hchats ?? 0) >= CHAT_MAX) return []
    if (text) this.me.hchats = (this.me.hchats ?? 0) + 1
    const mates = this.alive.filter(p => p.traitor && !this.isHuman(p.id)), prey = this.alive.filter(p => !p.traitor)
    if (!mates.length || !prey.length) return []
    const votes = this.altarVotes(), out: { who: number; text: string }[] = []
    const danger = (k: Player) => Math.max(0, ...mates.map(h => this.sus[k.id][h.id] ?? 0)) // how close this Keeper is to us
    const why = (k: Player) => danger(k) > 1.2 ? `They’ve been staring at us all day.` : this.avgSus(k.id) < 0.6 ? `The table trusts them: that makes them dangerous.` : `Nobody will miss them much.`
    const say = (h: Player, mood: HMood, t?: Player, o?: Player) => out.push({ who: h.id, text: this.pick(HCHAT[mood]).replace('{t}', t?.name ?? '').replace('{o}', o?.name ?? '').replace('{r}', t ? why(o ?? t) : '') })
    if (!text) { for (const v of votes) { const h = this.players[v.id]; say(h, 'plan', this.players[v.target]) } return out }
    const read = readChat(text, this.alive.filter(p => !p.isYou).map(p => p.name)), named = read.named.map(n => this.alive.find(p => p.name === n)!)
    const mate = named.find(p => p.traitor), t = named.find(p => !p.traitor)
    if (mate && !t) { if (this.known.has(mate.id)) say(this.pick(mates), 'wary'); else say(this.pick(mates), 'react'); return out }
    if (!t) { say(this.pick(mates), 'react'); return out }
    for (const v of votes) { // each partner weighs your name against its own
      const h = this.players[v.id], mine = this.players[v.target]
      if (v.target === t.id) { say(h, 'agree', t); continue }
      if (danger(t) + 0.4 >= danger(mine) || this.rand() < 0.45) { v.target = t.id; say(h, 'agree', t) }
      else say(h, 'push', t, mine)
    }
    return out
  }

  /** Stay silent: no influence today, but the table forgets you a little. */
  silent() {
    if (this.phase !== 'table' || this.acted || !this.you.alive) return
    this.acted = true
    for (const b of this.bots) this.sus[b.id][this.seat] = Math.max(0, this.sus[b.id][this.seat] - 0.3)
  }

  /** A ghost's cold spot: the living shiver near this guest. */
  haunt(target: number) {
    if (this.you.alive || this.coldSpot !== null) return
    this.coldSpot = target
    for (const b of this.bots) if (!b.traitor && b.id !== target) this.sus[b.id][target] += 1.5
  }

  /** Read one sealed slate with the Vote Seal (before the slates turn). */
  peekSlate(who?: number): { who: number; target: number | null } | null {
    if (!this.items.seal || !this.bots.length) return null
    const live = this.bots.filter(x => x.alive), b = live.find(x => x.id === who) ?? this.pick(live) // play-test: you choose whose slate
    this.items.seal = false
    const target = this.botVote(b)
    this.log.peeked = { who: b.id, target }
    return { who: b.id, target }
  }

  /** The bots chalk one after another, after the people. A guest whose own pick trails often joins the name already
   *  leading, as a real table drifts toward one name (play-tests: 23% of votes were dead ties). Never onto someone it
   *  trusts, and a Hollow never onto its partner. The rule is unchanged (a tie spares everyone, on chain too). */
  private botBallots() {
    const tally = new Map<number, number>(), add = (v: number | null) => { if (v !== null) tally.set(v, (tally.get(v) ?? 0) + 1) }
    for (const p of this.alive) if (this.isHuman(p.id)) add(this.log.votes[p.id] ?? null)
    for (const p of this.shuffle(this.alive.filter(q => !this.isHuman(q.id) && !this.isAway(q.id)))) {
      const pk = this.log.peeked?.who === p.id ? this.log.peeked : null
      let v = pk && (pk.target === null || this.players[pk.target].alive) ? pk.target : this.botVote(p)
      const lead = [...tally].sort((a, b) => b[1] - a[1])[0]
      if (!pk && lead && lead[0] !== p.id && v !== lead[0] && (v === null ? 0 : tally.get(v) ?? 0) < lead[1] && this.rand() < BANDWAGON
        && (p.traitor ? !this.players[lead[0]].traitor : this.sus[p.id][lead[0]] > 1)) v = lead[0]
      this.log.votes[p.id] = v
      add(v)
    }
  }
  private botVote(p: Player): number | null {
    const l = this.lean?.[p.id]
    if (l !== undefined && (l === null || (this.players[l].alive && !(p.traitor && this.players[l].traitor))) && this.rand() < 0.85) return l // the AI mind's choice (never a Hollow's own partner); still a little human noise
    const others = this.alive.filter(o => o.id !== p.id)
    if (p.traitor) {
      const f = others.filter(o => !o.traitor)
      // blend in: pile onto the Keeper the table already doubts most
      return f.reduce((m, o) => this.avgSus(o.id) > this.avgSus(m.id) ? o : m, f[0]).id
    }
    const scored = others.map(o => [o, this.sus[p.id][o.id] + this.rand() * 1.1] as const)
    const best = scored.reduce((m, s) => s[1] > m[1] ? s : m)[0]
    if (this.sus[p.id][best.id] < 1.5) {
      // unsure: follow the accusation of the guest it trusts most, else leave the slate blank
      const friend = this.log.talk.filter(x => x.who !== p.id && x.target !== p.id && this.players[x.target].alive)
        .sort((a, b) => this.sus[p.id][a.who] - this.sus[p.id][b.who])[0]
      if (friend && this.sus[p.id][friend.who] < 0.8 && this.rand() < 0.3) return friend.target
      if (this.rand() < 0.45) return null // most guests vote their own hunch, even a weak one
    }
    return best.id
  }

  // Slates: only the tally is public; each ballot stays sealed until the Chronicle. Blank majority = nobody leaves.
  /** Seats that have chalked today (people only). */
  cast: number[] = []
  /** Sealed games: everyone's slates, filled in before they go to the chain encrypted (bots decide here, as always). */
  ballots(target: number | null) {
    if (this.phase === 'explore' || this.phase === 'mission') this.toTable()
    if (this.phase !== 'table') throw new Error('not voting')
    if (this.you.alive) {
      if (target !== null && (target === this.seat || !this.players[target].alive)) throw new Error('bad vote')
      this.log.votes[this.seat] = target
    }
    this.botBallots()
    this.sealedBallots = true
    return Object.fromEntries(this.alive.map(p => [p.id, this.log.votes[p.id]])) as Record<number, number | null>
  }
  private sealedBallots = false
  /** Sealed games: the contract's verdict (decrypted with a KMS proof), applied by vote(). undefined = the engine decides. */
  chainVerdict: number | null | undefined = undefined
  /** Your slate. With several people at the table it returns undefined until the last living one has chalked. */
  vote(target: number | null): Player | null | undefined {
    if (this.phase === 'explore' || this.phase === 'mission') this.toTable()
    if (this.phase !== 'table') throw new Error('not voting')
    if (this.you.alive) {
      if (target !== null && (target === this.seat || !this.players[target].alive)) throw new Error('bad vote')
      this.log.votes[this.seat] = target
      if (!this.cast.includes(this.seat)) this.cast.push(this.seat)
    }
    if (this.humans.some(h => this.players[h].alive && !this.cast.includes(h))) return undefined
    this.cast = []
    this.answerLetter()
    if (!this.sealedBallots) this.botBallots()
    this.sealedBallots = false
    const tally = new Map<number, number>()
    let blanks = 0
    for (const p of this.alive) {
      const v = this.log.votes[p.id], w = this.isHuman(p.id) && this.L[p.id].items.double && !this.sealed ? 2 : 1 // on chain every slate counts once (and the castle must count like the chain)
      if (v === null) blanks += w
      else tally.set(v, (tally.get(v) ?? 0) + w)
    }
    for (const h of this.humans) this.L[h].items.double = false
    const max = tally.size ? Math.max(...tally.values()) : 0
    let top = [...tally].filter(([, n]) => n === max).map(([id]) => id)
    const chain = this.chainVerdict
    this.chainVerdict = undefined
    if (chain !== undefined) { // the contract decided; it saw the same slates, encrypted
      this.chainAgreed = chain === (tally.size && blanks <= max && top.length === 1 ? top[0] : null)
      if (chain !== null) { top = [chain]; blanks = 0; tally.set(chain, Math.max(max, 1)) } else if (top.length === 1 && blanks <= max) blanks = max + 1
    }
    // a failed vote is never free: a room sealed tomorrow, a candle for the Hollow, or the flood takes some of the Hoard
    if (!tally.size || blanks > max || top.length > 1) {
      this.log.verdict = top.length > 1 && blanks <= max ? 'tie' : 'noconfidence'
      this.phase = 'night'
      this.planNight()
      return null
    }
    this.log.verdict = 'banished'
    const out = this.players[top[0]]
    out.alive = false
    out.out = { day: this.day, how: 'banished' }
    this.log.banished = out.id
    // the reveal changes minds: having voted a Faithful out looks bad (the Vault reveals nothing)
    if (!this.rolesSealed) for (const b of this.bots) if (!b.traitor) for (const v of this.alive) {
      if (this.log.votes[v.id] === out.id) this.sus[b.id][v.id] += out.traitor ? -0.4 : 0.6
    }
    // and whoever testified against them is judged by how that turned out
    if (!this.rolesSealed) for (const x of this.log.talk) if (x.target === out.id && this.players[x.who].alive)
      for (const b of this.bots) if (!b.traitor && b.id !== x.who) this.sus[b.id][x.who] += out.traitor ? -0.3 : 0.25
    if (!this.checkWin()) { this.phase = 'night'; this.planNight() }
    return out
  }

  /** Did the engine's own count agree with the contract's last verdict? (Sealed games; shown as a check.) */
  chainAgreed: boolean | null = null

  // ---------------------------------------------------------------- night

  get ritualReady() { return this.lit >= this.candleNeed && this.strike?.day !== this.day } // a dagger or poison already did tonight's work
  needsYourKill() { return this.phase === 'night' && this.you.alive && this.you.traitor && this.ritualReady }

  /** Recruiting: once per game, after a Hollow is banished, while enough Keepers live that one turning can't end the game. */
  get canRecruit() {
    const h = this.alive.filter(p => p.traitor).length, k = this.alive.length - h
    return !this.recruited && h > 0 && k - 1 > h + 1 && this.logs.some(l => l.banished !== null && this.players[l.banished].traitor)
  }

  /** The Flood, a split sabotage (Among Us' O2, in a castle): a Hollow opens the Cistern sluice and slips the bell rope
   *  at once. Two stations four floors apart; the Keepers must reach both (any order) before the water does, or the
   *  cellar strongroom floods and the Hoard loses coins. Once a day. Nobody is told who started it. */
  flood: { until: number; fixed: FloodStation[]; day: number; by?: number } | null = null
  floodDay = 0
  startFlood(by: number, now: number) {
    const p = this.players[by]
    if (!p?.traitor || !p.alive || this.phase !== 'explore' || this.flood || this.floodDay === this.day || this.day < 2) return false
    this.floodDay = this.day
    this.flood = { until: now + FLOOD_SECS, fixed: [], day: this.day, by }
    return true
  }
  /** Someone stands at a station while the water rises. Returns true when that closes the flood. */
  fixFlood(st: FloodStation, now: number) {
    const f = this.flood
    if (!f || now > f.until || f.fixed.includes(st)) return false
    f.fixed.push(st)
    if (f.fixed.length < 2) return false
    this.flood = null
    this.note('The Flood', ['The sluice wheel turned and the bell rope spliced in time. The strongroom stayed dry.'], 'clue')
    return true
  }
  /** The clock: 'flooded' once, when time runs out with a station still open. */
  tickFlood(now: number): 'none' | 'rising' | 'flooded' {
    const f = this.flood
    if (!f) return 'none'
    if (f.day !== this.day || this.phase !== 'explore') { this.flood = null; return 'none' } // the table was called: the castle bails it out
    if (now <= f.until) return 'rising'
    this.flood = null
    const lost = Math.min(this.hoard, FLOOD_COST)
    this.hoard -= lost
    this.note('The Flood', [`Nobody reached ${(['sluice', 'rope'] as const).filter(s => !f.fixed.includes(s)).map(s => FLOOD_AT[s].label).join(' or ')} in time. The strongroom flooded: the Hoard lost ${lost} gold off the castle’s bar. Your silver is untouched.`], 'clue')
    return 'flooded'
  }

  /** A sealed game: roles, slates and the blade live encrypted on the Hollowmere contract. Deaths come only from it,
   *  so the off-chain extras that could kill or recruit (the poisoned cup, the red letter) stay shut. */
  sealed = false
  /** Sealed games: tonight's verdict from the contract (KMS-proven), applied by resolveNight. */
  chainNight: { victim: number | null; held: boolean } | undefined = undefined
  /** Sealed games: the red letter on its way. Written at night (beside the blade), read at dawn, answered in the next
   *  day's sealed move, and it takes effect when the slates close, exactly as the contract runs it. */
  letter: { to: number; day: number; writer: number | null; join?: boolean } | null = null
  /** Who the contract still counts as alive: the living, plus today's strike victim until the night makes it official. */
  get chainAlive() { const v = this.strike?.day === this.day ? this.players[this.strike.victim] : null; return v ? [...this.alive, v].sort((a, b) => a.id - b.id) : this.alive }
  /** Sealed games: each living seat's day on chain (slate, botch, candles carried to the altar). Keepers send the same shape. */
  dayMoves(b: Record<number, number | null>) {
    const first = this.alive.find(p => p.traitor && !this.isAway(p.id)), shop = this.shopToday()
    return Object.fromEntries(this.chainAlive.map(p => [p.id, this.isAway(p.id) ? { slate: null, botch: false, candles: 0, join: false, earned: 0, order: 0 } : {
      slate: b[p.id] ?? null,
      botch: false, // tasks are faked, not botched: the contract publishes its botch count, and that would count the Hollow
      candles: p.id === first?.id ? this.lit : 0, // the altar's tally sits with one Hollow; the contract only sums Hollow claims
      join: this.letter && this.letter.day === this.day - 1 && this.letter.to === p.id ? !!this.letter.join : false,
      ...shop[p.id] ?? { earned: 0, order: 0 },
    }])) as Record<number, { slate: number | null; botch: boolean; candles: number; join: boolean; earned: number; order: number }>
  }
  /** Each seat's shopping for the contract, worked out once a day (the first slate), and the castle's copy moved on.
   *  earned = what the chain purse needs to match your coins plus today's buys, so the contract can always afford what
   *  you bought here (spending on torches and seals never reaches it). */
  private shopToday() {
    if (this.shopSent?.day === this.day) return this.shopSent.m
    const m: Record<number, { earned: number; order: number }> = {}
    for (const p of this.chainAlive) {
      const buys = this.buys[p.id] ?? 0, drops = this.drops[p.id] ?? 0, cost = costOf(buys)
      const earned = Math.min(65535, Math.max(0, p.coins + cost - (this.chainCoins[p.id] ?? 0)))
      m[p.id] = { earned, order: (buys & 15) | ((drops & 15) << 4) }
      this.chainCoins[p.id] = (this.chainCoins[p.id] ?? 0) + earned - cost
      this.chainBag[p.id] = ((this.chainBag[p.id] ?? 0) | buys) & ~drops
      if (p.traitor) this.arms += [BIT.dagger, BIT.poison].filter(k => buys & k).length
    }
    this.buys = []; this.drops = []
    this.shopSent = { day: this.day, m }
    return m
  }
  /** Sealed games: each living seat's night on chain. The Hollow chalk a name (yours from `victim`); a Keeper may sit
   *  up; everyone else sends nothing-shaped moves, so the transactions look alike. */
  nightMoves(victim?: number, recruit?: number) {
    const out: Record<number, { blade: number | null; spare?: boolean; letter?: number }> = Object.fromEntries(this.chainAlive.map(p => [p.id, { blade: null }]))
    const st = this.strike?.day === this.day ? this.strike : null
    if (st) { for (const p of this.alive) if (p.traitor) out[p.id] = { ...out[p.id], blade: st.victim, spare: true } } // the day's strike: every Hollow names it, flagged
    else if (this.ritualReady) {
      const prey = this.alive.filter(p => !p.traitor)
      const m = this.log.marked !== null && this.players[this.log.marked].alive && !this.players[this.log.marked].traitor ? this.log.marked : null
      const mk = this.mindKill !== null && prey.some(p => p.id === this.mindKill) ? this.mindKill : null
      const humanHollow = this.humans.some(h => this.players[h].alive && this.players[h].traitor)
      if (humanHollow) for (const v of this.altarVotes()) { if (out[v.id]) out[v.id].blade = v.target }
      else if (prey.length) { const t = mk ?? m ?? this.pick(prey).id; for (const p of this.alive) if (p.traitor) out[p.id].blade = t }
      if (victim !== undefined && this.you.alive && this.you.traitor) out[this.seat].blade = victim
    }
    const want = recruit ?? (this.canRecruit && !this.humans.some(h => this.players[h].alive && this.players[h].traitor) ? this.planNight().recruit : undefined) // the bots' plan, or your letter
    const lt = want !== undefined && this.canRecruit && !this.players[want].traitor && this.players[want].alive ? want : null
    if (lt !== null) for (const p of this.alive) if (p.traitor && out[p.id]) (out[p.id] as { letter?: number }).letter = lt
    for (const a of this.away ?? []) if (out[a]) out[a] = { blade: null }
    return out
  }

  /** At nightfall the Hollow bots decide whether to recruit, and whom: the Keeper the table trusts most. */
  planNight() {
    if (this.plan.day === this.day) return this.plan
    this.plan = { day: this.day }
    if (this.humans.some(h => this.players[h].alive && this.players[h].traitor)) return this.plan // a human Hollow decides at the altar
    if (this.recruitPick !== undefined) { if (this.recruitPick !== null && this.canRecruit && this.players[this.recruitPick].alive) this.plan.recruit = this.recruitPick }
    else if (this.canRecruit && this.rand() < 0.6) {
      const k = this.alive.filter(p => !p.traitor)
      this.plan.recruit = k.reduce((m, p) => this.avgSus(p.id) < this.avgSus(m.id) ? p : m, k[0]).id
    }
    return this.plan
  }

  /** Tonight's choices from each living person (seat -> what they did). The night resolves when the last one is in. */
  nightIn: Record<number, { victim?: number; o: NightOpts; ch: NightChoice }> = {}
  /** Your night. Solo it resolves at once; with several people it returns false until everyone has chosen. */
  night(victim?: number, o: NightOpts = {}) {
    if (this.phase !== 'night') throw new Error('not night')
    if (this.you.alive) this.nightIn[this.seat] = { victim, o, ch: this.nightChoice }
    if (this.humans.some(h => this.players[h].alive && !this.nightIn[h])) return false
    const was = this.seat
    try { this.resolveNight() } finally { this.view(was, this.humans.length > 1 && !this.players.some(p => p.isYou)) }
    this.nightIn = {}
    return true
  }

  private resolveNight() {
    const log = this.log, notes: Record<number, string[]> = {}, IN = this.nightIn
    const say = (h: number, t: string) => (notes[h] ??= []).push(t)
    for (const _h of this.alive.filter(p => p.traitor && !this.isHuman(p.id))) if (this.rand() < 0.35) { // a bot Hollow frames a Keeper in tomorrow's ink
      const k = this.pick(this.alive.filter(p => !p.traitor && !this.isHuman(p.id)))
      if (k) this.planted.push({ day: this.day + 1, id: k.id, room: null })
    }
    this.newMilestone = 0
    log.lit = this.lit
    this.silenced = null
    const hol = this.humans.filter(h => this.players[h].alive && this.players[h].traitor) // people on the Hollow side
    const kee = this.humans.filter(h => this.players[h].alive && !this.players[h].traitor)
    const prey = this.alive.filter(p => !p.traitor)
    const hollow = this.alive.filter(p => p.traitor)
    const chalkers = hol.filter(h => IN[h]?.victim !== undefined)
    let attacked: Player | null = null, burned = false
    const writer = hol.find(h => IN[h]?.o.recruit !== undefined)
    if (writer !== undefined && !this.canRecruit) throw new Error('cannot recruit')
    let recruit = hol.length ? (writer !== undefined ? IN[writer].o.recruit : undefined) : this.planNight().recruit
    if (this.sealed && recruit !== undefined) { // on chain the letter rides along with tonight's blade; its answer comes tomorrow
      const t = this.players[recruit]
      if (!t.traitor && t.alive) {
        this.recruited = true; this.letter = { to: t.id, day: this.day, writer: writer ?? null }
        if (writer !== undefined) say(writer, `Your red letter is sealed into tonight's move. ${t.name} opens it at dawn; their answer counts when tomorrow's slates close.`)
      } else if (writer !== undefined) say(writer, `${t.name} is already one of you: the contract refuses a letter between partners.`)
      recruit = undefined
    }

    // the blade: a shield or an antidote can turn it
    const attack = (v: Player, poisoned: boolean) => {
      attacked = v
      const vc = IN[v.id]?.ch, awake = this.isHuman(v.id) && !!vc && vc.kind !== 'sleep' // out of your bed, your shield is not by you
      if (poisoned && this.isHuman(v.id) && this.L[v.id].items.antidote) { this.L[v.id].items.antidote = false; log.blocked = true }
      else if (v.shield && !awake && !poisoned) { v.shield = false; log.blocked = true }
      else { v.alive = false; v.out = { day: this.day, how: poisoned ? 'poisoned' : 'murdered' }; log.murdered = v.id }
    }

    if (recruit !== undefined && writer !== undefined && this.players[recruit].traitor) { // the letter reached a hooded partner
      this.L[writer].known.add(recruit); log.quiet = true
      say(writer, `${this.players[recruit].name} sends your letter back with a black seal of their own. They are already one of you.`)
    } else if (recruit !== undefined) {
      const t = this.players[recruit]
      if (t.traitor || !t.alive) throw new Error('recruit a Keeper')
      this.recruited = true
      const join = this.isHuman(t.id) ? !!IN[t.id]?.o.join : this.rand() < 0.5
      if (join) {
        t.traitor = true
        this.sigil.set(t.id, SIGILS.find(x => ![...this.sigil.values()].includes(x)) ?? 'Raven')
        if (writer !== undefined) { this.L[writer].known.add(t.id); say(writer, `${t.name} took the red letter. They are one of you now.`) } // you wrote the letter: you know who answered it
        log.quiet = true
        if (this.isHuman(t.id)) say(t.id, `You joined the Hollow. ${hollow.map(p => p.name).join(' and ')} ${hollow.length > 1 ? 'are' : 'is'} with you.`)
      } else {
        if (writer !== undefined) say(writer, `${t.name} tore up your letter. You went for them anyway.`)
        attack(t, false) // a refusal is answered with the blade, candles or not
      }
    } else {
      for (const h of hol) { // each Hollow person's own card
        const o = IN[h]?.o ?? {}
        this.as(h, () => {
          if (o.plant !== undefined) { // tomorrow, one room's ledger names a Keeper at the bell its candle vanishes
            this.planted.push({ day: this.day + 1, id: o.plant, room: null })
            say(h, `You inked ${this.players[o.plant].name}’s name into tomorrow’s ledgers, beside one of the ritual candles. When that candle vanishes, the ledger points at them.`)
          }
          if (o.forge !== undefined && !this.players[o.forge].traitor) { this.forge(o.forge); say(h, `You slid a forged letter, sealed in black wax, into ${this.players[o.forge].name}’s drawer. Whoever searches their chamber will find it.`) }
          if (o.forge !== undefined && this.players[o.forge].traitor) { this.known.add(o.forge); say(h, `${this.players[o.forge].name}’s drawer already holds a black-wax letter of their own. They are one of you.`) }
          if (o.listen !== undefined) { // a Keeper talks in their sleep: whom they fear most
            const t = this.players[o.listen], row = this.sus[t.id] ?? []
            const top = this.alive.filter(p => p.id !== t.id).reduce((m, p) => (row[p.id] ?? 0) > (row[m.id] ?? 0) ? p : m, this.alive.find(p => p.id !== t.id)!)
            say(h, `At ${t.name}’s door you hear them mutter in their sleep: “${top.isYou ? 'you' : top.name}… it has to be ${top.isYou ? 'you' : top.name}.”`)
          }
          if (o.keep) say(h, 'You cupped one candle behind the altar cloth. It will still be burning tomorrow night.')
          if (o.silence !== undefined) { this.silenced = o.silence; say(h, `${this.players[o.silence].name} will find no words at tomorrow’s table.`) }
        })
      }
      if (this.chainNight) { // sealed: the contract weighed the chalk, the candles and the vigils under encryption
        const c = this.chainNight
        this.chainNight = undefined
        const struck = this.strike?.day === this.day ? this.strike : null
        if (c.victim !== null) { const v = this.players[c.victim]; attacked = v; burned = !struck; if (v.alive) { v.alive = false; v.out = { day: this.day, how: 'murdered' } } log.murdered = v.id }
        else if (c.held) log.blocked = true
        else log.quiet = true
        if (struck) { this.spares--; this.arms = Math.max(0, this.arms - 1); this.strike = null }
      } else if (this.sealed) log.quiet = true // no verdict reached the castle: nobody dies outside the contract
      else if (this.strike?.day === this.day) { log.murdered = this.strike.victim; this.spares--; this.strike = null } // the dagger or the poison already did tonight's work
      else if (!this.ritualReady) log.quiet = true
      else {
        // the altar vote: every Hollow who climbed to the Turret chalks a name; the most chalked dies, a tie spares everyone
        const m = log.marked !== null && this.players[log.marked].alive && !this.players[log.marked].traitor ? log.marked : null
        const mk = this.mindKill !== null && prey.some(p => p.id === this.mindKill) ? this.mindKill : null // the Hollow minds' pick
        const votes: { id: number; target: number }[] = hol.length ? [...this.altarVotes()] : [{ id: -1, target: mk ?? m ?? this.pick(prey).id }]
        for (const h of chalkers) {
          const v = IN[h].victim!
          if (v === h || !this.players[v]?.alive) throw new Error('pick a living guest')
          // chalk a hooded partner and the chalk smokes red: your mark does not count, and now you know them
          if (this.players[v].traitor) { this.L[h].known.add(v); say(h, `Your chalk smokes red under ${this.players[v].name}’s name: the ritual refuses its own. ${this.players[v].name} is Hollow.`) }
          else votes.push({ id: h, target: v })
        }
        const count = new Map<number, number>()
        for (const v of votes) count.set(v.target, (count.get(v.target) ?? 0) + 1)
        const best = Math.max(0, ...count.values()), top = [...count].filter(([, n]) => n === best).map(([t]) => t)
        for (const h of hol) this.as(h, () => {
          if (votes.length) say(h, `At the altar: ${votes.map(v => `${v.id === h ? `${this.sigil.get(h)} (you)` : this.known.has(v.id) ? this.players[v.id].name : this.sigil.get(v.id)} chalked ${this.name(v.target)}`).join(', ')}.`)
          if (chalkers.includes(h)) for (const p of this.partners()) if (p.alive && !this.known.has(p.id) && this.rand() < 0.3) { this.known.add(p.id); say(h, `The ${this.sigil.get(p.id)} lowers their hood: it is ${p.name}.`) }
        })
        if (!votes.length) log.quiet = true
        else if (top.length > 1) { log.quiet = true; for (const h of hol) say(h, 'The chalk split evenly. The candles gutter and nobody dies tonight.') }
        else { burned = true; attack(this.players[top[0]], false) }
      }
    }

    // each Keeper person's own card, and what it shows by dawn
    for (const h of kee) this.as(h, () => {
      if (!this.you.alive || this.you.traitor) return
      const a = attacked as Player | null, ch = IN[h]?.ch ?? { kind: 'sleep' as const }
      if (ch.kind === 'follow') {
        const t = this.players[ch.target]
        if (t.traitor && this.rand() < 0.35) { this.spotted = true; say(h, `${t.name} glanced back and saw you. You both went to bed.`) }
        else if (t.traitor && (a || recruit !== undefined) && this.rand() < 0.65) say(h, `You followed ${t.name} up the tower stairs toward the Turret, then lost them in the dark.`)
        else if (this.rand() < 0.25) say(h, `${t.name} went down to the kitchen for water and came straight back.`)
        else say(h, `${t.name} never left their chamber.`)
      } else if (ch.kind === 'vigil' && !log.blocked) {
        // a quiet watch still shows something: a figure at the end of the corridor (a Hollow 6 times in 10)
        const rest = this.alive.filter(p => p.id !== h && p.id !== ch.target)
        const fig = hollow.length && (this.rand() < 0.6 || !rest.length) ? this.pick(hollow) : this.pick(rest)
        say(h, `Nobody came to ${this.players[ch.target].name}’s door. Around three, a figure with ${fig.trait} crossed the end of the corridor.`)
      } else if (ch.kind === 'walk') {
        if (ch.seen) { this.spotted = true; say(h, 'Someone saw you out of bed. They will remember.') }
        const empty = (a || recruit !== undefined ? hollow.length : 0) + (this.rand() < 0.25 ? 1 : 0)
        say(h, `Passing the chambers, you counted ${empty || 'no'} empty bed${empty === 1 ? '' : 's'}.`)
      } else if (ch.kind === 'sleep') {
        const steps = (a || recruit !== undefined ? hollow.length : 0) + (this.rand() < 0.3 ? 1 : 0)
        say(h, steps ? `You heard footsteps pass your door ${steps === 1 ? 'once' : `${steps} times`} in the night.` : 'You heard nothing all night.')
      }
    })
    const keep = hol.some(h => IN[h]?.o.keep)
    this.carry = burned ? 0 : Math.min(1, log.lit) + (keep ? 1 : 0) // one unused candle stays lit on the altar for tomorrow night (two if a Hollow hid one): a balance rule
    for (const h of hol) if (log.lit > 0) say(h, burned ? 'The ritual burned every altar candle down to the stub. Tonight starts from none.' : `The altar candles burn low every night, blood or not. ${this.carry ? `${this.carry === 1 ? 'One candle' : `${this.carry} candles`} still burn${this.carry === 1 ? 's' : ''} from last night` : 'None survived the night'}, so the altar starts at ${this.carry}/${this.candleNeed}. Bring ${Math.max(0, this.candleNeed - this.carry)} more to strike tomorrow night.`)
    for (const h of this.humans) {
      const n = notes[h] ?? [], k = this.L[h]
      k.nightNote = n
      if (n.length) k.findings.unshift({ day: this.day, room: 'Night', lines: n, fx: 'clue' }) // night leads land on the board
    }
    if (!this.checkWin()) this.phase = 'breakfast'
  }

  /** The Ferry's fare: a Hoard this big buys the Keepers' passage off the island. */
  get missionIndex() { return (this.day - 1 + this.missionShift) % MISSIONS.length }
  missionShift = 0 // set at start: every game begins the rota somewhere new
  get fare() { return this.seats * ({ 7: 16, 8: 24, 10: 17, 11: 27, 12: 30, 13: 21, 14: 24, 15: 36 }[this.seats] ?? 40) } // balance sweep (D55): candle needs low enough that most nights kill; where that tips to the Hollow, a lighter bar gives the Keepers a second road
  /** The shared task bar, as everyone sees it. Full: the Keepers win. */
  get barPct() { return Math.min(100, Math.round(100 * (this.hoard + (this.log?.mission ? 0 : this.log?.barGain ?? 0)) / this.fare)) }
  /** The fare is paid the moment the Hoard reaches it: the Keepers sail before any vote could hand the Hollow parity. */
  private fareCheck() { if (this.chapter === 1 && this.hoard >= this.fare) this.checkWin() }
  checkWin(): boolean {
    const t = this.alive.filter(p => p.traitor).length
    const f = this.alive.length - t
    this.winner = t === 0 || (this.chapter === 1 && this.hoard >= this.fare && t < f) ? 'keepers' : t >= f ? 'hollow' : null
    if (this.winner) this.phase = 'end'
    return this.winner !== null
  }

  /** Your share of the Hoard: winners split it, survivors weigh 2 and Keeper ghosts 1 (dead Hollow get nothing). */
  share(p = this.you) {
    const w = this.players.filter(q => this.winner === 'hollow' ? q.traitor && q.alive : !q.traitor)
    const weight = (q: Player) => q.alive ? 2 : 1, total = w.reduce((s, q) => s + weight(q), 0)
    return w.includes(p) && total ? Math.floor(this.hoard * weight(p) / total) : 0
  }

  // Moves the game on without your input (bots, and you as a ghost).
  autoStep() {
    if (this.phase === 'mission') this.mission(0)
    else if (this.phase === 'explore' || this.phase === 'table') this.vote(null)
    else if (this.phase === 'night') this.night(this.needsYourKill() ? this.pick(this.alive.filter(p => !p.traitor)).id : undefined)
    else if (this.phase === 'breakfast') this.beginDay()
  }
}
