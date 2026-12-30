// The sea and the lakes of a real mountain (pure, no three.js). The elevation map draws every one of them as a dead level
// plate, so that is how they are found. Two rules hold everywhere, whatever the settings:
//   the sea is always open water, and nothing ever grows on a lake, open or frozen under its snow.
// The ground, the snow, the trees, the physics and the water that is drawn all ask here, so they share one shoreline.
import { gnarl } from './gnarl.js'

const LEVEL = 0.5 // metres a lake's surface may be out in the map
const REACH = 12 // squares of the map either side of a shore that know how far it is
export const BELOW = 0.9 // metres the water stands below the lip of its shore

// Every lake and sea in a square map of heights. few: the fewest squares that count as one.
// Returns { id: which one each square belongs to (0 none), lakes: [null, { level, area (squares), sea, edge (it runs off the map), at }] }
export function findStill(h, n, few = 26) {
  const N = n * n, id = new Uint16Array(N), seen = new Uint8Array(N), lakes = [null], stack = new Int32Array(N)
  const near = (o, f) => { const i = o % n; if (i) f(o - 1); if (i < n - 1) f(o + 1); if (o >= n) f(o - n); if (o < N - n) f(o + n) }
  // everything joined to `from` that passes the test
  const flood = (from, ok) => {
    let top = 0
    const all = []
    stack[top++] = from
    seen[from] = 1
    while (top) {
      const o = stack[--top]
      all.push(o)
      near(o, (q) => { if (!seen[q] && ok(q)) { seen[q] = 1; stack[top++] = q } })
    }
    return all
  }
  const keep = (all, level, sea) => {
    if (lakes.length > 65000) return
    let edge = false
    for (const o of all) { const i = o % n; id[o] = lakes.length; if (!i || i === n - 1 || o < n || o >= N - n) edge = true }
    lakes.push({ level, area: all.length, sea, edge, at: all[all.length >> 1] })
  }
  // the sea: everything at or under its level that hangs together
  for (let o = 0; o < N; o++) if (!seen[o] && h[o] <= 0.3) {
    const all = flood(o, (q) => h[q] <= 0.3)
    if (all.length >= few) keep(all, 0, true)
  }
  // and the lakes: every plate of squares at exactly one height, the biggest first, with what joins it within LEVEL
  let round = 0
  for (let k = 0; k < 4000; k++) { const v = h[(k * 7919) % N]; if (v === Math.round(v)) round++ }
  const whole = round > 3200, least = whole && few > 20 ? 60 : few, plate = new Uint8Array(N), mark = new Uint32Array(N), plates = []
  for (let o = 0; o < N; o++) {
    if (plate[o] || id[o] || !(h[o] > 0.3)) continue
    const y = h[o]
    let top = 0, same = 0
    stack[top++] = o
    plate[o] = 1
    while (top) { same++; near(stack[--top], (q) => { if (!plate[q] && !id[q] && Math.abs(h[q] - y) < 0.06) { plate[q] = 1; stack[top++] = q } }) }
    if (same >= least * 0.6) plates.push([o, same])
  }
  plates.sort((a, b) => b[1] - a[1])
  plates.forEach(([o], i) => {
    if (mark[o] || id[o]) return // part of one that has been looked at
    const all = [o], y = h[o], me = i + 1
    mark[o] = me
    for (let k = 0; k < all.length; k++) near(all[k], (q) => { if (mark[q] !== me && !id[q] && Math.abs(h[q] - y) <= LEVEL) { mark[q] = me; all.push(q) } })
    if (all.length < least) return
    let same = 0, inner = 0
    for (const q of all) { if (Math.abs(h[q] - y) < 0.06) same++; let k = 0; near(q, (p) => { if (mark[p] === me) k++ }); if (k === 4) inner++ }
    if (inner < all.length * 0.3) return // a level strip along a slope, not a sheet of water
    // the ground four squares out from it: how much of it is still about level with it, and how much lies lower
    let ring = all, soft = 0, low = 0
    for (let k = 0; k < 4; k++) { const next = []; for (const q of ring) near(q, (p) => { if (mark[p] !== me) { mark[p] = me; next.push(p) } }); ring = next }
    for (const q of ring) { if (Math.abs(h[q] - y) <= 1) soft++; if (h[q] < y) low++ }
    for (const q of ring) if (!id[q]) mark[q] = 0
    soft /= ring.length || 1
    low /= ring.length || 1
    // Where the map has whole metres only, a valley floor falls into plates as well, one beside the next; a lake has a shore
    // that climbs. Elsewhere real ground is never at one and the same height to the centimetre over any distance.
    if (whole ? soft < 0.3 && low < 0.4 : same > all.length * (low < 0.2 ? 0.4 : 0.5)) keep(all, y, y < 0.8) // (a lagoon is the sea)
  })
  mend(h, n, id, lakes)
  return { id, lakes }
}

