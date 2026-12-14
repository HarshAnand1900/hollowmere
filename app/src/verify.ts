/** ?verify=<gameId>: anyone checks a finished sealed game straight from Sepolia. No wallet, no game server:
 *  a public RPC for the contract's events, and Zama's KMS (public decryption) for the roles once the game is over. */
import { ethers } from 'ethers'
import ABI from './chain/Hollowmere.abi.json' with { type: 'json' }
import { fheFor, NONE, type ChainInfo } from './chain/client.ts'

export type Check = { ok: boolean | null; text: string; tx?: string } // ok null: not checkable (yet)
export type Verdict = { kind: 'day' | 'night'; day: number; seat: number; extra: boolean; tx: string } // extra: vigilHeld (nights)
export type Report = { id: number; n: number; hollowCount: number; verdicts: Verdict[]; winner: string | null; roles: boolean[] | null; checks: Check[] }

/** A block from before a time, so event queries cover only the contract's life. Sepolia makes a block every 12 s
 *  (slots can be missed, never added), so stepping back by the elapsed slots, plus a margin, always lands earlier. */
async function blockAt(p: ethers.Provider, t: number) {
  const top = (await p.getBlock('latest'))!
  return Math.max(0, top.number - Math.ceil((top.timestamp - t) / 12) - 300)
}

export async function verifyGame(info: ChainInfo & { deployedAt?: string }, id: number, note: (s: string) => void = () => {}): Promise<Report> {
  const p = new ethers.JsonRpcProvider(info.rpc, info.chainId, { staticNetwork: true })
  const c = new ethers.Contract(info.hollowmere, ABI, p)
  note('Finding the contract’s blocks…')
  const from = info.deployedAt ? await blockAt(p, Math.floor(Date.parse(info.deployedAt) / 1000) - 60) : 0, to = await p.getBlockNumber()
  const names = ['GameCreated', 'SlateResolved', 'NightResolved', 'GameOver'], t0 = names.map(n => c.interface.getEvent(n)!.topicHash)
  const raw: ethers.Log[] = []
  for (let b = from; b <= to; b += 5000) { // public RPCs cap the block range of one query
    note(`Reading game #${id}’s events… ${Math.min(100, Math.round(100 * (b - from) / Math.max(1, to - from)))}%`)
    raw.push(...await p.getLogs({ address: info.hollowmere, topics: [t0, ethers.zeroPadValue(ethers.toBeHex(id), 32)], fromBlock: b, toBlock: Math.min(to, b + 4999) }))
  }
  const ev = raw.map(l => ({ l, e: c.interface.parseLog(l)! }))
  const made = ev.find(x => x.e.name === 'GameCreated')
  if (!made) throw new Error(`No game #${id} on this contract.`)
  const n = (made.e.args.seats as string[]).length, hollowCount = Number(made.e.args.hollowCount)
  const verdicts: Verdict[] = ev.filter(x => x.e.name === 'SlateResolved' || x.e.name === 'NightResolved').map(({ l, e }) => ({
    kind: e.name === 'SlateResolved' ? 'day' : 'night', day: Number(e.args.day), seat: Number(e.name === 'SlateResolved' ? e.args.banished : e.args.victim),
    extra: e.name === 'NightResolved' && Boolean(e.args.vigilHeld), tx: l.transactionHash,
  }))
  const over = ev.find(x => x.e.name === 'GameOver'), winner = over ? (['none', 'keepers', 'hollow'][Number(over.e.args.winner)] ?? null) : null
  const checks: Check[] = [{ ok: true, text: `Game #${id} was dealt on chain: ${n} seats, ${hollowCount} Hollow, every role encrypted.`, tx: made.l.transactionHash }]
  for (const v of verdicts) checks.push({ ok: true, tx: v.tx, text: v.kind === 'day'
    ? `Day ${v.day}: the encrypted slates were counted on chain; the KMS-signed result (checked by the contract) ${v.seat === NONE ? 'banished nobody' : `banished seat ${v.seat + 1}, role kept sealed`}.`
    : `Night ${v.day}: the encrypted blades and vigils were weighed on chain; the KMS-signed result ${v.seat === NONE ? (v.extra ? 'was a blade turned by a vigil' : 'killed nobody') : `killed seat ${v.seat + 1}`}.` })

  let roles: boolean[] | null = null
  if (!winner) checks.push({ ok: null, text: 'The contract has not ended this game (it is still running, or the castle’s bar won it off chain), so the roles stay sealed. Nobody, not even the host, can read them.' })
  else {
    note('Asking Zama’s KMS to decrypt the roles (public decryption, no wallet)…')
    const fhe = await fheFor(info, p), hs: string[] = []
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
  const scan = 'https://eth-sepolia.blockscout.com', link = (tx?: string) => tx ? ` <a href="${scan}/tx/${tx}" target="_blank" rel="noopener">proof ↗</a>` : ''
  const head = `<h1>VERIFY GAME #${id}</h1><p class="sub">Read straight from Sepolia: a public RPC for the contract’s events, Zama’s KMS for the roles. No wallet, no game server.</p>`
  el.innerHTML = `<div class="vbox">${head}<p class="vnote">Starting…</p></div>`
  try {
    const info = await (await fetch('/chain.json', { cache: 'no-store' })).json() as ChainInfo & { deployedAt?: string }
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
