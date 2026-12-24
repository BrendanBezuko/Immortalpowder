import { heightAt, gradAt, treeHit, rockHit } from './terrain.js'
import { surfaceAt, surfaceParams } from './snow.js'
import { railAt, railPoint, solidHit, onWall, inPark } from './park.js'
import { grabName } from './tricks.js'
import { hash2 } from './terrain.js'

const TAU = Math.PI * 2
export const wrapPi = (a) => a - TAU * Math.round(a / TAU)
const nearestMultipleErr = (a, m) => Math.abs(a - m * Math.round(a / m))

// at: where to start (world metres); the top of the run when left out
export function createPlayer(cfg, at = null) {
  const p = basePlayerState(cfg, at || { x: 0, z: 0 })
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
  for (let i = 0; i < 90; i++) {
    const a = i * 2.4, r = 1.3 * Math.sqrt(i) * (i ? 1.6 : 0)
    const sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r
    if (!treeHit(sx, sz, 1.6, cfg) && !rockHit(sx, sz, 1.6, cfg)) return { x: sx, z: sz }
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
    cork: 0, corkOff: 0, corkDir: 1, corkRate: 0, corkArm: 0, corking: false, corkLock: false, // off-axis spin: how far round the tilted axis
    flipHeld: false, // W/S still down from before a bump threw you
    grabTimes: {}, grabName: null, grabSet: 0, grind: null, surf: null, surfP: null, catchCd: 0, chatter: 0, scrape: 0,
    airTime: 0, grabTime: 0, peak: 0,
    crashT: 0, treeCd: 0, steerVis: 0, tuck: false, skid: 0,
    bal: 0, balV: 0, balT: 0, // balance: 0 centred, +-1 is a fall
    flex: 0, flexV: 0, press: 0, // board bend (0 flat, 1 loaded hard) and which end is pressed (-1 tail .. 1 nose)
    sinkD: 0, // metres the board (or your boots) are down in the snow
    walking: false, walkT: 0, // on foot, board under your arm
    stop: 0, // hockey stop: -1 heel side (Z) .. 1 toe side (X), how far the board is thrown across the line
    stall: null, wallT: 0, // hanging on a coping; seconds up on a wall ride
    gvy: null, // vertical speed over the snow last step (null just after landing)
    human: false, // only the player has to balance; the crew ride on rails
  }
}

// input: {steer?, left, right, tuck, brake, jumpHeld, spinL, spinR}. Returns events[].
//
// Model: the board has its own heading. Rolling onto an edge makes it carve (turn rate ~ speed/radius,
// capped by lateral grip); grip grows with edge angle, so a flat board drifts and a hard edge bites.
// Holding jump on the ground crouches, releasing pops (longer hold = bigger pop). Q/E on the ground
// butters (spins the board on its nose/tail); in the air they spin, and W/S flip.
export const STOP_YAW = 1.45 // radians the board swings across the line of travel in a hockey stop (about 83 degrees)
export const SINK_MAX = 0.6 // metres: how deep bottomless powder lets you settle
export const WALK_ENTER = 4 // m/s: you can only step off the board when you are barely moving
export const WALK_SPEED = 3 // m/s on firm level snow
export const SKATE_MAX = 4.5 // m/s: above this you are riding, not pushing

// Which end leads after a spin. rel: where the nose points relative to the heading. Past sideways the tail leads
// and you ride on switch; only what is left over (yawOff) eases out, so the board never swings itself back round.
function settleStance(p, rel) {
  const r = wrapPi(rel)
  p.switch = Math.abs(r) > Math.PI / 2
  p.yawOff = p.switch ? wrapPi(r - Math.PI) : r
}
const stanceYaw = (p) => (p.switch ? Math.PI : 0)

