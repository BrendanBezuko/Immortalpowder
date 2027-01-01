// Elevation bands on real mountains (pure, no three.js). Heights here are metres above or below the
// latitude-based tree line, as on the unstretched elevation map.
//  - high glacier: smooth snow, blue ice, crevasses and moraines
//  - tree line: first trees, fallen logs, pole jams and creek basins
//  - below it: glades, with open rides between clumps of trees
// Ice lies where it can gather: on the gentler ground between the faces. Steep faces, couloirs, crests and summits keep their rock.
// Up to two big jumps, built like those in the parks, are laid out below the landing point where the hill has room for one.
import { hash2, fbm } from './terrain.js'
import { demHeight } from './dem.js'
import { lieAt, crestKeep } from './relief.js'
import { nearPark, nearFeaturePark, parksOf, kickHeight, KICK } from './park.js'
import { roadAt, stripsNear, nearRoad, ROAD_W } from './roads.js'
import { hornsNear } from './horns.js'
import { inMassif, massifMask } from './alpine.js'
import { riverAt, lowAt } from './water.js'
import { naturalAt } from './features.js'
import { onStill } from './still.js'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const bell = (d, r) => (Math.abs(d) >= r ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * d) / r))

export const BAND_CELL = 100
export const bandsOn = (c) => !!c.dem && !c.school && (c.features ?? 0) > 0
export const relativeElevation = (x, z, c) => demHeight(c.dem, x, z) - (c.dem.treeline ?? 2000)
export function bandOf(e) {
  if (e >= 100) return 'glacier'
  if (e >= -140) return 'treeline'
  if (e >= -450) return 'glades'
  return 'forest'
}
export const elevationBand = (x, z, c) => (bandsOn(c) ? bandOf(relativeElevation(x, z, c)) : null)
export const glacierWeight = (e) => smooth(60, 130, e)
// how much of a glacier there is at a point that is e metres above the tree line
export function glacierAt(x, z, c, e = relativeElevation(x, z, c)) {
  let w = glacierWeight(e)
  if (w > 0) w *= smooth(0.95, 0.6, lieAt(x, z, c).g)
  if (w > 0) for (const h of hornsNear(x, z, c, 40)) w *= smooth(0.95, 1.25, Math.hypot(x - h.x, z - h.z) / h.R)
  return w
}
export const treelineWeight = (e) => smooth(-200, -120, e) * smooth(90, 30, e)
export const gladeWeight = (e) => smooth(-550, -400, e) * smooth(-120, -190, e)

export const bandPoint = (f, u, v) => ({ x: f.cx + u * f.fx - v * f.fz, z: f.cz + u * f.fz + v * f.fx })
export const creekCentre = (f, u) => f.bend + 5 * Math.sin(u * 0.075 + f.phase) - 5 * Math.sin(f.phase)

const KEYS = ['seed', 'features', 'park', 'place', 'resort', 'relief', 'slope', 'treeDensity', 'water', 'school', 'bumpiness', 'cliffs', 'pillows', 'region']
const caches = new WeakMap()
let last = null, lastDem = null
function matches(e, c) {
  for (let i = 0; i < KEYS.length; i++) {
    const n = KEYS[i]
    if (e.c[n] !== c[n]) return false
  }
  return e.map.size < 30000
}
function cacheFor(c) {
  if (last && lastDem === c.dem && matches(last, c)) return last
  let k = caches.get(c.dem)
  if (!k) { k = { list: [] }; caches.set(c.dem, k) }
  for (const found of k.list) if (matches(found, c)) { last = found; lastDem = c.dem; return found }
  const e = { c: Object.fromEntries(KEYS.map((n) => [n, c[n]])), map: new Map(), jumps: null, rails: new Map() }
  k.list.unshift(e)
  if (k.list.length > 3) k.list.pop()
  last = e; lastDem = c.dem
  return e
}
const cellKey = (ix, iz) => (ix + 32768) * 1048576 + (iz + 524288)

function blocked(x, z, c, r) {
  if (nearPark(x, z, c, r + 35) || inMassif(x, z, c) || nearRoad(x, z, c, r + 6)) return true
  const res = c.resort
  if (res && (res.on(x, z) > 0.1 || res.under?.(x, z) || res.solid?.(x, z, Math.min(r, 12)))) return true
  if (onStill(x, z, c, r)) return true
  const river = riverAt(x, z, c)
  return !!river && river.d < river.w + Math.min(r, 8)
}

