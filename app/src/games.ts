// One small pixel game per room, drawn on a 240×160 canvas inside the task card.
// Each game ends with a score: 0 failed, 1 poor, 2 good, 3 perfect. Two or more counts as a success.

export const GW = 240, GH = 160
type C = CanvasRenderingContext2D
export interface Game {
  title: string; hint: string; controls: string
  tick(c: C, dt: number): void // update, then draw
  down?(x: number, y: number): void
  move?(x: number, y: number, held: boolean): void
  up?(): void
  key?(k: string, down: boolean): void
  score: number | null
}

// ---------------------------------------------------------------- helpers

const rnd = Math.random, ri = (n: number) => Math.floor(rnd() * n)
const shuffle = <T,>(xs: T[]) => { for (let i = xs.length - 1; i > 0; i--) { const j = ri(i + 1); [xs[i], xs[j]] = [xs[j], xs[i]] } return xs }
const R = (c: C, x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)) }
const box = (c: C, x: number, y: number, w: number, h: number, col: string, edge = '#000') => { R(c, x - 1, y - 1, w + 2, h + 2, edge); R(c, x, y, w, h, col); R(c, x, y, w, 1, '#ffffff30'); R(c, x, y + h - 1, w, 1, '#00000050') }
const disc = (c: C, x: number, y: number, r: number, col: string) => { c.fillStyle = col; c.beginPath(); c.arc(Math.round(x), Math.round(y), r, 0, 7); c.fill() }
function txt(c: C, s: string, x: number, y: number, col = '#f2e8d0', size = 8, align: CanvasTextAlign = 'center') {
  c.font = `700 ${size}px "HM Digits", Silkscreen, monospace`; c.textAlign = align
  // play-test: dark ink on a light card (the clock's numbers, the Steward's card) blurred into its black shadow. Only light text gets one
  const v = /^#[0-9a-f]{6}$/i.test(col) ? parseInt(col.slice(1), 16) : 0xffffff, lum = (0.3 * (v >> 16) + 0.59 * ((v >> 8) & 255) + 0.11 * (v & 255)) / 255
  if (lum > 0.5) { c.fillStyle = '#000'; c.fillText(s, x + 1, y + 1) }
  c.fillStyle = col; c.fillText(s, x, y)
}
const inside = (x: number, y: number, bx: number, by: number, bw: number, bh: number) => x >= bx && y >= by && x < bx + bw && y < by + bh
function timer(c: C, left: number, total: number) {
  R(c, 0, 0, GW, 4, '#2a2219'); const k = Math.max(0, left / total)
  R(c, 0, 0, GW * k, 4, k < 0.25 ? '#ff5d6c' : '#f2c14e'); R(c, 0, 0, GW * k, 1, '#ffffff50')
  if (k < 0.34 && left > 0) txt(c, `${Math.ceil(left)}s`, GW - 12, 12, k < 0.25 ? '#ff5d6c' : '#f2c14e', 7) // the last third counts out loud
}
const GOLD = '#f2c14e', INK = '#1a1208', PAPER = '#e8dcc0', RED = '#ff5d6c', BLUE = '#8fd0ff', GREEN = '#6fdc8c'

let ac: AudioContext | null = null
export function beep(freq: number, dur = 0.08, type: OscillatorType = 'square', vol = 0.035) {
  try {
    ac ??= new AudioContext()
    const o = ac.createOscillator(), g = ac.createGain()
    o.type = type; o.frequency.value = freq; g.gain.value = vol
    g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur)
    o.connect(g).connect(ac.destination); o.start(); o.stop(ac.currentTime + dur)
  } catch { /* no audio, no matter */ }
}
const good = () => beep(880, 0.07), bad = () => beep(140, 0.18, 'sawtooth', 0.03), tick = () => beep(520, 0.03, 'square', 0.02)

// ---------------------------------------------------------------- the runner

interface Spark { x: number; y: number; vx: number; vy: number; life: number; col: string }

/** Runs a game on a canvas until it scores, then plays a short finish and calls done. Returns a stop function. */
export function mount(first: HTMLCanvasElement, game: Game, done: (score: number) => void) {
  let cv = first, held = false, end = 0, alive = true, last = performance.now()
  if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game // the clip recorder plays tasks through this
  const sparks: Spark[] = []
  const pos = (e: PointerEvent) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * GW, (e.clientY - r.top) / r.height * GH] as const }
  const bind = (el: HTMLCanvasElement) => {
    cv = el; el.width = GW; el.height = GH
    el.onpointerdown = e => { e.preventDefault(); held = true; el.setPointerCapture(e.pointerId); if (!end) { const [x, y] = pos(e); game.down?.(x, y) } }
    el.onpointermove = e => { if (!end) { const [x, y] = pos(e); game.move?.(x, y, held) } }
    el.onpointerup = () => { held = false; if (!end) game.up?.() }
  }
  bind(first)
  const KEYS = [' ', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'enter']
  const kd = (e: KeyboardEvent) => { const k = e.key.toLowerCase(); if (!game.key || end) return; if (KEYS.includes(k)) e.preventDefault(); if (!e.repeat) game.key(k, true) }
  const ku = (e: KeyboardEvent) => { if (game.key && !end) game.key(e.key.toLowerCase(), false) }
  window.addEventListener('keydown', kd); window.addEventListener('keyup', ku)
  const stop = () => { alive = false; window.removeEventListener('keydown', kd); window.removeEventListener('keyup', ku) }
  const frame = (now: number) => {
    if (!alive) return
    if (!cv.isConnected) { const n = document.getElementById('gameCv') as HTMLCanvasElement | null; if (!n) return stop(); bind(n) }
    const dt = Math.max(0, Math.min(0.05, (now - last) / 1000)); last = now // a throttled tab can hand the first frame an earlier timestamp: negative time froze games and won the barometer
    const c = cv.getContext('2d')!
    c.imageSmoothingEnabled = false; c.textBaseline = 'alphabetic'
    R(c, 0, 0, GW, GH, '#120f0c')
    game.tick(c, end ? 0 : dt)
    if (game.score !== null && !end) {
      end = now
      const s = game.score
      if (s >= 2) { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.12, 'square', 0.03), i * 80)) } else bad()
      for (let i = 0; i < (s >= 2 ? 50 : 14); i++) { const a = rnd() * 7, v = 40 + rnd() * 120; sparks.push({ x: GW / 2, y: GH / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40, life: 1, col: s >= 2 ? [GOLD, '#fff1a8', '#c98a2a'][i % 3] : '#6a6470' }) }
    }
    if (end) {
      const k = Math.min(1, (now - end) / 250), s = game.score!
      R(c, 0, 0, GW, GH, `rgba(10,8,6,${0.55 * k})`)
      for (const p of sparks) { p.x += p.vx * 0.016; p.y += p.vy * 0.016; p.vy += 140 * 0.016; p.life -= 0.016; if (p.life > 0) R(c, p.x, p.y, 2, 2, p.col) }
      const word = ['TRY AGAIN', 'SO CLOSE · AGAIN', 'WELL DONE', 'PERFECT!'][s]
      const y = GH / 2 + 6 - (1 - k) * 20
      R(c, 0, y - 16, GW, 24, s >= 2 ? '#f2c14e' : '#3a3026')
      txt(c, word, GW / 2, y + 1, s >= 2 ? INK : PAPER, 16)
      if (now - end > 1100) { stop(); done(s); return }
    }
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  return stop
}

// ---------------------------------------------------------------- ground floor


/** Portrait Gallery: three rounds, more portraits each time. One changes while the candles gutter. Point to it. */
function portraits(): Game {
  type P = { bg: number; hat: number; eye: number; tilt: number; mouth: number; collar: number; pin: boolean }
  const BG = ['#5a1f28', '#1f3a5a', '#2e5a3a', '#5a4a1f', '#3a1f5a'], EYE = ['#141018', '#3a7ad8', '#6fdc8c', '#d85a3a'], COLLAR = ['#e8dcc0', '#c0283a', '#d8a83a', '#2a5ab8']
  const COUNT = [4, 5, 6], MEM = [4, 4.5, 5], ASK = 10
  let round = 0, ps: P[] = [], changed = 0, t = 0, picked = -1, misses = 0
  const start = () => { ps = Array.from({ length: COUNT[round] }, () => ({ bg: ri(5), hat: ri(3), eye: ri(4), tilt: 0, mouth: ri(2), collar: ri(4), pin: rnd() < 0.5 })); changed = ri(ps.length); t = 0; picked = -1 }
  start()
  const W = () => GW / ps.length
  const g: Game = {
    title: 'Spot what changed', hint: 'Three rounds, more portraits each time. Memorise them; when the candles gutter, one changes. After round one it is the small things: eyes, mouth, collar, a gold pin. One miss allowed.', controls: 'CLICK', score: null,
    tick(c, dt) {
      t += dt
      const M = MEM[round]
      if (t > M && t - dt <= M) { // playtest: hat and tilt were too easy, so after round one only the small things change
        const p = ps[changed], what = round === 0 ? ri(3) : 2 + ri(4)
        if (what === 0) p.bg = (p.bg + 2) % 5; else if (what === 1) p.hat = (p.hat + 1) % 3
        else if (what === 2) p.eye = (p.eye + 1 + ri(3)) % 4; else if (what === 3) p.mouth = 1 - p.mouth; else if (what === 4) p.collar = (p.collar + 1 + ri(3)) % 4; else p.pin = !p.pin
      }
      if (t >= M + 0.6 && picked === -1) { timer(c, ASK - (t - M - 0.6), ASK); if (t - M - 0.6 >= ASK) pick(-2) }
      R(c, 0, 10, GW, 2, '#3a2414')
      const s = Math.min(1, (W() - 4) / 40)
      ps.forEach((p, i) => {
        const cx = W() * (i + 0.5), cy = 76
        c.save(); c.translate(cx, cy); c.scale(s, s); c.rotate(p.tilt)
        box(c, -19, -30, 38, 56, '#c9a35a'); R(c, -16, -27, 32, 50, BG[p.bg])
        R(c, -7, -12, 14, 16, '#c9926a'); R(c, -7, -12, 4, 16, '#e0b088')
        R(c, -5, -6, 3, 2, EYE[p.eye]); R(c, 2, -6, 3, 2, EYE[p.eye])
        if (p.mouth) R(c, -2, -1, 4, 3, '#6a2a2a'); else R(c, -3, 0, 6, 1, '#6a2a2a')
        R(c, -10, 4, 20, 19, '#2a2430'); R(c, -10, 4, 20, 3, COLLAR[p.collar]); if (p.pin) R(c, 3, 10, 3, 3, '#f2c14e')
        if (p.hat === 1) { R(c, -10, -16, 20, 4, '#1a1418'); R(c, -6, -22, 12, 6, '#1a1418') }
        if (p.hat === 2) { R(c, -8, -18, 16, 6, '#e8dcc0'); R(c, -2, -21, 4, 3, '#e8dcc0') }
        c.restore()
        if (picked === i) R(c, cx - 18, cy + 32, 36, 3, i === changed ? GREEN : RED)
        if (picked !== -1 && i === changed) { R(c, cx - 19, cy - 32, 38, 2, GREEN); R(c, cx - 19, cy + 28, 38, 2, GREEN) }
      })
      if (t > M && t < M + 0.6) R(c, 0, 0, GW, GH, `rgba(0,0,0,${0.9 - Math.abs(t - M - 0.3) * 2})`)
      txt(c, t < M ? `ROUND ${round + 1}/3 · MEMORISE` : t < M + 0.6 ? '' : picked === -1 ? 'WHICH ONE CHANGED?' : picked === changed ? 'YES!' : 'THIS ONE CHANGED', GW / 2, GH - 8, GOLD)
      txt(c, `MISSES ${misses}/1`, GW - 4, 9, '#9a8c7a', 6, 'right')
    },
    down(x) { if (t >= MEM[round] + 0.6 && picked === -1) pick(Math.max(0, Math.min(ps.length - 1, Math.floor(x / W())))) },
  }
  function pick(i: number) {
    picked = i
    if (i === changed) { good(); setTimeout(() => { if (round === 2) g.score = misses ? 2 : 3; else { round++; start() } }, 700) }
    else { bad(); misses++; setTimeout(() => { if (misses > 1) g.score = round >= 2 ? 1 : 0; else start() }, 1500) } // a miss lingers on the answer, then a fresh gallery
  }
  return g
}

