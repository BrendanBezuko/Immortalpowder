import { heightAt as snowAt, gradAt as snowGrad, treeHit, rockHit, trunkOf } from './terrain.js'
import { surfaceAt as snowKind, surfaceParams } from './snow.js'
import { roofAt, floorAt, floorGrad, chimneyHit, overHouse } from './roofs.js'
import { clearedRoad } from './roads.js'
import { railAt, railPoint, railAimed, landingOf, solidHit, onWall, inPark, pipeAt } from './park.js'
import { grabName } from './tricks.js'
import { hash2 } from './terrain.js'
import { rockReach } from './shapes.js'
import { bouldersAt, rockInWay, overRock } from './boulders.js'
import { ashore, stillAt } from './still.js'
import { propHit } from './solids.js'
import { stepWind, throwTurns, unitOf } from './wind.js'

const TAU = Math.PI * 2
// While someone is being moved, the ground is what is under their feet: up on a roof it is the roof.
// And in the air, or on one already, the top of a boulder is too.
let feet = -Infinity, rocky = false
const boulderAt = (x, z, c) => { const y = rocky ? bouldersAt(x, z, c, undefined, feet + 0.45) : null; return y != null && y > snowAt(x, z, c) ? y : null }
const heightAt = (x, z, c) => (feet > -Infinity ? Math.max(floorAt(x, z, feet, c), boulderAt(x, z, c) ?? -Infinity) : snowAt(x, z, c))
const gradAt = (x, z, c) => {
  if (feet === -Infinity) return snowGrad(x, z, c)
  if (boulderAt(x, z, c) == null) return floorGrad(x, z, feet, c, snowGrad)
  const e = 0.2, gx = (heightAt(x + e, z, c) - heightAt(x - e, z, c)) / (2 * e), gz = (heightAt(x, z + e, c) - heightAt(x, z - e, c)) / (2 * e), k = Math.min(1, 0.9 / (Math.hypot(gx, gz) || 1)) // you slide over its corners
  return { gx: gx * k, gz: gz * k }
}
const STONE = { depth: 0.05, hard: 0.98, crust: 0, wet: 0, kind: 'thin' }
const ROOF_SNOW = { depth: 0.8, hard: 0.55, crust: 0, wet: 0, kind: 'packed' }
const surfaceAt = (x, z, gx, gz, c, fresh, y) => (boulderAt(x, z, c) != null ? STONE : feet > -Infinity && roofAt(x, z, feet, c)?.y > snowAt(x, z, c) ? ROOF_SNOW : snowKind(x, z, gx, gz, c, fresh, y))
export const wrapPi = (a) => a - TAU * Math.round(a / TAU)
const nearestMultipleErr = (a, m) => Math.abs(a - m * Math.round(a / m))

// at: where to start (world metres); the top of the run when left out
// directions still held from before: each does nothing in the air or on a rail until it is let go and pressed again
const heldKeys = () => ({ up: true, down: true, left: true, right: true })
export function createPlayer(cfg, at = null) {
  const p = basePlayerState(cfg, at || ashore(0, 0, cfg))
  if (cfg.dem || at) {
    // face straight down the fall line of the chosen mountain
    const { gx, gz } = gradAt(p.x, p.z, cfg)
    if (Math.hypot(gx, gz) > 0.01) {
      p.h = Math.atan2(-gx, gz)
      p.vx = Math.sin(p.h) * 2
      p.vz = -Math.cos(p.h) * 2
    }
  }
  return p
}

// The nearest place to (x, z) with room to stand: not inside a tree or against a boulder.
export function clearSpot(x, z, cfg) {
  ({ x, z } = ashore(x, z, cfg)) // never set down in open water: on the nearest bank instead
  for (let i = 0; i < 90; i++) {
    const a = i * 2.4, r = 1.3 * Math.sqrt(i) * (i ? 1.6 : 0)
    const sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r
    const s = stillAt(sx, sz, cfg)
    if (!(s && s.in > -3 && !s.frozen) && !treeHit(sx, sz, 1.6, cfg) && !rockHit(sx, sz, 1.6, cfg) && !propHit(sx, heightAt(sx, sz, cfg), sz, cfg) && !cfg.resort?.solid?.(sx, sz, 2)) return { x: sx, z: sz }
  }
  return { x, z }
}

function basePlayerState(cfg, at) {
  return {
    x: at.x, z: at.z, y: heightAt(at.x, at.z, cfg),
    vx: 0, vz: -2, vy: 0,
    h: 0, // heading you ride and steer by; forward = (sin h, -cos h)
    switch: false, // riding switch: the tail leads, the board points the other way from h
    grounded: true,
    edge: 0, // -1..1 board roll: sign = turn direction, magnitude = how hard it is on its edge
    spin: 0, flip: 0, flipOff: 0, yawOff: 0, butter: 0, charge: 0, landDip: 0,
    cork: 0, corkOff: 0, corkDir: 1, corkWay: 1, rodeo: false, // off-axis spin: how far round the tilted axis, and which axis
    wind: null, windKeys: [], windWait: [], windHold: 0, windGone: 0, windOn: false, windHeld: false, windCarry: 0, // the trick being wound up in the crouch (wind.js)
    throw: null, holdover: false, // the rotation you left the snow with; jump still down from before you did
    flipHeld: false, // W/S still down from before a bump threw you
    grabTimes: {}, grabName: null, grabSet: 0, grind: null, surf: null, surfP: null, catchCd: 0, chatter: 0, scrape: 0,
    airTime: 0, grabTime: 0, peak: 0,
    crashT: 0, treeCd: 0, steerVis: 0, tuck: false, skid: 0,
    bal: 0, balV: 0, balT: 0, // balance: 0 centred, +-1 is a fall
    hang: 0, // the uphill edge holding you across the slope: -1 (hill on your left) .. 1 (on your right)
    flex: 0, flexV: 0, press: 0, // board bend (0 flat, 1 loaded hard) and which end is pressed (1 nose: the end that was leading when you began, -1 tail)
    sinkD: 0, // metres the board (or your boots) are down in the snow
    onRock: false, walking: false, swim: false, swimT: 0, cold: 0, dip: 0, skim: 0, skimD: 0, walkT: 0, walkV: 0, setup: 0, railIn: 0, railSet: false, sideDown: false, endT: 0, pair: null, grabLock: 0, keyT: { up: 0, down: 0, left: 0, right: 0 }, grabDir: null, grabWas: null, pressLight: false, leanWait: heldKeys(), // on foot, board under your arm
    pressEnd: 0, pressT: 0, // which end is pressed (1 the leading one, -1 the trailing one) and for how long
    stop: 0, // hockey stop: -1 heel side (A) .. 1 toe side (D), how far the board is thrown across the line
    pipeAir: null, wallIn: 0, wallV: null, lipPop: 0, lipT: 0, // out of a halfpipe; speed along its walls; a pop on the way to its lip
    stall: null, wallT: 0, // hanging on a coping; seconds up on a wall ride
    gvy: null, // vertical speed over the snow last step (null just after landing)
    human: false, // the player: has to balance, and winds tricks up before the jump. The crew steer theirs in the air
  }
}

// input: {steer?, left, right, tuck, brake, jumpHeld, jumpPressed, pressF, pressB, halt}; the crew also use spinL, spinR.
// Returns events[].
//
// Model: the board has its own heading. Rolling onto an edge makes it carve (turn rate ~ speed/radius,
// capped by lateral grip); grip grows with edge angle, so a flat board drifts and a hard edge bites.
// Holding jump on the ground crouches, releasing pops (longer hold = bigger pop). Directions pressed during the crouch
// wind up a spin, flip, cork or rodeo that leaves with you: what you throw, and how fast, is settled before take-off.
// halt is your brake (a side and then W or S, or a button on a phone or gamepad): for you, brake is S, which presses the
// tail. For the crew brake just brakes.
// pressF/pressB stand on one end of the board; steering then swings it round (a butter).
export const STOP_YAW = 1.45 // radians the board swings across the line of travel in a hockey stop (about 83 degrees)
export const SINK_MAX = 0.6 // metres: how deep bottomless powder lets you settle
export const WALK_ENTER = 4 // m/s: you can only step off the board when you are barely moving
export const WALK_SPEED = 15 // m/s on firm level snow: on foot is for getting somewhere, so it is a sprint
export const BOOST_MAX = 30 // m/s: W pushes you along up to here, less and less as you near it

// Which end leads after a spin. rel: where the nose points relative to the heading. Past sideways the tail leads
// and you ride on switch; only what is left over (yawOff) eases out, so the board never swings itself back round.
function settleStance(p, rel) {
  const r = wrapPi(rel)
  p.switch = Math.abs(r) > Math.PI / 2
  p.yawOff = p.switch ? wrapPi(r - Math.PI) : r
}
// A carve bends your path instead of scrubbing it: as much of the speed as the edge holds comes round with the board.
// Speed is kept along the slope, not on the map: out of a steep fall line you carry all of it into the traverse.
function carveRound(p, dh, held, gx, gz) {
  if (!dh || held <= 0) return
  const m = Math.min(1, 1 / (Math.hypot(gx, gz) || 1)), along = () => Math.hypot(p.vx, p.vz, (p.vx * gx + p.vz * gz) * m)
  const c = Math.cos(dh * held), s = Math.sin(dh * held), was = along()
  const vx = p.vx * c - p.vz * s
  p.vz = p.vx * s + p.vz * c
  p.vx = vx
  const now = along()
  if (now > 0.5) { p.vx *= was / now; p.vz *= was / now }
}
const stanceYaw = (p) => (p.switch ? Math.PI : 0)

// W or S together with A or D on the snow: which went down first says what it is. On the nose or tail already and then a
// side is a butter; a side first, or both at once, is the brake. It stays what it was until one of them comes up.
// Just before a rail either order sets up the slide instead.
const TOGETHER = 0.1 // seconds
function stepPair(p, input, s, dt) {
  const end = !!input.tuck !== !!input.brake, side = Math.abs(s) > 0.4
  const near = p.railIn > 0 && p.railIn < SET_UP && p.butter === 0
  if (!side) p.railSet = false
  else if (near && (!p.sideDown || (end && !p.endT && p.pair !== 'brake'))) p.railSet = true
  if (!end || !side) p.pair = null
  else if (!p.pair) {
    const riding = p.grounded && !p.walking && !p.stall && !input.jumpHeld && p.charge === 0 && !p.railSet && Math.hypot(p.vx, p.vz) > 3
    p.pair = !riding ? 'none' : p.endT > TOGETHER ? 'butter' : 'brake'
  }
  p.sideDown = side
  p.endT = end ? p.endT + dt : 0
}

