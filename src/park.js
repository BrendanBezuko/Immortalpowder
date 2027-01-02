// Terrain parks (pure, no three.js): where they lie, how the snow is shaped, and every rail, box and ball in them.
// A park is a groomed strip with its own frame: a = metres down it, v = metres across (positive to the rider's right).
// Generated mountains have one below the first face. On a real mountain each named park is laid on the best strip of
// real slope near the resort: the resort and the park's name are real, the exact line and the features are ours.
import { hash2, fbm, procBase, heightAt } from './terrain.js'
import { demHeight, lonLatToTile } from './dem.js'
import { bandFeatureAt, poleRail } from './elevation.js'
import { stripsNear } from './roads.js'
import { ROAD_GAP, ROAD_HALF, roadTop } from './roadgap.js'

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

export const PARK = { s0: 500, s1: 3400, ramp: 70 }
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
// Jumps as park crews build them: a transition of one even radius with the last bit cut straight, the lip standing a
// little over a flat deck, a rounded knuckle, then a landing far longer and wider than you need, steeper than the hill and dug in
// a little below it, and a run-out that brings you back up to it. Small, medium, large, extra large: 30, 46, 64 and 79 feet
// from lip to knuckle. The landing is as long as the furthest you can fly.
// L take-off, H lip, T from the lip to the knuckle, W half width, over: lip above the deck, LW half width of the landing, F its length,
// O of the run-out, D how deep it is dug. And for the jumps that are not tables: lead, lift: how long and high a bank of snow the
// take-off stands on; drop: how far below the deck the knuckle is (below 0: a step-up); gap: how deep the hole between them
export const KICK = [
  { L: 8, H: 2.4, T: 9, W: 3.4, over: 0.25, LW: 8, F: 54, O: 20, D: 2.2 }, { L: 10.5, H: 4, T: 14, W: 4.4, over: 0.45, LW: 10, F: 70, O: 26, D: 3 }, { L: 13, H: 5.4, T: 19.5, W: 5.2, over: 0.7, LW: 12, F: 84, O: 32, D: 4 }, { L: 16, H: 7, T: 24, W: 6, over: 0.9, LW: 13, F: 100, O: 38, D: 5 },
]
export const STEP_DOWN = { lead: 42, lift: 5, L: 9.5, H: 3.2, T: 17, W: 5.5, over: 0.4, drop: 7, LW: 13, F: 90, O: 40, D: 5 }
export const STEP_UP = { L: 12, H: 4.8, T: 15, W: 5.5, over: 0.4, drop: -2.2, gap: 4, LW: 13, F: 84, O: 30, D: 3.5 }
export const GAP_JUMP = { L: 11, H: 4.4, T: 18, W: 5, over: 0.3, drop: 1, gap: 3, LW: 12, F: 78, O: 28, D: 3.5 }
// the snow there lies as it fell: rolling a little, but not where you take off or come down on the road
const rolls = (u, w) => 0.16 * (Math.sin(u * 0.43 + 1.3 * Math.sin(w * 0.21)) + Math.sin(w * 0.37 + u * 0.17 + 2))
const edgeOf = (w, { C }) => smooth(C + 6, C, Math.abs(w)) // 1 where the cliff is as high as it gets, 0 beside it
function roadGapHeight(at, w, g, pitch, lift, road) { // road(at): how far the road is above the even ground there
  const { lead, L, H, T, W, C, LW, F, O, D, mid } = g, u = at - lead, v = Math.abs(w), out = u - L
  const bank = lift * smooth(0, lead, at) * edgeOf(w, g), up = mid - ROAD_HALF
  if (out <= 0) return bank + takeoff(u, L, H) * across(W, w) + rolls(at, w) * smooth(0, 8, at) * Math.max(smooth(-4, -12, u), smooth(W + 1.5, W + 5, v)) * smooth(C + 7, C + 3, v)
  const near = Math.abs(out - mid) <= ROAD_HALF, level = road(at) + roadTop(out - mid)
  if (out < up) { // the cliff: sheer all the way along, and a steep bank past either end of it
    const sheer = smooth(C + 5, C + 1, v), t = smooth(0, up, out)
    return (bank + (level - bank) * t) * (1 - sheer) + level * sheer
  }
  if (near) return level
  const k = T, dig = Math.min(D, pitch * 0.4 * O), from = road(lead + L + mid + ROAD_HALF) + roadTop(ROAD_HALF) // the landing starts at the edge of the road
  const t = out - mid - ROAD_HALF, side = smooth(LW + 7, LW - 1, v), beyond = from * (1 - smooth(0, 14, t))
  const land = out < k + F ? from - (from + dig) * eased(t / (k + F - mid - ROAD_HALF)) : -dig * (1 - smooth(k + F, k + F + O, out))
  return beyond + (land - beyond) * side + rolls(at, w) * smooth(2, 14, t) * side * smooth(k + F + O, k + F, out)
}
const longOf = (k) => (k.lead || 0) + k.L + k.T + k.F + k.O
// even pitch with both ends rounded off, 0 to 1
const eased = (t, r = 0.16) => { t = clamp(t, 0, 1); return t < r ? (t * t) / (2 * r * (1 - r)) : t > 1 - r ? 1 - ((1 - t) * (1 - t)) / (2 * r * (1 - r)) : (t - r / 2) / (1 - r) }
export function kickHeight(at, w, { lead = 0, lift = 0, L, H, T, W, over, drop = 0, gap = 0, LW, F, O, D }, pitch) {
  const u = at - lead, v = Math.abs(w), bank = lift ? lift * smooth(0, lead, at) * smooth(W + 10, W + 3, v) : 0
  if (u <= L) return bank + takeoff(u, L, H) * across(W, w)
  const deck = lift + H - over, low = deck - drop, k = L + T, dig = Math.min(D, pitch * 0.4 * O)
  if (u >= k) return smooth(LW + 5, LW - 1, v) * (u < k + F ? low - (low + dig) * eased((u - k) / F) : -dig * (1 - smooth(k + F, k + F + O, u)))
  // from the lip to the knuckle: a flat deck, one that falls off sheer under the lip, or a hole with a bank on its far side
  const wide = W + 1.4 * smooth(L, L + 4, u) + (LW - W - 1.4) * smooth(k - 9, k, u)
  const out = smooth(wide + 1.2 + 3.8 * smooth(k - 9, k, u), wide - 0.8, v)
  const fall = drop > 0 ? 1 - smooth(L, L + 2.5, u) : 0, rise = gap ? smooth(k - 9, k - 1, u) : 1
  return Math.max(out * (low * rise + (deck - low) * fall), bank * fall)
}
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
const LONG = 2
const slide = (label, { L: real = 11, long = LONG, off = [[0, 0.6], [1, 0.6]], bend = null, hw = 0.45, look = 'rail', worth = 0, gap = 0, ramp = 4.5 }, L = real * long) => ({
  id: label, len: ramp + gap + L,
  build(b, a, v) {
    const h0 = typeof off === 'function' ? off(0) : off[0][1], a0 = a + ramp + gap
    if (h0 > 0.15) b.shape(a, a + ramp, (u, w) => h0 * Math.pow(u / ramp, 1.3) * across(Math.max(1.4, hw + 0.6), w), v)
    b.rail({ label, look, hw, worth, L, at: (t) => [a0 + t * L, v + (bend ? bend(t) : 0), typeof off === 'function' ? off(t) : lerpAt(off, t)] })
  },
})
const mound = (id, len, f) => ({ id, len, build(b, a, v) { b.shape(a, a + len, f, v) } })
const CUT = 1.6 // metres of straight lip
const takeoff = (u, L, H) => { const c = L - CUT, k = H / (c * c + 2 * CUT * c); return u <= 0 || u > L ? 0 : u < c ? k * u * u : k * c * (2 * u - c) }

