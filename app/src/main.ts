import './style.css'
import {
  Game, CAST, CANDLES, CHAT_MAX, type Claim, SHIELD_COST, DAGGER_COST, ANTIDOTE_COST, POISON_COST, WISH_COST, FORGE_COST, FLOOR_DAY, FLOOR_NAME, ROOM_NAME,
  ROOM_FLOOR, mulberry32, type Room, type Player, type Finding, type MissionResult, type NightOpts, FLOOD_AT, FLOOD_COST, FLOOD_SECS, type FloodStation,
  BIT, BELLS,
} from './engine.ts'
import { openSealed, joinSealed, tabWallet, myDay, myNight, sealedDawn, sealedDay, sealedNight, sealedChronicle, sealedSearch, sealedLantern, sealedSeance, sealedSilver, chainInfo, useAccountKey, type Sealed } from './chain/table.ts'
import type { NightMove } from './chain/client.ts'
import { Scene } from './scene.ts'
import { ROOM_GAMES, mount, type Game as RoomGame } from './games.ts'
import { ROOM, LINKS, T, FW, findPath, randomPointIn, solidAt, areaAt, chamberDoor, chamberAt, type Area, type RoomDef, type Link, type Access } from './world.ts'
import { startMusic, toggleMusic, musicMuted, musicMood, resumeMusic, musicVolume, setMusicVolume, chime } from './music.ts'
import { DIARY, ROOM_MOOD, STORIES, TAROT } from './lore.ts'
import { ico } from './icons.ts'
import { isPage, route } from './pages.ts'
import { castle, tableArt, roundArt, type Anchors } from './castle.ts'
import { sprite, LOOKS, SKIN_OF } from './sprites.ts'
import { voice } from './voice.ts'
import { ethers } from 'ethers'
import { joinRoom, newCode, type Msg, type Net } from './net.ts'
import { SPARE, nightVerdict } from './chain/verdict.ts'
import { talkOpen, talkMsg, talk, talkClose, talkReady } from './talk.ts'
import { CHAT } from './chatlines.ts'

const DAY_SECONDS = 150, WALK_SECONDS = 55
/** Today's length: the Drowning loses 20 s a day to the rising lake. */
const dayLen = () => g.chapter === 3 ? Math.max(90, DAY_SECONDS - 20 * (g.day - 1)) : DAY_SECONDS
const isRoom = (a: Area): a is Room => a in ROOM_FLOOR

// ---------------------------------------------------------------- state

let chapter = 1, seats = 7 // one flow (the Ferry). The lobby asks how many guests (7-12); the Hollow count follows
// who you are tonight: a name and a guest from the roster (bots take the others), kept in this browser
let myPick = localStorage.getItem('hm.pick') ?? ''
function applyPick() {
  const i = CAST.findIndex(c => c[0] === myPick); if (i < 0) return
  const [e] = CAST.splice(i, 1); CAST.push(e) // to the back of the roster: the bots are seated from the front
  LOOKS.set('You', { look: e[2], skin: SKIN_OF[e[0]] ?? 0 })
}
applyPick()
/** A person's chosen guest look, on every screen: their name wears the roster character they picked. */
const picks = new Map<number, string>() // engine seat -> roster name (host keeps it; guests get it with the state)
function setLook(name: string, castName: string) { const e = CAST.find(c => c[0] === castName); if (e) LOOKS.set(name, { look: e[2], skin: SKIN_OF[e[0]] ?? 0 }) }
let g = new Game(Date.now() >>> 0, { chapter, seats })
let practice: 'keeper' | 'hollow' | null = null // lobby option: pick your role instead of the dice
// sealed games (Zama FHE): roles, slates and the blade live encrypted on the Hollowmere contract
const shuffled = <T,>(a: T[]) => a.map(v => [Math.random(), v] as const).sort((x, y) => x[0] - y[0]).map(([, v]) => v)
let taskList: Room[] = [] // today's task list (your torches' worth of rooms); the gold arrow follows it
let sealedOn = true, sealedT: Sealed | null = null, sealedTruth: boolean[] | null = null
const sealedLog: string[] = []
let chainSilver: number | null = null, silverH: string | undefined, silverTry = 0, silverBusy = false
/** Re-reads your cSILVER after a day lands. Play-test: the wallet stuck at day 1's number, because the RPC could answer with
 *  the old handle, or the new one was not decryptable yet; so it waits for a new handle and retries for about two minutes. */
function refreshSilver(t: Sealed) {
  const go = (k: number) => sealedSilver(t, silverH).then(r => {
    if (t !== sealedT || k !== silverTry || !r) return
    silverH = r.h; chainSilver = r.n; silverBusy = false; render()
  }).catch(e => { if (t === sealedT && k === silverTry) setTimeout(() => go(k), 12_000); console.warn('cSILVER read, retrying', e) })
  const k = ++silverTry; silverBusy = true; go(k); setTimeout(() => { if (k === silverTry) { silverTry++; silverBusy = false; render() } }, 150_000) // give up after ~2.5 min; the next day tries again
} // your cSILVER (ERC-7984) balance, read with your key after each day lands
/** The sealed game's paper trail, for the Chronicle: each proof's transaction, and each night's moves as sent. */
const proofTx = new Map<string, string>(), proofs = new Map<string, 'sealing' | 'ok' | 'fail'>(), nightsSent = new Map<number, Record<number, NightMove>>()
const explorer = () => chainMeta?.network === 'sepolia' ? 'https://sepolia.etherscan.io' : null
/** A verdict shown before the chain has proven it is greyed and stamped "waiting for proof"; it flips in place when
 *  the KMS proof lands (outside the sheet's HTML, so the reveal doesn't replay). */
function stampProofs() {
  for (const el of document.querySelectorAll<HTMLElement>('[data-proof]')) {
    const k = el.dataset.proof!, st = proofs.get(k), s = el.querySelector('.pstamp')
    el.classList.toggle('unproven', st === 'sealing')
    if (!s) continue
    const what = k === 'roles' ? 'every role' : k[0] === 'd' ? 'the slates' : 'the night'
    s.className = `pstamp ${st ?? ''}`
    s.innerHTML = st === 'sealing' ? `${ico('seal', 16)} The castle’s count. Waiting for the contract to prove ${what} with Zama’s KMS (a few minutes on Sepolia)…`
      : st === 'ok' ? `${ico('seal', 16)} <b>PROVEN ✓</b> The contract decrypted ${what} on chain and it matches.${txLink(k)}`
      : st === 'fail' ? `${ico('seal', 16)} Not proven: the chain didn’t confirm this one.` : ''
  }
}
const txLink = (k: string) => { const h = proofTx.get(k), x = explorer(); return h && x ? ` <a class="gold" href="${x}/tx/${h}" target="_blank" rel="noopener">proof ↗</a>` : '' }
/** A chain error in words a player reads; the raw one goes to the console. */
const plainErr = (e: unknown) => { const m = (e as Error)?.message ?? String(e); console.warn(e); return /^[\w ,.'’()-]{1,90}$/.test(m) ? m : 'the chain didn’t answer' }
const sealNote = (s: string) => { sealedLog.push(s); toast(s) }
/** A sealed phase on its way through the chain: the steps it has really passed (from the runner and your own tab). */
let sealing: { what: 'slates' | 'night' | 'table'; done: string[]; t0: number; notes?: string[] } | null = null
setInterval(() => { if (sealing) { tourTick(); render() } }, 1000) // the sealing card's clock, and the Steward's tour
/** Sealed tables are opened while you're still in the lobby, so ENTER THE CASTLE is (nearly) instant. */
let pre: { key: string; p: Promise<Sealed>; notes: string[] } | null = null, preT: ReturnType<typeof setTimeout> | undefined
const preKey = () => `${g.seats}/${g.hollowCount}/${g.candleNeed}`
function preseal() {
  clearTimeout(preT)
  if (pre?.key === preKey()) return
  pre = null
  preT = setTimeout(() => { // wait for the seat count to settle: every table costs a little gas
    const notes: string[] = [], p = openSealed(g.seats, g.hollowCount, g.candleNeed, n => notes.push(n))
    pre = { key: preKey(), p, notes }
    p.catch(() => { if (pre?.p === p) pre = null }) // ENTER tries again and shows the error
  }, 1500)
}
/** Day verdicts show at once (the castle counts the same slates); the contract proves them in the background. */
let dayProof: Promise<unknown> = Promise.resolve(), proof: { day: number; state: 'sealing' | 'ok' | 'fail'; night?: boolean } | null = null
/** Solo sealed games show each verdict at once; the chain proves them in order behind the play, one phase at a time. */
let chainQ: Promise<unknown> = Promise.resolve(), botWards: Promise<Set<number>> = Promise.resolve(new Set()), altarToday = 0, chronicling = false
const CANDLE_CAP = 9 // the most candles one seat may claim a day (server/sealed.ts creates every table with it)
/** Dawn on chain: the bots search the castle now, so by nightfall the castle knows which of them hold a Ward. */
function chainDawn(t: Sealed) { botWards = chainQ.then(() => sealedDawn(t)).catch(() => new Set<number>()); chainQ = botWards; void botWards.then(w => { botWardsNow = w }) }
let botWardsNow = new Set<number>()

// ---------------------------------------------------------------- multiplayer (decision log D24)
// The host's browser holds the real game. Everyone else holds a copy: a guest's move runs on its copy at once
// (same dice, so the same result) and is sent to the host, who runs it for real and sends the whole game back.
type Mp = { code: string; host: boolean; seat: number; net: Net; peers: Map<string, number>; hostId?: string }
let mp: Mp | null = null
/** Who plays tonight: alone with bots, hosting friends, or joining a friend's room. */
if (isPage()) { document.body.classList.add('pub'); void route() } // ?judge ?guide ?proof ?verify=ID: the public pages, over the castle
let party: 'solo' | 'host' | 'join' = 'solo', partyCode = new URLSearchParams(location.search).get('room')?.toUpperCase() ?? ''
const friendAddr = new Map<number, string>() // host: each friend's seat -> their wallet address (their key stays in their tab)
let rolesIn: (() => void) | null = null // host: wakes when a friend's decrypted letter arrives
const speaking = new Set<number>() // seats holding their talk key right now
let dawning = false // the bots' minds are planning the morning
let myName = localStorage.getItem('hm-name') ?? ''
/** What a guest may ask the host to run for their own seat. */
const GUEST_OPS = new Set(['hollowTalk', 'readLetter', 'talk', 'stood', 'placeHeld', 'stab', 'poisonStation', 'drink', 'purse', 'stray', 'split', 'candle', 'search', 'searchChamber', 'wish', 'buy', 'here', 'catchLie',
  'ask', 'speak', 'silent', 'haunt', 'peekSlate', 'vote', 'night', 'unmask', 'note', 'gain', 'choose', 'giveAlibi', 'sawHatch', 'startFlood', 'fixFlood'])
/** Ops where a guest may only speak for their own seat: sawHatch(by, of) must involve them, startFlood(by) must be them. */
const ownSeat = (op: string, a: unknown[], seat: number) => op === 'sawHatch' ? a[0] === seat || a[1] === seat : op === 'startFlood' ? a[0] === seat : true
type Fn<K extends keyof Game> = Game[K] extends (...a: infer A) => infer R ? (...a: A) => R : never
/** Every change to the game goes through here. Solo it just runs. */
let actExtra: Record<string, unknown> = {}
function run<K extends keyof Game>(op: K, ...args: Parameters<Fn<K>>): ReturnType<Fn<K>> {
  const f = g[op] as unknown as (...a: unknown[]) => ReturnType<Fn<K>>
  // the table's talk is shared: with friends at the table nobody is 'you' in it, every line uses names
  const r = mp?.host && op === 'toTable' ? g.as(g.seat, () => f.apply(g, args), true) : f.apply(g, args)
  if (mp?.host) { share(); keepSoon() } // the host's game is the table's: a reload can bring it back
  else if (mp) { mp.net.send({ t: 'act', to: mp.hostId, op, args, ...actExtra }); actExtra = {} } // to the host only: a stab or a night move seen by another friend names the Hollow
  else keepSoon()
  return r
}
// ---------------------------------------------------------------- resume after a reload, and the returning guest's record
// shortcut: a solo game is kept only while it is day (explore); a reload during the Round Table or the night of a sealed
// game comes back at that morning's last save, and moves already sealed on chain stand. Keep per-phase saves if that bites.
type Kept = { t: number; g: string; dayLeft: number; altar: number; log: string[]; sealed: { id: string; contract: string; chainOf: number[]; own: boolean; key?: string; runner?: string } | null; room?: { code: string; friends: [number, string][] } }
let keepT = 0
function keepSoon() {
  if (keepT) return
  keepT = window.setTimeout(() => {
    keepT = 0
    if (g.phase === 'end') { localStorage.removeItem('hm.resume'); return }
    if (g.phase !== 'explore' || sealing) return
    const t = sealedT, k: Kept = { t: Date.now(), g: g.save(), dayLeft, altar: altarToday, log: sealedLog.slice(-40),
      sealed: t ? { id: t.id, contract: t.contract, chainOf: t.chainOf, own: playMode === 'own', key: t.key, runner: t.runner } : null, ...(mp?.host ? { room: { code: mp.code, friends: [...friendAddr] } } : {}) }
    localStorage.setItem('hm.resume', JSON.stringify(k))
  }, 800)
}
function kept(): Kept | null {
  try { const k = JSON.parse(localStorage.getItem('hm.resume') ?? 'null') as Kept | null; return k && Date.now() - k.t < 86_400_000 ? k : null } catch { return null }
}
type Rec = { played: number; won: number; hollow: number; hollowWon: number; last?: string; best?: number; games?: { t: number; won: boolean; hollow: boolean; day: number; id?: string }[] }
const record = (): Rec => { try { return { played: 0, won: 0, hollow: 0, hollowWon: 0, ...JSON.parse(localStorage.getItem('hm.record') ?? '{}') } } catch { return { played: 0, won: 0, hollow: 0, hollowWon: 0 } } }
let recorded = ''
function recordEnd() {
  const key = `${g.players.map(p => p.name).join()}:${g.day}:${g.winner}`
  if (mp && !mp.host && g.phase !== 'end') return
  if (recorded === key) return
  recorded = key
  const r = record(), won = (g.winner === 'hollow') === g.you.traitor
  r.played++; if (won) r.won++; if (g.you.traitor) { r.hollow++; if (won) r.hollowWon++ }
  r.last = `${won ? 'Won' : 'Lost'} as ${g.you.traitor ? 'Hollow' : 'a Keeper'} on day ${g.day}${g.sealed ? ', sealed on chain' : ''}`
  if (won) r.best = Math.min(r.best ?? 99, g.day)
  r.games = [{ t: Date.now(), won, hollow: g.you.traitor, day: g.day, ...(sealedT ? { id: sealedT.id } : {}) }, ...(r.games ?? [])].slice(0, 20) // your history; a sealed one links to its public record
  localStorage.setItem('hm.record', JSON.stringify(r)); localStorage.removeItem('hm.resume')
  if (acct) void fetch('/api/profile', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: acct.token, record: r }) }).catch(() => {})
}
// ---------------------------------------------------------------- Google sign-in and the lobby
type Acct = { token: string; key: string; profile: { name: string; picture?: string; record: Rec } }
type Gsi = { accounts: { id: { initialize(o: object): void; renderButton(el: HTMLElement, o: object): void; disableAutoSelect(): void } } }
const gsi = () => (window as unknown as { google?: Gsi }).google
let acct: Acct | null = null, acctAddr = '', gsiId: string | null = null
function signedIn(a: Acct, fresh: boolean) {
  acct = a; useAccountKey(a.key); acctAddr = new ethers.Wallet(a.key).address
  if (!myName) { myName = a.profile.name; localStorage.setItem('hm-name', myName) }
  if (a.profile.record.played > record().played) localStorage.setItem('hm.record', JSON.stringify(a.profile.record)) // another device played more
  playMode = 'quick'; clearTimeout(preT); pre = null // a table pre-sealed for the tab's own wallet is no longer yours
  if (fresh && sheet?.k === 'title') sheet.panel = 'lobby'
  render()
}
function signOut() {
  acct = null; acctAddr = ''; useAccountKey(null); localStorage.removeItem('hm.acct'); gsi()?.accounts.id.disableAutoSelect()
  clearTimeout(preT); pre = null
  if (sheet?.k === 'title') sheet.panel = null
  toast('Signed out. Your record stays with your Google account.')
}
async function googleIn(credential: string) {
  try {
    const r = await fetch('/api/auth/google', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ credential }) })
    const a = await r.json() as Acct & { error?: string }
    if (!r.ok) throw new Error(a.error ?? `sign-in failed (${r.status})`)
    localStorage.setItem('hm.acct', JSON.stringify(a)); signedIn(a, true)
  } catch (e) { toast(`Couldn’t sign in: ${plainErr(e)}`) }
}
queueMicrotask(() => { try { const a = JSON.parse(localStorage.getItem('hm.acct') ?? 'null') as Acct | null; if (a?.key) signedIn(a, false) } catch { /* a bad copy: sign in again */ } }) // once the whole module has loaded
void fetch('/api/auth/config').then(r => r.json()).then((c: { clientId: string | null }) => {
  gsiId = c.clientId
  if (!gsiId) return
  const sc = document.createElement('script'); sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true
  sc.onload = () => { gsi()?.accounts.id.initialize({ client_id: gsiId, callback: (r: { credential: string }) => void googleIn(r.credential) }); render() }
  document.head.appendChild(sc)
}).catch(() => {})
/** Google's own button, drawn into the title's slot whenever the title is redrawn. */
function gsiButton() { const el = document.getElementById('gsiSlot'), g = gsi(); if (el && g && !el.childElementCount) g.accounts.id.renderButton(el, { theme: 'filled_black', size: 'large', text: 'signin_with', shape: 'rectangular' }) }
function lobbyHTML() {
  const a = acct, r = record(), k = kept(), kg = k ? (JSON.parse(k.g) as { day: number; seats: number }) : null
  const name = myName || a?.profile.name || 'Guest', own = playMode === 'own' && ownAddr
  const wallet = own ? `Your own wallet <code>${ownAddr.slice(0, 6)}…${ownAddr.slice(-4)}</code>` : `Game wallet <code>${acctAddr.slice(0, 6)}…${acctAddr.slice(-4)}</code> · the house pays its gas`
  const pick = CAST.find(c => c[0] === myPick), me = pick ? sprite(pick[0], pick[1], 0, false, false).toDataURL() : ''
  const tab = (t: typeof lobbyTab, l: string) => `<button class="${lobbyTab === t ? 'on' : ''}" data-act="ltab" data-id="${['play', 'guest', 'set'].indexOf(t)}">${l}</button>`
  const opt = (act: string, cur: unknown, list: [unknown, string][]) => `<div class="tseg">${list.map(([v, l], i) => `<button class="${v === cur ? 'on' : ''}" data-act="${act}" data-id="${i}">${l}</button>`).join('')}</div>`
  const body = lobbyTab === 'guest' ? `
    <label class="tlname">Your name <input id="tname" maxlength="12" autocomplete="off" spellcheck="false" placeholder="sign here" value="${esc(myName)}"></label>
    <p class="tlbody">The guest you walk the castle as. The rest of the roster sits down as bots.</p>
    ${rosterHTML()}`
  : lobbyTab === 'set' ? `
    <div class="tset"><span>Music</span>${opt('prefMusic', musicMuted() ? 0 : 1, [[1, 'ON'], [0, 'OFF']])}</div>
    <div class="tset"><span>Music volume</span><input type="range" id="pvol" min="0" max="100" value="${Math.round(musicVolume() * 100)}"></div>
    <div class="tset"><span>Table talk<small>how much the bots speak</small></span>${opt('prefChat', prefs.chatter, [[10, 'LIVELY'], [4, 'QUIET'], [0, 'SILENT']])}</div>
    <div class="tset"><span>Text size</span>${opt('prefBig', prefs.big, [[false, 'NORMAL'], [true, 'LARGE']])}</div>
    <div class="tset"><span>Motion<small>calm turns off shakes and flashes</small></span>${opt('prefCalm', prefs.calm, [[false, 'FULL'], [true, 'CALM']])}</div>
    <div class="tset"><span>The Steward’s tour<small>plays while your table is sealed</small></span>${opt('prefTour', prefs.tour, [[false, 'FIRST GAME'], [true, 'EVERY GAME']])}</div>
    <div class="tset"><span>Wallet<small>${wallet}</small></span>${own ? '<button class="btn ghost small" data-act="walletOut">DISCONNECT</button>' : '<button class="btn ghost small" data-act="lobbyOwn">USE MY OWN</button>'}</div>
    ${a ? `<button class="tsignout" data-act="signOut">⏻ SIGN OUT OF GOOGLE</button>` : ''}`
  : `${kg ? `<button class="twaxbtn wide" data-act="resume"><span class="wseal">${ico('key', 24)}</span>RESUME · DAY ${kg.day}${k!.sealed ? ` · GAME #${esc(k!.sealed.id)}` : ''}</button>` : ''}
    <button class="tpick" data-act="partySolo"><b>${ico('candle', 24)} PLAY NOW</b><span>You and the house: bots fill every other chair.</span><em>SEALED ON CHAIN</em></button>
    <button class="tpick" data-act="partyHost"><b>${ico('key', 24)} HOST A TABLE</b><span>Get a four-letter code. Friends join with it; bots fill the empty chairs.</span></button>
    <div class="tpick tjoin"><b>${ico('door', 24)} JOIN A FRIEND</b><span>Type the code your host gave you.</span>
      <div class="tjrow"><input id="jcode" maxlength="4" autocomplete="off" spellcheck="false" placeholder="CODE" value="${esc(partyCode)}"><button class="btn small" data-act="partyJoin">JOIN ▸</button></div></div>`
  return `<div class="tletter tlobby">
    <span class="tlbroke">${ico('seal', 24)}</span>
    <p class="tlhead">HOLLOWMERE · YOUR LOBBY</p>
    <div class="tprof"><span class="tme">${me ? `<img src="${me}" alt="">` : esc(name.slice(0, 1).toUpperCase())}</span>
      <div><h2>${esc(name)}${a?.profile.picture ? `<img class="tgpic" src="${esc(a.profile.picture)}" referrerpolicy="no-referrer" alt="" title="Signed in with Google">` : ''}</h2><p class="small">${pick ? `Arriving as <b>${esc(pick[0])}</b>` : 'No guest chosen yet'} · ${a ? 'Google' : 'wallet'}</p></div>
      ${a ? `<button class="tout" data-act="signOut" title="Sign out">⏻</button>` : own ? `<button class="tout" data-act="walletOut" title="Disconnect wallet">⏻</button>` : ''}</div>
    <div class="tstats"><div><b>${r.played}</b><span>GAMES</span></div><div><b>${r.won}</b><span>WON</span></div><div><b>${r.hollow}</b><span>AS HOLLOW</span></div><div><b>${r.best ? `DAY ${r.best}` : '–'}</b><span>FASTEST WIN</span></div></div>${historyHTML(r)}
    ${r.last ? `<p class="tlast">Last game: ${esc(r.last)}</p>` : ''}
    <div class="ttabs">${tab('play', 'PLAY')}${tab('guest', 'YOUR GUEST')}${tab('set', 'SETTINGS')}</div>
    <div class="tbody">${body}</div>
    <div class="tlinks"><button data-act="tgo" data-id="2">THE CHRONICLE</button></div>
  </div>`
}
async function resumeGame() {
  const k = kept()
  if (!k) return toast('That game has gone cold. Start a new one.')
  try {
    const n = Game.load(k.g)
    if (k.sealed) {
      if (k.sealed.own && !ownSigner) { await connectWallet(); if (!ownSigner) return }
      playMode = k.sealed.own ? 'own' : 'quick'
      toast('Reopening your seat on chain…')
      const t = await joinSealed(k.sealed.id, k.sealed.contract, k.sealed.chainOf, n.seat, k.sealed.own ? ownSigner : null)
      t.dealt = n.players.map(p => p.traitor); t.key = k.sealed.key; t.runner = k.sealed.runner; sealedT = t; sealedLog.push(...k.log, `Game #${t.id}: you came back to your seat after a reload.`)
    }
    g = n; dayLeft = k.dayLeft; altarToday = k.altar
    if (k.room) { friendAddr.clear(); for (const [s, a] of k.room.friends) friendAddr.set(s, a); hostRoom(k.room.code, true); for (const s of g.humans) if (s !== g.seat) holdSeat(s) } // friends knock again and get their own seats back
    scene.actors.clear(); sheet = null; $('sheet').classList.remove('entering'); stage = ''
    sync(); watch(); hideToast()
  } catch (e) { toast(`Couldn’t reopen that game: ${plainErr(e)}`) }
}
let shareT = 0
// the Séance: earned by a perfect Dungeon séance (once a game, sealed games), asked in the Dungeon and answered in your notes, so no table timer cuts it off
let seanceHeld = false, seancePicks = new Set<number>(), seanceFrom: Sheet | null = null
/** Makes `live` look like `next` while keeping every node that did not change (so images don't reload and pops don't replay). */
function morph(live: Element, next: Element, root = true) {
  if (!root) { // the container itself keeps its own id and class
    for (const { name } of [...live.attributes]) if (!next.hasAttribute(name)) live.removeAttribute(name)
    for (const { name, value } of [...next.attributes]) if (live.getAttribute(name) !== value) live.setAttribute(name, value)
  }
  const a = [...live.childNodes], b = [...next.childNodes]
  b.forEach((n, i) => {
    const o = a[i]
    if (!o) return live.appendChild(n)
    if (o.nodeType === 3 && n.nodeType === 3) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return }
    if (o instanceof Element && n instanceof Element && o.tagName === n.tagName && o.tagName !== 'CANVAS' && o.tagName !== 'VIDEO') { if (o.outerHTML !== n.outerHTML) morph(o, n, false); return }
    live.replaceChild(n, o)
  })
  for (const o of a.slice(b.length)) o.remove()
}
const feedHtml = new WeakMap<Element, string>() // each chat line's markup as built, to tell a new line from a changed feed
function share() {
  if (!mp?.host || shareT) return
  const looks = [...picks].map(([s, c]) => [g.players[s].name, c]).concat(myPick ? [[g.players[0].name, myPick]] : [])
  shareT = window.setTimeout(() => { shareT = 0; if (mp) for (const [net, seat] of mp.peers) mp.net.send({ t: 'state', to: net, s: g.forSeat(seat), clock: dayLeft, looks }) }, 60)
}
const HOLD_SECS = 60
const holding = new Map<number, number>() // host: seats held for a friend whose line dropped
let hostGone = 0 // guest: waiting for a host who dropped
/** A friend gone from a sealed game. Mid-night, their blank counts as their move first (the runner sends the same blank on
 *  chain): leaving ends the night at once, and without it the castle had no verdict to check the chain's against. */
function awaySeat(seat: number) {
  if (g.phase === 'night' && !friendNight.has(seat)) { friendNight.set(seat, { move: { blade: null }, guard: false }); primeNight() }
  g.goAway(seat)
}
function holdSeat(seat: number) {
  clearTimeout(holding.get(seat))
  holding.set(seat, window.setTimeout(() => {
    holding.delete(seat)
    if (!mp?.host || [...mp.peers.values()].includes(seat) || !g.humans.includes(seat)) return
    toast(`${g.players[seat].name} hasn’t come back. A bot keeps their seat${sealedT ? ' (blank on chain)' : ''} until they do.`)
    if (sealedT) awaySeat(seat); else g.drop(seat)
    remotes(); sync(); share(); watch()
  }, HOLD_SECS * 1000))
}
function onNet(m: Msg) {
  if (!mp) return
  if (String(m.t).startsWith('rtc-')) { void talkMsg(m); return }
  if (m.t === 'talk' && typeof m.s === 'number') { if (m.on) speaking.add(m.s); else speaking.delete(m.s); if (g.phase === 'table') render(); return }
  if (m.t === 'pos' && typeof m.s === 'number' && typeof m.x === 'number' && typeof m.y === 'number') { if (!mp.host || mp.peers.get(String(m.from)) === m.s) scene.remotePos.set(m.s, { x: m.x, y: m.y }); return } // break-test: only your own figure
  const from = String(m.from)
  if (m.t === 'tchat' && typeof m.s === 'number' && typeof m.text === 'string' && m.day === g.day) { // a line said at the Round Table
    if (mp.host && mp.peers.get(from) !== m.s) return // shortcut: only the host checks the seat; a guest trusts the relay. Sign lines if that bites.
    if (sheet?.k === 'murmurs' && m.s !== g.seat) { sheet.said.push({ who: m.s, text: m.text.slice(0, 200), h: m.h === true }); render() }
    return
  }
  // a barred door, from whoever dropped it (bots' bars come from the host): every screen nails the same planks
  if (m.t === 'bar' && Array.isArray(m.tiles) && typeof m.secs === 'number' && (mp.host ? mp.peers.has(from) : from === mp.hostId)) { scene.applyBar(m.tiles.filter(Number.isInteger) as number[], Math.min(30, m.secs)); return }
  if (mp.host) {
    if (m.t === 'hello') {
      let seat = mp.peers.get(from)
      const addr = typeof m.addr === 'string' ? m.addr.toLowerCase() : '', taken = new Set(mp.peers.values())
      const owns = () => { try { return typeof m.sig === 'string' && ethers.verifyMessage(helloMsg(mp!.code, from), m.sig).toLowerCase() === addr } catch { return false } }
      const back = seat === undefined && addr && owns() ? [...friendAddr].find(([s, a]) => a.toLowerCase() === addr && !taken.has(s))?.[0] : undefined
      if (back !== undefined && g.phase !== 'lobby') { // a friend came back (a reload, a lost connection): their own seat, their own chain seat
        clearTimeout(holding.get(back)); holding.delete(back)
        g.rejoin(back); mp.peers.set(from, seat = back)
        toast(`${g.players[back].name} is back at the table.`)
        mp.net.send({ t: 'seat', to: from, seat })
        if (sealedT) mp.net.send({ t: 'sealed', to: from, id: sealedT.id, contract: sealedT.contract, chainOf: sealedT.chainOf, me: seat, runner: sealedT.runner })
        remotes(); sync(); share(); return render()
      }
      if (seat === undefined && g.phase !== 'lobby') return mp.net.send({ t: 'started', to: from }) // the game began without them
      if (seat === undefined) {
        const s = g.join(String(m.name ?? ''), String(m.pick ?? ''))
        if (s === null) return mp.net.send({ t: 'full', to: from })
        mp.peers.set(from, seat = s)
        if (typeof m.addr === 'string' && ethers.isAddress(m.addr)) friendAddr.set(s, m.addr)
        if (typeof m.pick === 'string') { picks.set(s, m.pick); setLook(g.players[s].name, m.pick); const c = CAST.find(x => x[0] === m.pick); if (c) g.players[s].color = c[1] }
        toast(`${g.players[s].name} sat down at the table.`)
      }
      mp.net.send({ t: 'seat', to: from, seat })
      remotes(); sync(); share(); render()
    } else if (m.t === 'act' && GUEST_OPS.has(String(m.op)) && Array.isArray(m.args)) {
      const seat = mp.peers.get(from)
      if (seat === undefined || !ownSeat(String(m.op), m.args, seat)) return
      if (m.op === 'night' && m.move && typeof m.move === 'object') { friendNight.set(seat, { move: m.move as NightMove, guard: m.guard === true }); primeNight() }
      try { g.as(seat, () => (g[m.op as keyof Game] as unknown as (...a: unknown[]) => unknown).apply(g, m.args as unknown[])) }
      catch { /* a stale or invalid move: the state we send back corrects their copy */ }
      share(); watch()
    } else if (m.t === 'role' && mp.peers.has(from) && typeof m.hollow === 'boolean' && sealedT) {
      // shortcut: the host's tab runs the whole game, so it needs each friend's role; the chain's verdicts still decide everything
      sealedT.dealt[mp.peers.get(from)!] = m.hollow; rolesIn?.()
    } else if (m.t === 'bell' && mp.peers.has(from) && g.phase === 'explore') {
      const v = g.bellVotes(1 - dayLeft / dayLen())
      if (v.yes >= v.need || !g.players[mp.peers.get(from)!].alive) callTable()
    } else if (m.t === 'resync' && mp.peers.has(from)) { share()
    } else if (m.t === 'bye' && mp.peers.has(from)) { // a friend chose to leave: no hold
      const seat = mp.peers.get(from)!
      mp.peers.delete(from); clearTimeout(holding.get(seat)); holding.delete(seat)
      toast(`${g.players[seat].name} left the game. A bot keeps their seat.`)
      if (g.phase === 'lobby') { friendAddr.delete(seat); picks.delete(seat); g.leave(seat) } else if (sealedT) awaySeat(seat); else g.drop(seat)
      remotes(); sync(); share(); watch()
    } else if (m.t === 'gone' && mp.peers.has(from)) {
      const seat = mp.peers.get(from)!, name = g.players[seat].name
      mp.peers.delete(from)
      if (g.phase === 'lobby') { toast(`${name} left. A bot takes the chair.`); friendAddr.delete(seat); picks.delete(seat); g.leave(seat); remotes(); sync(); share(); return watch() }
      // play-test: a reload or a dropped line lost the seat for good. Hold it a minute; after that a bot plays it (blank on chain)
      toast(`${name} lost their connection. Their seat is held for ${HOLD_SECS} seconds.`)
      holdSeat(seat); remotes(); sync(); render()
    }
  } else {
    if (m.t === 'host' && from !== mp.hostId) { if (!hostGone) return; mp.hostId = from; sayHello() } // the host is back in a new tab: knock again (only while the host is gone: any member can send 'host')
    if (from === mp.hostId) { clearTimeout(hostGone); hostGone = 0 }
    if (m.t === 'seat' && m.to === mp.net.id && typeof m.seat === 'number' && (!mp.hostId || from === mp.hostId)) { mp.seat = m.seat; mp.hostId = from; scene.actors.clear() } // only the host seats you: any member could send 'seat'
    else if (m.t === 'state' && typeof m.s === 'string' && mp.seat >= 0 && from === mp.hostId) { if (Array.isArray(m.looks)) for (const [n, c] of m.looks as [string, string][]) setLook(String(n), String(c)); load(m.s, m.clock) }
    else if (m.t === 'sealed' && m.to === mp.net.id && typeof m.id === 'string' && Array.isArray(m.chainOf)) void friendSeal(m.id, String(m.contract), (m.chainOf as unknown[]).map(Number), typeof m.runner === 'string' ? m.runner : undefined)
    else if (m.t === 'clock' && typeof m.clock === 'number') dayLeft = m.clock
    else if (m.t === 'sealing' && from === mp.hostId && !sealing && !sealedT) { sealing = { what: 'table', done: [], t0: Date.now(), notes: [] }; startTour(); tourSkipped = true; sheet = null; render() }
    else if (m.t === 'sealfail' && from === mp.hostId) { sealing = null; stopTour(); sheet = { k: 'title', panel: 'room' }; toast('The table didn’t seal. The host will try again.'); render() }
    else if (m.t === 'full') { toast('That table is full of people already.'); leaveRoom() }
    else if (m.t === 'ended' && from === mp.hostId) { toast('The host ended the game.'); leaveRoom(); sheet = { k: 'title', panel: known() ? 'lobby' : 'mode' }; render() }
    else if (m.t === 'started' && m.to === mp.net.id) { toast('That game has already begun. Ask the host to call you for the next one.'); leaveRoom(); sheet = { k: 'title', panel: known() ? 'lobby' : 'mode' }; render() }
    else if (m.t === 'gone' && from === mp.hostId) { // the host's line dropped, or they reloaded: wait for them a while
      toast(`The host lost their connection. Waiting ${HOLD_SECS * 2} seconds for them…`)
      clearTimeout(hostGone); hostGone = window.setTimeout(() => { toast('The host never came back. The game is over.'); leaveRoom(); sheet = { k: 'title', panel: known() ? 'lobby' : 'mode' }; render() }, HOLD_SECS * 2000)
    }
  }
}
/** A guest takes the host's latest game as its copy. */
function load(s: string, clock: unknown) {
  const old = g, n = Game.load(s)
  n.view(mp!.seat)
  g = n
  if (n.phase !== 'lobby' && (sheet?.k === 'title' || sealing?.what === 'table')) { sealing = null; stopTour(); sheet = null; $('sheet').classList.remove('entering') }
  if (typeof clock === 'number') dayLeft = clock
  if (old.day === n.day && n.phase === 'explore') { // what the bells did since our last copy
    for (const c of n.log.candles) if (c.state !== 'lit' && old.log?.candles.find(k => k.room === c.room)?.state === 'lit') scene.dropCandle(c.room)
    if (n.bell > old.bell) bellToast(n.log.candles.filter(c => c.state !== 'lit' && c.bell !== undefined && c.bell >= old.bell).length)
    strikesTick() // a friend's or a bot's strike: the body and the scream reach this screen too
  }
  remotes(); sync(); watch()
}
function remotes() { scene.remote = new Set(g.humans.filter(h => h !== g.seat)) }
let clockT = 0
function hostRoom(code = newCode(), resumed = false) {
  mp = { code, host: true, seat: 0, net: joinRoom(code, onNet, () => mp?.net.send({ t: 'host' })), peers: new Map() } // 'host' on every (re)connection: guests knock again
  if (!resumed) { g.players[0].name = myName || 'Host'; practice = null; sealedOn = true }
  history.replaceState(null, '', `?room=${code}`)
  clockT ||= window.setInterval(() => { if (mp?.host && g.phase === 'explore') mp.net.send({ t: 'clock', clock: dayLeft }) }, 1000)
}
/** What a returning friend signs: their seat goes back only to the wallet that owns it (an address alone is public on chain). */
const helloMsg = (code: string, id: string) => `Hollowmere room ${code}: seat for ${id}`
function sayHello() {
  const net = mp?.net
  if (net && !mp!.host) void tabWallet(playMode === 'own' ? ownSigner : null).then(async w => net.send({ t: 'hello', name: myName || 'Guest', pick: myPick, addr: w.address, sig: await w.signMessage(helloMsg(net.code, net.id)) }))
}
function joinCode(code: string) {
  if (!/^[A-Z]{4}$/.test(code)) return toast('A room code is four letters.')
  const net = joinRoom(code, onNet, () => sayHello()) // knock on every (re)connection: after a dropped line the host knows you by your wallet
  mp = { code, host: false, seat: -1, net, peers: new Map() }
  if (playMode !== 'own') sessionStorage.setItem('hm.room', code) // your own wallet needs a click to reconnect, so no auto-knock
  history.replaceState(null, '', `?room=${code}`)
  toast(`Knocking at room ${code}…`)
}
function leaveRoom() {
  mp?.net.close(); mp = null; sessionStorage.removeItem('hm.room'); talkClose(); speaking.clear(); friendAddr.clear(); picks.clear(); party = 'solo'
  scene.remote.clear(); scene.remotePos.clear()
  history.replaceState(null, '', location.pathname)
  act('again', 0)
}
const guest = () => !!mp && !mp.host
let lastPos = 0
/** Send where you stand to the others, a few times a second while you move. */
function sendPos() {
  if (!mp || mp.seat < 0 || !scene.me || performance.now() - lastPos < 200) return
  lastPos = performance.now()
  mp.net.send({ t: 'pos', s: g.seat, x: Math.round(scene.me.x), y: Math.round(scene.me.y) })
}
/** Screens follow the game's phase: whoever (or whatever) moved it on, each screen plays the change once. */
let stage = ''
function watch() {
  const now = `${g.day}:${g.phase}`, was = stage
  if (now === stage) return render()
  stage = now
  if (g.phase === 'explore') return dayVisuals()
  if (g.phase !== 'table') { talk(false); speaking.clear(); micLatch = false }
  if (g.phase === 'table') { if (mp && g.humans.length > 1 && !talkReady()) void talkOpen(mp.net).catch(() => toast('No microphone: you can still type at the table.')); return tableVisuals() }
  if ((g.phase === 'night' || (g.phase === 'end' && was.endsWith('table'))) && sheet?.k !== 'reveal') { sheet = { k: 'reveal', out: g.log.banished !== null ? g.players[g.log.banished] : null }; sync() }
  if (g.phase === 'end') recordEnd()
  if (g.phase === 'end' && sealedT && !sealedTruth && !chronicling) { chronicling = true; proofs.set('roles', 'sealing'); const t = sealedT; void chainQ.then(() => sealedChronicle(t)).then(r => { sealedTruth = r; proofs.set('roles', r.every((h, i) => h === g.players[i].traitor) ? 'ok' : 'fail'); render() }, () => { chronicling = false }) } // after the chain catches up
  if (g.phase === 'breakfast' || (g.phase === 'end' && was.endsWith('night'))) return toBreakfast()
  render()
}
type Sheet =
  | { k: 'finding'; f: Finding }
  | { k: 'task'; room: Area; play: RoomGame; target?: number; tries?: number }
  | { k: 'mission'; game: Mini; sabotage: boolean }
  | ({ k: 'missionDone' } & MissionResult)
  | { k: 'dark' } | { k: 'bell' } | { k: 'shop' } | { k: 'board' } | { k: 'plaque' } | { k: 'lift'; from: Link } | { k: 'chamber' } | { k: 'altarDay' }
  | { k: 'murmurs'; m?: ReturnType<Game['testimony']>; said: { who: number; text: string; q?: string; c?: string; h?: boolean }[]; peek: { who: number; target: number | null } | null; seal?: boolean; mode: 'accuse' | 'defend' | 'evidence' | null; askWho: number | null; myAl?: string[] }
  | { k: 'redLetter'; open: boolean; night?: boolean } | { k: 'slate' } | { k: 'reveal'; out: Player | null } | { k: 'nightChoice' } | { k: 'vigil' } | { k: 'follow' } | { k: 'seance' } | { k: 'seanceSent'; n: number; any?: boolean } | { k: 'hollowPick'; card: 'silence' | 'recruit' | 'forge' | 'listen' | 'plant' } | { k: 'recruitLetter' } | { k: 'nightQuiet' } | { k: 'altar' }
  | { k: 'walkDone'; saw: number[]; seen: boolean } | { k: 'ghost' } | { k: 'haunt' } | { k: 'wait'; what: 'slates' | 'night' } | { k: 'halt'; why: string } | { k: 'fake'; room: Area } | { k: 'title'; panel: 'mode' | 'guest' | 'setup' | 'room' | 'lobby' | null }