// ---------- the halfpipe ----------
// A wall that ends up nearly vertical cannot be ridden on the map: seen from above you hardly move while you shoot up it. So
// in the pipe everything about speed and heading is worked out on the snow itself, as if it were rolled out flat (unroll,
// by how much longer it is than the map there), and rolled up again to move. Speed is kept that way, up one wall and
// down it and up the next.
function unroll(p, { p: k }, by) {
  const turn = (x, z) => { const a = x * k.dx + z * k.dz, w = (-x * k.dz + z * k.dx) * by; return [k.dx * a - k.dz * w, k.dz * a + k.dx * w] }
  ;[p.vx, p.vz] = turn(p.vx, p.vz)
  const [hx, hz] = turn(Math.sin(p.h), -Math.cos(p.h))
  p.h += wrapPi(Math.atan2(hx, -hz) - p.h)
}
const wallGrad = ({ p: k, k: s, c, up }) => ({ gx: k.dx * up - (k.dz * s) / c, gz: k.dz * up + (k.dx * s) / c })
const PUMP = 0.62 // you push through the transitions as every pipe rider does: a wall costs you less than it gives back
const PUMP_IN = 0.4, PUSH_IN = 4.5, PUSH_MAX = 19 // with S held you pump: it costs less still, and you push speed out of the curve (m/s², up to m/s)
const PIPE_DRAG = 2.1 // and the firm snow, and all that edge, hold you to a speed you can ride
const LEAD = 1.15 // metres the board is out in front of you: when it is past the lip you are off, not when your feet get there
const STRAIGHT = 0.85 // radians (49 degrees) from the line of the pipe: from here on you are hitting the wall straight on
// Is this someone riding at a wall of the pipe, or on one? Then W and S are for the pipe, and no press or brake.
const onPipe = (p, P) => {
  if (!P || !(P.e > 0.3) || !p.grounded) return false
  const { dx, dz } = P.p, va = p.vx * dx + p.vz * dz, up = Math.abs(-p.vx * dz + p.vz * dx) * P.c, sp = Math.hypot(va, up)
  return sp > 4 && (Math.abs(P.k) > 0.1 || up > sp * 0.3)
}
// Over the lip from the deck: you tip in and ride down the wall, with the speed you had, not out into the middle of it.
function dropIn(p, x, z, cfg, events) {
  const P = pipeAt(x, z, cfg)
  if (!P || P.e < 0.3 || Math.abs(P.k) < 1) return false
  const { dx, dz } = P.p, side = Math.sign(P.w), va = p.vx * dx + p.vz * dz, inn = side * (p.vx * dz - p.vz * dx)
  if (inn <= 0 || inn > 13) return false
  const on = P.p.at(P.u + P.o.a, P.o.v + side * (P.lip - 0.06)), at = pipeAt(on.x, on.z, cfg)
  if (!at) return false
  const down = -side * Math.max(3.5, inn) / at.c
  Object.assign(p, { x: on.x, z: on.z, y: heightAt(on.x, on.z, cfg), vx: dx * va - dz * down, vz: dz * va + dx * down, gvy: null, wallIn: 0 })
  p.h = Math.atan2(p.vx, -p.vz)
  events.push({ type: 'dropIn' })
  return true
}
// Moves you along the snow of the pipe, or off its lip. False when an ordinary move will do.
// Hit a wall straight on with W held and you go out over the lip and land on the deck. Otherwise you come back in.
function ridePipe(p, P, pop, cfg, dt, events, input) {
  const { dx, dz } = P.p, va = p.vx * dx + p.vz * dz, vw = -p.vx * dz + p.vz * dx, side = Math.sign(vw), up = Math.abs(vw) * P.c
  const rising = side === Math.sign(P.w) && P.e > 0.3
  if (pop > 0) {
    // on your way up to the lip, and fast enough to get there, the pop goes into the air you get; otherwise it is only a hop
    if (rising && Math.abs(P.k) > 0.3 && up * up > 2 * PUMP * cfg.gravity * (P.deck - p.y)) { p.lipPop = pop; p.lipT = 1.2 }
    else {
      p.grounded = false
      p.vy = vw * P.k + va * P.up + pop / P.c
      const off = (-pop * P.k) / P.c - (rising ? vw * 0.7 : 0)
      p.vx += -dz * off
      p.vz += dx * off
      p.y += 0.03
      p.gvy = null
      launch(p, events, true)
      startThrow(p, cfg, pop, events)
      return true
    }
  }
  p.lipT = Math.max(0, (p.lipT || 0) - dt)
  const x = p.x + p.vx * dt, z = p.z + p.vz * dt, w = P.w + vw * dt
  // how squarely you came at this wall, taken where it begins to rise
  if (Math.abs(P.k) < 0.12) p.wallIn = Math.atan2(up, Math.abs(va))
  const lead = Math.abs(P.k) > 1.2 ? (LEAD * up) / (Math.hypot(up, va) || 1) : 0
  if (rising && (Math.abs(w) >= P.lip - 0.03 || P.deck - p.y - up * dt < lead)) {
    // out of the pipe: nearly straight up, and just enough back towards the middle to come down on the same wall
    const early = P.deck - p.y - up * dt > 0.1, lip = side * (early ? Math.min(P.lip - 0.04, Math.abs(w)) : P.lip - 0.04), on = P.p.at(P.u + P.o.a + va * dt, P.o.v + lip)
    const popped = p.lipT > 0, vy = (up * Math.abs(P.k)) / P.c + (popped ? p.lipPop : 0)
    p.x = on.x
    p.z = on.z
    p.y = early ? Math.max(p.y + vy * dt, heightAt(on.x, on.z, cfg)) + 0.02 : P.deck + 0.03
    const under = P.deck - p.y, atLip = Math.sqrt(Math.max(0, vy * vy - 2 * cfg.gravity * Math.max(0, under)))
    const exit = p.human && !popped && !!input.tuck && !input.jumpHeld && (p.wallIn || 0) > STRAIGHT && atLip > 0.5
    // out on to the deck you go no higher than you have to; back in, all of it goes up
    const go = exit ? Math.sqrt(Math.min(5, Math.max(3.4, atLip)) ** 2 + 2 * cfg.gravity * Math.max(0, under)) : vy
    const left = (go + Math.sqrt(Math.max(0, go * go + 2 * cfg.gravity * (exit ? -under : 1.8)))) / cfg.gravity
    const back = exit ? 0 : (-side * 1.05) / Math.max(0.5, left)
    p.vx = dx * va - dz * back
    p.vz = dz * va + dx * back
    p.vy = go + va * P.up
    p.grounded = false
    p.gvy = null
    p.wallV = null
    p.lipT = 0
    const lipAt = (px, pz) => P.p.ground(P.p.local(px, pz).a)
    launch(p, events, popped)
    // lean: how far you stand out from the wall. It is the wall's own angle as you leave it, and stays with you
    p.pipeAir = { P, side, left, all: left, lip: lipAt, high: 0, exit, out: exit ? Math.min(5, Math.max(3.8, up * 0.4)) : 0, va, turn: Math.atan2(up, va), lean: Math.atan(Math.abs(P.k)) }
    p.flipHeld = !popped
    startThrow(p, cfg, popped ? p.lipPop : undefined, events)
    return true
  }
  const next = pipeAt(x, z, cfg)
  if (!next) { unroll(p, P, P.c); return false } // over the end or out on to the deck, with all the speed you have
  p.x = x
  p.z = z
  p.y = heightAt(x, z, cfg)
  unroll(p, P, P.c / next.c)
  p.gvy = null
  return true
}

// In the air out of the pipe. The nose goes up the wall as you leave it, comes round level at the top and points back down
// the wall by the time you are on it again, as the arc you fly does. You stay lying out from the wall the whole way, so the
// lip goes by under your feet and not under your chin.
function airOut(p, o, dt) {
  const { dx, dz } = o.P.p, t = Math.min(1, 1 - o.left / o.all)
  o.left -= dt
  let a, w
  if (o.exit) {
    if (p.y > o.lip(p.x, p.z) + 0.12 && !o.over) { // over the lip: now out across the deck
      o.over = true
      p.vx = dx * o.va - dz * o.side * o.out
      p.vz = dz * o.va + dx * o.side * o.out
    }
    if (o.over) o.lean *= Math.exp(-7 * dt)
    a = Math.cos(o.turn)
    w = Math.sin(o.turn) * (o.over ? 1 : Math.cos(o.lean))
  } else {
    o.lean += (1.2 - o.lean) * Math.min(1, 1.5 * dt)
    const turn = o.turn * (1 - 2 * t * t * (3 - 2 * t))
    a = Math.cos(turn)
    w = Math.sin(turn) * Math.cos(o.lean)
  }
  w *= o.side
  const to = Math.atan2(dx * a - dz * w, -(dz * a + dx * w))
  p.h += wrapPi(to - p.h) * Math.min(1, 14 * dt)
}

