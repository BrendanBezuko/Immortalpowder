// Terrain features, all analytic height deltas (pure, no three.js) so physics, rendering and tests share them.
//  - Natural features, one per 90 m cell by hash: wind lips, pillow fields, gullies, chutes, spines, cliff drops.
//  - A terrain park (procedural mountains only): kickers, tabletop, rollers, halfpipe, plus rails and boxes you can grind.
// Coordinates: "a" is distance down the fall line (a = -z); v is the lateral offset (x).
import { hash2, fbm } from './terrain.js'
import { alpineAt, inMassif, massifAdd } from './alpine.js'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// ---------- terrain park layout ----------
export const PARK = { s0: 500, s1: 1380, ramp: 70 }
export const inParkZone = (x, z) => -z > PARK.s0 - 30 && -z < PARK.s1 + 30 && Math.abs(x) < 46

// ∫ of a window that fades in over `ramp`, holds, and fades out. Used to flatten the park's slope.
export function parkRelief(z, c) {
  if (!c.park || c.dem) return 0
  const { s0, s1, ramp: R } = PARK
  const s = -z
  if (s <= s0) return 0
  const k = Math.max(c.slope * 0.45, c.slope - 0.3) // on a steep mountain the park still sits at about 17 degrees
  const up = (t) => R * (t * t * t - (t * t * t * t) / 2)
  if (s < s0 + R) return k * up((s - s0) / R)
  if (s < s1 - R) return k * (R * 0.5 + (s - s0 - R))
  const base = R * 0.5 + (s1 - R - s0 - R)
  if (s < s1) {
    const t = (s - (s1 - R)) / R
    return k * (base + R * (t - (t * t * t - (t * t * t * t) / 2)))
  }
  return k * (base + R * 0.5)
}

export const PARK_JUMPS = [
  { t: 'kicker', x: 0, a: 580, L: 7, H: 1.0, W: 4, gap: 7, Hl: 1.1, Ll: 9 },
  { t: 'kicker', x: 0, a: 660, L: 9, H: 1.6, W: 4.5, gap: 11, Hl: 1.7, Ll: 12 },
  { t: 'table', x: 0, a: 760, L: 10, H: 2.0, W: 5, T: 10, Hl: 1.2, Ll: 10 },
  { t: 'kicker', x: 0, a: 880, L: 12, H: 2.6, W: 5.5, gap: 18, Hl: 2.4, Ll: 16 },
  { t: 'rollers', x: 0, a: 980, n: 5, lam: 11, A: 0.8, W: 5 },
  { t: 'kicker', x: 24, a: 600, L: 7, H: 1.1, W: 3.5, gap: 8, Hl: 1.1, Ll: 9 },
  { t: 'rollers', x: 24, a: 700, n: 6, lam: 9, A: 0.6, W: 4 },
  { t: 'kicker', x: 24, a: 830, L: 9, H: 1.8, W: 4, gap: 12, Hl: 1.8, Ll: 12 },
  { t: 'pipe', x: 0, a: 1060, L: 250, R: 3.8, fw: 3 },
]
// Rails and boxes follow the terrain at a fixed height offset. d is the direction from p0 to p1.
export const PARK_RAILS = [
  { kind: 'box', x0: -21, a0: 552, x1: -21, a1: 562, off: 0.55, hw: 0.8 },
  { kind: 'rail', x0: -21, a0: 600, x1: -21, a1: 611, off: 0.8, hw: 0.45 },
  { kind: 'box', x0: -21, a0: 650, x1: -21.5, a1: 664, off: 0.55, hw: 0.8 },
  { kind: 'rail', x0: -21, a0: 710, x1: -20, a1: 722, off: 0.8, hw: 0.45 },
  { kind: 'box', x0: -21, a0: 770, x1: -21, a1: 782, off: 0.55, hw: 0.8 },
  { kind: 'rail', x0: -21, a0: 830, x1: -22, a1: 842, off: 0.8, hw: 0.45 },
  { kind: 'box', x0: -21, a0: 900, x1: -21, a1: 916, off: 0.55, hw: 0.8 },
  { kind: 'rail', x0: -21, a0: 960, x1: -21, a1: 974, off: 0.8, hw: 0.45 },
].map((r) => {
  const dx = r.x1 - r.x0, dz = -(r.a1 - r.a0)
  const len = Math.hypot(dx, dz)
  return { ...r, z0: -r.a0, z1: -r.a1, len, dx: dx / len, dz: dz / len }
})

