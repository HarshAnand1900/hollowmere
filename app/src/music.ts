// Hollowmere's tune: a sneaky castle waltz made in code, no audio file. Rendered once into a buffer, then
// looped by the audio thread. 3/4 at 138 bpm in D harmonic minor (the C# in A7 gives it the gothic lilt).
// 32 bars in four parts: harpsichord oom-pah-pah and plucked bass; the tune joins; the tune moves up to a music
// box over a soft organ; then harpsichord and music box together with chapel bells. No drum kit: this is a
// ballroom, not an arcade. Starts on the first click or key, follows the mute toggle, muffled at night.
// Stereo, like players spread across a hall: bass in the middle, harpsichord left, tune right, music box left,
// a low viol answering the tune in the second half. Played back through a stone-hall echo.
// render() is exported only so a check can measure the tune; the game uses startMusic().

const KEY = 'hollowmere.music'
const BPM = 138, STEP = 60 / BPM / 2, PER_BAR = 6, BARS = 32 // a step is an eighth: six to a 3/4 bar
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12)
// an 8-bar cycle: Dm A7 Dm Gm Bb Gm Dm A7. Bass roots, and chord tones above the root.
const ROOTS = [38, 33, 38, 43, 34, 43, 38, 33]
const CHORD = [[0, 3, 7], [0, 4, 7, 10], [0, 3, 7], [0, 3, 7], [0, 4, 7], [0, 3, 7], [0, 3, 7], [0, 4, 7, 10]]
// the tune over those 8 bars: [step in the cycle, midi note, length in eighths]. Tiptoeing, with a turn back to D.
const TUNE: [number, number, number][] = [
  [0, 74, 2], [2, 77, 1], [3, 76, 1], [4, 74, 2],
  [6, 73, 2], [8, 76, 2], [10, 81, 2],
  [12, 77, 2], [14, 76, 1], [15, 77, 1], [16, 74, 2],
  [18, 79, 3], [21, 82, 1], [22, 81, 2],
  [24, 82, 2], [26, 81, 1], [27, 79, 1], [28, 77, 2],
  [30, 79, 2], [32, 76, 2], [34, 74, 2],
  [36, 77, 2], [38, 81, 2], [40, 86, 2],
  [42, 85, 3], [45, 81, 1], [46, 76, 1], [47, 73, 1],
]
const TUNE_AT = new Map(TUNE.map(n => [n[0], n]))

let ctx: AudioContext | null = null, bus: GainNode | null = null, lp: BiquadFilterNode | null = null, verb: ConvolverNode | null = null
let src: AudioBufferSourceNode | null = null, loop: Promise<AudioBuffer | null> | null = null
/** The player's volume, 0..1 (settings), scaling every mood's level. */
let vol = (() => { try { return Number(localStorage.getItem(KEY + '.vol') ?? 1) } catch { return 1 } })()
export const musicVolume = () => vol
export function setMusicVolume(v: number) { vol = v; try { localStorage.setItem(KEY + '.vol', String(v)) } catch { /* private mode */ } if (bus && ctx) bus.gain.setTargetAtTime(0.22 * vol, ctx.currentTime, 0.1) }
let muted = (() => { try { return localStorage.getItem(KEY) === 'off' } catch { return false } })() // on by default (starts at the first click or key, as browsers require); off only once the player turns it off
let started = false

