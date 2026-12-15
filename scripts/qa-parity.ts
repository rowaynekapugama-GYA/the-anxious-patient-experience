/**
 * Proves the content model gives back the approved pages: renders content/ with the v1.4.0 settings and
 * compares every page with the v1.4.0 build (tools/v140/), byte for byte. The only differences allowed are
 * the <!-- config:... --> markers the old build wrote around the settings it filled in, and the changes
 * approved since (APPROVED below): Lauren's photo (v1.6.0), the practice photos (v1.26.0), and the privacy policy (v1.6.0, a new page, so it is
 * checked by qa:site and qa:editor instead).
 *
 *   npm run qa:parity
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'

const root = process.cwd()
const ref = path.join(root, 'tools', 'v140')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ape-parity-'))
const env = { ...process.env, NEXT_PUBLIC_SERVER_URL: 'https://example.com', APE_ASSET_VERSION: '1.4.0', CONTENT_POSTS: '' }
execFileSync('npx', ['tsx', 'scripts/render-site.ts', tmp], { env, stdio: 'inherit' })

const strip = (s: string) => s.replace(/<!-- \/?config:\w+ -->/g, '')

/** Changes approved since v1.4.0: [file, the v1.4.0 markup, what replaced it]. */
const APPROVED: [string, RegExp, string][] = [
  ['index.html',
    /<!-- LAUREN'S PHOTO:.*?--><img src="\/images\/team-lauren-bright\.jpg" width="1200" height="1500" (alt="[^"]*") loading="lazy" decoding="async" style="object-position:50% 25%"\/>/,
    '<picture><source type="image/webp" srcset="/images/team-lauren-bright-2026-11-09-800.webp 800w, /images/team-lauren-bright-2026-11-09.webp 1086w" sizes="(max-width: 900px) 92vw, 30vw"/><img src="/images/team-lauren-bright-2026-11-09.jpg" width="1086" height="1448" $1 loading="lazy" decoding="async" style="object-position:45% 22%"/></picture>'],
  // v1.13.0: the hands photo (Lorna: it shows six fingers) is replaced by her napkin photo from Book Now
  ['index.html', /ape-hands-comfort/g, 'ape-textured-napkin'],
  ['index.html', /One hand resting gently on another over a soft white blanket/g, 'A textured cream napkin with a small tooth outline, resting on soft draped fabric'],
  // v1.26.0: the practice's scenic photos (Rowayne, 15 Dec 2026): the hallway in the spot reserved for practice photos,
  // a new "Where you'll be" section before the FAQs, and the entrance beside the Book Now details
  ['index.html', /<!-- CRONULLA CLINIC PHOTOS[\s\S]*?-->/, "<div class=\"frame wide hero-banner practice-banner reveal d2\"><picture><source type=\"image/webp\" srcset=\"/images/ape-practice-hallway-800.webp 800w, /images/ape-practice-hallway-1400.webp 1400w, /images/ape-practice-hallway-1720.webp 1720w\" sizes=\"(max-width: 1240px) 100vw, 1180px\"/><img src=\"/images/ape-practice-hallway.jpg\" width=\"1720\" height=\"860\" alt=\"A quiet timber hallway inside The Cronulla Dentists, with soft light and a living plant wall at the end\" loading=\"lazy\" decoding=\"async\" style=\"object-position:40% 50%\"/></picture></div>"],
  ['index.html', /(?=<section class="section bg-linen faqs-section" id="faqs")/, "<section class=\"section where\" id=\"where-youll-be\" aria-labelledby=\"where-heading\"><div class=\"wrap\"><div class=\"section-head\"><h2 id=\"where-heading\" class=\"reveal\">Where you’ll be</h2><p class=\"lead reveal d1\">Your appointments are at The Cronulla Dentists, 13 Cronulla Street, Cronulla: a quiet space with a living plant wall and calm, private rooms.</p></div><ul class=\"where-grid\"><li class=\"reveal d0\"><div class=\"frame where-tile\"><picture><source type=\"image/webp\" srcset=\"/images/ape-practice-street-front-400.webp 400w, /images/ape-practice-street-front-800.webp 800w, /images/ape-practice-street-front-1260.webp 1260w\" sizes=\"(max-width: 720px) 46vw, (max-width: 1240px) 23vw, 280px\"/><img src=\"/images/ape-practice-street-front.jpg\" width=\"800\" height=\"1000\" alt=\"The white shopfront and open doors of The Cronulla Dentists on Cronulla Street, where APE appointments take place\" loading=\"lazy\" decoding=\"async\"/></picture></div></li><li class=\"reveal d1\"><div class=\"frame where-tile\"><picture><source type=\"image/webp\" srcset=\"/images/ape-practice-front-door-400.webp 400w, /images/ape-practice-front-door-800.webp 800w, /images/ape-practice-front-door-1105.webp 1105w\" sizes=\"(max-width: 720px) 46vw, (max-width: 1240px) 23vw, 280px\"/><img src=\"/images/ape-practice-front-door.jpg\" width=\"800\" height=\"1000\" alt=\"The front door open onto a calm waiting area with a cushioned bench and timber floors\" loading=\"lazy\" decoding=\"async\"/></picture></div></li><li class=\"reveal d2\"><div class=\"frame where-tile\"><picture><source type=\"image/webp\" srcset=\"/images/ape-practice-plant-wall-400.webp 400w, /images/ape-practice-plant-wall-800.webp 800w, /images/ape-practice-plant-wall-1366.webp 1366w\" sizes=\"(max-width: 720px) 46vw, (max-width: 1240px) 23vw, 280px\"/><img src=\"/images/ape-practice-plant-wall.jpg\" width=\"800\" height=\"1000\" alt=\"The living plant wall inside the practice, with green and deep pink leaves\" loading=\"lazy\" decoding=\"async\"/></picture></div></li><li class=\"reveal d3\"><div class=\"frame where-tile\"><picture><source type=\"image/webp\" srcset=\"/images/ape-practice-desk-400.webp 400w, /images/ape-practice-desk-800.webp 800w, /images/ape-practice-desk-1200.webp 1200w\" sizes=\"(max-width: 720px) 46vw, (max-width: 1240px) 23vw, 280px\"/><img src=\"/images/ape-practice-desk.jpg\" width=\"800\" height=\"1000\" alt=\"A team member working at a desk in a calm, light-filled room, seen from behind\" loading=\"lazy\" decoding=\"async\"/></picture></div></li></ul></div></section>"],
  ['book-now/index.html', /<div class="appt-card reveal"><div>/, "<div class=\"appt-card has-photo reveal\"><div class=\"appt-photo\"><div class=\"frame where-tile\"><picture><source type=\"image/webp\" srcset=\"/images/ape-practice-entrance-400.webp 400w, /images/ape-practice-entrance-800.webp 800w, /images/ape-practice-entrance-1400.webp 1400w\" sizes=\"(max-width: 900px) 160px, 180px\"/><img src=\"/images/ape-practice-entrance.jpg\" width=\"800\" height=\"1000\" alt=\"The entrance of The Cronulla Dentists on Cronulla Street, where APE appointments take place\" loading=\"lazy\" decoding=\"async\" style=\"object-position:50% 30%\"/></picture></div></div><div>"],
]
const SKIP = new Set(['privacy-policy/index.html'])
let bad = 0
for (const f of ['index.html', 'book-now/index.html', 'privacy-policy/index.html', '404.html']) {
  if (SKIP.has(f)) { console.log(`skipped: ${f} (rewritten since v1.4.0)`); continue }
  let want = strip(fs.readFileSync(path.join(ref, f), 'utf8'))
  for (const [file, from, to] of APPROVED) {
    if (file !== f) continue
    if (!from.test(want)) { console.log(`DIFFERENT: ${f}: the approved change no longer matches v1.4.0`); bad++ }
    want = want.replace(from, to)
  }
  const got = fs.readFileSync(path.join(tmp, f), 'utf8')
  if (want === got) { console.log(`same: ${f}`); continue }
  bad++
  let i = 0
  while (i < want.length && want[i] === got[i]) i++
  console.log(`DIFFERENT: ${f} at ${i}\n  want: ${JSON.stringify(want.slice(Math.max(0, i - 80), i + 160))}\n  got:  ${JSON.stringify(got.slice(Math.max(0, i - 80), i + 160))}`)
}
fs.rmSync(tmp, { recursive: true, force: true })
if (bad) { console.error(`\nqa:parity: ${bad} page(s) differ from v1.4.0`); process.exit(1) }
console.log('\nqa:parity: every page matches v1.4.0 plus the approved changes')
