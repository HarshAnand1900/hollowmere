import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Game, openRooms, CHAPTERS, BELLS, ROOM_NAME, spokenAlibi, FLOOD_COST } from '../src/engine.ts'

/** Plays one full game with "you" acting at random. Returns the finished game. */
export function play(seed: number, check = true, chapter = 2, seats?: number) {
  const g = new Game(seed, { chapter, seats })
  g.start()
  g.beginDay()
  let steps = 0
  while (g.phase !== 'end') {
    if (check) assert.ok(++steps < 400, `seed ${seed} never ended`)
    else if (++steps > 400) break
    if (!g.you.alive) { if (g.phase === 'table') g.haunt(g.pick(g.bots).id); g.autoStep(); continue }
    if (g.phase === 'mission') g.mission(Math.floor(g.rand() * 4), g.you.traitor && g.rand() < 0.5)
    else if (g.phase === 'explore') {
      g.you.coins += 5
      g.wish()
      if (check) assert.equal(g.wish(), null) // only once a day
      const rooms = openRooms(g.day).filter(r => g.canSearch(r))
      for (const r of g.shuffle(rooms)) {
        if (!g.torches) break
        if (!g.canSearch(r) || (r === 'chapel' && g.day >= 3 && g.torches < 2)) continue
        if (r === 'wing') g.searchChamber(g.pick(g.bots).id, g.rand() < 0.8)
        else g.search(r, g.rand() < 0.8)
      }
      g.candle(g.pick(openRooms(g.day)))
      g.toTable()
    } else if (g.phase === 'table') {
      g.recap()
      const said = g.testimony()
      if (check) for (const x of said) assert.ok(x.text && g.players[x.target].alive && x.target !== x.who, 'testimony names a living other guest')
      const r = g.rand(), t = g.pick(g.bots).id
      g.ask(t, 'where'); g.ask(t, g.pick(['suspect', 'vote'] as const))
      if (check) assert.deepEqual(g.ask(t, 'where'), [], 'two questions per table')
      if (r < 0.15) g.silent(); else g.speak(r < 0.6 ? 'accuse' : 'defend', t, g.rand() < 0.5)
      if (check) assert.deepEqual(g.speak('accuse', t, false), [], 'one move per table')
      g.peekSlate()
      g.vote(g.rand() < 0.2 ? null : g.pick(g.bots).id)
    } else if (g.phase === 'night') {
      if (!g.you.traitor) g.nightChoice = g.pick([{ kind: 'sleep' }, { kind: 'vigil', target: g.pick(g.bots).id }, { kind: 'walk', seen: g.rand() < 0.3 }] as const)
      g.night(g.needsYourKill() ? g.pick(g.alive.filter(p => !p.traitor)).id : undefined)
    } else if (g.phase === 'breakfast') g.beginDay()
  }
  return g
}

test('random full games always end correctly, in every chapter', () => {
  for (let seed = 1; seed <= 600; seed++) {
    const ch = CHAPTERS[seed % 2]
    const g = play(seed, true, ch.n)
    assert.equal(g.players.length, ch.seats)
    const h = g.players.filter(p => p.traitor).length
    assert.ok(h === ch.hollow || (g.recruited && h === ch.hollow + 1), 'only one recruit can add a Hollow')
    const t = g.alive.filter(p => p.traitor).length
    assert.equal(g.winner, t === 0 || (ch.n === 1 && g.hoard >= g.fare) ? 'keepers' : 'hollow', `seed ${seed}`)
    if (g.winner === 'hollow') assert.ok(t >= g.alive.length - t)
    for (const log of g.logs) {
      if (log.mission) assert.ok(log.mission.progress <= log.mission.goal && log.mission.contributions + log.mission.saboteurs === g.players.filter(p => !p.out || p.out.day >= log.day).length)
      if (log.verdict && log.verdict !== 'banished') assert.ok(!log.cost && log.banished === null, 'a tie or blank majority costs nothing')
    }
    for (const log of g.logs) for (const p of g.players) {
      if (p.out && p.out.day < log.day) assert.equal(log.visits[p.id].length, 0, 'dead guests do not walk')
      if (p.out && p.out.day < log.day) assert.equal(log.votes[p.id], null, 'dead guests do not vote')
    }
    assert.ok(g.you.coins >= 0)
    assert.ok(g.hoard >= 0)
  }
})

test('the lobby picks 7 to 15 guests and the Hollow count follows', () => {
  for (const [seats, hollow] of [[4, 1], [5, 1], [6, 2], [7, 2], [8, 2], [9, 2], [10, 3], [12, 3], [13, 4], [15, 4]]) {
    const g = new Game(seats, { seats }); g.start()
    assert.equal(g.players.length, seats)
    assert.equal(g.players.filter(p => p.traitor).length, hollow)
    for (let seed = 1; seed <= 100; seed++) assert.ok(play(seed * 31 + seats, true, 2, seats).winner, `${seats} seats, seed ${seed}`)
  }
})

test('recruiting: once, only after a Hollow is banished, never handing over the game', () => {
  let joined = 0, offered = 0
  for (let seed = 1; seed <= 1500; seed++) {
    const g = new Game(seed, { seats: 8 }); g.start(); g.beginDay()
    for (let i = 0; i < 400 && !g.winner; i++) {
      if (g.phase === 'table') g.vote(g.pick(g.bots).id)
      else if (g.phase === 'night') {
        const before = g.players.filter(p => p.traitor).length, could = g.canRecruit
        if (g.you.traitor && g.you.alive && could && g.rand() < 0.5) g.night(undefined, { recruit: g.pick(g.alive.filter(p => !p.traitor)).id })
        else if (g.needsYourKill()) g.night(g.pick(g.alive.filter(p => !p.traitor)).id)
        else g.night(undefined, { join: g.rand() < 0.5 })
        const after = g.players.filter(p => p.traitor).length
        if (after > before) { joined++; assert.ok(could && g.logs.some(l => l.banished !== null && l.day < g.day + 1 && g.players[l.banished].out?.how === 'banished' && l.banished !== null), 'recruit only when allowed'); assert.ok(!g.winner || g.winner === 'keepers', 'a recruit never wins it outright') }
        if (g.recruited) offered++
      } else g.autoStep()
    }
    assert.ok(g.players.filter(p => p.traitor).length <= 3)
  }
  assert.ok(joined > 0 && offered > 0, `recruiting happened (${joined} joined)`)
})