export async function render(sr: number): Promise<AudioBuffer | null> {
  const O = window.OfflineAudioContext ?? (window as any).webkitOfflineAudioContext
  if (!O) return null
  // One bar per offline context: Chrome processes every scheduled node for the whole render, so a single
  // 32-second graph of ~1600 nodes takes ~19 s, while 16 small ones take a fraction of that.
  const barLen = Math.round(STEP * PER_BAR * sr), total = barLen * BARS
  const full = new AudioBuffer({ numberOfChannels: 2, length: total, sampleRate: sr })
  const noiseData = new Float32Array(Math.round(sr * 0.3)).map(() => Math.random() * 2 - 1)
  const renders = Array.from({ length: BARS }, (_, bar) => {
    const tail = Math.round(sr * (bar >= 24 && bar % 4 === 0 ? 3 : 1.2)) // bell bars ring out longer
    const c: OfflineAudioContext = new O(2, barLen + tail, sr)
    const out = c.createGain(); out.gain.value = 1.1; out.connect(c.destination)
    const noise = c.createBuffer(1, noiseData.length, sr); noise.copyToChannel(noiseData, 0)
    const pans = new Map<number, StereoPannerNode>() // one panner per seat in the hall, shared by its notes
    const seat = (p: number) => { let n = pans.get(p); if (!n) { n = c.createStereoPanner(); n.pan.value = p; n.connect(out); pans.set(p, n) } return n }
    const note = (f: number, t: number, dur: number, type: OscillatorType, vol: number, decay = false, pan = 0) => {
      const g = c.createGain()
      if (type === 'square') vol *= 0.6 // two strings sum louder than one
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.005)
      g.gain.exponentialRampToValueAtTime(decay ? vol * 0.25 : vol * 0.8, t + dur * 0.5) // harpsichord-ish: plucked, then fading
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      g.connect(seat(pan))
      // square = harpsichord: a second string a few cents sharp gives it the jangle of a real one
      for (const cents of type === 'square' ? [-4, 5] : [0]) {
        const o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = cents
        o.connect(g); o.start(t); o.stop(t + dur + 0.02)
      }
    }
    const hiss = (t: number, dur: number, vol: number, hp: number) => {
      const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain()
      n.buffer = noise; f.type = 'highpass'; f.frequency.value = hp
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + dur + 0.02)
    }
    const pad = (f: number, dur: number, vol: number) => { // a soft organ: slow swell, slow fade
      const o = c.createOscillator(), g = c.createGain()
      o.type = 'sine'; o.frequency.value = f
      g.gain.setValueAtTime(0.0001, 0); g.gain.exponentialRampToValueAtTime(vol, dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, dur + 0.4)
      o.connect(g).connect(out); o.start(0); o.stop(dur + 0.5)
    }
    const cyc = bar % 8, root = ROOTS[cyc], tones = CHORD[cyc], part = Math.floor(bar / 8), barDur = STEP * PER_BAR
    if (part >= 2) for (const k of tones.slice(0, 3)) pad(midi(root + 24 + k), barDur, 0.028) // organ under the second half
    for (let s = 0; s < PER_BAR; s++) {
      const t = s * STEP, n = TUNE_AT.get(cyc * PER_BAR + s)
      if (s === 0) note(midi(root), t, STEP * 1.6, 'triangle', 0.3) // plucked bass on the downbeat: oom
      if (s === 2 || s === 4) for (const k of tones.slice(0, 3)) note(midi(root + 24 + k), t, STEP * 0.8, 'square', 0.022, true, -0.35) // harpsichord: pah, pah
      if (s === 3 && cyc % 2 === 1) note(midi(root + 7), t, STEP * 0.9, 'triangle', 0.15) // a walking note in the bass every other bar
      if (s === 2 || s === 4) hiss(t, 0.025, 0.035, 9000) // the faintest brush on the off-beats, like a tambourine far away
      if (n && part === 1) note(midi(n[1]), t, STEP * n[2] * 0.95, 'square', 0.1, true, 0.3) // part 2: the tune on harpsichord
      if (n && part === 2) note(midi(n[1] + 12), t, STEP * n[2] * 1.4, 'triangle', 0.13, true, -0.3) // part 3: up an octave on a music box
      if (n && part === 3) { note(midi(n[1]), t, STEP * n[2] * 0.95, 'square', 0.08, true, 0.3); note(midi(n[1] + 12), t, STEP * n[2] * 1.4, 'triangle', 0.08, true, -0.3) }
      if (part === 3 && s === 0 && cyc % 4 === 0) { note(midi(root + 48), t, barDur * 2, 'sine', 0.07, true, 0.2); note(midi(root + 55), t, barDur * 2, 'sine', 0.04, true, -0.2) } // chapel bells
      // a low viol answering the tune in the second half: the chord's third held, then its fifth
      if (part >= 2 && s === 0) note(midi(root + 12 + tones[1]), t, STEP * 3.6, 'triangle', 0.075, false, -0.15)
      if (part >= 2 && s === 4) note(midi(root + 12 + tones[2]), t, STEP * 1.8, 'triangle', 0.06, false, -0.15)
    }
    return c.startRendering() // all bars render at once
  })
  ;(await Promise.all(renders)).forEach((b, bar) => {
    const at = bar * barLen
    for (let ch = 0; ch < 2; ch++) {
      const pcm = b.getChannelData(ch), mix = full.getChannelData(ch)
      for (let k = 0; k < pcm.length; k++) mix[(at + k) % total] += pcm[k] // tails past the end wrap to the start: a seamless loop
    }
  })
  return full
}

