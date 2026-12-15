/** The room relay: one address can't hold every room open, and an id can only be used with its own key. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { relay } from '../server/relay.ts'

test('relay: 16 open streams per address, freed when one closes; an id needs its key', async () => {
  const srv = createServer((req, res) => relay(req, res, () => { res.statusCode = 404; res.end() }))
  await new Promise<void>(r => srv.listen(0, r))
  const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`
  const codes = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const open = (code: string, id: string, k = 'a'.repeat(24)) => { const c = new AbortController(); return fetch(`${base}/mp/${code}?id=${id}&k=${k}`, { signal: c.signal }).then(r => ({ r, c })) }
  const streams = []
  for (let i = 0; i < 16; i++) { const s = await open(`AAA${codes[i]}`, `user0${i}x`); assert.equal(s.r.status, 200); streams.push(s) }
  assert.equal((await open('BBBB', 'user99x')).r.status, 429, 'the 17th stream from one address is refused')
  assert.equal((await open('AAAA', 'user00x', 'b'.repeat(24))).r.status, 403, 'someone else’s id without its key')
  streams.pop()!.c.abort()
  await new Promise(r => setTimeout(r, 200)) // the server sees the close
  const again = await open('CCCC', 'user77x'); assert.equal(again.r.status, 200, 'a closed stream frees its place')
  for (const s of [...streams, again]) s.c.abort()
  srv.closeAllConnections(); srv.close()
})

test('relay: a friend’s action addressed to the host reaches only the host', async () => {
  const srv = createServer((req, res) => relay(req, res, () => { res.statusCode = 404; res.end() }))
  await new Promise<void>(r => srv.listen(0, r))
  const base = `http://127.0.0.1:${(srv.address() as { port: number }).port}`, k = 'c'.repeat(24)
  const join = async (id: string) => { const c = new AbortController(), r = await fetch(`${base}/mp/ROOM?id=${id}&k=${k}`, { signal: c.signal }); let got = ''; const rd = r.body!.getReader(); void (async () => { try { for (;;) { const { value, done } = await rd.read(); if (done) break; got += new TextDecoder().decode(value) } } catch { /* closed */ } })(); return { c, got: () => got } }
  const host = await join('hostaa1'), spy = await join('spyaaa1'); await join('frnd001')
  const r = await fetch(`${base}/mp/ROOM`, { method: 'POST', body: JSON.stringify({ t: 'act', to: 'hostaa1', op: 'stab', args: [3], from: 'frnd001', k }) })
  assert.equal(r.status, 204)
  await new Promise(r => setTimeout(r, 200))
  assert.match(host.got(), /"op":"stab"/, 'the host gets the action')
  assert.doesNotMatch(spy.got(), /stab/, 'another friend never sees it')
  srv.closeAllConnections(); srv.close()
})
