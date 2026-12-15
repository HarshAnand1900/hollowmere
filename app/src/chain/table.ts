/** Your side of a sealed table, in the browser. Your wallet and FHE keys live only in this tab: your role, slate and
 *  night move leave it encrypted. The bot runner (server) plays the bot seats with their own wallets. */
import { ethers } from 'ethers'
import { SPARE } from './verdict.ts'
import { Seat, type ChainInfo, type DayMove, type NightMove, type DayResult, type NightResult, type Stage } from './client.ts'

/** A sealed phase's progress, for the sealing card: 'mine' (your move landed) plus the runner's stages. */
export type Progress = (done: (Stage | 'mine')[]) => void

export type Sealed = {
  seat: Seat; id: string; n: number; contract: string
  /** engine id -> chain seat and back (where each person sits on chain is dealt) */
  toChain(e: number): number; toEngine(c: number): number
  chainOf: number[] // engine id -> chain seat, sent to friends so every tab maps seats the same way
  dealt: (boolean | undefined)[] // by engine id: yours decrypted here, each bot's by its own wallet on the server; friends' arrive from their tabs
  mates: number[] // your partners if Hollow (engine ids), decrypted with your key
  log: string[] // what happened on chain, for the seal panel
  key?: string // the server's secret for this table: only the tab that opened it may drive its bots
  runner?: string // the server's runner wallet: each friend names it stand-in, so a friend who leaves gets a blank, not a stuck table
}

/** Your seat's wallet. Quick play: a key made in this browser. Your own wallet: a session key you sign for once
 *  (the same signature always gives the same key), so no wallet pop-up per move. Both stay in this browser, so a
 *  reload keeps your seat. shortcut: the key sits in localStorage (it only holds a seat's gas dust); a real-money game
 *  would want a passkey-wrapped key. */
export const SESSION_MSG = 'Hollowmere session key\n\nSigning this makes the game key for your seat. It can only play Hollowmere moves; it never moves your funds.'
const made = new Map<string, ethers.Wallet>()
/** Signed in with Google: the account's game key (from the server), used in place of the tab's own. */
let account: string | null = null
export const useAccountKey = (key: string | null) => { account = key }
export async function tabWallet(own?: ethers.Signer | null): Promise<ethers.Wallet> {
  const info = await chainInfo()
  if (!info?.rpc) throw new Error('No local FHE chain is running (npm run chain).')
  if (account && !own) return made.get(account) ?? (made.set(account, new ethers.Wallet(account, new ethers.JsonRpcProvider(info.rpc))), made.get(account)!)
  const slot = own ? `hm.sess.${(await own.getAddress()).toLowerCase()}` : 'hm.tabkey'
  if (made.has(slot)) return made.get(slot)!
  const store = typeof localStorage === 'undefined' ? null : localStorage // tests run in node
  let key = store?.getItem(slot)
  if (!key) { key = own ? ethers.keccak256(await own.signMessage(SESSION_MSG)) : ethers.Wallet.createRandom().privateKey; store?.setItem(slot, key) }
  const w = new ethers.Wallet(key, new ethers.JsonRpcProvider(info.rpc))
  made.set(slot, w); return w
}

function mapping(n: number, humans: number[], humanSeats: number[]) {
  const chainOf: number[] = Array(n), free = [...Array(n).keys()].filter(c => !humanSeats.includes(c))
  humans.forEach((e, i) => { chainOf[e] = humanSeats[i] })
  for (let e = 0; e < n; e++) if (chainOf[e] === undefined) chainOf[e] = free.shift()!
  return chainOf
}
async function mySeat(info: ChainInfo, wallet: ethers.Wallet, id: string, chainOf: number[], me: number) {
  const seat = await Seat.open(info, wallet)
  seat.id = BigInt(id)
  const toChain = (e: number) => chainOf[e], toEngine = (c: number) => chainOf.indexOf(c)
  const mine = await seat.myRole()
  const mates = mine ? (await seat.myMates()).map(toEngine).filter(e => e !== me) : []
  return { seat, toChain, toEngine, mine, mates }
}

