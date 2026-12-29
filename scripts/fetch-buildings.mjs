// Adds the real buildings and power lines round each resort's lifts and runs, from OpenStreetMap (ODbL), to the files
// in public/resorts that scripts/fetch-resorts.mjs wrote. They are saved with the game, so it needs no internet for them.
//   node scripts/fetch-buildings.mjs            every place that has none yet
//   node scripts/fetch-buildings.mjs sunridge   only places whose name contains the word, again
// One polite request at a time to the public Overpass server. No key, nothing personal is sent.
//
// Written into each file:
//   builds: [x, z, long, wide, turn, kind, ...] six numbers a building: metres east and south of the pin, its length
//           and width, the way its long side lies (degrees from south, turning east), and 0 house, 1 lodge or hotel, 2 hut or shed
//   power:  [{ p: packed line, k: 1 for a big line on pylons, 0 for a small one on poles }]
import fs from 'node:fs'
import { PRESETS, slugOf } from '../src/places.js'

const OUT = new URL('../public/resorts/', import.meta.url)
const API = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']
const only = process.argv[2]?.toLowerCase()
const R = 3800, NEAR = 320, MOST = 260 // metres round the pin; from a lift or run; buildings kept for one place
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const unpack = (p) => { const out = []; let x = 0, z = 0; for (let i = 0; i < p.length; i += 2) out.push({ x: (x += p[i]), z: (z += p[i + 1]) }); return out }
const metres = (g, place) => ({ x: (g.lon - place.lon) * 111320 * Math.cos((place.lat * Math.PI) / 180), z: (place.lat - g.lat) * 110574 })
function pack(pts) {
  const out = []
  let px = 0, pz = 0, last = null
  pts.forEach((q, i) => {
    const x = Math.round(q.x), z = Math.round(q.z)
    if (last && i < pts.length - 1 && Math.hypot(x - last[0], z - last[1]) < 12) return
    out.push(x - px, z - pz)
    px = x; pz = z; last = [x, z]
  })
  return out
}
// the smallest box round an outline that lies along one of its sides
function boxOf(pts) {
  let best = null
  for (let i = 1; i < pts.length; i++) {
    const dx = pts[i].x - pts[i - 1].x, dz = pts[i].z - pts[i - 1].z, l = Math.hypot(dx, dz)
    if (l < 1) continue
    const ux = dx / l, uz = dz / l
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity
    for (const q of pts) {
      const a = q.x * ux + q.z * uz, b = -q.x * uz + q.z * ux
      a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b)
    }
    const w = a1 - a0, d = b1 - b0
    if (!best || w * d < best.w * best.d) best = { w, d, ux, uz, x: ((a0 + a1) / 2) * ux - ((b0 + b1) / 2) * uz, z: ((a0 + a1) / 2) * uz + ((b0 + b1) / 2) * ux }
  }
  if (!best) return null
  if (best.d > best.w) best = { ...best, w: best.d, d: best.w, ux: -best.uz, uz: best.ux }
  return best
}
const BIG = /hotel|apartments|commercial|retail|dormitory|civic|public|industrial|warehouse|hospital|school|church|chapel/
const SMALL = /hut|shed|cabin|garage|garages|roof|service|toilets|kiosk|carport|barn|bunker/

async function ask(q, tries = 0) {
  const res = await fetch(API[tries % API.length], { method: 'POST', body: new URLSearchParams({ data: q }), headers: { 'User-Agent': 'snowboard-game-data-fetch/1.0' }, signal: AbortSignal.timeout(75000) }).catch((e) => ({ ok: false, status: e.message }))
  // an overloaded server also answers "200 OK" with a remark and only part of the data: that is a failure too
  const json = res.ok ? await res.json().catch(() => ({ remark: 'broken answer' })) : null
  if (!json || json.remark) {
    if (tries > 4) throw new Error(`gave up (${json?.remark || res.status})`)
    await sleep(3000 * (tries + 1))
    return ask(q, tries + 1)
  }
  return json.elements
}
async function fetchPlace(p, data) {
  const at = `(around:${R},${p.lat},${p.lon})`
  // only the buildings by the lifts and runs are asked for: a whole ski town is a lot for a busy public server
  const found = await ask(`[out:json][timeout:60];(way${at}["aerialway"];way${at}["piste:type"="downhill"];)->.r;(way(around.r:${NEAR})["building"];way${at}["power"~"^(line|minor_line)$"];);out tags geom;`)
  // what the resort is: every point of its lifts and runs, to keep only the buildings that stand by them
  const lines = [...data.lifts, ...data.runs].map((l) => unpack(l.p)), stations = data.lifts.flatMap((l) => { const q = unpack(l.p); return [q[0], q[q.length - 1]] })
  const from = (x, z) => {
    let d = Infinity
    for (const l of lines) for (const q of l) d = Math.min(d, Math.hypot(q.x - x, q.z - z))
    return d
  }
  const builds = [], power = []
  for (const e of found) {
    const t = e.tags || {}, pts = (e.geometry || []).filter(Boolean).map((g) => metres(g, p))
    if (pts.length < 2) continue
    if (t.power) {
      const keep = pts.filter((q) => Math.hypot(q.x, q.z) < R)
      if (keep.length > 1 && keep.some((q) => from(q.x, q.z) < 900)) power.push({ p: pack(keep), k: t.power === 'line' ? 1 : 0 })
      continue
    }
    const b = boxOf(pts)
    if (!b || b.w < 3 || b.d < 2.5 || b.w > 160 || t.building === 'roof' && b.w > 30) continue
    const near = from(b.x, b.z)
    if (near > NEAR) continue
    const what = [t.building, t.tourism, t.amenity].filter(Boolean).join(' '), kind = BIG.test(what) || /hotel|restaurant|chalet|hostel|alpine_hut/.test(t.tourism || t.amenity || '') && b.w > 14 || b.w > 26 ? 1 : SMALL.test(what) || b.w < 6 ? 2 : 0
    builds.push({ v: [Math.round(b.x), Math.round(b.z), Math.round(b.w), Math.round(b.d), Math.round((Math.atan2(b.ux, b.uz) * 180) / Math.PI), kind], near: Math.min(near, ...stations.map((s) => Math.hypot(s.x - b.x, s.z - b.z) * 0.5)) })
  }
  builds.sort((a, b) => a.near - b.near)
  return { builds: builds.slice(0, MOST).flatMap((b) => b.v), power }
}

const todo = PRESETS.filter((p) => {
  const f = new URL(slugOf(p) + '.json', OUT)
  if (!fs.existsSync(f)) return false
  return only ? p.name.toLowerCase().includes(only) : !('builds' in JSON.parse(fs.readFileSync(f)))
})
let n = 0
const failed = []
for (const p of todo) {
  const f = new URL(slugOf(p) + '.json', OUT)
  try {
    const data = JSON.parse(fs.readFileSync(f)), more = await fetchPlace(p, data)
    fs.writeFileSync(f, JSON.stringify({ ...data, ...more }))
    console.log(`[${'#'.repeat(Math.round((++n / todo.length) * 20)).padEnd(20, '.')}] ${n}/${todo.length} ${p.name}: ${more.builds.length / 6} buildings, ${more.power.length} power lines`)
  } catch (e) {
    n++
    failed.push(p.name)
    console.log(`FAILED ${p.name}: ${e.message}`)
  }
  await sleep(1500)
}
console.log(`done: ${todo.length - failed.length} saved, ${failed.length} failed${failed.length ? ': ' + failed.join('; ') + ' (run again to retry)' : ''}`)