// Some maps ripple along a shore, which leaves holes in a lake and slivers of it cut off. A piece of nearly the same height
// that touches a far bigger lake is part of that, and every gap narrower than about fourteen squares is closed.
const GAP = 7, POCKET = 14
function mend(h, n, id, lakes) {
  const N = n * n, big = new Uint16Array(lakes.length), part = (k) => { while (big[k]) k = big[k]; return k }
  const spread = (from, ok, steps) => { // grows an area square by square; calls ok(square, from which)
    let ring = from
    for (let s = 0; s < steps && ring.length; s++) {
      const next = []
      for (const o of ring) { const i = o % n; for (const q of [i ? o - 1 : -1, i < n - 1 ? o + 1 : -1, o - n, o + n]) if (q >= 0 && q < N && ok(q, o)) next.push(q) }
      ring = next
    }
  }
  if (lakes.length < 2) return
  const shoreOf = () => { const edge = []; for (let o = 0; o < N; o++) if (id[o]) { const i = o % n; const k = id[o]; if ((i && id[o - 1] !== k) || (i < n - 1 && id[o + 1] !== k) || (o >= n && id[o - n] !== k) || (o < N - n && id[o + n] !== k)) edge.push(o) } return edge }
  // lower ground right beside a lake is a dip in the map if it climbs again within POCKET squares, else the way out of it
  const dip = new Uint16Array(N), deep = new Uint8Array(N), all = []
  spread(shoreOf(), (q, o) => {
    const a = id[o] || dip[o]
    if (id[q] || dip[q] || h[q] >= lakes[a].level + 0.05 || h[q] < lakes[a].level - 8) return false
    dip[q] = a
    deep[q] = (deep[o] || 0) + 1
    all.push(q)
    return true
  }, POCKET)
  spread(all.filter((o) => deep[o] === POCKET), (q) => { if (!dip[q]) return false; dip[q] = 0; return true }, POCKET) // from where it still runs down, back to the lake
  for (const o of all) if (dip[o] && deep[o] < POCKET) id[o] = dip[o]
  const grown = Uint16Array.from(id)
  spread(shoreOf(), (q, o) => {
    const a = part(grown[o]), b = grown[q] && part(grown[q])
    if (b && b !== a && !lakes[a].sea && !lakes[b].sea && Math.abs(lakes[a].level - lakes[b].level) <= 3) {
      if (lakes[a].area > 8 * lakes[b].area) big[b] = a
      else if (lakes[b].area > 8 * lakes[a].area) big[a] = b
    }
    if (b || Math.abs(h[q] - lakes[a].level) > 3) return false
    grown[q] = a
    return true
  }, GAP)
  // and back in again from the outside, which leaves only what was a gap or a hole
  const out = []
  for (let o = 0; o < N; o++) if (!grown[o]) { const i = o % n; if ((i && grown[o - 1]) || (i < n - 1 && grown[o + 1]) || (o >= n && grown[o - n]) || (o < N - n && grown[o + n])) out.push(o) }
  spread(out, (q) => { if (!grown[q] || id[q]) return false; grown[q] = 0; return true }, GAP)
  for (const l of lakes) if (l) l.area = 0
  for (let o = 0; o < N; o++) { id[o] = grown[o] && part(grown[o]); if (id[o]) lakes[id[o]].area++ }
}