test('balance: with every seat played by the bots’ minds, Keepers win 40-60% at every table size', () => {
  for (const seats of [7, 8, 9, 10, 11, 12, 13, 14, 15]) {
    let keep = 0; const N = 600
    for (let seed = 1; seed <= N; seed++) {
      const g = new Game(seed * 7919 + seats, { seats, chapter: 1 }); g.start(); g.humans = [] // your seat joins the bots: no weak link
      for (let i = 0; i < 300 && !g.winner; i++) {
        if (g.phase === 'letter' || g.phase === 'breakfast') g.beginDay()
        else if (g.phase === 'mission') g.mission(1 + Math.floor(g.rand() * 3))
        else if (g.phase === 'explore') g.toTable()
        else if (g.phase === 'table') g.vote(null)
        else if (g.phase === 'night') g.night(undefined)
      }
      if (g.winner === 'keepers') keep++
    }
    const pct = keep / N * 100
    assert.ok(pct >= 40 && pct <= 60, `${seats} guests: Keepers win ${pct.toFixed(1)}%`) // tools/balance.ts tunes candles and the bar for this
  }
})

test('claims: Keepers only muddle bells, and only the Hollow ever claim a sealed room', () => {
  let sealedLies = 0
  for (let seed = 1; seed <= 400; seed++) {
    const g = new Game(seed, { seats: 8, chapter: 2 }); g.start()
    for (let i = 0; i < 200 && !g.winner; i++) {
      if (g.phase === 'letter' || g.phase === 'breakfast') g.beginDay()
      else if (g.phase === 'mission') g.mission(g.rand() < 0.5 ? 0 : 2)
      else if (g.phase === 'explore') g.toTable(g.rand())
      else if (g.phase === 'table') { for (const b of g.bots.filter(p => p.alive).slice(0, 2)) g.ask(b.id, 'where'); g.vote(g.pick(g.bots).id) }
      else if (g.phase === 'night') g.night(g.needsYourKill() ? g.pick(g.alive.filter(p => !p.traitor)).id : undefined)
    }
    for (const c of g.claims) {
      const liar = g.players[c.who]
      // a Keeper never invents a room: a false alibi is only a muddled bell, a room they really visited that day
      if (c.witness === undefined && !liar.traitor && !c.truth) assert.ok(c.who === c.about && g.logs.find(l => l.day === c.day)!.slots[c.who].includes(c.room), `seed ${seed}: Keeper ${liar.name} invented ${c.room}`)
      if (g.logs.find(l => l.day === c.day)!.sealed.includes(c.room)) { assert.ok(liar.traitor || c.witness !== undefined, `seed ${seed}: a Keeper claimed sealed ${c.room}`); sealedLies++ }
    }
  }
  assert.ok(sealedLies > 0, 'the sealed-room tell should happen sometimes')
})

test('the bell needs a majority, chapters have their own rules, practice picks your role', () => {
  const g = new Game(3, { seats: 7, chapter: 1 }); g.start('hollow')
  assert.ok(g.you.traitor && g.players.filter(p => p.traitor).length === g.hollowCount)
  const k = new Game(4, { seats: 7 }); k.start('keeper'); assert.ok(!k.you.traitor)
  g.beginDay(); g.mission(2)
  const early = g.bellVotes(0.05), late = g.bellVotes(1)
  assert.ok(early.yes < early.need && late.yes >= late.need)
  // the Ferry: a full Hoard sails the Keepers home at dawn
  const f = new Game(5, { seats: 6, chapter: 1 }); f.start('keeper'); f.beginDay(); f.mission(2); f.toTable()
  f.vote(null); f.hoard = f.fare
  if (f.phase === 'night') { f.night(); assert.equal(f.winner, 'keepers') }
  // the Drowning floods the cellars from day 3
  assert.ok(openRooms(3, 3).every(r => !openRooms(3, 0).includes(r) || !['crypt', 'wine', 'dungeon', 'vault'].includes(r)))
})

test('secret sabotage stays secret: the bots only ever see the count', () => {
  const rise = (sabotage: boolean) => {
    let sum = 0, n = 0
    for (let seed = 1; seed <= 500; seed++) {
      const g = new Game(seed, { seats: 7, chapter: 2 }); g.start('hollow'); g.beginDay()
      const keep = g.bots.filter(b => !b.traitor), before = keep.map(b => g.sus[b.id][0])
      g.mission(2, sabotage)
      keep.forEach((b, i) => { sum += g.sus[b.id][0] - before[i]; n++ })
    }
    return sum / n
  }
  const honest = rise(false), saboteur = rise(true)
  // a sabotaged mission makes Keepers a little twitchy at random; it must not point at you more than chance
  assert.ok(saboteur - honest < 0.05, `sabotage leaked: +${(saboteur - honest).toFixed(3)} suspicion on you`)
})

test('a Hollow night without blood still does something: forge, listen, hide a candle', () => {
  const toNight = (seed: number): Game => {
    const g = new Game(seed, { seats: 7, chapter: 2 }); g.start('hollow'); g.beginDay()
    g.mission(2, false); g.toTable(); g.vote(null)
    if (g.phase !== 'night' || !g.you.alive || g.ritualReady) return toNight(seed + 100) // banished, or the altar is ready: try another evening
    return g
  }
  let g = toNight(5); const k = g.alive.find(p => !p.traitor)!
  g.night(undefined, { forge: k.id })
  assert.ok(g.forged.has(k.id)); assert.ok(g.nightNote.some(l => l.includes('forged letter')))
  g = toNight(6); g.night(undefined, { listen: g.alive.find(p => !p.traitor)!.id })
  assert.ok(g.nightNote.some(l => l.includes('mutter')))
  g = toNight(7); const lit = g.lit; g.night(undefined, { keep: true })
  assert.equal(g.carry, Math.min(1, lit) + 1) // a failed ritual keeps one candle, plus the one you hid
})

test('hooded partners: the altar vote, a split spares everyone, the blade refuses its own', () => {
  let split = 0, refused = 0, killed = 0
  for (let seed = 1; seed <= 300; seed++) {
    const g = new Game(seed, { seats: 10, chapter: 2 }); g.start('hollow')
    assert.equal(g.knownPartners().length, 0, 'the letter names nobody')
    assert.equal(new Set(g.players.filter(p => p.traitor).map(p => g.sigil.get(p.id))).size, 3, 'each Hollow has its own sigil')
    for (let i = 0; i < 200 && !g.winner; i++) {
      if (g.phase === 'letter' || g.phase === 'breakfast') g.beginDay()
      else if (g.phase === 'mission') g.mission(2)
      else if (g.phase === 'explore') { g.log.candles.forEach(c => c.state = 'taken'); g.toTable() }
      else if (g.phase === 'table') g.vote(null)
      else if (g.phase === 'night') {
        if (!g.needsYourKill()) { g.night(); continue }
        const bots = g.altarVotes(), pick = g.pick(g.alive.filter(p => !p.isYou)), before = g.alive.length
        g.night(pick.id)
        if (pick.traitor) { refused++; assert.ok(g.known.has(pick.id), 'chalking a partner unmasks them'); assert.ok(pick.alive) }
        const votes = [...bots.map(b => b.target), ...(pick.traitor ? [] : [pick.id])]
        const tally = new Map<number, number>(); for (const t of votes) tally.set(t, (tally.get(t) ?? 0) + 1)
        const best = Math.max(...tally.values()), tie = [...tally.values()].filter(c => c === best).length > 1
        if (tie) { split++; assert.equal(g.alive.length, before, 'a split chalk kills nobody') }
        else if (g.alive.length < before) killed++
      }
    }
  }
  assert.ok(split > 0 && refused > 0 && killed > 0, `split ${split}, refused ${refused}, killed ${killed}`)
})

