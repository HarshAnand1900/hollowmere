// Google sign-in for Hollowmere. The browser gets a Google ID token (Google Identity Services); here we check it with
// Google, then hand back a game wallet derived from a server secret and the Google account id. The same account always
// gets the same wallet, on any device. Profiles (name, record) live in server/profiles.json.
// shortcut: the house can derive every signed-in player's game key (custodial, like most game logins), so it could read
// their sealed role. Players who want a key only they hold use their own wallet. A real launch would use an MPC wallet.
import { createHmac } from 'node:crypto'
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { Connect } from 'vite'

type Rec = { played: number; won: number; hollow: number; hollowWon: number; last?: string; best?: number; games?: { t: number; won: boolean; hollow: boolean; day: number; id?: string }[] }
type Profile = { name: string; picture?: string; record: Rec; since: number; seen: number }
const FILE = new URL('./profiles.json', import.meta.url)

export function auth(env: Record<string, string>): Connect.NextHandleFunction {
  const clientId = env.GOOGLE_CLIENT_ID ?? '', secret = env.SESSION_SECRET ?? ''
  const on = clientId.length > 10 && secret.length >= 32
  const mac = (label: string, v: string) => createHmac('sha256', secret).update(`${label}:${v}`).digest('hex')
  let profiles: Record<string, Profile> = {}, frozen = false // frozen: the damaged file couldn't be moved aside, so never save over it
  try { if (existsSync(FILE)) profiles = JSON.parse(readFileSync(FILE, 'utf8')) } catch (e) {
    // a damaged file is kept aside, never overwritten by an empty one: every player's record is in it
    const aside = new URL(`./profiles.bad-${Date.now()}.json`, import.meta.url)
    try { renameSync(FILE, aside) } catch { frozen = true }
    console.warn('[auth] profiles.json unreadable, moved to', aside.pathname, (e as Error).message)
  }
  let saveT: NodeJS.Timeout | null = null
  const TMP = new URL('./profiles.json.tmp', import.meta.url)
  const save = () => { if (!frozen) saveT ??= setTimeout(() => {
    saveT = null
    try { writeFileSync(TMP, JSON.stringify(profiles, null, 1)); renameSync(TMP, FILE) } // whole file or the old one: a cut-off write can't leave half a file
    catch (e) { console.warn('[auth] profiles not saved:', (e as Error).message) } // a full disk must not take the game server down
  }, 1000) }
  const session = (token: unknown) => {
    if (typeof token !== 'string') return null
    const [id, sig] = token.split('.')
    return id && sig === mac('hm-sess', id) && profiles[id] ? id : null
  }

  return async (req, res, next) => {
    if (!req.url?.startsWith('/api/auth/') && req.url !== '/api/profile') return next()
    const send = (code: number, body?: object) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.setHeader('cache-control', 'no-store'); res.end(body ? JSON.stringify(body) : '') }
    if (req.url === '/api/auth/config') return send(200, { clientId: on ? clientId : null })
    if (!on) return send(503, { error: 'Google sign-in is not set up on this server.' })
    if (req.method !== 'POST') return send(405)
    let raw = ''
    for await (const c of req) { raw += c; if (raw.length > 8000) return send(413) }
    let b: Record<string, unknown>
    try { b = JSON.parse(raw) } catch { return send(400) }

    if (req.url === '/api/auth/google') {
      if (typeof b.credential !== 'string' || b.credential.length > 4000) return send(400)
      // Google checks the token's signature and expiry; we check it was issued to this game and the email is verified
      const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(b.credential)}`).catch(() => null)
      const t = r?.ok ? await r.json() as Record<string, string> : null
      if (!t || t.aud !== clientId || !['accounts.google.com', 'https://accounts.google.com'].includes(t.iss) || t.email_verified !== 'true' || !t.sub) return send(401, { error: 'Google did not confirm this sign-in.' })
      const id = mac('hm-id', t.sub).slice(0, 24)
      const p = profiles[id] ??= { name: (t.given_name || t.name || 'Guest').slice(0, 12), record: { played: 0, won: 0, hollow: 0, hollowWon: 0 }, since: Date.now(), seen: 0 }
      p.picture = t.picture?.startsWith('https://') ? t.picture : undefined
      p.seen = Date.now(); save()
      return send(200, { token: `${id}.${mac('hm-sess', id)}`, key: '0x' + mac('hm-wallet', t.sub), profile: p })
    }
    if (req.url === '/api/profile') { // the signed-in player's record and name, kept across devices
      const id = session(b.token)
      if (!id) return send(401)
      const p = profiles[id], r = b.record as Partial<Rec> | undefined
      if (typeof b.name === 'string' && b.name.trim()) p.name = b.name.trim().slice(0, 12)
      if (r && typeof r === 'object') for (const k of ['played', 'won', 'hollow', 'hollowWon', 'best'] as const) if (Number.isInteger(r[k]) && r[k]! >= 0 && r[k]! < 1e6) p.record[k] = r[k]!
      if (r && typeof r.last === 'string') p.record.last = r.last.slice(0, 80)
      if (r && Array.isArray(r.games)) p.record.games = r.games.slice(0, 20).filter(x => x && Number.isFinite(x.t) && Number.isInteger(x.day)).map(x => ({ t: +x.t, won: x.won === true, hollow: x.hollow === true, day: Math.min(99, Math.max(0, x.day)), ...(typeof x.id === 'string' && /^\d{1,12}$/.test(x.id) ? { id: x.id } : {}) }))
      save()
      return send(200, { profile: p })
    }
    return send(404)
  }
}
