// What a resort has built on its mountain (pure, no three.js): the lifts on their real lines, each of its real kind, the
// lodges and chalets at their stations and in the village, and the power lines that feed them. Where everything stands
// is worked out once from the map; how high the cables hang is worked out from the ground when a lift is first seen.
import { heightAt } from './terrain.js'

// what the map calls them, and what we build
export const KINDS = {
  chair_lift: 'chair', mixed_lift: 'chair', gondola: 'gondola', cable_car: 'tram',
  't-bar': 'tbar', 'j-bar': 'tbar', drag_lift: 'tbar', platter: 'platter', rope_tow: 'rope', magic_carpet: 'carpet',
}
// every: metres between towers. high: the cable above the snow at a tower. clear: the least it may hang above the snow
// between them. gauge: metres between the cable going up and the one coming down. apart: metres between chairs, cabins,
// bars or handles. speed: metres a second. end: the cable's height in a station. swath: half the cut through the trees.
export const SPEC = {
  chair: { every: 60, high: 9.5, clear: 5, gauge: 4.6, apart: 22, speed: 2.6, end: 4.2, swath: 9, tower: 0.45 },
  gondola: { every: 95, high: 15, clear: 7, gauge: 5.6, apart: 58, speed: 5, end: 5.5, swath: 10, tower: 0.6 },
  tram: { every: 430, high: 30, clear: 10, gauge: 9, apart: 0, speed: 8, end: 8, swath: 12, tower: 1.4 },
  tbar: { every: 46, high: 7, clear: 4.6, gauge: 2.6, apart: 17, speed: 3, end: 3.4, swath: 6, tower: 0.3 },
  platter: { every: 42, high: 6.2, clear: 4.2, gauge: 2.4, apart: 13, speed: 3, end: 3.2, swath: 6, tower: 0.28 },
  rope: { every: 24, high: 1.5, clear: 0.9, gauge: 1, apart: 7, speed: 2, end: 1.2, swath: 4, tower: 0.12 },
  carpet: { every: 0, high: 0.15, clear: 0, gauge: 0, apart: 0, speed: 0.8, end: 0.15, swath: 3, tower: 0 },
}
const hash = (a, b) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s)
}
// A line with how far along it each point is, and the point s metres along it with the way it is heading there.
function measured(pts) {
  let s = 0
  return pts.map((p, i) => ({ x: p.x, z: p.z, s: i ? (s += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z)) : 0 }))
}
export function alongLine(pts, s) {
  let i = 1
  while (i < pts.length - 1 && pts[i].s < s) i++
  const a = pts[i - 1], b = pts[i], l = b.s - a.s || 1, t = Math.min(1, Math.max(0, (s - a.s) / l))
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, ux: (b.x - a.x) / l, uz: (b.z - a.z) / l, s }
}

