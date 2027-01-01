// The high mountain (pure, no three.js): where it is, and the big faces that stand in it. Three kinds:
//  - rock: buttresses split by chutes. Up there rock comes as whole faces; loose boulders belong lower down.
//  - spines: an Alaskan wall, steep and fluted with sharp snow ridges that branch on the way down.
//  - ridge: steep ridge lines with fat pillows stacked down their crests. These also turn up lower on the mountain.
import { hash2, fbm, jag, procBase } from './terrain.js'
import { demHeight, treeLine } from './dem.js'
import { pillowTops } from './pillows.js'
import { nearPark } from './park.js'
import { nearRoad } from './roads.js'
import { hornsNear } from './horns.js'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// 0 in the forest .. 1 in the open alpine. Real mountains go by their tree line. A generated run starts high, drops into
// the trees before the park, and as it never ends, crosses another high shoulder every couple of kilometres.
const HIGH = 420
export const SHOULDER = 2150, EVERY = 2300, LONG = 1050 // the first one is well below the park
export function alpineAt(x, z, c) {
  if (c.school) return 0
  if (c.dem) return smooth(treeLine(c) - 250, treeLine(c) + 100, demHeight(c.dem, x, z) * (c.relief ?? 1))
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
  if (k.seed !== c.seed || k.features !== c.features || k.park !== c.park || k.place !== c.place || k.resort !== c.resort || k.dem !== dem || k.relief !== c.relief || k.slope !== c.slope || k.map.size > 20000)
    cache = { seed: c.seed, features: c.features, park: c.park, place: c.place, resort: c.resort, dem, relief: c.relief, slope: c.slope, map: new Map() }
  return cache.map
}

const shiftOf = (iz) => (iz & 1 ? 0 : 0.5) // every other row is shifted, so faces do not line up

function makeMassif(ix, iz, c) {
  const cx = (ix + 0.5 + shiftOf(iz)) * MASSIF, cz = (iz + 0.5) * MASSIF
  const first = !c.dem && cx === 0 && iz === -2 // straight down from the start of a generated run: always something to ride
  const high = alpineAt(cx, cz, c)
  if (!first && hash2(ix, iz, c.seed + 800) > c.features * (high > 0.6 ? 1.05 : 0.35)) return null
  if (Math.hypot(cx, cz) < REACH + 50) return null // room to start
  if (high <= 0.6 && high > 0.2) return null // below the alpine only pillow ridges
  if ((!first && (nearPark(cx, cz, c, REACH) || nearRoad(cx, cz, c, REACH))) || c.resort?.touches(cx, cz, 62)) return null // it eases off towards a run beside it
  if (!first && hornsNear(cx, cz, c, 40).some((h) => Math.hypot(h.x - cx, h.z - cz) < h.R + 40)) return null // a peak stands there
  const pick = hash2(ix, iz, c.seed + 820)
  const kind = high <= 0.6 ? 'ridge' : pick < 0.42 ? 'rock' : pick < 0.78 ? 'spines' : 'ridge'
  let fx = 0, fz = -1, pitch = Infinity
  // the gentlest stretch the face lies across: it may never add more climb than that has fall, or it would dam up a hollow
  if (!c.dem) for (let a = -100; a < 100; a += 25) for (const v of [-40, 0, 40]) pitch = Math.min(pitch, (procBase(cx + v, cz - a, c, 1) - procBase(cx + v, cz - a - 25, c, 1)) / 25)
  if (c.dem) {
    // face down the real slope; none on ground too flat to hold a chute, or already a wall
    const h = (dx, dz) => demHeight(c.dem, cx + dx, cz + dz) * (c.relief ?? 1), e = 60
    const gx = (h(e, 0) - h(-e, 0)) / (2 * e), gz = (h(0, e) - h(0, -e)) / (2 * e), g = Math.hypot(gx, gz)
    if (g < 0.4 || g > 1.7) return null
    pitch = g * 0.8
    fx = -gx / g
    fz = -gz / g
  }
  if (pitch < (kind === 'rock' ? 0.3 : 0.45) && !first) return null
  const big = Math.min(1, Math.max(0.25, (pitch - 0.1) / 0.5))
  const r = (i, s) => hash2(ix * 13 + i, iz, c.seed + s)
  // walls of rock of all widths, and the gaps between them: mostly chutes, now and then no gap at all
  const edges = [], rocks = []
  let v = -HALF_W - r(0, 802) * 30
  for (let i = 0; v < HALF_W + 60; i++) {
    edges.push({ v, gap: r(i, 806) < 0.22 ? -20 : 3.5 + r(i, 807) * 5 }) // half the chute's width
    rocks.push({
      H: r(i, 803) < 0.12 ? 0 : (22 + r(i, 804) * 22) * big, // or one is missing: a wide open apron
      front: 2 + r(i, 805) * 40,
    })
    v += 40 + r(i, 801) * 38
  }
  // an open apron always has an edge to it, so only rock ever joins rock
  edges.forEach((e, i) => { if (e.gap < 0 && !(i && rocks[i].H && rocks[i - 1].H)) e.gap = 4 })
  // the lines on a snow face: crests this far apart, each with its own height
  const apart = kind === 'spines' ? 18 + r(2, 802) * 7 : 36 + r(2, 802) * 9
  const lines = Array.from({ length: 16 }, (_, i) => 0.75 + 0.5 * r(i, 821))
  return { kind, ix, iz, apart, lines, lift: Math.max(first ? 22 : 6, Math.min(44 + r(3, 802) * 14, (pitch - 0.32) * 104)), // leaves enough fall to carry you through deep snow to the brow, and out below
     cx, cz, fx, fz, ph: r(1, 802) * 6.28, edges, rocks }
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
  return massifIn(Math.floor(x / MASSIF - shiftOf(iz)), iz, c)
}