let sheet: Sheet | null = { k: 'title', panel: null } // the title screen comes first; PLAY opens the lobby
let letterOpen = false
let chronicle = false
let dayLeft = DAY_SECONDS
let bellWarned = '' // the day:bell whose 10-second warning already sounded
let walkLeft = 0
let pages = 0
let busy = false // an animation is playing before a card opens
let walkSaw: number[] = [], walkEar = false, cloaks = 0 // walkEar: you reached the Turret door tonight
let walkSeen = false
let drawerTab: 'clues' | 'board' | 'guests' | 'items' | 'menu' = 'clues'
let quitArm = 0 // leaving takes two taps
const marks = new Map<number, number>() // your own tags: 0 none, 1 trust, 2 suspect
const MARK = ['', '✓', '?']

const app = document.querySelector<HTMLDivElement>('#app')!
app.innerHTML = `
<div class="game" id="game">
  <canvas id="cv"></canvas>
  <header class="hud">
    <div class="logo">HOLLOWMERE</div>
    <div id="stats" class="stats"></div>
    <div class="tabs small">
      <button id="tasksBtn" class="tab">${ico('chest', 16)} <span class="tl">TASKS</span></button>
      <button id="mapBtn" class="tab">${ico('map', 16)} <span class="tl">MAP</span></button>
      <button id="book" class="tab">${ico('book', 16)} <span class="tl">NOTES</span></button>
      <button id="itemsBtn" class="tab">${ico('shield', 16)} <span class="tl">ITEMS</span></button>
      <button id="menuBtn" class="tab" aria-label="Menu">${ico('seal', 16)} <span class="tl">MENU</span></button>
    </div>
  </header>
  <div id="hint" class="hint"></div>
  <button id="use" class="btn use" hidden></button>
  <div id="kp" class="kp" hidden></div>
  <div id="alarm" class="alarm" hidden></div>
  <aside id="drawer" class="drawer" hidden><div id="drawerIn"></div></aside>
  <div id="mapView" class="mapview" hidden>
    <div class="maptop"><div class="tabs" id="mapTabs"></div><button class="btn small" id="mapClose">CLOSE · M</button></div>
    <canvas id="mapCv"></canvas>
    <div class="maplegend" id="mapLegend"></div>
  </div>
  <div id="sheet" class="backdrop" hidden><div id="sheetIn" class="sheet"></div></div>
  <div id="toast" class="toast"></div>
  <button id="musicBtn" class="soundbtn ${musicMuted() ? 'off' : ''}" aria-label="Music on or off" title="Music on / off"><i>♪</i><span>${musicMuted() ? 'OFF' : 'ON'}</span></button>
  <div id="roomCard" class="roomcard"><b></b><i></i></div>
  <div id="tarot" class="tarot" hidden><div class="tcard"><div class="tback"></div><div class="tface"><em></em><b></b><i></i></div></div></div>
</div>`

const $ = (id: string) => document.getElementById(id)!
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const initials = (p: Player) => p.isYou ? 'YOU' : p.name.slice(0, 2).toUpperCase()
const token = (p: Player, cls = '') => `<span class="token ${cls} ${p.alive ? '' : 'dead'}" style="--c:${p.color}" title="${esc(p.name)}">${initials(p)}</span>`
const faces = new Map<string, string>()
/** A guest's pixel portrait (whole body, or just head and shoulders) as an <img>, cut from their walking sprite. */
const face = (p: Player, cls = '', head = false) => {
  const k = `${p.name}|${p.color}|${head}`
  let u = faces.get(k)
  if (!u) {
    const src = sprite(p.name, p.color, 0, false, false), cv = document.createElement('canvas')
    cv.width = src.width; cv.height = head ? 16 : src.height
    cv.getContext('2d')!.drawImage(src, 0, 0); u = cv.toDataURL(); faces.set(k, u)
  }
  return `<img class="face ${head ? 'head' : ''} ${cls} ${p.alive ? '' : 'dead'}" src="${u}" alt="${esc(p.name)}">`
}
/** The castle's task bar: big, gold and glowing under the HUD. When it rises, coins fly from you into it. */
let barShown = -1
function castleBar() {
  let el = document.getElementById('cbar')
  const on = !!g.day && g.phase !== 'lobby' && g.phase !== 'end' && sheet?.k !== 'title' && !sealing && !['murmurs', 'slate', 'reveal', 'haunt', 'letter'].includes(sheet?.k ?? '') // the table shows its own %; the bar sat over its tabs
  if (!el) { el = document.createElement('div'); el.id = 'cbar'; el.innerHTML = '<span class="cblabel">THE CASTLE’S BAR</span><div class="cbtrack"><b></b><i></i></div><span class="cbpct"></span>'; document.body.append(el) }
  el.hidden = !on
  if (!on) return
  const pct = g.barPct
  ;(el.querySelector('.cbtrack b') as HTMLElement).style.width = pct + '%'
  el.querySelector('.cbpct')!.textContent = pct + '%'
  el.classList.toggle('full', pct >= 100)
  if (barShown >= 0 && pct > barShown) coinsTo(el, Math.min(8, 2 + Math.round((pct - barShown) / 3)))
  barShown = pct
}
function coinsTo(el: HTMLElement, n: number) {
  const to = el.querySelector('.cbtrack')!.getBoundingClientRect(), tx = to.left + to.width * g.barPct / 100, ty = to.top + to.height / 2
  for (let i = 0; i < n; i++) {
    const c = document.createElement('i'); c.className = 'flycoin'
    const sx = innerWidth / 2 + (Math.random() - 0.5) * 60, sy = innerHeight / 2 - 30 + (Math.random() - 0.5) * 30
    c.style.left = sx + 'px'; c.style.top = sy + 'px'; document.body.append(c)
    c.animate([{ transform: 'translate(0,0) scale(1)' }, { transform: `translate(${(tx - sx) * 0.4}px, ${(ty - sy) * 0.4 - 80}px) scale(1.3)`, offset: 0.45 }, { transform: `translate(${tx - sx}px, ${ty - sy}px) scale(.6)` }],
      { duration: 900 + i * 70, delay: i * 90, easing: 'cubic-bezier(.4,0,.6,1)', fill: 'forwards' }).onfinish = () => { c.remove(); el.classList.remove('gain'); void el.offsetWidth; el.classList.add('gain') }
  }
}
const roleOf = (p: Player) => p.traitor ? '<b class="red">HOLLOW</b>' : '<b class="gold">KEEPER</b>'
const partnerLine = () => {
  if (!g.partners().length) return 'none. You walk alone.'
  if (!living().length) return 'all of them are gone. You walk alone now.'
  const hooded = g.partners().filter(p => !g.known.has(p.id) && p.alive)
  return [...g.knownPartners().map(p => token(p, 'xs') + ' ' + esc(p.name) + (p.alive ? '' : ' ✝')), ...hooded.map(p => `the hooded ${esc(g.sigil.get(p.id) ?? '')}`)].join(', ')
}
const TABLE_MODES = ['accuse', 'defend', 'evidence'] as const
const QUESTIONS = [['where', 'Where were you this morning?'], ['suspect', 'Who do you suspect?'], ['vote', 'Why did you vote that way?']] as const
// lines the AI voice has restyled, by original text; a written line shows until (unless) one arrives
const spoken = new Map<string, string>()
function voiced(who: number, text: string, table: string[], must = '', context = '') {
  const p = g.players[who]
  if (p.isYou || spoken.has(text)) return spoken.get(text) ?? text
  voice({ name: p.name, hollow: p.traitor, diary: g.diary(who), table, line: text, must, context }, g.players.filter(q => q.alive || q.name === must).map(q => q.name)).then(l => { // play-tests: bots blamed guests days after they were gone
    if (!l) return
    spoken.set(text, l)
    if (sheet?.k === 'murmurs') render()
  })
  return text
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
const nm = (id: number) => g.players[id].isYou ? 'You' : g.players[id].name
const label = (s: string) => `<div class="label">${s}</div>`

// ---------------------------------------------------------------- the world

const scene = new Scene($('cv') as HTMLCanvasElement, mulberry32(Date.now() >>> 1))
if (import.meta.env.DEV) Object.assign(window, { scene }) // handy in the console: scene.me.x = …
const openFloor = (f: number) => g.day > 0 && FLOOR_DAY[f] <= g.day && f !== g.log?.lockedFloor
const dayAccess = (secret: boolean): Access => ({ open: f => f === 1 || openFloor(f), secret })
const nightAccess = (secret: boolean): Access => ({ open: () => true, secret })
function setAccess() {
  const y = g.you
  const secret = y.traitor || g.items.key || scene.ghost
  scene.access = scene.night || scene.ghost ? nightAccess(secret) : dayAccess(secret)
  scene.botAccess = id => (scene.night ? nightAccess : dayAccess)(g.players[id].traitor)
  scene.taskAt = (id, area) => { // bots work the station of nearly every task room they enter; a Hollow fakes it the same way. Only a Keeper's work lights the three visual rooms
    if (!ROOM_GAMES[area] || !ROOM[area]?.prop || g.phase !== 'explore' || Math.random() > 0.85) return null
    const p = ROOM[area].prop, x = (p.x + p.w / 2) * T, y = (p.y + p.h) * T + T * 0.5
    if (solidAt(x, y, ALL_ACC)) return null
    return { x, y, px: x, py: (p.y + p.h) * T, pw: p.w * T, real: VISUAL.has(area) && !g.players[id].traitor }
  }
}

scene.usable = (r: Area) => {
  if (scene.ghost) return g.phase === 'explore' && r === 'hall'
  if (g.phase === 'explore' && g.you.alive) {
    if (r === 'hall' || r === 'entrance' || r === 'landing0' || r === 'landing2' || r === 'landing3') return true
    if (r === 'garden') return !g.wished
    if (r === 'turret') return g.you.traitor
    return isRoom(r) && (r === 'wing' || taskList.includes(r)) && g.canSearch(r) && !(r === 'chapel' && g.day >= 3 && g.torches < 2)
  }
  return r === 'turret' && g.phase === 'night' && g.you.alive && g.you.traitor
}
scene.onUse = useProp
scene.onNear = (r: RoomDef | null) => {
  const b = $('use') as HTMLButtonElement
  b.hidden = !r
  if (r) b.innerHTML = `${ico(r.icon, 16)} ${esc(r.prop.verb)}`
}
// castle staff and creatures: they only ever repeat what is public
const pickOne = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)]
scene.guestLine = (id, to) => g.chat(id, to)
scene.npcLine = n => {
  const board = g.phase === 'explore' ? g.bellBoard() : []
  const out = g.players.filter(p => !p.alive && p.out).sort((a, b) => b.out!.day - a.out!.day)[0]
  switch (n.kind) {
    case 'steward': {
      const seen = g.phase === 'explore' ? g.bots.filter(p => g.log.visits[p.id].length) : []
      const p = seen.length ? pickOne(seen) : null
      if (p && Math.random() < 0.5) return `I saw ${p.name} heading for the ${ROOM_NAME[g.log.visits[p.id][0]]} this morning.`
      return pickOne([`${g.alive.length} guests still sleep under this roof.`, 'The bell rings at dusk. Do not keep the table waiting.',
      'The back stair by the kitchen? Servants only. Mind the dark.', 'The lift is old. Pull the lever and be patient.',
      out ? `We lost ${out.name}. ${out.out!.how === 'banished' ? 'The table decided.' : 'A dreadful business.'}` : 'Welcome to Hollowmere.'])
    }
    case 'maid': {
      const busy = board.sort((a, b) => b.n - a.n)[0]
      return pickOne([busy ? `Busy day in the ${ROOM_NAME[busy.room]}. ${busy.n} pairs of boots, I counted.` : 'Nobody has touched a thing today.',
        'I heard a door creak on the tower stair last night.', 'Someone left sheets in the laundry chute again. It drops straight to the wine cellar!', `It’s ${g.temperature} degrees out on the Loggia. Colder every day.`])
    }
    case 'scullion': return pickOne(['Psst. The back stair in the kitchen goes down to the cellars.', 'There is a ladder in the well. Comes up in the old tunnels.', 'Cook says the ice house never melts. Creepy.', 'Want to know a secret? So do I.'])
    case 'watchman': return pickOne(['Quiet night on the walls.', g.phase === 'explore' ? `From up here I count ${g.log.candles.filter(c => c.state === 'lit').length} ritual candles still burning.` : 'From up here I can see every candle in the castle.', 'Somebody always forgets the turret door is locked.'])
    case 'cat': return n.name === 'Sir Purrcival' ? pickOne(['Mrrp. *clink*', 'He sits on your boot. In full chainmail.', 'Prrr… *clank*']) : pickOne(['Mrrp.', 'Prrrr…', 'Mew?'])
    case 'hound': return pickOne(['Huff.', '*sniff sniff*', '*thump thump* (tail)'])
    case 'ghost': return pickOne(['I was the first to sit at that table… and the first to be chosen.', 'The Turret remembers every name.', 'Cold hands, warm candles. Look where the wax drips.', 'Do not trust a quiet friend.'])
    // the newer staff: flavour, lore, and a little public information each
    case 'cook': return pickOne([`I set ${g.alive.length} places tonight. I used to set more.`, 'Taste this. No? Suit yourself.', 'Somebody keeps stealing candles from my pantry.',
      'The stew is fine. The water is the problem. It tastes of the lake.', out ? `${out.name} never finished their soup. I kept the bowl.` : 'Eat while you can, dear.'])
    case 'gardener': return pickOne(['The roses only bloom when somebody is lying.', 'Rain again. The lake gains a hand a day.', `${g.temperature} degrees. Frost on the knight's gauntlet by morning.`,
      'Leave a rose in the knight’s hand. He remembers who is kind.', 'I buried the last lord’s dog under that bush. Good dog.'])
    case 'archivist': return pickOne([`${pages ? `You have found ${pages} of the lord’s pages.` : 'The lord’s diary was torn up and scattered.'} There are seven in all.`, 'Shh. The books are listening.',
      'The ledger never lies. People do.', 'A bookcase in the library is not a bookcase. I have said too much.', 'Ink, wax, ash. Every Hollow leaves one of the three.'])
    case 'chaplain': return pickOne(['Light a candle for the drowned.', out ? `I said the words over ${out.name}. Nobody else came.` : 'The chapel is empty. It is always empty.',
      'Confession is open, though nobody uses it. Except to hide.', 'The crypt has more tombs than the castle had lords. Think on that.', 'The Hollow cannot pray. Watch who leaves before the hymn.'])
    case 'smith': return pickOne(['Mind the anvil. Mind the edges.', 'A blade is honest. Pity about the hand that holds it.', 'I fixed the turret lock myself. Somebody has a second key.',
      g.chapter === 1 ? `The Hoard has ${g.hoard} of ${g.fare} gold. The ferryman won’t row for less.` : 'Armour won’t save you at that table.'])
    case 'astronomer': return pickOne(['The stars do not move over Hollowmere. Strange, no?', 'From the tower you can count every candle in the castle.', 'A comet tonight. Somebody will not see the morning.',
      'The clock runs slow when the Hollow are near. Or I wound it wrong.', `Day ${g.day}. The sky has been the same colour all week.`])
    case 'ferryman': return pickOne(g.chapter === 1 ? [`My fare is ${g.fare} gold. Fill the Hoard and I row you out.`, `${g.hoard} in the Hoard. Not yet.`, 'The water is patient. So am I.']
      : ['I brought seven across. I will take fewer back.', 'The tunnels reach the jetty. Mostly.', 'Nobody pays the ferryman twice.'])
    case 'wizard': return pickOne(['No, I will not be on time.', 'A wizard is never late. I, however, often am.', 'Mind the staff. It bites.', 'I came for the stars. I stayed for the soup.',
      'There is a stove up in the garret. Sit. Rest. Do it for the lore.', 'The cards in the observatory never lie. They exaggerate.'])
    case 'reaper': return pickOne(['Mort. Castle staff, like the cook: I collect the dead, I never choose them. Talk to the staff, they hear things.', 'Relax. I am on my break.', 'Not you. Not today.', 'The coffee here is terrible. Like the company.', 'I only collect. Somebody else chooses.',
      g.alive.length < g.players.length ? `${g.players.length - g.alive.length} so far. Busy week.` : 'Quiet week. I like quiet weeks.'])
    case 'boy': return pickOne(['Is it still raining up there?', 'They put me in the cellar so I would not see the water come in.', 'Count the casks. One is hollow. Like them.', 'Play with me? No? Nobody plays.'])
  }
}
scene.onNpcCatch = n => {
  if (!scene.nightWalk || walkLeft <= 1) return // already being marched back
  scene.flash('#ffd27a'); scene.shake(5)
  toast(`The ${n.name} catches you out of bed and marches you back to your room.`)

  walkLeft = Math.min(walkLeft, 0.8)
}
scene.onHide = (spot, inSpot) => {
  if (scene.near) return
  const b = $('use') as HTMLButtonElement
  b.hidden = !spot
  if (spot) b.innerHTML = inSpot ? `${ico('eye', 16)} Come out` : `${ico('eye', 16)} Hide ${esc(spot)}`
  if (inSpot) toast(`You hide ${spot}. Nobody can see you until you move.`)
}
const moodSeen = new Set<string>()
let lastHere: Area | null = null
let bellAt: { day: number; at: string[] } = { day: 0, at: [] } // where you stood when each bell rang today ('hall' = hall, wing or a corridor)
// ---------------------------------------------------------------- curios, lore, the gnome, the cards
const lore = new Set<string>() // stories you've heard: DO IT FOR THE LORE
let gnomes = 0
function titleCard(title: string, sub: string) {
  const rc = $('roomCard'); rc.firstChild!.textContent = title; rc.lastChild!.textContent = sub
  rc.classList.remove('show'); void rc.offsetWidth; rc.classList.add('show')
}
function learn(id: string, text: string) {
  const fresh = !lore.has(id); lore.add(id)
  toast(text + (fresh ? `  · LORE ${lore.size}/${STORIES.length + 4}` : ''))
  if (fresh) { scene.floatText(scene.me.x, scene.me.y - 50, '+LORE', '#c9a0e8'); render() }
}
scene.onCurio = c => {
  if (scene.near) return
  const b = $('use') as HTMLButtonElement
  b.hidden = !c
  if (c) b.innerHTML = `${ico(c.id.startsWith('cat') ? 'heart' : 'star', 16)} ${esc(c.verb)}`
}
scene.onUseCurio = c => {
  if (c.id.startsWith('cat:')) {
    const cat = scene.petCat(Number(c.id.slice(4)))
    if (cat) toast(`You pet ${cat.name}. ${cat.name === 'Sir Purrcival' ? 'He clinks happily' : 'She purrs'} and follows you for a while. Cats keep quiet for friends.`)
    return
  }
  const first = !scene.curioUsed.has(c.id)
  scene.curioUsed.add(c.id)
  switch (c.id) {
    case 'reader': { const i = STORIES.findIndex((_, k) => !lore.has(`story${k}`)), k = i < 0 ? Math.floor(Math.random() * STORIES.length) : i; return learn(`story${k}`, `The reading knight turns a page: “${STORIES[k]}”`) }
    case 'bonfire': case 'campfire':
      if (!first) return toast('You sit a while longer. The fire remembers you.')
      scene.lightBoost = 1.35; scene.flash('#ffb43a'); scene.burst(scene.me.x, scene.me.y - 20, 'sparks', 24)
      titleCard(c.id === 'bonfire' ? 'BONFIRE LIT' : 'CAMPFIRE LIT', 'You rest. Your torch burns brighter for the rest of the day.')
      return
    case 'tarot': return drawTarot(first)
    case 'skeleton': return learn('skeleton', pickOne(['“Waiting for the lift. Since the last lord. It will come.”', '“Do not take the back stair. Trust me.”', '“I was a guest once. I voted wrong.”']))
    case 'boneking': scene.flash('#4ab0ff'); return learn('boneking', '“Kneel, little keeper. I ruled this table before the water came. The Hollow wore my crown first.”')
    case 'teapot': // always warm: and the cups say who sat here last
      return learn('teapot', pickOne(['The tea is warm. It always is. Nobody in the castle admits to making it.', 'Two cups, one with a red thumbprint on the rim. Someone came here straight from the candles.', '“Milk first,” says a note under the pot, in the old lord’s hand. “Then trust nobody.”']))
    case 'drownedbell':
      scene.flash('#3a7bd5'); scene.shake(2)
      return learn('drownedbell', pickOne(['It tolls under the water, slow and wrong. Somewhere above, the Bell Tower answers.', 'The Drowned Boy rang this when the lake took the cellars. Nobody came. Count the guests who come now.', 'Green bubbles rise. When the sluice opens, this is the first thing the water covers.']))
    case 'mossknight': return learn('mossknight', pickOne(['He does not wake. A bee crawls out of his visor.', '“Five more minutes,” says the armour. It has said that for two hundred years.']))
  }
}
function drawTarot(first: boolean) {
  if (!first) return toast('The cards only answer once a day.')
  const [name, num, effect] = TAROT[Math.floor(Math.random() * TAROT.length)]
  const el = $('tarot'), face = el.querySelector('.tface')!
  face.querySelector('em')!.textContent = num; face.querySelector('b')!.textContent = name; face.querySelector('i')!.textContent = effect
  el.hidden = false; el.classList.remove('show'); void el.offsetWidth; el.classList.add('show')
  clearTimeout((el as any)._h); (el as any)._h = setTimeout(() => { el.hidden = true }, 4200)
  if (name === 'THE EMPEROR') run('gain', 8)
  if (name === 'TIME' && g.phase === 'explore') dayLeft += 20
  if (name === 'THE MOON') scene.lightBoost = Math.max(scene.lightBoost, 1.25)
  if (name === 'THE FOOL') scene.petCat()
  if (name === 'THE TOWER') scene.shake(10)
  if (name === 'THE STAR') toast(`The star points ${scene.gnomeAt ? `to the ${ROOM[scene.gnomeAt].label}` : 'down a corridor'}. Somebody small and bearded hides there.`)
  if (name === 'DEATH') learn('death', 'DEATH: “Not yours. Not tonight.”')
  render()
}
const moonName = () => ['NEW MOON', 'CRESCENT', 'HALF MOON', 'GIBBOUS', 'FULL MOON', 'BLOOD MOON'][scene.moon]
/** The room you stand in, for the top bar. */
function hereLabel() { const a = scene.me && areaAt(scene.me.x, scene.me.y); return a ? ROOM[a].label.toUpperCase() : 'CORRIDOR' }
scene.onTick = dt => {
  if (mp) sendPos()
  // the room you stand in, pinned in the top bar (the painted floor labels scroll under it)
  const here = scene.me && areaAt(scene.me.x, scene.me.y), el0 = document.getElementById('where')
  if (el0 && el0.dataset.a !== (here ?? '')) { el0.dataset.a = here ?? ''; el0.lastChild!.textContent = ` ${hereLabel()}` }
  if (here && here !== lastHere && !scene.paused && !moodSeen.has(`${g.day}|${here}`) && ROOM_MOOD[here]) { // a title card the first time each day you step in
    moodSeen.add(`${g.day}|${here}`)
    titleCard(ROOM[here].label.toUpperCase(), ROOM_USE[here] ? `${ROOM_USE[here]} · its task adds to the castle’s bar` : ROOM_MOOD[here])
  }
  if (here !== lastHere && g.phase === 'explore') $('hint').innerHTML = hint() // the task tab marks the room you're in
  lastHere = here
  if (g.phase === 'explore' && !dawning) { // while the minds plan the morning, the day hasn't begun
    if (mp || (!scene.paused && $('drawer').hidden)) dayLeft -= dt // solo: a card, a task or your notes stop the clock
    const el = document.getElementById('timer')
    if (el) { el.lastChild!.textContent = ` ${clock(Math.max(0, dayLeft))}`; el.classList.toggle('red', dayLeft < 15) }
    if (here && !scene.paused && isRoom(here) && !g.log.mine[g.seat]?.[Math.min(3, g.bell)]?.includes(here)) run('here', here) // the room's ledger writes you down for this bell
    if (bellAt.day !== g.day) bellAt = { day: g.day, at: [] }
    while (bellAt.at.length < Math.min(BELLS, g.bell)) { const r = here && isRoom(here) && here !== 'wing' ? here : null; run('stood', bellAt.at.length, r); bellAt.at.push(r ?? 'hall') } // where you stood as each bell rang: your true alibi
    const toBell = (g.bell + 1) * dayLen() / BELLS - (dayLen() - dayLeft), warnKey = `${g.day}:${g.bell}` // seconds until the next bell (the last is dusk)
    if (g.bell < BELLS && toBell <= 10 && toBell > 0 && bellWarned !== warnKey && g.you.alive) { bellWarned = warnKey; toast(`🔔 Bell ${g.bell + 1} in 10 seconds. Be where you want to be seen: whatever you say at the table, this is where you really were.`) }
    if (!guest()) { // the host's clock rings the bells and calls the table for everyone
      const due = Math.min(3, Math.floor((dayLen() - dayLeft) / (dayLen() / 4)))
      while (g.bell < due) ringBell()
      if (dayLeft <= 0) callTable() // the table sheet says the bell rang; a toast here would outlive it
    }
    floodTick()
    const ft = document.getElementById('floodT')
    if (ft && g.flood) ft.lastChild!.textContent = ` FLOOD ${Math.max(0, Math.ceil(g.flood.until - dayNow()))}s · ${2 - g.flood.fixed.length} LEFT`
  } else if (scene.nightWalk && !sheet) {
    if (g.you.traitor && here === 'turret') scene.toAltar(g.partners().filter(p => p.alive).map(p => p.id), true)
    if (!g.you.traitor && !scene.hiding) { // the use button doubles as 'sleep' in your own chamber (your bed wins over a guest beside you, as E does)
      const b = $('use') as HTMLButtonElement, bed = chamberAt(scene.me.x, scene.me.y) === g.seat
      if (bed && b.hidden) { b.hidden = false; b.innerHTML = `${ico('bed', 16)} Sleep` } else if (!bed && b.textContent?.includes('Sleep')) b.hidden = true
    }
    walkLeft -= dt
    const el = document.getElementById('timer')
    if (el) el.lastChild!.textContent = ` ${clock(Math.max(0, walkLeft))}`
    // the walk's goal: an ear to the Turret door tells you how many ritual candles burn on the altar
    if (!g.you.traitor && !walkEar && Math.hypot(scene.me.x - (3 * FW + 42.5) * T, scene.me.y - 4 * T) < T * 2.2) {
      walkEar = true
      const msg = `Ear to the Turret door: ${g.lit} of ${g.candleNeed} ritual candle${g.candleNeed === 1 ? '' : 's'} burn on the altar.${g.lit >= g.candleNeed ? ' Enough to kill tonight.' : ''}`
      run('note', 'Night walk', [msg]); toast(msg); scene.flash('#f2c14e')
    }
    if (walkLeft <= 0) endWalk()
  }
}
$('use').addEventListener('click', () => scene.use())
scene.onPickup = k => {
  if (k.kind === 'gnome') { gnomes++; run('gain', k.value); scene.burst(k.x, k.y, 'silver', 14); scene.floatText(k.x, k.y - 24, `GNORBERT! +${k.value} SILVER`, '#ff7a6a'); toast(gnomes === 1 ? 'You found Gnorbert the garden gnome! He hides somewhere new every day.' : `Gnorbert again! That is ${gnomes} times. He is impressed.`); return render() }
  if (k.kind === 'purse') { const n = run('purse', k.room!); if (n) { scene.floatText(k.x, k.y - 20, `+${n} SILVER`, '#dfe6ef'); scene.burst(k.x, k.y, 'silver', 12); toast(`You pry a coin purse loose: +${n} coins. Spend them at the Steward’s counter in the Great Hall.`) } else toast('Empty. Someone got here first.'); return render() }
  if (k.kind === 'coin') { if (k.sid !== undefined ? !run('stray', k.sid) : (run('gain', k.value), false)) return render(); scene.floatText(k.x, k.y - 20, `+${k.value} SILVER`, '#dfe6ef'); scene.burst(k.x, k.y, 'silver', 6); return render() }
  if (k.kind === 'candle') {
    const st = run('candle', k.room!)
    if (st === 'snuffed') { scene.burst(k.x, k.y - 10, 'smoke', 14); scene.floatText(k.x, k.y - 30, 'SNUFFED', '#c9c9d0'); toast('You pinch out a ritual candle. One fewer for the Turret tonight.') }
    else if (st === 'taken') { scene.burst(k.x, k.y - 10, 'blood', 10); scene.floatText(k.x, k.y - 30, `CANDLE +1`, '#ff5d6c'); toast(`You pocket a ritual candle. Carrying ${g.held}: take ${g.held === 1 ? 'it' : 'them'} up to the Turret altar (${g.lit}/${g.candleNeed} lit there). Get banished with them and they are lost.`) }
    return render()
  }
  const n = ++pages
  run('note', `Diary page ${n}/${DIARY.length}`, [DIARY[n - 1]], 'clue')
  scene.burst(k.x, k.y, 'sparks', 12)
  sheet = { k: 'finding', f: g.findings[0] }
  render()
}
/** The Steward keeps the shop: walk up to him and press E. */
const stewardNear = () => { const st = scene.npcs.find(n => n.kind === 'steward'); return !!st && g.phase === 'explore' && g.you.alive && Math.abs(st.x - scene.me.x) < T * 1.6 && Math.abs(st.y - scene.me.y) < T * 1.6 }
scene.onKey = k => {
  if ((k === 'e' || k === ' ' || k === 'enter') && !sheet && stewardNear()) return act('shop', 0)
  if (k === 'm' || (k === 'escape' && !$('mapView').hidden)) toggleMap()
  if (k === 'n') act('book', 0)
  if (k === 't') act('tasksFold', 0)
  if (k === 'g' && g.phase === 'explore' && !scene.paused) toast(scene.walkToTask() ? (g.flood && !g.you.traitor ? 'Running for the nearest flood station. Stand still there to work it.' : 'Walking to your nearest task. Move to stop.') : scene.guidePath()?.what ? `You’re there: ${scene.guidePath()!.what}.` : 'No task left you can reach right now.')
  if (k === 'b') barDoor()
  if (k === 'f') flood()
  if (k === 'k') stabKey()
  if (k === 'p') poisonKey()
}
// the Flood (split sabotage): the Cistern sluice and the Bell Tower rope, four floors apart. Keepers must reach both in time.
const dayNow = () => dayLen() - dayLeft
let floodBotAt = 0 // when today a Hollow bot opens the sluice (seconds into the day)
function flood(by = g.seat) {
  if (by === g.seat && (!g.you.traitor || !g.you.alive || scene.ghost || sheet)) return
  if (g.flood || g.floodDay === g.day || g.day < 2) return by === g.seat && toast(g.day < 2 ? 'The sluice is rusted shut on the first day.' : 'The castle has flooded once today already.')
  if (by === g.seat) floodMine = true
  run('startFlood', by, dayNow()) // a guest's start reaches the host; the state comes back and floodTick announces it
}
let floodSeen = -1, floodMine = false
/** The sluice chain is pulled in plain sight: your own eyes report you, the host reports the bots who saw. */
function floodWitness(by?: number) {
  const a = by === undefined ? null : scene.actors.get(by), room = a && areaAt(a.x, a.y)
  if (by === undefined || !a || !room || !isRoom(room)) return
  if (sawDoer(by) && run('sawHatch', g.seat, by, room, 'flood') !== false) { scene.flash('#ffd27a'); toast(`You saw ${g.players[by].name} pull a hidden chain just as the water came. Written in your notebook.`) }
  if (guest()) return
  const told = scene.watchers(a.x, a.y, by).filter(w => !g.isHuman(w) && run('sawHatch', w, by, room, 'flood') !== false)
  if (by === g.seat && told.length) toast(`${told.map(w => g.players[w].name).join(' and ')} saw you pull the chain. Expect to hear about it at the table.`)
}
/** What you can do right here, with its key: shown above the USE button whenever something special is in reach. */
function prompts(): [string, string, string?][] {
  const y = g.you, out: [string, string, string?][] = []
  if (sheet || !y.alive || scene.ghost || scene.paused) return out
  const here = areaAt(scene.me.x, scene.me.y)
  if (stewardNear()) out.push(['E', 'The Steward’s shop'])
  if (g.flood && !y.traitor) {
    const st = (Object.keys(FLOOD_AT) as FloodStation[]).find(s => here === FLOOD_AT[s].area && !g.flood!.fixed.includes(s))
    out.push(st ? ['HOLD STILL', st === 'sluice' ? 'Turning the sluice wheel…' : 'Splicing the bell rope…', 'blue'] : ['G', 'Run to the nearest flood station', 'blue'])
  }
  if (g.phase === 'explore' && y.traitor) {
    const r = g.items.dagger && g.canStrike ? scene.reach() : null
    if (r) out.push(r.seen ? ['K', `Stab ${g.players[r.id].name}: you’d be SEEN`, 'off'] : ['K', `Stab ${g.players[r.id].name}`, 'red'])
    if (g.items.vial && here && isRoom(here) && ROOM_GAMES[here]) out.push(scene.reach() ? ['P', 'Not with someone beside you', 'off'] : ['P', 'Poison this room’s station', 'red'])
    if (!g.flood && g.floodDay !== g.day && g.day >= 2) out.push(scene.watchers(scene.me.x, scene.me.y, g.seat).length ? ['F', 'Flood: someone would see you', 'off'] : ['F', 'Start the flood (once a day)', 'red'])
  }
  if (g.phase === 'explore' && scene.pickups.some(k => k.kind === 'purse' && Math.hypot(k.x - scene.me.x, k.y - scene.me.y) < T * 0.8)) out.push(['HOLD STILL', 'Prying the purse loose…'])
  if (scene.nightWalk && y.traitor && here === 'library') out.push(['→', 'Walk into the red bookcase: the stair to the Turret altar', 'red'])
  if (scene.nightWalk && !y.traitor && chamberAt(scene.me.x, scene.me.y) !== g.seat) out.push(['', 'Back in your own chamber, press E at the bed to sleep'])
  return out
}
/** The flood, on screen while it lasts: both stations, which floor, done or not, and the clock. */
function alarmHTML() {
  const f = g.flood
  if (!f || g.phase !== 'explore') return ''
  const left = Math.max(0, Math.ceil(f.until - dayNow()))
  return `<b>${ico('drop', 16)} THE FLOOD · ${left}s</b>${(Object.keys(FLOOD_AT) as FloodStation[]).map(s => {
    const a = FLOOD_AT[s].area, done = f.fixed.includes(s)
    return `<span class="${done ? 'ok' : ''}">${done ? '✓' : '✗'} ${esc(FLOOD_AT[s].label.replace(/^the /, '').replace(/^./, c => c.toUpperCase()))} <em>${esc(FLOOR_NAME[ROOM_FLOOR[a as Room] ?? 0])}</em></span>`
  }).join('')}${g.you.traitor ? '<small>Stay out of sight. Let them run.</small>' : '<small>Stand still at both before the water does · G runs you there</small>'}`
}
setInterval(() => {
  const kp = $('kp'), al = $('alarm'), list = g.phase === 'lobby' ? [] : prompts(), a = g.phase === 'lobby' ? '' : alarmHTML()
  kp.hidden = !list.length
  const html = list.map(([k, t, c]) => `<span class="${c ?? ''}">${k ? `<kbd>${esc(k)}</kbd>` : ''}${esc(t)}</span>`).join('')
  if (kp.innerHTML !== html) kp.innerHTML = html
  al.hidden = !a
  if (al.innerHTML !== a) al.innerHTML = a
}, 250)
const floodHold = new Map<number, number>(), FIX_SECS = 3 // who is working a flood station, since when (game seconds)
function floodTick() {
  scene.floodAreas = g.flood ? (Object.keys(FLOOD_AT) as FloodStation[]).filter(s => !g.flood!.fixed.includes(s)).map(s => FLOOD_AT[s].area) : []
  if (g.flood && g.flood.until !== floodSeen) { // a new flood, on every screen: the nearest guests run for the stations
    floodSeen = g.flood.until
    if (!guest()) for (const s of ['sluice', 'rope'] as FloodStation[]) setTimeout(() => { if (g.flood && !g.flood.fixed.includes(s)) scene.rush(FLOOD_AT[s].area, 1) }, 6000 + Math.random() * 10000) // the alarm takes a while to reach the guests
    scene.flash('#3a7bd577'); scene.shake(5)
    toast(floodMine ? 'You open the sluice and slip the bell rope. Guests run for the stations: stay out of sight.'
      : `THE FLOOD! Water pours from the Cistern and the bell rope is slipping. Work ${FLOOD_AT.sluice.label} AND ${FLOOD_AT.rope.label} (stand still there ${FIX_SECS}s) within ${FLOOD_SECS} seconds, or the castle’s bar loses ${FLOOD_COST}. Press G to run there.`)
    floodMine = false
    floodWitness(g.flood.by)
    render() // the FLOOD chip joins the top bar
  }
  if (!g.flood) {
    scene.floodFrac = 0; scene.floodHold = 0; floodHold.clear()
    if (!guest() && floodBotAt && dayNow() >= floodBotAt) { // a Hollow bot's turn (the host decides for the table)
      floodBotAt = 0
      const h = g.bots.filter(p => p.traitor)
      if (h.length) flood(h[Math.floor(Math.random() * h.length)].id)
    }
    return
  }
  const now = dayNow()
  scene.floodFrac = Math.min(1, 1 - (g.flood.until - now) / FLOOD_SECS); scene.floodGuide = !g.you.traitor && g.you.alive
  scene.floodHold = 0
  for (const a of scene.actors.values()) {
    if (a.hidden || (a.isYou && (scene.ghost || !g.you.alive)) || (!a.isYou && (guest() || g.isHuman(a.id)))) continue // you report yourself; the host, the bots
    const ar = areaAt(a.x, a.y), st = (Object.keys(FLOOD_AT) as FloodStation[]).find(s => ar === FLOOD_AT[s].area && !g.flood?.fixed.includes(s))
    if (!st || g.players[a.id]?.traitor || (a.isYou && scene.me.moving)) { floodHold.delete(a.id); continue }
    const t0 = floodHold.get(a.id) ?? now; floodHold.set(a.id, t0) // the wheel is stiff, the rope heavy: it takes a few seconds' work
    if (a.isYou) scene.floodHold = Math.min(1, (now - t0) / FIX_SECS)
    if (now - t0 < FIX_SECS) continue
    floodHold.delete(a.id)
    const done = run('fixFlood', st, now)
    render(); toast(`${a.isYou ? 'You' : g.players[a.id].name} ${st === 'sluice' ? 'turned the sluice wheel' : 'spliced the bell rope'}.${done ? ' The water drains away. The Hoard is safe.' : ' One station left!'}`)
  }
  if (!guest() && run('tickFlood', dayNow()) === 'flooded') { scene.shake(8); scene.flash('#3a7bd5aa'); toast(g.findings[0].lines[0]); render() }
}
// the Hollow may bar a doorway shut, like Among Us doors: twice a day (night counts as the day before), 20 seconds each
const BARS_A_DAY = 2, BAR_SECS = 20
let barsUsed = { day: 0, n: 0 }
function barDoor() {
  if (!g.you.traitor || !g.you.alive || scene.ghost || sheet) return
  if (barsUsed.day !== g.day) barsUsed = { day: g.day, n: 0 }
  if (barsUsed.n >= BARS_A_DAY) return toast('You’ve no more bars today. The doors open again at dawn.')
  const r = scene.barDoor(BAR_SECS)
  if (r === 'none') return toast('Stand right by a doorway to bar it.')
  if (r === 'busy') return toast('Someone’s in the doorway. You can’t bar it on them.')
  if (r === 'self') return toast('Step out of the doorway first, onto the side you want to keep.')
  barsUsed.n++
  sendBar()
  scene.shake(3); toast(`You drop the bar across the door. It holds for ${BAR_SECS} seconds. (${BARS_A_DAY - barsUsed.n} left today)`)
}
scene.onLift = l => { sheet = { k: 'lift', from: l }; render() }
function sendBar() { const b = scene.bars[scene.bars.length - 1]; if (mp && b) mp.net.send({ t: 'bar', tiles: b.tiles, secs: b.until - scene.t }) }
scene.onBotBar = id => { // a door slams out of sight (bots never bar where a person can see them): you only hear it
  sendBar()
  const a = scene.actors.get(id), me = scene.me
  if (a && me && !scene.ghost && Math.hypot(a.x - me.x, a.y - me.y) < T * 16) toast('Somewhere close, a bar thuds across a door.')
}
scene.onFloor = f => toast(FLOOR_NAME[f])
let lockedToast = 0
scene.onLocked = what => {
  if (performance.now() - lockedToast < 2500) return
  lockedToast = performance.now()
  toast(what === 'turret' ? 'The Turret door is locked. Only the Hollow hold the key.'
    : what === 'secret' ? 'It won’t budge. Only someone who knows the trick could open it.'
    : g.log?.lockedFloor !== null && g.log?.lockedFloor !== undefined ? `Lockdown: the ${FLOOR_NAME[g.log.lockedFloor]} is sealed today.` : 'The stairs are roped off. That floor opens on a later day.')
}
scene.nameOf = id => {
  if (!scene.night || id === g.seat) return null
  if (!g.you.traitor) return '?' // a cloak hides who it is, even at a door
  const p = g.players[id]
  return p.traitor && !g.known.has(id) ? `the ${g.sigil.get(id) ?? 'hooded'}` : p.traitor ? p.name : '?'
}
/** Whose chamber door (or chamber) this spot is at, or -1: the corridor tile in front counts. */
function doorAt(x: number, y: number) {
  for (let i = 0; i < g.players.length; i++) { const d = chamberDoor(i); if (chamberAt(x, y) === i || Math.hypot(x - d.x, y - d.y) < T * 1.3) return i }
  return -1
}
scene.onBed = () => { // E at your own bed: sleep through the night
  if (g.you.traitor) return
  scene.nightWalk = false
  run('choose', { kind: 'sleep' }); nightGo()
}
scene.onHatch = (user, ws, room) => {
  if (!room || !(room in ROOM_FLOOR)) return
  // each screen reports only what it is the authority for: a person's own climb or own eyes; the host does bot-on-bot
  const mine = (w: number) => g.isHuman(user) ? user === g.seat : g.isHuman(w) ? w === g.seat : !guest()
  const told = ws.filter(w => mine(w) && run('sawHatch', w, user, room as Room) !== false)
  if (user === g.seat && told.length) { scene.flash('#ff5d6c'); scene.shake(5); toast(`${told.map(w => g.players[w].name).join(' and ')} saw you climb through the hatch! Expect to hear about it at the table.`) }
  else if (told.includes(g.seat)) { scene.flash('#ffd27a'); toast(`You saw ${g.players[user].name} climb through a hatch! Only the Hollow can open those. Written in your notebook.`) }
}
scene.onSeen = (id, caught) => {
  const p = g.players[id]
  if (!p.traitor || g.you.traitor) return
  const a = scene.actors.get(id), named = !!a && doorAt(a.x, a.y) === id
  if (!caught) {
    scene.flash('#8fd0ff55')
    if (named) return // the door watch in onTick names it
    cloaks++
    return toast('A cloaked figure creeps past, heading somewhere. Too dark to see a face.')
  }
  walkSeen = true
  scene.flash('#ff5d6c'); scene.shake(6)
  toast('The cloaked figure turns, and sees you!')
}

