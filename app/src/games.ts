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
  c.font = `700 ${size}px Silkscreen, monospace`; c.textAlign = align
  c.fillStyle = '#000'; c.fillText(s, x + 1, y + 1); c.fillStyle = col; c.fillText(s, x, y)
}
const inside = (x: number, y: number, bx: number, by: number, bw: number, bh: number) => x >= bx && y >= by && x < bx + bw && y < by + bh
function timer(c: C, left: number, total: number) {
  R(c, 0, 0, GW, 4, '#2a2219'); const k = Math.max(0, left / total)
  R(c, 0, 0, GW * k, 4, k < 0.25 ? '#ff5d6c' : '#f2c14e'); R(c, 0, 0, GW * k, 1, '#ffffff50')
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

/** Library: a torn ledger page in strips. Swap strips until the ink line runs unbroken. */
function ledger(): Game {
  const n = 6, sw = 30, x0 = (GW - n * sw) / 2, y0 = 24, h = 112, total = 45
  let order = shuffle([...Array(n).keys()]); while (order.every((v, i) => v === i)) order = shuffle(order)
  let sel = -1, swaps = 0, left = total
  const g: Game = {
    title: 'Piece the ledger together', hint: 'Click two strips to swap them. Make the ink line run unbroken.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, total)
      R(c, x0 - 6, y0 - 6, n * sw + 12, h + 12, '#3a2414')
      order.forEach((src, i) => {
        const x = x0 + i * sw
        R(c, x, y0, sw - 1, h, i === sel ? '#fff4d8' : PAPER)
        for (let l = 0; l < 7; l++) R(c, x + 2, y0 + 10 + l * 14, sw - 5, 1, '#c8b890')
        for (let px = 0; px < sw - 1; px++) { // the ink line, drawn for this strip's slice of the page
          const gx = src * sw + px, y = y0 + h / 2 + Math.sin(gx / 17) * 26 + Math.sin(gx / 7) * 8
          R(c, x + px, y, 1, 2, '#2a1a3a')
        }
        if (src === 0) txt(c, 'LEDGER', x + 14, y0 + 8, '#6a3a2a', 6)
        R(c, x + sw - 1, y0, 1, h, '#00000040')
        if (i === sel) { R(c, x, y0 - 3, sw - 1, 2, GOLD); R(c, x, y0 + h + 1, sw - 1, 2, GOLD) }
      })
      txt(c, `SWAPS ${swaps}`, GW - 6, GH - 4, '#9a8c7a', 8, 'right')
      if (order.every((v, i) => v === i)) g.score = swaps <= n ? 3 : 2
      else if (left <= 0) { g.score = order.filter((v, i) => v === i).length >= n / 2 ? 1 : 0; order = [...Array(n).keys()] } // show the whole page
    },
    down(x, y) {
      if (!inside(x, y, x0, y0, n * sw, h)) return
      const i = Math.floor((x - x0) / sw)
      if (sel < 0) { sel = i; tick(); return }
      if (sel !== i) { [order[sel], order[i]] = [order[i], order[sel]]; swaps++; beep(300 + order[i] * 60, 0.05) }
      sel = -1
    },
  }
  return g
}

/** Portrait Gallery: memorise five portraits; one changes while the lights flicker. Point to it. */
function portraits(): Game {
  type P = { bg: number; hat: number; eye: number; tilt: number; mouth: number }
  const BG = ['#5a1f28', '#1f3a5a', '#2e5a3a', '#5a4a1f', '#3a1f5a'], EYE = ['#141018', '#3a7ad8', '#6fdc8c', '#d85a3a']
  const ps: P[] = Array.from({ length: 5 }, () => ({ bg: ri(5), hat: ri(3), eye: ri(4), tilt: 0, mouth: ri(2) }))
  const changed = ri(5), what = ri(3) // background, hat or a crooked frame: never a 2-pixel eye
  let t = 0, picked = -1
  const total = 12, M = 4.5 // M: seconds to memorise
  const g: Game = {
    title: 'Spot what changed', hint: 'Memorise the portraits. When the candles gutter, one of them changes.', controls: 'CLICK', score: null,
    tick(c, dt) {
      t += dt
      if (t > M && t - dt <= M) { const p = ps[changed]; if (what === 0) p.bg = (p.bg + 2) % 5; else if (what === 1) p.hat = (p.hat + 1) % 3; else p.tilt = 0.35 }
      const phase = t < M ? 'MEMORISE' : t < M + 0.6 ? '' : picked !== -1 && picked !== changed ? 'IT WAS THE GREEN ONE' : 'WHICH ONE CHANGED?'
      if (t >= M + 0.6) timer(c, total - (t - M - 0.6), total)
      R(c, 0, 10, GW, 2, '#3a2414')
      ps.forEach((p, i) => {
        const cx = 28 + i * 46, cy = 78
        c.save(); c.translate(cx, cy); c.rotate(p.tilt)
        box(c, -19, -30, 38, 56, '#c9a35a'); R(c, -16, -27, 32, 50, BG[p.bg])
        R(c, -7, -12, 14, 16, '#c9926a'); R(c, -7, -12, 4, 16, '#e0b088') // face
        R(c, -4, -6, 2, 2, EYE[p.eye]); R(c, 3, -6, 2, 2, EYE[p.eye])
        R(c, -3, p.mouth ? 0 : -1, 6, 1, '#6a2a2a')
        R(c, -10, 4, 20, 19, '#2a2430')
        if (p.hat === 1) { R(c, -10, -16, 20, 4, '#1a1418'); R(c, -6, -22, 12, 6, '#1a1418') }
        if (p.hat === 2) { R(c, -8, -18, 16, 6, '#e8dcc0'); R(c, -2, -21, 4, 3, '#e8dcc0') }
        c.restore()
        if (picked === i) R(c, cx - 20, cy + 32, 40, 3, i === changed ? GREEN : RED)
        if (picked !== -1 && i === changed) { R(c, cx - 21, cy - 32, 42, 2, GREEN); R(c, cx - 21, cy + 27, 42, 2, GREEN) } // the answer
      })
      if (t > M && t < M + 0.6) R(c, 0, 0, GW, GH, `rgba(0,0,0,${0.9 - Math.abs(t - M - 0.3) * 2})`)
      txt(c, phase, GW / 2, GH - 8, GOLD)
      if (t >= M + 0.6 + total && picked === -1) { picked = -2; setTimeout(() => { g.score = 0 }, 1600) } // out of time: show the answer first
    },
    down(x) {
      if (t < M + 0.6 || picked !== -1) return
      picked = Math.max(0, Math.min(4, Math.round((x - 28) / 46)))
      picked === changed ? good() : bad()
      setTimeout(() => { g.score = picked === changed ? 3 : 0 }, picked === changed ? 400 : 1600) // a miss lingers on the answer
    },
  }
  return g
}

