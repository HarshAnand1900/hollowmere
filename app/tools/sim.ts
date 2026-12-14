// Balance check, engine only (no API, no chain): plays N bot-driven games per table size and prints how often
// the Keepers win, how long games last, and how the night-one kill and the shop items get used.
// Run: node --experimental-strip-types tools/sim.ts [games=600]
import { Game, STOCK } from '../src/engine.ts'

export function play(seed: number, seats: number) {
  const g = new Game(seed * 7919 + seats, { seats, chapter: 1 }); g.start()
  for (let i = 0; i < 300 && !g.winner; i++) {
    if (g.phase === 'letter' || g.phase === 'breakfast') g.beginDay()
    else if (g.phase === 'mission') g.mission(1 + Math.floor(g.rand() * 3))
    else if (g.phase === 'explore') g.toTable()
    else if (g.phase === 'table') g.vote(g.rand() < 0.2 ? null : g.pick(g.bots).id)
    else if (g.phase === 'night') g.night(g.needsYourKill() ? g.pick(g.alive.filter(p => !p.traitor)).id : undefined)
  }
  return g
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const N = Number(process.argv[2] ?? 600)
  for (const seats of [7, 8, 9, 10, 11, 12, 13, 14, 15]) {
    let keep = 0, days = 0, n1 = 0
    const used: Record<string, number> = {}
    for (let s = 1; s <= N; s++) {
      const g = play(s, seats)
      if (g.winner === 'keepers') keep++
      days += g.day
      if (g.logs[0]?.murdered !== null && g.logs[0]?.murdered !== undefined) n1++
      const add = (k: string, v: number) => { used[k] = (used[k] ?? 0) + v }
      for (const x of g.strikes) add(x.how, 1)
      add('shields', STOCK.shield - g.stock.shield); add('antidotes', STOCK.antidote - g.stock.antidote); add('daggers', STOCK.dagger - g.stock.dagger); add('poisons', STOCK.poison - g.stock.poison)
    }
    const per = Object.entries(used).map(([k, v]) => `${k} ${(v / N).toFixed(2)}`).join(' · ')
    console.log(`${String(seats).padStart(2)} guests: Keepers ${(keep / N * 100).toFixed(1)}% · ${(days / N).toFixed(1)} days · night-one kill ${(n1 / N * 100).toFixed(0)}%${per ? ' · per game: ' + per : ''}`)
  }
}