let mapTimer = 0, mapFloor = 1
function drawMap() {
  const open = (f: number) => f === 1 || openFloor(f) || scene.night || scene.ghost
  const note = open(mapFloor) || mapFloor === scene.floor ? null : g.log?.lockedFloor === mapFloor ? 'LOCKDOWN TODAY' : `OPENS ON DAY ${FLOOR_DAY[mapFloor]}`
  $('mapTabs').innerHTML = [3, 2, 1, 0].map(f => `<button class="tab ${f === mapFloor ? 'on' : ''}" data-floor="${f}">${f === scene.floor ? '● ' : ''}${FLOOR_NAME[f].toUpperCase()}${open(f) || f === scene.floor ? '' : ' 🔒'}</button>`).join('')
  scene.floodAreas = g.flood ? (Object.keys(FLOOD_AT) as FloodStation[]).filter(s => !g.flood!.fixed.includes(s)).map(s => FLOOD_AT[s].area) : []
  scene.drawFullMap($('mapCv') as HTMLCanvasElement, mapFloor, note)
  const lg = (cls: string, sym: string, t: string) => `<span class="lg ${cls}">${sym}</span> ${t}`
  $('mapLegend').innerHTML = [lg('gold', '', 'can use'), lg('done', '', 'done'), lg('sq', '▲▼', 'stairs'), lg('sq', 'L', 'lift'),
    scene.access.secret ? lg('sq red', 'S', 'secret door') + ' ' + lg('sq red', 'H', 'hatch (Hollow only; don’t be seen)') : '',
    scene.bars.length ? lg('bar', '✕', 'barred door') : '', g.flood ? lg('flood', '', 'Flood station') : '', lg('you', '', 'you'), '<b class="gold">Click a room to walk there.</b>'].filter(Boolean).join(' ')
}
function toggleMap() {
  const v = $('mapView')
  v.hidden = !v.hidden
  clearInterval(mapTimer)
  if (!v.hidden) { mapFloor = scene.floor; drawMap(); mapTimer = window.setInterval(drawMap, 250) }
}
$('mapCv').addEventListener('click', e => { // click-to-travel: walk to the room (or corridor) you clicked
  const cv = e.currentTarget as HTMLCanvasElement, r = cv.getBoundingClientRect(), p = scene.mapPoint(cv, mapFloor, e.clientX - r.left, e.clientY - r.top)
  if (!p || (g.phase !== 'explore' && !scene.nightWalk) || sheet) return
  const area = areaAt(p.x, p.y), to = area ? randomPointIn(area, () => 0.5) : p
  if (scene.goTo(to.x, to.y)) { toggleMap(); toast(`Walking to ${area && area in ROOM_NAME ? ROOM_NAME[area as Room] : 'there'}. Move to stop.`) } else toast('No way there from here (locked, or not open yet).')
})
$('mapTabs').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-floor]')
  if (!b) return
  mapFloor = Number(b.dataset.floor)
  clearInterval(mapTimer)
  drawMap()
  if (!$('mapView').hidden && !(b.textContent ?? '').includes('🔒')) mapTimer = window.setInterval(drawMap, 250)
})

function sync() {
  scene.ghost = g.day > 0 && !g.you.alive && g.phase !== 'end'
  $('game').classList.toggle('ghosted', scene.ghost)
  scene.setCast(g.players)
  setAccess()
}

function hideToast() { const t = $('toast'); clearTimeout((t as any)._h); t.classList.remove('show'); $('roomCard').classList.remove('show') }
function toast(msg: string) {
  const t = $('toast')
  t.textContent = msg
  t.classList.toggle('side', sheet?.k === 'task' || sheet?.k === 'fake') // a task is open: keep its instructions clear
  t.classList.remove('show'); void t.offsetWidth; t.classList.add('show')
  clearTimeout((t as any)._h)
  ;(t as any)._h = setTimeout(() => t.classList.remove('show'), 3200)
}

// ---------------------------------------------------------------- mini-games
// Missions use these small card games; each room's task is its own canvas game (games.ts).

type Mini =
  | { kind: 'timing'; title: string; hint: string; zone: [number, number]; speed: number; rounds: number; hits: number; done: number }
  | { kind: 'simon'; title: string; hint: string; seq: number[]; input: number[]; showing: boolean; pads: string[]; slips: number }
  | { kind: 'crank'; title: string; hint: string; need: number; taps: number; until: number }

// shortcut: the old dawn mini-game UI below is unreachable now (room tasks fill the Hoard); delete it in a cleanup pass
let needleT0 = 0
function miniHTML(m: Mini) {
  switch (m.kind) {
    case 'timing':
      return `<div class="mini timing">
        <div class="bar"><div class="zone" style="left:${m.zone[0] * 100}%;width:${(m.zone[1] - m.zone[0]) * 100}%"></div><div class="needle" id="needle"></div></div>
        ${m.rounds > 1 ? `<p class="muted">Round ${m.done + 1} of ${m.rounds} · hits ${m.hits}</p>` : ''}
        <button class="btn big" data-act="tap">${ico('hammer', 16)} NOW <span class="kbd">SPACE</span></button></div>`
    case 'simon':
      return `<div class="mini simon"><div class="pads">${m.pads.map((p, i) => `<button class="pad" data-act="pad" data-id="${i}" ${m.showing ? 'disabled' : ''} id="pad${i}">${ico(p, 32)}</button>`).join('')}</div>
        <p class="muted" id="simonMsg">${m.showing ? 'Watch…' : `Your turn · ${m.input.length}/${m.seq.length}`}</p></div>`
    case 'crank':
      return `<div class="mini crank"><div class="meter"><div id="crankFill" style="width:${Math.min(100, m.taps / m.need * 100)}%"></div></div>
        <p class="muted" id="crankLeft">${m.until ? `${Math.max(0, (m.until - performance.now()) / 1000).toFixed(1)} s` : '4.0 s once you start'}</p>
        <button class="btn big" data-act="crank">${ico('hammer', 16)} TAP <span class="kbd">SPACE</span></button></div>`
  }
}
const curMini = () => sheet?.k === 'mission' ? sheet.game : null
let stopGame: (() => void) | null = null
let talkSheet: (Sheet & { k: 'murmurs' }) | null = null // the table talk you left to chalk your slate
/** Opens a room's own game in the card and runs it until it scores. */
function playRoom(room: Area, target?: number) {
  const make = ROOM_GAMES[room]
  if (!make) return
  if (g.you.traitor && room !== 'wing') { // a Hollow only pretends: stand at the station as long as a real task takes
    sheet = { k: 'fake', room }; render()
    return setTimeout(() => { if (sheet?.k === 'fake' && sheet.room === room) { sheet = { k: 'task', room, play: make(), target }; finishTask(Math.random() < 0.5 ? 3 : 2, true) } }, FAKE_MS) // the score goes on chain in the clear: fake it like a Keeper: perfect or passing, at random, so it can.t single out the Hollow
  }
  sheet = { k: 'task', room, play: make(), target }
  render()
  stopGame?.()
  stopGame = mount($('gameCv') as HTMLCanvasElement, (sheet as { play: RoomGame }).play, finishTask)
}
const FAKE_MS = 5000
/** Visual tasks: done for real, the room lights up for everyone who can see it. A Hollow can only stand there. */
const VISUAL = new Set<Area>(['chapel', 'well', 'music'])
const ALL_ACC = { open: () => true, secret: true }
function finishTask(score: number, fake = false) {
  const s = sheet
  stopGame = null
  if (s?.k !== 'task' || !isRoom(s.room)) return
  if (!fake && score < 2 && ROOM_GAMES[s.room]) { // not quite: the station resets and you try again, as long as you stay
    s.tries = (s.tries ?? 0) + 1; s.play = ROOM_GAMES[s.room]!(); render()
    stopGame = mount($('gameCv') as HTMLCanvasElement, s.play, finishTask); return
  }
  if (s.tries) score = Math.min(score, 2) // a perfect only counts first time
  const ok = score >= 2, room = s.room
  let f: Finding
  const botch = fake
  try { f = room === 'wing' ? run('searchChamber', s.target!, ok) : run('search', room, ok, botch) }
  catch { sheet = null; render(); return toast('Nothing more to find here today.') }
  scene.used.add(room)
  sheet = null
  if (!fake && isRoom(room) && run('drink', room)) { strikesTick(); return render() } // the station was poisoned
  render()
  reward(room, f, fake && VISUAL.has(room))
  if (sealedT && room !== 'wing') relicDraw(sealedT, score)
  if (sealedT && room === 'dungeon' && score >= 3 && !s.tries && !fake && !seanceHeld && g.you.alive) { seanceFrom = sheet; sheet = { k: 'seance' }; seancePicks = new Set(); render() } // earned, not free
}
const RELIC_ODDS = [0, 32, 80, 128] // out of 256, the same table the contract publishes (relicOdds)
let wardRelic = false // your shield came from an on-chain Ward: the contract, not the castle, knows when it breaks
/** Sealed: the task's score rolls for a relic with the contract's encrypted randomness. Public odds, a private result. */
function relicDraw(t: Sealed, score: number) {
  const pct = Math.round(RELIC_ODDS[Math.min(3, score)] / 2.56)
  sealNote(g.you.traitor ? `Your faked score (${score}/3) went to the contract like anyone’s, so the chain can’t single you out. A Hollow’s relic roll is zeroed under encryption: nothing to find.` : `Room task scored ${score}/3: the contract rolls for a relic at ${pct}% (public odds), with encrypted on-chain randomness.`)
  if (g.you.traitor) return // play-test #8: a Hollow saw Keeper odds and relic news
  chainQ.then(() => sealedSearch(t, score)).then(kind => { // after the chain has caught up to today
    if (t !== sealedT) return
    const f = kind ? run('relic', kind) : null
    if (!f) return sealNote('The contract’s relic roll (separate from the room’s own find) came up empty. Only your key could read that.')
    if (kind === 1) wardRelic = true
    scene.floatText(scene.me.x, scene.me.y - 24, 'RELIC', '#f2c14e')
    sealedLog.push('You found a relic. It is encrypted on chain and readable only with your key.')
    toast(f.lines[0]) // the relic itself is what you want to read, so it gets the toast
    render()
  }, () => { /* no searches left today, or the phase moved on: the task still counts */ })
}

/** Starts the per-game animations once its card is on screen. */
function arm(m: Mini) {
  if (m.kind === 'timing') {
    needleT0 = performance.now()
    const tick = () => {
      if (curMini() !== m) return
      const el = document.getElementById('needle')
      if (el) el.style.left = `${needle(m) * 100}%`
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  }
  if (m.kind === 'simon' && m.showing) {
    m.seq.forEach((p, i) => setTimeout(() => {
      const el = document.getElementById(`pad${p}`)
      el?.classList.add('lit'); setTimeout(() => el?.classList.remove('lit'), 380)
    }, 500 + i * 600))
    setTimeout(() => { if (curMini() === m) { m.showing = false; render(true) } }, 500 + m.seq.length * 600)
  }
}
const needle = (m: Extract<Mini, { kind: 'timing' }>) => { const t = (performance.now() - needleT0) / 1000 * m.speed; return 1 - Math.abs((t % 2) - 1) }

function miniInput(a: string, id: number) {
  const m = curMini()
  if (!m) return
  if (m.kind === 'timing' && a === 'tap') {
    const x = needle(m), hit = x >= m.zone[0] && x <= m.zone[1]
    m.done++; if (hit) m.hits++
    document.querySelector('.bar')?.classList.add(hit ? 'hit' : 'miss')
    if (m.done >= m.rounds) return setTimeout(() => finishMini(m.rounds > 1 ? m.hits : m.hits > 0 ? 3 : 0), 350)
    const w = m.zone[1] - m.zone[0], z = 0.1 + Math.random() * (0.8 - w)
    m.zone = [z, z + w]; m.speed += 0.25
    setTimeout(() => { render(true); arm(m) }, 350)
  }
  if (m.kind === 'simon' && a === 'pad' && !m.showing) {
    m.input.push(id)
    const el = document.getElementById(`pad${id}`); el?.classList.add('lit'); setTimeout(() => el?.classList.remove('lit'), 200)
    const ok = m.input.every((v, i) => v === m.seq[i])
    if (!ok) {
      // one slip is forgiven: the stitches replay and you start again (a clean run still scores 2)
      if (m.slips++ === 0) { toast('Wrong stitch. Watch again: one slip is allowed.'); m.input = []; m.showing = true; render(true); return arm(m) }
      return finishMini(Math.max(1, Math.min(2, Math.floor(m.input.length / 2))))
    }
    if (m.input.length === m.seq.length) return setTimeout(() => finishMini(m.slips ? 2 : 3), 250)
    const msg = document.getElementById('simonMsg'); if (msg) msg.textContent = `Your turn · ${m.input.length}/${m.seq.length}`
  }
  if (m.kind === 'crank' && a === 'crank') {
    if (!m.until) {
      m.until = performance.now() + 4000
      const t = () => {
        if (curMini() !== m) return
        const left = m.until - performance.now()
        const el = document.getElementById('crankLeft'); if (el) el.textContent = `${Math.max(0, left / 1000).toFixed(1)} s`
        if (left <= 0) return finishMini(m.taps >= m.need ? 3 : Math.floor(m.taps / m.need * 3))
        requestAnimationFrame(t)
      }
      requestAnimationFrame(t)
    }
    m.taps++
    const f = document.getElementById('crankFill'); if (f) f.style.width = `${Math.min(100, m.taps / m.need * 100)}%`
    if (m.taps >= m.need) finishMini(3)
  }
}
window.addEventListener('keydown', e => {
  const m = curMini()
  if (!m || e.repeat || (e.key !== ' ' && e.key !== 'Enter')) return
  e.preventDefault()
  if (m.kind === 'timing') miniInput('tap', 0)
  if (m.kind === 'crank') miniInput('crank', 0)
})

function finishMini(score: number) {
  const s = sheet
  if (s?.k !== 'mission') return
  const r = g.mission(score, s.sabotage)
  sheet = { k: 'missionDone', ...r }
  if (r.gained) scene.burst(scene.me.x, scene.me.y - 30, 'coins', 24)
  render()
}

const FX_ICON: Record<Finding['fx'], string> = { coins: 'coin', silver: 'coin', clue: 'scroll', shield: 'shield', trap: 'skull', item: 'key', nothing: 'ghost', candle: 'candle' }
/** The finding's icon: items show what they are (an antidote is a cup, not a key). */
const fxIcon = (f: Finding) => f.fx === 'silver' ? 'silver' : f.fx !== 'item' ? FX_ICON[f.fx] : /Antidote/.test(f.lines.join()) ? 'cup' : /Vote Seal/.test(f.lines.join()) ? 'seal' : 'key'
const FX_COL: Record<Finding['fx'], string> = { coins: '#f5d76f', silver: '#dfe6ef', clue: '#f2c14e', shield: '#8fd0ff', trap: '#ff5d6c', item: '#f2c14e', nothing: '#9a8c7a', candle: '#ff5d6c' }
/** What each room's clue physically is, so the card and the journal show an object, not just text. */
const CLUE_OBJECT: Partial<Record<Area, string>> = {
  library: 'A torn ledger page', gallery: 'A note behind the frame', chapel: 'Wax drippings', kitchen: 'A stained cup', dining: 'A misplaced place card',
  well: 'Something in the bucket', wing: 'A letter in the drawer', tapestry: 'A thread of evidence', music: 'Annotated sheet music', study: 'Papers from the safe',
  armory: 'A dented gauntlet', bath: 'The weather station', linen: 'Behind the loose panel', wine: 'Inside the hollow cask', crypt: 'Inside the tomb',
  vault: 'The Hoard ledger', dungeon: 'A ghost’s whisper', icehouse: 'A frozen slate', tunnels: 'Gold in the dark', belltower: 'Scratches on the bell',
  clock: 'The Bell Board', observatory: 'A view through the glass', battlements: 'The gulls’ nests', rookery: 'The raven’s note', garden: 'A wish answered',
}
const findTitle = (f: Finding, room?: Area) => f.fx === 'clue' ? (room && CLUE_OBJECT[room]) || (f.room.startsWith('Diary') ? 'A diary page' : 'A clue')
  : { coins: 'Gold for the castle’s bar', silver: 'Silver for the shop', shield: 'A shield', trap: 'A trap!', item: 'Something useful', nothing: 'Nothing but dust', candle: 'A ritual candle' }[f.fx]
const rarity = (f: Finding) => f.fx === 'trap' ? 'cursed' : f.fx === 'nothing' || f.fx === 'coins' || f.fx === 'silver' ? 'common' : f.fx === 'clue' && f.names?.length ? 'secret' : f.fx === 'clue' ? 'uncommon' : 'rare'

/** Beat two: the find's icon flies from the room to where it lands on your HUD. */
function flyFind(f: Finding, wx: number, wy: number) {
  if (f.fx === 'nothing') return
  const from = scene.toScreen(wx, wy), to = (f.fx === 'coins' ? document.getElementById('cbar') : f.fx === 'silver' ? document.getElementById('hudCoin') : $('book'))?.getBoundingClientRect()
  const cv = $('cv').getBoundingClientRect()
  if (!to) return
  const el = document.createElement('div')
  el.className = f.fx === 'silver' ? 'flyer silver' : 'flyer'; el.innerHTML = ico(fxIcon(f), 32)
  el.style.left = `${cv.left + from.x - 16}px`; el.style.top = `${cv.top + from.y - 16}px`
  document.body.appendChild(el)
  requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transform = `translate(${to.left + to.width / 2 - cv.left - from.x}px, ${to.top + to.height / 2 - cv.top - from.y}px) scale(.6)` }))
  setTimeout(() => { el.remove(); const t = f.fx === 'coins' ? document.getElementById('cbar') : f.fx === 'silver' ? document.getElementById('hudCoin') : $('book'); t?.classList.remove('bump'); void t?.offsetWidth; t?.classList.add('bump') }, 620)
}

/** Plays the find in the world (the room reacts, the find flies to your HUD), then opens the discovery card. */
function reward(room: Area, f: Finding, dark = false) {
  const p = ROOM[room].prop, x = (p.x + p.w / 2) * T, y = p.y * T
  busy = true
  scene.paused = true
  ;(f as Finding & { obj?: string }).obj = findTitle(f, room)
  if (!dark) scene.react(x, (p.y + p.h) * T, p.w * T, FX_COL[f.fx]) // a faked visual task lights nothing
  setTimeout(() => flyFind(f, x, y), 380)
  switch (f.fx) {
    case 'coins': scene.burst(x, y, 'coins', 26); scene.floatText(x, y - 20, `+${f.n} GOLD`, '#f5d76f'); break
    case 'silver': scene.burst(x, y, 'silver', 26); scene.floatText(x, y - 20, `+${f.n} SILVER`, '#dfe6ef'); break
    case 'shield': scene.burst(x, y, 'sparks', 30); scene.floatText(x, y - 20, 'SHIELD', '#9ad0ff'); scene.shake(5); break
    case 'trap': scene.burst(x, y, 'blood', 24); scene.shake(16); scene.flash('#ff2d3c'); scene.floatText(x, y - 20, f.n ? `-${f.n}` : 'TRAP!', '#ff5d6c'); break
    case 'item': scene.burst(x, y, 'sparks', 20); scene.floatText(x, y - 20, 'ITEM', '#f2c14e'); break
    case 'candle': scene.burst(x, y, 'smoke', 20); scene.floatText(x, y - 20, 'CANDLE', '#ff5d6c'); break
    case 'nothing': scene.burst(x, y, 'smoke', 10); break
    default: scene.burst(x, y, room === 'icehouse' ? 'frost' : 'sparks', 18); scene.floatText(x, y - 20, 'CLUE', '#f2c14e')
  }
  if (room === 'observatory' && f.fx !== 'nothing') scene.spyUntil = scene.t + 20
  setTimeout(() => { busy = false; sheet = { k: 'finding', f }; render() }, 1150)
}

// ---------------------------------------------------------------- using things

function useProp(r: Area) {
  if (r === 'turret') {
    const n = run('placeHeld') // the candles you carried up are lit on the altar
    if (n) { scene.flash('#ff5d6c'); toast(`You set ${n} ritual candle${n === 1 ? '' : 's'} on the altar and light ${n === 1 ? 'it' : 'them'}: ${g.lit}/${g.candleNeed}.`) }
    sheet = g.phase !== 'night' ? { k: 'altarDay' } : g.needsYourKill() ? { k: 'altar' } : { k: 'nightQuiet' }
    if (sheet.k !== 'altarDay' && hollowFeed.day !== g.day) hollowFeed = { day: g.day, lines: run('hollowTalk', '') } // your partners are already at the altar, arguing
    return render() }
  if (r === 'hall') {
    if (scene.ghost) return callTable()
    sheet = { k: 'bell' }; return render()
  }
  if (r === 'entrance') { sheet = { k: 'board' }; return render() }
  if (r === 'landing0' || r === 'landing2' || r === 'landing3') { sheet = { k: 'plaque' }; return render() }
  if (r === 'garden') {
    const f = run('wish')
    if (!f) return toast(`You need ${WISH_COST} silver for a rose.`)
    scene.used.add('garden')
    render()
    return reward('garden', f)
  }
  if (r === 'wing') { sheet = { k: 'chamber' }; return render() }
  playRoom(r)
}

function callTable() {
  if (guest()) return mp!.net.send({ t: 'bell' }) // the host's game calls the table
  const pocket = g.you.traitor ? g.held : 0
  run('toTable', Math.min(1, 1 - dayLeft / dayLen()))
  watch()
  if (pocket) toast(`The ${pocket === 1 ? 'candle' : `${pocket} candles`} in your pocket gutter${pocket === 1 ? 's' : ''} out: a candle only counts on the altar the day you find it.`)
  think()
}
/** The bots' AI minds take their seats (host or solo): one call per side. Until (unless) they answer, the written lines stand. */
let minding = 0 // mind calls still out: until they answer, testimony isn't reworded line by line (it would eat the per-minute limit)
function think() {
  if (g.phase !== 'table') return
  const day = g.day, id = (n: string | null) => n === null ? null : g.players.find(p => p.name === n)?.id ?? null
  for (const side of ['keeper', 'hollow'] as const) {
    const b = g.brief(side)
    if (!b.guests.length) continue
    minding++
    fetch('/api/mind', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(45000), body: JSON.stringify({ side, ...b }) })
      .then(r => r.status === 200 ? r.json() : null).then((j: { kill: string | null; recruit: string | null; guests: { name: string; say: string; thought: string; suspect: string; vote: string | null; guard: string | null }[] } | null) => {
        if (!j || g.day !== day || g.phase !== 'table') return
        run('mind', day, side, j.guests.map(o => ({ id: id(o.name)!, say: o.say, thought: o.thought, suspect: id(o.suspect)!, vote: o.vote === 'blank' ? null : id(o.vote) ?? undefined, guard: id(o.guard) })),
          id(j.kill), j.recruit === 'nobody' ? null : j.recruit ? id(j.recruit) ?? undefined : undefined)
        if (sheet?.k === 'murmurs') render()
      }).catch(e => console.warn('[mind]', e)) // the written lines stand
      .finally(() => { minding--; if (sheet?.k === 'murmurs') render() })
  }
}
function tableVisuals() {
  hideToast()
  scene.floodAreas = [] // the table is called: the castle bails out whatever water is left
  scene.gather()
  scene.lightsUp = true
  scene.storm = false
  for (const c of g.log.candles) if (c.state !== 'lit') scene.dropCandle(c.room)
  talkSheet = null; sheet = { k: 'murmurs', said: [], peek: null, mode: null, askWho: null } // ghosts sit in and watch; they no longer act
  talkUntil = g.you.alive && !g.alibi[g.seat] ? 0 : Date.now() + TALK_SECS * 1000 // the living give an alibi first; then the minute of talk starts
  chatterAt = Date.now() + 3000; chatterN = 0
  render()
}

async function startDay() {
  if (guest()) return toast('The host begins the day for everyone.')
  if (dawning) return
  run('beginDay')
  run('startDay') // no dawn mini-game: every room task today is shared work toward the Hoard
  dawning = true
  toast('The castle stirs. The guests plan their day…')
  await dawn().finally(() => { dawning = false })
  watch()
}
/** The bots' minds plan the morning: rooms, whom to shadow, whom to pin it on, whether to botch. Waits a few seconds at most. */
async function dawn() {
  const day = g.day, id = (n: string | null) => n === null ? null : g.players.find(p => p.name === n)?.id ?? null
  const ask = (side: 'keeper' | 'hollow') => g.bots.some(b => b.traitor === (side === 'hollow'))
    ? fetch('/api/mind', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(6000), body: JSON.stringify({ side, ...g.dawnBrief(side) }) })
      .then(r => r.status === 200 ? r.json() as Promise<{ guests: { name: string; thought: string; rooms: string[]; follow: string | null; focus: string | null; botch?: boolean }[] }> : null).catch(() => null)
    : Promise.resolve(null)
  const [h, k] = await Promise.all([ask('hollow'), ask('keeper')])
  // the Hollow first, so a Keeper shadowing one walks the route they really take
  for (const [side, j] of [['hollow', h], ['keeper', k]] as const) if (j && g.day === day)
    run('dayPlan', day, side, j.guests.map(o => ({ id: id(o.name)!, rooms: o.rooms, follow: id(o.follow), focus: id(o.focus), botch: o.botch, thought: o.thought })))
}
function dayVisuals() {
  scene.used.clear()
  sync()
  scene.gather()
  Object.assign(scene, { lightsUp: false, night: false, nightWalk: false, storm: g.log.twist === 'storm', temp: g.temperature })
  scene.planDay(g.log.slots, dayLen() / BELLS)
  const floors = [0, 1, 2, 3].filter(f => f === 1 || openFloor(f))
  scene.scatter(g.log.strays ?? [], pages < DIARY.length, floors, g.log.candles.map(c => c.room), g.log.purses ?? []); strikesSeen = g.strikes.length // shop coins lie on the floors; the castle's tasks fill its bar
  taskList = shuffled(Object.keys(ROOM_NAME).filter(r => r !== 'wing' && r !== 'turret' && isRoom(r as Area) && g.canSearch(r as Room)) as Room[]).slice(0, g.torches)
  scene.moon = g.log.twist === 'double' ? 5 : Math.min(4, g.day) // the moon fills a little more each night; it only bleeds on a blood-moon day
  dayLeft = dayLen()
  setAccess()
  scene.barsLeft = new Map(guest() ? [] : g.bots.filter(p => p.traitor).map(p => [p.id, 1])) // each Hollow bot may bar one door a day (the host plays the bots)
  floodBotAt = g.day >= 2 && Math.random() < 0.5 ? dayLen() * (0.25 + Math.random() * 0.35) : 0 // about every other day
  if (!g.you.alive) { sheet = { k: 'ghost' }; return render() }
  sheet = null
  titleCard(`DAY ${g.day}`, g.you.traitor ? 'Fake your tasks. Take red candles to the altar.' : 'Do your tasks to fill the castle’s bar. Take every red candle you find.')
  toast(`Day ${g.day}. Your tasks: ${taskList.map(r => ROOM_NAME[r]).join(', ')}. The castle’s bar is at ${g.barPct}%. When it fills, the Keepers win.${g.log.sealed.length ? ` Sealed today: ${g.log.sealed.map(r => ROOM_NAME[r]).join(', ')}.` : ''}`)
  render()
}

/** What each room is for, on top of its ledger (decision log D2–D4). */
const ROOM_USE: Partial<Record<string, string>> = {
  library: 'Torn ledger: three names, one is Hollow', gallery: 'Portraits: the marked guest, ghost eyes', chapel: 'Counts the Hollow (day 3+)',
  kitchen: 'Antidote; is a poison vial missing?', dining: 'Place cards: whom a guest suspects', well: 'Gold from the bucket',
  wing: 'Search one guest’s drawer', tapestry: 'Gold; a candle may hide in the weave', music: 'Who played the organ last',
  study: 'Vote Seal: read one guest’s slate before it is cast', armory: 'A shield against one murder', bath: 'Forecast; wet footprints', linen: 'Brass key: open the Hollow’s floor hatches',
  wine: 'Black wax and gloves', crypt: 'Gold, or a Hollow trap', vault: 'The Hoard and its botched tasks', dungeon: 'The last ghost speaks',
  icehouse: 'Yesterday’s frozen slates', tunnels: 'Lost gold in the dark', belltower: 'Ring it: your slate counts twice',
  clock: 'THE BELL BOARD: where candles vanished, and when', observatory: 'Spyglass: everyone on your map', battlements: 'Gold in the gulls’ nests',
  rookery: 'A raven’s note: whom a guest trusts', turret: 'The ritual altar',
}