/** Chapel: the stained-glass hymn. Watch the panes sing in order, then play it back. */
function hymn(): Game {
  const COL = ['#c0283a', '#2a5ab8', '#2e8a4a', '#d8a83a'], NOTE = [392, 494, 587, 698]
  const seq = Array.from({ length: 5 }, () => ri(4)), input: number[] = []
  let t = 0, lit = -1, litT = 0, showing = true
  const g: Game = {
    title: 'Relight the stained-glass hymn', hint: 'Watch which panes glow and in what order, then press them the same way.', controls: 'CLICK / 1-4', score: null,
    tick(c, dt) {
      t += dt; litT -= dt
      if (showing) {
        const i = Math.floor((t - 0.8) / 0.65)
        if (t > 0.8 && i < seq.length && (t - 0.8) % 0.65 < 0.05 && lit !== i * 10 + seq[i]) { lit = i * 10 + seq[i]; litT = 0.45; beep(NOTE[seq[i]], 0.35, 'triangle', 0.05) }
        if (i >= seq.length) showing = false
      }
      R(c, 0, 0, GW, GH, '#14121a')
      for (let p = 0; p < 4; p++) {
        const x = 20 + p * 54, on = litT > 0 && lit % 10 === p
        R(c, x - 2, 22, 48, 104, '#2a2420')
        c.fillStyle = '#2a2420'; c.beginPath(); c.arc(x + 22, 24, 24, Math.PI, 0); c.fill()
        c.fillStyle = on ? '#fff' : COL[p]; c.globalAlpha = on ? 1 : 0.55; c.beginPath(); c.arc(x + 22, 26, 20, Math.PI, 0); c.fill(); R(c, x + 2, 26, 40, 96, on ? '#fff' : COL[p]); c.globalAlpha = 1
        for (let k = 0; k < 4; k++) R(c, x + 2, 40 + k * 22, 40, 2, '#2a2420')
        R(c, x + 21, 8, 2, 114, '#2a2420')
        if (on) { c.globalAlpha = 0.35; R(c, x - 8, 126, 60, 24, COL[p]); c.globalAlpha = 1 }
        txt(c, String(p + 1), x + 22, 140, '#9a8c7a')
      }
      txt(c, showing ? 'LISTEN…' : `YOUR TURN ${input.length}/${seq.length}`, GW / 2, GH - 4, GOLD)
    },
    down(x, y) { if (y > 20) press(Math.max(0, Math.min(3, Math.floor((x - 16) / 54)))) },
    key(k, d) { if (d && '1234'.includes(k)) press(+k - 1) },
  }
  function press(p: number) {
    if (showing || g.score !== null) return
    input.push(p); lit = p; litT = 0.25; beep(NOTE[p], 0.25, 'triangle', 0.05)
    if (input[input.length - 1] !== seq[input.length - 1]) { bad(); g.score = input.length >= 4 ? 1 : 0 }
    else if (input.length === seq.length) g.score = 3
  }
  return g
}

/** Kitchen: the shell game. Watch the cup with the clean spoon as the cook shuffles. */
function cups(): Game {
  const pos = [0, 1, 2], ball = ri(3) // ball sits under cup `ball`; pos[cup] = slot
  const swaps: [number, number][] = Array.from({ length: 7 }, () => { const a = ri(3); return [a, (a + 1 + ri(2)) % 3] })
  let t = 0, si = -1, st = 0, picked = -1
  const slotX = (s: number) => 60 + s * 60
  const g: Game = {
    title: 'Follow the clean cup', hint: 'One cup hides the clean silver spoon. Keep your eye on it.', controls: 'CLICK', score: null,
    tick(c, dt) {
      t += dt
      R(c, 20, 96, 200, 10, '#5b3a20'); R(c, 20, 96, 200, 2, '#8a5a32')
      const lift = t < 1.2 ? Math.min(1, t * 3) * (t > 0.9 ? (1.2 - t) / 0.3 : 1) : picked >= 0 ? 1 : 0
      if (t > 1.3) {
        const dur = Math.max(0.22, 0.42 - si * 0.03)
        st += dt
        if (si < 0 || st >= dur) { if (si >= 0 && si < swaps.length) { const [a, b] = swaps[si]; [pos[a], pos[b]] = [pos[b], pos[a]] } si++; st = 0; if (si < swaps.length) tick() }
      }
      for (let cup = 0; cup < 3; cup++) {
        let x = slotX(pos[cup]), y = 92
        if (si >= 0 && si < swaps.length) {
          const [a, b] = swaps[si], dur = Math.max(0.22, 0.42 - si * 0.03), k = Math.min(1, st / dur)
          if (cup === a || cup === b) { const other = cup === a ? b : a, x2 = slotX(pos[other]); x = x + (x2 - x) * k; y -= Math.sin(k * Math.PI) * (cup === a ? 14 : -6) }
        }
        const up = (picked >= 0 ? (cup === picked || cup === ball ? lift : 0) : lift) * 24
        if (cup === ball) { R(c, x - 6, 90, 12, 3, '#d8dde8'); R(c, x + 4, 88, 3, 3, '#d8dde8') }
        box(c, x - 14, y - 26 - up, 28, 26, cup === picked ? (cup === ball ? '#9ad09a' : '#d09a9a') : '#b8a898')
        R(c, x - 16, y - 4 - up, 32, 4, '#8a7a6a'); R(c, x - 10, y - 22 - up, 4, 14, '#ffffff40')
      }
      txt(c, t < 1.3 ? 'WATCH THE SPOON' : si < swaps.length ? 'SHUFFLING…' : 'WHICH CUP?', GW / 2, 140, GOLD)
    },
    down(x) {
      if (si < swaps.length || picked >= 0) return
      const slot = Math.max(0, Math.min(2, Math.round((x - 60) / 60)))
      picked = pos.indexOf(slot)
      picked === ball ? good() : bad()
      setTimeout(() => { g.score = picked === ball ? 3 : 0 }, 600)
    },
  }
  return g
}

/** Dining Room: the place cards are face down. Match each crest to its pair. */
function placeCards(): Game {
  const CREST = [['#c0283a', 0], ['#2a5ab8', 1], ['#2e8a4a', 2], ['#d8a83a', 3]] as const
  const cards = shuffle([0, 0, 1, 1, 2, 2, 3, 3]).map(k => ({ k, up: false, done: false }))
  let open: number[] = [], wait = 0, misses = 0, left = 30
  const cell = (i: number) => [26 + (i % 4) * 50, 26 + Math.floor(i / 4) * 60] as const
  const g: Game = {
    title: 'Seat the place cards', hint: 'Flip two cards at a time. Match each guest crest to its pair.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 30)
      R(c, 10, 14, 220, 132, '#4a2a1c'); R(c, 14, 18, 212, 124, '#6a3a24')
      if (wait > 0 && (wait -= dt) <= 0) { const [a, b] = open; cards[a].up = cards[b].up = false; open = [] }
      cards.forEach((cd, i) => {
        const [x, y] = cell(i)
        if (!cd.up && !cd.done) { box(c, x, y, 38, 48, '#e8dcc0'); R(c, x + 4, y + 4, 30, 40, '#c9b890'); R(c, x + 15, y + 20, 8, 8, '#8a6a3a') }
        else {
          box(c, x, y, 38, 48, cd.done ? '#fff4d8' : '#f2e8d0')
          const [col, shape] = CREST[cd.k]
          if (shape === 0) disc(c, x + 19, y + 22, 10, col)
          if (shape === 1) R(c, x + 9, y + 12, 20, 20, col)
          if (shape === 2) { c.fillStyle = col; c.beginPath(); c.moveTo(x + 19, y + 10); c.lineTo(x + 30, y + 34); c.lineTo(x + 8, y + 34); c.fill() }
          if (shape === 3) { R(c, x + 16, y + 9, 6, 26, col); R(c, x + 8, y + 17, 22, 6, col) }
          R(c, x + 6, y + 40, 26, 2, '#8a7a6a')
        }
      })
      txt(c, `MISSES ${misses}`, GW - 8, GH - 4, '#9a8c7a', 8, 'right')
      if (cards.every(cd => cd.done)) g.score = misses <= 4 ? 3 : 2
      else if (left <= 0) g.score = cards.filter(cd => cd.done).length >= 4 ? 1 : 0
    },
    down(x, y) {
      if (wait > 0) return
      const i = cards.findIndex((_, j) => { const [cx, cy] = cell(j); return inside(x, y, cx, cy, 38, 48) })
      if (i < 0 || cards[i].up || cards[i].done) return
      cards[i].up = true; open.push(i); tick()
      if (open.length === 2) {
        const [a, b] = open
        if (cards[a].k === cards[b].k) { cards[a].done = cards[b].done = true; open = []; good() } else { misses++; wait = 0.7 }
      }
    },
  }
  return g
}