export function stepPlayer(p, input, cfg, dt) {
  feet = p.y
  rocky = !p.grounded || p.onRock
  try {
    const events = step(p, input, cfg, dt)
    feet = p.y
    p.onRock = p.grounded && !p.grind && !p.stall && !p.swim && p.y - (boulderAt(p.x, p.z, cfg) ?? -Infinity) < 0.5
    return events
  } finally { feet = -Infinity; rocky = false }
}
function step(p, input, cfg, dt) {
  const events = []
  const G = cfg.gravity
  const wind = cfg.wind || { x: 0, z: 0 }
  p.downT = p.grounded ? (p.downT || 0) + dt : 0 // how long the board has been down
  p.crashT = Math.max(0, p.crashT - dt)
  p.slipT = Math.max(0, (p.slipT || 0) - dt)
  if (p.crashT > 0 && p.grounded) { // tumbling, you plough up the snow
    p.vx *= Math.exp(-1.3 * dt)
    p.vz *= Math.exp(-1.3 * dt)
  }
  p.treeCd = Math.max(0, p.treeCd - dt)
  p.yawOff *= Math.exp(-7 * dt)
  p.flipOff *= Math.exp(-7 * dt)
  p.corkOff *= Math.exp(-7 * dt)
  p.landDip *= Math.exp(-9 * dt)
  p.catchCd = Math.max(0, p.catchCd - dt)

  const control = p.crashT > 0 ? 0.3 : 1
  const lean0 = input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0)
  let lean = lean0 // before the crouch or a stop takes it over
  // the carve you set up with: it stays in your shoulders a moment while you crouch for the take-off
  if (p.grounded && !p.walking) {
    const set = p.edge * Math.min(1, Math.hypot(p.vx, p.vz) / 9)
    p.setup = input.jumpHeld ? (Math.abs(set) > Math.abs(p.setup || 0) ? set : (p.setup || 0) * Math.exp(-0.9 * dt)) : set
  }
  if (p.human) input = stepWind(p, input, dt)
  // about to slide on to a rail: a side pressed now sets up the slide, and does not carve you off the line or butter
  p.railIn = p.human && p.grounded && !p.walking && !p.stall && cfg.park ? railAhead(p, cfg) : 0
  const inPipe = p.human && cfg.park && p.grounded && !p.walking && !p.stall ? pipeAt(p.x, p.z, cfg) : null
  const wallKeys = onPipe(p, inPipe), pumping = wallKeys && !!input.brake && !input.jumpHeld // on the pipe W and S work the wall
  if (wallKeys) {
    p.pair = null
    p.endT = 0
    if (input.brake && !input.jumpHeld) input = { ...input, brake: false }
  } else if (p.human) stepPair(p, input, lean0, dt)
  if (!p.walking && !p.swim && !p.stall && !p.grind) pullToRail(p, lean0, cfg, dt)
  if (p.railSet && p.railIn > 0 && !input.jumpHeld && !input.halt) {
    lean = 0
    input = { ...input, steer: 0, left: false, right: false, set: Math.sign(lean0) }
  }
  if (p.pair === 'brake' && p.grounded && !input.jumpHeld) input = { ...input, halt: true }
  let steer = (input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0)) * control
  // on snow, for you: W and S press the nose and the tail (with A / D, a butter). Not with jump held: that is the preload.
  const leaning = p.human && !wallKeys && p.grounded && !input.jumpHeld && p.charge === 0 && !input.halt && Math.hypot(p.vx, p.vz) > (p.pressEnd ? 2.2 : 3) ? (input.tuck ? 1 : 0) - (input.brake ? 1 : 0) : 0
  if (p.grounded && !p.walking && !p.stall && (input.pressF || input.pressB || input.halt || (p.human ? p.pair === 'butter' : input.brake))) steer *= 0.12 // it swings the board or picks the edge instead
  // critically damped spring: smooth onset and release, no overshoot (buttery)
  p.edgeV = (p.edgeV || 0) + (95 * (steer - p.edge) - 19 * (p.edgeV || 0)) * dt
  p.edge += p.edgeV * dt
  p.edge = Math.max(-1, Math.min(1, p.edge))
  p.steerVis = p.edge
  p.tuck = !!input.tuck

  // board flex: a damped spring. Crouching and landing load the middle, rough snow buzzes it.
  const load = p.grounded ? p.charge * 1.5 + p.landDip * 2.2 + (p.chatter || 0) * 0.25 * Math.sin(p.balT * 47) : -0.15
  p.flexV += (160 * (load - p.flex) - 11 * p.flexV) * dt
  p.flex += p.flexV * dt
  p.balT += dt
  if (!p.grounded && !(p.grind && p.human)) {
    p.bal *= Math.exp(-4 * dt)
    p.balV *= Math.exp(-4 * dt)
  }
  if (!p.grounded || p.grind) {
    if (!p.grind) p.press *= Math.exp(-8 * dt)
    p.stop *= Math.exp(-10 * dt)
    p.sinkD *= Math.exp(-12 * dt)
  }

  if (p.swim) {
    stepSwim(p, input, cfg, dt, events)
    return events
  }
  if (p.cold > 0) p.cold = Math.max(0, p.cold - dt / 6) // out of the water, the ice on your goggles melts off
  if (p.walking) {
    stepWalk(p, input, cfg, dt, events)
    return events
  }

  if (p.stall) {
    stepStall(p, input, cfg, dt, events)
    return events
  }
  if (p.grind) {
    stepGrind(p, input, cfg, dt, events)
    return events
  }

  if (p.grounded) {
    const P = cfg.park ? pipeAt(p.x, p.z, cfg) : null
    if (P) unroll(p, P, P.c)
    const speed = Math.hypot(p.vx, p.vz)
    p.wallV = P ? speed : null
    // the curve of a wall turns the board for you: it follows where you are going
    if (P && speed > 2 && Math.abs(p.stop) < 0.1 && !p.pressEnd) {
      const d = wrapPi(Math.atan2(p.vx, -p.vz) - p.h)
      if (Math.abs(d) < 1.3) p.h += d * Math.min(1, 6 * dt) * Math.min(1, Math.abs(P.k) * 1.5)
    }
    const e = p.edge, ae = Math.abs(e)

    // carve: yaw rate follows speed/radius, limited by what the edge can hold; plus a low-speed pivot
    const carve = Math.min(speed / 8, (G * 1.35) / Math.max(speed, 4))
    const pivot = cfg.turnRate * (1 - Math.min(1, speed / 12)) * 0.9
    const dh = e * (carve + pivot) * dt
    p.h += dh

    const { gx, gz } = P ? wallGrad(P) : gradAt(p.x, p.z, cfg)
    p.fromX = p.x // where you last stood on the snow
    p.fromZ = p.z
    const sf = surfaceAt(p.x, p.z, gx, gz, cfg, cfg.fresh || 0, p.y)
    const sprm = surfaceParams(sf, speed)
    p.surf = sf
    p.surfP = sprm
    p.scrape = sprm.scrape
    // Open water, deep enough to matter. Lean back on the tail with speed and the board planes across it, throwing
    // water out both sides; anything else and you are in.
    // You can play on it too: butter the board round, or hop and spin and come back down on it. Both cost speed, a
    // butter four times what planing straight does and every landing a fifth of what you had, so the far bank has to
    // be near enough.
    p.wetT = sf.deep ? (p.wetT || 0) + dt : 0
    if (p.human && sf.deep && p.crashT > 0) return intoWater(p, events, speed) // slid in
    if (p.human && sf.deep) {
      let spd = speed
      const butter = Math.abs(p.butter) > 0.05, down = p.downT < SKIM_GRACE // just landed, or just ridden in
      if (p.skim && p.downT <= dt * 1.5) { // back down off a hop
        spd *= SKIM_HOP
        p.vx *= SKIM_HOP
        p.vz *= SKIM_HOP
        p.skimV = spd
        events.push({ type: 'skip', speed: spd })
      }
      const up = input.pressB || p.press < -0.35 || (p.skim && (down || input.jumpHeld || p.charge > 0 || (butter && Math.abs(p.press) > 0.35)))
      const drag = SKIM_DRAG * (butter ? SKIM_BUTTER : 1)
      if ((p.skim ? p.skimV * Math.exp(-drag * dt) : spd) > SKIM_MIN && up) {
        if (!p.skim) { events.push({ type: 'skim', on: true }); p.skimV = spd }
        // planing, nothing but the water slows you: pressing the tail does not drag as it does in snow
        p.skimV = Math.max(butter ? 0 : spd, p.skimV * Math.exp(-drag * dt))
        if (spd > 0.5 && spd !== p.skimV) { p.vx *= p.skimV / spd; p.vz *= p.skimV / spd }
        p.skim = (p.skim || 0) + dt
        p.skimD = (p.skimD || 0) + p.skimV * dt
      } else if (p.skim || p.wetT > SKIM_GRACE || spd < SKIM_MIN) { // a moment on the way in to get your weight back
        return intoWater(p, events, spd)
      }
    } else if (p.skim) {
      events.push({ type: 'skim', on: false, dist: p.skimD })
      p.skim = p.skimD = 0
    }
    // Soft snow lets the board settle in: knee deep in bottomless powder at a standstill, floating once speed
    // makes it plane. Being down in it holds you back, which is how you get stuck on a flat.
    p.sinkD += (sprm.settle * SINK_MAX * Math.max(0, 1 - speed / 13) - p.sinkD) * Math.min(1, 2.5 * dt)
    const k = G / (1 + gx * gx + gz * gz)
    if (p.crashT <= 0) carveRound(p, dh, Math.min(0.9, sprm.grip) * Math.min(1, ae * 1.6) * (1 - Math.abs(p.stop)), gx, gz)
    if (P) { // on a wall gravity pulls you along the snow by as much as it is steep, right up to vertical
      const down = (G * P.up) / (1 + P.up * P.up), rising = P.k * (-p.vx * P.p.dz + p.vz * P.p.dx) > 0
      const over = ((G * P.k) / P.c) * (rising ? (pumping ? PUMP_IN : PUMP) : 1)
      p.vx -= (P.p.dx * down - P.p.dz * over) * dt
      p.vz -= (P.p.dz * down + P.p.dx * over) * dt
      const now = Math.hypot(p.vx, p.vz)
      if (pumping && now < PUSH_MAX && Math.abs(P.k) > 0.1) { // pushing through the curve
        const k = 1 + (PUSH_IN * dt) / Math.max(1, now)
        p.vx *= k
        p.vz *= k
      }
    } else {
      // up a take-off you stand up into it, and keep more of your speed than a sack of flour would
      const ease = sf.groomed && cfg.park && p.vx * gx + p.vz * gz > 0 && inPark(p.x, p.z, cfg) ? 0.65 : 1
      p.vx -= gx * k * ease * dt
      p.vz -= gz * k * ease * dt
    }

    const fx = Math.sin(p.h), fz = -Math.cos(p.h), rx = Math.cos(p.h), rz = Math.sin(p.h)
    let fwd = p.vx * fx + p.vz * fz
    let lat = p.vx * rx + p.vz * rz
    // Hockey stop: the board is thrown across the line of travel and set on its uphill edge. Steering picks the
    // side (A heels, D toes); a plain brake picks the one you are already leaning to.
    // Your brake is a side and then W or S (see stepPair). S by itself is for the tail, but nearly stopped there is nothing to press against, so
    // there it just holds you.
    const braking = p.human ? input.halt || (input.brake && !leaning && !input.jumpHeld) : input.brake
    const stopIn = p.crashT > 0 || !braking ? 0 : Math.abs(lean) > 0.3 ? Math.sign(lean) : Math.sign(p.stop) || Math.sign(p.edge) || 1
    p.stop += (stopIn - p.stop) * Math.min(1, 12 * dt)
    if (!stopIn && Math.abs(p.stop) < 0.01) p.stop = 0
    const as = Math.abs(p.stop)
    // Across the hill you stand on the uphill edge without being told to: it holds you up against the slope, so you
    // run on sideways and give up only a little height. It lets go as you slow to a crawl, stop, or press.
    const steep = Math.hypot(gx, gz)
    const hangT = p.crashT > 0 || stopIn || (p.pressEnd && !p.pressLight) || steep < 0.02 ? 0 : ((gx * rx + gz * rz) / steep) * Math.min(1, steep / 0.25) * Math.min(1, speed / 7)
    p.hang += (hangT - p.hang) * Math.min(1, 10 * dt)
    const hold = Math.max(ae, 0.95 * Math.abs(p.hang))
    const gripRate = cfg.grip * (0.5 + 4 * hold * hold) * (1 - 0.55 * as) * sprm.grip
    const whole = Math.hypot(fwd, lat)
    lat *= Math.exp(-gripRate * dt)
    if (P && as < 0.1) { // a carved wall gives you back nearly all you put in
      const now = Math.hypot(fwd, lat), r = now > 0.1 ? (now + (whole - now) * 0.85) / now : 1
      fwd *= r
      lat *= r
    }
    // rough snow (crust, crud, thin cover) chatters the board and sometimes catches
    p.chatter = sprm.chatter * Math.min(1, speed / 18)
    if (sprm.chatter > 0 && speed > 4) {
      lat += (hash2(Math.floor(p.x * 2.3), Math.floor(p.z * 2.3), 77) - 0.5) * sprm.chatter * speed * 0.35 * dt * 8
    }
    if (sprm.catchRate > 0 && speed > 6 && p.catchCd <= 0 && hash2(Math.floor(p.x * 3.1), Math.floor(p.z * 3.1), 91) < sprm.catchRate * speed * dt) {
      fwd *= 0.82
      p.catchCd = 0.6
      events.push({ type: 'catch' })
    }
    p.skid = Math.max(Math.min(1, Math.abs(lat) / 6), as * Math.min(1, speed / 5))
    const sp = Math.hypot(fwd, lat)
    const kd = 0.0072 * (P ? PIPE_DRAG : 1) * (p.tuck ? 0.55 : 1)
    const glide = 1 - 0.55 * p.hang * p.hang * (1 - p.skid) * (1 - ae) // a clean edge set across the hill runs, it does not plough
    const f = p.skim ? Math.exp(-SKIM_DRAG * dt) : Math.max(0, 1 - ((kd * sp + 0.05 + sprm.drag) * glide + 0.06 * ae + as * 2.2 + p.skid * 0.12 + p.sinkD * 0.7) * dt) // planing, only the water slows you
    fwd *= f
    lat *= f
    if (as > 0 && sp > 0 && !p.skim) {
      // the edge bites: a steady pull that brings you to a dead stop and holds you on a steep face. Ice gives it little to bite.
      const k2 = Math.max(0, 1 - (as * 8.5 * Math.min(1.3, sprm.grip) * dt) / sp)
      fwd *= k2
      lat *= k2
    }

    // W drives you forward: a firm push from a standstill, so you are never stranded on a bench or in a hollow, easing
    // into a light one at speed. It is one steady pull with no strokes in it, so the view stays still.
    if (input.tuck && !stopIn && fwd < BOOST_MAX && fwd > -1.5 && p.crashT <= 0) {
      fwd += (1.5 * (1 - Math.max(0, fwd) / BOOST_MAX) + 2.8 * Math.min(1, Math.max(0, 1 - fwd / 7))) * dt
    }

    // presses and butters: stand on one end of the board, and swing the other round with the steering
    // W alone is a light one: it drives you on, and costs no speed and no balance until you swing the board round.
    const asked = (input.pressF ? 1 : 0) - (input.pressB ? 1 : 0)
    const byLean = asked || stopIn ? 0 : leaning
    const keyed = asked || byLean
    let swing = (input.spinR ? 1 : 0) - (input.spinL ? 1 : 0)
    const pressing = (keyed || swing) && speed > (p.pressEnd ? 2.2 : 3) && p.crashT <= 0
    if (pressing) {
      if ((asked || p.pair === 'butter') && p.charge === 0 && Math.abs(lean) > 0.25) swing = lean
      if (p.charge > 0 || (swing * p.butter > 0 && Math.abs(p.butter) >= TAU * 1.1)) swing = 0
      p.pressLight = byLean > 0 && !swing && p.butter === 0
      p.butter += swing * 5.5 * dt
      p.pressEnd = keyed || Math.sign(swing) || p.pressEnd
      p.pressT += dt
      // one end is dug in, and the base drags sideways as it comes round: it scrubs speed, more in soft snow
      const scrub = Math.exp(-(1.1 + 0.8 * sprm.soft) * (p.pressLight ? 0 : swing ? 1 : 0.12 + 0.5 * Math.abs(Math.sin(p.butter))) * dt)
      fwd *= scrub
      lat *= scrub
      p.skid = Math.max(p.skid, 0.7 * Math.max(Math.abs(swing), Math.abs(Math.sin(p.butter))))
    } else if (p.pressEnd) {
      const half = Math.round(p.butter / Math.PI)
      if (!p.pressLight && (half !== 0 || p.pressT > 0.7) && speed > 2 && p.crashT <= 0) events.push({ type: 'butter', half: Math.abs(half), time: p.pressT, end: p.pressEnd > 0 ? 'Nose' : 'Tail' })
      const was = p.switch
      settleStance(p, stanceYaw(p) + p.yawOff + p.butter)
      if (p.switch !== was) p.press *= -1 // the same tip of the board eases down, though the other one leads now
      p.butter = p.pressEnd = p.pressT = 0
      p.pressLight = false
    }

    p.vx = fx * fwd + rx * lat
    p.vz = fz * fwd + rz * lat

    // rolling back down tail first (a stall on a bank, a landing up a wall): the board stays as it is and you look
    // over the other shoulder and ride on, the other end leading
    if (fwd < -2 && -fwd > Math.abs(lat) && !stopIn && Math.abs(p.stop) < 0.2 && p.butter === 0 && p.crashT <= 0) {
      p.h = wrapPi(p.h + Math.PI)
      p.switch = !p.switch
      events.push({ type: 'fakie' })
    }

    p.press += (p.pressEnd - p.press) * Math.min(1, 9 * dt)
    stepBalance(p, lean * control, speed, as > 0.3 ? 0 : ae, p.pressEnd !== 0 && !p.pressLight, cfg, dt, events)

    // unstrap and walk: only from (nearly) a standstill
    if (input.walkPressed && p.crashT <= 0) {
      if (speed < WALK_ENTER) {
        Object.assign(p, { walking: true, walkV: 0, vx: 0, vz: 0, edge: 0, edgeV: 0, stop: 0, butter: 0, pressEnd: 0, pressT: 0, wind: null, charge: 0, skid: 0, bal: 0, balV: 0, press: 0 })
        events.push({ type: 'walk', on: true })
        return events
      }
      events.push({ type: 'walk', denied: true })
    }

    // crouch while jump is held, pop on release
    if (input.jumpHeld && p.crashT <= 0) p.charge = Math.min(0.6, p.charge + dt)
    let pop = 0
    if (!input.jumpHeld && p.charge > 0) {
      pop = popSpeed(p.charge, cfg)
      p.charge = 0
    }
    if (p.crashT > 0) p.charge = 0

    if (P) {
      unroll(p, P, 1 / P.c)
      if (ridePipe(p, P, pop, cfg, dt, events, input)) return events
    }
    if (hitWall(p, cfg, dt, events)) p.gvy = null
    const nx = p.x + p.vx * dt, nz = p.z + p.vz * dt
    if (!P && cfg.park && pop <= 0 && dropIn(p, nx, nz, cfg, events)) return events
    // a low rock in the way: up and over it
    const up = !P && pop <= 0 && speed > 3 && p.crashT <= 0 && !p.onRock ? overRock(p.x, p.y, p.z, p.vx, p.vz, cfg) : 0
    if (up) {
      Object.assign(p, { x: nx, z: nz, grounded: false, vy: up, gvy: null, y: Math.max(p.y + up * dt, heightAt(nx, nz, cfg)) })
      launch(p, events, false)
      p.flipHeld = true
      events.push({ type: 'overRock', speed })
      return events
    }
    const g2 = gradAt(p.x, p.z, cfg)
    const vyT = p.vx * g2.gx + p.vz * g2.gz
    // You leave the snow with the velocity you arrived with, not the slope of the drop you are going over: a
    // pillow or a cliff edge throws you out flat instead of pasting you down its face. (The cap keeps a near
    // vertical wall from firing you straight up.)
    // Just touched down, or off a wall: there is no velocity to have arrived with, so it is read off the snow behind you. (The slope
    // right here may already be that of the cliff in front.)
    const back = 0.4 / Math.max(speed, 0.1)
    if (p.gvy == null && speed > 2) p.gvy = (p.y - heightAt(p.x - p.vx * back, p.z - p.vz * back, cfg)) / back + G * dt
    const vyL = p.gvy == null ? vyT : Math.max(vyT, Math.min(p.gvy, 0.8 * speed) - G * dt)
    const expectY = p.y + vyL * dt
    const ground = heightAt(nx, nz, cfg)
    p.x = nx
    p.z = nz

    const on = p.crashT <= 0 && pop <= 0 && p.treeCd <= 0 ? railAt(nx, nz, cfg) : null
    if (on && startGrind(p, on, cfg, events, input, true)) return events
    if (pop > 0 && p.crashT <= 0) {
      p.grounded = false
      p.vy = vyL + pop
      p.gvy = null
      p.y = expectY + 0.02
      const lip = realAir(p, pop, cfg) ? lipKick(p, cfg) : 0
      p.vy += pop * LIP_BOOST * lip
      launch(p, events, true)
      aimLanding(p, cfg)
      p.flipHeld = false
      startThrow(p, cfg, pop, events)
    } else if (expectY > ground && fallsClear(nx, expectY, nz, p.vx, vyL, p.vz, p.butter ? 0.8 : LEG_REACH, cfg, dt)) {
      p.grounded = false
      p.vy = vyL
      p.y = expectY
      p.gvy = null
      launch(p, events, false)
      aimLanding(p, cfg)
      p.flipHeld = true
      if (p.wind) startThrow(p, cfg) // off a lip still crouched: what you wound up goes with you
      else if (p.human) startThrow(p, cfg)
    } else {
      p.gvy = (ground - p.y) / dt
      p.y = ground
    }
  } else {
    p.vy -= G * dt
    if (p.pipeAir) { // you come round in the air to drop back in the way you are going
      airOut(p, p.pipeAir, dt)
    } else if (!p.guided) {
      p.vx += wind.x * 0.06 * dt
      p.vz += wind.z * 0.06 * dt
    }
    hitWall(p, cfg, dt, events)
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.z += p.vz * dt
    p.airTime += dt
    // crouched for a jump when the snow dropped away: letting go just after the edge still pops
    if (p.charge > 0 && !input.jumpHeld) {
      if (p.airTime < LATE_POP) {
        const pop = popSpeed(p.charge, cfg)
        p.vy += pop
        aimLanding(p, cfg)
        p.flipHeld = false
        if (!p.throw) startThrow(p, cfg, pop, events)
        events.push({ type: 'launch', pop: true })
      }
      p.charge = 0
    }
    p.peak = Math.max(p.peak, p.y)
    if (p.pipeAir) p.pipeAir.high = Math.max(p.pipeAir.high, p.y - p.pipeAir.lip(p.x, p.z))
    // how long each direction has been down
    const down = { up: !!input.tuck || input.grabY > 0, down: !!input.brake || input.grabY < 0, left: !!input.left || input.grabX < 0, right: !!input.right || input.grabX > 0 }
    for (const k in down) p.keyT[k] = down[k] ? p.keyT[k] + dt : 0
    if (p.throw) stepThrow(p, p.human && input.jumpHeld && !p.holdover && !p.grabLock ? { ...input, tuck: false, brake: false, left: false, right: false, steer: 0 } : input, cfg, dt)
    else if (!p.human) p.spin += ((input.spinR ? 1 : 0) - (input.spinL ? 1 : 0)) * 7 * dt
    else if (!input.jumpHeld || p.grabLock) turnInAir(p, input, cfg) // (with jump held a direction is picking the grab)
    // thrown by a bump while tucking or braking: that is not asking for a flip until you press again
    if (!input.tuck && !input.brake) p.flipHeld = false
    if (!p.human && input.jumpPressed && p.grabTime > 0) p.grabSet = 1 - p.grabSet // (yours: see below)
    if (!input.jumpHeld) p.holdover = false
    if (input.jumpHeld && !p.holdover) {
      // First jump, then a direction picks the grab, and it is locked in until you let go of jump: from there the directions are
      // free to work the rotation. Whatever was already held before jump picks nothing until it is pressed again. With no
      // direction yet it is an Indy, for as long as you like. (A moment's grace lets two keys make a corner.)
      // Every grab starts afresh: a key still down from the last one is not part of it, and it is the plain grab of that
      // direction. Only the same direction twice running gives you the harder one from the second set.
      if (p.grabName === null) {
        p.grabLock = p.grabAim = 0
        p.grabOld = Object.fromEntries(Object.keys(down).map((k) => [k, p.human && p.keyT[k] > 0.1]))
      }
      for (const k in down) if (!down[k]) p.grabOld[k] = false
      p.grabTime += dt
      if (!p.grabLock) {
        const on = (k) => (down[k] && !p.grabOld[k] ? 1 : 0), ax = on('right') - on('left'), ay = on('up') - on('down')
        if (p.human) {
          p.grabDir = `${ax},${ay}`
          p.grabSet = p.grabWas?.dir === p.grabDir ? 1 - p.grabWas.set : 0
        }
        p.grabName = grabName(ax, ay, p.grabSet)
        if (ax || ay) p.grabAim += dt
        if (p.grabAim > 0.09) {
          p.grabLock = 1
          p.leanWait = heldKeys() // the key that picked it does nothing more until it is pressed again
        }
      }
      p.grabTimes[p.grabName] = (p.grabTimes[p.grabName] || 0) + dt
    } else {
      if (!p.human && !p.throw && !p.flipHeld) p.flip += ((input.tuck ? 1 : 0) - (input.brake ? 1 : 0)) * 5.5 * dt
      if (p.human && p.grabName !== null) { // let go: the controls are as they were before it
        p.grabWas = { dir: p.grabDir, set: p.grabSet }
        p.grabSet = p.grabLock = 0
        p.leanWait = heldKeys()
      }
      p.grabName = null
    }
    if (p.vy <= 2) {
      const rr = railAt(p.x, p.z, cfg)
      if (rr && p.treeCd <= 0 && startGrind(p, rr, cfg, events, input)) return events
    }
    const ground = heightAt(p.x, p.z, cfg)
    if (p.y <= ground) {
      const errSpin = nearestMultipleErr(p.spin, Math.PI)
      const errFlip = nearestMultipleErr(p.flip, TAU)
      const errCork = nearestMultipleErr(p.cork, TAU)
      const lg = gradAt(p.x, p.z, cfg)
      const ls = surfaceAt(p.x, p.z, lg.gx, lg.gz, cfg, cfg.fresh || 0, ground)
      const lp = surfaceParams(ls, Math.hypot(p.vx, p.vz))
      // what hurts is the speed into the snow, not the speed downward: landing on a steep face is soft.
      // (Clipping a rising bank after a short hop is no worse than riding into it, so it never counts for more.)
      const vn = (p.vx * lg.gx + p.vz * lg.gz - p.vy) / Math.hypot(lg.gx, 1, lg.gz)
      // back on to the wall of a pipe: what you fell with you ride on with
      const P = cfg.park ? pipeAt(p.x, p.z, cfg) : null
      const impact = Math.min(-p.vy, vn) * (1 - 0.45 * lp.landSoft + 0.18 * ls.hard)
      const clean = errSpin < (p.human && p.guided ? 1.05 : 0.8) && errFlip < 0.9 && errCork < 0.9 && impact < 30
      const ev = {
        type: 'land', airTime: p.airTime, spin: p.spin, flip: p.flip, cork: p.cork, rodeo: p.rodeo, back: p.corkWay < 0, clean, impact,
        grab: p.airTime > 0 && (p.grabTime / p.airTime > 0.4 || p.grabTime > 0.6), // held for a good part of it, or long enough by any count off a big jump
        grabName: bestGrab(p), surface: ls.kind,
        drop: Math.max(0, p.peak - ground),
        road: !!cfg.park && p.airTime > 0.45 && p.fromX !== undefined && clearedRoad(p.fromX, p.fromZ, p.x, p.z, cfg), // right over a road
        out: !!p.pipeAir?.exit, // over the lip and on to the deck
        pipe: p.pipeAir && !p.pipeAir.exit ? Math.max(0, p.pipeAir.high) : 0, // metres out of the pipe
      }
      if (P) {
        const { dx, dz } = P.p, va = p.vx * dx + p.vz * dz, vw = -p.vx * dz + p.vz * dx
        const on = (vw + (p.vy - va * P.up) * P.k) / (P.c * P.c)
        p.vx = dx * va - dz * on
        p.vz = dz * va + dx * on
      }
      if (p.pipeAir?.exit && !P) { // down on the deck: you turn along it, or you would be off its far side
        const { dx, dz } = p.pipeAir.P.p, v = Math.max(6, Math.hypot(p.vx, p.vz) * 0.95)
        p.vx = v * dx
        p.vz = v * dz
      }
      if (p.human && ls.deep && (!clean || p.crashT > 0)) { // off a cliff, upside down, however: deep water takes it
        p.y = ground
        return intoWater(p, events, Math.hypot(p.vx, p.vy, p.vz), Math.max(0, p.peak - ground))
      }
      p.pipeAir = null
      p.y = ground
      p.vy = 0
      p.grounded = true
      p.landDip = Math.min(0.45, Math.max(0, impact) * 0.018)
      p.sinkD = Math.min(SINK_MAX, lp.settle * Math.max(0, impact) * 0.03) // you punch into powder
      const sp = Math.hypot(p.vx, p.vz)
      if (sp > 0) {
        const keep = Math.max(0.8, 1 - Math.max(0, impact) * 0.004)
        p.vx *= keep
        p.vz *= keep
      }
      const oldH = p.h
      // a short hop with no spin lands as it left, still in the same turn; anything bigger lines up with where you are going
      if (Math.hypot(p.vx, p.vz) > 2 && (p.airTime > 0.35 || Math.abs(p.spin) > 0.3)) p.h = Math.atan2(p.vx, -p.vz)
      settleStance(p, oldH + stanceYaw(p) + p.yawOff + p.spin - p.h)
      p.flipOff = wrapPi(p.flip)
      endCork(p)
      if (!clean) wipe(p, 1.5, 0.6, Math.sign(p.spin || p.corkDir || 0), errFlip > 0.9 && wrapPi(p.flip) > 0 ? -1 : 1)
      p.spin = 0
      p.flip = 0
      p.grabTimes = {}
      p.grabName = null
      events.push(ev)
    }
  }

  if (cfg.park) parkContact(p, cfg, dt, events)
  if (p.freeT > 0) shuffleOut(p, input, cfg, dt)
  const off = p.y - heightAt(p.x, p.z, cfg)
  if (off < 4) {
    const t = treeHit(p.x, p.z, 0.45, cfg)
    if (t) knock(p, t, 0.45 + trunkOf(t), 0.2, 'TREE!', cfg, dt, events)
    const r = p.onRock ? null : rockInWay(p.x, p.y, p.z, 0.45, cfg)
    if (r) knock(p, r, 0.45 + rockReach(r, p.x - r.x, p.z - r.z), 0.25, 'ROCK!', cfg, dt, events, ROCK_IN)
    const b = cfg.resort?.solid?.(p.x, p.z, 0.45) // a lift tower, a power pole or a chalet
    if (b && !(b.house && overHouse(b.house, p.y, cfg))) knock(p, b, 0.45 + b.r, 0.2, b.what, cfg, dt, events)
    const pot = cfg.resort ? chimneyHit(p.x, p.z, p.y, 0.45, cfg) : null
    if (pot) knock(p, pot, 0.45 + pot.r, 0.2, pot.what, cfg, dt, events)
  }
  const wall = keepOut(p, cfg)
  if (wall) {
    const into = -(p.vx * wall.nx + p.vz * wall.nz)
    if (into > 0) slip(p, wall.nx, wall.nz, into, cfg, dt)
    if (into > 9 && p.crashT <= 0) {
      wipe(p, 1.2, 0.3)
      events.push({ type: 'tree', what: wall.what })
    }
  }
  return events
}

