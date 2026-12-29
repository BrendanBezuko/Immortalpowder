// Terrain parks (pure, no three.js): where they lie, how the snow is shaped, and every rail, box and ball in them.
// A park is a groomed strip with its own frame: a = metres down it, v = metres across (positive to the rider's right).
// Generated mountains have one below the first face. On a real mountain each named park is laid on the best strip of
// real slope near the resort: the resort and the park's name are real, the exact line and the features are ours.
import { hash2, fbm, procBase } from './terrain.js'
import { demHeight, lonLatToTile } from './dem.js'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

export const PARK = { s0: 500, s1: 1800, ramp: 70 }
// ∫ of a window that fades in over `ramp`, holds, and fades out. Flattens the slope of a generated mountain at its park.
export function parkRelief(z, c) {
  if (!c.park || c.dem || c.school) return 0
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

// ---------- the features ----------
// Each one is built at (a, v) and returns how much of the lane it takes up. b collects shapes in the snow, rails, solid
// things and dressing for the models.
const SIZE = [ // take-off length, height, table length, half width
  { L: 6, H: 1.2, T: 4, W: 3.2 }, { L: 7.5, H: 1.9, T: 7, W: 4 }, { L: 9, H: 2.8, T: 11, W: 4.8 }, { L: 11, H: 3.8, T: 15, W: 5.6 },
]
// Kickers as park crews shape them: a lip that keeps getting steeper, a long flat deck to clear, a knuckle, and a landing
// steeper and wider than the hill. Small, medium, large, extra large: 20, 33, 46 and 62 feet from lip to knuckle.
export const KICK = [
  { L: 6, H: 1.5, T: 6, W: 2.8 }, { L: 8, H: 2.3, T: 10, W: 3.4 }, { L: 10, H: 3.3, T: 14, W: 4.2 }, { L: 12, H: 4.3, T: 19, W: 5 },
]
const across = (W, v) => smooth(W + 1.2, W - 0.8, Math.abs(v))
const lerpAt = (pts, t) => {
  for (let i = 1; i < pts.length; i++) if (t <= pts[i][0]) {
    const [t0, y0] = pts[i - 1], [t1, y1] = pts[i]
    return y0 + ((y1 - y0) * (t - t0)) / (t1 - t0)
  }
  return pts[pts.length - 1][1]
}

// Anything you slide: a snow ramp up to it, then a path. off: height above the snow at t 0..1; bend: sideways metres.
// Everything is stretched past its real length: at the speed you ride here a real 11 metre rail is over in a blink.
const LONG = 1.7
const slide = (label, { L: real = 11, long = LONG, off = [[0, 0.6], [1, 0.6]], bend = null, hw = 0.45, look = 'rail', worth = 0, gap = 0, ramp = 4.5 }, L = real * long) => ({
  id: label, len: ramp + gap + L,
  build(b, a, v) {
    const h0 = typeof off === 'function' ? off(0) : off[0][1], a0 = a + ramp + gap
    if (h0 > 0.15) b.shape(a, a + ramp, (u, w) => h0 * Math.pow(u / ramp, 1.3) * across(Math.max(1.4, hw + 0.6), w), v)
    b.rail({ label, look, hw, worth, L, at: (t) => [a0 + t * L, v + (bend ? bend(t) : 0), typeof off === 'function' ? off(t) : lerpAt(off, t)] })
  },
})
const jump = (id, len, W, f, more) => ({ id, len, build(b, a, v, s) { b.shape(a, a + (typeof len === 'function' ? len(s) : len), (u, w) => f(u, w, s), v); more?.(b, a, v, s) } })
const takeoff = (u, L, H) => (u <= L ? H * Math.pow(u / L, 1.7) : 0)

export const FEATURES = {
  // --- rails, boxes and things to slide ---
  rail: slide('', { off: [[0, 0.7], [1, 0.7]] }),
  box: slide('box', { L: 10, off: [[0, 0.5], [1, 0.5]], hw: 0.8, look: 'box' }),
  wide: slide('dance floor', { L: 9, off: [[0, 0.4], [1, 0.4]], hw: 1.5, look: 'box' }),
  tube: slide('tube', { L: 12, off: [[0, 0.7], [1, 0.7]], hw: 0.55, look: 'tube', worth: 10 }),
  down: slide('down rail', { L: 11, off: [[0, 1.5], [1, 0.5]], worth: 20 }),
  up: slide('up rail', { L: 9, off: [[0, 0.5], [1, 1.7]], worth: 30 }),
  kink: slide('kink', { L: 15, off: [[0, 1.4], [0.3, 0.9], [0.5, 1.6], [0.78, 0.8], [1, 1.1]], worth: 45 }),
  dfd: slide('down-flat-down', { L: 16, off: [[0, 1.9], [0.33, 1], [0.62, 1.7], [1, 0.5]], worth: 50 }),
  updown: slide('up-flat-down box', { L: 14, off: [[0, 0.5], [0.3, 1.5], [0.68, 1.5], [1, 0.5]], hw: 0.8, look: 'box', worth: 30 }),
  aframe: slide('A-frame', { L: 11, off: [[0, 0.4], [0.5, 1.9], [1, 0.4]], hw: 0.7, look: 'box', worth: 35 }),
  rainbow: slide('rainbow', { L: 12, off: (t) => 0.45 + 1.5 * Math.sin(Math.PI * t), hw: 0.6, look: 'rainbow', worth: 45 }),
  rainbowRail: slide('rainbow rail', { L: 11, off: (t) => 0.55 + 1.3 * Math.sin(Math.PI * t), look: 'tube', worth: 55 }),
  crail: slide('C rail', { L: 13, off: [[0, 0.7], [1, 0.7]], bend: (t) => 3.2 * Math.sin(Math.PI * t) ** 2, worth: 50 }),
  srail: slide('S rail', { L: 16, off: [[0, 0.7], [1, 0.7]], bend: (t) => 2.4 * Math.sin(2 * Math.PI * t) * Math.sin(Math.PI * t), worth: 60 }),
  coaster: slide('rollercoaster', { L: 18, off: (t) => 1.05 - 0.45 * Math.cos(6 * Math.PI * t), hw: 0.7, look: 'box', worth: 60 }),
  donkey: slide('donkey rail', { L: 12, off: [[0, 1.3], [0.65, 0.5], [1, 1.3]], worth: 45 }),
  gapRail: slide('gap to rail', { L: 11, off: [[0, 0.9], [1, 0.7]], gap: 3, worth: 40 }),
  poleJam: slide('pole jam', { L: 4.5, off: [[0, 0.04], [1, 2.5]], hw: 0.7, look: 'pole', worth: 40, ramp: 1, long: 1 }),
  log: slide('log', { L: 11, off: [[0, 0.6], [1, 0.6]], hw: 0.5, look: 'log', worth: 25 }),
  table: slide('picnic table', { L: 3, off: [[0, 0.8], [1, 0.8]], hw: 0.9, look: 'table', worth: 40 }),
  container: slide('container', { L: 12, long: 1.5, off: [[0, 2.2], [1, 2.2]], hw: 1.25, look: 'container', worth: 50, ramp: 9 }),
  double: {
    id: 'double rails', len: 23.5,
    build(b, a, v) {
      b.shape(a, a + 4.5, (u, w) => 0.7 * Math.pow(u / 4.5, 1.3) * across(2, w), v)
      for (const s of [-0.95, 0.95]) b.rail({ label: 'double rail', look: s > 0 ? 'tube' : 'rail', hw: 0.45, worth: 15, L: 19, at: (t) => [a + 4.5 + t * 19, v + s, 0.7] })
    },
  },
  // a ship of a jib: a decked box up the middle, a kinked rail down each side
  battleship: {
    id: 'battleship', len: 37,
    build(b, a, v) {
      b.shape(a, a + 7, (u, w) => 1 * Math.pow(u / 7, 1.3) * across(3.2, w), v)
      b.rail({ label: 'battleship', look: 'ship', hw: 1.05, worth: 70, L: 30, at: (t) => [a + 7 + t * 30, v, lerpAt([[0, 1], [0.25, 2], [0.6, 2], [0.8, 1.2], [1, 1.2]], t)] })
      for (const s of [-1, 1]) b.rail({ label: 'battleship rail', look: 'tube', hw: 0.45, worth: 80, L: 30, at: (t) => [a + 7 + t * 30, v + s * 1.95, lerpAt(s < 0 ? [[0, 1], [0.3, 1.8], [0.55, 1.1], [0.8, 1.7], [1, 0.8]] : [[0, 1], [0.45, 2.3], [1, 0.7]], t)] })
    },
  },
  // up onto a deck, then a flight of stairs with a handrail down each side and a ledge up the middle to miss
  stairs: {
    id: 'stairs', len: 37,
    build(b, a, v) {
      const H = 2, deck = 13, foot = 27
      b.shape(a, a + foot, (u, w) => H * (u < deck ? smooth(0, 7, u) : 1 - (u - deck) / (foot - deck)) * across(3.6, w), v)
      b.prop({ t: 'stairs', a: a + deck, v, L: foot - deck, H, W: 2.9 })
      for (const s of [-1, 1]) b.rail({ label: s < 0 ? 'handrail' : 'hubba', look: s < 0 ? 'rail' : 'hubba', hw: s < 0 ? 0.45 : 0.6, worth: 65, L: 21, at: (t) => [a + 9 + t * 21, v + s * 2.3, lerpAt([[0, H + 0.45], [0.19, H + 0.5], [0.86, 0.7], [1, 0.7]], t)] })
    },
  },
  // --- things to tap ---
  ball: tap('ball', 0.85, 1.7), barrel: tap('barrel', 0.45, 1.1), tyre: tap('tyre', 0.6, 1.2), mailbox: tap('mailbox', 0.3, 1.25),
  // --- jumps ---
  jump: jump('jump', (s) => SIZE[s].L + SIZE[s].T + SIZE[s].H * 6, 0, (u, w, s) => {
    const { L, H, T, W } = SIZE[s]
    return (u <= L ? takeoff(u, L, H) : u <= L + T ? H : H * (1 - smooth(L + T, L + T + H * 6, u))) * across(u > L ? W + 1 : W, w)
  }, (b, a, v, s) => b.prop({ t: 'lip', a: a + SIZE[s].L, v, W: SIZE[s].W })),
  kicker: jump('kicker', (s) => KICK[s].L + KICK[s].T + KICK[s].H * 5.5, 0, (u, w, s) => {
    const { L, H, T, W } = KICK[s], k = L + T
    if (u <= L) return H * Math.pow(u / L, 2.1) * across(W, w)
    return H * (u <= k ? 1 : 1 - smooth(k, k + H * 5.5, u)) * across(W + 3.2 * smooth(L, L + 5, u), w)
  }, (b, a, v, s) => b.prop({ t: 'kicker', a: a + KICK[s].L, v, s, ...KICK[s] })),
  gapJump: jump('gap jump', (s) => SIZE[s].L + SIZE[s].T + SIZE[s].H * 6, 0, (u, w, s) => {
    const { L, H, T, W } = SIZE[s], k = L + T
    return (u <= L ? takeoff(u, L, H) : H * 0.75 * smooth(k - 5, k - 1, u) * (1 - smooth(k, k + H * 5, u))) * across(W, w)
  }, (b, a, v, s) => b.prop({ t: 'lip', a: a + SIZE[s].L, v, W: SIZE[s].W })),
  stepUp: jump('step-up', 34, 0, (u, w) => (u <= 8 ? takeoff(u, 8, 2.4) : 3 * smooth(11, 14, u) * (1 - smooth(18, 34, u))) * across(4.2, w), (b, a, v) => b.prop({ t: 'lip', a: a + 8, v, W: 4.2 })),
  stepDown: jump('step-down', 46, 0, (u, w) => (u <= 7 ? takeoff(u, 7, 1.6) : -2.2 * smooth(7, 13, u) * (1 - smooth(20, 46, u))) * across(5, w), (b, a, v) => b.prop({ t: 'lip', a: a + 7, v, W: 5 })),
  hip: jump('hip', 32, 0, (u, w) => (u <= 9 ? takeoff(u, 9, 2.7) * across(3.4, w) : 2.7 * Math.max(0, 1 - Math.abs(w) / 7) * (1 - smooth(16, 32, u))), (b, a, v) => b.prop({ t: 'lip', a: a + 9, v, W: 3.4 })),
  spine: jump('spine', 26, 0, (u, w) => 2.4 * Math.pow(Math.max(0, 1 - Math.abs(w) / 4.5), 1.4) * smooth(0, 9, u) * smooth(26, 19, u)),
  volcano: jump('volcano', 20, 0, (u, w) => 2.3 * smooth(8.5, 2.5, Math.hypot(u - 10, w))),
  rollers: jump('rollers', 48, 0, (u, w) => 0.7 * (0.5 - 0.5 * Math.cos((2 * Math.PI * u) / 12)) * across(4.5, w)),
  berm: jump('berm', 30, 0, (u, w) => 2 * smooth(-1, 3.5, w) * smooth(9, 5, w) * smooth(0, 9, u) * smooth(30, 21, u)),
  // --- transitions: a wall you ride up, with a coping to stall on ---
  quarter: transition('quarter pipe', { H: 2.6, T: 4.2, L: 26, round: true }),
  wall: transition('wall ride', { H: 3, T: 2.7, L: 26, round: false }),
}
function tap(id, r, h) {
  return {
    id, len: 9,
    build(b, a, v) {
      b.shape(a, a + 4, (u, w) => h * 0.6 * Math.pow(u / 4, 1.4) * across(1.5, w), v)
      b.solid({ id, a: a + 5.2 + r, v, r, h })
    },
  }
}
// the face looks across the park toward its middle, so you carve out to it, up it, and back down
function transition(id, { H, T, L, round }) {
  return {
    id, len: L,
    build(b, a, v) {
      const face = (t) => (round ? (1 - Math.sqrt(1 - 0.92 * t * t)) / (1 - Math.sqrt(0.08)) : t * t * 0.45 + t * 0.55)
      const s = v < 0 ? -1 : 1 // which side of the park
      const f = (u, w) => {
        const q = w * s + T // from the foot of the face, outward
        if (q <= 0 || q >= T + 7) return 0
        return H * (q < T ? face(q / T) : q < T + 1.6 ? 1 : 1 - smooth(T + 1.6, T + 7, q)) * smooth(0, 1.5, u) * smooth(L, L - 1.5, u)
      }
      b.shape(a, a + L, f, v)
      if (round) b.rail({ label: 'coping', look: 'coping', hw: 0.4, worth: 40, L: L - 4, coping: s, at: (t) => [a + 2 + t * (L - 4), v + s * 0.1, H + 0.05] })
      else b.walls.push({ a0: a, a1: a + L, v0: Math.min(v, v - s * T), v1: Math.max(v, v - s * T) }), b.prop({ t: 'wall', a, v, s, L, T, H })
    },
  }
}
const pipeR = [2.4, 3.8, 5, 6.6]
export const pipeSize = (s, room) => ({ R: pipeR[s], fw: 2 + s * 0.7, L: Math.min(room, [110, 180, 260, 360][s]) })
const pipe = { id: 'halfpipe', build(b, a, v, s, room) {
  const { R, fw, L } = pipeSize(s, room)
  b.pipe = { a, v, R, fw, L }
  b.shape(a - 10, a + L + 10, (u, w) => {
    const q = Math.abs(w) - fw
    return -R * (q <= 0 ? 1 : q < R ? Math.sqrt(1 - (q / R) * (q / R)) : 0) * smooth(0, 12, u) * smooth(L + 20, L + 8, u)
  }, v)
} }

// ---------- laying one out ----------
// Real parks are ridden as lines: section after section straight down the hill, and in each one a few features side by side
// to choose from. What comes after what is taken from well known ones:
//   freeway   Breckenridge's Freeway: three rail sections, then four big jumps, with the pipe beside them
//   triple    Breckenridge's Park Lane: lines of three jumps, two sizes next to each other
//   kickers   Absolut Park's five in a row, with the jibs before and after
//   laax      long runs of rails with quarter pipes between them, and a line of four big kickers
//   stash     The Stash: logs, wall rides, hips and bumps, hardly any metal
//   olympic   a slopestyle course: three rail sections, then three jumps, each bigger than the one before
//   pipe      just that, with a few rails above it
//   first     somewhere to learn: wide boxes, rollers and small jumps
// The setups are ours in that manner, not surveys of the real ones, which are rebuilt all winter.
const R = 'rails', K = 'kick', F = 'flow', C = 'centre', N = 'natural'
export const STYLES = {
  freeway: [R, R, R, K, K, K, K, C, F, R, K, K, F, C],
  triple: [K, K, K, R, F, K, K, K, C, R],
  kickers: [R, K, K, K, K, K, C, R, F, R],
  laax: [R, C, F, R, R, K, K, K, K, F, R, C, F],
  stash: [N, N, F, N, C, N, F, N, N, F, N],
  olympic: [R, C, R, K, K, K, F, R, C, K, K],
  pipe: [R, R],
  first: [R, 'rollers', K, R, F, K, R, K, R, F],
  all: [R, C, F, K, K, K, N, R, F, C, F, K, K, R, C, F, R],
}
const KNOWN = [[/stash/i, 'stash'], [/freeway/i, 'freeway'], [/park lane/i, 'triple'], [/absolut|penken|stubai|main park/i, 'kickers'], [/laax|curnius|plauns/i, 'laax'], [/slopestyle|freestyle|3 kings|carinthia|buttermilk/i, 'olympic'], [/powder park/i, 'all'], [/pipe$/i, 'pipe'], [/beginner|small|kids|mini|grom|easy|junior|progression|play/i, 'first']]
export const styleOf = (def) => KNOWN.find(([re]) => re.test(def.name))?.[1] || (def.size === 1 ? 'first' : ['olympic', 'kickers', 'laax', 'triple', 'freeway'][Math.floor(hash2(def.name.length, def.name.charCodeAt(0), 77) * 5)])
const DECKS = {
  easy: ['box', 'wide', 'rail', 'rainbow', 'tube', 'updown', 'log', 'poleJam', 'aframe', 'double'],
  hard: ['rail', 'tube', 'down', 'crail', 'box', 'rainbow', 'kink', 'poleJam', 'gapRail', 'updown', 'srail', 'double', 'wide', 'dfd', 'rainbowRail', 'aframe', 'donkey', 'coaster', 'up', 'table', 'log'],
  centre: ['battleship', 'stairs', 'container'],
  tap: ['barrel', 'ball', 'tyre', 'mailbox'],
  flow: ['hip', 'spine', 'stepUp', 'volcano', 'gapJump', 'stepDown', 'rollers'],
  natural: ['log', 'table', 'poleJam', 'log', 'rainbow', 'log', 'wide'],
  mound: ['hip', 'spine', 'volcano', 'rollers'],
}
const PIPE_V = 27 // where the pipe lies in a wide park, with the jump lines beside it

// ---------- building one ----------
const STEP = 2, PAD = 40, BIN = 8, FADE = 24
// The surface a park would have there, and how far it gets from the hill it lies on.
function groomed(H, { x0, z0, dx, dz, L, hw }, real) {
  const nat = (a, v) => H(x0 + dx * a - dz * v, z0 + dz * a + dx * v)
  const raw = [], g = []
  for (let a = -PAD - 32; a <= L + PAD + 32; a += STEP) raw.push((nat(a, -hw * 0.6) + nat(a, 0) + nat(a, hw * 0.6)) / 3)
  const mean = (i) => { let t = 0; for (let k = -16; k <= 16; k += 2) t += raw[i + 16 + k]; return t / 17 }
  const n = Math.floor((L + 2 * PAD) / STEP) + 1
  // never flatter than the features need, and no steeper than a park should be unless the whole hill is; it heads for where
  // the hill will be a little further on, so that the two never drift far apart
  const lo = real ? 0.22 : 0.16, hi = !real ? 0.42 : clamp(((mean(0) - mean(n - 1)) / ((n - 1) * STEP)) * 1.15, 0.42, 0.62), look = real ? 40 : 8
  let y = mean(0), pitch = clamp((y - mean(6)) / (6 * STEP), lo, hi)
  for (let i = 0; i < n; i++) {
    g.push(y)
    const on = Math.min(n - 1, i + look)
    pitch += (clamp(on > i ? (y - mean(on)) / (on - i) / STEP : pitch, lo, hi) - pitch) * 0.12
    y -= pitch * STEP
  }
  if (!real) return { g, dev: 0 }
  // as much cut as fill
  let up = -1e9, down = 1e9
  for (let i = PAD / STEP; i < n - PAD / STEP; i++) { const d = g[i] - raw[i + 16]; up = Math.max(up, d); down = Math.min(down, d) }
  return { g: g.map((q) => q - (up + down) / 2), dev: (up - down) / 2 }
}
function makePark(def, c, dem) {
  const { size, L, hw } = def, s = size - 1
  const p = { ...def, rails: [], solids: [], walls: [], props: [], used: new Set(), shapes: [], g: [] }
  p.at = (a, v) => ({ x: p.x0 + p.dx * a - p.dz * v, z: p.z0 + p.dz * a + p.dx * v })
  p.local = (x, z) => ({ a: (x - p.x0) * p.dx + (z - p.z0) * p.dz, v: -(x - p.x0) * p.dz + (z - p.z0) * p.dx })
  // the groomed surface: the mountain's own fall line, smoothed, with the pitch held where jumps work
  if (def.even) p.ground = def.even
  else {
  const H = dem ? (x, z) => demHeight(dem, x, z) * (c.relief ?? 1) : (x, z) => procBase(x, z, c, 1)
  p.g = groomed(H, p, !!dem).g
  const n = p.g.length
  p.ground = (a) => {
    const t = clamp((a + PAD) / STEP, 0, n - 1.001), i = Math.floor(t)
    if (a > L + PAD - 2) return p.g[n - 1] - (a - L - PAD) * 0.25 // it runs out into the hill below
    if (a < -PAD) return p.g[0] - (a + PAD) * 0.25
    return p.g[i] + (p.g[i + 1] - p.g[i]) * (t - i)
  }
  }
  const b = {
    walls: p.walls,
    shape: (a0, a1, f, v) => p.shapes.push({ a0, a1, f, v }),
    solid: (o) => p.solids.push({ ...o, ...p.at(o.a, o.v), y: p.ground(o.a) }),
    prop: (o) => p.props.push(o),
    rail: ({ at, L: len, ...r }) => {
      const pts = [], m = Math.max(4, Math.ceil(len / 0.75))
      for (let i = 0; i <= m; i++) {
        const [a, v, off] = at(i / m), q = p.at(a, v)
        pts.push({ x: q.x, y: p.ground(a) + off, z: q.z, a, v, off, s: 0 })
        if (i) pts[i].s = pts[i - 1].s + Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z)
      }
      p.rails.push({ ...r, kind: ['box', 'rainbow', 'ship', 'container', 'table', 'hubba'].includes(r.look) ? 'box' : r.coping ? 'coping' : 'rail', pts, len: pts[m].s })
    },
  }
  const seed = [...def.name].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7)
  const put1 = (id, a, v, k = s) => { FEATURES[id].build(b, a, v, k); p.used.add(id) }
  const sizeOf = (id, k = s) => { const f = FEATURES[id]; return typeof f.len === 'function' ? f.len(k) : f.len }
  if (def.line) {
    p.mid = 0
    for (const [id, a, v, k] of def.line) put1(id, a, v, k)
  } else {
    const wide = hw > 35, end = L - 12, style = (p.style = styleOf(def))
    p.mid = 0
    // each deck is shuffled once for this park, a little, so it still runs from easy to hard, and dealt round
    const decks = {}
    const deal = (name, room = Infinity) => {
      const d = (decks[name] ||= { i: 0, ids: DECKS[name].map((id, i) => [id, i + hash2(i, name.length, seed) * 3]).sort((q, r) => q[1] - r[1]).map((q) => q[0]) })
      for (let t = 0; t < d.ids.length; t++) {
        const id = d.ids[(d.i + t) % d.ids.length]
        if (sizeOf(id) > room) continue
        d.ids.splice((d.i + t) % d.ids.length, 1)
        d.ids.splice(d.i % (d.ids.length + 1), 0, id)
        d.i = (d.i + 1) % d.ids.length
        return id
      }
      return null
    }
    let a = 16, jumps = 0, pipeTo = -1, sides = 0, flows = 0
    const plan = STYLES[style], jibs = s === 0 || style === 'first' ? 'easy' : 'hard'
    const free = (v, w = 6) => a > pipeTo || v + w < PIPE_V - 11
    // a row: the features begin level with each other. Returns whether there was room for it.
    const row = (list) => {
      const got = []
      for (const [v, name] of list) {
        if (!free(v)) continue
        const id = FEATURES[name] ? name : deal(name, end - a)
        if (id && a + sizeOf(id) <= end) got.push([id, v])
      }
      if (!got.length) return false
      got.forEach(([id, v]) => put1(id, a, v))
      a += Math.max(...got.map(([id]) => sizeOf(id))) + 15
      return true
    }
    const lanes = wide ? [-28, -14, 0, 14, 28] : [-17, -4, 9]
    const edge = (id) => { sides++; return [hw - 8, id] } // on the right, clear of the rails
    const build = {
      rails: () => row(lanes.map((v, i) => [v, wide && i === 4 ? 'tap' : jibs])),
      centre: () => (s === 0 ? build.rails() : row(wide ? [[-28, 'tap'], [-15, jibs], [0, 'centre'], [15, jibs], edge('wall')] : [[-16, jibs], [2, 'centre'], [17, 'tap']])),
      flow: () => row(wide ? [[-(hw - 8), 'quarter'], [-12, 'flow'], [12, 'flow'], [hw - 8, flows++ % 2 ? 'wall' : 'quarter']] : [[-10, 'flow'], [hw - 8, flows++ % 2 ? 'wall' : 'quarter']]),
      natural: () => row(wide ? [[-28, 'natural'], [-12, 'mound'], [4, 'natural'], [18, 'natural'], edge(sides % 3 === 2 ? 'wall' : 'berm')] : [[-16, 'natural'], [0, 'mound'], [hw - 8, sides++ % 2 ? 'wall' : 'berm']]),
      rollers: () => row([[lanes[0], jibs], [wide ? 0 : -1, 'rollers']]),
      // the lips stand level, the biggest line on the left and an easier one beside it; each jump of a line is bigger than the last
      kick: () => {
        const top = style === 'first' ? Math.min(1, s) : s
        let big = Math.min(top, Math.max(0, top - 2) + jumps)
        // big ones need the hill to be steep enough to reach the landing: on the flats it is rails instead
        const pitch = Math.min((p.ground(a - 14) - p.ground(a + 10)) / 24, (p.ground(a) - p.ground(a + 24)) / 24)
        if (pitch < 0.15) return false
        big = Math.min(big, pitch < 0.2 ? 0 : pitch < 0.25 ? 1 : pitch < 0.3 ? 2 : 3)
        while (big > 0 && a + sizeOf('kicker', big) > end) big--
        if (a + sizeOf('kicker', big) > end) return false
        if (def.pipe && wide && !p.halfpipe) { // the pipe runs down beside the jumps
          const room = pipeSize(s, Math.min(360, end - a - 24))
          if (room.L >= 60) {
            pipe.build(b, a + 12, PIPE_V, s, room.L)
            p.halfpipe = b.pipe
            p.used.add('pipe')
            pipeTo = a + 12 + room.L + 14
          }
        }
        const lines = wide ? [[a > pipeTo ? -22 : -26, big], [a > pipeTo ? 0 : -5, Math.max(0, big - 1)], [22, Math.max(0, big - 2)]] : [[-9, big], [11, Math.max(0, big - 1)]]
        const lip = a + KICK[big].L
        for (const [v, k] of lines) if (free(v, 8)) put1('kicker', lip - KICK[k].L, v, k)
        jumps++
        a += sizeOf('kicker', big) + 22 + big * 3 // and a straight run at the next one
        return true
      },
    }
    if (def.pipe && (!wide || style === 'pipe')) { // a narrow park has it at the bottom
      const z = pipeSize(s, L * (style === 'pipe' ? 0.7 : 0.36))
      pipe.build(b, L - z.L - 14, 0, s, z.L)
      p.halfpipe = b.pipe
      p.used.add('pipe')
      build.stop = L - z.L - 40
    }
    for (let i = 0, tries = 0; tries < 3 && !(build.stop && a > build.stop - 30); i++) {
      if (plan[i % plan.length] !== K) jumps = Math.max(0, jumps - (plan[(i + 1) % plan.length] === K ? 1 : 0))
      tries = build[plan[i % plan.length]]() || build.rails() ? 0 : tries + 1
    }
  }
  // what is near a given distance down the park, so that asking for a height stays cheap
  const bins = Math.ceil((L + 2 * PAD) / BIN), bin = (a) => clamp(Math.floor((a + PAD) / BIN), 0, bins - 1)
  p.binOf = bin
  p.near = Array.from({ length: bins }, () => ({ shapes: [], rails: [], solids: [], walls: [] }))
  const put = (k, o, a0, a1) => { for (let i = bin(a0); i <= bin(a1); i++) p.near[i][k].push(o) }
  p.shapes.forEach((o) => put('shapes', o, o.a0, o.a1))
  p.rails.forEach((o) => put('rails', o, o.pts[0].a - 1, o.pts[o.pts.length - 1].a + 1))
  p.solids.forEach((o) => put('solids', o, o.a - 3, o.a + 3))
  p.walls.forEach((o) => put('walls', o, o.a0, o.a1))
  return p
}