/** Courtyard Well: crank the bucket up. Hold to pull, but keep the rope's strain in the safe band. */
function well(): Game {
  let strain = 0.2, height = 0, held = false, left = 14, band = 0.45, slips = 0, slipT = 0
  const g: Game = {
    title: 'Crank up the bucket', hint: 'Hold to crank. The bucket only rises while the strain sits in the gold band. Too much and the rope slips.', controls: 'HOLD CLICK / SPACE', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 14); slipT -= dt
      band = 0.42 + Math.sin(left * 0.9) * 0.14
      strain += (held ? 0.9 : -0.7) * dt; strain = Math.max(0, Math.min(1, strain))
      const ok = strain > band && strain < band + 0.22
      if (ok && held) height += dt * 0.16
      if (strain > 0.97 && slipT <= 0) { height = Math.max(0, height - 0.18); slips++; slipT = 0.8; strain = 0.5; bad() }
      // the well and the rope
      R(c, 30, 30, 90, 120, '#0a1018'); R(c, 26, 120, 98, 30, '#5a5a60'); for (let i = 0; i < 6; i++) R(c, 26 + i * 16, 120 + (i % 2) * 8, 15, 7, '#6a6a70')
      R(c, 22, 20, 6, 100, '#5b3a20'); R(c, 122, 20, 6, 100, '#5b3a20'); R(c, 22, 18, 106, 6, '#6e4828')
      disc(c, 75, 21, 7, '#3a2414'); const a = performance.now() / (held ? 150 : 600)
      R(c, 75 + Math.cos(a) * 12 - 2, 21 + Math.sin(a) * 12 - 2, 4, 4, '#c9a35a')
      const by = 136 - height * 110
      R(c, 74, 24, 2, by - 24, slipT > 0 ? RED : '#c8b890')
      box(c, 64, by, 22, 16, '#6e4828'); R(c, 66, by + 3, 18, 3, '#2a5a8a')
      if (height > 0.05) for (let i = 0; i < 3; i++) R(c, 70 + i * 5, by + 18 + ((performance.now() / 80 + i * 7) % 10), 1, 3, BLUE)
      // the strain gauge
      R(c, 160, 24, 24, 120, '#2a2219'); R(c, 160, 24 + (1 - band - 0.22) * 120, 24, 0.22 * 120, '#f2c14e55')
      R(c, 160, 24 + (1 - strain) * 120 - 2, 24, 4, ok ? GREEN : strain > 0.85 ? RED : PAPER)
      txt(c, 'STRAIN', 172, 154, '#9a8c7a', 7)
      txt(c, held ? 'CRANKING' : 'HOLD TO CRANK', 210, 80, GOLD, 7)
      if (height >= 1) g.score = slips === 0 ? 3 : 2
      else if (left <= 0) g.score = height > 0.6 ? 1 : 0
    },
    down() { held = true }, up() { held = false },
    key(k, d) { if (k === ' ' || k === 'enter') held = d },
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

/** Music Room: the organ. Hit each note as it falls onto the keys. */
function organ(): Game {
  const notes = Array.from({ length: 14 }, (_, i) => ({ lane: ri(3), t: 1 + i * 0.62 + rnd() * 0.15, hit: false, miss: false }))
  let t = 0, hits = 0, flash = [0, 0, 0]
  const LINE = 128, SPEED = 90, PITCH = [262, 330, 392]
  const g: Game = {
    title: 'Play the organ', hint: 'Press the lane as each note reaches the keys.', controls: 'CLICK LANE / 1 2 3', score: null,
    tick(c, dt) {
      t += dt; flash = flash.map(f => Math.max(0, f - dt * 4))
      R(c, 0, 0, GW, GH, '#1e1418')
      for (let l = 0; l < 3; l++) {
        const x = 50 + l * 50
        R(c, x, 0, 40, GH, '#2a1e22'); R(c, x + 18, 0, 4, 20, '#c9a35a') // pipes above
        R(c, x, LINE, 40, 10, flash[l] ? '#fff' : '#e8dcc0'); R(c, x, LINE + 10, 40, 4, '#8a7a6a')
        txt(c, String(l + 1), x + 20, LINE + 26, '#9a8c7a')
      }
      R(c, 40, LINE - 1, 160, 1, GOLD)
      for (const n of notes) {
        if (n.hit) continue
        const y = LINE - (n.t - t) * SPEED
        if (y > LINE + 14 && !n.miss) n.miss = true
        if (y < -10 || n.miss) continue
        box(c, 56 + n.lane * 50, y - 6, 28, 8, '#d8a83a')
      }
      txt(c, `${hits}/${notes.length}`, GW - 8, 14, GOLD, 8, 'right')
      if (notes.every(n => n.hit || n.miss)) g.score = hits >= 12 ? 3 : hits >= 9 ? 2 : hits >= 5 ? 1 : 0
    },
    down(x) { lane(Math.floor((x - 45) / 50)) },
    key(k, d) { if (d && '123'.includes(k)) lane(+k - 1) },
  }
  function lane(l: number) {
    if (l < 0 || l > 2) return
    flash[l] = 1
    const n = notes.find(n => !n.hit && !n.miss && n.lane === l && Math.abs((n.t - t) * SPEED) < 14)
    if (n) { n.hit = true; hits++; beep(PITCH[l] * (1 + (hits % 3) * 0.25), 0.18, 'triangle', 0.05) } else beep(120, 0.05, 'square', 0.02)
  }
  return g
}

/** Lord's Study: crack the safe. Turn the dial; the tumbler lamp glows as you near each number. */
function safe(): Game {
  const combo = [ri(40), ri(40), ri(40)]
  let dial = 0, step = 0, strikes = 0, left = 30, dragX: number | null = null, turn = 0, spin = 0
  const g: Game = {
    title: 'Crack the safe dial', hint: 'Turn the dial (drag or ← →). When the lamp burns brightest, press SET.', controls: 'DRAG / ← → / SPACE', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 30)
      if (turn) { spin += dt; if (spin > 0.09) { spin = 0; rot(turn) } }
      R(c, 10, 12, 220, 140, '#33261a')
      box(c, 30, 20, 120, 124, '#4a4c50'); disc(c, 90, 82, 50, '#2a2c30'); disc(c, 90, 82, 46, '#5a5c60')
      for (let i = 0; i < 40; i++) {
        const a = (i - dial) / 40 * Math.PI * 2 - Math.PI / 2
        R(c, 90 + Math.cos(a) * 40 - 1, 82 + Math.sin(a) * 40 - 1, i % 5 ? 2 : 3, i % 5 ? 2 : 3, i % 5 ? '#c8c8c8' : '#fff')
      }
      disc(c, 90, 82, 16, '#3a3c40'); R(c, 89, 30, 3, 10, RED)
      txt(c, String(dial).padStart(2, '0'), 90, 86, PAPER, 10)
      const d = Math.min(Math.abs(dial - combo[step]), 40 - Math.abs(dial - combo[step])), glow = step < 3 ? Math.max(0, 1 - d / 8) : 0
      disc(c, 190, 44, 14, `rgba(255,${180 + glow * 60},${60 + glow * 100},${0.15 + glow * 0.85})`); disc(c, 190, 44, 6, glow > 0.95 ? '#fff' : '#ffd27a')
      for (let i = 0; i < 3; i++) box(c, 170 + i * 15, 72, 11, 14, i < step ? GREEN : '#2a2219')
      box(c, 165, 100, 50, 22, GOLD); txt(c, 'SET', 190, 115, INK, 9)
      txt(c, `STRIKES ${strikes}/3`, 190, 140, '#9a8c7a', 7)
      if (step >= 3) g.score = strikes === 0 ? 3 : 2
      else if (strikes >= 3 || left <= 0) g.score = step >= 2 ? 1 : 0
    },
    down(x, y) { if (inside(x, y, 165, 100, 50, 22)) set(); else dragX = x },
    move(x, _y, held) { if (held && dragX !== null && Math.abs(x - dragX) > 4) { rot(Math.sign(x - dragX)); dragX = x } },
    up() { dragX = null },
    key(k, d) { if (k === 'arrowleft' || k === 'a') turn = d ? -1 : 0; if (k === 'arrowright' || k === 'd') turn = d ? 1 : 0; if (d && (k === ' ' || k === 'enter')) set(); if (d && turn) rot(turn) },
  }
  function rot(s: number) { dial = (dial + s + 40) % 40; tick() }
  function set() { if (dial === combo[step]) { step++; beep(900, 0.1) } else { strikes++; bad() } }
  return g
}