/** A bell tolls: the ledgers close a line, and somewhere a ritual candle may go out. */
function ringBell() {
  const out = run('ringBell')
  for (const c of out) scene.dropCandle(c.room)
  bellToast(out.length)
  scene.pickups = scene.pickups.filter(k => (k.kind !== 'purse' || g.log.purses?.includes(k.room!)) && (k.kind !== 'coin' || k.sid === undefined || g.log.strays?.some(c => c.id === k.sid))) // the bots pry purses and pick up coins too
  strikesTick()
}
/** The dagger (K): a Hollow beside a guest, with nobody else in sight. */
function stabKey() {
  if (g.phase !== 'explore' || !g.you.alive || !g.you.traitor || scene.paused) return
  if (!g.items.dagger) return toast(g.stock.dagger ? `No dagger. The Steward sells one (${DAGGER_COST} silver), once a game.` : 'No dagger. The only one is gone.')
  if (!g.canStrike) return toast(g.strike ? 'Blood has already been spilled today. Wait for tomorrow.' : 'The blade has done all the contract allows.')
  const r = scene.reach()
  if (!r) return toast('Nobody within reach.')
  if (r.seen && Date.now() - stabArmed > 3000) { stabArmed = Date.now(); return toast(`${r.ws.map(w => g.players[w].name).join(' and ')} could see you. Press K again to strike anyway, and be named for it.`) }
  stabArmed = 0
  const room = areaAt(scene.me.x, scene.me.y) as Room, v = g.players[r.id], res = run('stab', r.id, g.seat, room)
  if (res === null) return toast(g.known.has(r.id) ? `The blade refuses ${v.name}: one of your own.` : 'The blade won’t go.')
  if (res === 'shielded') { scene.shake(4); scene.burst(scene.me.x, scene.me.y - 20, 'frost', 22); scene.floatText(scene.me.x, scene.me.y - 40, 'BLOCKED!', '#8fd0ff'); toast(`${v.name}’s shield turns your blade. They saw your face.`); return render() }
  const told = room && isRoom(room) ? r.ws.filter(w => !g.isHuman(w) && run('sawHatch', w, g.seat, room, 'stab') !== false) : [] // people watching report from their own screens
  strikesTick()
  if (told.length) { scene.flash('#ff5d6c'); toast(`${told.map(w => g.players[w].name).join(' and ')} saw the blade. Expect your name at the table.`) }
  render()
}
let stabArmed = 0, paperK = ''
/** The poison (P): pour it on the station in the room you stand in. */
function poisonKey() {
  if (g.phase !== 'explore' || !g.you.alive || !g.you.traitor || scene.paused) return
  const room = areaAt(scene.me.x, scene.me.y)
  if (!g.items.vial) return toast(g.stock.poison ? `No poison. The Steward sells one vial (${POISON_COST} silver), once a game.` : 'No poison left in the castle.')
  if (!room || !isRoom(room) || !ROOM_GAMES[room]) return toast('Stand in a room with a task station.')
  if (scene.reach()) return toast('Not with someone beside you.')
  if (run('poisonStation', room)) { scene.burst(scene.me.x, scene.me.y - 10, 'mint', 18); scene.burst(scene.me.x, scene.me.y - 10, 'smoke', 10); scene.floatText(scene.me.x, scene.me.y - 34, 'POISONED', '#7dff9a'); toast(`You tip the vial over the ${ROOM_NAME[room]} station. The next Keeper to work it won’t see dusk.`); render() }
}
let strikesSeen = 0
/** Free talk at the table: a minute of discussion, then the slates. */
const TALK_SECS = 60
let talkUntil = 0, sayFocus = false
/** Send a Round Table line to the friends at the table (a person's own words unless a bot's seat is given). */
function tshare(text: string, who = g.seat) { if (mp) mp.net.send({ t: 'tchat', s: who, text, day: g.day, h: who === g.seat }) }
/** While the table talks the bots keep talking too: a suspicion said out loud, or where they were. */
let chatterAt = 0, chatterN = 0
/** Player settings, kept in this browser: how much the bots talk at the table, text size, calm motion. */
type Prefs = { chatter: 0 | 4 | 10; big: boolean; calm: boolean; tour: boolean }
const prefs: Prefs = (() => { try { return { chatter: 10, big: false, calm: false, tour: false, ...JSON.parse(localStorage.getItem('hm.prefs') ?? '{}') } } catch { return { chatter: 10, big: false, calm: false, tour: false } } })()
function applyPrefs() { scene.calm = prefs.calm; document.documentElement.classList.toggle('big', prefs.big); document.documentElement.classList.toggle('calm', prefs.calm); try { localStorage.setItem('hm.prefs', JSON.stringify(prefs)) } catch { /* private mode */ } }
applyPrefs()
let lobbyTab: 'play' | 'guest' | 'set' = 'play'
const chatUsed = new Set<string>()
function chatter(): { who: number; text: string } | null {
  const bots = g.bots.filter(b => b.alive && b.id !== g.silenced)
  if (!bots.length) return null
  const last = sheet?.k === 'murmurs' ? sheet.said.at(-1)?.who : undefined // play-tests: one guest posted four lines in a row
  const b = pickOne(bots.length > 1 ? bots.filter(x => x.id !== last) : bots), al = g.alibi[b.id] ?? []
  const fresh = (opts: string[]) => { const left = opts.filter(o => !chatUsed.has(o)); const o = pickOne(left.length ? left : opts); chatUsed.add(o); return o } // each line once before any repeats
  if (al.length && Math.random() < 0.3) { const a = pickOne(al); return { who: b.id, text: fresh(CHAT.where).replace('{r}', ROOM_NAME[a.room]).replace('{b}', String(a.bell + 1)) } }
  const pool = g.alive.filter(p => p.id !== b.id && (!b.traitor || !p.traitor)) // a Hollow never points at a partner
  if (!pool.length) return null
  const t = b.traitor ? pool.reduce((m, p) => g.avgSus(p.id) > g.avgSus(m.id) ? p : m) : g.topSuspect(b.id)
  return t ? { who: b.id, text: fresh(CHAT.muse).replace(/\{t\}/g, t.name) } : null
}
setInterval(() => { // the host (or a solo game) speaks for the bots; friends get the same lines
  if (sheet?.k !== 'murmurs' || (mp && !mp.host) || Date.now() >= talkUntil || Date.now() < chatterAt || chatterN >= prefs.chatter) return
  const box = document.getElementById('say') as HTMLInputElement | null
  if (pressing || (box && document.activeElement === box && box.value)) { chatterAt = Date.now() + 1500; return } // you're typing or clicking: the bots wait
  chatterAt = Date.now() + 5000 + Math.random() * 4000
  const x = chatter()
  if (!x) return
  chatterN++; sheet.said.push(x); tshare(x.text, x.who); render()
}, 1000)
/** The Hollow's table at the altar, tonight. */
let hollowFeed: { day: number; lines: { who: number; text: string; you?: boolean }[] } = { day: -1, lines: [] }
const y0 = () => g.you
setInterval(() => { // the discussion clock ticks without rebuilding the table (that would eat what you're typing)
  const el = document.getElementById('talkT')
  if (!el || sheet?.k !== 'murmurs') return
  const left = Math.max(0, Math.ceil((talkUntil - Date.now()) / 1000)), n = CHAT_MAX - (g.me.chats ?? 0)
  if (left === 0 && y0().alive && !g.acted) { act('silent', 0); return act('toSlate', 0) } // play-test: time up means time up, not a wait on STAY QUIET
  if (left === 0 && !el.textContent?.includes('CLOSED')) return render()
  if (left > 0 && n > 0) { el.textContent = `DISCUSSION ${clock(left)} · ${n} left`; el.classList.toggle('red', left <= 10) }
}, 1000)
window.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.target as HTMLElement)?.id === 'say') { e.preventDefault(); act('say', 0) } })
/** Daylight deaths and near misses, the dagger's and the poison's, shown as they land: a body stays where they fell. */
function hollowTable(who: (id: number) => string) {
  const lines = hollowFeed.day === g.day ? hollowFeed.lines : []
  if (!lines.length && !g.alive.some(p => p.traitor && !p.isYou && !g.isHuman(p.id))) return ''
  const n = CHAT_MAX - (g.me.hchats ?? 0), heard: string[] = []
  const feed = lines.map(l => { const t = l.you ? esc(l.text) : esc(voiced(l.who, l.text, [...heard], '', 'A secret meeting of the Hollow at the Turret altar, at night: only the Hollow hear this. Plan the kill.')); heard.push(`${l.you ? 'You' : g.players[l.who].name}: ${l.text}`)
    return `<div class="msg ${l.you ? 'me' : ''}"><div class="bub"><b class="red">${l.you ? 'You' : who(l.who)}</b><p>${t}</p></div></div>` }).join('')
  return `<aside class="chat htable"><div class="chathead">${ico('dagger', 16)} THE HOLLOW’S TABLE<span>only you and your partners hear this</span></div><div class="feed" id="feed">${feed}</div>
    <div class="say"><div class="sayrow"><input id="say" maxlength="140" autocomplete="off" placeholder="${n > 0 ? 'Name a Keeper, argue the kill…' : 'Enough talk. Chalk a name.'}" ${n > 0 ? '' : 'disabled'}><button class="btn small" data-act="say" ${n > 0 ? '' : 'disabled'}>SAY</button></div></div></aside>`
}
/** Could your own eyes see this guest right now (for a deed done in front of you)? */
function sawDoer(id: number) {
  const a = scene.actors.get(id)
  return !!a && g.you.alive && !scene.ghost && id !== g.seat && !a.hidden && scene.watchers(a.x, a.y, id).includes(g.seat)
}
function strikesTick() {
  for (; strikesSeen < g.strikes.length; strikesSeen++) {
    const s = g.strikes[strikesSeen], v = g.players[s.victim]
    if (s.day !== g.day) continue
    if (s.how === 'stabbed' || s.how === 'poisoned') {
      const saw = scene.fall(v.id), where = s.room ? `the ${ROOM_NAME[s.room]}` : 'the corridor'
      if (g.strike?.by === g.seat && g.strike.victim === v.id && s.how === 'stabbed') scene.burst(scene.me.x, scene.me.y - 20, 'blood', 20)
      if (g.strike?.by === g.seat && g.strike.victim === v.id) toast(s.how === 'stabbed' ? `Your blade finds ${v.name}. Nobody saw. Tonight the contract makes it official, without a single candle.` : `${v.name} drinks from your poisoned station and falls.`)
      else if (v.isYou) { scene.flash('#c0283a'); toast(s.how === 'stabbed' ? 'A blade, from behind. The castle goes dark around you. You walk on as a ghost.' : 'The station was poisoned. Your throat burns, the floor rushes up. You walk on as a ghost.') }
      else if (saw && s.how === 'stabbed' && g.strike?.victim === v.id && sawDoer(g.strike.by) && s.room && run('sawHatch', g.seat, g.strike.by, s.room, 'stab') !== false) {
        scene.flash('#c0283a'); scene.shake(6); toast(`You saw ${g.players[g.strike.by].name} strike ${v.name} down in ${where}! Written in your notebook.`) }
      else if (saw) toast(`${v.name} ${s.how === 'stabbed' ? 'drops without a sound' : 'clutches their throat and falls'}. Right there, in ${where}.`)
      else toast(`A scream echoes from ${where}. Someone will not see dusk.`)
      sealedLog.push(`Day ${g.day}: ${v.name} fell by day (${s.how}). The contract makes it official tonight: the Hollow spend one of their two kills without candles.`)
    } else if (s.how === 'shielded' && v.isYou) { scene.flash('#8fd0ff'); scene.shake(4); scene.burst(scene.me.x, scene.me.y - 20, 'frost', 26); scene.floatText(scene.me.x, scene.me.y - 44, 'SHIELD BROKE', '#8fd0ff') }
    if (s.how === 'shielded' && v.isYou) toast('A blade came at you, and your shield turned it. Check your notes: you saw the hand.')
    else if (s.how === 'saved' && v.isYou) { scene.flash('#7dff9a'); scene.burst(scene.me.x, scene.me.y - 20, 'mint', 24); scene.floatText(scene.me.x, scene.me.y - 44, 'ANTIDOTE!', '#7dff9a') }
    if (s.how === 'saved' && v.isYou) toast('The station was poisoned. Your antidote saved you.')
  }
}
let boardSaid = 0
function bellToast(taken: number) {
  scene.shake(2); chime(g.bell)
  if (g.you.alive) {
    const here = areaAt(scene.me.x, scene.me.y), room = here && isRoom(here) ? ROOM_NAME[here] : null
    document.querySelector('.bellban')?.remove()
    if (taken) boardSaid = g.day // the Bell Board hint once a day, not every bell
    const el = document.createElement('div'); el.className = `bellban${sheet?.k === 'task' || sheet?.k === 'fake' ? ' side' : ''}` // a task is open: dock to the corner, off its instructions
    el.innerHTML = `<span class="bbell">${ico('bell', 48)}</span><div><b>BELL ${g.bell} OF ${BELLS}</b>
      <p>${room ? `You were in the <em>${esc(room)}</em>: its ledger counts you.` : `You were in ${here ? esc(ROOM[here].label.replace(/^(?!the )/i, 'the ')) : 'a corridor'}: no ledger counts you there.`}</p>
      ${taken ? `<p class="red">${taken === 1 ? 'A ritual candle has' : taken + ' ritual candles have'} vanished.${boardSaid === g.day ? '' : ' The Clock room’s Bell Board knows where.'}</p>` : ''}
      <small>Remember who was where: alibis at the table are checked against these counts.</small></div>`
    document.body.append(el); setTimeout(() => el.remove(), 5200)
  }
  render()
}

function nightFalls() {
  hideToast()
  if (g.phase !== 'night' && g.phase !== 'end') return watch() // a friend left while you read the reveal, and the night already went ahead
  sync()
  if (g.phase === 'end') return render()
  stage = `${g.day}:night` // so a game that ends tonight goes to the dawn, not back to the slates
  scene.sleepAll()
  Object.assign(scene, { night: true, lightsUp: false, nightWalk: false, storm: false })
  setAccess()
  if (!g.you.alive) return nightGo()
  if (g.you.traitor) return startHollowWalk()
  startWalk()
  if (g.planNight().recruit === g.seat) letterArrives() // the Hollow chose you: it comes tonight, while the castle sleeps
}
/** The red letter's delivery: a few seconds into the night, a red envelope slides under your door. */
let letterAnswer: boolean | null = null, letterHand = false // a sealed game's answer, given tonight, sent with tomorrow's move
function letterArrives() {
  letterAnswer = null
  setTimeout(() => {
    if (g.phase !== 'night' || !scene.nightWalk) return
    letterHand = chamberAt(scene.me.x, scene.me.y) !== g.seat // out of your chamber: a hooded figure finds you instead
    scene.flash('#5a0a14'); scene.burst(scene.me.x, scene.me.y + 6, 'blood', 10); scene.floatText(scene.me.x, scene.me.y - 30, '✉ A RED LETTER', '#ff5d6c')
    toast(letterHand ? 'A hooded figure brushes past you in the dark and presses a red envelope into your hand. Gone before you can turn.' : 'Something slides under your door: a red envelope, sealed in black wax.')
    const show = () => { if (g.phase !== 'night' || !scene.nightWalk) return; if (sheet) return void setTimeout(show, 1000); readLetterNow() }
    setTimeout(show, 1600)
  }, 4000)
}
function readLetterNow() { sheet = g.sealed ? { k: 'redLetter', open: false, night: true } : { k: 'recruitLetter' }; render() }

function startWalk() {
  sheet = null
  walkSaw = []; walkSeen = false; walkEar = false; cloaks = 0
  walkLeft = WALK_SECONDS
  scene.nightWalk = true
  setAccess()
  scene.creep(g.alive.filter(p => p.traitor && !p.isYou).map(p => p.id))

  toast('Night. You wake in your chamber. Watch the halls for cloaked figures: no faces, but where they go tells you something. Or press E at your bed to sleep.')
  render()
}
/** A Hollow's night: no menu. Walk to the Turret altar and decide there, or stay in bed and let the others decide. */
function startHollowWalk() {
  sheet = null
  walkLeft = WALK_SECONDS
  scene.nightWalk = true
  setAccess()
  scene.creep([])
  { const p = randomPointIn('library', scene.rand); scene.slipOut(g.seat, p.x, p.y) } // a Hollow slips out unseen: the night starts in the Library, by the red bookcase
  scene.toAltar(g.partners().filter(p => p.alive).map(p => p.id))
  toast('Night. You slipped out unseen and stand in the Library. Through the red bookcase to the Turret altar before dawn: cloaked, nobody can tell who you are.')
  render()
}
function endWalk() {
  if (g.you.traitor) return nightGo(undefined, { spare: true }) // dawn caught you away from the altar
  scene.nightWalk = false
  for (const id of walkSaw) run('note', 'Night walk', [`After dark you put a name to a cloaked figure: ${g.players[id].name}, out of bed.`])
  run('choose', { kind: 'walk', seen: walkSeen }) // out of bed at dawn: you walked (doors aren't guarded)
  sheet = { k: 'walkDone', saw: walkSaw, seen: walkSeen }
  render()
}

/** What a Hollow can still do on a night without blood. */
const living = () => g.partners().filter(p => p.alive)
const HOLLOW_QUIET = () => `
  <button class="choice" data-act="hollowPick" data-id="2">${ico('scroll', 32)}<b>FORGE A LETTER</b><span>Plant black-sealed proof in a Keeper’s drawer.</span><small>Whoever searches it suspects them.</small></button>
  <button class="choice" data-act="hollowPick" data-id="3">${ico('eye', 32)}<b>LISTEN AT A DOOR</b><span>Hear whom a Keeper suspects most.</span><small>Know who is onto you.</small></button>
  <button class="choice" data-act="hollowPick" data-id="4">${ico('note', 32)}<b>PLANT A FAKE CLUE</b><span>Ink a false signature into one room’s ledger for tomorrow.</span><small>An extra name makes a lie in that room harder to dispute.</small></button>
  <button class="choice" data-act="keep">${ico('candle', 32)}<b>HIDE A CANDLE</b><span>One more candle still burns tomorrow night.</span><small>Brings the ritual closer.</small></button>`

/** Your night is in. Solo it resolves now; with friends you wait for the last one. */
function nightDone(ok: boolean) {
  scene.nightWalk = false
  if (ok) return watch()
  sheet = { k: 'wait', what: 'night' }
  render()
}
function toBreakfast() {
  hideToast()
  if ($('use').textContent?.includes('Sleep')) $('use').hidden = true // the bed button belongs to the night only
  sync()
  scene.gather()
  Object.assign(scene, { night: false, lightsUp: true, nightWalk: false })
  if (g.log.murdered !== null) { scene.flash('#ff2d3c'); scene.shake(8) }
  sheet = g.you.alive || g.log.murdered === g.seat ? { k: 'dark' } : null // the night's last beat before the guests come down
  render()
}

// ---------------------------------------------------------------- actions

/** Your slate is in: the reveal, or a wait while the others chalk theirs. */
/** Seat a sealed table: your wallet here, the deal on chain, your role decrypted with your own key. */
async function enterSealed() {
  clearTimeout(preT)
  const ready = playMode !== 'own' && !mp && pre?.key === preKey() ? pre : null, notes = ready?.notes ?? []
  pre = null
  sealing = { what: 'table', done: [], t0: Date.now(), notes }; startTour(); render()
  if (mp?.host) mp.net.send({ t: 'sealing' }) // play-test: friends sat outside until the deal landed; now every screen seals together
  try {
    wardRelic = false; proof = null; dayProof = chainQ = Promise.resolve(); chronicling = false; proofTx.clear(); chainSilver = null; silverH = undefined; proofs.clear(); nightsSent.clear()
    const friends = new Map([...friendAddr].filter(([s]) => g.humans.includes(s)))
    if (mp?.host && friends.size < g.humans.length - 1) throw new Error('a friend’s wallet hasn’t arrived yet')
    const open = () => openSealed(g.seats, g.hollowCount, g.candleNeed, n => notes.push(n), playMode === 'own' ? ownSigner ?? undefined : undefined, friends)
    sealedT = await (ready?.p ?? open()).catch(e => { console.warn('seal failed, trying once more', e); return open() }) // a quiet second try: Sepolia drops the odd call
    sealedLog.push(...notes)
    if (mp?.host && friends.size) { // each friend opens their own seat and decrypts their own letter
      const t = sealedT
      for (const [net, seat] of mp.peers) mp.net.send({ t: 'sealed', to: net, id: t.id, contract: t.contract, chainOf: t.chainOf, me: seat, runner: t.runner })
      const until = Date.now() + 180_000
      while (t.dealt.some(d => d === undefined)) {
        if (Date.now() > until) throw new Error('a friend never opened their letter')
        await new Promise<void>(r => { rolesIn = r; setTimeout(r, 2000) })
      }
    }
    tourReady = true; render()
    if (!tourSkipped) await new Promise<void>(r => { tourGate = r }) // the Steward finishes the tour (or you skip it) before the letter opens
    g.sealed = true
    run('start', undefined, sealedT.dealt as boolean[])
    for (const m of sealedT.mates) g.known.add(m) // the contract shows each Hollow their partners (myMates), so the letter does too
    if (!mp && g.you.traitor) for (const q of g.partners()) g.known.add(q.id) // play-test #8: a solo Hollow never saw their partner; the contract names them, so the letter always does
    if (!mp) chainDawn(sealedT)
  } catch (e) { sealedT = null; stopTour(); sheet = { k: 'title', panel: 'setup' }; if (mp?.host) mp.net.send({ t: 'sealfail' }); toast(`Couldn’t seal the table: ${plainErr(e)}. Try again in a moment.`); return } finally { sealing = null; stopTour(); render() }
  hideToast() // no error from an earlier try outlives the seal that landed
  watch()
}
/** A friend's tab: the host sealed the table; open your own seat, decrypt your own letter, tell the host's game. */
async function friendSeal(id: string, contract: string, chainOf: number[], runner?: string) {
  if (!mp) return
  sealing = { what: 'table', done: [], t0: Date.now(), notes: [] }; startTour(); tourSkipped = true; sheet = null; render()
  try {
    sealedT = await joinSealed(id, contract, chainOf, mp.seat, playMode === 'own' ? ownSigner : null)
    if (runner && ethers.isAddress(runner)) void sealedT.seat.setOperator(runner).catch(e => console.warn('stand-in not set', e)) // if you drop, the runner may send a blank for you, nothing else
    sealedLog.push(`Game #${id}: you decrypted your own letter with your own key. The host never sees it on chain.`)
    tourReady = true; render()
    mp.net.send({ t: 'role', to: mp.hostId, hollow: !!sealedT.dealt[mp.seat] })
  } catch (e) { sealing = null; stopTour(); toast(`Couldn’t open your seat: ${plainErr(e)}. Ask the host to seal again.`); render() }
}
/** Your slate. Sealed: every slate goes to the contract encrypted (yours from this tab), and its verdict stands. */
function slateGo(target: number | null) {
  if (!sealedT) return slated(run('vote', target))
  const t = sealedT, moves = g.dayMoves(g.ballots(target)), mine = moves[g.seat] ?? null // struck down today, you still send a blank: the chain counts you until tonight
  if (guest()) { // a friend's slate goes on chain from their own tab; the host's runner closes the day
    if (mine) void myDay(t, mine, g.day).catch(e => toast(`Your slate didn’t reach the chain: ${plainErr(e)}`))
    return slated(run('vote', target))
  }
  altarToday = g.alive.filter(p => p.traitor).reduce((a, p) => a + Math.min(moves[p.id]?.candles ?? 0, CANDLE_CAP), 0) // what the contract sums for tonight
  for (const h of g.humans) delete moves[h] // friends send their own
  const out = run('vote', target) as Player | null | undefined, day = g.day
  const want = () => out !== undefined ? (out ? out.id : null) : g.log.banished // with friends the castle's count may land after yours
  proof = { day, state: 'sealing' }; proofs.set(`d${day}`, 'sealing')
  dayProof = chainQ.then(() => sealedDay(t, mine, moves, undefined, (g.away ??= []))).then(r => {
    if (t !== sealedT) return
    if (r.banished !== want()) { proof = { day, state: 'fail' }; proofs.set(`d${day}`, 'fail'); sheet = { k: 'halt', why: `The contract banished ${r.banished === null ? 'nobody' : g.players[r.banished].name}, but the castle counted ${out ? out.name : 'nobody'}.` }; return render() }
    proof = { day, state: 'ok' }; proofs.set(`d${day}`, 'ok'); if (r.tx) proofTx.set(`d${day}`, r.tx)
    if (sealedT) refreshSilver(sealedT) // the day's silver is minted with the slates
    sealedLog.push(`Day ${day}: the contract counted every slate under encryption, and Zama’s KMS proved the same verdict the castle showed.`)
    render()
  }, e => { if (t !== sealedT) return; proof = { day, state: 'fail' }; proofs.set(`d${day}`, 'fail'); (console.warn(e), toast('The chain didn’t confirm this one. The game goes on; the seal chip shows it unproven.')); render() })
  chainQ = dayProof
  slated(out)
}
/** A solo sealed night, at once: the castle works out the contract's verdict from the very moves it sends (every
 *  blade, candle and Ward is known to this tab in solo play), shows it, and the chain proves it behind the play.
 *  If the chain ever disagrees, the game halts, as the day does. */
