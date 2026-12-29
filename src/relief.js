// The shape of a mountain between the points of the elevation map (pure, no three.js). The map has one height every dozen
// metres, so on its own a face comes out as smooth as a tent. This puts back what water, ice and wind carve into one, all
// of it lined up with the real slope at each spot:
//  - gullies and ribs running down the fall line, branching finer on the way, deeper the steeper and higher it is
//  - couloirs: on the steepest high faces the ribs stand up as rock fins, with snow between them
//  - cliff bands with flat benches between them, that pinch out so there is always a way round
//  - peaks and crests loaded with fat pillows of snow
import { hash2, fbm, ridged } from './terrain.js'
import { alpineAt, massifMask } from './alpine.js'
import { pillowTops } from './pillows.js'
import { parksOf } from './park.js'
import { lowAt } from './water.js'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// ---------- the lie of the land ----------
// Worked out once per elevation map: the smoothed slope, and how far each point stands above or below the ground around it.
const lands = new WeakMap()
function blur(src, n, r) {
  const mid = new Float32Array(n * n), out = new Float32Array(n * n), w = 2 * r + 1
  const pass = (from, to, step, line) => {
    for (let j = 0; j < n; j++) {
      const o = j * line, at = (i) => from[o + Math.min(n - 1, Math.max(0, i)) * step]
      let s = 0
      for (let i = -r; i <= r; i++) s += at(i)
      for (let i = 0; i < n; i++) {
        to[o + i * step] = s / w
        s += at(i + r + 1) - at(i - r)
      }
    }
  }
  pass(src, mid, 1, n)
  pass(mid, out, n, 1)
  return out
}
function landOf(dem) {
  let l = lands.get(dem)
  if (l) return l
  const n = dem.size, near = blur(blur(dem.data, n, 1), n, 1), wide = blur(blur(dem.data, n, 5), n, 5)
  const gx = new Float32Array(n * n), gz = new Float32Array(n * n), up = new Float32Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i, a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), p = Math.max(0, j - 1), q = Math.min(n - 1, j + 1)
    gx[o] = (near[j * n + b] - near[j * n + a]) / ((b - a || 1) * dem.res)
    gz[o] = (near[q * n + i] - near[p * n + i]) / ((q - p || 1) * dem.res)
    up[o] = near[o] - wide[o]
  }
  lands.set(dem, (l = { gx, gz, up }))
  return l
}
// The lie of the land at a point: g how steep, (fx, fz) straight down the hill, up metres above the ground around it.
export function lieAt(x, z, c) {
  if (!c.dem) {
    const a = (fbm(x * 0.004 + 11, z * 0.004, c.seed + 65, 2) - 0.5) * 1.5 // a generated mountain falls to -z, give or take
    return { g: c.slope, fx: Math.sin(a), fz: -Math.cos(a), up: 0 }
  }
  const d = c.dem, l = landOf(d), n = d.size, R = c.relief ?? 1
  const u = Math.min(n - 1.001, Math.max(0, x / d.res + d.px0)), v = Math.min(n - 1.001, Math.max(0, z / d.res + d.pz0))
  const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, o = j * n + i
  const w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b
  const at = (f) => (f[o] * w0 + f[o + 1] * w1 + f[o + n] * w2 + f[o + n + 1] * w3) * R
  const gx = at(l.gx), gz = at(l.gz), g = Math.hypot(gx, gz)
  return { g, fx: g > 1e-5 ? -gx / g : 0, fz: g > 1e-5 ? -gz / g : -1, up: at(l.up) }
}

// ---------- carving ----------
// Waves that run down the hill: 1 on the crest of a rib .. -1 in the bed of a gully, `apart` metres from rib to rib. Each
// patch of ground has its own set and they blend, so gullies start, join and die out as real ones do.
export function flutes(x, z, fx, fz, apart, seed) {
  const cell = apart * 1.5, u = x / cell, v = z / cell, iu = Math.floor(u), iv = Math.floor(v), k = Math.PI * 2 * 1.5
  let s = 0, n = 0
  for (let i = iu - 1; i <= iu + 1; i++) for (let j = iv - 1; j <= iv + 1; j++) {
    const dx = u - i - 0.25 - 0.5 * hash2(i, j, seed), dz = v - j - 0.25 - 0.5 * hash2(i, j, seed + 1), d = 1 - (dx * dx + dz * dz) / 1.5625
    if (d <= 0) continue
    s += Math.cos((dx * -fz + dz * fx) * k) * d * d
    n += d * d
  }
  return n > 0 ? s / n : 0
}
const RIBS = 58 // metres from rib to rib

// 1 out on the mountain .. 0 where it has to stay as it is: at the start, on a run, in a park.
export function wildAt(x, z, c) {
  let w = smooth(22, 75, Math.hypot(x, z))
  if (w > 0 && c.resort?.by) w *= 1 - c.resort.by(x, z)
  if (w > 0) for (const p of parksOf(c)) {
    const rx = x - p.x0, rz = z - p.z0, a = rx * p.dx + rz * p.dz, v = Math.abs(-rx * p.dz + rz * p.dx)
    if (a < -110 || a > p.L + 110 || v > p.hw + 100) continue
    w *= Math.max(smooth(p.hw + 26, p.hw + 90, v), smooth(-34, -100, a), smooth(p.L + 34, p.L + 100, a))
  }
  return w
}