/** Armory: strap each piece of armour onto the stand. */
function armour(): Game {
  const PIECES = [['HELM', 120, 34], ['CUIRASS', 120, 66], ['GAUNTLET', 94, 82], ['GREAVES', 120, 112]] as const
  const home = shuffle([0, 1, 2, 3]).map((p, i) => ({ p, x: 24 + i * 54, y: 136, placed: false }))
  let drag = -1, ox = 0, oy = 0, wrong = 0, left = 22
  const g: Game = {
    title: 'Strap the armour on the stand', hint: 'Drag each piece onto its place on the stand.', controls: 'DRAG', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 22)
      R(c, 0, 124, GW, 36, '#2a2c30')
      R(c, 118, 30, 4, 96, '#5b3a20'); R(c, 100, 120, 40, 4, '#5b3a20'); R(c, 100, 56, 40, 3, '#5b3a20') // the stand
      for (const [name, x, y] of PIECES) { c.globalAlpha = 0.25; R(c, x - 12, y - 10, 24, 20, '#8fd0ff'); c.globalAlpha = 1; void name }
      home.forEach((h, i) => {
        const [, tx, ty] = PIECES[h.p], x = h.placed ? tx : h.x, y = h.placed ? ty : h.y
        piece(c, h.p, x, y, i === drag)
        if (!h.placed && i !== drag) txt(c, PIECES[h.p][0], h.x, 158, '#9a8c7a', 6)
      })
      if (home.every(h => h.placed)) g.score = wrong === 0 ? 3 : wrong <= 2 ? 2 : 1
      else if (left <= 0) g.score = home.filter(h => h.placed).length >= 3 ? 1 : 0
    },
    down(x, y) { drag = home.findIndex(h => !h.placed && Math.abs(x - h.x) < 16 && Math.abs(y - h.y) < 14); if (drag >= 0) { ox = home[drag].x - x; oy = home[drag].y - y; tick() } },
    move(x, y) { if (drag >= 0) { home[drag].x = x + ox; home[drag].y = y + oy } },
    up() {
      if (drag < 0) return
      const h = home[drag], [, tx, ty] = PIECES[h.p]
      if (Math.hypot(h.x - tx, h.y - ty) < 16) { h.placed = true; beep(600, 0.05); beep(300, 0.12, 'square', 0.02) }
      else { if (h.y < 120) { wrong++; bad() } h.x = 24 + drag * 54; h.y = 136 }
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

/** Rain Loggia: wipe the rain off the barometer glass before it mists again, and read the station. */
function mirror(): Game {
  const CW = 30, CH = 18, fog = new Float32Array(CW * CH).fill(1), msg = ['LOOK', 'BEHIND', 'YOU', 'TRUST', 'NO ONE'][ri(5)]
  let left = 12
  const g: Game = {
    title: 'Wipe the barometer glass', hint: 'Wipe the rain off (drag) before it mists again. 85% clear wins.', controls: 'DRAG', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 12)
      for (let i = 0; i < fog.length; i++) fog[i] = Math.min(1, fog[i] + dt * 0.12)
      R(c, 0, 0, GW, GH, '#22333a')
      box(c, 40, 12, 160, 138, '#c9a35a'); R(c, 46, 18, 148, 126, '#4a6a7a')
      R(c, 60, 30, 40, 100, '#5a7a8a'); txt(c, msg, 120, 88, '#c0283a', 14)
      for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) { const a = fog[y * CW + x]; if (a > 0.05) R(c, 46 + x * 148 / CW, 18 + y * 126 / CH, 148 / CW + 1, 126 / CH + 1, `rgba(220,232,236,${a * 0.92})`) }
      const clear = fog.reduce((s, v) => s + (v < 0.35 ? 1 : 0), 0) / fog.length
      R(c, 210, 18, 8, 126, '#2a2219'); R(c, 210, 18 + 126 * (1 - clear), 8, 126 * clear, clear > 0.85 ? GREEN : BLUE)
      if (clear >= 0.85) g.score = left > 4 ? 3 : 2
      else if (left <= 0) g.score = clear > 0.6 ? 1 : 0
    },
    move(x, y, held) {
      if (!held) return
      const cx = (x - 46) / 148 * CW, cy = (y - 18) / 126 * CH
      for (let yy = Math.floor(cy - 3); yy <= cy + 3; yy++) for (let xx = Math.floor(cx - 3); xx <= cx + 3; xx++)
        if (xx >= 0 && yy >= 0 && xx < CW && yy < CH && Math.hypot(xx - cx, yy - cy) < 3) fog[yy * CW + xx] = Math.max(0, fog[yy * CW + xx] - 0.5)
      if (rnd() < 0.1) beep(1800 + rnd() * 600, 0.02, 'sine', 0.01)
    },
  }
  g.down = (x, y) => g.move!(x, y, true)
  return g
}

/** Linen Room: carry a candle along the panels. Its flame leans and shivers near the hollow one. */
function draftyPanel(): Game {
  const n = 6, hollow = ri(n)
  let cx = GW / 2, knocks = 0, found = false, t = 0
  const knocked = new Set<number>()
  const g: Game = {
    title: 'Find the drafty panel', hint: 'Move the candle along the wall. Where the flame leans hardest, knock (click).', controls: 'MOVE + CLICK', score: null,
    tick(c, dt) {
      t += dt
      R(c, 0, 0, GW, GH, '#30302a')
      for (let i = 0; i < n; i++) {
        const x = 12 + i * 37
        box(c, x, 20, 33, 90, knocked.has(i) ? (i === hollow ? '#3a2a1a' : '#4a4a40') : '#5a5a4a')
        R(c, x + 4, 24, 25, 38, '#00000020'); R(c, x + 4, 66, 25, 38, '#00000020')
        if (found && i === hollow) R(c, x + 3, 22, 27, 86, '#0a0806')
      }
      const px = 12 + hollow * 37 + 16, d = Math.abs(cx - px), k = Math.max(0, 1 - d / 70)
      const lean = (px - cx > 0 ? 1 : -1) * k * 7 + Math.sin(t * (8 + k * 30)) * (0.5 + k * 2.5)
      R(c, cx - 3, 124, 6, 22, '#e8dcc0'); R(c, cx - 1, 120, 2, 4, '#2a2219')
      c.fillStyle = '#ffb43a'; c.beginPath(); c.moveTo(cx - 4, 121); c.quadraticCurveTo(cx + lean, 104, cx + lean * 1.4, 100); c.quadraticCurveTo(cx + lean, 112, cx + 4, 121); c.fill()
      c.fillStyle = '#fff1a8'; c.beginPath(); c.moveTo(cx - 2, 121); c.quadraticCurveTo(cx + lean * 0.7, 110, cx + lean, 106); c.lineTo(cx + 2, 121); c.fill()
      txt(c, `KNOCKS ${knocks}/3`, GW - 6, GH - 4, '#9a8c7a', 7, 'right')
    },
    move(x) { cx = Math.max(10, Math.min(GW - 10, x)) },
    down(x, y) {
      g.move!(x, y, false)
      if (y > 112 || found) return
      const i = Math.floor((x - 12) / 37); if (i < 0 || i >= n || knocked.has(i)) return
      knocked.add(i); knocks++
      if (i === hollow) { found = true; beep(160, 0.3, 'sine', 0.08); setTimeout(() => { g.score = knocks === 1 ? 3 : knocks === 2 ? 2 : 1 }, 500) }
      else { beep(90, 0.08, 'square', 0.05); if (knocks >= 3) setTimeout(() => { g.score = 0 }, 300) }
    },
    key(k, d) { if (d && (k === 'arrowleft' || k === 'a')) cx = Math.max(10, cx - 12); if (d && (k === 'arrowright' || k === 'd')) cx = Math.min(GW - 10, cx + 12) },
  }
  return g
}

