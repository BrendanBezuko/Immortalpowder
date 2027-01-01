// Mountain roads and the road gaps over them (pure, no three.js). A road is a line of points cut into the hill as a level
// bench, ploughed down to the tarmac. Here and there along it a strip of hill has been shaped into a road gap: a groomed
// run-in, a lip on top of a cliff some 30 feet over the road, and a landing below it as wide and long as anyone could need.
// Each of those strips is a small terrain park of its own (park.js), so that it is drawn, groomed and kept clear as one.
// A generated mountain has a road across it every so often. On a real one they are laid along the contours where the hill
// has room for a gap: they are ours, not surveyed ones.
import { hash2, fbm, procBase } from './terrain.js'
import { demHeight } from './dem.js'
import { onStill } from './still.js'
import { riverAt, BED } from './water.js'
import { parksOf, makePark, schoolPark, SCHOOL } from './park.js'
import { ROAD_GAP, ROAD_W, ROAD_HALF, roadTop } from './roadgap.js'

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
export { ROAD_W }
const STEP = 10, FIRST = 78, NEXT = 3700, EVERY = 950, FAR = 1300 // metres: between points; down the mountain to the first, the second, and from one to the next after that; how far they run to each side
const STRIP = { hw: 21, before: 4, name: 'Road gap' }
export const GAP_LEN = ROAD_GAP.lead + ROAD_GAP.L + ROAD_GAP.T + ROAD_GAP.F + ROAD_GAP.O
const ROAD_AT = STRIP.before + ROAD_GAP.lead + ROAD_GAP.L + ROAD_GAP.mid // metres down the strip to the middle of the road

// ---------- keeping them ----------
const KEYS = ['dem', 'school', 'seed', 'slope', 'bumpiness', 'cliffs', 'park', 'place', 'resort', 'relief', 'features']
const fresh = (c) => { const k = { roads: new Map(), cells: null, strips: [] }; for (const q of KEYS) k[q] = c[q]; return k }
let kept = [fresh({})] // the last few mountains asked about, newest first: the maps and the far hills ask with settings of their own
function keptFor(c) {
  const same = (k) => { for (const q of KEYS) if (k[q] !== c[q]) return false; return true }
  if (same(kept[0]) && kept[0].roads.size < 200) return kept[0]
  const k = kept.find((q) => same(q) && q.roads.size < 200) || fresh(c)
  kept = [k, ...kept.filter((q) => q !== k)].slice(0, 3)
  return k
}
const strip = (x0, z0, dx, dz, c, dem) => makePark({ name: STRIP.name, size: 4, gap: true, x0, z0, dx, dz, L: STRIP.before + GAP_LEN, hw: STRIP.hw, lo: 0.24, hi: dem ? 0.95 : 1.3, line: [['roadGap', STRIP.before, 0]] }, c, dem)

