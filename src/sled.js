import { heightAt, treeHit, rockHit } from './terrain.js'
import { surfaceAt } from './snow.js'
import { ashore } from './still.js'

const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

export const SLED = {
  length: 3.15, width: 1.22, trackWidth: 0.62, mass: 285,
  topSpeed: 42, acceleration: 15, reverseSpeed: 8, brake: 17,
  climbAngle: 40 * Math.PI / 180, climbPower: 1.35, sideGrip: 7.8,
  airPitch: 1.45, suspension: 0.62, crashSpeed: 10, waterSkipSpeed: 12, ride: 0.42, droop: 0.15, hardest: 15,
}

function ground(x, z, c) { return heightAt(x, z, c) }
function sample(x, z, h, c) {
  const fx = Math.sin(h), fz = -Math.cos(h), rx = Math.cos(h), rz = Math.sin(h)
  const front = ground(x + fx * 1.2, z + fz * 1.2, c)
  const rear = ground(x - fx * 1.2, z - fz * 1.2, c)
  const left = ground(x - rx * 0.52, z - rz * 0.52, c)
  const right = ground(x + rx * 0.52, z + rz * 0.52, c)
  const mid = (front + rear + left + right) * 0.25
  const along = (front - rear) / 2.4, across = (right - left) / 1.04
  const g = { gx: Math.sin(h) * along + Math.cos(h) * across, gz: -Math.cos(h) * along + Math.sin(h) * across }
  return { front, rear, left, right, mid, g, pitch: Math.atan(along), roll: Math.atan(across) }
}
function snow(x, z, g, c, y) { return surfaceAt(x, z, g.gx, g.gz, c, 0, y) }
function safeNumber(v, fallback = 0) { return Number.isFinite(v) ? v : fallback }

export function createSled(cfg, start = {}) {
  const x = safeNumber(start.x), z = safeNumber(start.z), h = safeNumber(start.h)
  const q = sample(x, z, h, cfg), surf = snow(x, z, q.g, cfg, q.mid)
  return {
    x, y: q.mid + 0.54, z, vx: 0, vy: 0, vz: 0, h, pitch: q.pitch, roll: q.roll,
    yawV: 0, pitchV: 0, grounded: true, airTime: 0, throttle: 0, rpm: 0,
    track: 0, trackV: 0, skiTurn: 0, lean: 0,
    susp: { front: 0.18, rear: 0.18 }, stuck: 0, surf, crashT: 0, parked: false,
    contact: q, surfX: x, surfZ: z, surfAge: 0, collisionAge: 2,
  }
}

function collision(x, z, c, speed) {
  if (c.resort?.solid?.(x, z, 0.9)) return 'building'
  if (treeHit(x, z, 0.72, c)) return 'tree'
  if (rockHit(x, z, 0.72, c)) return 'rock'
  return null
}

function shore(x, z, c) {
  if (c.dem) {
    const p = ashore(x, z, c)
    if (p && Number.isFinite(p.x) && Number.isFinite(p.z)) return p
  }
  for (let r = 2; r <= 60; r += 2) for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, X = x + Math.cos(a) * r, Z = z + Math.sin(a) * r
    const g = sample(X, Z, 0, c), p = snow(X, Z, g.g, c, g.mid)
    if (!p.river && !p.pond) return { x: X, z: Z }
  }
  return { x, z }
}

export function stepSled(s, input = {}, cfg, dt) {
  const events = []
  if (!Number.isFinite(dt) || dt <= 0) return events
  if (dt <= 1 / 60) {
    step(s, input, cfg, dt, events)
    return events
  }
  const steps = Math.max(1, Math.ceil(dt / (1 / 20))), d = dt / steps
  for (let i = 0; i < steps; i++) step(s, input, cfg, d, events)
  return events
}

