/** Integration: the real client (the code the browser and the bot runner use) against a running local FHEVM node
 *  with Hollowmere deployed. Start it with `npm run chain` (or this whole suite skips). */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { ethers } from 'ethers'
import { Seat, type ChainInfo } from '../src/chain/client.ts'

const file = new URL('../public/chain.json', import.meta.url)
const info: ChainInfo | null = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null
const up = info?.rpc ? await new ethers.JsonRpcProvider(info.rpc).getBlockNumber().then(() => true, () => false) : false
import { fund } from '../src/chain/fund.ts'

export async function table(n = 9, hollow = 2, need = 2) {
  const p = new ethers.JsonRpcProvider(info!.rpc)
  const ws = [...Array(n)].map(() => ethers.Wallet.createRandom().connect(p) as unknown as ethers.Wallet) // fresh keys per seat
  await fund(p, ws.map(w => w.address))
  const seats = await Promise.all(ws.map(w => Seat.open(info!, w)))
  const id = await seats[0].create(ws.map(w => w.address), hollow, need, 3, 600)
  for (const s of seats) s.id = id
  const roles: boolean[] = []
  for (const s of seats) roles.push(await s.myRole())
  return { seats, roles, H: roles.flatMap((r, i) => r ? [i] : []), K: roles.flatMap((r, i) => r ? [] : [i]) }
}

test('chain: each seat decrypts only its own role; a Hollow sees its partners', { skip: !up && 'no local FHEVM node (npm run chain)' }, async () => {
  const { seats, roles, H, K } = await table()
  assert.equal(H.length, 2)
  assert.deepEqual(await seats[H[0]].myMates(), H)
  assert.deepEqual(await seats[K[0]].myMates(), [])
  // seat K[0] asking for H[0]'s role handle is refused by the ACL
  const h = await seats[K[0]].c.roleHandle(seats[0].id, H[0])
  await assert.rejects(seats[K[0]]['decrypt']([h]))
  assert.equal(roles.filter(Boolean).length, 2)
})

test('chain: a full day and night from separate wallets, outcomes proven by the KMS', { skip: !up && 'no local FHEVM node (npm run chain)' }, async () => {
  const { seats, H, K } = await table()
  for (const [i, s] of seats.entries()) await s.sendDay({ slate: i === K[0] ? K[2] : K[0], candles: H.includes(i) ? 1 : 0, botch: true })
  const day = await seats[5].closeDay()
  const { tx: _tx, ...dayOut } = day
  assert.deepEqual(dayOut, { banished: K[0], botches: 2, over: 'none' }) // the banished guest's role stays sealed until the Chronicle
  const st = await seats[0].state()
  for (const [i, s] of seats.entries()) if ((st.alive >> i) & 1) await s.sendNight(H.includes(i) ? { blade: K[1] } : { vigil: K[3] })
  const night = await seats[2].closeNight()
  const { tx: _ntx, ...nightOut } = night
  assert.deepEqual(nightOut, { victim: K[1], held: false, over: 'none' })
})