function jumpAdd(j, x, a) {
  const v = Math.abs(x - j.x)
  if (j.t === 'rollers') {
    const u = a - j.a
    if (u < 0 || u > j.n * j.lam) return 0
    const w = smooth(j.W + 1.2, j.W - 0.8, v)
    return j.A * (0.5 - 0.5 * Math.cos((2 * Math.PI * u) / j.lam)) * w
  }
  if (j.t === 'pipe') {
    const u = a - j.a
    if (u < -10 || u > j.L + 10) return 0
    const f = smooth(-10, 2, u) * smooth(j.L + 10, j.L - 2, u)
    const vv = v - j.fw
    const prof = vv <= 0 ? -j.R : vv < j.R ? -Math.sqrt(j.R * j.R - vv * vv) : 0
    return prof * f
  }
  // kicker / table
  const t = j.t === 'table' ? j.T : 0
  const lip = j.a
  let add = 0
  if (a >= lip - j.L && a <= lip) add = j.H * Math.pow((a - (lip - j.L)) / j.L, 1.7)
  else if (a > lip && a <= lip + t) add = j.H
  else if (a > lip + t && a < lip + t + 0.8) add = j.H * (1 - smooth(lip + t, lip + t + 0.8, a))
  const gap = j.gap ?? 0
  const ls = lip + t + gap
  if (j.Hl && a > ls && a < ls + j.Ll) add += j.Hl * Math.pow(Math.sin((Math.PI * (a - ls)) / j.Ll), 1.2)
  return add * smooth(j.W + 1.2, j.W - 0.8, v)
}

// ---------- natural features ----------
export const NCELL = 90
const NATURAL_TYPES = ['lip', 'pillows', 'gully', 'chute', 'spine', 'drop', 'couloir', 'cornice', 'garden', 'icefall', 'lake', 'cave']
const NATURAL_W = [0.16, 0.1, 0.1, 0.08, 0.08, 0.1, 0.12, 0.1, 0.1, 0.08, 0.06, 0.06]
export const NATURAL_NAMES = {
  lip: 'Wind lip', pillows: 'Pillow field', gully: 'Natural gully', chute: 'Chute', spine: 'Spine', drop: 'Cliff drop',
  couloir: 'Couloir', cornice: 'Cornice', garden: 'Rock garden', icefall: 'Frozen waterfall', lake: 'Frozen lake', cave: 'Ice cave',
}
const DEM_TYPES = ['pillows', 'garden'] // real mountains are not oriented to the fall line, so only round features
const DEM_W = [0.35, 0.35]