// Metres to the shore for every square near one: above 0 on the water, below 0 on land, and which water it is.
function shoreField(id, n, res) {
  const N = n * n, far = REACH + 2, inn = new Float32Array(N).fill(1e4), out = new Float32Array(N).fill(1e4), who = Uint16Array.from(id)
  for (let o = 0; o < N; o++) (id[o] ? out : inn)[o] = 0
  const pass = (d, o, q, s, name) => { if (d[q] + s < d[o]) { d[o] = d[q] + s; if (name) who[o] = who[q] } }
  const sweep = (d, name) => {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const o = j * n + i
      if (i) pass(d, o, o - 1, 1, name)
      if (j) { pass(d, o, o - n, 1, name); if (i) pass(d, o, o - n - 1, 1.414, name); if (i < n - 1) pass(d, o, o - n + 1, 1.414, name) }
    }
    for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) {
      const o = j * n + i
      if (i < n - 1) pass(d, o, o + 1, 1, name)
      if (j < n - 1) { pass(d, o, o + n, 1, name); if (i) pass(d, o, o + n - 1, 1.414, name); if (i < n - 1) pass(d, o, o + n + 1, 1.414, name) }
    }
  }
  sweep(inn, false)
  sweep(out, true)
  const raw = new Float32Array(N), dist = new Float32Array(N)
  for (let o = 0; o < N; o++) {
    raw[o] = Math.max(-far, Math.min(40, id[o] ? inn[o] - 0.5 : 0.5 - out[o])) * res
    if (out[o] > far) who[o] = 0
  }
  // rounds off the corners of the squares
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = i ? -1 : 0, b = i < n - 1 ? 1 : 0, u = j ? -n : 0, d = j < n - 1 ? n : 0, o = j * n + i
    dist[o] = (4 * raw[o] + 2 * (raw[o + a] + raw[o + b] + raw[o + u] + raw[o + d]) + raw[o + u + a] + raw[o + u + b] + raw[o + d + a] + raw[o + d + b]) / 16
  }
  return { dist, who }
}

// Big, low lakes stay open all winter; small and high ones freeze over and are snowed under. The sea never does.
// km2: how big it is, line: the tree line there
export const freezes = (level, km2, line) => (level - line + 850) / 900 - 0.16 * Math.log10(1 + 10 * km2) > 0

const known = new WeakMap()
// All the still water of a loaded map. Levels the map itself off there: at sea it also holds the sea floor.
export function stillOf(dem) {
  let s = known.get(dem)
  if (s) return s
  if (!(dem.size >= 64 && dem.res)) { known.set(dem, (s = { lakes: [null], none: true })); return s }
  const n = dem.size, { id, lakes } = findStill(dem.data, n, dem.res > 40 ? 9 : 26), true2 = (dem.res / (dem.big || 1) / 1000) ** 2
  s = { id, lakes, none: lakes.length < 2 }
  if (!s.none) {
    for (let o = 0; o < id.length; o++) if (id[o]) dem.data[o] = lakes[id[o]].level
    Object.assign(s, shoreField(id, n, dem.res))
    for (const l of lakes) if (l) { l.km2 = l.area * true2; l.frozen = !l.sea && freezes(l.level, l.km2, dem.treeline ?? 2000) }
  }
  known.set(dem, s)
  return s
}
// A lake that runs off the detailed map is as big as the coarse map of the country round it says.
export function sizeUp(near, wide) {
  const a = stillOf(near), b = wide ? stillOf(wide) : null
  for (const l of a.lakes) if (l && !l.sea && l.edge) {
    let big = null
    if (b && !b.none) {
      const x = ((l.at % near.size) - near.px0) * near.res, z = (Math.floor(l.at / near.size) - near.pz0) * near.res
      const i = Math.round(x / wide.res + wide.px0), j = Math.round(z / wide.res + wide.pz0)
      for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) { const w = b.lakes[b.id[(j + v) * wide.size + i + u]]; if (w && Math.abs(w.level - l.level) < 4 && (!big || w.km2 > big.km2)) big = w }
    }
    l.km2 = Math.max(l.km2, big ? big.km2 : l.km2 * 2)
    l.frozen = freezes(l.level, l.km2, near.treeline)
    if (big) big.frozen = l.frozen
  }
}