export function stepPlayer(p, input, cfg, dt) {
  const events = []
  const G = cfg.gravity
  const wind = cfg.wind || { x: 0, z: 0 }
  p.crashT = Math.max(0, p.crashT - dt)
  p.treeCd = Math.max(0, p.treeCd - dt)
  p.yawOff *= Math.exp(-7 * dt)
  p.flipOff *= Math.exp(-7 * dt)
  p.corkOff *= Math.exp(-7 * dt)
  p.landDip *= Math.exp(-9 * dt)
  p.catchCd = Math.max(0, p.catchCd - dt)

  const control = p.crashT > 0 ? 0.3 : 1
  const steer = (input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0)) * control
  // critically damped spring: smooth onset and release, no overshoot (buttery)
  p.edgeV = (p.edgeV || 0) + (95 * (steer - p.edge) - 19 * (p.edgeV || 0)) * dt
  p.edge += p.edgeV * dt
  p.edge = Math.max(-1, Math.min(1, p.edge))
  p.steerVis = p.edge
  p.tuck = !!input.tuck

  // board flex: a damped spring. Crouching and landing load the middle, a press bends one end, rough snow buzzes it.
  const load = p.grounded ? p.charge * 1.5 + p.landDip * 2.2 + Math.abs(p.press) * 0.8 + (p.chatter || 0) * 0.25 * Math.sin(p.balT * 47) : -0.15
  p.flexV += (160 * (load - p.flex) - 11 * p.flexV) * dt
  p.flex += p.flexV * dt
  p.balT += dt
  if (!p.grounded || p.grind) {
    p.bal *= Math.exp(-4 * dt)
    p.balV *= Math.exp(-4 * dt)
    p.press *= Math.exp(-8 * dt)
    p.stop *= Math.exp(-10 * dt)
    p.sinkD *= Math.exp(-12 * dt)
  }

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
    const speed = Math.hypot(p.vx, p.vz)
    const e = p.edge, ae = Math.abs(e)

    // carve: yaw rate follows speed/radius, limited by what the edge can hold; plus a low-speed pivot
    const carve = Math.min(speed / 8, (G * 1.35) / Math.max(speed, 4))
    const pivot = cfg.turnRate * (1 - Math.min(1, speed / 12)) * 0.9
    p.h += e * (carve + pivot) * dt

    const { gx, gz } = gradAt(p.x, p.z, cfg)
    const sf = surfaceAt(p.x, p.z, gx, gz, cfg, cfg.fresh || 0, p.y)
    const sprm = surfaceParams(sf, speed)
    p.surf = sf
    p.surfP = sprm
    p.scrape = sprm.scrape
    // Soft snow lets the board settle in: knee deep in bottomless powder at a standstill, floating once speed
    // makes it plane. Being down in it holds you back, which is how you get stuck on a flat.
    p.sinkD += (sprm.settle * SINK_MAX * Math.max(0, 1 - speed / 13) - p.sinkD) * Math.min(1, 2.5 * dt)
    const k = G / (1 + gx * gx + gz * gz)
    p.vx -= gx * k * dt
    p.vz -= gz * k * dt

    const fx = Math.sin(p.h), fz = -Math.cos(p.h), rx = Math.cos(p.h), rz = Math.sin(p.h)
    let fwd = p.vx * fx + p.vz * fz
    let lat = p.vx * rx + p.vz * rz
    // Hockey stop: the board is thrown across the line of travel and set on its uphill edge. Z is one side, X the
    // other; a plain brake (S, gamepad, touch) picks the side you are already leaning to.
    const stopIn = p.crashT > 0 ? 0 : input.stopR ? 1 : input.stopL ? -1 : input.brake ? Math.sign(p.stop) || Math.sign(p.edge) || 1 : 0
    p.stop += (stopIn - p.stop) * Math.min(1, 12 * dt)
    if (!stopIn && Math.abs(p.stop) < 0.01) p.stop = 0
    const as = Math.abs(p.stop)
    const gripRate = cfg.grip * (0.5 + 4 * ae * ae) * (1 - 0.55 * as) * sprm.grip
    lat *= Math.exp(-gripRate * dt)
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
    const kd = 0.0072 * (p.tuck ? 0.55 : 1)
    const f = Math.max(0, 1 - (kd * sp + 0.05 + 0.06 * ae + as * 2.2 + p.skid * 0.12 + sprm.drag + p.sinkD * 0.7) * dt)
    fwd *= f
    lat *= f
    if (as > 0 && sp > 0) {
      // the edge bites: a steady pull that brings you to a dead stop and holds you on a steep face. Ice gives it little to bite.
      const k2 = Math.max(0, 1 - (as * 8.5 * Math.min(1.3, sprm.grip) * dt) / sp)
      fwd *= k2
      lat *= k2
    }

    // flats: with next to no speed, holding tuck skates (back foot out, rhythmic pushes), so you are never
    // stranded on a bench or in a hollow. It tops out at a walking-pace glide and fades as you pick up speed.
    p.skate = 0
    if (input.tuck && !stopIn && fwd < SKATE_MAX && fwd > -1.5 && p.crashT <= 0) {
      p.skateT = (p.skateT || 0) + dt
      const stride = Math.max(0, Math.sin(p.skateT * 5.5))
      fwd += (1.6 + 5.2 * stride) * dt
      p.skate = stride
    }

    // butter: spin the board on its nose/tail while sliding
    const spinIn = (input.spinR ? 1 : 0) - (input.spinL ? 1 : 0)
    if (spinIn && speed > 3 && p.crashT <= 0 && p.charge === 0 && Math.abs(p.butter) < TAU * 1.1) {
      p.butter += spinIn * 5.5 * dt
      // one end is dug in and the base is dragging sideways: a press scrubs speed, more in soft snow
      const scrub = Math.exp(-(1.1 + 0.8 * sprm.soft) * dt)
      fwd *= scrub
      lat *= scrub
      p.skid = Math.max(p.skid, 0.7)
    } else if (p.butter !== 0) {
      const half = Math.round(p.butter / Math.PI)
      if (half !== 0 && speed > 2) events.push({ type: 'butter', half: Math.abs(half) })
      settleStance(p, stanceYaw(p) + p.yawOff + p.butter)
      p.butter = 0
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

    const pressing = p.butter !== 0
    p.press += ((pressing ? Math.sign(p.butter) : 0) - p.press) * Math.min(1, 9 * dt)
    stepBalance(p, steer, speed, Math.max(ae, as), pressing, cfg, dt, events)

    // unstrap and walk: only from (nearly) a standstill
    if (input.walkPressed && p.crashT <= 0) {
      if (speed < WALK_ENTER) {
        Object.assign(p, { walking: true, vx: 0, vz: 0, edge: 0, edgeV: 0, stop: 0, butter: 0, charge: 0, skid: 0, bal: 0, balV: 0, press: 0 })
        events.push({ type: 'walk', on: true })
        return events
      }
      events.push({ type: 'walk', denied: true })
    }

    // crouch while jump is held, pop on release
    if (input.jumpHeld && p.crashT <= 0) p.charge = Math.min(0.6, p.charge + dt)
    // W + A/D held in the crouch winds up a cork; a moment's grace, as fingers rarely all lift together
    p.corkArm = Math.max(0, p.corkArm - dt)
    if (p.human && input.jumpHeld && corkHeld(input)) {
      p.corkArm = 0.2
      p.corkDir = corkHeld(input)
    }
    let pop = 0
    if (!input.jumpHeld && p.charge > 0) {
      pop = 4.5 + 7.5 * Math.min(1, p.charge / 0.5)
      p.charge = 0
    }
    if (p.crashT > 0) p.charge = 0

    if (hitWall(p, cfg, dt, events)) p.gvy = null
    const nx = p.x + p.vx * dt, nz = p.z + p.vz * dt
    const g2 = gradAt(p.x, p.z, cfg)
    const vyT = p.vx * g2.gx + p.vz * g2.gz
    // You leave the snow with the velocity you arrived with, not the slope of the drop you are going over: a
    // pillow or a cliff edge throws you out flat instead of pasting you down its face. (The cap keeps a near
    // vertical wall from firing you straight up.)
    const vyL = p.gvy == null ? vyT : Math.max(vyT, Math.min(p.gvy, 0.8 * speed) - G * dt)
    const expectY = p.y + vyL * dt
    const ground = heightAt(nx, nz, cfg)
    p.x = nx
    p.z = nz

    const on = p.crashT <= 0 && pop <= 0 && p.treeCd <= 0 ? railAt(nx, nz, cfg) : null
    if (on && startGrind(p, on, cfg, events, true)) return events
    if (pop > 0 && p.crashT <= 0) {
      p.grounded = false
      p.vy = vyL + pop
      p.gvy = null
      p.y = expectY + 0.05
      const wound = p.corkArm > 0
      launch(p, events, true)
      p.flipHeld = false
      p.corkArm = 0
      if (wound) startCork(p, cfg)
    } else if (expectY > ground && fallsClear(nx, expectY, nz, p.vx, vyL, p.vz, p.butter ? 0.8 : LEG_REACH, cfg, dt)) {
      p.grounded = false
      p.vy = vyL
      p.y = expectY
      p.gvy = null
      launch(p, events, false)
      p.flipHeld = true
    } else {
      p.gvy = (ground - p.y) / dt
      p.y = ground
    }
  } else {
    p.vy -= G * dt
    p.vx += wind.x * 0.06 * dt
    p.vz += wind.z * 0.06 * dt
    hitWall(p, cfg, dt, events)
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.z += p.vz * dt
    p.airTime += dt
    // crouched for a jump when the snow dropped away: letting go just after the edge still pops
    if (p.charge > 0 && !input.jumpHeld) {
      if (p.airTime < LATE_POP) {
        p.vy += 4.5 + 7.5 * Math.min(1, p.charge / 0.5)
        p.flipHeld = false
        if (p.corkArm > 0) startCork(p, cfg)
        events.push({ type: 'launch', pop: true })
      }
      p.charge = 0
    }
    p.peak = Math.max(p.peak, p.y)
    p.spin += ((input.spinR ? 1 : 0) - (input.spinL ? 1 : 0)) * 7 * dt
    if (p.corking) stepCork(p, input, cfg, dt)
    if (!input.tuck) p.corkLock = false
    // thrown by a bump while tucking or braking: that is not asking for a flip until you press again
    if (!input.tuck && !input.brake) p.flipHeld = false
    if (input.jumpPressed && p.grabTime > 0) p.grabSet = 1 - p.grabSet // let go and grab again: the second set of grabs
    if (input.jumpHeld) {
      // grabbing: direction keys pick the grab instead of flipping
      p.grabTime += dt
      const gn = grabName(input.grabX, input.grabY, p.grabSet)
      p.grabName = gn
      p.grabTimes[gn] = (p.grabTimes[gn] || 0) + dt
    } else {
      if (!p.corking && !p.corkLock && !p.flipHeld) p.flip += ((input.tuck ? 1 : 0) - (input.brake ? 1 : 0)) * 5.5 * dt
      p.grabName = null
    }
    if (p.vy <= 2) {
      const rr = railAt(p.x, p.z, cfg)
      if (rr && p.treeCd <= 0 && startGrind(p, rr, cfg, events)) return events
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
      const impact = Math.min(-p.vy, vn) * (1 - 0.45 * lp.landSoft + 0.18 * ls.hard)
      const clean = errSpin < 0.8 && errFlip < 0.9 && errCork < 0.9 && impact < 30
      const ev = {
        type: 'land', airTime: p.airTime, spin: p.spin, flip: p.flip, cork: p.cork, clean, impact,
        grab: p.airTime > 0 && p.grabTime / p.airTime > 0.4,
        grabName: bestGrab(p), surface: ls.kind,
        drop: Math.max(0, p.peak - ground),
      }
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
      if (!clean) {
        p.vx *= 0.3; p.vz *= 0.3
        p.crashT = 1.5
      }
      p.spin = 0
      p.flip = 0
      p.grabTimes = {}
      p.grabName = null
      events.push(ev)
    }
  }

  if (cfg.park) parkContact(p, cfg, dt, events)
  if (p.treeCd <= 0 && p.y - heightAt(p.x, p.z, cfg) < 4) {
    const t = treeHit(p.x, p.z, 0.45, cfg)
    if (t) {
      bounce(p, t.x, t.z, 0.2)
      events.push({ type: 'tree', what: 'TREE!' })
    } else {
      const r = rockHit(p.x, p.z, 0.45, cfg)
      if (r && p.y - heightAt(p.x, p.z, cfg) < r.s * 0.9) {
        bounce(p, r.x, r.z, 0.25)
        events.push({ type: 'tree', what: 'ROCK!' })
      }
    }
  }
  return events
}

