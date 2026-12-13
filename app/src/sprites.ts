import { CAST } from './engine.ts'
// Shaded pixel sprites for the guests, drawn procedurally on a 20×30 grid and scaled ×2.
// Look: moonlight from the upper left, shadows shifted toward blue, highlights toward warm,
// a cool rim light on the back edge and a dark outline. Frames: 0–1 idle (breath), 2–5 walk.

export const SW = 20, SH = 30

type Ramp = [string, string, string, string, string] // deep shadow, shadow, base, light, highlight

const rgb = (hex: string) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255] }
const mix = (a: number[], b: number[], k: number) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * k)).join(' ')})`
const scale = (a: number[], k: number) => a.map(v => Math.min(255, v * k))
/** Five tones: shadows sink toward night blue, highlights toward warm candle-white. */
export function ramp(hex: string): Ramp {
  const c = rgb(hex), NIGHT = [16, 22, 52], WARM = [255, 242, 196]
  return [mix(scale(c, 0.4), NIGHT, 0.45), mix(scale(c, 0.68), NIGHT, 0.25), mix(c, c, 0), mix(c, WARM, 0.25), mix(c, WARM, 0.55)]
}
const SKINS = ['#c9926a', '#8a5a3a', '#e3b48e', '#6a4028', '#d8a078', '#a8704a'].map(ramp)
let SKIN = SKINS[0]
export const SKIN_OF: Record<string, number> = { Mira: 2, Theo: 1, Asha: 5, Jonah: 0, Lena: 4, Ravi: 3, Clara: 2, Elias: 0, Nora: 2, Felix: 4, Ida: 2, Silas: 1, Wren: 5, Hugo: 0, Steward: 4 }
/** A look chosen at the door: the player's own guest wears it. */
export const LOOKS = new Map<string, { look: string; skin: number }>()
const WHITE = ramp('#d8d4c8'), BLACK = ramp('#3a3442'), GOLD = ramp('#c9a035'), STRAW = ramp('#c8a85a'), HOOD = ramp('#6a1626'), BOOT = ramp('#4a3424')

const cache = new Map<string, HTMLCanvasElement>()
const ACCENT: Record<string, string> = { Widow: '#6a5a7a', Ferryman: '#7a6a4a', Organist: '#c9a035', Gardener: '#6a8a3a', Cook: '#d8d4c8', Bishop: '#c9a035', Captain: '#c9a035',
  Gentleman: '#8a2a3a', Lady: '#e8c86a', Scholar: '#4a5a8a', Hermit: '#7a6a5a', Rogue: '#a82a2a', Poet: '#2a5a6a', Banker: '#5a6a5a', Seer: '#c87a3a', Steward: '#c9a035', You: '#c9a035' }

export function sprite(name: string, color: string, frame: number, blink: boolean, hooded: boolean, _kind = ''): HTMLCanvasElement {
  const mine = LOOKS.get(name), key = `${name}|${color}|${frame}|${blink}|${hooded}|${mine?.look ?? ''}`
  let cv = cache.get(key)
  if (cv) return cv
  cv = document.createElement('canvas')
  cv.width = SW + 2; cv.height = SH + 2 // room for the outline
  const c = cv.getContext('2d')!
  const who = mine?.look ?? CAST.find(c => c[0] === name)?.[2] ?? name
  SKIN = SKINS[mine?.skin ?? SKIN_OF[name] ?? 0]
  const R = ramp(hooded ? '#2c2232' : who === 'Steward' ? '#1c1a24' : color) // at night everyone wears the same dark cloak; staff wear black livery
  const A = ramp(hooded ? '#2c2232' : ACCENT[who] ?? '#c9a035') // trim: lapels, cuffs, buttons
  const px = (x: number, y: number, col: string, w = 1, h = 1) => { c.fillStyle = col; c.fillRect(x + 1, y + 1, w, h) }
  const walk = frame >= 2 ? frame - 2 : -1
  const breathe = frame === 1 ? 1 : 0
  const bob = walk === 1 || walk === 3 ? 1 : 0
  const oy = bob + breathe // torso and head drop by this

  // legs & boots: walking swings them forward and back
  const stride = walk < 0 ? 0 : [2, 0, -2, 0][walk]
  const legs = (x: number, dx: number, tone: number) => {
    px(x + dx, 23, R[Math.max(0, tone - 1)], 3, 4); px(x + dx, 27, BOOT[tone], 4, 2); px(x + dx + 3, 28, BOOT[0])
    px(x + dx, 27, BOOT[tone + 1])
  }
  legs(6, -stride, 1) // back leg, in shadow
  legs(10, stride, 2)

  // cloak / coat body: a trapezoid, lit on the upper left, hem sways while walking
  const sway = walk < 0 ? 0 : [1, 0, -1, 0][walk]
  for (let y = 12; y < 25; y++) {
    const t = (y - 12) / 12, half = Math.round(4 + t * 3.5), cx = 10
    for (let x = cx - half; x < cx + half; x++) {
      const xx = x + (y > 20 ? sway : 0)
      const side = (x - (cx - half)) / (half * 2) // 0 left (lit) → 1 right (shadow)
      const tone = side < 0.22 ? 3 : side < 0.6 ? 2 : side < 0.85 ? 1 : 0
      px(xx, y + oy, R[(x + y) % 2 && side > 0.55 && side < 0.6 ? 1 : tone]) // dither the shadow edge
    }
  }
  px(10, 13 + oy, R[1], 1, 10) // front seam
  px(5, 19 + oy, R[0], 11, 1) // belt shadow
  px(5, 18 + oy, who === 'Bishop' || who === 'You' ? GOLD[2] : BOOT[2], 11, 1) // belt
  px(9, 18 + oy, GOLD[3], 2, 1) // buckle
  if (!hooded) { // lapels, a shirt front, buttons down the coat and a trim at the hem
    px(8, 12 + oy, '#e8e0d0', 3, 3); px(7, 12 + oy, A[3], 1, 4); px(11, 12 + oy, A[1], 1, 4); px(9, 15 + oy, A[2], 1, 1)
    px(10, 16 + oy, A[3]); px(10, 20 + oy, A[3]); px(10, 22 + oy, A[2])
    px(3, 24, A[2], 14, 1)
  }

  // arms: swing opposite to the legs
  const arm = walk < 0 ? 0 : [-1, 0, 1, 0][walk]
  const glove = who === 'Steward' ? WHITE : SKIN
  px(4, 13 + oy + Math.max(0, arm), R[3], 2, 6); px(4, 18 + oy + Math.max(0, arm), A[3], 2, 1); px(4, 19 + oy + Math.max(0, arm), glove[2], 2, 2) // near (lit) arm, cuff, hand
  px(14, 13 + oy + Math.max(0, -arm), R[0], 2, 6); px(14, 18 + oy + Math.max(0, -arm), A[1], 2, 1); px(14, 19 + oy + Math.max(0, -arm), glove[1], 2, 2) // far arm

  // head: sculpted face, lit from the upper left, deep brow shadow (facing right)
  const hy = 4 + oy
  px(6, hy + 1, SKIN[2], 8, 7); px(7, hy, SKIN[2], 6, 1); px(7, hy + 8, SKIN[1], 6, 1)
  px(6, hy + 1, SKIN[3], 2, 5) // lit cheek
  px(12, hy + 1, SKIN[1], 2, 7); px(13, hy + 2, SKIN[0], 1, 5) // shadowed side
  px(8, hy + 3, SKIN[0], 6, 1) // brow shadow
  if (blink) px(9, hy + 4, SKIN[0], 4, 1)
  else { px(9, hy + 4, '#f2ead8'); px(10, hy + 4, '#141018'); px(12, hy + 4, '#141018') }
  px(13, hy + 4, SKIN[2], 2, 2); px(14, hy + 5, SKIN[1]) // nose juts out
  px(11, hy + 7, SKIN[0], 2, 1) // mouth
  px(8, hy + 2, SKIN[4]) // highlight on the brow
  px(7, hy + 9, SKIN[1], 6, 1) // neck
  px(6, 11 + oy, R[3], 8, 2); px(12, 11 + oy, R[1], 3, 2) // collar

  // headwear, one per guest
  if (hooded) {
    px(5, hy - 2, HOOD[2], 10, 3); px(4, hy, HOOD[2], 3, 9); px(13, hy, HOOD[1], 3, 7); px(5, hy - 2, HOOD[3], 4, 2); px(4, hy + 1, HOOD[3], 1, 6)
    px(6, hy + 1, HOOD[0], 8, 2) // the face sinks into the hood's shadow
    px(14, hy - 1, HOOD[0], 1, 3)
  } else switch (who) {
    case 'You':
      px(5, hy - 2, R[2], 10, 3); px(4, hy, R[2], 2, 9); px(13, hy - 1, R[1], 3, 5); px(5, hy - 2, R[3], 5, 1); px(4, hy + 1, R[3], 1, 6)
      px(4, hy + 8, GOLD[2], 3, 1)
      break
    case 'Widow':
      px(3, hy - 1, BLACK[1], 14, 2); px(6, hy - 4, BLACK[2], 8, 3); px(6, hy - 4, BLACK[3], 3, 1)
      for (let i = 0; i < 6; i++) if (i % 2 === 0) px(7 + i, hy + 2, BLACK[0], 1, 3) // lace veil, dithered
      px(4, hy + 1, BLACK[1], 2, 8)
      break
    case 'Ferryman':
      px(2, hy - 1, R[1], 16, 2); px(2, hy - 1, R[3], 6, 1); px(6, hy - 3, R[2], 8, 2); px(6, hy - 3, R[3], 3, 1)
      px(8, hy + 7, '#e8e0d0', 5, 2) // a grey beard
      break
    case 'Organist':
      px(5, hy - 2, WHITE[2], 10, 3); px(4, hy, WHITE[3], 2, 3); px(4, hy + 3, WHITE[2], 2, 3); px(4, hy + 6, WHITE[1], 2, 2) // powdered curls
      px(13, hy, WHITE[1], 2, 2); px(5, hy - 2, WHITE[4], 4, 1)
      break
    case 'Gardener':
      px(2, hy - 1, STRAW[2], 16, 2); px(2, hy - 1, STRAW[3], 5, 1); px(14, hy, STRAW[1], 4, 1); px(6, hy - 3, STRAW[2], 8, 2); px(6, hy - 2, '#6a8a3a', 8, 1)
      break
    case 'Cook':
      px(6, hy - 6, WHITE[2], 8, 6); px(5, hy - 7, WHITE[3], 4, 3); px(10, hy - 8, WHITE[2], 4, 3); px(12, hy - 6, WHITE[1], 2, 5); px(6, hy - 1, WHITE[1], 8, 1)
      px(6, 14 + oy, WHITE[2], 8, 9); px(6, 14 + oy, WHITE[3], 2, 9); px(12, 14 + oy, WHITE[1], 2, 9) // apron
      break
    case 'Bishop':
      px(7, hy - 6, WHITE[2], 6, 6); px(8, hy - 8, WHITE[2], 4, 2); px(9, hy - 9, WHITE[3], 2, 1); px(9, hy - 6, GOLD[3], 2, 5); px(7, hy - 1, GOLD[2], 6, 1); px(11, hy - 6, WHITE[1], 2, 5)
      px(9, 13 + oy, GOLD[2], 2, 10); px(8, 15 + oy, GOLD[2], 4, 1) // stole with a cross
      break
    case 'Steward': // silver hair swept back, side-whiskers, a white bow tie, the gold chain of office, keys at the belt, coat tails
      px(6, hy - 2, WHITE[2], 8, 2); px(6, hy - 2, WHITE[4], 3, 1); px(5, hy - 1, WHITE[1], 2, 3); px(13, hy - 1, WHITE[0], 2, 2)
      px(5, hy + 2, WHITE[2], 2, 5); px(13, hy + 3, WHITE[1], 1, 4) // whiskers
      px(8, 12 + oy, WHITE[4], 3, 1); px(9, 12 + oy, '#141018') // bow tie
      for (let i = 0; i < 6; i++) px(6 + i, 13 + oy + Math.abs(i - 2.5) * 0.8, GOLD[i % 2 ? 2 : 4]); px(9, 16 + oy, GOLD[3], 2, 2); px(9, 16 + oy, GOLD[4]) // chain and medallion
      px(13, 19 + oy, GOLD[2], 2, 2); px(14, 21 + oy, '#8a8a90', 1, 3); px(12, 21 + oy, '#a8a8b0', 1, 2) // a ring of keys
      px(13, 23, R[1], 3, 3); px(14, 26, R[0], 2, 1) // coat tails
      break
    case 'Gentleman': // a tall silk hat with a band, a monocle, a cravat
      px(5, hy - 1, BLACK[1], 10, 2); px(6, hy - 8, BLACK[2], 8, 7); px(6, hy - 8, BLACK[3], 2, 7); px(12, hy - 8, BLACK[0], 2, 7); px(6, hy - 3, A[2], 8, 1)
      px(11, hy + 3, GOLD[4], 2, 1); px(11, hy + 5, GOLD[3]); px(8, 12 + oy, A[3], 3, 2)
      break
    case 'Lady': // copper hair in a high bun, a feather, drop earrings
      px(5, hy - 2, '#a8482a', 10, 3); px(4, hy, '#8a3a22', 2, 5); px(7, hy - 5, '#c25a32', 6, 3); px(8, hy - 6, '#d8704a', 3, 1)
      px(12, hy - 8, '#e8e0f0', 1, 4); px(13, hy - 9, '#e8e0f0', 1, 2); px(5, hy + 6, GOLD[4]); px(5, hy + 7, A[3])
      break
    case 'Scholar': // a soft cap, round spectacles, a long scarf
      px(5, hy - 2, A[1], 10, 3); px(5, hy - 2, A[2], 4, 1); px(13, hy - 1, A[0], 3, 2)
      px(9, hy + 4, '#c8c0a8'); px(11, hy + 4, '#c8c0a8'); px(10, hy + 4, '#8a8070')
      px(6, 11 + oy, '#a83a3a', 8, 2); px(6, 13 + oy, '#a83a3a', 2, 7); px(6, 15 + oy, '#e8d8c0', 2, 1)
      break
    case 'Poet': // a floppy beret with a quill, curls, a loose red neckerchief
      px(4, hy - 2, A[2], 12, 3); px(4, hy - 2, A[3], 5, 1); px(13, hy - 1, A[1], 4, 2); px(14, hy - 6, '#f2ead8', 1, 4); px(15, hy - 7, '#f2ead8')
      px(5, hy + 1, '#3a2418', 2, 5); px(12, hy + 1, '#3a2418', 2, 2); px(7, 11 + oy, '#b03a3a', 6, 2); px(9, 13 + oy, '#8a2a2a', 2, 2)
      break
    case 'Hermit': // long grey hair and a beard to the belt
      px(5, hy - 2, WHITE[1], 10, 3); px(4, hy, WHITE[1], 2, 11); px(13, hy, WHITE[0], 2, 8); px(5, hy - 2, WHITE[3], 3, 1)
      px(8, hy + 6, WHITE[2], 6, 4); px(9, hy + 10, WHITE[2], 4, 5); px(10, hy + 15, WHITE[1], 2, 2)
      break
    case 'Rogue': // a red bandana knotted at the back, a scar, an earring
      px(5, hy - 2, '#a82a2a', 10, 3); px(5, hy - 2, '#d84a3a', 4, 1); px(3, hy, '#a82a2a', 2, 3); px(2, hy + 2, '#8a1a1a', 2, 2)
      px(12, hy + 2, '#8a4a3a', 1, 3); px(6, hy + 6, GOLD[4])
      break
    case 'Banker': // a bowler hat, a waxed moustache, a watch chain
      px(4, hy - 1, BLACK[1], 12, 1); px(6, hy - 4, BLACK[2], 8, 3); px(6, hy - 4, BLACK[3], 3, 1)
      px(9, hy + 6, '#3a2a1a', 6, 1); px(8, hy + 5, '#3a2a1a'); px(14, hy + 5, '#3a2a1a')
      px(10, 17 + oy, GOLD[4], 3, 1); px(12, 18 + oy, GOLD[3])
      break
    case 'Seer': // a dark braid over the shoulder, a fringed shawl, coin earrings
      px(5, hy - 2, '#2a1a14', 10, 3); px(4, hy, '#2a1a14', 2, 6); px(4, hy + 6, '#3a2418', 2, 8); px(4, hy + 14, A[3], 2, 1)
      px(4, 12 + oy, A[2], 12, 3); for (let i = 0; i < 6; i++) px(5 + i * 2, 15 + oy, A[3]); px(6, hy + 6, GOLD[4]); px(13, hy + 6, GOLD[3])
      break
    case 'Pell': // a frilled white cap and apron
      px(5, hy - 2, WHITE[3], 10, 3); for (let i = 0; i < 5; i++) px(5 + i * 2, hy - 3, WHITE[4]); px(4, hy, '#6a3a2a', 2, 7)
      px(6, 14 + oy, WHITE[2], 8, 9); px(6, 14 + oy, WHITE[3], 2, 9); px(12, 14 + oy, WHITE[1], 2, 9)
      break
    case 'Scullion': // a flat cap, soot on the cheek
      px(5, hy - 2, BOOT[2], 10, 3); px(12, hy, BOOT[1], 4, 1); px(5, hy - 2, BOOT[3], 4, 1); px(7, hy + 5, '#3a3030', 2, 1)
      break
    case 'Watchman': // an iron kettle helm
      px(3, hy - 1, '#7a8088', 14, 2); px(5, hy - 4, '#8a9098', 10, 3); px(5, hy - 4, '#b8c0c8', 4, 1); px(12, hy - 3, '#5a6068', 3, 2)
      break
    case 'Grey Lady': // long pale hair and a veil
      px(5, hy - 2, WHITE[3], 10, 3); px(4, hy, WHITE[2], 2, 12); px(13, hy, WHITE[1], 2, 10); px(5, hy - 2, WHITE[4], 4, 1)
      break
    case 'Captain':
      px(3, hy - 2, BLACK[2], 14, 2); px(4, hy - 4, BLACK[2], 12, 2); px(3, hy - 3, BLACK[3], 3, 1); px(15, hy - 3, BLACK[1], 2, 2)
      px(4, hy - 2, GOLD[3], 12, 1); px(6, hy - 7, '#e8e0d0', 2, 3); px(7, hy - 8, '#ffffff') // feather
      px(5, 13 + oy, GOLD[3], 2, 1); px(13, 13 + oy, GOLD[2], 2, 1) // epaulettes
      break
  }

  finish(c, cv)
  cache.set(key, cv)
  return cv
}

/** Outline + moonlit rim light, from the alpha mask. */
function finish(c: CanvasRenderingContext2D, cv: HTMLCanvasElement) {
  const img = c.getImageData(0, 0, cv.width, cv.height), d = img.data, W = cv.width, H = cv.height
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && d[(y * W + x) * 4 + 3] > 0
  const out: number[] = [], rim: number[] = []
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x
    if (!solid(x, y)) { if (solid(x + 1, y) || solid(x - 1, y) || solid(x, y + 1) || solid(x, y - 1)) out.push(i) }
    else if (!solid(x - 1, y) || !solid(x, y - 1)) rim.push(i)
  }
  for (const i of rim) { d[i * 4] = d[i * 4] * 0.5 + 159 * 0.5; d[i * 4 + 1] = d[i * 4 + 1] * 0.5 + 196 * 0.5; d[i * 4 + 2] = d[i * 4 + 2] * 0.5 + 255 * 0.5 }
  for (const i of out) { d[i * 4] = 10; d[i * 4 + 1] = 10; d[i * 4 + 2] = 20; d[i * 4 + 3] = 255 }
  c.putImageData(img, 0, 0)
}

/** The castle's animals on the same grid: a tabby cat and a wolfhound. Frames 0–1 idle, 2–5 trot, 6 asleep. */
export function animal(kind: 'cat' | 'hound', frame: number): HTMLCanvasElement {
  const key = `animal|${kind}|${frame}`
  let cv = cache.get(key)
  if (cv) return cv
  cv = document.createElement('canvas')
  cv.width = SW + 2; cv.height = SH + 2
  const c = cv.getContext('2d')!
  const px = (x: number, y: number, col: string, w = 1, h = 1) => { c.fillStyle = col; c.fillRect(x + 1, y + 1, w, h) }
  const F = kind === 'cat' ? ramp('#b0703a') : ramp('#8a8478'), walk = frame >= 2 && frame < 6 ? frame - 2 : -1
  const big = kind === 'hound', by = big ? 18 : 22, len = big ? 13 : 9, x0 = big ? 2 : 5
  if (frame === 6) { // curled up asleep
    px(x0, by + 3, F[2], len, 5); px(x0, by + 3, F[3], len, 1); px(x0 + len - 4, by + 1, F[2], 5, 5); px(x0 - 1, by + 6, F[1], 4, 2)
    px(x0 + len - 2, by + 3, F[0], 2, 1)
  } else {
    const st = walk < 0 ? 0 : [1, 0, -1, 0][walk]
    for (const [lx, d] of [[x0 + 1, st], [x0 + 3, -st], [x0 + len - 3, -st], [x0 + len - 1, st]]) px(lx + d, by + 4, F[1], 1, big ? 6 : 4)
    px(x0, by, F[2], len, big ? 5 : 4); px(x0, by, F[3], len, 1); px(x0, by + (big ? 4 : 3), F[1], len, 1) // body
    if (kind === 'cat') for (let i = 0; i < 3; i++) px(x0 + 2 + i * 2, by + 1, F[0], 1, 2) // tabby stripes
    const hx = x0 + len - 1, hy = by - (big ? 4 : 4)
    px(hx, hy, F[2], big ? 5 : 4, big ? 5 : 4); px(hx, hy, F[3], 2, 1)
    px(hx + (big ? 4 : 3), hy + 2, F[1], big ? 2 : 1, 2) // snout
    px(hx + (big ? 3 : 2), hy + 1, frame === 1 && kind === 'cat' ? F[1] : big ? '#141018' : '#7ad86a') // eye
    px(hx, hy - (big ? 1 : 2), F[1], 1, big ? 2 : 2); px(hx + 2, hy - (big ? 1 : 2), F[1], 1, 2) // ears
    const tail = walk < 0 ? (frame ? -1 : 0) : st
    if (kind === 'cat') { px(x0 - 1, by - 1 + tail, F[2], 1, 3); px(x0 - 2, by - 3 + tail, F[2], 1, 3) } else px(x0 - 2, by + tail, F[2], 3, 1)
  }
  finish(c, cv)
  cache.set(key, cv)
  return cv
}
