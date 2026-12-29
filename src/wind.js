// Winding a trick up in the crouch. Pure, so it can be tested.
//
// Hold jump and directions together, and keep them held. Which direction went down first only matters between a cork and
// a rodeo:
//   A / D       spin                     W / S         front flip / back flip
//   A then W    cork                     W then A      rodeo        (D mirrors it, S does it backwards)
// The longer it is held, the harder it is wound: a faster rotation, so more turns in the same air. It does not matter
// whether a direction went down before jump or after, only that jump is held a moment, so a quick tap is just a pop.
// What is held through a landing with jump still down, as in a grab, does not count until it is pressed again.
// A carve into the take-off adds to it (see startThrow in physics.js), and in the air A / D speed it up or slow it down (W / S for a flip).
const TAU = Math.PI * 2
const FULL = 0.85 // seconds to wind right up
const GRACE = 0.2 // fingers never all lift at once: what was wound stays this long after one comes off
const CARRY = 0.15 // how long jump is held before a direction that was already down winds up

export function trickOf(keys) {
  const v = keys.find((k) => k === 'up' || k === 'down'), s = keys.find((k) => k === 'left' || k === 'right')
  if (!v && !s) return null
  return { kind: !v ? 'spin' : !s ? 'flip' : keys.indexOf(v) < keys.indexOf(s) ? 'rodeo' : 'cork', dir: s === 'left' ? -1 : 1, way: v === 'down' ? -1 : 1 }
}

// Runs before the physics each step. Returns the input with the directions that are winding taken out of it, so a back
// flip does not brake and a spin only leans you a little.
export function stepWind(p, input, dt) {
  const s = input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0)
  const now = { up: !!input.tuck, down: !!input.brake, left: s < -0.4, right: s > 0.4 }
  // which went down first, crouched or not: a rodeo is a flip loaded before the spin
  p.windOrder = (p.windOrder || []).filter((k) => now[k])
  for (const k of ['left', 'right', 'up', 'down']) if (now[k] && !p.windOrder.includes(k)) p.windOrder.push(k)
  const crouched = input.jumpHeld && p.crashT <= 0 && !p.walking && !p.stall && (p.grounded || p.grind)
  if (!crouched) {
    // a wound trick waits for take-off, which reads and clears it
    if (p.wind && (p.windGone += dt) > 0.2) p.wind = null
    p.windKeys = []
    p.windOn = false
    p.windHeld = !!input.jumpHeld
    return input
  }
  if (!p.windOn) {
    p.windOn = true
    p.wind = null
    const going = p.charge > 0, was = [...p.windOrder] // going: a crouch that only skipped over a bump
    p.windWait = going ? [] : p.windHeld ? was : []
    p.windKeys = going ? [] : was.filter((k) => !p.windWait.includes(k))
    p.windNew = false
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
    if (k === 'up' || k === 'down') p.windNew = true
  }
  p.windHold -= dt
  if (p.windHold <= 0) {
    const t = trickOf(p.windKeys)
    p.wind = t && { ...t, asked: p.windNew, amt: Math.min(1, (p.wind?.amt || 0) + (dt + p.windCarry) / FULL) }
    p.windCarry = 0 // that moment counted too
  }
  if (!p.windKeys.length) return input
  const w = (k) => p.windKeys.includes(k)
  return { ...input, tuck: input.tuck && !w('up'), brake: input.brake && !w('down'), steer: w('left') || w('right') ? s * 0.25 : s }
}

// The rotation a wound trick leaves the snow with: { n, rate }, or null when there is no air for even one turn. The winding
// sets how fast; it is then trimmed to the nearest whole number of turns the air has room for, so left alone it comes
// round to land.
const LIMITS = { spin: [3.6, 11.5], flip: [4.4, 9.5], cork: [4.4, 9.5], rodeo: [4.4, 9.5] } // slowest and fastest, rad/s
export const unitOf = (kind) => (kind === 'spin' ? Math.PI : TAU)
export function throwTurns(w, air) {
  const [lo, top] = LIMITS[w.kind], hi = w.kind === 'flip' && w.way > 0 ? 11.8 : top // forwards you can throw yourself into a tight tuck
  const unit = unitOf(w.kind), rate = lo + (hi - lo) * Math.min(1.25, w.amt)
  if (air <= 0) return null
  const cap = (n) => (n === 1 ? hi * 1.12 : w.kind === 'spin' && n === 2 ? 14.6 * Math.min(1, 0.25 + w.amt) : rate * 1.3)
  let n = Math.max(1, Math.round((rate * air) / unit))
  while (n > 1 && (n * unit) / air > cap(n)) n--
  return (n * unit) / air > cap(n) ? null : { n, rate: (n * unit) / air }
}

// "Rodeo ●●○": what is being wound and how hard, for the screen. How far round it goes depends on the air you find.
export function windLabel(w) {
  if (!w) return ''
  const side = w.dir < 0 ? '⟲ ' : '⟳ ', back = w.way < 0 ? 'Back ' : ''
  const name = w.kind === 'spin' ? side + 'Spin' : w.kind === 'flip' ? (back || 'Front ') + 'flip' : side + back + (w.kind === 'cork' ? 'Cork' : 'Rodeo')
  const n = Math.min(4, Math.floor(w.amt * 4.01))
  return `${name} ${'●'.repeat(n)}${'○'.repeat(4 - n)}`
}