/** Chapel: the stained-glass hymn. Three verses, each longer and quicker. Watch the panes sing, then play it back. */
function hymn(): Game {
  const COL = ['#c0283a', '#2a5ab8', '#2e8a4a', '#d8a83a'], NOTE = [392, 494, 587, 698]
  const seq = Array.from({ length: 6 }, () => ri(4)), LEN = [4, 5, 6], GAP = [0.65, 0.55, 0.45]
  let round = 0, input: number[] = [], t = 0, lit = -1, litT = 0, showing = true, played = -1, pause = 0, misses = 0
  const replay = () => { t = 0; showing = true; played = -1; input = [] }
  const g: Game = {
    title: 'Relight the stained-glass hymn', hint: 'Three verses, each one note longer and quicker. Watch which panes glow, then press them the same way. One slip allowed.', controls: 'CLICK / 1-4', score: null,
    tick(c, dt) {
      t += dt; litT -= dt
      if (pause > 0) { pause -= dt; if (pause <= 0) { if (round === 2) g.score = misses ? 2 : 3; else { round++; replay() } } }
      if (showing) {
        const i = Math.floor((t - 0.8) / GAP[round])
        if (t > 0.8 && i < LEN[round] && i > played) { played = i; lit = seq[i]; litT = GAP[round] * 0.7; beep(NOTE[seq[i]], 0.35, 'triangle', 0.05) }
        if (i >= LEN[round]) showing = false
      }
      R(c, 0, 0, GW, GH, '#14121a')
      for (let p = 0; p < 4; p++) {
        const x = 20 + p * 54, on = litT > 0 && lit === p
        R(c, x - 2, 22, 48, 104, '#2a2420')
        c.fillStyle = '#2a2420'; c.beginPath(); c.arc(x + 22, 24, 24, Math.PI, 0); c.fill()
        c.fillStyle = on ? '#fff' : COL[p]; c.globalAlpha = on ? 1 : 0.55; c.beginPath(); c.arc(x + 22, 26, 20, Math.PI, 0); c.fill(); R(c, x + 2, 26, 40, 96, on ? '#fff' : COL[p]); c.globalAlpha = 1
        for (let k = 0; k < 4; k++) R(c, x + 2, 40 + k * 22, 40, 2, '#2a2420')
        R(c, x + 21, 8, 2, 114, '#2a2420')
        if (on) { c.globalAlpha = 0.35; R(c, x - 8, 126, 60, 24, COL[p]); c.globalAlpha = 1 }
        txt(c, String(p + 1), x + 22, 140, '#9a8c7a')
      }
      txt(c, pause > 0 ? 'THE GLASS SINGS!' : showing ? `VERSE ${round + 1}/3 · LISTEN…` : `VERSE ${round + 1}/3 · ${input.length}/${LEN[round]}`, GW / 2, GH - 4, pause > 0 ? GREEN : GOLD)
      txt(c, `SLIPS ${misses}/1`, GW - 4, 9, '#9a8c7a', 6, 'right')
    },
    down(x, y) { if (y > 20) press(Math.max(0, Math.min(3, Math.floor((x - 16) / 54)))) },
    key(k, d) { if (d && '1234'.includes(k)) press(+k - 1) },
  }
  function press(p: number) {
    if (showing || pause > 0 || g.score !== null) return
    input.push(p); lit = p; litT = 0.25; beep(NOTE[p], 0.25, 'triangle', 0.05)
    if (input[input.length - 1] !== seq[input.length - 1]) { bad(); misses++; if (misses > 1) g.score = round >= 2 ? 1 : 0; else { replay(); t = -0.6 } }
    else if (input.length === LEN[round]) { pause = 0.8; good() }
  }
  return g
}

/** Kitchen: the shell game, three rounds. More swaps and quicker each time; the last round has four cups. */
function cups(): Game {
  const CUPS = [3, 3, 4], SWAPS = [6, 9, 11], SLOW = [0.42, 0.34, 0.3]
  let round = 0, n = 3, pos: number[] = [], ball = 0, swaps: [number, number][] = [], t = 0, si = -1, st = 0, picked = -1
  const start = () => {
    n = CUPS[round]; pos = [...Array(n).keys()]; ball = ri(n); t = 0; si = -1; st = 0; picked = -1
    swaps = Array.from({ length: SWAPS[round] }, () => { const a = ri(n); return [a, (a + 1 + ri(n - 1)) % n] })
  }
  start()
  const gap = () => 180 / (n - 1), slotX = (s: number) => 30 + s * gap(), dur = () => Math.max(0.18, SLOW[round] - si * 0.02)
  const g: Game = {
    title: 'Follow the clean cup', hint: 'Three rounds: one cup hides the clean silver spoon. Keep your eye on it while the cook shuffles, quicker each round, with a fourth cup at the end.', controls: 'CLICK', score: null,
    tick(c, dt) {
      t += dt
      R(c, 10, 96, 220, 10, '#5b3a20'); R(c, 10, 96, 220, 2, '#8a5a32')
      const lift = t < 1.2 ? Math.min(1, t * 3) * (t > 0.9 ? (1.2 - t) / 0.3 : 1) : picked >= 0 ? 1 : 0
      if (t > 1.3) {
        st += dt
        if (si < 0 || st >= dur()) { if (si >= 0 && si < swaps.length) { const [a, b] = swaps[si]; [pos[a], pos[b]] = [pos[b], pos[a]] } si++; st = 0; if (si < swaps.length) tick() }
      }
      for (let cup = 0; cup < n; cup++) {
        let x = slotX(pos[cup]), y = 92
        if (si >= 0 && si < swaps.length) {
          const [a, b] = swaps[si], k = Math.min(1, st / dur())
          if (cup === a || cup === b) { const other = cup === a ? b : a, x2 = slotX(pos[other]); x = x + (x2 - x) * k; y -= Math.sin(k * Math.PI) * (cup === a ? 14 : -6) }
        }
        const up = (picked >= 0 ? (cup === picked || cup === ball ? lift : 0) : lift) * 24
        if (cup === ball) { R(c, x - 6, 90, 12, 3, '#d8dde8'); R(c, x + 4, 88, 3, 3, '#d8dde8') }
        box(c, x - 14, y - 26 - up, 28, 26, cup === picked ? (cup === ball ? '#9ad09a' : '#d09a9a') : '#b8a898')
        R(c, x - 16, y - 4 - up, 32, 4, '#8a7a6a'); R(c, x - 10, y - 22 - up, 4, 14, '#ffffff40')
      }
      txt(c, t < 1.3 ? `ROUND ${round + 1}/3 · WATCH THE SPOON` : si < swaps.length ? 'SHUFFLING…' : picked < 0 ? 'WHICH CUP?' : picked === ball ? 'YES!' : 'THIS ONE', GW / 2, 140, GOLD)
    },
    down(x) {
      if (si < swaps.length || picked >= 0) return
      const slot = Math.max(0, Math.min(n - 1, Math.round((x - 30) / gap())))
      picked = pos.indexOf(slot)
      const ok = picked === ball; ok ? good() : bad()
      setTimeout(() => { if (!ok) g.score = round >= 2 ? 1 : 0; else if (round === 2) g.score = 3; else { round++; start() } }, ok ? 700 : 1200)
    },
  }
  return g
}

/** Dining Room: the place cards are face down. Match each crest to its pair, over three ever-longer tables. */
function placeCards(): Game {
  const COLS = ['#c0283a', '#2a5ab8', '#2e8a4a', '#d8a83a', '#8a3ab8', '#3ab8b0', '#e06a20', '#5a5a5a']
  const PAIRS = [4, 6, 8], TIME = [25, 35, 45]
  let level = 0, cards: { k: number; up: boolean; done: boolean }[] = [], open: number[] = [], wait = 0, misses = 0, left = 0, pause = 0
  const start = () => { cards = shuffle([...Array(PAIRS[level]).keys()].flatMap(k => [k, k])).map(k => ({ k, up: false, done: false })); open = []; left = TIME[level] }
  start()
  const cols = () => cards.length / 2, cw = () => Math.min(38, 212 / cols() - 4), cell = (i: number) => [14 + (i % cols()) * (212 / cols()) + (212 / cols() - cw()) / 2, 24 + Math.floor(i / cols()) * 60] as const
  const g: Game = {
    title: 'Seat the place cards', hint: 'Three tables, each longer: 4, then 6, then 8 pairs. Flip two cards at a time and match each guest crest. Same shapes come in different colours later.', controls: 'CLICK', score: null,
    tick(c, dt) {
      if (pause > 0) { pause -= dt; if (pause <= 0) { if (level === 2) g.score = misses <= 12 ? 3 : 2; else { level++; start() } } }
      else left -= dt
      timer(c, left, TIME[level])
      R(c, 10, 14, 220, 132, '#4a2a1c'); R(c, 14, 18, 212, 124, '#6a3a24')
      if (wait > 0 && (wait -= dt) <= 0) { const [a, b] = open; cards[a].up = cards[b].up = false; open = [] }
      const w = cw(), m = w / 2
      cards.forEach((cd, i) => {
        const [x, y] = cell(i)
        if (!cd.up && !cd.done) { box(c, x, y, w, 48, '#e8dcc0'); R(c, x + 3, y + 4, w - 6, 40, '#c9b890'); R(c, x + m - 4, y + 20, 8, 8, '#8a6a3a'); return }
        box(c, x, y, w, 48, cd.done ? '#fff4d8' : '#f2e8d0')
        const col = COLS[cd.k], shape = cd.k % 4, s = Math.min(10, w / 2 - 4), cx = x + m, cy = y + 22
        if (shape === 0) disc(c, cx, cy, s, col)
        if (shape === 1) R(c, cx - s, cy - s, s * 2, s * 2, col)
        if (shape === 2) { c.fillStyle = col; c.beginPath(); c.moveTo(cx, cy - s - 2); c.lineTo(cx + s + 1, cy + s); c.lineTo(cx - s - 1, cy + s); c.fill() }
        if (shape === 3) { R(c, cx - 3, cy - s - 2, 6, s * 2 + 4, col); R(c, cx - s, cy - 3, s * 2, 6, col) }
        R(c, x + 4, y + 40, w - 8, 2, '#8a7a6a')
      })
      txt(c, `TABLE ${level + 1}/3`, 10, GH - 4, GOLD, 8, 'left'); txt(c, pause > 0 ? 'ALL SEATED!' : `MISSES ${misses}`, GW - 8, GH - 4, pause > 0 ? GREEN : '#9a8c7a', 8, 'right')
      if (pause <= 0 && g.score === null && cards.every(cd => cd.done)) { pause = 0.8; good() }
      else if (pause <= 0 && left <= 0 && g.score === null) g.score = level >= 2 ? 1 : 0
    },
    down(x, y) {
      if (wait > 0 || pause > 0) return
      const i = cards.findIndex((_, j) => { const [cx, cy] = cell(j); return inside(x, y, cx, cy, cw(), 48) })
      if (i < 0 || cards[i].up || cards[i].done) return
      cards[i].up = true; open.push(i); tick()
      if (open.length === 2) {
        const [a, b] = open
        if (cards[a].k === cards[b].k) { cards[a].done = cards[b].done = true; open = []; beep(880, 0.05) } else { misses++; wait = 0.7 }
      }
    },
  }
  return g
}


// ---------------------------------------------------------------- upper floor

/** Guest Wing: pick the drawer lock. Set each pin as it bobs past the shear line. */
function lockpick(): Game {
  const n = 4, speed = [2.6, 3.4, 4.1, 5], phase = [0, 1, 2, 3].map(() => rnd() * 6)
  let set = 0, misses = 0, t = 0, shake = 0
  const g: Game = {
    title: 'Pick the drawer lock', hint: 'Each pin bobs. Press as the pin’s top crosses the gold shear line.', controls: 'CLICK / SPACE', score: null,
    tick(c, dt) {
      t += dt; shake = Math.max(0, shake - dt * 20)
      const sx = (rnd() - 0.5) * shake
      box(c, 40 + sx, 40, 160, 70, '#8a7a5a'); R(c, 46 + sx, 46, 148, 58, '#6a5a3a')
      R(c, 46 + sx, 62, 148, 2, GOLD) // shear line
      for (let i = 0; i < n; i++) {
        const x = 60 + i * 34 + sx, y = i < set ? 62 : 74 - (Math.sin(t * speed[i] + phase[i]) * 0.5 + 0.5) * 24
        R(c, x, y, 12, 104 - y, i < set ? '#c9a35a' : i === set ? '#d8dde8' : '#8a8a90')
        R(c, x, 46, 12, y - 46, '#3a3a40'); R(c, x + 4, 46, 4, y - 48, '#5a5a60') // spring
      }
      R(c, 20, 112, 140 - (n - set) * 10, 5, '#3a3a40'); R(c, 150 - (n - set) * 10, 108, 14, 4, '#3a3a40') // the pick
      txt(c, `PIN ${Math.min(set + 1, n)}/${n}   SLIPS ${misses}`, GW / 2, 140, GOLD)
      if (set >= n) g.score = misses <= 1 ? 3 : 2
      else if (misses >= 4) g.score = set >= 2 ? 1 : 0
    },
    down() { press() }, key(k, d) { if (d && (k === ' ' || k === 'enter')) press() },
  }
  function press() {
    if (set >= n) return
    const top = 74 - (Math.sin(t * speed[set] + phase[set]) * 0.5 + 0.5) * 24
    if (Math.abs(top - 62) <= 4) { set++; beep(700 + set * 120, 0.06) } else { misses++; shake = 6; set = Math.max(0, set - 1); bad() }
  }
  return g
}

