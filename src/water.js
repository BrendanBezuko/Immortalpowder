// Streams and rivers (pure, no three.js). On a real mountain the water goes where it really would: every spot drains to its
// lowest neighbour, and where enough of the mountain has come together there is a stream, further down a river. A generated
// mountain has creeks winding down through its forests. Above the trees it is all under the snow.
import { fbm, hash2, procBase } from './terrain.js'
import { gnarl, streamEdge, streamAmp } from './gnarl.js'
import { demHeight } from './dem.js'
import { stillOf, stillAt, onStill } from './still.js'
import { underRoad } from './roads.js'
import { SHOULDER, EVERY, LONG, alpineAt } from './alpine.js'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const STREAM = 0.22 // square km of mountain it takes to feed one
const CELL = 48, REACH = 62 // metres either side of the water that know about it

// ---------- what each stretch of it is like ----------
// All read off the place itself, so the ground, the water drawn on it and the snow beside it always agree.
const clamp01 = (v) => Math.min(1, Math.max(0, v))
const seedOf = (c) => (c.dem ? 0 : c.seed ?? 0)
// 1 where it has cut down between steep banks, 0 where it runs level with the ground beside it
export const gorgeAt = (x, z, c) => smooth(0.5, 0.66, fbm(x * 0.011, z * 0.011, seedOf(c) + 71, 2))
// which bank the current is cutting into: 1 the left one looking downstream, -1 the right
const leanAt = (x, z, c) => smooth(0.36, 0.64, fbm(x * 0.021 + 50, z * 0.021, seedOf(c) + 72, 2)) * 2 - 1
// how far a sheet of snow-covered ice has grown out from the banks: 0 none, 1 right across
export const coverAt = (x, z, c) => smooth(0.52, 0.72, fbm(x * 0.017 + 9, z * 0.017, seedOf(c) + 73, 2))
// pools and narrows: what to multiply the width by
const poolAt = (x, z, seed) => 0.72 + 0.62 * fbm(x * 0.031, z * 0.031 + 20, seed + 74, 2)
// Water lies in the lowest of the ground across it. Its level is set by the lower of its two banks, not by its middle, and
// between one point and the next it never stands above a dip, so no edge of it is ever left hanging over a slope.
// ground(x, z): the mountain before the water cut into it. pts: { x, z, y, w }, from the top down. drop: the least it falls.
function seat(pts, ground, drop) {
  const low = (x, z, ux, uz, w) => {
    const k = w + streamAmp(w) + 1.2
    return Math.min(ground(x, z), ground(x - uz * k, z + ux * k), ground(x + uz * k, z - ux * k))
  }
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / l, uz = (b.z - a.z) / l
    p.y = Math.min(p.y, low(p.x, p.z, ux, uz, p.w) - (p.gorge || 0))
    if (!i) continue
    p.y = Math.min(p.y, a.y - drop, 2 * (low((p.x + a.x) / 2, (p.z + a.z) / 2, ux, uz, p.w) - (p.gorge || 0)) - a.y)
  }
}
export const GORGE = 2.4 // metres a gorge is cut below the ground it runs through

// ---------- where it runs on a real mountain ----------
// Floods the map from its edge inwards, always over the lowest rim, which finds the way out of every hollow.
function drain(dem) {
  const n = dem.size >> 1, N = n * n, h = new Float32Array(N), to = new Int32Array(N).fill(-1), seen = new Uint8Array(N), order = new Int32Array(N)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = 2 * j * dem.size + 2 * i
    h[j * n + i] = (dem.data[o] + dem.data[o + 1] + dem.data[o + dem.size] + dem.data[o + dem.size + 1]) / 4
  }
  const heap = new Int32Array(N + 1), key = Float32Array.from(h)
  let size = 0, count = 0
  const push = (o) => {
    let i = ++size
    while (i > 1 && key[heap[i >> 1]] > key[o]) { heap[i] = heap[i >> 1]; i >>= 1 }
    heap[i] = o
  }
  const pop = () => {
    const top = heap[1], last = heap[size--]
    let i = 1
    for (;;) {
      let k = i * 2
      if (k > size) break
      if (k < size && key[heap[k + 1]] < key[heap[k]]) k++
      if (key[heap[k]] >= key[last]) break
      heap[i] = heap[k]
      i = k
    }
    heap[i] = last
    return top
  }
  for (let i = 0; i < n; i++) for (const o of [i, (n - 1) * n + i, i * n, i * n + n - 1]) if (!seen[o]) { seen[o] = 1; push(o) }
  while (size) {
    const o = pop(), i = o % n, j = (o / n) | 0
    order[count++] = o
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const x = i + a, y = j + b, q = y * n + x
      if (x < 0 || y < 0 || x >= n || y >= n || seen[q]) continue
      seen[q] = 1
      to[q] = o
      key[q] = Math.max(h[q], key[o] + 1e-3)
      push(q)
    }
  }
  const km = ((2 * dem.res) / (dem.big || 1) / 1000) ** 2, area = new Float32Array(N).fill(km)
  for (let k = N - 1; k >= 0; k--) if (to[order[k]] >= 0) area[to[order[k]]] += area[order[k]]
  return { n, h, to, area }
}
const widthOf = (area) => Math.min(13, 0.9 + 1.9 * Math.sqrt(area)) // half the width of the water, metres

