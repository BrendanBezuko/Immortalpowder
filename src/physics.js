import { heightAt, gradAt, treeHit, rockHit } from './terrain.js'

const TAU = Math.PI * 2
export const wrapPi = (a) => a - TAU * Math.round(a / TAU)
const nearestMultipleErr = (a, m) => Math.abs(a - m * Math.round(a / m))

export function createPlayer(cfg) {
  const p = basePlayerState(cfg)
  if (cfg.dem) {
    // face straight down the fall line of the chosen mountain
    const { gx, gz } = gradAt(0, 0, cfg)
    if (Math.hypot(gx, gz) > 0.01) {
      p.h = Math.atan2(-gx, gz)
      p.vx = Math.sin(p.h) * 2
      p.vz = -Math.cos(p.h) * 2
    }
  }
  return p
}

function basePlayerState(cfg) {
  return {
    x: 0, z: 0, y: heightAt(0, 0, cfg),
    vx: 0, vz: -2, vy: 0,
    h: 0, // board heading; forward = (sin h, -cos h)
    grounded: true,
    edge: 0, // -1..1 board roll: sign = turn direction, magnitude = how hard it is on its edge
    spin: 0, flip: 0, flipOff: 0, yawOff: 0, butter: 0, charge: 0, landDip: 0,
    airTime: 0, grabTime: 0, peak: 0,
    crashT: 0, treeCd: 0, steerVis: 0, tuck: false, skid: 0,
  }
}

