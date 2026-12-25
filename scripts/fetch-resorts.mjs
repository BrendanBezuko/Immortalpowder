// Downloads the real runs, lifts and terrain parks of every marked place from OpenStreetMap (ODbL) into public/resorts.
//   node scripts/fetch-resorts.mjs            everything not downloaded yet
//   node scripts/fetch-resorts.mjs sunridge   only places whose name contains the word, again
// One polite request at a time to the public Overpass server. No key, nothing personal is sent.
import fs from 'node:fs'
import { PRESETS, slugOf } from '../src/places.js'

const OUT = new URL('../public/resorts/', import.meta.url)
const API = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
const only = process.argv[2]?.toLowerCase()
const R = 3800 // metres around the pin: the elevation we load reaches about 5 km
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
fs.mkdirSync(OUT, { recursive: true })

// metres east and south of the pin, whole numbers, each point as the step from the one before
function pack(geom, place) {
  const kx = 111320 * Math.cos((place.lat * Math.PI) / 180), out = []
  let px = 0, pz = 0, last = null
  geom.forEach((g, i) => {
    const x = Math.round((g.lon - place.lon) * kx), z = Math.round((place.lat - g.lat) * 110574)
    if (last && i < geom.length - 1 && Math.hypot(x - last[0], z - last[1]) < 8) return
    out.push(x - px, z - pz)
    px = x; pz = z; last = [x, z]
  })
  return out
}
async function fetchPlace(p, tries = 0) {
  const at = `(around:${R},${p.lat},${p.lon})`
  const q = `[out:json][timeout:60];(way${at}["piste:type"~"^(downhill|snow_park)$"];way${at}["man_made"="piste:halfpipe"];way${at}["aerialway"~"^(cable_car|gondola|mixed_lift|chair_lift|drag_lift|t-bar|j-bar|platter|rope_tow|magic_carpet)$"];relation${at}["piste:type"~"^(downhill|snow_park)$"]["type"="multipolygon"];);out tags geom;`
  const res = await fetch(API[tries % API.length], { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'snowboard-game-data-fetch/1.0' }, signal: AbortSignal.timeout(90000) }).catch((e) => ({ ok: false, status: e.name }))
  // an overloaded server also answers "200 OK" with a remark and only part of the data: that is a failure too
  const json = res.ok ? await res.json().catch(() => ({ remark: 'broken answer' })) : null
  if (!json || json.remark) {
    if (tries > 5) throw new Error(`gave up (${json?.remark || res.status})`)
    await sleep(6000 * (tries + 1))
    return fetchPlace(p, tries + 1)
  }
  const out = { runs: [], lifts: [], parks: [] }
  for (const e of json.elements) {
    const t = e.tags || {}
    const lines = e.type === 'relation' ? (e.members || []).filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry) : [e.geometry]
    for (const g of lines) {
      if (!g || g.length < 2 || g.some((q) => !q)) continue
      const closed = g[0].lat === g[g.length - 1].lat && g[0].lon === g[g.length - 1].lon
      const o = { n: t.name || t['piste:name'] || t.ref || '', p: pack(g, p) }
      if (t.aerialway) out.lifts.push({ ...o, k: t.aerialway })
      else {
        const park = t['piste:type'] === 'snow_park' || t.man_made === 'piste:halfpipe' || /terrain ?park|snow ?park|half ?pipe|\bfun ?park|freestyle park/i.test(o.n)
        if (closed) o.a = 1
        if (park) out.parks.push(o)
        else out.runs.push({ ...o, d: t['piste:difficulty'] || '' })
      }
    }
  }
  if (p.kind === 'resort' && !out.runs.length) throw new Error('no runs near the pin: is it in the right place?')
  return out
}

const todo = PRESETS.filter((p) => (only ? p.name.toLowerCase().includes(only) : !fs.existsSync(new URL(slugOf(p) + '.json', OUT))))
let n = 0, bytes = 0
const failed = []
for (const p of todo) {
  try {
    const d = await fetchPlace(p), text = JSON.stringify(d)
    fs.writeFileSync(new URL(slugOf(p) + '.json', OUT), text)
    bytes += text.length
    console.log(`[${'#'.repeat(Math.round((++n / todo.length) * 20)).padEnd(20, '.')}] ${n}/${todo.length} ${p.name}: ${d.runs.length} runs, ${d.lifts.length} lifts, ${d.parks.length} parks (${d.parks.map((k) => k.n || '-').join(', ')})`)
  } catch (e) {
    n++
    failed.push(p.name)
    console.log(`FAILED ${p.name}: ${e.message}`)
  }
  await sleep(1500)
}
console.log(`done: ${todo.length - failed.length} saved, ${(bytes / 1024).toFixed(0)} KB, ${failed.length} failed${failed.length ? ': ' + failed.join('; ') + ' (run again to retry)' : ''}`)