// ---------- the jumps below the landing point ----------
export const JUMP_SIZE = 1 // a 46 foot table, 4 m at the lip, with the same long, wide landing it has in a park (KICK in park.js)
const jumpK = () => KICK[JUMP_SIZE]
const jumpLong = () => { const k = jumpK(); return k.L + k.T + k.F + k.O }
const ENDS = 8, SIDES = 12 // metres round the jump over which the ground goes back to how it was
function jumpFrame(x, z, c) {
  const l = lieAt(x, z, c), half = jumpLong() / 2
  return { type: 'jump', cx: x, cz: z, fx: l.fx, fz: l.fz, slope: l.g, half, wide: jumpK().LW, lip: jumpK().L - half }
}
// The whole of it, take-off, flight, landing and run-out, has to lie on an even slope, and keep off everything else.
function jumpFits(j, c) {
  if (j.slope < 0.32 || j.slope > 0.95 || Math.hypot(j.cx, j.cz) < j.half + 15) return false
  const d = c.dem, n = Math.ceil((j.half * 2 + 20) / 14)
  for (let i = 0; i <= n; i++) {
    const u = -j.half - 12 + (i / n) * (j.half * 2 + 20)
    for (const v of [0, -j.wide - 4, j.wide + 4]) {
      const p = bandPoint(j, u, v), qx = p.x / d.res + d.px0, qz = p.z / d.res + d.pz0
      if (!(qx >= 1 && qz >= 1 && qx < d.size - 2 && qz < d.size - 2)) return false
      if (Math.hypot(p.x, p.z) < 12 || blocked(p.x, p.z, c, 8) || stripsNear(p.x, p.z, c, 12).length || hornsNear(p.x, p.z, c, 12).length || existingNatural(p.x, p.z, c) > 0) return false
      const l = lieAt(p.x, p.z, c)
      if (Math.abs(l.g - j.slope) > 0.22 || l.fx * j.fx + l.fz * j.fz < 0.85) return false
    }
  }
  return true
}
export function landingJumps(c) {
  if (!c.dem || c.school) return []
  const cache = cacheFor(c)
  if (cache.jumps) return cache.jumps
  const l = lieAt(0, 0, c), out = [], tries = [], side = hash2(0, 0, c.seed + 1201) < 0.5 ? -1 : 1
  cache.jumps = out // (what it asks of the land must not ask for the jumps again)
  cache.jumpReach = 0
  const add = (u, v) => tries.push({ x: u * l.fx - v * l.fz, z: u * l.fz + v * l.fx })
  // the first is straight down the fall line, far enough below you to have the speed for it, the second further on
  add(115, 0); add(290, -side * 26); add(290, side * 28)
  for (const r of [125, 180, 240, 310, 390, 480, 600])
    for (let i = 0; i < 16; i++) { const a = (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8); add(r * Math.cos(a), side * r * Math.sin(a)) }
  for (const p of tries) {
    if (out.length === 2) break
    const j = jumpFrame(p.x, p.z, c)
    if (out.some((q) => Math.hypot(q.cx - p.x, q.cz - p.z) < j.half * 2 + 20) || !jumpFits(j, c)) continue
    j.index = out.length
    out.push(j)
  }
  cache.jumpReach = Math.max(0, ...out.map((j) => Math.hypot(j.cx, j.cz) + Math.hypot(j.half + ENDS, j.wide + SIDES)))
  return out
}
function jumpAt(x, z, c) {
  if (!c.dem || c.school) return null
  const cache = cacheFor(c), jumps = cache.jumps || landingJumps(c)
  if (x * x + z * z > cache.jumpReach * cache.jumpReach) return null
  for (const j of jumps) {
    const dx = x - j.cx, dz = z - j.cz
    if (Math.abs(dx * j.fx + dz * j.fz) < j.half + ENDS && Math.abs(-dx * j.fz + dz * j.fx) < j.wide + SIDES) return j
  }
  return null
}

