/** ?judge: one page that walks a judge through a sealed game, what each step proves, and where to check it. */
import { ico } from './icons.ts'
import { shell } from './pages.ts'

const CONTRACT = '0xd148b5f967FA9A15726dbf541d2dfcC3267028E2', TOKEN = '0xc26a46a58D736fF73bb409Aa48979F17e800C260', REPO = 'https://github.com/HarshAnand1900/hollowmere'
const code = (f: string) => `<code>${f}</code>`
/** [title, what you do, what the contract does, look for, picture, icon] */
const FLOW: [string, string, string, string, string, string][] = [
  ['Enter the castle', 'Open the site, press ENTER THE CASTLE, choose <b>QUICK PLAY</b>, pick a guest and take your seat. (To play with friends: sign in, HOST A TABLE, share the code.)',
    `A wallet is made and funded in your tab (nothing to install). ${code('createGame')} seats you and the bots, one wallet each.`,
    'The “sealing” screen: about a minute while Sepolia takes the deal. The Steward gives a short tour meanwhile.', 'landing', 'seal'],
  ['Open your letter', 'Click the wax seal.',
    `The roles were dealt with ${code('FHE.randEuint16')}: nobody picked them, not even the host. Your tab decrypts <b>only your own</b> role with your own key (user decryption).`,
    'Keeper or Hollow. A Hollow’s letter also names their partners, read from an encrypted mask.', 'letter', 'letter'],
  ['Work the day', 'Walk four floors (WASD, E to use, G walks you to your next task). Play room tasks; grab silver; buy from the Steward.',
    `A good task score asks ${code('searchRoom')} for a relic at public odds. The roll is encrypted randomness, written for your key only.`,
    'A relic drop (Vote Seal, Ward, Lantern…). The Lantern asks the contract an encrypted question; only you read the answer. Your silver is <b>cSILVER, an ERC-7984 confidential token</b>: minted to your wallet with each day move, and the shop takes its price under encryption (Items drawer, “cSILVER in your wallet”).', 'relic', 'chest'],
  ['Watch the halls', 'Three bells a day mark who stood where. A Hollow can stab unseen (K), poison, bar doors or flood the castle.',
    'Nothing here touches the chain: it is the evidence you argue from at the table.',
    'The Bell Board, hatch sightings, candles going missing.', 'stab', 'eye'],
  ['The Round Table', 'Give an alibi, accuse (type, or hold the mic), then chalk a name on your slate.',
    `Every slate is encrypted in the tab and sent with ${code('submitDay')}. The contract adds them <b>without reading one</b>.`,
    'Slates turn face down. No player reads another’s slate: each is encrypted in its own tab, and the chain only adds them up.', 'table', 'slate'],
  ['The verdict', 'Wait for the banishment.',
    `${code('resolveDay')} accepts the result only with Zama KMS signatures (${code('FHE.checkSignatures')}). Only the banished seat comes out; <b>their role stays sealed</b>.`,
    'A <b>proof ↗</b> link next to the verdict: the Sepolia transaction that carried the signed decryption.', 'banished', 'bell'],
  ['Night', 'Keepers sleep (E at your bed) or sneak the dark halls. The Hollow pick a victim at the Turret altar.',
    `The blade, the red candles and any Ward go in encrypted with ${code('submitNight')}; ${code('resolveNight')} weighs them under encryption and proves who died.`,
    'A scream, or a door that held. A red letter may arrive: a Hollow trying to turn you.', 'night', 'moon'],
  ['The Chronicle', 'Play until one side wins (bar full or every Hollow gone, or the Hollow match the Keepers).',
    'At game over every role is publicly decrypted by the KMS. The Chronicle shows each day with its proof link.',
    'Every seal breaks at once: who was Hollow, who voted for whom, every proof.', 'proof', 'scroll'],
]

