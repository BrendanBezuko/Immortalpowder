// Winding a trick up in the crouch. Pure, so it can be tested.
//
// Hold jump and directions together, and keep them held. Which direction went down first only matters between a cork and
// a rodeo:
//   A / D       spin                     W / S         front flip / back flip
//   A then W    cork                     W then A      rodeo        (D mirrors it, S does it backwards)
// The longer it is held, the harder it is wound: a faster rotation and more turns. A / D count
// whether they went down before jump or after, but out of a carve only once jump has been held a moment, so a quick tap is
// just a pop. W / S that were already down (tucking, braking) go on doing what they did until pressed again, and so does
// anything held through a landing with jump still down, as in a grab.
const TAU = Math.PI * 2
const FULL = 0.85 // seconds to wind right up
const GRACE = 0.2 // fingers never all lift at once: what was wound stays this long after one comes off
const CARRY = 0.15 // how long jump is held before a carve you were already in becomes a spin
const KEYS = ['up', 'down', 'left', 'right']

export function trickOf(keys) {
  const v = keys.find((k) => k === 'up' || k === 'down'), s = keys.find((k) => k === 'left' || k === 'right')
  if (!v && !s) return null
  return { kind: !v ? 'spin' : !s ? 'flip' : keys.indexOf(v) < keys.indexOf(s) ? 'rodeo' : 'cork', dir: s === 'left' ? -1 : 1, way: v === 'down' ? -1 : 1 }
}

// Runs before the physics each step. Returns the input with the directions that are winding taken out of it, so a back
// flip does not brake and a spin only leans you a little.
export function stepWind(p, input, dt) {
  const crouched = input.jumpHeld && p.crashT <= 0 && !p.walking && !p.stall && (p.grounded || p.grind)
  if (!crouched) {
    // a wound trick waits for take-off, which reads and clears it
    if (p.wind && (p.windGone += dt) > 0.2) p.wind = null
    p.windKeys = []
    p.windOn = false
    p.windHeld = !!input.jumpHeld
    return input
  }
  const s = input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0)
  const now = { up: !!input.tuck, down: !!input.brake, left: s < -0.4, right: s > 0.4 }
  if (!p.windOn) {
    p.windOn = true
    p.wind = null
    const going = p.charge > 0, was = KEYS.filter((k) => now[k]) // going: a crouch that only skipped over a bump
    p.windWait = going ? [] : was.filter((k) => p.windHeld || k === 'up' || k === 'down')
    p.windKeys = going ? [] : was.filter((k) => !p.windWait.includes(k))
    p.windHold = p.windCarry = p.windKeys.length ? CARRY : 0
  }
  p.windGone = 0
  p.windWait = p.windWait.filter((k) => now[k])
  const had = p.windKeys.length
  p.windKeys = p.windKeys.filter((k) => now[k])
  if (p.windKeys.length < had) p.windHold = GRACE
  // sideways first when two arrive together, as they do when a stick goes straight to a corner
  for (const k of ['left', 'right', 'up', 'down']) if (now[k] && !p.windKeys.includes(k) && !p.windWait.includes(k)) {
    p.windKeys.push(k)
    p.windHold = 0
  }
  p.windHold -= dt
  if (p.windHold <= 0) {
    const t = trickOf(p.windKeys)
    p.wind = t && { ...t, amt: Math.min(1, (p.wind?.amt || 0) + (dt + p.windCarry) / FULL) }
    p.windCarry = 0 // that moment counted too
  }
  if (!p.windKeys.length) return input
  const w = (k) => p.windKeys.includes(k)
  return { ...input, tuck: input.tuck && !w('up'), brake: input.brake && !w('down'), steer: w('left') || w('right') ? s * 0.25 : s }
}

// How many turns a wound trick is for, and how fast: { n, rate, max } or null when there is no air for even one.
const LIMITS = { spin: [5.5, 11.5, 6], flip: [6, 9.5, 3], cork: [6, 9.5, 3], rodeo: [6, 9.5, 3] } // slowest and fastest rad/s, most turns (spins: half turns)
export const turnsFor = (w) => 1 + Math.floor(Math.min(0.999, w.amt) * LIMITS[w.kind][2])
export function throwTurns(w, air) {
  const [lo, top] = LIMITS[w.kind], hi = w.kind === 'flip' && w.way > 0 ? 11.8 : top // forwards you can throw yourself into a tight tuck
  const unit = w.kind === 'spin' ? Math.PI : TAU
  const room = air * 0.84, max = lo + (hi - lo) * w.amt
  const snap = w.kind === 'spin' ? lo + (14.6 - lo) * Math.min(1, w.amt * 1.4) : 0 // one quick 360 fits in a full ollie, with a little to spare for uneven snow
  let n = turnsFor(w)
  while (n > 1 && (n * unit) / room > (n === 2 ? Math.max(max, snap) : max)) n--
  const rate = (n * unit) / room
  if (room <= 0 || rate > Math.max(hi * 1.1, n === 2 ? snap : 0)) return null
  return { n, rate: Math.max(4.2, rate), max: Math.max(max, rate) }
}

// "Rodeo ●●○": what is being wound and how hard, for the screen. How far round it goes depends on the air you find.
export function windLabel(w) {
  if (!w) return ''
  const side = w.dir < 0 ? '⟲ ' : '⟳ ', back = w.way < 0 ? 'Back ' : ''
  const name = w.kind === 'spin' ? side + 'Spin' : w.kind === 'flip' ? (back || 'Front ') + 'flip' : side + back + (w.kind === 'cork' ? 'Cork' : 'Rodeo')
  const n = Math.min(4, Math.floor(w.amt * 4.01))
  return `${name} ${'●'.repeat(n)}${'○'.repeat(4 - n)}`
}
