#!/usr/bin/env node
// Downloads one real, free-to-use video clip per hero scene from Pexels, using the official Pexels API.
// Needs a free API key: https://www.pexels.com/api/  (sign up -> "Your API key").
//
//   PEXELS_API_KEY=xxxx node scripts/fetch-pexels-clips.mjs
//   ./scripts/build-hero-from-clips.sh footage/1-sunrise.mp4 footage/2-clouds.mp4 footage/3-storm.mp4 \
//       footage/4-rain.mp4 footage/5-fog.mp4 footage/6-smog.mp4
//
// Watch the downloaded clips before using them, and replace any you don't like (pass a different
// search with SCENE_n="your query", e.g. SCENE_1="india gate sunrise"). Credits are written to
// footage/CREDITS.md; the Pexels licence allows free use, and Pexels asks that you credit them.
import { mkdirSync, writeFileSync, createWriteStream } from 'node:fs'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'

const KEY = process.env.PEXELS_API_KEY
if (!KEY) { console.error('Set PEXELS_API_KEY (free at https://www.pexels.com/api/).'); process.exit(1) }
const SCENES = [
  ['1-sunrise', 'delhi sunrise'], ['2-clouds', 'clouds timelapse city'], ['3-storm', 'lightning storm city'],
  ['4-rain', 'heavy rain city street night'], ['5-fog', 'fog city morning'], ['6-smog', 'smog city pollution'],
].map(([name, q], i) => [name, process.env[`SCENE_${i + 1}`] || q])
const OUT = new URL('../footage/', import.meta.url)
mkdirSync(OUT, { recursive: true })
const credits = ['# Hero footage credits (Pexels)', '', 'Videos provided by [Pexels](https://www.pexels.com).', '']

for (const [name, query] of SCENES) {
  const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=landscape&size=medium&per_page=15`
  const r = await fetch(url, { headers: { Authorization: KEY } })
  if (!r.ok) { console.error(`${name}: Pexels API error ${r.status}`); process.exit(1) }
  const { videos = [] } = await r.json()
  // best clip: at least 6 s long; prefer a 1920-wide H.264 file
  let pick = null
  for (const v of videos.filter(v => v.duration >= 6)) {
    const f = v.video_files.filter(f => f.file_type === 'video/mp4' && f.width >= 1280 && f.width <= 2560 && f.width > f.height)
      .sort((a, b) => Math.abs(a.width - 1920) - Math.abs(b.width - 1920))[0]
    if (f) { pick = { v, f }; break }
  }
  if (!pick) { console.warn(`${name}: nothing suitable for "${query}". Try SCENE_n="another query".`); continue }
  const dest = new URL(`${name}.mp4`, OUT)
  const dl = await fetch(pick.f.link)
  if (!dl.ok) { console.error(`${name}: download failed (${dl.status})`); continue }
  await pipeline(Readable.fromWeb(dl.body), createWriteStream(dest))
  console.log(`${name}: "${query}" -> ${pick.f.width}x${pick.f.height}, ${pick.v.duration}s, by ${pick.v.user?.name} (${pick.v.url})`)
  credits.push(`- **${name}** (${query}): video by [${pick.v.user?.name}](${pick.v.user?.url}) on [Pexels](${pick.v.url})`)
}
writeFileSync(new URL('CREDITS.md', OUT), credits.join('\n') + '\n')
console.log('\nSaved in web/footage/. Watch them, then run scripts/build-hero-from-clips.sh with the six files.')