// ---------------------------------------------------------------- cellars

/** Wine Cellar: tap the casks and listen. The hollow one rings longest. Chalk an X on it. */
function casks(): Game {
  const n = 6, hollow = ri(n), echo = Array.from({ length: n }, (_, i) => i === hollow ? 1.5 : 0.35 + rnd() * 0.7)
  const rings: { i: number; t: number }[] = []
  let taps = 0, marked = -1, sel = -1
  const at = (i: number) => [40 + (i % 3) * 80, 52 + Math.floor(i / 3) * 62] as const
  const g: Game = {
    title: 'Tap the casks for the hollow one', hint: 'Click a cask to tap it and watch the echo. Click it again to chalk your X.', controls: 'CLICK, CLICK AGAIN TO MARK', score: null,
    tick(c, dt) {
      R(c, 0, 0, GW, GH, '#2a1e1e')
      for (const r of rings) r.t += dt
      for (let i = 0; i < n; i++) {
        const [x, y] = at(i)
        disc(c, x, y, 25, '#3a2414'); disc(c, x, y, 22, i === sel ? '#7a5030' : '#6b4a2a'); disc(c, x - 5, y - 5, 10, '#8a5a32')
        c.strokeStyle = '#2a1c12'; c.lineWidth = 3; c.beginPath(); c.arc(x, y, 16, 0, 7); c.stroke()
        disc(c, x, y, 3, '#c9a35a')
        if (marked === i) { R(c, x - 8, y - 2, 16, 4, '#fff'); c.save(); c.translate(x, y); c.rotate(0.8); R(c, -10, -2, 20, 4, '#fff'); c.rotate(-1.6); R(c, -10, -2, 20, 4, '#fff'); c.restore() }
      }
      for (const r of rings) {
        const life = echo[r.i]; if (r.t > life) continue
        const [x, y] = at(r.i); c.strokeStyle = `rgba(242,193,78,${1 - r.t / life})`; c.lineWidth = 2
        for (let k = 0; k < 3; k++) { const rr = 26 + ((r.t * 50 + k * 12) % 36); c.beginPath(); c.arc(x, y, rr, 0, 7); c.stroke() }
      }
      txt(c, `TAPS ${taps}`, GW - 6, GH - 4, '#9a8c7a', 7, 'right')
    },
    down(x, y) {
      if (marked >= 0) return
      const i = [...Array(n).keys()].find(j => { const [cx, cy] = at(j); return Math.hypot(x - cx, y - cy) < 26 })
      if (i === undefined) return
      if (sel === i) { marked = i; i === hollow ? good() : bad(); setTimeout(() => { g.score = i !== hollow ? 0 : taps <= 4 ? 3 : 2 }, 500); return }
      sel = i; taps++; rings.push({ i, t: 0 }); beep(i === hollow ? 110 : 180 + rnd() * 40, echo[i] * 0.6, 'sine', 0.08)
    },
  }
  return g
}

/** Crypt: slide the tomb lid. Shove left, right, left, right; it grinds back if you stop. */
function tombLid(): Game {
  let lid = 0, last = '', left = 9, slips = 0, jolt = 0
  const g: Game = {
    title: 'Slide the tomb lid', hint: 'Shove with alternating hands: A then D (or tap the left and right halves).', controls: 'A / D  or  TAP LEFT / RIGHT', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 9); jolt = Math.max(0, jolt - dt * 30)
      lid = Math.max(0, lid - dt * 0.05)
      R(c, 0, 0, GW, GH, '#1d2a24')
      box(c, 30, 60, 180, 70, '#5a5f5c'); R(c, 36, 66, 168, 58, '#0a0c0a')
      if (lid > 0.2) { R(c, 60, 80, 20, 6, '#d8d0bc'); disc(c, 56, 83, 5, '#d8d0bc') } // something inside
      if (lid > 0.5) { R(c, 110, 90, 14, 8, GOLD) }
      const lx = 26 + lid * 150 + (rnd() - 0.5) * jolt
      box(c, lx, 54, 188, 48, '#7a7f7c'); R(c, lx + 80, 64, 28, 4, '#8a8f8c'); R(c, lx + 92, 58, 4, 28, '#8a8f8c')
      R(c, 0, 140, lid * GW, 4, GOLD)
      txt(c, last === 'l' ? 'NOW RIGHT →' : '← NOW LEFT', GW / 2, 30, GOLD)
      if (lid >= 1) g.score = slips <= 2 ? 3 : 2
      else if (left <= 0) g.score = lid > 0.6 ? 1 : 0
    },
    down(x) { shove(x < GW / 2 ? 'l' : 'r') },
    key(k, d) { if (!d) return; if (k === 'a' || k === 'arrowleft') shove('l'); if (k === 'd' || k === 'arrowright') shove('r') },
  }
  function shove(s: string) {
    if (s === last) { slips++; lid = Math.max(0, lid - 0.04); bad(); return }
    last = s; lid = Math.min(1, lid + 0.055); jolt = 4; beep(70 + rnd() * 30, 0.1, 'sawtooth', 0.04)
  }
  return g
}

/** Vault: balance the sealed purse on the scales with as few coins as you can. */
function scales(): Game {
  const target = 7 + ri(17), coins: number[] = [], VAL = [1, 2, 5]
  const best = Math.floor(target / 5) + Math.floor((target % 5) / 2) + (target % 5) % 2
  let tilt = 0, left = 20
  const g: Game = {
    title: 'Stack the Hoard on the scales', hint: 'Click coin stacks to add them to the right pan, the pan to take one off. Balance exactly with the fewest coins.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 20)
      const sum = coins.reduce((s, v) => s + v, 0)
      tilt += (Math.max(-1, Math.min(1, (target - sum) / 6)) * 0.3 - tilt) * dt * 6
      R(c, 0, 0, GW, GH, '#33301a')
      R(c, 118, 30, 4, 80, '#c9a35a'); R(c, 100, 108, 40, 6, '#5a3a20')
      c.save(); c.translate(120, 34); c.rotate(tilt); R(c, -70, -2, 140, 4, '#c9a35a')
      const lp = [-62, 0], rp = [62, 0]; c.restore()
      const ly = 34 + Math.sin(tilt) * -62 + 20, ry = 34 + Math.sin(tilt) * 62 + 20
      R(c, 120 + lp[0] * Math.cos(tilt) - 20, ly, 40, 4, '#8a6a2a'); R(c, 120 + rp[0] * Math.cos(tilt) - 20, ry, 40, 4, '#8a6a2a')
      box(c, 120 + lp[0] * Math.cos(tilt) - 10, ly - 18, 20, 18, '#6a3a2a'); txt(c, String(target), 120 + lp[0] * Math.cos(tilt), ly - 6, GOLD, 8)
      coins.forEach((v, i) => { const x = 120 + rp[0] * Math.cos(tilt) - 14 + (i % 4) * 7, y = ry - 4 - Math.floor(i / 4) * 5; R(c, x, y, 7, 4, v === 5 ? '#f5d76f' : v === 2 ? '#d8d8d8' : '#c97a4a') })
      VAL.forEach((v, i) => { const x = 50 + i * 70; for (let k = 0; k < 4; k++) R(c, x - 10, 140 - k * 4, 20, 4, v === 5 ? '#f5d76f' : v === 2 ? '#d8d8d8' : '#c97a4a'); txt(c, `${v}`, x, 154, PAPER, 8) })
      txt(c, `ON THE PAN: ${sum}`, GW - 8, 14, sum === target ? GREEN : '#9a8c7a', 7, 'right')
      if (sum === target && Math.abs(tilt) < 0.02) g.score = coins.length <= best ? 3 : 2
      else if (left <= 0) g.score = Math.abs(sum - target) <= 1 ? 1 : 0
    },
    down(x, y) {
      if (y > 125) { const i = Math.round((x - 50) / 70); if (i >= 0 && i < 3) { coins.push(VAL[i]); beep(1200 + i * 200, 0.04) } }
      else if (x > 140 && y > 40 && y < 110 && coins.length) { coins.pop(); beep(600, 0.04) }
    },
  }
  return g
}