// ---------- the features of each band ----------
function makeFeature(ix, iz, c) {
  const r = (n) => hash2(ix, iz, c.seed + 1300 + n)
  const cx = (ix + 0.5 + (r(0) - 0.5) * 0.06) * BAND_CELL
  const cz = (iz + 0.5 + (r(1) - 0.5) * 0.06) * BAND_CELL
  const e = relativeElevation(cx, cz, c), band = bandOf(e)
  if (band === 'forest') return null
  const f = { type: band === 'glacier' ? 'glacier' : band === 'treeline' ? 'creek' : 'glade', ix, iz, cx, cz, fx: 0, fz: -1, phase: r(2) * Math.PI * 2, r1: r(3), r2: r(4), bend: (r(5) - 0.5) * 6, side: r(6) < 0.5 ? -1 : 1 }
  const l = lieAt(cx, cz, c)
  f.fx = l.fx; f.fz = l.fz

  if (f.type === 'glade') {
    // Glades follow the fall line: open winding rides with clumps of trees on either side.
    return f
  }
  if (Math.hypot(cx, cz) < 30) return null // the immediate start remains clear
  if (hash2(ix, iz, c.seed + 1310) > 0.35 + 0.65 * Math.min(1, c.features / 0.8)) return null
  if (l.g > 1.45) return null
  if (f.type === 'glacier' && glacierAt(cx, cz, c, e) < 0.5) return null // no cracks or rubble without ice under them
  if (nearFeaturePark(cx, cz, c, 80, 20) || c.resort?.touches?.(cx, cz, 35) || onStill(cx, cz, c, 35)) return null
  if (landingJumps(c).some((j) => { const dx = cx - j.cx, dz = cz - j.cz; return Math.abs(dx * j.fx + dz * j.fz) < j.half + 50 && Math.abs(-dx * j.fz + dz * j.fx) < j.wide + 50 })) return null
  if (inMassif(cx, cz, c)) return null

  if (f.type === 'glacier') {
    // three curved cracks across the ice, staggered so there are snow bridges around every one
    f.cracks = [
      { u: -20 + (r(11) - 0.5) * 5, mid: -f.side * 7, half: 15 + 4 * r(12), width: 5 + r(13), depth: 3.2 + 1.3 * r(14) },
      { u: (r(15) - 0.5) * 4, mid: f.side * 6, half: 16 + 4 * r(16), width: 5.3 + r(17), depth: 3.6 + 1.4 * r(18) },
      { u: 20 + (r(19) - 0.5) * 4, mid: -f.side * 5, half: 13 + 5 * r(20), width: 4.7 + r(21), depth: 2.8 + 1.2 * r(22) },
    ]
    f.terminal = r(23) < 0.28
  } else {
    // a fallen trunk leans up against a stump on the bank of the creek: a pole jam to slide up
    if (c.treeDensity > 0) {
      const u = -12 + r(24) * 12, v = creekCentre(f, u) + f.side * 21
      const p = bandPoint(f, u, v), end = bandPoint(f, u + 8, v)
      if (relativeElevation(p.x, p.z, c) < 30 && Math.abs(relativeElevation(p.x, p.z, c) + 50) < 190 && !blocked(p.x, p.z, c, 3) && !blocked(end.x, end.z, c, 3) && Math.hypot(p.x, p.z) > 22) {
        const length = 7.5
        f.pole = { x: p.x, z: p.z, endX: p.x + f.fx * length, endZ: p.z + f.fz * length, fx: f.fx, fz: f.fz, length, rise: 1.35 }
      }
    }
  }
  return f
}

export function bandFeatureInCell(ix, iz, c) {
  if (!bandsOn(c)) return null
  const map = cacheFor(c).map, key = cellKey(ix, iz)
  let f = map.get(key)
  if (f === undefined) {
    f = makeFeature(ix, iz, c)
    map.set(key, f)
  }
  return f
}
export function bandFeatureAt(x, z, c) {
  if (!bandsOn(c)) return null
  const f = bandFeatureInCell(Math.floor(x / BAND_CELL), Math.floor(z / BAND_CELL), c)
  return f && (x - f.cx) ** 2 + (z - f.cz) ** 2 < 46 * 46 ? f : null
}