// ---------- generated mountains and the training slope ----------
// y: how high it lies. Where a strip or a park crosses it, it is at the height that was built for; between them it takes the
// height of the hill, evened out.
// A stream goes under it in a pipe, so it stands clear of the water there, and climbs to that evenly from both sides.
function overWater(pts, c) {
  for (const p of pts) { const r = riverAt(p.x, p.z, c); if (r && r.d < r.w + 9) p.y = Math.max(p.y, r.y + 1.5) }
  for (let i = 1; i < pts.length; i++) pts[i].y = Math.max(pts[i].y, pts[i - 1].y - 1.6)
  for (let i = pts.length - 2; i >= 0; i--) pts[i].y = Math.max(pts[i].y, pts[i + 1].y - 1.6)
}
function acrossHill(s, crossings, c) {
  const pts = [], wave = (x) => { let w = 1; for (const q of crossings) w *= smooth(q.hw + 30, q.hw + 130, Math.abs(x - q.x)); return 26 * w * (fbm(x * 0.006 + 7, s * 0.01, (c.seed || 0) + 640, 2) - 0.5) }
  const raw = []
  for (let x = -FAR; x <= FAR; x += STEP) { const z = -s + wave(x); raw.push({ x, z, y: c.school ? z * SCHOOL.slope : procBase(x, z, c, 1) }) }
  raw.forEach((q, i) => {
    let t = 0, n = 0
    for (let k = Math.max(0, i - 4); k <= Math.min(raw.length - 1, i + 4); k++) { t += raw[k].y; n++ }
    let y = t / n
    for (const g of crossings) y += (g.y - y) * smooth(g.hw + 110, g.hw + 26, Math.abs(q.x - g.x))
    pts.push({ x: q.x, z: q.z, y, m: smooth(FAR, FAR - 90, Math.abs(q.x)) })
  })
  overWater(pts, c)
  return { s, pts }
}
function generated(k, c) {
  const store = keptFor(c).roads
  let r = store.get(k)
  if (r) return r
  const s = k === 0 ? FIRST : NEXT + (k - 1) * EVERY, strips = []
  // one straight ahead, and others out to both sides of it
  for (let i = -2; i <= 2; i++) {
    const x = i * 425 + (i ? (hash2(i, k, c.seed + 641) - 0.5) * 70 : 0)
    strips.push(strip(x, -(s - ROAD_AT), 0, -1, c, null))
  }
  r = acrossHill(s, strips.map((p) => ({ x: p.x0, hw: p.hw, y: p.roads[0].y })), c)
  r.strips = strips
  store.set(k, r)
  return r
}
// the ones that run through a park
function through(p, c, key) {
  const store = keptFor(c).roads
  let list = store.get(key)
  if (!list) store.set(key, (list = (p.roads || []).map((q) => Object.assign(acrossHill(-p.at(q.a, 0).z, [{ x: p.x0, hw: p.hw, y: q.y }], c), { strips: [] }))))
  return list
}
function rolling(x, z, c, room) {
  const s = -z, out = []
  if (c.school) {
    for (let k = Math.floor((s - room) / SCHOOL.every); k <= Math.floor((s + room) / SCHOOL.every); k++) out.push(...through(schoolPark(k), c, 's' + k))
    return out
  }
  if (Math.abs(s - FIRST) < room + 180) out.push(generated(0, c))
  for (let k = Math.max(1, Math.floor((s - room - 180 - NEXT) / EVERY) + 1); k <= Math.floor((s + room + 180 - NEXT) / EVERY) + 2; k++) out.push(generated(k, c))
  for (const p of parksOf(c)) if (s > -p.z0 - room && s < -p.z0 + p.L + room) out.push(...through(p, c, 'p'))
  return out
}

