/** The bot runner for sealed (on-chain FHE) games. Each bot seat gets its own wallet, created and kept here on the
 *  server, never sent to the browser. A bot's wallet can decrypt that bot's role (and partners, if Hollow), nothing else:
 *  the contract's ACL enforces it, so the AI players can't peek at yours. */
import type { Connect } from 'vite'
import { readFileSync, existsSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { ethers } from 'ethers'
import { Seat, type ChainInfo, type DayMove, type NightMove, type Stage } from '../src/chain/client.ts'
import { fund } from '../src/chain/fund.ts'

type Job = { op: string; p: Promise<unknown>; stages: Stage[]; out?: { ok: true; v: unknown } | { ok: false; e: Error } }
type Table = { bots: Map<number, Seat>; humans: string[]; n: number; busy: Promise<unknown>; secret: string; job?: Job; drop?: ReturnType<typeof setTimeout>; away?: number[] }
const tables = new Map<string, Table>()
const INFO = 'public/chain.json'
const opened: number[] = [] // when each sealed table was opened in the last hour
const byIp = new Map<string, number[]>() // break-test: one visitor could spend the whole hour's tables and lock everyone else out
const PER_IP = Number(process.env.SEALED_PER_IP || 4) // local tests come from one address

function info(): ChainInfo | null {
  return existsSync(INFO) ? JSON.parse(readFileSync(INFO, 'utf8')) : null
}

/** Sepolia: the deployer wallet pays each seat's small gas reserve. Its key comes from DEPLOYER_KEY or chain/.env, never the browser. */
function bank(p: ethers.JsonRpcProvider) {
  if (!process.env.DEPLOYER_KEY && existsSync('../chain/.env')) process.loadEnvFile('../chain/.env')
  if (!process.env.DEPLOYER_KEY) throw new Error('Sepolia needs DEPLOYER_KEY on the server to fund seats')
  return new ethers.Wallet(process.env.DEPLOYER_KEY, p)
}

let funding: Promise<unknown> = Promise.resolve()
export const sealed: Connect.NextHandleFunction = async (req, res, next) => {
  if (!req.url?.startsWith('/api/sealed/') || req.method !== 'POST') return next()
  const send = (code: number, body?: object) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body ?? {})) }
  let raw = ''
  for await (const c of req) { raw += c; if (raw.length > 20000) return send(413) }
  let b: Record<string, unknown>
  try { b = JSON.parse(raw || '{}') } catch { return send(400) }
  const ci = info()
  if (!ci?.rpc) return send(503, { error: 'No chain. Run: npm run chain (local) or deploy to Sepolia' })
  const p = new ethers.JsonRpcProvider(ci.rpc)
  const op = req.url.slice('/api/sealed/'.length)
  try {
    if (op === 'new') { // seat a table: the human's address (their key stays in their browser) plus fresh bot wallets
      // each table costs the deployer real gas: on a public host, SEALED_PER_HOUR caps it
      const hour = Date.now() - 3600_000; while (opened.length && opened[0] < hour) opened.shift()
      if (opened.length >= Number(process.env.SEALED_PER_HOUR || 1e9)) return send(429, { error: 'Too many sealed tables this hour. Try again later.' })
      const ip = String(req.headers['x-forwarded-for'] ?? '').split(',').pop()!.trim() || req.socket.remoteAddress || '?' // the proxy's own entry is the last one; earlier ones a client can fake
      const mineIp = (byIp.get(ip) ?? []).filter(t => t > hour)
      if (mineIp.length >= PER_IP) return send(429, { error: `You've opened ${PER_IP} sealed tables this hour. Try again later, or play a practice game.` })
      // every person at the table (you, plus friends in a room): their addresses only, their keys stay in their own browsers
      const humans = (Array.isArray(b.humans) ? b.humans : [b.human]).map(String), n = Number(b.n), hollow = Number(b.hollow), need = Number(b.need)
      if (!humans.length || !humans.every(h => ethers.isAddress(h)) || new Set(humans.map(h => h.toLowerCase())).size !== humans.length || humans.length >= n
        || !(n >= 5 && n <= 12) || !(hollow >= 1 && hollow * 2 < n) || !(need >= 1 && need <= 20)) return send(400)
      opened.push(Date.now()) // only a valid table counts, so junk requests can't spend the hour's allowance
      byIp.set(ip, [...mineIp, Date.now()]); if (byIp.size > 5000) byIp.clear() // bounded memory
      const order = [...Array(n).keys()].sort(() => Math.random() - 0.5), humanSeats = humans.map((_, i) => order[i]) // where each person sits is dealt too
      const ws = [...Array(n)].map(() => ethers.Wallet.createRandom().connect(p) as unknown as ethers.Wallet)
      // one deployer wallet funds every table: queue the funding so two tables opening at once don't fight over its nonce
      const botIdx = [...Array(n).keys()].filter(i => !humanSeats.includes(i))
      const mine = funding.then(() => fund(p, [...humans, ...botIdx.map(i => ws[i].address)], ci.network === 'sepolia' ? bank(p) : undefined)); funding = mine.catch(() => {}); await mine
      const seats = ws.map(w => w.address); humanSeats.forEach((c, i) => { seats[c] = humans[i] })
      const bots = new Map<number, Seat>()
      for (const i of botIdx) bots.set(i, await Seat.open(ci, ws[i]))
      const host = bots.values().next().value!
      const id = await host.create(seats, hollow, need, 9, 3600)
      for (const s of bots.values()) s.id = id
      // every bot seat lets the host bot send its moves, so a phase needs ONE proof for all bots (your seat never does)
      await Promise.all([...bots.values()].filter(s => s !== host).map(s => s.setOperator(host.address)))
      // each bot reads its own role with its own key, for its mind (simulated in your castle tab: see CLAIMS, honest limits)
      const roles: Record<number, boolean> = {}
      await Promise.all([...bots].map(async ([i, s]) => { roles[i] = await s.myRole() }))
      const key = `${ci.hollowmere}:${id}`
      const secret = randomBytes(16).toString('hex') // break-test: game ids are public, so a stranger could drive these bots; only the opener gets this
      tables.set(key, { bots, humans, n, busy: Promise.resolve(), secret })
      return send(200, { id: String(id), seats, humanSeats, botRoles: roles, contract: ci.hollowmere, key: secret, runner: host.address })
    }
    const t = tables.get(`${ci.hollowmere}:${b.id}`)
    if (!t) return send(404)
    if (op !== 'chronicle' && b.key !== t.secret) return send(403) // the chronicle only opens what the contract already made public
    const run = <T>(f: () => Promise<T>) => (t.busy = t.busy.then(f, f)) as Promise<T> // one chain step at a time per table
    if (op === 'dawn') { // the bots' room searches for the day, early, so the castle knows each bot's Ward by nightfall
      const job = t.job?.op === 'dawn' && !t.job.out ? t.job : (t.job = { op, stages: [], p: run(async () => {
        const host = t.bots.values().next().value!, st = await host.state()
        const live = [...t.bots.keys()].filter(i => (st.alive >> i) & 1)
        // each bot searches from its own wallet (a Hollow's finds nothing, under FHE); then reads its own relic with its own key
        await Promise.all(live.map(i => t.bots.get(i)!.search(Math.floor(Math.random() * 4), false).catch(() => {})))
        const kinds = await Promise.all(live.map(i => t.bots.get(i)!.myRelic().catch(() => 0)))
        return { wards: live.filter((_, k) => kinds[k] === 1) } // shortcut: tells the host tab which bots hold a Ward, like the bots' roles (see README, honest limits)
      }) })
      job.p.then(v => { job.out = { ok: true, v } }, e => { job.out = { ok: false, e } })
      await Promise.race([job.p.catch(() => {}), new Promise(r => setTimeout(r, 5_000))])
      if (!job.out) return send(202, { pending: true, stages: [] })
      t.job = undefined
      if (!job.out.ok) throw job.out.e
      return send(200, job.out.v as object)
    }
    if (op === 'day' || op === 'night') { // the bots send their encrypted moves, each from its own wallet; then anyone closes
      const moves = (b.moves ?? {}) as Record<string, DayMove & NightMove>
      // A phase takes minutes on Sepolia, longer than proxies hold a request open: it runs as a job, and the client
      // repeats the same POST until it gets the result (202 = still working). A finished job is handed out once.
      if (t.job?.out && t.job.op !== op) t.job = undefined
      const stages: Stage[] = [], note = (st: Stage) => { stages.push(st) }
      t.away = (Array.isArray(b.away) ? b.away : []).filter((x): x is number => Number.isInteger(x) && x >= 0 && x < 16) // every repeat brings the host's current list
      // a friend who left: a BLANK move from the runner, only for a seat whose own wallet chose it as stand-in (operatorOf)
      const blanks = async (st: { alive: number; sent: number }) => {
        const closer = t.bots.values().next().value!, out: number[] = []
        for (const i of new Set(t.away)) if (!t.bots.has(i) && (st.alive >> i) & 1 && !((st.sent >> i) & 1) && String(await closer.c.operatorOf(closer.id, i)).toLowerCase() === closer.address.toLowerCase()) out.push(i)
        return out
      }
      const job = t.job ??= { op, stages, p: run(async () => {
        const st = await t.bots.values().next().value!.state()
        const closer = t.bots.values().next().value! // the host bot: it also sends every bot's move, with one proof
        const due = [...t.bots.keys()].filter(i => (st.alive >> i) & 1 && !((st.sent >> i) & 1))
        for (const i of await blanks(st)) { due.push(i); moves[i] = {} }
        const batch = due.length ? await (op === 'day' ? closer.sendDayFor(due.map(i => [i, moves[i] ?? {}])) : closer.sendNightFor(due.map(i => [i, moves[i] ?? {}]))) : null
        // if everyone else (you) is already on chain, close right behind the bots' moves: same sender, so same block, in order
        const s1 = await closer.state(), dueMask = due.reduce((m, i) => m | (1 << i), 0)
        const fast = batch && ((s1.sent | dueMask) & s1.alive) === s1.alive
          ? (op === 'day' ? closer.closeDay(note, batch.next) : closer.closeNight(note, batch.next)) : null
        fast?.catch(() => {}) // handled below; never an unhandled rejection in the server
        await batch?.mined
        note('bots')
        if (fast) {
          try { return await fast } catch (e) {
            if ((await closer.state()).awaiting) throw e // the close went through; it was the decryption after it that failed
            console.warn('[sealed] same-block close failed, closing normally:', (e as Error).message?.slice(0, 120))
          }
        }
        const deadline = Date.now() + 300_000 // wait for every person's own encrypted move to land (friends can be slower)
        while (true) {
          const s = await closer.state()
          if ((s.sent & s.alive) === s.alive) break
          const late = await blanks(s) // a friend left while we waited
          if (late.length) await (await (op === 'day' ? closer.sendDayFor(late.map(i => [i, {}])) : closer.sendNightFor(late.map(i => [i, {}])))).mined
          if (Date.now() > deadline) throw new Error('a player’s move never arrived')
          await new Promise(r => setTimeout(r, 1500))
        }
        return op === 'day' ? closer.closeDay(note) : closer.closeNight(note)
      }) }
      job.p.then(v => { job.out = { ok: true, v } }, e => { job.out = { ok: false, e } })
      await Promise.race([job.p.catch(() => {}), new Promise(r => setTimeout(r, 5_000))]) // answer every 5 s, so the sealing card moves
      if (!job.out) return send(202, { pending: true, stages: job.stages })
      t.job = undefined
      if (!job.out.ok) throw job.out.e
      return send(200, job.out.v as object)
    }
    if (op === 'chronicle') { // the game is over: every tab at the table may still ask for an hour, then the server forgets it
      const roles = await t.bots.values().next().value!.chronicle(t.n) // break-test: not queued behind the table's moves, so a stranger asking mid-game (the KMS refuses until game over) can't stall a live table
      t.drop ??= setTimeout(() => tables.delete(`${ci.hollowmere}:${b.id}`), 3600_000)
      return send(200, { roles })
    }
    return send(404)
  } catch (e) {
    console.warn('[sealed]', (e as Error).message?.slice(0, 300))
    return send(500, { error: (e as Error).message?.slice(0, 200) })
  }
}
