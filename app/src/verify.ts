/** ?verify=<gameId>: anyone checks a finished sealed game straight from Sepolia. No wallet, no game server:
 *  a public RPC for the contract's events, and Zama's KMS (public decryption) for the roles once the game is over. */
import { ethers } from 'ethers'
import ABI from './chain/Hollowmere.abi.json' with { type: 'json' }
import { fheFor, NONE, type ChainInfo } from './chain/client.ts'
import { shell } from './pages.ts'
import { ico } from './icons.ts'

export type Check = { ok: boolean | null; text: string; tx?: string } // ok null: not checkable (yet)
export type Verdict = { kind: 'day' | 'night'; day: number; seat: number; extra: boolean; tx: string } // extra: held, a Ward or shield turned the blade (nights)
export type Report = { id: number; n: number; hollowCount: number; verdicts: Verdict[]; winner: string | null; roles: boolean[] | null; checks: Check[] }

/** A block from before a time, so event queries cover only the contract's life. Sepolia makes a block every 12 s
 *  (slots can be missed, never added), so stepping back by the elapsed slots, plus a margin, always lands earlier. */
async function blockAt(p: ethers.Provider, t: number) {
  const top = (await p.getBlock('latest'))!
  return Math.max(0, top.number - Math.ceil((top.timestamp - t) / 12) - 300)
}