// ---------- real mountains ----------
const CELL = 32, slot = (i, j) => (i + 32768) * 65536 + j + 32768
function layOut(c) {
  const K = keptFor(c)
  if (K.cells) return K
  K.cells = new Map()
  const { dem } = c, H = (x, z) => demHeight(dem, x, z) * (c.relief ?? 1), on = (x, z) => c.resort?.on?.(x, z) || 0
  const edge = Math.min(1500, (dem.size * dem.res) / 2 - 900), L = STRIP.before + GAP_LEN, parks = parksOf(c), found = []
  const inPark = (x, z, r) => parks.some((p) => { const q = p.local(x, z); return q.a > -r && q.a < p.L + r && Math.abs(q.v) < p.hw + r })
  const wet = (x, z, r) => onStill(x, z, c, r), built = (x, z, r) => !!c.resort?.solid?.(x, z, r)
  for (let gx = -edge; gx <= edge; gx += 60) for (let gz = -edge; gz <= edge; gz += 60) {
    const e = 60, sx = (H(gx + e, gz) - H(gx - e, gz)) / (2 * e), sz = (H(gx, gz + e) - H(gx, gz - e)) / (2 * e), g = Math.hypot(sx, sz)
    if (g < 0.3 || g > 0.9) continue
    const dx = -sx / g, dz = -sz / g, x0 = gx - dx * L * 0.45, z0 = gz - dz * L * 0.45, at = (a, v) => [x0 + dx * a - dz * v, z0 + dz * a + dx * v]
    const a0 = -x0 * dx - z0 * dz, v0 = x0 * dz - z0 * dx
    if (a0 > -40 && a0 < L + 20 && Math.abs(v0) < STRIP.hw + 30) continue // not on top of where you start
    let cost = Math.hypot(gx, gz) / 300, prev = H(...at(0, 0)), bad = false
    const top = prev, ys = [top]
    for (let i = 0; i <= 8 && !bad; i++) {
      const a = (L * i) / 8, y = H(...at(a, 0))
      if (i) { if (y > prev - 2) bad = true; ys.push(y) }
      prev = y
      for (const v of [-STRIP.hw, 0, STRIP.hw]) {
        const [x, z] = at(a, v)
        cost += Math.abs(H(x, z) - y) / 8 + on(x, z) * 3
        if (on(x, z) > 0.7 || wet(x, z, 12) || inPark(x, z, 60) || built(x, z, 22)) { bad = true; break }
      }
    }
    if (bad) continue
    const fall = (top - prev) / L
    ys.forEach((y, i) => (cost += Math.abs(y - (top - (fall * L * i) / 8)) / 4))
    found.push({ cost, x0, z0, dx, dz, mx: gx, mz: gz })
  }
  found.sort((a, b) => a.cost - b.cost)
  const picked = []
  for (const f of found) {
    if (picked.length >= 8 || f.cost > 30) break
    if (picked.every((q) => Math.hypot(q.mx - f.mx, q.mz - f.mz) > 340)) picked.push(f)
  }
  K.strips = picked.map((f) => strip(f.x0, f.z0, f.dx, f.dz, c, dem))
  const lines = []
  for (const p of K.strips) {
    // both ways along the hill from the gap: level with it, and never turning sharply
    const mid = { ...p.at(ROAD_AT, 0), y: p.roads[0].y, m: 1 }
    const walk = (side) => {
      const out = []
      let hx = -p.dz * side, hz = p.dx * side, { x, z, y } = mid
      for (let i = 1; i <= 60; i++) {
        if (i * STEP > p.hw + 30) {
          const e = 30, sx = (H(x + e, z) - H(x - e, z)) / (2 * e), sz = (H(x, z + e) - H(x, z - e)) / (2 * e), g = Math.hypot(sx, sz)
          if (g > 1.15) break
          if (g > 0.05) { // along the contour, and back towards the right height if it has strayed from it
            const k = Math.max(-0.5, Math.min(0.5, (H(x, z) - y) * 0.08)), s = hx * -sz + hz * sx > 0 ? 1 : -1
            const tx = (-sz * s - sx * k) / g, tz = (sx * s - sz * k) / g, now = Math.atan2(hz, hx), want = Math.atan2(tz, tx), turn = Math.atan2(Math.sin(want - now), Math.cos(want - now))
            const a = now + Math.max(-0.16, Math.min(0.16, turn))
            hx = Math.cos(a); hz = Math.sin(a)
          }
          y += Math.max(-0.9, Math.min(0.9, (H(x + hx * STEP, z + hz * STEP) - y) * 0.3))
        }
        x += hx * STEP
        z += hz * STEP
        if (Math.abs(x) > edge + 500 || Math.abs(z) > edge + 500 || wet(x, z, 14) || inPark(x, z, 34) || built(x, z, 9)) break
        if (K.strips.some((q) => { if (q === p) return false; const l = q.local(x, z); return l.a > -40 && l.a < q.L + 40 && Math.abs(l.v) < q.hw + 40 })) break
        if (lines.some((r) => r.pts.some((q) => Math.hypot(q.x - x, q.z - z) < 34))) break
        out.push({ x, z, y, m: 1 })
      }
      // where the plough turned round it runs out under the snow
      out.forEach((q, i) => (q.m = Math.min(1, (out.length - 1 - i) / 6)))
      return out
    }
    const pts = [...walk(-1).reverse(), mid, ...walk(1)]
    overWater(pts, c)
    lines.push({ pts, strips: [p] })
  }
  K.lines = lines
  for (const r of lines) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i], R = 60
    for (let u = Math.floor((Math.min(a.x, b.x) - R) / CELL); u <= Math.floor((Math.max(a.x, b.x) + R) / CELL); u++) for (let v = Math.floor((Math.min(a.z, b.z) - R) / CELL); v <= Math.floor((Math.max(a.z, b.z) + R) / CELL); v++) {
      const k = slot(u, v)
      if (!K.cells.has(k)) K.cells.set(k, [])
      K.cells.get(k).push([r, i])
    }
  }
  return K
}