/** The contract's night worked out in the clear from the same inputs (nightVerdict), in chain seats. */
function predictNight(t: Sealed, full: Record<number, NightMove>, wards: Set<number>) {
    const at = <T>(f: (e: number) => T) => Array.from({ length: t.n }, (_, c) => f(t.toEngine(c)))
    const c = (e: number | null | undefined) => e === null || e === undefined ? null : t.toChain(e)
    return nightVerdict({
      alive: at(e => g.chainAlive.some(p => p.id === e)), hollow: at(e => g.players[e].traitor),
      blade: at(e => { const b = c(full[e]?.blade); return b !== null && full[e]?.spare ? b + SPARE : b }), spares: g.spares, arms: g.arms,
      altar: altarToday, need: g.candleNeed, ward: at(e => (e === g.seat ? wardRelic : wards.has(e)) || !!((g.chainBag[e] ?? 0) & BIT.shield)),
    })
}
function instantNight(t: Sealed, full: Record<number, NightMove>, mine: NightMove | null, moves: Record<number, NightMove>, victim: number | undefined, o: NightOpts) {
  busy = true
  const slow = setTimeout(() => toast('The chain is still catching up on the day. A moment…'), 1500)
  void botWards.then(wards => {
    clearTimeout(slow)
    const v = predictNight(t, full, wards)
    const guess = { victim: v.victim === null ? null : t.toEngine(v.victim), held: v.held }, day = g.day
    if (v.shattered !== null) {
      const e = t.toEngine(v.shattered)
      if (!(e === g.seat ? wardRelic : wards.has(e))) { // no Ward: the contract spent the shield in their bag
        g.chainBag[e] = (g.chainBag[e] ?? 0) & ~BIT.shield; g.players[e].shield = false
        if (e === g.seat) g.findings.unshift({ day, room: 'The Steward’s shield', lines: ['Someone came for you in the night. The shield you bought turned the blade, and broke. The contract spent it from your sealed bag.'], fx: 'shield' })
      } else if (e === g.seat) { wardRelic = false; g.you.shield = false; g.findings.unshift({ day, room: 'Sealed relic', lines: ['Your Ward shattered in the night. Someone came for you, and it turned the blade.'], fx: 'shield' }) }
      else wards.delete(e)
    }
    g.chainNight = guess; nightsSent.set(day, full)
    proof = { day, state: 'sealing', night: true }; proofs.set(`n${day}`, 'sealing')
    const p = chainQ.then(() => sealedNight(t, mine, moves)).then(r => {
      if (t !== sealedT) return
      if (r.victim !== guess.victim || r.held !== guess.held) { proof = { day, state: 'fail', night: true }; proofs.set(`n${day}`, 'fail'); sheet = { k: 'halt', why: `The contract’s night (${r.victim === null ? (r.held ? 'the door held' : 'nobody died') : `${g.players[r.victim].name} died`}) differs from what the castle showed.` }; return render() }
      proof = { day, state: 'ok', night: true }; proofs.set(`n${day}`, 'ok'); if (r.tx) proofTx.set(`n${day}`, r.tx)
      sealedLog.push(`Night ${day}: the contract weighed the blade, the candles and the Wards under encryption, and Zama’s KMS proved the same verdict the castle showed.`)
      render()
    }, e => { if (t !== sealedT) return; proof = { day, state: 'fail', night: true }; proofs.set(`n${day}`, 'fail'); (console.warn(e), toast('The chain didn’t confirm this one. The game goes on; the seal chip shows it unproven.')); render() })
    chainQ = p
    chainDawn(t) // tomorrow's bot searches go on chain right behind the night
    busy = false
    nightDone(run('night', victim, o))
  })
}
/** Your night. Sealed: your blade (or a blank) goes to the contract encrypted; it alone decides who dies. */
function nightGo(victim?: number, o: NightOpts = {}) {
  if (!sealedT) return nightDone(run('night', victim, o))
  const t = sealedT, moves = g.nightMoves(victim, o.recruit), mine = moves[g.seat] ?? null
  if (guest()) {
    if (mine) void myNight(t, mine, g.day).catch(e => toast(`Your night move didn’t reach the chain: ${plainErr(e)}`))
    actExtra = { move: mine ?? { blade: null }, guard: wardRelic || !!((g.chainBag[g.seat] ?? 0) & BIT.shield) } // the host shows the verdict from every exact move
    return nightDone(run('night', victim, o))
  }
  const full = { ...moves }
  for (const h of g.humans) delete moves[h]
  if (!mp) return instantNight(t, full, mine, moves, victim, o)
  // play-test: the host used to wait for the chain's proof (5+ minutes on Sepolia) before anyone's night ended. Now, as
  // solo, the verdict shows once every person's move is in (friends send theirs with their night) and the chain proves it behind
  hostNight = { day: g.day, full, chain: chainQ.then(() => sealedNight(t, mine, moves, undefined, (g.away ??= []))) }
  chainQ = hostNight.chain.catch(() => {})
  primeNight()
  nightDone(run('night', victim, o))
}
let hostNight: { day: number; full: Record<number, NightMove>; chain: Promise<Awaited<ReturnType<typeof sealedNight>>> } | null = null
const friendNight = new Map<number, { move: NightMove; guard: boolean }>()
/** Host with friends: once every living person's night move is in, set the verdict the contract will reach (checked when its proof lands). */
function primeNight() {
  const t = sealedT, h = hostNight
  if (!t || !mp?.host || !h || h.day !== g.day || g.humans.some(s => s !== g.seat && g.players[s].alive && !friendNight.has(s))) return
  const full = { ...h.full }, wards = new Set(botWardsNow), day = g.day
  const friendGuarded = new Set<number>()
  for (const [s, f] of friendNight) { full[s] = f.move; if (f.guard) { wards.add(s); friendGuarded.add(s) } }
  hostNight = null; friendNight.clear()
  const v = predictNight(t, full, wards), guess = { victim: v.victim === null ? null : t.toEngine(v.victim), held: v.held }
  if (v.shattered !== null) { // a Ward or a bought shield turned the blade: the castle spends it, as the contract did
    const e = t.toEngine(v.shattered)
    if (e === g.seat && wardRelic) { wardRelic = false; g.you.shield = false; g.findings.unshift({ day, room: 'Sealed relic', lines: ['Your Ward shattered in the night. Someone came for you, and it turned the blade.'], fx: 'shield' }) }
    else if (!friendGuarded.has(e) || e === g.seat) { g.chainBag[e] = (g.chainBag[e] ?? 0) & ~BIT.shield; g.players[e].shield = false }
  }
  g.chainNight = guess; nightsSent.set(day, full)
  proof = { day, state: 'sealing', night: true }; proofs.set(`n${day}`, 'sealing')
  h.chain.then(r => {
    if (t !== sealedT) return
    if (r.victim !== guess.victim || r.held !== guess.held) { proof = { day, state: 'fail', night: true }; proofs.set(`n${day}`, 'fail'); sheet = { k: 'halt', why: `The contract’s night (${r.victim === null ? (r.held ? 'the door held' : 'nobody died') : `${g.players[r.victim].name} died`}) differs from the castle’s.` }; return render() }
    proof = { day, state: 'ok', night: true }; proofs.set(`n${day}`, 'ok'); if (r.tx) proofTx.set(`n${day}`, r.tx)
    sealedLog.push(`Night ${day}: the contract weighed the blade, the candles and the Wards under encryption, and Zama’s KMS proved the same verdict the castle showed.`)
    share(); render()
  }, e => { if (t !== sealedT) return; console.warn(e); proof = { day, state: 'fail', night: true }; proofs.set(`n${day}`, 'fail'); toast('The chain didn’t confirm this one. The game goes on; the seal chip shows it unproven.'); render() })
}
function slated(out: Player | null | undefined) {
  sheet = out === undefined ? { k: 'wait', what: 'slates' } : { k: 'reveal', out }
  sync(); render() // a sealed verdict lands outside a click handler, so nothing else redraws
}
let leaving = false
function act(a: string, id: number) {
  if (busy && a !== 'book') return // the notebook opens and closes even mid-animation
  const y = g.you
  switch (a) {
    case 'enter': if (guest()) break
      if (sheet?.k === 'title' && sealedOn && !entering) { // the great door opens and the view walks in
        entering = true; doorT = performance.now(); $('sheet').classList.add('entering')
        setTimeout(() => { entering = false; sheet = null; void enterSealed() }, 1700); return
      }
      if (sheet?.k === 'title') sheet = null; if (sealedOn) { void enterSealed(); break } run('start', practice ?? undefined); return watch()
    case 'sealed':
      if (id && g.seats > 12) { toast('The contract seats at most 12 guests.'); break }
      if (!id) { sealedOn = false; break }
      void chainInfo().then(i => { if (!i?.rpc) return toast('No local FHE chain is running. Start it with: npm run chain'); sealedOn = true; render() })
      break
    case 'practice': practice = ([null, 'keeper', 'hollow'] as const)[id]; break
    case 'seal': letterOpen = true; break
    case 'day1': return startDay()
    case 'tap': case 'pad': case 'crank': return miniInput(a, id)
    case 'sabotage': if (sheet?.k === 'mission') sheet.sabotage = !sheet.sabotage; break
    case 'missionGo': sheet = null; toast(`Day ${g.day}. ${g.torches} room task${g.torches === 1 ? '' : 's'}.${g.log.sealed.length ? ` Sealed today: ${g.log.sealed.map(r => ROOM_NAME[r]).join(', ')}.` : ''} ${g.you.traitor ? 'Carry red ritual candles to the Turret before the Keepers snuff them.' : 'Find the ritual candles before the Hollow do.'}`); break
    case 'close': sheet = null; break
    case 'dawn': {
      const mine = g.letter?.to === g.seat && g.letter.day >= g.day - 1 && g.letter.join === undefined && g.you.alive // the Dawn card runs before the day turns: the letter is tonight's
      if (mine && letterAnswer !== null) { run('readLetter', letterAnswer); letterAnswer = null; sheet = null; break } // answered in the night
      sheet = mine ? { k: 'redLetter', open: false } : null; break // a friend's letter (a person chose you at the altar) still comes at dawn
    }
    case 'redOpen': if (sheet?.k === 'redLetter') { document.querySelectorAll('.redwax').forEach(b => b.classList.add('crack')); setTimeout(() => { if (sheet?.k === 'redLetter') { sheet.open = true; render() } }, 520); return } break
    case 'redJoin': case 'redBurn': if (sheet?.k === 'redLetter' && sheet.night) { letterAnswer = a === 'redJoin'; sheet = null; toast(letterAnswer ? 'You press your thumb into the black wax. It rides in tomorrow’s sealed move: when tomorrow’s slates close, you are Hollow.' : 'The letter curls in the candle flame. Nobody will know it came.'); return render() }
      run('readLetter', a === 'redJoin'); toast(a === 'redJoin' ? 'You press your thumb into the black wax. It rides in your next sealed move: when those slates close, you are Hollow.' : 'The letter curls in the candle flame. Nobody will ever know it came: the contract never says.'); sheet = null; break
    case 'split': toast(run('split') ? 'Crack! The wax splitter bites one ritual candle on the altar in two. The Hollow are one short.' : 'No ritual candle burns on the altar yet. You keep the splitter for another day.'); break
    case 'play': { // the wax seal cracks, then the invitation unfolds
      if (sheet?.k !== 'title' || sheet.panel) break
      document.querySelectorAll('.twaxbtn').forEach(b => b.classList.add('crack'))
      setTimeout(() => {
        if (sheet?.k !== 'title') return
        sheet.panel = known() ? 'lobby' : 'mode' // known: your lobby; otherwise the door (quick play, Google, wallet, a code)
        $('sheetIn').scrollTo(0, 0); render()
      }, 520); return
    }
    case 'quick': party = 'solo'; playMode = 'quick'; viaMode = true; if (sheet?.k === 'title') sheet.panel = 'guest'; break
    case 'guestBack': if (sheet?.k === 'title') sheet.panel = known() ? 'lobby' : viaMode ? 'mode' : null; break // back where you came from
    case 'lobbyOwn': void connectWallet(); return
    case 'walletOut': ownSigner = null; ownAddr = ''; playMode = null; if (sheet?.k === 'title') sheet.panel = acct ? 'lobby' : null; break
    case 'pick': myPick = CAST[id][0]; localStorage.setItem('hm.pick', myPick); applyPick(); g = new Game(Date.now() >>> 0, { chapter, seats }); scene.actors.clear(); startLobby(); return
    case 'guestok':
      if (sheet?.k !== 'title') break
      if (party === 'join') { if (!mp) joinCode(partyCode); sheet.panel = 'room'; break }
      if (party === 'host' && !mp) hostRoom()
      sheet.panel = 'setup'; if (playMode === 'quick' && !mp) preseal(); break
    case 'party': if (sheet?.k === 'title') sheet.panel = known() ? 'lobby' : 'mode'; break // old links: the door, or your lobby
    case 'partySolo': case 'partyHost': case 'partyJoin': {
      if (a === 'partyJoin') { partyCode = (($('jcode') as HTMLInputElement | null)?.value ?? partyCode).trim().toUpperCase(); if (!/^[A-Z]{4}$/.test(partyCode)) { toast('A room code is four letters.'); break } }
      party = a === 'partySolo' ? 'solo' : a === 'partyHost' ? 'host' : 'join'
      if (playMode !== 'own') playMode = 'quick' // Google: the account's wallet; a guest: a tab wallet; your own wallet stays yours
      viaMode = !known() // a guest joining by code goes back to the door
      if (sheet?.k === 'title') sheet.panel = 'guest'; break
    }
    case 'copyCode': if (mp) void navigator.clipboard?.writeText(`${location.origin}${location.pathname}?room=${mp.code}`).then(() => toast('Invitation link copied.'), () => toast(`Copy this link: ${location.origin}/?room=${mp?.code}`)); return
    case 'own': void connectWallet(); return
    case 'stab': stabKey(); return
    case 'flood': flood(); return render()
    case 'pour': poisonKey(); return
    case 'resume': void resumeGame(); return
    case 'lobby': if (sheet?.k === 'title') sheet.panel = known() ? 'lobby' : null; break
    case 'signOut': signOut(); break
    case 'ltab': lobbyTab = (['play', 'guest', 'set'] as const)[id]; break
    case 'prefMusic': if (musicMuted() !== !id) toggleMusic(); break
    case 'prefChat': prefs.chatter = ([10, 4, 0] as const)[id]; applyPrefs(); break
    case 'prefBig': prefs.big = !!id; applyPrefs(); break
    case 'prefCalm': prefs.calm = !!id; applyPrefs(); break
    case 'prefTour': prefs.tour = !!id; applyPrefs(); break
    case 'mic':
      if (!talkReady()) { toast('No microphone yet: allow it in your browser, then try again.'); if (mp) void talkOpen(mp.net).then(() => render()).catch(() => toast('Your browser blocked the microphone.')); break }
      micLatch = !micLatch; ptt(micLatch); break
    case 'shop': if (g.phase === 'explore' && g.you.alive) sheet = { k: 'shop' }; break
    case 'mode': // the title's back button, or a Round Table move that lands on the guest you picked
      if (sheet?.k === 'title') sheet.panel = known() ? 'lobby' : 'mode'
      else if (sheet?.k === 'murmurs' && sheet.askWho !== null) { sheet.mode = TABLE_MODES[id]; return act('speak', sheet.askWho) }
      break
    case 'walkTask': { const r = taskList[id]; if (g.phase === 'explore' && !scene.paused && r && !g.searched(r)) toast(scene.walkToTask(r) ? `Walking to the ${ROOM_NAME[r]}. Move to stop.` : 'No way there right now.'); return }
    case 'tasksFold': tasksOpen = !tasksOpen; $('hint').innerHTML = hint(); $('tasksBtn').classList.toggle('on', tasksOpen); return
    case 'helpFold': helpOpen = !helpOpen; $('hint').innerHTML = hint(); return
    case 'tourskip': tourSkipped = true; if (tourGate) { tourGate(); tourGate = null } break
    case 'tourbegin': if (tourGate) { tourGate(); tourGate = null } break
    case 'tourgo': tourI = Math.max(0, Math.min(TOUR.length - 1, id)); tourAt = Date.now(); break
    case 'tback': if (sheet?.k === 'title') sheet.panel = null; $('sheetIn').scrollTo(0, 0); break
    case 'tgo': document.getElementById(`t-${id}`)?.scrollIntoView({ behavior: 'smooth' }); return
    case 'cancelTask': stopGame?.(); stopGame = null; sheet = null; break
    case 'chamber': return playRoom('wing', id)
    case 'bell': {
      if (guest()) { sheet = null; callTable(); toast('You ring the hall bell. The table comes if enough guests are ready.'); break }
      const v = g.bellVotes(1 - dayLeft / dayLen())
      if (v.yes < v.need) { toast(`Only ${v.yes} of ${g.alive.length} guests want to stop now (${v.need} needed). Try again later.`); break }
      sheet = null; return callTable()
    }
    case 'lift': {
      const to = LINKS.find(l => l.group === 'lift' && l.floor === id)!
      sheet = null
      scene.ride(to)
      break
    }
    case 'book': $('drawer').hidden = !$('drawer').hidden; break
    case 'dtab': drawerTab = (['clues', 'board', 'guests', 'items', 'menu'] as const)[id]; break
    case 'music': $('musicBtn').click(); break
    case 'copyRoom': if (mp) void navigator.clipboard?.writeText(`${location.origin}/?room=${mp.code}`).then(() => toast('Room link copied.'), () => toast(`Copy this link: ${location.origin}/?room=${mp?.code}`)); break
    case 'resync': if (guest()) { mp!.net.send({ t: 'resync' }); sayHello(); toast('Asking the host for the table as it stands…') } break
    case 'quit': {
      if (Date.now() - quitArm > 4000) { quitArm = Date.now(); break } // first tap arms it
      quitArm = 0; $('drawer').hidden = true
      localStorage.removeItem('hm.resume') // an ended game never comes back as RESUME
      if (mp) { const n = mp.net; void n.send({ t: mp.host ? 'ended' : 'bye' }).finally(() => n.close()); mp.net = { ...n, close() {} }; leaveRoom() } else act('again', 0) // a room closes only once the goodbye has landed
      sheet = { k: 'title', panel: known() ? 'lobby' : 'mode' }; break
    }
    case 'buy': {
      const item = (['shield', 'torch', 'seal', 'poison', 'antidote', 'dagger'] as const)[id]
      if (run('buy', item)) { toast(({ shield: 'Bought a shield. Nothing to press: it turns the next blade aimed at you (a dagger by day or the ritual by night), then breaks.', antidote: 'Bought an antidote. Nothing to press: the first poisoned station you drink from can’t kill you.', torch: 'Bought a torch: one more room task today.' } as Record<string, string>)[item] ?? 'Bought. It’s in your Items drawer (N).'); scene.burst(scene.me.x, scene.me.y - 30, 'silver', 10) } else toast('The Steward shakes his head: that shelf is bare. Stock is shared and never restocked.')
      break
    }
    case 'forge': if (run('buy', 'forge', id)) toast(`A forged letter now waits in ${g.players[id].name}’s drawer.`); else { const q = g.players[id]; toast(!g.you.alive ? 'Ghosts can’t forge letters.' : g.you.coins < FORGE_COST ? `A forged letter costs ${FORGE_COST} silver; you have ${g.you.coins}.` : q?.traitor ? `${q.name} is Hollow too: the blade won’t betray its own. Now you know.` : `You can’t forge a letter for ${q?.name ?? 'that guest'}.`) } break
    case 'relicLantern': {
      const t = sealedT
      if (!t || !g.items.relicLantern) { toast('You hold no Lantern.'); break }
      g.items.relicLantern = false; render() // one raise at a time
      toast(`You raise the Lantern to ${g.players[id].name}. The contract reads their role for you alone…`)
      sealedLantern(t, id).then(r => {
        if (t !== sealedT) return
        if (!r) return toast('The Lantern had already burnt out.')
        run('lanternRead', id, r === 2)
        sealedLog.push(`Lantern: the contract compared ${g.players[id].name}'s encrypted role and wrote the answer for your key only.`)
        toast(`${g.players[id].name} is ${r === 2 ? 'HOLLOW' : 'a Keeper'}. Only you can read this.`); render()
      }, e => { g.items.relicLantern = true; toast(`The Lantern didn’t catch: ${plainErr(e)}`); render() })
      break
    }
    case 'seanceBack': case 'seanceOk': sheet = seanceFrom; break
    case 'seancePick': seancePicks.has(id) ? seancePicks.delete(id) : seancePicks.size < 3 && seancePicks.add(id); break
    case 'seanceAsk': {
      const t = sealedT, picks = [...seancePicks]
      if (!t || seanceHeld || !picks.length) break
      seanceHeld = true; sheet = { k: 'seanceSent', n: picks.length } // the question is on its way: say where the answer will land, then play on
      sealedSeance(t, picks).then(r => {
        if (t !== sealedT) return
        if (!r) { toast('The spirits would not answer.'); return render() }
        run('seanceRead', picks, r === 2)
        sealedLog.push('Séance: your question went to the contract encrypted (which guests, nobody can see) and its answer was written for your key only.')
        if (!sheet || sheet.k === 'seanceSent') sheet = { k: 'seanceSent', n: picks.length, any: r === 2 } // the answer pops up when it lands (else a toast, mid-task)
        else toast(r === 2 ? 'The Séance answers: at least one of them is HOLLOW. (In your notes.)' : 'The Séance answers: none of them is Hollow. (In your notes.)')
        render()
      }, e => { seanceHeld = false; toast(`The Séance failed: ${plainErr(e)}`); render() })
      break
    }
    case 'alibiNone': if (sheet?.k === 'murmurs') { sheet.myAl = Array(BELLS).fill(''); return act('alibi', 0) } break // away from a table of friends: no rooms are picked for you
    case 'alibi': if (sheet?.k === 'murmurs') {
      const al = myAlibi(sheet), rooms = al.map(r => (r && r !== 'hall' ? r : null) as Room | null), told = al.map((r, b) => r && `${r === 'hall' ? 'Great Hall or the corridors' : ROOM[r as Room].label.replace(/^The /, '')} at bell ${b + 1}`).filter(Boolean) // the hall has no ledger: it can be said, never checked
      const mine = `I was in the ${told.join(', the ')}.`
      sheet.said.push({ who: g.seat, text: `You: ${told.length ? mine : 'I’d rather not say where I was.'}` }, ...run('giveAlibi', rooms))
      if (told.length) tshare(mine)
      talkUntil = Date.now() + TALK_SECS * 1000; chatterAt = Date.now() + 2500
    } break
    case 'lie': if (sheet?.k === 'murmurs' && sheet.askWho !== null) { const t = sheet.askWho; sheet.said.push({ who: g.seat, text: `You call it out: ${g.players[t].name} was not in the ${ROOM[g.lies().get(t)!].label.replace(/^The /, '')} when they say. The ledgers and your own eyes agree.` }, ...run('catchLie', t)) } break
    case 'speak': if (sheet?.k === 'murmurs' && sheet.mode) {
      const t = g.players[id].name, clue = g.findings.find(f => f.names?.includes(id))
      sheet.said.push({ who: g.seat, text: sheet.mode === 'defend' ? `You: “I trust ${t}. Leave them alone.”`
        : sheet.mode === 'evidence' && clue ? `You read aloud (${clue.room}): “${clue.lines.join(' ')}”` : `You: “I think it’s ${t}.”` })
      sheet.said.push(...run('speak', sheet.mode === 'defend' ? 'defend' : 'accuse', id, sheet.mode === 'evidence'))
      sheet.mode = null
    } break
    case 'askWho': if (sheet?.k === 'murmurs') { sheet.askWho = sheet.askWho === id ? null : id; sheet.mode = null } break // the guest you're looking at
    case 'ask': if (sheet?.k === 'murmurs' && sheet.askWho !== null) {
      const [q, text] = QUESTIONS[id]
      sheet.said.push({ who: g.seat, text: `You ask ${g.players[sheet.askWho].name}: “${text}”` }, ...run('ask', sheet.askWho, q).map(x => ({ ...x, q: text })))
    } break
    case 'say': if (sheet?.k === 'altar' || sheet?.k === 'nightQuiet') { // the Hollow's table
      const box = document.getElementById('say') as HTMLInputElement | null, text = box?.value.trim().slice(0, 140) ?? ''
      if (!text) break
      if (box) box.value = ''
      const back = run('hollowTalk', text)
      if (!back.length && (g.me.hchats ?? 0) >= CHAT_MAX) { toast('The candles are guttering. Chalk a name.'); break }
      hollowFeed.lines.push({ who: g.seat, text, you: true }, ...back)
      sayFocus = true
    } else if (sheet?.k === 'murmurs' && Date.now() < talkUntil) {
      const box = document.getElementById('say') as HTMLInputElement | null, text = box?.value.trim().slice(0, 140) ?? ''
      if (!text) break
      if (box) box.value = ''
      const back = run('talk', text)
      if (!back.length && (g.me.chats ?? 0) >= CHAT_MAX) { toast('You’ve said your piece. Let the others talk.'); break }
      sheet.said.push({ who: g.seat, text: `You: “${text}”` }, ...back.map(x => ({ ...x, c: text })))
      tshare(text); if (!mp || mp.host) for (const x of back) tshare(x.text, x.who) // a guest's bots answer only on their own screen
      sayFocus = true
    } break
    case 'silent': if (sheet?.k === 'murmurs') { run('silent'); sheet.said.push({ who: g.seat, text: 'You say nothing. Eyes slide past you.' }) } break
    case 'seats': if (mp && (!mp.host || mp.peers.size)) break; seats = id; g = new Game(Date.now() >>> 0, { chapter, seats }); if (mp) g.players[0].name = myName || 'Host'; scene.actors.clear(); startLobby(); break
    case 'peek': if (sheet?.k === 'murmurs') { if (id < 0) sheet.seal = !sheet.seal; else sheet.peek = run('peekSlate', id) } break // -1 opens the pick
    case 'toSlate': if (!y.alive) { slateGo(null); break } if (!g.acted && sheet?.k === 'murmurs') act('silent', 0); if (sheet?.k === 'murmurs') talkSheet = sheet; sheet = { k: 'slate' }; break
    case 'backTalk': if (talkSheet) sheet = talkSheet; break // play-test: chalking hid the table talk with no way back // chalk any time at the table: no move made counts as staying quiet // a ghost only watches the slates turn
    case 'vote': case 'blank': slateGo(a === 'blank' ? null : id); break
    case 'haunt': run('haunt', id); slateGo(null); break
    case 'afterBanish': sheet = null; return nightFalls()
    case 'sleep': run('choose', { kind: 'sleep' }); return nightGo()
    case 'vigilPick': sheet = { k: 'vigil' }; break
    case 'followPick': sheet = { k: 'follow' }; break
    case 'follow': run('choose', { kind: 'follow', target: id }); return nightGo()
    case 'join': return nightGo(undefined, { join: true })
    case 'refuse': sheet = null; toast('You burn the letter. Watch your door tonight.'); return render() // back to the night, the clock where it was
    case 'spare': return nightGo(undefined, { spare: true })
    case 'back': sheet = { k: g.needsYourKill() ? 'altar' : 'nightQuiet' }; break
    case 'nightBack': sheet = { k: 'nightChoice' }; break
    case 'hollowPick': sheet = { k: 'hollowPick', card: (['silence', 'recruit', 'forge', 'listen', 'plant'] as const)[id] }; break
    case 'nforge': return nightGo(undefined, { forge: id }) // not 'forge': that's the paid forge on the slate screen
    case 'plant': return nightGo(undefined, { plant: id })
    case 'listen': return nightGo(undefined, { listen: id })
    case 'keep': return nightGo(undefined, { keep: true })
    case 'silence': return nightGo(undefined, { silence: id })
    case 'recruit': return nightGo(undefined, { recruit: id })
    case 'vigil': run('choose', { kind: 'vigil', target: id }); return nightGo()
    case 'walk': return startWalk()
    case 'walkDone': return nightGo()
    case 'quiet': return nightGo()
    case 'unmask': { const shown = run('unmask'); toast(shown.length ? `${shown.map(p => p.name).join(' and ')} lower${shown.length === 1 ? 's' : ''} their hood too.` : 'You lower your hood. The others keep theirs up.'); break }
    case 'kill': sheet = null; return nightGo(id)
    case 'explore': if (g.phase === 'end') break; return startDay()
    case 'ghostGo': sheet = null; toast('You drift through the halls. Ring the bell in the Great Hall to skip to the table.'); break
    case 'chronicle': chronicle = !chronicle; break
    case 'toLobby': act('again', 0); sheet = { k: 'title', panel: known() ? 'lobby' : null }; break
    case 'leaveRoom': leaveRoom(); return
    case 'again':
      if (mp && !leaving) { leaving = true; leaveRoom(); leaving = false; return } // a new game starts back in solo
      stage = ''
      g = new Game(Date.now() >>> 0, { chapter, seats })
      pages = 0
      chronicle = letterOpen = false
      sheet = null
      marks.clear()
      scene.actors.clear()
      scene.ghost = false
      scene.near = null; scene.onNear(null); hideToast() // nothing from the last game lingers
      startLobby()
      break
  }
  render()
}

// your alibi picks survive re-renders of the table
$('sheet').addEventListener('change', e => { const el = e.target as HTMLSelectElement; if (sheet?.k === 'murmurs' && el.dataset.bell) { sheet.myAl = myAlibi(sheet); sheet.myAl[Number(el.dataset.bell)] = el.value } })
/** Your alibi so far: what you picked, else where you really were at each bell. */
const stoodAt = (b: number) => bellAt.day === g.day ? bellAt.at[b] : undefined
function myAlibi(s: { myAl?: string[] }) { return [...Array(BELLS).keys()].map(b => s.myAl?.[b] ?? stoodAt(b) ?? [...g.log.mine[g.seat]?.[b] ?? []].reverse().find(r => r !== 'wing') ?? // where you ended up that bell, not a room you passed through
    (b <= g.bell ? 'hall' : '')) } // no ledger room that bell: you were in the hall, the wing or a corridor
for (const id of ['sheet', 'drawer', 'hint', 'stats']) {
  $(id).addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]')
    if (b && !(b as HTMLButtonElement).disabled) act(b.dataset.act!, Number(b.dataset.id ?? 0))
    const gb = (e.target as HTMLElement).closest<HTMLElement>('[data-guest]')
    if (gb) { const gid = Number(gb.dataset.guest); marks.set(gid, ((marks.get(gid) ?? 0) + 1) % 3); render() }
  })
}
$('book').addEventListener('click', () => act('book', 0))
$('menuBtn').addEventListener('click', () => { const d = $('drawer'), open = !d.hidden && drawerTab === 'menu'; drawerTab = 'menu'; d.hidden = open; render() })
$('itemsBtn').addEventListener('click', () => { const d = $('drawer'), open = !d.hidden && drawerTab === 'items'; drawerTab = 'items'; d.hidden = open; render() }) // items had hidden under NOTES
$('musicBtn').addEventListener('click', e => { e.stopPropagation(); startMusic(); const off = toggleMusic(); $('musicBtn').lastElementChild!.textContent = off ? 'OFF' : 'ON'; $('musicBtn').classList.toggle('off', off) })
for (const ev of ['pointerdown', 'keydown']) document.addEventListener(ev, () => { startMusic(); if (!musicMuted()) resumeMusic() }) // browsers allow sound only after a gesture
setInterval(() => musicMood(scene.night ? 'night' : g.phase === 'table' ? 'table' : 'day'), 500)
$('mapBtn').addEventListener('click', toggleMap)
$('tasksBtn').addEventListener('click', () => act('tasksFold', 0))
$('mapClose').addEventListener('click', toggleMap)

function startLobby() {
  const mine = CAST.find(c => c[0] === myPick); if (mine) g.players[0].color = mine[1]
  sync(); scene.gather(); scene.lightsUp = true
  // solo: no fake wait, the bot guests take their seats at once (friends joining by link will slot in here)
  while (g.addBot());
  sync(); scene.gather(); render()
  if (playMode !== 'own' && (sheet?.k !== 'title' || (sheet.panel === 'setup' && playMode === 'quick'))) preseal() // only once someone chose quick play: a visit alone costs no gas
}

// ---------------------------------------------------------------- rendering

const PHASE: Record<string, string> = {
  lobby: 'GATHERING', letter: 'MIDNIGHT', mission: 'MISSION', explore: 'EXPLORING', table: 'ROUND TABLE', night: 'NIGHT', breakfast: 'BREAKFAST', end: 'THE END',
}

let pressing = false, renderLater = false // a rebuild between press and release swallowed the click
document.addEventListener('pointerdown', e => { if ((e.target as HTMLElement).closest?.('#sheetIn button')) pressing = true }, true)
document.addEventListener('pointerup', () => { pressing = false; if (renderLater) setTimeout(() => { if (renderLater && !pressing) render() }, 0) }, true)
function render(force = false) {
  if (g.phase === 'end') recordEnd() // play-test: a game the slates ended went straight to the end screen and was never counted (once per game: see recorded)
  if (pressing && !force) { renderLater = true; return }
  renderLater = false
  const y = g.you
  const chip = (icon: string, text: string, cls = '', id = '') => `<span class="chip ${cls}" ${id ? `id="${id}"` : ''}>${ico(icon, 16)}<span> ${text}</span></span>`
  const grp = (cls: string, items: string[]) => { const inner = items.filter(Boolean).join(''); return inner ? `<div class="hg ${cls}">${inner}</div>` : '' }
  $('stats').innerHTML = g.phase === 'lobby' ? '' : [
    grp('hday', [
    chip('moon', `${g.day ? `DAY ${g.day + (g.phase === 'breakfast' ? 1 : 0)}` : 'NIGHT 0'} · ${scene.nightWalk ? 'NIGHT WALK' : PHASE[g.phase]}`),
    g.day && g.phase !== 'end' ? `<span class="phases">${(['explore', 'table', 'night'] as const).map((p, i, a) => {
      const now = g.phase === 'breakfast' ? 0 : a.indexOf(g.phase as typeof p)
      return `<i class="${i === now ? 'on' : i < now ? 'done' : ''}">${['DAY', 'TABLE', 'NIGHT'][i]}</i>`
    }).join('')}</span>` : '',
    ]),
    grp('hhere', [
    g.phase === 'explore' || scene.nightWalk ? chip('map', hereLabel(), '', 'where') : '',
    g.phase === 'explore' || scene.nightWalk ? chip('clock', clock(Math.max(0, g.phase === 'explore' ? dayLeft : walkLeft)), dayLeft < 15 ? 'red' : '', 'timer') : '',
    g.phase === 'explore' ? chip('bell', `<span class="pips">${[...Array(BELLS).keys()].map(i => `<i class="${i < g.bell ? 'on' : ''}"></i>`).join('')}</span>`, '', 'bellChip') : '',
    g.phase === 'explore' && g.flood ? chip('drop', `FLOOD ${Math.max(0, Math.ceil(g.flood.until - dayNow()))}s · ${2 - g.flood.fixed.length} LEFT`, 'blue', 'floodT') : '',
    ]),
    grp('hyou', [
    letterOpen ? chip(y.traitor ? 'dagger' : 'shield', y.traitor ? 'HOLLOW' : 'KEEPER', y.traitor ? 'red' : 'gold') : '',
    sealedT ? chip('seal', `#${sealedT.id}${proof ? ` · ${proof.night ? 'NIGHT' : 'DAY'} ${proof.day} ${proof.state === 'ok' ? 'PROVEN ✓' : proof.state === 'fail' ? 'NOT PROVEN' : 'SEALING…'}` : ' · SEALED'}`, proof?.state === 'fail' ? 'red' : 'gold', 'sealChip') : '',
    y.alive ? '' : chip('ghost', 'GHOST', 'blue'), // today's room tasks live in the TASKS tab
    g.phase === 'explore' && y.alive ? `<button class="chip silver hshop ${y.coins >= ANTIDOTE_COST ? 'can' : ''}" id="hudCoin" data-act="shop" title="Open the Steward’s shop">${ico('silver', 16)}<span> ${y.coins} · SHOP</span></button>` : chip('coin', String(y.coins), 'silver', 'hudCoin'),
    g.day ? chip('moon', moonName(), scene.moon === 5 ? 'red' : scene.moon === 4 ? 'gold' : '') : '',
    lore.size ? chip('scroll', `LORE ${lore.size}`, 'blue') : '',
    gnomes ? chip('heart', `GNOMES ${gnomes}`) : '',
    y.shield ? chip('shield', 'SHIELD', 'blue') : '',
    g.letter?.to === g.seat && g.letter.join && y.alive && !y.traitor ? chip('seal', 'TURNING · HOLLOW WHEN THE SLATES CLOSE', 'red') : '',
    g.items.antidote ? chip('cup', 'ANTIDOTE', 'blue') : '',
    g.phase === 'explore' && y.alive && y.traitor && g.items.dagger ? `<button class="chip red hweapon" data-act="stab" title="Stab the guest beside you (K)">${ico('dagger', 16)}<span> STAB · K</span></button>` : '',
    g.phase === 'explore' && y.alive && y.traitor && g.day >= 2 && !g.flood && g.floodDay !== g.day ? `<button class="chip red hweapon" data-act="flood" title="Open the Cistern sluice and slip the bell rope (F)">${ico('drop', 16)}<span> FLOOD · F</span></button>` : '',
    g.phase === 'explore' && y.alive && y.traitor && g.items.vial ? `<button class="chip red hweapon" data-act="pour" title="Poison this room's station (P)">${ico('poison', 16)}<span> POISON · P</span></button>` : '', g.items.seal ? chip('seal', '') : '', g.items.key ? chip('key', '') : '', g.items.double ? chip('bell', '×2') : '',
    g.day && g.phase !== 'end' && y.traitor ? chip('candle', `${g.lit}/${g.candleNeed}`, 'red') : '',
    ]),
  ].join('')
  const hudH = (document.querySelector('.hud') as HTMLElement | null)?.offsetHeight ?? 56
  document.documentElement.style.setProperty('--hudH', `${hudH}px`); scene.top = hudH; scene.carrying = g.you.traitor && g.phase === 'explore' ? g.held : 0; scene.huntCandles = g.you.traitor && g.you.alive && g.phase === 'explore' && g.lit + g.held < g.candleNeed

  castleBar()

  // the castle backdrop lives outside the card, so menus can change over it without redrawing it
  const wantBg = sheet?.k === 'title' || sealing?.what === 'table' || entering, el0 = $('sheet')
  let bg = document.getElementById('castleCv') as HTMLCanvasElement | null
  if (wantBg && !bg) { bg = document.createElement('canvas'); bg.id = 'castleCv'; bg.className = 'castlebg'; $('sheet').prepend(bg); castle(bg, doorOpen, a => { castleAt = a; placeTable() }); $('sheetIn').addEventListener('scroll', syncBg, { passive: true }) }
  if (!wantBg && bg) { bg.remove(); el0.classList.remove('entering'); doorT = 0 }
  if (!entering && sheet?.k === 'title') { el0.classList.remove('entering'); doorT = 0 }
  if (bg && sheet?.k !== 'title') bg.style.translate = ''
  renderDrawer()
  $('hint').innerHTML = hint()
  const html = sheetHTML(), el = $('sheet'), inner = $('sheetIn')
  el.hidden = !html
  el.dataset.k = html ? (sealing?.what === 'table' ? 'tour' : busy ? '' : sheet?.k ?? g.phase) : ''
  el.classList.toggle('cine', !!html && !['', 'lobby', 'title', 'tour', 'murmurs', 'slate', 'finding', 'missionDone', 'reveal', 'task'].includes(el.dataset.k ?? '')) // story beats: letterbox, no box
  el.classList.toggle('paper', !!html && !['', 'lobby', 'title', 'tour', 'murmurs', 'task', 'fake'].includes(el.dataset.k ?? '')) // every pop-up card is a letter on paper
  el.classList.toggle('opened', !!html && el.dataset.k === paperK) // the same letter redrawn (a purchase, a tick): don't unfold it again
  paperK = html ? el.dataset.k ?? '' : ''
  const sayBox = document.getElementById('say') as HTMLInputElement | null, sayKeep = sayBox?.value ?? '', sayHad = sayFocus || document.activeElement === sayBox, caret = sayBox?.selectionStart ?? null
  sayFocus = false
  if (!force && inner.dataset.html !== html && html && (el.dataset.k === 'murmurs' || el.dataset.k === 'slate') && inner.dataset.k === el.dataset.k) {
    // the table, redrawn: patch only what changed (play-test: every chat line rebuilt ~30 portraits, so the whole panel flickered)
    const f0 = document.getElementById('feed'), was = f0?.scrollTop, n0 = f0?.children.length ?? 0
    const t = document.createElement('div'); t.innerHTML = html; morph(inner, t); inner.dataset.html = html; placeTable()
    const f = document.getElementById('feed')
    if (f) { const add = f.children.length - n0; for (const c of [...f.children].slice(n0)) c.classList.add('new'); if (was !== undefined) f.scrollTop = was; if (add > 0 || f0 !== f) f.scrollTo({ top: f.scrollHeight }) }
  } else if (force || inner.dataset.html !== html) {
    const old = document.getElementById('feed'), was = old?.scrollTop
    inner.innerHTML = html; inner.dataset.html = html; inner.dataset.k = el.dataset.k ?? ''; placeTable()
    let f = document.getElementById('feed'), added = 0
    // a new line keeps the chat as it was and only adds to it: rebuilding every bubble replayed its pop and reloaded every face (the flicker)
    const n = f ? [...f.children] : []
    for (const c of n) feedHtml.set(c, c.outerHTML) // as built, before any 'new' class
    if (old && f) {
      const o = [...old.children]
      if (o.length <= n.length && o.every((c, i) => feedHtml.get(c) === feedHtml.get(n[i]))) {
        added = n.length - o.length
        for (const c of o) c.classList.remove('new') // re-inserted lines would pop again
        for (const c of n.slice(o.length)) { c.classList.add('new'); old.append(c) }
        f.replaceWith(old); f = old
      } else added = 1
    }
    if (f) { if (was !== undefined) { f.style.scrollBehavior = 'auto'; f.scrollTop = was; f.style.scrollBehavior = '' } if (added || was === undefined) f.scrollTo({ top: f.scrollHeight }) }
  }
  { const nb = document.getElementById('say') as HTMLInputElement | null; if (nb && nb !== sayBox) { nb.value = sayKeep; if (sayHad && !nb.disabled) { nb.focus(); if (caret !== null) nb.setSelectionRange(caret, caret) } } }
  stampProofs()
  el.classList.toggle('inside', sealing?.what === 'table' && (tourSkipped || tourIn()))
  if (sealing?.what === 'table' && castleAt && !tourSkipped && !tourIn()) { const stop = TOUR[tourI] as { out: Spot; z: number }, sp = castleAt.spots[stop.out]; el.style.setProperty('--fx', sp.x + '%'); el.style.setProperty('--fy', sp.y + '%'); el.style.setProperty('--fz', String(stop.z)) }
  scene.paused = busy || !!html || !((g.phase === 'explore') || (g.phase === 'night' && (g.needsYourKill() || scene.nightWalk)))
  gsiButton()
}

function renderDrawer() {
  const y = g.you
  const tabs = `<div class="tabs">${(['CLUES', 'BOARD', 'GUESTS', 'ITEMS', 'MENU'] as const).map((t, i) =>
    `<button class="tab ${drawerTab === t.toLowerCase() ? 'on' : ''}" data-act="dtab" data-id="${i}">${t}</button>`).join('')}<button class="tab x" data-act="book">✕</button></div>`
  let body = ''
  if (drawerTab === 'clues') body = g.findings.some(f => f.fx !== 'nothing')
    ? g.findings.filter(f => f.fx !== 'nothing').map(f => `<div class="note fx-${f.fx}"><div class="nicon">${ico(fxIcon(f), 24)}</div><div><div class="label">DAY ${f.day} · ${esc(f.room.toUpperCase())}${(f as Finding & { obj?: string }).obj ? ` · ${esc((f as Finding & { obj?: string }).obj!)}` : ''}</div>${f.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div></div>`).join('')
    : '<p class="muted">Nothing yet. Do room tasks, pick up diary pages, walk at night.</p>'
  if (drawerTab === 'board') body = evidenceBoard()
  if (drawerTab === 'guests') body = `<p class="muted">Tap a guest to tag ✓ trust / ? suspect.</p>` + g.players.filter(p => !p.isYou).map(p => {
    const known = p.out ? (p.out.how === 'banished' ? (sealedRoles() ? 'SEALED' : roleOf(p)) : 'KEEPER') : ''
    const partner = y.traitor && g.known.has(p.id) && letterOpen ? '<b class="red">PARTNER</b>' : ''
    const n = g.findings.filter(f => f.names?.includes(p.id)).length
    return `<button class="guest" data-guest="${p.id}">${token(p)}<span>${esc(p.name)}</span>
      <small>${p.out ? `✝ ${p.out.how} d${p.out.day} · ${known}` : partner || (n ? `${n} clue${n > 1 ? 's' : ''}` : '')}</small><em>${MARK[marks.get(p.id) ?? 0]}</em></button>`
  }).join('')
  const silverRow = sealedT && chainMeta?.silver ? `<div class="item">${ico('silver', 24)}<div><b>Silver you can spend: ${y.coins}</b><p class="muted small">On chain as of the last Round Table: ${chainSilver ?? '…'} cSILVER${silverBusy && chainSilver !== null ? ' · updating from the chain…' : ''}</p><p>Your silver is an ERC-7984 confidential token: each day’s silver is minted to your wallet and the shop takes its price from it, under encryption. Only your key can read the balance. This is the chain’s balance as of the last Round Table: today’s pick-ups and purchases (the top bar’s number) settle into it at the next table. Forged letters and torches are paid in the castle only, so after one the chain shows more than the top bar.${explorer() ? ` <a class="gold" href="${explorer()}/address/${chainMeta.silver}#events" target="_blank" rel="noopener" title="Etherscan reads ERC-7984 as a plain token with no transfers: its events tab lists the encrypted ones">ConfidentialTransfer events ↗</a>` : ''}</p></div></div>` : ''
  if (drawerTab === 'menu') body = `<div class="gmenu">
    ${mp ? `<div class="item">${ico('key', 24)}<div><b>Room ${esc(mp.code)}</b><p>${g.humans.map(h => esc(g.players[h].name)).join(', ')} at the table${mp.host ? ' · you host it' : ''}.</p><button class="btn small ghost" data-act="copyRoom">COPY ROOM LINK</button></div></div>` : ''}
    <button class="btn ghost" data-act="music">♪ MUSIC ${musicMuted() ? 'OFF' : 'ON'}</button>
    ${guest() ? '<button class="btn ghost" data-act="resync">⟳ RESYNC WITH THE HOST</button>' : ''}
    <a class="btn ghost" href="/?guide" target="_blank" rel="noopener">? HOW TO PLAY</a>
    <p class="muted small">Lost your connection or reloaded? ${mp ? 'Open the same room link again: your seat is held for a minute, then a bot keeps it warm until you’re back.' : 'Your game is kept during the day: the lobby offers RESUME.'}</p>
    <button class="btn ${quitArm && Date.now() - quitArm < 4000 ? 'red' : 'ghost'}" data-act="quit">${quitArm && Date.now() - quitArm < 4000 ? 'TAP AGAIN TO LEAVE' : mp?.host ? '⏻ END THE GAME FOR EVERYONE' : '⏻ LEAVE THE GAME'}</button></div>`
  if (drawerTab === 'items') body = silverRow + [
    ['shield', 'Shield', y.shield, 'Works by itself: turns one blade, a dagger by day or the ritual by night, then breaks.'],
    ['cup', 'Antidote', g.items.antidote, 'Works by itself: the first poisoned station you work can’t kill you.'],
    ...(y.traitor ? [['dagger', 'Dagger', !!g.items.dagger, 'Stand beside a lone guest and press K (or tap STAB). Once a day, unseen.'],
      ['poison', 'Poison', !!g.items.vial, 'In a room with a station and nobody beside you, press P (or tap POISON).']] : []),
    ['seal', 'Vote Seal', g.items.seal, 'At the Round Table, tap USE VOTE SEAL: see whom one guest will chalk.'],
    ['key', 'Brass key', g.items.key, 'Walk onto a floor hatch to use the Hollow passages: Kitchen ↔ Chapel, Dining Room ↔ Crypt, Music Room ↔ Armory, Tunnels ↔ Ice House. Anyone who sees you climb will take you for Hollow.'],
    ...(sealedT ? [] : [['bell', 'Great bell', g.items.double, 'Works by itself: your next slate counts twice.']]),
    ...(y.traitor ? [] : [['hammer', 'Wax splitter', g.items.splitter, 'At the Round Table, tap WAX SPLITTER: crack one ritual candle on the altar.']]),
    ...(sealedT ? [['lantern', 'Lantern', !!g.items.relicLantern, 'At the Round Table, tap the lantern beside a guest: the contract shows you their true role.']] : []),
  ].sort((a, b) => Number(!!b[2]) - Number(!!a[2])) // what you carry first, then the rest under a divider (play-test: greyed items read as owned)
    .map(([i, n, has, d], k, all) => `${!has && (k === 0 || all[k - 1][2]) ? `<p class="itemsoff">${k ? 'NOT FOUND YET' : 'YOU CARRY NOTHING YET'}</p>` : ''}<div class="item ${has ? '' : 'off'}">${ico(i as string, 24)}<div><b>${n}</b><p>${d}</p></div></div>`).join('')
  $('drawerIn').innerHTML = tabs + `<div class="dbody">${body}</div>`
}

/** The Vault (chapter 2) hides the roles of the banished until the game ends. */
const sealedRoles = () => (g.chapter === 2 || !!sealedT) && g.phase !== 'end' // a sealed game keeps banished roles sealed, as the contract does

/** Public heat on a guest today: accusations (yours too) plus their claims that clash. Never the bots' private minds. */
function heat(id: number) {
  const acc = g.testimony().filter(t => t.target === id).length + (g.memory.some(m => m.day === g.day && m.by === g.seat && m.of === id && m.kind === 'accused') ? 1 : 0)
  const bad = g.claims.filter(c => c.day === g.day && c.who === id && clash(c)).length
  const n = Math.min(5, acc + bad * 2)
  return `<div class="heat" title="${acc} accusation${acc === 1 ? '' : 's'}, ${bad} bad claim${bad === 1 ? '' : 's'}"><i style="width:${n * 20}%"></i></div><small>${acc} accused · ${bad} ✗</small>`
}