// worked out once per cell and kept: every height on the mountain asks
let naturals = { map: new Map() }
export function naturalInCell(ix, iz, c) {
  if (!((c.features ?? 0) > 0)) return null
  const k = naturals, dem = c.dem || null
  if (k.seed !== c.seed || k.features !== c.features || k.park !== c.park || k.dem !== dem || k.relief !== c.relief || k.slope !== c.slope || k.map.size > 20000)
    naturals = { seed: c.seed, features: c.features, park: c.park, dem, relief: c.relief, slope: c.slope, map: new Map() }
  const key = (ix + 32768) * 1048576 + (iz + 524288)
  let f = naturals.map.get(key)
  if (f === undefined) naturals.map.set(key, (f = makeNatural(ix, iz, c)))
  return f
}
function makeNatural(ix, iz, c) {
  const d = c.features
  if (hash2(ix, iz, c.seed + 700) > d * 0.62) return null
  const cx = (ix + 0.5 + (hash2(ix, iz, c.seed + 702) - 0.5) * 0.3) * NCELL
  const cz = (iz + 0.5 + (hash2(ix, iz, c.seed + 703) - 0.5) * 0.3) * NCELL
  if (cx * cx + cz * cz < 45 * 45) return null // keep the start area clear
  if (c.park && !c.dem && Math.abs(cx) < 46 + NCELL / 2 && -cz > PARK.s0 - NCELL && -cz < PARK.s1 + NCELL) return null // the park is shaped by its own features
  let r = hash2(ix, iz, c.seed + 701), type = NATURAL_TYPES[0]
  const allowed = c.dem ? DEM_TYPES : NATURAL_TYPES
  const w = c.dem ? DEM_W : NATURAL_W
  const tot = c.dem ? 1 : w.reduce((s, v) => s + v, 0) // real mountains mostly keep their own shape
  r *= tot
  for (let i = 0; i < allowed.length; i++) if ((r -= w[i]) < 0) { type = allowed[i]; break }
  if (c.dem && r >= 0) return null
  if ((type === 'pillows' || type === 'garden') && alpineAt(cx, cz, c) > 0.35) return null // boulders are a lower mountain thing
  for (const [ox, oz] of [[0, 0], [30, 30], [-30, 30], [30, -30], [-30, -30]]) if (inMassif(cx + ox, cz + oz, c)) return null
  return { type, cx, cz, r1: hash2(ix, iz, c.seed + 710), r2: hash2(ix, iz, c.seed + 711), ix, iz }
}

// Fat pillows shoulder to shoulder, each on its own boulder: flat on top, steep at the sides, a crease between neighbours.
export const FIELD_R = 34
function pillowField(f, x, z, c) {
  const S = f.type === 'garden' ? 7.5 : 9 // from one to the next
  const dx = x - f.cx, dz = z - f.cz
  const edge = smooth(FIELD_R, FIELD_R - 7, Math.hypot(dx * 1.15, dz))
  if (edge <= 0) return 0
  const iz0 = Math.floor(dz / S)
  let top = 0
  for (let iz = iz0 - 1; iz <= iz0 + 1; iz++) {
    const shift = iz & 1 ? 0.5 : 0, ix0 = Math.floor(dx / S - shift)
    for (let ix = ix0 - 1; ix <= ix0 + 1; ix++) {
      const h = (n) => hash2(f.ix * 97 + ix, f.iz * 89 + iz, c.seed + n)
      const px = (ix + 0.5 + shift + (h(720) - 0.5) * 0.3) * S, pz = (iz + 0.5 + (h(721) - 0.5) * 0.3) * S
      const R = S * (0.6 + 0.12 * h(723)), A = 2.2 + 2 * h(722)
      const ex = (dx - px) / R, ez = (dz - pz) / (dz > pz ? R * 1.15 : R * 0.95), d2 = ex * ex + ez * ez
      if (d2 < 1) top = Math.max(top, A * (1 - d2 * d2))
    }
  }
  return top * edge
}

