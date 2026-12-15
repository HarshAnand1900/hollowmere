import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import Anthropic from '@anthropic-ai/sdk'
import { relay } from './server/relay.ts'
import { sealed } from './server/sealed.ts'
import { auth } from './server/auth.ts'
import { readFileSync, writeFileSync } from 'node:fs'
import { CAST } from './src/engine.ts'

// The guests' AI voice. The key stays here, on the dev server; the browser only sees /api/voice.
// The engine already decided what each guest says and whom it accuses: the model only rewrites the line in character.
function voice(env: Record<string, string>): Plugin {
  // Free-tier models in order of preference. Each has its own per-minute and per-day allowance, so when one is out or busy
  // the next answers. Left out: gemini-3.8-flash (16 s a reply) and gemini-3.6-flash (20 a day).
  // ANTHROPIC_API_KEY set: Claude straight from the Claude API (first choice). The key is read here, on the server, only.
  const llm = env.ANTHROPIC_API_KEY ? new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }) : null // Claude (Haiku); without a key, Gemini's free tier
  const key = env.GEMINI_API_KEY
  const models = (env.GEMINI_MODELS || 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3-flash-preview,gemini-4-hydrogen,gemma-4-26b-a4b-it,gemma-4-31b-it').split(',').map(m => m.trim()).filter(Boolean)
  const rest = new Map<string, { until: number; strikes: number }>() // a model that hit its limit or was busy, resting
  const claudeModel = 'claude-haiku-5-5'
  let coolUntil = 0 // after a 429 from the free tier, stay quiet for a minute
  const str = (v: unknown, max: number) => typeof v === 'string' && v.length <= max ? v : null
  const isLimit = (e: unknown) => e === 429 || e instanceof Anthropic.RateLimitError
  // the free tier allows only a few calls a minute: single reworded lines may use 6 of them, the table's minds always go
  const recent: number[] = [], spare = () => { while (recent.length && recent[0] < Date.now() - 60_000) recent.shift(); return recent.length < (llm ? 40 : 6) } // Claude (paid, Haiku) can reword most lines; Gemini's free tier only a few a minute
  const minds: number[] = [] // a table asks about 4 minds a day; 20 a minute covers a few tables and stops a script draining the key
  const mindRoom = () => { while (minds.length && minds[0] < Date.now() - 60_000) minds.shift(); return minds.length < 20 && !!minds.push(Date.now()) }

  // Every line the AI writes is kept, by speaker and written line. When the free tier runs dry (or is slow),
  // a guest says one of its saved lines instead, so the table keeps its human voice. The file grows with play.
  const LIB = 'server/lines.json'
  let lib: Record<string, string[]> = {}
  try { lib = JSON.parse(readFileSync(LIB, 'utf8')) } catch { /* first run */ }
  let libT: ReturnType<typeof setTimeout> | null = null
  const guests = new Set(CAST.map(c => c[0]))
  const keep = (name: string, line: string, said: string) => {
    if (!guests.has(name)) return // only the castle's own guests: a stranger's made-up speaker never grows the file
    const k = name + '|' + line
    if (!lib[k] && Object.keys(lib).length >= 20000) return // the engine's lines number in the thousands; past that it's not play
    const v = (lib[k] ??= [])
    if (v.includes(said)) return
    v.push(said); if (v.length > 6) v.shift()
    libT ??= setTimeout(() => { libT = null; writeFileSync(LIB, JSON.stringify(lib, null, 1)) }, 2000)
  }
  const saved = (name: string, line: string) => { const v = lib[name + '|' + line]; return v?.length ? v[Math.floor(Math.random() * v.length)] : null }
  const ask = (system: string, user: string, ms: number, json = false) => llm ? claude(llm, system, user, ms) : gemini(key!, system, user, ms, json)

  const handler: Connect.NextHandleFunction = async (req, res, next) => {
    if ((req.url !== '/api/voice' && req.url !== '/api/mind') || req.method !== 'POST') return next()
    const send = (code: number, body?: object) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(body ? JSON.stringify(body) : '') }
    let raw = ''
    for await (const c of req) { raw += c; if (raw.length > 60000) return send(413) }
    let b: Record<string, unknown>
    try { b = JSON.parse(raw) } catch { return send(400) }
    if (req.url === '/api/mind') return mind(b, send)
    const live = (llm || key) && Date.now() >= coolUntil
    const list = (v: unknown, n: number) => Array.isArray(v) ? v.filter(f => str(f, 300)).slice(-n) as string[] : []
    const name = str(b.name, 40), line = str(b.line, 300), must = str(b.must, 40), context = str(b.context, 200) ?? ''
    const diary = list(b.diary, 14), table = list(b.table, 12)
    if (!name || !line || must === null) return send(400)
    const fallback = () => { const l = saved(name, line); return l ? send(200, { line: l, saved: true }) : send(204) }
    if (!live || !spare()) return fallback()
    recent.push(Date.now())

    const system = `You are ${name}, a real person playing a social deduction party game (like Werewolf or The Traitors) with friends, set in a castle.
Two sides: Keepers (innocent) and the Hollow (traitors who secretly murder). Everyone talks at the Round Table, then votes someone out.
${b.hollow === true ? 'You are secretly Hollow. Never admit it. Blend in, sound reasonable, deflect.' : 'You are a Keeper, honestly trying to find the Hollow.'}
Talk like a normal person typing in a group chat: casual, short, contractions, a little emotion, sometimes unsure. You may react to what others just said.
No fantasy role-play, no old-fashioned speech, no emoji, no stage directions, no quotation marks.
Speak in the first person (I, me). Never say your own name, never open with it, never sign off. Don't repeat anything you already said at the table: find new words.
The game tells you what your next message must say. Say it in your own words: one or two sentences, at most 30 words. Keep its meaning and every name in it. Invent no new facts.
Reply with only the message itself.`
    const user = `Your game so far:\n${diary.join('\n') || '(first day)'}\n\nSaid at the table so far:\n${table.join('\n') || '(nothing yet)'}\n\n${context ? context + '\n' : ''}Your message must say: ${line}`
    let out: string | null
    try { out = await ask(system, user, 8000) } catch (e) {
      if (isLimit(e)) coolUntil = Date.now() + 60_000
      console.warn(`[voice] ${(e as Error)?.message ?? e}`.slice(0, 300)) // why the AI line failed (no secrets in it)
      return fallback()
    }
    // the model may only restyle: it must keep the accused's name and stay short
    const must_ = must.toLowerCase()
    if (!out || out.length > 260 || (must_ && !out.toLowerCase().includes(must_))) return fallback()
    out = out.trim().replace(/^["“]|["”]$/g, '')
    out = out.replace(new RegExp(`^(${name}( here)?[,:.!…-]+\\s*|it'?s ${name}[,:.!…-]+\\s*)`, 'i'), '') // play-test #8: 'Ravi here…'
    const mine = table.filter(t => t.startsWith(name + ':')).map(t => t.slice(name.length + 1).trim().toLowerCase())
    if (!out || mine.includes(out.toLowerCase())) return fallback() // said that already today
    keep(name, line, out)
    send(200, { line: out })
  }

  // One call per side per table: the AI plays every bot of that side at once (few calls, so the free tier lasts).
  // Keepers and Hollow are separate calls, so the Keepers' mind never sees who the Hollow are.
  async function mind(b: Record<string, unknown>, send: (code: number, body?: object) => void) {
    if (!(llm || key) || Date.now() < coolUntil || !mindRoom()) return send(204)
    const side = b.side === 'hollow' ? 'hollow' : b.side === 'keeper' ? 'keeper' : null
    const strs = (v: unknown, n: number, max = 300) => Array.isArray(v) ? v.filter(x => str(x, max)).slice(-n) as string[] : []
    const guests = (Array.isArray(b.guests) ? b.guests : []).slice(0, 15).map(g => g as Record<string, unknown>)
      .map(g => ({ name: str(g.name, 40), temper: str(g.temper, 20) ?? 'open', notes: strs(g.notes, 20), draft: str(g.draft, 300) ?? '', sighting: g.sighting === true, lean: str(g.lean, 40) ?? '' }))
      .filter(g => g.name)
    if (!side || !guests.length) return send(400)
    const alive = strs(b.alive, 16, 60), names = alive.map(a => a.replace(/ \(.*\)$/, ''))
    const dawn = b.phase === 'dawn', canRecruit = b.canRecruit === true
    const pickName = (v: unknown) => typeof v === 'string' ? names.find(n => n.toLowerCase() === v.trim().toLowerCase()) ?? null : null
    const RULES = `You play the minds of several guests in a social deduction party game (like Werewolf or The Traitors) set in a castle.
Two sides: Keepers (innocent) and the Hollow (secret murderers, 1 to 3 of them). By day guests walk the castle while four bells ring; each room's ledger records who stood there at each bell, and anyone who does that room's task can read it, so where you stand is evidence. Ritual candles burn in some rooms: the Hollow carry them to the Turret to be able to kill at night; Keepers snuff the ones they find. Room tasks fill the Hoard (the Keepers' way home); a Hollow may secretly botch theirs, and the table only learns how many hands botched. In the evening everyone talks at the Round Table, then chalks a secret slate; the most votes is banished (blank slates can stop a vote) and their role is revealed. At night the Hollow kill a Keeper.`
    const HUMAN = 'The human player is called You (capital Y).'
    const head = `${Number(b.day) === 1 ? 'Day 1: the game has just begun. Nobody has any history yet: no yesterday, no earlier claims, no deaths.' : `Day ${Number(b.day)}.`}\nLiving guests: ${alive.join(', ')}. Dead: ${strs(b.dead, 16, 60).join(', ') || 'nobody yet'}.\n${HUMAN}\nThe Steward's recap: ${strs(b.recap, 8).join(' ')}`
    const notes = (g: (typeof guests)[number]) => `### ${g.name} (temperament: ${g.temper})\nNotes:\n${g.notes.map(n => '- ' + n).join('\n')}`
    if (dawn) return plan()
    const table = strs(b.table, 16)
    const system = `${RULES}
${side === 'keeper'
  ? `Every guest you play is a KEEPER. None of them knows who the Hollow are. Each guest knows ONLY their own notes: never let one use another's notes.
Play each like a thoughtful real person: weigh the evidence (a lie caught at the table, a claim from a sealed room, a witness who denied someone, who pushed whom and how it turned out, who died), notice deflection, change your mind when the evidence says so, and keep your temperament (open: persuadable; stubborn: sticks to their read; contrary: distrusts the crowd). Don't all pile onto one person unless the evidence is strong. A blank vote is fine when truly unsure.`
  : `Every guest you play is secretly HOLLOW, on the same side (their notes name their partners). You win when the Hollow equal the Keepers. Blend in: sound reasonable, ride the table's mood, steer suspicion onto Keepers, rarely defend a partner openly, and only vote out a partner who is clearly doomed anyway. Never hint that you are Hollow. Never invent a sighting of someone in a room (rooms can be checked against ledgers): use hunches, doubts and reactions instead.
Together, also choose one Keeper to kill tonight ("kill"): someone dangerous to you (a sharp accuser, a trusted voice), not always the obvious one. Never a partner or a human Hollow.${canRecruit ? `
Tonight you may also send one recruit letter ("recruit"): a Keeper bot who would turn and join you (the most trusted one makes the best partner), or "nobody". It works once a game.` : ''}`}
${side === 'keeper' ? 'Each Keeper also names whom they would sit up and guard tonight ("guard"): someone they trust and fear for, never themselves.' : ''}
Write every line fresh, in that guest's own words: never copy or lightly edit the draft. The draft is only the game's script idea for that guest (who they lean towards and why); a guest may pick a different suspect than the draft when their notes or the talk so far point elsewhere (a SIGHTING keeps its person).
They speak in the order given. Each guest may react only to what was said before their turn (agree, push back, question, by name); the first speaker opens without reacting to anyone. Make it feel like a real discussion.
Talk like a normal person typing in a group chat: casual, short, contractions, a little emotion, sometimes unsure. No fantasy speech, emoji, stage directions or quotation marks. "say" is one or two sentences, at most 35 words, and must name the guest's suspect. If a guest has a SIGHTING, they report it in their own words (same person, room and bell) and that person is their suspect. Invent no other facts.
Reply with JSON only, no code fence: {${side === 'hollow' ? `"kill": "name", ${canRecruit ? '"recruit": "name or nobody", ' : ''}` : ''}"guests": [{"name": "...", "thought": "private reasoning, under 25 words", "say": "...", "suspect": "a living guest's name", "vote": "a living guest's name, or blank"${side === 'keeper' ? ', "guard": "a living guest\'s name"' : ''}}]} with one entry per guest, in the order given.`
    const user = `${head}
