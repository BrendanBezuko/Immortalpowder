// Terrain features, all analytic height deltas (pure, no three.js) so physics, rendering and tests share them.
//  - Natural features, one per 90 m cell by hash: wind lips, pillow fields, gullies, chutes, spines, cliff drops.
//  - Mounds of powder. The terrain parks are in park.js.
// Coordinates: "a" is distance down the fall line (a = -z); v is the lateral offset (x).
import { hash2, fbm } from './terrain.js'
import { alpineAt, inMassif, massifAdd } from './alpine.js'
import { pillowTops } from './pillows.js'
import { nearPark } from './park.js'
import { nearRoad } from './roads.js'
import { hornsNear } from './horns.js'
import { lieAt } from './relief.js'
import { riverAt } from './water.js'
import { lakeEdge } from './gnarl.js'
import { stillAt, onStill } from './still.js'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// ---------- natural features ----------
export const NCELL = 90
const NATURAL_TYPES = ['lip', 'pillows', 'gully', 'chute', 'spine', 'drop', 'couloir', 'cornice', 'garden', 'icefall', 'lake', 'cave', 'boulders', 'well', 'bench']
const NATURAL_W = [0.16, 0.1, 0.1, 0.08, 0.08, 0.1, 0.12, 0.1, 0.1, 0.08, 0.06, 0.06, 0.12, 0.1, 0.09]
export const NATURAL_NAMES = {
  lip: 'Wind lip', pillows: 'Pillow field', gully: 'Natural gully', chute: 'Chute', spine: 'Spine', drop: 'Cliff drop',
  couloir: 'Couloir', cornice: 'Cornice', garden: 'Rock garden', icefall: 'Frozen waterfall', lake: 'Mountain lake', cave: 'Ice cave',
  boulders: 'Boulder gully', well: 'Rock well', bench: 'Bench',
}
// on a real mountain each is turned to face down the slope it lies on; its crests carry their own cornices (relief.js)
const DEM_TYPES = ['lip', 'pillows', 'gully', 'chute', 'spine', 'drop', 'couloir', 'garden', 'boulders', 'well', 'bench', 'icefall', 'cave']
const DEM_W = [0.1, 0.13, 0.06, 0.09, 0.07, 0.1, 0.13, 0.1, 0.12, 0.1, 0.1, 0.09, 0.08]
// how steep the ground has to be, and may be, for each
const PITCH = { lip: [0.2, 0.9], gully: [0.25, 1], chute: [0.5, 1.4], spine: [0.35, 1.2], drop: [0.3, 1], couloir: [0.6, 1.5], boulders: [0.28, 1], well: [0.2, 1], bench: [0.35, 1], pillows: [0.15, 1.1], garden: [0.1, 1.1], icefall: [0.3, 1.3], cave: [0.2, 0.85] }

