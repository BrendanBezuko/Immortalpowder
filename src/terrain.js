// Pure, deterministic terrain + tree functions (no three.js) so they are unit-testable.
import { rockReach } from './shapes.js'
import { demHeight, treeLine } from './dem.js'
import { featureAdd, lakeAt, naturalAt, keepClear, GARDEN_R } from './features.js'
import { parkRelief, parkHeight, nearPark, schoolBase } from './park.js'
import { alpineAt, inMassif, plastered } from './alpine.js'

export function hash2(x, z, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967295
}
const smooth = (t) => t * t * (3 - 2 * t)
export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function vnoise(x, z, seed) {
  const xi = Math.floor(x), zi = Math.floor(z)
  const u = smooth(x - xi), v = smooth(z - zi)
  const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed)
  const c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

export function fbm(x, z, seed, oct = 4) {
  let s = 0, a = 1, f = 1, n = 0
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x * f, z * f, seed + i * 17)
    n += a
    a *= 0.5
    f *= 2
  }
  return s / n
}

// Ridged multifractal noise (0..1): sharp crests and smooth valleys, the shape of eroded mountain ranges.
export function ridged(x, z, seed, oct = 5) {
  let s = 0, a = 1, f = 1, n = 0, w = 1
  for (let i = 0; i < oct; i++) {
    let v = 1 - Math.abs(2 * vnoise(x * f, z * f, seed + i * 31) - 1)
    v *= v
    s += a * v * w
    n += a
    w = Math.min(1, v * 1.6 + 0.25) // detail gathers on the ridges, valleys stay smooth
    a *= 0.5
    f *= 2.1
  }
  return s / n
}

// The mountain range around a generated run: metres above the rider, x/z relative to the rider. A valley floor
// close in, ranges rising a few km out, and higher ground behind you (uphill is +Z), where your own peak is.
export function panoramaHeight(x, z, seed) {
  const r = Math.hypot(x, z)
  const rise = smoothstep(500, 3600, r)
  const range = 0.3 + 1.15 * fbm(x * 0.00011 + 3, z * 0.00011, seed + 302, 2)
  const peaks = ridged(x * 0.00042, z * 0.00042, seed + 301, 5)
  const detail = (fbm(x * 0.004, z * 0.004, seed + 303, 3) - 0.5) * 110 * rise
  const home = smoothstep(-300, 2600, z) * smoothstep(300, 1600, r) * 520
  return -380 + rise * peaks * range * 1800 + detail + home
}

const LEDGE_SPACING = 85 // metres between cliff bands

// Downhill is -Z. Cliffs are always drops (never walls) so every ledge is a jump.
export function heightAt(x, z, c) {
  if (c.dem) {
    const fine = (fbm(x * 0.13, z * 0.13, c.seed + 99, 2) - 0.5) * c.bumpiness * 0.25
    const rough = (fbm(x * 0.05, z * 0.05, c.seed + 7, 2) - 0.5) * c.bumpiness * 0.6
    const run = c.resort ? 1 - 0.85 * c.resort.on(x, z) : 1 // runs are smoothed
    return parkHeight(demHeight(c.dem, x, z) * (c.relief ?? 1) + (fine + rough + featureAdd(x, z, c)) * run, x, z, c)
  }
  if (c.school) return parkHeight(schoolBase(x, z, c.seed), x, z, c)
  let h = procBase(x, z, c, plastered(x, z, c)) + featureAdd(x, z, c)
  const lake = lakeAt(x, z, c)
  if (lake) h += (procBase(lake.cx, lake.cz - lake.R * 0.6, c) - h) * lake.m // dead level ice, mostly cut into the slope above it, so little stands proud below
  return parkHeight(h, x, z, c)
}

// The generated mountain before features: the fall line, pitches, rolls and cliff bands.
// even: 1 spreads the cliff bands out into plain steepness, so no rock step cuts across a spine wall or a pillow ridge
export function procBase(x, z, c, even = 0) {
  const base = z * c.slope + parkRelief(z, c)
  // Real faces are not one angle: benches where you coast, headwalls where it drops away. This swings the local
  // pitch between roughly 0.4x and 1.6x the average without ever running uphill for long.
  const pitch = (fbm(x * 0.0025 + 40, z * 0.005, c.seed + 61, 2) - 0.5) * c.slope * 150 * smoothstep(40, 160, Math.hypot(x, z))
  const rolling = (fbm(x * 0.02, z * 0.02, c.seed, 4) - 0.5) * c.bumpiness * 5
  const fine = (fbm(x * 0.13, z * 0.13, c.seed + 99, 2) - 0.5) * c.bumpiness * 0.25
  let ledge = 0
  if (c.cliffs > 0) {
    const warp = (fbm(x * 0.012, z * 0.01, c.seed + 5, 3) - 0.5) * 2.2
    const t = -z / LEDGE_SPACING + warp
    const k = Math.floor(t)
    const frac = t - k
    // no ledge in the first band so the start is gentle
    const kk = Math.max(k, 0)
    ledge = -c.cliffs * 11 * (kk + (k >= 0 ? smoothstep(0.88, 0.935, frac) * (1 - even) + frac * even : 0))
  }
  return base + pitch + rolling + fine + ledge
}