// Where a jump means you to come down, for the riding help in physics.js. from, to: metres past the lip, half: how far to a side
const landing = (b, a, v, W, from, to, half) => b.land({ a, v, W, aim: (u, w) => [clamp(u, from + (to - from) * 0.1, from + (to - from) * 0.66), clamp(w, -half, half)] })

// Hips: you leave the lip straight ahead, or a little across, and the landing falls away to the side instead of in front.
// way 1: it falls off to the right, -1: to the left, 0: to both sides of a ridge. The edge you come down over runs slantwise
// across the line of the jump, so riding straight at one works too. gap: metres of nothing between the lip and the deck.
export const HIP = [{ L: 7, H: 1.9, W: 2.6, B: 7, len: 40 }, { L: 9, H: 2.7, W: 3, B: 8, len: 50 }, { L: 10, H: 3.4, W: 3.4, B: 8.5, len: 58 }, { L: 12, H: 4.2, W: 3.8, B: 9, len: 68 }]
const hipEdge = (u, W, way) => (way ? W - u * 0.3 : Math.max(0.5, W - u * 0.16)) // metres out to where the bank begins
export function hipHeight(u, w, { L, H, W, B, len }, way, gap = 0) {
  if (u <= L) return takeoff(u, L, H) * across(W, w)
  const r = u - L, out = way ? w * way : Math.abs(w)
  const bank = 1 - eased((out - hipEdge(r, W, way)) / B), back = way ? smooth(-W - 6, -W - 1, out) : 1
  return (H - 0.3) * bank * back * (gap ? smooth(gap - 3, gap, r) : 1) * smooth(len - L, (len - L) * 0.5, r)
}
const hip = (id, way, o = {}) => ({
  id, hip: true, len: (s) => HIP[s].len * (o.twice ? 2 : 1),
  build(b, a, v, s) {
    const k = HIP[s]
    const one = (at, side) => {
      b.shape(at, at + k.len, (u, w) => hipHeight(u, w, k, side, o.gap), v, { cut: k.L })
      b.prop({ t: 'lip', a: at + k.L, v, W: k.W })
      b.land({ a: at + k.L, v, W: k.W, aim: (u, w) => {
        const r = clamp(u, 9, (k.len - k.L) * 0.62), e = hipEdge(r, k.W, side)
        if (side) return [r, side * clamp(w * side, e + k.B * 0.3, e + k.B * 0.7)]
        return [r, Math.abs(w) < 0.7 ? w : Math.sign(w) * clamp(Math.abs(w), e + k.B * 0.3, e + k.B * 0.7)] // dead straight goes along the ridge
      } })
    }
    one(a, way)
    if (o.twice) one(a + k.len, -way)
  },
})

// A jump of any kind: k(s) is its measurements, as in KICK. size: how its flag is coloured
const kick = (id, k) => ({
  id, len: (s) => longOf(k(s)),
  build(b, a, v, s) {
    const q = k(s), lip = a + (q.lead || 0) + q.L, pitch = b.pitch(lip + q.T, lip + q.T + q.F)
    b.shape(a, a + longOf(q), (u, w) => kickHeight(u, w, q, pitch), v, { cut: lip - a, fine: lip - a + 2 })
    b.prop({ t: 'kicker', a: lip, v, s, ...q })
    landing(b, lip, v, q.W, q.T, q.T + q.F, q.LW - 2.5)
  },
})

