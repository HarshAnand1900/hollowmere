// The task gallery (dev only): every room task, all open, played one at a time, so you can decide what stays.
// Your verdicts and notes are kept in this browser (localStorage) and can be copied as one list.
import { ALL_GAMES, mount, GW, GH } from './games.ts'
import { ROOM_NAME } from './engine.ts'

type Verdict = 'keep' | 'remove' | 'maybe'
type Mark = { v?: Verdict; note?: string; best?: number; plays?: number }
const KEY = 'hm.taskgallery.v2' // v1 keyed marks by list position, which shifted when tasks were removed
const marks: Record<string, Mark> = JSON.parse(localStorage.getItem(KEY) ?? '{}')
const save = () => localStorage.setItem(KEY, JSON.stringify(marks))
const games = ALL_GAMES.map(([room, make]) => { const title = make().title; return { id: `${room}:${title}`, room, make, title } })
// changed after the second round of notes: recheck these
const REWORKED = new Set(['Spot what changed', 'Follow the clean cup', 'Seat the place cards', 'Play the organ', 'Crack the safe dial', 'Wipe the barometer glass', 'Slide the tomb lid', 'Stack the Hoard on the scales', 'Set the stopped clock', 'Season the stew'])
const SCORE = ['FAILED', 'POOR', 'GOOD', 'PERFECT']
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const room = (r: string) => (ROOM_NAME as Record<string, string>)[r] ?? r

document.head.insertAdjacentHTML('beforeend', `<style>
  :root { --gold: #f2c14e; --ink: #1a120c; --px: 'Silkscreen', monospace; }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; background: #120b09; color: #f2e8d0; font: 15px 'Pixelify Sans', monospace; }
  header { position: sticky; top: 0; z-index: 2; display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: center; padding: 14px 20px; background: #1f1310; border-bottom: 2px solid #000; }
  h1 { margin: 0; font: 700 1rem var(--px); letter-spacing: .1em; color: var(--gold); }
  header span { font: .65rem var(--px); letter-spacing: .08em; opacity: .8; }
  header button, .btn { font: .62rem var(--px); letter-spacing: .08em; padding: 7px 12px; border: 0; cursor: pointer; color: var(--ink); background: var(--gold); box-shadow: 0 0 0 2px #000, 0 3px 0 #000; }
  .btn.ghost { color: #f2e8d0; background: #2a1c14; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; padding: 18px 20px 40px; }
  .card { text-align: left; padding: 12px; cursor: pointer; color: inherit; font: inherit; border: 0; background: #1a120c; box-shadow: 0 0 0 2px #000, 0 0 0 3px #3a2a1a; }
  .card:hover { box-shadow: 0 0 0 2px #000, 0 0 0 3px var(--gold); }
  .card small { display: block; font: .55rem var(--px); letter-spacing: .1em; opacity: .65; }
  .card b { display: block; margin: 4px 0 8px; font: 700 .8rem var(--px); }
  .card em { font: .55rem var(--px); font-style: normal; padding: 2px 6px; box-shadow: 0 0 0 2px #000; }
  .keep { background: #2f7a44; } .remove { background: #a3192e; } .maybe { background: #8a6a2e; }
  .play { display: grid; place-items: center; padding: 18px; gap: 12px; }
  .play h2 { margin: 0; font: 700 1rem var(--px); color: var(--gold); }
  .play p { margin: 0; max-width: 560px; text-align: center; opacity: .85; }
  canvas { width: min(720px, 94vw); aspect-ratio: ${GW} / ${GH}; image-rendering: pixelated; background: #000; box-shadow: 0 0 0 2px #000, 0 0 0 4px #8a6a2e; touch-action: none; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
  .row .on { outline: 3px solid #fff; }
  textarea { width: min(720px, 94vw); min-height: 60px; padding: 8px; font: inherit; color: #f2e8d0; background: #0a0706; border: 2px solid #3a2a1a; }
  .res { font: 700 .8rem var(--px); letter-spacing: .1em; }
</style>`)

const app = document.getElementById('app')!
let stop: (() => void) | null = null

function list() {
  stop?.(); stop = null
  const n = (v: Verdict) => games.filter(g => marks[g.id]?.v === v).length
  app.innerHTML = `<header><h1>HOLLOWMERE · TASK GALLERY</h1><span>${games.length} tasks · KEEP ${n('keep')} · REMOVE ${n('remove')} · MAYBE ${n('maybe')}</span>
    <button id="copy">COPY MY LIST</button></header>
    <div class="grid">${games.map(g => {
      const m = marks[g.id] ?? {}
      return `<button class="card" data-id="${g.id}"><small>${esc(room(g.room).toUpperCase())}${REWORKED.has(g.title) ? ' · <span style="color:#8fd0ff">REWORKED</span>' : ''}</small><b>${esc(g.title)}</b>
        ${m.v ? `<em class="${m.v}">${m.v.toUpperCase()}</em>` : '<em>NOT PLAYED</em>'} ${m.plays ? `<small>played ${m.plays}× · best ${SCORE[m.best ?? 0]}</small>` : ''}</button>`
    }).join('')}</div>`
  app.querySelectorAll<HTMLButtonElement>('.card').forEach(b => b.onclick = () => play(b.dataset.id!))
  document.getElementById('copy')!.onclick = () => {
    const text = games.map(g => { const m = marks[g.id] ?? {}; return `${(m.v ?? 'unmarked').toUpperCase().padEnd(8)} ${room(g.room)} · ${g.title}${m.note ? ` (${m.note})` : ''}` }).join('\n')
    void navigator.clipboard.writeText(text).then(() => alert('Copied. Paste it to Claude.'), () => prompt('Copy this:', text))
  }
}

function play(id: string) {
  stop?.()
  const g = games.find(x => x.id === id)!, game = g.make(), m = (marks[id] ??= {})
  app.innerHTML = `<header><button id="back" class="btn ghost">◂ ALL TASKS</button><h1>${esc(room(g.room).toUpperCase())}</h1></header>
    <div class="play"><h2>${esc(game.title)}</h2><p>${esc(game.hint)}</p><p><small>${esc(game.controls)}</small></p>
      <canvas id="cv"></canvas><div class="res" id="res"></div>
      <div class="row"><button class="btn" id="again">PLAY AGAIN</button></div>
      <div class="row">${(['keep', 'maybe', 'remove'] as const).map(v => `<button class="btn ${v} ${m.v === v ? 'on' : ''}" data-v="${v}">${v.toUpperCase()}</button>`).join('')}</div>
      <textarea id="note" placeholder="Notes: too hard, boring, confusing, love it…">${esc(m.note ?? '')}</textarea></div>`
  document.getElementById('back')!.onclick = list
  document.getElementById('again')!.onclick = () => play(id)
  app.querySelectorAll<HTMLButtonElement>('[data-v]').forEach(b => b.onclick = () => { m.v = b.dataset.v as Verdict; save(); play(id) })
  const note = document.getElementById('note') as HTMLTextAreaElement
  note.oninput = () => { m.note = note.value.slice(0, 300); save() }
  const unmount = mount(document.getElementById('cv') as HTMLCanvasElement, game, score => {
    m.plays = (m.plays ?? 0) + 1; m.best = Math.max(m.best ?? 0, score); save()
    document.getElementById('res')!.textContent = `${SCORE[score]} · ${score >= 2 ? 'the task counts' : 'the task fails'}`
  })
  stop = unmount // mount reads the keys itself
}
list()