// Solid is solid, also in the moments after a crash when nothing knocks you down again: you are set back outside a
// boulder, a cave wall or an ice fall. Returns which way out you were pushed.
function keepOut(p, cfg) {
  const ground = heightAt(p.x, p.z, cfg)
  let out = null
  const r = p.y - ground < 4 && !p.onRock ? rockInWay(p.x, p.y, p.z, 0.4, cfg) : null
  if (r) {
    const dx = p.x - r.x, dz = p.z - r.z, d = Math.hypot(dx, dz) || 1
    out = { nx: dx / d, nz: dz / d, d: rockReach(r, dx, dz) + 0.42 - d, what: 'ROCK!' }
  } else {
    out = propHit(p.x, p.y, p.z, cfg)
    if (out) out.what = 'ROCK WALL!'
  }
  if (!out) return null
  const step = Math.min(out.d, 0.7)
  p.x += out.nx * step
  p.z += out.nz * step
  const y = heightAt(p.x, p.z, cfg)
  if (p.grounded || p.y < y) p.y = y
  p.gvy = null
  return out
}

// On foot with the board under your arm. A/D turn, W runs, S backs up. Deep snow and climbing are slower, a face
// In you go. drop: metres you fell.
function intoWater(p, events, speed, drop = 0) {
  events.push({ type: 'dunk', speed, skim: p.skimD || 0, drop })
  endCork(p)
  Object.assign(p, {
    swim: true, walking: false, skim: 0, skimD: 0, vx: p.vx * 0.35, vz: p.vz * 0.35, vy: 0, dropV: 0, grounded: true, edge: 0, edgeV: 0, stop: 0, butter: 0, pressEnd: 0, pressT: 0, press: 0,
    charge: 0, skid: 0, bal: 0, balV: 0, wind: null, crashT: 0, spin: 0, flip: 0, flipOff: 0, corkOff: 0, grabTimes: {}, grabName: null, grabTime: 0, pipeAir: null, landDip: 0, sinkD: 0,
  })
  return events
}
// In the water. What speed you had dies in a board length, the cold closes in on your view (p.cold 0..1), and the only
// way on is out: you let the board go and W swims the way you face, as fast as you would run, A and D turn. On the bank you
// are on foot, and have a board again.
export const SKIM_MIN = 6, SKIM_DRAG = 0.12, SWIM_SPEED = 14, SKIM_GRACE = 0.3, SKIM_BUTTER = 4, SKIM_HOP = 0.8
function stepSwim(p, input, cfg, dt, events) {
  const steer = input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0)
  p.h += steer * 2.4 * dt
  const move = input.tuck ? 1 : input.brake ? -0.5 : 0, k = 1 - Math.exp(-4 * dt)
  p.vx += (Math.sin(p.h) * move * SWIM_SPEED - p.vx) * k
  p.vz += (-Math.cos(p.h) * move * SWIM_SPEED - p.vz) * k
  p.x += p.vx * dt
  p.z += p.vz * dt
  keepOut(p, cfg)
  const { gx, gz } = gradAt(p.x, p.z, cfg), sf = surfaceAt(p.x, p.z, gx, gz, cfg, cfg.fresh || 0, p.y)
  p.surf = sf
  p.surfP = surfaceParams(sf, 0)
  p.swimT = (p.swimT || 0) + dt
  p.cold = Math.min(1, (p.cold || 0) + dt / 5)
  const wet = sf.pond || sf.river
  p.dip = (p.dip || 0) + ((wet ? 0.85 : 0) - (p.dip || 0)) * Math.min(1, 4 * dt) // chest deep
  p.y = heightAt(p.x, p.z, cfg) - p.dip
  p.vy = 0
  p.grounded = true
  if (!wet) { // the bank
    Object.assign(p, { swim: false, swimT: 0, dip: 0, walking: true, walkV: Math.max(0, move) * Math.hypot(p.vx, p.vz), vx: 0, vz: 0, y: heightAt(p.x, p.z, cfg) }) // and run on
    events.push({ type: 'ashore' })
  }
}

