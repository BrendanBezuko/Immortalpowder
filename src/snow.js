// Snow surface model (pure). Every point has a depth (0 bare ground .. 1 deep), hardness (0 bottomless
// powder .. 1 blue ice), crust (breakable wind crust) and wetness (spring slush). These come from:
// regional conditions, wind exposure (windward faces get scoured and hard, lee faces load up with
// powder), steepness (steep slopes sluff), altitude (real mountains) and fresh snowfall.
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
  default: { depth: 0.75, hard: 0.3, wind: 0.5, crust: 0.2, wet: 0 },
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
  if (c.park && inParkZone(x, z)) {
    return fin({ depth: 0.9, hard: 0.52, crust: 0, wet: 0, groomed: true })
  }
  const n1 = fbm(x * 0.012, z * 0.012, c.seed + 31, 3)
  const n2 = fbm(x * 0.07, z * 0.07, c.seed + 32, 2)
  const steep = Math.hypot(gx, gz)
  // lee = +1 when the slope faces away from the wind (snow deposits), -1 when it faces into it (scoured)
  const dl = Math.hypot(gx, gz) || 1
  const lee = (-gx / dl) * Math.cos(WIND_DIR) + (-gz / dl) * Math.sin(WIND_DIR)
  let depth = B.depth + (n1 - 0.5) * 0.7 + lee * 0.3 * B.wind - Math.max(0, steep - 0.75) * 0.9
  let hard = B.hard + (n2 - 0.5) * 0.45 - lee * 0.4 * B.wind + (n1 > 0.72 ? 0.2 : 0) + Math.max(0, steep - 0.9) * 0.25
  let crust = B.crust * clamp(0.35 + (-lee) * 0.7 * B.wind + (n2 - 0.5) * 0.9)
  if (c.dem) {
    // lower slopes of real mountains hold less snow
    depth += clamp((y - (c.dem.treeline - 700)) / 1500, -0.35, 0.2)
  }
  depth += fresh * 0.25
  hard -= fresh * 0.45
  crust *= 1 - fresh * 0.8
  return fin({ depth: clamp(depth), hard: clamp(hard), crust: clamp(crust), wet: B.wet })
}

function fin(s) {
  s.depth = clamp(s.depth)
  s.hard = clamp(s.hard)
  let kind
  if (s.depth < 0.28) kind = 'thin'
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
  thin: 'Low snow cover', slush: 'Spring slush', ice: 'Blue ice', crust: 'Wind crust',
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
  return {
    grip, drag,
    chatter: Math.min(1, s.crust * 0.9 + (s.kind === 'crud' ? 0.35 : 0) + (s.kind === 'thin' ? 0.4 : 0)),
    catchRate: s.crust * 0.05, // crust catches per metre
    soft,
    landSoft: soft, // how much a landing is absorbed
    sprayMul: s.kind === 'ice' ? 0.12 : s.kind === 'thin' ? 0.05 : 0.2 + 0.8 * soft + s.wet * 0.2,
    cloudMul: s.kind === 'ice' || s.kind === 'thin' ? 0.05 : 0.2 + 0.8 * soft,
    chunky: s.crust > 0.5 || s.wet > 0.5,
    scrape: Math.max(0, 0.3 - s.depth) / 0.3,
  }
}

export function surfaceNoise(x, z, seed) {
  return hash2(Math.floor(x * 1.7), Math.floor(z * 1.7), seed + 9) - 0.5
}

// kept here to avoid a cycle with features.js
import { inParkZone } from './features.js'
