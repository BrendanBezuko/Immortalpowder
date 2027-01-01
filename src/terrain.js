// Pure, deterministic terrain + tree functions (no three.js) so they are unit-testable.
import { rockReach } from './shapes.js'
import { demHeight, treeLine } from './dem.js'
import { featureAdd, lakeAt, naturalAt, keepClear, shapedAt, boulderSize, windOf, downOf, acrossOf, GARDEN_R } from './features.js'
import { PARK, parkRelief, parkHeight, nearPark, schoolBase } from './park.js'
import { alpineAt, inMassif, plastered } from './alpine.js'
import { carve, gullyBed, lieAt, cragAt } from './relief.js'
import { riverAt, cutBed, lowAt, meadowRelief } from './water.js'
import { stillAt, onStill, shoreLand } from './still.js'
import { drifted } from './roofs.js'
import { roadHeight, nearRoad } from './roads.js'
import { SPECIES, KIT, YOUNG, floraOf, speciesAt, giantShare } from './trees.js'
import { elevationDetail, bandClear, bandTreeDensity, bandsOn, treelineWeight, relativeElevation, elevationSurface } from './elevation.js'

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

// Broken rock: the ground cut into blocks `size` metres across, each a flat slab at its own height and tilt, with a
// short sheer step from one to the next (never a tear: the ground stays in one piece). About -0.4..1.4. Smooth noise
// makes dunes; this makes crags.
const JD = new Float64Array(9), JO = new Float64Array(9)
export function jag(x, z, size, seed) {
  const gx = x / size, gz = z / size, ix = Math.floor(gx), iz = Math.floor(gz)
  let near = 1e9, n = 0
  for (let i = ix - 1; i <= ix + 1; i++) for (let j = iz - 1; j <= iz + 1; j++) {
    const dx = gx - i - 0.25 - 0.5 * hash2(i, j, seed), dz = gz - j - 0.25 - 0.5 * hash2(i, j, seed + 1), d = Math.sqrt(dx * dx + dz * dz) // kept off the cell's edge, so the nine around are all that can matter
    JD[n] = d
    JO[n++] = hash2(i, j, seed + 2) + dx * (hash2(i, j, seed + 3) - 0.5) * 1.5 + dz * (hash2(i, j, seed + 4) - 0.5) * 1.5
    if (d < near) near = d
  }
  // each block counts for all of itself, and its neighbours only in a thin band along the line between them
  let sum = 0, all = 0
  for (let k = 0; k < 9; k++) {
    const w = 1 - (JD[k] - near) / 0.14
    if (w > 0) { sum += w * w * JO[k]; all += w * w }
  }
  return sum / all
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
// coarse: only the shapes that show from far off
const preservedRelief = { value: 0 }
export function heightAt(x, z, c, coarse = false) {
  if (c.dem) {
    const pool = stillAt(x, z, c)
    if (pool && pool.in >= 0) return pool.y // the sea and the lakes are level, whatever the hill around them does
    const fine = coarse ? 0 : (fbm(x * 0.13, z * 0.13, c.seed + 99, 2) - 0.5) * c.bumpiness * 0.25
    const rough = coarse === 2 ? 0 : (fbm(x * 0.05, z * 0.05, c.seed + 7, 2) - 0.5) * c.bumpiness * 0.6
    const run = c.resort ? 1 - 0.85 * c.resort.on(x, z) : 1 // runs are smoothed
    const y = demHeight(c.dem, x, z) * (c.relief ?? 1), own = shapedAt(x, z, c), river = run > 0.85 ? riverAt(x, z, c) : null
    const still = (river ? smoothstep(river.w + 1, river.w + 30, river.d) : 1) * (pool ? smoothstep(1, 26, -pool.in) : 1) // nothing juts out into the water
    // Glaciers smooth the slopes, but the cornices and steep summits keep their full height.
    preservedRelief.value = 0
    const carved = own < 1 ? carve(x, z, y, c, coarse, preservedRelief) * (1 - 0.85 * own) : 0
    const keep = preservedRelief.value * (1 - 0.85 * own)
    const usual = fine + rough + featureAdd(x, z, c, coarse) + carved - (coarse ? 0 : treeWell(x, z, c) - logHump(x, z, c))
    const detail = keep ? elevationDetail(x, z, c, usual - keep) + keep : elevationDetail(x, z, c, usual)
    const h = y + detail * run * still
    const land = river ? h + (cutBed(h, river, c, x, z) - h) * smoothstep(0.85, 0.9, run) : h // (a run crosses on snow)
    const ground = parkHeight(roadHeight(pool ? shoreLand(land, pool) : land, x, z, c), x, z, c)
    return c.resort?.drift ? drifted(ground, x, z, c) : ground
  }
  if (c.school) return parkHeight(roadHeight(schoolBase(x, z, c.seed), x, z, c), x, z, c)
  const y = procBase(x, z, c, plastered(x, z, c)), own = shapedAt(x, z, c), river = riverAt(x, z, c)
  const still = river ? smoothstep(river.w + 1, river.w + 30, river.d) : 1
  let h = y + (featureAdd(x, z, c, coarse) + (own < 1 ? carve(x, z, y, c, coarse) * (1 - 0.85 * own) : 0) - (coarse ? 0 : treeWell(x, z, c) - logHump(x, z, c))) * still
  if (river) h = cutBed(h, river, c, x, z)
  const lake = lakeAt(x, z, c)
  if (lake) h += (procBase(lake.cx, lake.cz - lake.R * 0.7, c) + lake.bank - h) * lake.m // dead level ice, mostly cut into the slope above it, so little stands proud below
  return parkHeight(roadHeight(h, x, z, c), x, z, c)
}

// The broad ridges and bowls of a generated mountain: metres above or below the plain slope.
export function broadAt(x, z, c) {
  const s = -z, inPark = c.park ? smoothstep(PARK.s0 - 170, PARK.s0 - 20, s) * smoothstep(PARK.s1 + 170, PARK.s1 + 20, s) : 0
  return (fbm(x * 0.0034 + 70, z * 0.0012, c.seed + 63, 2) - 0.5) * c.slope * 95 * Math.min(1, c.bumpiness / 4) * smoothstep(60, 220, Math.hypot(x, z)) * Math.max(1 - inPark, smoothstep(100, 280, Math.abs(x)))
}

// The generated mountain before features: the fall line, pitches, rolls and cliff bands.
// even: 1 spreads the cliff bands out into plain steepness, so no rock step cuts across a spine wall or a pillow ridge
export function procBase(x, z, c, even = 0) {
  const base = z * c.slope + parkRelief(z, c) + meadowRelief(-z, c)
  // Real faces are not one angle: benches where you coast, headwalls where it drops away. This swings the local
  // pitch between roughly 0.4x and 1.6x the average without ever running uphill for long.
  const pitch = (fbm(x * 0.0025 + 40, z * 0.005, c.seed + 61, 2) - 0.5) * c.slope * 150 * smoothstep(40, 160, Math.hypot(x, z))
  const rolling = (fbm(x * 0.02, z * 0.02, c.seed, 4) - 0.5) * c.bumpiness * 5
  const fine = (fbm(x * 0.13, z * 0.13, c.seed + 99, 2) - 0.5) * c.bumpiness * 0.25
  // broad ridges and bowls side by side, so it is a mountain and not a ramp; the park keeps to its own even strip
  const broad = broadAt(x, z, c)
  let ledge = 0
  if (c.cliffs > 0) {
    // a band of cliff comes and goes along the face: where it pinches out it is only a steeper pitch, and that is the way round
    even = Math.max(even, 1 - smoothstep(0.38, 0.52, fbm(x * 0.012 + 23, z * 0.004, c.seed + 64, 2)))
    const warp = (fbm(x * 0.012, z * 0.01, c.seed + 5, 3) - 0.5) * 2.2
    const t = -z / LEDGE_SPACING + warp
    const k = Math.floor(t)
    const frac = t - k
    // no ledge in the first band so the start is gentle
    const kk = Math.max(k, 0)
    ledge = -c.cliffs * 11 * (kk + (k >= 0 ? smoothstep(0.88, 0.935, frac) * (1 - even) + frac * even : 0))
  }
  return base + pitch + broad + rolling + fine + ledge
}

// e: how far either side to look; coarse terrain takes a wider look so its shading does not flicker from point to point
export function gradAt(x, z, c, e = 0.5, coarse = false) {
  return {
    gx: (heightAt(x + e, z, c, coarse) - heightAt(x - e, z, c, coarse)) / (2 * e),
    gz: (heightAt(x, z + e, c, coarse) - heightAt(x, z - e, c, coarse)) / (2 * e),
  }
}

// How much bare rock shows for a slope's gradient: snow clings to about 60 degrees, and by 70 it has slid off.
export const bareRock = (gx, gz) => Math.min(1, Math.max(0, (0.5 - 1 / Math.hypot(gx, 1, gz)) / 0.16))

// Trees and boulders are worked out once per cell and kept: the ground itself asks for them, for the wells around the trunks.
const KEYS = ['seed', 'slope', 'cliffs', 'bumpiness', 'treeDensity', 'features', 'pillows', 'park', 'dem', 'place', 'resort', 'relief', 'region', 'school', 'water']
let kept = { trees: new Map(), rocks: new Map(), logs: new Map(), humps: new Map() }
function keptFor(c) {
  if (KEYS.some((k) => kept[k] !== c[k]) || kept.trees.size > 150000 || kept.rocks.size > 60000 || kept.humps.size > 100000) {
    kept = { trees: new Map(), rocks: new Map(), logs: new Map(), humps: new Map() }
    for (const k of KEYS) kept[k] = c[k]
  }
  return kept
}
const cellKey = (ix, iz) => (ix + 32768) * 1048576 + (iz + 524288)

export const TREE_CELL = 7
const CLEAR_START = 16

// One potential tree per cell, deterministic from the seed.
export function treeInCell(ix, iz, c) {
  const map = keptFor(c).trees, key = cellKey(ix, iz)
  let t = map.get(key)
  if (t === undefined) map.set(key, (t = growTree(ix, iz, c)))
  return t
}
const at = (c, x, z, lie) => lowAt(x, z, c.dem ? demHeight(c.dem, x, z) * (c.relief ?? 1) : 0, lie.g, c)
// Giant sequoias stand well apart, and nothing else grows against them.
const giantAt = (ix, iz, c, share) => share > 0 && hash2(ix, iz, c.seed + 13) < share && ![[1, 0], [0, 1], [1, 1], [-1, 1]].some(([a, b]) => hash2(ix + a, iz + b, c.seed + 13) < share)
function growTree(ix, iz, c) {
  const x = (ix + hash2(ix, iz, c.seed + 2)) * TREE_CELL
  const z = (iz + hash2(ix, iz, c.seed + 3)) * TREE_CELL
  if (x * x + z * z < CLEAR_START * CLEAR_START || !(c.treeDensity > 0)) return null
  if (onStill(x, z, c, 2.5)) return null // never on a lake or the sea
  // stands and glades: thick in one place, open in the next
  const stand = fbm(x * 0.012 + 9, z * 0.012, c.seed + 11, 2)
  const lie = lieAt(x, z, c), { dense, meadow, up } = at(c, x, z, lie), river = riverAt(x, z, c), flora = floraOf(c)
  if (river && river.d < river.w + 1.5) return null
  const bankside = river ? smoothstep(river.w + 22, river.w + 8, river.d) : 0
  const share = giantShare(flora, up) * Math.min(1, c.treeDensity * 3.3) * (1 - meadow), giant = giantAt(ix, iz, c, share)
  if (!giant && share > 0) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if ((a || b) && giantAt(ix + a, iz + b, c, share)) return null
  // Every stand has its age: saplings coming up in one, old giants in another.
  const age = smoothstep(0.25, 0.75, fbm(x * 0.009 + 60, z * 0.009, c.seed + 12, 2))
  // open woods up high, closing in to thick forest lower down, and out into meadows with a few clumps at the bottom
  let local = c.treeDensity * (0.25 + 1.5 * smoothstep(0.28, 0.72, stand)) * (1 + 0.55 * dense) + Math.min(1, c.treeDensity * 2) * 0.42 * dense
  local *= (1 - 0.93 * meadow * (1 - bankside) * smoothstep(0.7, 0.55, stand)) * (1 - 0.2 * age)
  if (nearRoad(x, z, c, 5)) return null
  const roll = giant ? 0 : hash2(ix, iz, c.seed + 1)
  const banded = bandsOn(c)
  const bandDensity = banded ? bandTreeDensity(x, z, c, local) : 0
  if (roll > (banded ? bandDensity : local)) return null
  if (bandClear(x, z, c) || nearPark(x, z, c, 2) || lakeAt(x, z, c) || keepClear(x, z, c) || c.resort?.on(x, z) > 0.35 || c.resort?.under?.(x, z)) return null // nothing grows out of the ice, or in the line through a feature
  let room = 1 // 1 in the forest .. 0 at the tree line
  if (c.dem) {
    room = Math.min(1, (treeLine(c) - demHeight(c.dem, x, z) * (c.relief ?? 1)) / 500) // thin out toward the tree line, none above
    if (room <= 0) return null
    local = banded ? bandDensity : local * room
    if (banded && local <= 0.001) return null // open runs through the glades
  } else {
    room = 1 - alpineAt(x, z, c)
    local *= 0.07 + 0.93 * room
  }
  if (roll > local || inMassif(x, z, c)) return null
  const bed = gullyBed(x, z, c)
  if (bed > 0.3 && hash2(ix, iz, c.seed + 6) < bed) return null // slides keep the beds of the gullies open
  if (!c.school) {
    // none on a cliff
    const { gx, gz } = gradAt(x, z, c, 1.6, true)
    if (gx * gx + gz * gz > 1.6 * 1.6) return null
  }
  const sp = giant ? 'sequoia' : speciesAt(flora, up, bankside > 0.3 && hash2(ix, iz, c.seed + 10) < 0.65, hash2(ix, iz, c.seed + 5)), S = SPECIES[sp]
  // In any stand some have shot up past the rest and some are only starting. Near the tree line the cold keeps them short.
  const luck = hash2(ix, iz, c.seed + 4), grown = giant ? 0.55 + 0.45 * luck : (0.35 + 0.65 * age) * (0.3 + 0.7 * luck)
  let h = grown < 0.28 ? 1.2 + (S.h[0] * 0.7 - 1.2) * (grown / 0.28) : S.h[0] * 0.7 + (S.h[1] - S.h[0] * 0.7) * ((grown - 0.28) / 0.72)
  const stature = banded ? Math.max(room, 0.48 * smoothstep(0, 0.1, room)) : room
  h *= S.form === 'gnarl' || S.form === 'juhyo' ? 1 : 0.22 + 0.78 * smoothstep(0, 0.75, stature)
  h = Math.max(1.2, h)
  const trunk = Math.max(0.1, (S.d / 2) * Math.pow(h / S.h[1], 1.15))
  // dead ones still standing, and models from the free packs among our own, where they do not have to be blown up fat
  const odd = hash2(ix, iz, c.seed + 8), sort = hash2(ix, iz, c.seed + 9), one = (list) => list[Math.min(list.length - 1, Math.floor(sort * list.length))]
  let look = null
  if (!giant && S.form !== 'juhyo' && h > 4 && h < 19 && odd < 0.03 + 0.08 * (1 - smoothstep(0, 0.6, room)) + 0.03 * dense) look = one(KIT.dead)
  else if (h > (S.bare || S.form === 'gnarl' ? 0 : YOUNG) && KIT[S.form] && (S.form !== 'maple' || h < 13) && (S.form === 'gnarl' || odd > (S.form === 'maple' ? 0.35 : 0.6))) look = one(KIT[S.form])
  return { x, z, sp, form: S.form, h, trunk, look, bare: !!S.bare, w: 0.86 + 0.28 * hash2(ix, iz, c.seed + 7) }
}
// how far a tree's trunk and the thick of its lowest boughs reach
export const trunkOf = (t) => t.trunk + (t.h < YOUNG ? 0.12 + 0.04 * t.h : 0.12)

// ---------- what lies and grows on the forest floor ----------
// Fallen trunks and stumps under the snow, bushes along the water, and dry grass standing out of the snow of the meadows.
const PLANT_CELL = 3.5, LOG_CELL = 8.5
export function plantsInRect(x0, z0, x1, z1, c) {
  const out = []
  if (c.school || !((c.features ?? 0) > 0)) return out
  for (let ix = Math.floor(x0 / PLANT_CELL); ix <= Math.floor(x1 / PLANT_CELL); ix++)
    for (let iz = Math.floor(z0 / PLANT_CELL); iz <= Math.floor(z1 / PLANT_CELL); iz++) {
      const r = hash2(ix, iz, c.seed + 50)
      if (r > 0.75) continue
      const x = (ix + hash2(ix, iz, c.seed + 51)) * PLANT_CELL, z = (iz + hash2(ix, iz, c.seed + 52)) * PLANT_CELL
      const { dense, meadow, up } = at(c, x, z, lieAt(x, z, c)), river = riverAt(x, z, c)
      const bank = river && river.d > river.w + 0.6 ? smoothstep(river.w + 14, river.w + 3, river.d) : 0
      if (river && river.d <= river.w + 0.6) continue
      const patch = smoothstep(0.42, 0.62, fbm(x * 0.03, z * 0.03, c.seed + 53, 2)), grass = 0.62 * meadow * patch + 0.3 * bank * Math.max(meadow, dense), bush = 0.05 * meadow + 0.04 * dense + 0.16 * bank * Math.max(meadow, dense, 0.3)
      // little trees coming up through the snow, thickest where the old ones let the light in
      const forest = c.dem ? smoothstep(1, 0.9, up) : 1 - alpineAt(x, z, c), young = Math.min(1, c.treeDensity * 3.3) * forest * (1 - 0.75 * meadow) * (0.035 + 0.14 * smoothstep(0.52, 0.7, fbm(x * 0.022 + 5, z * 0.022, c.seed + 61, 2)))
      if (onStill(x, z, c, 1)) continue
      const lake = lakeAt(x, z, c)
      if (lake && lake.d < lake.R + 3) continue // nothing grows out of a lake
      if (r > grass + bush + young || bandClear(x, z, c) || nearRoad(x, z, c, 2.5) || nearPark(x, z, c, 2) || keepClear(x, z, c) || c.resort?.on(x, z) > 0.2 || c.resort?.under?.(x, z)) continue
      const s = hash2(ix, iz, c.seed + 54)
      if (r > grass + bush) {
        const form = SPECIES[speciesAt(floraOf(c), up, bank > 0.5, hash2(ix, iz, c.seed + 62))].form
        if (form !== 'juhyo') out.push({ x, z, young: form, s: 0.07 + 0.42 * s * s })
      } else out.push({ x, z, s: 0.6 + 0.7 * s, look: r < bush ? 'bush' : s < 0.5 ? 'grass1' : 'grass2' })
    }
  return out
}
const steepAt = (x, z, c) => { const { gx, gz } = gradAt(x, z, c, 2.5, true); return Math.hypot(gx, gz) } // nothing rests on a cliff
export function logInCell(ix, iz, c) {
  const map = keptFor(c).logs, key = cellKey(ix, iz)
  let l = map.get(key)
  if (l !== undefined) return l
  const x = (ix + hash2(ix, iz, c.seed + 55)) * LOG_CELL, z = (iz + hash2(ix, iz, c.seed + 56)) * LOG_CELL
  l = null
  if (!c.school && (c.features ?? 0) > 0 && x * x + z * z > 900) {
    // some wherever there is forest, more in the thick of it, and most where a storm has laid a whole patch flat, all one way
    const g = lieAt(x, z, c), { dense, meadow, up } = at(c, x, z, g), forest = (c.dem ? smoothstep(1, 0.9, up) : 1 - alpineAt(x, z, c)) * (1 - 0.9 * meadow)
    const blown = smoothstep(0.52, 0.68, fbm(x * 0.017 + 31, z * 0.017, c.seed + 63, 2)), river = riverAt(x, z, c)
    let deadwood = (0.17 + 0.3 * dense + 0.36 * blown) * forest * Math.min(1, c.treeDensity * 3.3)
    const atLine = bandsOn(c) ? treelineWeight(relativeElevation(x, z, c)) : 0
    if (atLine > 0) deadwood = Math.max(deadwood, (0.22 + 0.16 * blown) * atLine * Math.min(1, c.treeDensity * 3.3))
    if (hash2(ix, iz, c.seed + 57) < deadwood && !bandClear(x, z, c) && g.g < 1.3 && !(river && river.d < river.w + 6) && !lakeAt(x, z, c) && !onStill(x, z, c, 6) && !keepClear(x, z, c) && !c.resort?.under?.(x, z) && !nearPark(x, z, c, 6) && !nearRoad(x, z, c, 9) && !(c.resort?.on(x, z) > 0) && !shapedAt(x, z, c) && !inMassif(x, z, c) && steepAt(x, z, c) < 0.95) {
      const kind0 = hash2(ix, iz, c.seed + 58), kind = atLine > 0.5 && kind0 < 0.2 ? 0.6 : kind0, turn = hash2(ix, iz, c.seed + 59) - 0.5
      const look = kind < 0.2 ? 'stump' : kind < 0.48 ? 'log' : kind < 0.76 ? 'fallen' : 'snapped', long = look === 'fallen' || look === 'snapped'
      const a = blown > 0.5 && long ? fbm(x * 0.004, z * 0.004, c.seed + 64, 2) * 12 + turn * 0.7 : Math.atan2(g.fz, g.fx) + Math.PI / 2 + turn * 1.6 // mostly across the hill
      const s = long ? 0.65 + 0.6 * hash2(ix, iz, c.seed + 60) : 0.75 + 0.6 * hash2(ix, iz, c.seed + 60)
      l = { x, z, look, dx: Math.cos(a), dz: Math.sin(a), s, half: look === 'stump' ? 0 : (long ? 4 : 2.5) * s }
    }
  }
  map.set(key, l)
  return l
}
export function logsInRect(x0, z0, x1, z1, c) {
  const out = []
  for (let ix = Math.floor(x0 / LOG_CELL); ix <= Math.floor(x1 / LOG_CELL); ix++) for (let iz = Math.floor(z0 / LOG_CELL); iz <= Math.floor(z1 / LOG_CELL); iz++) { const l = logInCell(ix, iz, c); if (l) out.push(l) }
  return out
}
// The hump of snow over them, which you ride over or pop off.
function logHump(x, z, c) {
  // which of them reach into this square, worked out once: this is asked for every point of the ground
  const ix = Math.floor(x / LOG_CELL), iz = Math.floor(z / LOG_CELL), map = keptFor(c).humps, key = cellKey(ix, iz)
  let near = map.get(key)
  if (!near) map.set(key, (near = logsInRect(ix * LOG_CELL - 7, iz * LOG_CELL - 7, (ix + 1) * LOG_CELL + 7, (iz + 1) * LOG_CELL + 7, c)))
  let h = 0
  for (const l of near) {
    const rx = x - l.x, rz = z - l.z, along = Math.max(0, Math.abs(rx * l.dx + rz * l.dz) - l.half), off = Math.hypot(along, rx * -l.dz + rz * l.dx) / 1.9
    if (off < 1) h = Math.max(h, 0.62 * l.s * (1 - off * off) ** 2)
  }
  return h
}

// The hole in deep snow round a trunk, where the boughs kept the snow off: metres down at (x, z).
const wellOf = (t) => (t.bare ? { R: t.trunk + 0.8 + 0.015 * t.h, D: 0.25 + 0.01 * t.h } : { R: t.trunk + Math.min(2.4, 1 + 0.07 * t.h), D: Math.min(1.35, 0.3 + 0.05 * t.h) })
export function treeWell(x, z, c) {
  if (!(c.treeDensity > 0) || c.school) return 0
  const WELL_MAX = giantShare(floraOf(c), 0.4) ? 5.6 : 3.6
  let deep = 0
  for (let ix = Math.floor((x - WELL_MAX) / TREE_CELL); ix <= Math.floor((x + WELL_MAX) / TREE_CELL); ix++)
    for (let iz = Math.floor((z - WELL_MAX) / TREE_CELL); iz <= Math.floor((z + WELL_MAX) / TREE_CELL); iz++) {
      const t = treeInCell(ix, iz, c)
      if (!t) continue
      const { R, D } = wellOf(t), d2 = ((x - t.x) ** 2 + (z - t.z) ** 2) / (R * R)
      if (d2 < 1) deep = Math.max(deep, D * (1 - d2) ** 2 * (1 + 2 * d2))
    }
  return deep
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
    const r = radius + trunkOf(t)
    if (dx * dx + dz * dz < r * r) return t
  }
  return null
}

