// Mountain roads and the road gaps over them (pure, no three.js). A road is a line of points cut into the hill as a level
// bench, ploughed down to the tarmac. Here and there along it a strip of hill has been shaped into a road gap: powder
// down to the edge of a massive cliff over the road, a small booter on the edge, and powder below, as wide and long as anyone could need.
// Each of those strips is a small terrain park of its own (park.js), so that it is drawn and kept clear as one.
// A generated mountain has a road across it every so often. A built-in resort has its real roads, from OpenStreetMap (see
// scripts/fetch-roads.mjs), and a gap over one only where the hill comes down to it with enough vertical and room to land. On any other
// real mountain they are laid along the contours where there is room for a gap: those are ours, not surveyed ones.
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
// (the ground asks for this several times at every point, so the list is written out)
const sameAs = (k, c) => k.dem === c.dem && k.resort === c.resort && k.seed === c.seed && k.relief === c.relief && k.place === c.place && k.park === c.park && k.school === c.school && k.slope === c.slope && k.bumpiness === c.bumpiness && k.cliffs === c.cliffs && k.features === c.features
const KEYS = ['dem', 'school', 'seed', 'slope', 'bumpiness', 'cliffs', 'park', 'place', 'resort', 'relief', 'features']
const fresh = (c) => { const k = { roads: new Map(), cells: null, strips: [] }; for (const q of KEYS) k[q] = c[q]; return k }
let kept = [fresh({})] // the last few mountains asked about, newest first: the maps and the far hills ask with settings of their own
function keptFor(c) {
  if (sameAs(kept[0], c) && kept[0].roads.size < 200) return kept[0]
  const k = kept.find((q) => sameAs(q, c) && q.roads.size < 200) || fresh(c)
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

// ---------- the real roads of a resort ----------
const DROP = 0.34, MOST = 8, APART = 340 // the least average pitch of a strip with a gap; the most gaps, and how far apart
const lengthOf = (pts) => pts.reduce((s, q, i) => (i ? s + Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z) : 0), 0)
// a point every STEP metres, with the corners rounded a little
function even(pts) {
  const out = [{ ...pts[0] }], n = Math.max(1, Math.round(lengthOf(pts) / STEP)), step = lengthOf(pts) / n
  let to = step, at = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], l = Math.hypot(b.x - a.x, b.z - a.z)
    while (to <= at + l + 1e-6 && out.length < n) { const t = (to - at) / (l || 1); out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }); to += step }
    at += l
  }
  out.push({ ...pts.at(-1) })
  return out.map((q, i) => (i && i < out.length - 1 ? { x: (out[i - 1].x + 2 * q.x + out[i + 1].x) / 4, z: (out[i - 1].z + 2 * q.z + out[i + 1].z) / 4 } : q))
}
function realRoads(c, K) {
  const { dem } = c, R = c.relief ?? 1, H = (x, z) => demHeight(dem, x, z) * R, on = (x, z) => c.resort.on?.(x, z) || 0
  const parks = parksOf(c), inPark = (x, z, r) => parks.some((p) => { const q = p.local(x, z); return q.a > -r && q.a < p.L + r && Math.abs(q.v) < p.hw + r })
  const L = STRIP.before + GAP_LEN, edge = Math.min(2800, (dem.size * dem.res) / 2 - 260) // no further off than you would ride
  const all = c.resort.roads.map((r) => ({ name: r.name, kind: r.kind, pts: even(r.pts), strips: [] })).filter((r) => r.pts.length > 3)
  // which squares each road goes through, to see what else would lie in the way of a landing
  const squares = new Map()
  all.forEach((r) => r.pts.forEach((q) => { const k = slot(Math.floor(q.x / CELL), Math.floor(q.z / CELL)); if (!squares.has(k)) squares.set(k, new Set()); squares.get(k).add(r) }))
  const found = []
  for (const r of all) for (let i = 5; i < r.pts.length - 5; i += 3) {
    const q = r.pts[i], a = r.pts[i - 4], b = r.pts[i + 4], l = Math.hypot(b.x - a.x, b.z - a.z)
    if (l < STEP * 7.4 || Math.abs(q.x) > edge || Math.abs(q.z) > edge) continue // not on a bend
    const e = 60, sx = (H(q.x + e, q.z) - H(q.x - e, q.z)) / (2 * e), sz = (H(q.x, q.z + e) - H(q.x, q.z - e)) / (2 * e), g = Math.hypot(sx, sz)
    if (g < 0.3 || g > 0.95) continue
    let dx = -(b.z - a.z) / l, dz = (b.x - a.x) / l
    if (dx * sx + dz * sz > 0) { dx = -dx; dz = -dz }
    if (-(dx * sx + dz * sz) / g < 0.82) continue // it has to run across the hill
    const x0 = q.x - dx * ROAD_AT, z0 = q.z - dz * ROAD_AT, at = (s, v) => [x0 + dx * s - dz * v, z0 + dz * s + dx * v]
    const a0 = -x0 * dx - z0 * dz, v0 = x0 * dz - z0 * dx
    if (a0 > -40 && a0 < L + 20 && Math.abs(v0) < STRIP.hw + 30) continue // not on top of where you start
    const top = H(...at(0, 0)), fall = (top - H(...at(L, 0))) / L
    if (fall < DROP || top - H(q.x, q.z) < ROAD_AT * 0.26) continue // enough vertical, and above the road too, to get the speed
    let cost = Math.hypot(q.x, q.z) / 180 + r.kind * 1.5 - fall * 6, prev = top, bad = false
    for (let j = 0; j <= 12 && !bad; j++) {
      const s = (L * j) / 12, y = H(...at(s, 0))
      if (j && y > prev - 1) bad = true
      prev = y
      cost += Math.abs(y - (top - fall * s)) / 6
      for (const v of [-STRIP.hw, 0, STRIP.hw]) {
        const [x, z] = at(s, v)
        cost += Math.abs(H(x, z) - y) / 12 + on(x, z) * 2
        if (on(x, z) > 0.7 || onStill(x, z, c, 12) || inPark(x, z, 60) || c.resort.solid?.(x, z, 12)) { bad = true; break }
        // another road, or this one again further down its bends: nobody is to land on it. A track is left under the snow there
        if (Math.abs(s - ROAD_AT) > 30) for (let u = -1; u <= 1; u++) for (let w = -1; w <= 1; w++) for (const o of squares.get(slot(Math.floor(x / CELL) + u, Math.floor(z / CELL) + w)) || [])
          if ((o === r || o.kind < 2) && o.pts.some((p) => Math.hypot(p.x - x, p.z - z) < 20)) bad = true
      }
    }
    if (!bad) found.push({ cost, r, x0, z0, dx, dz, mx: q.x, mz: q.z })
  }
  found.sort((a, b) => a.cost - b.cost)
  const strips = (K.strips = [])
  for (const f of found) {
    if (strips.length >= MOST) break
    if (strips.some((p) => Math.hypot(p.mx - f.mx, p.mz - f.mz) < APART)) continue
    const p = strip(f.x0, f.z0, f.dx, f.dz, c, dem)
    p.mx = f.mx; p.mz = f.mz
    strips.push(p)
    f.r.strips.push(p)
  }
  // Tracks lie under the snow in winter. Only the ones with a gap over them have been ploughed.
  K.lines = all.filter((r) => r.kind < 2 || r.strips.length)
  // Height comes from the place alone, so that roads which meet are level with each other: the hill, evened out round about.
  const level = (x, z) => { let y = H(x, z) * 2; for (const [u, v] of [[16, 0], [-16, 0], [0, 16], [0, -16], [11, 11], [11, -11], [-11, 11], [-11, -11]]) y += H(x + u, z + v); return y / 10 }
  const ends = new Map() // where roads meet, they do not run out
  for (const r of K.lines) for (const q of r.pts) { const k = slot(Math.round(q.x / 6), Math.round(q.z / 6)); ends.set(k, (ends.get(k) || 0) + 1) }
  const meets = (q) => { let n = 0; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) n += ends.get(slot(Math.round(q.x / 6) + u, Math.round(q.z / 6) + v)) || 0; return n > 1 }
  for (const r of K.lines) {
    for (const q of r.pts) {
      // straight and level through its own gap, and easing into that on either side
      let y = null, k = 0
      for (const p of r.strips) {
        const l = p.local(q.x, q.z), v = Math.abs(l.v)
        if (Math.abs(l.a - ROAD_AT) > 70 || v > p.hw + 100) continue
        const w = smooth(p.hw + 70, p.hw + 14, v), t = p.at(l.a + (ROAD_AT - l.a) * w, l.v)
        q.x = t.x; q.z = t.z; y = p.roads[0].y; k = smooth(p.hw + 100, p.hw + 18, v)
      }
      const h = level(q.x, q.z)
      q.y = y == null ? h : h + (y - h) * k
      // snowed over where a run, a park or another gap's landing goes across it, and it does not go through lakes and houses
      const own = (p) => { const l = p.local(q.x, q.z); return l.a > -12 && l.a < p.L + 12 && Math.abs(l.v) < p.hw + 12 }
      const off = on(q.x, q.z) > 0.3 || onStill(q.x, q.z, c, 8) || inPark(q.x, q.z, 34) || strips.some((p) => !r.strips.includes(p) && own(p)) || c.resort.solid?.(q.x, q.z, 4)
      q.m = off && !r.strips.some(own) ? 0 : 1
    }
    // it runs out under the snow over a few metres wherever it stops
    const n = r.pts.length, m = r.pts.map((q) => q.m)
    r.pts.forEach((q, i) => {
      for (let u = 1; u <= 3; u++) for (const o of [m[i - u], m[i + u]]) if (o === 0) q.m = Math.min(q.m, (u - 1) / 3)
      for (const [end, d] of [[r.pts[0], i], [r.pts[n - 1], n - 1 - i]]) if (d < 5 && !meets(end)) q.m = Math.min(q.m, d / 5)
    })
    // it stands clear of a stream, and comes back down to the hill on both sides of it. (Only what it is raised by is evened out: a real
    // road may be as steep as it likes.)
    const up = r.pts.map((q) => { const w = q.m > 0 && riverAt(q.x, q.z, c); return w && w.d < w.w + 9 ? Math.max(0, w.y + 1.5 - q.y) : 0 })
    for (let i = 1; i < n; i++) up[i] = Math.max(up[i], up[i - 1] - 1.2)
    for (let i = n - 2; i >= 0; i--) up[i] = Math.max(up[i], up[i + 1] - 1.2)
    r.pts.forEach((q, i) => (q.y += up[i]))
    const xs = r.pts.map((q) => q.x), zs = r.pts.map((q) => q.z)
    r.box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]
  }
  K.lines = K.lines.filter((r) => r.pts.some((q) => q.m > 0))
}

