import { heightAt, gradAt, treeHit, rockHit } from './terrain.js'

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v))
const mix = (a, b, k) => a + (b - a) * k
const TAU = Math.PI * 2

export const HELI = {
  skid: 1.35, rotorUp: 1.7, rotorDown: 0.8, maxSpeed: 75, cruiseSpeed: 49, boostSpeed: 75,
  forwardAccel: 19, sideAccel: 13, yawRate: 1.1, bank: 0.48, pitch: 0.25,
  liftAccel: 17, gravity: 9.81, hoverHeight: 7, ceiling: 1500, assistHeight: 32,
  damping: 0.72, verticalDamping: 1.9, collisionRadius: 3.1, climb: 14, sink: 11, settleSpeed: 2.4,
}

const ground = (x, z, cfg) => heightAt(x, z, cfg)
const blocked = (x, z, cfg, radius = HELI.collisionRadius) =>
  !!(treeHit(x, z, radius, cfg) || rockHit(x, z, radius, cfg) || cfg.resort?.solid?.(x, z, radius))

function mapClamp(x, z, cfg) {
  const d = cfg.dem
  if (!d) return { x, z }
  const r = d.res, minX = (0 - d.px0 + 1) * r, maxX = (d.size - 2 - d.px0) * r
  const minZ = (0 - d.pz0 + 1) * r, maxZ = (d.size - 2 - d.pz0) * r
  return { x: clamp(x, minX, maxX), z: clamp(z, minZ, maxZ) }
}

export function createHeli(cfg, at = {}) {
  const x = Number.isFinite(at.x) ? at.x : 0, z = Number.isFinite(at.z) ? at.z : 0
  const y = ground(x, z, cfg) + HELI.skid
  return { x, y, z, vx: 0, vy: 0, vz: 0, h: Number.isFinite(at.h) ? at.h : 0, pitch: 0, roll: 0, yawV: 0,
    rotor: 0, rotorA: 0, tailA: 0, hold: y, grounded: true, alt: HELI.skid, power: 0, wash: 0, damage: 0, crashT: 0, parked: true }
}

function finiteState(s) {
  for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'h', 'pitch', 'roll', 'yawV', 'rotor', 'rotorA', 'tailA', 'alt', 'hold', 'power', 'wash', 'damage', 'crashT'])
    if (!Number.isFinite(s[k])) s[k] = 0
  s.rotor = clamp(s.rotor, 0, 1)
}