function trace(dem) {
  const { n, h, to, area } = drain(dem), N = n * n, line = dem.treeline - 60
  // streams run into the lakes and come out of them again at the far end; on the water itself there are none
  const st = stillOf(dem), lake = (o) => !st.none && st.id[2 * Math.floor(o / n) * dem.size + 2 * (o % n)] > 0
  const wet = (o) => area[o] >= STREAM && h[o] < line && h[o] > 1 && !lake(o)
  const fed = new Uint8Array(N), far = new Int32Array(N)
  for (let o = 0; o < N; o++) if (wet(o) && to[o] >= 0) fed[to[o]] = 1
  const heads = []
  for (let o = 0; o < N; o++) if (wet(o) && !fed[o]) {
    let k = 0
    for (let q = o; q >= 0 && k < 9999; q = to[q]) k++
    far[o] = k
    heads.push(o)
  }
  heads.sort((a, b) => far[b] - far[a]) // the longest first: the others run into it
  const done = new Map(), rivers = []
  const X = (o) => ((o % n) * 2 + 0.5 - dem.px0) * dem.res, Z = (o) => (((o / n) | 0) * 2 + 0.5 - dem.pz0) * dem.res
  for (const head of heads) {
    const pts = []
    let q = head, join = null
    for (; q >= 0; q = to[q]) {
      join = done.get(q)
      pts.push(join ? { ...join } : { x: X(q), z: Z(q), y: h[q], w: widthOf(area[q]) })
      if (join || lake(q)) break
    }
    if (pts.length < 5) continue
    for (let k = 0; k < 3; k++) for (let i = 1; i < pts.length - 1; i++) { // round off the corners of the grid
      pts[i].x = (pts[i - 1].x + 2 * pts[i].x + pts[i + 1].x) / 4
      pts[i].z = (pts[i - 1].z + 2 * pts[i].z + pts[i + 1].z) / 4
    }
    for (const p of pts) if (!p.cut) { // here and there it has cut itself a gorge
      p.y -= GORGE * gorgeAt(p.x, p.z, { dem })
      p.w *= poolAt(p.x, p.z, 0)
      p.cut = 1
    }
    for (let i = 1; i < pts.length; i++) pts[i].y = Math.min(pts[i].y, pts[i - 1].y) // water never runs uphill
    if (join) for (const p of pts) p.y = Math.max(p.y, join.y)
    q = head
    for (const p of pts) { if (!done.has(q)) done.set(q, p); q = to[q] }
    rivers.push(finish(pts, dem, join))
  }
  return rivers
}
// Points closer together along a smooth line, and how far down it each one is.
function finish(pts, dem, join) {
  const out = []
  let s = 0
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(pts.length - 1, i + 2)]
    b.at = out.length
    const m = Math.max(1, Math.round(Math.hypot(c.x - b.x, c.z - b.z) / 10))
    for (let k = 0; k < m; k++) {
      const t = k / m, f = (p) => 0.5 * (2 * b[p] + (c[p] - a[p]) * t + (2 * a[p] - 5 * b[p] + 4 * c[p] - d[p]) * t * t + (3 * b[p] - a[p] - 3 * c[p] + d[p]) * t * t * t)
      out.push({ x: f('x'), z: f('z'), y: b.y + (c.y - b.y) * t, w: b.w + (c.w - b.w) * t })
    }
  }
  pts[pts.length - 1].at = out.length
  out.push({ ...pts[pts.length - 1] })
  out.forEach((p, i) => (p.s = i ? (s += Math.hypot(p.x - out[i - 1].x, p.z - out[i - 1].z)) : 0))
  for (const p of out) p.w *= smooth(-5, 60, p.s) // it comes out from under the snow
  for (const p of out) p.gorge = GORGE * gorgeAt(p.x, p.z, { dem })
  seat(out, (x, z) => demHeight(dem, x, z), 0)
  if (join) { // it comes down to the river it runs into, and meets it level
    for (const p of out) p.y = Math.max(p.y, join.y)
    out[out.length - 1].y = join.y
  }
  for (const p of pts) p.y = out[p.at].y // for those that will run into this one
  return out
}