/** Why a claim can't be true, from public facts and other claims only (never the engine's hidden truth). */
function clash(c: Claim) {
  const log = g.logs.find(l => l.day === c.day)!, same = g.claims.filter(o => o.day === c.day)
  const route = (id: number) => same.filter(o => o.who === id && o.about === id).map(o => o.room)
  const nm = (id: number) => id === g.seat ? 'you' : g.players[id].name
  if (log.sealed.includes(c.room)) return `${ROOM_NAME[c.room]} was sealed all day`
  if (c.denied) return `${nm(c.witness!)} denies it`
  if (c.about === g.seat && !log.visits[g.seat].includes(c.room)) return 'you were never there'
  if (c.who !== c.about) {
    const theirs = route(c.about), mine = route(c.who)
    if (theirs.length && !theirs.includes(c.room)) return `${nm(c.about)}’s own route skips ${ROOM_NAME[c.room]}`
    if (mine.length && !mine.includes(c.room)) return `not on ${nm(c.who)}’s own route`
  } else {
    const other = same.find(o => o.about === c.who && o.who !== c.who && !route(c.who).includes(o.room))
    if (other) return `${nm(other.who)} put them in ${ROOM_NAME[other.room]}`
  }
  return ''
}

/** The evidence board: per day, per guest, every claim about them (red when it clashes), and your own night leads. */
function evidenceBoard() {
  const leads = g.findings.filter(f => f.room === 'Night' || f.room === 'Night walk')
  if (!g.claims.length && !leads.length) return '<p class="muted">No claims yet. Testimony and “Where were you?” answers land here, so you can check them against each other.</p>'
  const days = [...new Set([...g.claims.map(c => c.day), ...leads.map(f => f.day)])].sort((a, b) => b - a)
  return '<p class="muted">Grouped by who the claim is about. Red = it clashes with a sealed room, a denial, your own route, or another claim.</p>' + days.map(d => {
    const today = g.claims.filter(c => c.day === d)
    const people = [...new Set(today.map(c => c.about))]
    const groups = people.map(id => {
      const rows = today.filter(c => c.about === id).map(c => {
        const why = clash(c), who = c.who === g.seat ? 'You' : g.players[c.who].name
        return `<div class="claim ${why ? 'bad' : ''}"><span>${c.who === c.about ? 'says they were in' : `<b>${esc(who)}</b> puts them in`} ${esc(ROOM_NAME[c.room])}${why ? ` <em>✗ ${esc(why)}</em>` : ''}</span></div>`
      }).join('')
      const p = g.players[id], bad = today.filter(c => (c.about === id || c.who === id) && clash(c)).length
      return `<div class="cgroup"><div class="chead">${token(p)}<b>${esc(p.isYou ? 'You' : p.name)}</b>${bad ? `<em>${bad} ✗</em>` : ''}</div>${rows}</div>`
    }).join('')
    const mine = leads.filter(f => f.day === d).map(f => `<div class="claim lead"><span>${ico('eye', 16)} ${esc(f.lines.join(' '))}</span></div>`).join('')
    return `<div class="label">DAY ${d}</div>${mine ? `<div class="cgroup"><div class="chead"><b>Your leads</b></div>${mine}</div>` : ''}${groups}`
  }).join('')
}

let tasksOpen = innerWidth > 640, helpOpen = false // on a phone the list starts folded so it never hides you
/** The task tab: today's rooms as a checklist (where each is, which are visual, where you are now), your side's objective, and help on demand. */
function tasksHTML() {
  const y = g.you, here = scene.me ? areaAt(scene.me.x, scene.me.y) : null, done = taskList.filter(r => g.searched(r)).length
  const head = `<div class="tkhead"><b>${ico('chest', 16)} ${y.traitor ? 'YOUR COVER' : 'YOUR TASKS'}</b><span class="tkn">${done}/${taskList.length}</span><button class="tkfold" data-act="tasksFold" aria-label="Fold the task list">${tasksOpen ? '▾' : '▸'}</button></div>`
  if (!tasksOpen) return `<div class="tkpanel folded">${head}</div>`
  const rows = taskList.map((r, i) => `<li class="${g.searched(r) ? 'done' : ''} ${r === here ? 'here' : ''}" data-act="walkTask" data-id="${i}" title="Walk there"><span class="tkbox">${g.searched(r) ? '✓' : ''}</span>${ico(ROOM[r].icon, 16)}<b>${ROOM_NAME[r]}</b>${VISUAL.has(r) ? '<i class="tag vis">VISUAL</i>' : ''}${r === here ? '<i class="tag here">HERE</i>' : `<em>${FLOOR_NAME[ROOM_FLOOR[r]]}</em>`}</li>`).join('')
  const goal = y.traitor
    ? `<div class="tkgoal red"><b>${ico('candle', 16)} ALTAR</b><span class="cpips">${Array.from({ length: g.candleNeed }, (_, i) => `<i class="${i < g.lit ? 'on' : ''}"></i>`).join('')}</span><em>${g.lit >= g.candleNeed ? 'Enough for tonight' : `${g.candleNeed - g.lit} more needed`} · ${g.held ? `<b>${g.held} in pocket</b>: light ${g.held === 1 ? 'it' : 'them'} before dusk (G leads you)` : 'Library bookcase → Turret'}</em></div>
       <p class="tknote">Fake your tasks: stand at each station. Hatches are shortcuts (don’t be seen) · <b>B</b> bars a door ${BAR_SECS}s · <b>F</b> floods the castle (day 2+, once a day).</p>`
    : `<div class="tkgoal"><b>${ico('candle', 16)} RED CANDLES</b><em>Take every one you find. The Hollow need ${g.candleNeed}.</em></div>`
  const k = (key: string, what: string) => `<li><kbd>${key}</kbd><span>${what}</span></li>` // the help panel: one key, one job per row
  const help = helpOpen ? `<div class="tkhelp">
      <h4>KEYS</h4><ul class="tkkeys">${k('WASD', 'walk (or drag)')}${k('SHIFT', 'sprint')}${k('E', 'use, talk, shop')}${k('G', 'walk to your next task')}${k('M', 'map')}${k('N', 'notes')}${k('T', 'tasks')}${y.traitor ? k('K', 'dagger: beside a guest, unseen') + k('P', 'poison this room’s station') + k('B', 'bar a door') + k('F', 'flood (day 2+)') : ''}</ul>
      <h4><b class="silver">SILVER</b> BUYS ITEMS</h4><ul class="tkkeys">${k('◉', 'walk over glowing coins')}${k('▣', 'stand still on a purse to pry it loose')}${k('SHOP', 'the top-bar chip, or the Steward in the Great Hall')}</ul>
      <h4><b class="gold">GOLD</b> FILLS THE BAR</h4><p>Finished room tasks fill the castle’s bar. Full bar: the Keepers win.</p>
      <h4>WAYS UP</h4><ul class="tkkeys">${k('⇅', 'Great Stair: every floor (left arm up, right arm down)')}${k('⇅', 'Servants’ Stair: Wine Cellar · Kitchen · Linen Room · garret')}${k('▤', 'cage lift beside the Great Stair')}${k('⌇', 'tower spiral · well ladder to the tunnels')}</ul></div>` : ''
  return `<div class="tkpanel${y.traitor ? ' hollow' : ''}">${head}<ul class="tklist">${rows}</ul>${goal}${help}<button class="tkhelpbtn" data-act="helpFold">${helpOpen ? '▾ HIDE HELP' : '? CONTROLS & STAIRS'}</button></div>`
}
function hint(): string {
  if (scene.nightWalk && g.you.traitor) return `<b class="label">NIGHT</b> Go to the Library, through the red bookcase, up to the Turret altar. Decide there. Stay away and your partners decide without you.`
  if (scene.nightWalk) { return `<b class="label">NIGHT</b> ${'Watch the halls for cloaked figures · E at your bed to sleep · the Turret door (top of the Tower Stair) tells how many candles burn.'} Stay out of red sight cones; SHIFT to sneak; E at a hiding spot to hide.` }
  if (scene.ghost && g.phase === 'explore') return `<b class="label">GHOST</b> You see every guest on your floor. Ring the bell in the Great Hall to go to the table.`
  if (g.phase === 'explore' && g.you.alive) {
    return tasksHTML()
  }
  if (g.phase === 'night' && g.needsYourKill() && !sheet) return '<b class="label red">NIGHT</b> Take the secret bookcase in the Library, or the tower stairs, up to the Turret altar.'
  return ''
}

/** Beat three: the discovery card. A rarity frame, the object large on turning rays, and a wax seal when it is yours alone. */
function findingCard(f: Finding) {
  const r = rarity(f), lore = f.room.startsWith('Diary page'), sealed = !lore && (f.fx === 'clue' || f.fx === 'item' || f.fx === 'shield') // a diary page is lore, not a secret
  const title = (f as Finding & { obj?: string }).obj ?? findTitle(f)
  return `<div class="reward discovery fx-${f.fx} r-${r}">
    <div class="dhead">${label(`DISCOVERY · ${esc(f.room.toUpperCase())}`)}<span class="rarity">${r.toUpperCase()}</span></div>
    <div class="dframe"><div class="burst">${ico(fxIcon(f), 96)}</div>${sealed ? `<div class="wax">${ico('seal', 32)}</div>` : ''}</div>
    <h2>${esc(title)}</h2>
    ${(f.fx === 'coins' || f.fx === 'silver') && f.n ? `<div class="big-num ${f.fx}">+${f.n} ${f.fx === 'coins' ? 'GOLD' : 'SILVER'}</div>` : ''}
    <div class="dlines paper">${f.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>
    ${f.names?.length ? `<div class="namechips">${[...new Set(f.names)].map(i => `<span class="nchip">${token(g.players[i], 'sm')}<b>${esc(g.players[i].name)}</b></span>`).join('')}</div>` : ''}
    ${sealed ? `<p class="muted small">${ico('seal', 16)} Private: only you found this. Kept in your journal.</p>` : lore ? '<p class="muted small">Lord Aldren’s diary, torn into seven pages. Kept in your journal.</p>' : ''}
    <button class="btn" data-act="close">KEEP EXPLORING</button></div>`
}

/** The sealing card: each step lights up when it really happens on chain (Sepolia takes about a minute). */
function sealingHTML(w: NonNullable<typeof sealing>) {
  const secs = Math.round((Date.now() - w.t0) / 1000), clockLine = `<p class="muted small"><b class="gold">${secs} s</b> so far · usually about ${w.what === 'table' ? 'a minute and a half' : 'a minute'} on Sepolia, one block at a time.</p>`
  if (w.what === 'table') return tourHTML(w)
  const day = w.what === 'slates', steps: [string, string][] = [
    ...(day ? [] : [['day', 'Today’s slates are proven on chain'] as [string, string]]),
    ['mine', day ? 'Your slate, encrypted in this tab, is on chain' : 'Your night move, encrypted in this tab, is on chain'],
    ['bots', day ? 'Every guest’s slate is sealed on chain' : 'Every guest’s night is sealed on chain'],
    ['count', day ? 'The contract counts the slates without reading one' : 'The contract weighs the blades without reading one'],
    ['kms', 'Zama’s KMS decrypts only the verdict'],
  ]
  const next = steps.find(([k]) => !w.done.includes(k))?.[0]
  return `${label(day ? 'SEALING THE SLATES' : 'SEALING THE NIGHT')}<h2>${day ? 'The slates go under wax' : 'The castle holds its breath'}</h2>
    <ol class="sealsteps">${steps.map(([k, t]) => `<li class="${w.done.includes(k) ? 'ok' : k === next ? 'now' : ''}">${ico('seal', 16)} ${t}</li>`).join('')}</ol>
    ${clockLine}`
}

let chainMeta: { hollowmere?: string; silver?: string; network?: string } | null = null
void chainInfo().then(i => { chainMeta = i as typeof chainMeta; render() })
/** The invitation, unfolded after its seal cracks: the one choice that changes the game, then TAKE YOUR SEAT. */
function setupHTML() {
  const keepers = g.seats - g.hollowCount, full = g.players.length >= g.seats
  return `<div class="tletter">
    <span class="tlbroke">${ico('seal', 24)}</span>
    <p class="tlhead">HOLLOWMERE · BY HAND</p>
    <h2>${myName ? `${esc(myName)}, you are expected.` : 'You are expected tonight.'}</h2>
    ${roomBox()}
    <p class="tlbody">The table is laid on the terrace. How many will sit at it?${mp && mp.peers.size ? ' (fixed once a friend sits down)' : ''}</p>
    <p class="tlmode">${playMode === 'own' ? `Signing with your wallet <code>${esc(ownAddr.slice(0, 6))}…${esc(ownAddr.slice(-4))}</code>` : 'Quick play: the house pays the gas'} · <button data-act="mode">change</button></p>
    <div class="tlseats">${[7, 8, 9, 10, 11, 12].map(n => `<button class="${n === g.seats ? 'on' : ''}" data-act="seats" data-id="${n}">${n}</button>`).join('')}</div>
    <p class="tlsplit"><b>${keepers} Keepers</b> and <b class="red">${g.hollowCount} Hollow</b>. The contract deals the letters, so nobody picks.</p>
    <button class="twaxbtn wide" data-act="enter" ${full ? '' : 'disabled'}><span class="wseal">${ico('key', 24)}</span>${!full ? `WAITING ${g.players.length}/${g.seats}` : mp?.peers.size ? `START THE GAME · ${g.humans.length} PEOPLE` : 'TAKE YOUR SEAT'}</button>
    <p class="tlfoot">${mp?.peers.size ? 'Starting seals the table on chain for everyone at once (about a minute); then every letter opens together.' : 'A wallet is made and funded in this tab. Sealing the table on chain takes about a minute.'}</p>
    <button class="tmback" data-act="tback">◂ fold the letter away</button>
  </div>`
}
/** After the seal cracks: play from a wallet made here (we pay the gas) or from your own. */
/** Someone the castle knows: signed in with Google, or a wallet connected. They get a lobby. */
const known = () => !!acct || !!ownAddr
let viaMode = false // the guest list was reached through the wallet choice (so its back button returns there)
let playMode: 'quick' | 'own' | null = null, ownSigner: ethers.Signer | null = null, ownAddr = ''
function modeHTML() {
  const has = !!(window as unknown as { ethereum?: unknown }).ethereum
  return `<div class="tletter tmode tdoor">
    <span class="tlbroke">${ico('seal', 24)}</span>
    <p class="tlhead">HOLLOWMERE · THE GREAT DOOR</p>
    <h2>How will you enter?</h2>
    <button class="tpick" data-act="quick"><b>${ico('candle', 24)} QUICK PLAY</b><span>Play now as a guest: pick who you are and the game begins. Bots fill the other chairs. Nothing to sign.</span><em>FASTEST</em></button>
    <div class="tpick tgoogle"><b>${ico('key', 24)} SIGN IN WITH GOOGLE</b><span>Your record and game wallet on every device. Opens your lobby: play, host a table for friends, or join one.</span>${gsiId ? '<div id="gsiSlot"></div>' : '<span class="muted small">Google sign-in is not set up on this server yet.</span>'}</div>
    <button class="tpick" data-act="own" ${has ? '' : 'disabled'}><b>${ico('seal', 24)} CONNECT WALLET</b><span>${has ? 'MetaMask, Rabby or OKX on Sepolia. The key that reads your role is yours alone. Opens your lobby.' : 'No wallet in this browser. Install MetaMask, Rabby or OKX to play from your own.'}</span></button>
    <div class="tpick tjoin"><b>${ico('door', 24)} HAVE A ROOM CODE?</b><span>A friend is hosting: join their table as a guest.</span>
      <div class="tjrow"><input id="jcode" maxlength="4" autocomplete="off" spellcheck="false" placeholder="CODE" value="${esc(partyCode)}"><button class="btn small" data-act="partyJoin">JOIN ▸</button></div></div>
    <button class="tmback" data-act="tback">◂ back</button>
  </div>`
}
/** The host's code and who has arrived, on the host's setup letter and the friends' waiting letter. */
function roomBox() {
  if (!mp) return ''
  const who = g.humans.map(h => `<span class="tarr"><b style="color:${g.players[h].color}">${esc(h === g.seat ? 'You' : g.players[h].name)}</b>${h === 0 ? '<i>HOST</i>' : ''}</span>`).join('')
  return `<div class="troom"><div class="tcode"><em>ROOM CODE</em><b>${mp.code}</b>${mp.host ? '<button class="btn small ghost" data-act="copyCode">COPY LINK</button>' : ''}</div>
    <div class="tarrs">${mp.seat < 0 ? '<span class="muted">Knocking…</span>' : who}</div>
    <p class="tlfoot">${g.humans.length} ${g.humans.length === 1 ? 'person' : 'people'} · bots take the other ${Math.max(0, g.seats - g.humans.length)} chairs · voice at the Round Table</p></div>`
}
function roomHTML() {
  return `<div class="tletter">
    <span class="tlbroke">${ico('seal', 24)}</span>
    <p class="tlhead">HOLLOWMERE · A FRIEND’S TABLE</p>
    <h2>${mp && mp.seat >= 0 ? 'You have a chair.' : `Knocking at ${esc(partyCode)}…`}</h2>
    ${roomBox()}
    <p class="tlbody">When the host seals the table, your own letter is dealt on chain and only your wallet can open it.</p>
    <div class="twait"><div class="twseal">${ico('seal', 32)}</div><p class="muted">Waiting for the host…</p></div>
    <button class="tmback" data-act="leaveRoom">◂ leave the room</button>
  </div>`
}
const rosterArt = new Map<string, string>()
function rosterHTML() {
  return `<div class="troster">${CAST.slice().sort((a, b) => a[0].localeCompare(b[0])).map(c => {
      let u = rosterArt.get(c[0]); if (!u) { u = sprite(c[0], c[1], 0, false, false).toDataURL(); rosterArt.set(c[0], u) }
      return `<button class="${c[0] === myPick ? 'on' : ''}" style="--c:${c[1]}" data-act="pick" data-id="${CAST.indexOf(c)}"><img src="${u}" alt=""><b>${c[0].toUpperCase()}</b></button>`
    }).join('')}</div>`
}
function guestHTML() {
  const pick = CAST.find(c => c[0] === myPick)
  return `<div class="tletter tguest">
    <span class="tlbroke">${ico('seal', 24)}</span>
    <p class="tlhead">HOLLOWMERE · THE GUEST LIST</p>
    <h2>Who are you tonight?</h2>
    <label class="tlname">Your name <input id="tname" maxlength="12" autocomplete="off" spellcheck="false" placeholder="sign here" value="${esc(myName)}"></label>
    <p class="tlbody">Choose the guest you’ll walk the castle as. The house seats the rest of the roster as bots.</p>
    ${rosterHTML()}
    <button class="twaxbtn wide" data-act="guestok" ${pick ? '' : 'disabled'}><span class="wseal">${ico('key', 24)}</span>${pick ? `ARRIVE AS ${esc(pick[0].toUpperCase())}` : 'CHOOSE A GUEST'}</button>
    <button class="tmback" data-act="guestBack">◂ back</button>
  </div>`
}
document.addEventListener('input', e => { const t = e.target as HTMLInputElement; if (t.id === 'pvol') setMusicVolume(Number(t.value) / 100); if (t.id === 'tname') { myName = t.value.trim().slice(0, 12); localStorage.setItem('hm-name', myName) } })
async function connectWallet() {
  const eth = (window as unknown as { ethereum?: ethers.Eip1193Provider }).ethereum
  if (!eth) return toast('No wallet found in this browser. Use quick play instead.')
  try {
    const info = await chainInfo(), hex = '0x' + Number(info?.chainId ?? 11155111).toString(16)
    await eth.request({ method: 'eth_requestAccounts' })
    try { await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: hex }] }) } catch {
      await eth.request({ method: 'wallet_addEthereumChain', params: [{ chainId: hex, chainName: 'Sepolia', rpcUrls: [info?.rpc], nativeCurrency: { name: 'Sepolia ETH', symbol: 'ETH', decimals: 18 } }] })
    }
    ownSigner = await new ethers.BrowserProvider(eth).getSigner(); ownAddr = await ownSigner.getAddress()
    playMode = 'own'; clearTimeout(preT); pre = null
    if (sheet?.k === 'title') sheet.panel = 'lobby'
    render()
  } catch (e) { toast(`Your wallet didn’t connect: ${plainErr(e)}`) }
}

/** While the table is sealed (about a minute and a half) the Steward meets you at the gate, then walks you through
 *  the castle room by room and tells you the game. Skip any time; the letter opens when the tour ends or you skip. */
type Spot = keyof Anchors['spots']
type Stop = { t: string; s: string } & ({ out: Spot; z: number } | { room: Area; at: string })
const TOUR: Stop[] = [
  { out: 'door', z: 2.4, t: 'Welcome to Hollowmere', s: 'Good evening. I am the Steward. While the contract seals your letter, let me show you the house. Mind the step.' },
  { out: 'door', z: 6, t: 'A letter for every guest', s: 'Most guests are <b class="gold">Keepers</b>. A few are <b class="red">Hollow</b>, and only the Hollow know each other. The contract deals every letter sealed: nobody picks, nobody peeks.' },
  { room: 'entrance', at: 'prop', t: 'Four floors', s: 'Cellars, ground, upper floor and the towers. Walk with <b class="gold">WASD</b>, run with <b class="gold">SHIFT</b>, press <b class="gold">M</b> for the map and tap a room to walk there.' },
  { room: 'kitchen', at: 'prop', t: 'Your tasks', s: 'Each guest gets rooms to work. Press <b class="gold">G</b> to walk to the next one and <b class="gold">E</b> at the station. Every Keeper task fills the <b class="gold">castle’s bar</b>, and a full bar wins. The Hollow only pretend.' },
  { room: 'stairhall', at: 'prop', t: 'Three bells a day', s: 'This clock strikes the bells. At each one a room’s ledger counts who is inside, but never names them. Claim a room you weren’t in, and the count gives you away.' },
  { room: 'hall', at: 'prop', t: 'Silver and my shop', s: 'Purses and stray coins lie about the house: first come, first served. Spend silver with me. A <b class="gold">shield</b> or an <b class="gold">antidote</b> for a Keeper; a <b class="red">dagger</b> or <b class="red">poison</b> for the Hollow.' },
  { room: 'library', at: 'secretcase', t: 'The red candles', s: 'Ritual candles burn in the rooms. Keepers snuff them. The <b class="red">Hollow</b> pocket them and slip through this bookcase, the hidden way to the Turret.' },
  { room: 'turret', at: 'prop', t: 'The altar', s: 'A candle only counts once it burns here. With enough of them, the <b class="red">Hollow</b> choose a victim tonight, and the red letter goes out.' },
  { room: 'cistern', at: 'prop', t: 'The flood', s: 'From the second day the Hollow may open this sluice. Water rises: someone must work the <b class="gold">Cistern sluice</b> and the <b class="gold">Bell Tower rope</b> before it costs the bar dearly. Press <b class="gold">G</b> and run.' },
  { room: 'hall', at: 'prop', t: 'The Round Table', s: 'Ring the bell and everyone comes. Give your alibi, talk, accuse, then chalk a slate in secret. The most-chalked guest is banished.' },
  { room: 'hall', at: 'prop', t: 'Night, and the end', s: 'At night, sleep or walk the dark halls and watch for cloaked figures. Keepers win with a full bar or every Hollow gone; the Hollow win once they match you. Every letter, slate and night move stays sealed by <b class="gold">Zama FHE</b>.' },
]
let tourI = 0, tourAt = 0, tourSkipped = false, tourReady = false, tourGate: (() => void) | null = null, tourRaf = 0
const tourIn = () => 'room' in TOUR[tourI]
function tourTick() {
  if (sealing?.what !== 'table' || tourSkipped || Date.now() - tourAt <= 10000) return
  if (tourI < TOUR.length - 1) { tourI++; tourAt = Date.now() } else if (!tourReady) tourSkipped = true // the tour ran out before the seal: show its progress
}
function startTour() { const seen = localStorage.getItem('hm.toured') && !prefs.tour; localStorage.setItem('hm.toured', '1'); tourI = 0; tourAt = Date.now(); tourSkipped = !!seen; tourReady = false; tourFor = -1; cancelAnimationFrame(tourRaf); tourRaf = requestAnimationFrame(tourWalk) }
function stopTour() { cancelAnimationFrame(tourRaf); const st = scene.npcs.find(n => n.kind === 'steward'); if (st) st.moving = false; if (scene.me) scene.me.moving = false }
/** Where to stand for a stop: just in front of the thing being shown. */
function tourSpot(stop: Extract<Stop, { room: Area }>) {
  const r = ROOM[stop.room], o = stop.at === 'prop' ? r.prop : r.decos.find(d => d.kind === stop.at) ?? r.prop
  const x = (o.x + o.w / 2) * T, y = (o.y + o.h) * T + T * 0.55
  return solidAt(x, y, { open: () => true, secret: true }) ? { x: (r.x + r.w / 2) * T, y: (r.y + r.h / 2) * T } : { x, y }
}
/** Inside, you follow the Steward along real corridors (the game's own pathfinding). A stair, a lift or a secret
 *  door is a short black cut; a long way round is cut to its last few steps so every stop arrives in time. */
let tourLast = 0, tourFor = -1, tourPath: { x: number; y: number }[] = []
const tourCut = () => { const el = $('sheet'); el.classList.remove('cut'); void el.offsetWidth; el.classList.add('cut') }
function tourWalk(now: number) {
  tourRaf = requestAnimationFrame(tourWalk)
  const dt = Math.max(0, Math.min(0.05, (now - (tourLast || now)) / 1000)); tourLast = now
  const i = tourSkipped ? TOUR.length - 1 : tourI, stop = TOUR[i], me = scene.me, st = scene.npcs.find(n => n.kind === 'steward')
  if (!me || !('room' in stop)) return
  const goal = tourSpot(stop)
  if (tourFor !== i) {
    const fromOutside = tourFor < 0 || !('room' in TOUR[Math.max(0, tourFor)])
    if (fromOutside && stop.room === 'entrance') { const r = ROOM.entrance; me.x = goal.x; me.y = (r.y + r.h - 2) * T; tourCut() } // in through the great door
    let p = findPath(me.x, me.y, goal.x, goal.y)
    if (p.length > 16) { p = p.slice(-9); me.x = p[0].x; me.y = p[0].y; tourCut() }
    tourPath = p; tourFor = i
    if (st) { st.x = me.x + T; st.y = me.y }
  }
  const nx = tourPath[0]
  if (nx) {
    const dx = nx.x - me.x, dy = nx.y - me.y, d = Math.hypot(dx, dy)
    if (d > T * 2.5) { me.x = nx.x; me.y = nx.y; tourPath.shift(); tourCut() } // a stair, lift or secret door
    else { const k = Math.min(1, 210 * dt / Math.max(1, d)); me.x += dx * k; me.y += dy * k; if (Math.abs(dx) > 1) me.face = dx > 0 ? 1 : -1; if (d < 3) tourPath.shift() }
    me.moving = true; me.step += dt
  } else { me.x += (goal.x - T * 0.9 - me.x) * Math.min(1, dt * 6); me.y += (goal.y - me.y) * Math.min(1, dt * 6); me.moving = false; me.face = 1 }
  if (st && tourSkipped && !tourReady && !tourPath.length) { // waiting: he walks slowly round the table, candle to candle
    const r = ROOM.hall.prop, tcx = (r.x + r.w / 2) * T, tcy = (r.y + r.h / 2) * T, a = now / 3200
    const tx = tcx + Math.cos(a) * (r.w / 2 + 1.2) * T, ty = tcy + Math.sin(a) * (r.h / 2 + 1.1) * T, sx = tx - st.x
    st.x += (tx - st.x) * Math.min(1, dt * 4); st.y += (ty - st.y) * Math.min(1, dt * 4); st.moving = true; st.step += dt; if (Math.abs(sx) > 0.5) st.face = sx > 0 ? 1 : -1
    st.text = ''; st.sayT = 0; st.hidden = false; st.asleep = false
  } else if (st) { // the Steward leads two steps ahead, then stands beside the thing and turns to you
    const lead = tourPath[Math.min(2, tourPath.length - 1)], tx = lead ? lead.x : goal.x + T * 0.9, ty = lead ? lead.y : goal.y
    const sx = tx - st.x, sy = ty - st.y, sd = Math.hypot(sx, sy)
    if (sd > T * 4) { st.x = tx; st.y = ty } else { const k = Math.min(1, 230 * dt / Math.max(1, sd)); st.x += sx * k; st.y += sy * k }
    st.moving = sd > 3; if (st.moving) { st.step += dt; if (Math.abs(sx) > 1) st.face = sx > 0 ? 1 : -1 } else st.face = -1
    st.text = ''; st.sayT = 0; st.hidden = false; st.asleep = false
  }
}
/** Skipped the tour before the seal was set: the Steward lights the table's candles while the chain works,
 *  the wax seal presses down, each step reports in, and short reminders turn over every few seconds. */
const WAIT_TIPS = [
  'Keepers win by filling the castle’s bar, or by banishing every Hollow.',
  'At every bell, each room’s ledger counts who stood in it, but names nobody.',
  'Red candles count only once they’re set on the Turret altar.',
  'Visual tasks in the Chapel, the Well and the Music Room light up when done for real. A Hollow can only pretend.',
  'Failed a task? Just try again: it only costs you time.',
  'Press <b class="gold">E</b> at a station to do a task. Press <b class="gold">M</b> for the map.',
  'On a phone: drag anywhere to walk, tap <b class="gold">USE</b> at a station, or open the <b class="gold">MAP</b> and tap a room to walk there.',
  'At the round table, chalk a slate in secret. The most-chalked guest is banished.',
  'Your letter is encrypted with <b class="gold">Zama FHE</b>. Not even the chain can read it.',
]
const WAIT_STEP = ['Making your wallet', 'Dealing the letters on chain', 'Sealing your letter']
function waitHTML(w: NonNullable<typeof sealing>, done: boolean) {
  if (done) return `<b class="tdname">THE STEWARD</b><h3>Your seat is ready</h3><p>Your letter is sealed and waiting at your place.</p>`
  const n = Math.min(3, w.notes?.length ?? 0), secs = Math.floor((Date.now() - w.t0) / 1000), tip = Math.floor(secs / 6) % WAIT_TIPS.length
  const slot = Math.floor(secs / 6), pct = Math.min(96, Math.round((n / 3) * 70 + Math.min(1, slot * 6 / 90) * 26)) // changes only every few seconds, so the panel isn't rebuilt each tick
  return `<b class="tdname">THE STEWARD · LIGHTING THE TABLE</b>
    <div class="twait"><span class="twseal">${ico('seal', 32)}</span>
      <div class="twsteps">${WAIT_STEP.map((t, i) => `<span class="${i < n ? 'ok' : i === n ? 'now' : ''}">${i < n ? '✓' : i === n ? '<i></i>' : '·'} ${t}</span>`).join('')}</div></div>
    <div class="twbar"><b style="width:${pct}%"></b></div>
    <p class="twtip" data-k="${tip}">${WAIT_TIPS[tip]}</p>
    <p class="twsecs">A sealed table usually takes about a minute and a half.</p>`
}
let stewardUrl = ''
function tourHTML(w: NonNullable<typeof sealing>) {
  stewardUrl ||= sprite('Steward', '#3b2a52', 0, false, false, 'steward').toDataURL()
  const n = w.notes?.length ?? 0, stop = TOUR[tourI], done = tourReady
  const words = (t: string) => t.split(/(<[^>]+>[^<]*<\/[^>]+>|\s+)/).filter(x => x && x.trim()).map((x, i) => `<span style="--i:${i}">${x}</span>`).join(' ')
  const box = tourSkipped ? waitHTML(w, done)
    : `<b class="tdname">THE STEWARD · ${tourI + 1}/${TOUR.length}</b><h3>${stop.t}</h3><p>${words(stop.s)}</p>`
  if (tourSkipped && !done) return `<div class="tour twaitscr"><div class="twcard">
      <img class="steward big" src="${stewardUrl}" alt="The Steward">
      <div class="twbody"><h3>Your table is being sealed</h3>${waitHTML(w, false)}</div></div></div>`
  return `<div class="tour">
    <div class="ttop"><div class="tprog"><b>${done ? 'YOUR TABLE IS SEALED' : 'SEALING YOUR TABLE'}</b>${['Your wallet', 'The deal', 'Your letter'].map((t, i) => `<span class="${done || i < n ? 'ok' : i === n ? 'now' : ''}">${done || i < n ? '✓' : '·'} ${t}</span>`).join('')}</div>
      ${tourSkipped ? '' : '<button class="tskip" data-act="tourskip">SKIP TOUR ▸▸</button>'}</div>
    <div class="tdlg">
      <img class="steward" src="${stewardUrl}" alt="The Steward">
      <div class="tdbox${tourSkipped ? ' wait' : ''}">${box}
        <div class="tdnav">${tourSkipped ? '' : `<button data-act="tourgo" data-id="${tourI - 1}" ${tourI ? '' : 'disabled'}>◂</button>${TOUR.map((_, i) => `<i class="${i === tourI ? 'on' : ''}"></i>`).join('')}<button data-act="tourgo" data-id="${tourI + 1}" ${tourI < TOUR.length - 1 ? '' : 'disabled'}>▸</button>`}
          ${done ? '<button class="tbegin" data-act="tourbegin">OPEN YOUR LETTER ▸</button>' : tourI === TOUR.length - 1 && !tourSkipped ? '<button class="tbegin" data-act="tourskip">WATCH THE SEAL ▸</button>' : ''}</div></div>
    </div>
  </div>`
}
// the picture and the page agree on where the table stands and where the door is
let castleAt: Anchors | null = null, entering = false, doorT = 0
const doorOpen = () => doorT ? Math.min(1, (performance.now() - doorT) / 900) : 0
function placeTable() {
  document.querySelectorAll<HTMLCanvasElement>('.rboard:not([data-on])').forEach(b => { b.dataset.on = '1'; roundArt(b, Number(b.dataset.n) || 9) })
  const cv = document.querySelector<HTMLCanvasElement>('.tboard:not([data-on])')
  if (cv) { cv.dataset.on = '1'; tableArt(cv, Number(cv.dataset.n)) }
  if (!castleAt) return
  const t = document.querySelector<HTMLElement>('.ttable')
  if (t) Object.assign(t.style, { left: castleAt.table.x + '%', top: castleAt.table.y + '%', width: castleAt.table.w + '%' })
  $('sheet').style.setProperty('--dx', castleAt.door.x + '%'); $('sheet').style.setProperty('--dy', castleAt.door.y + '%')
}
function syncBg() { const bg = document.getElementById('castleCv'); if (bg && sheet?.k === 'title') bg.style.translate = `0 ${-$('sheetIn').scrollTop}px` }
/** The title screen, "the sealed invitation": the pitch on the left, tonight's guests around the round table on the right, the castle behind. */
const GOSSIP = ['has already changed the story twice.', 'reached the Library before the bell, and left before it rang.', 'won’t talk about the Turret.', 'never chalks a slate first.',
  'was on the stairs with something red in hand.', 'asks a lot of questions about the ledgers.', 'sat up all of last night.', 'came late to the round table.',
  'keeps glancing at the empty chair.', 'swears the Cellars door was barred from inside.', 'laughs a beat too late.', 'knows every servant by name.']