// On foot with the board under your arm. A/D turn, W walks, S backs up. Deep snow and climbing are slow, a face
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
  const move = (input.tuck ? 1 : 0) - (input.brake ? 1 : 0)
  const fx = Math.sin(p.h) * move, fz = -Math.cos(p.h) * move
  const rise = gx * fx + gz * fz // how steeply the way you are going climbs
  let sp = move === 0 || rise > 1.45 ? 0 : (move > 0 ? WALK_SPEED : WALK_SPEED * 0.6) * (1 - 0.45 * sprm.soft) * Math.min(1.3, Math.max(0.25, 1 - rise * 0.55))
  const nx = p.x + fx * sp * dt, nz = p.z + fz * sp * dt
  if (sp > 0 && (treeHit(nx, nz, 0.4, cfg) || rockHit(nx, nz, 0.4, cfg))) sp = 0
  p.x += fx * sp * dt
  p.z += fz * sp * dt
  p.y = heightAt(p.x, p.z, cfg)
  p.vx = fx * sp
  p.vz = fz * sp
  p.vy = 0
  p.grounded = true
  p.walkT += sp * dt
  if (input.walkPressed) {
    Object.assign(p, { walking: false, switch: false, yawOff: 0, vx: 0, vz: 0, gvy: null })
    events.push({ type: 'walk', on: false })
  }
}

