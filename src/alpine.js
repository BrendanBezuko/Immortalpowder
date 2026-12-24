// The high mountain (pure, no three.js): where it is, and the rock massifs that stand in it. Up there the rock comes as
// whole faces split by chutes, not as loose boulders; boulders and the pillows on them belong lower down, in the trees.
import { hash2, fbm } from './terrain.js'
import { demHeight } from './dem.js'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// 0 in the forest .. 1 in the open alpine. Real mountains go by their tree line. A generated run starts high, drops into
// the trees before the park, and as it never ends, crosses another high shoulder every couple of kilometres.
const HIGH = 420, SHOULDER = 1750, EVERY = 2300, LONG = 1050
export function alpineAt(x, z, c) {
  if (c.dem) return smooth(c.dem.treeline - 250, c.dem.treeline + 100, demHeight(c.dem, x, z) * (c.relief ?? 1))
  const a = -z + 30 * Math.sin(x * 0.011 + c.seed)
  if (a < SHOULDER - 100) return smooth(HIGH + 80, HIGH, a)
  const u = (((a - SHOULDER) % EVERY) + EVERY) % EVERY
  return u > EVERY - 100 ? smooth(EVERY - 100, EVERY, u) : smooth(LONG + 100, LONG, u)
}

// ---------- massifs ----------
// One per cell at most: a rank of rock buttresses side by side. Each one's back comes out of the slope at an easier angle
// and ends in a cliff; between them the snow runs straight on down as a chute, its walls getting taller as you go.
export const MASSIF = 220
const HALF_W = 100, TOP = -86, END = 86, REACH = 108
let cache = { map: new Map() }
function cells(c) {
  const k = cache, dem = c.dem || null
  if (k.seed !== c.seed || k.features !== c.features || k.dem !== dem || k.relief !== c.relief || k.slope !== c.slope || k.map.size > 20000)
    cache = { seed: c.seed, features: c.features, dem, relief: c.relief, slope: c.slope, map: new Map() }
  return cache.map
}

function makeMassif(ix, iz, c) {
  if (hash2(ix, iz, c.seed + 800) > c.features * 1.05) return null
  const cx = (ix + 0.5 + (iz & 1 ? 0.5 : 0)) * MASSIF, cz = (iz + 0.5) * MASSIF // every other row is shifted, so chutes do not line up
  if (Math.hypot(cx, cz) < REACH + 50) return null // room to start
  if (alpineAt(cx, cz, c) < 0.6) return null
  let fx = 0, fz = -1
  if (c.dem) {
    // face down the real slope; none on ground too flat to hold a chute, or already a wall
    const h = (dx, dz) => demHeight(c.dem, cx + dx, cz + dz) * (c.relief ?? 1), e = 60
    const gx = (h(e, 0) - h(-e, 0)) / (2 * e), gz = (h(0, e) - h(0, -e)) / (2 * e), g = Math.hypot(gx, gz)
    if (g < 0.4 || g > 1.7) return null
    fx = -gx / g
    fz = -gz / g
  }
  const r = (i, s) => hash2(ix * 13 + i, iz, c.seed + s)
  // walls of rock of all widths, and the gaps between them: mostly chutes, now and then no gap at all
  const edges = [], rocks = []
  let v = -HALF_W - r(0, 802) * 30
  for (let i = 0; v < HALF_W + 60; i++) {
    edges.push({ v, gap: r(i, 806) < 0.22 ? -20 : 3.5 + r(i, 807) * 5 }) // half the chute's width
    rocks.push({
      H: r(i, 803) < 0.12 ? 0 : 22 + r(i, 804) * 22, // or one is missing: a wide open apron
      front: 2 + r(i, 805) * 40,
    })
    v += 40 + r(i, 801) * 38
  }
  // an open apron always has an edge to it, so only rock ever joins rock
  edges.forEach((e, i) => { if (e.gap < 0 && !(i && rocks[i].H && rocks[i - 1].H)) e.gap = 4 })
  return { cx, cz, fx, fz, ph: r(1, 802) * 6.28, edges, rocks }
}

export function massifIn(ix, iz, c) {
  const map = cells(c), key = (ix + 32768) * 1048576 + (iz + 524288)
  let m = map.get(key)
  if (m === undefined) map.set(key, (m = makeMassif(ix, iz, c)))
  return m
}
export function massifAt(x, z, c) {
  if (!((c.features ?? 0) > 0)) return null
  const iz = Math.floor(z / MASSIF)
  return massifIn(Math.floor(x / MASSIF - (iz & 1 ? 0.5 : 0)), iz, c)
}

// Is (x, z) in a massif: on its rock, in one of its chutes, or on the run-out below?
export function inMassif(x, z, c) {
  const m = massifAt(x, z, c)
  return !!m && Math.hypot(x - m.cx, z - m.cz) < REACH
}

export function massifAdd(x, z, c) {
  const m = massifAt(x, z, c)
  if (!m) return 0
  const dx = x - m.cx, dz = z - m.cz
  const far = Math.hypot(dx, dz)
  if (far > REACH) return 0
  const du = dx * m.fx + dz * m.fz
  if (du < TOP || du > END) return 0
  const n1 = fbm(x * 0.045 + 3, z * 0.045, c.seed + 810, 2) - 0.5, n2 = fbm(x * 0.11, z * 0.11, c.seed + 808, 2) - 0.5
  const side = dx * -m.fz + dz * m.fx
  const v = side + 5 * Math.sin(du * 0.04 + m.ph) + n1 * 12 + n2 * 4 // chutes wander, and their walls are broken, not cut
  let k = 0
  while (k < m.edges.length - 2 && v >= m.edges[k + 1].v) k++
  const rock = m.rocks[k], left = m.edges[k], right = m.edges[k + 1]
  if (!rock.H || v < left.v) return 0
  // where two buttresses are joined without a chute, one runs smoothly into the other
  let { H, front } = rock
  const join = (edge, other, d) => {
    if (edge.gap > 0 || !other || d > 14) return
    const w = 0.5 * smooth(14, 0, d)
    H += (other.H - rock.H) * w
    front += (other.front - rock.front) * w
  }
  join(left, m.rocks[k - 1], v - left.v)
  join(right, m.rocks[k + 1], right.v - v)
  front += n1 * 26 + n2 * 9
  const rise = Math.min(1, Math.max(0, (du - TOP) / (front - TOP)))
  const prow = 4 * rise * rise // narrows to a nose at the bottom
  const wall = (edge, d) => smooth(edge.gap + prow, edge.gap + prow + 7, d)
  const body = wall(left, v - left.v) * wall(right, right.v - v) * smooth(HALF_W, HALF_W - 14, Math.abs(side) - n1 * 10) * smooth(REACH, REACH - 16, far)
  if (body <= 0) return 0
  const horns = 0.85 + 0.85 * n2 + 0.5 * n1 // a broken crest
  let h = H * horns * body * Math.pow(rise, 0.95)
  if (du > front) {
    // the face: sheer steps with ledges that hold snow, at no fixed height
    const e = ((du - front) / 15) * 3 + n2 * 1.6 * Math.min(1, (du - front) / 4)
    if (e >= 3) return 0
    const step = Math.max(0, Math.floor(e))
    h *= 1 - (step + smooth(0, 0.72, e - step)) / 3
  }
  return h
}
