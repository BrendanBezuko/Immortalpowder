// Snow surface model (pure). Every point has a depth (0 bare ground .. 1 deep), hardness (0 bottomless
// powder .. 1 blue ice), crust (breakable wind crust) and wetness (spring slush). These come from:
// regional conditions, wind exposure (windward faces get scoured and hard, lee faces load up with
// powder), steepness (only near-vertical faces sluff), altitude (real mountains) and fresh snowfall.
import { treeLine } from './dem.js'
import { fbm, hash2 } from './terrain.js'

export const CONDITIONS = {
  auto:   { label: 'Auto (by region)' },
  powder: { label: 'Perfect powder', depth: 0.95, hard: 0.08, wind: 0.2, crust: 0, wet: 0 },
  packed: { label: 'Groomed / packed', depth: 0.8, hard: 0.55, wind: 0.2, crust: 0, wet: 0 },
  icy:    { label: 'Icy / blue ice', depth: 0.6, hard: 0.85, wind: 0.8, crust: 0.2, wet: 0 },
  crust:  { label: 'Wind crust', depth: 0.7, hard: 0.4, wind: 1, crust: 1, wet: 0 },
  thin:   { label: 'Low snow cover', depth: 0.3, hard: 0.5, wind: 0.5, crust: 0.1, wet: 0 },
  spring: { label: 'Spring slush', depth: 0.65, hard: 0.2, wind: 0.2, crust: 0, wet: 1 },
  mixed:  { label: 'Mixed bag', depth: 0.65, hard: 0.35, wind: 0.9, crust: 0.7, wet: 0.15 },
}
// What "auto" means per region (real mountains pick a region from the map presets).
export const REGIONS = {
  default: { depth: 0.88, hard: 0.18, wind: 0.45, crust: 0.12, wet: 0 },
  japan:   { depth: 0.98, hard: 0.06, wind: 0.2, crust: 0, wet: 0 }, // deep, dry "Japow"
  alps:    { depth: 0.65, hard: 0.4, wind: 0.7, crust: 0.35, wet: 0.05 },
  rockies: { depth: 0.82, hard: 0.15, wind: 0.5, crust: 0.1, wet: 0 },
  alaska:  { depth: 0.7, hard: 0.38, wind: 0.95, crust: 0.6, wet: 0 },
  coastal: { depth: 0.8, hard: 0.28, wind: 0.5, crust: 0.1, wet: 0.35 },
  southern:{ depth: 0.55, hard: 0.45, wind: 0.6, crust: 0.3, wet: 0.1 },
}
export const WIND_DIR = 0.9 // radians; the direction the wind blows toward

export function biasFor(c) {
  const cond = c.conditions && c.conditions !== 'auto' ? CONDITIONS[c.conditions] : null
  return cond || REGIONS[c.region] || REGIONS.default
}

const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))