async function post<T>(op: string, body: object, progress?: (stages: Stage[]) => void): Promise<T> {
  const once = () => fetch(`/api/sealed/${op}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  // a dropped connection (a keep-alive socket the server just closed) is retried, except 'new', which isn't safe to repeat
  const go = async (): Promise<Response> => { for (let i = 0; ; i++) try { return await once() } catch (e) { if (op === 'new' || i >= 4) throw e; await new Promise(r => setTimeout(r, 2000)) } }
  let r = await go()
  while (r.status === 202) { progress?.(((await r.json()) as { stages?: Stage[] }).stages ?? []); r = await go() } // the phase is still running on chain: ask again
  const j = await r.json()
  if (!r.ok) throw new Error(j.error ?? `sealed ${op}: ${r.status}`)
  return j as T
}

export async function chainInfo(): Promise<ChainInfo | null> {
  try { const r = await fetch('/chain.json', { cache: 'no-store' }); return r.ok ? await r.json() : null } catch { return null }
}

/** Seat a sealed game: your wallet (and your friends' addresses), the deal on chain, your role decrypted with your own key.
 *  `own`: the player's own wallet. `friends`: engine id -> address of each friend in the room (they decrypt their own letters). */
export async function openSealed(n: number, hollow: number, need: number, note: (s: string) => void, own?: ethers.Signer, friends: Map<number, string> = new Map()): Promise<Sealed> {
  const info = await chainInfo()
  if (!info?.rpc) throw new Error('No local FHE chain is running (npm run chain).')
  const wallet = await tabWallet(own)
  note(own ? `You signed once: a session key from your wallet (${wallet.address.slice(0, 6)}…) plays every sealed move, no pop-ups.` : 'Your wallet is made in this tab. Its key never leaves it.')
  const humans = [0, ...friends.keys()]
  const t = await post<{ id: string; seats: string[]; humanSeats: number[]; botRoles: Record<number, boolean>; contract: string; key: string; runner?: string }>('new', { humans: [wallet.address, ...friends.values()], n, hollow, need })
  note(`Game #${t.id} created. ${n} wallets seated${friends.size ? `, ${friends.size + 1} of them people` : ''}; the contract dealt the roles with encrypted randomness.`)
  const chainOf = mapping(n, humans, t.humanSeats), me = await mySeat(info, wallet, t.id, chainOf, 0)
  note(`You decrypted your own role with your key (user decryption, EIP-712 signed). No other seat can.`)
  const dealt = [...Array(n)].map((_, e) => e === 0 ? me.mine : friends.has(e) ? undefined : !!t.botRoles[chainOf[e]])
  return { seat: me.seat, id: t.id, n, contract: t.contract, toChain: me.toChain, toEngine: me.toEngine, chainOf, dealt, mates: me.mates, log: [], key: t.key, runner: t.runner }
}

/** A friend's tab: the host sealed the table with this tab's address; open your own seat and decrypt your own letter. */
export async function joinSealed(id: string, contract: string, chainOf: number[], me: number, own?: ethers.Signer | null): Promise<Sealed> {
  const info = await chainInfo()
  if (!info?.rpc) throw new Error('No chain')
  const s = await mySeat(info, await tabWallet(own), id, chainOf, me)
  return { seat: s.seat, id, n: chainOf.length, contract, toChain: s.toChain, toEngine: s.toEngine, chainOf, dealt: chainOf.map((_, e) => e === me ? s.mine : undefined), mates: s.mates, log: [] }
}
/** A friend's own slate and night move go on chain from their own tab; the host's runner closes the phase when all are in. */
export const myDay = async (s: Sealed, m: DayMove, day: number) => { await whenOpen(s, 1, day); return s.seat.sendDay({ ...m, slate: slot(s, m.slate) }) }
/** The castle shows each verdict at once, so a friend's tab runs ahead of the chain: a night move sent while the day was
 *  still being proven was refused (WrongPhase), and the table waited five minutes for it. Wait until the contract opens it. */
async function whenOpen(s: Sealed, phase: 1 | 2, day: number) {
  for (let i = 0; i < 400; i++) {
    const st = await s.seat.state()
    if (st.phase === 3 || st.day > day || (st.day === day && st.phase > phase)) throw new Error('that phase already closed on chain')
    if (st.phase === phase && st.day === day && !st.awaiting) return
    await new Promise(r => setTimeout(r, 2500))
  }
  throw new Error('the chain never opened that phase')
}
const nightFix = (s: Sealed, m: NightMove) => ({ blade: spareSlot(s, m), letter: slot(s, m.letter) })
const spareSlot = (s: Sealed, m: NightMove) => { const b = slot(s, m.blade); return b !== null && m.spare ? b + SPARE : b }
export const myNight = async (s: Sealed, m: NightMove, day: number) => { await whenOpen(s, 2, day); return s.seat.sendNight(nightFix(s, m)) }

function tracker(progress?: Progress) {
  let mine = false, server: Stage[] = []
  const tell = () => progress?.([...(mine ? ['mine' as const] : []), ...server])
  return { mine: () => { mine = true; tell() }, server: (st: Stage[]) => { server = st; tell() } }
}

const slot = (s: Sealed, e: number | null | undefined) => e === null || e === undefined ? null : s.toChain(e)

/** One day on chain: your encrypted move from here, the bots' from the runner, then the KMS-proven verdict. */
export async function sealedDay(s: Sealed, mine: DayMove | null, bots: Record<number, DayMove>, progress?: Progress, away: number[] = []): Promise<DayResult> {
  const moves = Object.fromEntries(Object.entries(bots).map(([e, m]) => [s.toChain(+e), { ...m, slate: slot(s, m.slate) }]))
  const track = tracker(progress)
  const [r] = await Promise.all([
    post<DayResult>('day', { id: s.id, key: s.key, moves, get away() { return away.map(e => s.toChain(e)) } }, track.server), // live: a friend who leaves mid-phase still gets their blank
    mine ? s.seat.sendDay({ ...mine, slate: slot(s, mine.slate) }).then(track.mine) : track.mine(),
  ])
  return { ...r, banished: r.banished === null ? null : s.toEngine(r.banished) }
}

export async function sealedNight(s: Sealed, mine: NightMove | null, bots: Record<number, NightMove>, progress?: Progress, away: number[] = []): Promise<NightResult> {
  const fix = (m: NightMove) => nightFix(s, m)
  const moves = Object.fromEntries(Object.entries(bots).map(([e, m]) => [s.toChain(+e), fix(m)]))
  const track = tracker(progress)
  const [r] = await Promise.all([post<NightResult>('night', { id: s.id, key: s.key, moves, get away() { return away.map(e => s.toChain(e)) } }, track.server), mine ? s.seat.sendNight(fix(mine)).then(track.mine) : track.mine()])
  return { ...r, victim: r.victim === null ? null : s.toEngine(r.victim) }
}

/** Dawn: the bots search the castle (each from its own wallet), and the runner says which bots now hold a Ward. */
export async function sealedDawn(s: Sealed): Promise<Set<number>> {
  const r = await post<{ wards: number[] }>('dawn', { id: s.id, key: s.key })
  return new Set(r.wards.map(c => s.toEngine(c)))
}

/** Your room task, scored 0..3, rolls for a relic on chain. Only you can read what it found. */
export const sealedSearch = (s: Sealed, score: number) => s.seat.search(score)
export const sealedRelic = (s: Sealed) => s.seat.myRelic()
/** Your cSILVER balance (ERC-7984), read with your key. */
export const sealedSilver = (s: Sealed, stale?: string) => s.seat.mySilver(stale)
/** Your Séance over 1-2 guests (engine seats): 0 refused, 1 none of them Hollow, 2 at least one. */
export const sealedSeance = (s: Sealed, guests: number[]) => s.seat.seance(guests.map(e => s.toChain(e)))
/** Your Lantern relic, raised at a guest (engine seat). 0 no Lantern, 1 a Keeper, 2 Hollow. */
export const sealedLantern = (s: Sealed, target: number) => s.seat.lantern(s.toChain(target))


/** After the game every role is publicly decryptable: the Chronicle reads the truth from the chain. */
export async function sealedChronicle(s: Sealed) {
  const { roles } = await post<{ roles: boolean[] }>('chronicle', { id: s.id })
  return [...Array(s.n)].map((_, e) => roles[s.toChain(e)])
}
