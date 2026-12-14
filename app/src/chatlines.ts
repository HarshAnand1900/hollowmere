// What bots say back when you talk freely at the Round Table, by mood. Used as written when the AI is off,
// and as the draft the AI rewrites when it's on. {t} = a guest they name, {r} a room, {b} a bell.
export type Mood = 'defend' | 'counter' | 'bluff' | 'agree' | 'doubt' | 'thanks' | 'press' | 'ease' | 'opinion' | 'react' | 'muse' | 'where'

export const CHAT: Record<Mood, string[]> = {
  // unprompted, while the table talks: thinking out loud about a suspect ({t})
  muse: [
    'I keep coming back to {t}. Something doesn’t add up.',
    'Has anyone actually seen {t} working a station today?',
    '{t}, where were you when the candles went missing?',
    'I’m not saying it’s {t}. I’m saying I’d watch {t}.',
    'We can’t keep guessing. Who stood with {t} today?',
    'Before we chalk anything: does anyone trust {t}?',
  ],
  // unprompted: offering their own whereabouts ({r} room, {b} bell)
  where: [
    'For the record, I was in the {r} at bell {b}.',
    'Bell {b}, the {r}. Check the ledger, it’ll show me.',
    'I spent bell {b} in the {r}. Anyone else in there?',
  ],
  // a Keeper you accused, telling the truth
  defend: [
    'Me? I was in the {r} at bell {b}. Go read the ledger if you don’t believe me.',
    'No. I was in the {r} at bell {b}, and I can live with you checking.',
    'Wrong person. {r}, bell {b}. Ask anyone who was in there.',
    'I get why you’d think it, but I was in the {r} at bell {b}. Look somewhere else.',
    'Check the {r} ledger for bell {b}. I signed it. That’s where I was.',
  ],
  // a guest you accused, turning it back on you (Keeper or Hollow)
  counter: [
    'Funny how fast you point fingers. What were you doing all day?',
    'You’re pushing me awfully hard. That’s exactly what I’d do if I were Hollow.',
    'Okay, then explain your own day, because I haven’t heard it.',
    'Bold of you. I’ve had my eye on you since the first bell.',
    'Accusing me with nothing? That tells me more about you than me.',
  ],
  // a Hollow you accused, staying calm and steering the table to a Keeper
  bluff: [
    'I hear you, but have you looked at {t}? They’ve dodged every question today.',
    'Fair to ask. But {t} is the one I can’t place all day. Start there.',
    'I’d rather we talk about {t}. Nobody can say where they were.',
    'Sure, suspect me. Meanwhile {t} is sitting there very quietly.',
    'I was doing my tasks. {t}, on the other hand, keeps changing their story.',
  ],
  // someone who already suspected the same guest
  agree: [
    'I’m with you on {t}. Something’s off there.',
    'Same. {t} has been strange all day.',
    'Yeah, {t} was on my list too.',
    'Finally someone said it. {t}.',
    'I was thinking {t} too. Let’s hear them explain.',
  ],
  // someone who thinks you've got the wrong guest
  doubt: [
    'I don’t know. {t} seems fine to me. Why them?',
    'You sure about {t}? I haven’t seen anything.',
    'That feels like a stretch. What did {t} actually do?',
    'Hmm. I’d want more than that before I chalk {t}.',
    'I’m not convinced. Feels like you want a quick name.',
  ],
  // the guest you defended
  thanks: [
    'Thank you. At least someone’s paying attention.',
    'Appreciate it. I’ll remember that.',
    'Thanks. I’ve been saying it all day.',
  ],
  // someone who still suspects you after you defended yourself
  press: [
    'Easy to say. Harder to prove.',
    'That’s what a Hollow would say too.',
    'Maybe. I’m still watching you.',
    'Words are cheap at this table. I want to see the ledger.',
  ],
  // someone who believes you after you defended yourself
  ease: [
    'Alright, that fits with what I saw.',
    'Okay. I believe you, for now.',
    'Fair enough. Let’s look elsewhere.',
  ],
  // asked a question: what they think
  opinion: [
    'Honestly? {t}. I can’t shake it.',
    'If I had to chalk someone right now, {t}.',
    'My gut says {t}. Nothing solid yet.',
    '{t}. Too quiet, too careful.',
  ],
  // anything else
  react: [
    'Noted.',
    'Okay, but who are we voting for?',
    'We’re running out of time. Names, people.',
    'Let’s not panic. Look at the ledgers.',
    'Somebody here is lying, and it isn’t me.',
  ],
}

/** Read your free text: who it names (living guests) and its tone. */
export function readChat(text: string, names: string[]) {
  const t = text.toLowerCase()
  const named = names.filter(n => new RegExp(`\\b${n.toLowerCase()}\\b`).test(t))
  const accuse = /\b(hollow|liar|lying|lie[sd]?|sus|suspicious|vote|banish|traitor|killer|guilty|chalk|blood|knife|dagger|poison|murder|wasn'?t|not in|fake|shady)\b/.test(t)
  const defend = /\b(trust|innocent|clear(ed)?|keeper|believe|leave .* alone|not (him|her|them))\b/.test(t)
  const self = /\b(not me|i'?m (a |not )|i didn'?t|i was (in|at)|i promise|i swear)\b/.test(t)
  return { named, accuse: accuse && !defend, defend: defend && !accuse, self, question: t.includes('?') }
}

// The Hollow's own table, at the Turret altar by night. {t} = a Keeper, {r} = why.
export type HMood = 'plan' | 'agree' | 'push' | 'wary' | 'react'
export const HCHAT: Record<HMood, string[]> = {
  plan: [
    'I’m chalking {t}. {r}',
    '{t}, tonight. {r}',
    'My vote’s {t}. {r}',
    'We take {t} before they take us. {r}',
  ],
  agree: [
    'Fine by me. {t} it is.',
    'Yes. {t}. I’ll chalk them too.',
    'Agreed. {t} has been sniffing around us.',
    'Done. My chalk goes to {t}.',
  ],
  push: [
    'Not {t}. {o} is the real danger. {r}',
    'I’d leave {t}. Kill {o} and the table loses its loudest voice.',
    '{t} is harmless. {o} is the one counting ledgers.',
  ],
  wary: [
    'Careful. That one’s ours.',
    'Leave them. They’re with us.',
  ],
  react: [
    'Keep it quiet. The candles won’t burn forever.',
    'Whatever we pick, we split the chalk and nobody dies. Agree on one name.',
    'Tomorrow at the table, we don’t defend each other. Understood?',
  ],
}