// ---------- finding room for them on a real mountain ----------
// Looks over the slopes around the resort for strips that fall steadily, at a pitch a park could have, without leaning.
function findStrips(defs, place, c) {
  const { dem } = c, out = []
  let ox = 0, oz = 0
  if (dem.gx != null && place.lat != null) {
    const t = lonLatToTile(place.lon, place.lat, dem.z)
    ox = (t.x * 256 - dem.gx) * dem.res
    oz = (t.y * 256 - dem.gy) * dem.res
  }
  const H = (x, z) => demHeight(dem, x, z) * (c.relief ?? 1)
  const edge = (dem.size * dem.res) / 2 - 900
  for (const def of defs) {
    // one that is on the map lies there; the others are looked for around the resort
    const [cx, cz, REACH, GRID] = def.at ? [def.at.x, def.at.z, 280, 35] : [ox, oz, 1500, 75]
    const hw = def.size > 2 ? 42 : 28
    let best = null
    for (const k of [1, 0.8, 0.62, 0.45]) {
      const L = Math.max(240, Math.round([480, 700, 950, 1200][def.size - 1] * k))
      for (let gx = -REACH; gx <= REACH; gx += GRID) for (let gz = -REACH; gz <= REACH; gz += GRID) {
        const x = cx + gx, z = cz + gz, away = Math.hypot(gx, gz)
        if (away > REACH || Math.abs(x) > edge || Math.abs(z) > edge) continue
        const e = Math.min(110, L * 0.3)
        const sx = (H(x + e, z) - H(x - e, z)) / (2 * e), sz = (H(x, z + e) - H(x, z - e)) / (2 * e), sl = Math.hypot(sx, sz)
        if (sl < 0.1 || sl > 0.6) continue
        const dx = -sx / sl, dz = -sz / sl, x0 = x - (dx * L) / 2, z0 = z - (dz * L) / 2
        if (out.some((o) => clash(o, x0, z0, dx, dz, L, hw))) continue
        let cost = away / (def.at ? 110 : 260) + (1 - k) * 26, prev = 0, top = 0, bad = false
        const ys = []
        for (let i = 0; i <= 8; i++) {
          const a = (i / 8) * L, px = x0 + dx * a, pz = z0 + dz * a
          const m = H(px, pz), l = H(px + dz * hw, pz - dx * hw), r = H(px - dz * hw, pz + dx * hw)
          cost += (Math.abs(l - m) + Math.abs(r - m)) / 9
          if (i === 0) top = m
          else if (m - prev > 0.04 * L / 8) bad = true
          ys.push(m)
          prev = m
        }
        if (bad) continue
        const avg = (top - prev) / L
        ys.forEach((y, i) => (cost += Math.abs(y - (top - (avg * L * i) / 8)) / 8))
        cost += 90 * Math.max(0, 0.17 - avg) + 50 * Math.max(0, avg - 0.38)
        if (best && cost >= best.cost) continue
        // longer than the hill allows would mean digging it into a pit, or piling it up
        const { dev } = groomed(H, { x0, z0, dx, dz, L, hw }, true)
        if (dev > 25 && k > 0.5) continue
        cost += dev / 6 + Math.max(0, dev - 15)
        if (!best || cost < best.cost) best = { ...def, cost, x0, z0, dx, dz, L, hw }
      }
      if (best && (best.cost < 16 || k < 0.7)) break
    }
    if (best) out.push(best)
  }
  return out
}
function clash(o, x0, z0, dx, dz, L, hw) {
  for (let i = 0; i <= 10; i++) {
    const px = x0 + (dx * L * i) / 10 - o.x0, pz = z0 + (dz * L * i) / 10 - o.z0
    const a = px * o.dx + pz * o.dz, v = -px * o.dz + pz * o.dx
    if (a > -100 && a < o.L + 100 && Math.abs(v) < o.hw + hw + 2 * FADE) return true
  }
  return false
}

