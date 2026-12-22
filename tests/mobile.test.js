import { describe, it, expect } from 'vitest'
import { deviceDefaults, DEFAULTS, SCHEMA } from '../src/config.js'
import { stickOutput, mergePads } from '../src/touch.js'
import { QUALITY, ResScaler } from '../src/quality.js'

describe('phone defaults', () => {
  it('phones start in the low-resolution mode, computers do not', () => {
    expect(deviceDefaults(true).quality).toBe('mobile')
    expect(deviceDefaults(false)).toEqual(DEFAULTS)
  })
  it('every graphics option has a cost profile', () => {
    const opts = SCHEMA.find((s) => s.key === 'quality').options.map((o) => o[0])
    expect(opts.sort()).toEqual(Object.keys(QUALITY).sort())
  })
})

describe('thumb stick', () => {
  it('steers proportionally, with a dead centre and a limit', () => {
    expect(stickOutput(3, 0).steer).toBe(0)
    expect(stickOutput(28, 0).steer).toBeGreaterThan(0)
    expect(stickOutput(28, 0).steer).toBeLessThan(stickOutput(45, 0).steer)
    expect(stickOutput(-500, 0).steer).toBe(-1)
  })
  it('up tucks, down brakes, sideways does neither', () => {
    expect(stickOutput(0, -50)).toMatchObject({ tuck: true, brake: false })
    expect(stickOutput(0, 50)).toMatchObject({ tuck: false, brake: true })
    expect(stickOutput(50, 10)).toMatchObject({ tuck: false, brake: false })
  })
  it('works alongside a gamepad', () => {
    expect(mergePads(null, null)).toBe(null)
    expect(mergePads({ steer: 0, pause: true }, { steer: 0.5, jumpHeld: true })).toEqual({ steer: 0.5, pause: true, jumpHeld: true })
  })
})

describe('resolution scaler', () => {
  const run = (s, ms, n = 90) => { for (let i = 0; i < n; i++) s.sample(ms) }
  it('leaves a fast phone alone', () => {
    const s = new ResScaler()
    run(s, 16.7, 900)
    expect(s.scale).toBe(1)
  })
  it('steps down while that helps and stops once smooth', () => {
    const s = new ResScaler()
    run(s, 40)
    expect(s.scale).toBe(0.85)
    run(s, 30)
    expect(s.scale).toBe(0.7)
    run(s, 17, 900)
    expect(s.scale).toBe(0.7)
  })
  it('gives the resolution back when frames are capped, not slow', () => {
    const s = new ResScaler()
    run(s, 33.3, 900)
    expect(s.scale).toBe(1)
  })
})