export const ROCK_CELL = 13

export function rockInCell(ix, iz, c) {
  const map = keptFor(c).rocks, key = cellKey(ix, iz)
  let r = map.get(key)
  if (r === undefined) map.set(key, (r = dropRock(ix, iz, c)))
  return r
}
function dropRock(ix, iz, c) {
  const x = (ix + hash2(ix, iz, c.seed + 22)) * ROCK_CELL
  const z = (iz + hash2(ix, iz, c.seed + 23)) * ROCK_CELL
  if (x * x + z * z < CLEAR_START * CLEAR_START || onStill(x, z, c, 1)) return null
  const lie = lieAt(x, z, c), { dense, meadow } = lowAt(x, z, c.dem ? demHeight(c.dem, x, z) * (c.relief ?? 1) : 0, lie.g, c), river = riverAt(x, z, c)
  let chance = 0.05 + c.treeDensity * 0.2
  chance = (chance + 0.24 * dense * Math.min(1, c.treeDensity * 3.3)) * (1 - 0.8 * meadow) // the thick forest is rocky
  if (river && river.d < river.w + 9) chance = Math.max(chance, 0.4) // and so are the banks
  chance *= 1 - 0.93 * alpineAt(x, z, c) // up high the rock is in the faces; loose boulders end up lower down
  const crag = cragAt(x, z, c) // and in the broken crests and summits, where blocks of it stand out of the snow
  if (crag > 0.25) chance = Math.max(chance, 0.6 * crag)
  if (bandClear(x, z, c) || nearPark(x, z, c, 6) || nearRoad(x, z, c, 5) || lakeAt(x, z, c) || keepClear(x, z, c) || inMassif(x, z, c) || c.resort?.on(x, z) > 0.1 || c.resort?.under?.(x, z)) return null
  // rock gardens: a tight field of big boulders under snow pillows
  const f = naturalAt(x, z, c)
  const bandSurface = bandsOn(c) ? elevationSurface(x, z, c) : null
  if (bandSurface?.glacier > 0) chance *= 1 - 0.85 * bandSurface.glacier
  if (bandSurface?.moraine > 0.25) chance = Math.max(chance, 0.72 * bandSurface.moraine)
  const garden = f && f.type === 'garden' && Math.hypot(x - f.cx, z - f.cz) < GARDEN_R
  // and they roll into the gullies
  const choked = f && f.type === 'boulders' && Math.abs(acrossOf(f, x, z) - windOf(f, downOf(f, x, z))) < boulderSize(f).W + 2 && Math.abs(downOf(f, x, z)) < 38
  // boulder gardens: whole patches of hillside strewn with big blocks, most of all round the tree line and below it
  const al = alpineAt(x, z, c), strewn = garden || !((c.features ?? 0) > 0) ? 0 : (c.features ?? 0) * smoothstep(0.55, 0.66, fbm(x * 0.0055 + 3, z * 0.0055, c.seed + 31, 2)) * Math.max(smoothstep(0.85, 0.6, al) * smoothstep(0.2, 0.45, al), 0.7 * smoothstep(0.6, 0.3, al))
  if (strewn > 0) chance = Math.max(chance, 0.97 * Math.min(1, strewn * 1.5))
  if (garden) chance = 0.97
  else if (choked) chance = 0.95
  else if (hash2(ix, iz, c.seed + 21) > chance) chance = 0.6 * gullyBed(x, z, c)
  if (hash2(ix, iz, c.seed + 21) > chance) return null
  // mostly small ones, and now and then a house
  const luck = hash2(ix, iz, c.seed + 24)
  return { x, z, s: garden ? 1.7 + luck * 2.3 + 1.6 * luck ** 5 : strewn > 0.4 ? 1.2 + luck * 2.4 + 2.6 * luck ** 5 : crag > 0.25 ? 0.8 + luck * 1.7 : 0.5 + luck * 1.2 + 1.9 * luck ** 7 }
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
