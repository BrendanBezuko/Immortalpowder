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

import { lonLatToTile, decodeTerrarium, demHeight, metersPerPixel, treelineAt } from '../src/dem.js'
import { skyAt, lightDir, clock } from '../src/daynight.js'
import { rocksInRect } from '../src/terrain.js'

describe('real-world elevation', () => {
  it('maps lon/lat to the right tile', () => {
    const t = lonLatToTile(0, 0, 1)
    expect(t.x).toBeCloseTo(1)
    expect(t.y).toBeCloseTo(1)
    expect(Math.floor(lonLatToTile(-122.95, 50.06, 13).x)).toBe(1298)
  })
  it('decodes terrarium pixels', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0)
    expect(decodeTerrarium(128, 10, 128)).toBeCloseTo(10.5)
  })
  it('shrinks metres per pixel with latitude and zoom', () => {
    expect(metersPerPixel(60, 13)).toBeLessThan(metersPerPixel(0, 13))
    expect(metersPerPixel(0, 14)).toBeCloseTo(metersPerPixel(0, 13) / 2)
  })
  it('bilinear-samples a DEM and drives heightAt / trees by treeline', () => {
    const size = 8
    const data = new Float32Array(size * size)
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data[y * size + x] = x * 100
    const dem = { data, size, res: 10, px0: 4, pz0: 4, lat: 46, lon: 7, treeline: treelineAt(46) }
    expect(demHeight(dem, 0, 0)).toBeCloseTo(400)
    expect(demHeight(dem, 10, 0)).toBeCloseTo(500)
    const c = { ...cfg, dem, bumpiness: 0 }
    expect(heightAt(0, 0, c)).toBeCloseTo(400, 0)
    const high = { ...c, dem: { ...dem, treeline: -1 } }
    expect(treesInRect(-300, -300, 300, 300, { ...high, treeDensity: 0.8 })).toHaveLength(0)
  })
})

describe('day/night', () => {
  it('is bright at noon and dark at midnight', () => {
    expect(skyAt(12).si).toBeGreaterThan(skyAt(0).si * 5)
    expect(skyAt(0).stars).toBe(1)
    expect(skyAt(12).stars).toBe(0)
  })
  it('wraps and uses the moon at night', () => {
    expect(skyAt(36).si).toBeCloseTo(skyAt(12).si)
    expect(lightDir(12).moon).toBe(false)
    expect(lightDir(0).moon).toBe(true)
  })
  it('formats the clock', () => {
    expect(clock(13.5)).toBe('13:30')
  })
})

describe('rocks', () => {
  it('are deterministic and not in the start area', () => {
    const a = rocksInRect(-200, -400, 200, 0, cfg)
    expect(a).toEqual(rocksInRect(-200, -400, 200, 0, cfg))
    expect(a.filter((r) => Math.hypot(r.x, r.z) < 16)).toHaveLength(0)
  })
})

import { Tracks } from '../src/tracks.js'
import { Group } from 'three'

describe('tracks', () => {
  it('writes quads along a path, leaves a gap after lift(), and clears', () => {
    const t = new Tracks(new Group(), { segments: 10 })
    for (let i = 0; i < 6; i++) t.add(0, -i, 1, 0, 0.2, cfg)
    expect(t.written).toBe(5)
    t.lift()
    t.add(0, -50, 1, 0, 0.2, cfg)
    expect(t.written).toBe(5) // first point after a lift only starts a new line
    for (let i = 0; i < 30; i++) t.add(0, -60 - i, 1, 0, 0.2, cfg)
    expect(t.written).toBe(10) // ring buffer caps at n
    t.clear()
    expect(t.written).toBe(0)
  })
})

import { makePineGeometry, makeSpruceGeometry, makeAspenGeometry, makeRockGeometry } from '../src/models.js'

describe('models', () => {
  it('every generated geometry is valid (a null geometry crashes the renderer)', () => {
    for (const make of [makePineGeometry, makeSpruceGeometry, makeAspenGeometry, makeRockGeometry]) {
      const g = make()
      expect(g, make.name).toBeTruthy()
      expect(g.attributes.position.count, make.name).toBeGreaterThan(30)
      expect(g.attributes.color, make.name).toBeTruthy()
      expect(g.attributes.normal, make.name).toBeTruthy()
    }
  })
})
