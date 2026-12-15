// Tiny 8×8 pixel icons, drawn from strings so every icon in the UI shares one hand-made look.
// k outline · g mint · d dark green · l pale mint · y gold · o amber · r red · w white · s silver · b blue · n brown · p purple
const PAL: Record<string, string> = {
  k: '#0b120c', g: '#5fd38a', d: '#2f8a5a', l: '#c9ffd9', y: '#f5d76f', o: '#c98a2a', r: '#ff5d6c',
  w: '#f2f2e8', s: '#9aa3ad', b: '#6fb6f5', n: '#8a5a32', p: '#b48cf5',
}
const ART: Record<string, string> = {
  coin: '..kkkk.. .kyyyyk. kyyoyyyk kyoyyyyk kyyyyyok kyyyyoyk .kyyyyk. ..kkkk..',
  silver: '..kkkk.. .kwwwwk. kwwswwwk kwswwwwk kwwwwwsk kwwwwswk .kwwwwk. ..kkkk..', // cSILVER: a white coin, never the gold one
  chest: '.kkkkkk. knnnnnnk koonnook kkkyykkk knnyynnk knnkknnk kooooook kkkkkkkk',
  torch: '...yr... ..yyyr.. ..ryyr.. ...ry... ..kkkk.. ...nn... ...nn... ...nn...',
  shield: 'kkkkkkkk kgggdddk kgggdddk kggyyddk kgggdddk .kggddk. ..kgdk.. ...kk...',
  candle: '...y.... ..yry... ...r.... ..kwwk.. ..kwwk.. ..kwwk.. ..kwwk.. .kkkkkk.',
  key: '..kkk... .ky.yk.. .ky.yk.. ..kyk... ...yk... ...yyk.. ...yk... ...yyk..',
  book: 'kkkkkkk. kgggggdk kglllgdk kgggggdk kglllgdk kgggggdk kkkkkkdk .kkkkkkk',
  frame: 'yyyyyyyy ykkkkkky ykwwwwky ykwwwwky ykkwwkky ykggggky ykggggky yyyyyyyy',
  cup: 'kkkkkk.. kwwwwkkk kwbbwk.k kwwwwkkk .kwwk... ..kk.... ..kk.... .kkkk...',
  bell: '...kk... ..kyyk.. .kyyyyk. .kyyyyk. .kyyyyk. kyyyyyyk kkkkkkkk ...kk...',
  rose: '..rrr... .rrkrr.. .rrrrr.. ..rrr... ...d..d. ...ddd.. ...d.... ...d....',
  plate: '.kkkkkk. kwwwwwwk kwssssWk kwsggswk kwsggswk kwsssswk kwwwwwwk .kkkkkk.',
  board: 'kkkkkkkk knnnnnnk knwwnwwk knwwnwwk knnnnnnk knwwnwwk kkkkkkkk .k....k.',
  bucket: '.k....k. ..kkkk.. .kssssk. kssssssk kbbbbbbk ksbbbbsk .kssssk. ..kkkk..',
  bed: '........ kw...... kwwggggk kwwggggk kkkkkkkk kddddddk k......k k......k',
  needle: '......kw .....kwk ....kwk. ...kwk.. ..kwk... .kwk..r. kwk..r.. kk..r...',
  note: '...kkkkk ...kgggk ...k...k ...k...k .kkk.kkk kgggkggk kgggkggk .kkk.kkk',
  dial: '..kkkk.. .kssssk. kssksssk ksskkssk kssskssk kssssssk .kssssk. ..kkkk..',
  drop: '...kk... ..kbbk.. ..kbbk.. .kbbbbk. kbblbbbk kbblbbbk .kbbbbk. ..kkkk..',
  stairs: '......kk .....kgk ....kggk ...kgddk ..kggddk .kgdddgk kggddddk kkkkkkkk',
  bottle: '...kk... ...kk... ..kddk.. .kddddk. .kdyydk. .kddddk. .kddddk. ..kkkk..',
  skull: '.kkkkkk. kwwwwwwk kwkwwkwk kwkwwkwk kwwwwwwk .kwkkwk. .kwwwwk. ..kkkk..',
  ghost: '..kkkk.. .kllllk. klkllklk kllllllk kllllllk kllllllk klklklk. k.k.k.k.',
  snow: '...l.... .l.l.l.. ..lll... lllllll. ..lll... .l.l.l.. ...l.... ........',
  boot: '..kkk... ..knk... ..knk... ..knk... ..knnkk. .knnnnnk .kkkkkkk ........',
  dagger: '.......k ......ks .....ks. ....ks.. .k.ks... ..ky.... .kyk.... k.k.....',
  clock: '.kkkkkk. kwwwwwwk kwwkwwwk kwwkwwwk kwwkkkwk kwwwwwwk kwwwwwwk .kkkkkk.',
  star: '...yy... ...yy... yyyyyyyy .yyyyyy. ..yyyy.. .yy..yy. .y....y. ........',
  flag: 'kgggggg. kgggggg. kggdggg. kgggggg. k....... k....... k....... kk......',
  feather: '......kd .....kgd ....kggd ...kggd. ..kggd.. .kggd... .kd..... k.......',
  map: 'kkkkkkkk kgldgdlk kldgllgk kgglrlgk klgdglgk kgllgdlk kkkkkkkk ........',
  scroll: '.kkkkkk. kwwwwwwk .kwssswk .kwwwwwk .kwssswk .kwwwwwk kwwwwwwk .kkkkkk.',
  eye: '........ ..kkkk.. .kwwwwk. kwkggkwk kwkggkwk .kwwwwk. ..kkkk.. ........',
  moon: '..kkk... .kyyk... kyyk.... kyyk.... kyyk.... .kyyk... ..kkk... ........',
  lantern: '...kk... ..kkkk.. .kyyyyk. .kyrryk. .kyrryk. .kyyyyk. ..kkkk.. ........',
  seal: '..kkkk.. .krrrrk. krrwwrrk krwrrwrk krwrrwrk krrwwrrk .krrrrk. ..kkkk..',
  lift: 'kkkkkkkk ks.ss.sk ks.ss.sk ksggggsk ksggggsk ks.ss.sk ks.ss.sk kkkkkkkk',
  hammer: '..kkkk.. .kssssk. ..kkkk.. ...nk... ...nk... ...nk... ...nk... ...kk...',
  slate: 'kkkkkkkk knnnnnnk knkkkknk knkwkknk knkkwknk knkkkknk knnnnnnk kkkkkkkk',
  heart: '........ .rr.rr.. rrrrrrr. rrrrrrr. .rrrrr.. ..rrr... ...r.... ........',
  vote: '..kkkk.. .kggggk. kgkggkgk kgggggkk kggggkgk kgkkggkk .kggggk. ..kkkk..',
  speak: 'kkkkkkk. kwwwwwk. kwkkkwk. kwwwwwk. kwkkwwk. kkkwkkk. ..kk.... .k......',
  poison: '...kk... ...kk... ..kppk.. .kppppk. kpplpppk kppppppk .kppppk. ..kkkk..',
  letter: 'kkkkkkkk kwkwwkwk kwwkkwwk kwwrrwwk kwwrrwwk kwwwwwwk kwwwwwwk kkkkkkkk',
}

const cache = new Map<string, HTMLCanvasElement>()

/** The icon as an 8×8 canvas (scale it with CSS / drawImage, never smoothed). */
export function iconCanvas(name: string): HTMLCanvasElement {
  const hit = cache.get(name)
  if (hit) return hit
  const cv = document.createElement('canvas')
  cv.width = cv.height = 8
  const c = cv.getContext('2d')!
  const rows = (ART[name] ?? ART.scroll).split(' ')
  rows.forEach((row, y) => [...row.padEnd(8, '.').slice(0, 8)].forEach((ch, x) => {
    const col = PAL[ch.toLowerCase()]
    if (col) { c.fillStyle = col; c.fillRect(x, y, 1, 1) }
  }))
  cache.set(name, cv)
  return cv
}

const urls = new Map<string, string>()
/** An <img> of the icon for HTML. size in CSS px (a multiple of 8 keeps pixels crisp). */
export function ico(name: string, size = 16, cls = '') {
  let u = urls.get(name)
  if (!u) { u = iconCanvas(name).toDataURL(); urls.set(name, u) }
  return `<img class="px ${cls}" src="${u}" width="${size}" height="${size}" alt="">`
}