function step(s, input, c, dt, events) {
  let throttle = clamp(safeNumber(input.throttle), 0, 1), brake = clamp(safeNumber(input.brake), 0, 1)
  if (input.back) { // one key for both: it brakes while you go forward, and backs up once you stand
    if (s.vx * Math.sin(s.h) - s.vz * Math.cos(s.h) > 1 || !s.grounded) brake = 1
    else { throttle = 1; input = { ...input, reverse: true } }
  }
  const steer = clamp(safeNumber(input.steer), -1, 1), lean = clamp(safeNumber(input.lean), -1, 1)
  if (s.parked) {
    s.vx = s.vy = s.vz = s.yawV = 0
    s.throttle = s.rpm = 0
    s.trackV = 0
    return
  }
  s.crashT = Math.max(0, s.crashT - dt)
  const speed = Math.hypot(s.vx, s.vz), q = s.contact || sample(s.x, s.z, s.h, c), surf = s.surf
  const forward = s.vx * Math.sin(s.h) - s.vz * Math.cos(s.h)
  const reverse = input.reverse ? -1 : 1
  const power = throttle * reverse
  const slopeAlong = q.g.gx * Math.sin(s.h) - q.g.gz * Math.cos(s.h)
  const angle = Math.atan(slopeAlong)
  const climb = Math.max(0, angle - SLED.climbAngle)
  const soft = surf.depth * (1 - surf.hard)
  const grip = (5.1 + surf.hard * 5.5 - soft * 2.2) * (surf.kind === 'ice' ? 0.55 : 1)
  const drag = 0.08 + soft * (speed < 12 ? 0.68 : 0.18) + surf.wet * 0.5
  const gravity = Math.max(0, safeNumber(c.gravity, 18))
  if (s.grounded) {
    const accel = power * SLED.acceleration - brake * Math.sign(forward) * SLED.brake - forward * drag
    const hill = -gravity * Math.sin(angle)
    const powerLoss = climb * gravity * 2.5
    const a = accel + hill - powerLoss
    s.vx += Math.sin(s.h) * a * dt
    s.vz -= Math.cos(s.h) * a * dt
    const limit = input.reverse ? SLED.reverseSpeed : SLED.topSpeed
    const v = Math.hypot(s.vx, s.vz)
    if (v > limit) {
      s.vx *= limit / v
      s.vz *= limit / v
    }
    const targetYaw = steer * (0.22 + Math.min(speed, 30) * 0.022) * (0.35 + grip * 0.08)
    const drift = Math.max(0, speed - grip * 2.1) / Math.max(speed, 1)
    const yawTarget = targetYaw * (1 + drift * Math.abs(steer) * 0.55)
    s.yawV += (yawTarget - s.yawV) * (1 - Math.exp(-(2.5 + grip * 0.45) * dt))
    s.h += s.yawV * dt
    const sideX = Math.cos(s.h), sideZ = Math.sin(s.h)
    const side = s.vx * sideX + s.vz * sideZ
    s.vx -= sideX * side * Math.min(1, grip * dt * (1 - drift * 0.55))
    s.vz -= sideZ * side * Math.min(1, grip * dt * (1 - drift * 0.55))
  } else {
    s.airTime += dt
    s.vy -= gravity * dt
    s.pitchV += (throttle - brake) * SLED.airPitch * dt
    s.pitchV *= Math.exp(-1.7 * dt)
    s.pitch += s.pitchV * dt
    s.yawV += steer * 0.65 * dt
    s.h += s.yawV * dt
    s.vx += Math.sin(s.h) * throttle * 1.2 * dt
    s.vz -= Math.cos(s.h) * throttle * 1.2 * dt
  }
  const nx = s.x + s.vx * dt, nz = s.z + s.vz * dt
  s.collisionAge = (s.collisionAge || 0) + 1
  const checkHit = s.collisionAge >= 2 || speed < 0.2
  const hit = checkHit ? collision(nx, nz, c, speed) : null
  if (checkHit) s.collisionAge = 0
  if (hit) {
    if (speed > SLED.crashSpeed) {
      events.push({ type: 'crash', reason: hit })
      s.crashT = 1.2
      s.vx *= -0.2
      s.vz *= -0.2
      s.vy = Math.max(s.vy, 2.5)
      s.grounded = false
    } else events.push({ type: 'hit' })
  } else {
    s.x = nx
    s.z = nz
  }
  const g = sample(s.x, s.z, s.h, c)
  s.contact = g
  s.surfAge = (s.surfAge || 0) + 1
  if (s.surfAge >= 5 || (s.x - s.surfX) ** 2 + (s.z - s.surfZ) ** 2 >= 9) {
    s.surf = snow(s.x, s.z, g.g, c, g.mid)
    s.surfX = s.x
    s.surfZ = s.z
    s.surfAge = 0
  }
  const nextSurf = s.surf
  if (nextSurf.river || nextSurf.pond || nextSurf.water) {
    if (speed >= SLED.waterSkipSpeed && (s.grounded || s.airTime < 0.5)) {
      if (s.grounded) {
        s.vy = Math.max(s.vy, 1.6)
        s.grounded = false
        s.airTime = 0
      }
    } else {
      events.push({ type: 'splash' })
      const p = shore(s.x, s.z, c)
      s.x = p.x
      s.z = p.z
      s.y = ground(s.x, s.z, c) + 0.54
      s.vx = s.vy = s.vz = 0
      s.grounded = true
    }
  }
  const floor = Math.max(ground(s.x, s.z, c), g.mid) + SLED.ride // (not the highest of them: on a steep face it would hang in the air)
  const rise = clamp(g.g.gx * s.vx + g.g.gz * s.vz, -40, 40) // how fast the ground under it goes up or down
  if (!s.grounded && s.y + s.vy * dt <= floor) {
    // what counts is how hard it meets the slope, not how fast it falls: a steep landing is a soft one
    const impact = Math.max(0, rise - s.vy) / Math.hypot(1, g.g.gx, g.g.gz), airTime = s.airTime
    s.y = floor
    s.vy = rise
    s.grounded = true
    s.airTime = 0
    const clean = impact < 12 && Math.abs(s.pitch - g.pitch) < 0.95
    events.push({ type: 'land', clean, airTime, impact, drop: Math.max(0, airTime * airTime * gravity / 2) })
    if (!clean && impact > SLED.hardest) {
      events.push({ type: 'crash', reason: 'landing' })
      s.crashT = 1.2
      s.vx *= 0.35
      s.vz *= 0.35
    }
  } else if (s.grounded) {
    // it follows the ground until that falls away faster than the sled does: then it flies
    const fall = s.vy - gravity * dt, y = s.y + fall * dt
    if (y <= floor) { s.vy += (rise - s.vy) * Math.min(1, dt * 30); s.y = floor } else { s.vy = fall; s.y = y }
    if (s.y - floor > SLED.droop) { s.grounded = false; s.airTime = 0; s.pitchV = 0 }
  }
  else s.y += s.vy * dt
  if (s.grounded) {
    const surfaceV = s.vx * Math.sin(s.h) - s.vz * Math.cos(s.h)
    s.track += Math.abs(surfaceV) * dt
    s.trackV = surfaceV
    s.pitch += (g.pitch + clamp(throttle * 0.22 - lean * 0.12, -0.18, 0.38) - s.pitch) * Math.min(1, dt * 8)
    s.roll += (g.roll + lean * 0.12 - s.roll) * Math.min(1, dt * 7)
    s.susp.front = clamp((g.front + 0.42 - s.y) / SLED.suspension + 0.18, 0, 1)
    s.susp.rear = clamp((g.rear + 0.42 - s.y) / SLED.suspension + 0.18, 0, 1)
  }
  s.throttle = throttle
  s.rpm = clamp(0.12 + Math.abs(s.trackV) / SLED.topSpeed * 0.82 + throttle * 0.16, 0, 1)
  s.skiTurn = steer
  s.lean = lean
  const wasStuck = s.stuck
  s.stuck = smooth(2.5, 0.2, Math.abs(s.trackV)) * smooth(0.25, 0.95, surf.depth) * (s.grounded ? 1 : 0)
  if (s.stuck > 0.9 && wasStuck <= 0.9) events.push({ type: 'stuck' })
  if (![s.x, s.y, s.z, s.vx, s.vy, s.vz, s.h, s.pitch, s.roll, s.yawV].every(Number.isFinite)) {
    s.x = safeNumber(s.x)
    s.z = safeNumber(s.z)
    s.y = ground(s.x, s.z, c) + 0.54
    s.vx = s.vy = s.vz = s.yawV = 0
    s.grounded = true
    s.contact = sample(s.x, s.z, s.h, c)
  }
}

// the same keys as on the board: W gas, S brakes and then backs up, A and D steer, Space leans you back
export function sledKeys(i) {
  const steer = i.steer || (i.right ? 1 : 0) - (i.left ? 1 : 0)
  return { throttle: i.tuck ? 1 : 0, brake: i.halt ? 1 : 0, back: !!i.brake, steer, lean: i.jumpHeld ? -1 : 0 }
}

export function sledSeat(s) {
  return { x: s.x + Math.sin(s.h) * 0.25, y: s.y + 0.72, z: s.z - Math.cos(s.h) * 0.25 }
}

export function sledExit(s, c) {
  for (const side of [1, -1]) for (let d = 1.1; d <= 5; d += 0.7) {
    const x = s.x + Math.cos(s.h) * side * d, z = s.z + Math.sin(s.h) * side * d
    const g = sample(x, z, s.h, c), p = snow(x, z, g.g, c, g.mid)
    if (!p.river && !p.pond && !collision(x, z, c, 0)) return { x, y: g.mid, z }
  }
  return { x: s.x, y: ground(s.x, s.z, c), z: s.z }
}
