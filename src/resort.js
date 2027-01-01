import { demHeight, lonLatToTile } from './dem.js'
import { FAMOUS } from './places.js'
import { planLifts, solidsOf, distTo } from './lifts.js'
import { planParties, partySolids } from './party.js'
import { onStill } from './still.js'
import { planDrifts, DRIFT } from './roofs.js'

// A resort's real runs, lifts and terrain parks, from OpenStreetMap (downloaded by scripts/fetch-resorts.mjs). Runs are
// cut through the trees, clear of boulders and rock, and the easier ones are groomed. Pure, so it can be tested.
const KM_LAT = 110574 // metres in a degree of latitude, as used when the file was written
const CELL = 6, FADE = 14
const HALF = { novice: 16, easy: 16, intermediate: 15, advanced: 13, expert: 12, freeride: 14, extreme: 12 } // half a run's width, metres
export const RUN_COLOR = { novice: '#2fa84f', easy: '#2fa84f', intermediate: '#2b6fe0', advanced: '#15171c', expert: '#15171c', freeride: '#ff7a3d', extreme: '#15171c' }
export const runColor = (d) => RUN_COLOR[d] || '#5b6b82'
export const RUN_WORD = { novice: 'beginner', easy: 'green', intermediate: 'blue', advanced: 'black', expert: 'double black', freeride: 'freeride', extreme: 'extreme' }

export function unpack(p) {
  const out = []
  let x = 0, z = 0
  for (let i = 0; i < p.length; i += 2) out.push({ x: (x += p[i]), z: (z += p[i + 1]) })
  return out
}
export const toLatLon = (place, q) => [place.lat - q.z / KM_LAT, place.lon + q.x / (111320 * Math.cos((place.lat * Math.PI) / 180))]
export const lengthOf = (pts) => pts.reduce((s, q, i) => (i ? s + Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z) : 0), 0)
const extent = (pts) => {
  const xs = pts.map((q) => q.x), zs = pts.map((q) => q.z)
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, z: (Math.min(...zs) + Math.max(...zs)) / 2, size: Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) }
}

// The runs worth offering as a start: one entry a name, the longest piece of it, longest first.
export function namedRuns(data) {
  const by = new Map()
  for (const r of data?.runs || []) {
    if (!r.n || r.a) continue
    const len = lengthOf(unpack(r.p)), had = by.get(r.n)
    if (len > 60 && (!had || len > had.len)) by.set(r.n, { name: r.n, d: r.d, len })
  }
  return [...by.values()].sort((a, b) => b.len - a.len)
}

// Terrain parks: where the map has them, each lies there under its own name. A place whose parks nobody has mapped keeps
// the ones listed for it. Pieces with one name are
// one park, unless they are well apart. Listed ones that nobody has mapped fill up the number.
// mapped as snow parks, but not what anyone would call a terrain park: race and cross courses, adventure trails, plain runs
const NOT_PARK = /cross|\bx\b|rider x|slalom|bosses|\bsaut\b|ballet|speed|movie|aventure|adventure|glade|fun ?ride|fun ?slope|natural canyon|powder bowl|^\d+$|^(sissy schuss|curé deslauriers|promenade|alpine|dernier cri bas|mitik)$/i
const plain = (s) => s.toLowerCase().replace(/terrain|snow ?park|park|pipe|[^\p{L}\d]/gu, '')
const alike = (a, b) => { const p = plain(a), q = plain(b); return /pipe/i.test(a) === /pipe/i.test(b) && (p === q || (p.length > 3 && q.includes(p)) || (q.length > 3 && p.includes(q))) }
const sameName = (a, b) => alike(a, b) || (/^freeway/i.test(a) && /^freeway/i.test(b))
export function parkDefs(place, data) {
  const listed = place?.parks || []
  const by = new Map()
  for (const k of data?.parks || []) {
    if (NOT_PARK.test(k.n)) continue
    const e = extent(unpack(k.p)), first = k.n || listed[by.size]?.name || 'Terrain park'
    let name = first
    for (let i = 2; by.has(name) && Math.hypot(by.get(name).at.x - e.x, by.get(name).at.z - e.z) > 90 + (by.get(name).at.size + e.size) / 2; i++) name = `${first} ${i}`
    const had = by.get(name)
    if (!had || e.size > had.at.size) by.set(name, { name, at: e })
  }
  const real = [...by.values()].sort((a, b) => b.at.size - a.at.size).slice(0, 4).map((k) => ({
    name: k.name, at: { x: k.at.x, z: k.at.z },
    size: k.at.size > 520 ? 4 : k.at.size > 320 || /super ?pipe/i.test(k.name) ? 3 : k.at.size > 170 ? 2 : 1,
    pipe: /pipe/i.test(k.name),
  }))
  if (!real.length) return listed
  // one we know of already is at least as big as we have it down for, however little of it was drawn on the map
  for (const r of real) {
    const l = listed.find((p) => sameName(p.name, r.name))
    if (l) Object.assign(r, { size: Math.max(r.size, l.size), pipe: r.pipe || l.pipe })
  }
  if (listed.some((p) => p.pipe) && !real.some((p) => p.pipe)) real[0].pipe = true
  const more = listed.filter((p) => !real.some((q) => sameName(q.name, p.name))), known = FAMOUS[place?.name] || []
  return [...real, ...more.filter((p, i) => known.includes(p.name) || i < listed.length - real.length)]
}