// worked out once per cell and kept: every height on the mountain asks
let naturals = { map: new Map() }
export function naturalInCell(ix, iz, c) {
  if (!((c.features ?? 0) > 0)) return null
  const k = naturals, dem = c.dem || null
  if (k.seed !== c.seed || k.features !== c.features || k.park !== c.park || k.dem !== dem || k.place !== c.place || k.resort !== c.resort || k.relief !== c.relief || k.slope !== c.slope || k.map.size > 20000)
    naturals = { seed: c.seed, features: c.features, park: c.park, dem, place: c.place, resort: c.resort, relief: c.relief, slope: c.slope, map: new Map() }
  const key = (ix + 32768) * 1048576 + (iz + 524288)
  let f = naturals.map.get(key)
  if (f === undefined) naturals.map.set(key, (f = makeNatural(ix, iz, c)))
  return f
}
function makeNatural(ix, iz, c) {
  const d = c.features
  if (hash2(ix, iz, c.seed + 700) > d * 0.62) return null
  const jit = c.dem ? 0.1 : 0.3 // turned features need all the room there is
  const cx = (ix + 0.5 + (hash2(ix, iz, c.seed + 702) - 0.5) * jit) * NCELL
  const cz = (iz + 0.5 + (hash2(ix, iz, c.seed + 703) - 0.5) * jit) * NCELL
  if (cx * cx + cz * cz < 45 * 45) return null // keep the start area clear
  if (nearPark(cx, cz, c, NCELL / 2) || nearRoad(cx, cz, c, 42) || hornsNear(cx, cz, c, 30).length || c.resort?.touches(cx, cz, 30)) return null // a park is shaped by its own features
  if (riverAt(cx, cz, c) || onStill(cx, cz, c, 45)) return null
  let r = hash2(ix, iz, c.seed + 701), type = NATURAL_TYPES[0]
  const allowed = c.dem ? DEM_TYPES : NATURAL_TYPES
  const w = c.dem ? DEM_W : NATURAL_W
  const tot = w.reduce((s, v) => s + v, 0)
  r *= tot
  for (let i = 0; i < allowed.length; i++) if ((r -= w[i]) < 0) { type = allowed[i]; break }
  const high = alpineAt(cx, cz, c)
  if (type === 'boulders' && high > 0.35) type = 'well' // boulders gather in gullies in the forest; up high the wind digs round towers
  else if (type === 'well' && high < 0.6) type = 'boulders'
  let fx = 0, fz = -1, ox = 0, oz = 0, slope = c.slope
  if (c.dem) {
    const l = lieAt(cx, cz, c)
    fx = l.fx
    fz = l.fz
    slope = l.g
    if (slope < PITCH[type][0] || slope > PITCH[type][1]) {
      if (slope < 0.35 || slope > 1.4) return null
      type = high > 0.5 ? (slope > 0.6 ? 'couloir' : 'spine') : slope < 1 ? 'boulders' : 'chute'
    }
  }
  if ((type === 'pillows' || type === 'garden') && high > 0.35) return null // boulders are a lower mountain thing
  for (const [a, b] of [[0, 0], [30, 30], [-30, 30], [30, -30], [-30, -30]]) if (inMassif(cx + a, cz + b, c)) return null
  return { type, cx: cx + ox, cz: cz + oz, mx: cx, mz: cz, fx, fz, slope, r1: hash2(ix, iz, c.seed + 710), r2: hash2(ix, iz, c.seed + 711), ix, iz }
}


// Metres down the hill and across it from the middle of a feature.
export const downOf = (f, x, z) => (x - f.cx) * f.fx + (z - f.cz) * f.fz
export const acrossOf = (f, x, z) => (z - f.cz) * f.fx - (x - f.cx) * f.fz

export const FIELD_R = 40
function pillowField(f, x, z, c) {
  const dx = x - f.cx, dz = z - f.cz
  const edge = smooth(FIELD_R, FIELD_R - 7, Math.hypot(dx * 1.15, dz))
  return edge > 0 ? edge * pillowTops(downOf(f, x, z), acrossOf(f, x, z), f.type === 'garden' ? 10 : 13, f.ix, f.iz, c.seed) * 1.35 : 0
}

