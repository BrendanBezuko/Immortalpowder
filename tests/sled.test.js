import { describe, it, expect } from 'vitest'
import { DEFAULTS } from '../src/config.js'
import { heightAt, treesInRect } from '../src/terrain.js'
import { createSled, stepSled, sledExit, sledSeat, sledKeys, SLED } from '../src/sled.js'

const base = { ...DEFAULTS, slope: 0, bumpiness: 0, cliffs: 0, treeDensity: 0, features: 0, pillows: 0, park: 0, water: 0, conditions: 'packed' }
const run = (s, c, input, n, dt = 1 / 60) => {
  for (let i = 0; i < n; i++) stepSled(s, input, c, dt)
  return s
}

describe('sled', () => {
  it('exports a serialisable state and rider seat/exit', () => {
    const s = createSled(base, { x: 2, z: -5, h: 0.2 })
    expect(JSON.parse(JSON.stringify(s)).susp).toEqual(s.susp)
    expect(sledSeat(s).y).toBeGreaterThan(s.y)
    expect(Number.isFinite(sledExit(s, base).x)).toBe(true)
  })

  it('accelerates toward its packed snow top speed and brakes to a stop', () => {
    const c = { ...base, slope: 0.01 }
    const s = run(createSled(c), c, { throttle: 1 }, 600)
    expect(Math.hypot(s.vx, s.vz)).toBeGreaterThan(36)
    expect(Math.hypot(s.vx, s.vz)).toBeLessThanOrEqual(SLED.topSpeed + 0.01)
    run(s, c, { brake: 1 }, 180)
    expect(Math.hypot(s.vx, s.vz)).toBeLessThan(0.8)
  })

  it('climbs a 40 degree packed face under power', () => {
    const c = { ...base, slope: Math.tan(40 * Math.PI / 180) }
    const s = createSled(c, { z: -180 })
    s.h = Math.PI
    s.vx = 0
    s.vz = 8
    run(s, c, { throttle: 1 }, 300)
    expect(s.z).toBeGreaterThan(-180)
    expect(Number.isFinite(s.y)).toBe(true)
  })

  it('turns equally in either direction and repeats deterministically', () => {
    const c = { ...base, slope: 0.01 }
    const turn = (direction) => run(createSled(c), c, { throttle: 0.7, steer: direction }, 120).h
    expect(turn(1)).toBeCloseTo(-turn(-1), 2)
    const a = run(createSled(c), c, { throttle: 0.5, steer: 0.4 }, 100)
    const b = run(createSled(c), c, { throttle: 0.5, steer: 0.4 }, 100)
    expect([a.x, a.y, a.z, a.h]).toEqual([b.x, b.y, b.z, b.h])
  })

  it('keeps 20 Hz and 120 Hz results close', () => {
    const c = { ...base, slope: 0.01 }
    const a = run(createSled(c), c, { throttle: 0.65, steer: 0.25 }, 120, 1 / 20)
    const b = run(createSled(c), c, { throttle: 0.65, steer: 0.25 }, 720, 1 / 120)
    expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(2.5)
    expect(Math.hypot(a.vx - b.vx, a.vz - b.vz)).toBeLessThan(2.5)
  })

  it('lands from a jump and stays above rough terrain across seeds', () => {
    const jumpCfg = { ...base, slope: 0.65, bumpiness: 7, cliffs: 0.8, pillows: 0.7, features: 0.7 }
    const s = createSled(jumpCfg, { z: -170 })
    s.vz = -28
    s.vy = 7
    s.grounded = false
    let landed = false
    for (let i = 0; i < 240; i++) landed ||= stepSled(s, {}, jumpCfg, 1 / 60).some((e) => e.type === 'land')
    expect(landed).toBe(true)
    for (let seed = 3; seed < 6; seed++) {
      const c = { ...jumpCfg, seed }, p = createSled(c, { z: -100 })
      for (let i = 0; i < 3600; i++) {
        stepSled(p, { throttle: i % 90 < 45 ? 0.75 : 0.1, steer: Math.sin(i * 0.17), brake: i % 160 < 8 ? 0.5 : 0 }, c, 1 / 60)
        expect(p.y + 0.001).toBeGreaterThanOrEqual(heightAt(p.x, p.z, c))
      }
    }
  })

  it('crashes at a tree, stays parked on a slope, and enters water safely', () => {
    const c = { ...base, slope: 0.1, treeDensity: 0.8 }
    const t = treesInRect(-300, -600, 300, -20, c)[0]
    expect(t).toBeTruthy()
    const p = createSled(c, { x: t.x, z: t.z + 0.6 })
    p.vz = -18
    expect(stepSled(p, {}, c, 1 / 60).some((e) => e.type === 'crash' && e.reason === 'tree')).toBe(true)
    const parked = createSled(c, { z: -40 })
    parked.parked = true
    const y = parked.y
    run(parked, c, { throttle: 1 }, 120)
    expect(parked.y).toBe(y)
    expect(parked.z).toBe(-40)
    expect(sledExit(parked, c)).toHaveProperty('z')
    const size = 64, data = new Float32Array(size * size)
    const lakeCfg = { ...base, dem: { size, data, res: 8, px0: 32, pz0: 32, treeline: 2500 }, relief: 1 }
    const wetSled = createSled(lakeCfg)
    const splash = stepSled(wetSled, {}, lakeCfg, 1 / 60)
    expect(splash.some((e) => e.type === 'splash')).toBe(true)
    expect(Number.isFinite(wetSled.x) && Number.isFinite(wetSled.z)).toBe(true)
    const skip = createSled(lakeCfg)
    skip.vz = -20
    const skim = stepSled(skip, {}, lakeCfg, 1 / 60)
    expect(skim.some((e) => e.type === 'splash')).toBe(false)
    expect(skip.grounded).toBe(false)
  })
  it('takes off by itself where the ground falls away, and sits close to the snow on a steep face', () => {
    const steep = { ...base, slope: 1 }, s = createSled(steep, { z: -100 })
    run(s, steep, {}, 30)
    expect(Math.abs(s.y - heightAt(s.x, s.z, steep) - SLED.ride)).toBeLessThan(0.25)
    let flew = 0
    for (let seed = 1; seed < 5; seed++) {
      const c = { ...DEFAULTS, seed }, q = createSled(c)
      for (let i = 0; i < 900; i++) { stepSled(q, { throttle: 1 }, c, 1 / 60); flew = Math.max(flew, q.airTime) }
    }
    expect(flew).toBeGreaterThan(0.4)
  })
  it('brakes with the back key, then backs up', () => {
    const c = { ...base, slope: 0.01 }, s = run(createSled(c), c, { throttle: 1 }, 120), keys = sledKeys({ brake: true })
    run(s, c, keys, 90)
    expect(s.trackV).toBeLessThan(4)
    run(s, c, keys, 120)
    expect(s.trackV).toBeLessThan(-3)
  })
})