/** Tapestry Gallery: restitch the torn patch so it matches the pattern beside it. */
function tapestry(): Game {
  const COL = ['#c0283a', '#2a5ab8', '#d8a83a'], target = Array.from({ length: 9 }, () => ri(3))
  const cur = target.map(v => (v + 1 + ri(2)) % 3)
  let left = 22
  const g: Game = {
    title: 'Stitch the torn patch', hint: 'Click a stitch to change its thread. Copy the pattern on the left.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 22)
      R(c, 8, 14, 224, 136, '#2c2a3a')
      for (let y = 14; y < 150; y += 4) R(c, 8, y, 224, 1, '#ffffff08')
      txt(c, 'PATTERN', 54, 30, '#9a8c7a', 7); txt(c, 'YOUR PATCH', 162, 30, '#9a8c7a', 7)
      target.forEach((v, i) => R(c, 24 + (i % 3) * 20, 44 + Math.floor(i / 3) * 20, 18, 18, COL[v]))
      cur.forEach((v, i) => {
        const x = 120 + (i % 3) * 30, y = 38 + Math.floor(i / 3) * 30
        box(c, x, y, 28, 28, COL[v])
        for (let k = 0; k < 4; k++) R(c, x + 3 + k * 7, y + 3, 2, 22, '#00000030') // threads
        if (v === target[i]) R(c, x + 22, y + 2, 4, 4, '#ffffff90')
      })
      const right = cur.filter((v, i) => v === target[i]).length
      if (right === 9) g.score = left > 8 ? 3 : 2
      else if (left <= 0) g.score = right >= 7 ? 1 : 0
    },
    down(x, y) {
      const cx = Math.floor((x - 120) / 30), cy = Math.floor((y - 38) / 30)
      if (cx < 0 || cx > 2 || cy < 0 || cy > 2) return
      const i = cy * 3 + cx; cur[i] = (cur[i] + 1) % 3; beep(300 + cur[i] * 100, 0.04)
    },
  }
  return g
}

/** Music Room: notes fall to the keys. Hit each as it lands: the second half comes quicker, with chords. */
function organ(): Game {
  const notes: { lane: number; t: number; hit: boolean; miss: boolean }[] = []
  for (let i = 0, at = 1; i < 18; i++) {
    const lane = ri(3)
    notes.push({ lane, t: at, hit: false, miss: false })
    if (i > 8 && rnd() < 0.3) notes.push({ lane: (lane + 1 + ri(2)) % 3, t: at, hit: false, miss: false }) // a chord: two keys at once
    at += i < 9 ? 0.78 : 0.6 // playtest: 0.62 / 0.46 was hard to keep up with
  }
  let t = 0, hits = 0, strays = 0, combo = 0, best = 0, flash = [0, 0, 0], word = '', wordT = 0, wordCol = GOLD
  const LINE = 128, SPEED = 75, PITCH = [262, 330, 392]
  const say = (w: string, col: string) => { word = w; wordCol = col; wordT = 0.6 }
  const g: Game = {
    title: 'Play the organ', hint: 'Press the lane as each note reaches the keys. The second half is quicker and has chords: two keys at once.', controls: 'CLICK LANE / 1 2 3', score: null,
    tick(c, dt) {
      t += dt; wordT -= dt; flash = flash.map(f => Math.max(0, f - dt * 4))
      R(c, 0, 0, GW, GH, '#1e1418')
      for (let l = 0; l < 3; l++) {
        const x = 50 + l * 50
        R(c, x, 0, 40, GH, flash[l] ? '#3a2a30' : '#2a1e22'); R(c, x + 18, 0, 4, 20, '#c9a35a')
        R(c, x, LINE, 40, 10, flash[l] ? '#fff' : '#e8dcc0'); R(c, x, LINE + 10, 40, 4, '#8a7a6a')
        txt(c, String(l + 1), x + 20, LINE + 26, '#9a8c7a')
      }
      R(c, 40, LINE - 1, 160, 1, GOLD)
      for (const n of notes) {
        if (n.hit) continue
        const y = LINE - (n.t - t) * SPEED
        if (y > LINE + 18 && !n.miss) { n.miss = true; combo = 0; say('MISS', RED) }
        if (y < -10 || n.miss) continue
        box(c, 56 + n.lane * 50, y - 6, 28, 8, notes.some(m => m !== n && m.t === n.t) ? '#f2a0c0' : '#d8a83a')
      }
      txt(c, `${hits}/${notes.length}`, GW - 8, 14, GOLD, 8, 'right')
      if (combo > 2) txt(c, `COMBO ${combo}`, 8, 14, '#f2a0c0', 8, 'left')
      if (wordT > 0) txt(c, word, GW / 2, 60 - (0.6 - wordT) * 20, wordCol, 10)
      if (notes.every(n => n.hit || n.miss)) { const k = (hits - strays * 0.5) / notes.length; g.score = k >= 0.85 ? 3 : k >= 0.65 ? 2 : k >= 0.35 ? 1 : 0 }
    },
    down(x) { lane(Math.floor((x - 45) / 50)) },
    key(k, d) { if (d && '123'.includes(k)) lane(+k - 1) },
  }
  if (import.meta.env.DEV) Object.assign(g, { _notes: notes, _t: () => t })
  function lane(l: number) {
    if (l < 0 || l > 2) return
    flash[l] = 1
    const n = notes.filter(n => !n.hit && !n.miss && n.lane === l && Math.abs((n.t - t) * SPEED) < 18).sort((a, b) => a.t - b.t)[0]
    if (!n) { strays++; combo = 0; say('WRONG KEY', RED); return beep(120, 0.05, 'square', 0.02) }
    n.hit = true; hits++; combo++; best = Math.max(best, combo)
    Math.abs((n.t - t) * SPEED) < 6 ? say('PERFECT', GREEN) : say('GOOD', GOLD)
    beep(PITCH[l] * (1 + (combo % 3) * 0.25), 0.18, 'triangle', 0.05)
  }
  return g
}

/** Lord's Study: crack the safe. Right, left, right, like a real one: the warmth bar fills and the dial clicks as you near each number. */
let safeKept: { combo: number[]; step: number } | null = null // numbers you already set stay set on the next attempt
function safe(): Game {
  const kept = safeKept && safeKept.step < 3 ? safeKept : null
  const combo = kept?.combo ?? [ri(40), ri(40), ri(40)], TIME = 45
  safeKept = { combo, step: kept?.step ?? 0 }
  let dial = 0, step = kept?.step ?? 0, strikes = 0, left = TIME, dragX: number | null = null, turn = 0, spin = 0, warm = 0, lastDir = 0, clickT = 0
  const dist = () => { const d = Math.abs(dial - combo[step]); return Math.min(d, 40 - d) }
  const g: Game = {
    title: 'Crack the safe dial', hint: 'Turn the dial either way (drag, hold the < > buttons, or ← →). The warmth bar fills as you near the number; on it the dial clicks and turns green. Press SET. Three numbers.', controls: 'DRAG / < > / ← → / SPACE', score: null,
    tick(c, dt) {
      left -= dt; clickT -= dt; timer(c, left, TIME)
      if (turn) { spin += dt; if (spin > 0.08) { spin = 0; rot(turn) } }
      warm += ((step < 3 && lastDir ? Math.max(0, 1 - dist() / 12) : 0) - warm) * Math.min(1, dt * 14)
      R(c, 4, 10, 232, 148, '#33261a')
      box(c, 14, 16, 140, 136, '#4a4c50'); disc(c, 84, 84, 56, '#2a2c30'); disc(c, 84, 84, 52, '#5a5c60')
      for (let i = 0; i < 40; i++) {
        const a = (i - dial) / 40 * Math.PI * 2 - Math.PI / 2
        R(c, 84 + Math.cos(a) * 45 - 1, 84 + Math.sin(a) * 45 - 1, i % 5 ? 2 : 3, i % 5 ? 2 : 3, i % 5 ? '#c8c8c8' : '#fff')
      }
      disc(c, 84, 84, 18, '#3a3c40'); R(c, 83, 26, 3, 10, RED)
      txt(c, String(dial).padStart(2, '0'), 84, 88, clickT > 0 ? GREEN : PAPER, 11)
      // the panel: which way, which number, how warm
      txt(c, step >= 3 ? 'OPEN!' : `NUMBER ${step + 1} OF 3`, 196, 26, GOLD, 7)
      for (let i = 0; i < 3; i++) box(c, 172 + i * 17, 34, 13, 14, i < step ? GREEN : i === step ? '#5a4a2a' : '#2a2219')
      for (let i = 0; i < 10; i++) R(c, 164 + i * 6.4, 56, 5, 12, warm * 10 > i + 0.5 ? (i > 7 ? '#fff1a8' : i > 4 ? '#ffb43a' : '#c0602a') : '#2a2219')
      txt(c, clickT > 0 ? 'CLICK!' : 'WARMTH', 196, 80, clickT > 0 ? GREEN : '#9a8c7a', 7)
      box(c, 164, 88, 28, 18, '#5a4a2a'); txt(c, '<', 178, 101, PAPER, 9); box(c, 200, 88, 28, 18, '#5a4a2a'); txt(c, '>', 214, 101, PAPER, 9)
      box(c, 164, 112, 64, 22, GOLD); txt(c, 'SET', 196, 127, INK, 9)
      txt(c, `STRIKES ${strikes}/3`, 196, 150, '#9a8c7a', 7)
      if (step >= 3) g.score = strikes === 0 ? 3 : 2
      else if (strikes >= 3 || left <= 0) g.score = step >= 2 ? 1 : 0
    },
    down(x, y) {
      if (inside(x, y, 164, 112, 64, 22)) return set()
      if (inside(x, y, 164, 88, 28, 18)) { turn = -1; spin = -0.25; return rot(-1) } // hold to keep turning
      if (inside(x, y, 200, 88, 28, 18)) { turn = 1; spin = -0.25; return rot(1) }
      dragX = x
    },
    move(x, _y, held) { if (held && dragX !== null && Math.abs(x - dragX) > 4) { rot(Math.sign(x - dragX)); dragX = x } },
    up() { dragX = null; turn = 0 },
    key(k, d) { if (k === 'arrowleft' || k === 'a') turn = d ? -1 : 0; if (k === 'arrowright' || k === 'd') turn = d ? 1 : 0; if (d && (k === ' ' || k === 'enter')) set(); if (d && turn) { spin = -0.2; rot(turn) } },
  }
  function rot(s: number) {
    dial = (dial + s + 40) % 40; lastDir = s
    if (step < 3 && dial === combo[step]) { clickT = 0.5; beep(1500, 0.04, 'square', 0.06) } else tick()
  }
  function set() {
    if (step >= 3) return
    if (dial === combo[step]) { step++; safeKept = step < 3 ? { combo, step } : null; lastDir = 0; beep(900, 0.1) } else { strikes++; bad() }
  }
  return g
}

