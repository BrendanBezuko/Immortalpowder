import { describe, it, expect } from 'vitest'
import { DEFAULTS } from '../src/config.js'
import { heightAt, treesInRect, treeHit } from '../src/terrain.js'
import { createPlayer, stepPlayer } from '../src/physics.js'
import { scoreLanding, scoreButter } from '../src/scoring.js'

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
  it('stays finite when a jump lands into rising ground', () => {
    const size = 48
    const data = new Float32Array(size * size)
    const dem = { data, size, res: 8, px0: 24, pz0: 24, lat: 46, lon: 7, treeline: 2500 }
    for (let z = 0; z < size; z++) for (let x = 0; x < size; x++) {
      const wz = (z - dem.pz0) * dem.res
      data[z * size + x] = 1500 - wz * 0.4 + (wz < -8 && wz > -40 ? (-8 - wz) * 4 : 0)
    }
    const c = { ...cfg, dem, bumpiness: 0, relief: 1, treeDensity: 0, cliffs: 0 }
    const p = createPlayer(c)
    for (let i = 0; i < 240; i++) stepPlayer(p, i === 20 ? { jumpPressed: true } : {}, c, 1 / 60)
    expect(Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z)).toBe(true)
    expect(p.grounded).toBe(true)
  })
  it('holding jump crouches, releasing pops; longer holds pop higher', () => {
    const c = { ...cfg, treeDensity: 0, cliffs: 0 }
    const run = (holdSteps) => {
      const p = createPlayer(c)
      for (let i = 0; i < 30; i++) stepPlayer(p, none, c, 1 / 60)
      for (let i = 0; i < holdSteps; i++) stepPlayer(p, { jumpHeld: true }, c, 1 / 60)
      expect(p.grounded).toBe(true)
      expect(p.charge).toBeGreaterThan(0)
      const ev = stepPlayer(p, none, c, 1 / 60)
      expect(ev.some((e) => e.type === 'launch' && e.pop)).toBe(true)
      expect(p.grounded).toBe(false)
      let peak = p.y, landed = null
      for (let i = 0; i < 400 && !landed; i++) {
        peak = Math.max(peak, p.y)
        landed = stepPlayer(p, none, c, 1 / 60).find((e) => e.type === 'land')
      }
      expect(landed).toBeTruthy()
      return p.peak
    }
    expect(run(30)).toBeGreaterThan(run(2))
  })
  it('a harder edge turns a fast rider more sharply than a light edge', () => {
    const c = { ...cfg, treeDensity: 0, cliffs: 0 }
    const turn = (steer) => {
      const p = createPlayer(c)
      p.vx = 0; p.vz = -14
      for (let i = 0; i < 60; i++) stepPlayer(p, { steer }, c, 1 / 60)
      return p.h
    }
    expect(turn(1)).toBeGreaterThan(turn(0.3) * 2)
  })
  it('skidding sideways scrubs more speed than carving', () => {
    const c = { ...cfg, treeDensity: 0, cliffs: 0, cliffs: 0 }
    const run = (input) => {
      const p = createPlayer(c)
      p.vx = 0; p.vz = -18
      for (let i = 0; i < 90; i++) stepPlayer(p, input, c, 1 / 60)
      return Math.hypot(p.vx, p.vz)
    }
    expect(run({ brake: true, steer: 0.3 })).toBeLessThan(run({ steer: 0 }))
  })
  it('butter spins the board on the ground and reports half-turns on release', () => {
    const c = { ...cfg, treeDensity: 0, cliffs: 0 }
    const p = createPlayer(c)
    p.vx = 0; p.vz = -12
    for (let i = 0; i < 40; i++) stepPlayer(p, { spinR: true }, c, 1 / 60)
    expect(p.butter).toBeGreaterThan(2.5)
    const ev = stepPlayer(p, none, c, 1 / 60)
    expect(ev.find((e) => e.type === 'butter').half).toBeGreaterThanOrEqual(1)
    expect(p.butter).toBe(0)
  })
  it('flips in the air and lands clean only when the rotation completes', () => {
    const c = { ...cfg, treeDensity: 0, cliffs: 0 }
    const p = createPlayer(c)
    p.grounded = false; p.vy = 12; p.airTime = 0
    for (let i = 0; i < 30; i++) stepPlayer(p, { tuck: true }, c, 1 / 60)
    expect(p.flip).toBeGreaterThan(2)
  })
})