// How much resort, park or massif leaves the point alone. Water and resort runs are also masked by heightAt.
function existingNatural(x, z, c) {
  const f = naturalAt(x, z, c)
  return f && (f.type === 'icefall' || f.type === 'cave') ? smooth(40.5, 32, Math.hypot(x - f.mx, z - f.mz)) : 0
}
function naturalMask(x, z, c) {
  let m = smooth(12, 30, Math.hypot(x, z)) * (1 - massifMask(x, z, c))
  if (m > 0) m *= 1 - existingNatural(x, z, c)
  if (m > 0 && relativeElevation(x, z, c) > 60) m *= 1 - crestKeep(x, z, c)
  if (m > 0 && c.resort) m *= 1 - Math.max(c.resort.on(x, z), c.resort.by?.(x, z) ?? 0)
  if (m > 0) {
    const road = roadAt(x, z, c, 18)
    if (road) m *= 1 - road.m * smooth(18, ROAD_W, road.d)
  }
  if (m > 0) for (const p of stripsNear(x, z, c, 42)) {
    const q = p.local(x, z)
    const outside = Math.max(Math.abs(q.v) - p.hw - 3, -30 - q.a, q.a - p.L - 30)
    m *= smooth(0, 12, outside)
  }
  return m
}

// The shape of one band feature: metres to add, and what covers it.
function shapeInto(f, x, z, c, out) {
  out.h = out.crevasse = out.moraine = out.creek = out.basin = out.mask = 0
  const dx = x - f.cx, dz = z - f.cz
  const u = dx * f.fx + dz * f.fz, v = -dx * f.fz + dz * f.fx
  const mask = smooth(46, 35, Math.hypot(dx, dz)) * naturalMask(x, z, c)
  out.mask = mask
  if (mask <= 0 || f.type === 'glade') return out
  const e = relativeElevation(x, z, c)
  if (f.type === 'glacier') {
    const g = mask * glacierAt(x, z, c, e)
    if (g <= 0) return out
    let crack = 0
    for (const k of f.cracks) {
      const across = v - k.mid
      if (Math.abs(across) >= k.half) continue
      const taper = Math.sqrt(1 - (across / k.half) ** 2)
      const centre = k.u + 0.012 * across * across + 1.3 * Math.sin(v * 0.16 + f.phase)
      const d = Math.abs(u - centre), w = k.width * (0.35 + 0.65 * taper)
      const q = (1 - smooth(w * 0.25, w, d)) * smooth(0, 0.45, taper)
      crack = Math.max(crack, q)
      out.h = Math.min(out.h, -k.depth * q)
    }
    const wander = 2.2 * Math.sin(u * 0.11 + f.phase) + 1.1 * Math.sin(u * 0.27 + f.phase * 2)
    const left = bell(v + 29 + wander, 7.5), right = bell(v - 28 - wander * 0.8, 7)
    let moraine = Math.max(left, right) * smooth(-39, -25, u) * smooth(39, 25, u)
    if (f.terminal) moraine = Math.max(moraine, bell(u - 31 + 0.009 * v * v, 7) * smooth(36, 24, Math.abs(v)))
    const lumps = 0.78 + 0.22 * Math.sin(u * 0.43 + v * 0.21 + f.phase) * Math.cos(u * 0.19 - v * 0.37)
    out.h = (out.h * (1 - moraine) + moraine * (2.1 + 1.2 * f.r1) * lumps) * g
    out.crevasse = crack * (1 - moraine) * g
    out.moraine = moraine * g
    out.mask = g
  } else {
    const w = mask * treelineWeight(e)
    if (w <= 0) return out
    const centre = creekCentre(f, u), d = Math.abs(v - centre)
    const wide = 20 + 5 * f.r1 + 2 * Math.sin(u * 0.12 + f.phase)
    const basin = 1 - smooth(5, wide, d)
    // two small feeder channels run down the sides of the basin into the creek
    const feederA = Math.abs(v - centre + (u + 22) * 0.8), feederB = Math.abs(v - centre - (14 - u) * 0.7)
    let creek = 1 - smooth(1.5, 4.8, d)
    if (u < -10) creek = Math.max(creek, 0.55 * (1 - smooth(1, 3.6, feederA)) * smooth(-22, -21, u) * smooth(-10, -16, u))
    if (u < 14 && u > -6) creek = Math.max(creek, 0.5 * (1 - smooth(1, 3.6, feederB)) * smooth(-6, 0, u) * smooth(14, 12, u))
    out.h = -w * ((1.5 + 0.8 * f.r2) * basin + 0.9 * creek)
    out.basin = basin * w
    out.creek = creek * w
    out.mask = w
  }
  return out
}
const blank = () => ({ h: 0, crevasse: 0, moraine: 0, creek: 0, basin: 0, mask: 0 })
const scratch = blank()