const real = new WeakMap()
function netOf(dem) {
  let net = real.get(dem)
  if (net) return net
  const rivers = dem.size >= 64 && dem.res ? trace(dem) : [], cells = new Map()
  rivers.forEach((pts) => { for (let i = 1; i < pts.length; i++) enter(cells, pts, i) })
  real.set(dem, (net = { rivers, cells }))
  return net
}
const key = (i, j) => (i + 32768) * 1048576 + (j + 524288)
function enter(cells, pts, i) {
  const a = pts[i - 1], b = pts[i]
  for (let x = Math.floor((Math.min(a.x, b.x) - REACH) / CELL); x <= Math.floor((Math.max(a.x, b.x) + REACH) / CELL); x++)
    for (let z = Math.floor((Math.min(a.z, b.z) - REACH) / CELL); z <= Math.floor((Math.max(a.z, b.z) + REACH) / CELL); z++) {
      const k = key(x, z)
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k).push([a, b])
    }
}

// ---------- and on a generated one ----------
// One creek in every lane down each stretch of forest, never in the lane of the park.
const LANE = 460
let made = { map: new Map() }
function creek(lane, stretch, c) {
  const m = made
  if (m.seed !== c.seed || m.slope !== c.slope || m.bumpiness !== c.bumpiness || m.cliffs !== c.cliffs || m.park !== c.park || m.map.size > 400)
    made = { seed: c.seed, slope: c.slope, bumpiness: c.bumpiness, cliffs: c.cliffs, park: c.park, map: new Map() }
  const k = lane + ',' + stretch
  let pts = made.map.get(k)
  if (pts) return pts
  const from = stretch < 0 ? 620 : SHOULDER + stretch * EVERY + LONG + 160, to = SHOULDER + (stretch + 1) * EVERY - 130
  pts = []
  for (let a = from; a <= to; a += 10) {
    const x = (lane + 0.5) * LANE + (fbm(a * 0.006, lane * 9.7, c.seed + 90, 2) - 0.5) * 190 + 7 * Math.sin(a * 0.05 + lane)
    const on = (a - from) / (to - from), y = 1e9, last = pts[pts.length - 1]
    pts.push({ x, z: -a, y, gorge: GORGE * gorgeAt(x, -a, c), w: (1 + 3.6 * on) * poolAt(x, -a, c.seed) * smooth(0, 0.06, on) * smooth(1, 0.95, on), s: last ? last.s + Math.hypot(x - last.x, 10) : 0 })
  }
  seat(pts, (x, z) => Math.min(procBase(x, z, c, 1), procBase(x, z, c, 0)), 0.4)
  made.map.set(k, pts)
  return pts
}
const stretchAt = (z) => Math.floor((-z - SHOULDER) / EVERY)

// The rivers within `far` metres, each as { key, pts }: for drawing them.
export function riversNear(x, z, c, far) {
  if (!flows(c)) return []
  if (c.dem) return netOf(c.dem).rivers.map((pts, i) => ({ key: 'r' + i, pts }))
  const out = []
  for (let lane = Math.floor((x - far) / LANE); lane <= Math.floor((x + far) / LANE); lane++)
    for (let s = Math.max(-1, stretchAt(z + far)); s <= Math.max(-1, stretchAt(z - far)); s++) out.push({ key: lane + ',' + s, pts: creek(lane, s, c) })
  return out
}
const flows = (c) => !c.school && (c.water ?? 1) > 0 && (c.features ?? 0) > 0

// The nearest water to a point: d metres to the middle of it, w half its width, y how high it stands, (cx, cz) the
// nearest point of its middle and side which bank you are on (1 left looking downstream). Null when far away.
export function riverAt(x, z, c) {
  if (!flows(c)) return null
  let segs = null
  if (c.dem) segs = netOf(c.dem).cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)))
  else {
    const at = Math.floor(x / LANE), pts = creek(at, Math.max(-1, stretchAt(z)), c), i = Math.round((-z + pts[0].z) / 10)
    if (i < -7 || i > pts.length + 6 || Math.abs(x - pts[Math.min(pts.length - 1, Math.max(0, i))].x) > REACH + 20) return null
    segs = []
    for (let k = Math.max(1, i - 5); k <= Math.min(pts.length - 1, i + 6); k++) segs.push([pts[k - 1], pts[k]])
  }
  if (!segs) return null
  let best = null, least = REACH
  for (const [a, b] of segs) {
    const dx = b.x - a.x, dz = b.z - a.z, t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
    const d = Math.hypot(x - a.x - dx * t, z - a.z - dz * t), w = a.w + (b.w - a.w) * t
    if (d - w < least) {
      least = d - w
      best = { d, w, y: a.y + (b.y - a.y) * t, cx: a.x + dx * t, cz: a.z + dz * t, side: dx * (z - a.z) - dz * (x - a.x) < 0 ? 1 : -1 }
    }
  }
  if (!best || best.w < 0.25 || onStill(x, z, c)) return null
  best.y = levelOf(best, c)
  best.w += streamEdge(x, z, best.w) // its edge wanders in and out
  return best
}
// it lies in a bed of its own, a little below the ground
export const levelOf = (p, c) => p.y * (c.dem ? c.relief ?? 1 : 1) - 0.9 - 0.14 * p.w
export const BED = 0.45 // how deep you stand in it