// The resort on a loaded mountain. World metres: +x east, +z south, origin at the pick.
export function layResort(data, place, dem) {
  if (!data) return null
  const t = lonLatToTile(place.lon, place.lat, dem.z)
  const big = dem.big || 1
  const ox = (t.x * 256 - dem.gx) * dem.res, oz = (t.y * 256 - dem.gy) * dem.res
  const x0 = -dem.px0 * dem.res, z0 = -dem.pz0 * dem.res, n = Math.ceil((dem.size * dem.res) / CELL)
  const near = new Uint8Array(n * n), id = new Uint16Array(n * n) // how much of a run is here, and which
  const inside = (q) => { const i = (q.x - x0) / CELL, j = (q.z - z0) / CELL; return i > 2 && j > 2 && i < n - 3 && j < n - 3 }
  const place1 = (list) => (list || []).map((e) => ({ name: e.n, d: e.d, kind: e.k, area: !!e.a, pts: unpack(e.p).map((q) => ({ x: q.x * big + ox, z: q.z * big + oz })).filter(inside) })).filter((e) => e.pts.length > 1)
  const H = (q) => demHeight(dem, q.x, q.z)
  const put = (i, j, w, k) => {
    if (i < 0 || j < 0 || i >= n || j >= n) return
    const o = j * n + i, v = Math.round(255 * Math.min(1, w))
    if (v > near[o]) { near[o] = v; id[o] = k + 1 }
  }
  const runs = place1(data.runs)
  runs.forEach((r, k) => {
    const hw = HALF[r.d] || 14
    if (r.area) fill(r.pts, (i, j) => put(i, j, 1, k), x0, z0)
    else if (H(r.pts[0]) < H(r.pts[r.pts.length - 1])) r.pts.reverse() // drawn from the bottom up
    r.len = lengthOf(r.pts)
    r.drop = H(r.pts[0]) - H(r.pts[r.pts.length - 1])
    r.groomed = r.d === 'novice' || r.d === 'easy' || r.d === 'intermediate'
    for (let s = 1; s < r.pts.length; s++) {
      const a = r.pts[s - 1], b = r.pts[s], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1, R = hw + FADE
      const lo = (p, q, o) => Math.floor((Math.min(p, q) - R - o) / CELL), hi = (p, q, o) => Math.ceil((Math.max(p, q) + R - o) / CELL)
      for (let j = lo(a.z, b.z, z0); j <= hi(a.z, b.z, z0); j++) for (let i = lo(a.x, b.x, x0); i <= hi(a.x, b.x, x0); i++) {
        const px = x0 + i * CELL - a.x, pz = z0 + j * CELL - a.z, u = Math.min(1, Math.max(0, (px * dx + pz * dz) / l2))
        const d = Math.hypot(px - u * dx, pz - u * dz)
        if (d < R) put(i, j, (R - d) / FADE, k)
      }
    }
  })
  const out = { runs, lifts: place1(data.lifts), parks: parkDefs(place, data).map((p) => (p.at ? { ...p, at: { x: p.at.x * big + ox, z: p.at.z * big + oz } } : p)) }
  out.blue = blueGrade(runs, H) * big // as it really is
  // 1 on a run and right beside it .. 0 some 50 m away: a wild mountainside eases into a run instead of ending at its edge
  const M = 4, m = Math.ceil(n / M), far = new Float32Array(m * m).fill(99)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (near[j * n + i] > 60) far[Math.floor(j / M) * m + Math.floor(i / M)] = 0
  const least = (o, q, d) => { if (far[q] + d < far[o]) far[o] = far[q] + d }
  for (let j = 1; j < m; j++) for (let i = 1; i < m - 1; i++) { const o = j * m + i; least(o, o - 1, 1); least(o, o - m, 1); least(o, o - m - 1, 1.41); least(o, o - m + 1, 1.41) }
  for (let j = m - 2; j >= 0; j--) for (let i = m - 2; i > 0; i--) { const o = j * m + i; least(o, o + 1, 1); least(o, o + m, 1); least(o, o + m + 1, 1.41); least(o, o + m - 1, 1.41) }
  out.by = (x, z) => {
    const u = (x - x0) / (CELL * M) - 0.5, v = (z - z0) / (CELL * M) - 0.5, i = Math.floor(u), j = Math.floor(v)
    if (i < 0 || j < 0 || i > m - 2 || j > m - 2) return 0
    const o = j * m + i, f = u - i, g = v - j
    const d = (far[o] * (1 - f) + far[o + 1] * f) * (1 - g) + (far[o + m] * (1 - f) + far[o + m + 1] * f) * g
    const t = Math.min(1, Math.max(0, (2.4 - d) / 1.9))
    return t * t * (3 - 2 * t)
  }
  // 0 off the runs .. 1 on one, easing over the last few metres
  out.on = (x, z) => {
    const u = (x - x0) / CELL, v = (z - z0) / CELL, i = Math.floor(u), j = Math.floor(v)
    if (i < 0 || j < 0 || i > n - 2 || j > n - 2) return 0
    const o = j * n + i, a = near[o], b = near[o + 1], c = near[o + n], d = near[o + n + 1]
    if (!(a | b | c | d)) return 0
    const f = u - i, g = v - j
    return ((a * (1 - f) + b * f) * (1 - g) + (c * (1 - f) + d * f) * g) / 255
  }
  out.at = (x, z) => {
    const i = Math.round((x - x0) / CELL), j = Math.round((z - z0) / CELL), o = j * n + i
    return i < 0 || j < 0 || i >= n || j >= n || near[o] < 200 ? null : runs[id[o] - 1]
  }
  // does a run come within r of here
  out.touches = (x, z, r) => {
    for (let a = -r; a <= r; a += CELL * 2) for (let b = -r; b <= r; b += CELL * 2) if (a * a + b * b <= r * r && out.on(x + a, z + b) > 0.3) return true
    return false
  }
  // what is built on it: lifts, chalets and power lines. Their lines are cut through the trees, and all of it is solid
  const B = data.builds || [], real = {
    builds: Array.from({ length: Math.floor(B.length / 6) }, (_, i) => ({ x: B[i * 6] * big + ox, z: B[i * 6 + 1] * big + oz, w: B[i * 6 + 2] * big, d: B[i * 6 + 3] * big, turn: (B[i * 6 + 4] * Math.PI) / 180, kind: B[i * 6 + 5] })).filter(inside),
    power: (data.power || []).map((p) => ({ pts: unpack(p.p).map((q) => ({ x: q.x * big + ox, z: q.z * big + oz })).filter(inside), big: p.k === 1 })).filter((p) => p.pts.length > 1),
  }
  // the roads round it, cut where they leave the loaded map. null where none were ever downloaded
  out.roads = data.roads ? data.roads.flatMap((r) => {
    const pieces = [[]]
    for (const q of unpack(r.p)) { const w = { x: q.x * big + ox, z: q.z * big + oz }; if (inside(w)) pieces.at(-1).push(w); else if (pieces.at(-1).length) pieces.push([]) }
    return pieces.filter((pts) => pts.length > 1).map((pts) => ({ name: r.n, kind: r.k, pts }))
  }) : null
  const wet = (x, z, r = 4) => onStill(x, z, { dem }, r) // nothing of ours is built on a lake
  const plan = planLifts(out.lifts, H, (x, z) => (wet(x, z) ? 1 : out.on(x, z)), real), cut = new Uint8Array(n * n)
  const swath = (a, b, R) => {
    const dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1
    for (let j = Math.floor((Math.min(a.z, b.z) - R - z0) / CELL); j <= Math.ceil((Math.max(a.z, b.z) + R - z0) / CELL); j++) for (let i = Math.floor((Math.min(a.x, b.x) - R - x0) / CELL); i <= Math.ceil((Math.max(a.x, b.x) + R - x0) / CELL); i++) {
      if (i < 0 || j < 0 || i >= n || j >= n) continue
      const px = x0 + i * CELL - a.x, pz = z0 + j * CELL - a.z, u = Math.min(1, Math.max(0, (px * dx + pz * dz) / l2))
      if (Math.hypot(px - u * dx, pz - u * dz) < R) cut[j * n + i] = 1
    }
  }
  for (const l of plan.lifts) for (let i = 1; i < l.pts.length; i++) swath(l.pts[i - 1], l.pts[i], l.spec.swath)
  for (const p of plan.power) for (let i = 1; i < p.pts.length; i++) swath(p.pts[i - 1], p.pts[i], p.big ? 14 : 5)
  // a party outside some of the buildings, kept off the runs, the lift lines and the neighbours
  const roomy = (x, z, r, own) => !wet(x, z, r) && !out.touches(x, z, r) && plan.chalets.every((k) => k === own || Math.hypot(k.x - x, k.z - z) > k.r + r) &&
    plan.lifts.every((l) => l.pts.every((q, i) => !i || distTo(l.pts[i - 1], q, x, z) > r + l.spec.swath * 0.6)) && plan.power.every((l) => l.pts.every((q) => Math.hypot(q.x - x, q.z - z) > r + 1))
  const tilt = (x, z) => Math.hypot(H({ x: x + 12, z }) - H({ x: x - 12, z }), H({ x, z: z + 12 }) - H({ x, z: z - 12 })) / 24
  plan.parties = planParties(plan.chalets, roomy, tilt)
  // a drift up to the roof of each house that has room for one behind it or beside it
  const drifts = planDrifts(plan.chalets, H, (x, z, r, own) => roomy(x, z, r, own) && plan.parties.every((p) => Math.hypot(p.x - x, p.z - z) > p.r + r)), laid = new Uint16Array(n * n)
  drifts.forEach((d, i) => {
    const end = { x: d.x + d.nx * DRIFT, z: d.z + d.nz * DRIFT }, R = d.crown + 11, back = { x: d.x - d.nx * 2, z: d.z - d.nz * 2 }
    swath(back, end, d.crown + 6)
    for (let a = Math.floor((Math.min(back.z, end.z) - R - z0) / CELL); a <= Math.ceil((Math.max(back.z, end.z) + R - z0) / CELL); a++) for (let b = Math.floor((Math.min(back.x, end.x) - R - x0) / CELL); b <= Math.ceil((Math.max(back.x, end.x) + R - x0) / CELL); b++)
      if (a >= 0 && b >= 0 && a < n && b < n && !laid[a * n + b]) laid[a * n + b] = i + 1
  })
  out.drifts = drifts
  // the drift that reaches (x, z), if any
  out.drift = (x, z) => {
    const i = Math.floor((x - x0) / CELL + 0.5), j = Math.floor((z - z0) / CELL + 0.5), d = i >= 0 && j >= 0 && i < n && j < n ? laid[j * n + i] : 0
    return d && out.chalets.includes(drifts[d - 1].house) ? drifts[d - 1] : null
  }
  for (const k of plan.chalets) swath(k, k, k.r + 7)
  for (const k of plan.parties) swath(k, k, k.r + 2)
  Object.assign(out, plan)
  // is this where a lift, a power line or a building has had the trees cleared
  out.under = (x, z) => {
    const i = Math.round((x - x0) / CELL), j = Math.round((z - z0) / CELL)
    return i >= 0 && j >= 0 && i < n && j < n && cut[j * n + i] === 1
  }
  const BLOCK = 24, slot = (x, z) => (Math.floor(x / BLOCK) + 32768) * 65536 + Math.floor(z / BLOCK) + 32768
  let blocks
  const settle = () => {
  blocks = new Map()
  for (const s of [...solidsOf(out), ...partySolids(out.parties).map((q) => ({ ...q, party: true }))]) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
    const k = slot(s.x + a * BLOCK, s.z + b * BLOCK)
    if (!blocks.has(k)) blocks.set(k, [])
    blocks.get(k).push(s)
  }
  }
  settle()
  // takes down whatever stands where inside(x, z, r) says it may not: houses, poles and parties, not the lifts
  out.clear = (inside) => {
    out.chalets = plan.chalets.filter((k) => !inside(k.x, k.z, k.r))
    out.parties = plan.parties.filter((k) => !inside(k.x, k.z, k.r) && out.chalets.includes(k.house))
    out.power = plan.power.map((l) => ({ ...l, pts: l.pts.filter((q) => !inside(q.x, q.z, 1)) })).filter((l) => l.pts.length > 1)
    settle()
  }
  // out.quiet: the parties are switched off
  // the tower, pole or building within `reach` of (x, z), or null
  out.solid = (x, z, reach) => {
    for (const s of blocks.get(slot(x, z)) || []) if (Math.hypot(x - s.x, z - s.z) < s.r + reach && !(s.party && out.quiet)) return s
    return null
  }
  out.find = (name) => runs.filter((r) => r.name === name && !r.area).sort((a, b) => b.len - a.len)[0] || null
  out.longest = runs.reduce((m, r) => (!r.area && r.len > m ? r.len : m), 0)
  return out
}
// every cell inside a polygon
function fill(pts, put, x0, z0) {
  const zs = pts.map((q) => q.z)
  for (let j = Math.ceil((Math.min(...zs) - z0) / CELL); j <= (Math.max(...zs) - z0) / CELL; j++) {
    const z = z0 + j * CELL, xs = []
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length]
      if (a.z > z !== b.z > z) xs.push(a.x + ((z - a.z) / (b.z - a.z)) * (b.x - a.x))
    })
    xs.sort((a, b) => a - b)
    for (let k = 0; k + 1 < xs.length; k += 2) for (let i = Math.ceil((xs[k] - x0) / CELL); i <= (xs[k + 1] - x0) / CELL; i++) put(i, j)
  }
}