// gx, gz: terrain gradient at the point (callers usually have it already). fresh: 0..1 recent snowfall.
export function surfaceAt(x, z, gx, gz, c, fresh = 0, y = 0) {
  const B = biasFor(c)
  const lake = lakeAt(x, z, c)
  if (lake?.real && lake.open) return fin({ depth: 0.6, hard: 0.97, crust: 0, wet: 0, pond: true, deep: lake.d < lake.R + SHORE - 1 })
  const road = roadAt(x, z, c, ROAD_W)
  if (road && road.m > 0.5) return fin({ depth: 0.62, hard: 0.66, crust: 0, wet: 0 }) // ploughed, and what is left on it packed hard
  if (inPark(x, z, c)) {
    if (onGap(x, z, c)) return fin({ depth: 1, hard: 0.14, crust: 0, wet: 0 }) // a road gap: deep powder, above the cliff and below the road
    return fin({ depth: 0.9, hard: 0.52, crust: 0, wet: 0, groomed: true })
  }
  const run = c.resort?.at(x, z)
  if (run?.groomed) return fin({ depth: 0.9 + fresh * 0.1, hard: 0.52 - fresh * 0.4, crust: 0, wet: B.wet * 0.7, groomed: fresh < 0.4 })
  // water ice: a frozen lake, or the face of a frozen waterfall
  if (lake?.real) { // frozen over, and the snow lies on it: packed by the wind, with here and there a window of bare ice
    const n = fbm(x * 0.03, z * 0.03, c.seed + 33, 3)
    return n > 0.71 && fresh < 0.4 ? fin({ depth: 0.6, hard: 0.97, crust: 0, wet: 0, water: true, onLake: true }) : fin({ depth: 0.75 + fresh * 0.2, hard: clamp(0.3 + 0.35 * (n - 0.3) - fresh * 0.3), crust: 0.1, wet: B.wet, onLake: true })
  }
  if (lake && (lake.open ? lake.d < lake.R + SHORE : lake.m > 0.55)) return lake.open ? fin({ depth: 0.6, hard: 0.97, crust: 0, wet: 0, pond: true, deep: lake.d < lake.R + SHORE - 1 }) : fin({ depth: 0.6, hard: 0.97, crust: 0, wet: 0, water: true })
  const nf = naturalAt(x, z, c)
  if (nf && nf.type === 'icefall' && icefallIce(nf, downOf(nf, x, z), acrossOf(nf, x, z))) return fin({ depth: 0.6, hard: 0.97, crust: 0, wet: 0, water: true, fall: true })
  const ow = openWater(x, z, c)
  if (ow && ow.w > 1.6 && ow.d < ow.w - 0.5) return fin({ depth: 0.6, hard: 0.97, crust: 0, wet: 0, river: true, deep: true })
  if (ow) return fin({ depth: 0.5, hard: 0.3, crust: 0, wet: 0, river: true }) // a wide one is deep enough to go into
  const n1 = fbm(x * 0.012, z * 0.012, c.seed + 31, 3)
  const n2 = fbm(x * 0.07, z * 0.07, c.seed + 32, 2)
  const steep = Math.hypot(gx, gz)
  // lee = +1 when the slope faces away from the wind (snow deposits), -1 when it faces into it (scoured)
  const dl = Math.hypot(gx, gz) || 1
  const lee = (-gx / dl) * Math.cos(WIND_DIR) + (-gz / dl) * Math.sin(WIND_DIR)
  let depth = B.depth + (n1 - 0.5) * 0.7 + lee * 0.3 * B.wind - Math.max(0, steep - 1.6) * 0.6
  let hard = B.hard + (n2 - 0.5) * 0.45 - lee * 0.4 * B.wind + (n1 > 0.72 ? 0.2 : 0) + Math.max(0, steep - 1.8) * 0.25
  let crust = B.crust * clamp(0.35 + (-lee) * 0.7 * B.wind + (n2 - 0.5) * 0.9)
  if (c.dem) {
    // lower slopes of real mountains hold less snow
    depth += clamp((y - (treeLine(c) - 700)) / 1500, -0.35, 0.2)
  }
  // pillows and mounds are where the powder piles up
  const mound = Math.min(1, moundAdd(x, z, c) / 1.2)
  const deep = plastered(x, z, c) // spines and pillow ridges: steep, and deep powder all the same
  depth += deep * (0.25 + Math.max(0, steep - 1.6) * 0.6)
  hard -= deep * (0.3 + Math.max(0, steep - 1.8) * 0.25)
  crust *= 1 - deep * 0.8
  depth += mound * 0.3
  hard -= mound * 0.3
  crust *= 1 - mound * 0.7
  depth += fresh * 0.25
  hard -= fresh * 0.45
  crust *= 1 - fresh * 0.8
  if (c.dem && !c.school && !(c.resort?.on(x, z) > 0.1)) {
    const band = elevationSurface(x, z, c)
    if (band) {
      const sm = band.smooth
      // glacier snow is deep, even and soft
      const chosen = !!(c.conditions && c.conditions !== 'auto')
      depth += (Math.max(depth, 0.88) - depth) * sm
      hard += ((chosen ? B.hard : 0.2) - hard) * sm * 0.8
      crust *= 1 - 0.9 * sm
      if (band.basin > 0) {
        depth += (Math.max(depth, 0.9) - depth) * band.basin * 0.7
      }
      let ice = band.ice
      // fresh snow covers some of the glacier, but leaves the crevasses open
      if (fresh > 0) ice = Math.max(band.crevasse, ice * (1 - 0.75 * Math.min(1, fresh)))
      if (ice > 0) {
        depth += (0.65 - depth) * ice
        hard += (0.94 - hard) * ice
        crust *= 1 - ice
      }
      if (band.creek > 0) {
        depth += (0.65 - depth) * band.creek * 0.6
        hard += (0.88 - hard) * band.creek * 0.85
        crust *= 1 - band.creek
      }
      if (band.moraine > 0) {
        depth += (0.1 - depth) * smoothBand(band.moraine)
        hard += (0.65 - hard) * band.moraine
      }
      const shore = shoreAt(x, z, c), edge = corniceAt(x, z, c), crag = cragAt(x, z, c) * (edge?.d > 0 ? 1 - edge.on : 1)
      if (edge) { depth += edge.on * (1 - crag) * (0.3 + Math.max(0, steep - 1.6) * 0.6); hard -= edge.on * 0.2 } // wind-packed snow, right out to its lip and down its face
      return fin({ depth: clamp(depth) * (1 - 0.85 * shore) * (1 - 0.94 * clamp((crag - 0.1) / 0.4) * (1 - sm)), hard: clamp(hard), crust: clamp(crust), wet: ice > 0.5 ? 0 : B.wet, band })
    }
  }
  const shore = shoreAt(x, z, c), edge = corniceAt(x, z, c), crag = cragAt(x, z, c) * (edge?.d > 0 ? 1 - edge.on : 1) // melted back off the stones at the water's edge, blown off the rock of a crest
  if (edge) { depth += edge.on * (1 - crag) * (0.3 + Math.max(0, steep - 1.6) * 0.6); hard -= edge.on * 0.2 } // wind-packed snow, right out to its lip and down its face
  return fin({ depth: clamp(depth) * (1 - 0.85 * shore) * (1 - 0.94 * clamp((crag - 0.1) / 0.4)), hard: clamp(hard), crust: clamp(crust), wet: B.wet })
}