function tableHTML() {
  const n = g.players.length, shade = new Set([Math.floor(n * 0.3), Math.floor(n * 0.75)]) // two guests half in shadow: never a hint of who is what
  return `<div class="ttable" style="--n:${n}">
    <canvas class="tboard" data-n="${n}"></canvas>
    ${g.players.map((p, i) => {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2, x = 50 + 47 * Math.cos(a), y = 50 + 40 * Math.sin(a)
      const line = p.isYou ? 'This seat is yours. Nobody trusts it either.' : `${esc(p.name)} ${GOSSIP[i % GOSSIP.length]}`
      return `<div class="tg ${shade.has(i) ? 'shade' : ''} ${y < 50 ? 'back' : ''}" data-tg="${i}" style="left:${x.toFixed(1)}%;top:${y.toFixed(1)}%;--c:${p.color};--d:${(i * 0.07).toFixed(2)}s">
        ${face(p)}<b>${p.isYou ? esc((myName || 'YOU').toUpperCase()) : esc(p.name.toUpperCase())}</b><i></i><q>${line}</q></div>`
    }).join('')}
  </div>`
}
/** The Steward's wares: on the counter in the Great Hall, and from the coin chip anywhere by day. */
function shopHTML() {
  const y = g.you
      const it = (id: number, icon: string, name: string, cost: number, off: boolean, what: string) => // no stock counts: a falling dagger count told Keepers a Hollow had bought it (sealed games hide the shelf too)
        `<button class="move" data-act="buy" data-id="${id}" ${off || y.coins < cost ? 'disabled' : ''}>${ico(icon, 16)} <b>${name} · ${cost} silver</b><span>${what}</span></button>`
      return `      <p class="muted">The castle’s only shop. Stock is shared by every guest and never restocked. You have <span class="silver">${ico('coin', 16)} <b>${y.coins} silver</b></span>: pick up the silver coins lying in the rooms and pry loose the purses wedged there. Tasks don’t pay silver: their gold fills the castle’s bar.</p>
      <div class="moves">
        ${it(0, 'shield', 'Shield', SHIELD_COST, y.shield, 'Turns one blade: a dagger by day or the ritual by night.')}
        ${it(4, 'cup', 'Antidote', ANTIDOTE_COST, g.items.antidote, 'Survive one poisoned station.')}
        ${y.traitor ? `${it(5, 'dagger', 'Dagger', DAGGER_COST, !!g.items.dagger, 'Hollow only. Kill a guest by day, when nobody else can see. Press K beside them.')}
        ${it(3, 'poison', 'Poison', POISON_COST, g.items.vial, 'Hollow only. Poison the station in the room you stand in (press P). The next Keeper to work it dies.')}` : ''}
      </div>`
}
/** Your last games, newest first: a sealed one opens its public record (?verify), proven from the chain. */
function historyHTML(r: Rec) {
  if (!r.games?.length) return ''
  return `<details class="thist"><summary>YOUR LAST ${r.games.length} GAME${r.games.length === 1 ? '' : 'S'}</summary><ul>${r.games.map(x => `<li><span>${new Date(x.t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span><b class="${x.won ? 'gold' : 'red'}">${x.won ? 'WON' : 'LOST'}</b><span>as ${x.hollow ? 'Hollow' : 'a Keeper'}, day ${x.day}</span>${x.id ? `<a class="gold" href="/?verify=${encodeURIComponent(x.id)}">GAME #${esc(x.id)} ↗</a>` : '<em class="muted">practice</em>'}</li>`).join('')}</ul></details>`
}
/** A returning guest: their record in this browser, and the game a reload interrupted. */
function backHTML() {
  const r = record(), k = kept()
  if (!r.played && !k) return ''
  const kg = k ? (JSON.parse(k.g) as { day: number; seats: number }) : null
  return `<div class="twelcome"><b>${ico('key', 16)} WELCOME BACK${myName ? `, ${esc(myName.toUpperCase())}` : ''}</b>
    ${r.played ? `<p><span>${r.played} game${r.played === 1 ? '' : 's'}</span><span>${r.won} won</span><span>${r.hollow} as Hollow${r.hollow ? ` (${r.hollowWon} won)` : ''}</span>${r.best ? `<span>fastest win: day ${r.best}</span>` : ''}</p>${r.last ? `<p class="muted small">Last: ${esc(r.last)}</p>` : ''}` : ''}
    ${kg ? `<button class="btn" data-act="resume">RESUME · DAY ${kg.day} OF ${kg.seats} GUESTS${k!.sealed ? ` · GAME #${esc(k!.sealed.id)}` : ''}</button>` : ''}</div>`
}
const STEPS: [string, string, string][] = [
  ['OPEN YOUR LETTER', 'The contract deals it sealed: Keeper or Hollow. A Hollow’s letter also names their partners.', 'seal'],
  ['WORK THE DAY', 'Walk four floors and do room tasks: each one fills the castle’s bar. Pick up silver and buy a shield, an antidote, a dagger or poison.', 'chest'],
  ['WATCH', 'Who lingered at a task and the bar didn’t move? Who carried red candles? Three bells a day: note where everyone was.', 'candle'],
  ['THE ROUND TABLE', 'Give your alibi, then talk: type, or hold the mic. Everyone chalks a sealed slate; the most-named guest is banished.', 'bell'],
  ['NIGHT', 'Keepers sleep or walk the dark halls and spot cloaked figures. The Hollow slip out unseen to the Turret altar and choose a victim. A red letter may arrive.', 'moon'],
]
/** The landing page's action clips (recorded from the real castle): file, keys, what it does, and the phone way. */
const CLIPS: [string, [string, string, string, string][]][] = [
  ['THE CASTLE', [['walk', 'W A S D', 'Walk the halls', 'phone: drag'], ['run', 'SHIFT', 'Run by day', 'hold while walking'], ['goto', 'G', 'Walk to your next task', 'the castle walks you there'],
    ['use', 'E / SPACE', 'Use a station', 'phone: the USE button'], ['map', 'M', 'The map: tap a room to go', 'four floors, every room']]],
  ['SILVER', [['coin', 'W A S D', 'Grab the silver', 'stray coins and purses, first come'], ['shop', 'E', 'Buy from the Steward', 'shields, antidotes, blades']]],
  ['ROOM TASKS', [['task-music', '1 2 3', 'Play the organ', 'hit each note as it reaches the keys'], ['task-belltower', 'SPACE', 'Pull on the swing', 'Bell Tower: pull when the rope glows'],
    ['task-crypt', 'A / D', 'Shove the tomb lid', 'Crypt: left, right, heave'], ['task-kitchen', 'CLICK', 'Follow the spoon, stir the stew', 'Kitchen: two tasks, one room']]],
  ['THE TABLE', [['table', 'ENTER', 'Talk: alibis and accusations', 'or hold the mic with friends'], ['slate', 'CLICK', 'The slates turn', 'chalked in secret, counted sealed']]],
  ['NIGHT', [['sneak', 'SHIFT', 'Sneak the dark halls', 'quieter, slower'], ['night', 'W A S D', 'Watch for cloaked figures', 'or E at your bed to sleep']]],
  ['HOLLOW ONLY', [['stab', 'K', 'Strike in the dark', 'unseen, next to a guest'], ['poison', 'P', 'Poison a station', 'needs a vial from the shop'], ['bar', 'B', 'Bar a door shut', 'two a day, 20 seconds'], ['flood', 'F', 'Flood the castle', 'from day 2: everyone runs']]],
]
const ITEMS: [string, number, string, string, string][] = [
  ['Shield', SHIELD_COST, 'KEEPER', 'Turns one blade at night, if you are in your bed.', 'shield'],
  ['Antidote', ANTIDOTE_COST, 'KEEPER', 'Cures one poisoning.', 'drop'],
  ['Dagger', DAGGER_COST, 'HOLLOW', 'One stab by day: K beside a guest. Strike unseen, or be named for it.', 'dagger'],
  ['Poison', POISON_COST, 'HOLLOW', 'Taint a room’s station: the next guest to work it pays. P in a room.', 'poison'],
]
function titleHTML(panel: 'mode' | 'guest' | 'setup' | 'room' | 'lobby' | null) {
  const info = chainMeta
  const hero = `<p class="kicker">— A SEALED INVITATION HAS ARRIVED</p>
      <h1 class="tpitch"><span>A table of strangers.</span><span>Some are <em>Hollow</em>.</span><span>One slate before dawn.</span></h1>
      <p class="tlede">Do the castle’s tasks, read the ledgers, watch who lingers by the red candles, and decide who deserves to stay. Every secret stays sealed until the Chronicle.</p>
      <div class="tcta">
        <button class="twaxbtn" data-act="play"><span class="wseal">${ico('seal', 24)}</span>ENTER THE CASTLE</button>
        <button class="tpaper" data-act="tgo" data-id="3">SEE IT PLAY ↓</button>
      </div>
      ${known() ? `<p class="tsigned">${ico('key', 16)} ${acct ? 'Signed in as' : 'Wallet connected:'} <b>${esc(myName || acct?.profile.name || ownAddr.slice(0, 6) + '…' + ownAddr.slice(-4))}</b> · <button data-act="lobby">YOUR LOBBY ▸</button></p>`
        : `<p class="tsign"><span>Quick play as a guest, sign in with Google, or connect a wallet: you choose at the door.</span></p>`}
      ${known() ? '' : backHTML()}
      <p class="tchips"><span>PRIVATE ROLES</span><span>SECRET SLATES</span><span>SEALED BY ZAMA FHE</span></p>
      <p class="tpages"><a href="/?guide">${ico('book', 16)} HOW TO PLAY</a><a href="/?proof">${ico('seal', 16)} EVERY GAME, PROVEN</a><a href="/?judge">${ico('scroll', 16)} FOR JUDGES</a></p>
      <div class="tbarhook"><b>THE CASTLE’S TASK BAR</b><div class="tbarw"><div class="tbarf"></div>${[0, 1, 2, 3].map(i => `<i style="--i:${i}"></i>`).join('')}</div><span>Every guest works. Not every guest is helping.</span></div>`
  const card = (k: string, t: string, d: string, icon: string) => `<article class="tcard"><span class="tnum">${k}</span>${ico(icon, 32)}<h3>${t}</h3><p>${d}</p></article>`
  const locked = (t: string, d: string) => `<article class="tlock"><div class="tlseal">${ico('seal', 32)}</div><h3>${t}</h3><p>${d}</p></article>`
  const chron = [['DAY 2', 'Lena stood at the Kitchen task a whole bell. The bar did not move.'], ['NIGHT 2', 'Three candles burned on the Turret altar. The Hollow chose Theo.'],
    ['THE SLATE', 'Five chalked Theo. Theo was banished.'], ['THE TRUTH', 'Theo was a Keeper. Lena was Hollow all along.']]
  return `<div class="titlescr">
    <header class="tbar"><b class="tlogo"><img src="/logo.svg" alt="" width="40" height="40"><span><b>HOLLOW<i>MERE</i></b><small>A SEALED CASTLE · ZAMA FHE</small></span></b><nav><button data-act="tgo" data-id="3">GAMEPLAY</button><button data-act="tgo" data-id="5">CONTROLS</button><button data-act="tgo" data-id="1">SEALED</button><button data-act="tgo" data-id="2">CHRONICLE</button><a href="/?guide">HOW TO PLAY</a><a href="/?proof">PROOF</a><a href="/?judge">JUDGES</a></nav></header>
    <p class="phonenote">Best on a computer. On a phone: drag to walk, tap to act, tap a room on the map to go there.</p>
    <section class="thero">
      <div class="tmenu">${panel === 'setup' ? setupHTML() : panel === 'mode' ? modeHTML() : panel === 'guest' ? guestHTML() : panel === 'room' ? roomHTML() : panel === 'lobby' && known() ? lobbyHTML() : hero}</div>
      ${tableHTML()}
      <div class="tidle"><span>${ico('bell', 32)}</span><p>Someone has been awake.</p></div>
    </section>
    <section class="tsec" id="t-0"><i class="embers" aria-hidden="true"></i><p class="kicker">— HOW A DAY GOES</p><h2>Work. Watch. Decide.</h2>
      <div class="tcards">${card('01', 'WORK', 'Every guest gets a task list. Keepers’ tasks fill the castle’s bar, and a full bar wins it for them. The Hollow only pretend.', 'chest')}
        ${card('02', 'WATCH', 'Four floors, three bells. Ledgers count who stood where. Red candles go missing. Someone lingers too long at a station.', 'candle')}
        ${card('03', 'DECIDE', 'At the round table, accuse and chalk a slate. Banish the Hollow before they match the Keepers in number.', 'bell')}</div></section>
    <section class="tsec" id="t-3"><i class="embers" aria-hidden="true"></i><p class="kicker">— SEE IT PLAY</p><h2>A castle, a table, a night.</h2>
      <div class="tvid"><video src="/media/gameplay.mp4" poster="/media/poster.jpg" autoplay muted loop playsinline preload="metadata" onerror="this.parentElement.hidden=true"></video></div>
</section>
    <section class="tsec" id="t-4"><i class="embers" aria-hidden="true"></i><p class="kicker">— HOW TO PLAY</p><h2>One day in Hollowmere.</h2>
      <ol class="tsteps">${STEPS.map(([t, d, i], n) => `<li style="--i:${n}"><em>${n + 1}</em><i>${ico(i, 32)}</i><div><b>${t}</b><span>${d}</span></div></li>`).join('')}</ol>
      <div class="twin"><div class="k">${ico('chest', 32)}<p><b class="gold">KEEPERS WIN</b><span>when the castle’s task bar is full, or every Hollow is banished.</span></p></div><div class="h">${ico('dagger', 32)}<p><b class="red">HOLLOW WIN</b><span>when they match the Keepers in number.</span></p></div></div></section>
    <section class="tsec" id="t-5"><i class="embers" aria-hidden="true"></i><p class="kicker">— CONTROLS</p><h2>Every key, shown in play.</h2>
      ${CLIPS.map(([group, list], gi) => `<h3 class="tcgroup${gi === 4 ? ' red' : ''}"><span>${group}</span></h3><div class="tclips">${list.map(([f, k, t, d], i) => `<figure class="tclip${gi === 4 ? ' red' : ''}" style="--i:${i}"><div class="tcv"><video data-src="/media/clips/${f}.mp4" poster="/media/clips/${f}.jpg" muted loop playsinline preload="none"></video><span class="tck">${k.split(' / ').map(x => `<kbd>${esc(x)}</kbd>`).join('<i>/</i>')}</span></div>
        <figcaption><b>${esc(t)}</b><small>${esc(d)}</small></figcaption></figure>`).join('')}</div>`).join('')}
      <p class="kicker" style="margin-top:28px">— SILVER AND THE SHOP</p>
      <div class="titems">${ITEMS.map(([n, c, who, d, i]) => `<article>${ico(i, 32)}<b>${n}</b><em class="${who === 'HOLLOW' ? 'red' : 'gold'}">${who} · ${c} SILVER</em><span>${d}</span></article>`).join('')}</div>
      <p class="tnote">Silver is shared and first-come: purses and stray coins lie around the castle. Gold is only the castle’s task bar.</p></section>
    <section class="tsec" id="t-1"><i class="embers" aria-hidden="true"></i><p class="kicker">— THE SEALED TRUTH</p><h2>Nothing is shown until it has to be.</h2>
      <div class="tcards">${locked('YOUR LETTER', 'Keeper or Hollow. Dealt by the contract, so nobody picks.')}${locked('YOUR SLATE', 'Counted while still encrypted. Only the banished name comes out.')}${locked('THE NIGHT', 'The Hollow’s choice, their candles and any Ward stay encrypted. Only who died comes out.')}</div>
      <p class="tnote">Every role, slate and night move is encrypted with <b class="gold">Zama FHE</b> before it leaves your tab. The Hollowmere contract counts and decides without ever seeing them. No wallet to install: one is made and funded in this tab.${info?.hollowmere ? ` <span class="muted">Contract on ${esc(String(info.network ?? 'Sepolia'))}: ${explorer() ? `<a class="gold" href="${explorer()}/address/${esc(info.hollowmere)}" target="_blank" rel="noopener"><code>${esc(info.hollowmere.slice(0, 10))}…${esc(info.hollowmere.slice(-6))}</code> ↗</a>` : `<code>${esc(info.hollowmere.slice(0, 10))}…${esc(info.hollowmere.slice(-6))}</code>`}</span>` : ''}</p></section>
    <section class="tsec" id="t-2"><i class="embers" aria-hidden="true"></i><p class="kicker">— THE CHRONICLE</p><h2>When it ends, every seal breaks.</h2>
      <ol class="tchron">${chron.map(([d, t], i) => `<li style="--i:${i}" class="${i === 3 ? 'truth' : ''}"><b>${d}</b><span>${t}</span></li>`).join('')}</ol>
      <div class="tcta center"><button class="twaxbtn" data-act="play"><span class="wseal">${ico('seal', 24)}</span>ENTER THE CASTLE</button></div>
      <p class="muted small center">Empty seats are filled by bot guests, so you can always start alone.</p>
      <p class="muted small center"><a class="gold" href="/?proof">Every game on the contract, checked against its proofs</a> · <a class="gold" href="/?guide">How to play</a> · <a class="gold" href="/?judge">For judges</a> (no wallet)</p></section>
  </div>`
}
document.addEventListener('click', e => { const t = (e.target as HTMLElement).closest?.('.tg'); document.querySelectorAll('.tg.on').forEach(o => o !== t && o.classList.remove('on')); t?.classList.toggle('on') })
// guests glance at whoever you point at; the candles lean toward the cursor
document.addEventListener('mouseover', e => {
  const t = (e.target as HTMLElement).closest?.('.tg') as HTMLElement | null, all = document.querySelectorAll<HTMLElement>('.ttable .tg')
  all.forEach(o => o.style.setProperty('--look', t && o !== t ? String(Math.sign(parseFloat(t.style.left) - parseFloat(o.style.left))) : '0'))
})
document.addEventListener('mousemove', e => { if (sheet?.k === 'title') document.documentElement.style.setProperty('--lean', ((e.clientX / innerWidth - 0.5) * 16).toFixed(1) + 'deg') })
// idle on the title: the bell rings, a guest turns away, the bar flickers, then all is normal again
let idleT = 0
const idleReset = () => { clearTimeout(idleT); document.querySelector('.titlescr')?.classList.remove('awake'); idleT = window.setTimeout(idleBeat, 16000) }
function idleBeat() {
  const scr = document.querySelector('.titlescr'), gs = document.querySelectorAll('.ttable .tg')
  if (!scr || sheet?.k !== 'title' || sheet.panel === 'setup') return idleReset()
  gs.forEach(x => x.classList.remove('away')); gs[Math.floor(Math.random() * gs.length)]?.classList.add('away')
  scr.classList.add('awake'); idleT = window.setTimeout(() => { scr.classList.remove('awake'); gs.forEach(x => x.classList.remove('away')); idleT = window.setTimeout(idleBeat, 24000) }, 5200)
}
for (const ev of ['mousemove', 'keydown', 'wheel', 'touchstart']) document.addEventListener(ev, () => { if (document.querySelector('.titlescr.awake') || !idleT) idleReset() }, { passive: true })
idleReset()

function sheetHTML(): string {
  const y = g.you
  if (sealing) return sealingHTML(sealing)
  if (busy) return ''
  if (sheet) switch (sheet.k) {
    case 'title': return titleHTML(sheet.panel)
    case 'halt': return `${label('THE CHAIN DISAGREES')}<h2 class="red">The seal doesn’t match</h2><p>${esc(sheet.why)}</p>
      <p class="muted">The castle shows verdicts at once and the contract proves them after. They must always agree, so the game stops here instead of quietly switching.</p>
      <button class="btn" onclick="location.reload()">NEW TABLE</button>`
    case 'wait': { // your slate or your night is in; the others are still deciding
      const live = g.humans.filter(h => g.players[h].alive), done = live.filter(h => sheet!.k === 'wait' && (sheet!.what === 'slates' ? g.cast.includes(h) : !!g.nightIn[h]))
      return `${label(sheet.what === 'slates' ? 'THE SLATES' : 'NIGHT')}<h2>${sheet.what === 'slates' ? 'Your slate is face down' : 'You lie still in the dark'}</h2>
        <p class="muted">${sheet.what === 'slates' ? 'Waiting for the others to chalk theirs.' : 'Waiting for the others to finish their night.'}</p>
        <div class="arrivals">${live.map(h => `<span class="${done.includes(h) ? '' : 'dim'}">${token(g.players[h])}<small>${done.includes(h) ? '✓' : '…'}</small></span>`).join('')}</div>`
    }
    case 'finding': return findingCard(sheet.f)
    case 'fake': return `${label(ROOM[sheet.room].label.toUpperCase())}<h2>You go through the motions</h2>
      <p class="muted">Stand here as long as a real task takes. Anyone passing sees you working; the castle’s bar won’t move for you.</p>
      <div class="meter fakebar"><div></div></div>
      <div class="gamefoot"><span></span><button class="btn ghost small" data-act="cancelTask">WALK AWAY</button></div>`
    case 'task': {
      const p = sheet.play
      return `${label(ROOM[sheet.room].label.toUpperCase() + (VISUAL.has(sheet.room) ? ' · VISUAL TASK' : '') + (sheet.tries ? ` · ATTEMPT ${sheet.tries + 1}` : ''))}<h2>${esc(p.title)}</h2><p class="muted">${esc(p.hint)}${VISUAL.has(sheet.room) ? ' <b class="gold">Others nearby will see the room light up when you finish.</b>' : ''}${sheet.tries ? ' <b class="gold">Take your time: try as often as you like.</b>' : ' <b class="gold">A bar counts down at the top. If it runs out, just try again, as often as you like.</b>'}</p>
        <div class="gamewrap"><canvas id="gameCv" class="gamecv" width="240" height="160"></canvas></div>
        <div class="gamefoot"><span class="chip">${esc(p.controls)}</span><button class="btn ghost small" data-act="cancelTask">WALK AWAY</button></div>`
    }
    case 'mission': {
      const m = sheet.game
      return `${label(`MISSION · DAY ${g.day}`)}<h2>${esc(m.title)}</h2><p class="muted">${esc(m.hint)}</p>
        ${miniHTML(m)}
        ${y.traitor ? `<label class="check"><input type="checkbox" data-act="sabotage" ${sheet.sabotage ? 'checked' : ''}> Secretly sabotage (costs the Hoard; only the count of saboteurs is revealed)</label>` : ''}`
    }
    case 'missionDone': {
      const m = sheet
      const after = { excellent: 'Excellent work. You get one more room task today.', good: 'Good enough. The castle stays as it was.',
        poor: `Poor work. The ${g.log.sealed.map(r => ROOM_NAME[r]).join(', ') || 'a room'} is sealed today.`,
        failed: y.traitor ? 'Failed. A ritual candle was carried to the altar for you.' : 'Failed. Somewhere above, something stirs: the Hollow gain an advantage.' }[m.grade]
      return `${label(`MISSION · ${m.grade.toUpperCase()}`)}<div class="reward ${m.grade === 'failed' || m.grade === 'poor' ? 'trap' : 'coins'}"><div class="burst">${ico('chest', 64)}</div><h2>${esc(m.name)}</h2>
        <div class="progress"><i style="width:${m.progress / m.goal * 100}%"></i><b>${m.progress} / ${m.goal}</b></div>
        <div class="stats3"><div><b>${m.contributions}</b><span>HANDS</span></div><div><b class="${m.saboteurs ? 'red' : ''}">${m.saboteurs}</b><span>SABOTAGE</span></div><div><b class="gold">${g.hoard}</b><span>HOARD</span></div></div>
        <div class="plate"><p class="muted">${m.saboteurs ? 'Nobody knows whose hands failed.' : 'Every pair of hands helped.'}</p>
        <p class="${m.grade === 'failed' || m.grade === 'poor' ? 'red' : 'gold'}">${after}</p></div>
        ${g.log.twist ? `<div class="twist">${ico('star', 16)} TODAY: ${twistText()}</div>` : ''}
        <button class="btn" data-act="missionGo" data-auto="12">EXPLORE THE CASTLE</button></div>`
    }
    case 'shop': return `${label('THE STEWARD’S SHOP')}<h2>Buy before the bell</h2>${shopHTML()}<div class="row"><button class="btn" data-act="close">BACK TO THE CASTLE</button></div>`
    case 'bell': {
      return `${label('THE GREAT HALL')}<h2>The Steward’s counter</h2>${shopHTML()}
      <p>${g.torches ? `You still have ${g.torches} room task${g.torches > 1 ? 's' : ''} left. ` : ''}Ringing the bell ends the day for everyone, so most of the table must agree. Ring early and the others will have seen less.</p>
      <div class="row"><button class="btn ghost" data-act="close">KEEP EXPLORING</button><button class="btn" data-act="bell">${ico('bell', 16)} RING THE BELL</button></div>`
    }
    case 'board': {
      const b = g.bellBoard(), max = Math.max(1, ...b.map(x => x.n))
      return `${label('ENTRANCE HALL')}<h2>The servants’ bell board</h2><p class="muted">Each bell rang once for every guest who used that room today. Counts only, never names.</p>
        <div class="bars">${b.map(x => `<div class="barrow"><span>${esc(ROOM_NAME[x.room])}</span><i style="width:${x.n / max * 100}%"></i><b>${x.n}</b></div>`).join('') || '<p class="muted">No bells yet.</p>'}</div>
        <button class="btn" data-act="close">BACK</button>`
    }
    case 'plaque':
      return `${label('NOTICE')}<h2>Hollowmere today</h2><div class="floors">${[3, 2, 1, 0].map(f => `<div class="${f === 1 || openFloor(f) ? '' : 'off'}">${ico('stairs', 16)} ${FLOOR_NAME[f].toUpperCase()} · ${f === 1 || openFloor(f) ? 'OPEN' : g.log.lockedFloor === f ? 'LOCKDOWN' : `OPENS DAY ${FLOOR_DAY[f]}`}</div>`).join('')}</div>
        ${g.log.twist ? `<div class="twist">${ico('star', 16)} ${twistText()}</div>` : ''}<button class="btn" data-act="close">BACK</button>`
    case 'lift':
      return `${label('CAGE LIFT')}<h2>Which floor?</h2><div class="liftbtns">${[3, 2, 1, 0].map(f => {
        const ok = f === 1 || openFloor(f) || scene.night || scene.ghost
        const here = (sheet as any).from.floor === f
        return `<button class="btn ${here ? 'ghost' : ''}" data-act="lift" data-id="${f}" ${!ok || here ? 'disabled' : ''}>${FLOOR_NAME[f].toUpperCase()}${here ? ' · HERE' : ok ? '' : g.log?.lockedFloor === f ? ' · LOCKDOWN' : ` · DAY ${FLOOR_DAY[f]}`}</button>`
      }).join('')}</div><button class="btn ghost small" data-act="close">STEP OUT</button>`
    case 'chamber':
      return `${label('GUEST WING')}<h2>Whose bedchamber?</h2><p class="muted">If they walk in on you, they will suspect you.</p>
        <div class="vote">${g.bots.map(p => `<button class="vcard" data-act="chamber" data-id="${p.id}">${token(p, 'lg')}<span>${esc(p.name)}</span></button>`).join('')}</div>
        <button class="btn ghost small" data-act="close">LEAVE</button>`
    case 'altarDay':
      return `${label('THE TURRET')}<h2 class="red">The ritual altar</h2><div class="candles">${Array.from({ length: Math.max(g.candleNeed, g.lit) }, (_, i) => i).map(i => `<span class="${i < g.lit ? 'lit' : ''}">${ico('candle', 32)}</span>`).join('')}</div>
        <p>${g.lit}/${g.candleNeed} ritual candles have reached the altar today. With ${g.candleNeed}, you may kill tonight.</p>
        <p class="muted">Your partner: ${partnerLine()}</p>
        <button class="btn" data-act="close">BACK</button>`
    case 'murmurs': {
      const s = sheet
      const m = g.testimony()
      // the running transcript each guest 'hears' before it speaks
      const heard = [...m.map(x => `${g.players[x.who].name}: ${x.text}`), ...s.said.map(x => `${x.who === g.seat ? 'You (the human player)' : g.players[x.who].name}: ${x.text}`)]
      const turn = y.alive && !g.acted
      const lies = g.lies(), sel = s.askWho !== null && g.players[s.askWho]?.alive ? s.askWho : null
      const seated = g.players.filter(p => p.alive), n = seated.length
      const line = (x: (typeof m)[number], i: number) => esc(x.ai || minding ? x.text : voiced(x.who, x.text, heard.slice(0, i), x.target === g.seat ? 'you' : g.players[x.target].name, 'It is your turn to say who you suspect today.'))
      const room = (r: Room) => esc(ROOM[r].label.replace(/^The /, ''))
      const seat = (p: (typeof seated)[number], i: number) => {
        const a = (i / n) * Math.PI * 2 + Math.PI / 2, said = m.find(x => x.who === p.id) // you sit nearest the viewer, at the bottom
        return `<button class="rseat ${speaking.has(p.id) ? 'talking' : ''} ${s.said.at(-1)?.who === p.id && p.id !== g.seat ? 'spoke' : ''} ${sel === p.id ? 'on' : ''} ${p.isYou ? 'you' : ''}" style="left:${50 + 40 * Math.cos(a)}%;top:${52 + 38 * Math.sin(a)}%" ${p.isYou ? 'disabled' : `data-act="askWho" data-id="${p.id}"`}>
          <span class="chair"></span>${face(p)}<span class="plate">${p.isYou ? 'YOU' : esc(p.name)}</span>
          ${said ? `<span class="pt">→ ${esc(nm(said.target))}</span>` : ''}</button>`
      }
      const coins = Math.max(3, Math.min(28, Math.round(28 * g.barPct / 100))), rows: number[] = []
      for (let r = 1, left = coins; left > 0; r++) { rows.unshift(Math.min(r, left)); left -= r } // a pyramid of gold, wider at the bottom
      const hoard = `<div class="pile" title="The castle’s task bar: ${g.barPct}%">${rows.reverse().map(k => `<div>${'<i></i>'.repeat(k)}</div>`).join('')}<b>${g.barPct}<small>%</small></b></div>`
      const focus = sel !== null ? (() => {
        const p = g.players[sel], i = m.findIndex(x => x.who === sel), al = g.alibi[sel] ?? [], lie = lies.get(sel)
        return `<div class="focus">${face(p, 'big', true)}<h3>${esc(p.name)}</h3>
          ${i >= 0 ? `<p class="q">“${line(m[i], i)}”</p>` : '<p class="muted">Says nothing today.</p>'}
          <p class="al"><em>Says they were at</em>${al.length ? al.map(x => `<span title="The day has ${BELLS} bells; this is where they claim they were at bell ${x.bell + 1}">${ico('bell', 16)}<i>${x.bell + 1}</i>${room(x.room)}</span>`).join('') : '<span>no alibi</span>'}</p>
          ${lie ? `<p class="red"><b>✦ ${esc(g.lieProof(sel) ?? `${p.name} was not in ${ROOM[lie].label} when they say.`)}</b></p>` : ''}
          ${g.disputes().filter(d => d.who.includes(sel)).map(d => `<p class="gold">⚖ ${esc(ROOM[d.room].label)}, bell ${d.bell + 1}: your ledger counts ${d.count || 'no'} signature${d.count === 1 ? '' : 's'}, but ${d.who.map(nm).map(esc).join(' and ')} claim${d.who.length === 1 ? 's' : ''} it. Someone is bluffing.</p>`).join('')}</div>`
      })() : hoard
      const bubble = (p: Player, text: string, extra = '') => `<div class="msg ${p.isYou ? 'me' : ''}">${face(p, '', true)}<div class="bub"><b style="color:${p.color}">${p.isYou ? 'You' : esc(p.name)}</b>${extra}<p>${text}</p></div></div>`
      const feed = `<div class="sys">${g.recap().map(l => `<p>${esc(l)}</p>`).join('')}</div>
        ${m.map((x, i) => bubble(g.players[x.who], line(x, i), `${x.strong ? `<span class="tag eye">${ico('eye', 16)} SAW</span>` : ''}<span class="tag">→ ${esc(nm(x.target))}</span>`)).join('')}
        ${s.said.map((x, j) => x.h && x.who !== g.seat ? bubble(g.players[x.who], esc(x.text)) : x.who === g.seat ? bubble(y, esc(x.text.replace(/^You ask ([^:]+): “(.*)”$/, '@$1 $2').replace(/^You: “?(.*?)”?$/, '$1'))) : bubble(g.players[x.who], esc(voiced(x.who, x.text, heard.slice(0, m.length + j), '', x.q ? `The human player just asked you: ${x.q}` : x.c ? `The human player just said to the table: ${x.c}` : 'You are reacting to what just happened.')))).join('')}
        ${minding ? '<div class="typing"><i></i><i></i><i></i></div>' : ''}`
      const clue = sel !== null && g.findings.some(f => f.names?.includes(sel))
      const mv = (act: string, id: number, icon: Parameters<typeof ico>[0], name: string, tip: string, on = true) =>
        `<button class="move" data-act="${act}" data-id="${id}" ${on ? '' : 'disabled'} title="${esc(tip)}">${ico(icon, 16)} <b>${name}</b></button>` // a quick move: one click, its effect in the tooltip (the open chat carries the talk)
      const needAlibi = y.alive && !g.alibi[g.seat], talking = Date.now() < talkUntil
      const stage = needAlibi ? 0 : talking ? 1 : turn ? 2 : 3
      if (needAlibi) {
        const pick = myAlibi(s), opts = g.alibiRooms(), real = g.log.mine[g.seat] ?? []
        return `<header class="thead">${label(`ROUND TABLE · DAY ${g.day}`)}
          <div class="beats">${['Alibi', 'Talk', 'Your move', 'Slates'].map((t, i) => `<span class="${i === stage ? 'on' : i < stage ? 'done' : ''}"><i>${i + 1}</i>${t}</span>`).join('')}</div></header>
          <div class="alstage"><div class="alcard">
            <div class="alring">${seated.filter(p => !p.isYou).map((p, i) => `<span style="--i:${i}" title="${esc(p.name)} has given an alibi">${face(p, '', true)}<em>✓</em></span>`).join('')}</div>
            <h2>${ico('bell', 24)} Where were you today?</h2>
            <p class="muted">Before anyone speaks, every guest says where they stood at each of the ${BELLS} bells. Lie if you must: anyone who was there, or read that room’s ledger, can catch it. <b class="gold">✓</b> = where you really were.</p>
            <div class="albells">${pick.map((v, b) => `<label class="albell" style="--i:${b}"><span class="bnum">${ico('bell', 24)}<i>BELL ${b + 1}</i></span>
              <select data-bell="${b}"><option value="">say nothing</option><option value="hall" ${v === 'hall' ? 'selected' : ''}>Halls, stairs, landings or corridors (no ledger)${(stoodAt(b) ?? ((real[b] ?? []).every(r => r === 'wing') && b <= g.bell ? 'hall' : '')) === 'hall' ? ' ✓' : ''}</option>${opts.map(r => `<option value="${r}" ${r === v ? 'selected' : ''}>${room(r)}${(stoodAt(b) ?? (real[b]?.includes(r) ? r : '')) === r ? ' ✓' : ''}</option>`).join('')}</select></label>`).join('')}</div>
            <button class="btn big" data-act="alibi">${ico('bell', 16)} GIVE ALIBI · OPEN THE TALK</button>
            <p class="muted small">The talk opens only once you give your alibi.${mp ? ' Away too long and you sit down having said nothing, so the table isn’t held up.' : ''}</p>
            ${mp ? '<button class="btn ghost small" data-act="alibiNone" data-auto="120">SAY NOTHING</button>' : ''}
          </div></div>`
      }
      return `<header class="thead">${label(`ROUND TABLE · DAY ${g.day}`)}
        <div class="beats">${['Alibi', 'Talk', 'Your move', 'Slates'].map((t, i) => `<span class="${i === stage ? 'on' : i < stage ? 'done' : ''}"><i>${i + 1}</i>${t}</span>`).join('')}</div></header>
        <div class="tstage"><section class="tleft"><div class="rtable"><div class="rtop"><canvas class="rboard" data-n="${g.seats}"></canvas><div class="rcenter">${focus}</div></div>${seated.map(seat).join('')}</div>
        ${y.alive ? (() => { const said = g.alibi[g.seat] ?? [], real = g.log.mine[g.seat] ?? []
          return `<div class="myal done"><b>${ico('bell', 16)} YOUR ALIBI</b>${said.length || myAlibi(s).some(v => v === 'hall') ? myAlibi(s).map((v, b) => !v ? '' : v === 'hall' ? `<span>${ico('bell', 16)}<i>${b + 1}</i>Halls or corridors</span>` : `<span class="${real[b]?.includes(v as Room) ? '' : 'fib'}">${ico('bell', 16)}<i>${b + 1}</i>${room(v as Room)}</span>`).join('') : '<span>you kept quiet</span>'}</div>` })() : ''}
        ${turn ? `<div class="movebar">${sel === null ? '<p class="muted">Click a guest at the table. Their alibi shows which bell they were where: check it against the ledgers you read today.</p>' : `
          ${g.asked < 2 ? `<div class="tabs wrap"><span class="muted">${ico('eye', 16)} Ask ${esc(g.players[sel].name)} (free, ${2 - g.asked} left):</span>${QUESTIONS.map(([, t], i) => i === 2 && g.day === 1 ? '' : `<button class="tab" data-act="ask" data-id="${i}">${t}</button>`).join('')}</div>` : ''}
          <div class="moves"><span class="muted">Your one move on ${esc(g.players[sel].name)} (hover for what it does):</span>
            ${mv('lie', 0, 'seal', 'CATCH THE LIE', lies.has(sel) ? 'You saw it yourself. Say it to their face.' : 'Needs something you saw yourself today that breaks their alibi.', lies.has(sel))}
            ${mv('mode', 2, 'scroll', 'SHOW A CLUE', clue ? 'Read a notebook clue naming them.' : 'No clue in your notebook names them.', clue)}
            ${mv('mode', 0, 'speak', 'ACCUSE', 'Everyone suspects them more. They turn on you.')}
            ${mv('mode', 1, 'shield', 'DEFEND', 'Lowers suspicion. You may look like their partner.')}
          </div>`}
          <button class="btn ghost small" data-act="silent" ${Date.now() >= talkUntil ? 'data-auto="15"' : ''}>${ico('ghost', 16)} STAY QUIET</button>${pttHTML()}</div>`
        : `<div class="waiting">${ico(y.alive ? 'slate' : 'ghost', 32)}<p>${y.alive ? 'Your move is made. When you’re ready, chalk your slate.' : 'You are a ghost. You watch the living argue, and the slates turn without you.'}</p></div>`}
        </section>
        <aside class="chat tchat"><div class="chathead">${ico('speak', 16)} TABLE TALK<span>${m.length + s.said.length} lines</span>${micHTML()}</div><div class="feed" id="feed">${feed}</div>${y.alive ? (() => {
            const left = Math.max(0, Math.ceil((talkUntil - Date.now()) / 1000)), n = CHAT_MAX - (g.me.chats ?? 0), open = left > 0 && n > 0
            return `<div class="say"><span id="talkT">${open ? `DISCUSSION · ${n} left` : 'DISCUSSION CLOSED'}</span>
              <div class="sayrow"><input id="say" maxlength="140" autocomplete="off" placeholder="${open ? 'Say anything: name a guest, accuse, defend, ask…' : 'The table has moved on to the slates.'}" ${open ? '' : 'disabled'}><button class="btn small" data-act="say" ${open ? '' : 'disabled'}>SAY</button></div></div>`
          })() : ''}</aside></div>
        ${s.peek ? `<div class="twist">${ico('seal', 16)} You break the Vote Seal: ${esc(nm(s.peek.who))} will chalk ${s.peek.target === null ? 'nothing (a blank slate)' : esc(nm(s.peek.target))}.</div>` : ''}
        ${g.items.seal && !s.peek && s.seal ? `<div class="row tfoot"><b>WHOSE SLATE?</b>${g.bots.map(b => `<button class="btn small ghost" data-act="peek" data-id="${b.id}">${esc(nm(b.id))}</button>`).join('')}</div>` : ''}
        <div class="row tfoot">${g.items.seal && !s.peek ? `<button class="btn ghost" data-act="peek" data-id="-1">${ico('seal', 16)} ${s.seal ? 'PUT THE SEAL AWAY' : 'USE VOTE SEAL'}</button>` : ''}${g.items.splitter && !y.traitor ? `<button class="btn ghost" data-act="split">${ico('hammer', 16)} WAX SPLITTER: CRACK A CANDLE</button>` : ''}
          <button class="btn big" data-act="toSlate" ${turn ? 'title="Chalk now: you stay quiet this round"' : ''} ${!turn && (Date.now() >= talkUntil || !y.alive) ? 'data-auto="12"' : ''}>${ico('slate', 16)} ${y.alive ? 'CHALK YOUR SLATE' : 'WATCH THE SLATES TURN'}</button></div>`
    }
    case 'slate':
      return `<header class="thead">${label('THE SLATES')}<h2>Chalk a name</h2><p class="muted">Pick one guest, or leave it blank. Nobody sees your choice: the contract counts every slate sealed. If more slates are blank than any name, nobody leaves tonight. The bar is today’s public heat: accusations, and claims of theirs that can’t be true.</p></header>
        <div class="vote suspects">${g.bots.filter(p => p.alive).map((p, i) => `<div class="vcard" style="--i:${i};--c:${p.color}">${face(p, 'slface')}<span class="vname">${esc(p.name)}</span><em>${MARK[marks.get(p.id) ?? 0]}</em>${heat(p.id)}
          <button class="btn small chalk" data-act="vote" data-id="${p.id}">✎ CHALK</button>
          ${y.traitor ? `<button class="btn ghost small" data-act="forge" data-id="${p.id}" ${y.coins < FORGE_COST ? 'disabled' : ''}>${ico('letter', 16)} FORGE ${FORGE_COST}</button>` : ''}
          ${g.items.relicLantern ? `<button class="btn ghost small" data-act="relicLantern" data-id="${p.id}" title="Your Lantern relic: the contract shows their role to you alone">${ico('lantern', 16)} RAISE LANTERN</button>` : ''}
        </div>`).join('')}</div>
        <div class="row">${talkSheet ? `<button class="btn ghost" data-act="backTalk">${ico('speak', 16)} BACK TO THE TALK</button>` : ''}<button class="btn ghost" data-act="blank" data-auto="45">${ico('slate', 16)} LEAVE IT BLANK</button></div>`
    case 'reveal': return revealHTML(sheet.out)
    case 'haunt':
      return `${label('ROUND TABLE · AS A GHOST')}<h2 class="blue">Leave a cold spot</h2><p class="muted">The living will shiver near this guest and suspect them more.</p>
        <div class="vote">${g.bots.map(p => `<button class="vcard" data-act="haunt" data-id="${p.id}">${token(p, 'lg')}<span>${esc(p.name)}</span></button>`).join('')}</div>`
    case 'nightChoice':
      return `${label(`NIGHT · DAY ${g.day}`)}<h2>Where do you spend the night?</h2>
        <div class="choices">
          <button class="choice" data-act="followPick">${ico('eye', 32)}<b>FOLLOW</b><span>Trail one guest and learn where they go tonight.</span><small>Risk: one of the Hollow may notice you.</small></button>
          <button class="choice" data-act="walk">${ico('lantern', 32)}<b>WALK THE HALLS</b><span>55 s in the dark. Reach the Turret door to count the altar candles; catch the Hollow on the stairs.</span><small>Risk: if seen, the Hollow mark you.</small></button>
          <button class="choice" data-act="sleep" data-auto="25">${ico('bed', 32)}<b>SLEEP</b><span>Your shield works. You hear footsteps pass your door.</span><small>Safe. Small clue.</small></button>
        </div>`
    case 'vigil':
      return `${label('KEEP VIGIL')}<h2>Guard whom?</h2><div class="vote">${g.bots.filter(p => p.alive).map(p => `<button class="vcard" data-act="vigil" data-id="${p.id}">${token(p, 'lg')}<span>${esc(p.name)}</span></button>`).join('')}</div><button class="btn ghost small" data-act="nightBack" data-auto="25">BACK</button>`
    case 'follow':
      return `${label('FOLLOW')}<h2>Trail whom?</h2><div class="vote">${g.bots.filter(p => p.alive).map(p => `<button class="vcard" data-act="follow" data-id="${p.id}">${token(p, 'lg')}<span>${esc(p.name)}</span></button>`).join('')}</div><button class="btn ghost small" data-act="nightBack" data-auto="25">BACK</button>`
    case 'redLetter':
      if (!sheet.open) return `${label(sheet.night ? 'MIDNIGHT · THE RED LETTER' : 'DAWN')}<h2 class="red">${sheet.night && letterHand ? 'A red letter, pressed into your hand' : 'A red letter under your door'}</h2><p class="muted">Black wax, no name on it. ${sheet.night ? (letterHand ? 'A hooded figure found you in the dark' : 'It slid under your door while the castle slept') : 'It came in the night'}: only your key can open it.</p>
        <button class="twaxbtn redwax" data-act="redOpen" data-auto="10"><span class="wseal">${ico('seal', 32)}</span>BREAK THE SEAL</button>`
      return `${label('THE RED LETTER')}<div class="reward trap"><div class="burst">${ico('dagger', 64)}</div><h2 class="red">Join us</h2>
        <p><i>“One of ours was drowned. Take their place at our altar. Answer with ${sheet.night ? 'tomorrow’s' : 'today’s'} slate: nobody will see which way you chose.”</i></p>
        <p class="muted">Join: when today’s slates close you turn Hollow, learn your new partners, and win with them. Burn it: nothing happens, and nobody ever learns the letter came. Your answer travels encrypted inside today’s sealed move, so it looks like everyone else’s.</p>
        <div class="row"><button class="btn ghost" data-act="redBurn" data-auto="25">BURN IT</button><button class="btn red" data-act="redJoin">${ico('seal', 16)} JOIN THEM</button></div></div>`
    case 'recruitLetter':
      return `${label('MIDNIGHT · THE RED LETTER')}<div class="reward trap"><div class="burst">${ico('letter', 64)}</div><h2 class="red">${letterHand ? 'A red letter, pressed into your hand' : 'A red letter under your door'}</h2>
        <p>Black wax, no name: <i>“One of us was drowned today. Take their place. Join us, or drown with them.”</i></p>
        <p class="muted">Join: you become Hollow and learn who they are. Refuse: they come for you tonight. A shield can still save you.</p>
        <div class="row"><button class="btn ghost" data-act="refuse" data-auto="25">BURN IT</button><button class="btn red" data-act="join">${ico('seal', 16)} JOIN THEM</button></div></div>`
    case 'seance':
      return `${label('THE SÉANCE · EARNED')}<h2>The spirits answer you</h2><p class="muted">A perfect séance: once this game, name 1 to 3 guests, living or gone, and the spirits answer one thing: is any of them Hollow? The question goes to the contract encrypted, so nobody sees whom you asked, and the answer is written for your key alone. It lands in your notes; play on meanwhile.</p>
        <div class="vote">${g.players.filter(p => !p.isYou).map(p => `<button class="vcard ${seancePicks.has(p.id) ? 'on' : ''}" data-act="seancePick" data-id="${p.id}">${token(p, 'lg')}<span>${esc(p.name)}${p.alive ? '' : ' · gone'}${seancePicks.has(p.id) ? ' ✓' : ''}</span></button>`).join('')}</div>
        <div class="row"><button class="btn" data-act="seanceAsk" ${seancePicks.size ? '' : 'disabled'}>ASK ABOUT ${seancePicks.size || ''} GUEST${seancePicks.size === 1 ? '' : 'S'}</button><button class="btn ghost" data-act="seanceBack">KEEP IT FOR LATER</button></div>`
    case 'seanceSent':
      return `${label('THE SÉANCE')}<h2 class="${sheet.any ? 'red' : ''}">${sheet.any === undefined ? 'The spirits are listening' : sheet.any ? 'The candle gutters' : 'The candle burns steady'}</h2>
        <p>${sheet.any === undefined ? `Your question about ${sheet.n} guest${sheet.n === 1 ? '' : 's'} went to the contract, encrypted. The answer takes a minute or two on Sepolia. <b>It will appear in your notes (N)</b>, and pop up here if you're free. Play on.` : sheet.any ? 'At least one of the guests you named is <b>HOLLOW</b>. Only your key could read this. It is in your notes (N).' : 'None of the guests you named is Hollow. Only your key could read this. It is in your notes (N).'}</p>
        <button class="btn" data-act="seanceOk" data-auto="12">${sheet.any === undefined ? 'BACK TO THE CASTLE' : 'GOT IT'}</button>`
    case 'hollowPick': {
      const card = sheet.card
      return `${label(card.toUpperCase())}<h2>${{ recruit: 'Whom do you invite?', silence: 'Whom do you silence?', forge: 'Whose drawer gets the forged letter?', listen: 'Whose door do you listen at?', plant: 'Whose signature do you forge into a ledger?' }[card]}</h2>
        <div class="vote">${g.alive.filter(p => !p.isYou).map(p => `<button class="vcard" data-act="${card === 'forge' ? 'nforge' : card}" data-id="${p.id}">${token(p, 'lg')}<span>${esc(p.name)}</span></button>`).join('')}</div>
        <button class="btn ghost" data-act="back">BACK</button>`
    }
    case 'dark': {
      const l = g.log, dead = l.murdered !== null ? g.players[l.murdered] : null
      const byDay = dead && (dead.out?.how === 'stabbed' || dead.out?.how === 'poisoned') // the day's strike: tonight only makes it official
      const title = byDay ? 'The house mourns' : dead ? (dead.isYou ? 'The blade finds you' : 'A scream in the dark') : l.blocked ? 'Steel on steel' : 'A long, quiet night'
      const body = byDay
        ? `No ritual tonight: the Turret stays dark. ${dead.isYou ? 'Your' : `${esc(dead.name)}’s`} death by day is entered in the castle’s record, a ${dead.out!.how === 'stabbed' ? 'blade' : 'poisoned cup'} the Hollow paid for with one of their two daylight kills. Their portrait in the Gallery is draped in black.`
        : dead
        ? `${y.traitor && !dead.isYou ? 'The chalked name burns away on the altar. ' : ''}Up in the Turret the ritual candles gutter out, one by one. Then a scream tears through the Guest Wing, and stops. ${dead.isYou ? 'The cold comes up from the floor. You will walk these halls as a ghost.' : `By dawn a portrait in the Gallery has cracked straight through: ${esc(dead.name)}’s.`}`
        : l.blocked ? 'A door bangs in the Guest Wing. Steel rings on steel, boots run, and then nothing. Somebody was ready for the blade tonight.'
        : y.traitor ? 'You slip back into your chamber before the castle stirs. The altar candles burn on without blood. Nobody screams.'
        : g.nightChoice.kind === 'sleep' ? (g.nightNote.some(l => l.startsWith('You heard footsteps')) ? 'You lie awake listening. Footsteps pass your door in the dark, pause, and move on. Nobody screams.' : 'You lie awake listening. Not a sound all night. Nobody screams.')
        : 'The castle creaks and settles. The candles on the stair burn down. Nobody screams.'
      const why = !byDay && !dead && !l.blocked && !y.traitor && l.quiet ? `<p class="muted">${ico('candle', 16)} Up in the Turret the ritual failed: too few red candles reached the altar today, or the Hollow held back. Every candle you snuff by day makes a quiet night likelier.</p>` : ''
      return `${label(`NIGHT · DAY ${g.day}`)}<div data-proof="n${g.day}"><h2 class="${dead ? 'red' : ''}">${title}</h2><p>${body}</p>${why}<p class="pstamp"></p></div><button class="btn" data-act="dawn" data-auto="10">DAWN</button>`
    }
    case 'walkDone':
      return `${label('DAWN')}<h2>Back to bed</h2>${sheet.saw.length ? `<p>You put a name to a cloaked figure out of bed: ${sheet.saw.map(i => token(g.players[i], 'xs') + ' <b>' + esc(g.players[i].name) + '</b>').join(' and ')}.</p>` : cloaks ? `<p>You saw ${cloaks === 1 ? 'a cloaked figure' : cloaks + ' cloaked figures'}, but never which door they used.</p>` : '<p>You saw nobody in the halls tonight.</p>'}${walkEar ? `<p class="gold">You reached the Turret door and listened.</p>` : '<p class="muted">You never made it to the Turret door.</p>'}<p class="muted">The rest of what you learned shows at breakfast.</p>
        ${sheet.seen ? '<p class="red">Someone saw you too. The Hollow will remember.</p>' : ''}<button class="btn" data-act="walkDone" data-auto="12">DOWN TO BREAKFAST</button>`
    case 'nightQuiet':
      return `${label('THE TURRET')}<h2 class="red">The ritual fails</h2>
        ${`<div class="candles">${Array.from({ length: Math.max(g.candleNeed, g.lit) }, (_, i) => i).map(i => `<span class="${i < g.lit ? 'lit' : ''}">${ico('candle', 32)}</span>`).join('')}</div><p>Only ${g.lit} of ${g.candleNeed} candles reached the altar. ${g.strike?.day === g.day ? 'But the day’s blade already did tonight’s work.' : 'Nobody dies tonight.'}</p>`}
        <div class="choices"><button class="choice" disabled>${ico('dagger', 32)}<b>KILL · LOCKED</b><span>The altar needs ${g.candleNeed} lit candles. Only ${g.lit} reached it.</span><small>By day, carry red ritual candles here before the Keepers snuff them. With ${g.candleNeed} lit, you chalk a name.</small></button></div>
        <h3>Before you go back to bed</h3><div class="choices">${HOLLOW_QUIET()}</div>
        <button class="btn ghost" data-act="quiet" data-auto="20">JUST SLEEP</button>`
    case 'altar': {
      const chalk = g.altarVotes(), who = (id: number) => g.known.has(id) ? esc(g.players[id].name) : `the hooded ${esc(g.sigil.get(id) ?? '')}`
      return `${label('THE TURRET ALTAR')}<h2 class="red">Chalk who never comes down</h2><div class="candles">${Array.from({ length: g.candleNeed }, () => `<span class="lit">${ico('candle', 32)}</span>`).join('')}</div>
        ${chalk.length ? `<div class="chalk">${chalk.map(c => `<p>${ico('dagger', 16)} ${who(c.id)} chalked <b>${esc(g.name(c.target))}</b></p>`).join('')}</div>` : '<p class="muted">You are alone at the altar tonight.</p>'}
        ${hollowTable(who)}
        <p class="muted">The most chalked name dies. A split saves everyone. Chalk a fellow Hollow and the chalk smokes red: you learn who they are, and your mark is wasted.</p>
        <div class="vote">${g.alive.filter(p => !p.isYou).map(p => `<button class="vcard ${chalk.some(c => c.target === p.id) ? 'on' : ''}" data-act="kill" data-id="${p.id}">${token(p, 'lg')}<span>${esc(p.name)}${g.known.has(p.id) ? ' · <b class="red">HOLLOW</b>' : ''}</span></button>`).join('')}</div>
        <p class="muted">A shield may still turn the blade.</p>
        <h3>Or put the chalk down</h3><p class="muted">The others still chalk without you.</p><div class="choices">
          ${g.canRecruit ? `<button class="choice" data-act="hollowPick" data-id="1">${ico('seal', 32)}<b>RECRUIT</b><span>${g.sealed ? 'Seal a red letter into tonight’s move. They answer in tomorrow’s slate: join, or burn it unseen.' : 'Slip a letter to a Keeper. Join, or be attacked.'}</span><small>Once per game, now that one of you was banished.</small></button>` : ''}
          <button class="choice" data-act="hollowPick" data-id="0">${ico('speak', 32)}<b>SILENCE</b><span>One guest loses their table move tomorrow.</span><small>Silence looks guilty, or wronged.</small></button>
          ${HOLLOW_QUIET()}</div>
        <button class="btn ghost" data-act="spare" data-auto="40">GO BACK TO BED</button>`
    }
    case 'ghost':
      return `${label(`DAY ${g.day} · GHOST`)}<div class="reward"><div class="burst">${ico('ghost', 64)}</div><h2 class="blue">You walk on as a ghost</h2>
        <p>You can’t vote, act or use rooms. You watch: every guest on your floor, every table, every slate as it turns.</p>
        ${y.traitor ? '' : '<p>If the Keepers win, you still get half a share of the Hoard (survivors get a full one).</p>'}<button class="btn" data-act="ghostGo" data-auto="15">DRIFT</button></div>`
  }

  switch (g.phase) {
    case 'lobby': {
      const keepers = g.seats - g.hollowCount
      // guests sit around an oval table, filled seat by seat
      const ring = Array.from({ length: g.seats }, (_, i) => {
        const a = i / g.seats * Math.PI * 2 - Math.PI / 2, p = g.players[i]
        return `<div class="rseat ${p ? 'in' : ''}" style="left:${50 + 43 * Math.cos(a)}%;top:${50 + 38 * Math.sin(a)}%;animation-delay:${i * 0.07}s">
          ${p ? token(p, 'lg') : '<span class="token lg empty">?</span>'}<small>${p ? (p.isYou ? 'YOU' : esc(p.name.toUpperCase())) : 'WAITING'}</small></div>`
      }).join('')
      return `<div class="lobby">
        <section class="lhero">
          <div class="crest">${ico('candle', 32)}</div>
          <h1 class="title">HOLLOWMERE</h1>
          <p class="tagline">Some of tonight’s guests are Hollow.<br>Find them before the candles burn out.</p>
          <div class="ring"><div class="tabletop"><b>${g.seats}</b><span>GUESTS</span><em><i class="gold">${keepers} Keepers</i> · <i class="red">${g.hollowCount} Hollow</i></em></div>${ring}</div>
        </section>
        <section class="lsetup">
          <div class="step"><span class="stepn">1</span><h3>Guests at the table</h3></div>
          <div class="seg nums">${[7, 8, 9, 10, 11, 12].map(n => `<button class="${n === g.seats ? 'on' : ''}" data-act="seats" data-id="${n}" ${mp ? 'disabled' : ''}>${n}</button>`).join('')}</div>
          <p class="muted small">7–9 guests: 2 Hollow. 10–12: 3 Hollow. In a sealed game the contract shows each Hollow their partners.</p>
          <p class="rule">Every guest gets a task list each day. Keepers’ finished tasks fill the castle’s shared bar, which moves at every bell. Fill it and the Keepers win; banish every Hollow and they win sooner. The Hollow only fake their tasks.</p>
          <div class="step"><span class="stepn">2</span><h3>No wallet needed</h3></div>
          <p class="muted small">A fresh wallet is made in this tab and funded for you. Its key never leaves your browser.</p>
          <div class="step"><span class="stepn">${ico('seal', 16)}</span><h3>Sealed on chain</h3></div>
          <p class="muted small">The Hollowmere contract deals every role with encrypted randomness (Zama FHE): nobody picks, not even you. Your role, slate and night move leave this tab encrypted, and each bot plays from its own wallet. Verdicts show at once; the contract proves each one on Sepolia behind you.</p>
          ${guest() ? '<button class="btn big enter" disabled>WAITING FOR THE HOST</button>'
          : `<button class="btn big enter" data-act="enter" ${g.players.length < g.seats ? 'disabled' : ''}>${g.players.length < g.seats ? `WAITING ${g.players.length}/${g.seats}` : `${ico('key', 16)} ENTER THE CASTLE`}</button>`}
          <p class="muted small center">${mp ? 'Roles are dealt at random with friends. Each of you sees only your own letter.' : 'Empty seats are filled by bot guests, so you can always start alone.'}</p>
        </section></div>`
    }
    case 'letter':
      if (!letterOpen) return `${label('MIDNIGHT')}<h2>A sealed letter</h2>
        <button class="envelope" data-act="seal" data-auto="10" aria-label="Break the seal">${ico('seal', 48)}</button>
        <p class="muted">Every guest got one. The chain cannot tell which letters are blank.</p>`
      return y.traitor
        ? `${label('YOUR LETTER')}<div class="reward trap"><div class="burst">${ico('dagger', 64)}</div><h2 class="red">Your page bleeds red</h2><p>You are <b class="red">HOLLOW</b>. The castle belongs to you already. Make the Keepers doubt each other.</p><p>${g.knownPartners().length ? `There are <b class="red">${g.hollowCount}</b> of you. Your letter names the others: ${partnerLine()}. Tonight the Hollow meet at the Turret altar.` : g.partners().length ? `There are <b class="red">${g.hollowCount}</b> of you, and the letter names nobody. You are the <b class="red">${esc(g.sigil.get(g.seat) ?? '')}</b>. Tonight the Hollow meet, hooded, at the Turret altar.` : 'You walk alone.'}</p>
           <ol class="hjob"><li><b>Take red candles</b> you find around the castle (Keepers snuff them).</li><li><b>Light them on the Turret altar the same day</b>: in by the red-glowing bookcase in the Library. A pocketed candle burns out at dusk. While you carry one, the compass and <b>G</b> lead to the altar.</li><li><b>${CANDLES} red candles</b> appear around the castle each day. <b>${g.candleNeed} lit</b> on the altar = a kill tonight, from the very first night. Never chalk your partner; blend in at the table.</li></ol>
           <p class="muted">Also: fake or botch room tasks, forge letters.</p>
           ${guest() ? '<button class="btn" disabled>THE HOST BEGINS DAY 1</button>' : '<button class="btn" data-act="day1" data-auto="20">BEGIN DAY 1</button>'}</div>`
        : `${label('YOUR LETTER')}<div class="reward"><div class="burst">${ico('letter', 64)}</div><h2>The page is blank</h2><p>You are a <b class="gold">KEEPER</b>. The castle still has a chance. Find the Hollow.</p>
           <p>${g.hollowCount === 1 ? 'One of the Hollow walks' : `${['', 'One', 'Two', 'Three', 'Four'][g.hollowCount]} Hollow walk`} among the guests. They need ${g.candleNeed} red ritual candle${g.candleNeed === 1 ? '' : 's'} to kill each night (${CANDLES} appear around the castle each day, from day 1): take every one you find. Do your tasks to fill the castle’s bar, accuse with evidence, and banish them.</p>
           ${guest() ? '<button class="btn" disabled>THE HOST BEGINS DAY 1</button>' : '<button class="btn" data-act="day1" data-auto="20">BEGIN DAY 1</button>'}</div>`
    case 'breakfast': {
      const log = g.log, came = g.alive
      const dead = log.murdered !== null ? g.players[log.murdered] : null
      return `${label(`BREAKFAST · DAY ${g.day + 1}`)}<h2>The guests come down one by one…</h2>
        <div class="arrivals">${came.map((p, i) => `<span style="animation-delay:${i * 0.3}s">${token(p)}</span>`).join('')}</div>
        <div class="verdict" style="animation-delay:${came.length * 0.3 + 0.3}s">
          ${dead ? `<div class="snuff">${token(dead, 'lg dead')}</div><h3 class="red">${dead.isYou ? `You never came down. You were ${dead.out!.how}.` : `${esc(dead.name)} never came down${dead.out!.how === 'poisoned' ? ': poisoned at the table' : ''}.`}</h3>`
            : log.quiet ? `<h3>Everyone came down. The ritual must have failed.</h3>`
            : '<h3 class="gold">Everyone came down. A blade was turned in the night.</h3>'}
          ${g.nightNote.length ? `<div class="recap"><b>Only you know:</b><ul>${g.nightNote.map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>` : ''}
          ${guest() ? '<button class="btn" disabled>THE HOST BEGINS THE DAY</button>' : `<button class="btn" data-act="explore" data-auto="15">${y.alive ? 'BEGIN THE DAY' : 'DRIFT ON'}</button>`}
        </div>`
    }
    case 'end': {
      const won = (g.winner === 'hollow') === y.traitor
      if (chronicle) return `${label('THE CHRONICLE')}<h2>Every sealed thing, decrypted</h2><p class="muted">Where every guest went and whom they chalked, day by day. Red tiles were Hollow.</p>
        <div class="chron">${g.logs.map(l => `<section class="cday"><header><b>DAY ${l.day}</b>${l.mission?.saboteurs ? `<small>${esc(l.mission.name)}: ${l.mission.saboteurs} saboteur${l.mission.saboteurs === 1 ? '' : 's'}</small>` : ''}${proofs.get(`d${l.day}`) === 'sealing' ? '<small class="gold">sealing: the proof is on its way</small>' : ''}${txLink(`d${l.day}`)}</header>
          <div class="cgrid">${g.players.filter(p => l.visits[p.id].length || (g.humans.includes(p.id) && l.mine[p.id]?.some(b => b.length)) || l.votes[p.id] !== null || l.banished === p.id || l.murdered === p.id).map(p => {
            const v = l.votes[p.id], bells = l.slots[p.id] ?? [], lies = g.claims.filter(c => c.day === l.day && c.who === p.id && c.about === p.id && !c.truth && c.bell !== undefined)
            const fate = l.banished === p.id ? '<i class="cstamp">BANISHED</i>' : l.murdered === p.id ? `<i class="cstamp">${esc((p.out?.how ?? 'killed').toUpperCase())}</i>` : ''
            return `<div class="cg ${p.traitor ? 'hol' : ''}" style="--c:${p.color}">${fate}<span class="cface">${face(p, '', true)}</span><b>${esc(p.isYou ? 'You' : p.name)}</b>
              <span class="crooms">${bells.some(Boolean) ? bells.map((r, b) => `<em title="where they stood at bell ${b + 1}">Bell ${b + 1}: ${esc(r ? ROOM_NAME[r] : 'Great Hall')}</em>`).join('') : '<em>Stayed in the Great Hall</em>'}${lies.map(c => `<em class="red" title="a claim that was false">✗ Lied: claimed ${esc(ROOM_NAME[c.room])} at bell ${c.bell! + 1}</em>`).join('')}</span>
              <span class="cvote">${v !== null ? `✎ Voted ${esc(g.players[v].isYou ? 'you' : g.players[v].name)}` : l.day < g.day || g.phase === 'end' ? 'Voted blank' : '…'}</span></div>`
          }).join('')}</div>${nightRow(l.day)}</section>`).join('')}</div>
        ${sealedT && explorer() && chainMeta?.hollowmere ? `<p class="muted small">Game #${sealedT.id} on the <a class="gold" href="${explorer()}/address/${chainMeta.hollowmere}" target="_blank" rel="noopener">Hollowmere contract ↗</a> (source verified). Every proof link is the transaction that handed Zama’s KMS proof to it. <a class="gold" href="/?verify=${sealedT.id}" target="_blank" rel="noopener">Verify this game ↗</a> (anyone, no wallet).</p>` : ''}
        <div class="row endrow"><button class="btn ghost" data-act="chronicle">◂ THE ENDING</button><button class="btn ghost" data-act="toLobby">TO THE LOBBY</button><button class="btn" data-act="again">PLAY AGAIN</button></div>`
      return `${label(`THE END · DAY ${g.day}`)}<div class="reward ${g.winner === 'hollow' ? 'trap' : 'coins'}"><div class="burst">${ico(g.winner === 'hollow' ? 'dagger' : 'chest', 64)}</div>
        <h2 class="${g.winner === 'hollow' ? 'red' : 'gold'}">${g.winner === 'keepers' ? 'Keepers win' : 'The Hollow claim the castle'}</h2>
        <p>You were ${roleOf(y)}. ${won ? `You won. Your share of the Hoard: <b class="gold">${g.share()}</b> gold.` : 'You lost.'}</p></div>
        <div data-proof="roles"><p class="pstamp"></p><div class="reveal-all">${g.players.map((p, i) => `<div style="animation-delay:${i * 0.15}s">${token(p, p.traitor ? 'traitor' : '')}<small>${esc(p.isYou ? 'YOU' : p.name.toUpperCase())}</small>${roleOf(p)}</div>`).join('')}</div></div>
        <div class="row endrow"><button class="btn ghost" data-act="toLobby">TO THE LOBBY</button><button class="btn ghost" data-act="again">PLAY AGAIN</button><button class="btn" data-act="chronicle">OPEN THE CHRONICLE</button></div>`
    }
  }
  return ''
}

/** A sealed night in the Chronicle: who the Hollow chalked, who sat up with whom, as sent (encrypted) to the contract. */
function nightRow(day: number) {
  const m = nightsSent.get(day); if (!m) return ''
  const nm = (i: number) => esc(g.players[i].isYou ? 'you' : g.players[i].name), lines: string[] = []
  for (const [k, v] of Object.entries(m)) {
    if (v.blade !== null && v.blade !== undefined) lines.push(`<b class="red">${nm(+k)}</b> marked ${nm(v.blade)} for death`)
  }
  const lt = g.logs.find(l => l.day === day + 1)?.letter // answered when the next day's slates closed
  if (lt) lines.push(`a red letter reached <b>${nm(lt.to)}</b>, who ${lt.join ? '<b class="red">joined the Hollow</b>' : 'tore it up'}`)
  return `<footer class="cnight">${ico('moon', 16)} <b>NIGHT ${day}</b><span>${lines.join(' · ') || 'a quiet night: nobody was marked'}</span>${proofs.get(`n${day}`) === 'sealing' ? '<small class="gold"> sealing…</small>' : ''}${txLink(`n${day}`)}</footer>`
}
let revealFx = -1 // the day whose verdict already shook the castle (render runs often)
function revealHTML(out: Player | null) {
  const log = g.log
  // a sealed game's last banishment ends it, but the role still waits for the contract's KMS proof of the slates
  const waitProof = !!sealedT && g.phase === 'end' && proofs.get(`d${log.day}`) !== 'ok', hid = sealedRoles() || waitProof
  const voters = g.players.filter(p => p.alive || p.id === log.banished)
  const tally = new Map<string, number>()
  for (const p of voters) { const v = log.votes[p.id]; const k = v === null ? 'blank' : String(v); tally.set(k, (tally.get(k) ?? 0) + 1) }
  const max = Math.max(1, ...tally.values())
  const rows = [...tally].sort((a, b) => b[1] - a[1])
  const n = voters.length
  // slates shown sorted by the name chalked, never in seat order: position must not say who voted what
  const shown = [...voters].sort((a, b) => (log.votes[a.id] ?? -1) - (log.votes[b.id] ?? -1))
  if (out && revealFx !== g.day) revealFx = g.day, setTimeout(() => { if (sheet?.k === 'reveal') { scene.shake(10); scene.flash(out.traitor && !hid ? '#a3192e' : '#c9a35a') } }, (n * 0.35 + 1.1) * 1000)
  return `${label('THE SLATES TURN')}<div class="slates">${shown.map((p, i) => {
      const v = log.votes[p.id]
      return `<div class="slate" style="animation-delay:${i * 0.35}s"><div class="front">${ico('slate', 24)}</div><div class="back">${v === null ? '—' : initials(g.players[v])}</div></div>`
    }).join('')}</div>
    <div data-proof="d${log.day}"><div class="bars late" style="animation-delay:${n * 0.35}s">${rows.map(([k, c], ri) => `<div class="barrow ${ri === 0 && c > 1 ? 'top' : ''}" style="--d:${n * 0.35 + ri * 0.15}s"><span>${k === 'blank' ? 'BLANK' : esc(nm(Number(k)).replace('The ', '').toUpperCase())}</span><i style="width:${c / max * 100}%"></i><b>${c}</b></div>`).join('')}</div>
    <div class="verdict" style="animation-delay:${n * 0.35 + 0.5}s">
      ${out ? `<div class="flip"><div class="flipin">${token(out, 'xl')}<span class="bstamp" style="animation-delay:${n * 0.35 + 1.1}s">BANISHED</span><span class="role ${hid && !out.isYou ? '' : out.traitor ? 'red' : 'gold'}">${hid && !out.isYou ? 'SEALED' : out.traitor ? 'HOLLOW' : 'KEEPER'}</span></div></div>
        <h2>${out.isYou ? 'You are banished' : `${esc(out.name)} is banished`}</h2><p class="reveal">${hid && !out.isYou ? (waitProof ? 'Their role opens when the contract proves the slates.' : 'The Vault keeps their role sealed until the Chronicle.') : `${out.isYou ? 'You were' : 'They were'} ${roleOf(out)}`}</p>`
        : `<h2>${log.verdict === 'tie' ? 'A tie' : 'No confidence'}</h2><p class="muted">${log.verdict === 'tie' ? 'The slates split evenly. Nobody leaves.' : 'Too many blank slates. Nobody leaves.'}</p>
`}
      <p class="muted">Who chalked whom stays sealed until the Chronicle.</p></div><p class="pstamp"></p>
      <button class="btn" data-act="afterBanish" data-auto="14">${g.phase === 'end' ? 'SEE THE ENDING' : 'NIGHT FALLS'}</button>
    </div>`
}

function twistText() {
  switch (g.log.twist) {
    case 'storm': return 'A storm. Torches burn low and lightning shows the halls.'
    case 'lockdown': return `Lockdown. The ${FLOOR_NAME[g.log.lockedFloor ?? 1]} is sealed all day.`
    case 'portrait': {
      const p = g.bots[Math.floor(g.rand() * g.bots.length)]
      const truth = g.rand() < 0.7 ? p.traitor : !p.traitor
      return `A portrait fell in the night: ${p.name}’s. The servants whisper it means ${truth ? 'Hollow' : 'nothing'} (true 7 times in 10).`
    }
    case 'double': return `A blood moon. The Hollow need only ${g.candleNeed} candle${g.candleNeed > 1 ? 's' : ''} tonight.`
  }
  return ''
}

if (import.meta.env.DEV) Object.assign(window, { game: () => g, scene, render, table: callTable, finishTask, endWalk, skip: (s: number) => { dayLeft -= s }, sheetTo: (s: Sheet) => { sheet = s; render() } }) // poke state from devtools while designing
startLobby()
render()
// a friend's tab reloaded mid-game: knock on the same room again (the host knows you by your wallet and gives your seat back)
setTimeout(() => { if (!mp && !isPage() && partyCode && sessionStorage.getItem('hm.room') === partyCode) { party = 'join'; playMode ??= 'quick'; joinCode(partyCode); sheet = { k: 'title', panel: 'room' }; render() } }, 300)

/** Push to talk: hold the button or V at the Round Table. Friends only; ghosts and nights stay silent. */
function pttHTML() { return mp && g.humans.length > 1 && g.you.alive ? `<button class="btn small ptt ${speaking.has(g.seat) ? 'on' : ''}" data-ptt="1">${ico('speak', 16)} ${talkReady() ? 'HOLD TO TALK · V' : 'MIC OFF'}</button>`
  : g.you.alive ? `<span class="pttoff" title="Host a table from your lobby and share the code: voice opens once a friend sits down">${ico('speak', 16)} VOICE CHAT OPENS WHEN FRIENDS JOIN YOUR TABLE</span>` : '' }
/** The chat's mic switch: on stays on (no holding), off mutes. Only with friends at the table: bots can't hear. */
let micLatch = false
/** A screen that waits on one click presses its default button (data-auto="secs") itself when its clock runs out,
 *  so nobody's idle tab holds the table up. The button fills like a fuse while it counts down. */
let autoKey = '', autoAt = 0
setInterval(() => {
  const b = document.querySelector<HTMLButtonElement>('#sheetIn [data-auto]:not([disabled])')
  if (!b || sealing) { autoKey = ''; return }
  const secs = Number(b.dataset.auto) || 15, key = `${sheet?.k}:${b.dataset.act}:${b.dataset.id ?? ''}:${g.day}:${g.phase}`
  if (key !== autoKey) { autoKey = key; autoAt = Date.now() + secs * 1000 }
  const left = autoAt - Date.now()
  b.style.setProperty('--fuse', String(Math.min(1, Math.max(0, 1 - left / (secs * 1000)))))
  b.dataset.left = `${Math.max(0, Math.ceil(left / 1000))}s`
  if (left <= 0) { autoKey = ''; b.click() }
}, 200)
function micHTML() {
  if (!mp || g.humans.length < 2 || !g.you.alive) return ''
  return `<button class="micsw ${micLatch ? 'on' : ''}" data-act="mic" title="${micLatch ? 'Your mic is live: everyone at the table hears you' : 'Turn your mic on for the whole table'}">${ico('speak', 16)} ${micLatch ? 'MIC ON' : 'MIC OFF'}</button>`
}
function ptt(on: boolean) {
  if (!mp || g.phase !== 'table' || !g.you.alive || !talkReady() || speaking.has(g.seat) === on) return
  talk(on); if (on) speaking.add(g.seat); else speaking.delete(g.seat)
  mp.net.send({ t: 'talk', s: g.seat, on }); render()
}
document.addEventListener('pointerdown', e => { if ((e.target as HTMLElement).closest?.('[data-ptt]')) ptt(true) })
document.addEventListener('pointerup', () => { if (!micLatch) ptt(false) })
const typing = (e: KeyboardEvent) => (e.target as HTMLElement).matches?.('input, textarea, select')
window.addEventListener('keydown', e => { if (e.key.toLowerCase() === 'v' && !e.repeat && !typing(e)) ptt(true) })
window.addEventListener('keyup', e => { if (e.key.toLowerCase() === 'v' && !micLatch) ptt(false) })
// dev only (never in the production build): lets a playtest script drive whole days
if (import.meta.env.DEV) Object.assign(window, { hm: { act, callTable, flood, g: () => g, proof: () => proof, sheet: () => sheet } })
// dev only (never in the built site): lets tools/capture drive the castle offline for the landing page's screenshots and video
if (import.meta.env.DEV) (window as unknown as { __hm: object }).__hm = {
  get g() { return g }, scene, act, render, callTable, playRoom, toggleMap, flood,
  offline(role?: 'keeper' | 'hollow', pick = 'Mira') { sealedOn = false; myPick = pick; myName = pick; applyPick(); party = 'solo'; sheet = null; run('start', role); watch(); render() },
  setDay(sec: number) { dayLeft = sec },
  get proofs() { return Object.fromEntries(proofs) }, get sealedId() { return sealedT?.id },
}
if (import.meta.env.DEV) Object.assign((window as unknown as { __hm: object }).__hm, { clearSheet() { sheet = null; render() }, lobbyAs(addr = '0x5eA1ed00000000000000000000000000c0FfEe01') { ownAddr = addr; playMode = 'own'; sheet = { k: 'title', panel: 'lobby' }; render() } })


// the landing's clips: Chrome parks muted autoplay videos (offscreen, or too many at once) and some never resume; play what's on screen, pause the rest
setInterval(() => {
  for (const v of document.querySelectorAll<HTMLVideoElement>('.tclip video, .tvid video')) {
    const r = v.getBoundingClientRect(), seen = r.bottom > 0 && r.top < innerHeight && r.width > 0
    if (v.dataset.src && r.top < innerHeight * 2 && r.bottom > -innerHeight && r.width > 0) { v.src = v.dataset.src; delete v.dataset.src } // fetch only when it nears the screen
    if (seen && v.paused && !document.hidden) void v.play().catch(() => {})
    else if (!seen && !v.paused) v.pause()
  }
}, 700)