function naturalAdd(f, x, z, c) {
  const du = -(z - f.cz) // downhill from the feature centre
  const v = x - f.cx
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
      return av < Wc ? -D * fa * Math.pow(1 - av / Wc, 1.4) : 0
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
      return fa * (A * wall + slot + tilt)
    }
    case 'cornice': { // wind-built roll along a ridge with a sheer lee face
      const H = 3 + f.r1 * 2.5, W = 13 + f.r2 * 5
      const w = smooth(W + 2.5, W - 1, av)
      if (du < -16 || du > 0.5) return 0
      return du <= 0 ? H * Math.pow(smooth(-16, 0, du), 1.8) * w : H * (1 - smooth(0, 0.5, du)) * w
    }
    case 'icefall': { // a cliff band where a stream froze on its way over: tall, sheer, with a run-out
      const { D, W } = icefallSize(f)
      const w = smooth(W + 3, W - 1, av)
      return -D * smooth(-1, 1, du) * (1 - smooth(10, 29, du)) * w
    }
    case 'cave': { // a deep gully; the arch over it is a prop (see World)
      const fa = smooth(-28, -14, du) * smooth(28, 14, du)
      return -CAVE.D * fa * (0.5 + 0.5 * Math.cos(Math.PI * Math.min(1, av / CAVE.W)))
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
export const icefallSize = (f) => ({ D: 7 + f.r1 * 5, W: 8 + f.r2 * 4 })
// A lake is level, so on a steep face a wide one would stand out of it like a shelf: the steeper, the smaller.
export const lakeRadius = (f, c) => Math.min(13 + f.r1 * 5, Math.max(5, 7 / Math.max(0.1, c.slope)))
export const GARDEN_R = 30

// The natural feature whose cell contains (x, z), if any.
export function naturalAt(x, z, c) {
  if (!((c.features ?? 0) > 0)) return null
  return naturalInCell(Math.floor(x / NCELL), Math.floor(z / NCELL), c)
}

// Frozen lake: how much of the lake is at (x, z) (1 on the ice, fading over the shore), and its centre.
export function lakeAt(x, z, c) {
  if (c.dem) return null
  const f = naturalAt(x, z, c)
  if (!f || f.type !== 'lake') return null
  const R = lakeRadius(f, c)
  const m = 1 - smooth(R, R + 14, Math.hypot(x - f.cx, z - f.cz))
  return m > 0 ? { m, cx: f.cx, cz: f.cz, R } : null
}

// True where a feature has to stay open to ride: no trees or boulders in a couloir's slot, under a cave arch,
// or on the face and run-out of a frozen waterfall.
export function keepClear(x, z, c) {
  if (c.dem) return false
  const f = naturalAt(x, z, c)
  if (!f) return false
  const av = Math.abs(x - f.cx), du = -(z - f.cz)
  if (f.type === 'cave') return av < CAVE.R + 5 && Math.abs(du) < CAVE.L / 2 + 6
  if (f.type === 'couloir') return av < 7 && Math.abs(du) < 32
  if (f.type === 'icefall') return av < icefallSize(f).W + 2 && du > -6 && du < 26
  if (f.type === 'cornice') return av < 18 && du > -4 && du < 14
  return false
}

// Features that need a model drawn at them (frozen waterfalls, cave arches), within a rectangle.
export function featurePropsInRect(x0, z0, x1, z1, c) {
  const out = []
  if (!((c.features ?? 0) > 0) || c.dem) return out
  for (let ix = Math.floor(x0 / NCELL); ix <= Math.floor(x1 / NCELL); ix++)
    for (let iz = Math.floor(z0 / NCELL); iz <= Math.floor(z1 / NCELL); iz++) {
      const f = naturalInCell(ix, iz, c)
      if (f && (f.type === 'icefall' || f.type === 'cave')) out.push(f)
    }
  return out
}

// ---------- powder pillows and mounds ----------
// One possible mound per 8 m cell, gathered into tight fields with wide open slopes between them, mostly below the alpine. Each is a shelf of snow with a long back and a short steep downhill face, so a line of
// them rides as a staircase of drops. Radii never exceed a cell, so a point only sees its 3 x 3 neighbours.
export const MCELL = 8
let moundCache = { map: new Map() }
function moundMap(c) {
  const m = moundCache, dem = c.dem || null
  if (m.seed !== c.seed || m.pillows !== c.pillows || m.features !== c.features || m.park !== c.park || m.dem !== dem || m.slope !== c.slope || m.relief !== c.relief || m.map.size > 60000)
    moundCache = { seed: c.seed, pillows: c.pillows, features: c.features, park: c.park, dem, slope: c.slope, relief: c.relief, map: new Map() }
  return moundCache.map
}

export function moundInCell(ix, iz, c) {
  const cx = (ix + hash2(ix, iz, c.seed + 741)) * MCELL
  const cz = (iz + hash2(ix, iz, c.seed + 742)) * MCELL
  const field = fbm(cx * 0.012 + 5, cz * 0.012, c.seed + 743, 2)
  const tight = smooth(0.56, 0.64, field) // in a field, or a stray out on the open slope
  if (hash2(ix, iz, c.seed + 740) > c.pillows * (0.05 + 1.25 * tight) * (1 - 0.9 * alpineAt(cx, cz, c))) return null
  if (cx * cx + cz * cz < 28 * 28) return null // the start stays smooth
  if (!c.dem) {
    if (c.park && -cz > PARK.s0 - 40 && -cz < PARK.s1 + 40 && Math.abs(cx) < 56) return null // the park is groomed
    // shaped features keep their run-in, lip and landing clean; pillow fields and rock gardens just get more
    const f = naturalAt(cx, cz, c)
    if (f && (f.type === 'pillows' || f.type === 'garden')) {
      if (Math.hypot(cx - f.cx, cz - f.cz) < FIELD_R + 4) return null // they have their own
    } else if (f) {
      if (f.type === 'lake' ? Math.hypot(cx - f.cx, cz - f.cz) < lakeRadius(f, c) + 18 : Math.abs(cx - f.cx) < 18 && Math.abs(cz - f.cz) < 32) return null
    }
  }
  if (inMassif(cx, cz, c)) return null // chutes run clean
  const r = hash2(ix, iz, c.seed + 744)
  const A = 0.7 + r * 1.1 + tight * (0.5 + r * 1.1) // waist high out in the open, head high in a field
  const R = 4 + r * 1.4 + tight * 1.8
  return { cx, cz, A, ix2: 1 / (R * R), iu2: 1 / Math.min(MCELL * MCELL, R * R * 1.3), id2: 1 / Math.max(9, R * R * 0.42) }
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
      const dx = x - m.cx, dz = z - m.cz
      const d2 = dx * dx * m.ix2 + dz * dz * (dz > 0 ? m.iu2 : m.id2) // +z is uphill: the long back of the shelf
      if (d2 >= 1) continue
      const h = m.A * (1 - d2 * d2) // fat and flat topped
      s += h
      top = Math.max(top, h)
    }
  return top + (s - top) * 0.15 // neighbours keep a crease between them instead of melting together
}