// Is (x, z) in a massif: on its rock, in one of its chutes, or on the run-out below?
export function inMassif(x, z, c) {
  if (c.school) return false
  const m = massifAt(x, z, c)
  return !!m && Math.hypot(x - m.cx, z - m.cz) < REACH
}

// 1 in the middle of a massif .. 0 at its edge
export function massifMask(x, z, c) {
  const m = massifAt(x, z, c)
  return m ? smooth(REACH, REACH - 26, Math.hypot(x - m.cx, z - m.cz)) : 0
}

export function massifAdd(x, z, c) {
  if (c.school) return 0
  const m = massifAt(x, z, c)
  if (!m) return 0
  const h = massifShape(m, x, z, c)
  return c.resort?.by ? h * (1 - c.resort.by(x, z)) : h
}
// A roll of wind-packed snow across the top of the chutes, with a sheer drop on the downhill side.
const LIP = -50
function chuteCornice(m, du, side, far) {
  if (du < LIP - 22 || du > LIP + 0.7) return 0
  const H = (2 + 2.2 * m.lines[3]) * (0.7 + 0.3 * Math.sin(side * 0.07 + m.ph)) * smooth(HALF_W, HALF_W - 26, Math.abs(side)) * smooth(REACH, REACH - 20, far)
  return H * (du <= LIP ? Math.pow(smooth(LIP - 22, LIP, du), 1.8) : 1 - smooth(LIP, LIP + 0.7, du))
}
function massifShape(m, x, z, c) {
  const dx = x - m.cx, dz = z - m.cz
  const far = Math.hypot(dx, dz)
  if (far > REACH && (c.dem || m.kind === 'rock')) return 0
  const du = dx * m.fx + dz * m.fz
  if (du < TOP || du > (m.kind === 'rock' ? END : REACH)) return 0
  const n1 = fbm(x * 0.045 + 3, z * 0.045, c.seed + 810, 2) - 0.5, n2 = fbm(x * 0.11, z * 0.11, c.seed + 808, 2) - 0.5
  const side = dx * -m.fz + dz * m.fx
  if (m.kind !== 'rock') return snowFace(m, du, side, far, n1, n2, c)
  return chuteCornice(m, du, side, far) + buttress(m, du, side, far, n1, n2, x, z, c)
}
function buttress(m, du, side, far, n1, n2, x, z, c) {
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
  // a broken crest: split into blocks and flakes with sheer steps between them, sharp-edged. Stretches of it are
  // smooth slab instead, as real faces are.
  const split = smooth(0.36, 0.56, fbm(x * 0.014 + 31, z * 0.014, c.seed + 812, 2))
  const horns = (0.85 + 0.85 * n2 + 0.5 * n1) * (1 + split * (0.42 * (jag(x, z, 10, c.seed + 813) - 0.5) + 0.2 * (jag(x, z, 3.8, c.seed + 814) - 0.5)))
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

// The face itself: the slope eases off to a brow, then drops away well steeper than the mountain around it.
const BROW = -34, FOOT = 48
function snowFace(m, du, side, far, n1, n2, c) {
  const edge = smooth(HALF_W, HALF_W - 30, Math.abs(side) - n1 * 10) * (c.dem ? smooth(REACH, REACH - 34, far) : 1)
  if (edge <= 0) return 0
  // up to a brow above the mountain, down past it to a foot as far below, and out on an easy run-out
  const t = du < BROW ? (du - TOP) / (BROW - TOP) : du < FOOT ? (FOOT - du) / (FOOT - BROW) : (du - FOOT) / (REACH - FOOT)
  const face = m.lift * (du < BROW ? 0.5 * t : du < FOOT ? t - 0.5 : -0.5 * (1 - Math.min(1, t)))
  const on = smooth(BROW - 6, BROW + 30, du) * smooth(END - 14, FOOT - 12, du) // the lines start under the brow and fade into the run-out
  const spines = m.kind === 'spines'
  // s counts crests across the face; they wander, and lean together
  const v = side + (spines ? 5 : 8) * Math.sin(du * 0.035 + m.ph) + n1 * (spines ? 16 : 14)
  const crest = (gap, off) => {
    const s = v / gap + off, k = Math.floor(s), d = Math.abs(s - k - 0.5) * 2 // 0 on the crest, 1 in the gully
    return { k, d, up: 1 - Math.sqrt(d * d + 0.004) } // a knife edge, just blunt enough to stand on
  }
  if (spines) {
    const a = crest(m.apart, 0.5), b = crest(m.apart / 2, 0.5)
    const size = m.lines[((a.k % 16) + 16) % 16] * (0.95 + 0.6 * n2)
    // halfway down a rib splits off into each gully, so one line becomes two
    const rib = Math.max(0, b.up) * 5 * smooth(-16, 26, du) * smooth(0.35, 0.75, a.d)
    return edge * (face + on * Math.max(0, m.apart * 0.6 * size * Math.max(0, a.up) + rib))
  }
  const a = crest(m.apart, 0.5), size = m.lines[((a.k % 16) + 16) % 16]
  const body = Math.max(0, a.up) * m.apart * 0.46 * size
  const pillows = pillowTops(du, v, 8.5, m.ix, m.iz, c.seed + 5) * 1.25 * smooth(0.85, 0.5, a.d) // stacked down the crest and its shoulders; the gullies run clean
  return edge * (face + on * (body + pillows))
}

// How well the snow holds at (x, z): 1 on spines and pillow ridges, where the wind has plastered it onto anything.
export function plastered(x, z, c) {
  if (c.school) return 0
  const m = massifAt(x, z, c)
  return m && m.kind !== 'rock' ? smooth(REACH, REACH - 24, Math.hypot(x - m.cx, z - m.cz)) : 0
}