// A flight or two of stairs. flights: [steps, how far it comes down, how long it is]. Where it ends the snow is dug into a landing.
// mid: one handrail down the middle, flat across the landing between the flights; otherwise one at each side.
function stairSet(id, flights, { W, mid = false }) {
  const up = 16, deck = 30, flat = 7, H = flights.reduce((t, f) => t + f[1], 0) - 0.4, line = [[0, H], [deck, H]]
  for (const [i, [, h, l]] of flights.entries()) {
    const [u, y] = line[line.length - 1]
    line.push([u + l, y - h])
    if (i < flights.length - 1) line.push([u + l + flat, y - h])
  }
  const [foot, last] = line[line.length - 1], F = 62, O = 26
  return {
    id, len: foot + F + O,
    build(b, a, v) {
      b.shape(a, a + foot + F + O, (u, w) => {
        if (u >= foot) return (last - (last + 1.9) * eased((u - foot) / 30)) * (1 - smooth(foot + F, foot + F + O, u)) * smooth(W + 9, W + 3, Math.abs(w))
        return (u < deck ? H * smooth(0, up, u) : lerpAt(line, u)) * across(W, w)
      }, v)
      b.prop({ t: 'building', a0: a + up - 4, a1: a + deck, v, W, h: H, look: 'concrete' })
      line.forEach(([u, y], i) => { const f = line[i + 1]; if (i && f && f[1] < y) b.prop({ t: 'stairs', a: a + u, v, L: f[0] - u, H: y, H1: f[1], n: flights[(i - 1) >> 1][0], W: W - 0.5 }) })
      // the handrail keeps its height over the nose of each step, and runs on flat past the top and the bottom
      const from = deck - 5, to = foot + 5, path = [[from, H], ...line.slice(1), [to, last]].map(([u, y]) => [(u - from) / (to - from), y + 0.55])
      const at = (x) => (t) => [a + from + t * (to - from), v + x, lerpAt(path, t)]
      if (mid) {
        b.shape(a + from - 5, a + from, (u, w) => 0.55 * Math.pow(u / 5, 1.3) * across(1.2, w), v)
        b.rail({ label: 'kinked handrail', look: 'rail', hw: 0.45, worth: 95, L: to - from, at: at(0) })
      } else for (const s of [-1, 1]) b.rail({ label: s < 0 ? 'handrail' : 'hubba', look: s < 0 ? 'rail' : 'hubba', hw: s < 0 ? 0.45 : 0.6, worth: 65, L: to - from, at: at(s * (W - 1.5)) })
      b.land({ a: a + deck, v, W, aim: (u, w) => [clamp(u, foot - deck + 5, foot - deck + 42), clamp(w, -W - 1, W + 1)] })
    },
  }
}
// Below a wall: bare ground for k metres, then a landing bank LW to each side, F long, and O metres back up out of it.
const landed = (u, w, { k, LW, F, O, dig }) => smooth(LW + 5, LW - 1, Math.abs(w)) * -dig * smooth(0, k + F * 0.4, u) * (1 - smooth(k + F, k + F + O, u))