// How steep the bank on this side is: 0 a shelving one you can ride down to the water, 1 a cut bank.
export function bankAt(r, c) {
  const lean = leanAt(r.cx, r.cz, c) * r.side, gorge = gorgeAt(r.cx, r.cz, c)
  return clamp01(gorge * (1 + 0.6 * lean) + 0.7 * smooth(0.5, 0.95, lean))
}
// How solid a sheet of ice with snow on it lies over the water at (x, z): 0 open water, 1 it will carry you. It grows out
// from the banks with a ragged edge, and in places it has closed right over.
export function iceAt(x, z, r, c) {
  const cover = coverAt(r.cx, r.cz, c)
  if (cover <= 0 || r.d > r.w + 2) return 0
  const edge = r.w * (1.05 - 1.4 * cover) + (fbm(x * 0.4, z * 0.4, 75, 2) - 0.5) * 1.4 // metres from the middle to where it ends
  return smooth(edge - 0.1, edge + 0.9, r.d) * smooth(0, 0.12, cover)
}
export const ICE_TOP = 0.14 // metres the snow on the ice stands above the water
const FAR_BANK = 44 // metres past the water's edge where no bank reaches

// Cuts the bed and its banks into the ground at height h.
export function cutBed(h, r, c, x, z) {
  if (r.d >= r.w + FAR_BANK) return h
  const steep = bankAt(r, c), rise = Math.abs(h - r.y)
  // a shelving bank starts behind a bar of stones and takes its time; a cut bank stands straight up out of the water
  const from = r.w + 0.25 + (1 - steep) * (1.15 + 2.2 * (1 - gorgeAt(r.cx, r.cz, c)))
  const wide = (0.9 + Math.min(4.5, 0.42 * rise)) * steep + (3.6 + Math.min(34, 1.5 * rise)) * (1 - steep)
  // it shelves up to the edge, and just past that the stones stand clear of the water, all the way round
  let deep = r.y - 0.06 - (BED - 0.06) * smooth(r.w * 1.02, r.w * 0.6, r.d) + 0.15 * smooth(r.w, r.w + 0.6, r.d)
  const ice = iceAt(x, z, r, c)
  if (ice > 0) deep += (r.y + ICE_TOP - deep) * ice
  return deep + (h - deep) * smooth(from, from + wide, r.d)
}
// Is there open water to ride into at (x, z)? Runs and parks have a snow bridge over it, and ice carries you.
export function openWater(x, z, c) {
  const r = riverAt(x, z, c)
  return r && r.d < r.w && !(c.resort?.on(x, z) > 0.12) && iceAt(x, z, r, c) < 0.5 && !underRoad(x, z, r.y, c) ? r : null
}
// Beside open water the snow is melted back off the stones: 0..1, how bare the ground is at (x, z).
export function shoreAt(x, z, c) {
  const s = stillAt(x, z, c)
  if (s && s.in <= 0 && s.in > -6 && !s.frozen) return smooth(-0.8 - 4.6 * smooth(0.3, 0.7, fbm(x * 0.11, z * 0.11, 77, 2)), -0.4, s.in)
  const r = riverAt(x, z, c)
  if (!r || r.d > r.w + 4.8 || c.resort?.on(x, z) > 0.12) return 0
  const reach = 0.12 + (3.6 * smooth(0.34, 0.68, fbm(x * 0.19, z * 0.19, 76, 2)) + 0.5 * (1 + gnarl(z * 2.1, x * 2.1))) * (1 - 0.5 * bankAt(r, c)) // snow right to the water here, a bar of stones there
  return smooth(r.w + reach, r.w + reach * 0.4, r.d) * (1 - iceAt(x, z, r, c))
}