function fin(s) {
  s.depth = clamp(s.depth)
  s.hard = clamp(s.hard)
  let kind
  if (s.river) kind = 'water'
  else if (s.depth < 0.28) kind = 'thin'
  else if (s.wet > 0.5) kind = 'slush'
  else if (s.hard > 0.78) kind = 'ice'
  else if (s.crust > 0.5) kind = 'crust'
  else if (s.groomed) kind = 'groomed'
  else if (s.hard > 0.52) kind = 'packed'
  else if (s.depth > 0.62 && s.hard < 0.3) kind = 'powder'
  else kind = 'crud'
  s.kind = kind
  return s
}

export const KIND_LABEL = {
  water: 'Open water',   thin: 'Low snow cover', slush: 'Spring slush', ice: 'Blue ice', crust: 'Wind crust',
  groomed: 'Groomed corduroy', packed: 'Hardpack', powder: 'Perfect powder', crud: 'Chopped crud',
}

// Everything physics, particles and audio need, derived continuously from the fields above.
export function surfaceParams(s, speed) {
  const soft = (1 - s.hard) * s.depth
  // grip: best on firm-but-not-icy snow, falls off fast toward ice and on thin cover
  let grip
  if (s.hard < 0.6) grip = 0.85 + (s.hard / 0.6) * 0.45
  else grip = 1.3 - ((s.hard - 0.6) / 0.35) * 1.0
  grip = Math.max(0.25, grip) * (0.7 + 0.3 * Math.min(1, s.depth / 0.4))
  if (s.wet > 0.5) grip *= 0.9
  // drag: deep soft snow makes you plane up (sink at low speed), slush and bare ground drag hard
  const plane = Math.max(0, 1 - speed / 16)
  const drag = soft * (0.1 + 0.55 * plane) + s.wet * 0.45 + Math.max(0, 0.3 - s.depth) / 0.3 * 0.55
  // water: at speed you skim across it, slow down and it has you
  if (s.kind === 'water') return { grip: 0.35, drag: 0.22 + 0.9 * clamp(1 - speed / 11), chatter: 0, catchRate: 0, soft: 0.6, settle: 0, landSoft: 0.6, sprayMul: 1.3, cloudMul: 0.3, chunky: false, scrape: 0 }
  const pw = clamp((0.44 - s.hard) / 0.26), powdery = pw * pw * (3 - 2 * pw)
  return {
    grip, drag,
    chatter: Math.min(1, s.crust * 0.9 + (s.kind === 'crud' ? 0.35 : 0) + (s.kind === 'thin' ? 0.4 : 0)),
    catchRate: s.crust * 0.05, // crust catches per metre
    soft,
    settle: soft * (0.04 + 0.96 * powdery * (1 - 0.7 * s.crust) * (1 - 0.7 * s.wet)), // how far a board sinks in: only loose powder lets it, corduroy and hardpack hold it up
    landSoft: soft, // how much a landing is absorbed
    sprayMul: s.kind === 'ice' ? 0.12 : s.kind === 'thin' ? 0.05 : 0.2 + 0.8 * soft + s.wet * 0.2,
    cloudMul: s.kind === 'ice' || s.kind === 'thin' ? 0.05 : 0.2 + 0.8 * soft,
    chunky: s.crust > 0.5 || s.wet > 0.5,
    scrape: Math.max(0, 0.3 - s.depth) / 0.3,
  }
}

