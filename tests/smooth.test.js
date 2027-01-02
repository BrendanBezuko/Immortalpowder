import { describe, expect, it } from 'vitest'
import { RatioScaler } from '../src/quality.js'

// (the screen shows a frame at the next tick, so the times come in whole ones)
const TICK = 1000 / 60
// a graphics chip that needs `dots` ms at two dots a pixel and `rest` ms whatever the resolution, on a 60 Hz screen
const play = (s, dots, rest, seconds) => {
  let changes = 0
  for (let t = 0, shown = 0; t < seconds * 1000;) {
    t += Math.max(TICK, rest + dots * (s.ratio / 2) ** 2)
    const now = Math.floor(t / TICK + 1e-6) * TICK
    if (s.sample(now - shown)) changes++
    shown = now
  }
  return changes
}
const sharp = () => { const s = new RatioScaler(); s.reset(2); return s }

describe('High keeps up on a sharp screen', () => {
  it('leaves a fast computer at full sharpness', () => {
    const s = sharp()
    expect(play(s, 8, 4, 60)).toBe(0)
    expect(s.ratio).toBe(2)
  })
  it('gets a slow one smooth within a few seconds, and then leaves it alone', () => {
    const s = sharp()
    expect(play(s, 30, 4, 10)).toBeLessThanOrEqual(3)
    expect(4 + 30 * (s.ratio / 2) ** 2).toBeLessThan(18.5)
    expect(s.ratio).toBeGreaterThanOrEqual(1)
    expect(play(s, 30, 4, 60)).toBe(0)
  })
  it('never goes below one dot a pixel on a sharp screen', () => {
    const s = sharp()
    play(s, 120, 0, 60)
    expect(s.ratio).toBe(1)
  })
  it('gives the sharpness back when the dots are not what is slow', () => {
    const s = sharp()
    play(s, 0, 33, 8)
    expect(s.ratio).toBe(2)
  })
  it('takes no notice of single hitches', () => {
    const s = sharp()
    for (let i = 0; i < 2000; i++) s.sample(i % 10 ? 16.7 : 120)
    expect(s.ratio).toBe(2)
  })
})