// Balance. Standing on a board is an inverted pendulum that the rider keeps upright without thinking, until
// something makes it hard: speed on a flat base (the board hunts and wants to catch an edge), rough snow, or a
// press, where all the weight is over one end. Being on an edge or in a tuck steadies it. During a press the
// rider leans against the drift with the steering input. Past +-1 it is a fall.
export function stepBalance(p, steer, speed, ae, pressing, cfg, dt, events) {
  const B = cfg.balance ?? 0
  if (!p.human || B <= 0 || p.crashT > 0) {
    p.bal *= Math.exp(-6 * dt)
    p.balV *= Math.exp(-6 * dt)
    return
  }
  const fast = Math.min(1.6, Math.max(0, (speed - 13) / 20)) // starts near 47 km/h
  const ride = Math.pow(fast, 1.4) * (0.35 + 0.65 * (1 - Math.min(1, ae * 1.6))) * (p.tuck ? 0.5 : 1) * (1 + 1.2 * (p.chatter || 0))
  const press = pressing ? 0.55 + speed / 30 : 0
  const inst = B * (ride + press)
  const t = p.balT
  const gust = Math.sin(t * 2.3 + 1) * 0.6 + Math.sin(t * 5.1) * 0.3 + Math.sin(t * 9.7 + 2) * 0.2
  const acc = inst * 9 * p.bal // it runs away once it starts
    + gust * B * (ride * 5 + press * 2.2) // what knocks it off centre
    - 7 * (1 - Math.min(0.9, inst)) * p.bal // the rider's own reflexes, weaker the harder it gets
    - 3.2 * p.balV
    + (pressing ? steer * 6 : 0) // lean against it
  p.balV += acc * dt
  p.bal += p.balV * dt
  if (Math.abs(p.bal) >= 1) {
    p.bal = 0
    p.balV = 0
    p.vx *= 0.4
    p.vz *= 0.4
    p.crashT = 1.3
    p.butter = 0
    events.push({ type: 'tree', what: pressing ? 'WASHED OUT' : 'CAUGHT AN EDGE' })
  }
}