export function showJudge() {
  const shot = (f: string, alt: string) => `<img src="/media/shots/${f}.jpg" alt="${alt}" loading="lazy">`
  shell('judge', `
    <section class="vhero"><p class="kicker">— FOR JUDGES</p>
      <h1>Hollowmere in ten minutes.</h1>
      <p class="vlead">A castle social-deduction game where every secret lives on chain under <b class="gold">Zama FHE</b>: the deal, every vote and every night move.
        The contract decides who is banished and who dies <b>without ever seeing a role or a vote</b>, and every decision comes with a KMS proof anyone can check.</p>
      <div class="vcta"><a class="btn" href="/">PLAY A SEALED GAME</a><a class="vghost" href="/?guide">HOW TO PLAY</a><a class="vghost" href="/?proof">CHECK EVERY GAME ↗</a><a class="vghost" href="https://youtu.be/xMibvoRz80Q" target="_blank" rel="noopener">DEMO VIDEO ↗</a><a class="vghost" href="${REPO}" target="_blank" rel="noopener">SOURCE ↗</a></div>
      <p class="sub">No wallet, no faucet: the tab makes one and funds it. Bots fill empty seats, so one judge can play alone. Desktop with a keyboard is best.</p>
      <p class="sub"><b class="gold">One proof cycle is the game:</b> private role → room task with a private relic roll → encrypted vote → KMS-proven banishment → encrypted night → KMS-proven victim. Silver, the shop, relics and the Séance are optional depth.</p></section>

    <section><h2 class="vh">${ico('clock', 16)} SHORT ON TIME?</h2>
      <div class="vfast">
        <div><b>3 MIN</b><span>Watch the <a href="https://youtu.be/xMibvoRz80Q" target="_blank" rel="noopener">demo video</a>, then open <a href="/?proof">Every game</a>: each game on the contract, re-checked live in your browser.</span></div>
        <div><b>10 MIN</b><span>Play one day: letter, a task, the table, a verdict with its proof link. Then quit and open the game’s verify page.</span></div>
        <div><b>25 MIN</b><span>Play a whole game to the Chronicle, where every seal breaks, then verify it from Sepolia.</span></div></div></section>

    <section><h2 class="vh">${ico('seal', 16)} WHAT STAYS SECRET, AND WHO CAN READ IT</h2>
      <table class="vtab"><thead><tr><th>Secret</th><th>Lives as</th><th>Who can read it</th><th>What comes out</th></tr></thead><tbody>
        <tr><td>Your role</td><td>encrypted bool per seat</td><td>you, with your key</td><td>nothing, until game over</td></tr>
        <tr><td>Hollow partners</td><td>encrypted mask</td><td>each Hollow, for themselves</td><td>nothing</td></tr>
        <tr><td>Your slate (vote)</td><td>encrypted seat number</td><td>nobody on chain (in a solo game your own tab plays the bots, so its Chronicle can show their slates)</td><td>only the banished seat</td></tr>
        <tr><td>The banished guest’s role</td><td>stays encrypted</td><td>nobody</td><td>revealed at game over</td></tr>
        <tr><td>Night blade, candles, Wards</td><td>encrypted inputs</td><td>nobody</td><td>only who died, or that the door held</td></tr>
        <tr><td>Relics, Lantern</td><td>encrypted results</td><td>the player who asked</td><td>nothing</td></tr>
        <tr><td>Red letter (recruit)</td><td>encrypted flag</td><td>the one who got it</td><td>nothing</td></tr>
        <tr><td>Your silver</td><td><b class="gold">cSILVER, an ERC-7984 token</b></td><td>you, with your key</td><td>nothing: the shop burns its price under encryption</td></tr>
      </tbody></table></section>

    <section><h2 class="vh">${ico('map', 16)} ONE GAME, STEP BY STEP</h2>
      <ol class="vflow">${FLOW.map(([t, you, chain, look, pic, i], n) => `<li style="--i:${n}">
        <div class="vstep"><span class="vnum">${n + 1}</span>${ico(i, 24)}<h3>${t}</h3></div>
        <div class="vbody"><div class="vtext"><p><b class="gold">YOU</b> ${you}</p><p><b class="blue">ON CHAIN</b> ${chain}</p><p class="vlook"><b>LOOK FOR</b> ${look}</p></div>
          ${shot(pic, t)}</div></li>`).join('')}</ol></section>

    <section><h2 class="vh">${ico('eye', 16)} CHECK IT YOURSELF</h2>
      <div class="vfast">
        <div><b>EVERY GAME</b><span><a href="/?proof">/?proof</a> reads every game straight from Sepolia (public RPC), asks the KMS to decrypt the roles of ended games, and replays each banishment and the winner against them.</span></div>
        <div><b>ONE GAME</b><span><code>/?verify=ID</code>: one game, line by line, each line with its transaction. The game number is in the Chronicle.</span></div>
        <div><b>THE CONTRACT</b><span><a href="https://sepolia.etherscan.io/address/${CONTRACT}" target="_blank" rel="noopener">${CONTRACT.slice(0, 10)}…</a> on Sepolia, source verified on Etherscan and Blockscout. The cSILVER token (ERC-7984): <a href="https://sepolia.etherscan.io/address/${TOKEN}#code" target="_blank" rel="noopener">${TOKEN.slice(0, 10)}…</a>, also verified. Terminal: ${code('node --experimental-strip-types tools/verify.ts all')}</span></div></div></section>

    <section><h2 class="vh">${ico('speak', 16)} PLAYING WITH FRIENDS, AND VOICE CHAT</h2>
      <ol class="gsteps">
        <li>Sign in, choose <b>HOST A TABLE</b> in the lobby and share the four-letter code. Friends join with it from their own browsers; bots fill the empty seats.</li>
        <li>Each friend’s own wallet is seated on chain and decrypts only their own letter.</li>
        <li><b>Voice chat</b> opens at the Round Table once a second human sits down: hold <b>V</b> (or HOLD TO TALK), or flip the mic switch in the table talk header to stay on. Ghosts and nights stay silent.</li>
        <li>Alone with bots, voice stays off (they can’t hear you) and the chat says <i>“voice chat opens when friends join your table”</i>.</li>
      </ol>
      <p class="tnote">To try it alone: open the site in two browsers (or a normal and a private window), host in one and join the code from the other.</p>
    </section>
    <section><h2 class="vh">${ico('scroll', 16)} HONEST LIMITS</h2>
      <ul class="vlimits">
        <li><b>Solo bots think in your tab.</b> To walk and accuse like people, the bots need their own roles, so a solo player who opens dev tools can read them. That only spoils your own game, like reading the AI’s cards. It cannot change an outcome: the deal is random on chain, every verdict is the contract’s with a KMS proof, and ${code('/?proof')} re-checks all of it. With friends, each human decrypts only their own letter.</li>
        <li><b>Task scores come from the browser.</b> They set relic odds and fill the castle’s bar, so a Keeper win by the bar is decided in the castle, not on chain. Verdicts, deaths and the final roles are on chain.</li>
        <li><b>Testnet speed.</b> Sealing a table takes about a minute; solo nights resolve at once and are proven in the background.</li></ul></section>

    <section class="vend"><a class="btn" href="/">ENTER THE CASTLE</a></section>`)
}