type Ev = { l: ethers.Log; e: ethers.LogDescription }
// The first Sepolia contract (0xA08F…, 13 Dec) published the banished seat's role with the verdict; its games still verify.
const OLD_SLATE = new ethers.Interface(['event SlateResolved(uint256 indexed id, uint8 day, uint8 banished, bool wasHollow, uint8 botches)'])
type Info = ChainInfo & { deployedAt?: string; earlier?: { hollowmere: string; deployedAt: string }[] }
/** chain.json, pointed at an earlier contract when `c` names one (games played before a redeploy stay checkable). */
export function contracts(info: Info): Info[] { return [info, ...(info.earlier ?? []).map(e => ({ ...info, ...e }))] }
async function chainInfo(c: string | null) {
  const info = await (await fetch('/chain.json', { cache: 'no-store' })).json() as Info
  return contracts(info).find(x => c && x.hollowmere.toLowerCase() === c.toLowerCase()) ?? info
}
/** Every game event on the contract (or one game's), read once from a public RPC, grouped by game. */
async function readEvents(info: ChainInfo & { deployedAt?: string }, id: number | null, note: (s: string) => void) {
  const p = new ethers.JsonRpcProvider(info.rpc, info.chainId, { staticNetwork: true })
  const c = new ethers.Contract(info.hollowmere, ABI, p)
  note('Finding the contract’s blocks…')
  const from = info.deployedAt ? await blockAt(p, Math.floor(Date.parse(info.deployedAt) / 1000) - 60) : 0, to = await p.getBlockNumber()
  const names = ['GameCreated', 'SlateResolved', 'NightResolved', 'GameOver'], t0 = [...names.map(n => c.interface.getEvent(n)!.topicHash), OLD_SLATE.getEvent('SlateResolved')!.topicHash]
  const raw: ethers.Log[] = []
  for (let b = from; b <= to; b += 5000) { // public RPCs cap the block range of one query
    note(`Reading ${id === null ? 'every game’s' : `game #${id}’s`} events… ${Math.min(100, Math.round(100 * (b - from) / Math.max(1, to - from)))}%`)
    raw.push(...await p.getLogs({ address: info.hollowmere, topics: id === null ? [t0] : [t0, ethers.zeroPadValue(ethers.toBeHex(id), 32)], fromBlock: b, toBlock: Math.min(to, b + 4999) }))
  }
  const games = new Map<number, Ev[]>()
  for (const l of raw) { const e = (c.interface.parseLog(l) ?? OLD_SLATE.parseLog(l))!, g = Number(e.args.id); games.set(g, [...games.get(g) ?? [], { l, e }]) }
  return { p, c, games }
}

export async function verifyGame(info: ChainInfo & { deployedAt?: string }, id: number, note: (s: string) => void = () => {}): Promise<Report> {
  const { p, c, games } = await readEvents(info, id, note)
  return checkGame(info, p, c, id, games.get(id) ?? [], note)
}

/** Every game on the contract, each checked like ?verify= does. Roles are decrypted (KMS) only for ended games. */
export async function verifyAll(info: ChainInfo & { deployedAt?: string }, note: (s: string) => void = () => {}) {
  const { p, c, games } = await readEvents(info, null, note), out: Report[] = []
  for (const [id, ev] of [...games].sort((a, b) => a[0] - b[0])) {
    note(`Checking game #${id} (${out.length + 1} of ${games.size})…`)
    try { out.push(await checkGame(info, p, c, id, ev, () => {})) } catch (e) { out.push({ id, n: 0, hollowCount: 0, verdicts: [], winner: null, roles: null, checks: [{ ok: false, text: `Could not check: ${String((e as Error).message ?? e).slice(0, 120)}` }] }) }
  }
  return out
}

let kms: Awaited<ReturnType<typeof fheFor>> | null = null
async function checkGame(info: ChainInfo, p: ethers.JsonRpcProvider, c: ethers.Contract, id: number, ev: Ev[], note: (s: string) => void): Promise<Report> {
  const made = ev.find(x => x.e.name === 'GameCreated')
  if (!made) throw new Error(`No game #${id} on this contract.`)
  const n = (made.e.args.seats as string[]).length, hollowCount = Number(made.e.args.hollowCount)
  const verdicts: Verdict[] = ev.filter(x => x.e.name === 'SlateResolved' || x.e.name === 'NightResolved').map(({ l, e }) => ({
    kind: e.name === 'SlateResolved' ? 'day' : 'night', day: Number(e.args.day), seat: Number(e.name === 'SlateResolved' ? e.args.banished : e.args.victim),
    extra: e.name === 'NightResolved' && Boolean(e.args.held), tx: l.transactionHash,
  }))
  const over = ev.find(x => x.e.name === 'GameOver'), winner = over ? (['none', 'keepers', 'hollow'][Number(over.e.args.winner)] ?? null) : null
  const checks: Check[] = [{ ok: true, text: `Game #${id} was dealt on chain: ${n} seats, ${hollowCount} Hollow, every role encrypted.`, tx: made.l.transactionHash }]
  for (const v of verdicts) checks.push({ ok: true, tx: v.tx, text: v.kind === 'day'
    ? `Day ${v.day}: the encrypted slates were counted on chain; the KMS-signed result (checked by the contract) ${v.seat === NONE ? 'banished nobody' : `banished seat ${v.seat + 1}, role kept sealed`}.`
    : `Night ${v.day}: the encrypted blades were weighed on chain; the KMS-signed result ${v.seat === NONE ? (v.extra ? 'was a blade turned by a Ward or a shield' : 'killed nobody') : `killed seat ${v.seat + 1}`}.` })

  let roles: boolean[] | null = null
  if (!winner) checks.push({ ok: null, text: 'The contract has not ended this game (it is still running, or the castle’s bar won it off chain), so the roles stay sealed. Nobody, not even the host, can read them.' })
  else {
    note('Asking Zama’s KMS to decrypt the roles (public decryption, no wallet)…')
    const fhe = kms ??= await fheFor(info, p), hs: string[] = []
    for (let i = 0; i < n; i++) hs.push(await c.roleHandle(id, i))
    const r = await fhe.publicDecrypt(hs)
    roles = ethers.AbiCoder.defaultAbiCoder().decode(hs.map(() => 'bool'), r.abiEncodedClearValues).map(Boolean)
    checks.push(...checkRoles(roles, hollowCount, verdicts, winner))
  }
  return { id, n, hollowCount, verdicts, winner, roles, checks }
}

/** The published verdicts must agree with the roles the KMS decrypted at the end. Pure, so it is tested. */
export function checkRoles(roles: boolean[], hollowCount: number, verdicts: Verdict[], winner: string): Check[] {
  const out: Check[] = [], h = roles.filter(Boolean).length
  out.push({ ok: h === hollowCount || h === hollowCount + 1, text: `The KMS decrypted ${roles.length} roles: ${h} Hollow (${hollowCount} dealt${h === hollowCount + 1 ? ', plus one Keeper turned by the red letter' : ''}).` })
  // Replay the verdicts against the true roles: the game must go on after every one but the last, then end as declared.
  // shortcut: assumes no red-letter recruit (sealed games in the app never send one); a recruit would read as Hollow from the deal.
  const gone = new Set<number>(), left = () => { const a = roles.map((_, i) => i).filter(i => !gone.has(i)), t = a.filter(i => roles[i]).length; return { t, f: a.length - t } }
  const call = (t: number, f: number) => t === 0 ? 'keepers' : t >= f ? 'hollow' : null
  verdicts.forEach((v, k) => {
    if (v.seat !== NONE) gone.add(v.seat)
    const { t, f } = left(), now = call(t, f), last = k === verdicts.length - 1
    if (v.kind === 'day' && v.seat !== NONE) out.push({ ok: true, text: `Day ${v.day}: seat ${v.seat + 1}, banished with its role sealed, was ${roles[v.seat] ? 'HOLLOW' : 'a Keeper'}.` })
    if (!last && now) out.push({ ok: false, text: `After ${v.kind} ${v.day} the ${now === 'keepers' ? 'Keepers' : 'Hollow'} had already won, but the contract played on.` })
  })
  const { t, f } = left(), expect = call(t, f)
  out.push({ ok: expect === winner, text: `Left standing: ${f} Keeper${f === 1 ? '' : 's'}, ${t} Hollow, so the ${winner === 'keepers' ? 'Keepers' : 'Hollow'} win${expect === winner ? ', as the contract declared' : ' — but the counts say otherwise'}.` })
  return out
}

const scan = 'https://sepolia.etherscan.io', esc = (s: unknown) => String(s).replace(/</g, '&lt;')
const proofA = (tx?: string) => tx ? `<a class="vtx" href="${scan}/tx/${tx}" target="_blank" rel="noopener">proof ↗</a>` : ''
const mark = (ok: boolean | null) => `<i class="vmk ${ok === true ? 'ok' : ok === false ? 'no' : 'na'}">${ok === true ? '✓' : ok === false ? '✗' : '·'}</i>`
/** How far one contract's read has got, from its note: blocks 0–50%, games 50–100%. */
const frac = (s: string) => { const g = /\((\d+) of (\d+)\)/.exec(s), r = /(\d+)%/.exec(s)
  return g ? .5 + .5 * (Number(g[1]) - 1) / Number(g[2]) : r ? .02 + .48 * Number(r[1]) / 100 : /KMS/.test(s) ? .85 : .01 }
/** Loading: a flickering candle, the live note, percent, a ticking clock and a log of the steps already done, so it never looks stuck. */
const loading = (main: HTMLElement) => {
  main.insertAdjacentHTML('beforeend', `<div class="vload"><div class="vloadhd"><span class="vspin">${ico('candle', 32)}</span>
    <div><p class="vnote">Connecting to Sepolia…</p><small><b class="vpct">0%</b> · <em class="vtime">0s</em> · reading straight from the chain, nothing cached</small></div></div>
    <div class="vprog"><i></i></div><ul class="vlog"></ul></div>`)
  const t0 = Date.now(), tick = setInterval(() => { const e = main.querySelector('.vtime'); if (!e) return clearInterval(tick); e.textContent = `${Math.round((Date.now() - t0) / 1000)}s` }, 1000)
  let last = '', top = 0
  return (s: string, part = 0, parts = 1) => {
    const flat = (x: string) => x.replace(/\d+/g, '#')
    if (last && (flat(last) !== flat(s) || / of \d+/.test(last))) { const ul = main.querySelector('.vlog')
      ul?.insertAdjacentHTML('afterbegin', `<li>✓ ${last.replace(/…$/, '').replace(/^Checking/, 'Checked')}</li>`); while (ul && ul.children.length > 5) ul.lastElementChild!.remove() }
    last = s
    const pct = top = Math.max(top, Math.round(100 * (part + frac(s)) / parts)), n = main.querySelector('.vnote'), b = main.querySelector<HTMLElement>('.vprog i'), k = main.querySelector('.vpct')
    if (n) n.textContent = s; if (b) b.style.width = `${Math.max(3, pct)}%`; if (k) k.textContent = `${pct}%`
  }
}
const steps = `<div class="vsteps">
  <div><b>1</b><span><em>Read</em> the contract’s events from a public Sepolia RPC. No wallet, no game server.</span></div>
  <div><b>2</b><span><em>Verdicts</em>: each one was accepted only after the contract checked Zama KMS signatures on its decryption.</span></div>
  <div><b>3</b><span><em>Replay</em>: for ended games the KMS decrypts every role, and each banishment and the winner are checked against them.</span></div></div>`
const foot = (addr: string, cmd: string) => `<p class="sub vfoot">Contract <a href="${scan}/address/${addr}" target="_blank" rel="noopener">${addr}</a>${new URLSearchParams(location.search).get('c') ? ' (an earlier deploy)' : ' (source verified on Etherscan)'}. Same check from a terminal: <code>node --experimental-strip-types tools/verify.ts ${cmd}</code></p>`

type Note = (s: string, part?: number, parts?: number) => void
/** Each URL's check runs once per visit: going back to a page shows its result at once, and a page left mid-load keeps loading. */
const built = new Map<string, Promise<string>>(), tells = new Map<string, Note>()
async function page(kind: 'proof' | 'verify', head: string, fail: string, make: (note: Note) => Promise<string>) {
  const key = location.search, main = shell(kind, head)
  tells.set(key, loading(main))
  let p = built.get(key)
  if (!p) { p = make((s, i, n) => tells.get(key)?.(s, i, n)); built.set(key, p); p.catch(() => built.delete(key)) }
  const put = (html: string) => { if (main.isConnected) main.querySelector('.vload')!.outerHTML = html }
  try { put(await p) } catch (e) { put(`<p class="vres no">${fail}: ${esc(String((e as Error).message ?? e).slice(0, 200))}</p>`) }
  main.querySelector('.vmore')?.addEventListener('click', e => { main.querySelector('.vgames')!.classList.add('all'); (e.target as HTMLElement).remove() })
}

/** ?verify=<id>: one game, line by line. */
export function showVerify(id: number) {
  return page('verify', `<a class="vback" href="/?proof">← EVERY GAME</a><p class="kicker">— THE PUBLIC RECORD</p><h1>Game #${id}</h1>`, 'Could not verify', async note => {
    const info = await chainInfo(new URLSearchParams(location.search).get('c'))
    const r = await verifyGame(info, id, note)
    const bad = r.checks.some(k => k.ok === false), seats = Array.from({ length: r.n }, (_, i) => r.roles ? (r.roles[i] ? 'h' : 'k') : 's')
    const gone = new Map(r.verdicts.filter(v => v.seat !== NONE).map(v => [v.seat, v.kind]))
    return `
      <p class="vres ${bad ? 'no' : r.roles ? 'ok' : 'na'}">${bad ? '✗ A CHECK FAILED' : r.roles ? '✓ EVERY CHECK PASSED' : '✓ VERDICTS PROVEN · ROLES STILL SEALED'}</p>
      <div class="vstats"><div><b>${r.n}</b><span>SEATS</span></div><div><b>${r.hollowCount}</b><span>HOLLOW DEALT</span></div><div><b>${r.verdicts.length}</b><span>VERDICTS PROVEN</span></div>
        <div class="${r.winner === 'hollow' ? 'red' : r.winner ? 'gold' : ''}"><b>${r.winner ? r.winner.toUpperCase() : '—'}</b><span>${r.winner ? 'WON ON CHAIN' : 'NOT ENDED ON CHAIN'}</span></div></div>
      <h2 class="vh">THE TABLE</h2>
      <div class="vseats">${seats.map((k, i) => `<span class="${k}${gone.has(i) ? ' gone' : ''}"><b>${i + 1}</b>${k === 'h' ? 'HOLLOW' : k === 'k' ? 'KEEPER' : 'SEALED'}${gone.has(i) ? `<small>${gone.get(i) === 'day' ? 'banished' : 'killed'}</small>` : ''}</span>`).join('')}</div>
      <h2 class="vh">EVERY CHECK</h2>
      <ol class="vline">${r.checks.map(k => `<li class="${k.ok === true ? 'ok' : k.ok === false ? 'no' : 'na'}">${mark(k.ok)}<span>${k.text}</span>${proofA(k.tx)}</li>`).join('')}</ol>
      <h2 class="vh">HOW IT IS CHECKED</h2>${steps}${foot(info.hollowmere, String(id))}`
  })
}

/** ?proof: every game on the contract at once. */
export function showProof() {
  return page('proof', `<p class="kicker">— THE PUBLIC RECORD</p><h1>Every game, proven.</h1>
    <p class="sub">Every game this contract has dealt, re-checked in your browser when this page opens.</p>${steps}`, 'Could not read the games', async note => {
    const info = await chainInfo(null), all: (Report & { c: string })[] = []
    const cs = contracts(info)
    for (const [i, x] of cs.entries()) all.push(...(await verifyAll(x, s => note(`${cs.length > 1 ? `Contract ${i + 1} of ${cs.length}: ` : ''}${s}`, i, cs.length))).map(r => ({ ...r, c: x.hollowmere })).reverse()) // newest contract, newest game first
    const ended = all.filter(r => r.roles), verdicts = all.reduce((a, r) => a + r.verdicts.length, 0), bad = all.filter(r => r.checks.some(k => k.ok === false))
    const card = (r: Report & { c: string }) => { const fail = r.checks.some(k => k.ok === false), old = r.c !== info.hollowmere
      return `<a class="vgame ${fail ? 'no' : r.roles ? 'ok' : 'na'}${r.verdicts.length ? '' : ' empty'}" href="/?verify=${r.id}${old ? `&c=${r.c}` : ''}">
        <header><b>#${r.id}</b>${mark(fail ? false : r.roles ? true : null)}</header>
        <p>${r.n} seats · ${r.hollowCount} Hollow${old ? ' · <em>earlier contract</em>' : ''}</p>
        <div class="vpips">${r.verdicts.map(v => `<i class="${v.kind}${v.seat === NONE ? ' none' : ''}" title="${v.kind === 'day' ? 'Day' : 'Night'} ${v.day}"></i>`).join('') || '<small>no verdicts yet</small>'}</div>
        <footer class="${r.winner === 'hollow' ? 'red' : r.winner ? 'gold' : ''}">${fail ? 'A CHECK FAILED' : r.winner ? `${r.winner.toUpperCase()} WON` : 'SEALED'}</footer></a>` }
    return `
      <div class="vstats"><div><b>${all.length}</b><span>GAMES</span></div><div><b>${verdicts}</b><span>VERDICTS PROVEN</span></div>
        <div><b>${ended.length}</b><span>ENDED AND REPLAYED</span></div><div class="${bad.length ? 'red' : 'ok'}"><b>${bad.length}</b><span>MISMATCH${bad.length === 1 ? '' : 'ES'}</span></div></div>
      <p class="sub">${ico('seal', 12)} <b>SEALED</b> means the contract has not ended that game (still running, or the castle’s task bar won it off chain), so its roles stay encrypted. Squares: <i class="vkey day"></i> day verdict, <i class="vkey night"></i> night verdict, hollow when nobody fell.</p>
      <div class="vgames">${all.map(card).join('')}</div>
      ${all.some(r => !r.verdicts.length) ? `<button class="vghost vmore">SHOW ${all.filter(r => !r.verdicts.length).length} GAMES LEFT BEFORE A VERDICT</button>` : ''}${foot(info.hollowmere, 'all')}`
  })
}
