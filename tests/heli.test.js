import { describe, expect, it } from 'vitest'
import { DEFAULTS } from '../src/config.js'
import { heightAt } from '../src/terrain.js'
import { HELI, autopilot, createHeli, heliExit, stepHeli, summitNear } from '../src/heli.js'

const flat = { ...DEFAULTS, slope: 0, bumpiness: 0, cliffs: 0, features: 0, pillows: 0, park: 0, treeDensity: 0, heliAssist: 0 }
const run = (s, input, cfg = flat, seconds = 1, dt = 1 / 60) => {
  const events = []
  for (let t = 0; t < seconds; t += dt) events.push(...stepHeli(s, input, cfg, Math.min(dt, seconds - t)))
  return events
}
const dem = (fn, size = 151, res = 10) => {
  const data = new Float32Array(size * size)
  for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) data[z * size + x] = fn((x - (size - 1) / 2) * res, (z - (size - 1) / 2) * res)
  return { data, size, res, px0: (size - 1) / 2, pz0: (size - 1) / 2, treeline: 4000 }
}

describe('pure helicopter flight', () => {
  it('holds a hands-off hover and remains deterministic', () => {
    const a = createHeli(flat, { x: 0, z: 0 }), b = createHeli(flat, { x: 0, z: 0 })
    const takeoff = run(a, { lift: 1 }); run(b, { lift: 1 })
    expect(takeoff.some((e) => e.type === 'takeoff')).toBe(true)
    run(a, {} , flat, 12); run(b, {}, flat, 12)
    expect([a.x, a.y, a.z, a.vx, a.vy, a.vz]).toEqual([b.x, b.y, b.z, b.vx, b.vy, b.vz])
    expect(Math.hypot(a.vx, a.vz)).toBeLessThan(0.01)
    expect(a.alt).toBeGreaterThan(HELI.skid)
  })

  it('flies, auto clears a synthetic ridge, and descends to the target', () => {
    const ridge = dem((x, z) => 110 * Math.exp(-(x * x) / 2600) + z * 0.03)
    const cfg = { ...flat, dem: ridge, heliAssist: 1 }
    const s = createHeli(cfg, { x: -500, z: 0 })
    let touched = 0
    for (let i = 0; i < 12000; i++) {
      const input = autopilot(s, { x: 500, z: 0 }, cfg)
      touched += stepHeli(s, input, cfg, 1 / 60).filter((e) => e.type === 'touchdown').length
      if (Math.abs(s.x - 500) < 5 && Math.abs(s.z) < 5 && s.grounded) break
    }
    expect(s.x).toBeGreaterThan(450)
    expect(s.y - heightAt(s.x, s.z, cfg)).toBeLessThan(4)
    expect(touched).toBeGreaterThan(0)
  })

  it('covers two kilometres and lands under autopilot on generated seeds', () => {
    for (const seed of [4, 19, 82]) {
      const cfg = { ...flat, seed, slope: 0.32, heliAssist: 1 }
      const s = createHeli(cfg, { x: -1000, z: 0 })
      let landed = false
      for (let i = 0; i < 5000; i++) {
        const events = stepHeli(s, autopilot(s, { x: 1000, z: 0 }, cfg), cfg, 1 / 20)
        if (events.some((e) => e.type === 'touchdown') && s.x > 950) landed = true
        if (landed && s.grounded && Math.hypot(s.vx, s.vz) < 2) break
      }
      expect(s.x, `seed ${seed}`).toBeGreaterThan(950)
      expect(s.y - heightAt(s.x, s.z, cfg), `seed ${seed}`).toBeLessThan(4)
      expect(landed, `seed ${seed} ${JSON.stringify({ x: s.x, z: s.z, alt: s.alt, grounded: s.grounded, speed: Math.hypot(s.vx, s.vz) })}`).toBe(true)
    }
  })

  it('keeps air exit velocity and finds the top of a synthetic cone', () => {
    const cone = dem((x, z) => 300 - Math.hypot(x, z) * 0.3)
    const cfg = { ...flat, dem: cone }
    const s = createHeli(cfg, { x: 0, z: 0 })
    s.grounded = false; s.vx = 12; s.vy = 2; s.vz = -4
    expect(heliExit(s, cfg)).toMatchObject({ vx: 12, vy: 2, vz: -4, air: true })
    const peak = summitNear(120, 0, cfg, 200)
    expect(Math.hypot(peak.x, peak.z)).toBeLessThan(30)
  })

  it('stays finite and above ground at both supported step sizes', () => {
    for (const dt of [1 / 20, 1 / 120]) {
      const s = createHeli(flat)
      for (let i = 0; i < 60 / dt; i++) {
        stepHeli(s, { forward: Math.sin(i), strafe: Math.cos(i * 0.7), lift: Math.sin(i * 0.2), turn: Math.cos(i * 0.1) }, flat, dt)
        expect(Number.isFinite(s.y)).toBe(true)
        expect(s.y).toBeGreaterThanOrEqual(heightAt(s.x, s.z, flat))
      }
    }
  })
  it('climbs as high as you hold it, and stays there hands off', () => {
    const cfg = { ...DEFAULTS, treeDensity: 0 }, s = createHeli(cfg)
    for (let i = 0; i < 1800; i++) stepHeli(s, { lift: 1 }, cfg, 1 / 60)
    expect(s.alt).toBeGreaterThan(300)
    for (let i = 0; i < 240; i++) stepHeli(s, {}, cfg, 1 / 60)
    const y = s.y
    for (let i = 0; i < 600; i++) stepHeli(s, {}, cfg, 1 / 60)
    expect(Math.abs(s.y - y)).toBeLessThan(1)
    for (let i = 0; i < 6000 && !s.grounded; i++) stepHeli(s, { lift: -1 }, cfg, 1 / 60)
    expect(s.grounded).toBe(true)
    expect(s.damage).toBe(0)
  })
})