// 1 in a feature .. 0 before the edge of its cell, whichever way it is turned
const roomIn = (f, x, z) => smooth(43, 35, Math.hypot(x - f.mx, z - f.mz))
function naturalAdd(f, x, z, c) {
  const room = c.dem && f.type !== 'pillows' && f.type !== 'garden' ? roomIn(f, x, z) : 1
  return room > 0 ? room * naturalShape(f, x, z, c) : 0
}
// wind-packed snow hanging over the way in to a chute, W metres either side
const mouth = (du, av, W, H) => (du < -33 || du > -19.3 ? 0 : H * smooth(W + 5, W, av) * (du <= -20 ? Math.pow(smooth(-33, -20, du), 1.8) : 1 - smooth(-20, -19.3, du)))
function naturalShape(f, x, z, c) {
  const du = downOf(f, x, z) // downhill from the feature centre
  const v = acrossOf(f, x, z)
  const av = Math.abs(v)
  switch (f.type) {
    case 'lip': { // natural kicker: long gentle rise, sharp little drop
      const H = 1.6 + f.r1 * 2.2, W = 5 + f.r2 * 5
      const w = smooth(W + 2.5, W - 0.5, av)
      if (du < -18 || du > 1.3) return 0
      return du <= 0 ? H * Math.pow(smooth(-18, 0, du), 1.5) * w : H * (1 - smooth(0, 1.3, du)) * w
    }
    case 'pillows':
    case 'garden': // the garden's boulders come from rockInCell
      return pillowField(f, x, z, c)
    case 'gully': { // natural halfpipe
      const Wg = 7 + f.r1 * 3, D = 2.6 + f.r2 * 1.6
      const fa = smooth(-25, -13, du) * smooth(25, 13, du)
      return -D * fa * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, av / Wg)))
    }
    case 'chute': { // narrow, steep-walled couloir
      const Wc = 4.5 + f.r1 * 2, D = 4.5 + f.r2 * 2
      const fa = smooth(-25, -12, du) * smooth(25, 12, du)
      return (av < Wc ? -D * fa * Math.pow(1 - av / Wc, 1.4) : 0) + mouth(du, av, Wc + 3, 1.6 + f.r2 * 1.2)
    }
    case 'spine': { // knife-edge ridge
      const A = 2.8 + f.r1 * 1.8, Wr = 7 + f.r2 * 2
      const fa = smooth(-25, -12, du) * smooth(25, 12, du)
      return av < Wr ? A * fa * Math.pow(1 - av / Wr, 2) : 0
    }
    case 'couloir': { // a slot between rock buttresses, steeper than the face around it
      const Wc = 3.2 + f.r1 * 1.6, A = 3.4 + f.r2 * 2.4
      const fa = smooth(-30, -18, du) * smooth(30, 18, du)
      const wall = smooth(Wc, Wc + 2.2, av) * (1 - smooth(Wc + 5, Wc + 24, av)) // rises beside the slot, then eases back into the face
      const slot = av < Wc ? -1.5 * (1 - av / Wc) : 0
      const tilt = -(du / 30) * 3.5 * (1 - smooth(Wc + 5, Wc + 24, av)) // high entrance, low exit
      return fa * (A * wall + slot + tilt) + mouth(du, av, Wc + 4, 1.8 + f.r1 * 1.5)
    }
    case 'cornice': { // wind-built roll along a ridge with a sheer lee face
      const H = 3 + f.r1 * 2.5, W = c.dem ? 26 + f.r2 * 8 : 13 + f.r2 * 5 // all along a real crest
      const w = smooth(W + 2.5, W - 1, av)
      const lee = c.dem ? 2.6 : 0.5 // on a crest that crosses the grid at any angle a sheerer face comes out as saw teeth
      if (du < -16 || du > lee) return 0
      return du <= 0 ? H * Math.pow(smooth(-16, 0, du), 1.8) * w : H * (1 - smooth(0, lee, du)) * w
    }
    case 'icefall': { // a cliff band where a stream froze on its way over: tall, sheer, with a run-out
      const { D, W } = icefallSize(f)
      // a bowl the water has worn back into the hill, not a slot: deepest in the middle, its rim curving round and coming
      // down to meet the slope at the sides, and ragged all along
      const rag = fbm(x * 0.13, z * 0.13, c.seed + 815, 2) - 0.5, side = smooth(2.5, 7, av)
      const w = smooth(W * 1.8, W * 0.5, av + rag * 7 * side), dn = du - side * (5.5 * (av / W) * (av / W) + rag * 5)
      // and the bed of the creek that feeds it, coming down to the lip
      const bed = du < 0 ? 0.9 * smooth(3.4, 1.2, Math.abs(v - creekOf(f, du))) * smooth(-creekLen(f), 11 - creekLen(f), du) : 0
      return -D * smooth(-1, 1 + side * 2.5, dn) * (1 - smooth(9, 31, du)) * w - bed
    }
    case 'boulders': { // a winding gully choked with boulders and pillows; the boulders come from rockInCell
      const { W, D } = boulderSize(f), a = Math.abs(v - windOf(f, du)), fa = smooth(-38, -22, du) * smooth(38, 22, du)
      const bed = 0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, a / W))
      return fa * (-D * bed + 0.42 * pillowTops(du, v, 7, f.ix, f.iz, c.seed + 9) * smooth(W + 5, W - 2, a) * smooth(1.5, 4.5, a)) // a way through down the middle
    }
    case 'well': { // a tower of rock with the snow scooped out round it by the wind, deepest on the uphill side
      const { R, H, D } = wellSize(f), d = Math.hypot(du, v), n = fbm(x * 0.09, z * 0.09, c.seed + 812, 2) - 0.5, r = d * (1 + 0.45 * n)
      const tower = H * (1 - smooth(R * 0.66, R, r)) * (0.9 + 1.5 * n)
      const above = 0.5 - 0.5 * (du / Math.max(1, d)) // 1 uphill of it, 0 below
      const pit = smooth(R - 2, R + 1.5, r) * smooth(R + 10, R + 3, r) * D * (0.12 + 0.88 * smooth(0.1, 0.75, above))
      const rim = smooth(R + 7, R + 11, r) * smooth(R + 17, R + 11.5, r) * 1.3 * above
      return tower - pit + rim
    }
    case 'bench': { // a shelf in the slope: the hill eases off to nearly flat, then drops away steeper
      const B = 15 + f.r1 * 5, W = 19 + f.r2 * 9, ease = Math.max(0, f.slope - 0.1) * 0.85
      return ease * Math.max(-B, Math.min(B, du)) * smooth(-40, -B - 2, du) * smooth(41, B + 2, du) * smooth(W + 12, W, av)
    }
    case 'cave': { // a deep gully; the arch over it is a prop (see World)
      const k = caveSize(f), fa = smooth(-28 * k.sz, -14 * k.sz, du) * smooth(28 * k.sz, 14 * k.sz, du)
      return -CAVE.D * fa * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, av / (CAVE.W * k.sx))))
    }
    case 'drop': { // sudden drop with a built-in landing that rises back to grade
      const D = 4 + f.r1 * 5, W = 9 + f.r2 * 5
      const w = smooth(W + 3, W - 1, av)
      return -D * smooth(-1.5, 1.5, du) * (1 - smooth(8, 24, du)) * w
    }
  }
  return 0
}