// Snow piles where mounds and pillows overlap would add up into towers. Past head height the pile only creeps up.
const PILE = 1.9
export const settlePile = (s) => (s <= PILE ? s : PILE + 1.3 * (1 - Math.exp((PILE - s) / 1.3)))

// Total height added by features at (x, z).
export function featureAdd(x, z, c) {
  let h = 0, piles = moundAdd(x, z, c)
  if (c.park && !c.dem) {
    const a = -z
    if (a > PARK.s0 - 20 && a < PARK.s1 + 20 && x > -35 && x < 45) for (const j of PARK_JUMPS) h += jumpAdd(j, x, a)
  }
  if ((c.features ?? 0) > 0) {
    const ix = Math.floor(x / NCELL), iz = Math.floor(z / NCELL)
    const f = naturalInCell(ix, iz, c)
    if (f && (f.type === 'pillows' || f.type === 'garden')) h += naturalAdd(f, x, z, c) // one pillow deep everywhere, so nothing to settle
    else if (f) h += naturalAdd(f, x, z, c)
    h += massifAdd(x, z, c)
  }
  return h + settlePile(piles)
}

// ---------- rails ----------
// Returns the rail whose top surface the point is over, with progress t (0..1) along it.
export function railAt(x, z, c) {
  if (!c.park || c.dem) return null
  const a = -z
  if (a < PARK.s0 - 20 || a > PARK.s1) return null
  for (const r of PARK_RAILS) {
    const px = x - r.x0, pz = z - r.z0
    const along = px * r.dx + pz * r.dz
    if (along < -0.2 || along > r.len + 0.2) continue
    const lat = Math.abs(px * -r.dz + pz * r.dx)
    if (lat <= r.hw + 0.25) return { rail: r, t: Math.min(1, Math.max(0, along / r.len)), along }
  }
  return null
}
