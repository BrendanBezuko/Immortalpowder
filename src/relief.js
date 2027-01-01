// The shape of a mountain between the points of the elevation map (pure, no three.js). The map has one height every dozen
// metres, so on its own a face comes out as smooth as a tent. This puts back what water, ice and wind carve into one, all
// of it lined up with the real slope at each spot:
//  - gullies and ribs running down the fall line, branching finer on the way, deeper the steeper and higher it is
//  - couloirs: on the steepest high faces the ribs stand up as rock fins, with snow between them
//  - cliff bands with flat benches between them, that pinch out so there is always a way round
//  - peaks and crests loaded with fat pillows of snow
import { hash2, fbm, jag, ridged, broadAt } from './terrain.js'
import { alpineAt, massifMask } from './alpine.js'
import { pillowTops } from './pillows.js'
import { parksOf } from './park.js'
import { stripsNear } from './roads.js'
import { lowAt } from './water.js'
import { hornAdd, hornLip, lip, LEE } from './horns.js'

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
  // how the ground bends, for finding its crests and summits: read off a smoother copy, or every pixel would be a peak
  const mid = blur(blur(dem.data, n, 2), n, 2), r2 = dem.res * dem.res
  const mx = new Float32Array(n * n), mz = new Float32Array(n * n), xx = new Float32Array(n * n), xz = new Float32Array(n * n), zz = new Float32Array(n * n)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i, a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), p = Math.max(0, j - 1), q = Math.min(n - 1, j + 1)
    gx[o] = (near[j * n + b] - near[j * n + a]) / ((b - a || 1) * dem.res)
    gz[o] = (near[q * n + i] - near[p * n + i]) / ((q - p || 1) * dem.res)
    up[o] = near[o] - wide[o]
    mx[o] = (mid[j * n + b] - mid[j * n + a]) / ((b - a || 1) * dem.res)
    mz[o] = (mid[q * n + i] - mid[p * n + i]) / ((q - p || 1) * dem.res)
    xx[o] = (mid[j * n + b] + mid[j * n + a] - 2 * mid[o]) / r2
    zz[o] = (mid[q * n + i] + mid[p * n + i] - 2 * mid[o]) / r2
    xz[o] = (mid[q * n + b] - mid[q * n + a] - mid[p * n + b] + mid[p * n + a]) / ((b - a || 1) * (q - p || 1) * r2)
  }
  lands.set(dem, (l = { gx, gz, up, mx, mz, xx, xz, zz }))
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

