/** ?verify=<gameId>: anyone checks a finished sealed game straight from Sepolia. No wallet, no game server:
 *  a public RPC for the contract's events, and Zama's KMS (public decryption) for the roles once the game is over. */
import { ethers } from 'ethers'
import ABI from './chain/Hollowmere.abi.json' with { type: 'json' }
import { fheFor, NONE, type ChainInfo } from './chain/client.ts'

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

/** The page: a full-screen panel over the castle, filled in as the checks come back. */
export async function showVerify(id: number) {
  const el = document.createElement('div'); el.className = 'verify'; document.body.appendChild(el)
  const scan = 'https://sepolia.etherscan.io', link = (tx?: string) => tx ? ` <a href="${scan}/tx/${tx}" target="_blank" rel="noopener">proof ↗</a>` : ''
  const head = `<h1>VERIFY GAME #${id}</h1><p class="sub">Read straight from Sepolia: a public RPC for the contract’s events, Zama’s KMS for the roles. No wallet, no game server.</p>`
  el.innerHTML = `<div class="vbox">${head}<p class="vnote">Starting…</p></div>`
  try {
    const info = await chainInfo(new URLSearchParams(location.search).get('c'))
    const r = await verifyGame(info, id, s => { const n = el.querySelector('.vnote'); if (n) n.textContent = s })
    const bad = r.checks.some(k => k.ok === false)
    el.innerHTML = `<div class="vbox">${head}
      <p class="vres ${bad ? 'no' : 'ok'}">${bad ? '✗ A CHECK FAILED' : r.roles ? '✓ EVERY CHECK PASSED' : '✓ VERDICTS CHECKED · ROLES STILL SEALED'}</p>
      <ul class="vlist">${r.checks.map(k => `<li class="${k.ok === true ? 'ok' : k.ok === false ? 'no' : 'na'}"><b>${k.ok === true ? '✓' : k.ok === false ? '✗' : '·'}</b> ${k.text}${link(k.tx)}</li>`).join('')}</ul>
      ${r.roles ? `<div class="vroles">${r.roles.map((h, i) => `<span class="${h ? 'h' : ''}">Seat ${i + 1}: ${h ? 'HOLLOW' : 'Keeper'}</span>`).join('')}</div>` : ''}
      <p class="sub">Contract: <a href="${scan}/address/${info.hollowmere}" target="_blank" rel="noopener">${info.hollowmere}</a> (source verified). Each proof is the transaction that handed the KMS-signed decryption to the contract, which checks the signatures before it accepts a verdict.</p>
      <p class="sub">Same check from a terminal: <code>node --experimental-strip-types tools/verify.ts ${id}</code></p>
      <a class="btn" href="/">PLAY HOLLOWMERE</a></div>`
  } catch (e) {
    el.innerHTML = `<div class="vbox">${head}<p class="vres no">Could not verify: ${String((e as Error).message ?? e).slice(0, 200).replace(/</g, '&lt;')}</p><a class="btn" href="/">PLAY HOLLOWMERE</a></div>`
  }
}

/** ?proof: every game on the contract at once. */
export async function showProof() {
  const el = document.createElement('div'); el.className = 'verify'; document.body.appendChild(el)
  const scan = 'https://sepolia.etherscan.io'
  const head = `<h1>EVERY GAME, PROVEN</h1><p class="sub">Every game this contract has dealt, read straight from Sepolia (public RPC) and Zama’s KMS (public decryption). No wallet, no game server.</p>`
  el.innerHTML = `<div class="vbox">${head}<p class="vnote">Starting…</p></div>`
  try {
    const info = await chainInfo(null), all: (Report & { c: string })[] = []
    for (const x of contracts(info)) all.push(...(await verifyAll(x, s => { const n = el.querySelector('.vnote'); if (n) n.textContent = s })).map(r => ({ ...r, c: x.hollowmere })))
    const ended = all.filter(r => r.roles), verdicts = all.reduce((a, r) => a + r.verdicts.length, 0), bad = all.filter(r => r.checks.some(k => k.ok === false))
    el.innerHTML = `<div class="vbox">${head}
      <p class="vres ${bad.length ? 'no' : 'ok'}">${all.length} GAMES · ${verdicts} VERDICTS PROVEN · ${ended.length} ENDED AND REPLAYED · ${bad.length} MISMATCH${bad.length === 1 ? '' : 'ES'}</p>
      <p class="sub">A verdict is only published after the contract checks the KMS signatures on its decryption, so each one is proven by construction. For every ended game, the KMS decrypts the roles and the page replays each banishment and the winner against them.</p>
      <ul class="vlist">${all.map(r => { const fail = r.checks.some(k => k.ok === false)
        return `<li class="${fail ? 'no' : r.roles ? 'ok' : 'na'}"><b>${fail ? '✗' : r.roles ? '✓' : '·'}</b> <a href="/?verify=${r.id}${r.c === info.hollowmere ? '' : `&c=${r.c}`}">Game #${r.id}</a>${r.c === info.hollowmere ? '' : ' (earlier contract)'}: ${r.n} seats, ${r.hollowCount} Hollow, ${r.verdicts.length} verdict${r.verdicts.length === 1 ? '' : 's'}${r.winner ? `, the ${r.winner === 'keepers' ? 'Keepers' : 'Hollow'} won${fail ? ': a check failed' : ', every check passed'}` : ', still running or won off chain (roles stay sealed)'}</li>` }).join('')}</ul>
      <p class="sub">Contract: <a href="${scan}/address/${info.hollowmere}" target="_blank" rel="noopener">${info.hollowmere}</a> (source verified). Same check from a terminal: <code>node --experimental-strip-types tools/verify.ts all</code></p>
      <a class="btn" href="/">PLAY HOLLOWMERE</a></div>`
  } catch (e) {
    el.innerHTML = `<div class="vbox">${head}<p class="vres no">Could not read the games: ${String((e as Error).message ?? e).slice(0, 200).replace(/</g, '&lt;')}</p><a class="btn" href="/">PLAY HOLLOWMERE</a></div>`
  }
}
