// What a companion throws, and the keys it presses to throw it. Pure (no three.js), so it can be tested. They fly the
// same physics as you: a trick is only picked if it comes round in the air there is, and is let go in time to land.
const TAU = Math.PI * 2
const SPIN = 7, FLIP = 5.5 // rad/s, the rates in physics.js

// air: seconds until the snow comes back. rnd: 0..1 random source.
export function planTrick(air, rnd = Math.random) {
  const plan = { spin: 0, flip: 0, cork: 0, grab: null }
  if (air < 0.5) return plan
  const room = air - 0.25 // time to spot the landing
  const roll = rnd(), way = rnd() < 0.5 ? -1 : 1
  if (air > 0.9 && roll > 0.85) {
    plan.cork = way
    return plan
  }
  if (room * FLIP > TAU && roll < 0.5) {
    plan.flip = rnd() < 0.6 ? -1 : 1 // backflips are the favourite
    return plan
  }
  const halves = Math.min(4, Math.floor((room * SPIN) / Math.PI))
  if (halves > 0 && roll < 0.75) plan.spin = way * Math.PI * (1 + Math.floor(rnd() * halves))
  if (!plan.spin || rnd() < 0.7) plan.grab = { x: Math.floor(rnd() * 3) - 1, y: Math.floor(rnd() * 3) - 1, set: rnd() < 0.4 ? 1 : 0 }
  return plan
}

// The keys for this moment of the flight. left: seconds of air still to come.
export function flyTrick(p, plan, left) {
  const input = {}
  if (!plan || p.airTime < 0.05) return input // hands off first, so a held tuck is not taken for a flip
  if (Math.abs(p.spin) < Math.abs(plan.spin) - 0.07) input[plan.spin > 0 ? 'spinR' : 'spinL'] = true
  if (plan.flip && Math.abs(p.flip) < TAU - 0.05) input[plan.flip > 0 ? 'tuck' : 'brake'] = true
  if (plan.grab && p.airTime > 0.12 && left > 0.22) {
    p.grabSet = plan.grab.set
    Object.assign(input, { jumpHeld: true, grabX: plan.grab.x, grabY: plan.grab.y })
  }
  return input
}