/** Armory: drag each piece onto its shape on the stand, then fasten both buckles. */
function armour(): Game {
  const PIECES = [['HELM', 120, 34], ['CUIRASS', 120, 66], ['GAUNTLET', 92, 84], ['GREAVES', 120, 112]] as const
  const home = shuffle([0, 1, 2, 3]).map((p, i) => ({ p, x: 30 + i * 60, y: 140, placed: false, straps: 0 }))
  const buckles = (p: number) => { const [, x, y] = PIECES[p]; return [[x - 10, y + 2], [x + 10, y + 2]] as const }
  const TIME = 30
  let drag = -1, ox = 0, oy = 0, wrong = 0, left = TIME
  const done = (h: typeof home[number]) => h.placed && h.straps >= 2
  const g: Game = {
    title: 'Strap the armour on the stand', hint: 'Drag each piece onto its matching shape on the stand, then click both gold buckles to fasten it.', controls: 'DRAG + CLICK', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, TIME)
      R(c, 0, 126, GW, 34, '#2a2c30')
      R(c, 118, 30, 4, 96, '#5b3a20'); R(c, 100, 120, 40, 4, '#5b3a20'); R(c, 100, 56, 40, 3, '#5b3a20')
      for (let p = 0; p < 4; p++) if (!home.some(h => h.p === p && h.placed)) { // the shape it goes on
        const [name, x, y] = PIECES[p]; c.globalAlpha = 0.28; piece(c, p, x, y, false); c.globalAlpha = 1
        txt(c, name, x < 110 ? x - 16 : x + 34, y + 3, '#6a7a8a', 6, x < 110 ? 'right' : 'center')
      }
      home.forEach((h, i) => {
        const [, tx, ty] = PIECES[h.p], x = h.placed ? tx : h.x, y = h.placed ? ty : h.y
        piece(c, h.p, x, y, i === drag)
        if (h.placed) for (const [k, [bx, by]] of buckles(h.p).entries()) { box(c, bx - 3, by - 3, 6, 6, k < h.straps ? '#5a4a2a' : GOLD); if (k >= h.straps) R(c, bx - 1, by - 5, 2, 2, '#fff1a8') }
        if (!h.placed && i !== drag) txt(c, PIECES[h.p][0], h.x, 158, '#9a8c7a', 6)
      })
      txt(c, `${home.filter(done).length}/4 STRAPPED`, GW - 6, 12, '#9a8c7a', 6, 'right')
      if (home.every(done)) g.score = wrong === 0 ? 3 : wrong <= 2 ? 2 : 1
      else if (left <= 0) g.score = home.filter(done).length >= 3 ? 1 : 0
    },
    down(x, y) {
      for (const h of home) if (h.placed && h.straps < 2) { const [bx, by] = buckles(h.p)[h.straps]; if (Math.hypot(x - bx, y - by) < 8) { h.straps++; beep(h.straps === 2 ? 700 : 500, 0.05); return } }
      drag = home.findIndex(h => !h.placed && Math.abs(x - h.x) < 18 && Math.abs(y - h.y) < 16); if (drag >= 0) { ox = home[drag].x - x; oy = home[drag].y - y; tick() }
    },
    move(x, y) { if (drag >= 0) { home[drag].x = x + ox; home[drag].y = y + oy } },
    up() {
      if (drag < 0) return
      const h = home[drag], [, tx, ty] = PIECES[h.p]
      if (Math.hypot(h.x - tx, h.y - ty) < 18) { h.placed = true; beep(600, 0.05); beep(300, 0.12, 'square', 0.02) }
      else { if (PIECES.some(([, px, py], p) => p !== h.p && Math.hypot(h.x - px, h.y - py) < 18)) { wrong++; bad() } h.x = 30 + drag * 60; h.y = 140 } // the wrong shape is a strike
      drag = -1
    },
  }
  return g
}
function piece(c: C, p: number, x: number, y: number, lifted: boolean) {
  const S = '#a8b0b8', D = '#6a7078', L = '#d8e0e8'
  if (lifted) { c.globalAlpha = 0.3; R(c, x - 10, y + 12, 20, 3, '#000'); c.globalAlpha = 1 }
  if (p === 0) { box(c, x - 9, y - 9, 18, 16, S); R(c, x - 7, y - 2, 14, 2, '#1a1a1e'); R(c, x - 2, y - 13, 4, 5, RED); R(c, x - 7, y - 8, 4, 6, L) }
  if (p === 1) { box(c, x - 12, y - 10, 24, 22, S); R(c, x - 10, y - 8, 6, 16, L); R(c, x - 1, y - 8, 2, 18, D) }
  if (p === 2) { box(c, x - 6, y - 6, 12, 12, S); R(c, x - 6, y + 4, 12, 3, D); R(c, x - 4, y - 4, 3, 6, L) }
  if (p === 3) { box(c, x - 10, y - 8, 7, 16, S); box(c, x + 3, y - 8, 7, 16, S); R(c, x - 9, y - 7, 2, 12, L) }
}

/** Rain Loggia: three panes, each mistier. Wipe the rain off while drops keep landing, then say what was written behind it. */
function mirror(): Game {
  const CW = 30, CH = 18, fog = new Float32Array(CW * CH), WORDS = ['LOOK', 'BEHIND', 'YOU', 'TRUST', 'NO ONE', 'RUN', 'HIDE', 'LIAR', 'TOWER', 'SOON']
  const MIST = [0.14, 0.2, 0.26], DROP = [0.45, 0.32, 0.22], CLEAR = [0.8, 0.84, 0.88], TIME = 13, READ = 6
  let round = 0, msg = '', my = 0, opts: string[] = [], left = 0, read = -1, drop = 0, picked = -1
  const splash: { x: number; y: number; l: number }[] = []
  const start = () => {
    fog.fill(1); msg = WORDS[ri(WORDS.length)]; my = 50 + ri(70); left = TIME; read = -1; picked = -1
    opts = shuffle([msg, ...shuffle(WORDS.filter(w => w !== msg)).slice(0, round ? 3 : 2)])
  }
  start()
  const g: Game = {
    title: 'Wipe the barometer glass', hint: 'Three panes, each mistier with more rain. Wipe (drag) until the bar passes the gold line; then the glass mists over: pick the word that was written behind it.', controls: 'DRAG, THEN CLICK', score: null,
    tick(c, dt) {
      R(c, 0, 0, GW, GH, '#22333a')
      box(c, 40, 12, 160, 138, '#c9a35a'); R(c, 46, 18, 148, 126, '#4a6a7a')
      txt(c, `PANE ${round + 1}/3`, 6, 12, GOLD, 6, 'left')
      if (read < 0) {
        left -= dt; drop -= dt; timer(c, left, TIME)
        for (let i = 0; i < fog.length; i++) fog[i] = Math.min(1, fog[i] + dt * MIST[round])
        if (drop <= 0) {
          drop = DROP[round] + rnd() * 0.25
          const x = ri(CW), y = ri(CH); splash.push({ x, y, l: 0.4 })
          for (let yy = y - 2; yy <= y + 2; yy++) for (let xx = x - 2; xx <= x + 2; xx++) if (xx >= 0 && yy >= 0 && xx < CW && yy < CH) fog[yy * CW + xx] = 1
        }
        R(c, 60, 30, 40, 100, '#5a7a8a'); txt(c, msg, 120, my, '#c0283a', 14)
        for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { const a = fog[y * CW + x]; if (a > 0.05) R(c, 46 + x * 148 / CW, 18 + y * 126 / CH, 148 / CW + 1, 126 / CH + 1, `rgba(220,232,236,${a * 0.92})`) }
        for (const s of splash) { s.l -= dt; if (s.l > 0) { c.strokeStyle = `rgba(255,255,255,${s.l * 2})`; c.lineWidth = 1; c.beginPath(); c.arc(46 + (s.x + 0.5) * 148 / CW, 18 + (s.y + 0.5) * 126 / CH, (0.4 - s.l) * 30, 0, 7); c.stroke() } }
        const clear = fog.reduce((s, v) => s + (v < 0.35 ? 1 : 0), 0) / fog.length
        R(c, 210, 18, 8, 126, '#2a2219'); R(c, 210, 18 + 126 * (1 - clear), 8, 126 * clear, clear >= CLEAR[round] ? GREEN : BLUE); R(c, 206, 18 + 126 * (1 - CLEAR[round]), 16, 1, GOLD)
        if (clear >= CLEAR[round]) { read = READ; good() }
        else if (left <= 0) g.score = round >= 2 ? 1 : 0
      } else {
        if (picked < 0) { read -= dt; timer(c, read, READ); if (read <= 0) pick(-2) }
        R(c, 46, 18, 148, 126, '#dce8ec'); txt(c, 'WHAT WAS WRITTEN?', 120, 46, INK, 8)
        const bw = 140 / opts.length
        opts.forEach((w, i) => { const x = 50 + i * bw; box(c, x, 64, bw - 4, 26, picked !== -1 && w === msg ? GREEN : picked === i ? RED : '#5a4a2a'); txt(c, w, x + (bw - 4) / 2, 81, PAPER, w.length > 4 ? 6 : 7) })
      }
    },
    move(x, y, held) {
      if (!held || read >= 0) return
      const cx = (x - 46) / 148 * CW, cy = (y - 18) / 126 * CH
      for (let yy = Math.floor(cy - 3); yy <= cy + 3; yy++) for (let xx = Math.floor(cx - 3); xx <= cx + 3; xx++)
        if (xx >= 0 && yy >= 0 && xx < CW && yy < CH && Math.hypot(xx - cx, yy - cy) < 3) fog[yy * CW + xx] = Math.max(0, fog[yy * CW + xx] - 0.5)
      if (rnd() < 0.1) beep(1800 + rnd() * 600, 0.02, 'sine', 0.01)
    },
  }
  g.down = (x, y) => {
    if (read < 0) return g.move!(x, y, true)
    const i = Math.floor((x - 50) / (140 / opts.length)); if (picked === -1 && i >= 0 && i < opts.length && y > 60 && y < 94) pick(i)
  }
  function pick(i: number) {
    picked = i
    const ok = opts[i] === msg; ok ? good() : bad()
    setTimeout(() => { if (!ok) g.score = round >= 2 ? 1 : 0; else if (round === 2) g.score = 3; else { round++; start() } }, ok ? 500 : 1200)
  }
  return g
}

/** Linen Room: carry a candle along the panels; its flame leans toward the hollow one. Two walls, the second wider and gusty. */
function draftyPanel(): Game {
  const N = [6, 8]
  let round = 0, n = N[0], hollow = ri(n), cx = GW / 2, knocks = 0, total = 0, found = false, t = 0, gust = 0, gustDir = 0, gustIn = 2
  const knocked = new Set<number>()
  const PW = () => (GW - 24) / n, px0 = (i: number) => 12 + i * PW()
  const start = () => { n = N[round]; hollow = ri(n); knocks = 0; found = false; knocked.clear() }
  const g: Game = {
    title: 'Find the drafty panel', hint: 'Move the candle along the wall. Where the flame leans hardest, knock (click). Two walls: the second is wider and the wind gusts, so watch for a steady lean. Three knocks a wall.', controls: 'MOVE + CLICK', score: null,
    tick(c, dt) {
      t += dt
      if (round === 1 && !found) { gustIn -= dt; gust -= dt; if (gustIn <= 0) { gustIn = 1.2 + rnd() * 1.5; gust = 0.5; gustDir = rnd() < 0.5 ? -1 : 1 } }
      R(c, 0, 0, GW, GH, '#30302a')
      for (let i = 0; i < n; i++) {
        const x = px0(i), w = PW() - 4
        box(c, x, 20, w, 90, knocked.has(i) ? (i === hollow ? '#3a2a1a' : '#4a4a40') : '#5a5a4a')
        R(c, x + 3, 24, w - 6, 38, '#00000020'); R(c, x + 3, 66, w - 6, 38, '#00000020')
        if (found && i === hollow) R(c, x + 2, 22, w - 4, 86, '#0a0806')
        if (knocked.has(i) && i !== hollow) { R(c, x + w / 2 - 4, 60, 8, 2, '#c0283a'); R(c, x + w / 2 - 1, 57, 2, 8, '#c0283a') }
      }
      const px = px0(hollow) + PW() / 2 - 2, d = Math.abs(cx - px), k = Math.max(0, 1 - d / 70)
      const lean = (px - cx > 0 ? 1 : -1) * k * 7 + Math.sin(t * (8 + k * 30)) * (0.5 + k * 2.5) + (gust > 0 ? gustDir * 6 : 0)
      R(c, cx - 3, 124, 6, 22, '#e8dcc0'); R(c, cx - 1, 120, 2, 4, '#2a2219')
      c.fillStyle = '#ffb43a'; c.beginPath(); c.moveTo(cx - 4, 121); c.quadraticCurveTo(cx + lean, 104, cx + lean * 1.4, 100); c.quadraticCurveTo(cx + lean, 112, cx + 4, 121); c.fill()
      c.fillStyle = '#fff1a8'; c.beginPath(); c.moveTo(cx - 2, 121); c.quadraticCurveTo(cx + lean * 0.7, 110, cx + lean, 106); c.lineTo(cx + 2, 121); c.fill()
      txt(c, `WALL ${round + 1}/2`, 6, GH - 4, GOLD, 7, 'left'); txt(c, `KNOCKS ${knocks}/3`, GW - 6, GH - 4, '#9a8c7a', 7, 'right')
    },
    move(x) { cx = Math.max(10, Math.min(GW - 10, x)) },
    down(x, y) {
      g.move!(x, y, false)
      if (y > 112 || found || g.score !== null) return
      const i = Math.floor((x - 12) / PW()); if (i < 0 || i >= n || knocked.has(i)) return
      knocked.add(i); knocks++; total++
      if (i === hollow) {
        found = true; beep(160, 0.3, 'sine', 0.08)
        setTimeout(() => { if (round === 1) g.score = total <= 2 ? 3 : total <= 4 ? 2 : 1; else { round++; start() } }, 600)
      } else { beep(90, 0.08, 'square', 0.05); if (knocks >= 3) setTimeout(() => { g.score = round ? 1 : 0 }, 300) }
    },
    key(k, d) { if (d && (k === 'arrowleft' || k === 'a')) cx = Math.max(10, cx - 12); if (d && (k === 'arrowright' || k === 'd')) cx = Math.min(GW - 10, cx + 12) },
  }
  return g
}