// steeper than about 55 degrees cannot be climbed, trees and boulders are in the way. The walk key straps you
// back in, facing the way you are looking.
function stepWalk(p, input, cfg, dt, events) {
  const steer = input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0)
  p.h += steer * 2.4 * dt
  const { gx, gz } = gradAt(p.x, p.z, cfg)
  const sf = surfaceAt(p.x, p.z, gx, gz, cfg, cfg.fresh || 0, p.y)
  const sprm = surfaceParams(sf, 0)
  p.surf = sf
  p.surfP = sprm
  p.sinkD += (sprm.settle * SINK_MAX * 0.8 - p.sinkD) * Math.min(1, 4 * dt) // post-holing
  if (p.human && sf.deep && p.y - heightAt(p.x, p.z, cfg) < 0.9) { // walked off the bank, or off a cliff over it
    intoWater(p, events, p.dropV || 0, (p.dropV || 0) ** 2 / (2 * cfg.gravity))
    return
  }
  const move = (input.tuck ? 1 : 0) - (input.brake ? 1 : 0)
  let fx = Math.sin(p.h) * move, fz = -Math.cos(p.h) * move
  const rise = gx * fx + gz * fz // how steeply the way you are going climbs
  const want = move === 0 || rise > 1.45 ? 0 : (move > 0 ? WALK_SPEED : WALK_SPEED * 0.5) * (1 - 0.3 * sprm.soft) * Math.min(1.2, Math.max(0.45, 1 - rise * 0.45))
  p.walkV = want ? p.walkV + (want - p.walkV) * Math.min(1, 9 * dt) : 0
  let sp = p.walkV
  // round a tree or a boulder rather than dead against it
  const shut = (x, z) => treeHit(x, z, 0.4, cfg) || rockHit(x, z, 0.4, cfg)
  if (sp > 0 && shut(p.x + fx * sp * dt, p.z + fz * sp * dt)) {
    const way = [0.7, -0.7, 1.4, -1.4].find((a) => {
      const c = Math.cos(a), s = Math.sin(a), x = fx * c - fz * s, z = fx * s + fz * c
      return !shut(p.x + x * sp * 0.6 * dt, p.z + z * sp * 0.6 * dt) && gx * x + gz * z < 1.45
    })
    if (way === undefined) sp = p.walkV = 0
    else {
      const c = Math.cos(way), s = Math.sin(way), x = fx * c - fz * s
      fz = fx * s + fz * c
      fx = x
      sp *= 0.6
    }
  }
  p.x += fx * sp * dt
  p.z += fz * sp * dt
  const ground = heightAt(p.x, p.z, cfg)
  if (p.y - ground > 0.9) { // walked off the edge of a roof
    p.dropV = (p.dropV || 0) + cfg.gravity * dt
    p.y = Math.max(ground, p.y - p.dropV * dt)
  } else {
    p.dropV = 0
    p.y = ground
  }
  if (!p.dropV) keepOut(p, cfg)
  p.vx = fx * sp
  p.vz = fz * sp
  p.vy = 0
  p.grounded = true
  p.walkT += Math.min(sp, 4.5) * dt // steps get longer, not faster
  if (input.walkPressed) {
    Object.assign(p, { walking: false, switch: false, yawOff: 0, vx: 0, vz: 0, gvy: null })
    events.push({ type: 'walk', on: false })
  }
}

