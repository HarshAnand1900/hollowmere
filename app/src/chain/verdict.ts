/** The contract's night verdict (Hollowmere.closeNight), worked out in the clear from the same inputs.
 *  Lets a solo sealed game show the night at once; the chain's KMS-proven verdict must agree, or the game halts.
 *  Seats are chain seats. A blade or vigil of null means "nothing" (the contract's NONE). A Hollow's blade of
 *  SPARE + seat calls a kill without candles (the dagger or the poison struck by day), at most `spares` more a game. */
export const SPARE = 32
export type NightInput = {
  alive: boolean[]; hollow: boolean[]
  blade: (number | null)[]; vigil: (number | null)[]
  altar: number // candles on the altar: the Hollow's claims today, each capped
  need: number // candles the blade needs
  ward: boolean[] // seats holding a Ward relic or a bought shield (the contract uses the Ward first)
  spares?: number // kills without candles the Hollow have left (the contract starts at 2)
  arms?: number // daggers and poisons the Hollow hold between them (bought on chain); a kill by day spends one
}
export function nightVerdict(x: NightInput): { victim: number | null; held: boolean; shattered: number | null; spent: boolean } {
  const n = x.alive.length, chalk = Array(n).fill(0), guarded = Array(n).fill(false)
  let call = false
  for (let s = 0; s < n; s++) {
    if (!x.alive[s]) continue // the dead send nothing
    const raw = x.blade[s], v = x.vigil[s], flag = raw !== null && raw >= SPARE && raw < 2 * SPARE, b = raw === null ? null : raw % SPARE
    if (x.hollow[s] && flag) call = true
    if (x.hollow[s] && b !== null && x.alive[b] && !x.hollow[b]) chalk[b]++ // the ritual refuses its own
    if (!x.hollow[s] && v !== null && x.alive[v]) guarded[v] = true // a Hollow's vigil counts for nothing
  }
  let top = -1, best = 0
  for (let t = 0; t < n; t++) if (x.alive[t] && (top < 0 || chalk[t] > best)) { top = t; best = chalk[t] } // the first of the most-chalked seats
  const tie = top >= 0 && x.alive.filter((a, t) => a && chalk[t] === best).length > 1 // a split chalk spares everyone
  const spare = call && (x.spares ?? 2) > 0 && (x.arms ?? 1) > 0
  const ready = top >= 0 && best > 0 && (x.altar >= x.need || spare) && !tie
  const ward = ready && !spare && x.ward[top], stop = !spare && (ward || (top >= 0 && guarded[top]))
  return { victim: ready && !stop ? top : null, held: ready && stop, shattered: ward ? top : null, spent: ready && spare }
}