const POLES = 48 // metres between the poles of a power line
// Lays out everything from the map. H(q): the height of the mountain at q (only to tell up from down). on(x, z): how
// much of a run is there. Returns { lifts, chalets, power }:
//  lifts: { name, type, spec, pts, len, a, b (bottom and top stations: x, z, ux, uz), towers: [{ x, z, ux, uz, s }] }
//  chalets: { x, z, kind: 'lodge' | 'chalet' | 'hut', turn, r (metres it takes up) }
//  power: [{ pts: [{ x, z }], big }] poles in a row, wires between them; big: a main line on steel pylons
// real: what the map has for the place, if anything: { builds: [{ x, z, w, d, turn, kind }], power: [{ pts, big }] }.
// Where it has buildings they are the ones that stand, each where it really is and of its real size; the same for power
// lines. A place nobody has mapped them for gets the made-up lodges, village and lines.
export function planLifts(found, H, on, real = null) {
  const lifts = [], chalets = [], power = []
  const fall = (x, z) => { // which way is down
    const e = 25, gx = H({ x: x + e, z }) - H({ x: x - e, z }), gz = H({ x, z: z + e }) - H({ x, z: z - e }), g = Math.hypot(gx, gz) || 1
    return { x: -gx / g, z: -gz / g }
  }
  const free = (x, z, r) => on(x, z) < 0.08 && on(x + r, z) < 0.08 && on(x - r, z) < 0.08 && on(x, z + r) < 0.08 && on(x, z - r) < 0.08 &&
    chalets.every((k) => Math.hypot(k.x - x, k.z - z) > k.r + r + 4) &&
    lifts.every((l) => l.pts.every((p, i) => !i || distTo(l.pts[i - 1], p, x, z) > r + l.spec.swath * 0.6))
  const build = (x, z, kind, r, n) => {
    if (!free(x, z, r)) return false
    const d = fall(x, z)
    chalets.push({ x, z, kind, r, turn: Math.atan2(d.x, d.z) + (hash(n, 5) - 0.5) * 0.5 }) // its front looks down the valley
    return true
  }
  for (const e of found) {
    const type = KINDS[e.kind]
    if (!type || e.pts.length < 2) continue
    const pts = measured(H(e.pts[0]) > H(e.pts[e.pts.length - 1]) ? [...e.pts].reverse() : e.pts), len = pts[pts.length - 1].s, spec = SPEC[type]
    if (len < 20) continue
    const n = spec.every ? Math.max(0, Math.round(len / spec.every) - 1) : 0, room = Math.min(14, len * 0.2)
    const towers = Array.from({ length: n }, (_, k) => alongLine(pts, room + ((len - 2 * room) * (k + 1)) / (n + 1)))
    lifts.push({ name: e.name || '', type, spec, pts, len, towers, a: alongLine(pts, 0), b: alongLine(pts, len) })
  }
  const ownHouses = !real?.builds?.length, ownPower = !real?.power?.length
  lifts.forEach((l, n) => {
    const big = l.type === 'chair' || l.type === 'gondola' || l.type === 'tram'
    // a lodge beside the bottom station of every proper lift, and a hut at the top of the long ones
    const beside = (q, off, kind, r) => [1, -1, 1.6, -1.6].some((k) => build(q.x - q.uz * off * k - q.ux * 6, q.z + q.ux * off * k - q.uz * 6, kind, r, n))
    if (big && ownHouses) beside(l.a, 24, l.type === 'chair' ? 'chalet' : 'lodge', l.type === 'chair' ? 6 : 9)
    if (big && ownHouses && l.len > 500) beside(l.b, 18, 'hut', 3.5)
    // its power comes up beside it, on the other side from the chairs coming down
    if (ownPower && (big || ((l.type === 'tbar' || l.type === 'platter') && l.len > 250))) {
      const off = l.spec.swath + 5, m = Math.max(1, Math.round(l.len / POLES))
      power.push({ pts: Array.from({ length: m + 1 }, (_, k) => { const q = alongLine(l.pts, (l.len * k) / m); return { x: q.x + q.uz * off, z: q.z - q.ux * off } }) })
    }
  })
  // the village: chalets gathered round the lowest station, and the line that brings the power up from the valley
  const base = lifts.filter((l) => l.type !== 'carpet' && l.type !== 'rope').sort((p, q) => H(p.a) - H(q.a))[0]
  if (base && ownHouses) {
    for (let i = 0, made = 0; i < 60 && made < 9; i++) {
      const a = hash(i, 11) * Math.PI * 2, r = 34 + 95 * Math.sqrt(hash(i, 12))
      if (build(base.a.x + Math.cos(a) * r, base.a.z + Math.sin(a) * r, hash(i, 13) < 0.2 ? 'lodge' : 'chalet', hash(i, 13) < 0.2 ? 9 : 5.5 + hash(i, 14), 100 + i)) made++
    }
  }
  if (base && ownPower) {
    const pts = [{ x: base.a.x + base.a.uz * (base.spec.swath + 5), z: base.a.z - base.a.ux * (base.spec.swath + 5) }]
    for (let i = 0; i < 12; i++) {
      const p = pts[pts.length - 1], d = fall(p.x, p.z), q = { x: p.x + d.x * POLES, z: p.z + d.z * POLES }
      if (!(H(q) < H(p) + 2)) break // it has reached the valley floor, or the edge of the map
      pts.push(q)
    }
    if (pts.length > 2) power.push({ pts })
  }
  // the real buildings: each on its own footprint, its front turned down the hill. One standing in a lift line or on a
  // station is left out (the station is drawn there already).
  for (const b of real?.builds || []) {
    if (lifts.some((l) => Math.hypot(l.a.x - b.x, l.a.z - b.z) < 9 + b.d / 2 || Math.hypot(l.b.x - b.x, l.b.z - b.z) < 9 + b.d / 2 || l.pts.some((p, i) => i && distTo(l.pts[i - 1], p, b.x, b.z) < b.d / 2 + 2))) continue
    const d = fall(b.x, b.z)
    let turn = b.turn - Math.PI / 2
    if (Math.sin(turn) * d.x + Math.cos(turn) * d.z < 0) turn += Math.PI
    chalets.push({ x: b.x, z: b.z, kind: ['chalet', 'lodge', 'hut'][b.kind] || 'chalet', r: Math.hypot(b.w, b.d) / 2, w: b.w, d: b.d, turn })
  }
  // the real power lines: a pole every 48 m along a small one, a pylon every 170 m along a main one
  for (const p of real?.power || []) {
    const line = measured(p.pts), len = line[line.length - 1].s, m = Math.max(1, Math.round(len / (p.big ? 170 : POLES)))
    if (len > 30) power.push({ big: !!p.big, pts: Array.from({ length: m + 1 }, (_, k) => { const q = alongLine(line, (len * k) / m); return { x: q.x, z: q.z } }) })
  }
  return { lifts, chalets, power }
}
export const distTo = (a, b, x, z) => {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)))
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t)
}

