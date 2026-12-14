// Verify a sealed Hollowmere game from the command line, as the ?verify= page does: public RPC + Zama's KMS, no wallet.
//   node --experimental-strip-types tools/verify.ts           lists games the contract has ended
//   node --experimental-strip-types tools/verify.ts 42        verifies game #42
//   node --experimental-strip-types tools/verify.ts all       verifies every game on the contract (what /?proof shows)
import { readFileSync } from 'node:fs'
import { ethers } from 'ethers'
import ABI from '../src/chain/Hollowmere.abi.json' with { type: 'json' }
import { verifyGame, verifyAll, contracts } from '../src/verify.ts'

const info = JSON.parse(readFileSync(new URL('../public/chain.json', import.meta.url), 'utf8'))
const id = process.argv[2]
if (id === 'all') {
  const all = []
  for (const x of contracts(info)) all.push(...await verifyAll(x, s => console.log(s)))
  const bad = all.filter(r => r.checks.some(k => k.ok === false))
  for (const r of all) console.log(`${r.checks.some(k => k.ok === false) ? '✗' : r.roles ? '✓' : '·'} game #${r.id}: ${r.n} seats, ${r.verdicts.length} verdicts, ${r.winner ?? 'not ended on chain'}`)
  console.log(`${all.length} games, ${all.reduce((a, r) => a + r.verdicts.length, 0)} verdicts proven, ${all.filter(r => r.roles).length} ended and replayed, ${bad.length} mismatches`)
  process.exit(bad.length ? 1 : 0)
} else if (!id) {
  const p = new ethers.JsonRpcProvider(info.rpc, info.chainId, { staticNetwork: true }), c = new ethers.Contract(info.hollowmere, ABI, p)
  const to = await p.getBlockNumber(), t0 = c.interface.getEvent('GameOver')!.topicHash, out: string[] = []
  for (let b = Math.max(0, to - 40000); b <= to; b += 5000) for (const l of await p.getLogs({ address: info.hollowmere, topics: [t0], fromBlock: b, toBlock: Math.min(to, b + 4999) })) {
    const e = c.interface.parseLog(l)!; out.push(`#${e.args.id} (${['', 'Keepers', 'Hollow'][Number(e.args.winner)]} won)`)
  }
  console.log(out.length ? `Games the contract ended recently: ${out.join(', ')}` : 'No ended games in the last ~40,000 blocks.')
} else {
  const r = await verifyGame(info, Number(id), s => console.log(s))
  for (const k of r.checks) console.log(`${k.ok === true ? '✓' : k.ok === false ? '✗' : '·'} ${k.text}${k.tx ? `  https://sepolia.etherscan.io/tx/${k.tx}` : ''}`)
  process.exit(r.checks.some(k => k.ok === false) ? 1 : 0)
}