// Corks: a spin about an axis tipped well off vertical, so you go round and dip your head under at the same time.
// Wound up on the ground, thrown by the pop, and it carries itself round; one turn always fits the air you have.
// Keep the keys down and it goes round again if there is room for it.
const corkHeld = (input) => {
  const s = input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0)
  return input.tuck && Math.abs(s) > 0.4 ? Math.sign(s) : 0
}
const CORK_MIN_AIR = 0.65 // seconds: less air than this and the pop is just a pop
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
export function startCork(p, cfg) {
  const air = airLeft(p, cfg)
  if (air < CORK_MIN_AIR) return
  p.corking = p.corkLock = true
  p.corkRate = TAU / Math.min(1, air * 0.78)
}
function stepCork(p, input, cfg, dt) {
  const turn = Math.floor(p.cork / TAU) + 1
  const again = !input.jumpHeld && corkHeld(input) === p.corkDir
  const left = turn * TAU - p.cork
  p.cork += p.corkRate * (again ? 1 : Math.min(1, 0.35 + left / 0.9)) * dt // opens up to spot the landing
  if (p.cork < turn * TAU) return
  if (again) {
    const air = airLeft(p, cfg)
    if (air >= CORK_MIN_AIR) {
      p.corkRate = TAU / Math.min(1, air * 0.78)
      return
    }
  }
  p.cork = turn * TAU
  p.corking = false
}
function endCork(p) {
  p.corkOff = wrapPi(p.cork)
  p.cork = 0
  p.corking = false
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

function launch(p, events, pop) {
  p.cork = p.corkOff = p.grabSet = 0
  p.corking = p.corkLock = false
  p.grabTimes = {}
  p.airTime = 0
  p.grabTime = 0
  p.spin = p.butter // a butter can roll into an air spin
  p.butter = 0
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
    p.vx *= 0.3
    p.vz *= 0.3
    p.crashT = 1.2
    events.push({ type: 'tree', what: 'ROCK WALL!' })
  }
  return true
}

