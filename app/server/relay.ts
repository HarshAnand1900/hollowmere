// Room-code relay for multiplayer: no game logic, no storage. It only passes messages between the browsers in one room.
// Down: Server-Sent Events (GET /mp/CODE?id=CLIENT). Up: POST /mp/CODE with a JSON message. The host's browser runs the game.
// Runs inside the Vite dev/preview server (vite.config.ts), or alone: `node server/relay.ts` (PORT, default 8787).
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

const MAX_BODY = 512 * 1024, MAX_ROOM = 16, MAX_ROOMS = 500
const rooms = new Map<string, Map<string, ServerResponse>>()
// break-test: ids are announced to the room, so each connection also proves a secret key: without it, a stranger with the code
// could reconnect as a friend (and receive their private copy) or post messages in their name
const keys = new Map<string, string>() // code:id -> key
// one visitor could hold all MAX_ROOMS open and nobody else could host: open streams are counted per address
const MAX_PER_IP = 16, perIp = new Map<string, number>()

export function relay(req: IncomingMessage, res: ServerResponse, next: () => void) {
  const m = /^\/mp\/([A-Z]{4})(?:\?id=([a-z0-9]{6,16})&k=([a-z0-9]{16,40}))?$/.exec(req.url ?? '')
  if (!m) return next()
  const [, code, id, k] = m
  const fail = (n: number) => { res.statusCode = n; res.end() }

  if (req.method === 'GET') {
    if (!id) return fail(400)
    let room = rooms.get(code)
    if (!room) { if (rooms.size >= MAX_ROOMS) return fail(503); rooms.set(code, room = new Map()) }
    if (room.size >= MAX_ROOM && !room.has(id)) return fail(409)
    const kk = `${code}:${id}`
    if (keys.has(kk) && keys.get(kk) !== k) return fail(403) // that id belongs to someone else
    const ip = String(req.headers['x-forwarded-for'] ?? '').split(',').pop()!.trim() || req.socket.remoteAddress || '?' // the proxy's own entry is the last one
    if ((perIp.get(ip) ?? 0) >= MAX_PER_IP) return fail(429)
    perIp.set(ip, (perIp.get(ip) ?? 0) + 1)
    keys.set(kk, k)
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive', 'x-accel-buffering': 'no' })
    res.write(': open\n\n')
    room.get(id)?.end()
    room.set(id, res)
    const ping = setInterval(() => res.write(': ping\n\n'), 20_000) // keeps proxies from closing a quiet stream
    req.on('close', () => {
      clearInterval(ping)
      const left = (perIp.get(ip) ?? 1) - 1; if (left > 0) perIp.set(ip, left); else perIp.delete(ip)
      if (room.get(id) !== res) return
      room.delete(id); keys.delete(kk)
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
      let msg: { from?: unknown; to?: unknown; k?: unknown }
      try { msg = JSON.parse(raw) } catch { return fail(400) }
      const room = rooms.get(code)
      if (!room || typeof msg.from !== 'string' || !room.has(msg.from)) return fail(404) // only a connected member may speak
      if (keys.get(`${code}:${msg.from}`) !== msg.k) return fail(403) // ...and only as themselves
      delete msg.k
      send(room, JSON.stringify(msg), typeof msg.to === 'string' ? msg.to : undefined, msg.from)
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
