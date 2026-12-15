// Multiplayer transport: one room code, messages relayed to everyone else in it (server/relay.ts). No game logic here.
export type Msg = { t: string; from?: string; to?: string; [k: string]: unknown }
export type Net = ReturnType<typeof joinRoom>

export const newCode = () => Array.from({ length: 4 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ'[Math.floor(Math.random() * 24)]).join('')

export function joinRoom(code: string, onMsg: (m: Msg) => void, onOpen?: () => void) {
  const id = (Math.random().toString(36).slice(2) + '00000000').slice(0, 10)
  const k = [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('') // proves this id is ours (server/relay.ts)
  const es = new EventSource(`/mp/${code}?id=${id}&k=${k}`)
  const ready = new Promise<void>(r => { es.onopen = () => { r(); onOpen?.() } }) // every (re)connection: the stream reopens after a dropped line
  es.onmessage = e => { try { onMsg(JSON.parse(e.data)) } catch { /* not ours */ } }
  return {
    id, code, ready,
    send(m: Msg) { return fetch(`/mp/${code}`, { method: 'POST', body: JSON.stringify({ ...m, from: id, k }) }).catch(() => {}) },
    close() { es.close() },
  }
}
