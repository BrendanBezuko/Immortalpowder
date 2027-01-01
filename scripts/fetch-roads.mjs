// Adds the real roads round each resort, from OpenStreetMap (ODbL), to the files in public/resorts that
// scripts/fetch-resorts.mjs wrote. They are saved with the game, so it needs no internet for them.
//   node scripts/fetch-roads.mjs            every place that has none yet
//   node scripts/fetch-roads.mjs sunridge   only places whose name contains the word, again
// One polite request at a time to the public Overpass server. No key, nothing personal is sent.
//
// Written into each file:
//   roads: [{ n: name or number, k: 0 a through road, 1 a small road, 2 a dirt or forest track, p: packed line }]
// Tunnels, driveways and parking aisles are left out.
import fs from 'node:fs'
import { PRESETS, slugOf } from '../src/places.js'
import { joinRoads, packLine } from './road-lines.mjs'

const OUT = new URL('../public/resorts/', import.meta.url)
const API = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
const only = process.argv[2]?.toLowerCase()
const R = 3800 // metres round the pin, as for the runs
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const metres = (g, place) => ({ x: (g.lon - place.lon) * 111320 * Math.cos((place.lat * Math.PI) / 180), z: (place.lat - g.lat) * 110574 })
const KIND = (h) => (/^(motorway|trunk|primary|secondary|tertiary)/.test(h) ? 0 : h === 'track' ? 2 : 1)

let server = 0 // the one that answered last: a server that is busy or down is left alone
async function ask(q, tries = 0) {
  const res = await fetch(API[server], { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'snowboard-game-data-fetch/1.0' }, signal: AbortSignal.timeout(75000) }).catch((e) => ({ ok: false, status: e.message }))
  // an overloaded server also answers "200 OK" with a remark and only part of the data: that is a failure too
  const json = res.ok ? await res.json().catch(() => ({ remark: 'broken answer' })) : null
  if (!json || json.remark) {
    if (tries > 11) throw new Error(`gave up (${json?.remark || res.status})`)
    server = (server + 1) % API.length
    await sleep(Math.min(20000, 3000 * (tries + 1)))
    return ask(q, tries + 1)
  }
  return json.elements
}
async function fetchPlace(p) {
  const n = (R + 200) / 110574, e = (R + 200) / (111320 * Math.cos((p.lat * Math.PI) / 180)) // a box is far less work for the server than a circle
  const found = await ask(`[out:json][timeout:60][bbox:${[p.lat - n, p.lon - e, p.lat + n, p.lon + e].map((q) => q.toFixed(5))}];way["highway"~"^((motorway|trunk|primary|secondary|tertiary)(_link)?|unclassified|residential|living_street|service|track)$"]["tunnel"!~"."]["area"!="yes"]["service"!~"^(driveway|parking_aisle|drive-through|emergency_access)$"];out tags geom;`)
  const lines = []
  for (const e of found) {
    const t = e.tags || {}
    let run = [] // only what lies inside the circle: a long road comes whole
    const end = () => { if (run.length > 1) lines.push({ n: (t.name || t.ref || '').slice(0, 60), k: KIND(t.highway), pts: run }); run = [] }
    for (const g of e.geometry || []) { const q = g && metres(g, p); if (q && Math.hypot(q.x, q.z) < R + 200) run.push(q); else end() }
    end()
  }
  return joinRoads(lines).map(({ n, k, pts }) => ({ n, k, p: packLine(pts) }))
}

const todo = PRESETS.filter((p) => {
  const f = new URL(slugOf(p) + '.json', OUT)
  if (!fs.existsSync(f)) return false
  return only ? p.name.toLowerCase().includes(only) : !('roads' in JSON.parse(fs.readFileSync(f)))
})
let n = 0
const failed = []
for (const p of todo) {
  const f = new URL(slugOf(p) + '.json', OUT)
  try {
    const roads = await fetchPlace(p)
    fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), roads }))
    console.log(`[${'#'.repeat(Math.round((++n / todo.length) * 20)).padEnd(20, '.')}] ${n}/${todo.length} ${p.name}: ${roads.filter((r) => r.k < 2).length} roads, ${roads.filter((r) => r.k === 2).length} tracks, ${(JSON.stringify(roads).length / 1024).toFixed(0)} KB`)
  } catch (e) {
    n++
    failed.push(p.name)
    console.log(`FAILED ${p.name}: ${e.message}`)
  }
  await sleep(1500)
}
console.log(`done: ${todo.length - failed.length} saved, ${failed.length} failed${failed.length ? ': ' + failed.join('; ') + ' (run again to retry)' : ''}`)
