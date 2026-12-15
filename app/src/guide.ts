/** ?guide: how to play, for someone who has never played a social-deduction game. Pictures are real captures from the castle. */
import { ico } from './icons.ts'
import { shell } from './pages.ts'
import { SHIELD_COST, ANTIDOTE_COST, DAGGER_COST, POISON_COST, START_SILVER, FLOOD_SECS, FLOOD_COST, CANDLES, BELLS } from './engine.ts'

const shot = (f: string, cap: string) => `<figure class="gfig"><img src="/media/${f}.jpg" alt="${cap}" loading="lazy"><figcaption>${cap}</figcaption></figure>`
const keyc = (k: string) => k.split(' ').map(x => `<kbd>${x}</kbd>`).join('')
/** A section: anchor id, icon, title, body. */
const sec = (id: string, i: string, t: string, body: string) => `<section id="g-${id}"><h2 class="vh">${ico(i, 16)} ${t}</h2>${body}</section>`

const TOC: [string, string][] = [['idea', 'The idea'], ['sides', 'Two sides'], ['start', 'Getting in'], ['friends', 'With friends'], ['letter', 'Your letter'], ['day', 'A day'],
  ['move', 'Moving'], ['tasks', 'Room tasks'], ['silver', 'Silver and shop'], ['relics', 'Relics'], ['watch', 'Watching'],
  ['table', 'The Round Table'], ['night', 'Night'], ['hollow', 'Playing Hollow'], ['end', 'The end'], ['tips', 'Tips'], ['keys', 'All controls']]