/** Dungeon: a séance. The planchette spells a word, then you spell it back. */
function seance(): Game {
  const word = ['COLD', 'KEYS', 'BELL', 'WAX', 'ROSE', 'TOWER', 'CROWN', 'RAVEN'][ri(8)]
  const L = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
  const at = (ch: string) => { const i = L.indexOf(ch), row = i < 13 ? 0 : 1, k = row ? i - 13 : i; return [24 + k * 16, 56 + row * 32 + Math.abs(k - 6) * 2] as const }
  let t = 0, typed = ''
  const g: Game = {
    title: 'Hold a séance', hint: 'Watch the planchette. It spells one word. Then spell it back.', controls: 'CLICK LETTERS', score: null,
    tick(c, dt) {
      t += dt
      R(c, 0, 0, GW, GH, '#1a1418'); box(c, 8, 18, 224, 108, '#6a4a2a'); R(c, 12, 22, 216, 100, '#8a6a3a')
      txt(c, 'YES', 30, 40, INK, 8); txt(c, 'NO', 210, 40, INK, 8)
      for (const ch of L) { const [x, y] = at(ch); txt(c, ch, x, y + 4, typed.includes(ch) && word.includes(ch) ? '#2a5a2a' : INK, 9) }
      const per = 0.9, i = Math.floor((t - 0.6) / per), showing = t < 0.6 + word.length * per + 0.4
      if (showing && i >= 0 && i < word.length) {
        const [x, y] = at(word[i]), [px, py] = i ? at(word[i - 1]) : [120, 120], k = Math.min(1, ((t - 0.6) % per) / 0.5)
        const ex = px + (x - px) * k, ey = py + (y - py) * k
        c.globalAlpha = 0.85; c.fillStyle = '#e8dcc0'; c.beginPath(); c.moveTo(ex, ey - 14); c.lineTo(ex + 12, ey + 10); c.lineTo(ex - 12, ey + 10); c.fill(); c.globalAlpha = 1
        c.strokeStyle = '#3a2414'; c.lineWidth = 1; c.beginPath(); c.arc(ex, ey, 5, 0, 7); c.stroke()
      }
      txt(c, showing ? 'THE SPIRIT SPEAKS…' : typed.padEnd(word.length, '_').split('').join(' '), GW / 2, 146, showing ? '#c9e8ff' : GOLD, 10)
    },
    down(x, y) {
      if (t < 0.6 + word.length * 0.9 + 0.4 || g.score !== null) return
      const ch = L.find(ch => { const [lx, ly] = at(ch); return Math.abs(x - lx) < 8 && Math.abs(y - ly) < 10 }); if (!ch) return
      typed += ch
      if (word[typed.length - 1] !== ch) { bad(); g.score = typed.length - 1 >= word.length - 1 ? 1 : 0; return }
      beep(330 + typed.length * 80, 0.12, 'sine', 0.05)
      if (typed === word) g.score = 3
    },
  }
  return g
}

/** Ice House: chip the cracks before the ice heals them. */
function ice(): Game {
  const cracks: { x: number; y: number; t: number; life: number; a: number }[] = []
  const chips: { x: number; y: number; vx: number; vy: number; l: number }[] = []
  let left = 14, hits = 0, spawn = 0
  const g: Game = {
    title: 'Chip the ice before it refreezes', hint: 'Click each crack before it heals over. Eight chips frees what is inside.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 14); spawn -= dt
      if (spawn <= 0 && cracks.length < 3) { spawn = 0.55 + rnd() * 0.4; cracks.push({ x: 50 + rnd() * 140, y: 30 + rnd() * 90, t: 0, life: 1.3, a: rnd() * 3 }) }
      R(c, 0, 0, GW, GH, '#1e2a33')
      box(c, 40, 20, 160, 120, '#a8e0f0'); R(c, 44, 24, 50, 20, '#d8f8ff'); R(c, 40, 120, 160, 20, '#7ac0d8')
      c.globalAlpha = 0.4 + hits / 16; R(c, 100, 60, 40, 30, '#c0283a'); R(c, 116, 52, 8, 10, '#2e6a38'); c.globalAlpha = 1 // the frozen rose inside
      for (let i = cracks.length - 1; i >= 0; i--) {
        const k = cracks[i]; k.t += dt
        if (k.t > k.life) { cracks.splice(i, 1); continue }
        c.strokeStyle = `rgba(20,40,60,${1 - k.t / k.life * 0.6})`; c.lineWidth = 2; c.beginPath()
        for (let j = 0; j < 4; j++) { const a = k.a + j * 1.6; c.moveTo(k.x, k.y); c.lineTo(k.x + Math.cos(a) * 12, k.y + Math.sin(a) * 12); c.lineTo(k.x + Math.cos(a + 0.4) * 18, k.y + Math.sin(a + 0.4) * 18) }
        c.stroke(); disc(c, k.x, k.y, 2, '#14283a')
      }
      for (const p of chips) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 300 * dt; p.l -= dt; if (p.l > 0) R(c, p.x, p.y, 3, 3, '#e8ffff') }
      txt(c, `CHIPS ${hits}/8`, GW - 6, GH - 4, '#9a8c7a', 7, 'right')
      if (hits >= 8) g.score = left > 4 ? 3 : 2
      else if (left <= 0) g.score = hits >= 5 ? 1 : 0
    },
    down(x, y) {
      const i = cracks.findIndex(k => Math.hypot(k.x - x, k.y - y) < 16)
      if (i < 0) { beep(200, 0.04, 'square', 0.02); return }
      const k = cracks.splice(i, 1)[0]; hits++; beep(1400 + rnd() * 400, 0.05, 'triangle', 0.05)
      for (let j = 0; j < 10; j++) chips.push({ x: k.x, y: k.y, vx: (rnd() - 0.5) * 160, vy: -rnd() * 140, l: 0.6 })
    },
  }
  return g
}