test('a Hollow carries candles to the altar; room tasks fill the Hoard at dusk', () => {
  const g = new Game(3, { seats: 9, chapter: 1 }); g.start('hollow'); g.beginDay(); g.startDay()
  assert.equal(g.phase, 'explore')
  const before = g.lit
  g.candle(g.log.candles[0].room)
  assert.equal(g.held, 1); assert.equal(g.lit, before) // in the pocket, not on the altar
  assert.equal(g.placeHeld(), 1); assert.equal(g.lit, before + 1)
  const hoard = g.hoard; g.toTable()
  assert.equal(g.phase, 'table'); assert.ok(g.hoard > hoard); assert.ok(!g.log.cost)
})

test('bell ledgers count signatures, never names; a read ledger alone proves nothing, but too many claimants raise a dispute', () => {
  let vanished = 0, disputes = 0
  for (let seed = 1; seed <= 200; seed++) {
    const g = new Game(seed, { seats: 9, chapter: 1 }); g.start('keeper'); g.beginDay(); g.startDay()
    g.ringBell(); g.ringBell()
    assert.equal(g.bell, 2)
    const room = g.log.slots[1][0] ?? g.log.slots[1][1]
    if (!room) continue
    const lines = g.ledger(room)
    assert.equal(lines.length, 2)
    for (const l of lines) assert.ok(!g.players.some(p => !p.isYou && l.includes(p.name)), `a ledger named a guest: ${l}`)
    for (const c of g.log.candles) if (c.state === 'taken') { vanished++; assert.ok(g.at(c.room, c.bell!).some(id => g.players[id].traitor)) }
    // a Hollow claims a room it never entered: the ledger alone proves nothing
    const t = g.bots.find(p => p.traitor)!, fake = (['library', 'kitchen', 'music', 'crypt'] as const).find(r => !g.log.slots[t.id].includes(r))!
    g.ledger(fake)
    assert.equal(g.caught({ day: g.day, who: t.id, about: t.id, room: fake, bell: 0, truth: false }), g.log.mine[g.seat][0].length > 0 && g.log.mine[g.seat][0].includes(fake))
    // ...but if more guests claim it than signed, the table has a dispute to argue over
    if (!g.log.smudged.includes(`${fake}:0`) && g.at(fake, 0).length === 0) {
      g.claims.push({ day: g.day, who: t.id, about: t.id, room: fake, bell: 0, truth: false })
      assert.ok(g.disputes().some(d => d.room === fake && d.bell === 0 && d.who.includes(t.id))); disputes++
    }
  }
  assert.ok(vanished > 20, `candles vanished ${vanished}`); assert.ok(disputes > 50, `disputes ${disputes}`)
})

test('multiplayer: two people share one game; slates and nights wait for both; a saved game rolls on identically', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const g = new Game(seed, { seats: 9 })
    const b = g.join('Bea')!
    assert.ok(b > 0 && g.isHuman(b) && g.players[b].name === 'Bea')
    g.start()
    g.beginDay(); g.startDay()
    // each person walks and reads their own ledger
    g.as(0, () => g.here('library')); g.as(b, () => g.here('kitchen'))
    g.ringBell()
    assert.ok(g.at('library', 0).includes(0) && g.at('kitchen', 0).includes(b))
    g.as(b, () => g.ledger('kitchen'))
    assert.deepEqual(g.log.read[b], ['kitchen']); assert.deepEqual(g.log.read[0], [])
    g.as(0, () => { g.torches = 1 }); assert.equal(g.L[b].torches, 3) // torches are per person
    g.toTable(1)
    // the slates turn only when both have chalked
    const pick = (s: number) => g.alive.find(p => p.id !== s)!.id
    assert.equal(g.as(0, () => g.vote(pick(0))), undefined)
    assert.equal(g.phase, 'table')
    const out = g.as(b, () => g.vote(pick(b)))
    assert.notEqual(out, undefined)
    if (g.phase === 'end') continue
    assert.equal(g.phase, 'night')
    // the night waits for every living person
    const live = g.humans.filter(h => g.players[h].alive)
    const first = live[0], kill = (s: number, x = g) => x.players[s].traitor && x.ritualReady ? x.alive.find(p => !p.traitor)!.id : undefined // read the game it plays on
    if (live.length === 2) { assert.equal(g.as(first, () => g.night(kill(first))), false); assert.equal(g.phase, 'night') }
    const copy = Game.load(g.save())
    assert.equal(Game.load(g.save()).rand(), Game.load(g.save()).rand()) // same dice
    const moves = live.slice(live.length === 2 ? 1 : 0).map(s => [s, kill(s)] as const)
    for (const [s, k] of moves) g.as(s, () => g.night(k))
    for (const [s, k] of moves) copy.as(s, () => copy.night(k))
    assert.ok(['breakfast', 'end'].includes(g.phase))
    assert.equal(copy.save(), g.save()) // a replica given the same moves stays identical
    for (const h of live) assert.ok(Array.isArray(g.L[h].nightNote))
  }
})

test('AI minds: valid choices steer talk, slates and the blade; invalid ones change nothing', () => {
  const g = new Game(7, { seats: 9, chapter: 1 }); g.start('keeper'); g.beginDay(); g.startDay(); g.toTable()
  const k = g.brief('keeper'), h = g.brief('hollow')
  assert.ok(k.guests.length && h.guests.length && k.guests.every(x => !h.guests.some(y => y.name === x.name)))
  assert.ok(!k.guests.some(x => x.notes.some(n => n.includes('Hollow.'))), 'Keeper briefs never carry Hollow secrets')
  const keeper = g.log.talk.find(x => !g.players[x.who].traitor && !x.strong)!, hollow = g.bots.find(b => b.traitor)!
  const victim = g.bots.find(b => !b.traitor && b.id !== keeper.who)!, sus = g.players.find(p => p.alive && p.id !== keeper.who && p.id !== 0)!
  g.mind(g.day, 'keeper', [
    { id: keeper.who, say: `I keep thinking about ${sus.name}, honestly.`, suspect: sus.id, vote: sus.id, thought: 'quiet all day' },
    { id: hollow.id, say: 'not mine to play', suspect: sus.id, vote: sus.id, thought: '' }, // wrong side: ignored
    { id: keeper.who + 100, say: 'ghost', suspect: 0, vote: null, thought: '' }, // no such guest: ignored
  ])
  assert.equal(keeper.text, `I keep thinking about ${sus.name}, honestly.`); assert.ok(keeper.ai)
  const other = g.log.talk.find(x => !g.players[x.who].traitor && !x.strong && x !== keeper)
  if (other) { const was = other.text; g.mind(g.day, 'keeper', [{ id: other.who, say: `I saw ${sus.name} in the Kitchen, I swear.`, suspect: sus.id, vote: null, thought: '' }]); assert.equal(other.text, was, 'an invented sighting is refused') }
  assert.equal(g.lean[keeper.who], sus.id); assert.equal(g.lean[hollow.id], undefined)
  g.mind(g.day, 'hollow', [], g.players.find(p => p.traitor && p.id !== hollow.id)?.id ?? hollow.id) // a partner is never the victim
  assert.equal(g.mindKill, null)
  g.mind(g.day, 'hollow', [], victim.id); assert.equal(g.mindKill, victim.id)
  g.mind(g.day - 1, 'hollow', [], sus.id); assert.equal(g.mindKill, victim.id) // a stale day's answer is dropped
  const r = g.vote(null)
  if (r !== undefined && g.phase === 'night' && victim.alive) assert.ok(g.altarVotes().every(v => v.target === victim.id)) // a banished victim can't be the target
  assert.ok(!g.save().includes('undefined'))
})