// How long the ride down from a point is: straight down the fall line until it runs out.
export function fallLine(dem, x = 0, z = 0) {
  let len = 0
  const e = dem.res * 1.5, step = 25, top = demHeight(dem, x, z)
  let flat = 0, y = top
  while (len < 9000 && flat < 4) {
    const gx = (demHeight(dem, x + e, z) - demHeight(dem, x - e, z)) / (2 * e), gz = (demHeight(dem, x, z + e) - demHeight(dem, x, z - e)) / (2 * e), g = Math.hypot(gx, gz)
    if (g < 1e-4) break
    x -= (gx / g) * step
    z -= (gz / g) * step
    const now = demHeight(dem, x, z)
    flat = y - now < step * 0.04 ? flat + 1 : 0
    y = now
    len += step
  }
  return { len: Math.max(0, len - flat * step), drop: top - y }
}
// How much to stretch a real mountain's height. A long run is ridden at its true scale; a short hill, over in half a
// minute, is made up to 1.6 times taller so there is something to it.
export const reliefFor = (length) => Math.round((1.6 - 0.6 * Math.min(1, Math.max(0, (length - 250) / 2250))) * 100) / 100

// How steep this resort's blue runs really are: the middle grade of all of them, 60 m at a time. 0 with none to go by.
function blueGrade(runs, H) {
  const g = []
  for (const r of runs) {
    if (r.d !== 'intermediate' || r.area) continue
    let len = 0, from = r.pts[0]
    for (let i = 1; i < r.pts.length; i++) {
      len += Math.hypot(r.pts[i].x - r.pts[i - 1].x, r.pts[i].z - r.pts[i - 1].z)
      if (len < 60) continue
      g.push((H(from) - H(r.pts[i])) / len)
      from = r.pts[i]
      len = 0
    }
  }
  return g.length < 5 ? 0 : g.sort((a, b) => a - b)[g.length >> 1]
}
// A blue is meant to be 25 to 40 percent, but on the map most are far flatter. So a resort is made as much steeper, all of
// it together, as it takes for its middle blue to be a proper one: greens stay below it and blacks above. The limit keeps a
// nearly flat hill from turning into a wall. Without blue runs the height goes by the length of the ride.
export const BLUE = 0.4
export const steepFor = (blue, length) => (blue > 0 ? Math.round(Math.min(2.5, Math.max(1, BLUE / blue)) * 100) / 100 : reliefFor(length))

