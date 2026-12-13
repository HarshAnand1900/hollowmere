// An AI play-tester: Claude Haiku plays one seat of full Hollowmere games through the real engine (the same rules the
// castle runs, without the browser or the chain), seeing only what a player would see. Each game gets a review, then
// one design report reads tools/design-brief.md plus every game and says what to cut, add and change.
//   node --experimental-strip-types tools/playtest.ts [--games 4] [--seats 7] [--hollow | --keeper] [--seed 123] [--dry]
// Needs ANTHROPIC_API_KEY in app/.env.local (read here, never printed). Writes ../playtests/<time>.md (git-ignored).
import Anthropic from '@anthropic-ai/sdk'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { Game, openRooms, ROOM_NAME, type Room } from '../src/engine.ts'

const arg = (k: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined }
const env = Object.fromEntries(readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n')
  .map(l => l.match(/^\s*([A-Z_]+)\s*=\s*"?([^"\r]*)"?\s*$/)).filter(Boolean).map(m => [m![1], m![2]]))
const apiKey = process.env.ANTHROPIC_API_KEY || env.ANTHROPIC_API_KEY
const dry = process.argv.includes('--dry') // random choices, no API calls: checks the loop for free
if (!apiKey && !dry) { console.error('Add ANTHROPIC_API_KEY to app/.env.local first.'); process.exit(1) }
const model = 'claude-haiku-5-5' // Haiku only, by choice: cheap enough for many play-tests
const client = new Anthropic({ apiKey: apiKey ?? 'dry-run' })
const PRICE = { in: 0.10, out: 0.50 } // Haiku 5.5, $ per million tokens (prompts under 100K)
const used = { in: 0, out: 0, calls: 0 }
const CAP = Number(arg('--cap') ?? 0.5) // dollars: the run stops before spending more than this
const spent = () => (used.in * PRICE.in + used.out * PRICE.out) / 1e6
function budget() { if (spent() >= CAP) { console.error(`\nStopped: this run reached its $${CAP} cap ($${spent().toFixed(3)} spent). Raise it with --cap.`); process.exit(2) } }

const seats = Number(arg('--seats') ?? 7), seed0 = Number(arg('--seed') ?? (Date.now() % 1e9)), games = Number(arg('--games') ?? 1)
const fixed = process.argv.includes('--hollow') ? 'hollow' : process.argv.includes('--keeper') ? 'keeper' : undefined
let g!: Game
let seen: string[] = [] // everything the player was shown, in order: this is both its memory and the report's transcript
const say = (s: string) => { seen.push(s); console.log(s) }
const nm = (id: number) => g.players[id].isYou ? 'you' : g.players[id].name
const RULES = `You are playing Hollowmere, a social-deduction game in a castle (like Werewolf / The Traitors) against bots.
Most guests are Keepers; a few are secretly Hollow. By day guests do room tasks (Keepers' tasks fill the castle's bar; a full bar wins it
for the Keepers), and each room's ledger notes who stood in it at each of 4 bells. The Hollow fake tasks and carry red ritual candles to
the Turret altar; with enough candles lit they kill one guest at night. At the Round Table everyone talks, then chalks a secret slate;
the most-chalked guest is banished and their role stays sealed. Keepers win by banishing every Hollow (or filling the bar);
the Hollow win when they equal the Keepers in number. Play to win, like a thoughtful human player.`

async function ask(task: string, schema: string, effort: 'low' | 'medium' = 'low', max = 8000): Promise<string | null> {
  if (dry) return null
  budget()
  const r = await client.messages.create({
    model, max_tokens: max, output_config: { effort },
    system: RULES,
    messages: [{ role: 'user', content: `What you have seen so far:\n${seen.slice(-80).join('\n')}\n\n${task}\n\n${schema}` }],
  })
  used.in += r.usage.input_tokens; used.out += r.usage.output_tokens; used.calls++
  if (r.stop_reason !== 'end_turn') return null // a refusal or a cut-off answer: the caller falls back
  return r.content.map(b => b.type === 'text' ? b.text : '').join('')
}
/** A long written answer (a review, the report): streamed so a big one can't time out. */
async function write(content: string, effort: 'medium' | 'high', max: number) {
  budget()
  const r = await client.messages.stream({ model, max_tokens: max, output_config: { effort }, system: RULES, messages: [{ role: 'user', content }] }).finalMessage()
  used.in += r.usage.input_tokens; used.out += r.usage.output_tokens; used.calls++
  return r.content.map(b => b.type === 'text' ? b.text : '').join('') + (r.stop_reason === 'max_tokens' ? '\n\n(cut off at the length limit)' : '')
}
/** A JSON decision from the model; null when it gave none we can use. */
async function decide<T>(task: string, shape: string): Promise<T | null> {
  const t = await ask(task, `Answer with ONLY a JSON object, no other text: ${shape}`)
  try { return JSON.parse(t!.slice(t!.indexOf('{'), t!.lastIndexOf('}') + 1)) as T } catch { say('  (the player gave no usable choice; a random one is used)'); return null }
}
const the = (r: Room) => ROOM_NAME[r].startsWith('The ') ? ROOM_NAME[r] : `the ${ROOM_NAME[r]}`
const idOf = (name: unknown) => g.players.find(p => !p.isYou && p.name.toLowerCase() === String(name ?? '').toLowerCase())?.id

async function playOne(seed: number, role: 'hollow' | 'keeper') {
g = new Game(seed, { chapter: 1, seats }) // chapter 1 is the flow the live site plays
g.start(role)
seen = []
say(`# Game seed ${seed}, ${seats} guests, ${g.hollowCount} Hollow. You are ${g.you.traitor ? 'HOLLOW' : 'a KEEPER'}.`)
if (g.you.traitor) say(`Your Hollow partner(s): ${g.partners().map(p => p.name).join(', ')}.`)
say(`Guests: ${g.players.filter(p => !p.isYou).map(p => p.name).join(', ')}.`)
g.beginDay()

let guard = 0
while (g.phase !== 'end' && guard++ < 200) {
  if (!g.you.alive) { say(`\n(You are dead. The game plays on without you.)`); while ((g.phase as string) !== 'end' && guard++ < 400) { if (g.phase === 'table') g.haunt(g.pick(g.bots).id); g.autoStep() } break }
  if (g.phase === 'mission') { g.mission(2, false); continue }
  if (g.phase === 'explore') {
    say(`\n## Day ${g.day}. Castle bar ${g.barPct}%. Torches (tasks you can do today): ${g.torches}.`)
    const rooms = openRooms(g.day, 1).filter(r => r !== 'wing' && g.canSearch(r))
    const lit = g.log.candles.filter(c => c.state === 'lit').map(c => ROOM_NAME[c.room])
    say(`Rooms open for tasks: ${rooms.map(r => ROOM_NAME[r]).join(', ')}. Red candles seen burning in: ${lit.join(', ') || 'none'}.`)
    // The day is 4 bells and you can be in one room per bell, as on the site: a stop is where you stand when a bell rings
    // (the ledger writes you down), a task there if you have a torch, and that room's candle if one burns there.
    const d = await decide<{ stops: { room: string; task: boolean }[]; botch?: boolean; why: string }>(
      `Day ${g.day}: plan your 4 stops in order, one room per bell (walking takes the time). At each stop you may do a task (you have ${g.torches} torches today)` +
      `${g.you.traitor ? ' (as Hollow you may botch tasks to slow the bar)' : ''}, and you ${g.you.traitor ? 'take' : 'snuff'} any red candle burning there. Candles can vanish as bells ring.` +
      (g.you.traitor ? ` Candles you take stay in your pocket until you stop at the "Turret" (the altar, reached by secret passage; no ledger there), which lights them for tonight. You need ${g.candleNeed} lit for a kill; the altar has ${g.lit} now.` : ''),
      `{"stops": [{"room": room name${g.you.traitor ? ' or "Turret"' : ''}, "task": true|false}] (4 stops), ${g.you.traitor ? '"botch": true|false, ' : ''}"why": "one sentence"}`)
    const byName = (n: string) => (Object.keys(ROOM_NAME) as Room[]).find(r => ROOM_NAME[r].toLowerCase() === String(n).toLowerCase())
    let stops = (d?.stops ?? []).map(s => ({ room: g.you.traitor && /turret|altar/i.test(String(s.room)) ? 'turret' as const : byName(s.room), task: !!s.task }))
      .filter((s): s is { room: Room | 'turret'; task: boolean } => !!s.room && s.room !== 'wing').slice(0, 4)
    if (!stops.length) stops = g.shuffle(rooms).slice(0, 4).map(room => ({ room, task: true }))
    if (d) say(`You plan: ${d.why}`)
    for (const s of stops) {
      if (s.room === 'turret') { // the altar: the site's walk through the bookcase and hatches
        const n = g.placeHeld()
        say(`- Bell ${g.bell + 1}: you slip up to the Turret and light ${n} candle${n === 1 ? '' : 's'}. The altar has ${g.lit} of ${g.candleNeed}.`)
        const gone = g.ringBell().length
        say(`  The bell rings (${g.bell} of 4).${gone ? ` ${gone} candle${gone > 1 ? 's' : ''} vanished somewhere.` : ''}`)
        continue
      }
      g.here(s.room)
      if (s.task && g.torches && g.canSearch(s.room) && !(s.room === 'chapel' && g.day >= 3 && g.torches < 2)) {
        const f = g.search(s.room, g.rand() < 0.8, !!d?.botch) // the mini-game: a human passes about 4 in 5
        say(`- Bell ${g.bell + 1}, task in ${the(s.room)}: ${f.lines.join(' ')}`)
      } else say(`- Bell ${g.bell + 1}: you stand in ${the(s.room)}.`)
      if (g.candle(s.room)) say(`  You ${g.you.traitor ? 'took' : 'snuffed'} the candle in ${the(s.room)}.`)
      const gone = g.ringBell().length
      say(`  The bell rings (${g.bell} of 4).${gone ? ` ${gone} candle${gone > 1 ? 's' : ''} vanished somewhere.` : ''}`)
    }
    g.toTable()
  } else if (g.phase === 'table') {
    say(`\n## Round Table, day ${g.day}`)
    for (const l of g.recap()) say(`Recap: ${l}`)
    for (const x of g.testimony()) say(`${nm(x.who)}: ${x.text}`)
    for (const c of g.claims.filter(c => c.day === g.day)) say(`(claim) ${nm(c.who)} says ${c.about === c.who ? 'they were' : `${nm(c.about)} was`} in ${the(c.room)}${c.bell !== undefined ? ` at bell ${c.bell + 1}` : ''}.`)
    const others = g.alive.filter(p => !p.isYou).map(p => p.name)
    const q = await decide<{ asks: { who: string; q: 'where' | 'suspect' | 'vote' }[] }>(
      `You may ask up to 2 questions. Living guests: ${others.join(', ')}.`, `{"asks": [{"who": name, "q": "where"|"suspect"|"vote"}]}`)
    for (const a of (q?.asks ?? []).slice(0, 2)) { const id = idOf(a.who); if (id === undefined) continue; say(`You ask ${g.players[id].name} (${a.q}).`); for (const x of g.ask(id, a.q)) say(`${nm(x.who)}: ${x.text}`) }
    const lies = [...g.lies()].map(([w, r]) => `${g.players[w].name} (not in ${the(r)})`)
    if (lies.length) say(`You can prove a lie: ${lies.join(', ')}.`)
    const m = await decide<{ move: 'accuse' | 'defend' | 'quiet' | 'catch'; target?: string; vote?: string | null; why: string }>(
      `Make ONE move (accuse, defend, catch a proven lie, or stay quiet), then chalk your secret slate (a living guest's name, or null to leave it blank).`,
      `{"move": "accuse"|"defend"|"catch"|"quiet", "target": name, "vote": name|null, "why": "one or two sentences"}`)
    if (m) say(`Your reasoning: ${m.why}`)
    const tid = idOf(m?.target)
    const out = !m || m.move === 'quiet' || tid === undefined ? g.silent() : m.move === 'catch' ? g.catchLie(tid) : g.speak(m.move === 'defend' ? 'defend' : 'accuse', tid, false)
    if (m && m.move !== 'quiet' && tid !== undefined) say(`You ${m.move} ${g.players[tid].name}.`)
    for (const x of out ?? []) say(`${nm(x.who)}: ${x.text}`)
    const vid = m?.vote === null ? null : idOf(m?.vote) ?? g.pick(g.alive.filter(p => !p.isYou)).id
    say(`You chalk: ${vid === null ? 'blank' : g.players[vid].name}.`)
    const b = g.vote(vid)
    const tally = new Map<string, number>(); for (const p of g.players) { const v = g.log.votes[p.id]; if (v !== null && v !== undefined) tally.set(g.players[v].name, (tally.get(g.players[v].name) ?? 0) + 1) }
    say(`Slates: ${[...tally].map(([n, c]) => `${n} ${c}`).join(', ')}. ${b ? `${b.isYou ? 'You are' : b.name + ' is'} banished (role sealed).` : g.log.verdict === 'tie' ? 'A tie: nobody leaves.' : 'Nobody leaves.'}`)
  } else if (g.phase === 'night') {
    say(`\n## Night ${g.day}`)
    if (g.you.traitor) {
      const prey = g.alive.filter(p => !p.traitor)
      if (g.needsYourKill()) {
        const d = await decide<{ kill: string; why: string }>(`The altar has enough candles. Choose tonight's victim from: ${prey.map(p => p.name).join(', ')}.`, `{"kill": name, "why": "one sentence"}`)
        const k = idOf(d?.kill) ?? g.pick(prey).id; if (d) say(`You choose ${g.players[k].name}: ${d.why}`)
        g.night(k)
      } else { say(`Not enough candles on the altar tonight (${g.lit}/${g.candleNeed}), or it is the first night's meeting.`); g.night() }
    } else {
      const d = await decide<{ choice: 'sleep' | 'vigil' | 'walk'; target?: string; why: string }>(
        `Night: sleep (safe), keep a vigil at one guest's door (it stops a blade aimed at them), or walk the halls (you may see something, or be seen). Living guests: ${g.alive.filter(p => !p.isYou).map(p => p.name).join(', ')}.`,
        `{"choice": "sleep"|"vigil"|"walk", "target": name, "why": "one sentence"}`)
      const t = idOf(d?.target)
      g.nightChoice = d?.choice === 'vigil' && t !== undefined ? { kind: 'vigil', target: t } : d?.choice === 'walk' ? { kind: 'walk', seen: g.rand() < 0.3 } : { kind: 'sleep' }
      if (d) say(`You ${d.choice}${t !== undefined && d.choice === 'vigil' ? ` at ${g.players[t].name}'s door` : ''}: ${d.why}`)
      g.night()
    }
    for (const l of g.nightNote) say(`- ${l}`)
  } else if (g.phase === 'breakfast') {
    const l = g.log
    say(l.murdered !== null ? `Dawn: ${nm(l.murdered)} ${g.players[l.murdered].isYou ? 'were' : 'was'} found dead.` : l.blocked ? 'Dawn: a blade fell and missed.' : 'Dawn: nobody died.')
    g.beginDay()
  } else g.autoStep()
}
say(`\n## The end: ${g.winner === 'keepers' ? 'the Keepers win' : 'the Hollow win'} on day ${g.day}. You were ${g.you.traitor ? 'Hollow' : 'a Keeper'}.`)
say(`Roles: ${g.players.map(p => `${p.isYou ? 'you' : p.name} ${p.traitor ? 'HOLLOW' : 'Keeper'}`).join(', ')}.`)
}

const runs: { seed: number; role: string; winner: string; seen: string[]; review: string }[] = []
const from = arg('--from') // a saved report: rewrite only the design report from its games, without replaying them
if (from) for (const m of readFileSync(from, 'utf8').matchAll(/# Game \d+: seed (\d+), played as (\w+), (\w+) won\n\n([\s\S]*?)\n\n<details><summary>Transcript<\/summary>\n\n([\s\S]*?)\n\n<\/details>/g))
  runs.push({ seed: +m[1], role: m[2], winner: m[3], review: m[4], seen: m[5].split('\n\n') })
if (from) console.log(`Read ${runs.length} games from ${from}.`)
for (let n = 0; n < (from ? 0 : games); n++) {
  const seed = seed0 + n, role = fixed ?? (n % 2 ? 'hollow' : 'keeper') // alternate sides so both get judged
  console.log(`\n=== Game ${n + 1} of ${games} ===`)
  await playOne(seed, role)
  let review = ''
  if (!dry) {
    console.log('\nWriting the game review…')
    review = await write(`Here is the full transcript of a game of Hollowmere you just played, exactly as you saw it:\n\n${seen.join('\n')}\n\n` +
      `Now step out of the game and review it as a game designer who just play-tested it. Be concrete and quote the transcript.\n` +
      `Write markdown with these sections:\n1. How it felt (2-3 sentences).\n2. What worked.\n3. Confusing or frustrating moments (quote them).\n` +
      `4. Fairness and balance (was there enough information to deduce the Hollow? did luck decide it?).\n5. Bot behaviour (believable? contradictions? invented events?).\n` +
      `6. Pacing and flow from day to night to the end.\n7. Top 5 suggestions, ranked by impact.`, 'medium', 8000)
  }
  runs.push({ seed, role, winner: g.winner ?? '?', seen, review })
}
if (dry) { console.log(`\nDry run finished: ${runs.map(r => `seed ${r.seed} ${r.role} → ${r.winner} (${r.seen.length} lines)`).join('; ')}.`); process.exit(0) }

console.log('\nWriting the design report…')
const brief = readFileSync(new URL('./design-brief.md', import.meta.url), 'utf8')
const report = await write(`You are now the lead designer of Hollowmere. Below are the design brief, then ${runs.length} full play-test games ` +
  `(transcript plus the tester's own review), played by an AI tester through the real rules engine.\n\n${brief}\n\n` +
  runs.map((r, i) => `<game n="${i + 1}" side="${r.role}" winner="${r.winner}">\n<transcript>\n${r.seen.join('\n')}\n</transcript>\n<review>\n${r.review}\n</review>\n</game>`).join('\n\n') +
  `\n\nWrite a deep design report in markdown. Ground every claim in the games (quote them) or the brief; say when something is a guess. Sections:\n` +
  `1. Verdict: is the core loop fun and fair today? (one paragraph)\n` +
  `2. The core loop: what the player actually does minute to minute, and where it sags or confuses.\n` +
  `3. CUT: systems, items, screens or rules to remove or merge, each with why (less is better for a judge's first game).\n` +
  `4. ADD: at most 5 additions that would most improve deduction, tension or clarity, each with the smallest version that works.\n` +
  `5. CHANGE: flow and balance fixes (day length, task count, candles, voting, night, win conditions, bots), with numbers where you can.\n` +
  `6. Keeper vs Hollow: is each side fun and winnable? What does each side lack?\n` +
  `7. First 5 minutes for a new player / judge: what they should see and do, in order.\n` +
  `8. The encryption: does the on-chain secrecy change how the game plays or feels, and how to make it felt more.\n` +
  `9. A ranked plan: the 10 changes to make first, each tagged impact (high/med/low) and effort (S/M/L).`, 'medium', 32000)
const cost = (used.in * PRICE.in + used.out * PRICE.out) / 1e6
const dir = new URL('../../playtests/', import.meta.url); mkdirSync(dir, { recursive: true })
const file = new URL(`${new Date().toISOString().replace(/[:.]/g, '-')}-design-report.md`, dir)
writeFileSync(file, `# Hollowmere design report (${model}, ${runs.length} play-tests)\n\n${report}\n\n---\n\n` +
  runs.map((r, i) => `# Game ${i + 1}: seed ${r.seed}, played as ${r.role}, ${r.winner} won\n\n${r.review}\n\n<details><summary>Transcript</summary>\n\n${r.seen.join('\n\n')}\n\n</details>`).join('\n\n---\n\n') +
  `\n\n---\n${used.calls} calls, ${used.in} tokens in, ${used.out} out: about $${cost.toFixed(3)}.\n`)
console.log(`\n${report}\n\nSaved ${file.pathname}\n${used.calls} calls, ${used.in} tokens in, ${used.out} out: about $${cost.toFixed(3)}.`)