/** Smugglers' Tunnels: find the way out in the dark. The candle flame leans toward fresh air. */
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
  let px = 0, py = 0, left = 30, steps = 0
  const ex = MW - 1, ey = MH - 1, S = 20, ox = (GW - MW * S) / 2, oy = 12
  const g: Game = {
    title: 'Find the way by the candle’s lean', hint: 'Walk the tunnels (arrows / WASD or tap beside you). The flame leans toward the way out.', controls: 'ARROWS / WASD / TAP', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 30)
      R(c, 0, 0, GW, GH, '#0a0806')
      for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
        const d = Math.hypot(x - px, y - py); if (d > 2.3) continue
        const a = 1 - d / 2.4, X = ox + x * S, Y = oy + y * S, i = (y * MW + x) * 4
        c.globalAlpha = a; R(c, X, Y, S, S, '#3a3028')
        if (wall[i]) R(c, X, Y, S, 3, '#6a5a48'); if (wall[i + 1]) R(c, X + S - 3, Y, 3, S, '#6a5a48')
        if (wall[i + 2]) R(c, X, Y + S - 3, S, 3, '#2a2018'); if (wall[i + 3]) R(c, X, Y, 3, S, '#6a5a48')
        if (x === ex && y === ey) { R(c, X + 6, Y + 6, 8, 8, '#8fd0ff') }
        c.globalAlpha = 1
      }
      const cx = ox + px * S + S / 2, cy = oy + py * S + S / 2, ang = Math.atan2(ey - py, ex - px)
      R(c, cx - 2, cy, 4, 6, '#e8dcc0')
      c.fillStyle = '#ffb43a'; c.beginPath(); c.moveTo(cx - 3, cy); c.lineTo(cx + Math.cos(ang) * 6, cy - 8 + Math.sin(ang) * 3); c.lineTo(cx + 3, cy); c.fill()
      if (px === ex && py === ey) g.score = steps <= 32 ? 3 : 2
      else if (left <= 0) g.score = px + py >= (MW + MH) / 2 ? 1 : 0
    },
    key(k, d) { if (!d) return; const m = { arrowup: 0, w: 0, arrowright: 1, d: 1, arrowdown: 2, s: 2, arrowleft: 3, a: 3 }[k]; if (m !== undefined) go(m) },
    down(x, y) { const cx = ox + px * S + S / 2, cy = oy + py * S + S / 2, dx = x - cx, dy = y - cy; go(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : (dy > 0 ? 2 : 0)) },
  }
  function go(dir: number) {
    if (wall[(py * MW + px) * 4 + dir]) { beep(90, 0.04, 'square', 0.02); return }
    px += [0, 1, 0, -1][dir]; py += [-1, 0, 1, 0][dir]; steps++; beep(240 + ri(40), 0.03, 'triangle', 0.02)
  }
  return g
}

// ---------------------------------------------------------------- tower

/** Bell Tower: pull the rope at the top of each swing until the great bell rings out. */
function bellRope(): Game {
  let ang = 0.15, vel = 0, power = 0, left = 12, pulls = 0, rung = false
  const g: Game = {
    title: 'Pull the rope on the swing', hint: 'Pull as the bell hangs at the top of its swing. Pull at the wrong time and you stall it.', controls: 'CLICK / SPACE', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 12)
      vel += -Math.sin(ang) * 9 * dt; vel *= 1 - dt * 0.25; ang += vel * dt
      power = Math.abs(ang)
      R(c, 0, 0, GW, GH, '#2c2a26'); R(c, 20, 18, 200, 8, '#4a3420')
      c.save(); c.translate(120, 26); c.rotate(ang)
      R(c, -3, 0, 6, 30, '#3a2414')
      c.fillStyle = '#a8844a'; c.beginPath(); c.moveTo(-14, 30); c.quadraticCurveTo(-16, 64, -28, 74); c.lineTo(28, 74); c.quadraticCurveTo(16, 64, 14, 30); c.fill()
      R(c, -14, 30, 6, 40, '#c9a35a'); disc(c, 0, 76, 5, '#5a4a2a')
      c.restore()
      const ropeY = 100 + Math.sin(ang) * 20; R(c, 160, 26, 2, ropeY - 26, '#c8b890'); R(c, 156, ropeY, 10, 10, '#c9a35a')
      R(c, 20, 140, 200, 6, '#2a2219'); R(c, 20, 140, Math.min(1, power / 1.3) * 200, 6, power > 1.3 ? GREEN : GOLD)
      if (power > 1.3 && !rung) { rung = true; beep(98, 1.2, 'sine', 0.12); beep(196, 1, 'sine', 0.05); setTimeout(() => { g.score = pulls <= 7 ? 3 : 2 }, 500) }
      else if (left <= 0 && !rung) g.score = power > 0.9 ? 1 : 0
    },
    down() { pull() }, key(k, d) { if (d && (k === ' ' || k === 'enter')) pull() },
  }
  function pull() {
    if (rung) return
    pulls++
    if (Math.abs(vel) < 1.2) { vel += Math.sign(-ang || 1) * 1.6; beep(200, 0.05) } else { vel *= 0.5; bad() }
  }
  return g
}

/** Clock Room: meshed gears turn each other. Turn them until every mark points to twelve. */
function gears(): Game {
  const n = 4, rot = [0, 0, 0, 0], shown = [0, 0, 0, 0]
  let scramble = 0
  while (rot.every(r => r === 0)) { for (let k = 0; k < 3; k++) { const i = ri(n); turn(i); scramble++ } }
  let clicks = 0, left = 25
  function turn(i: number) { rot[i] = (rot[i] + 1) % 4; if (i > 0) rot[i - 1] = (rot[i - 1] + 3) % 4; if (i < n - 1) rot[i + 1] = (rot[i + 1] + 3) % 4 }
  const g: Game = {
    title: 'Mesh the clock gears', hint: 'Click a gear to turn it a quarter. Its neighbours turn back the other way. Point every mark up.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; timer(c, left, 25)
      R(c, 0, 0, GW, GH, '#2e2a22')
      for (let i = 0; i < n; i++) {
        const target = rot[i] * Math.PI / 2; let d = target - shown[i]
        while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2
        shown[i] += d * Math.min(1, dt * 10)
        const x = 36 + i * 56, y = 80, up = rot[i] === 0
        for (let k = 0; k < 10; k++) { const a = shown[i] * (i % 2 ? -1 : 1) + k * Math.PI / 5; R(c, x + Math.cos(a) * 26 - 3, y + Math.sin(a) * 26 - 3, 6, 6, '#8a6a3a') }
        disc(c, x, y, 24, '#a8844a'); disc(c, x, y, 18, '#8a6a3a'); disc(c, x, y, 5, '#3a2414')
        const a = shown[i] - Math.PI / 2
        c.strokeStyle = up ? GREEN : RED; c.lineWidth = 4; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 16, y + Math.sin(a) * 16); c.stroke()
        R(c, x - 2, 44, 4, 6, up ? GREEN : '#5a4a2a')
      }
      txt(c, `TURNS ${clicks}`, GW - 6, GH - 4, '#9a8c7a', 7, 'right')
      if (rot.every(r => r === 0)) g.score = clicks <= scramble + 2 ? 3 : 2
      else if (left <= 0) g.score = rot.filter(r => r === 0).length >= 3 ? 1 : 0
    },
    down(x, y) { const i = Math.round((x - 36) / 56); if (i >= 0 && i < n && Math.abs(y - 80) < 30) { turn(i); clicks++; beep(500 + i * 90, 0.05) } },
  }
  return g
}