// How each kind of snow looks and behaves when a board goes through it.
// Track: depth of the trench (0 a scratch .. 1 knee deep), berm (snow piled on the rims), ragged (broken edges),
// floor (colour of the compacted bottom, linear RGB). Spray: multipliers on the base plume, plus its look.
export const SNOW_FX = {
  // a stream: a tall clear sheet of it, gone as soon as it is up, and no mark left behind
  water:   { depth: 0, berm: 0, ragged: 0, floor: [0.2, 0.3, 0.36], spray: { rate: 1.8, size: 0.7, life: 0.8, up: 1.6, grav: 14, alpha: 0.6, shade: [0.8, 0.95, 1.05], hard: 0.4, cloud: 0.4, wake: 1, faceShot: 0 } },
  // bottomless and dry: a deep clean trench, a tall slow plume that hangs in the air, face shots at speed
  powder:  { depth: 1, berm: 1, ragged: 0.12, floor: [0.76, 0.82, 0.94], spray: { rate: 1.5, size: 1.4, life: 1.35, up: 1.3, grav: 4.5, alpha: 0.7, shade: [1, 1, 1], hard: 0, cloud: 1.7, wake: 1, faceShot: 1 } },
  // tracked-out powder: lumpy, uneven, throws clods as well as dust
  crud:    { depth: 0.6, berm: 0.8, ragged: 0.6, floor: [0.76, 0.81, 0.91], spray: { rate: 1, size: 1, life: 1, up: 1, grav: 8, alpha: 0.75, shade: [1, 1, 1], hard: 0.35, cloud: 0.8, wake: 0.4, faceShot: 0 } },
  // firm: a thin clean line and a low fine fan off the edge
  packed:  { depth: 0.22, berm: 0.3, ragged: 0.1, floor: [0.82, 0.86, 0.93], spray: { rate: 0.6, size: 0.55, life: 0.55, up: 0.7, grav: 10, alpha: 0.6, shade: [1, 1, 1], hard: 0, cloud: 0.2, wake: 0, faceShot: 0 } },
  groomed: { depth: 0.3, berm: 0.35, ragged: 0.05, floor: [0.84, 0.88, 0.94], spray: { rate: 0.75, size: 0.6, life: 0.6, up: 0.8, grav: 10, alpha: 0.65, shade: [1, 1, 1], hard: 0, cloud: 0.3, wake: 0, faceShot: 0 } },
  // blue ice: the edge only scratches it, leaving a white line and a few bright chips that skitter away
  ice:     { depth: 0.07, berm: 0, ragged: 0.35, floor: [0.95, 0.97, 1], spray: { rate: 0.4, size: 0.2, life: 0.4, up: 0.45, grav: 13, alpha: 1, shade: [1.5, 1.6, 1.8], hard: 1, cloud: 0.02, wake: 0, faceShot: 0 } },
  // wind crust: the board punches through and throws plates of it
  crust:   { depth: 0.7, berm: 0.6, ragged: 1, floor: [0.74, 0.79, 0.89], spray: { rate: 0.7, size: 0.75, life: 0.6, up: 1.15, grav: 14, alpha: 0.95, shade: [1, 1, 1], hard: 0.9, cloud: 0.3, wake: 0, faceShot: 0 } },
  // spring slush: wet, grey and heavy; it flies low in gobs and drops straight back
  slush:   { depth: 0.55, berm: 0.75, ragged: 0.45, floor: [0.52, 0.59, 0.69], spray: { rate: 1.15, size: 0.45, life: 0.5, up: 0.9, grav: 17, alpha: 0.9, shade: [0.7, 0.76, 0.85], hard: 0.7, cloud: 0.04, wake: 0.2, faceShot: 0 } },
  // thin cover: you are down to dirt and grass, and that is what comes up
  thin:    { depth: 0.2, berm: 0.15, ragged: 0.8, floor: [0.3, 0.26, 0.2], spray: { rate: 0.3, size: 0.45, life: 0.4, up: 0.6, grav: 13, alpha: 0.85, shade: [0.55, 0.47, 0.38], hard: 0.8, cloud: 0.04, wake: 0, faceShot: 0 } },
}
export const snowFx = (kind) => SNOW_FX[kind] || SNOW_FX.crud