// ---------- crests and summits ----------
// An elevation map draws a ridge as smooth as a tent, and a generated mountain's are only swells. This finds where the
// ground really comes to a crest, from how it bends, so that an edge, a cornice and teeth of rock can be put on it.
// k: how sharply it bends over the crest (1/m). (ex, ez): straight across it, pointing downwind. d: metres from the crest
// line, more than 0 in its lee. wind: 1 when the wind blows square across it. peak: 0..1 a summit, r metres from its top.
const WIND = [Math.cos(0.9), Math.sin(0.9)] // as in snow.js
export function ridgeAt(x, z, c) {
  let gx, gz = 0, a, b = 0, e = 0
  if (c.dem) {
    const dem = c.dem, l = landOf(dem), n = dem.size, R = c.relief ?? 1
    const u = Math.min(n - 1.001, Math.max(0, x / dem.res + dem.px0)), v = Math.min(n - 1.001, Math.max(0, z / dem.res + dem.pz0))
    const i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = j * n + i
    const w0 = (1 - s) * (1 - t), w1 = s * (1 - t), w2 = (1 - s) * t, w3 = s * t
    const at = (f) => (f[o] * w0 + f[o + 1] * w1 + f[o + n] * w2 + f[o + n + 1] * w3) * R
    a = at(l.xx)
    e = at(l.zz)
    if (a + e > -0.003) return null // most of a mountain is not a crest
    gx = at(l.mx)
    gz = at(l.mz)
    b = at(l.xz)
  } else {
    // its ridges run down the fall line
    const E = 14, m = broadAt(x, z, c), p = broadAt(x + E, z, c), q = broadAt(x - E, z, c)
    a = (p + q - 2 * m) / (E * E)
    gx = (p - q) / (2 * E)
  }
  const half = (a + e) / 2, root = Math.sqrt(Math.max(0, half * half - (a * e - b * b))), l1 = half - root, l2 = half + root
  if (l1 > (c.dem ? -0.003 : -0.0016)) return null
  let ex = b, ez = l1 - a
  if (Math.abs(ex) + Math.abs(ez) < 1e-9) { ex = 1; ez = 0 }
  const il = 1 / Math.hypot(ex, ez), blows = (ex * WIND[0] + ez * WIND[1]) * il, s = blows < 0 ? -il : il
  ex *= s
  ez *= s
  const d = Math.max(-90, Math.min(90, (gx * ex + gz * ez) / l1))
  let peak = 0, r = 0
  if (l2 < -0.0012) {
    const det = a * e - b * b
    r = Math.hypot(e * gx - b * gz, a * gz - b * gx) / det
    peak = smooth(0.0012, 0.005, -l2) * smooth(70, 45, r)
  }
  return { k: -l1, ex, ez, d, wind: Math.abs(blows), peak, r }
}
// Existing crests and summits keep their sharp shape on a glacier too: the ice fills the slopes below them.
export function crestKeep(x, z, c) {
  const cr = crestAt(x, z, c, 1)
  return cr ? cr.on : 0
}
// What stands on a crest at (x, z). on: 0..1 how much of a crest it is. crag: 0..1 broken rock, on the stretches the wind
// keeps bare and on summits; the rest of it carries snow.
function crestAt(x, z, c, high) {
  if (high < 0.3) return null
  const rd = ridgeAt(x, z, c)
  if (!rd) return null
  const k = rd.k * (c.dem ? 1 : 2.2) // a generated mountain's ridges are broad swells; they count as crests all the same
  const on = smooth(0.004, 0.012, k) * smooth(60, 34, Math.abs(rd.d)) * smooth(0.3, 0.7, high)
  if (on <= 0) return null
  const rocky = smooth(0.5, 0.6, fbm(x * 0.011 + 40, z * 0.011, c.seed + 84, 2))
  return { rd, on, k, crag: Math.max(rocky, rd.peak * smooth(26, 9, rd.r)) }
}
// 0..1: bare, broken rock on a crest or a summit here. The wind has left it no snow, and blocks of it stand loose.
export function cragAt(x, z, c) {
  if (c.school || !((c.features ?? 0) > 0)) return 0
  const cr = crestAt(x, z, c, alpineAt(x, z, c))
  return cr ? cr.on * cr.crag * smooth(13, 4, Math.abs(cr.rd.d)) * wildAt(x, z, c) * (1 - massifMask(x, z, c)) : 0
}
// Metres a crest adds to the mountain: a sharper edge, a summit that comes to a point, and on top of those, close up,
// teeth of rock or a cornice built out over the lee side.
function crestAdd(x, z, c, high, coarse) {
  const cr = crestAt(x, z, c, high)
  if (!cr) return 0
  const { rd, on, crag } = cr, ad = Math.abs(rd.d)
  let h = on * Math.min(9, 520 * cr.k) * Math.pow(Math.max(0, 1 - ad / 24), 1.5)
  if (rd.peak > 0) h += on * rd.peak * (7 + 9 * rd.peak) * Math.pow(Math.max(0, 1 - rd.r / 48), 1.6)
  if (coarse) return h
  if (crag > 0) {
    // gendarmes: towers and blocks along the edge, sheer sided, no two the same height
    const tooth = smooth(0.47, 0.68, fbm(x * 0.095 + 7, z * 0.095, c.seed + 85, 2)), block = fbm(x * 0.05, z * 0.05 + 9, c.seed + 87, 2)
    // and they are split rock, not lumps: flat-topped blocks with sheer sides, splinters standing between them, and
    // here and there a stretch of smooth slab
    const split = smooth(0.38, 0.55, fbm(x * 0.02 + 21, z * 0.02, c.seed + 90, 2))
    const blocks = Math.max(0, jag(x, z, 6.5, c.seed + 88)), splinter = Math.max(0, jag(x, z, 2.7, c.seed + 89) - 0.62)
    h += on * crag * smooth(13, 3, ad) * (1.5 + (3 + 9 * block) * tooth * (1 - split + split * (0.35 + 1.1 * blocks)) + split * (1.4 + 5 * tooth) * splinter)
  }
  return h
}