Guests talk to the human directly: about them they say "you" ("you look nervous", "I'm voting you"), never "You looks". In a draft line, "you" means the human player.
The game's draft of today's table talk (the guests you play replace their own line; others say theirs as drafted):
${table.map((l, i) => { const mine = guests.find(g => l.startsWith(g.name + ':')); return `${i + 1}. ${mine ? `${mine.name}: (yours to write)` : l}` }).join('\n')}

GUESTS YOU PLAY, in speaking order:
${guests.map(g => { const n = table.findIndex(l => l.startsWith(g.name + ':')) + 1; return `${notes(g)}\nSpeaks at line ${n}: may react only to lines 1-${n - 1}${n === 1 ? ' (nobody yet: they open the talk)' : ''}.\n${g.sighting ? `SIGHTING to report (in your own words): ${g.draft}` : `The game's hunch for them: ${g.lean || 'nobody in particular'} (they may disagree)`}` }).join('\n\n')}`
    let text: string | null = null
    try { text = await ask(system, user, 35000, true) } catch (e) {
      if (isLimit(e)) coolUntil = Date.now() + 60_000
      console.warn(`[mind] ${(e as Error)?.message ?? e}`.slice(0, 300))
      return send(204)
    }
    const j = parse(text) ?? await again(system, user, 15000)
    if (!j) return send(204)
    const out = list(j.guests).map(o => ({
      name: pickName(o.name), say: unname(o.say, 260), thought: unname(o.thought, 200), guard: pickName(o.guard),
      suspect: pickName(o.suspect), vote: typeof o.vote === 'string' && /^blank$/i.test(o.vote.trim()) ? 'blank' : pickName(o.vote),
    })).filter(o => o.name && o.suspect && o.say && guests.some(g => g.name === o.name))
    // a mind line that kept the draft's suspect also becomes a saved line for that draft
    for (const o of out) { const g = guests.find(g => g.name === o.name)!; if (g.draft.toLowerCase().includes(o.suspect!.toLowerCase())) keep(g.name!, g.draft, o.say) }
    send(200, { kill: side === 'hollow' ? pickName(j.kill) : null, recruit: side === 'hollow' && canRecruit ? (typeof j.recruit === 'string' && /^nobody$/i.test(j.recruit.trim()) ? 'nobody' : pickName(j.recruit)) : null, guests: out })

    // ---- the morning: each bot plans its day before the first bell (fast: the day waits at most a few seconds)
    async function plan() {
      const rooms = strs(b.rooms, 30, 40), candles = strs(b.candles, 10, 40)
      const system = `${RULES}
It is morning, before the first bell. Plan each guest's day like a thoughtful real player.
${side === 'keeper'
  ? `Every guest you play is a KEEPER and doesn't know who the Hollow are; each knows only their own notes. A Keeper either picks up to 3 rooms to visit in order (do tasks, read ledgers, find candles to snuff), or "follow"s one other bot guest they suspect (not You: a human's route isn't known in advance), walking that guest's route all day to catch them at something. Spread out: not everyone in the same rooms. "focus" is who they will watch and suspect most today.`
  : `Every guest you play is secretly HOLLOW (their notes name their partners). Ritual candles burn today in: ${candles.join(', ') || 'no rooms'}. Each Hollow picks up to 3 rooms in order: go where candles are, but not all partners into the same rooms, and not always straight to candles (being seen beside a candle that vanished gets you caught). "botch": whether to secretly botch their room task today (it slows the Keepers' Hoard, but too many botched hands makes the table hunt). "focus": the Keeper they will try to pin suspicion on today.`}
Rooms open today: ${rooms.join(', ')}. Use these names exactly.
Reply with JSON only, no code fence: {"guests": [{"name": "...", "thought": "private plan, under 25 words", "rooms": ["room", "room"], ${side === 'keeper' ? '"follow": "a guest\'s name or none", ' : '"botch": true or false, '}"focus": "a living guest's name"}]} with one entry per guest.`
      const user = `${head}\n\nGUESTS YOU PLAY:\n${guests.map(notes).join('\n\n')}`
      let text: string | null = null
      try { text = await ask(system, user, 6000, true) } catch (e) {
        if (isLimit(e)) coolUntil = Date.now() + 60_000
        console.warn(`[dawn] ${(e as Error)?.message ?? e}`.slice(0, 300))
        return send(204)
      }
      const j = parse(text) ?? await again(system, user, 3500)
      if (!j) return send(204)
      send(200, { guests: list(j.guests).map(o => ({
        name: pickName(o.name), thought: unname(o.thought, 200), rooms: strs(o.rooms, 3, 40), follow: pickName(o.follow), focus: pickName(o.focus),
        botch: typeof o.botch === 'boolean' ? o.botch : undefined,
      })).filter(o => o.name && guests.some(g => g.name === o.name)) })
    }
  }
  const parse = (text: string | null) => { try { return JSON.parse(text?.slice(text.indexOf('{'), text.lastIndexOf('}') + 1) ?? '') as Record<string, unknown> } catch { console.warn(`[mind] not JSON: ${text?.slice(0, 120)}`); return null } }
  const again = (system: string, user: string, ms: number) => ask(system, user, ms, true).then(parse, () => null) // one more try after a garbled reply
  const list = (v: unknown) => (Array.isArray(v) ? v : []).filter(o => o && typeof o === 'object') as Record<string, unknown>[]
  const VERB: Record<string, string> = { is: 'are', was: 'were', has: 'have', does: 'do', looks: 'look', seems: 'seem', answers: 'answer', keeps: 'keep', feels: 'feel', acts: 'act', sounds: 'sound' }
  const unname = (v: unknown, max: number) => (str(v, max) ?? '').trim().replace(/^[A-Z][a-z]+:\s*/, '').replace(/^["“]|["”]$/g, '')
    .replace(/\b(Y|y)ou (is|was|has|does|looks|seems|answers|keeps|feels|acts|sounds)\b/g, (_, y, v) => `${y}ou ${VERB[v]}`) // the human is 'you', not a third person

  /** Walks the model list within `ms`. Throws 429 only when every model is resting. */
  async function gemini(apiKey: string, system: string, user: string, ms: number, json = false): Promise<string | null> {
    const end = Date.now() + ms
    let last: unknown = 429
    for (const m of models) {
      const left = end - Date.now(), r = rest.get(m)
      if (left < 1500) break
      if (r && r.until > Date.now()) continue
      try {
        const out = await geminiOnce(m, apiKey, system, user, Math.min(left, json ? 15000 : 5000), json)
        rest.delete(m)
        return out
      } catch (e) {
        last = e
        // a limit rests the model 1, 2, 4… minutes (up to an hour: a spent daily allowance); busy or slow rests it 30 s
        const strikes = (r?.strikes ?? 0) + 1
        rest.set(m, { until: Date.now() + (e === 429 ? Math.min(60, 2 ** (strikes - 1)) * 60_000 : 30_000), strikes: e === 429 ? strikes : 0 })
        console.warn(`[gemini] ${m}: ${(e as Error)?.message ?? e}`.slice(0, 160))
      }
    }
    throw last
  }
  async function geminiOnce(model: string, apiKey: string, system: string, user: string, ms: number, json: boolean) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST', signal: AbortSignal.timeout(ms),
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { maxOutputTokens: json ? 4096 : 1024, thinkingConfig: { thinkingLevel: model === 'gemini-4-hydrogen' ? 'low' : 'minimal' }, ...(json ? { responseMimeType: 'application/json' } : {}) }, // more thinking made a line take ~50 s; hydrogen refuses minimal
      }),
    })
    if (r.status === 429) throw 429
    if (!r.ok) throw r.status // 503: the model is busy
    const j = await r.json() as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] }
    return j.candidates?.[0]?.content?.parts?.filter(p => !p.thought).map(p => p.text ?? '').join('') || null
  }

  async function claude(client: Anthropic, system: string, user: string, ms: number) {
    const msg = await client.messages.create({
      model: claudeModel, max_tokens: 4096, system,
      output_config: { effort: 'low' }, // a one-line chat message needs little thinking
      messages: [{ role: 'user', content: user }],
    }, { timeout: ms, maxRetries: 0 })
    // a refusal or a cut-off reply just falls back to the written line
    if (msg.stop_reason !== 'end_turn') return null
    return msg.content.map(b => b.type === 'text' ? b.text : '').join('') || null
  }

  return { name: 'hollowmere-voice', configureServer: s => { s.middlewares.use(handler) }, configurePreviewServer: s => { s.middlewares.use(handler) } }
}

// multiplayer room codes: the relay rides on the same port as the game
const rooms: Plugin = { name: 'hollowmere-rooms', configureServer: s => { s.middlewares.use(relay) }, configurePreviewServer: s => { s.middlewares.use(relay) } }

// sealed games: the bot runner plays the bot seats on the FHE contract, each with its own wallet (keys stay on the server)
const sealedGames: Plugin = { name: 'hollowmere-sealed', configureServer: s => { s.middlewares.use(sealed) }, configurePreviewServer: s => { s.middlewares.use(sealed) } }

// Google sign-in: checks the ID token with Google and hands back the account's game wallet (server/auth.ts)
const accounts = (env: Record<string, string>): Plugin => { const h = auth(env); return { name: 'hollowmere-auth', configureServer: s => { s.middlewares.use(h) }, configurePreviewServer: s => { s.middlewares.use(h) } } }

export default defineConfig(({ mode }) => ({
  plugins: [voice(loadEnv(mode, process.cwd(), '')), rooms, sealedGames, accounts(loadEnv(mode, process.cwd(), ''))],
  // Zama's mock FHEVM imports the relayer SDK's Node build; the browser gets the web build (same API, WASM instead of fs)
  resolve: { alias: [{ find: /^@zama-fhe\/relayer-sdk\/node$/, replacement: '@zama-fhe/relayer-sdk/web' }] },
  preview: { allowedHosts: (process.env.PUBLIC_HOST ?? '').split(',').map(h => h.trim()).filter(Boolean) }, // the hosted game's own names, comma-separated (set on the VPS)
  build: { target: 'es2022' }, // top-level await in the FHE WASM loaders
  worker: { format: 'es' }, // the proof worker (src/chain/encrypt.worker.ts) imports the SDK lazily: needs a module worker
}))
