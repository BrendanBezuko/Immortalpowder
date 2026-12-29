// A wipeout (pure, no three.js): the board, with whoever is strapped to it, thrown end over end. It spins on in the air, strikes
// the snow with whichever corner comes down first, bounces, is caught by it and rolled over again, and slides to rest; then it is
// picked up and set flat. Frame: x to the right of where you were going, y up from the snow, -z the way you were going.
const HALF = 0.78, WIDE = 0.15, G = 15
const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]]
const unit = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l) }
const highOf = (q, [x, y, z]) => 2 * (q[0] * q[1] + q[3] * q[2]) * x + (1 - 2 * (q[0] * q[0] + q[2] * q[2])) * y + 2 * (q[1] * q[2] - q[3] * q[0]) * z // y of a turned point
export const RISE = 0.5 // seconds at the end to get back up in

// speed: m/s as it happened, side: -1..1 the way it threw you, over: -1 backwards, 1 forwards. tall: metres from the board to the
// top of what is on it, mid: the height it turns about
export function startTumble({ speed = 10, side = 0, over = 1, tall = 0.34, mid = 0.14, rnd = Math.random } = {}) {
  const k = Math.min(1, speed / 22), s = side || (rnd() < 0.5 ? -1 : 1)
  return {
    q: [0, 0, 0, 1], y: 0, vy: 1.6 + 2.6 * k, // y: how far it is off where it lies when flat
    w: [-over * (7.5 + 6 * k), s * (1.5 + 3 * rnd()), -s * (2 + 3 * k * rnd())], // turning, rad/s: mostly end over end
    mid, pts: [[WIDE, 0, HALF], [-WIDE, 0, HALF], [WIDE, 0, -HALF], [-WIDE, 0, -HALF], [0, tall, 0.25], [0, tall, -0.25]].map(([x, y, z]) => [x, y - mid, z]),
    roll: 0, rollV: s * (2 + 3 * k), pitch: 0, pitchV: -over * (1.5 + 2 * k), // your head goes with it
    rnd, hits: 0, turned: 0,
  }
}
// speed: how fast you still slide, left: seconds till you are up, ground: false while still in the air. Returns how hard it
// struck the snow this time, m/s, or 0.
export function stepTumble(t, dt, speed, left, ground = true) {
  if (dt <= 0) return 0
  let hit = 0
  const rate = Math.hypot(...t.w)
  if (rate > 1e-4) {
    const a = (rate * dt) / 2, s = Math.sin(a) / rate
    t.q = unit(mul([t.w[0] * s, t.w[1] * s, t.w[2] * s, Math.cos(a)], t.q))
    t.turned += rate * dt
  }
  t.vy -= G * dt
  t.y += t.vy * dt
  const low = Math.min(...t.pts.map((p) => highOf(t.q, p))) + t.mid
  if (ground && t.y + low < 0) {
    t.y = -low
    if (t.vy < 0) {
      if (t.vy < -1) {
        hit = -t.vy
        t.hits++
        // the corner digs in and what is left of your speed throws the rest over it
        t.w[0] += (Math.sign(t.w[0] || -1) * Math.min(9, speed * 0.75) - t.w[0]) * 0.45
        t.w[1] += (t.rnd() - 0.5) * hit * 1.2
        t.w[2] = t.w[2] * 0.75 + (t.rnd() - 0.5) * hit
        t.rollV += Math.sign(t.w[2] || 1) * hit * 0.9
        t.pitchV -= hit * 0.35
      }
      t.vy = t.vy < -1 ? -t.vy * 0.35 + Math.min(1.8, speed * 0.12) : 0
    }
    const drag = Math.exp(-1.6 * dt)
    for (let i = 0; i < 3; i++) t.w[i] *= drag
  }
  for (const [x, v] of [['roll', 'rollV'], ['pitch', 'pitchV']]) {
    t[v] += (-34 * t[x] - 5.5 * t[v]) * dt
    t[x] = Math.max(-0.75, Math.min(0.75, t[x] + t[v] * dt))
  }
  if (left < RISE) { // up again: the board is swung round flat under you
    const k = 1 - Math.exp((-dt * 5) / Math.max(0.12, left)), s = t.q[3] < 0 ? -1 : 1
    t.q = unit([t.q[0] * (1 - k), t.q[1] * (1 - k), t.q[2] * (1 - k), t.q[3] * (1 - k) + s * k])
    for (let i = 0; i < 3; i++) t.w[i] *= 1 - k
    t.y *= 1 - k
    t.vy = Math.max(0, t.vy) * (1 - k)
    t.roll *= 1 - k; t.pitch *= 1 - k
  }
  return hit
}
