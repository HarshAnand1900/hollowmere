// Multiplayer transport: one room code, messages relayed to everyone else in it (server/relay.ts). No game logic here.
export type Msg = { t: string; from?: string; to?: string; [k: string]: unknown }
export type Net = ReturnType<typeof joinRoom>

export const newCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('')

export function joinRoom(code: string, onMsg: (m: Msg) => void) {
  const id = (Math.random().toString(36).slice(2) + '00000000').slice(0, 10)
  const es = new EventSource(`/mp/${code}?id=${id}`)
  const ready = new Promise<void>(r => { es.onopen = () => r() })
  es.onmessage = e => { try { onMsg(JSON.parse(e.data)) } catch { /* not ours */ } }
  return {
    id, code, ready,
    send(m: Msg) { void fetch(`/mp/${code}`, { method: 'POST', body: JSON.stringify({ ...m, from: id }) }).catch(() => {}) },
    close() { es.close() },
  }
}
