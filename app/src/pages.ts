/** The public pages (?judge, ?guide, ?proof, ?verify=ID): one shell, switched in place without reloading the castle.
 *  Links inside a page change the URL with history.pushState, so Back and Forward work and nothing flashes the landing page. */

const PAGES = ['judge', 'guide', 'proof', 'verify'] as const
type Page = typeof PAGES[number]
export const isPage = (q = new URLSearchParams(location.search)) => PAGES.some(p => q.has(p))

export function shell(on: Page, body: string) {
  document.querySelector('.verify')?.remove()
  const el = document.createElement('div'); el.className = 'verify'
  const tab = (k: Page, t: string) => `<a href="/?${k}" class="${on === k ? 'on' : ''}">${t}</a>`
  el.innerHTML = `<header class="vbar"><a class="vlogo" href="/"><img src="/logo.svg" alt="" width="32" height="32"><span><b>HOLLOW<i>MERE</i></b></span></a>
    <div class="vlinks">${tab('guide', 'HOW TO PLAY')}${tab('judge', 'JUDGE GUIDE')}${tab('proof', 'EVERY GAME')}<a class="btn" href="/">PLAY</a></div></header>
    <main class="vbox">${body}</main>`
  document.body.appendChild(el); document.body.classList.add('pub')
  return el.querySelector('main')!
}

/** Show the page the URL names, or close the shell and uncover the castle behind it. */
export async function route() {
  const q = new URLSearchParams(location.search), v = q.get('verify')
  if (q.has('judge')) (await import('./judge.ts')).showJudge()
  else if (q.has('guide')) (await import('./guide.ts')).showGuide()
  else if (q.has('proof')) void (await import('./verify.ts')).showProof()
  else if (v && /^\d+$/.test(v)) void (await import('./verify.ts')).showVerify(Number(v))
  else { document.querySelector('.verify')?.remove(); document.body.classList.remove('pub') }
  document.documentElement.classList.remove('pubload')
}
if (typeof document !== 'undefined') { // the browser only: verify.ts also runs under node (tests, tools/verify.ts)
addEventListener('popstate', () => void route())
// Any same-site link to a public page (from the landing too), or back to the castle from one, switches in place.
document.addEventListener('click', e => {
  const a = (e.target as HTMLElement).closest?.('a'), href = a?.getAttribute('href')
  if (!a || !href || a.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey) return
  const u = new URL(href, location.href)
  if (u.origin !== location.origin || u.pathname !== '/' || !(isPage(u.searchParams) || document.querySelector('.verify'))) return
  e.preventDefault(); history.pushState(null, '', u.pathname + u.search); void route(); document.querySelector('.verify')?.scrollTo(0, 0)
})
}