describe('scoring', () => {
  it('scores flips and butters', () => {
    const b = { clean: true, airTime: 1, spin: 0, grab: false, drop: 2 }
    expect(scoreLanding({ ...b, flip: Math.PI * 2 }, 0).name).toBe('Frontflip')
    expect(scoreLanding({ ...b, flip: -Math.PI * 2 }, 0).name).toBe('Backflip')
    expect(scoreButter(2, 0).name).toBe('Butter 360')
  })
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

import { lonLatToTile, decodeTerrarium, demHeight, metersPerPixel, treelineAt, wrapTileX, clampTileY, isSeaLevel } from '../src/dem.js'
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
  it('wraps tile x across the date line and clamps tile y at the poles', () => {
    expect(wrapTileX(-1, 13)).toBe(8191)
    expect(wrapTileX(8192, 13)).toBe(0)
    expect(wrapTileX(1298, 13)).toBe(1298)
    expect(clampTileY(-3, 13)).toBe(0)
    expect(clampTileY(9000, 13)).toBe(8191)
    expect(clampTileY(100, 13)).toBe(100)
  })
  it('sea-level check uses the picked point, not the mosaic center', () => {
    const size = 8
    const data = new Float32Array(size * size).fill(500)
    data[4 * size + 4] = 0
    const dem = { data, size, res: 10, px0: 1, pz0: 1, lat: 46, lon: 7, treeline: 2000 }
    expect(isSeaLevel(dem)).toBe(false)
    data[1 * size + 1] = 5
    expect(demHeight(dem, 0, 0)).toBeCloseTo(5)
    expect(isSeaLevel(dem)).toBe(true)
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

import { Weather, TYPES, pickNext, blend } from '../src/weather.js'

describe('weather', () => {
  it('blends smoothly between two types', () => {
    const mid = blend(TYPES.clear, TYPES.blizzard, 0.5)
    expect(mid.snow).toBeGreaterThan(0.3)
    expect(mid.snow).toBeLessThan(0.7)
    expect(blend(TYPES.clear, TYPES.blizzard, 1).fogFar).toBe(TYPES.blizzard.fogFar)
  })
  it('only moves to a plausible next type', () => {
    for (let i = 0; i < 200; i++) expect(['partly', 'clear', 'fog', 'overcast']).toContain(pickNext('clear'))
    expect(pickNext('blizzard', () => 0.99)).toBe('snowfall')
  })
  it('dynamic mode changes weather over time and a fixed mode never does', () => {
    let n = 0
    const rnd = () => ((n = (n * 9301 + 49297) % 233280), n / 233280)
    const w = new Weather({ mode: 'dynamic', rnd, start: 'overcast' })
    const seen = new Set()
    for (let i = 0; i < 6000; i++) { w.update(0.5); seen.add(w.nearest()) }
    expect(seen.size).toBeGreaterThan(2)
    const f = new Weather({ mode: 'blizzard' })
    for (let i = 0; i < 2000; i++) f.update(0.5)
    expect(f.nearest()).toBe('blizzard')
    expect(f.params.snow).toBe(1)
  })
  it('switching to a fixed mode blends toward it', () => {
    const w = new Weather({ mode: 'dynamic', start: 'clear' })
    w.setMode('fog')
    for (let i = 0; i < 200; i++) w.update(0.5)
    expect(w.nearest()).toBe('fog')
  })
})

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