function jumpShape(j, x, z) {
  const dx = x - j.cx, dz = z - j.cz, u = dx * j.fx + dz * j.fz, v = -dx * j.fz + dz * j.fx
  const mask = smooth(j.half + ENDS, j.half, Math.abs(u)) * smooth(j.wide + SIDES, j.wide + 5, Math.abs(v))
  return { h: kickHeight(u + j.half, v, jumpK(), j.slope) * mask, mask }
}

// Replaces part of the ordinary detail with the detail of this elevation band. base: the elevation map itself.
// detail: everything normally added to it. Returns the new detail.
export function elevationDetail(x, z, c, detail) {
  if (!c.dem || c.school) return detail
  const j = jumpAt(x, z, c)
  if (j) {
    const s = jumpShape(j, x, z)
    // jumps avoid resort runs; should one fall back onto a run, keep its full height despite the run's smoothing
    const run = c.resort ? 1 - 0.85 * (c.resort.on(x, z) || 0) : 1
    return detail * (1 - s.mask) + s.h / run
  }
  if (!bandsOn(c)) return detail
  const e = relativeElevation(x, z, c)
  if (e < -200) return detail
  let h = detail
  const g = glacierAt(x, z, c, e)
  if (g > 0) {
    const m = g * naturalMask(x, z, c)
    if (m > 0) {
      let keep = 1
      if (c.park) for (const p of parksOf(c)) {
        const rx = x - p.x0, rz = z - p.z0, a = rx * p.dx + rz * p.dz, v = Math.abs(-rx * p.dz + rz * p.dx)
        const outside = Math.max(v - p.hw, -a - 30, a - p.L - 30)
        keep *= smooth(24, 130, outside)
      }
      h = detail * (1 - 0.94 * m * keep)
    }
  }
  const f = bandFeatureAt(x, z, c)
  if (f && f.type !== 'glade') {
    const s = shapeInto(f, x, z, c, scratch)
    h = h * (1 - 0.8 * s.mask) + s.h
  }
  return h
}

// Surface of the generated bands, for snow and for drawing. Null where the ordinary surface stays.
export function elevationSurface(x, z, c) {
  if (!c.dem || c.school) return null
  const j = jumpAt(x, z, c)
  if (j) {
    const s = jumpShape(j, x, z)
    if (s.mask > 0.5) return { jump: 1, glacier: glacierAt(x, z, c), ice: 0, crevasse: 0, moraine: 0, creek: 0, basin: 0, smooth: s.mask }
  }
  if (!bandsOn(c)) return null
  const e = relativeElevation(x, z, c)
  if (e <= -200) return null
  const ice0 = glacierAt(x, z, c, e), g = ice0 > 0 ? ice0 * naturalMask(x, z, c) : 0
  const f = bandFeatureAt(x, z, c)
  const s = f && f.type !== 'glade' ? shapeInto(f, x, z, c, blank()) : null
  if (g <= 0 && !s?.mask) return null
  let ice = 0
  if (g > 0) {
    // irregular patches of bare blue ice among the snow, more of them beside the cracks
    const n = fbm(x * 0.018 + 17, z * 0.018 - 8, c.seed + 1400, 2)
    ice = 0.8 * smooth(0.5, 0.68, n)
  }
  ice = Math.max(ice * g * (1 - (s?.moraine ?? 0)), s?.crevasse ?? 0)
  return {
    jump: 0, glacier: g,
    ice: Math.min(1, ice),
    crevasse: s?.crevasse ?? 0, moraine: s?.moraine ?? 0,
    creek: s?.creek ?? 0, basin: s?.basin ?? 0,
    smooth: Math.max(g, s ? s.mask * 0.5 : 0),
  }
}