// ---------------------------------------------------------------- cellars


/** Crypt: heave the tomb lid in rhythm. A mark swings between your hands: shove with the hand it reaches. */
function tombLid(): Game {
  const TIME = 14
  let lid = 0, last = '', left = TIME, slips = 0, jolt = 0, t = 0, word = '', wordT = 0
  const mark = () => (Math.sin(t * 3.2 - Math.PI / 2) + 1) / 2 // 0 = left hand, 1 = right hand; it lingers at each end
  const g: Game = {
    title: 'Slide the tomb lid', hint: 'A mark swings between two hands. When it reaches the LEFT hand press A (or tap left); at the RIGHT hand press D (or tap right). Off-beat or the same hand twice barely moves it.', controls: 'A / D  or  TAP LEFT / RIGHT', score: null,
    tick(c, dt) {
      t += dt; left -= dt; wordT -= dt; timer(c, left, TIME); jolt = Math.max(0, jolt - dt * 30)
      lid = Math.max(0, lid - dt * 0.02)
      R(c, 0, 0, GW, GH, '#1d2a24')
      // the rhythm bar
      const m = mark()
      R(c, 30, 18, 180, 14, '#0e1612'); R(c, 30, 18, 40, 14, m < 0.2 ? '#2e8a4a' : '#24402e'); R(c, 170, 18, 40, 14, m > 0.8 ? '#2e8a4a' : '#24402e')
      txt(c, 'A', 50, 29, PAPER, 8); txt(c, 'D', 190, 29, PAPER, 8)
      R(c, 30 + m * 176, 15, 4, 20, GOLD)
      if (wordT > 0) txt(c, word, GW / 2, 46, word === 'HEAVE!' ? GREEN : RED, 8)
      box(c, 30, 60, 180, 70, '#5a5f5c'); R(c, 36, 66, 168, 58, '#0a0c0a')
      if (lid > 0.2) { R(c, 60, 80, 20, 6, '#d8d0bc'); disc(c, 56, 83, 5, '#d8d0bc') }
      if (lid > 0.5) { R(c, 110, 90, 14, 8, GOLD) }
      const lx = 26 + lid * 150 + (rnd() - 0.5) * jolt
      box(c, lx, 54, 188, 48, '#7a7f7c'); R(c, lx + 80, 64, 28, 4, '#8a8f8c'); R(c, lx + 92, 58, 4, 28, '#8a8f8c')
      R(c, 0, 146, lid * GW, 4, GOLD)
      if (lid >= 0.99) g.score = slips <= 3 ? 3 : 2 // play-test: the slip above runs first, so a full lid read 0.9997 and never won
      else if (left <= 0) g.score = lid > 0.6 ? 1 : 0
    },
    down(x) { shove(x < GW / 2 ? 'l' : 'r') },
    key(k, d) { if (!d) return; if (k === 'a' || k === 'arrowleft') shove('l'); if (k === 'd' || k === 'arrowright') shove('r') },
  }
  function shove(s: string) {
    if (g.score !== null) return
    const m = mark(), onBeat = s !== last && (s === 'l' ? m < 0.2 : m > 0.8)
    last = s
    if (onBeat) { lid = Math.min(1, lid + 0.17 * (1 - lid * 0.4)); jolt = 5; word = 'HEAVE!'; beep(70 + rnd() * 30, 0.12, 'sawtooth', 0.05) } // heavier the further it goes
    else { slips++; lid = Math.min(1, lid + 0.015); word = 'OFF THE BEAT'; bad() }
    wordT = 0.4
  }
  return g
}

/** Vault: balance the sealed purse on the scales with as few coins as you can. Then a second purse lands: balance again. */
function scales(): Game {
  const VAL = [1, 2, 5, 10], COL = ['#c97a4a', '#d8d8d8', '#f5d76f', '#fff1a8']
  const fewest = (n: number) => { let k = 0; for (const v of [10, 5, 2, 1]) { k += Math.floor(n / v); n %= v } return k }
  const first = 7 + ri(17), second = 4 + ri(12), TIME = 30
  let target = first, coins: number[] = [], tilt = 0, left = TIME, round = 0, wait = 0, fall = 0
  const g: Game = {
    title: 'Stack the Hoard on the scales', hint: 'The purse is sealed: you do not know its weight. Add coins (click a stack) and read the beam; click the pan to take the last coin off. Balance exactly with the fewest coins, then a second sealed purse lands: balance again.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, TIME)
      if (wait > 0) { wait -= dt; if (wait <= 0) { round = 1; target = first + second; fall = 1; bad() } }
      fall = Math.max(0, fall - dt * 2.5)
      const sum = coins.reduce((s, v) => s + v, 0)
      tilt += (Math.max(-1, Math.min(1, (target - sum) / 6)) * 0.3 - tilt) * dt * 6
      R(c, 0, 0, GW, GH, '#33301a')
      R(c, 118, 30, 4, 80, '#c9a35a'); R(c, 100, 108, 40, 6, '#5a3a20')
      c.save(); c.translate(120, 34); c.rotate(tilt); R(c, -70, -2, 140, 4, '#c9a35a'); c.restore()
      const lx = 120 - 62 * Math.cos(tilt), rx = 120 + 62 * Math.cos(tilt), ly = 54 - Math.sin(tilt) * 62, ry = 54 + Math.sin(tilt) * 62
      R(c, lx - 20, ly, 40, 4, '#8a6a2a'); R(c, rx - 20, ry, 40, 4, '#8a6a2a')
      box(c, lx - 10, ly - 18, 20, 18, '#6a3a2a'); txt(c, '?', lx, ly - 6, GOLD, 8)
      if (round) { const y = ly - 36 - fall * 60; box(c, lx - 9, y, 18, 16, '#4a2a3a'); txt(c, '+?', lx, y + 11, '#f2a0c0', 7) }
      coins.forEach((v, i) => R(c, rx - 14 + (i % 4) * 7, ry - 4 - Math.floor(i / 4) * 5, 7, 4, COL[VAL.indexOf(v)]))
      VAL.forEach((v, i) => { const x = 40 + i * 54; for (let k = 0; k < 4; k++) R(c, x - 10, 140 - k * 4, 20, 4, COL[i]); txt(c, `${v}`, x, 154, PAPER, 8) })
      txt(c, `PAN ${sum}`, GW - 6, 14, '#9a8c7a', 7, 'right')
      if (wait > 0) txt(c, 'BALANCED… WAIT', GW / 2, 118, GREEN, 7)
      if (round === 0 && wait <= 0 && sum === target && Math.abs(tilt) < 0.02) { wait = 0.8; good() }
      else if (round === 1 && sum === target && Math.abs(tilt) < 0.02) g.score = coins.length <= fewest(target) + 2 ? 3 : 2
      else if (left <= 0) g.score = round && Math.abs(sum - target) <= 1 ? 1 : 0
    },
    down(x, y) {
      if (wait > 0) return
      if (y > 125) { const i = Math.round((x - 40) / 54); if (i >= 0 && i < 4) { coins.push(VAL[i]); beep(1200 + i * 200, 0.04) } }
      else if (x > 140 && y > 40 && y < 115 && coins.length) { coins.pop(); beep(600, 0.04) }
    },
  }
  return g
}

/** Dungeon: a séance in three sittings. The planchette spells a word, longer and quicker each time; spell it back. */
function seance(): Game {
  const WORDS = [['WAX', 'OWL', 'ASH', 'BONE', 'COLD'], ['KEYS', 'BELL', 'ROSE', 'CROWN', 'TOWER'], ['RAVEN', 'CANDLE', 'SHADOW', 'HOLLOW', 'LANTERN']], PER = [0.9, 0.72, 0.58]
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
  const at = (ch: string) => { const i = L.indexOf(ch), row = i < 13 ? 0 : 1, k = row ? i - 13 : i; return [24 + k * 16, 56 + row * 32 + Math.abs(k - 6) * 2] as const }
  let level = 0, word = '', t = 0, typed = '', misses = 0, pause = 0
  const start = () => { word = WORDS[level][ri(WORDS[level].length)]; t = 0; typed = '' }
  const showFor = () => 0.6 + word.length * PER[level] + 0.4
  start()
  const g: Game = {
    title: 'Hold a séance', hint: 'Three sittings, each word longer and the planchette quicker. Watch it spell, then click the letters back. One wrong letter allowed.', controls: 'CLICK LETTERS', score: null,
    tick(c, dt) {
      t += dt
      if (pause > 0) { pause -= dt; if (pause <= 0) { if (level === 2) g.score = misses ? 2 : 3; else { level++; start() } } }
      R(c, 0, 0, GW, GH, '#1a1418'); box(c, 8, 18, 224, 108, '#6a4a2a'); R(c, 12, 22, 216, 100, '#8a6a3a')
      txt(c, 'YES', 30, 40, INK, 8); txt(c, 'NO', 210, 40, INK, 8); txt(c, `SITTING ${level + 1}/3`, GW / 2, 12, '#c9e8ff', 7)
      for (const ch of L) { const [x, y] = at(ch); txt(c, ch, x, y + 4, INK, 9) }
      const per = PER[level], i = Math.floor((t - 0.6) / per), showing = t < showFor()
      if (showing && i >= 0 && i < word.length) {
        const [x, y] = at(word[i]), [px, py] = i ? at(word[i - 1]) : [120, 120], k = Math.min(1, ((t - 0.6) % per) / (per * 0.55))
        const ex = px + (x - px) * k, ey = py + (y - py) * k
        c.globalAlpha = 0.85; c.fillStyle = '#e8dcc0'; c.beginPath(); c.moveTo(ex, ey - 14); c.lineTo(ex + 12, ey + 10); c.lineTo(ex - 12, ey + 10); c.fill(); c.globalAlpha = 1
        c.strokeStyle = '#3a2414'; c.lineWidth = 1; c.beginPath(); c.arc(ex, ey, 5, 0, 7); c.stroke()
      }
      txt(c, pause > 0 ? 'THE SPIRIT IS PLEASED' : showing ? 'THE SPIRIT SPEAKS…' : typed.padEnd(word.length, '_').split('').join(' '), GW / 2, 146, pause > 0 ? GREEN : showing ? '#c9e8ff' : GOLD, 10)
    },
    down(x, y) {
      if (t < showFor() || pause > 0 || g.score !== null) return
      const ch = L.find(ch => { const [lx, ly] = at(ch); return Math.abs(x - lx) < 8 && Math.abs(y - ly) < 10 }); if (!ch) return
      typed += ch
      if (word[typed.length - 1] !== ch) { bad(); misses++; if (misses > 1) g.score = level >= 2 ? 1 : 0; else { t = -0.4; typed = '' } return } // one slip: the spirit spells it again
      beep(330 + typed.length * 80, 0.12, 'sine', 0.05)
      if (typed === word) { pause = 0.9; good() }
    },
  }
  return g
}