test('AI minds plan the morning: rooms, shadowing, botching, focus; a bot vigil turns the blade', () => {
  const g = new Game(11, { seats: 9, chapter: 1 }); g.start('keeper'); g.beginDay(); g.startDay()
  const k = g.dawnBrief('keeper'), h = g.dawnBrief('hollow')
  assert.equal(k.candles.length, 0, 'Keepers are not told where candles burn'); assert.ok(h.candles.length)
  const keepers = g.bots.filter(b => !b.traitor), hol = g.bots.filter(b => b.traitor)
  const [a, b2] = keepers, H = hol[0]
  g.dayPlan(g.day, 'hollow', [{ id: H.id, rooms: [h.candles[0], 'No Such Room'], follow: null, focus: a.id, botch: false, thought: 'lie low' }])
  assert.equal(g.log.visits[H.id].length, 1); assert.equal(g.reason[H.id], a.id); assert.equal(g.botch[H.id], false)
  g.dayPlan(g.day, 'keeper', [
    { id: a.id, rooms: [], follow: H.id, focus: H.id, thought: 'watch them' },
    { id: b2.id, rooms: [k.rooms[0], k.rooms[0], k.rooms[1]], follow: null, focus: null, thought: '' },
    { id: H.id, rooms: [k.rooms[2]], follow: null, focus: null, thought: 'wrong side' },
  ])
  assert.ok(g.log.slots[a.id].filter((r, i) => r === g.log.slots[H.id][i]).length >= BELLS - 1, 'a shadow tails its target for all but at most one bell'); assert.equal(g.log.visits[b2.id].length, 2)
  assert.equal(g.log.visits[H.id].length, 1, 'the Keeper call cannot move a Hollow')
  g.ringBell(); const before = JSON.stringify(g.log.slots); g.dayPlan(g.day, 'keeper', [{ id: b2.id, rooms: [k.rooms[3]], follow: null, focus: null, thought: '' }])
  assert.equal(JSON.stringify(g.log.slots), before, 'no replanning once the bells ring')
  // night: every Keeper bot guards the same guest, so the one on vigil turns the blade
  g.toTable(); const victim = keepers[2]
  g.mind(g.day, 'keeper', keepers.map(x => ({ id: x.id, say: '', suspect: H.id, vote: null, thought: '', guard: victim.id })))
  g.mind(g.day, 'hollow', [], victim.id, null)
  assert.equal(g.recruitPick, null)
  assert.ok(Object.values(g.guards).every(t => t === victim.id))
})

test('the Hollow minds’ victim dies on a ritual night (all-bot Hollow)', () => {
  let checked = 0
  for (let seed = 1; seed <= 40; seed++) { // night one can kill now, so more games end before day 2
    const g = new Game(seed, { seats: 9, chapter: 1 }); g.start('keeper')
    for (let d = 0; d < 2 && g.phase !== 'end'; d++) {
      g.beginDay(); g.startDay(); g.toTable()
      const victim = g.bots.find(b => !b.traitor)
      if (d === 1 && victim) { g.carry = 10; g.mind(g.day, 'hollow', [], victim.id) }
      if (g.vote(null) === undefined || g.phase !== 'night') break
      if (d === 1 && victim && !g.players[victim.id].alive) break // banished at the table: the pick no longer stands
      g.night()
      if (d === 1 && victim && g.players[victim.id].alive === false) checked++
      else if (d === 1 && victim && g.log.murdered !== null && !g.log.blocked && !g.recruited && g.players[g.log.murdered].out?.how === 'murdered') assert.fail(`seed ${seed}: ${g.log.murdered} died, not ${victim.id}`)
    }
  }
  assert.ok(checked > 10, `only ${checked} ritual nights`)
})

test('your alibi: the truth goes unchallenged, a lie gets called out by a witness, and only once a day', () => {
  let called = 0
  for (let seed = 1; seed <= 30; seed++) {
    const g = new Game(seed, { chapter: 2 })
    g.start(); g.beginDay()
    while (g.phase !== 'explore' && g.phase !== 'end') { if (g.phase === 'mission') g.mission(0, false); else g.autoStep() }
    if (g.phase !== 'explore') continue
    g.toTable()
    if (g.phase !== 'table') continue
    // put you somewhere known at bell 1, then claim a room a bot was in at that bell
    const bot = g.bots.find(b => b.alive && g.log.slots[b.id][0] && !(b.traitor && g.you.traitor))
    if (!bot) continue
    const room = g.log.slots[bot.id][0]!
    g.log.mine[g.seat][0] = [g.alibiRooms().find(r => r !== room && !g.bots.some(b => g.log.slots[b.id][0] === r))!]
    const lines = g.giveAlibi([room, null, null, null])
    assert.equal(g.claims.find(c => c.who === g.seat && c.bell === 0)?.truth, false)
    assert.deepEqual(g.giveAlibi([room, null, null, null]), [], 'only once a day')
    if (lines.length) called++
  }
  assert.ok(called >= 20, `a witness called out the lie in only ${called} games`)
  // telling the truth draws no callout
  const g = new Game(3, { chapter: 2 }); g.start(); g.beginDay()
  while (g.phase !== 'explore') { if (g.phase === 'mission') g.mission(0, false); else g.autoStep() }
  g.toTable()
  const truth = [0, 1, 2].map(b => g.log.mine[g.seat][b]?.[0] ?? null)
  assert.deepEqual(g.giveAlibi(truth), [])
})

