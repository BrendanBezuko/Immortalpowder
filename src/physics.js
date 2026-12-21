import { heightAt, gradAt, treeHit, rockHit } from './terrain.js'

const TAU = Math.PI * 2
export const wrapPi = (a) => a - TAU * Math.round(a / TAU)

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
    h: 0, // heading; forward = (sin h, -cos h)
    grounded: true,
    spin: 0, yawOff: 0, airTime: 0, grabTime: 0, peak: 0,
    crashT: 0, treeCd: 0, steerVis: 0, tuck: false, skid: 0,
  }
}

// input: {left,right,tuck,brake,jumpHeld,jumpPressed,spinL,spinR}. Returns events[].
export function stepPlayer(p, input, cfg, dt) {
  const events = []
  const G = cfg.gravity
  p.crashT = Math.max(0, p.crashT - dt)
  p.treeCd = Math.max(0, p.treeCd - dt)
  p.yawOff *= Math.exp(-7 * dt)
  const steer = input.steer ?? (input.right ? 1 : 0) - (input.left ? 1 : 0)
  p.steerVis += (steer - p.steerVis) * Math.min(1, 8 * dt)
  p.tuck = !!input.tuck

  if (p.grounded) {
    const speed = Math.hypot(p.vx, p.vz)
    const control = p.crashT > 0 ? 0.3 : 1
    p.h += (steer * cfg.turnRate * control * dt) / (1 + speed * 0.04)

    const { gx, gz } = gradAt(p.x, p.z, cfg)
    const k = G / (1 + gx * gx + gz * gz)
    p.vx -= gx * k * dt
    p.vz -= gz * k * dt

    const fx = Math.sin(p.h), fz = -Math.cos(p.h), rx = Math.cos(p.h), rz = Math.sin(p.h)
    let fwd = p.vx * fx + p.vz * fz
    let lat = p.vx * rx + p.vz * rz
    lat *= Math.exp(-(input.brake ? 1.1 : cfg.grip) * dt)
    p.skid = Math.min(1, Math.abs(lat) / 8)
    const sp = Math.hypot(fwd, lat)
    const kd = 0.0072 * (p.tuck ? 0.55 : 1)
    const f = Math.max(0, 1 - (kd * sp + 0.05 + (input.brake ? 0.7 : 0)) * dt)
    fwd *= f
    lat *= f
    p.vx = fx * fwd + rx * lat
    p.vz = fz * fwd + rz * lat

    const nx = p.x + p.vx * dt, nz = p.z + p.vz * dt
    const g2 = gradAt(p.x, p.z, cfg)
    const vyT = p.vx * g2.gx + p.vz * g2.gz
    const expectY = p.y + vyT * dt
    const ground = heightAt(nx, nz, cfg)
    p.x = nx
    p.z = nz

    if (input.jumpPressed && p.crashT <= 0) {
      p.grounded = false
      p.vy = vyT + 7
      p.y = expectY + 0.05
      p.airTime = 0; p.grabTime = 0; p.spin = 0; p.peak = p.y
      events.push({ type: 'launch' })
    } else if (expectY - ground > 0.3) {
      p.grounded = false
      p.vy = vyT
      p.y = expectY
      p.airTime = 0; p.grabTime = 0; p.spin = 0; p.peak = p.y
      events.push({ type: 'launch' })
    } else {
      p.y = ground
    }
  } else {
    p.vy -= G * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.z += p.vz * dt
    p.airTime += dt
    p.peak = Math.max(p.peak, p.y)
    p.spin += ((input.spinR ? 1 : 0) - (input.spinL ? 1 : 0)) * 7 * dt
    if (input.jumpHeld) p.grabTime += dt
    const ground = heightAt(p.x, p.z, cfg)
    if (p.y <= ground) {
      const err = Math.abs(p.spin - Math.PI * Math.round(p.spin / Math.PI))
      const impact = -p.vy
      const clean = err < 0.75 && impact < 28
      const ev = {
        type: 'land', airTime: p.airTime, spin: p.spin, clean, impact,
        grab: p.airTime > 0 && p.grabTime / p.airTime > 0.4,
        drop: Math.max(0, p.peak - ground),
      }
      p.y = ground
      p.vy = 0
      p.grounded = true
      const oldH = p.h
      if (Math.hypot(p.vx, p.vz) > 2) p.h = Math.atan2(p.vx, -p.vz)
      p.yawOff = wrapPi(oldH + p.spin - p.h)
      if (!clean) {
        p.vx *= 0.3; p.vz *= 0.3
        p.crashT = 1.5
      }
      p.spin = 0
      events.push(ev)
    }
  }

  if (p.treeCd <= 0 && p.y - heightAt(p.x, p.z, cfg) < 4) {
    const t = treeHit(p.x, p.z, 0.45, cfg)
    if (t) {
      const dx = p.x - t.x, dz = p.z - t.z
      const d = Math.hypot(dx, dz) || 1
      p.x += (dx / d) * 0.8
      p.z += (dz / d) * 0.8
      p.vx *= 0.2; p.vz *= 0.2
      p.crashT = 1.2
      p.treeCd = 0.7
      events.push({ type: 'tree', what: 'TREE!' })
    } else {
      const r = rockHit(p.x, p.z, 0.45, cfg)
      if (r && p.y - heightAt(p.x, p.z, cfg) < r.s * 0.9) {
        const dx = p.x - r.x, dz = p.z - r.z
        const d = Math.hypot(dx, dz) || 1
        p.x += (dx / d) * 0.8
        p.z += (dz / d) * 0.8
        p.vx *= 0.25; p.vz *= 0.25
        p.crashT = 1.2
        p.treeCd = 0.7
        events.push({ type: 'tree', what: 'ROCK!' })
      }
    }
  }
  return events
}
