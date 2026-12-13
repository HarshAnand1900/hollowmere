// Push-to-talk voice between friends at the Round Table: browser-to-browser audio (WebRTC), set up through the room relay.
// shortcut: STUN only, no TURN server: two players both behind strict NATs won't hear each other; add a TURN server for that.
import type { Msg, Net } from './net.ts'

const ICE = [{ urls: 'stun:stun.l.google.com:19302' }]
let net: Net | null = null, mic: MediaStream | null = null
const pcs = new Map<string, RTCPeerConnection>(), early = new Map<string, RTCIceCandidateInit[]>(), ears = new Map<string, HTMLAudioElement>()

/** Ask for the microphone (muted until you hold the key) and say hello to everyone in the room. */
export async function talkOpen(n: Net) {
  net = n
  mic ??= await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
  talk(false)
  n.send({ t: 'rtc-hi' })
}
export const talkReady = () => !!mic
export function talk(on: boolean) { mic?.getAudioTracks().forEach(t => { t.enabled = on }) }
export function talkClose() {
  for (const pc of pcs.values()) pc.close()
  pcs.clear(); early.clear(); ears.forEach(a => { a.srcObject = null }); ears.clear()
  mic?.getTracks().forEach(t => t.stop()); mic = null; net = null
}

function peer(id: string) {
  let pc = pcs.get(id)
  if (pc) return pc
  pcs.set(id, pc = new RTCPeerConnection({ iceServers: ICE }))
  mic?.getTracks().forEach(t => pc!.addTrack(t, mic!))
  pc.onicecandidate = e => { if (e.candidate) net?.send({ t: 'rtc-ice', to: id, c: e.candidate.toJSON() }) }
  pc.ontrack = e => { const a = ears.get(id) ?? new Audio(); a.srcObject = e.streams[0]; a.autoplay = true; ears.set(id, a); void a.play().catch(() => {}) }
  return pc
}
async function remote(id: string, pc: RTCPeerConnection, d: RTCSessionDescriptionInit) {
  await pc.setRemoteDescription(d)
  for (const c of early.get(id) ?? []) await pc.addIceCandidate(c).catch(() => {})
  early.delete(id)
}

/** Relay messages for voice. Of each pair, the lower id makes the offer, so exactly one side does. */
export async function talkMsg(m: Msg) {
  if (!net || !mic) return
  const from = String(m.from)
  try {
    if (m.t === 'rtc-hi') {
      if (!m.to) net.send({ t: 'rtc-hi', to: from }) // a newcomer: answer so they know we're here too
      if (net.id < from && !pcs.get(from)?.remoteDescription) {
        const pc = peer(from)
        await pc.setLocalDescription(await pc.createOffer())
        net.send({ t: 'rtc-sdp', to: from, d: pc.localDescription!.toJSON() })
      }
    } else if (m.t === 'rtc-sdp' && m.d && typeof m.d === 'object') {
      const d = m.d as RTCSessionDescriptionInit
      if (d.type === 'offer') {
        pcs.get(from)?.close(); pcs.delete(from)
        const pc = peer(from)
        await remote(from, pc, d)
        await pc.setLocalDescription(await pc.createAnswer())
        net.send({ t: 'rtc-sdp', to: from, d: pc.localDescription!.toJSON() })
      } else if (d.type === 'answer') { const pc = pcs.get(from); if (pc) await remote(from, pc, d) }
    } else if (m.t === 'rtc-ice' && m.c && typeof m.c === 'object') {
      const pc = pcs.get(from), c = m.c as RTCIceCandidateInit
      if (pc?.remoteDescription) await pc.addIceCandidate(c).catch(() => {})
      else early.set(from, [...(early.get(from) ?? []), c])
    }
  } catch (e) { console.warn('[talk]', (e as Error).message) }
}
