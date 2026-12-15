// The title screen's backdrop: Hollowmere at night, seen from its own lakeside terrace. The keep with its great door,
// the rookery tower, the bell-and-clock tower with the Turret's red altar window, the observatory dome; the mere on
// either side mirrors it all. The round table (HTML, laid over this) stands on the terrace, lit by braziers.
// Drawn at low resolution and scaled up pixelated; the sky, castle and terrace are baked once, the rest moves.

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(v => v / 16)
const hex = (h: string) => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))
const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x) }

/** Where the HTML should sit over the picture, in % of the screen. */
type Pt = { x: number; y: number }
export type Anchors = { table: Pt & { w: number }; door: Pt; spots: Record<'door' | 'keep' | 'bell' | 'turret' | 'terrace' | 'moon', Pt> }

/** Paints into `cv` (sized to the window) until it leaves the page. `door()` = how far the great door is open, 0..1. */
export function castle(cv: HTMLCanvasElement, door: () => number, anchors: (a: Anchors) => void) {
  const c = cv.getContext('2d')!
  const st = document.createElement('canvas'), sc = st.getContext('2d')! // sky and castle
  const fg = document.createElement('canvas'), fc = fg.getContext('2d')! // the terrace, laid over the water
  // the clock and the bell are drawn again, three times finer, on a layer laid exactly over the picture
  const K = 3, hi = document.createElement('canvas'), hc = hi.getContext('2d')!
  // drawn fine, then shown at the castle's own pixel size so it reads as the same pixel art
  const lo = document.createElement('canvas'), lc = lo.getContext('2d', { willReadFrequently: true })!
  lo.className = cv.className; lo.style.pointerEvents = 'none'; cv.after(lo)
  let W = 520, H = 320, cx = 320, G = 198, WL = 200, hb = 150, hf = 280
  type Win = { x: number; y: number; w: number; h: number; k: 'arch' | 'lancet' | 'slit' | 'dormer' }
  let wins: Win[] = [], lamps: [number, number][] = [], braziers: [number, number][] = [], table = { x: 0, y: 0, rx: 0, ry: 0 }
  const P = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)) }
  const moonX = () => Math.round(W > H ? W * 0.88 : W * 0.8), moonY = () => Math.round(W > H ? H * 0.15 : G - 215)

  /** Stone courses; moonlight from the left, damp and moss at the foot. */
  const wall = (x: number, y: number, w: number, h: number, seed: number, tone = 0) => {
    const pal = tone ? ['#3a3446', '#342f40', '#403a4e', '#2f2a3a'] : ['#4a4458', '#433d52', '#514a60', '#3e384c']
    P(sc, x, y, w, h, '#221e2b')
    for (let r = 0, yy = y; yy < y + h; r++, yy += 4) for (let xx = x - (r % 2 ? 3 : 0); xx < x + w; xx += 7) {
      const bx = Math.max(x, xx), bw = Math.min(xx + 6, x + w) - bx
      if (bw > 0) { P(sc, bx, yy, bw, Math.min(3, y + h - yy), pal[Math.floor(rnd(seed + r * 31 + xx) * 4)]); if (rnd(seed + xx * 7 + r) > 0.82) P(sc, bx, yy, bw, 1, tone ? '#4a4458' : '#5c5572') }
    }
    for (let i = 0; i < Math.min(16, h); i++) { sc.globalAlpha = 0.4 * (1 - i / 16); P(sc, x, y + h - 1 - i, w, 1, '#0b0a12') }
    sc.globalAlpha = 1
    for (let i = 0; i < w * 0.7; i++) P(sc, x + Math.floor(rnd(seed + i * 3) * w), y + h - 1 - Math.floor(rnd(seed + i * 5) ** 2 * 12), 1, 1, rnd(i + seed) > 0.5 ? '#2c4a2a' : '#1f3a22')
    P(sc, x, y, 1, h, '#6e6684'); P(sc, x + w - 2, y, 2, h, '#1b1724')
  }
  /** Shade a wall as a cylinder: lit on the left, falling into shadow on the right. */
  const round = (x: number, y: number, w: number, h: number) => {
    for (let i = 0; i < w; i++) { const t = i / (w - 1), a = t < 0.3 ? (0.3 - t) * 0.45 : t > 0.5 ? (t - 0.5) * 1.1 : 0; sc.globalAlpha = a; P(sc, x + i, y, 1, h, t < 0.3 ? '#b0a8d0' : '#08070c') }
    sc.globalAlpha = 1
  }
  const crenels = (x: number, y: number, w: number) => {
    P(sc, x - 2, y, w + 4, 3, '#5c5572'); P(sc, x - 2, y, w + 4, 1, '#7a7294')
    for (let i = 0; i < w + 2; i += 3) P(sc, x - 1 + i, y + 3, 2, 2, '#4a4458') // corbels
    for (let i = 0; i < w + 2; i += 3) P(sc, x - 1 + i + 2, y + 3, 1, 2, '#15121c')
    for (let i = -2; i < w - 1; i += 7) { P(sc, x + i, y - 5, 5, 5, '#4a4458'); P(sc, x + i, y - 5, 5, 1, '#6e6684'); P(sc, x + i, y - 5, 1, 5, '#6e6684') }
  }
  /** A cone roof in slate courses with a gold finial. */
  const cone = (x: number, y: number, w: number, h: number, red: boolean) => {
    const [d, m, l] = red ? ['#4a1c28', '#6b2a3a', '#934052'] : ['#1f1929', '#2f263c', '#4a3d5c']
    for (let i = 0; i < h; i++) {
      const hw = Math.round((w / 2 + 1) * (1 - i / h)), mid = x + w / 2
      P(sc, mid - hw, y - i, hw * 2, 1, i % 3 === 0 ? d : m)
      if (i % 3 === 0) for (let k = mid - hw + (i % 6 ? 1 : 3); k < mid + hw; k += 4) P(sc, k, y - i, 1, 1, '#0c0a10')
      P(sc, mid - hw, y - i, Math.max(1, Math.round(hw / 3)), 1, l)
    }
    P(sc, x - 1, y, w + 2, 2, red ? '#2a0f16' : '#120e18')
    P(sc, x + w / 2 - 0.5, y - h - 5, 1, 5, '#f2c14e'); P(sc, x + w / 2 - 1.5, y - h - 3, 3, 1, '#c98a2a'); P(sc, x + w / 2 - 1, y - h - 6, 2, 2, '#ffd977')
  }
  /** A window's recess, sill and stone hood; the glass is lit each frame. */
  const win = (w: Win) => {
    wins.push(w)
    const lan = w.k === 'lancet', r = Math.ceil(w.w / 2)
    P(sc, w.x - 1, w.y - 1, w.w + 2, w.h + 2, '#100c14')
    if (w.k === 'arch' || lan) { for (let i = 0; i < r; i++) P(sc, w.x + i * (lan ? 1 : 0.6), w.y - 2 - i * (lan ? 1 : 0.4), w.w - i * (lan ? 2 : 1.2), 1, '#100c14'); P(sc, w.x - 2, w.y - 3 - (lan ? r : 2), w.w + 4, 1, '#7a7294') }
    if (w.k !== 'slit') { P(sc, w.x - 2, w.y + w.h + 1, w.w + 4, 2, '#6e6684'); P(sc, w.x - 2, w.y + w.h + 2, w.w + 4, 1, '#2a2533') }
  }

  const build = () => {
    const a = innerWidth / Math.max(1, innerHeight), wide = a >= 1
    if (wide) { H = 320; W = Math.round(H * a) } else { W = 272; H = Math.round(W / a) }
    cv.width = st.width = fg.width = W; cv.height = st.height = fg.height = H; hi.width = W * K; hi.height = H * K; lo.width = W; lo.height = H
    G = Math.round(H * (wide ? 0.67 : 0.66)); WL = G + 2
    cx = wide ? Math.round(W * 0.64) : Math.round(W / 2)
    hb = wide ? 160 : 140; hf = hb + (H - G) * (wide ? 0.5 : 0.4)
    wins = []; lamps = []; braziers = []
    // sky: dithered bands from near-black to a wine glow on the horizon
    const img = sc.createImageData(W, H), d = img.data, stops = ['#05040a', '#0a0816', '#130c22', '#22112b', '#3a1932'].map(hex)
    const top = wide ? 0 : H * 0.2
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = Math.min(0.999, Math.max(0, (y - top) / (WL - top))) * (stops.length - 1), i = Math.floor(t)
      const col = (t - i) > BAYER[(y % 4) * 4 + (x % 4)] ? stops[Math.min(i + 1, stops.length - 1)] : stops[i]
      const o = (y * W + x) * 4; d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255
    }
    sc.putImageData(img, 0, 0)
    // the moon, haloed, with its seas
    const mx = moonX(), my = moonY()
    for (let r = 36; r > 18; r -= 3) { sc.globalAlpha = 0.045; sc.beginPath(); sc.arc(mx, my, r, 0, 7); sc.fillStyle = '#e9e2ff'; sc.fill() }
    sc.globalAlpha = 1
    for (let y = -16; y <= 16; y++) { const hw = Math.round(Math.sqrt(256 - y * y)); P(sc, mx - hw, my + y, hw * 2, 1, y < -8 ? '#f6f1dc' : y < 6 ? '#ebe4c8' : '#d9d1b2'); P(sc, mx + hw - 3, my + y, 3, 1, '#cfc7a6') }
    for (const [dx, dy, r] of [[-6, -3, 3], [4, 4, 4], [5, -8, 2], [-3, 8, 2], [-9, 5, 1]]) for (let y = -r; y <= r; y++) { const hw = Math.round(Math.sqrt(r * r - y * y)); P(sc, mx + dx - hw, my + dy + y, hw * 2, 1, '#c9c1a0') }
    // two mountain ranges, the far one rimmed with moonlight, then the far shore's pines
    const ridge = (seed: number, base: number, amp: number, col: string, rim: string) => {
      for (let x = 0; x < W; x++) {
        const h = base - amp * (0.55 * Math.sin(x / 37 + seed) + 0.3 * Math.sin(x / 13 + seed * 2) + 0.15 * Math.sin(x / 5 + seed * 3))
        P(sc, x, h, 1, WL - h, col)
        if (Math.sin(x / 37 + seed) > Math.sin((x + 1) / 37 + seed)) P(sc, x, h, 1, 1, rim)
      }
    }
    ridge(1.3, WL - 44, 20, '#231934', '#4c3d6a'); ridge(4.1, WL - 20, 12, '#150e20', '#2e2440')
    for (let x = 0; x < W; x += 3) { const h = 4 + Math.floor(rnd(x) * 7); for (let i = 0; i < h; i++) { const hw = Math.floor((h - i) / 3); P(sc, x + 1 - hw, WL - i - 1, hw * 2 + 1, 1, '#0b0812') } }
    P(sc, 0, WL - 2, W, 2, '#0b0812')
    // a hamlet on the far shore: roofs, a church spire, a few windows still lit
    const hx0 = wide ? Math.max(8, cx - 330) : 6
    for (let i = 0; i < 7; i++) {
      const x = hx0 + i * 13 + Math.floor(rnd(i + 300) * 4), w = 8 + Math.floor(rnd(i + 310) * 4), h = 4 + Math.floor(rnd(i + 320) * 4)
      P(sc, x, WL - 2 - h, w, h, '#100b18'); for (let j = 0; j < 4; j++) P(sc, x - 1 + j, WL - 3 - h - j, w + 2 - j * 2, 1, j ? '#0d0914' : '#22183a')
      if (rnd(i + 330) > 0.35) P(sc, x + 2 + Math.floor(rnd(i + 340) * (w - 4)), WL - 1 - h + 1, 1, 2, rnd(i + 350) > 0.5 ? '#e0a040' : '#c07028')
      if (i === 3) { P(sc, x + w / 2 - 2, WL - 2 - h - 10, 4, 10, '#100b18'); for (let j = 0; j < 9; j++) P(sc, x + w / 2 - 2 + j * 0.25, WL - 12 - h - j, Math.max(1, 4 - j * 0.5), 1, '#0d0914'); P(sc, x + w / 2 - 1, WL - 24 - h, 1, 3, '#c9a035'); P(sc, x + w / 2 - 1, WL - 7 - h, 1, 2, '#e0a040') }
    }

    // bastions running down into the water either side
    wall(cx - 150, G - 22, 34, 25, 41, 1); crenels(cx - 150, G - 22, 34)
    wall(cx + 128, G - 20, 26, 23, 42, 1); crenels(cx + 128, G - 20, 26)
    // left: the rookery, a round tower with a slate cone
    const LX = cx - 118, LW = 34
    wall(LX, G - 126, LW, 126, 7); round(LX, G - 126, LW, 126)
    P(sc, LX - 2, G - 128, LW + 4, 3, '#5c5572'); for (let i = 0; i < LW + 2; i += 3) P(sc, LX - 1 + i, G - 125, 2, 2, '#15121c')
    cone(LX - 4, G - 128, LW + 8, 40, false)
    win({ x: LX + 14, y: G - 108, w: 5, h: 10, k: 'slit' }); win({ x: LX + 13, y: G - 78, w: 8, h: 14, k: 'lancet' }); win({ x: LX + 13, y: G - 40, w: 8, h: 14, k: 'lancet' })
    // curtain wall from the rookery to the keep
    const KX = cx - 66, KW = 132
    wall(LX + LW, G - 46, KX - LX - LW, 46, 21, 1); crenels(LX + LW, G - 46, KX - LX - LW)
    win({ x: LX + LW + 6, y: G - 32, w: 3, h: 8, k: 'slit' })
    // the keep: two floors, a parapet walk, a steep slate roof with dormers and chimneys
    const RT = G - 108
    for (const chx of [KX + 16, KX + KW - 24]) { wall(chx, RT - 6, 8, 36, chx); P(sc, chx - 1, RT - 7, 10, 2, '#5c5572') }
    for (let i = 0; i < 40; i++) {
      const inset = Math.round(i * 0.62), y = G - 68 - i, x0 = KX + 2 + inset, w0 = KW - 4 - inset * 2
      P(sc, x0, y, w0, 1, i % 3 === 0 ? '#1c1625' : '#2a2235')
      if (i % 3 === 0) for (let k = x0 + (i % 6 ? 2 : 5); k < x0 + w0; k += 6) P(sc, k, y, 1, 1, '#0c0a10')
      P(sc, x0, y, 3, 1, '#4a3d5c')
    }
    P(sc, KX + 26, RT + 1, KW - 52, 1, '#c9a35a'); for (let x = KX + 28; x < KX + KW - 26; x += 8) P(sc, x, RT - 1, 1, 2, '#e0a83a') // a gilded ridge with cresting
    for (let i = 0; i < 4; i++) {
      const x = KX + 18 + i * 28, y = G - 92
      wall(x, y, 13, 16, 90 + i, 1); for (let j = 0; j < 7; j++) P(sc, x - 2 + j, y - 1 - j, 17 - j * 2, 1, j === 0 ? '#4a3d5c' : '#241d2f')
      win({ x: x + 4, y: y + 5, w: 5, h: 8, k: 'dormer' })
    }
    wall(KX, G - 66, KW, 66, 3)
    crenels(KX, G - 66, KW)
    P(sc, KX, G - 61, KW, 1, '#c9a35a'); P(sc, KX, G - 35, KW, 1, '#8a6a32') // gold string-courses: the house is rich
    P(sc, KX, G - 33, KW, 2, '#5c5572'); P(sc, KX, G - 33, KW, 1, '#7a7294') // string course
    for (const bx of [KX - 3, KX + KW - 1]) { P(sc, bx, G - 66, 4, 66, '#3e384c'); P(sc, bx, G - 66, 1, 66, '#6e6684') }
    for (const [gx, dir] of [[KX - 4, -1], [KX + KW + 3, 1]] as const) { // gargoyles crouched at the keep's corners
      P(sc, gx + (dir < 0 ? -5 : 0), G - 63, 6, 3, '#4a4458'); P(sc, gx + (dir < 0 ? -8 : 5), G - 65, 4, 4, '#5c5572'); P(sc, gx + (dir < 0 ? -8 : 7), G - 64, 1, 1, '#c0303a')
      P(sc, gx + (dir < 0 ? -6 : 3), G - 66, 2, 2, '#6e6684'); P(sc, gx + (dir < 0 ? -9 : 8), G - 61, 2, 1, '#2a2533')
    }
    for (let i = 0; i < 6; i++) { const x = KX + 10 + i * 21; if (i !== 2 && i !== 3) win({ x, y: G - 26, w: 8, h: 15, k: 'arch' }); win({ x: x + (i === 2 ? -3 : i === 3 ? 3 : 0), y: G - 58, w: 7, h: 18, k: 'lancet' }) }
    // banners hanging from the parapet
    for (const bx of [KX + 32, KX + KW - 40]) { P(sc, bx - 1, G - 63, 10, 1, '#c98a2a'); for (let y = 0; y < 22; y++) P(sc, bx, G - 62 + y, 8 - (y > 18 ? (y - 18) * 2 : 0), 1, y % 5 === 0 ? '#7a1a26' : '#8e2232'); P(sc, bx + 3, G - 55, 2, 4, '#f2c14e'); P(sc, bx + 2, G - 54, 4, 1, '#f2c14e') }
    // the balcony over the door
    P(sc, cx - 18, G - 34, 36, 3, '#5c5572'); P(sc, cx - 18, G - 34, 36, 1, '#8a82a4')
    for (let i = 0; i < 36; i += 3) P(sc, cx - 18 + i, G - 40, 1, 6, '#5c5572')
    P(sc, cx - 19, G - 41, 38, 1, '#7a7294')
    // the great door in a deep arch
    P(sc, cx - 16, G - 32, 32, 32, '#2e2838')
    for (let y = 0; y < 30; y++) { const hw = y < 8 ? Math.round(Math.sqrt(64 - (8 - y) ** 2)) + 6 : 14; P(sc, cx - hw, G - 30 + y, hw * 2, 1, '#120e18') }
    for (let i = 0; i < 9; i++) { const an = Math.PI + (i / 8) * Math.PI, vx = cx + Math.cos(an) * 15, vy = G - 22 + Math.sin(an) * 9; P(sc, vx - 1, vy - 1, 3, 3, i % 2 ? '#6e6684' : '#5c5572') } // voussoirs
    // the royal portal: a gilded inner moulding, fluted pilasters with gold capitals, a crowned crest, banners of the house
    for (let i = 0; i <= 24; i++) { const an = Math.PI + (i / 24) * Math.PI; P(sc, cx + Math.cos(an) * 13.5 - 0.5, G - 22 + Math.sin(an) * 8, 1, 1, i % 6 ? '#e0a83a' : '#ffe08a') }
    for (const px of [cx - 21, cx + 18]) { P(sc, px, G - 30, 3, 30, '#6e6684'); P(sc, px + 1, G - 30, 1, 30, '#4a4458'); P(sc, px - 1, G - 32, 5, 2, '#e0a83a'); P(sc, px - 1, G - 32, 5, 1, '#ffe08a'); P(sc, px - 1, G - 2, 5, 2, '#c98a2a') }
    P(sc, cx - 2, G - 34, 5, 4, '#e0a83a'); P(sc, cx - 2, G - 34, 5, 1, '#ffe08a'); P(sc, cx, G - 33, 1, 2, '#a3192e') // keystone, a ruby set in gold
    P(sc, cx - 4, G - 44, 9, 10, '#e0a83a'); P(sc, cx - 3, G - 43, 7, 8, '#8e1426'); P(sc, cx - 2, G - 36, 5, 1, '#8e1426'); P(sc, cx - 1, G - 35, 3, 1, '#8e1426') // the crest: a crimson shield in gold
    P(sc, cx - 1, G - 41, 3, 3, '#f2c14e'); P(sc, cx, G - 40, 1, 2, '#3a0a12') // its keyhole
    P(sc, cx - 3, G - 47, 7, 2, '#f2c14e'); for (const k of [-3, 0, 3]) P(sc, cx + k, G - 49, 1, 2, '#ffe08a') // the crown over it
    for (const bx of [cx - 31, cx + 26]) { P(sc, bx - 1, G - 31, 7, 1, '#e0a83a'); for (let y = 0; y < 24; y++) P(sc, bx, G - 30 + y, 5 - (y > 20 ? (y - 20) : 0), 1, y % 6 === 0 ? '#6a0e1c' : '#9a1a2e'); P(sc, bx + 1, G - 24, 3, 2, '#f2c14e'); P(sc, bx + 2, G - 26, 1, 1, '#ffe08a'); P(sc, bx, G - 8, 1, 2, '#e0a83a'); P(sc, bx + 4, G - 8, 1, 2, '#e0a83a') }
    for (const lx of [cx - 23, cx + 20]) { P(sc, lx, G - 22, 3, 1, '#e0a83a'); P(sc, lx, G - 17, 3, 1, '#e0a83a'); P(sc, lx + 1, G - 24, 1, 2, '#c98a2a') } // gold lanterns round the torches
    // right: the bell-and-clock tower with the Turret on top
    const TX = cx + 72, TW = 30
    wall(TX - 6, G - 40, 8, 40, 31, 1)
    wall(TX, G - 142, TW, 142, 11)
    crenels(TX, G - 142, TW)
    wall(TX + 5, G - 162, TW - 10, 20, 12, 1); round(TX + 5, G - 162, TW - 10, 20); cone(TX + 2, G - 162, TW - 4, 28, true)
    // the belfry: a round arch between columns, the headstock beam, lamplight inside, a balustraded sill
    const bx = TX + 5, by = G - 136, bw = 20, bh = 24
    P(sc, bx - 3, by - 4, bw + 6, bh + 5, '#4a4458'); P(sc, bx - 3, by - 4, 1, bh + 5, '#7a7294'); P(sc, bx + bw + 2, by - 4, 1, bh + 5, '#1b1724')
    for (let i = 0; i < 6; i++) { const hw = Math.round(Math.sqrt(36 - (6 - i) ** 2) * bw / 12); P(sc, bx + bw / 2 - hw - 1, by + i - 1, hw * 2 + 2, 1, '#6e6684'); P(sc, bx + bw / 2 - hw, by + i, hw * 2, 1, '#0d0a10') }
    P(sc, bx, by + 6, bw, bh - 6, '#0d0a10')
    for (let y = 0; y < bh - 6; y++) { sc.globalAlpha = 0.22 * (y / bh); P(sc, bx + 3, by + 6 + y, bw - 6, 1, '#5a3418') } sc.globalAlpha = 1
    for (const x of [bx - 1, bx + bw - 2]) { P(sc, x, by + 6, 3, bh - 6, '#6e6684'); P(sc, x, by + 6, 1, bh - 6, '#9a92b4'); P(sc, x - 1, by + 5, 5, 2, '#8a82a4'); P(sc, x - 1, by + bh - 2, 5, 2, '#5c5572') }
    P(sc, bx + 2, by + 6, bw - 4, 2, '#3a2416'); P(sc, bx + 2, by + 6, bw - 4, 1, '#6a4a2a')
    P(sc, bx - 5, by + bh, bw + 10, 3, '#6e6684'); P(sc, bx - 5, by + bh, bw + 10, 1, '#a8a0c4'); for (let i = 0; i < bw + 8; i += 3) P(sc, bx - 4 + i, by + bh + 3, 2, 2, '#15121c')
    // the clock: a moulded stone plate under a pediment, gilt spandrels, a gold bezel lit from the upper left,
    // a blue enamel chapter ring with gold hour marks, an ivory dial
    const ccx = TX + 15, ccy = G - 90
    P(sc, ccx - 14, ccy - 14, 29, 29, '#2a2533'); P(sc, ccx - 13, ccy - 13, 27, 27, '#4a4458')
    P(sc, ccx - 13, ccy - 13, 27, 1, '#8a82a4'); P(sc, ccx - 13, ccy - 13, 1, 27, '#6e6684'); P(sc, ccx + 13, ccy - 13, 1, 27, '#2f2a3a'); P(sc, ccx - 13, ccy + 13, 27, 1, '#2f2a3a')
    for (let i = 0; i < 7; i++) { P(sc, ccx - 14 + i * 2, ccy - 15 - i, 29 - i * 4, 1, '#4a4458'); P(sc, ccx - 14 + i * 2, ccy - 15 - i, 2, 1, '#8a82a4') }
    P(sc, ccx - 1, ccy - 23, 3, 2, '#c98a2a'); P(sc, ccx, ccy - 24, 1, 1, '#ffd977')
    for (const [dx, dy] of [[-12, -12], [11, -12], [-12, 11], [11, 11]]) { P(sc, ccx + dx, ccy + dy, 2, 2, '#8a5a14'); P(sc, ccx + dx, ccy + dy, 1, 1, '#ffd977') }
    for (let y = -12; y <= 12; y++) for (let x = -12; x <= 12; x++) {
      const r = Math.hypot(x, y), lit = (-x - y) / Math.max(1, r) // +1 upper left, -1 lower right
      if (r > 12.2) continue
      P(sc, ccx + x, ccy + y, 1, 1, r > 11.3 ? '#1a1208'
        : r > 9.6 ? (lit > 0.5 ? '#ffe08a' : lit > -0.2 ? '#d9a038' : lit > -0.7 ? '#a8701e' : '#7a4e12')
        : r > 9 ? '#5a3a0e'
        : r > 6.6 ? (lit > 0.3 ? '#2c3468' : '#1c2246')
        : r > 6 ? '#b8862e'
        : lit > 0.4 && r > 3 ? '#fbf4e0' : r < 1.5 ? '#efe4c6' : '#e8dcbc')
    }
    for (let i = 0; i < 12; i++) { const an = i / 12 * Math.PI * 2, q = i % 3 === 0, sx = Math.sin(an), cy2 = -Math.cos(an)
      P(sc, ccx + Math.round(sx * 7.8), ccy + Math.round(cy2 * 7.8), 1, 1, q ? '#ffe9a0' : '#c9a035'); if (q) P(sc, ccx + Math.round(sx * 8.8), ccy + Math.round(cy2 * 8.8), 1, 1, '#ffe9a0') }
    // quoins up the tower's corners and two string courses
    for (let y = G - 142, k = 0; y < G - 8; y += 5, k++) { P(sc, TX, y, k % 2 ? 4 : 7, 4, '#544e64'); P(sc, TX, y, k % 2 ? 4 : 7, 1, '#7a7294'); P(sc, TX + TW - (k % 2 ? 4 : 7), y, k % 2 ? 4 : 7, 4, '#2f2a3a') }
    for (const y of [G - 74, G - 40]) { P(sc, TX - 1, y, TW + 2, 2, '#5c5572'); P(sc, TX - 1, y, TW + 2, 1, '#8a82a4') }
    win({ x: TX + 11, y: G - 66, w: 8, h: 16, k: 'lancet' }); win({ x: TX + 11, y: G - 30, w: 8, h: 15, k: 'arch' })
    // far right: the observatory and its dome
    const OX = cx + 106
    wall(TX + TW, G - 34, OX - TX - TW, 34, 13, 1); crenels(TX + TW, G - 34, OX - TX - TW)
    wall(OX, G - 76, 24, 76, 14); round(OX, G - 76, 24, 76)
    for (let y = 0; y < 13; y++) { const hw = Math.round(Math.sqrt(169 - y * y)); P(sc, OX + 12 - hw, G - 76 - y, hw * 2, 1, y > 9 ? '#8a7aa8' : y > 4 ? '#6a5c8a' : '#54486e'); P(sc, OX + 12 - hw, G - 76 - y, 2, 1, '#b0a2d0') }
    for (let y = 0; y < 12; y++) P(sc, OX + 11, G - 77 - y, 2, 1, '#0d0a10')
    P(sc, OX + 13, G - 92, 6, 2, '#8a7a5a'); P(sc, OX + 18, G - 93, 2, 2, '#c9b98a') // the telescope
    win({ x: OX + 8, y: G - 60, w: 8, h: 14, k: 'lancet' }); win({ x: OX + 8, y: G - 30, w: 8, h: 14, k: 'arch' })
    // ivy up the keep's left side and the rookery
    for (let i = 0; i < 140; i++) P(sc, KX - 4 + Math.floor(rnd(i) * 26), G - Math.floor(rnd(i + 40) ** 1.5 * 62), 2, 1, rnd(i + 9) > 0.5 ? '#1f3a22' : '#2c4a2a')
    for (let i = 0; i < 60; i++) P(sc, LX + Math.floor(rnd(i + 600) * 14), G - Math.floor(rnd(i + 640) ** 1.4 * 50), 2, 1, rnd(i + 9) > 0.5 ? '#1f3a22' : '#2c4a2a')

    // the terrace: flagstones in perspective, lit warm around the table and the door, cool at the edges
    fc.clearRect(0, 0, W, H)
    const timg = fc.createImageData(W, H), td = timg.data
    const stone = ['#3b3648', '#363143', '#413b4f', '#332e3f'].map(hex), warm = hex('#8a6440'), cold = hex('#1c1926'), mortar = hex('#1a1622')
    table = { x: cx, y: G + (H - G) * (wide ? 0.5 : 0.42), rx: wide ? 108 : 124, ry: wide ? 36 : 46 }
    const rowOf = (y: number) => Math.floor(Math.max(0, (y - G) / (H - G)) ** 0.85 * 11)
    for (let y = G; y < H; y++) {
      const t = (y - G) / (H - G), half = hb + (hf - hb) * t, xl = Math.round(cx - half), xr = Math.round(cx + half), row = rowOf(y), rowUp = rowOf(y - 1)
      for (let x = Math.max(0, xl); x < Math.min(W, xr); x++) {
        const u = (x - cx) / half, off = row % 2 ? 0.5 : 0, col = Math.floor((u + 1) * 8 + off), colR = Math.floor(((x + 1 - cx) / half + 1) * 8 + off)
        let px = stone[Math.floor(rnd(row * 31 + col * 7) * 4)]
        if (row !== rowUp || col !== colR) px = mortar
        else if (rnd(x * 13 + y * 7) > 0.93) px = px.map(v => v + 10)
        const dt = Math.hypot((x - table.x) / (table.rx * 1.7), (y - table.y) / (table.ry * 2.1)), dd = Math.hypot((x - cx) / 40, (y - G) / 22)
        const lit = Math.max(0, 1 - dt) * 0.85 + Math.max(0, 1 - dd) * 0.5, edge = Math.min(1, Math.abs(u) ** 6 * 0.9 + (y - G < 4 ? 0.5 : 0))
        const b = BAYER[(y % 4) * 4 + (x % 4)]
        let o = px
        if (lit * 0.75 > b) o = px.map((v, i) => Math.round(v + (warm[i] - v) * Math.min(0.55, lit * 0.5)))
        if (edge > b + 0.1) o = o.map((v, i) => Math.round(v + (cold[i] - v) * 0.6))
        const k = (y * W + x) * 4; td[k] = o[0]; td[k + 1] = o[1]; td[k + 2] = o[2]; td[k + 3] = 255
      }
    }
    fc.putImageData(timg, 0, 0)
    // steps up to the door, the low parapets with lantern posts, the braziers
    for (let i = 0; i < 3; i++) { P(fc, cx - 20 - i * 3, G + i * 2, 40 + i * 6, 2, i % 2 ? '#4a4458' : '#5c5572'); P(fc, cx - 20 - i * 3, G + i * 2, 40 + i * 6, 1, '#c9a35a') }
    // a crimson carpet with gold borders, from the door down to the round table
    for (let y = G; y < table.y; y++) { const t = (y - G) / Math.max(1, table.y - G), hw = Math.round(6 + t * 7); P(fc, cx - hw, y, hw * 2, 1, y % 4 ? '#8e1426' : '#7a1020'); P(fc, cx - hw, y, 1, 1, '#e0a83a'); P(fc, cx + hw - 1, y, 1, 1, '#e0a83a'); if ((y - G) % 9 === 4) P(fc, cx - 1, y, 2, 1, '#c98a2a') }
    for (const side of [-1, 1]) {
      for (let y = G; y < H; y++) {
        const t = (y - G) / (H - G), half = hb + (hf - hb) * t, x = Math.round(cx + side * half) - (side > 0 ? 4 : 0), ph = 5 + Math.round(t * 4)
        P(fc, x, y - ph, 4, ph, '#3e384c'); P(fc, x + (side < 0 ? 3 : 0), y - ph, 1, ph, side < 0 ? '#6e6684' : '#26212f'); P(fc, x, y - ph, 4, 1, '#7a7294')
      }
      for (const t of [0.12, 0.45, 0.85]) {
        const y = Math.round(G + (H - G) * t), half = hb + (hf - hb) * t, x = Math.round(cx + side * half) - (side > 0 ? 4 : 0), ph = 5 + Math.round(t * 4), pw = 6 + Math.round(t * 3), postH = 10 + t * 8
        P(fc, x - 1, y - ph - postH, pw, postH, '#4a4458'); P(fc, x - 1, y - ph - postH, pw, 1, '#7a7294'); P(fc, x - 1, y - ph - postH, 1, postH, '#6e6684')
        lamps.push([x + pw / 2 - 1, y - ph - postH - 2])
      }
    }
    for (const bx of [cx - 62, cx + 62]) {
      const by = G + 16
      P(fc, bx - 1, by - 6, 3, 8, '#2a2430'); P(fc, bx - 5, by - 9, 11, 3, '#4a3a2a'); P(fc, bx - 6, by - 10, 13, 1, '#6a5238'); P(fc, bx - 4, by + 2, 9, 1, '#1a1622')
      braziers.push([bx, by - 10])
    }
    // clipped bay trees in stone urns either side of the steps
    for (const ux of [cx - 30, cx + 30]) {
      const uy = G + 9
      P(fc, ux - 4, uy - 5, 9, 5, '#5c5572'); P(fc, ux - 5, uy - 6, 11, 2, '#7a7294'); P(fc, ux - 4, uy - 5, 2, 5, '#8a82a4'); P(fc, ux + 3, uy - 5, 2, 5, '#3a3446'); P(fc, ux - 2, uy, 5, 2, '#3a3446')
      for (const [cy2, r] of [[uy - 11, 5], [uy - 20, 4], [uy - 27, 3]]) for (let y = -r; y <= r; y++) { const hw = Math.round(Math.sqrt(r * r - y * y)); P(fc, ux - hw, cy2 + y, hw * 2 + 1, 1, y < -r / 3 ? '#3a5a30' : y < r / 2 ? '#2a4626' : '#1a2e1a'); P(fc, ux - hw, cy2 + y, 1, 1, '#4a6a3a') }
      P(fc, ux, uy - 7, 1, 2, '#4a3424'); P(fc, ux, uy - 16, 1, 1, '#4a3424'); P(fc, ux, uy - 24, 1, 1, '#4a3424')
    }
    // the table's shadow pooled on the flags
    fc.globalAlpha = 0.35; fc.fillStyle = '#05040a'; fc.beginPath(); fc.ellipse(table.x, table.y + table.ry * 0.25, table.rx * 0.78, table.ry * 0.9, 0, 0, 7); fc.fill(); fc.globalAlpha = 1

    const pt = (x: number, y: number) => ({ x: x / W * 100, y: y / H * 100 })
    anchors({ table: { ...pt(table.x, table.y), w: table.rx * 2 / W * 100 }, door: pt(cx, G - 16),
      spots: { door: pt(cx, G - 20), keep: pt(cx - 20, G - 60), bell: pt(TX + 15, G - 105), turret: pt(TX + 15, G - 150), terrace: pt(cx, table.y), moon: pt(mx, my + 10) } })
  }

  const stars = Array.from({ length: 140 }, (_, i) => [rnd(i), rnd(i + 500) * 0.6, rnd(i + 900)])
  const rooks = Array.from({ length: 5 }, (_, i) => [rnd(i + 70) * 6, 10 + rnd(i + 80) * 14])
  const fog = Array.from({ length: 8 }, (_, i) => [rnd(i + 200), rnd(i + 300), 40 + rnd(i + 400) * 80])
  const flame = (g: CanvasRenderingContext2D, x: number, y: number, s: number, big: number) => {
    const fh = 2 + big + Math.floor((Math.sin(s * 13 + x) + 1) * (1 + big * 0.5))
    g.globalAlpha = 0.14; P(g, x - 6 - big * 3, y - 8 - big * 3, 13 + big * 6, 13 + big * 6, '#ffae4a'); g.globalAlpha = 1
    P(g, x - 1 - Math.floor(big / 2), y - fh, 3 + big, fh, '#ff7a1a'); P(g, x - Math.floor(big / 3), y - fh + 1, 1 + Math.ceil(big / 2), fh - 2, '#ffc94a'); P(g, x, y - fh - 1, 1, 1, '#fff0a8')
  }
  let shoot = 0
  /** The clock face and the bell, at three times the picture's resolution. */
  const fine = (s: number) => {
    lo.style.translate = cv.style.translate; lo.className = cv.className
    hc.clearRect(0, 0, hi.width, hi.height)
    const TX = cx + 72, CX = (TX + 15) * K + K / 2, CY = (G - 90) * K + K / 2, RR = 11.6 * K
    const Q = (x: number, y: number, w: number, h: number, col: string) => { hc.fillStyle = col; hc.fillRect(Math.round(x), Math.round(y), w, h) }
    // the dial, pixel by fine pixel: a dark lip, a gilt bezel turned toward the moon, blue enamel, a gold line, ivory
    const BEZ = ['#5a3a0c', '#8a5a14', '#b8862e', '#e0aa40', '#f6d77a', '#fff2c0']
    for (let y = -RR - 1; y <= RR + 1; y++) for (let x = -RR - 1; x <= RR + 1; x++) {
      const r = Math.hypot(x + 0.5, y + 0.5); if (r > RR + 0.5) continue
      const lit = (-(x + 0.5) - (y + 0.5)) / Math.max(1, r) / Math.SQRT2 // 1 toward the upper left
      const col = r > RR - 0.6 ? '#140c06'
        : r > RR - 4 ? BEZ[Math.max(0, Math.min(5, Math.round(2.5 + lit * 2.6 + (r > RR - 2.2 ? 0.6 : -0.4))))]
        : r > RR - 5 ? '#3a2406'
        : r > RR - 11 ? (lit > 0.35 ? '#4a4258' : lit > -0.3 ? '#38324a' : '#28233a')
        : r > RR - 12.2 ? '#d9a840'
        : r > RR - 13 ? '#a8822e'
        : lit > 0.45 ? '#fbf5e4' : lit > -0.2 ? '#f1e7cc' : '#e2d4b0'
      Q(CX + x, CY + y, 1, 1, col)
    }
    // hour marks on the enamel (long bars at the quarters), minute ticks round the ivory
    for (let i = 0; i < 60; i++) { const a = i / 60 * Math.PI * 2, sx = Math.sin(a), sy = -Math.cos(a), r0 = RR - 13.8; Q(CX + sx * r0 - 0.5, CY + sy * r0 - 0.5, 1, 1, i % 5 ? '#b8a880' : '#6a5a3a') }
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2, sx = Math.sin(a), sy = -Math.cos(a), q = i % 3 === 0
      for (let r = RR - 10; r <= RR - 6; r += 0.5) { if (!q && (r < RR - 9 || r > RR - 7)) continue; Q(CX + sx * r - 1, CY + sy * r - 1, 2, 2, q ? '#ffe39a' : '#d9b050') }
      if (q) Q(CX + sx * (RR - 8) - 0.5, CY + sy * (RR - 8) - 0.5, 1, 1, '#fff6d6')
    }
    // the hands: a spade-tipped hour hand and a long minute hand in blued steel, each with a tail, a gilt boss
    const now = new Date()
    const hand = (a: number, len: number, w: number, spade: boolean) => {
      const sx = Math.sin(a), sy = -Math.cos(a), nx = -sy, ny = sx
      for (let t = -len * 0.22; t <= len; t += 0.5) {
        const k = t < 0 ? w : spade && t > len * 0.55 && t < len * 0.8 ? w + 2.2 * Math.sin((t - len * 0.55) / (len * 0.25) * Math.PI) : Math.max(1, w * (1 - t / len * 0.6))
        for (let u = -k / 2; u <= k / 2; u += 0.5) Q(CX + sx * t + nx * u - 0.5, CY + sy * t + ny * u - 0.5, 1, 1, u < 0 ? '#3a2818' : '#1a120a')
      }
    }
    hand((now.getHours() % 12 + now.getMinutes() / 60) / 12 * Math.PI * 2, RR - 15, 2.4, true)
    hand((now.getMinutes() + now.getSeconds() / 60) / 60 * Math.PI * 2, RR - 10, 1.6, false)
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) if (x * x + y * y <= 5) Q(CX + x, CY + y, 1, 1, x + y < 0 ? '#ffe39a' : '#b8862e')
    // a glint on the glass
    hc.globalAlpha = 0.5; for (let a = -2.4; a < -1.5; a += 0.06) Q(CX + Math.cos(a) * (RR - 15), CY + Math.sin(a) * (RR - 15), 1, 1, '#ffffff'); hc.globalAlpha = 1

    // the bell: one cast piece swinging on its headstock, the clapper lagging behind
    const PX = (TX + 15) * K, PY = (G - 129) * K, sw = Math.sin(s * 2.2) * 0.16
    hc.save(); hc.translate(PX, PY); hc.rotate(sw)
    const prof = (y: number) => y < 4 ? 4 : y < 11 ? 4 + 7 * Math.sin((y - 4) / 7 * Math.PI / 2) : y < 27 ? 11 + (y - 11) * 0.16 : y < 36 ? 13.6 + ((y - 27) / 9) ** 1.8 * 7.5 : 21.5
    const grad = hc.createLinearGradient(-22, 0, 22, 0)
    for (const [o, col] of [[0, '#5a3a0c'], [0.14, '#b8862e'], [0.3, '#ffe9a0'], [0.42, '#e8b448'], [0.7, '#a8701e'], [1, '#4a2e08']] as const) grad.addColorStop(o, col)
    hc.beginPath(); hc.moveTo(-prof(0), 6)
    for (let y = 0; y <= 38; y++) hc.lineTo(-prof(y), 6 + y)
    for (let y = 38; y >= 0; y--) hc.lineTo(prof(y), 6 + y)
    hc.closePath(); hc.fillStyle = grad; hc.fill(); hc.strokeStyle = '#2a1804'; hc.lineWidth = 1; hc.stroke()
    hc.fillStyle = '#ffe9a0'; hc.fillRect(-prof(34) + 2, 6 + 34, prof(34) * 2 - 4, 1.5) // the sound bow catches the light
    hc.fillStyle = '#7a4e10'; hc.fillRect(-prof(14), 6 + 14, prof(14) * 2, 1); hc.fillRect(-prof(30), 6 + 30, prof(30) * 2, 1) // cast rings
    hc.globalAlpha = 0.55; hc.fillStyle = '#fff6d6'; hc.fillRect(-6, 10, 2, 24); hc.globalAlpha = 1 // a long highlight down the waist
    hc.fillStyle = '#6a4410'; hc.fillRect(-3, 0, 6, 6); hc.strokeStyle = '#c9a035'; hc.lineWidth = 1.5; hc.beginPath(); hc.arc(0, 1, 3.5, Math.PI, 0); hc.stroke() // the crown loop
    hc.rotate(Math.sin(s * 2.2 - 0.8) * 0.2 - sw * 0.6) // the clapper
    hc.fillStyle = '#2a1a08'; hc.fillRect(-1, 8, 2, 30); hc.beginPath(); hc.arc(0, 40, 3.5, 0, 7); hc.fill()
    hc.restore()
    // the headstock beam it hangs from, on two bearings
    Q(PX - 30, PY - 4, 60, 6, '#3a2416'); Q(PX - 30, PY - 4, 60, 2, '#6a4a2a'); Q(PX - 33, PY - 6, 6, 10, '#2a1a10'); Q(PX + 27, PY - 6, 6, 10, '#2a1a10'); Q(PX - 3, PY - 2, 6, 6, '#8a6a3a')
    // down to the castle's pixel size: average each 3x3 block, then hard edges (no soft halo round the shapes)
    lc.clearRect(0, 0, W, H); lc.imageSmoothingEnabled = true; lc.imageSmoothingQuality = 'high'; lc.drawImage(hi, 0, 0, W, H)
    const bx = Math.max(0, TX - 16), by = Math.max(0, G - 150), img = lc.getImageData(bx, by, 64, 80), d = img.data
    for (let i = 3; i < d.length; i += 4) if (d[i] < 120) d[i] = 0; else { const k = 255 / d[i]; d[i - 3] = Math.min(255, d[i - 3] * k); d[i - 2] = Math.min(255, d[i - 2] * k); d[i - 1] = Math.min(255, d[i - 1] * k); d[i] = 255 }
    lc.putImageData(img, bx, by)
  }
  const frame = (t: number) => {
    if (!cv.isConnected) { removeEventListener('resize', build); lo.remove(); return }
    const s = t / 1000, open = door()
    c.drawImage(st, 0, 0)
    for (const [x, y, p] of stars) { const tw = Math.sin(s * (1 + p * 2) + p * 60); if (tw > -0.4 && y * H < WL - 30) P(c, Math.floor(x * W), Math.floor(y * H), 1, 1, tw > 0.85 && p > 0.7 ? '#fff6d0' : p > 0.85 ? '#f2c14e' : '#9a90b0') }
    if (s > shoot) shoot = s + 7 + rnd(Math.floor(s)) * 8
    const sp = 1 - (shoot - s) / 1.2; if (sp >= 0 && sp <= 1) for (let i = 0; i < 12; i++) { c.globalAlpha = 1 - i / 12; P(c, W * 0.2 + sp * 100 - i * 2, H * 0.06 + sp * 30 - i * 0.6, 1, 1, '#fff6d0') }
    c.globalAlpha = 1
    // clouds drifting over the moon
    for (let k = 0; k < 4; k++) { const x = ((s * (2 + k) + k * 190) % (W + 140)) - 90, y = moonY() - 20 + k * 14; c.globalAlpha = 0.6; P(c, x, y, 70, 4, '#1b1430'); P(c, x + 12, y - 3, 38, 3, '#1b1430'); P(c, x + 6, y + 4, 52, 2, '#150f26'); P(c, x + 14, y - 3, 30, 1, '#3a2f55'); c.globalAlpha = 1 }
    // a raven crossing the moon now and then
    const rv = (s % 23) / 5; if (rv < 1) { const x = moonX() - 40 + rv * 80, y = moonY() - 4 + Math.sin(rv * 6) * 3, wg = Math.floor(s * 8) % 2; P(c, x, y, 4, 2, '#05030a'); P(c, x - 3, y - wg, 3, 1, '#05030a'); P(c, x + 4, y - wg, 3, 1, '#05030a') }
    // windows: warm, each with its own flicker; now and then one goes dark, or burns faintly red for a moment
    const redOne = Math.floor(s / 11) % Math.max(1, wins.length), redOn = (s % 11) > 8
    wins.forEach((w, i) => {
      const dark = Math.sin(s * 0.23 + i * 1.9) > 0.96, fl = Math.sin(s * (2 + (i % 5)) + i * 1.7) > 0.93 ? 0.75 : 1, lan = w.k === 'lancet'
      const glass = dark ? '#1e1512' : i === redOne && redOn ? '#d9604a' : w.k === 'dormer' ? '#e9a440' : '#f2b24a'
      c.globalAlpha = fl; P(c, w.x, w.y, w.w, w.h, glass)
      if (w.k === 'arch' || lan) for (let j = 0; j < Math.ceil(w.w / 2) - 1; j++) P(c, w.x + 1 + j * (lan ? 1 : 0.6), w.y - 1 - j * (lan ? 1 : 0.4), w.w - 2 - j * (lan ? 2 : 1.2), 1, glass)
      c.globalAlpha = 1
      if (!dark) P(c, w.x, w.y + w.h - 3, w.w, 3, '#ffd977')
      if (w.k !== 'slit') { P(c, w.x + Math.floor(w.w / 2), w.y, 1, w.h, '#3a2a1a'); P(c, w.x, w.y + Math.floor(w.h / 2), w.w, 1, '#3a2a1a') }
      if (!dark && w.k !== 'slit' && Math.sin(s * 0.35 + i * 2.3) > 0.82) { // a guest passes behind the glass
        const x = w.x + Math.floor(((s * 2.5 + i * 3) % (w.w + 6))) - 3, l = Math.max(w.x, x - 1), r = Math.min(w.x + w.w, x + 4)
        if (r > l) { P(c, l, w.y + w.h - 7, r - l, 7, '#2a1810'); const hl = Math.max(w.x, x), hr = Math.min(w.x + w.w, x + 3); if (hr > hl) P(c, hl, w.y + w.h - 10, hr - hl, 3, '#2a1810') }
      }
      if (!dark) { // light spilling onto the stone around the glass
        const gx = w.x + w.w / 2, gy = w.y + w.h / 2, r = Math.max(8, w.h * 0.95), gg = c.createRadialGradient(gx, gy, 1, gx, gy, r), col = i === redOne && redOn ? '255 90 74' : '255 184 74'
        gg.addColorStop(0, `rgb(${col} / ${0.2 * fl})`); gg.addColorStop(1, `rgb(${col} / 0)`); c.fillStyle = gg; c.fillRect(gx - r, gy - r, r * 2, r * 2)
      }
    })
    // the balcony: its door lit, and sometimes a figure crosses it
    P(c, cx - 4, G - 58, 8, 18, '#f2b24a'); P(c, cx, G - 58, 1, 18, '#3a2a1a')
    const bal = (s % 17) / 4; if (bal < 1) { const fx = cx - 16 + bal * 32; P(c, fx, G - 46, 3, 6, '#0c0810'); P(c, fx + 0.5, G - 49, 2, 3, '#0c0810') }
    // the great door: two leaves that swing open onto a warm hall
    const lw = Math.round(13 * (1 - open))
    P(c, cx - 13, G - 28, 26, 28, open > 0 ? '#ffcf7a' : '#2a1a0e')
    if (open > 0) { P(c, cx - 13, G - 28, 26, 4, '#ffe9b0'); P(c, cx - 3, G - 18, 6, 18, '#e0a050') }
    // the royal doors: crimson-lacquered oak, gilded straps and studs, gold ring knockers, light leaking at the seam
    const LEAF = '#6a1a1c', PLANK = '#4a1012', GOLD = '#e0a83a'
    P(c, cx - 13, G - 22, lw, 22, LEAF); P(c, cx + 13 - lw, G - 22, lw, 22, LEAF)
    for (let y = 0; y < 6; y++) { const hw = Math.min(13, Math.round(Math.sqrt(36 - (6 - y) ** 2)) + 7), l2 = Math.round(hw * (1 - open)); P(c, cx - hw, G - 28 + y, l2, 1, LEAF); P(c, cx + hw - l2, G - 28 + y, l2, 1, LEAF) }
    if (lw > 2) {
      for (let x = 3; x < lw; x += 3) { P(c, cx - 13 + x, G - 22, 1, 22, PLANK); P(c, cx + 12 - x, G - 22, 1, 22, PLANK) }
      for (const y of [G - 19, G - 12, G - 5]) { P(c, cx - 13, y, lw, 2, GOLD); P(c, cx + 13 - lw, y, lw, 2, GOLD); P(c, cx - 13, y, lw, 1, '#ffe08a'); P(c, cx + 13 - lw, y, lw, 1, '#ffe08a')
        for (let x = 2; x < lw - 1; x += 3) { P(c, cx - 13 + x, y + 3, 1, 1, '#c98a2a'); P(c, cx + 12 - x, y + 3, 1, 1, '#c98a2a') } }
      P(c, cx - 13 + lw - 1, G - 26, 1, 26, GOLD); P(c, cx + 13 - lw, G - 26, 1, 26, GOLD) // gilded meeting edges
      for (const kx of [cx - 5, cx + 2]) { P(c, kx, G - 10, 3, 3, '#ffd25e'); P(c, kx + 1, G - 9, 1, 1, PLANK); P(c, kx + 1, G - 11, 1, 1, '#c98a2a') } // ring knockers
      if (open === 0) { c.globalAlpha = 0.5 + 0.3 * Math.sin(s * 2); P(c, cx, G - 26, 1, 26, '#ffcf7a'); c.globalAlpha = 1 }
    }
    flame(c, cx - 21, G - 20, s, 0); flame(c, cx + 20, G - 20, s + 1, 0)
    // the Turret's altar window bleeding red, the bell swinging, the clock keeping real time
    const TX = cx + 72, red = 0.5 + 0.5 * Math.sin(s * 2.4)
    P(c, TX + 12, G - 158, 6, 10, '#100c14'); c.globalAlpha = 0.45 + red * 0.55; P(c, TX + 13, G - 157, 4, 9, '#ff3a52'); c.globalAlpha = red * 0.18; P(c, TX + 8, G - 162, 14, 18, '#ff3a52'); c.globalAlpha = 1
    // the bell and the clock's hands are drawn on the fine layer (fine())
    // the Turret's banner, smoke from the chimneys, rooks wheeling over the rookery
    const wave = Math.floor(s * 4) % 3; P(c, TX + 15, G - 202, 1, 14, '#8a7a5a'); for (let i = 0; i < 11; i++) P(c, TX + 16 + i, G - 201 + Math.round(Math.sin(i / 2 + wave)), 1, 5 - Math.floor(i / 4), i % 2 ? '#8a1e2a' : '#a02a38')
    for (const chx of [cx - 46, cx + 46]) for (let k = 0; k < 6; k++) { const ph = (s * 0.6 + k / 6 + chx) % 1; c.globalAlpha = 0.25 * (1 - ph); P(c, chx + Math.sin(ph * 5 + chx) * 3 + ph * 8, G - 116 - ph * 26, 3 + ph * 4, 2, '#8a82a4'); c.globalAlpha = 1 }
    for (const [ph, r] of rooks) { const an = s * 0.7 + ph, x = cx - 101 + Math.cos(an) * r * 1.6, y = G - 186 + Math.sin(an) * r * 0.6, wg = Math.floor(s * 7 + ph * 3) % 2; P(c, x, y, 2, 1, '#05030a'); P(c, x - 2, y - wg, 2, 1, '#05030a'); P(c, x + 2, y - wg, 2, 1, '#05030a') }
    // the mere: everything above the waterline, mirrored and broken into ripples, under dark water
    for (let y = WL; y < H; y++) {
      const src = WL - (y - WL) - 1; if (src < 0) break
      c.drawImage(cv, 0, src, W, 1, Math.round(Math.sin(y * 0.45 + s * 1.6) * (0.6 + (y - WL) / 40)), y, W, 1)
    }
    c.globalAlpha = 0.72; P(c, 0, WL, W, H - WL, '#070612'); c.globalAlpha = 1
    for (let y = WL + 2; y < H; y += 2) { const len = 3 + Math.floor((Math.sin(y * 3.1 + s * 3) + 1) * 4); c.globalAlpha = 0.45; P(c, moonX() - len / 2 + Math.sin(y + s * 2) * 3, y, len, 1, '#e6dfc2'); c.globalAlpha = 1 }
    for (let i = 0; i < 30; i++) P(c, (rnd(i) * W + s * (4 + rnd(i + 3) * 6)) % W, WL + 2 + rnd(i + 7) * (H - WL - 3), 4 + Math.floor(rnd(i + 1) * 6), 1, '#29233e')
    // the terrace over the water, its fires, the light from the open door
    c.drawImage(fg, 0, 0)
    if (open > 0) { c.globalAlpha = 0.35 * open; c.fillStyle = '#ffcf7a'; c.beginPath(); c.moveTo(cx - 13, G); c.lineTo(cx + 13, G); c.lineTo(cx + 13 + 60 * open, H); c.lineTo(cx - 13 - 60 * open, H); c.fill(); c.globalAlpha = 1 }
    for (const [x, y] of lamps) { P(c, x - 1, y - 1, 4, 5, '#1a1420'); P(c, x, y, 2, 3, Math.sin(s * 9 + x) > -0.6 ? '#ffd977' : '#f2a03a'); c.globalAlpha = 0.12; P(c, x - 5, y - 5, 12, 12, '#ffae4a'); c.globalAlpha = 1 }
    for (const [x, y] of braziers) flame(c, x, y, s, 2)
    for (let i = 0; i < 4; i++) { const ph = (s * 0.8 + i / 4) % 1, [bx, by] = braziers[i % 2]; P(c, bx + Math.sin(ph * 9 + i) * 3, by - 8 - ph * 22, 1, 1, ph < 0.5 ? '#ffc94a' : '#ff7a1a') } // sparks
    for (let i = 0; i < 9; i++) if (Math.sin(s * 2 + i * 7) > 0.4) P(c, rnd(i + 20) * W + Math.sin(s + i) * 4, WL + 4 + rnd(i + 30) * 30 + Math.cos(s * 1.3 + i) * 2, 1, 1, '#e9f27a')
    for (const [fx, fy, fw] of fog) { const x = ((fx * W + s * 5) % (W + fw)) - fw, y = WL - 6 + fy * 18; c.globalAlpha = 0.06; P(c, x, y, fw, 5, '#b8b0d8'); P(c, x + fw * 0.2, y - 2, fw * 0.6, 2, '#b8b0d8'); c.globalAlpha = 1 }
    fine(s)
    requestAnimationFrame(frame)
  }
  build()
  addEventListener('resize', build)
  requestAnimationFrame(frame)
}

