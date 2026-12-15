/** Integration: whole sealed games, end to end. The real engine plays; your seat acts from its own wallet here; the
 *  real bot runner (the dev server's /api/sealed) plays the bots from theirs; the Hollowmere contract decides every
 *  banishment and every death. After each phase the chain and the castle must agree on who is alive, and at the end
 *  the publicly decrypted roles must match. Needs `npm run chain` and `npm run dev` (port 5179), or it skips. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game } from '../src/engine.ts'
import { openSealed, sealedDay, sealedNight, sealedChronicle, sealedSearch, type Sealed } from '../src/chain/table.ts'

const BASE = process.env.HOLLOWMERE_URL ?? 'http://localhost:5179'
const realFetch = globalThis.fetch
globalThis.fetch = ((u: string | URL | Request, i?: RequestInit) => realFetch(typeof u === 'string' && u.startsWith('/') ? BASE + u : u, i)) as typeof fetch
const up = await realFetch(BASE + '/chain.json').then(r => r.ok, () => false)
  && await realFetch(BASE + '/api/sealed/ping', { method: 'POST' }).then(r => r.status !== 503, () => false)

async function aliveOnChain(t: Sealed) {
  const st = await t.seat.state()
  return [...Array(t.n)].map((_, e) => ((st.alive >> t.toChain(e)) & 1) === 1)
}

async function playSealed(seed: number) {
  const t = await openSealed(9, 2, 2, () => {})
  const g = new Game(seed, { chapter: 2, seats: 9 })
  g.sealed = true
  g.start(undefined, t.dealt)
  g.beginDay()
  let steps = 0, phases = 0, relics = 0
  while (g.phase !== 'end') {
    assert.ok(++steps < 400, 'game never ended')
    if (g.phase === 'explore') {
      if (g.you.alive) { const k = await sealedSearch(t, 3); assert.ok(k >= 0 && k <= 4); if (k && g.relic(k)) relics++; if (g.you.traitor) assert.equal(k, 0, 'a Hollow finds nothing') }
      g.toTable()
    }
    else if (g.phase === 'table') {
      if (!g.you.alive) g.haunt(g.alive[0].id)
      const target = g.you.alive ? g.alive.find(p => p.id !== g.seat)!.id : null
      const moves = g.dayMoves(g.ballots(target)), mine = g.you.alive ? moves[g.seat] : null
      delete moves[g.seat]
      const r = await sealedDay(t, mine, moves)
      g.chainVerdict = r.banished
      g.vote(target)
      phases++
      // a guest struck by day (dagger or poison) falls in the castle at once; the contract makes it official tonight
      assert.deepEqual(g.players.map(p => p.alive || ((p.out?.how === 'stabbed' || p.out?.how === 'poisoned') && p.out.day === g.day)), await aliveOnChain(t), `after slate ${g.day}: ${g.players.filter(p => p.out).map(p => `${p.id} ${p.out!.how} d${p.out!.day}`).join(', ')}`)
      assert.equal(r.over, g.phase === 'end' ? g.winner : 'none')
    } else if (g.phase === 'night') {
      const victim = g.needsYourKill() ? g.alive.find(p => !p.traitor)!.id : undefined
      const moves = g.nightMoves(victim), mine = g.you.alive ? moves[g.seat] : null
      delete moves[g.seat]
      const r = await sealedNight(t, mine, moves)
      g.chainNight = r
      g.night(victim)
      phases++
      assert.deepEqual(g.players.map(p => p.alive), await aliveOnChain(t), `after night ${g.day}`)
      assert.equal(r.over, g.phase === 'end' ? g.winner : 'none')
    } else if (g.phase === 'mission') g.mission(0, false)
    else g.autoStep()
  }
  const truth = await sealedChronicle(t)
  assert.deepEqual(truth, g.players.map(p => p.traitor), 'the chain’s public roles match the castle')
  return { winner: g.winner, phases, relics }
}

test('sealed: the runner never tells your tab which bots are Hollow\'s partners', { skip: !up && 'needs npm run chain + npm run dev', timeout: 120_000 }, async () => {
  const r = await realFetch(BASE + '/api/sealed/new', { method: 'POST', body: JSON.stringify({ human: '0x' + '11'.repeat(20), n: 7, hollow: 2, need: 2 }) })
  const j = await r.json()
  assert.equal(r.status, 200)
  assert.equal('botMates' in j, false)
})

test('sealed: whole games, chain and castle agree after every phase', { skip: !up && 'needs npm run chain + npm run dev', timeout: 1_800_000 }, async () => {
  const out = []
  for (const seed of [11, 12]) out.push(await playSealed(seed))
  console.log('    sealed games:', JSON.stringify(out))
  assert.ok(out.every(o => o.winner === 'keepers' || o.winner === 'hollow'))
})
