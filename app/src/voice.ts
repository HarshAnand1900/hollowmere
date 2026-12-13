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

import { CAST } from './engine.ts'

const cache = new Map<string, Promise<string | null>>()
/** A saved or reworded line may name a guest from another game; drop it unless everyone it names sits here. */
export const fits = (line: string, seated: string[]) => CAST.every(([n]) => seated.includes(n) || !new RegExp(`\\b${n}\\b`).test(line))

export function voice(r: VoiceReq, seated: string[]): Promise<string | null> {
  const k = r.name + r.line
  if (!cache.has(k)) cache.set(k, fetch('/api/voice', {
    method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(9000), body: JSON.stringify(r),
  }).then(async res => res.status === 200 ? (await res.json()).line as string : null).catch(() => null))
  return cache.get(k)!.then(l => l && fits(l, seated) ? l : null)
}