export const FEATURES = {
  // --- rails, boxes and things to slide ---
  rail: slide('', { off: [[0, 0.7], [1, 0.7]] }),
  box: slide('box', { L: 10, off: [[0, 0.5], [1, 0.5]], hw: 0.8, look: 'box' }),
  wide: slide('dance floor', { L: 9, off: [[0, 0.4], [1, 0.4]], hw: 1.5, look: 'box' }),
  tube: slide('tube', { L: 12, off: [[0, 0.7], [1, 0.7]], hw: 0.55, look: 'tube', worth: 10 }),
  down: slide('down rail', { L: 11, off: [[0, 1.5], [1, 0.5]], worth: 20 }),
  up: slide('up rail', { L: 9, off: [[0, 0.5], [1, 1.7]], worth: 30 }),
  kink: slide('kink', { L: 15, off: [[0, 1.6], [0.38, 0.7], [0.55, 2.3], [1, 0.6]], worth: 45 }),
  dfd: slide('down-flat-down', { L: 16, off: [[0, 1.9], [0.33, 0.9], [0.52, 2.7], [1, 0.5]], worth: 50 }),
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
  // --- street: what is ridden in towns, its real shape made longer like everything here ---
  // a sixteen stair: on to the plaza, down the stairs, or a handrail on one side and a hubba ledge on the other, or over the lot
  stairs: stairSet('stairs', [[16, 5, 11]], { W: 4.4 }),
  // two flights with a landing between, and a handrail with real kinks down the middle of them
  doubleSet: stairSet('double set', [[12, 3.6, 8.5], [12, 3.6, 8.5]], { W: 4.4, mid: true }),
  // a long handrail on its own that goes down, flat, down, flat, down
  tripleKink: slide('triple kink', { L: 18, off: [[0, 3.2], [0.22, 1.4], [0.36, 3], [0.58, 1.2], [0.72, 2.8], [1, 0.6]], worth: 90, ramp: 12 }),
  ledge: slide('ledge', { L: 14, off: [[0, 0.75], [1, 0.75]], hw: 0.7, look: 'hubba', worth: 35 }),
  // off a loading dock: a bank of snow up to it, a sheer wall, the yard below
  dockGap: {
    id: 'loading dock', len: 142,
    build(b, a, v) {
      const H = 5, W = 6, up = 26, edge = 38
      b.shape(a, a + 142, (u, w) => (u <= edge ? H * smooth(0, up, u) * across(W, w) : landed(u - edge, w, { k: 8, LW: 12, F: 66, O: 30, dig: 2.4 })), v, { cut: edge })
      b.prop({ t: 'building', a0: a + up - 6, a1: a + edge, v, W, h: H, look: 'dock' })
      b.prop({ t: 'lip', a: a + edge, v, W })
      landing(b, a + edge, v, W, 9, 70, 10)
      b.rail({ label: 'dock ledge', look: 'hubba', hw: 0.5, worth: 30, L: 10, at: (t) => [a + up + 1 + t * 10, v + W - 1.4, H + 0.45] })
    },
  },
  // roof to roof: up the drift on to the first building, over the alley, along the second and off its far end
  roofGap: {
    id: 'roof gap', len: 218,
    build(b, a, v) {
      const H = 7, low = 5.6, W = 6.5, up = 40, lip = 58, far = 70, end = 92, LW = 13
      const kickUp = (u) => 1.5 * Math.pow(clamp((u - lip + 9) / 9, 0, 1), 1.5)
      b.shape(a, a + 218, (u, w) => {
        if (u <= lip) return H * smooth(0, up, u) * across(W, w) + kickUp(u) * across(W - 1.5, w)
        if (u < far) return 0 // the alley
        if (u <= end) return low * across(W + 1.5, w)
        return landed(u - end, w, { k: 8, LW, F: 84, O: 34, dig: 3 })
      }, v, { cut: lip, cuts: [far, end] })
      b.prop({ t: 'building', a0: a + up - 8, a1: a + lip, v, W, h: H, look: 'brick', windows: true })
      b.prop({ t: 'building', a0: a + far, a1: a + end, v, W: W + 1.5, h: low, look: 'plaster', windows: true })
      b.prop({ t: 'lip', a: a + lip, v, W: W - 1.5 })
      b.prop({ t: 'lip', a: a + end, v, W })
      b.land({ a: a + lip, v, W: W - 1.5, aim: (u, w) => [u > far - lip + 24 ? clamp(u, end - lip + 14, end - lip + 60) : clamp(u, far - lip + 3, far - lip + 13), clamp(w, -W, W)] })
      landing(b, a + end, v, W + 1.5, 9, 90, LW - 2.5)
    },
  },
  // --- things to tap ---
  ball: tap('ball', 0.85, 1.7), barrel: tap('barrel', 0.45, 1.1), tyre: tap('tyre', 0.6, 1.2), mailbox: tap('mailbox', 0.3, 1.25),
  // --- jumps ---
  kicker: kick('kicker', (s) => KICK[s]),
  gapJump: kick('gap jump', () => GAP_JUMP),
  stepUp: kick('step-up', () => STEP_UP),
  stepDown: kick('step-down', () => STEP_DOWN),
  roadGap: {
    id: 'road gap', len: longOf(ROAD_GAP),
    build(b, a, v) {
      const g = ROAD_GAP, lip = a + g.lead + g.L, mid = lip + g.mid, y = b.ground(mid) - g.cut, fall = b.ground(lip) - y
      const lift = clamp(g.cliff - fall, 1.2, g.most), len = longOf(g)
      b.shape(a, a + len, (u, w) => roadGapHeight(u, w, g, b.pitch(lip + g.T, lip + g.T + g.F), lift, (q) => y - b.ground(a + q)), v, { cut: lip - a, fine: lip - a + 16, w: 24, dig: 11 })
      b.road({ a: mid, y })
      // (top: how high over the road the snow on its edge lies, w metres across)
      b.prop({ t: 'cliff', a: lip, v, W: g.C + 3, y, top: (w) => fall + lift * edgeOf(w, g) })
      b.prop({ t: 'kicker', a: lip, v, ...g, over: fall + lift + g.H })
      landing(b, lip, v, g.C, g.T, g.T + g.F, g.LW - 2.5)
    },
  },
  hip: hip('hip', 0),
  hipRight: hip('hip to the right', 1),
  hipLeft: hip('hip to the left', -1),
  gapHip: hip('gap hip', 1, { gap: 8 }),
  doubleHip: hip('double hip', -1, { twice: true }), // one way, then back the other
  spine: mound('spine', 26, (u, w) => 2.4 * Math.pow(Math.max(0, 1 - Math.abs(w) / 4.5), 1.4) * smooth(0, 9, u) * smooth(26, 19, u)),
  volcano: mound('volcano', 20, (u, w) => 2.3 * smooth(8.5, 2.5, Math.hypot(u - 10, w))),
  rollers: mound('rollers', 48, (u, w) => 0.7 * (0.5 - 0.5 * Math.cos((2 * Math.PI * u) / 12)) * across(4.5, w)),
  berm: mound('berm', 30, (u, w) => 2 * smooth(-1, 3.5, w) * smooth(9, 5, w) * smooth(0, 9, u) * smooth(30, 21, u)),
  // --- transitions: a wall you ride up, with a coping to stall on ---
  quarter: transition('quarter pipe', { H: 2.6, T: 4.2, L: 26, round: true }),
  wall: transition('wall ride', { H: 3, T: 2.7, L: 26, round: false }),
  brickWall: transition('brick wall ride', { H: 5.2, T: 3.6, L: 34, round: false, brick: true }), // the side of a building, with snow banked up against its foot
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
function transition(id, { H, T, L, round, brick = false }) {
  return {
    id, len: L,
    build(b, a, v) {
      const face = (t) => (brick ? 0.3 * t * t * t + (t < 0.35 ? 0.9 * t * t : 0.11 + 0.9 * (t - 0.35)) : round ? (1 - Math.sqrt(1 - 0.92 * t * t)) / (1 - Math.sqrt(0.08)) : t * t * 0.45 + t * 0.55)
      const s = v < 0 ? -1 : 1 // which side of the park
      const f = (u, w) => {
        const q = w * s + T // from the foot of the face, outward
        if (q <= 0 || q >= T + 7) return 0
        return H * (q < T ? face(q / T) : q < T + 1.6 ? 1 : 1 - smooth(T + 1.6, T + 7, q)) * smooth(0, 1.5, u) * smooth(L, L - 1.5, u)
      }
      b.shape(a, a + L, f, v)
      if (round) b.rail({ label: 'coping', look: 'coping', hw: 0.4, worth: 40, L: L - 4, coping: s, at: (t) => [a + 2 + t * (L - 4), v + s * 0.1, H + 0.05] })
      else b.walls.push({ a0: a, a1: a + L, v0: Math.min(v, v - s * T), v1: Math.max(v, v - s * T) }), b.prop({ t: brick ? 'brick' : 'wall', a, v, s, L, T, H })
    },
  }
}
// ---------- the halfpipe ----------
// Cut as the machines cut one: the same section from end to end, a flat bottom, walls that curve up on an ellipse to a few
// degrees short of vertical, and a sharp lip level with the deck. The biggest is a 22 foot superpipe (H 6.7 m, 20 m from lip
// to lip), three times as long as the Olympic one. H: how deep, R: how wide each wall is, fw: half the flat, L: length with
// the roll-in; then it runs out over PIPE_OUT.
export const PIPE_IN = 26, PIPE_OUT = 46
const VERT = Math.sin(1.396), LEAN = 1 - Math.cos(1.396) // how far round its ellipse a wall goes: 80 degrees
export const pipeSize = (s, room) => ({ H: [3.6, 4.6, 5.6, 6.7][s], R: [3.7, 4.6, 5.4, 6.2][s], fw: [2.4, 2.8, 3.2, 3.7][s], L: Math.min(room, [200, 320, 460, 620][s]) })
// the wall q metres out from its foot: height over the flat, and how steep it is
export function pipeWall(q, { H, R }) {
  if (q <= 0) return { y: 0, k: 0 }
  const t = Math.min(1, q / R) * VERT, c = Math.sqrt(1 - t * t)
  return { y: (H * (1 - c)) / LEAN, k: ((H / LEAN) * (t / c) * VERT) / R }
}
const pipeEnds = (u, L) => smooth(0, PIPE_IN, u) * smooth(L + PIPE_OUT, L + 4, u)
const pipe = { id: 'halfpipe', build(b, a, v, s, room) {
  const o = pipeSize(s, room), { H, R, fw, L } = o
  b.pipe = { a, v, ...o }
  const cols = []
  for (let i = 1; i <= 16; i++) cols.push(fw + (R * Math.sin((i / 16) * 1.396)) / VERT)
  const half = [fw * 0.5, fw, ...cols]
  b.shape(a, a + L + PIPE_OUT, (u, w) => {
    const q = Math.abs(w) - fw
    return q >= R ? 0 : (pipeWall(q, o).y - H) * pipeEnds(u, L)
  }, v, { cols: [...half.map((x) => -x).reverse(), 0, ...half], w: fw + R, step: 1.6, dig: H + 0.6 })
  b.prop({ t: 'pipe', a, v, H, R, fw, L })
} }
// In the pipe? Then where: w across it from the middle, k how steep the wall is there (rising to the +v side), c how much
// longer the snow is than the map under it, up: the pitch of the hill along it, lip: how far out its lips are.
export function pipeAt(x, z, c) {
  const q = parkAt(x, z, c, 0), o = q?.p.halfpipe
  if (!o) return null
  const u = q.a - o.a, w = q.v - o.v, lip = o.fw + o.R
  if (u < 0 || u > o.L + PIPE_OUT || Math.abs(w) > lip) return null
  const e = pipeEnds(u, o.L), k = pipeWall(Math.abs(w) - o.fw, o).k * e * Math.sign(w)
  return { p: q.p, o, u, w, e, k, lip, c: Math.sqrt(1 + k * k), up: (surface({ ...q, a: q.a + 0.5 }) - surface({ ...q, a: q.a - 0.5 })), deck: q.p.ground(q.a) }
}

// ---------- laying one out ----------
// Real parks are ridden as lines: section after section straight down the hill, and in each one a few features side by side
// to choose from. What comes after what is taken from well known ones:
//   freeway   Breckenridge's Freeway: three rail sections, then four big jumps, with the pipe beside them
//   triple    Breckenridge's Park Lane: lines of three jumps, two sizes next to each other
//   kickers   Absolut Park's five in a row, with the jibs before and after
//   laax      long runs of rails with quarter pipes between them, and a line of four big kickers
//   stash     The Stash: tables, wall rides, hips and bumps, hardly any metal
//   olympic   a slopestyle course: three rail sections, then three jumps, each bigger than the one before
//   pipe      just that, with a few rails above it
//   first     somewhere to learn: wide boxes, rollers and small jumps
// The setups are ours in that manner, not surveys of the real ones, which are rebuilt all winter.
const D = 'road', R = 'rails', K = 'kick', F = 'flow', C = 'centre', N = 'natural', H = 'hips', U = 'urban'
export const STYLES = {
  freeway: [R, R, R, K, K, K, K, U, H, C, F, R, K, K, U, H, C],
  triple: [K, K, K, U, H, R, F, K, K, K, H, C, R],
  kickers: [R, K, K, K, K, K, U, H, C, R, H, F, R],
  laax: [R, U, F, R, H, K, K, K, K, F, C, H, U],
  stash: [N, H, N, F, H, C, N, F, N, H, N],
  olympic: [R, U, R, K, K, K, H, R, C, H, K, K],
  pipe: [R, R],
  first: [R, 'rollers', K, R, H, K, R, F, K, R, H],
  all: [R, U, K, K, K, D, U, F, H, N, R, F, C, K, U, D, F, R, H, F, U, R, F, H],
}
const KNOWN = [[/stash/i, 'stash'], [/freeway/i, 'freeway'], [/park lane/i, 'triple'], [/absolut|penken|stubai|main park/i, 'kickers'], [/laax|curnius|plauns/i, 'laax'], [/slopestyle|freestyle|3 kings|carinthia|buttermilk/i, 'olympic'], [/powder park/i, 'all'], [/pipe$/i, 'pipe'], [/beginner|small|kids|mini|grom|easy|junior|progression|play/i, 'first']]
export const styleOf = (def) => KNOWN.find(([re]) => re.test(def.name))?.[1] || (def.size === 1 ? 'first' : ['olympic', 'kickers', 'laax', 'triple', 'freeway'][Math.floor(hash2(def.name.length, def.name.charCodeAt(0), 77) * 5)])
const DECKS = {
  easy: ['box', 'wide', 'rail', 'rainbow', 'tube', 'updown', 'poleJam', 'aframe', 'double'],
  hard: ['rail', 'tube', 'down', 'crail', 'box', 'rainbow', 'kink', 'poleJam', 'gapRail', 'updown', 'srail', 'double', 'wide', 'dfd', 'rainbowRail', 'aframe', 'donkey', 'coaster', 'up', 'table'],
  centre: ['battleship', 'container'],
  urban: ['stairs', 'roofGap', 'doubleSet', 'dockGap'],
  street: ['tripleKink', 'ledge', 'dfd', 'kink'],
  tap: ['barrel', 'ball', 'tyre', 'mailbox'],
  flow: ['stepDown', 'stepUp', 'gapJump', 'hip', 'spine', 'volcano', 'rollers'],
  hips: ['hipRight', 'hip', 'hipLeft', 'doubleHip', 'gapHip'],
  natural: ['table', 'poleJam', 'rainbow', 'wide', 'aframe'], // no logs: nothing in a park should look like something that fell there
  mound: ['hip', 'spine', 'volcano', 'rollers'],
}
const PIPE_V = 27 // where the pipe lies in a wide park, with the jump lines beside it

// ---------- building one ----------
const STEP = 2, PAD = 40, BIN = 8, FADE = 24
// The surface a park would have there, and how far it gets from the hill it lies on.
function groomed(H, { x0, z0, dx, dz, L, hw, lo: low, hi: high }, real) {
  const nat = (a, v) => H(x0 + dx * a - dz * v, z0 + dz * a + dx * v)
  const raw = [], g = []
  for (let a = -PAD - 32; a <= L + PAD + 32; a += STEP) raw.push((nat(a, -hw * 0.6) + nat(a, 0) + nat(a, hw * 0.6)) / 3)
  const mean = (i) => { let t = 0; for (let k = -16; k <= 16; k += 2) t += raw[i + 16 + k]; return t / 17 }
  const n = Math.floor((L + 2 * PAD) / STEP) + 1
  // never flatter than the features need, and no steeper than a park should be unless the whole hill is; it heads for where
  // the hill will be a little further on, so that the two never drift far apart
  const lo = low ?? (real ? 0.22 : 0.25), hi = high ?? (!real ? 0.42 : clamp(((mean(0) - mean(n - 1)) / ((n - 1) * STEP)) * 1.15, 0.42, 0.62)), look = real ? 40 : 30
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
export function makePark(def, c, dem) {
  const { size, L, hw } = def, s = size - 1
  const p = { ...def, rails: [], solids: [], walls: [], props: [], lands: [], roads: [], used: new Set(), shapes: [], g: [] }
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
    ground: p.ground,
    road: (o) => p.roads.push(o),
    pitch: (a0, a1) => (p.ground(a0) - p.ground(a1)) / (a1 - a0),
    // cut: where a lip breaks off; fine: how far it is drawn closely; cols: where to put the lines across it; dig: see parkDig
    shape: (a0, a1, f, v, o = {}) => {
      const s = { a0, a1, f, v, ...o }
      let far = 0, lo = 0, hi = 0 // how wide it is, and how high and deep
      for (let i = 0; i <= 24; i++) for (let w = -24; w <= 24; w += 0.5) {
        const y = f(((a1 - a0) * i) / 24, w)
        if (Math.abs(y) > 0.004) far = Math.max(far, Math.abs(w) + 0.5)
        lo = Math.min(lo, y); hi = Math.max(hi, y)
      }
      s.w ??= far
      s.dig ??= hi - lo + 0.5
      p.shapes.push(s)
    },
    solid: (o) => p.solids.push({ ...o, ...p.at(o.a, o.v), y: p.ground(o.a) }),
    prop: (o) => p.props.push(o),
    land: (o) => p.lands.push(o),
    rail: ({ at, L: len, ...r }) => {
      const pts = [], m = Math.max(4, Math.ceil(len / 0.5))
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
      // a block of the town: the big thing in the middle, a handrail on one side and the wall of a building on the other
      urban: () => (s === 0 ? build.rails() : row(wide ? [[-26, a > pipeTo ? 'street' : jibs], [-4, 'urban'], edge('brickWall')] : [[-5, 'urban'], edge('brickWall')])),
      // a road right across the park, and the cliff over it
      road: () => a > pipeTo && row([[0, 'roadGap']]),
      flow: () => row(wide ? [[-(hw - 8), 'quarter'], [0, 'flow'], [hw - 8, flows++ % 2 ? 'wall' : 'quarter']] : [[-7, 'flow'], [hw - 8, flows++ % 2 ? 'wall' : 'quarter']]),
      natural: () => row(wide ? [[-28, 'natural'], [-12, 'mound'], [4, 'natural'], [18, 'natural'], edge(sides % 3 === 2 ? 'wall' : 'berm')] : [[-16, 'natural'], [0, 'mound'], [hw - 8, sides++ % 2 ? 'wall' : 'berm']]),
      // side by side they fall towards each other and make a bowl, and there is room to come down all round
      hips: () => {
        if (!wide) return row([[0, 'hips']])
        return a > pipeTo ? row([[-22, 'hips'], [8, 'hips'], [32, 'tap']]) : row([[-26, 'hips'], [2, jibs]])
      },
      rollers: () => row([[lanes[0], jibs], [wide ? 0 : -1, 'rollers']]),
      // the lips stand level, the biggest line on the left and an easier one beside it; each jump of a line is bigger than the last
      kick: () => {
        const top = style === 'first' ? Math.min(1, s) : s
        let big = Math.min(top, Math.max(0, top - 2) + jumps)
        // big ones need the hill to be steep enough to reach the landing: on the flats it is rails instead
        const pitch = Math.min((p.ground(a - 14) - p.ground(a + 10)) / 24, (p.ground(a) - p.ground(a + 24)) / 24)
        if (pitch < 0.15) return false
        big = Math.min(big, pitch < 0.2 ? 0 : pitch < 0.3 ? 1 : pitch < 0.37 ? 2 : 3)
        while (big > 0 && a + sizeOf('kicker', big) > end) big--
        if (a + sizeOf('kicker', big) > end) return false
        if (def.pipe && wide && !p.halfpipe) { // the pipe runs down beside the jumps
          const room = pipeSize(s, Math.min(620, end - a - 24 - PIPE_OUT))
          if (room.L >= 60) {
            pipe.build(b, a + 12, PIPE_V, s, room.L)
            p.halfpipe = b.pipe
            p.used.add('pipe')
            pipeTo = a + 12 + room.L + PIPE_OUT + 8
          }
        }
        const lines = wide ? (a > pipeTo ? [[-20, big], [20, Math.max(0, big - 1)]] : [[-27, big], [1, Math.max(0, big - 1)]]) : [[-11, big], [17, Math.max(0, big - 2)]] // wide landings need room between them
        const lip = a + KICK[big].L
        for (const [v, k] of lines) if (free(v, 8)) put1('kicker', lip - KICK[k].L, v, k)
        jumps++
        a += sizeOf('kicker', big) + 12 // and a straight run at the next one
        return true
      },
    }
    if (def.pipe && (!wide || style === 'pipe')) { // a narrow park has it at the bottom
      const z = pipeSize(s, L * (style === 'pipe' ? 0.75 : 0.42))
      pipe.build(b, L - z.L - PIPE_OUT - 6, 0, s, z.L)
      p.halfpipe = b.pipe
      p.used.add('pipe')
      build.stop = L - z.L - PIPE_OUT - 32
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
  p.shapes.forEach((o) => put('shapes', o, o.a0 - 3, o.a1 + 3))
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
    const hw = def.size > 2 ? 42 : 28, towers = (c.resort?.lifts || []).flatMap((l) => l.towers).filter((t) => Math.hypot(t.x - cx, t.z - cz) < REACH + 900)
    let best = null
    for (const k of [1, 0.8, 0.62, 0.45, 0.33]) {
      const L = Math.max(240, Math.round([560, 850, 1250, 1600][def.size - 1] * k))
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
        // a lift tower cannot be moved, so the park goes where there is none
        for (const t of towers) { const px = (t.x - x0) * dx + (t.z - z0) * dz, pv = -(t.x - x0) * dz + (t.z - z0) * dx; if (px > -20 && px < L + 10 && Math.abs(pv) < hw + 2) cost += 7 }
        if (best && cost >= best.cost) continue
        // longer than the hill allows would mean digging it into a pit, or piling it up
        const { dev } = groomed(H, { x0, z0, dx, dz, L, hw }, true)
        if (dev > 25 && k > 0.4) continue
        cost += dev / 6 + Math.max(0, dev - 15)
        if (!best || cost < best.cost) best = { ...def, cost, x0, z0, dx, dz, L, hw }
      }
      if (best && (best.cost < 16 || k < 0.5)) break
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
export const SCHOOL = { every: 1000, slope: 0.4, hw: 42 }
// down the middle: a table, a step-down, a road gap, a step-up and the biggest table, one after another. To the left something to slide
// every few seconds, to the right a street of it: stairs, a wall ride, a loading dock, a roof gap. Nothing stands where the road runs.
const SIDE = 31
const SCHOOL_LINE = [
  ['kicker', 30, 0, 2], ['stepDown', 190, 0], ['roadGap', 394, 0], ['stepUp', 622, 0], ['kicker', 776, 0, 3],
  ...['box', 'rail', 'rainbow', 'kink', 'down', 'box'].map((id, i) => [id, 30 + i * 66, -SIDE, 0]),
  ...['rail', 'tripleKink', 'box', 'updown', 'wide', 'tube', 'ledge'].map((id, i) => [id, 486 + i * 68, -SIDE, 0]),
  ['stairs', 40, SIDE, 2], ['brickWall', 178, SIDE, 2], ['doubleSet', 236, SIDE, 2], ['dfd', 396, SIDE, 2], ['roofGap', 500, SIDE, 2], ['dockGap', 734, SIDE, 2], ['rainbowRail', 890, SIDE, 2],
]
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
  const out = smooth(SCHOOL.hw + 4, SCHOOL.hw + 73, Math.abs(x)) // banks either side, so you drift back to the middle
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
  // what is built on the mountain keeps off them: no house, pole or party stands in a park
  if (c.resort?.clear) c.resort.clear((x, z, r) => parks.some((p) => { const q = p.local(x, z); return q.a > -30 - r && q.a < p.L + 16 + r && Math.abs(q.v) < p.hw + 4 + r }))
  kept = { parks, dem: c.dem, place: c.place, resort: c.resort, relief: c.relief, seed: c.seed, slope: c.slope, bumpiness: c.bumpiness, cliffs: c.cliffs }
  return parks
}

// ---------- asking about a point ----------
// Runs f(park, a, v) for the park whose strip (grown by `room` metres) holds the point.
function parkAt(x, z, c, room = FADE, gapRoom = room) {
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
  for (const p of stripsNear(x, z, c, gapRoom)) { const q = p.local(x, z); return { p, a: q.a, v: q.v } }
  return null
}
export const nearPark = (x, z, c, room = 0) => !!parkAt(x, z, c, FADE + room)
// Road gaps are narrow; natural features beside them fade out before reaching their edge.
export const nearFeaturePark = (x, z, c, room, gapRoom) => !!parkAt(x, z, c, FADE + room, gapRoom)
const weight = ({ p, a, v }) => p.endless ? smooth(p.hw + FADE, p.hw + 3, Math.abs(v)) : smooth(p.hw + FADE, p.hw + 3, Math.abs(v)) * smooth(-30, -4, a) * smooth(p.L + 30, p.L + 4, a)
export function inPark(x, z, c) {
  const q = parkAt(x, z, c)
  return q !== null && weight(q) > 0.6
}
// on the powder of a road gap, which nobody has groomed
export function onGap(x, z, c) {
  const q = parkAt(x, z, c)
  if (!q) return false
  return q.p.gap ? weight(q) > 0.6 : !!c.school && q.p.roads.some((r) => q.a > r.a - ROAD_GAP.mid - ROAD_GAP.L - ROAD_GAP.lead && q.a < r.a + ROAD_GAP.T + ROAD_GAP.F) && Math.abs(q.v) < ROAD_GAP.C + 6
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
  for (const p of [...parksOf(c), ...stripsNear(x, z, c, WIDEST + 30)]) {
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
export const parkSurface = (p, a, v) => surface({ p, a, v })
// Everything shaped in a park has a skin of its own, laid out along it and far finer than the squares the mountain is drawn
// in, with EDGE metres to spare all round. Under that skin the squares are let down out of the way: by how much, here.
// inside: how far in from its edge a corner must be, so that no square slopes down where the skin has ended.
export const EDGE = 2.2
export function parkDig(x, z, c, inside) {
  const q = parkAt(x, z, c, 0)
  if (!q) return 0
  let d = 0
  for (const s of q.p.near[q.p.binOf(q.a)].shapes) {
    const m = EDGE - inside
    if (q.a > s.a0 - m && q.a < s.a1 + m && Math.abs(q.v - s.v) < s.w + m) d = Math.max(d, s.dig)
  }
  return d
}
// Which way the groomer went there, 0..1 for half a turn: the lines it leaves run down the park.
export function combAt(x, z, c) {
  const q = parkAt(x, z, c)
  return q ? (Math.atan2(q.p.dx, -q.p.dz) / Math.PI + 1) % 1 : 0
}
function surface({ p, a, v }) {
  let y = p.ground(a)
  for (const s of p.near[p.binOf(a)].shapes) if (a >= s.a0 && a <= s.a1) y += s.f(a - s.a0, v - s.v)
  return y
}

// The landing of the jump whose lip you are leaving, if any, and where you are from that lip: { p, land, u, w }.
export function landingOf(x, z, c) {
  const q = parkAt(x, z, c, 0)
  if (!q) return null
  for (const land of q.p.lands) {
    const u = q.a - land.a, w = q.v - land.v
    if (u > -2.5 && u < 3 && Math.abs(w) < land.W + 0.8) return { p: q.p, land, u, w }
  }
  return null
}
// The rail or box you are heading for from the snow, or coming down on out of the air: { off: metres it lies to your right
// (as the park runs), t: seconds till you are there, p }. vy: null on the snow. reach: how far wide of it you may be going.
export function railAimed(o, vx, vz, vy, c, reach = vy == null ? 3.8 : 2.6) {
  const q = parkAt(o.x, o.z, c, 0)
  if (!q) return null
  const { p } = q, va = vx * p.dx + vz * p.dz, vw = -vx * p.dz + vz * p.dx
  if (va < 3 || Math.abs(vw) > va * 0.7) return null
  let best = null
  const take = (r, v, t) => {
    const miss = Math.abs(v - q.v - vw * t)
    if (miss < reach && Math.abs(v - q.v) < 5 && miss < (best?.miss ?? 1e9)) best = { miss, off: v - q.v, t, p, rail: r }
  }
  if (vy == null) {
    const far = Math.max(8, va * 1.4)
    for (const r of p.rails) { const d = r.pts[0].a - q.a; if (!r.coping && d > 0.4 && d < far) take(r, r.pts[0].v, d / va) }
    return best
  }
  for (let t = 0.04; t < 1.6 && !best; t += 0.04) {
    const a = q.a + va * t, y = o.y + vy * t - (c.gravity * t * t) / 2
    for (const r of p.near[p.binOf(a)].rails) {
      const n = r.pts.length - 1, A = r.pts[0].a, B = r.pts[n].a
      if (r.coping || a < A || a > B) continue
      const at = r.pts[Math.round(((a - A) / (B - A)) * n)]
      if (y <= at.y + 0.15 && y > at.y - 0.6) take(r, at.v, t)
    }
  }
  return best
}

// The rail whose top the point is over: { rail, s (metres along it), lat, y, tx, tz, slope }.
export function railAt(x, z, c) {
  const q = parkAt(x, z, c, 0)
  if (!q) return naturalPoleAt(x, z, c)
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

// Natural pole jams beside the creeks at the tree line of a real mountain.
function naturalPoleAt(x, z, c) {
  if (!c.dem || c.school) return null
  const f = bandFeatureAt(x, z, c)
  if (!f?.pole) return null
  const p = f.pole, dx = x - p.x, dz = z - p.z
  const a = dx * p.fx + dz * p.fz, lat = -dx * p.fz + dz * p.fx
  if (a < 0 || a > p.length || Math.abs(lat) > 0.95) return null
  const r = poleRail(f, c, (u, v) => heightAt(u, v, c))
  const A = r.pts[0], B = r.pts[r.pts.length - 1], t = a / p.length
  return { rail: r, s: r.len * t, lat, y: A.y + (B.y - A.y) * t, tx: p.fx, tz: p.fz, slope: (B.y - A.y) / r.len }
}