// ---------- real mountains ----------
const CELL = 32, REACH = 60, slot = (i, j) => (i + 32768) * 65536 + j + 32768
function layOut(c) {
  const K = keptFor(c)
  if (K.cells) return K
  K.cells = new Map()
  if (c.resort?.roads) { realRoads(c, K); index(K); return K }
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
  index(K)
  return K
}
// which pieces of road come within REACH metres of each square
function index(K) {
  for (const r of K.lines) for (let i = 1; i < r.pts.length; i++) {
    const a = r.pts[i - 1], b = r.pts[i], R = REACH
    if (a.m <= 0 && b.m <= 0) continue
    for (let u = Math.floor((Math.min(a.x, b.x) - R) / CELL); u <= Math.floor((Math.max(a.x, b.x) + R) / CELL); u++) for (let v = Math.floor((Math.min(a.z, b.z) - R) / CELL); v <= Math.floor((Math.max(a.z, b.z) + R) / CELL); v++) {
      const k = slot(u, v)
      if (!K.cells.has(k)) K.cells.set(k, [])
      K.cells.get(k).push([r, i])
    }
  }
}

// ---------- asking about them ----------
const has = (c) => !!c.park && (c.dem ? !!c.dem.data : true)
// Every road, and every strip, within `room` metres of a point.
export function roadsNear(x, z, c, room = 0) {
  if (!has(c)) return []
  if (!c.dem) return rolling(x, z, c, room)
  const R = room + 20
  return layOut(c).lines.filter((r) => !(r.box && (x < r.box[0] - R || x > r.box[1] + R || z < r.box[2] - R || z > r.box[3] + R)) && r.pts.some((q) => Math.abs(q.x - x) < room + 20 && Math.abs(q.z - z) < room + 20))
}
const NONE = []
export function stripsNear(x, z, c, room = 0) {
  if (!has(c) || c.school) return NONE
  const near = (p) => { const u = x - p.x0, w = z - p.z0, a = u * p.dx + w * p.dz, v = w * p.dx - u * p.dz; return a > -room && a < p.L + room && Math.abs(v) < p.hw + room }
  if (c.dem) {
    let out = NONE // nearly always: so nothing is made until there is one
    for (const p of layOut(c).strips) if (near(p)) { if (out === NONE) out = []; out.push(p) }
    return out
  }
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
const cutInto = (h, r) => {
  const off = Math.abs(r.y - h), out = ROAD_HALF + 2 + (r.u < 0 ? Math.min(48, 2.2 * off) : Math.min(26, 1.1 * off)) // easier above it, where you come down on to it
  return smooth(out, ROAD_HALF, r.d) * r.m
}
export function roadHeight(h, x, z, c) {
  if (c.dem && c.resort?.roads) return manyRoads(h, x, z, c)
  const r = roadAt(x, z, c)
  return !r || r.m <= 0 ? h : h + (r.y + roadTop(r.u) - h) * cutInto(h, r)
}
// Real roads meet, and wind back above themselves. Each bend and each road counts by how near it is, so the bank between two of them
// goes evenly from one to the other, and where they meet they are one.
function manyRoads(h, x, z, c) {
  if (!has(c)) return h
  const list = layOut(c).cells.get(slot(Math.floor(x / CELL), Math.floor(z / CELL)))
  if (!list) return h
  let sum = 0, all = 0, most = 0, run = null, road = null, last = -9
  const count = () => {
    if (!run || run.d >= REACH) return
    const a = run.a, b = run.b, l = Math.sqrt(run.l2), t = run.t
    const r = { d: run.d, u: -((b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x)) / l, y: a.y + (b.y - a.y) * t, m: a.m + (b.m - a.m) * t }
    if (r.m <= 0) return
    const w = cutInto(h, r)
    if (w <= 0) return
    const near = w / (0.002 + smooth(ROAD_HALF - 0.5, ROAD_HALF + 14, r.d))
    sum += near * (r.y + roadTop(r.u) - h); all += near; most = Math.max(most, w)
  }
  let falling = true, prev = Infinity
  for (const [r, i] of list) {
    const a = r.pts[i - 1], b = r.pts[i], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / l2)), px = x - a.x - dx * t, pz = z - a.z - dz * t, d = Math.sqrt(px * px + pz * pz)
    // along one road, every time it comes nearer and goes away again is a bend of its own
    if (r !== road || i !== last + 1) { count(); run = null; falling = true; prev = Infinity }
    else if (!falling && d < prev - 1e-9) { count(); run = null; falling = true }
    if (d > prev) falling = false
    if (!run || d < run.d) run = { a, b, t, d, l2 }
    road = r; last = i; prev = d
  }
  count()
  return all ? h + (sum / all) * most : h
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