// Balance. The dot goes where your steering pushes it, and you keep it near the middle. Ordinary riding looks after
// itself; it only comes into play when you ask for too much: a hard edge held at speed tips you into the turn until
// you ease off, and flat out the board starts to hunt from side to side. A press puts all your weight over one end.
// Past +-1 it is a fall.
export function stepBalance(p, steer, speed, ae, pressing, cfg, dt, events) {
  const B = cfg.balance ?? 0
  if (!p.human || B <= 0 || p.crashT > 0) {
    p.bal *= Math.exp(-6 * dt)
    p.balV *= Math.exp(-6 * dt)
    return
  }
  const fast = Math.min(1.5, Math.max(0, (speed - 21) / 16)) // starts near 76 km/h
  const sharp = pressing ? 0 : (Math.max(0, ae - 0.7) / 0.3) * Math.min(1.3, Math.max(0, (speed - 13) / 13)) // a full edge above 47 km/h
  const ride = Math.pow(fast, 1.4) * (p.tuck ? 0.45 : 0.9) * (1 + (p.chatter || 0))
  const press = pressing ? 0.55 + speed / 30 : 0
  const inst = B * (ride + press)
  const t = p.balT
  const gust = Math.sin(t * 2.3 + 1) * 0.6 + Math.sin(t * 5.1) * 0.3 + Math.sin(t * 9.7 + 2) * 0.2
  const acc = inst * 9 * p.bal // it runs away once it starts
    + gust * B * (ride * 5 + press * 2.2) // what knocks it off centre
    - 7 * (1 - Math.min(0.9, inst)) * p.bal // the rider's own reflexes, weaker the harder it gets
    - 3.2 * p.balV
    + Math.sign(p.edge) * sharp * B * 17
    + steer * (pressing ? 2.6 : Math.min(1, ride) * 3)
  p.balV += acc * dt
  p.bal += p.balV * dt
  if (Math.abs(p.bal) >= 1) fall(p, pressing || sharp > 0.5 ? 'WASHED OUT' : 'CAUGHT AN EDGE', events)
}
// Down you go. T: seconds down at a crawl, longer the faster you went; keep: how much of your speed you slide on with; side and over:
// which way it throws you. p.fall says how it began, for whoever draws it (tumble.js).
function wipe(p, T, keep, side = 0, over = 1) {
  const speed = Math.hypot(p.vx, p.vz)
  p.crashT = T + Math.min(1, speed / 26)
  p.fall = { n: (p.fall?.n || 0) + 1, speed, side, over, h: speed > 0.5 ? Math.atan2(p.vx, -p.vz) : p.h }
  p.vx *= keep
  p.vz *= keep
}
function fall(p, what, events) {
  const side = Math.sign(p.bal)
  p.bal = p.balV = 0
  wipe(p, 1.3, 0.65, side)
  p.butter = p.pressEnd = p.pressT = 0
  p.wind = null
  events.push({ type: 'tree', what })
}

// Seconds until you meet the snow again, falling free from here.
export function airLeft(p, cfg) {
  let y = p.y, vy = p.vy
  const s = 0.04
  for (let t = s; t < 3; t += s) {
    vy -= cfg.gravity * s
    y += vy * s
    if (y <= heightAt(p.x + p.vx * t, p.z + p.vz * t, cfg)) return t
  }
  return 3
}
// Popping off the snow with your legs: a tap is a hop, a full crouch about 3 ft (0.9 m) over the snow, whatever the
// gravity is set to. Everything bigger comes from the ground: a lip throws you, and a pop timed on it adds to that.
const POP_LOW = 0.12, POP_HIGH = 0.88 // metres
const LIP_BOOST = 0.3 // up to this much more pop off a lip that kicks
export const popSpeed = (charge, cfg) => Math.sqrt(2 * cfg.gravity * (POP_LOW + (POP_HIGH - POP_LOW) * Math.min(1, charge / 0.5)))
// Is there more air here than your own legs give you: a jump, a drop, a roll-over? Asked just after leaving the snow.
const realAir = (p, pop, cfg) => airLeft(p, cfg) - (2 * pop) / cfg.gravity > 0.3
// 0..1: how much steeper the take-off is than the way up to it
function lipKick(p, cfg) {
  const sp = Math.hypot(p.vx, p.vz) || 1
  const h = (back) => heightAt(p.x - (p.vx / sp) * back, p.z - (p.vz / sp) * back, cfg)
  const near = h(0.8), mid = h(2.3), far = h(8) // from just behind you: the lip itself may be under you already
  return Math.max(0, Math.min(1, ((near - mid) / 1.5 - (mid - far) / 5.7) / 0.3))
}
// Three things make the rotation you leave the snow with: how hard it was wound up in the crouch, the carve you rode into
// the take-off (it adds to a spin the same way, and is a spin by itself on a proper jump), and a butter still going round.
// Then it carries on until you land, as anything turning in the air does.
// pop: the part of the take-off that was your own legs. On those alone there is only time for a spin (a 360 from a full
// crouch) and a quick front flip, asked for and wound right up; a back flip, cork or rodeo needs a jump or a drop.
const CARVED = 0.45 // how hard a carve has to be before it turns you by itself
export function startThrow(p, cfg, pop = 0, events = null) {
  const carve = p.human ? p.setup || 0 : 0
  let w = p.wind || (p.human && p.spin ? { kind: 'spin', dir: Math.sign(p.spin), way: 1, amt: 0 } : null) // a butter carries on round
  p.wind = null
  const air = airLeft(p, cfg)
  if (!w && Math.abs(carve) > CARVED && air > 0.7 && realAir(p, pop, cfg)) w = { kind: 'spin', dir: Math.sign(carve), way: 1, amt: 0 }
  if (!w) return false
  if (w.kind !== 'spin' && !realAir(p, pop, cfg) && (w.kind !== 'flip' || w.way < 0 || w.amt < 0.55 || !w.asked)) {
    if (p.human && w.asked) events?.push({ type: 'nojump', what: w.kind !== 'flip' ? w.kind[0].toUpperCase() + w.kind.slice(1) : w.way < 0 ? 'Back flip' : '' })
    if (w.kind === 'flip') return false
    w = { ...w, kind: 'spin', way: 1 } // no room to go upside down, but you still turned your shoulders
  }
  if (w.kind !== 'flip') w = { ...w, amt: w.amt + 0.35 * Math.max(0, carve * w.dir) }
  const off = w.kind === 'cork' || w.kind === 'rodeo', unit = unitOf(w.kind)
  const plan = throwTurns(w, air)
  if (!plan) return false
  p.throw = { field: off ? 'cork' : w.kind, sign: off ? 1 : w.kind === 'spin' ? w.dir : w.way, unit, rate: plan.rate, lean: 1, trim: 1, left: air, look: 0 }
  if (off) {
    p.corkDir = w.dir
    p.corkWay = w.way
    p.rodeo = w.kind === 'rodeo'
  }
  return true
}
export function startCork(p, cfg) {
  p.wind = { kind: 'cork', dir: p.corkDir, way: 1, amt: 0.2 }
  return startThrow(p, cfg)
}
// The turn has momentum: nothing in the air stops it. A or D, whichever way you are spinning, speeds it up, and the other
// slows it down (corks and rodeos too); a straight flip has no side, so there W speeds it up and S slows it down. That is how
// you put it down where you want. Hands off, you spot the landing and ease it a little faster or slower so that it
// comes round to one.
const PULL_IN = 1.55, OPEN_OUT = 0.45
// Which directions are pressed in the air: not the ones still down from before.
function airKeys(p, input) {
  const s = input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0), w = p.leanWait
  const now = { up: !!input.tuck, down: !!input.brake, left: s < -0.4, right: s > 0.4 }
  for (const k in now) if (!now[k]) w[k] = false
  return (k) => (now[k] && !w[k] ? 1 : 0)
}
// Left the snow without any turn? Your shoulders can still start a small one: A or D swings the board round, enough for a
// 180 by the time you are down. Pressing it again speeds it up like any other spin. Just before a rail it is the slide instead.
const TWIST = [2.2, 6.5] // rad/s: the slowest and the quickest it goes
const SHORT_AIR = 0.4 // seconds: with less left than this you could not get it round
function turnInAir(p, input, cfg) {
  const on = airKeys(p, input), way = on('right') - on('left')
  if (!way) return
  const rail = railBelow(p, cfg), left = airLeft(p, cfg)
  if ((rail && rail.t < SET_UP) || left < SHORT_AIR) return
  p.throw = { field: 'spin', sign: way, unit: Math.PI, rate: Math.max(TWIST[0], Math.min(TWIST[1], Math.PI / Math.min(left, rail?.t ?? 9))), lean: 1, trim: 1, left, look: 0 }
  p.leanWait[way > 0 ? 'right' : 'left'] = true
}
// the rail or box you are about to come down on, if you are being helped on to it: { t: seconds }
const railBelow = (p, cfg) => (p.human && cfg.park && (cfg.assist ?? 0) > 0 && p.treeCd <= 0 ? railAimed(p, p.vx, p.vz, p.vy, cfg) : null)
function stepThrow(p, input, cfg, dt) {
  const t = p.throw, on = airKeys(p, input)
  const way = t.field === 'spin' ? t.sign : p.corkDir
  const lean = !p.human ? 0 : t.field === 'flip' ? on('up') - on('down') : (on('right') - on('left')) * way
  t.lean += ((lean > 0 ? PULL_IN : lean < 0 ? OPEN_OUT : 1) - t.lean) * Math.min(1, 9 * dt)
  t.left -= dt
  if ((t.look -= dt) <= 0) {
    t.look = 0.06
    const rail = t.field === 'spin' ? railBelow(p, cfg) : null // on metal you can come down along it or across it
    t.left = rail ? rail.t : airLeft(p, cfg)
    t.to = rail ? Math.PI / 2 : t.unit
  }
  let trim = 1
  if (!lean && t.left > 0.04) {
    const at = p[t.field] * t.sign, to = t.to || t.unit, end = Math.round((at + t.rate * t.left) / to) * to
    trim = Math.max(0.55, Math.min(1.5, (end - at) / (t.rate * t.left)))
  } else if (!lean) trim = t.trim
  t.trim += (trim - t.trim) * Math.min(1, 14 * dt)
  p[t.field] += t.sign * t.rate * t.lean * t.trim * dt
}
function endCork(p) {
  p.corkOff = wrapPi(p.cork)
  p.cork = 0
  p.throw = null
}
// The tilted axis a cork or a rodeo goes round, as [along the heading, to the right, up], turning by minus the angle.
// A cork is mostly a spin with a dipped shoulder, a rodeo mostly a flip.
export function corkAxisOf(p) {
  const [f, r, u] = p.rodeo ? [0.12, 0.8, 0.58] : [0.7, 0.3, 0.64]
  return [f * p.corkDir, r * p.corkWay, u * p.corkDir]
}