/** The round table, drawn in the same pixels: oak planks and rim, a gold-inlaid ring, a slate and goblet at every seat,
 *  a brass candelabra whose candles light one by one, the wax seal of the house. Animates until it leaves the page. */
export function tableArt(cv: HTMLCanvasElement, n: number) {
  const W = 208, H = 80, c = cv.getContext('2d')!
  cv.width = W; cv.height = H
  const st = document.createElement('canvas'), sc = st.getContext('2d')!; st.width = W; st.height = H
  const P = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)) }
  const cx = W / 2, cy = 34, rx = 100, ry = 30
  const inE = (x: number, y: number, k: number) => ((x - cx) / (rx * k)) ** 2 + ((y - cy) / (ry * k)) ** 2 <= 1
  const oak = ['#5a3a20', '#4e321b', '#634024', '#553620'].map(hex), warm = hex('#a8743a'), dark = hex('#24160c')
  const img = sc.createImageData(W, H), d = img.data
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let col: number[] | null = null
    if (inE(x, y - 6, 1) && !inE(x, y, 1)) col = y > cy ? hex(x < cx - 60 ? '#3a2412' : '#2a190c') : null // the table's thick edge
    if (inE(x, y, 1)) {
      const plank = Math.floor((y + 2) / 5), joint = (y + 2) % 5 === 0, seam = Math.floor((x + plank * 37) / 46)
      col = joint || (x + plank * 37) % 46 === 0 ? hex('#2e1c0e') : oak[Math.floor(rnd(plank * 13 + seam) * 4)]
      if (!joint && rnd(x * 3 + y * 17) > 0.9) col = col.map(v => v - 8)
      const lit = Math.max(0, 1 - Math.hypot((x - cx) / 70, (y - cy) / 24)), b = BAYER[(y % 4) * 4 + (x % 4)]
      if (lit > b * 0.9) col = col.map((v, i) => Math.round(v + (warm[i] - v) * lit * 0.55))
      if (!inE(x, y, 0.93)) col = inE(x, y, 0.96) ? hex('#7a5232') : hex('#3a2412') // rim: a bright moulding and a dark lip
      else if (!inE(x, y, 0.62) && inE(x, y, 0.64)) col = hex('#c98a2a') // the gold inlay ring
      else if (!inE(x, y, 0.93 * 0.98)) col = col.map((v, i) => Math.round(v + (dark[i] - v) * 0.5))
    }
    if (col) { const o = (y * W + x) * 4; d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255 }
  }
  sc.putImageData(img, 0, 0)
  // a slate and a goblet set before every seat
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2, sx = cx + Math.cos(a) * rx * 0.78, sy = cy + Math.sin(a) * ry * 0.74
    P(sc, sx - 5, sy - 2, 10, 5, '#1c1a22'); P(sc, sx - 5, sy - 2, 10, 1, '#4a4458'); P(sc, sx - 3, sy, 4, 1, '#c8c2d8'); P(sc, sx - 2, sy + 1, 3, 1, '#8a84a0')
    const gx = sx + (Math.cos(a) > 0 ? -9 : 7), gy = sy - 3
    P(sc, gx, gy, 3, 3, '#c99a3a'); P(sc, gx, gy, 3, 1, '#7a1a26'); P(sc, gx + 1, gy + 3, 1, 2, '#a8782a'); P(sc, gx - 1, gy + 5, 5, 1, '#c99a3a')
  }
  // the house seal and the candelabra's base
  for (let y = -4; y <= 4; y++) { const hw = Math.round(Math.sqrt(16 - y * y) * 1.4); P(sc, cx - hw, cy + 10 + y * 0.8, hw * 2, 1, y < -1 ? '#c8414c' : '#a8242f') }
  P(sc, cx - 1, cy + 8, 3, 3, '#5e0f17'); P(sc, cx - 3, cy + 9, 7, 1, '#5e0f17')
  P(sc, cx - 9, cy - 1, 19, 3, '#8a6a2a'); P(sc, cx - 9, cy - 1, 19, 1, '#e9c24a'); P(sc, cx - 1, cy - 9, 3, 9, '#a8822e'); P(sc, cx - 14, cy - 11, 29, 2, '#c99a3a'); P(sc, cx - 14, cy - 11, 29, 1, '#f2d27a')
  const candles = [cx - 13, cx - 1, cx + 11], t0 = performance.now()
  const frame = (now: number) => {
    if (!cv.isConnected) return
    const s = (now - t0) / 1000
    c.clearRect(0, 0, W, H); c.drawImage(st, 0, 0)
    candles.forEach((x, i) => {
      const lit = s > 0.5 + i * 0.35, h = i === 1 ? 12 : 9, top = cy - 11 - h
      P(c, x, top, 3, h, '#efe6cf'); P(c, x, top, 1, h, '#fffaf0'); P(c, x + 2, top + 2, 1, 3, '#d8cdb0') // a wax drip
      if (!lit) return
      const f = Math.sin(s * 11 + i * 2) > 0.2 ? 1 : 0, glow = Math.min(1, (s - 0.5 - i * 0.35) * 2)
      c.globalAlpha = 0.1 * glow; c.fillStyle = '#ffb84a'; c.beginPath(); c.ellipse(x + 1, top + 4, 26 + f * 2, 14 + f, 0, 0, 7); c.fill(); c.globalAlpha = glow
      P(c, x, top - 4 - f, 3, 4 + f, '#ff8a2a'); P(c, x + 1, top - 3 - f, 1, 3, '#ffe27a'); P(c, x + 1, top - 5 - f, 1, 1, '#fff6c0')
      c.globalAlpha = 1
      const ph = (s * 0.5 + i / 3) % 1; c.globalAlpha = 0.25 * (1 - ph); P(c, x + 1 + Math.sin(ph * 8 + i) * 2, top - 7 - ph * 16, 1, 2, '#9a92b0'); c.globalAlpha = 1 // smoke
    })
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}