// ---------- the training slope ----------
// One even pitch for ever, with the same stretch of jumps down the middle and rails and boxes at the sides every
// `every` metres. Each stretch is a park of its own, built when something first asks about it.
export const SCHOOL = { every: 280, slope: 0.32, hw: 22 }
const SCHOOL_LINE = [['jump', 60, 0, 1], ['jump', 160, 0, 2], ['box', 36, -11, 0], ['rail', 125, -11, 0], ['rainbow', 215, -11, 0], ['wide', 85, 11, 0], ['tube', 165, 11, 0], ['down', 240, 11, 0]]
let stretches = new Map()
export function schoolPark(k) {
  let p = stretches.get(k)
  if (!p) {
    if (stretches.size > 150) stretches = new Map()
    const { every, slope, hw } = SCHOOL
    stretches.set(k, (p = makePark({ name: 'Snowboard school', size: 2, x0: 0, z0: -k * every, dx: 0, dz: -1, L: every, hw, endless: true, line: SCHOOL_LINE, even: (a) => -(k * every + a) * slope }, null, null)))
  }
  return p
}
export function schoolBase(x, z, seed) {
  const out = smooth(26, 95, Math.abs(x)) // banks either side, so you drift back to the middle
  return z * SCHOOL.slope + out * (13 + 9 * (fbm(x * 0.012, z * 0.012, seed, 3) - 0.5))
}