// Nothing should stand in a jump's run-in or landing, a creek's bed or a crevasse, or block a pole jam.
export function bandClear(x, z, c) {
  if (!c.dem || c.school) return false
  const j = jumpAt(x, z, c)
  if (j) {
    const dx = x - j.cx, dz = z - j.cz, u = dx * j.fx + dz * j.fz, v = -dx * j.fz + dz * j.fx
    if (Math.abs(v) < j.wide + 4 && Math.abs(u) < j.half + 14) return true
  }
  const f = bandFeatureAt(x, z, c)
  if (!f) return false
  if (f.pole) {
    const p = f.pole, dx = x - p.x, dz = z - p.z, u = dx * p.fx + dz * p.fz, v = -dx * p.fz + dz * p.fx
    if (Math.abs(v) < 4.5 && u > -13 && u < p.length + 15) return true
  }
  if (f.type !== 'creek' && f.type !== 'glacier') return false
  const s = shapeInto(f, x, z, c, scratch)
  return f.type === 'creek' ? s.creek > 0.15 : s.crevasse > 0.12
}

// Tree density in the bands: the first, scattered trees come right down from the tree line, and below them
// glades open winding rides through thicker clumps.
export function bandTreeDensity(x, z, c, local) {
  if (!bandsOn(c)) return local
  const e = relativeElevation(x, z, c)
  if (e >= 0) return 0
  const room = Math.min(1, (c.dem.treeline - demHeight(c.dem, x, z)) / 500)
  let d = local * room
  const gl = gladeWeight(e), tl = treelineWeight(e)
  if (tl > 0 && room > 0) {
    const clump = smooth(0.32, 0.65, fbm(x * 0.035 + 4, z * 0.035 + 71, c.seed + 1410, 2))
    const first = Math.min(0.5, c.treeDensity * (0.25 + 0.85 * clump) * smooth(0, 25, -e))
    d += (Math.max(d, first) - d) * tl
  }
  if (gl > 0) {
    const f = bandFeatureInCell(Math.floor(x / BAND_CELL), Math.floor(z / BAND_CELL), c)
    let lane = 0
    if (f) {
      const dx = x - f.cx, dz = z - f.cz, u = dx * f.fx + dz * f.fz, v = -dx * f.fz + dz * f.fx
      const centre = 12 * Math.sin(u * 0.035 + f.phase)
      const w = 1 - smooth(38, 46, Math.hypot(dx, dz))
      lane = (1 - smooth(7, 15, Math.abs(v - centre))) * w
    }
    const n = fbm(x * 0.021 + 33, z * 0.021 + 12, c.seed + 1420, 2)
    const opening = Math.max(lane, 1 - smooth(0.4, 0.52, n))
    const low = lowAt(x, z, demHeight(c.dem, x, z) * (c.relief ?? 1), lieAt(x, z, c).g, c)
    const clump = Math.min(0.85, Math.max(d * 1.25, c.treeDensity * 0.85))
    const glade = clump * (1 - opening)
    d += (glade - d) * gl * (1 - low.meadow)
  }
  return d
}

// A pole jam is the same kind of rail as those in a park, so the rider can slide up it and fly off its end.
export function poleRail(f, c, heightAt) {
  if (!f?.pole) return null
  const cache = cacheFor(c)
  let r = cache.rails.get(f)
  if (r) return r
  const p = f.pole, pts = [], m = 15
  let s = 0
  for (let i = 0; i <= m; i++) {
    const t = i / m, a = p.length * t
    const x = p.x + p.fx * a, z = p.z + p.fz * a
    if (i) s += Math.hypot(x - pts[i - 1].x, z - pts[i - 1].z)
    pts.push({ x, y: 0, z, a, v: 0, off: 0, s })
  }
  // a straight trunk from the snow up to the stump
  const y0 = heightAt(p.x, p.z, c) + 0.12
  const y1 = heightAt(p.endX, p.endZ, c) + p.rise
  pts.forEach((q, i) => { q.y = y0 + (y1 - y0) * (i / m); q.off = 0.12 + (p.rise - 0.12) * (i / m) })
  r = { label: 'pole jam', look: 'pole', hw: 0.7, worth: 40, kind: 'rail', pts, len: s, natural: true }
  cache.rails.set(f, r)
  return r
}