function play() {
  if (ctx?.state === 'suspended') ctx.resume().catch(() => {}) // some browsers start it suspended until a real gesture
  if (!ctx || !bus || muted || src || !started) return
  loop ??= render(ctx.sampleRate)
  loop.then(buf => {
    if (!buf || !ctx || !bus || muted || src) return
    src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(lp!); if (verb) src.connect(verb); src.start()
  })
}
function stop() { try { src?.stop() } catch { /* already stopped */ } src = null }

/** Call from a click or key press: browsers only allow sound after one. */
export function startMusic() {
  if (started) return
  started = true
  try {
    ctx = new AudioContext()
    lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 18000
    bus = ctx.createGain(); bus.gain.value = 0.22 * vol
    lp.connect(bus).connect(ctx.destination)
    // a stone hall: 2.4 s of decaying stereo noise as the echo, mixed in under the dry sound
    const sr = ctx.sampleRate, ir = ctx.createBuffer(2, Math.round(sr * 2.4), sr)
    for (let ch = 0; ch < 2; ch++) ir.getChannelData(ch).forEach((_, i, d) => { d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3) })
    verb = ctx.createConvolver(); verb.buffer = ir
    const wet = ctx.createGain(); wet.gain.value = 0.22
    verb.connect(wet).connect(lp)
    play()
  } catch { /* no audio, no matter */ }
}
export const musicMuted = () => muted
/** Every gesture: wakes a context the browser left suspended. Cheap when already running. */
export function resumeMusic() { if (ctx?.state === 'suspended') ctx.resume().catch(() => {}) }
export function toggleMusic() {
  muted = !muted
  try { localStorage.setItem(KEY, muted ? 'off' : 'on') } catch { /* private mode */ }
  muted ? stop() : play()
  return muted
}
/** Day: bright. Table: a touch quieter. Night: muffled and low, like music through a closed door. */
export function musicMood(m: 'day' | 'table' | 'night') {
  if (!ctx || !bus || !lp) return
  const t = ctx.currentTime
  lp.frequency.setTargetAtTime(m === 'night' ? 700 : 18000, t, 0.6)
  bus.gain.setTargetAtTime((m === 'night' ? 0.16 : m === 'table' ? 0.15 : 0.22) * vol, t, 0.6)
}
// render while the player reads the lobby (no gesture needed offline), so the first click plays at once
if (typeof window !== 'undefined') setTimeout(() => { loop ??= render(44100) }, 1500)
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!ctx) return; document.hidden ? ctx.suspend() : ctx.resume() })

/** A castle bell tolls (a few bell partials that ring out). Plays with the music muted too: it is game news, not music. */
export function chime(times = 1) {
  if (!ctx) return
  const t0 = ctx.currentTime
  for (let k = 0; k < times; k++) for (const [f, a] of [[220, 0.5], [440, 0.25], [528, 0.18], [660, 0.12], [880, 0.08]] as const) {
    const o = ctx.createOscillator(), gn = ctx.createGain(), t = t0 + k * 0.9
    o.frequency.value = f; gn.gain.setValueAtTime(0, t); gn.gain.linearRampToValueAtTime(a * 0.35 * vol, t + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t + 2.6)
    o.connect(gn).connect(ctx.destination); o.start(t); o.stop(t + 2.7)
  }
}