// Every ridge line carries a cornice along one side of it, the lee side, whatever it is made of and wherever on the mountain it is.
// A little thinner where the crest is broken rock; where a ridge turns along the wind it changes over from one side to the other.
function corniceAdd(x, z, c) {
  const rd = ridgeAt(x, z, c)
  return rd && rd.d > -22 && rd.d < LEE ? lip(rd.d, corniceOf(rd, x, z, c)) : 0
}
// Is this on the edge of one? { d: metres out from the lip, above 0 on the face of it, (ex, ez): the way it faces, H: how high it is, on: 0..1 }
export function corniceAt(x, z, c) {
  if (c.school || !((c.features ?? 0) > 0)) return null
  let q = hornLip(x, z, c)
  if (!q) {
    const rd = ridgeAt(x, z, c)
    if (!rd || rd.d < -9 || rd.d > LEE + 3) return null
    q = { d: rd.d, ex: rd.ex, ez: rd.ez, H: corniceOf(rd, x, z, c) }
  }
  if (q.H < 0.8) return null
  const wild = wildAt(x, z, c) * (1 - massifMask(x, z, c))
  q.H *= wild
  q.on = smooth(0.8, 2.2, q.H) * smooth(LEE + 3, LEE + 1, q.d)
  return q.on > 0 ? q : null
}
function corniceOf(rd, x, z, c) {
  const k = rd.k * (c.dem ? 1 : 2.2), on = smooth(0.0034, 0.0075, k) * (1 - rd.peak * smooth(26, 10, rd.r)) * smooth(0, 0.14, rd.wind)
  if (on <= 0) return 0
  const rocky = smooth(0.5, 0.6, fbm(x * 0.011 + 40, z * 0.011, c.seed + 84, 2)) * smooth(0.3, 0.7, alpineAt(x, z, c))
  return on * (1 - 0.35 * rocky) * (4.2 + 5 * fbm(x * 0.016 + 60, z * 0.016, c.seed + 86, 2))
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
  if (w > 0) for (const p of [...parksOf(c), ...stripsNear(x, z, c, 110)]) {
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
export function carve(x, z, y, c, coarse = false, preserved = null) {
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
  if (coarse !== 2) h += crestAdd(x, z, c, high, coarse)
  const cornice = !coarse ? corniceAdd(x, z, c) : 0, horn = hornAdd(x, z, c, coarse)
  h += cornice + horn
  if (preserved) preserved.value = (cornice + horn) * wild * Math.min(1, k)
  if (!coarse) {
    // gnarled ground: roots, deadfall and rocks under the snow, worst in the thick forest
    const low = lowAt(x, z, y, l.g, c), rough = (0.3 + 0.7 * low.dense + 0.25 * steep) * (1 - 0.8 * low.meadow) * (0.4 + 1.2 * smooth(0.35, 0.65, fbm(x * 0.018, z * 0.018, c.seed + 81, 2)))
    h += rough * (2.3 * (fbm(x * 0.085, z * 0.085, c.seed + 82, 2) - 0.5) + 0.75 * (ridged(x * 0.075, z * 0.075, c.seed + 83, 2) - 0.4))
    const cap = capAt(x, z, c, l, high)
    if (cap > 0) h += cap * 1.15 * pillowTops(x * 0.8 + z * 0.6, x * -0.6 + z * 0.8, 12.5, 3, 5, c.seed + 80)
  }
  return h * wild * Math.min(1, k)
}
