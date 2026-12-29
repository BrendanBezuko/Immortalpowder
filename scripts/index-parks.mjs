// Collects where every mapped terrain park is, from the resort files, into one small file the world map can show at once.
//   node scripts/index-parks.mjs     (run it after fetch-resorts.mjs)
import fs from 'node:fs'
import { PRESETS, slugOf } from '../src/places.js'
import { parkDefs, toLatLon } from '../src/resort.js'

const out = {}
for (const p of PRESETS) {
  const f = new URL(`../public/resorts/${slugOf(p)}.json`, import.meta.url)
  if (!fs.existsSync(f)) continue
  const parks = parkDefs(p, JSON.parse(fs.readFileSync(f, 'utf8'))).filter((k) => k.at)
  if (parks.length) out[p.name] = parks.map((k) => [k.name, ...toLatLon(p, k.at).map((q) => +q.toFixed(5))])
}
fs.writeFileSync(new URL('../src/realparks.json', import.meta.url), '{\n' + Object.entries(out).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n}\n')
console.log(`${Object.values(out).flat().length} parks at ${Object.keys(out).length} resorts`)