// The strip a board leaves, from how it is moving. Flat and straight it is the width of the board; on edge it
// is a thin carved line; turned across the direction of travel (skids, butters) it is a swath up to a board long.
// Returns the unit vector across the track and its half-width, or null when the board is barely moving.
// Turned across, its front is the board itself and not square to where you are going: drawn is the way the board is seen to
// point, and the rows of the track lie along it.
export function trackShape(vx, vz, heading, edge = 0, drawn = heading) {
  const sp = Math.hypot(vx, vz)
  if (sp < 0.5) return null
  const dx = vx / sp, dz = vz / sp
  const bx = Math.sin(heading), bz = -Math.cos(heading)
  const along = Math.abs(bx * dx + bz * dz), cross = Math.abs(bx * dz - bz * dx)
  const flat = 0.14 - 0.085 * Math.min(1, Math.abs(edge)) // half the waist, down to an edge-width line
  const t = Math.min(1, Math.max(0, (cross - 0.2) / 0.3)), u = t * t * (3 - 2 * t)
  const hw = flat * along + 0.76 * cross * u // going forward it is never wider than the board, however it drifts a little
  let ax = Math.sin(drawn), az = -Math.cos(drawn), side = az * dx - ax * dz
  if (side < 0) { ax = -ax; az = -az; side = -side }
  if (!u || side < 0.2) return { rx: -dz, rz: dx, hw }
  const rx = -dz * (1 - u) + ax * u, rz = dx * (1 - u) + az * u, l = Math.hypot(rx, rz)
  return { rx: rx / l, rz: rz / l, hw: (hw * l) / (-dz * rx + dx * rz) } // as wide a swath as before, measured along the board
}

export function surfaceNoise(x, z, seed) {
  return hash2(Math.floor(x * 1.7), Math.floor(z * 1.7), seed + 9) - 0.5
}

// kept here to avoid a cycle with features.js
import { inPark, onGap } from './park.js'
import { roadAt, ROAD_W } from './roads.js'
import { SHORE, lakeAt, naturalAt, moundAdd, downOf, acrossOf, icefallIce } from './features.js'
import { plastered } from './alpine.js'
import { openWater, shoreAt } from './water.js'
import { cragAt, corniceAt } from './relief.js'
import { elevationSurface } from './elevation.js'
const smoothBand = (m) => { const t = clamp((m - 0.15) / 0.6); return t * t * (3 - 2 * t) }