// ---------- what lies in it ----------
// Stones in the water and along its edge, and trunks fallen across it, for the stretch between two points of a stream.
// rocks: { x, z, s (metres), turn, wet (it stands in the water) }. logs: { x, z, dx, dz (which way it lies), half (its
// half length), r (how thick) }.
export function stuffAlong(a, b, c) {
  const rocks = [], logs = []
  const w = (a.w + b.w) / 2
  if (w < 0.45) return { rocks, logs }
  const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l
  const ix = Math.round(a.x * 8), iz = Math.round(a.z * 8), R = (k) => hash2(ix + k * 7, iz - k * 13, 811)
  const gorge = gorgeAt(a.x, a.z, c), n = Math.round((4 + 4.5 * R(0) + 3 * gorge) * Math.min(1.6, l / 10))
  for (let i = 0; i < n; i++) {
    const t = R(i * 4 + 1)
    let off = (R(i * 4 + 2) * 2 - 1) * (w + 1.7)
    const luck = R(i * 4 + 3)
    if (i % 5 < 3) { // most lie along the edge, wherever that has wandered to
      const side = Math.sign(off) || 1, slip = (R(i * 4 + 2) * 9.7) % 1
      for (let k = 0; k < 3; k++) off = side * (w + streamEdge(a.x + dx * t - uz * off, a.z + dz * t + ux * off, w) - 0.35 + 0.8 * slip)
    }
    const x = a.x + dx * t - uz * off, z = a.z + dz * t + ux * off
    rocks.push({ x, z, s: (0.2 + 0.55 * luck * luck + 0.5 * luck ** 9) * (0.75 + 0.07 * Math.min(8, w)) * (1 + 0.5 * gorge), turn: R(i * 4 + 4) * 6.283, wet: Math.abs(off) < w + streamEdge(x, z, w) })
  }
  if (R(90) < 0.13 + 0.1 * gorge) {
    const t = R(91), lie = (R(92) - 0.5) * 1.3, co = Math.cos(lie), si = Math.sin(lie)
    // across the water, more or less
    logs.push({ x: a.x + dx * t, z: a.z + dz * t, dx: -uz * co + ux * si, dz: ux * co + uz * si, half: Math.min(8, w + 1.8 + 2.4 * R(93)), r: 0.13 + 0.14 * R(94) })
  }
  return { rocks, logs }
}

// ---------- the lower mountain ----------
const spans = new WeakMap()
function spanOf(dem) {
  let s = spans.get(dem)
  if (!s) {
    const some = []
    for (let i = 0; i < dem.data.length; i += 37) some.push(dem.data[i])
    some.sort((a, b) => a - b)
    spans.set(dem, (s = [some[Math.floor(some.length * 0.02)], some[some.length - 1]]))
  }
  return s
}
// dense: 1 in the thick, rocky forest low on the mountain. meadow: 1 on the open ground at the very bottom, where it is
// nearly flat. y: the height of the mountain there, g: how steep it is.
export function lowAt(x, z, y, g, c) {
  if (c.school) return { dense: 0, meadow: 0, up: 0.5 }
  if (c.dem) {
    const [lo, hi] = spanOf(c.dem), up = (y / (c.relief ?? 1) - lo) / Math.max(60, Math.min(c.dem.treeline, hi) - lo)
    const meadow = smooth(0.24, 0.13, up) * smooth(0.3, 0.17, g)
    return { dense: smooth(0.72, 0.45, up) * (1 - meadow), meadow, up }
  }
  const u = -z - SHOULDER - Math.max(-1, stretchAt(z)) * EVERY - EVERY // metres to the next high shoulder, below 0
  const meadow = smooth(-345, -300, u) * smooth(-70, -110, u)
  return { dense: smooth(-900, -640, u) * (1 - meadow) * (1 - alpineAt(x, z, c)), meadow, up: Math.min(1, Math.max(0, (-u - 100) / 1150)) }
}
// A generated mountain eases off where its meadows are: metres to add at a = metres down it.
const RAMP = 60, FLAT = 250
export function meadowRelief(a, c) {
  const k = c.slope * 0.7, one = (s) => {
    const t = Math.min(1, Math.max(0, s / RAMP)), v = Math.min(1, Math.max(0, (s - FLAT + RAMP) / RAMP)), up = (q) => RAMP * (q * q * q - (q * q * q * q) / 2)
    return up(t) + Math.min(FLAT - 2 * RAMP, Math.max(0, s - RAMP)) + (v > 0 ? RAMP * v - up(v) : 0)
  }
  let h = 0
  for (let n = 0, at = SHOULDER - 340; at < a; n++, at += EVERY) h += k * one(a - at)
  return h
}
