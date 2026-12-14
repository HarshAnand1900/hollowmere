// Balance proof, engine only (no API, no chain, free): plays the full loop (tasks, Round Table, slates, nights, daytime
// strikes) many times, first with every seat played by the bots' minds (so no seat is a weak link), then with your seat
// locked to one fixed strategy a real player could follow (it sees only what a player sees: the table's talk, never the
// bots' private suspicion). A fair game has the sides near even and no fixed strategy that keeps winning.
//   node --experimental-strip-types tools/balance.ts [games=10000]        prints a markdown report
import { Game } from '../src/engine.ts'

type Side = 'keeper' | 'hollow'
type Strat = { name: string; side: Side; vote?: (g: Game) => number | null; kill?: (g: Game) => number }
const others = (g: Game) => g.alive.filter(p => p.id !== g.seat)
const pick = <T,>(g: Game, xs: T[]) => xs[Math.floor(g.rand() * xs.length)]
/** The name the table said most today (testimony), among the living. */
const loudest = (g: Game, keep: (id: number) => boolean) => {
  const n = new Map<number, number>()
  for (const t of g.testimony()) if (g.players[t.target]?.alive && t.target !== g.seat && keep(t.target)) n.set(t.target, (n.get(t.target) ?? 0) + (t.strong ? 2 : 1))
  return [...n].sort((a, b) => b[1] - a[1])[0]?.[0]
}
const notMate = (g: Game) => (id: number) => !(g.you.traitor && g.players[id].traitor)
const STRATS: Strat[] = [
  { name: '*reference: plays like the bots*', side: 'keeper' },
  { name: 'random slate', side: 'keeper', vote: g => pick(g, others(g)).id },
  { name: 'never chalks', side: 'keeper', vote: () => null },
  { name: 'follows the loudest accusation', side: 'keeper', vote: g => loudest(g, () => true) ?? pick(g, others(g)).id },
  { name: '*reference: plays like the bots*', side: 'hollow' },
  { name: 'random slate', side: 'hollow', vote: g => pick(g, others(g).filter(p => !p.traitor)).id, kill: g => pick(g, g.alive.filter(p => !p.traitor)).id },
  { name: 'never chalks', side: 'hollow', vote: () => null, kill: g => pick(g, g.alive.filter(p => !p.traitor)).id },
  { name: 'joins the loudest accusation', side: 'hollow', vote: g => loudest(g, notMate(g)) ?? pick(g, others(g).filter(p => !p.traitor)).id, kill: g => pick(g, g.alive.filter(p => !p.traitor)).id },
  { name: 'kills whoever suspects them most', side: 'hollow', vote: g => pick(g, others(g).filter(p => !p.traitor)).id,
    kill: g => g.alive.filter(p => !p.traitor).sort((a, b) => (g.sus[b.id]?.[g.seat] ?? 0) - (g.sus[a.id]?.[g.seat] ?? 0))[0].id },
]

/** One game. No strategy (or one with no vote): every seat, yours too, is played by the bots' minds. */
function play(seed: number, seats: number, s?: Strat) {
  const g = new Game(seed * 7919 + seats, { seats, chapter: 1 }); g.start(s?.side)
  const bot = !s?.vote
  if (bot) g.humans = [] // your seat joins the bots
  for (let i = 0; i < 300 && !g.winner; i++) {
    if (g.phase === 'letter' || g.phase === 'breakfast') g.beginDay()
    else if (g.phase === 'mission') g.mission(1 + Math.floor(g.rand() * 3))
    else if (g.phase === 'explore') g.toTable()
    else if (g.phase === 'table') g.vote(bot || !g.you.alive ? null : s!.vote!(g))
    else if (g.phase === 'night') g.night(!bot && g.needsYourKill() ? (s!.kill ?? (x => pick(x, x.alive.filter(p => !p.traitor)).id))(g) : undefined)
    else g.autoStep()
  }
  return g
}

const N = Number(process.argv[2] ?? 10000), SIZES = [7, 8, 9, 10, 11, 12, 13, 14, 15], per = Math.ceil(N / SIZES.length)
const pct = (a: number, b: number) => `${(100 * a / b).toFixed(1)}%`
const out: string[] = [`# Balance: ${per * SIZES.length} simulated games`, '', 'Engine only (the same rules the castle and the contract run), free to rerun: `cd app && node --experimental-strip-types tools/balance.ts 10000`.', '']
let K = 0, T = 0, days = 0, strikes = 0
const rows: string[] = []
for (const n of SIZES) {
  let k = 0, d = 0, st = 0, n1 = 0, bar = 0
  for (let s = 1; s <= per; s++) {
    const g = play(s, n); if (g.winner === 'keepers') k++; d += g.day; st += g.strikes.filter(x => x.how === 'stabbed' || x.how === 'poisoned').length
    if (g.logs[0]?.murdered != null) n1++; if (g.winner === 'keepers' && g.barPct >= 100) bar++ // the bar's ending is the one the contract can't check
  }
  K += k; T += per; days += d; strikes += st
  rows.push(`| ${n} | ${pct(k, per)} | ${pct(per - k, per)} | ${(d / per).toFixed(1)} | ${(st / per).toFixed(2)} | ${pct(n1, per)} | ${pct(bar, per)} |`)
}
out.push(`**Keepers ${pct(K, T)}, Hollow ${pct(T - K, T)}** over ${T} games; ${(days / T).toFixed(1)} days a game; ${(strikes / T).toFixed(2)} daytime strikes (dagger or poison) a game.`, '',
  '| Guests | Keepers win | Hollow win | Days | Daytime strikes | Night one kills | Ended by the task bar |', '|---|---|---|---|---|---|---|', ...rows, '',
  '## No fixed strategy wins', '', `Your seat locked to one strategy, ${per * SIZES.length} games each across 7 to 15 guests. A strategy that kept winning would be a hole in the rules.`,
  'The scripted seat only chalks and picks a victim: it does no room tasks and builds no alibi, so it trails the reference row. Read the rows against each other, and against the reference.', '',
  '| You are | Your strategy | You win |', '|---|---|---|')
for (const s of STRATS) {
  let w = 0, t = 0
  for (const n of SIZES) for (let i = 1; i <= per; i++) { const g = play(100000 + i, n, s); t++; if (g.winner === (s.side === 'keeper' ? 'keepers' : 'hollow')) w++ }
  out.push(`| ${s.side === 'keeper' ? 'Keeper' : 'Hollow'} | ${s.name} | ${pct(w, t)} |`)
}
console.log(out.join('\n'))