export const CAVE = { W: 8, D: 3.6, R: 7.2, L: 20 }
// No two caves are alike: each is that arch made wider or narrower, higher or lower, a short span or a long tunnel,
// and more rock or more ice (ice 0..1).
export const caveSize = (f) => ({ sx: 0.8 + 0.65 * f.r1, sy: 0.8 + 0.6 * f.r2, sz: 0.65 + 0.85 * ((f.r1 * 7.3 + f.r2 * 3.1) % 1), ice: (f.r1 * 3.7 + f.r2 * 5.9) % 1 })
// A frozen waterfall does not come out of nowhere: a creek runs down to its lip, frozen over, and the ice spreads out
// below it. creekOf: where the creek is, metres across, at du down the hill. icefallIce: is (du, v) on that ice.
// how far up the hill the creek can be followed, metres: up to 40, less where the ground it would cross is not this
// feature's own (0: no creek to speak of)
export function creekLen(f) {
  const ux = -f.fx, uz = -f.fz, M = 8, lim = (p, u, i) => (Math.abs(u) < 1e-6 ? Infinity : ((u > 0 ? (i + 1) * NCELL - M : i * NCELL + M) - p) / u)
  const t = Math.min(40, lim(f.cx, ux, f.ix), lim(f.cz, uz, f.iz))
  return t > 12 ? t : 0
}
export const creekOf = (f, du) => 3.2 * Math.sin(du * 0.11 + f.r1 * 6) * Math.min(1, Math.max(0, -du / 9))
export function icefallIce(f, du, v) {
  const W = icefallSize(f).W, av = Math.abs(v)
  if (du < -1) return du > 1 - creekLen(f) && Math.abs(v - creekOf(f, du)) < 1.5 + 1.6 * Math.max(0, 1 + du / 9) * (W / 9)
  if (du < 2.5) return av < W * 0.28 // the ice itself is a model; this is the ground behind it
  return du < 17 && av < W * 0.6 * (1 - (du - 2.5) / 19) + 1.5 * Math.sin(du * 1.3 + f.r2 * 5)
}
// which of its looks a frozen waterfall has (models.js), and the colour of its ice: clear grey-blue, blue, or nearly white
export const icefallLook = (f) => ({ kind: Math.floor(((f.r1 * 5.3 + f.r2 * 2.9) % 1) * 3), tint: [[0.72, 0.84, 0.9], [0.5, 0.78, 1], [1, 1, 1]][Math.floor(((f.r1 * 2.3 + f.r2 * 7.7) % 1) * 3)] })
export const icefallSize = (f) => ({ D: 8 + f.r1 * 8, W: 8 + f.r2 * 5 })
// The point v metres across a feature and w metres up the hill from its middle (the frame its model is built in).
export const fromFeature = (f, v, w) => ({ x: f.cx - w * f.fx - v * f.fz, z: f.cz - w * f.fz + v * f.fx })
// how its model is turned to stand that way
export const turnOf = (f) => Math.atan2(-f.fx, -f.fz)
// A lake is level, so on a steep face a wide one would stand out of it like a shelf: the steeper, the smaller.
export const lakeRadius = (f, c) => Math.min(14 + f.r1 * 14, Math.max(7, 13 / Math.max(0.1, c.slope)))
// The water's edge, metres past R, before the shore wanders in from it (lakeEdge).
export const SHORE = 2
// Half the lakes are frozen over; the others are open water, to skim across or fall into (physics.js).
export const lakeOpen = (f) => (f.r2 * 7.9 + f.r1 * 3.3) % 1 < 0.5
export const GARDEN_R = 30
export const boulderSize = (f) => ({ W: 10 + f.r1 * 4, D: 2.8 + f.r2 * 1.8 })
export const windOf = (f, du) => 4 * Math.sin(du * 0.09 + f.r1 * 6)
export const wellSize = (f) => ({ R: 6.5 + f.r1 * 4.5, H: 11 + f.r2 * 13, D: 3 + f.r1 * 3.5 })