const NONE = []
const defsOf = (c) => (c.resort ? c.resort.parks : c.place?.parks)
let kept = {}
export function parksOf(c) {
  if (c.school) return NONE // they go on for ever: see schoolPark
  if (!c.park || (c.dem && !defsOf(c)?.length)) return NONE
  const k = kept
  if (k.parks && k.dem === c.dem && k.place === c.place && k.resort === c.resort && k.relief === c.relief && (c.dem || (k.seed === c.seed && k.slope === c.slope && k.bumpiness === c.bumpiness && k.cliffs === c.cliffs))) return k.parks
  const defs = c.dem
    ? findStrips(defsOf(c), c.place, c)
    : [{ name: 'Powder Park', size: 4, pipe: true, x0: 0, z0: -PARK.s0, dx: 0, dz: -1, L: PARK.s1 - PARK.s0, hw: 42 }]
  const parks = defs.map((d) => makePark(d, c, c.dem))
  kept = { parks, dem: c.dem, place: c.place, resort: c.resort, relief: c.relief, seed: c.seed, slope: c.slope, bumpiness: c.bumpiness, cliffs: c.cliffs }
  return parks
}

// ---------- asking about a point ----------
// Runs f(park, a, v) for the park whose strip (grown by `room` metres) holds the point.
function parkAt(x, z, c, room = FADE) {
  if (c.school) {
    if (Math.abs(x) >= SCHOOL.hw + room) return null
    const k = Math.floor(-z / SCHOOL.every)
    return { p: schoolPark(k), a: -z - k * SCHOOL.every, v: x }
  }
  for (const p of parksOf(c)) {
    const rx = x - p.x0, rz = z - p.z0
    const a = rx * p.dx + rz * p.dz
    if (a < -room - 8 || a > p.L + room + 8) continue
    const v = -rx * p.dz + rz * p.dx
    if (Math.abs(v) < p.hw + room) return { p, a, v }
  }
  return null
}
export const nearPark = (x, z, c, room = 0) => !!parkAt(x, z, c, FADE + room)
const weight = ({ p, a, v }) => p.endless ? smooth(p.hw + FADE, p.hw + 3, Math.abs(v)) : smooth(p.hw + FADE, p.hw + 3, Math.abs(v)) * smooth(-30, -4, a) * smooth(p.L + 30, p.L + 4, a)
export function inPark(x, z, c) {
  const q = parkAt(x, z, c)
  return q !== null && weight(q) > 0.6
}
// The height at a point, given what the mountain is there on its own. Where a park is cut into a real hill or built up from
// it, the bank beside it is as wide as it is high, and more, so that it looks like the hill and can be ridden.
const BANK = 1.7, WIDEST = 130
export function parkHeight(h, x, z, c) {
  if (!c.dem) {
    const q = parkAt(x, z, c), w = q ? weight(q) : 0
    return w > 0 ? h + (surface(q) - h) * w : h
  }
  const near = []
  for (const p of parksOf(c)) {
    const rx = x - p.x0, rz = z - p.z0, a = rx * p.dx + rz * p.dz, v = -rx * p.dz + rz * p.dx
    if (a > -WIDEST - 30 && a < p.L + WIDEST + 30 && Math.abs(v) < p.hw + WIDEST + FADE) near.push({ p, a, v })
  }
  let out = h
  for (const q of near) {
    const { p, a, v } = q, y = surface(q), b = Math.min(WIDEST, BANK * Math.abs(y - h))
    let w = smooth(p.hw + FADE + b, p.hw + 3, Math.abs(v)) * smooth(-30 - b, -4, a) * smooth(p.L + 30 + b, p.L + 4, a)
    for (const o of near) if (o !== q) w *= 1 - weight(o) // a bank stops at the next park
    out += (y - h) * w
  }
  return out
}
function surface({ p, a, v }) {
  let y = p.ground(a)
  for (const s of p.near[p.binOf(a)].shapes) if (a >= s.a0 && a <= s.a1) y += s.f(a - s.a0, v - s.v)
  return y
}