// Where a resort's runs go straight over a lake, they do so because it is frozen.
const over = new WeakMap()
function crossed(c) {
  const r = c.resort
  if (!r?.runs) return null
  let set = over.get(r)
  if (!set) {
    over.set(r, (set = new Set()))
    const s = stillOf(c.dem), d = c.dem
    if (!s.none) for (const run of r.runs) if (!run.area) for (const p of run.pts) {
      const o = Math.round(p.z / d.res + d.pz0) * d.size + Math.round(p.x / d.res + d.px0)
      if (s.id[o] && s.dist[o] > d.res) set.add(s.id[o])
    }
  }
  return set
}
export const frozenOf = (k, c) => { const l = stillOf(c.dem).lakes[k]; return !l.sea && (l.frozen || !!crossed(c)?.has(k)) }

// how far the shore wanders in and out from the line on the map, metres
export const stillEdge = (x, z) => 3.4 * gnarl(x * 0.21, z * 0.21) + 1.5 * gnarl(x * 0.9, z * 0.9)
// for the shaders: uShore holds the metres to the shore (r) and whether it is the sea (g), uShoreAt where that map lies
export const STILL_GLSL = `
  uniform sampler2D uShore; uniform vec4 uShoreAt;
  vec2 stillIn(vec2 p){ vec2 t = texture2D(uShore, (p - uShoreAt.xy) * uShoreAt.zw).rg; return vec2(t.x + 3.4 * gnarl(p * 0.21) + 1.5 * gnarl(p * 0.9), t.y); }`

// The lake or sea at or near a point, or null: in, metres inside its shore (below 0: on land, that far from it), y the
// height it stands at, frozen (snow on ice) or open water, and sea.
export function stillAt(x, z, c) {
  const dem = c.dem
  if (!dem) return null
  const s = stillOf(dem)
  if (s.none) return null
  const n = dem.size, u = Math.min(n - 1.001, Math.max(0, x / dem.res + dem.px0)), v = Math.min(n - 1.001, Math.max(0, z / dem.res + dem.pz0)), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, o = j * n + i
  const d = s.dist, m = (d[o] * (1 - f) + d[o + 1] * f) * (1 - g) + (d[o + n] * (1 - f) + d[o + n + 1] * f) * g
  if (m < -REACH * dem.res) return null
  const q = (g < 0.5 ? o : o + n) + (f < 0.5 ? 0 : 1), k = s.who[q] || s.who[o] || s.who[o + 1] || s.who[o + n] || s.who[o + n + 1]
  if (!k) return null
  const l = s.lakes[k]
  return { in: m + stillEdge(x, z), y: l.level * (c.relief ?? 1) - BELOW, frozen: frozenOf(k, c), sea: l.sea, k }
}
export const onStill = (x, z, c, room = 0) => { const s = stillAt(x, z, c); return !!s && s.in > -room }

// Shapes the ground at height h round it: dead level on the water, and a bank that comes down to it on every side.
export function shoreLand(h, s) {
  if (s.in >= 0) return s.y
  const out = -s.in, rise = Math.abs(h - s.y), t = Math.min(1, out / (3 + Math.min(30, 1.6 * rise))), k = t * t * (3 - 2 * t)
  return Math.max(s.y + Math.min(0.7, 0.16 * out), s.y + (h - s.y) * k)
}
// The nearest dry land to a point on open water, or the point itself.
export function ashore(x, z, c) {
  const wet = (a, b) => { const s = stillAt(a, b, c); return s && s.in > -6 && !s.frozen }
  if (!c.dem || !wet(x, z)) return { x, z }
  const max = c.dem.size * c.dem.res
  for (let r = 8; r < max; r *= 1.12) {
    const n = Math.min(120, 16 + Math.floor(r / 25))
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r, u = X / c.dem.res + c.dem.px0, v = Z / c.dem.res + c.dem.pz0
      if (u > 8 && v > 8 && u < c.dem.size - 8 && v < c.dem.size - 8 && !wet(X, Z)) return { x: X, z: Z }
    }
  }
  return { x, z } // nothing but sea
}
