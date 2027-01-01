// The apexes: steep pyramids of rock and snow at the tops of the mountains, with sharp ridges running down from the point and
// hollow faces between them. (Pure, no three.js.) On a real mountain they stand on its own summits, which an elevation map
// with a point every ten metres has worn round. On a generated one they stand to both sides of the way down.
import { hash2, fbm, procBase } from './terrain.js'
import { alpineAt } from './alpine.js'
import { parksOf } from './park.js'

const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const KEYS = ['dem', 'seed', 'school', 'features', 'park', 'place', 'resort', 'relief']
let kept = null

// x, z: the point. A: metres it rises over the hill. R: how far out its ridges run. arms: which way each of them goes
function horn(x, z, A, R, seed) {
  const n = 3 + Math.floor(hash2(Math.round(x), Math.round(z), seed + 900) * 2.3), turn = hash2(Math.round(x), Math.round(z), seed + 901) * TAU
  return { x, z, A, R, arms: Array.from({ length: n }, (_, i) => turn + ((i + 0.5 * (hash2(i, Math.round(x + z), seed + 902) - 0.5)) / n) * TAU) }
}
function onSummits(c) {
  const { dem } = c, n = dem.size, d = dem.data, out = [], rel = c.relief ?? 1, parks = parksOf(c)
  if (!d || n < 64) return out
  const W = Math.round(140 / dem.res), ring = Math.round(150 / dem.res), step = Math.max(1, Math.round(22 / dem.res)), found = []
  for (let j = W; j < n - W; j++) for (let i = W; i < n - W; i++) {
    const o = j * n + i, h = d[o]
    if (h <= d[o - 1] || h < d[o + 1] || h <= d[o - n] || h < d[o + n]) continue
    let top = true, t = 0
    for (let v = -W; v <= W && top; v += step) for (let u = -W; u <= W; u += step) if (d[o + v * n + u] > h) { top = false; break }
    if (!top) continue
    for (let k = 0; k < 16; k++) t += d[o + Math.round(Math.sin((k / 16) * TAU) * ring) * n + Math.round(Math.cos((k / 16) * TAU) * ring)]
    found.push({ x: (i - dem.px0) * dem.res, z: (j - dem.pz0) * dem.res, drop: (h - t / 16) * rel })
  }
  for (const { x, z, drop } of found) {
    if (drop < 22 || Math.hypot(x, z) < 190 || alpineAt(x, z, c) < 0.5) continue // a swell, where you start, or down in the trees
    if (c.resort?.touches?.(x, z, 70) || c.resort?.solid?.(x, z, 45)) continue // there is a run or a lift up there
    if (parks.some((p) => { const q = p.local(x, z); return q.a > -130 && q.a < p.L + 130 && Math.abs(q.v) < p.hw + 130 })) continue
    out.push(horn(x, z, clamp(drop * 0.95, 36, 95), clamp(64 + drop * 0.5, 84, 124), c.seed || 0))
  }
  return out
}
const ROW = 700, FIRST = -270 // metres down the mountain between them; the first one stands over the start
function row(k, c) {
  const s = FIRST + k * ROW, out = []
  for (const side of k ? [-1, 1] : [hash2(3, 1, c.seed + 905) < 0.5 ? -1 : 1]) {
    const r = (i) => hash2(k * 2 + (side > 0 ? 1 : 0), i, c.seed + 906), x = side * (k ? 235 + 60 * r(1) : 95), z = -(s + (k ? 120 * (r(2) - 0.5) : 0))
    if ((k && r(3) < 0.12) || alpineAt(x, z, c) < 0.8) continue
    const pitch = (procBase(x, z + 110, c) - procBase(x, z, c)) / 110 // the steeper the hill behind it, the taller it has to be to stand clear of it
    out.push(horn(x, z, (84 + 30 * r(4)) * clamp(pitch / 0.85, 1, 1.7), 112 + 16 * r(5), c.seed))
  }
  return out
}
export function hornsNear(x, z, c, room = 0) {
  if (c.school || !((c.features ?? 0) > 0)) return []
  if (!kept || KEYS.some((k) => kept[k] !== c[k])) {
    kept = { rows: new Map() }
    for (const k of KEYS) kept[k] = c[k]
    if (c.dem) { kept.all = []; kept.all = onSummits(c) }
  }
  let list = kept.all
  if (!list) {
    const k = Math.round((-z - FIRST) / ROW)
    list = []
    for (let i = Math.max(0, k - 1); i <= k + 1; i++) { if (!kept.rows.has(i)) kept.rows.set(i, row(i, c)); list.push(...kept.rows.get(i)) }
  }
  return list.filter((h) => Math.abs(x - h.x) < h.R + room && Math.abs(z - h.z) < h.R + room)
}

// the ridge of a peak nearest to the direction a: how many radians round from it that is
function offRidge(h, a) {
  let off = 9
  for (const q of h.arms) { const e = Math.atan2(Math.sin(a - q), Math.cos(a - q)); if (Math.abs(e) < Math.abs(off)) off = e }
  return off
}
const EDGE = 4 // metres: the cornice along each of its ridges
// The cornice on the ridges of a peak at (x, z): { d, ex, ez, H }, as in relief.js. Null when there is none.
export function hornLip(x, z, c) {
  for (const h of hornsNear(x, z, c)) {
    const dx = x - h.x, dz = z - h.z, r = Math.hypot(dx, dz)
    if (r >= h.R || r < 2) continue
    const d = offRidge(h, Math.atan2(dz, dx)) * r, H = EDGE * Math.min(1, (1 - r / h.R) * 4) * smooth(2, 16, r)
    if (d > -9 && d < LEE + 3 && H > 0.4) return { d, ex: -dz / r, ez: dx / r, H }
  }
  return null
}

// Metres one adds at (x, z).
export function hornAdd(x, z, c, coarse = false) {
  let add = 0
  for (const h of hornsNear(x, z, c)) {
    const dx = x - h.x, dz = z - h.z, r = Math.hypot(dx, dz)
    if (r >= h.R) continue
    const a = Math.atan2(dz, dx), gap = Math.PI / h.arms.length, off = offRidge(h, a)
    const e = Math.max(0, 1 - Math.abs(off) / (gap * 1.15)), out = h.R * (0.56 + 0.44 * e)
    if (r >= out) continue
    const t = 1 - r / out
    let y = h.A * Math.pow(t, 1.4)
    if (!coarse) {
      const s = off * r, body = Math.min(1, t * 4) * smooth(2, 16, r)
      // broken towers along the ridges, and runnels down the faces
      y += body * (4.5 * smooth(9, 1, Math.abs(s)) * smooth(0.45, 0.65, fbm(x * 0.09 + 5, z * 0.09, c.seed + 911, 2)) + 3.2 * (1 - e) * (fbm(a * 7 + h.x, r * 0.012, c.seed + 912, 2) - 0.5))
      y += body * lip(s, EDGE) // and a cornice along one side of each
    }
    add = Math.max(add, y)
  }
  return add
}
// A cornice H metres high: the wind packs snow up the side it blows on and out over the edge, and the lee side (d above 0) falls sheer
// from the lip. LEE: any sheerer and it comes out as saw teeth where the crest crosses the grid at an angle
export const LEE = 3.2
const BACK = -22
export const lip = (d, H) => (d <= BACK || d >= LEE ? 0 : d <= 0 ? H * Math.pow(smooth(BACK, 0, d), 1.8) : H * (1 - smooth(0, LEE, d)))