function bounce(p, ox, oz, keep) {
  const dx = p.x - ox, dz = p.z - oz
  const d = Math.hypot(dx, dz) || 1
  p.x += (dx / d) * 0.8
  p.z += (dz / d) * 0.8
  p.vx *= keep
  p.vz *= keep
  p.crashT = 1.2
  p.treeCd = 0.7
}

function bestGrab(p) {
  let best = null, bt = 0
  for (const [k, v] of Object.entries(p.grabTimes)) if (v > bt) { best = k; bt = v }
  return best
}

const RAIL_ALIGN = 0.55
const RIDE_ON = 0.45 // metres: how far a rail's top may be from the board for you to slide straight on to it
// Landing on a rail/box top: aligned = 50-50, crosswise = boardslide, anything else bails.
// soft: riding on from the snow, where a bad angle just means you miss it.
function startGrind(p, rr, cfg, events, soft = false) {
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
  if (nearestMultipleErr(p.cork, TAU) > 0.9) name = null // still upside down
  if (!name && soft) return false
  endCork(p)
  if (!name) {
    p.vx *= 0.3
    p.vz *= 0.3
    p.crashT = 1.5
    events.push({ type: 'tree', what: 'BAIL!' })
    return false
  }
  if (soft) {
    p.spin = p.butter
    p.butter = 0
    p.flip = 0
    p.grabTimes = {}
    p.grabName = null
    p.gvy = null
    p.charge = 0
  }
  p.grounded = false
  p.grind = { rail: r, sign, name: name + (r.label ? ' ' + r.label : ''), time: 0, speed: sp, s: rr.s, lat: rr.lat, dir: dirAng }
  p.vy = 0
  p.y = top
  events.push({ type: 'launch', pop: false, grind: true })
  return true
}

function stepGrind(p, input, cfg, dt, events) {
  const g = p.grind, r = g.rail
  let at = railPoint(r, g.s)
  // uphill metal slows you, downhill metal speeds you up, and a box drags a little more than a rail
  g.speed = Math.max(0, g.speed - ((r.kind === 'box' ? 0.45 : 0.2) + at.slope * g.sign * cfg.gravity * 0.6) * dt)
  g.s += g.sign * g.speed * dt
  const ended = g.s > r.len || g.s < 0 || g.speed < 1.5
  at = railPoint(r, g.s)
  g.lat *= Math.exp(-8 * dt)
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
  if (ended || input.jumpPressed) {
    const oldH = p.h
    p.grind = null
    p.grounded = false
    p.vy = at.slope * g.sign * g.speed + (input.jumpPressed ? 5.5 : 1) // off the end the way it points: a pole jam throws you up
    if (Math.hypot(p.vx, p.vz) > 1) p.h = Math.atan2(p.vx, -p.vz)
    settleStance(p, oldH + stanceYaw(p) + p.spin - p.h)
    p.spin = 0
    p.flip = 0
    p.airTime = 0
    p.grabTime = 0
    p.grabTimes = {}
    p.grabSet = 0
    p.peak = p.y
    p.flipHeld = true // still in a tuck off the end is not a flip
    events.push({ type: 'grind', name: g.name, time: g.time, kind: r.kind, worth: r.worth || 0 })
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
      bounce(p, o.x, o.z, 0.25)
      events.push({ type: 'tree', what: o.id.toUpperCase() + '!' })
    }
  }
  if (p.grounded && p.crashT <= 0 && Math.hypot(p.vx, p.vz) > 3 && onWall(p.x, p.z, cfg)) p.wallT += dt
  else {
    if (p.wallT > 0.25 && p.crashT <= 0) events.push({ type: 'wall', time: p.wallT })
    p.wallT = 0
  }
}