test('hatch sightings: a Keeper who saw a Hollow use a hatch names them at the table; a Hollow covers its partner', () => {
  let named = 0, tried = 0
  for (let seed = 1; seed <= 20; seed++) {
    const g = new Game(seed, { chapter: 2 })
    g.start(); g.beginDay()
    while (g.phase !== 'explore' && g.phase !== 'end') { if (g.phase === 'mission') g.mission(0, false); else g.autoStep() }
    if (g.phase !== 'explore') continue
    const hollow = g.bots.filter(b => b.alive && b.traitor), keeper = g.bots.find(b => b.alive && !b.traitor && b.id !== g.silenced)
    if (!hollow.length || !keeper) continue
    tried++
    assert.ok(g.sawHatch(keeper.id, hollow[0].id, 'kitchen'))
    assert.equal(g.sawHatch(keeper.id, hollow[0].id, 'kitchen'), false, 'once a day per pair')
    if (hollow[1]) assert.equal(g.sawHatch(hollow[1].id, hollow[0].id, 'kitchen'), false, 'partners cover')
    g.toTable()
    const line = g.testimony().find(x => x.who === keeper.id)
    if (line && line.target === hollow[0].id && line.strong && /hatch/.test(line.text)) named++
  }
  assert.ok(tried >= 10 && named === tried, `named ${named} of ${tried}`)
})

test('seen deeds: a Keeper bot who saw a stab or the sluice chain grows sure of it and says what it saw', () => {
  for (const [what, word] of [['stab', /blade/], ['flood', /sluice/]] as const) {
    let named = 0, tried = 0
    for (let seed = 1; seed <= 20; seed++) {
      const g = new Game(seed, { chapter: 2 })
      g.start(); g.beginDay()
      while (g.phase !== 'explore' && g.phase !== 'end') { if (g.phase === 'mission') g.mission(0, false); else g.autoStep() }
      if (g.phase !== 'explore') continue
      const hollow = g.bots.find(b => b.alive && b.traitor), keeper = g.bots.find(b => b.alive && !b.traitor && b.id !== g.silenced)
      if (!hollow || !keeper) continue
      tried++
      const before = g.sus[keeper.id][hollow.id]
      assert.ok(g.sawHatch(keeper.id, hollow.id, 'kitchen', what))
      assert.ok(g.sus[keeper.id][hollow.id] >= before + 4, 'the witness is sure')
      g.toTable()
      const line = g.testimony().find(x => x.who === keeper.id)
      if (line && line.target === hollow.id && line.strong && word.test(line.text)) named++
    }
    assert.ok(tried >= 10 && named === tried, `${what}: named ${named} of ${tried}`)
  }
})

test('sealed games: roles come from the deal, the chain verdict decides banish and blade, and nothing kills off chain', () => {
  const g = new Game(7, { chapter: 2, seats: 9 })
  const dealt = [false, true, false, false, true, false, false, false, false]
  g.sealed = true
  g.start(undefined, dealt)
  assert.deepEqual(g.players.map(p => p.traitor), dealt)
  assert.throws(() => new Game(8, { chapter: 2, seats: 9 }).start(undefined, [true, true, true, false, false, false, false, false, false]), /bad deal/)
  g.beginDay()
  while (g.phase !== 'explore') { if (g.phase === 'mission') g.mission(0, false); else g.autoStep() }
  g.toTable()
  const b = g.ballots(3)
  assert.equal(b[0], 3)
  const moves = g.dayMoves(b)
  assert.equal(Object.keys(moves).length, g.alive.length)
  assert.ok(Object.entries(moves).every(([id, m]) => !m.botch || g.players[+id].traitor), 'only the Hollow botch')
  g.chainVerdict = 5 // whatever the engine counted, the contract's verdict stands
  const out = g.vote(3)
  assert.equal(out?.id, 5)
  assert.equal(g.players[5].alive, false)
  if (g.phase === 'night') {
    assert.equal(g.canRecruit, false)
    const n = g.nightMoves()
    assert.ok(Object.entries(n).every(([id, m]) => m.blade === null || g.players[+id].traitor))
    g.chainNight = { victim: 2, held: false }
    g.night()
    assert.equal(g.players[2].alive, false)
    assert.equal(g.log.murdered, 2)
  }
})

test('the Flood: only a Hollow starts it, once a day; both stations in time hold it, otherwise the Hoard loses coins', () => {
  const g = new Game(5, { chapter: 2, seats: 9 })
  g.start(undefined, [false, true, false, false, true, false, false, false, false])
  g.day = 2; g.phase = 'explore'; g.hoard = 100
  assert.equal(g.startFlood(0, 0), false, 'a Keeper cannot')
  assert.equal(g.startFlood(1, 0), true)
  assert.equal(g.startFlood(4, 1), false, 'one at a time, once a day')
  assert.equal(g.fixFlood('sluice', 10), false)
  assert.equal(g.fixFlood('sluice', 11), false, 'the same station twice does not count')
  assert.equal(g.tickFlood(30), 'rising')
  assert.equal(g.fixFlood('rope', 40), true)
  assert.equal(g.flood, null)
  assert.equal(g.hoard, 100)
  g.day = 3
  assert.equal(g.startFlood(4, 100), true)
  g.fixFlood('rope', 120)
  assert.equal(g.tickFlood(161), 'flooded')
  assert.equal(g.hoard, 100 - FLOOD_COST)
  assert.match(g.findings[0].lines[0], /Cistern sluice/)
  assert.equal(g.tickFlood(170), 'none')
})

test('relics drawn on chain land in the castle: Ward, Vote Seal, Lantern, Silver', () => {
  const g = new Game(5, { chapter: 2, seats: 9 })
  g.start('keeper')
  const coins = g.you.coins
  assert.equal(g.relic(0), null, 'nothing found, nothing changes')
  assert.equal(g.relic(1)?.fx, 'shield'); assert.equal(g.you.shield, true)
  g.relic(2); assert.equal(g.items.seal, true)
  g.relic(3); assert.equal(g.items.relicLantern, true)
  g.relic(4); assert.equal(g.you.coins, coins + 15)
  assert.equal(g.findings.length, 4)
})

test('a bot line naming a guest who is not at this table is dropped', async () => {
  const { fits } = await import('../src/voice.ts')
  assert.equal(fits('I saw Clara near Theo', ['Theo', 'Mira']), false)
  assert.equal(fits('Theo again, really?', ['Theo']), true)
})

test('you can catch a lie from what you saw yourself, not only from ledgers', () => {
  const g = new Game(7, { chapter: 1, seats: 7 }), me = g.seat
  const slots = Array.from({ length: 7 }, () => [null, null, null] as (string | null)[])
  slots[3][1] = 'kitchen'; slots[4][1] = 'wine' // at bell 2 the witness stood in the Kitchen, the accused in the Wine Cellar
  const log = { day: 1, slots, mine: Array.from({ length: 7 }, () => [[], [], [], []]), read: [], readTo: [], smudged: [] }
  ;(g as any).logs = [log]
  const claim = { day: 1, who: 3, about: 4, room: 'tunnels', bell: 1, truth: false } as any
  assert.equal(g.caught(claim), false) // you saw nothing, read nothing
  log.mine[me][1] = ['kitchen'] as any // you stood in the Kitchen beside the witness
  assert.equal(g.caught(claim), true)
})

