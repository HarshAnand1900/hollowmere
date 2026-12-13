import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ROOMS, ROOM, COLS, ROWS, T, FLOOR, grid, areaGrid, findPath, randomPointIn, propDist, tableSeat, solidAt, slide, LINKS, idx, bedSpot, ALL, type Access } from '../src/world.ts'
import { mulberry32 } from '../src/engine.ts'

const start = randomPointIn('hall', mulberry32(1))
const noSecret: Access = { open: () => true, secret: false }
const day1: Access = { open: f => f === 1, secret: false }

test('every floor tile on every floor is reachable from the hall; the Turret only with the secret', () => {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (grid[idx(x, y)] !== FLOOR) continue
    const px = x * T + T / 2, py = y * T + T / 2
    if (px === start.x && py === start.y) continue
    assert.ok(findPath(start.x, start.y, px, py, ALL).length > 0, `tile ${x},${y} (${areaGrid[idx(x, y)]}) cut off`)
    if (areaGrid[idx(x, y)] === 'turret') assert.equal(findPath(start.x, start.y, px, py, noSecret).length, 0, `turret tile ${x},${y} reachable without the secret`)
  }
})

test('on day 1 only the ground floor is reachable', () => {
  for (const r of ROOMS) {
    const p = randomPointIn(r.id, mulberry32(3))
    assert.equal(findPath(start.x, start.y, p.x, p.y, day1).length > 0, r.floor === 1 && r.id !== 'hall' ? true : r.id === 'hall' ? true : false, r.id)
  }
})

test('every link sits on open floor with an open exit, and pairs share a group', () => {
  for (const l of LINKS) {
    assert.equal(grid[idx(l.x, l.y)], FLOOR, `link ${l.group} at ${l.x},${l.y}`)
    assert.equal(grid[idx(l.ex, l.ey)], FLOOR, `exit of ${l.group} at ${l.ex},${l.ey}`)
    assert.ok(LINKS.filter(o => o.group === l.group).length >= 2)
  }
})

test('every prop has floor next to it, inside its room', () => {
  for (const r of ROOMS) {
    const ok = [...Array(800)].some((_, i) => { const p = randomPointIn(r.id, mulberry32(i)); return propDist(r, p.x, p.y) < T * 1.2 })
    assert.ok(ok, `${r.id} prop has no floor next to it`)
  }
})

test('table seats and beds are open floor and a guest there can still walk', () => {
  const spots = [...Array(15)].flatMap((_, i) => [tableSeat(i, 15), tableSeat(i, 8), bedSpot(i)])
  for (const s of spots) {
    for (const [dx, dy] of [[-13, -13], [13, -13], [-13, 13], [13, 13]]) assert.ok(!solidAt(s.x + dx, s.y + dy, ALL), `spot ${s.x},${s.y} overlaps furniture`)
    const moved = [[4, 0], [-4, 0], [0, 4], [0, -4]].some(([dx, dy]) => { const p = slide(s.x, s.y, dx, dy, 13, ALL); return p.x !== s.x || p.y !== s.y })
    assert.ok(moved, `spot ${s.x},${s.y} is stuck`)
  }
  assert.ok(propDist(ROOM.hall, tableSeat(0, 8).x, tableSeat(0, 8).y) > 10)
})

test('every curio can be walked up to, and both Flood stations are reachable without the Hollow passages', async () => {
  const { CURIOS } = await import('../src/world.ts')
  const { FLOOD_AT } = await import('../src/engine.ts')
  for (const c of CURIOS) {
    const near = [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, 1]].some(([dx, dy]) => grid[idx(c.x + dx, c.y + dy)] === FLOOR
      && findPath(start.x, start.y, (c.x + dx + 0.5) * T, (c.y + dy + 0.5) * T, noSecret).length > 0)
    assert.ok(near, `curio ${c.id} has no open tile beside it`)
  }
  for (const st of Object.values(FLOOD_AT)) {
    const p = randomPointIn(st.area, mulberry32(3))
    assert.ok(findPath(start.x, start.y, p.x, p.y, noSecret).length > 0, `${st.area} cut off for Keepers`)
  }
})