// The rail whose top the point is over: { rail, s (metres along it), lat, y, tx, tz, slope }.
export function railAt(x, z, c) {
  const q = parkAt(x, z, c, 0)
  if (!q) return null
  let best = null, score = 1
  for (const r of q.p.near[q.p.binOf(q.a)].rails) {
    const { pts } = r
    for (let i = 1; i < pts.length; i++) {
      const A = pts[i - 1], B = pts[i], len = B.s - A.s
      if (q.a < A.a - 0.3 || q.a > B.a + 0.3) continue
      const tx = (B.x - A.x) / len, tz = (B.z - A.z) / len, u = (x - A.x) * tx + (z - A.z) * tz
      if (u < (i === 1 ? -0.2 : 0) || u > len + (i === pts.length - 1 ? 0.2 : 0)) continue
      const lat = (z - A.z) * tx - (x - A.x) * tz, k = Math.abs(lat) / (r.hw + 0.25)
      if (k > score) continue
      score = k
      best = { rail: r, s: A.s + clamp(u, 0, len), lat, y: A.y + (B.y - A.y) * clamp(u / len, 0, 1), tx, tz, slope: (B.y - A.y) / len }
    }
  }
  return best
}
export function railPoint(r, s) {
  const { pts } = r
  let i = 1
  while (i < pts.length - 1 && pts[i].s < s) i++
  const A = pts[i - 1], B = pts[i], len = B.s - A.s, t = clamp((s - A.s) / len, 0, 1)
  return { x: A.x + (B.x - A.x) * t, y: A.y + (B.y - A.y) * t, z: A.z + (B.z - A.z) * t, tx: (B.x - A.x) / len, tz: (B.z - A.z) / len, slope: (B.y - A.y) / len }
}
// The ball, barrel, tyre or mailbox within reach of the point, if any.
export function solidHit(x, z, reach, c) {
  const q = parkAt(x, z, c, 0)
  if (!q) return null
  for (const o of q.p.near[q.p.binOf(q.a)].solids) if (Math.hypot(x - o.x, z - o.z) < o.r + reach) return o
  return null
}
// Out on the face of a wall ride?
export function onWall(x, z, c) {
  const q = parkAt(x, z, c, 0)
  return !!q && q.p.near[q.p.binOf(q.a)].walls.some((w) => q.a > w.a0 && q.a < w.a1 && q.v > w.v0 + 0.5 && q.v < w.v1 + 0.3)
}
// Where to drop in to ride a park from its top.
export const parkTop = (p) => p.at(-10, p.mid)
export const parkOutline = (p) => [p.at(0, -p.hw), p.at(0, p.hw), p.at(p.L, p.hw), p.at(p.L, -p.hw)]
