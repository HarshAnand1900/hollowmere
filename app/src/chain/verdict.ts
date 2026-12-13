/** The contract's night verdict (Hollowmere.closeNight), worked out in the clear from the same inputs.
 *  Lets a solo sealed game show the night at once; the chain's KMS-proven verdict must agree, or the game halts.
 *  Seats are chain seats. A blade or vigil of null means "nothing" (the contract's NONE). */
export type NightInput = {
  alive: boolean[]; hollow: boolean[]
  blade: (number | null)[]; vigil: (number | null)[]
  altar: number // candles on the altar: the Hollow's claims today, each capped
  need: number // candles the blade needs
  ward: boolean[] // seats holding a Ward relic
}
export function nightVerdict(x: NightInput): { victim: number | null; held: boolean; shattered: number | null } {
  const n = x.alive.length, chalk = Array(n).fill(0), guarded = Array(n).fill(false)
  for (let s = 0; s < n; s++) {
    if (!x.alive[s]) continue // the dead send nothing
    const b = x.blade[s], v = x.vigil[s]
    if (x.hollow[s] && b !== null && x.alive[b] && !x.hollow[b]) chalk[b]++ // the ritual refuses its own
    if (!x.hollow[s] && v !== null && x.alive[v]) guarded[v] = true // a Hollow's vigil counts for nothing
  }
  let top = -1, best = 0
  for (let t = 0; t < n; t++) if (x.alive[t] && (top < 0 || chalk[t] > best)) { top = t; best = chalk[t] } // a tie keeps the earlier seat, as on chain
  const ready = top >= 0 && best > 0 && x.altar >= x.need
  const ward = ready && x.ward[top], stop = ward || (top >= 0 && guarded[top])
  return { victim: ready && !stop ? top : null, held: ready && stop, shattered: ward ? top : null }
}