/** Ice House: chip the cracks before the ice heals them. Deep cracks take two blows; frost glints are not cracks. */
function ice(): Game {
  const cracks: { x: number; y: number; t: number; life: number; a: number; hp: number; glint: boolean }[] = []
  const chips: { x: number; y: number; vx: number; vy: number; l: number }[] = []
  const NEED = 12, TIME = 16
  let left = TIME, hits = 0, spawn = 0, word = '', wordT = 0
  const g: Game = {
    title: 'Chip the ice before it refreezes', hint: 'Click each crack before it heals. Thick blue cracks take two blows. Do not hit the white frost glints: they cost a chip. Twelve chips frees the rose.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; wordT -= dt; timer(c, left, TIME); spawn -= dt
      if (spawn <= 0 && cracks.length < 4) {
        spawn = 0.45 + rnd() * 0.35
        const glint = rnd() < 0.22, deep = !glint && rnd() < 0.3
        cracks.push({ x: 50 + rnd() * 140, y: 30 + rnd() * 90, t: 0, life: (glint ? 1.6 : 1.3) - hits * 0.04, a: rnd() * 3, hp: deep ? 2 : 1, glint }) // they heal faster as you go
      }
      R(c, 0, 0, GW, GH, '#1e2a33')
      box(c, 40, 20, 160, 120, '#a8e0f0'); R(c, 44, 24, 50, 20, '#d8f8ff'); R(c, 40, 120, 160, 20, '#7ac0d8')
      c.globalAlpha = 0.3 + hits / NEED * 0.7; R(c, 100, 60, 40, 30, '#c0283a'); R(c, 116, 52, 8, 10, '#2e6a38'); c.globalAlpha = 1
      for (let i = cracks.length - 1; i >= 0; i--) {
        const k = cracks[i]; k.t += dt
        if (k.t > k.life) { cracks.splice(i, 1); continue }
        const fade = 1 - k.t / k.life * 0.6
        if (k.glint) { // frost: a sparkle, not a crack
          const s = 4 + Math.sin(k.t * 12) * 2; c.globalAlpha = fade; R(c, k.x - s, k.y - 1, s * 2, 2, '#fff'); R(c, k.x - 1, k.y - s, 2, s * 2, '#fff'); R(c, k.x - 2, k.y - 2, 4, 4, '#eaffff'); c.globalAlpha = 1
          continue
        }
        c.strokeStyle = k.hp > 1 ? `rgba(20,60,140,${fade})` : `rgba(20,40,60,${fade})`; c.lineWidth = k.hp > 1 ? 3.5 : 2; c.beginPath()
        for (let j = 0; j < 4; j++) { const a = k.a + j * 1.6; c.moveTo(k.x, k.y); c.lineTo(k.x + Math.cos(a) * 12, k.y + Math.sin(a) * 12); c.lineTo(k.x + Math.cos(a + 0.4) * 18, k.y + Math.sin(a + 0.4) * 18) }
        c.stroke(); disc(c, k.x, k.y, 2, '#14283a')
      }
      for (const p of chips) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.l -= dt; if (p.l > 0) R(c, p.x, p.y, 3, 3, '#e8ffff') }
      if (wordT > 0) txt(c, word, GW / 2, 16, RED, 7)
      txt(c, `CHIPS ${hits}/${NEED}`, GW - 6, GH - 4, '#9a8c7a', 7, 'right')
      if (hits >= NEED) g.score = left > 4 ? 3 : 2
      else if (left <= 0) g.score = hits >= 8 ? 1 : 0
    },
    down(x, y) {
      const i = cracks.findIndex(k => Math.hypot(k.x - x, k.y - y) < 16)
      if (i < 0) { beep(200, 0.04, 'square', 0.02); return }
      const k = cracks[i]
      if (k.glint) { cracks.splice(i, 1); hits = Math.max(0, hits - 1); word = 'FROST! -1'; wordT = 0.6; bad(); return }
      if (--k.hp > 0) { k.t = Math.max(0, k.t - 0.4); beep(900, 0.05, 'triangle', 0.05); return } // a deep crack: once more
      cracks.splice(i, 1); hits++; beep(1400 + rnd() * 400, 0.05, 'triangle', 0.05)
      for (let j = 0; j < 10; j++) chips.push({ x: k.x, y: k.y, vx: (rnd() - 0.5) * 160, vy: -rnd() * 140, l: 0.6 })
    },
  }
  return g
}

/** Smugglers' Tunnels: walk the dark maze to the blue exit. The candle flame leans toward fresh air. */
function tunnels(): Game {
  const MW = 11, MH = 7, wall = new Uint8Array(MW * MH * 4).fill(1) // per cell: N E S W
  const seen = new Uint8Array(MW * MH), stack = [0]; seen[0] = 1
  while (stack.length) { // carve a maze by depth-first backtracking
    const cur = stack[stack.length - 1], x = cur % MW, y = Math.floor(cur / MW)
    const opts = ([[0, -1, 0, 2], [1, 0, 1, 3], [0, 1, 2, 0], [-1, 0, 3, 1]] as const).filter(([dx, dy]) => { const nx = x + dx, ny = y + dy; return nx >= 0 && ny >= 0 && nx < MW && ny < MH && !seen[ny * MW + nx] })
    if (!opts.length) { stack.pop(); continue }
    const [dx, dy, w, back] = opts[ri(opts.length)], n = (y + dy) * MW + x + dx
    wall[cur * 4 + w] = 0; wall[n * 4 + back] = 0; seen[n] = 1; stack.push(n)
  }
  const ex = MW - 1, ey = MH - 1, S = 20, ox = (GW - MW * S) / 2, oy = 12, TIME = 35
  const shortest = (() => { const d = new Int16Array(MW * MH).fill(-1), q = [0]; d[0] = 0; while (q.length) { const c = q.shift()!; for (let k = 0; k < 4; k++) if (!wall[c * 4 + k]) { const n = c + [-MW, 1, MW, -1][k]; if (d[n] < 0) { d[n] = d[c] + 1; q.push(n) } } } return d[ey * MW + ex] })()
  const trail = new Uint8Array(MW * MH); trail[0] = 1
  let px = 0, py = 0, left = TIME, steps = 0, t = 0
  const g: Game = {
    title: 'Find the way by the candle’s lean', hint: 'You are the candle. Walk the dark tunnels (arrows / WASD, or tap the side to go) to the blue EXIT, bottom right. The flame and the little arrow lean toward fresh air; chalk dots mark where you have been.', controls: 'ARROWS / WASD / TAP', score: null,
    tick(c, dt) {
      t += dt; left -= dt; timer(c, left, TIME)
      R(c, 0, 0, GW, GH, '#0a0806')
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
        const d = Math.hypot(x - px, y - py); if (d > 2.6) continue
        const a = 1 - d / 2.7, X = ox + x * S, Y = oy + y * S, i = (y * MW + x) * 4
        c.globalAlpha = a; R(c, X, Y, S, S, '#3a3028')
        if (wall[i]) R(c, X, Y, S, 3, '#6a5a48'); if (wall[i + 1]) R(c, X + S - 3, Y, 3, S, '#6a5a48')
        if (wall[i + 2]) R(c, X, Y + S - 3, S, 3, '#2a2018'); if (wall[i + 3]) R(c, X, Y, 3, S, '#6a5a48')
        if (trail[y * MW + x] && !(x === px && y === py)) R(c, X + S / 2 - 1, Y + S / 2 - 1, 3, 3, '#d8d0bc')
        c.globalAlpha = 1
      }
      const EX = ox + ex * S, EY = oy + ey * S, pulse = 0.5 + Math.sin(t * 4) * 0.25 // the exit always glows, however far
      c.globalAlpha = pulse; R(c, EX + 2, EY + 2, S - 4, S - 4, '#8fd0ff'); c.globalAlpha = 1; txt(c, 'EXIT', EX + S / 2, EY - 3, BLUE, 6)
      const cx = ox + px * S + S / 2, cy = oy + py * S + S / 2, ang = Math.atan2(ey - py, ex - px)
      R(c, cx - 2, cy, 4, 7, '#e8dcc0')
      c.fillStyle = '#ffb43a'; c.beginPath(); c.moveTo(cx - 3, cy); c.lineTo(cx + Math.cos(ang) * 7, cy - 9 + Math.sin(ang) * 4); c.lineTo(cx + 3, cy); c.fill()
      c.fillStyle = '#fff1a8'; R(c, cx + Math.cos(ang) * 13 - 1.5, cy + Math.sin(ang) * 13 - 1.5, 3, 3, '#fff1a8') // the draught's arrow
      if (t < 3) { R(c, 0, GH - 22, GW, 16, '#000000b0'); txt(c, 'YOU ARE THE CANDLE · REACH THE BLUE EXIT', GW / 2, GH - 11, GOLD, 6) }
      if (px === ex && py === ey) g.score = steps <= shortest + 8 ? 3 : 2
      else if (left <= 0) g.score = px + py >= (MW + MH) / 2 ? 1 : 0
    },
    key(k, d) { if (!d) return; const m = { arrowup: 0, w: 0, arrowright: 1, d: 1, arrowdown: 2, s: 2, arrowleft: 3, a: 3 }[k]; if (m !== undefined) go(m) },
    down(x, y) { const cx = ox + px * S + S / 2, cy = oy + py * S + S / 2, dx = x - cx, dy = y - cy; go(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0)) },
  }
  function go(dir: number) {
    if (g.score !== null) return
    if (wall[(py * MW + px) * 4 + dir]) { beep(90, 0.04, 'square', 0.02); return }
    px += [0, 1, 0, -1][dir]; py += [-1, 0, 1, 0][dir]; steps++; trail[py * MW + px] = 1; beep(240 + ri(40), 0.03, 'triangle', 0.02)
  }
  return g
}

// ---------------------------------------------------------------- tower

/** Bell Tower: pull the rope at the top of each swing until the great bell rings out. */
function bellRope(): Game {
  const TIME = 16, RING = 1.15
  let ang = 0.15, vel = 0, power = 0, left = TIME, pulls = 0, rung = false, word = '', wordT = 0, side = 0
  const amp = () => Math.acos(Math.max(-1, 1 - (vel * vel / 2 + 9 * (1 - Math.cos(ang))) / 9)) // how high this swing will reach
  const atTop = () => Math.abs(ang) > 0.55 * amp() && Math.sign(ang) !== side // the outer part of the swing, one pull a side (simulated: rings in ~3-7 s on the beat)
  const g: Game = {
    title: 'Pull the rope on the swing', hint: 'Pull when the rope glows green (the bell at the top of its swing). Pull while it rushes and you stall it. Fill the bar to ring it.', controls: 'CLICK / SPACE', score: null,
    tick(c, dt) {
      left -= dt; wordT -= dt; timer(c, left, TIME)
      if (!rung) { vel += -Math.sin(ang) * 9 * dt; vel *= 1 - dt * 0.08; ang += vel * dt } // playtest: at 0.25 damping the swing topped out below the ring line
      power = Math.max(power * (1 - dt * 0.5), Math.abs(ang))
      R(c, 0, 0, GW, GH, '#2c2a26'); R(c, 20, 18, 200, 8, '#4a3420')
      c.save(); c.translate(120, 26); c.rotate(ang)
      R(c, -3, 0, 6, 30, '#3a2414')
      c.fillStyle = '#a8844a'; c.beginPath(); c.moveTo(-14, 30); c.quadraticCurveTo(-16, 64, -28, 74); c.lineTo(28, 74); c.quadraticCurveTo(16, 64, 14, 30); c.fill()
      R(c, -14, 30, 6, 40, '#c9a35a'); disc(c, 0, 76, 5, '#5a4a2a')
      c.restore()
      const ready = atTop() && !rung, ropeY = 100 + Math.sin(ang) * 20
      R(c, 160, 26, 2, ropeY - 26, ready ? GREEN : '#c8b890'); box(c, 155, ropeY, 12, 12, ready ? GREEN : '#c9a35a')
      if (ready) txt(c, 'PULL!', 186, ropeY + 10, GREEN, 7)
      if (wordT > 0) txt(c, word, GW / 2, 118, RED, 8)
      R(c, 20, 140, 200, 6, '#2a2219'); R(c, 20, 140, Math.min(1, power / RING) * 200, 6, power > RING ? GREEN : GOLD); R(c, 218, 136, 2, 14, GREEN)
      txt(c, `PULLS ${pulls}`, GW - 6, 14, '#9a8c7a', 6, 'right')
      if (Math.abs(ang) > RING && !rung) { rung = true; beep(98, 1.2, 'sine', 0.12); beep(196, 1, 'sine', 0.05); setTimeout(() => { g.score = pulls <= 7 ? 3 : 2 }, 500) }
      else if (left <= 0 && !rung) g.score = power > 0.8 ? 1 : 0
    },
    down() { pull() }, key(k, d) { if (d && (k === ' ' || k === 'enter')) pull() },
  }
  function pull() {
    if (rung) return
    pulls++
    if (atTop()) { vel += Math.sign(vel || -ang || 1) * 0.9; side = Math.sign(ang); beep(200, 0.05) } // along the swing: the old pull could push against it and never ring else { vel *= 0.6; word = 'OFF THE SWING: STALLED'; wordT = 0.6; bad() }
  }
  return g
}