/** The Round Table seen from above, for the table scene: oak planks in a circle, a carved rim, a gold inlay ring,
 *  an inlaid walnut medallion in the middle (the Hoard sits on it), a slate and a goblet at every seat, four candles. */
export function roundArt(cv: HTMLCanvasElement, n: number) {
  const W = 176, c = cv.getContext('2d')!
  cv.width = cv.height = W
  const st = document.createElement('canvas'), sc = st.getContext('2d')!; st.width = st.height = W
  const P = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) => { g.fillStyle = col; g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)) }
  const cx = W / 2, cy = W / 2, R = 84
  const oak = ['#5a3a20', '#4e321b', '#634024', '#553620'].map(hex), warm = hex('#b07a3e'), dark = hex('#1e1208')
  const img = sc.createImageData(W, W), d = img.data
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
    const r = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / R, b = BAYER[(y % 4) * 4 + (x % 4)]
    if (r > 1) continue
    let col: number[]
    if (r > 0.95) col = hex(r > 0.985 ? '#24160c' : (x - cx) + (y - cy) < 0 ? '#8a5e34' : '#5a3a1e') // the rim, lit from the upper left
    else if (r > 0.925) col = hex('#2e1c0e')
    else if (r > 0.6 && r < 0.625) col = hex((x - cx) + (y - cy) < 0 ? '#f2c860' : '#b8862e') // the gold inlay ring
    else if (r < 0.27) { // the walnut medallion
      col = r > 0.255 ? hex('#e0aa40') : r > 0.235 ? hex('#3a2210') : hex(((x >> 1) + (y >> 1)) % 2 ? '#3a2412' : '#33200f')
      if (r < 0.235 && r > 0.2 && Math.abs(Math.sin(Math.atan2(y - cy, x - cx) * 6)) < 0.18) col = hex('#c98a2a') // twelve gilt studs
    } else {
      const plank = Math.floor(x / 9), joint = x % 9 === 0, seam = Math.floor((y + plank * 29) / 52)
      col = joint || (y + plank * 29) % 52 === 0 ? hex('#2e1c0e') : oak[Math.floor(rnd(plank * 13 + seam) * 4)]
      if (!joint && rnd(x * 3 + y * 17) > 0.9) col = col.map(v => v - 8)
      const lit = Math.max(0, 1 - r * 1.1)
      if (lit > b * 0.9) col = col.map((v, i) => Math.round(v + (warm[i] - v) * lit * 0.5))
      if (r > 0.86) col = col.map((v, i) => Math.round(v + (dark[i] - v) * (r - 0.86) * 4))
    }
    const o = (y * W + x) * 4; d[o] = col[0]; d[o + 1] = col[1]; d[o + 2] = col[2]; d[o + 3] = 255
  }
  sc.putImageData(img, 0, 0)
  for (let i = 0; i < n; i++) { // a slate and a goblet before every seat
    const a = Math.PI / 2 + (i / n) * Math.PI * 2, sx = cx + Math.cos(a) * R * 0.78, sy = cy + Math.sin(a) * R * 0.78
    P(sc, sx - 5, sy - 3, 10, 7, '#141218'); P(sc, sx - 4, sy - 2, 8, 5, '#2a2832'); P(sc, sx - 4, sy - 2, 8, 1, '#4a4458'); P(sc, sx - 2, sy, 4, 1, '#c8c2d8')
    const gx = sx + Math.cos(a + 1.2) * 9, gy = sy + Math.sin(a + 1.2) * 9
    P(sc, gx - 2, gy - 2, 5, 5, '#8a5a14'); P(sc, gx - 1, gy - 1, 3, 3, '#e9c24a'); P(sc, gx, gy, 1, 1, '#7a1a26')
  }
  const candles = [0, 1, 2, 3].map(i => { const a = Math.PI / 4 + i * Math.PI / 2; return [cx + Math.cos(a) * R * 0.44, cy + Math.sin(a) * R * 0.44] }), t0 = performance.now()
  for (const [x, y] of candles) { P(sc, x - 4, y - 4, 9, 9, '#5a3a0c'); P(sc, x - 3, y - 3, 7, 7, '#c99a3a'); P(sc, x - 3, y - 3, 7, 1, '#f6d77a') }
  const frame = (now: number) => {
    if (!cv.isConnected) return
    const s = (now - t0) / 1000
    c.clearRect(0, 0, W, W); c.drawImage(st, 0, 0)
    candles.forEach(([x, y], i) => {
      const f = Math.sin(s * 10 + i * 2) > 0.2 ? 1 : 0
      c.globalAlpha = 0.14; c.fillStyle = '#ffb84a'; c.beginPath(); c.arc(x, y, 16 + f * 2, 0, 7); c.fill(); c.globalAlpha = 1
      P(c, x - 2, y - 2, 4, 4, '#efe6cf'); P(c, x - 2, y - 2, 4, 1, '#fffaf0')
      P(c, x - 1, y - 6 - f, 2, 4 + f, '#ff8a2a'); P(c, x - 1, y - 5 - f, 1, 2, '#ffe27a'); P(c, x - 1, y - 7 - f, 1, 1, '#fff6c0')
    })
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
}