// Nothing holds you to the snow but gravity. When it drops away faster than you fall, you are in the air. The knees
// soak up ripples, so it only counts if the free fall from here opens a real gap before it meets the snow again.
// Judged over time and not per step, so it is the same at any frame rate.
const LEG_REACH = 0.4 // metres
const LATE_POP = 0.15 // seconds
function fallsClear(x, y, z, vx, vy, vz, reach, cfg, dt) {
  for (let t = dt; t < 0.6; t += 0.07) {
    const gap = y + vy * t - 0.5 * cfg.gravity * t * (t + dt) - heightAt(x + vx * t, z + vz * t, cfg)
    if (gap > reach) return true
    if (gap < 0) return false
  }
  return false
}

// Riding help. Off the lip of a park jump you are lined up with its landing: the way you go and the arc are set there and then,
// by a little, so that you come down on the slope rather than on the deck, off the side or past the end. After that it is a
// free flight like any other. Too slow to make it and you still come up short.
export function aimLanding(p, cfg) {
  p.guided = false
  const help = cfg.assist ?? 0, at = help > 0 && cfg.park ? landingOf(p.x, p.z, cfg) : null
  if (!at) return
  const { dx, dz } = at.p, va = p.vx * dx + p.vz * dz, vw = -p.vx * dz + p.vz * dx
  if (va < 6) return
  const G = cfg.gravity, t0 = airLeft(p, cfg), u0 = at.u + va * t0, w0 = at.w + vw * t0
  const [u1, w1] = at.land.aim(u0, w0)
  const far = (u1 - at.u) / (u0 - at.u)
  if (far > 2.3) return // nowhere near fast enough
  const end = at.p.at(at.land.a + u1, at.land.v + w1), y1 = heightAt(end.x, end.z, cfg)
  let k = Math.max(0.82, Math.min(1.25, Math.pow(far, 0.6))), best = null
  for (let i = 0; i < 14 && !best; i++, k *= 0.96) { // a higher arc until it clears the knuckle
    const t = (u1 - at.u) / (va * k), vy = (y1 - p.y) / t + (G * t) / 2, w = (w1 - at.w) / t, vx = dx * va * k - dz * w, vz = dz * va * k + dx * w
    if (vy < p.vy - 1.5) continue // never pressed down on to it
    let clear = true
    for (let s = 0.1; s < t - 0.12 && clear; s += 0.06) clear = p.y + vy * s - (G * s * s) / 2 > heightAt(p.x + vx * s, p.z + vz * s, cfg)
    if (clear) best = { vx, vy, vz }
  }
  if (!best || best.vy > p.vy + 7.5) return
  p.vx += (best.vx - p.vx) * help
  p.vy += (best.vy - p.vy) * help
  p.vz += (best.vz - p.vz) * help
  p.guided = true
}
// And heading for a rail or a box, near enough, you are drawn on to the line of it, on the snow and in the air. Steering
// anywhere else always wins.
const PULL = 13 // m/s2 sideways
function pullToRail(p, lean, cfg, dt) {
  const help = cfg.assist ?? 0
  if (!p.human || help <= 0 || !cfg.park || p.crashT > 0 || p.treeCd > 0) return
  const q = railAimed(p, p.vx, p.vz, p.grounded ? null : p.vy, cfg)
  if (!q) return
  if (p.grounded && Math.abs(lean) > 0.3 && !(p.railIn > 0) && Math.sign(lean) !== Math.sign(q.off)) return
  const { dx, dz } = q.p, vw = -p.vx * dz + p.vz * dx
  const by = Math.max(-PULL * dt, Math.min(PULL * dt, q.off / Math.max(q.t, 0.12) - vw)) * help
  const was = Math.atan2(p.vx, -p.vz), sp = Math.hypot(p.vx, p.vz)
  p.vx -= dz * by
  p.vz += dx * by
  if (p.grounded) { // the board comes round with you, at the same speed
    const k = sp / Math.hypot(p.vx, p.vz)
    p.vx *= k
    p.vz *= k
    p.h += wrapPi(Math.atan2(p.vx, -p.vz) - was)
  }
}
function launch(p, events, pop) {
  p.guided = false
  p.cork = p.corkOff = p.grabSet = p.grabLock = 0
  p.grabWas = null
  p.throw = null
  p.holdover = p.charge > 0
  p.leanWait = heldKeys() // what is still held from the take-off is not steering the air
  p.grabTimes = {}
  p.airTime = 0
  p.grabTime = 0
  p.spin = p.butter // a butter can roll into an air spin
  p.butter = p.pressEnd = p.pressT = 0
  p.flip = 0
  p.peak = p.y
  events.push({ type: 'launch', pop })
}

// Sheer rock is a wall, not a ramp. Heading into one, you lose the speed that points at it and slide along; hard enough
// and it is a crash. (The halfpipe is meant to be ridden up.)
const SHEER = 2.4 // about 67 degrees
function hitWall(p, cfg, dt, events) {
  const sp = Math.hypot(p.vx, p.vz)
  if (sp < 0.5) return false
  const reach = Math.max(sp * dt, 0.35), x = p.x + (p.vx / sp) * reach, z = p.z + (p.vz / sp) * reach
  if (heightAt(x, z, cfg) - p.y < SHEER * reach || inPark(p.x, p.z, cfg)) return false
  const { gx, gz } = gradAt(x, z, cfg), g = Math.hypot(gx, gz)
  const into = g > SHEER * 0.8 ? (p.vx * gx + p.vz * gz) / g : 0
  if (into <= 0) return false
  p.vx -= (gx / g) * into * 1.15
  p.vz -= (gz / g) * into * 1.15
  if (into > 9 && p.crashT <= 0) {
    wipe(p, 1.2, 0.3)
    events.push({ type: 'tree', what: 'ROCK WALL!' })
  }
  return true
}

// Riding into something solid. It takes real speed, straight at it, to knock you down. Slower than that, or only
// brushing it, or still getting up from the last one, it just turns you aside: you never go down twice against one tree.
export const CRASH_IN = 7.5 // m/s into it (27 km/h)
export const ROCK_IN = 3.5 // a rock gives way to nobody (13 km/h)
function knock(p, o, reach, keep, what, cfg, dt, events, hard = CRASH_IN) {
  const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz)
  const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0
  const into = -(p.vx * nx + p.vz * nz), out = Math.max(0, reach + 0.02 - d)
  if (into >= hard && p.crashT <= 0) {
    p.x += nx * Math.max(out, 0.8)
    p.z += nz * Math.max(out, 0.8)
    wipe(p, 1.2, 1, Math.sign(nx * Math.cos(p.h) + nz * Math.sin(p.h)))
    // what is left of your speed goes past it, not on into it
    p.vx = (p.vx + nx * into) * keep + nx * 0.8
    p.vz = (p.vz + nz * into) * keep + nz * 0.8
    p.treeCd = 0.7
    p.freeT = 3.5 // up again, and on your way
    events.push({ type: 'tree', what })
    return
  }
  p.x += nx * Math.min(out, 0.7)
  p.z += nz * Math.min(out, 0.7)
  if (into <= 0) return
  if (into > 2 && p.crashT <= 0) events.push({ type: 'brush', speed: into })
  slip(p, nx, nz, into, cfg, dt)
}
// Lose the speed that points at it, and go round: the way you were already going, or else the way the hill falls, unless
// something else stands there. The board comes round with you, so that you do not just run back into it.
const SLIP = 2.4 // m/s, at the least
function slip(p, nx, nz, into, cfg, dt) {
  p.vx += nx * into
  p.vz += nz * into
  let tx = -nz, tz = nx
  const along = p.vx * tx + p.vz * tz
  if (p.slipT > 0) { // keep to the side you chose, or you would dither in front of it
    if (p.slipX * tx + p.slipZ * tz < 0) { tx = -tx; tz = -tz }
  } else {
    const { gx, gz } = gradAt(p.x, p.z, cfg)
    const lean = Math.abs(along) > 0.5 ? along : -(gx * tx + gz * tz) * 3 + (Math.sin(p.h) * tx - Math.cos(p.h) * tz) * 0.5
    if (lean < 0) { tx = -tx; tz = -tz }
    const shut = (k) => { const x = p.x + tx * k + nx * 0.1, z = p.z + tz * k + nz * 0.1; return treeHit(x, z, 0.45, cfg) || rockHit(x, z, 0.45, cfg) }
    if (shut(0.9) && !shut(-0.9)) { tx = -tx; tz = -tz }
  }
  p.slipX = tx
  p.slipZ = tz
  p.slipT = 0.5
  p.freeT = 2
  const v = p.vx * tx + p.vz * tz
  if (v < SLIP) {
    const add = Math.min(SLIP - v, 14 * dt)
    p.vx += tx * add
    p.vz += tz * add
  }
  if (p.grounded) p.h += wrapPi(Math.atan2(tx, -tz) - p.h) * Math.min(1, 6 * dt)
}

// A bump often leaves you at a standstill in the dip round a tree or behind a boulder. For a moment after one you shuffle
// the board out of there, down the clearest way on, unless you are holding yourself there. Any speed at all and it is over.
const SHUFFLE = 3 // m/s
function shuffleOut(p, input, cfg, dt) {
  p.freeT -= dt
  if (p.crashT > 0.4 || !p.grounded || p.grind || p.stall || p.swim || input.brake || Math.hypot(p.vx, p.vz) > SHUFFLE) return
  p.wayT = (p.wayT || 0) - dt
  if (p.wayT <= 0 || !p.way) { // look round, not every step
    p.wayT = 0.35
    const here = heightAt(p.x, p.z, cfg)
    let best = -Infinity
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2, x = Math.sin(a), z = -Math.cos(a)
      let room = 0
      while (room < 5 && !treeHit(p.x + x * (room + 0.8), p.z + z * (room + 0.8), 0.5, cfg) && !rockHit(p.x + x * (room + 0.8), p.z + z * (room + 0.8), 0.5, cfg)) room += 0.8
      // far enough off to look past the dip you are in
      const score = room + (here - heightAt(p.x + x * 7, p.z + z * 7, cfg)) + Math.cos(a - p.h) * 0.6
      if (score > best) { best = score; p.way = a }
    }
  }
  const x = Math.sin(p.way), z = -Math.cos(p.way), v = p.vx * x + p.vz * z
  if (v < SHUFFLE) {
    const add = Math.min(SHUFFLE - v, 16 * dt)
    p.vx += x * add
    p.vz += z * add
  }
  p.h += wrapPi(p.way - p.h) * Math.min(1, 5 * dt)
}

function bestGrab(p) {
  let best = null, bt = 0
  for (const [k, v] of Object.entries(p.grabTimes)) if (v > bt) { best = k; bt = v }
  return best
}