// input: {steer?, left, right, tuck, brake, jumpHeld, spinL, spinR}. Returns events[].
//
// Model: the board has its own heading. Rolling onto an edge makes it carve (turn rate ~ speed/radius,
// capped by lateral grip); grip grows with edge angle, so a flat board drifts and a hard edge bites.
// Holding jump on the ground crouches, releasing pops (longer hold = bigger pop). Q/E on the ground
// butters (spins the board on its nose/tail); in the air they spin, and W/S flip.
export function stepPlayer(p, input, cfg, dt) {
  const events = []
  const G = cfg.gravity
  const wind = cfg.wind || { x: 0, z: 0 }
  p.crashT = Math.max(0, p.crashT - dt)
  p.treeCd = Math.max(0, p.treeCd - dt)
  p.yawOff *= Math.exp(-7 * dt)
  p.flipOff *= Math.exp(-7 * dt)
  p.landDip *= Math.exp(-9 * dt)

  const control = p.crashT > 0 ? 0.3 : 1
  const steer = (input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0)) * control
  p.edge += (steer - p.edge) * Math.min(1, 7 * dt)
  p.steerVis = p.edge
  p.tuck = !!input.tuck

  if (p.grounded) {
    const speed = Math.hypot(p.vx, p.vz)
    const e = p.edge, ae = Math.abs(e)

    // carve: yaw rate follows speed/radius, limited by what the edge can hold; plus a low-speed pivot
    const carve = Math.min(speed / 8, (G * 1.35) / Math.max(speed, 4))
    const pivot = cfg.turnRate * (1 - Math.min(1, speed / 12)) * 0.9
    p.h += e * (carve + pivot) * dt

    const { gx, gz } = gradAt(p.x, p.z, cfg)
    const k = G / (1 + gx * gx + gz * gz)
    p.vx -= gx * k * dt
    p.vz -= gz * k * dt

    const fx = Math.sin(p.h), fz = -Math.cos(p.h), rx = Math.cos(p.h), rz = Math.sin(p.h)
    let fwd = p.vx * fx + p.vz * fz
    let lat = p.vx * rx + p.vz * rz
    const gripRate = cfg.grip * (0.5 + 4 * ae * ae) * (input.brake ? 0.45 : 1)
    lat *= Math.exp(-gripRate * dt)
    p.skid = Math.min(1, Math.abs(lat) / 6)
    const sp = Math.hypot(fwd, lat)
    const kd = 0.0072 * (p.tuck ? 0.55 : 1)
    const f = Math.max(0, 1 - (kd * sp + 0.05 + 0.06 * ae + (input.brake ? 0.9 : 0) + p.skid * 0.12) * dt)
    fwd *= f
    lat *= f

    // butter: spin the board on its nose/tail while sliding
    const spinIn = (input.spinR ? 1 : 0) - (input.spinL ? 1 : 0)
    if (spinIn && speed > 3 && p.crashT <= 0 && p.charge === 0 && Math.abs(p.butter) < TAU * 1.1) {
      p.butter += spinIn * 5.5 * dt
      fwd *= 1 - 0.5 * dt
      p.skid = Math.max(p.skid, 0.5)
    } else if (p.butter !== 0) {
      const half = Math.round(p.butter / Math.PI)
      if (half !== 0 && speed > 2) events.push({ type: 'butter', half: Math.abs(half) })
      p.yawOff += wrapPi(p.butter)
      p.butter = 0
    }

    p.vx = fx * fwd + rx * lat
    p.vz = fz * fwd + rz * lat

    // crouch while jump is held, pop on release
    if (input.jumpHeld && p.crashT <= 0) p.charge = Math.min(0.6, p.charge + dt)
    let pop = 0
    if (!input.jumpHeld && p.charge > 0) {
      pop = 4.5 + 7.5 * Math.min(1, p.charge / 0.5)
      p.charge = 0
    }
    if (p.crashT > 0) p.charge = 0

    const nx = p.x + p.vx * dt, nz = p.z + p.vz * dt
    const g2 = gradAt(p.x, p.z, cfg)
    const vyT = p.vx * g2.gx + p.vz * g2.gz
    const expectY = p.y + vyT * dt
    const ground = heightAt(nx, nz, cfg)
    p.x = nx
    p.z = nz

    if (pop > 0 && p.crashT <= 0) {
      p.grounded = false
      p.vy = vyT + pop
      p.y = expectY + 0.05
      launch(p, events, true)
    } else if (expectY - ground > 0.3) {
      p.grounded = false
      p.vy = vyT
      p.y = expectY
      launch(p, events, false)
    } else {
      p.y = ground
    }
  } else {
    p.vy -= G * dt
    p.vx += wind.x * 0.06 * dt
    p.vz += wind.z * 0.06 * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.z += p.vz * dt
    p.airTime += dt
    p.peak = Math.max(p.peak, p.y)
    p.spin += ((input.spinR ? 1 : 0) - (input.spinL ? 1 : 0)) * 7 * dt
    p.flip += ((input.tuck ? 1 : 0) - (input.brake ? 1 : 0)) * 5.5 * dt
    if (input.jumpHeld) p.grabTime += dt
    const ground = heightAt(p.x, p.z, cfg)
    if (p.y <= ground) {
      const errSpin = nearestMultipleErr(p.spin, Math.PI)
      const errFlip = nearestMultipleErr(p.flip, TAU)
      const impact = -p.vy
      const clean = errSpin < 0.8 && errFlip < 0.9 && impact < 30
      const ev = {
        type: 'land', airTime: p.airTime, spin: p.spin, flip: p.flip, clean, impact,
        grab: p.airTime > 0 && p.grabTime / p.airTime > 0.4,
        drop: Math.max(0, p.peak - ground),
      }
      p.y = ground
      p.vy = 0
      p.grounded = true
      p.landDip = Math.min(0.45, Math.max(0, impact) * 0.018)
      const sp = Math.hypot(p.vx, p.vz)
      if (sp > 0) {
        const keep = Math.max(0.8, 1 - Math.max(0, impact) * 0.004)
        p.vx *= keep
        p.vz *= keep
      }
      const oldH = p.h
      if (Math.hypot(p.vx, p.vz) > 2) p.h = Math.atan2(p.vx, -p.vz)
      p.yawOff = wrapPi(oldH + p.spin - p.h)
      p.flipOff = wrapPi(p.flip)
      if (!clean) {
        p.vx *= 0.3; p.vz *= 0.3
        p.crashT = 1.5
      }
      p.spin = 0
      p.flip = 0
      events.push(ev)
    }
  }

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

function launch(p, events, pop) {
  p.airTime = 0
  p.grabTime = 0
  p.spin = p.butter // a butter can roll into an air spin
  p.butter = 0
  p.flip = 0
  p.peak = p.y
  events.push({ type: 'launch', pop })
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