export function stepHeli(s, input = {}, cfg, dt) {
  dt = clamp(Number.isFinite(dt) ? dt : 1 / 60, 0, 0.05)
  const events = []
  if (!dt) return events
  const wasGrounded = s.grounded
  const f = clamp(input.forward || 0, -1, 1), side = clamp(input.strafe || 0, -1, 1)
  const turn = clamp(input.turn || 0, -1, 1), lift = clamp(input.lift || 0, -1, 1)
  const active = Math.abs(f) + Math.abs(side) + Math.abs(turn) + Math.abs(lift) > 0.02 || input.boost
  s.power = mix(s.power, active ? 1 : 0, 1 - Math.exp(-dt * 2.4))
  const rotorTarget = active ? 1 : s.grounded ? 0.15 : 0.96
  s.rotor = mix(s.rotor, rotorTarget, 1 - Math.exp(-dt * (active ? HELI.rotorUp : HELI.rotorDown)))
  s.rotorA = (s.rotorA + dt * (12 + s.rotor * 38)) % TAU
  s.tailA = (s.tailA + dt * (17 + s.rotor * 54)) % TAU
  s.yawV = mix(s.yawV, turn * HELI.yawRate * (0.25 + s.rotor * 0.75), 1 - Math.exp(-dt * 5))
  s.h += s.yawV * dt
  const sn = Math.sin(s.h), cs = Math.cos(s.h)
  const forward = (s.vx * sn - s.vz * cs), lateral = s.vx * cs + s.vz * sn
  const target = (input.boost ? HELI.boostSpeed : HELI.cruiseSpeed) * f
  const nf = forward + (target - forward) * (1 - Math.exp(-dt * (f ? 1.65 : 0.8))) + f * HELI.forwardAccel * dt * (1 - Math.min(1, Math.abs(forward) / HELI.maxSpeed))
  const nl = lateral + side * HELI.sideAccel * dt - lateral * Math.min(1, dt * (side ? 1.2 : 2.1))
  s.vx = sn * nf + cs * nl
  s.vz = -cs * nf + sn * nl
  const speed = Math.hypot(s.vx, s.vz)
  if (speed > HELI.maxSpeed) { s.vx *= HELI.maxSpeed / speed; s.vz *= HELI.maxSpeed / speed }
  s.pitch = mix(s.pitch, clamp(-f * HELI.pitch - nf / HELI.maxSpeed * 0.13, -0.38, 0.38), 1 - Math.exp(-dt * 3))
  s.roll = mix(s.roll, clamp(side * HELI.bank + turn * 0.12, -0.65, 0.65), 1 - Math.exp(-dt * 3))

  const assist = cfg.heliAssist !== 0 && s.rotor > 0.55
  const look = clamp(speed * 2.4 + 12, 18, 190)
  // up and down by hand sets how fast it climbs; hands off it stays at the height it was left at
  let climb = lift * (lift > 0 ? HELI.climb : HELI.sink)
  if (lift || s.grounded) s.hold = s.y + s.vy * 0.4
  else climb = clamp((s.hold - s.y) * 1.6, -HELI.sink, HELI.climb)
  if (!s.grounded && climb < 0) climb = Math.max(climb, -1.2 - Math.max(0, s.alt - HELI.skid) * 0.8) // it slows down by itself above the snow
  if (assist && speed > 1 && lift >= -0.1) {
    for (let i = 1; i <= 6; i++) {
      const q = i / 6, gx = s.x + s.vx * look * q / Math.max(speed, 1), gz = s.z + s.vz * look * q / Math.max(speed, 1)
      const need = ground(gx, gz, cfg) + HELI.hoverHeight + speed * 0.36 - s.y
      if (need > 0) { climb = Math.max(climb, clamp(need * 1.5, 0, 26)); s.hold = Math.max(s.hold, s.y + need) }
    }
  }
  if (s.alt > HELI.ceiling - 20) { climb = Math.min(climb, (HELI.ceiling - s.alt) * 0.5); s.hold = Math.min(s.hold, s.y) }
  const gravity = HELI.gravity
  // enough blade speed carries it; below that it only gets lighter on its skids
  if (s.rotor > 0.55) s.vy += clamp((climb - s.vy) * 3.2, -12, HELI.liftAccel) * dt
  else s.vy -= gravity * (1 - s.rotor) * dt
  s.vy = clamp(s.vy, -30, 22)

  const p = mapClamp(s.x + s.vx * dt, s.z + s.vz * dt, cfg)
  s.x = p.x; s.z = p.z
  const gy = ground(s.x, s.z, cfg)
  const { gx, gz } = gradAt(s.x, s.z, cfg, 1.5)
  const slope = Math.hypot(gx, gz)
  const skidClearance = HELI.skid + Math.min(0.7, slope * 0.22)
  s.y += s.vy * dt
  if (s.rotor > 0.55 && speed > 3 && s.alt < 14 && blocked(s.x, s.z, cfg)) {
    s.damage = clamp(s.damage + dt * speed * 0.018, 0, 1)
    if (s.damage > 0.55 && s.crashT <= 0) { s.crashT = 1; events.push({ type: 'crash', reason: 'obstacle' }) }
    s.vx *= 0.72; s.vz *= 0.72
    events.push({ type: 'bump' })
  }
  if (s.y <= gy + skidClearance) {
    const impact = Math.max(0, -s.vy)
    if (!s.grounded) events.push({ type: 'touchdown', soft: impact < 3.2 && slope < 0.58, impact })
    s.y = gy + skidClearance
    if (impact > 9 || (slope > 0.95 && impact > 4)) { // set down gently on a face too steep for it, it only slides
      s.damage = clamp(s.damage + dt + impact * 0.025, 0, 1)
      if (s.crashT <= 0) { s.crashT = 1; events.push({ type: 'crash', reason: slope > 0.95 ? 'slope' : 'hard landing' }) }
    }
    if (s.rotor > 0.55 && lift > 0.12) {
      s.grounded = false; s.parked = false; s.vy = Math.max(s.vy, 1.5)
    } else {
      s.grounded = true
      s.vy = 0
      s.vx *= Math.exp(-dt * (slope > 0.58 ? 0.2 : 2.8)); s.vz *= Math.exp(-dt * (slope > 0.58 ? 0.2 : 2.8))
      if (slope > 0.58) { s.x -= gx * dt * 0.4; s.z -= gz * dt * 0.4 }
      else { s.pitch = mix(s.pitch, Math.atan(gx * sn - gz * cs), dt * 4); s.roll = mix(s.roll, -Math.atan(gx * cs + gz * sn), dt * 4) }
      if (speed < HELI.settleSpeed && s.rotor < 0.4) s.parked = true
    }
  } else s.grounded = false
  if (s.alt > HELI.ceiling) { s.y = gy + HELI.ceiling; s.vy = Math.min(0, s.vy) }
  s.alt = Math.max(0, s.y - gy)
  s.wash = clamp(s.rotor * (s.alt < 16 ? 1 - s.alt / 24 : 0.3), 0, 1)
  if (wasGrounded && !s.grounded) events.push({ type: 'takeoff' })
  s.crashT = Math.max(0, s.crashT - dt)
  finiteState(s)
  return events
}