/** Clock Room: the great clock has stopped. Set it to the time on the Steward's card: tap the hour, then the minutes. Three cards, harder to read each time. */
function stoppedClock(): Game {
  const NUM = ['TWELVE', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE', 'TEN', 'ELEVEN', 'TWELVE']
  const MINW: Record<number, string> = { 5: 'FIVE', 10: 'TEN', 15: 'QUARTER', 20: 'TWENTY', 25: 'TWENTY-FIVE', 30: 'HALF' }
  const words = (h: number, m: number) => m === 0 ? [NUM[h], "O'CLOCK"] : m <= 30 ? [`${MINW[m]} PAST`, NUM[h]] : [`${MINW[60 - m]} TO`, NUM[h % 12 + 1]]
  const CX = 84, CY = 84, RAD = 60, TIME = 12, PEEK = 2.5
  let round = 0, h = 0, m = 0, setH = 12, setM = 0, stage: 'hour' | 'min' | 'done' = 'hour', t = 0, misses = 0, shownH = 0, shownM = 0, verdict = 0
  const start = () => { h = 1 + ri(12); m = round === 1 ? [0, 15, 30, 45, 10, 20, 40, 50][ri(8)] : ri(12) * 5; setH = 12; setM = 0; stage = 'hour'; t = 0; verdict = 0 }
  start()
  const at = (k: number, r: number) => [CX + Math.sin(k / 12 * Math.PI * 2) * r, CY - Math.cos(k / 12 * Math.PI * 2) * r] as const
  const g: Game = {
    title: 'Set the stopped clock', hint: 'Read the time on the Steward’s card, then tap the clock face: first the hour, then the minutes (each number is five minutes). Card 2 is in words; card 3 is only shown for a moment. One mistake allowed.', controls: 'TAP THE NUMBERS', score: null,
    tick(c, dt) {
      t += dt
      if (stage !== 'done') { timer(c, TIME - t, TIME); if (t >= TIME) check() }
      // the hands sweep to where you set them
      const tH = (setH % 12) * 5 + setM / 12, tM = setM
      shownH += (tH - shownH) * Math.min(1, dt * 10); shownM += (tM - shownM) * Math.min(1, dt * 10)
      R(c, 0, 0, GW, GH, '#2e2a22')
      disc(c, CX, CY, RAD + 6, '#5b3a20'); disc(c, CX, CY, RAD, '#e8dcc0'); disc(c, CX, CY, RAD - 3, '#f2e8d0')
      for (let k = 0; k < 60; k++) { const [x, y] = at(k / 5, RAD - 6); R(c, x - (k % 5 ? 0.5 : 1), y - (k % 5 ? 0.5 : 1), k % 5 ? 1 : 2, k % 5 ? 1 : 2, '#6a5a48') }
      for (let k = 1; k <= 12; k++) { const [x, y] = at(k, RAD - 16), on = stage === 'hour' ? false : stage === 'min' ? k === setH : false; txt(c, String(k), x, y + 3, on ? RED : INK, 8) }
      const hand = (v: number, len: number, w: number, col: string) => { const a = v / 60 * Math.PI * 2; c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.moveTo(CX, CY); c.lineTo(CX + Math.sin(a) * len, CY - Math.cos(a) * len); c.stroke(); c.lineCap = 'butt' }
      hand(shownH, 30, 4, '#2a1a10'); hand(shownM, 46, 2, '#2a1a10'); disc(c, CX, CY, 4, GOLD)
      // the Steward's card
      box(c, 160, 30, 72, 60, '#fff4d8'); txt(c, `CARD ${round + 1}/3`, 196, 42, '#8a6a3a', 6)
      const hidden = round === 2 && t > PEEK && stage !== 'done'
      if (hidden) txt(c, '? ? ?', 196, 66, '#8a6a3a', 10)
      else if (round === 1) { const [a, b] = words(h, m); txt(c, a, 196, 60, INK, a.length > 9 ? 6 : 7); txt(c, b, 196, 74, INK, 8) }
      else txt(c, `${h}:${String(m).padStart(2, '0')}`, 196, 70, INK, 12)
      txt(c, stage === 'hour' ? 'TAP THE HOUR' : stage === 'min' ? 'NOW THE MINUTES' : verdict > 0 ? 'RIGHT ON TIME!' : 'WRONG TIME', 196, 112, stage === 'done' ? (verdict > 0 ? GREEN : RED) : GOLD, 6)
      if (stage === 'done' && verdict < 0) txt(c, `IT WAS ${h}:${String(m).padStart(2, '0')}`, 196, 124, '#9a8c7a', 6)
      txt(c, `MISSES ${misses}/1`, 196, 150, '#9a8c7a', 6)
    },
    down(x, y) {
      if (stage === 'done' || Math.hypot(x - CX, y - CY) > RAD + 8 || Math.hypot(x - CX, y - CY) < 10) return
      let k = Math.round(Math.atan2(x - CX, -(y - CY)) / (Math.PI * 2) * 12); if (k <= 0) k += 12
      if (stage === 'hour') { setH = k; stage = 'min'; beep(500, 0.05) }
      else { setM = (k % 12) * 5; beep(700, 0.05); check() }
    },
  }
  function check() {
    if (stage === 'done') return
    stage = 'done'
    const ok = setH === h && setM === m; verdict = ok ? 1 : -1; ok ? good() : bad()
    if (!ok) misses++
    setTimeout(() => {
      if (!ok && misses > 1) g.score = round >= 2 ? 1 : 0
      else if (ok && round === 2) g.score = misses ? 2 : 3
      else { if (ok) round++; start() }
    }, ok ? 700 : 1600)
  }
  return g
}

/** Observatory: three constellations, each bigger and quicker. Join the stars in the order they were traced. */
function constellation(): Game {
  const LEN = [5, 6, 7], N = [9, 11, 13], PER = [0.5, 0.42, 0.36]
  let round = 0, stars: { x: number; y: number }[] = [], path: number[] = [], got: number[] = [], t = 0, misses = 0, pause = 0
  const start = () => {
    stars = Array.from({ length: N[round] }, () => ({ x: 20 + rnd() * 200, y: 22 + rnd() * 110 }))
    for (let k = 0; k < 60; k++) for (const a of stars) for (const b of stars) if (a !== b && Math.hypot(a.x - b.x, a.y - b.y) < 24) { b.x = 20 + rnd() * 200; b.y = 22 + rnd() * 110 }
    path = shuffle([...stars.keys()]).slice(0, LEN[round]); got = []; t = 0
  }
  const showFor = () => path.length * PER[round] + 1
  start()
  const g: Game = {
    title: 'Join the constellation', hint: 'Three skies, each with more stars and a quicker trace. Watch it drawn, then click its stars in the same order. One slip allowed.', controls: 'CLICK', score: null,
    tick(c, dt) {
      t += dt
      if (pause > 0) { pause -= dt; if (pause <= 0) { if (round === 2) g.score = misses ? 2 : 3; else { round++; start() } } }
      R(c, 0, 0, GW, GH, '#0c1028')
      for (let i = 0; i < 40; i++) R(c, (i * 53) % GW, (i * 37) % GH, 1, 1, '#ffffff40')
      const showing = t < showFor(), show = Math.min(path.length, Math.floor(t / PER[round]) + 1)
      c.strokeStyle = showing ? 'rgba(242,193,78,.8)' : 'rgba(143,208,255,.8)'; c.lineWidth = 1.5; c.beginPath()
      const line = showing ? path.slice(0, show) : got
      line.forEach((s, i) => i ? c.lineTo(stars[s].x, stars[s].y) : c.moveTo(stars[s].x, stars[s].y)); c.stroke()
      stars.forEach((s, i) => { const tw = Math.sin(t * 3 + i) * 0.5 + 1; disc(c, s.x, s.y, 2.5 + tw, got.includes(i) ? BLUE : '#fff8d8'); R(c, s.x - 6, s.y, 12, 1, '#ffffff30'); R(c, s.x, s.y - 6, 1, 12, '#ffffff30') })
      txt(c, pause > 0 ? 'THE SKY ANSWERS' : showing ? `SKY ${round + 1}/3 · WATCH` : `SKY ${round + 1}/3 · ${got.length}/${path.length}`, GW / 2, GH - 6, pause > 0 ? GREEN : GOLD)
      txt(c, `SLIPS ${misses}/1`, GW - 4, 9, '#9a8c7a', 6, 'right')
    },
    down(x, y) {
      if (t < showFor() || pause > 0 || g.score !== null) return
      const i = stars.findIndex(s => Math.hypot(s.x - x, s.y - y) < 10); if (i < 0 || got.includes(i)) return
      got.push(i)
      if (path[got.length - 1] !== i) { bad(); misses++; if (misses > 1) g.score = round >= 2 ? 1 : 0; else start(); return } // one slip: a fresh sky
      beep(600 + got.length * 120, 0.08, 'sine', 0.05)
      if (got.length === path.length) { pause = 0.7; good() }
    },
  }
  return g
}

/** Battlements: a lantern bobs along behind the wall. Catch it when it shows in an arrow slit. */
function slits(): Game {
  const n = 5, sx = (i: number) => 30 + i * 45
  let lx = 0, dir = 1, speed = 70, hits = 0, misses = 0, left = 14, flash = 0
  const g: Game = {
    title: 'Watch the arrow slits', hint: 'A lantern moves behind the wall. Click it the moment it shows in a slit. Six sightings.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 14); flash = Math.max(0, flash - dt * 3)
      lx += dir * speed * dt; if (lx > GW + 20 || lx < -20) { dir = -dir; speed = 60 + rnd() * 70 }
      if (rnd() < dt * 0.6) dir = -dir
      R(c, 0, 0, GW, GH, '#0c1028'); for (let i = 0; i < 20; i++) R(c, (i * 71) % GW, (i * 29) % 50, 1, 1, '#ffffff50')
      disc(c, lx, 74, 8, '#ffd27a55'); R(c, lx - 3, 70, 6, 8, '#ffd27a')
      for (let x = 0; x < GW; x++) if (!Array.from({ length: n }, (_, i) => sx(i)).some(s => x >= s - 5 && x < s + 5)) R(c, x, 40, 1, 80, '#4a4c50')
      for (let y = 40; y < 120; y += 8) R(c, 0, y, GW, 1, '#3a3c40')
      for (let i = 0; i < n; i++) { R(c, sx(i) - 6, 40, 1, 80, '#2a2c30'); R(c, sx(i) + 5, 40, 1, 80, '#6a6c70') }
      R(c, 0, 36, GW, 6, '#5a5c60'); for (let i = 0; i < 12; i++) R(c, i * 22, 26, 14, 10, '#5a5c60')
      if (flash) { c.globalAlpha = flash * 0.4; R(c, 0, 0, GW, GH, '#fff'); c.globalAlpha = 1 }
      txt(c, `SIGHTED ${hits}/6   MISSED ${misses}`, GW / 2, 140, GOLD, 7)
      if (hits >= 6) g.score = misses <= 1 ? 3 : 2
      else if (left <= 0 || misses >= 5) g.score = hits >= 3 ? 1 : 0
    },
    down(x, y) {
      if (y < 30 || y > 125) return
      const slit = Array.from({ length: n }, (_, i) => sx(i)).find(s => Math.abs(x - s) < 9)
      if (slit !== undefined && Math.abs(lx - slit) < 9) { hits++; flash = 1; good() } else { misses++; bad() }
    },
  }
  return g
}


// ---------------------------------------------------------------- second games (a room rolls one of its two each time)

/** Kitchen: ingredients tumble from the shelf. Catch the good ones in the pot, let the black nightshade fall. */
function stew(): Game {
  type F = { x: number; y: number; v: number; bad: boolean; kind: number }
  const fall: F[] = [], NEED = 8, total = 25
  let pot = GW / 2, held = 0, got = 0, poisoned = 0, left = total, spawn = 0, steam = 0
  const COLS = ['#c9884a', '#6fdc8c', '#e8c890', '#ff8a4a']
  const g: Game = {
    title: 'Season the stew', hint: `Catch ${NEED} good things in the pot. Black nightshade spoils it: three and it is ruined.`, controls: '← → / MOUSE', score: null,
    tick(c, dt) {
      left -= dt; spawn -= dt; steam += dt; timer(c, left, total)
      pot = Math.max(20, Math.min(GW - 20, pot + held * 160 * dt))
      R(c, 0, 4, GW, 20, '#3a2414'); for (let i = 0; i < 8; i++) R(c, 10 + i * 30, 14, 20, 8, COLS[i % 4]) // the shelf
      R(c, 0, 140, GW, 20, '#2a1c12')
      if (spawn <= 0) { spawn = 0.55 - Math.min(0.25, (total - left) / 60); fall.push({ x: 14 + rnd() * (GW - 28), y: 24, v: 50 + rnd() * 40 + (total - left) * 2, bad: rnd() < 0.3, kind: ri(4) }) }
      for (const f of fall) {
        f.y += f.v * dt
        if (f.bad) { disc(c, f.x, f.y, 5, '#140c18'); R(c, f.x - 1, f.y - 8, 2, 4, '#2e5a2e'); R(c, f.x - 2, f.y - 2, 2, 2, '#5a3a6a') }
        else { disc(c, f.x, f.y, 5, COLS[f.kind]); R(c, f.x - 2, f.y - 3, 2, 2, '#ffffff60') }
        if (f.y > 118 && f.y < 132 && Math.abs(f.x - pot) < 18) { f.y = 999; if (f.bad) { poisoned++; bad() } else { got++; beep(500 + got * 60, 0.05) } }
      }
      for (let i = fall.length - 1; i >= 0; i--) if (fall[i].y > GH) fall.splice(i, 1)
      for (let i = 0; i < 3; i++) { const q = (steam * 0.8 + i / 3) % 1; c.globalAlpha = 0.8 * (1 - q); disc(c, pot - 8 + i * 8, 116 - q * 30, 4 + q * 4, poisoned ? '#8a6aa0' : '#e8e8f0') }
      c.globalAlpha = 1
      box(c, pot - 18, 120, 36, 18, '#1a1a1a'); R(c, pot - 15, 121, 30, 4, poisoned ? '#6a3a8a' : '#c97a3a'); R(c, pot - 22, 124, 4, 3, '#3a3a3a'); R(c, pot + 18, 124, 4, 3, '#3a3a3a')
      txt(c, `GOOD ${got}/${NEED}`, 6, 154, GOLD, 8, 'left'); txt(c, `NIGHTSHADE ${poisoned}/3`, GW - 6, 154, poisoned ? RED : '#9a8c7a', 8, 'right')
      if (poisoned >= 3) g.score = 0
      else if (got >= NEED) g.score = poisoned === 0 ? 3 : 2
      else if (left <= 0) g.score = got >= NEED / 2 ? 1 : 0
    },
    move(x) { pot = x },
    down(x) { pot = x },
    key(k, down) { if (k === 'arrowleft' || k === 'a') held = down ? -1 : held === -1 ? 0 : held; if (k === 'arrowright' || k === 'd') held = down ? 1 : held === 1 ? 0 : held },
  }
  return g
}