const RAIL_ALIGN = 0.55
const RIDE_ON = 0.45 // metres: how far a rail's top may be from the board for you to slide straight on to it
const SET_UP = 0.6 // seconds before a rail in which a side key is meant for it
const SLIDE = 1.5 // how far round the board goes for one: a touch short of square, so you come off the way you went on
// Seconds until you ride on to a rail or box, going on straight as you are; 0 when there is none coming up.
function railAhead(p, cfg) {
  const sp = Math.hypot(p.vx, p.vz)
  if (sp < 3) return 0
  for (let t = 0.05; t < 1.6; t += Math.min(0.1, 0.7 / sp)) {
    const x = p.x + p.vx * t, z = p.z + p.vz * t, rr = railAt(x, z, cfg)
    if (!rr) continue
    const ok = !rr.rail.coping && Math.abs(p.vx * rr.tx + p.vz * rr.tz) >= sp * 0.8 && Math.abs(rr.y - heightAt(x, z, cfg)) < 1.2
    return ok ? t : 0
  }
  return 0
}
// What you hold as you go on to it picks the slide, and it locks in: A / D a boardslide, W / S a nose or tail press, the two
// together a nose slide or a tail slide. With none it is however you landed on it.
// Landing on a rail/box top: aligned = 50-50, crosswise = boardslide, anything else bails.
// soft: riding on from the snow, where a bad angle just means you miss it.
function startGrind(p, rr, cfg, events, input, soft = false) {
  const r = rr.rail, top = rr.y
  if (soft ? Math.abs(p.y - top) > RIDE_ON : p.y > top + 0.3 || p.y < top - 0.7) return false
  const sp = Math.hypot(p.vx, p.vz)
  const along = p.vx * rr.tx + p.vz * rr.tz
  if (r.coping && Math.abs(along) < sp * 0.75) return startStall(p, rr, sp, events)
  if (sp < 3) return false
  if (soft && Math.abs(along) < sp * 0.8) return false
  const sign = along >= 0 ? 1 : -1
  const dirAng = Math.atan2(rr.tx * sign, -rr.tz * sign)
  const rel = wrapPi(p.h + (p.grounded ? p.butter : p.spin) - dirAng)
  const m = rel - Math.PI * Math.round(rel / Math.PI)
  let name = null
  if (Math.abs(m) < RAIL_ALIGN) name = '50-50'
  else if (Math.abs(Math.abs(m) - Math.PI / 2) < RAIL_ALIGN) name = 'Boardslide'
  if (!name && p.human && (cfg.assist ?? 0) > 0) name = Math.abs(m) < Math.PI / 4 ? '50-50' : 'Boardslide' // near enough: you are locked in
  const keys = p.human && !input.jumpHeld // with jump held they are the preload, or a grab
  const s = input.set || (input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0))
  const side = keys && Math.abs(s) > 0.4 ? Math.sign(s) : 0, end = keys ? (input.tuck ? 1 : 0) - (input.brake ? 1 : 0) : 0
  if (side) name = 'Boardslide'
  if (nearestMultipleErr(p.cork, TAU) > 0.9) name = null // still upside down
  if (!name && soft) return false
  endCork(p)
  if (!name) {
    wipe(p, 1.5, 0.5)
    events.push({ type: 'tree', what: 'BAIL!' })
    return false
  }
  if (soft) {
    p.spin = p.butter
    p.butter = p.pressEnd = p.pressT = 0
    p.flip = 0
    p.grabTimes = {}
    p.grabName = null
    p.gvy = null
    p.charge = 0
  }
  p.grounded = false
  const off = wrapPi(dirAng - p.h), at = (p.spin - off) * side
  const face = side ? off + side * (SLIDE + Math.PI * Math.ceil((at - 0.6 - SLIDE) / Math.PI)) : p.spin // on round the way you are turning
  const across = name === 'Boardslide'
  const turned = soft ? 0 : Math.round(Math.abs(side ? face : p.spin) / (Math.PI / 2)) * 90 // spun on to it
  p.grind = { rail: r, sign, name, side: across, lock: across ? end : 0, face, off, on: turned >= 180 ? turned : 0, time: 0, speed: sp, s: rr.s, lat: rr.lat, dir: dirAng }
  p.wind = null
  // a side that is still down picked the slide: it is not balance until it is pressed again
  p.leanWait = keys ? { up: false, down: false, left: side < 0, right: side > 0 } : heldKeys()
  // a crooked landing leaves you off centre from the first metre
  p.bal = p.human && !side ? Math.max(-0.4, Math.min(0.4, (Math.abs(m) < RAIL_ALIGN ? m : m - Math.sign(m) * Math.PI / 2) * 0.6)) : 0
  p.balV = 0
  p.vy = 0
  p.y = top
  events.push({ type: 'launch', pop: false, grind: true })
  return true
}

// What you are doing on the metal, by its name.
export function grindName(g) {
  const name = !g.press ? g.name : g.side ? `${g.press}slide` : `${g.name} ${g.press.toLowerCase()} press`
  return g.rail.label ? name.replace(/^(50-50|\w+)/, `$1 ${g.rail.label}`) : name
}

function stepGrind(p, input, cfg, dt, events) {
  const g = p.grind, r = g.rail
  let at = railPoint(r, g.s)
  // uphill metal slows you, downhill metal speeds you up, and a box drags a little more than a rail
  g.speed = Math.max(0, g.speed - ((r.kind === 'box' ? 0.45 : 0.2) + at.slope * g.sign * cfg.gravity * 0.6) * dt)
  g.s += g.sign * g.speed * dt
  const ended = g.s > r.len || g.s < 0 || g.speed < 1.5
  at = railPoint(r, g.s)
  p.x = at.x - at.tz * g.lat
  p.z = at.z + at.tx * g.lat
  p.y = at.y
  const dir = Math.atan2(at.tx * g.sign, -at.tz * g.sign)
  p.h += wrapPi(dir - g.dir) // round the bend with the rail
  g.dir = dir
  p.vx = at.tx * g.sign * g.speed
  p.vz = at.tz * g.sign * g.speed
  p.vy = 0
  p.skid = 0
  g.time += dt
  // on a press: the rail trick is worth more, and harder to hold. Set across it, the same end makes a nose or a tail slide,
  // and one you went on with stays till you press the other. (W and S do it, as there is no pushing or braking on metal.)
  const st = input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0), w = p.leanWait
  const now = { up: !!input.tuck, down: !!input.brake, left: !!input.left || st < -0.4, right: !!input.right || st > 0.4 }
  for (const k in now) if (!now[k]) w[k] = false
  // a side still down from the way in is left out of the balance, whatever the other one does
  const l = w.left && now.left ? Math.max(0, now.right ? 1 : st) : w.right && now.right ? Math.min(0, now.left ? -1 : st) : st
  const lean = (w.left && now.left && w.right && now.right) ? 0 : l
  const asked = Math.sign((input.pressF ? 1 : 0) - (input.pressB ? 1 : 0) + (p.human && now.up && !w.up ? 1 : 0) - (p.human && now.down && !w.down ? 1 : 0))
  if (asked && g.lock) g.lock = asked
  const end = asked || g.lock
  p.press += (end - p.press) * Math.min(1, 9 * dt)
  if (end) {
    g.pressT = (g.pressT || 0) + dt
    if (g.pressT > 0.2) g.press = end > 0 ? 'Nose' : 'Tail'
  }
  p.spin += (g.face - p.spin) * Math.min(1, 12 * dt)
  // on a nose or tail slide only that end is on the metal, and you hang out beside it
  const hang = g.side ? -Math.sin(g.face - g.off) * 0.45 * end * g.sign : 0
  g.lat += (hang - g.lat) * Math.min(1, 8 * dt)
  const B = p.human ? cfg.balance ?? 0 : 0
  if (B > 0) {
    // you fall off the side you let it run to; it gets harder the longer you are on, and easier on a wide box
    // (it comes in over the first moments, once you are locked in)
    const inst = Math.min(1, 0.15 + g.time * 1.7) * B * (r.kind === 'box' ? 0.6 : 1) * (1 + Math.min(1.2, g.time * 0.35) + (end ? 0.6 : 0))
    const t = p.balT
    p.balV += (inst * 6 * p.bal + (Math.sin(t * 1.9 + r.len) * 0.7 + Math.sin(t * 4.3) * 0.4) * inst * 1.7 + lean * 5.5 - 2.6 * p.balV) * dt
    p.bal += p.balV * dt
    if (Math.abs(p.bal) >= 1) {
      const side = Math.sign(p.bal)
      p.grind = null
      p.grounded = false
      p.x += Math.cos(p.h) * side * 0.5
      p.z += Math.sin(p.h) * side * 0.5
      p.airTime = p.grabTime = p.spin = p.flip = 0
      p.peak = p.y
      p.treeCd = 0.6
      fall(p, 'SLIPPED OFF', events)
      return
    }
    // jump is wound up here too, and pops when you let go; the crew and the ends of the rail need no button
    if (input.jumpHeld) p.charge = Math.min(0.6, p.charge + dt)
  }
  const hop = p.human && B > 0 ? !input.jumpHeld && p.charge > 0 : input.jumpPressed
  if (ended || hop) {
    const oldH = p.h
    p.grind = null
    p.grounded = false
    p.vy = at.slope * g.sign * g.speed + (hop ? popSpeed(p.human ? p.charge : 0.3, cfg) : 1) // off the end the way it points: a pole jam throws you up
    if (Math.hypot(p.vx, p.vz) > 1) p.h = Math.atan2(p.vx, -p.vz)
    settleStance(p, oldH + stanceYaw(p) + p.spin - p.h)
    p.spin = 0
    p.flip = 0
    p.airTime = 0
    p.grabTime = 0
    p.grabTimes = {}
    p.grabSet = p.grabLock = 0
    p.grabWas = null
    p.peak = p.y
    p.flipHeld = true // still in a tuck off the end is not a flip
    p.throw = null
    p.setup = 0
    p.leanWait = heldKeys()
    p.holdover = p.charge > 0
    if (hop) p.charge = 0
    if (p.wind) startThrow(p, cfg, hop ? popSpeed(0.5, cfg) : 1, events)
    events.push({ type: 'grind', name: grindName(g), on: g.on, press: g.pressT || 0, time: g.time, kind: r.kind, worth: r.worth || 0 })
  }
}

// Stalls: come up a quarter pipe slowly enough and you hang on the coping, then drop back in the way you came, switch.
// Hold jump to hang there longer.
const STALL_MAX = 6 // m/s at the lip: any faster and you are going over it
function startStall(p, rr, sp, events) {
  const side = rr.rail.coping, out = { x: -rr.tz * side, z: rr.tx * side } // away from the middle of the park
  const into = p.vx * out.x + p.vz * out.z
  if (sp > STALL_MAX || into < 0.2 || p.crashT > 0) return false
  endCork(p)
  p.stall = { t: 0, out, x: rr.rail.pts[0].x, name: p.switch ? 'Nose stall' : 'Tail stall' }
  p.vx = p.vz = p.vy = 0
  p.y = rr.y
  p.spin = p.flip = p.butter = p.charge = 0
  p.grounded = true
  p.gvy = null
  events.push({ type: 'launch', pop: false, grind: true })
  return true
}
function stepStall(p, input, cfg, dt, events) {
  const s = p.stall
  s.t += dt
  if (s.t < 0.45 || (input.jumpHeld && s.t < 1.6)) return
  p.stall = null
  p.x -= s.out.x * 0.9
  p.z -= s.out.z * 0.9
  p.y = heightAt(p.x, p.z, cfg)
  p.vx = -s.out.x * 3
  p.vz = -s.out.z * 3
  const nose = p.h + stanceYaw(p)
  p.h = Math.atan2(p.vx, -p.vz)
  settleStance(p, nose - p.h)
  p.treeCd = 0.4 // back down the face before it can catch you again
  events.push({ type: 'stall', name: s.name, time: s.t })
}

// Taps and wall rides, after the move. A ball or a barrel hit with the board up near its top is a bonk; ride into the
// side of it and it is a crash.
function parkContact(p, cfg, dt, events) {
  const o = p.treeCd <= 0 ? solidHit(p.x, p.z, 0.3, cfg) : null
  if (o && p.y < o.y + o.h + 0.35) {
    if (p.y > o.y + o.h * 0.42) {
      if (p.grounded) launch(p, events, false)
      p.grounded = false
      p.gvy = null
      p.vy = Math.max(p.vy, 3.4)
      p.y = Math.max(p.y, o.y + o.h)
      p.treeCd = 0.7
      p.flipHeld = true
      events.push({ type: 'bonk', name: o.id })
    } else {
      knock(p, o, 0.3 + o.r, 0.25, o.id.toUpperCase() + '!', cfg, dt, events)
    }
  }
  if (p.grounded && p.crashT <= 0 && Math.hypot(p.vx, p.vz) > 3 && onWall(p.x, p.z, cfg)) p.wallT += dt
  else {
    if (p.wallT > 0.25 && p.crashT <= 0) events.push({ type: 'wall', time: p.wallT })
    p.wallT = 0
  }
}