// W and S forward and back, A and D turn, Space up, Shift down
export function heliKeys(i) {
  const turn = i.steer || (i.right ? 1 : 0) - (i.left ? 1 : 0), forward = (i.tuck ? 1 : 0) - (i.brake ? 1 : 0)
  return { forward, strafe: 0, turn, lift: (i.jumpHeld ? 1 : 0) - (i.lower ? 1 : 0), boost: forward > 0 }
}

export function heliSeat(s) {
  return { x: s.x + Math.sin(s.h) * 0.35, y: s.y + 1.65, z: s.z - Math.cos(s.h) * 0.35 }
}

export function heliExit(s, cfg) {
  const x = s.x + Math.cos(s.h) * 2.2, z = s.z + Math.sin(s.h) * 2.2
  const gy = ground(x, z, cfg), air = !s.grounded
  return { x, y: air ? s.y - 0.3 : gy, z, vx: air ? s.vx : 0, vy: air ? s.vy : 0, vz: air ? s.vz : 0, h: s.h, air }
}

export function autopilot(s, target, cfg) {
  const dx = target.x - s.x, dz = target.z - s.z, dist = Math.hypot(dx, dz)
  const desiredH = Math.atan2(dx, -dz), err = Math.atan2(Math.sin(desiredH - s.h), Math.cos(desiredH - s.h))
  const there = ground(target.x, target.z, cfg), desiredY = there + (target.hover ?? HELI.skid)
  if (s.grounded && dist > 8) return { forward: 0, strafe: 0, turn: clamp(err, -1, 1), lift: 1 }
  const sn = Math.sin(s.h), cs = Math.cos(s.h), ahead = dx * sn - dz * cs, beside = dx * cs + dz * sn
  if (dist < 30) { // over the spot: it slides to the middle whichever way it faces, and comes down as it gets there
    const push = (gap, v) => clamp(gap * 0.06 - v * 0.1, -0.5, 0.5)
    const down = dist < 4 ? desiredY - 1.5 : desiredY + 6 + dist * 0.3
    return { forward: push(ahead, s.vx * sn - s.vz * cs), strafe: push(beside, s.vx * cs + s.vz * sn), turn: 0, lift: target.hover == null || dist >= 4 ? s.grounded ? 0 : clamp((down - s.y) * 0.15, -1, 1) : clamp((desiredY - s.y) * 0.15, -1, 1) }
  }
  const forward = clamp((dist - 12) / 260, 0.1, 1) * Math.max(0, Math.cos(err))
  const lift = clamp((Math.max(there + 16, ground(s.x, s.z, cfg) + 34) - s.y) * 0.06, -0.8, 1)
  return { forward, strafe: 0, turn: clamp(err * 1.3, -1, 1), lift, boost: dist > 500 && Math.abs(err) < 0.35 }
}

export function summitNear(x, z, cfg, reach = 500) {
  let best = null, bestScore = -Infinity
  const spacing = clamp(reach / 18, 12, 36), steps = Math.ceil(reach / spacing)
  for (let iz = -steps; iz <= steps; iz++) for (let ix = -steps; ix <= steps; ix++) {
    const qx = x + ix * spacing, qz = z + iz * spacing
    if (Math.hypot(qx - x, qz - z) > reach || blocked(qx, qz, cfg, 5)) continue
    const y = ground(qx, qz, cfg), { gx, gz } = gradAt(qx, qz, cfg, 2), slope = Math.hypot(gx, gz)
    if (slope > 0.58) continue
    const clear = [-4, 0, 4].every((a) => [-4, 0, 4].every((b) => !blocked(qx + a, qz + b, cfg, 2.5)))
    if (!clear) continue
    const score = y - slope * 18 - Math.hypot(qx - x, qz - z) * 0.012
    if (score > bestScore) { bestScore = score; best = { x: qx, z: qz, y } }
  }
  return best || { x, z, y: ground(x, z, cfg) }
}