// The natural feature whose cell contains (x, z), if any.
export function naturalAt(x, z, c) {
  if (!((c.features ?? 0) > 0)) return null
  return naturalInCell(Math.floor(x / NCELL), Math.floor(z / NCELL), c)
}

// Frozen lake: how much of the lake is at (x, z) (1 on the ice, fading over the shore), and its centre.
export function lakeAt(x, z, c) {
  if (c.dem) { // a real one, or the sea: read as if this spot were its middle
    const s = stillAt(x, z, c)
    return s && s.in > 0 ? { m: 0, d: -s.in, R: -SHORE, cx: x, cz: z, open: !s.frozen, bank: 0, real: true, sea: s.sea } : null
  }
  const f = naturalAt(x, z, c)
  if (!f || f.type !== 'lake') return null
  const R = lakeRadius(f, c)
  const d = Math.hypot(x - f.cx, z - f.cz) + lakeEdge(x, z, R), open = lakeOpen(f)
  const m = 1 - smooth(R + 2.7, R + 15.4, d)
  // d: metres from the middle with the bays taken out. An open one has a low bank all round, so the water is held in.
  return m > 0 ? { m, d, cx: f.cx, cz: f.cz, R, open, bank: open ? 0.35 * smooth(R + SHORE - 0.8, R + SHORE + 0.7, d) : 0 } : null
}

// True where a feature has to stay open to ride: no trees or boulders in a couloir's slot, under a cave arch,
// or on the face and run-out of a frozen waterfall.
export function keepClear(x, z, c) {
  const f = naturalAt(x, z, c)
  if (!f) return false
  const du = downOf(f, x, z), av = Math.abs(acrossOf(f, x, z))
  if (f.type === 'gully') return av < 13 && Math.abs(du) < 29 // a natural halfpipe is a halfpipe: nothing in it
  if (f.type === 'well') return Math.hypot(du, av) < wellSize(f).R + 13
  if (f.type === 'chute') return av < 6 && Math.abs(du) < 34
  if (f.type === 'boulders') return Math.abs(acrossOf(f, x, z) - windOf(f, du)) < 3.2 && Math.abs(du) < 38
  if (f.type === 'cave') return av < (CAVE.R + 5) * caveSize(f).sx && Math.abs(du) < (CAVE.L / 2 + 6) * caveSize(f).sz
  if (f.type === 'couloir') return av < 7 && Math.abs(du) < 32
  if (f.type === 'icefall') return (av < icefallSize(f).W + 2 && du > -6 && du < 26) || (du <= -6 && du > -creekLen(f) && Math.abs(acrossOf(f, x, z) - creekOf(f, du)) < 4)
  if (f.type === 'cornice') return av < (c.dem ? 34 : 18) && du > -4 && du < 14
  return false
}

// 0 in the open .. 1 deep in a cave, out of the wind.
export function inCave(x, z, c) {
  const f = naturalAt(x, z, c)
  if (f?.type !== 'cave') return 0
  const k = caveSize(f), du = Math.abs(downOf(f, x, z)), half = (CAVE.L / 2) * k.sz
  return Math.abs(acrossOf(f, x, z)) < CAVE.R * k.sx ? smooth(half + 3, half * 0.4, du) : 0
}

// Features that need a model drawn at them (frozen waterfalls, cave arches), within a rectangle.
export function featurePropsInRect(x0, z0, x1, z1, c) {
  const out = []
  if (!((c.features ?? 0) > 0)) return out
  for (let ix = Math.floor(x0 / NCELL); ix <= Math.floor(x1 / NCELL); ix++)
    for (let iz = Math.floor(z0 / NCELL); iz <= Math.floor(z1 / NCELL); iz++) {
      const f = naturalInCell(ix, iz, c)
      if (f && (f.type === 'icefall' || f.type === 'cave' || (f.type === 'lake' && !c.dem && lakeOpen(f)))) out.push(f)
    }
  return out
}