test('a bot line is not said twice until every line in its pool has been', () => {
  const g = new Game(5, { chapter: 1, seats: 7 }), used = new Set<number>(), opts = ['a', 'b', 'c', 'd']
  const first = Array.from({ length: 4 }, () => g.rotate(used, opts))
  assert.deepEqual([...first].sort(), opts)
  assert.ok(opts.includes(g.rotate(used, opts)) && used.size === 1, 'the pool starts over once empty')
})

test('a Hollow is never offered their partner’s lie to catch', () => {
  const g = new Game(4, { chapter: 1, seats: 7 }); g.start('hollow'); g.beginDay(); g.toTable()
  const mate = g.partners()[0].id, keeper = g.bots.find(b => !b.traitor)!.id
  for (const who of [mate, keeper]) g.claims.push({ day: g.day, who, about: g.seat, room: 'kitchen', bell: 0, truth: false } as any) // a lie about where you were
  assert.ok(g.lies().has(keeper), 'a Keeper’s lie is still yours to catch')
  assert.ok(!g.lies().has(mate), 'your partner’s is not')
})

test('in a sealed game the Ice House never reads a slate', () => {
  for (let s = 1; s <= 40; s++) {
    const g = new Game(s, { chapter: 1, seats: 7 }); g.start('keeper'); g.beginDay(); g.toTable(); g.vote(g.bots[0].id)
    if (g.phase === 'night') g.night()
    if (g.phase === 'end') continue
    g.beginDay(); if (g.phase === 'mission') g.mission(2, false); g.sealed = true; g.torches = 3
    if (!g.canSearch('icehouse')) continue
    const f = g.search('icehouse')
    assert.ok(!f.lines.join(' ').includes('chalked'), f.lines.join(' '))
    return
  }
  assert.fail('no seed reached the Ice House')
})

test('the verify page catches verdicts that disagree with the decrypted roles', async () => {
  const { checkRoles } = await import('../src/verify.ts')
  const roles = [false, false, false, true, false, false, true] // game #45 as the KMS decrypted it
  const v = [{ kind: 'day' as const, day: 1, seat: 6, extra: true, tx: '' }, { kind: 'night' as const, day: 1, seat: 0, extra: false, tx: '' }, { kind: 'day' as const, day: 2, seat: 3, extra: true, tx: '' }]
  assert.ok(checkRoles(roles, 2, v, 'keepers').every(c => c.ok), 'an honest game passes: both Hollow banished, Keepers win')
  assert.ok(checkRoles(roles, 2, v, 'hollow').some(c => c.ok === false), 'a wrong winner is caught')
  const late = [...v, { kind: 'night' as const, day: 2, seat: 1, extra: false, tx: '' }] // both Hollow were gone, yet a night ran
  assert.ok(checkRoles(roles, 2, late, 'keepers').some(c => c.ok === false), 'a game that should have ended is caught')
  assert.ok(checkRoles(roles, 3, [], 'hollow').some(c => c.ok === false), 'a wrong Hollow count is caught')
  // game #12: seats 4 and 6 dealt Hollow, seat 7 turned by the red letter mid-game; the Hollow won honestly on day 3
  const r12 = [false, false, false, true, false, true, true], d = (day: number, seat: number) => ({ kind: 'day' as const, day, seat, extra: false, tx: '' }), nt = (day: number, seat: number) => ({ kind: 'night' as const, day, seat, extra: false, tx: '' })
  const v12 = [d(1, 0), nt(1, 255), d(2, 5), nt(2, 2), d(3, 1)]
  assert.ok(checkRoles(r12, 2, v12, 'hollow').every(c => c.ok), 'a red-letter recruit is not read as Hollow from the deal')
})

test('a Keeper bot’s alibi is always true, so a caught lie is proof (play-tests banished a Keeper over a muddled bell)', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const g = new Game(seed, { chapter: 1, seats: 7 }); g.start('keeper'); g.beginDay(); g.toTable()
    for (const c of g.claims) if (c.bell !== undefined && c.who === c.about && !g.players[c.who].traitor && !g.players[c.who].isYou)
      assert.ok(c.truth, `seed ${seed}: ${g.players[c.who].name} said ${c.room} at bell ${c.bell + 1}`)
  }
})

test('challenges: a Keeper only calls out a real lie, the accused always argues back, and a bluff can backfire', () => {
  let keeperCalls = 0, bluffs = 0, answered = 0
  for (let seed = 1; seed <= 200; seed++) {
    const g = new Game(seed, { seats: 10, chapter: 1 }); g.start('keeper'); g.beginDay(); g.startDay(); g.toTable()
    for (const t of g.log.talk) {
      const m = /^(?:Hold on, |That alibi doesn’t work, )?(\w+)(?:, you say|\. I was in|,)/.exec(t.text)
      if (!t.strong || !m || !/bell \d/.test(t.text) || !/(weren’t|didn’t see you)/.test(t.text)) continue
      const by = g.players[t.who], x = t.target
      if (!by.traitor) { keeperCalls++; assert.ok(!(g.alibi[x] ?? []).every(c => g.log.slots[x][c.bell] === c.room), `seed ${seed}: Keeper ${by.name} called out a true alibi`) } else bluffs++
      if (g.log.talk.some(o => o.who === x && o.target === t.who)) answered++
    }
  }
  assert.ok(keeperCalls > 20, `Keeper call-outs ${keeperCalls}`); assert.ok(bluffs > 3, `bluffs ${bluffs}`); assert.ok(answered >= keeperCalls, 'everyone called out answers back')
})