// Follows you down a named run and says when you have ridden it.
export class RunWatch {
  constructor() {
    this.run = null
    this.from = this.to = 0
  }
  update(resort, x, z) {
    let r = resort?.at(x, z)
    if (r && this.run && this.along(this.run, x, z).d < 14) r = this.run // where runs cross, stay on yours
    this.on = r || null
    if (r && r !== this.run && r.name && !r.area && !(this.run?.name === r.name)) {
      this.start(r, x, z)
      return { entered: r }
    }
    if (!this.run) return null
    if (r === this.run) this.to = Math.max(this.to, this.along(r, x, z).at)
    const part = (this.to - this.from) / this.run.len
    if (!this.done && part > 0.8) {
      this.done = true
      return { finished: this.run }
    }
    return null
  }
  start(r, x, z) {
    this.run = this.on = r
    this.from = this.to = this.along(r, x, z).at
    this.done = false
  }
  // the nearest point of a run: how far down it, and how far off it
  along(r, x, z) {
    let best = Infinity, at = 0, s = 0
    for (let i = 1; i < r.pts.length; i++) {
      const a = r.pts[i - 1], b = r.pts[i], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1
      const u = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (l * l)))
      const d = Math.hypot(x - a.x - u * dx, z - a.z - u * dz)
      if (d < best) { best = d; at = s + u * l }
      s += l
    }
    return { at, d: best }
  }
}