export function showGuide() {
  shell('guide', `
    <section class="vhero"><p class="kicker">— HOW TO PLAY</p><h1>Your first night in Hollowmere.</h1>
      <p class="vlead">Never played a game like this? Start here. Ten minutes of reading, then one game, and you will know everything.
        Every picture below is from the real castle.</p>
      <div class="vcta"><a class="btn" href="/">PLAY NOW</a><a class="vghost" href="/?judge">FOR JUDGES</a></div>
      <nav class="gtoc">${TOC.map(([id, t], n) => `<a href="#g-${id}" data-jump="g-${id}"><b>${n + 1}</b>${t}</a>`).join('')}</nav></section>

    ${sec('idea', 'candle', '1. THE IDEA', `<div class="gtwo"><div>
      <p>A few strangers are locked in a castle for the night. <b class="red">Some of them are Hollow</b>: secret killers who look exactly like everyone else.
      The rest are <b class="gold">Keepers</b>. Nobody is told who is who, except the Hollow, who know each other.</p>
      <p>By day everyone works on tasks and watches. In the evening everyone sits at the Round Table, argues, and votes one guest out.
      At night the Hollow kill. Then it starts again, until one side wins.</p>
      <p>The twist: the roles, the votes and the kills are <b>encrypted on a blockchain</b> (Zama FHE). The contract deals, counts and judges them without reading them, so nobody can rig the deal or the count.</p>
      </div>${shot('shots/landing', 'The castle at night. Bots fill empty seats, so you can always play alone.')}</div>`)}

    ${sec('sides', 'shield', '2. TWO SIDES, TWO WAYS TO WIN', `<div class="gsides">
      <div class="gside k"><b>KEEPERS</b><p>Most of the guests. You win when:</p><ul><li>the castle’s <b>task bar</b> is full, or</li><li><b>every Hollow</b> has been banished.</li></ul><p>Your job: do tasks, notice lies, vote out the Hollow.</p></div>
      <div class="gside h"><b>HOLLOW</b><p>Two to four guests, depending on the table. You win when:</p><ul><li>the Hollow <b>match the Keepers</b> in number.</li></ul><p>Your job: kill at night, blend in by day, never get voted out.</p></div></div>`)}

    ${sec('start', 'key', '3. GETTING IN', `<ol class="gsteps">
      <li>Open the site and press <b>ENTER THE CASTLE</b>.</li>
      <li>Choose <b>QUICK PLAY</b> to play now as a guest with bots. Nothing to install and nothing to pay: a game wallet is made and funded inside your tab.
        Or sign in with Google, connect your own wallet, or type a friend’s <b>room code</b> to join their table.</li>
      <li>Pick who you are and take your seat. The table is <b>sealed</b> on chain: about a minute while the roles are dealt in secret. The Steward shows you around meanwhile.</li></ol>`)}

    ${sec('friends', 'speak', '4. PLAYING WITH FRIENDS (AND VOICE CHAT)', `<ol class="gsteps">
      <li><b>Host:</b> on ENTER THE CASTLE, sign in with Google or connect a wallet. Your lobby opens: press <b>HOST A TABLE</b>. You get a four-letter <b>room code</b> and a COPY LINK button.</li>
      <li><b>Friends:</b> open the link, or press ENTER THE CASTLE → <b>HAVE A ROOM CODE?</b> and type the code. Each friend picks a guest and sits down.</li>
      <li><b>Bots fill every empty chair</b>, so three friends can play a table of seven or more. Bots walk, work, lie and vote like guests.</li>
      <li><b>The host starts the game.</b> Each friend’s letter is decrypted in their own browser with their own key: not even the host can read it.</li>
      <li><b>Voice chat</b> opens at the Round Table once at least two people sit at it. Your browser asks for the microphone once. Then:
        <b>hold ${keyc('V')}</b> (or the HOLD TO TALK button) to speak, or flip the <b>mic switch</b> in the TABLE TALK header to stay live. You can always type instead.</li></ol>
      <p class="tnote">Playing alone? Voice stays off (the bots can’t hear you) and the chat shows “voice chat opens when friends join your table”. Type with ${keyc('ENTER')}: the bots read and answer typed lines.
      Voice is browser-to-browser; on some strict office or school networks two players may not hear each other, and typing still works.</p>`)}

    ${sec('letter', 'letter', '5. YOUR LETTER', `<div class="gtwo"><div>
      <p>Click the wax seal to open your letter. Only your own browser can read it, with your own key.</p>
      <ul><li><b class="gold">“The page is blank”</b>: you are a Keeper.</li>
        <li><b class="red">A red letter</b>: you are Hollow. It names your partners and explains the candle ritual (see <a href="#g-hollow" data-jump="g-hollow">Playing Hollow</a>).</li></ul>
      <p>Keep it to yourself. Everything after this is about finding out what the others got.</p></div>${shot('shots/letter', 'A Keeper’s letter: the page is blank.')}</div>`)}

    ${sec('day', 'clock', '6. HOW A DAY GOES', `<ol class="gday">
      <li><b>MORNING</b><span>News from the night: who died, what was found.</span></li>
      <li><b>DAY</b><span>Walk the castle, do room tasks, pick up silver. ${BELLS} bells ring through the day; each one records where every guest stands.</span></li>
      <li><b>ROUND TABLE</b><span>Alibis, a minute of talk, then everyone votes on a slate. One guest is banished.</span></li>
      <li><b>NIGHT</b><span>Sleep or sneak. The Hollow choose a victim. Then a new morning.</span></li></ol>`)}

    ${sec('move', 'boot', '7. MOVING AROUND', `<div class="gclips">
      ${shot('clips/walk', `${keyc('W A S D')} walk (phone: drag)`)}${shot('clips/run', `${keyc('SHIFT')} run by day`)}
      ${shot('clips/goto', `${keyc('G')} walk to your next task for you`)}${shot('clips/use', `${keyc('E')} or ${keyc('SPACE')} use what you stand beside`)}
      ${shot('clips/map', `${keyc('M')} the map: four floors, tap a room to go`)}</div>
      <p class="tnote">Lost? Press <kbd>G</kbd>. It always walks you to something useful.</p>`)}

    ${sec('tasks', 'chest', '8. ROOM TASKS', `<div class="gtwo"><div>
      <p>Every room has a station with a small game: play the organ, pull the bell rope, shove the tomb lid, stir the stew. Your task list (top of the screen) says where to go.</p>
      <ul><li>A Keeper’s finished task <b>fills the castle’s bar</b>. A full bar wins the game for the Keepers.</li>
        <li>You score up to 3. A good score also asks the contract for a <b>relic</b> (see below).</li>
        <li>The Hollow can only <b>pretend</b> to work. Someone who stands at a station and the bar doesn’t move is suspicious.</li>
        <li>Each room also hides something: a ledger, a clue, a key, a shield. Look around.</li></ul></div>
      <div class="gclips two">${shot('clips/task-music', `Organ: ${keyc('1 2 3')} on the notes`)}${shot('clips/task-crypt', `Crypt: ${keyc('A')}${keyc('D')} to shove`)}</div></div>`)}

    ${sec('silver', 'coin', '9. SILVER AND THE SHOP', `<div class="gtwo"><div>
      <p>You start with <b>${START_SILVER} silver</b>. Glowing coins lie around the castle: walk over one to take it. A coin purse is wedged tight: <b>stand still on it for two seconds</b> to pry it loose (+15). First come, first served. Spend it at the Steward in the Great Hall (${keyc('E')} beside him) or from the <b>◉ SHOP</b> chip in the top bar, any time by day.</p>
      <table class="vtab"><thead><tr><th>Item</th><th>Who</th><th>Silver</th><th>What it does</th></tr></thead><tbody>
        <tr><td>Shield</td><td class="gold">Keeper</td><td>${SHIELD_COST}</td><td>Nothing to press: it turns the next blade aimed at you (a dagger by day, or the ritual if you are in your bed at night), then breaks. SHIELD shows in the top bar while you carry it.</td></tr>
        <tr><td>Antidote</td><td class="gold">Keeper</td><td>${ANTIDOTE_COST}</td><td>Nothing to press: the first poisoned station you work can’t kill you.</td></tr>
        <tr><td>Dagger</td><td class="red">Hollow</td><td>${DAGGER_COST}</td><td>One stab by day: ${keyc('K')} beside a lone guest.</td></tr>
        <tr><td>Poison</td><td class="red">Hollow</td><td>${POISON_COST}</td><td>Taint a station: ${keyc('P')}. The next guest to work it pays.</td></tr></tbody></table>
      <p class="tnote">Gold is only the castle’s task bar. Silver is your money. In a sealed game it is <b>cSILVER</b>, a confidential token (ERC-7984) in your own wallet: only you can read your balance, shown in the <b>Items</b> drawer. Each day’s silver is minted to your wallet and the shop burns its price, both under encryption, at the Round Table; the top bar shows what you can spend right now, the wallet catches up after the table. Everything you carry is under the <b>ITEMS</b> button in the top bar.</p></div>
      <div class="gclips two">${shot('clips/coin', 'Grab stray silver')}${shot('clips/shop', 'Buy from the Steward')}</div></div>`)}

    ${sec('relics', 'seal', '10. RELICS', `<div class="gtwo"><div>
      <p>After a good task the contract rolls for a relic in secret (the odds are public: better score, better odds). Only you learn what you got.</p>
      <ul><li><b>Ward</b>: stops one blade at night. Not even the Hollow know you have it.</li>
        <li><b>Vote Seal</b>: at the table, tap USE VOTE SEAL to see whom one guest will vote for.</li>
        <li><b>Lantern</b>: at the table, tap the lantern beside a guest: the contract tells you their true role, privately.</li>
        <li><b>Silver</b>: +15 for the shop.</li></ul>
      <p><b>The Séance</b> (sealed games): a perfect first-try score on the Dungeon task earns it, once a game. Name 1 to 3 guests, living or gone; the contract answers, for your key alone, whether any of them is Hollow. Nobody sees whom you asked. The answer takes a minute or two and appears in your notes (${keyc('N')}), and pops up if you are free.</p>
      <p>Rooms give their own finds too: a <b>brass key</b> opens the Hollow’s floor hatches, a <b>wax splitter</b> cracks one candle on the altar (tap WAX SPLITTER at the table), a <b>Vote Seal</b> can also come from the Lord’s Study, and the <b>Great bell</b> makes your next slate count twice (not in sealed games).
      Everything you own is in the <b>Items</b> drawer.</p></div>
      ${shot('shots/relic', 'A relic, drawn on chain and readable only by you.')}</div>`)}

    ${sec('watch', 'eye', '11. WATCHING: HOW YOU CATCH THEM', `<div class="gtwo"><div>
      <ul><li><b>The bells.</b> Each of the ${BELLS} bells notes where every guest stood. At the table, a guest who lies about where they were can be caught.</li>
        <li><b>The Bell Board</b> in the Clock room shows where red candles vanished, and at which bell.</li>
        <li><b>Red candles.</b> ${CANDLES} appear each day. If you see one, snuff it (${keyc('E')}): the Hollow need them to kill.</li>
        <li><b>Hatches.</b> Secret floor passages link Kitchen↔Chapel, Dining Room↔Crypt, Music Room↔Armory and Tunnels↔Ice House. Who comes out of one is probably Hollow.</li>
        <li><b>Bodies.</b> A Hollow with a dagger can strike unseen by day. Who was near?</li>
        <li>Tag guests ✓ trust / ? suspect in the <b>Guests</b> drawer as you go.</li></ul></div>
      ${shot('shots/stab', 'A stab in the Tapestry Gallery. Who was there at the last bell?')}</div>`)}

    ${sec('table', 'bell', '12. THE ROUND TABLE', `<div class="gtwo"><div>
      <ol class="gsteps"><li><b>Alibi.</b> Say where you stood at each bell. Lies can be checked against the ledgers.</li>
        <li><b>Talk</b> for a minute: press ${keyc('ENTER')} to type, or hold ${keyc('V')} to speak with friends. Accuse, defend, ask “where were you?”.</li>
        <li><b>Chalk a slate.</b> Click a guest to vote, or leave it blank. Your slate is encrypted: nobody ever sees your vote.</li>
        <li><b>The verdict.</b> The most-named guest is banished. <b>Their role stays sealed</b> until the game ends, so you never know for sure if you were right.</li></ol></div>
      <div class="gclips two">${shot('shots/table', 'Alibis and accusations')}${shot('shots/banished', 'The slates turn. One guest leaves.')}</div></div>`)}

    ${sec('night', 'moon', '13. NIGHT', `<div class="gtwo"><div>
      <ul><li><b>Keepers</b>: go to your bed and press ${keyc('E')} to sleep (a shield only works in bed), or sneak the dark halls with ${keyc('SHIFT')} and watch for cloaked figures.</li>
        <li><b>The Hollow</b> slip to the Turret altar. If enough candles were lit that day, they choose a victim. A Ward or a shield can turn the blade.</li>
        <li><b>A red letter</b> may slide under your door: the Hollow are trying to recruit you. You answer at the next table: join them, or burn it.</li></ul>
      <p>In the morning you hear who died, or that a door held.</p></div>
      ${shot('shots/night', 'A scream in the dark.')}</div>`)}

    ${sec('hollow', 'dagger', '14. PLAYING HOLLOW', `<div class="gtwo"><div>
      <ol class="gsteps"><li><b>Take red candles</b> you find around the castle, before the Keepers snuff them.</li>
        <li><b>Light them on the Turret altar the same day.</b> The way in is the red-glowing bookcase in the Library. A carried candle burns out at dusk. While you carry one, ${keyc('G')} leads to the altar.</li>
        <li><b>Enough lit candles = a kill tonight</b>, from the very first night. Your letter tells you how many your table needs.</li></ol>
      <p>Your other tools: ${keyc('K')} stab with a dagger, ${keyc('P')} poison a station, ${keyc('B')} bar a door shut (two a day, 20 seconds),
        ${keyc('F')} flood the castle (from day 2): the Keepers then have ${FLOOD_SECS} seconds to work the Cistern sluice and the Bell Tower rope, or the bar loses ${FLOOD_COST}.</p>
      <p class="tnote">Blend in: fake tasks, give an alibi that fits the ledgers, and never vote for your partner.</p></div>
      <div class="gclips two">${shot('clips/stab', `${keyc('K')} strike unseen`)}${shot('shots/flood', `${keyc('F')} flood the castle`)}</div></div>`)}

    ${sec('end', 'scroll', '15. THE END: THE CHRONICLE', `<div class="gtwo"><div>
      <p>When one side wins, every seal breaks at once: who was Hollow, who voted for whom each day, every night move.
      Each verdict has a <b>proof ↗</b> link to the blockchain transaction that decided it.</p>
      <p>Anyone can re-check any game later on <a href="/?proof">Every game</a>, without a wallet.</p></div>
      ${shot('shots/proof', 'Every game on the contract, re-checked in the browser.')}</div>`)}

    ${sec('tips', 'star', '16. TIPS FOR YOUR FIRST GAME', `<ul class="vlimits gtips">
      <li>Do your tasks. The bar is the Keepers’ quiet win, and the score gives relics.</li>
      <li>Remember where people were at each bell. That is the evidence at the table.</li>
      <li>Snuff every red candle you pass. No candles, no kill.</li>
      <li>Watch who works a station while the bar doesn’t move.</li>
      <li>Buy a shield early and sleep in your bed.</li>
      <li>As Hollow, don’t rush: one candle at a time, and a calm alibi.</li></ul>`)}

    ${sec('keys', 'map', '17. ALL CONTROLS', `<table class="vtab"><thead><tr><th>Key</th><th>What it does</th><th>On a phone</th></tr></thead><tbody>
      ${([['W A S D', 'Walk', 'drag'], ['SHIFT', 'Run by day, sneak at night', 'hold'], ['E', 'Use a station, talk to the Steward, snuff a candle, sleep in your bed', 'USE button'], ['SPACE', 'Use (also in some tasks)', 'USE button'],
        ['G', 'Walk to your next task (or the altar, carrying a candle)', 'GO button'], ['M', 'The map', 'map button'], ['ENTER', 'Type at the table', 'tap the box'], ['V', 'Hold to talk (with friends)', 'mic button'],
        ['K', 'Hollow: stab', 'STAB'], ['P', 'Hollow: poison', 'POISON'], ['B', 'Hollow: bar a door', 'BAR'], ['F', 'Hollow: flood (day 2+)', 'FLOOD']] as const)
        .map(([k, d, ph]) => `<tr><td>${keyc(k)}</td><td>${d}</td><td>${ph}</td></tr>`).join('')}</tbody></table>`)}

    <section class="vend"><a class="btn" href="/">ENTER THE CASTLE</a></section>`)
  // Table-of-contents jumps scroll the page panel (the URL stays on ?guide).
  document.querySelector('.verify')!.addEventListener('click', e => {
    const id = (e.target as HTMLElement).closest('[data-jump]')?.getAttribute('data-jump')
    if (id) { e.preventDefault(); e.stopPropagation(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }) }
  }, true)
}