test('shop and strikes: stock runs out, a dagger kills by day (a shield turns it), poison waits at a station (an antidote saves), one strike a day', async () => {
  const { STOCK, DAGGER_COST, POISON_COST, PURSE } = await import('../src/engine.ts')
  const { nightVerdict, SPARE } = await import('../src/chain/verdict.ts')
  const g = new Game(11, { seats: 9, chapter: 1 }); g.start('hollow'); g.beginDay(); g.startDay()
  const keepers = g.alive.filter(p => !p.traitor), mate = g.alive.find(p => p.traitor && !p.isYou)!
  g.you.coins = 500
  assert.ok(g.buy('dagger')); assert.ok(!g.buy('dagger'), 'one dagger a game'); assert.equal(g.stock.dagger, STOCK.dagger - 1)
  assert.ok(g.buy('poison')); assert.equal(g.you.coins, 500 - DAGGER_COST - POISON_COST)
  assert.equal(g.stab(mate.id), null, 'the blade refuses its own'); assert.ok(g.items.dagger)
  keepers[0].shield = true
  assert.equal(g.stab(keepers[0].id), 'shielded'); assert.ok(keepers[0].alive && !keepers[0].shield && !g.items.dagger)
  // poison: you pour it, a Keeper drinks it
  assert.ok(g.poisonStation('kitchen')); assert.equal(g.poisonedAt, 'kitchen')
  keepers[1].antidote = true
  assert.equal(g.drink('kitchen', keepers[1].id), 'saved'); assert.equal(g.poisonedAt, null)
  // a fresh game: the poison kills, and the night makes it official with a flagged blade
  const h = new Game(12, { seats: 9, chapter: 1 }); h.start('hollow'); h.beginDay(); h.startDay(); h.you.coins = 100
  h.buy('poison'); h.poisonStation('library')
  const v = h.alive.find(p => !p.traitor)!
  assert.equal(h.drink('library', v.id), 'dead'); assert.ok(!v.alive && v.out?.how === 'poisoned')
  assert.ok(!h.canStrike, 'one strike a day'); assert.ok(h.chainAlive.some(p => p.id === v.id), 'the chain still counts them until night')
  h.toTable(); const dm = h.dayMoves({}); assert.ok(v.id in dm, 'their blank slate still goes on chain')
  h.vote(null)
  if (h.phase === 'night') {
    const nm = h.nightMoves()
    for (const p of h.alive.filter(p => p.traitor)) assert.deepEqual([nm[p.id].blade, nm[p.id].spare], [v.id, true])
    const seats = h.chainAlive.map(p => p.id), n = h.players.length
    const vr = nightVerdict({ alive: [...Array(n)].map((_, i) => seats.includes(i)), hollow: h.players.map(p => p.traitor), blade: [...Array(n)].map((_, i) => nm[i]?.spare ? nm[i].blade! + SPARE : nm[i]?.blade ?? null), vigil: [...Array(n)].map((_, i) => i === keepers[2]?.id ? v.id : null), altar: 0, need: 9, ward: [...Array(n)].map(() => false) })
    assert.deepEqual([vr.victim, vr.held, vr.spent], [v.id, false, true], 'no candles, a vigil, and still the strike stands')
    h.night(); assert.equal(h.logs.at(-1)!.murdered, v.id); assert.equal(h.spares, 1)
  }
  // purses: three a day, 15 coins each, gone once taken
  const p = new Game(13, { seats: 9, chapter: 1 }); p.start('keeper'); p.beginDay(); p.startDay()
  const room = p.log.purses![0], c0 = p.you.coins
  assert.equal(p.purse(room), PURSE); assert.equal(p.you.coins, c0 + PURSE); assert.equal(p.purse(room), 0)
})

test('free talk: a named guest answers, words move suspicion a little, and the table caps it', () => {
  const g = new Game(7, { seats: 8 })
  g.start()
  g.beginDay(); g.toTable()
  assert.equal(g.phase, 'table')
  const t = g.bots.find(b => !b.traitor)!, before = g.sus[g.bots.find(b => b !== t && !b.traitor)!.id][t.id]
  const r = g.talk(`${t.name} is lying, vote them out`)
  assert.ok(r.some(x => x.who === t.id), 'the accused answers')
  assert.ok(r.every(x => x.text.length > 0 && !x.text.includes('{')), 'every line is filled in')
  assert.ok(g.sus[g.bots.find(b => b !== t && !b.traitor)!.id][t.id] >= before, 'a Keeper bot weighs the accusation')
  for (let i = 0; i < 10; i++) g.talk('hello?')
  assert.equal(g.talk(`${t.name}?`).length, 0, 'capped')
  const h = new Game(11, { seats: 8 }); h.start()
  h.beginDay(); h.toTable()
  const hol = h.bots.find(b => b.traitor)
  if (hol) for (const x of h.talk(`${hol.name} is Hollow`)) if (x.who === hol.id) assert.ok(!/\bHollow\b/.test(x.text) || !x.text.includes('I am'), 'a Hollow never admits it')
})

test('sealed red letter: written at night, answered in the next day move, applied when the slates close', () => {
  for (const join of [true, false]) {
    const g = new Game(5, { seats: 8 }); g.start('keeper'); g.sealed = true
    g.beginDay(); g.toTable()
    const reader = g.seat
    g.letter = { to: reader, day: g.day, writer: null }
    g.phase = 'night'; g.beginDay()
    assert.ok(g.readLetter(join))
    const moves = g.dayMoves({})
    assert.equal(moves[reader].join, join, 'the answer rides in the reader’s day move')
    assert.ok(Object.entries(moves).every(([id, m]) => +id === reader || m.join === false), 'nobody else answers')
    g.toTable(); g.vote(null)
    assert.equal(g.you.traitor, join)
    assert.equal(g.letter, null)
  }
})

test('the Hollow table: partners open with their chalk, and a named Keeper can sway them', () => {
  let swayed = 0, tried = 0
  for (let seed = 1; seed < 30; seed++) {
    const g = new Game(seed, { seats: 10 }); g.start('hollow'); g.beginDay(); g.toTable(); g.vote(null)
    if (g.phase !== 'night' || !g.you.alive) continue
    const open = g.hollowTalk('')
    assert.equal(open.length, g.altarVotes().length, 'every partner bot speaks')
    const k = g.alive.find(p => !p.traitor)!
    tried++
    g.hollowTalk(`kill ${k.name} tonight`)
    if (g.altarVotes().some(v => v.target === k.id)) swayed++
    assert.ok(g.altarVotes().every(v => !g.players[v.target].traitor), 'never a partner')
  }
  assert.ok(tried > 10 && swayed / tried > 0.4, `partners follow your name often (${swayed}/${tried})`)
})

test('sealed shop: purses and bags ride in the day move, so the contract can always afford what the castle sold', async () => {
  const { BIT, SHIELD_COST, DAGGER_COST } = await import('../src/engine.ts')
  const g = new Game(11, { seats: 9, chapter: 1 }); g.start('hollow'); g.sealed = true; g.beginDay(); g.startDay()
  const k = g.alive.find(p => !p.traitor && !p.isYou)!
  g.you.coins = 100; k.coins = 25
  assert.ok(g.buy('dagger'))
  g.buys[k.id] = BIT.shield; k.coins -= SHIELD_COST; k.shield = true // as the bots' shop does it
  assert.equal(g.stab(k.id), 'shielded')
  const m = g.dayMoves({})
  assert.deepEqual([m[g.seat].earned, m[g.seat].order], [100, BIT.dagger | (BIT.dagger << 4)], 'bought and used up the same day')
  assert.deepEqual([m[k.id].earned, m[k.id].order], [25, BIT.shield | (BIT.shield << 4)])
  assert.equal(g.chainCoins[g.seat], 100 - DAGGER_COST, 'the contract’s purse now matches your coins')
  assert.equal(g.arms, 1, 'the contract still counts the dagger: harmless, it only lets a paid kill through')
  assert.deepEqual(g.dayMoves({})[g.seat], { ...g.dayMoves({})[g.seat] }, 'asking again the same day changes nothing')
  assert.equal(g.chainCoins[g.seat], 100 - DAGGER_COST)
  g.you.coins += 30 // tomorrow's work
  g.phase = 'night'; g.beginDay()
  assert.equal(g.dayMoves({})[g.seat].earned, 30)
})