// Everything you can ride into, as circles: { x, z, r, what }.
export function solidsOf(plan) {
  const out = []
  for (const l of plan.lifts) for (const t of l.towers) out.push({ x: t.x, z: t.z, r: l.spec.tower, what: 'LIFT TOWER!' })
  for (const k of plan.chalets) {
    if (!k.w) { out.push({ x: k.x, z: k.z, r: k.r * 0.8, what: 'CHALET!', house: k }); continue }
    // a long building: a row of circles along it
    const n = Math.max(1, Math.round(k.w / k.d)), ux = Math.cos(k.turn), uz = -Math.sin(k.turn), r = Math.max(k.d, k.w / n) * 0.52
    for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n - 0.5) * k.w; out.push({ x: k.x + ux * t, z: k.z + uz * t, r, what: 'BUILDING!', house: k }) }
  }
  for (const p of plan.power) for (const q of p.pts) out.push({ x: q.x, z: q.z, r: p.big ? 2.2 : 0.2, what: p.big ? 'PYLON!' : 'POLE!' })
  return out
}

// ---------- how high it all hangs ----------
const SAG = 0.00022 // metres a cable sags, by the square of its span
const stood = new WeakMap()
// A lift's cable over the ground of the mountain as it is ridden: `cable` is the line it hangs along, bottom station to
// top, as { x, z, y, s } close enough together to draw straight; each tower gets g (the snow at its foot) and y (its head).
// Towers are made taller wherever the ground between two of them would come too close to the cable.
export function standLift(l, c) {
  const key = c.relief ?? 1
  let was = stood.get(l)
  if (was && was.key === key && was.dem === c.dem) return was
  const sp = l.spec, G = (q) => heightAt(q.x, q.z, c)
  const nodes = [{ ...l.a, s: 0, y: G(l.a) + sp.end }, ...l.towers.map((t) => ({ ...t, g: G(t), y: G(t) + sp.high })), { ...l.b, s: l.len, y: G(l.b) + sp.end }]
  const sag = (span, t) => Math.min(SAG * span * span, 0.022 * span) * 4 * t * (1 - t) // a long span is pulled tighter
  if (l.type === 'carpet') {
    // a belt lies on the snow
    const cable = []
    for (let s = 0; s <= l.len; s += 3) { const q = alongLine(l.pts, s); cable.push({ ...q, y: G(q) + sp.high }) }
    stood.set(l, (was = { key, dem: c.dem, cable, towers: [] }))
    return was
  }
  for (let pass = 0; pass < 3; pass++) for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1], b = nodes[i], span = b.s - a.s, fa = i > 1, fb = i < nodes.length - 1 // a station stays on the ground
    const m = Math.max(8, Math.ceil(span / 10))
    let lift = 0
    for (let k = 1; k < m; k++) {
      const t = k / m, q = alongLine(l.pts, a.s + span * t), need = G(q) + sp.clear - (a.y + (b.y - a.y) * t - sag(span, t))
      // beside a station only the tower at the other end can be raised, and it takes more of it the nearer the station
      if (need > 0) lift = Math.max(lift, fa && fb ? need : fb ? (t > 0.1 ? need / t : 0) : fa ? (t < 0.9 ? need / (1 - t) : 0) : 0)
    }
    lift = Math.min(45, lift)
    if (fa) a.y += lift
    if (fb) b.y += lift
  }
  const cable = []
  for (let i = 1; i < nodes.length; i++) {
    const a = nodes[i - 1], b = nodes[i], span = b.s - a.s, n = Math.max(2, Math.ceil(span / 12))
    for (let k = i === 1 ? 0 : 1; k <= n; k++) {
      const t = k / n, q = alongLine(l.pts, a.s + span * t)
      cable.push({ ...q, y: a.y + (b.y - a.y) * t - sag(span, t) })
    }
  }
  stood.set(l, (was = { key, dem: c.dem, cable, towers: nodes.slice(1, -1) }))
  return was
}
// The point s metres up a stood cable, and how steeply it climbs there.
export function cableAt(cable, s) {
  let lo = 0, hi = cable.length - 1
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cable[m].s <= s) lo = m; else hi = m }
  const a = cable[lo], b = cable[hi], l = b.s - a.s || 1, t = Math.min(1, Math.max(0, (s - a.s) / l))
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, ux: a.ux, uz: a.uz, grade: (b.y - a.y) / l }
}
// Where each chair, cabin or bar of a lift is at time t (seconds): going up on the right-hand cable, coming down on the
// left. Calls put(i, x, y, z, ux, uz, grade, up) for every one.
export function carriersAt(l, cable, t, put) {
  const sp = l.spec
  if (l.type === 'carpet') return 0
  const loop = 2 * l.len, n = l.type === 'tram' ? 2 : Math.max(2, Math.floor(loop / sp.apart)), gap = loop / n, half = sp.gauge / 2
  // a tramway's two cabins pass each other in the middle and wait at the stations
  const tram = l.type === 'tram' ? (() => { const T = l.len / sp.speed + 40, u = (t % (2 * T)) / T, v = u < 1 ? u : 2 - u; return Math.min(1, Math.max(0, (v * T - 20) / (T - 40))) * l.len })() : 0
  for (let i = 0; i < n; i++) {
    const s = l.type === 'tram' ? (i ? loop - tram : tram) : (i * gap + t * sp.speed) % loop, up = s < l.len
    const q = cableAt(cable, up ? s : loop - s), k = up ? 1 : -1
    put(i, q.x - q.uz * half * k, q.y, q.z + q.ux * half * k, q.ux * k, q.uz * k, q.grade * k, up)
  }
  return n
}