// ---------- powder pillows and mounds ----------
// One possible mound per 8 m cell, gathered into tight fields with wide open slopes between them, mostly below the alpine. Each is a shelf of snow with a long back and a short steep downhill face, so a line of
// them rides as a staircase of drops. Radii never exceed a cell, so a point only sees its 3 x 3 neighbours.
export const MCELL = 8
const DOWN = { fx: 0, fz: -1 }
let moundCache = { map: new Map() }
function moundMap(c) {
  const m = moundCache, dem = c.dem || null
  if (m.seed !== c.seed || m.pillows !== c.pillows || m.features !== c.features || m.park !== c.park || m.dem !== dem || m.place !== c.place || m.resort !== c.resort || m.slope !== c.slope || m.relief !== c.relief || m.map.size > 60000)
    moundCache = { seed: c.seed, pillows: c.pillows, features: c.features, park: c.park, dem, place: c.place, resort: c.resort, slope: c.slope, relief: c.relief, map: new Map() }
  return moundCache.map
}

export function moundInCell(ix, iz, c) {
  const cx = (ix + hash2(ix, iz, c.seed + 741)) * MCELL
  const cz = (iz + hash2(ix, iz, c.seed + 742)) * MCELL
  const field = fbm(cx * 0.012 + 5, cz * 0.012, c.seed + 743, 2)
  const tight = smooth(0.56, 0.64, field) // in a field, or a stray out on the open slope
  if (hash2(ix, iz, c.seed + 740) > c.pillows * (0.05 + 1.25 * tight) * (1 - 0.9 * alpineAt(cx, cz, c))) return null
  if (cx * cx + cz * cz < 28 * 28) return null // the start stays smooth
  if (nearPark(cx, cz, c) || nearRoad(cx, cz, c, 9) || c.resort?.on(cx, cz) > 0) return null // parks are groomed
  if (pillowCountry(cx, cz, c) > 0.15) return null // pillow country has its own
  {
    // shaped features keep their run-in, lip and landing clean; pillow fields and rock gardens just get more
    const f = naturalAt(cx, cz, c)
    if (f && (f.type === 'pillows' || f.type === 'garden')) {
      if (Math.hypot(cx - f.cx, cz - f.cz) < FIELD_R + 4) return null // they have their own
    } else if (f) {
      if (f.type === 'lake' ? Math.hypot(cx - f.cx, cz - f.cz) < lakeRadius(f, c) + 18 : Math.abs(acrossOf(f, cx, cz)) < 18 && Math.abs(downOf(f, cx, cz)) < 32) return null
    }
  }
  if (inMassif(cx, cz, c)) return null // chutes run clean
  const r = hash2(ix, iz, c.seed + 744)
  const A = 0.7 + r * 1.1 + tight * (0.5 + r * 1.1) // waist high out in the open, head high in a field
  const R = 4 + r * 1.4 + tight * 1.8
  const l = c.dem ? lieAt(cx, cz, c) : DOWN
  return { cx, cz, fx: l.fx, fz: l.fz, A, ix2: 1 / (R * R), iu2: 1 / Math.min(MCELL * MCELL, R * R * 1.3), id2: 1 / Math.max(9, R * R * 0.42) }
}

export function moundAdd(x, z, c) {
  if (!((c.pillows ?? 0) > 0)) return 0
  const map = moundMap(c)
  const ix0 = Math.floor(x / MCELL), iz0 = Math.floor(z / MCELL)
  let s = 0, top = 0
  for (let ix = ix0 - 1; ix <= ix0 + 1; ix++)
    for (let iz = iz0 - 1; iz <= iz0 + 1; iz++) {
      const key = (ix + 32768) * 1048576 + (iz + 524288)
      let m = map.get(key)
      if (m === undefined) map.set(key, (m = moundInCell(ix, iz, c)))
      if (!m) continue
      const dx = x - m.cx, dz = z - m.cz, du = dx * m.fx + dz * m.fz, v = dz * m.fx - dx * m.fz
      const d2 = v * v * m.ix2 + du * du * (du < 0 ? m.iu2 : m.id2) // uphill is the long back of the shelf
      if (d2 >= 1) continue
      const h = m.A * (1 - d2 * d2) // fat and flat topped
      s += h
      top = Math.max(top, h)
    }
  return top + (s - top) * 0.15 // neighbours keep a crease between them instead of melting together
}

