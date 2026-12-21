import { describe, it, expect } from 'vitest'
import { DEFAULTS } from '../src/config.js'
import { heightAt, treesInRect, treeHit } from '../src/terrain.js'
import { createPlayer, stepPlayer } from '../src/physics.js'
import { scoreLanding } from '../src/scoring.js'

const cfg = { ...DEFAULTS }
const none = {}

describe('terrain', () => {
  it('is deterministic per seed and differs between seeds', () => {
    expect(heightAt(10, -50, cfg)).toBe(heightAt(10, -50, cfg))
    expect(heightAt(10, -50, cfg)).not.toBe(heightAt(10, -50, { ...cfg, seed: 8 }))
  })
  it('descends overall toward -Z', () => {
    expect(heightAt(0, -500, cfg)).toBeLessThan(heightAt(0, 0, cfg) - 50)
  })
  it('keeps the start area free of trees', () => {
    const near = treesInRect(-30, -30, 30, 30, { ...cfg, treeDensity: 0.8 }).filter((t) => Math.hypot(t.x, t.z) < 16)
    expect(near).toHaveLength(0)
  })
  it('density 0 means no trees; higher density means more', () => {
    expect(treesInRect(-300, -600, 300, -50, { ...cfg, treeDensity: 0 })).toHaveLength(0)
    const lo = treesInRect(-300, -600, 300, -50, { ...cfg, treeDensity: 0.1 }).length
    const hi = treesInRect(-300, -600, 300, -50, { ...cfg, treeDensity: 0.6 }).length
    expect(hi).toBeGreaterThan(lo)
  })
  it('finds a tree it is standing on', () => {
    const t = treesInRect(-300, -600, 300, -50, cfg)[0]
    expect(treeHit(t.x, t.z, 0.45, cfg)).toBeTruthy()
  })
})

describe('physics', () => {
  it('a no-input rider accelerates downhill', () => {
    const c = { ...cfg, treeDensity: 0, cliffs: 0 }
    const p = createPlayer(c)
    for (let i = 0; i < 300; i++) stepPlayer(p, none, c, 1 / 60)
    expect(p.z).toBeLessThan(-30)
    expect(Math.hypot(p.vx, p.vz)).toBeGreaterThan(8)
  })
  it('steering right turns the heading right', () => {
    const c = { ...cfg, treeDensity: 0 }
    const p = createPlayer(c)
    for (let i = 0; i < 60; i++) stepPlayer(p, { right: true }, c, 1 / 60)
    expect(p.h).toBeGreaterThan(0.3)
  })
  it('jump leaves the ground then lands', () => {
    const c = { ...cfg, treeDensity: 0, cliffs: 0 }
    const p = createPlayer(c)
    for (let i = 0; i < 30; i++) stepPlayer(p, none, c, 1 / 60)
    const ev = stepPlayer(p, { jumpPressed: true }, c, 1 / 60)
    expect(ev.some((e) => e.type === 'launch')).toBe(true)
    expect(p.grounded).toBe(false)
    let landed = null
    for (let i = 0; i < 300 && !landed; i++) landed = stepPlayer(p, none, c, 1 / 60).find((e) => e.type === 'land')
    expect(landed).toBeTruthy()
  })
})

describe('scoring', () => {
  const base = { clean: true, airTime: 1, spin: 0, grab: false, drop: 2 }
  it('a bad landing is a wipeout and resets the combo', () => {
    expect(scoreLanding({ ...base, clean: false }, 3)).toMatchObject({ crash: true, combo: 0, points: 0 })
  })
  it('spins and grabs score more and build the combo multiplier', () => {
    const plain = scoreLanding(base, 0).points
    expect(scoreLanding({ ...base, spin: Math.PI * 2 }, 0).points).toBeGreaterThan(plain)
    expect(scoreLanding({ ...base, grab: true }, 0).points).toBeGreaterThan(plain)
    expect(scoreLanding(base, 4).points).toBeGreaterThan(plain)
  })
  it('names a 360', () => {
    expect(scoreLanding({ ...base, spin: Math.PI * 2 }, 0).name).toBe('360')
  })
  it('tiny hops do not score', () => {
    expect(scoreLanding({ ...base, airTime: 0.2 }, 2).points).toBe(0)
  })
})