// ---------- asking about them ----------
const has = (c) => !!c.park && (c.dem ? !!c.dem.data : true)
// Every road, and every strip, within `room` metres of a point.
export function roadsNear(x, z, c, room = 0) {
  if (!has(c)) return []
  if (!c.dem) return rolling(x, z, c, room)
  return layOut(c).lines.filter((r) => r.pts.some((q) => Math.abs(q.x - x) < room + 20 && Math.abs(q.z - z) < room + 20))
}
const NONE = []
export function stripsNear(x, z, c, room = 0) {
  if (!has(c) || c.school) return NONE
  const near = (p) => { const q = p.local(x, z); return q.a > -room && q.a < p.L + room && Math.abs(q.v) < p.hw + room }
  if (c.dem) { const all = layOut(c).strips; return all.length ? all.filter(near) : NONE }
  const s = -z, k = s < NEXT - 400 ? 0 : Math.max(1, Math.round((s - NEXT - 60) / EVERY) + 1), from = (k ? NEXT + (k - 1) * EVERY : FIRST) - ROAD_AT
  return s > from - room && s < from + STRIP.before + GAP_LEN + room ? generated(k, c).strips.filter(near) : NONE
}
// The road nearest to a point within `room` metres of its middle: { road, d: metres off its middle, y: how high it lies, m: 0..1 how much
// of a road it is (they run out at their ends), tx, tz: the way it goes, u: the same as d, but below 0 on its uphill side }.
export function roadAt(x, z, c, room = 56) {
  if (!has(c)) return null
  let best = null
  const take = (r, i) => {
    const a = r.pts[i - 1], b = r.pts[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz, t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / l2))
    const px = x - a.x - dx * t, pz = z - a.z - dz * t, d = Math.sqrt(px * px + pz * pz)
    if (d < room && (!best || d < best.d)) { const l = Math.sqrt(l2); best = { road: r, d, u: -(dx * pz - dz * px) / l, y: a.y + (b.y - a.y) * t, m: a.m + (b.m - a.m) * t, tx: dx / l, tz: dz / l } }
  }
  if (c.dem) {
    const list = layOut(c).cells.get(slot(Math.floor(x / CELL), Math.floor(z / CELL)))
    if (list) for (const [r, i] of list) take(r, i)
    return best
  }
  if (Math.abs(x) > FAR) return null
  const i = Math.floor((x + FAR) / STEP) + 1
  const one = (r) => { if (Math.abs(-z - r.s) < room + 14) for (let k = Math.max(1, i - 1); k <= Math.min(r.pts.length - 1, i + 1); k++) take(r, k) }
  const s = -z
  if (c.school) { for (const r of through(schoolPark(Math.floor(s / SCHOOL.every)), c, 's' + Math.floor(s / SCHOOL.every))) one(r); return best }
  if (Math.abs(s - FIRST) < room + 14) one(generated(0, c))
  else if (s > NEXT - room - 14) { const k = Math.max(1, Math.round((s - NEXT) / EVERY) + 1); if (Math.abs(s - NEXT - (k - 1) * EVERY) < room + 14) one(generated(k, c)) }
  else for (const p of parksOf(c)) for (const r of through(p, c, 'p')) one(r)
  return best
}
export const nearRoad = (x, z, c, room) => { const r = roadAt(x, z, c, ROAD_W + room); return !!r && r.m > 0 }

// The height of the ground with the road cut into it: a level bench, a ridge of ploughed snow along each side, and banks that
// run back into the hill, longer the further the road lies from the height the hill would have had.
export function roadHeight(h, x, z, c) {
  const r = roadAt(x, z, c)
  if (!r || r.m <= 0) return h
  const off = Math.abs(r.y - h), out = ROAD_HALF + 2 + (r.u < 0 ? Math.min(48, 2.2 * off) : Math.min(26, 1.1 * off)), w = smooth(out, ROAD_HALF, r.d) * r.m // easier above it, where you come down on to it
  return h + (r.y + roadTop(r.u) - h) * w
}
// is a stream at (x, z), standing at height y, under the bank of a road?
export const underRoad = (x, z, y, c) => roadHeight(y - BED, x, z, c) > y
// over a road from one side to the other: was it jumped?
export function clearedRoad(x0, z0, x1, z1, c) {
  for (const r of roadsNear((x0 + x1) / 2, (z0 + z1) / 2, c, 60)) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i], side = (x, z) => (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)
    const line = (x, z) => (x1 - x0) * (z - z0) - (z1 - z0) * (x - x0)
    if (a.m > 0.5 && side(x0, z0) * side(x1, z1) < 0 && line(a.x, a.z) * line(b.x, b.z) <= 0) {
      const off = (x, z) => Math.abs(side(x, z)) / Math.hypot(b.x - a.x, b.z - a.z)
      if (off(x0, z0) > ROAD_W && off(x1, z1) > ROAD_W) return true
    }
  }
  return false
}