/** Observatory: a constellation is traced across the sky. Join its stars in the same order. */
function constellation(): Game {
  const stars = Array.from({ length: 9 }, () => ({ x: 20 + rnd() * 200, y: 22 + rnd() * 110 }))
  for (let k = 0; k < 40; k++) for (const a of stars) for (const b of stars) if (a !== b && Math.hypot(a.x - b.x, a.y - b.y) < 26) { b.x = 20 + rnd() * 200; b.y = 22 + rnd() * 110 }
  const path = shuffle([...stars.keys()]).slice(0, 5), got: number[] = []
  let t = 0
  const g: Game = {
    title: 'Join the constellation', hint: 'Watch the constellation drawn across the sky, then click its stars in the same order.', controls: 'CLICK', score: null,
    tick(c, dt) {
      t += dt
      R(c, 0, 0, GW, GH, '#0c1028')
      for (let i = 0; i < 40; i++) R(c, (i * 53) % GW, (i * 37) % GH, 1, 1, '#ffffff40')
      const show = Math.min(path.length, Math.floor(t / 0.5) + 1), showing = t < path.length * 0.5 + 1
      c.strokeStyle = showing ? 'rgba(242,193,78,.8)' : 'rgba(143,208,255,.8)'; c.lineWidth = 1.5; c.beginPath()
      const line = showing ? path.slice(0, show) : got
      line.forEach((s, i) => i ? c.lineTo(stars[s].x, stars[s].y) : c.moveTo(stars[s].x, stars[s].y)); c.stroke()
      stars.forEach((s, i) => { const tw = Math.sin(t * 3 + i) * 0.5 + 1; disc(c, s.x, s.y, 2.5 + tw, got.includes(i) ? BLUE : '#fff8d8'); R(c, s.x - 6, s.y, 12, 1, '#ffffff30'); R(c, s.x, s.y - 6, 1, 12, '#ffffff30') })
      txt(c, showing ? 'WATCH THE SKY' : `${got.length}/${path.length}`, GW / 2, GH - 6, GOLD)
    },
    down(x, y) {
      if (t < path.length * 0.5 + 1 || g.score !== null) return
      const i = stars.findIndex(s => Math.hypot(s.x - x, s.y - y) < 10); if (i < 0) return
      got.push(i)
      if (path[got.length - 1] !== i) { bad(); g.score = got.length - 1 >= 3 ? 1 : 0; return }
      beep(600 + got.length * 120, 0.08, 'sine', 0.05)
      if (got.length === path.length) g.score = 3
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

/** Rookery: one raven carries a folded note. Catch it as the flock wheels. */
function raven(): Game {
  const birds = Array.from({ length: 5 }, (_, i) => ({ x: 40 + i * 40, y: 50 + rnd() * 50, vx: (rnd() - 0.5) * 120, vy: (rnd() - 0.5) * 80, note: i === 0 }))
  let tries = 0, left = 15, t = 0, caught = false
  const g: Game = {
    title: 'Catch the raven with the note', hint: 'One raven holds a folded white note. Click it. Three grabs.', controls: 'CLICK', score: null,
    tick(c, dt) {
      left -= dt; t += dt; timer(c, left, 15)
      R(c, 0, 0, GW, GH, '#24242a'); R(c, 0, 140, GW, 20, '#3a3028'); for (let i = 0; i < 6; i++) R(c, 10 + i * 40, 128, 30, 3, '#5b3a20')
      const sp = 1 + (3 - tries) * 0.1
      for (const b of birds) {
        if (!caught || !b.note) { b.x += b.vx * dt * sp; b.y += b.vy * dt * sp }
        if (b.x < 12 || b.x > GW - 12) b.vx = -b.vx; if (b.y < 16 || b.y > 120) b.vy = -b.vy
        if (rnd() < dt * 1.5) { b.vx += (rnd() - 0.5) * 80; b.vy += (rnd() - 0.5) * 60 }
        b.vx = Math.max(-140, Math.min(140, b.vx)); b.vy = Math.max(-90, Math.min(90, b.vy))
        const flap = Math.sin(t * 18 + b.x) > 0 ? -4 : 2, f = b.vx > 0 ? 1 : -1
        R(c, b.x - 6, b.y - 3, 12, 6, '#111'); R(c, b.x + f * 6, b.y - 4, 4, 4, '#111'); R(c, b.x + f * 9, b.y - 2, 2, 1, '#c9a35a')
        R(c, b.x - 8, b.y + flap - 2, 7, 3, '#1a1a1e'); R(c, b.x + 1, b.y + flap - 2, 7, 3, '#1a1a1e')
        if (b.note) R(c, b.x + f * 9, b.y, 3, 3, '#f2e8d0')
      }
      txt(c, `GRABS LEFT ${3 - tries}`, GW - 6, 154, '#9a8c7a', 7, 'right')
      if (!caught && (tries >= 3 || left <= 0)) g.score = 0
    },
    down(x, y) {
      if (caught) return
      const b = birds.find(b => Math.hypot(b.x - x, b.y - y) < 12)
      tries++
      if (b?.note) { caught = true; good(); setTimeout(() => { g.score = tries === 1 ? 3 : 2 }, 400) }
      else { beep(1500, 0.05, 'sawtooth', 0.02); if (b) { b.vy = -80 } }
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

/** Library: a sigil glows for a moment on the page. Trace it from memory, dot by dot, in the same order. */
function sigil(): Game {
  const dots = Array.from({ length: 9 }, (_, i) => ({ x: 70 + (i % 3) * 50, y: 36 + Math.floor(i / 3) * 42 }))
  const path = shuffle([...Array(9).keys()]).slice(0, 5)
  let show = 2.6, input: number[] = [], left = 22, wrong = 0
  const g: Game = {
    title: 'Trace the sigil', hint: 'Watch the sigil burn onto the page, then click the dots in the same order. Two slips allowed.', controls: 'CLICK', score: null,
    tick(c, dt) {
      if (show > 0) show -= dt; else left -= dt
      timer(c, show > 0 ? show : left, show > 0 ? 2.6 : 22)
      R(c, 40, 14, 160, 132, PAPER); for (let l = 0; l < 10; l++) R(c, 46, 22 + l * 12, 148, 1, '#c8b890')
      const line = (seq: number[], col: string) => { c.strokeStyle = col; c.lineWidth = 3; c.beginPath(); seq.forEach((d, i) => i ? c.lineTo(dots[d].x, dots[d].y) : c.moveTo(dots[d].x, dots[d].y)); c.stroke() }
      if (show > 0) { const n = Math.min(path.length, Math.ceil((2.6 - show) / 2.2 * path.length) + 1); line(path.slice(0, n), '#a3192e') }
      else line(input, '#2a1a3a')
      dots.forEach((d, i) => { disc(c, d.x, d.y, 5, input.includes(i) ? '#2a1a3a' : '#8a7a5a'); if (show > 0 && path[0] === i) disc(c, d.x, d.y, 3, RED) })
      txt(c, show > 0 ? 'WATCH…' : `${input.length}/${path.length} · SLIPS ${wrong}/2`, GW / 2, GH - 4, show > 0 ? RED : '#9a8c7a', 8)
      if (input.length === path.length) g.score = wrong ? 2 : 3
      else if (wrong > 2 || left <= 0) g.score = input.length >= 3 ? 1 : 0
    },
    down(x, y) {
      if (show > 0) return
      const i = dots.findIndex(d => Math.hypot(d.x - x, d.y - y) < 14)
      if (i < 0 || input.includes(i)) return
      if (path[input.length] === i) { input.push(i); beep(400 + input.length * 90, 0.06) } else { wrong++; bad() }
    },
  }
  return g
}

// ---------------------------------------------------------------- the room table

const either = (...gs: (() => Game)[]) => () => gs[ri(gs.length)]()
export const ROOM_GAMES: Record<string, () => Game> = {
  library: either(ledger, sigil), gallery: portraits, chapel: either(hymn, glass), kitchen: either(cups, stew), dining: placeCards, well,
  wing: lockpick, tapestry, music: organ, study: safe, armory: armour, bath: mirror, linen: draftyPanel,
  wine: either(casks, ratsGame), crypt: tombLid, vault: scales, dungeon: seance, icehouse: ice, tunnels,
  belltower: bellRope, clock: gears, observatory: constellation, battlements: slits, rookery: raven,
}