// Pillow country: whole hillsides of it, hundreds of metres across, the way it really lies on steep ground in the
// forest and up to the tree line, not one small patch. How much of it there is at a point, 0..1: worked out on a
// 24 m grid (kept) and blended between, so a field fades in at its edge.
const BCELL = 24
function bigCorner(ix, iz, c) {
  const store = (moundMap(c), (moundCache.big ||= new Map())), key = (ix + 50000) * 100000 + iz + 50000
  let m = store.get(key)
  if (m !== undefined) return m
  const x = ix * BCELL, z = iz * BCELL
  m = (c.pillows ?? 0) * smooth(0.52, 0.63, fbm(x * 0.0035 + 9, z * 0.0035, c.seed + 771, 2)) * smooth(0.6, 0.35, alpineAt(x, z, c))
  if (m > 0 && x * x + z * z < 70 * 70) m = 0
  if (m > 0 && c.dem) { const g = lieAt(x, z, c).g; m *= smooth(0.15, 0.3, g) * smooth(1.3, 1, g) }
  if (m > 0 && (nearPark(x, z, c) || c.resort?.on(x, z) > 0 || c.resort?.under?.(x, z) || inMassif(x, z, c))) m = 0
  if (m > 0) { const r = riverAt(x, z, c); if (r && r.d < r.w + 14) m = 0 }
  if (m > 0 && (c.features ?? 0) > 0) { // shaped features keep their run-in and landing clean
    const fx = Math.floor(x / NCELL), fz = Math.floor(z / NCELL)
    for (let a = -1; a <= 1 && m > 0; a++) for (let b = -1; b <= 1; b++) {
      const f = naturalInCell(fx + a, fz + b, c)
      if (f && f.type !== 'pillows' && f.type !== 'garden' && Math.hypot(x - f.mx, z - f.mz) < 52) { m = 0; break }
    }
  }
  store.set(key, m)
  return m
}
export function pillowCountry(x, z, c) {
  if (!((c.pillows ?? 0) > 0)) return 0
  const gx = x / BCELL, gz = z / BCELL, ix = Math.floor(gx), iz = Math.floor(gz), u = gx - ix, v = gz - iz
  const a = bigCorner(ix, iz, c), b = bigCorner(ix + 1, iz, c), d = bigCorner(ix, iz + 1, c), e = bigCorner(ix + 1, iz + 1, c)
  return a + b + d + e > 0 ? (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v : 0
}
// the pillows themselves: house-sized, packed shoulder to shoulder, twice head high and more in the thick of a field
const countryAdd = (x, z, c) => { const m = pillowCountry(x, z, c); return m > 0.02 ? Math.min(1, m * 1.6) * (1.15 + 0.6 * m) * pillowTops(-z, x, 15, 3, 7, c.seed + 60) : 0 }

// Snow piles where mounds and pillows overlap would add up into towers. Past head height the pile only creeps up.
const PILE = 1.9
export const settlePile = (s) => (s <= PILE ? s : PILE + 1.3 * (1 - Math.exp((PILE - s) / 1.3)))

// Total height added by features at (x, z).
// 1 in the middle of a shaped feature .. 0 outside: the carving in relief.js leaves it as it was made
export function shapedAt(x, z, c) {
  const f = naturalAt(x, z, c)
  return f && f.type !== 'pillows' && f.type !== 'garden' ? smooth(43, 28, Math.hypot(x - f.mx, z - f.mz)) : 0
}

// coarse: seen from far off, so without the mounds
export function featureAdd(x, z, c, coarse = false) {
  let h = 0, piles = coarse ? 0 : moundAdd(x, z, c)
  if ((c.features ?? 0) > 0) {
    const ix = Math.floor(x / NCELL), iz = Math.floor(z / NCELL)
    const f = naturalInCell(ix, iz, c)
    const big = coarse ? 0 : countryAdd(x, z, c)
    if (f && (f.type === 'pillows' || f.type === 'garden')) h += Math.max(big, naturalAdd(f, x, z, c)) // one pillow deep everywhere, so nothing to settle
    else h += big + (f ? naturalAdd(f, x, z, c) : 0)
    h += massifAdd(x, z, c)
  }
  return h + settlePile(piles)
}