/** Wine Cellar: rats pop out of the holes between the casks. Bop them before they reach the bungs. */
function ratsGame(): Game {
  const holes = Array.from({ length: 6 }, (_, i) => ({ x: 40 + (i % 3) * 80, y: 60 + Math.floor(i / 3) * 50, up: 0, rat: false, gold: false }))
  let hit = 0, miss = 0, left = 20, next = 0.6, bonk = { x: 0, y: 0, t: 0 }
  const g: Game = {
    title: 'Chase the rats from the casks', hint: 'Click a rat while it peeks out. Grey ones count 1, the golden rat counts 3. Let five escape and the wine is lost.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; next -= dt; bonk.t -= dt; timer(c, left, 20)
      R(c, 0, 4, GW, GH, '#2a1e1e'); for (let i = 0; i < 4; i++) disc(c, 30 + i * 60, 22, 16, '#6b4a2a')
      if (next <= 0) { const free = holes.filter(h => !h.rat); if (free.length) { const h = free[ri(free.length)]; h.rat = true; h.up = 1.1 - Math.min(0.5, (20 - left) / 30); h.gold = rnd() < 0.12 } next = 0.35 + rnd() * 0.45 }
      for (const h of holes) {
        c.fillStyle = '#0a0606'; c.beginPath(); c.ellipse(h.x, h.y + 10, 20, 7, 0, 0, 7); c.fill()
        if (h.rat) {
          h.up -= dt
          const k = Math.min(1, Math.min(h.up, 1.1 - h.up) * 6), ry = h.y + 8 - k * 14, col = h.gold ? GOLD : '#6a6a70'
          box(c, h.x - 9, ry - 6, 18, 12, col); R(c, h.x - 7, ry - 9, 4, 4, col); R(c, h.x + 3, ry - 9, 4, 4, col); R(c, h.x - 4, ry - 3, 2, 2, RED); R(c, h.x + 2, ry - 3, 2, 2, RED); R(c, h.x - 1, ry + 1, 2, 2, '#ff8a9a')
          c.fillStyle = '#0a0606'; c.beginPath(); c.ellipse(h.x, h.y + 13, 20, 4, 0, 0, Math.PI); c.fill()
          if (h.up <= 0) { h.rat = false; miss++; tick() }
        }
      }
      if (bonk.t > 0) txt(c, 'BOP!', bonk.x, bonk.y - 14 - (0.4 - bonk.t) * 20, GOLD, 10)
      txt(c, `BOPPED ${hit}`, 6, 154, GOLD, 8, 'left'); txt(c, `ESCAPED ${miss}/5`, GW - 6, 154, miss >= 3 ? RED : '#9a8c7a', 8, 'right')
      if (miss >= 5) g.score = hit >= 10 ? 1 : 0
      else if (left <= 0) g.score = hit >= 16 ? 3 : hit >= 10 ? 2 : hit >= 5 ? 1 : 0
    },
    down(x, y) {
      const h = holes.find(h => h.rat && Math.abs(h.x - x) < 16 && y > h.y - 20 && y < h.y + 14)
      if (h) { h.rat = false; hit += h.gold ? 3 : 1; bonk = { x: h.x, y: h.y, t: 0.4 }; h.gold ? good() : beep(320, 0.04) }
    },
  }
  return g
}

/** Chapel: the rose window was shattered and reset crooked. Turn each pane until the picture is whole. */
function glass(): Game {
  const N = 3, S = 38, x0 = (GW - N * S) / 2, y0 = 22, total = 35
  const rot = Array.from({ length: N * N }, () => ri(4))
  if (!rot.some(r => r)) rot[4] = 1
  let turns = 0, left = total
  const COLS = ['#c0392b', '#2980b9', '#f1c40f', '#27ae60', '#8e44ad']
  // the picture: rays from the centre in five colours, a gold sun in the middle pane
  const paint = (c: C, i: number, px: number, py: number) => {
    const gx = i % N, gy = Math.floor(i / N)
    for (let yy = 0; yy < S; yy += 3) for (let xx = 0; xx < S; xx += 3) {
      const wx = gx * S + xx - N * S / 2 + 1.5, wy = gy * S + yy - N * S / 2 + 1.5, a = Math.atan2(wy, wx), d = Math.hypot(wx, wy)
      R(c, px + xx, py + yy, 3, 3, d < 12 ? GOLD : d > 54 ? '#1a1620' : COLS[Math.floor((a + Math.PI) / (Math.PI * 2) * 10) % 5])
    }
  }
  const g: Game = {
    title: 'Mend the rose window', hint: 'Click a pane to turn it a quarter. Line every pane up so the rays meet at the sun.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, total)
      R(c, x0 - 6, y0 - 6, N * S + 12, N * S + 12, '#1a1620')
      for (let i = 0; i < N * N; i++) {
        const px = x0 + (i % N) * S, py = y0 + Math.floor(i / N) * S
        c.save(); c.translate(px + S / 2, py + S / 2); c.rotate(rot[i] * Math.PI / 2); paint(c, i, -S / 2, -S / 2); c.restore()
        R(c, px, py, S, 1, '#00000080'); R(c, px, py, 1, S, '#00000080')
      }
      txt(c, `TURNS ${turns}`, GW - 6, GH - 4, '#9a8c7a', 8, 'right')
      if (rot.every(r => r === 0)) g.score = turns <= 12 ? 3 : 2
      else if (left <= 0) { g.score = rot.filter(r => r === 0).length >= 6 ? 1 : 0; rot.fill(0) }
    },
    down(x, y) {
      if (!inside(x, y, x0, y0, N * S, N * S)) return
      const i = Math.floor((y - y0) / S) * N + Math.floor((x - x0) / S)
      rot[i] = (rot[i] + 1) % 4; turns++; rot[i] === 0 ? beep(660, 0.05) : tick()
    },
  }
  return g
}

/** Library: three sigils, each longer and quicker. Watch one burn onto the page, then trace it dot by dot. */
function sigil(): Game {
  const dots = Array.from({ length: 9 }, (_, i) => ({ x: 70 + (i % 3) * 50, y: 34 + Math.floor(i / 3) * 40 }))
  const LEN = [4, 5, 6], PER = [0.6, 0.5, 0.42]
  let round = 0, path: number[] = [], t = 0, input: number[] = [], wrong = 0, left = 0, hintT = 0, pause = 0
  const showFor = () => path.length * PER[round] + 0.6, allow = () => 5 + path.length * 1.4
  const start = () => { path = shuffle([...Array(9).keys()]).slice(0, LEN[round]); input = []; t = 0; left = allow() }
  start()
  const g: Game = {
    title: 'Trace the sigil', hint: 'Three sigils, each longer. Watch it burn in (the numbers show the order), then click the dots the same way. Two slips in all.', controls: 'CLICK', score: null,
    tick(c, dt) {
      t += dt; hintT -= dt
      const showing = t < showFor()
      if (pause > 0) { pause -= dt; if (pause <= 0) { if (round === 2) g.score = wrong ? 2 : 3; else { round++; start() } } }
      else if (!showing) left -= dt
      timer(c, showing ? showFor() - t : left, showing ? showFor() : allow())
      R(c, 40, 12, 160, 132, PAPER); for (let l = 0; l < 10; l++) R(c, 46, 20 + l * 12, 148, 1, '#c8b890')
      c.lineCap = 'round'; c.lineWidth = 3; c.beginPath()
      if (showing) { // the stroke draws itself, numbered
        const k = Math.max(0, (t - 0.3) / PER[round]), n = Math.min(path.length - 1, Math.floor(k)), f = Math.min(1, k - n)
        c.strokeStyle = '#a3192e'
        for (let i = 0; i <= n; i++) { const d = dots[path[i]]; if (i) c.lineTo(d.x, d.y); else c.moveTo(d.x, d.y) }
        if (n < path.length - 1) { const a = dots[path[n]], b = dots[path[n + 1]]; c.lineTo(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f) }
        c.stroke()
        for (let i = 0; i <= n; i++) txt(c, String(i + 1), dots[path[i]].x + 10, dots[path[i]].y - 6, '#a3192e', 7)
      } else { c.strokeStyle = '#2a1a3a'; input.forEach((d, i) => i ? c.lineTo(dots[d].x, dots[d].y) : c.moveTo(dots[d].x, dots[d].y)); c.stroke() }
      c.lineCap = 'butt'
      dots.forEach((d, i) => disc(c, d.x, d.y, 5, input.includes(i) ? '#2a1a3a' : '#8a7a5a'))
      if (hintT > 0 && !showing && input.length < path.length) { const d = dots[path[input.length]]; c.strokeStyle = RED; c.lineWidth = 2; c.beginPath(); c.arc(d.x, d.y, 8 + hintT * 8, 0, 7); c.stroke() } // a slip shows you the right dot
      txt(c, pause > 0 ? 'SEALED!' : showing ? `SIGIL ${round + 1}/3 · WATCH…` : `SIGIL ${round + 1}/3 · ${input.length}/${path.length} · SLIPS ${wrong}/2`, GW / 2, GH - 4, pause > 0 ? GREEN : showing ? RED : '#9a8c7a', 8)
      if (pause <= 0 && g.score === null && (wrong > 2 || left <= 0)) g.score = round >= 2 ? 1 : 0
    },
    down(x, y) {
      if (t < showFor() || pause > 0 || g.score !== null) return
      const i = dots.findIndex(d => Math.hypot(d.x - x, d.y - y) < 15)
      if (i < 0 || input.includes(i)) return
      if (path[input.length] === i) { input.push(i); beep(400 + input.length * 90, 0.06); if (input.length === path.length) { pause = 0.7; good() } }
      else { wrong++; hintT = 0.6; bad() }
    },
  }
  return g
}

// ---------------------------------------------------------------- the room table

const either = (...gs: (() => Game)[]) => () => gs[ri(gs.length)]()
export const ROOM_GAMES: Record<string, () => Game> = {
  library: sigil, gallery: portraits, chapel: either(hymn, glass), kitchen: either(cups, stew), dining: placeCards,
  wing: lockpick, tapestry, music: organ, study: safe, armory: armour, bath: mirror, linen: draftyPanel,
  wine: ratsGame, crypt: tombLid, vault: scales, dungeon: seance, icehouse: ice, tunnels,
  belltower: bellRope, clock: stoppedClock, observatory: constellation, battlements: slits,
}
/** Every task on its own (not picked at random per room), for the task gallery: room key and the game. */
export const ALL_GAMES: [string, () => Game][] = [
  ['library', sigil], ['gallery', portraits], ['chapel', hymn], ['chapel', glass], ['kitchen', cups], ['kitchen', stew],
  ['dining', placeCards], ['wing', lockpick], ['tapestry', tapestry], ['music', organ], ['study', safe], ['armory', armour],
  ['bath', mirror], ['linen', draftyPanel], ['wine', ratsGame], ['crypt', tombLid], ['vault', scales], ['dungeon', seance],
  ['icehouse', ice], ['tunnels', tunnels], ['belltower', bellRope], ['clock', stoppedClock], ['observatory', constellation], ['battlements', slits],
]