test('a Hollow bot never chalks its partner, even when the table piles onto them', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const g = new Game(seed, { seats: 9 })
    g.start('hollow') // you are Hollow: your partner bot must not chalk you
    g.beginDay()
    while (g.phase !== 'explore') { if (g.phase === 'mission') g.mission(0, false); else g.autoStep() }
    for (const p of g.alive) if (!p.traitor) g.sus[p.id][g.seat] = 9 // every Keeper is sure it's you
    g.toTable()
    const b = g.ballots(null)
    for (const p of g.alive) if (p.traitor && p.id !== g.seat) assert.notEqual(b[p.id], g.seat, `seed ${seed}: partner ${p.name} chalked you`)
  }
})

test('a Vote Seal shows the slate that bot really chalks', () => {
  let n = 0
  for (let seed = 1; seed <= 60; seed++) {
    const g = new Game(seed, { chapter: 2 }); g.start(); g.beginDay()
    if (g.phase === 'mission') g.mission(2)
    g.toTable(); g.items.seal = true
    const log = g.log, pk = g.peekSlate()
    assert.ok(pk && !g.items.seal)
    g.vote(null)
    if (log.votes[pk.who] !== undefined) { assert.equal(log.votes[pk.who], pk.target, `seed ${seed}`); n++ }
  }
  assert.ok(n > 40)
})

test('the wax splitter keeps itself when no candle burns on the altar', () => {
  const g = new Game(3, { chapter: 2 }); g.start(); g.beginDay()
  if (g.you.traitor) return
  g.items.splitter = true
  if (g.lit === 0) { assert.equal(g.split(), false); assert.ok(g.items.splitter) }
  g.carry = 2; const before = g.lit
  assert.equal(g.split(), true); assert.equal(g.lit, before - 1); assert.ok(!g.items.splitter)
})

test('red letter answered at dawn, before the day turns (the Dawn card), still turns the reader at the next slates', () => {
  const g = new Game(5, { seats: 8 }); g.start('keeper'); g.sealed = true
  g.beginDay(); g.toTable()
  g.letter = { to: g.seat, day: g.day, writer: null }
  g.phase = 'night'
  assert.ok(g.readLetter(true), 'the night’s letter can be answered before the day turns')
  g.beginDay()
  assert.equal(g.dayMoves({})[g.seat].join, true)
  g.toTable(); g.vote(null)
  assert.ok(g.you.traitor); assert.deepEqual(g.log.letter, { to: g.seat, join: true })
})

test('a bot’s spoken alibi: a Keeper’s false one is dropped, a Hollow’s goes on record as a claim', () => {
  assert.deepEqual(spokenAlibi('Honestly, I was in the Kitchen at bell 2. Ask anyone.'), { room: 'kitchen', bell: 1 })
  assert.equal(spokenAlibi('Theo was in the Kitchen at bell 2'), null, 'only a guest speaking of themself')
  let hol = 0, kee = 0
  for (let seed = 1; seed < 40 && (!hol || !kee); seed++) {
    const g = new Game(seed, { seats: 8, chapter: 1 }); g.start('keeper'); g.beginDay(); g.toTable()
    for (const b of g.bots.filter(p => p.alive)) {
      const real = g.log.slots[b.id], bell = real.findIndex(r => r !== null)
      if (bell < 0) continue
      const wrong = (Object.keys(ROOM_NAME) as (keyof typeof ROOM_NAME)[]).find(r => r !== real[bell] && r !== 'wing')!
      const t = g.alive.find(p => p.id !== b.id)!, before = g.claims.length
      g.mind(g.day, b.traitor ? 'hollow' : 'keeper', [{ id: b.id, say: `${t.name} worries me. I was in ${ROOM_NAME[wrong]} at bell ${bell + 1}.`, suspect: t.id, vote: undefined, thought: '' }])
      const c = g.claims.slice(before).find(x => x.who === b.id && x.about === b.id && x.room === wrong)
      if (b.traitor) { assert.ok(c && !c.truth, 'a Hollow’s spoken lie is on record'); hol++ } else { assert.equal(c, undefined, 'a Keeper never says it'); kee++ }
    }
  }
  assert.ok(hol && kee)
})

test('where you stood when each bell rang goes into your bell record', () => {
  const g = new Game(2, { seats: 8, chapter: 1 }); g.start('keeper'); g.beginDay(); if (g.phase === 'mission') g.mission(2)
  g.stood(0, 'kitchen'); g.stood(1, null)
  assert.equal(g.log.slots[g.seat][0], 'kitchen'); assert.equal(g.log.slots[g.seat][1], null)
})

test("a friend's copy hides the other living guests' roles; a Hollow still sees partners; all open at the end", () => {
  for (let seed = 1; seed < 40; seed++) {
    const g = new Game(seed, { seats: 9 }); const b = g.join('Bea')!; g.start()
    const view = (s: number) => (JSON.parse(g.forSeat(s)).players as { traitor: boolean }[]).map(p => p.traitor)
    const v = view(b), me = g.players[b].traitor
    g.players.forEach((p, i) => assert.equal(v[i], i === b || me ? p.traitor : false, `seed ${seed} seat ${i}`))
    assert.equal(Game.load(g.forSeat(b)).players.length, g.players.length) // the friend's tab can load it
    g.L[0].items.seal = true; assert.equal(JSON.parse(g.forSeat(b)).L[0].items.seal, false, 'another person’s items stay theirs')
    { const c = JSON.parse(g.forSeat(b)); if (!g.players[b].traitor) assert.deepEqual(c.sigil, { $map: [] }, 'no sigils keyed by Hollow seats'); assert.ok(c.sus.every((r: number[] | null) => !r || r.every(v => v === 0)), 'no suspicion rows'); assert.equal(c.rs, 1, 'no dice state') }
    g.phase = 'end'
    assert.deepEqual(view(b), g.players.map(p => p.traitor))
  }
})

test('a friend leaving mid-night ends it, even when the host is a ghost', () => {
  for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) { // seed 7 banishes the host on day 1: nobody living was left to wait for, and the night never ended
    const g = new Game(seed, { chapter: 2, seats: 7 }), f = g.join('Guest')!
    g.sealed = true
    g.start(); g.beginDay()
    for (let n = 0; g.phase !== 'night' && n < 50; n++) { if (g.phase === 'explore') g.toTable(); else if (g.phase === 'table') for (const h of [...g.humans]) g.as(h, () => g.vote(null)); else g.autoStep() }
    if (g.phase !== 'night') continue
    g.night() // the host sleeps (or, dead, waits); the friend is still awake
    g.chainNight = { victim: null, held: false }
    g.goAway(f)
    assert.notEqual(g.phase, 'night', `seed ${seed}`)
  }
})