// How far down in the bed of a gully below the trees a point is, 0..1: that is where the boulders end up.
export function gullyBed(x, z, c) {
  if (c.school || !((c.features ?? 0) > 0)) return 0
  const l = lieAt(x, z, c), steep = smooth(0.3, 0.55, l.g)
  if (!steep || fbm(x * 0.006 + 31, z * 0.006, c.seed + 74, 2) < 0.5) return 0 // some run clean
  return steep * smooth(-0.35, -0.75, flutes(x, z, l.fx, l.fz, RIBS, c.seed + 71)) * wildAt(x, z, c)
}

// How much pillowy snow sits on a peak here, 0..1.
export function capAt(x, z, c, l = null, high = null) {
  if (c.school || !((c.features ?? 0) > 0)) return 0
  high ??= alpineAt(x, z, c)
  if (high < 0.3) return 0
  const lie = l || lieAt(x, z, c)
  const top = c.dem ? smooth(5, 20, lie.up) : smooth(0.56, 0.66, fbm(x * 0.007 + 17, z * 0.007, c.seed + 77, 2))
  return top * smooth(0.3, 0.7, high) * smooth(1.5, 1.05, lie.g)
}

// Metres to add to the mountain. y: how high it is there without this. coarse: seen from far off, so only the big shapes.
export function carve(x, z, y, c, coarse = false) {
  if (c.school || !((c.features ?? 0) > 0)) return 0
  const wild = wildAt(x, z, c) * (1 - massifMask(x, z, c))
  if (wild <= 0) return 0
  const l = lieAt(x, z, c), k = 0.45 + 0.7 * c.features
  const steep = smooth(0.22, 0.8, l.g), high = alpineAt(x, z, c)
  let h = 0
  if (steep > 0) {
    // the lines wander a little, or they would look combed
    const n1 = fbm(x * 0.021, z * 0.021, c.seed + 72, 2) - 0.5, wx = x + n1 * 26, wz = z + n1 * 26
    const big = flutes(wx, wz, l.fx, l.fz, RIBS, c.seed + 71)
    const patch = 0.45 + 1.1 * smooth(0.3, 0.7, fbm(x * 0.0045, z * 0.0045, c.seed + 73, 2)) // open faces, and broken ones
    const cut = (e) => 1 - 2 * Math.pow((1 - e) / 2, 0.8) // a sharper crest than bed
    if (coarse !== 2) h += steep * patch * (2.2 + 2.6 * high) * cut(big) // narrower than the squares on the horizon, where they would only make a weave
    if (!coarse) h += steep * patch * (0.6 + 0.7 * high) * cut(flutes(wx, wz, l.fx, l.fz, RIBS * 0.36, c.seed + 75)) * (0.65 - 0.35 * big) // finer ones in the sides of the gullies
    // rock fins with couloirs between them
    const crag = high * smooth(0.6, 0.95, l.g) * smooth(0.46, 0.58, fbm(x * 0.005 + 50, z * 0.005, c.seed + 76, 2))
    if (crag > 0) h += crag * (13 + 8 * n1) * smooth(0.12, 0.72, big + n1 * 0.5) * (0.8 + 0.6 * (fbm(x * 0.09, z * 0.09, c.seed + 79, 2) - 0.5))
    // cliff bands: beds of rock that lie nearly level, each a step with a bench above and below it
    if (c.dem && c.cliffs > 0) {
      const band = Math.min(0.82, c.cliffs * 1.35) * smooth(0.42, 0.72, l.g) * smooth(1.5, 1.1, l.g) * smooth(0.53, 0.63, fbm(x * 0.0085 + 90, z * 0.0085, c.seed + 78, 2))
      if (band > 0) {
        const S = 17, t = (y + h + n1 * 9) / S, f = t - Math.floor(t)
        h += S * band * (smooth(0.36, 0.64, f) - f)
      }
    }
  }
  if (!coarse) {
    // gnarled ground: roots, deadfall and rocks under the snow, worst in the thick forest
    const low = lowAt(x, z, y, l.g, c), rough = (0.3 + 0.7 * low.dense + 0.25 * steep) * (1 - 0.8 * low.meadow) * (0.4 + 1.2 * smooth(0.35, 0.65, fbm(x * 0.018, z * 0.018, c.seed + 81, 2)))
    h += rough * (2.3 * (fbm(x * 0.085, z * 0.085, c.seed + 82, 2) - 0.5) + 0.75 * (ridged(x * 0.075, z * 0.075, c.seed + 83, 2) - 0.4))
    const cap = capAt(x, z, c, l, high)
    if (cap > 0) h += cap * 1.15 * pillowTops(x * 0.8 + z * 0.6, x * -0.6 + z * 0.8, 12.5, 3, 5, c.seed + 80)
  }
  return h * wild * Math.min(1, k)
}