// e: how far either side to look; coarse terrain takes a wider look so its shading does not flicker from point to point
export function gradAt(x, z, c, e = 0.5) {
  return {
    gx: (heightAt(x + e, z, c) - heightAt(x - e, z, c)) / (2 * e),
    gz: (heightAt(x, z + e, c) - heightAt(x, z - e, c)) / (2 * e),
  }
}

// How much bare rock shows for a slope's gradient: snow clings to about 60 degrees, and by 70 it has slid off.
export const bareRock = (gx, gz) => Math.min(1, Math.max(0, (0.5 - 1 / Math.hypot(gx, 1, gz)) / 0.16))

export const TREE_CELL = 7
const CLEAR_START = 16

// One potential tree per cell, deterministic from the seed.
export function treeInCell(ix, iz, c) {
  const x = (ix + hash2(ix, iz, c.seed + 2)) * TREE_CELL
  const z = (iz + hash2(ix, iz, c.seed + 3)) * TREE_CELL
  if (x * x + z * z < CLEAR_START * CLEAR_START) return null
  if (nearPark(x, z, c, -12) || lakeAt(x, z, c) || keepClear(x, z, c) || c.resort?.on(x, z) > 0.35) return null // nothing grows out of the ice, or in the line through a feature
  let local = c.treeDensity * (0.35 + 1.3 * fbm(x * 0.012 + 9, z * 0.012, c.seed + 11, 2))
  const r = hash2(ix, iz, c.seed + 5)
  let kind = r < 0.55 ? 0 : r < 0.85 ? 1 : 2 // 0 pine, 1 spruce, 2 aspen/birch, 3 snow monster
  if (c.region === 'japan') kind = r < 0.15 ? 0 : r < 0.25 ? 1 : r < 0.85 ? 2 : 3 // birch forests + juhyo
  if (c.dem) {
    const y = heightAt(x, z, c)
    if (kind === 3 && y < 900) kind = 2
    const room = (treeLine(c) - y) / 500 // thin out toward the tree line, none above
    if (room <= 0) return null
    local *= Math.min(1, room)
    if (y > treeLine(c) - 400 && kind !== 3) kind = 1
  } else {
    if (kind === 3) kind = 2
    local *= 1 - 0.93 * alpineAt(x, z, c)
  }
  if (inMassif(x, z, c)) return null
  if (hash2(ix, iz, c.seed + 1) > local) return null
  return { x, z, s: 0.8 + hash2(ix, iz, c.seed + 4) * 0.7, kind }
}

export function treesInRect(x0, z0, x1, z1, c) {
  const out = []
  for (let ix = Math.floor(x0 / TREE_CELL); ix <= Math.floor(x1 / TREE_CELL); ix++)
    for (let iz = Math.floor(z0 / TREE_CELL); iz <= Math.floor(z1 / TREE_CELL); iz++) {
      const t = treeInCell(ix, iz, c)
      if (t) out.push(t)
    }
  return out
}

export function treeHit(x, z, radius, c) {
  for (const t of treesInRect(x - radius - TREE_CELL, z - radius - TREE_CELL, x + radius + TREE_CELL, z + radius + TREE_CELL, c)) {
    const dx = x - t.x, dz = z - t.z
    const r = radius + 0.5 * t.s
    if (dx * dx + dz * dz < r * r) return t
  }
  return null
}

export const ROCK_CELL = 13

export function rockInCell(ix, iz, c) {
  const x = (ix + hash2(ix, iz, c.seed + 22)) * ROCK_CELL
  const z = (iz + hash2(ix, iz, c.seed + 23)) * ROCK_CELL
  if (x * x + z * z < CLEAR_START * CLEAR_START) return null
  let chance = 0.05 + c.treeDensity * 0.2
  chance *= 1 - 0.93 * alpineAt(x, z, c) // up high the rock is in the faces; loose boulders end up lower down
  if (nearPark(x, z, c, -4) || lakeAt(x, z, c) || keepClear(x, z, c) || inMassif(x, z, c) || c.resort?.on(x, z) > 0.1) return null
  // rock gardens: a tight field of big boulders under snow pillows
  const f = naturalAt(x, z, c)
  const garden = f && f.type === 'garden' && Math.hypot(x - f.cx, z - f.cz) < GARDEN_R
  if (garden) chance = 0.92
  if (hash2(ix, iz, c.seed + 21) > chance) return null
  return { x, z, s: (garden ? 1.1 : 0.7) + hash2(ix, iz, c.seed + 24) * 1.4 }
}

export function rocksInRect(x0, z0, x1, z1, c) {
  const out = []
  for (let ix = Math.floor(x0 / ROCK_CELL); ix <= Math.floor(x1 / ROCK_CELL); ix++)
    for (let iz = Math.floor(z0 / ROCK_CELL); iz <= Math.floor(z1 / ROCK_CELL); iz++) {
      const r = rockInCell(ix, iz, c)
      if (r) out.push(r)
    }
  return out
}

export function rockHit(x, z, radius, c) {
  for (const r of rocksInRect(x - radius - ROCK_CELL, z - radius - ROCK_CELL, x + radius + ROCK_CELL, z + radius + ROCK_CELL, c)) {
    const dx = x - r.x, dz = z - r.z
    const rr = radius + rockReach(r, dx, dz)
    if (dx * dx + dz * dz < rr * rr) return r
  }
  return null
}
