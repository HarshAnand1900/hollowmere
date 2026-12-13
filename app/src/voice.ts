// Asks the dev server's /api/voice to say a guest's line the way a real player would. null means "use the written line"
// (no key set, free-tier limit hit, slow, or offline): the game never waits on it.
export interface VoiceReq {
  name: string
  hollow: boolean
  diary: string[] // the guest's whole game so far, from the engine
  table: string[] // what has been said at today's table before this line
  line: string // what the engine decided this guest says
  must: string // a name the line has to keep
  context?: string
}

const cache = new Map<string, Promise<string | null>>()

export function voice(r: VoiceReq): Promise<string | null> {
  const k = r.name + r.line
  if (!cache.has(k)) cache.set(k, fetch('/api/voice', {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(9000), body: JSON.stringify(r),
  }).then(async res => res.status === 200 ? (await res.json()).line as string : null).catch(() => null))
  return cache.get(k)!
}
