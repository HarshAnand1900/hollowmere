// Room-code relay for multiplayer: no game logic, no storage. It only passes messages between the browsers in one room.
// Down: Server-Sent Events (GET /mp/CODE?id=CLIENT). Up: POST /mp/CODE with a JSON message. The host's browser runs the game.
// Runs inside the Vite dev/preview server (vite.config.ts), or alone: `node server/relay.ts` (PORT, default 8787).
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

const MAX_BODY = 512 * 1024, MAX_ROOM = 16, MAX_ROOMS = 500
const rooms = new Map<string, Map<string, ServerResponse>>()

export function relay(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const m = /^\/mp\/([A-Z]{4})(?:\?id=([a-z0-9]{6,16}))?$/.exec(req.url ?? '')
  if (!m) return next()
  const [, code, id] = m
  const fail = (n: number) => { res.statusCode = n; res.end() }

  if (req.method === 'GET') {
    if (!id) return fail(400)
    let room = rooms.get(code)
    if (!room) { if (rooms.size >= MAX_ROOMS) return fail(503); rooms.set(code, room = new Map()) }
    if (room.size >= MAX_ROOM && !room.has(id)) return fail(409)
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' })
    res.write(': open\n\n')
    room.get(id)?.end()
    room.set(id, res)
    const ping = setInterval(() => res.write(': ping\n\n'), 20_000) // keeps proxies from closing a quiet stream
    req.on('close', () => {
      clearInterval(ping)
      if (room.get(id) !== res) return
      room.delete(id)
      if (!room.size) rooms.delete(code)
      else send(room, JSON.stringify({ t: 'gone', from: id }))
    })
    return
  }

  if (req.method === 'POST') {
    let raw = '', big = false
    req.on('data', c => { raw += c; if (raw.length > MAX_BODY) { big = true; req.destroy() } })
    req.on('end', () => {
      if (big) return
      let msg: { from?: unknown; to?: unknown }
      try { msg = JSON.parse(raw) } catch { return fail(400) }
      const room = rooms.get(code)
      if (!room || typeof msg.from !== 'string' || !room.has(msg.from)) return fail(404) // only a connected member may speak
      send(room, raw, typeof msg.to === 'string' ? msg.to : undefined, msg.from)
      fail(204)
    })
    return
  }
  fail(405)
}

function send(room: Map<string, ServerResponse>, data: string, to?: string, from?: string) {
  const line = `data: ${data.replace(/\n/g, ' ')}\n\n`
  for (const [cid, r] of room) if (cid !== from && (!to || cid === to)) r.write(line)
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const port = Number(process.env.PORT ?? 8787)
  createServer((req, res) => relay(req, res, () => { res.statusCode = 404; res.end() })).listen(port, () => console.log(`relay on :${port}`))
}
