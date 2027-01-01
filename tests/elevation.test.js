import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { DEFAULTS } from '../src/config.js'
import { heightAt, gradAt, treesInRect, logsInRect, treeHit, rockHit } from '../src/terrain.js'
import { surfaceAt } from '../src/snow.js'
import { createPlayer, stepPlayer } from '../src/physics.js'
import { railAt, nearPark } from '../src/park.js'
import { roadAt, stripsNear } from '../src/roads.js'
import { elevationBand, bandFeatureInCell, bandPoint, landingJumps, creekCentre, elevationSurface, glacierAt } from '../src/elevation.js'

function mountain(start, slope = 0.45, extra = {}) {
  const size = 192, res = 16, data = new Float32Array(size * size)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) data[j * size + i] = start + (j - 96) * res * slope
  return { ...DEFAULTS, relief: 1, balance: 0, dem: { size, res, data, px0: 96, pz0: 96, lat: 46, lon: 7, treeline: 2200 }, ...extra }
}
function features(c, type) {
  const out = []
  for (let i = -2; i <= 1; i++) for (let j = -2; j <= 2; j++) {
    const f = bandFeatureInCell(i, j, c)
    if (f && (!type || f.type === type)) out.push(f)
  }
  return out
}

describe('real mountains change with elevation', () => {
  const high = mountain(2900), line = mountain(2130), middle = mountain(1800)

  it('keeps the generation pure and only changes real mountains', () => {
    const src = readFileSync(new URL('../src/elevation.js', import.meta.url), 'utf8')
    expect(src).not.toMatch(/from ['"]three/)
    expect(elevationBand(0, 0, DEFAULTS)).toBeNull()
    expect(landingJumps(DEFAULTS)).toEqual([])
    expect(elevationBand(0, 0, high)).toBe('glacier')
    expect(elevationBand(0, 0, line)).toBe('treeline')
    expect(elevationBand(0, 0, middle)).toBe('glades')
    expect(elevationBand(0, 0, { ...high, relief: 2 })).toBe('glacier')
  })

  it('makes smooth glaciers with ice, crevasses and moraines', () => {
    const seen = { ice: 0, crevasse: 0, moraine: 0, snow: 0 }
    for (const f of features(high, 'glacier')) {
      const k = f.cracks[1], p = bandPoint(f, k.u + 1.3 * Math.sin(k.mid * 0.16 + f.phase), k.mid)
      const s = elevationSurface(p.x, p.z, high)
      if (s?.crevasse > 0.6) {
        seen.crevasse++
        const base = high.dem ? (2900 + p.z * 0.45) : 0
        expect(heightAt(p.x, p.z, high)).toBeLessThan(base - 1.5)
      }
      for (let u = -32; u <= 32; u += 8) for (let v = -36; v <= 36; v += 6) {
        const q = bandPoint(f, u, v), b = elevationSurface(q.x, q.z, high), sf = surfaceAt(q.x, q.z, 0, 0.45, high)
        if (b?.moraine > 0.6 && sf.groomed) { expect(sf.depth).toBe(0.9); continue } // a road gap is groomed over the hill
        if (b?.moraine > 0.6) { seen.moraine++; expect(sf.depth).toBeLessThan(0.28) }
        if (sf.kind === 'ice') seen.ice++
        if (sf.kind === 'powder') seen.snow++
      }
    }
    for (const n of Object.values(seen)) expect(n).toBeGreaterThan(0)
    expect(treesInRect(-180, -180, 180, 180, high)).toHaveLength(0)

    // away from the crevasses and moraines, nearby points follow the smooth slope of the map
    let deviations = []
    for (let x = -180; x < 180; x += 7) for (let z = -180; z < 180; z += 7) {
      const b = elevationSurface(x, z, high)
      if (b && b.glacier > 0.99 && b.crevasse === 0 && b.moraine === 0 && !b.jump) {
        const g = gradAt(x, z, high, 2)
        deviations.push(Math.abs(g.gx) + Math.abs(g.gz - 0.45))
      }
    }
    deviations.sort((a, b) => a - b)
    expect(deviations[Math.floor(deviations.length / 2)]).toBeLessThan(0.12)
  })

  it('starts the trees at the tree line, with logs, creek basins and pole jams', () => {
    const creeks = features(line, 'creek')
    expect(creeks.length).toBeGreaterThan(3)
    // Roads and road gaps reshape the banks beside them; measure a creek that they leave alone.
    const f = creeks.find((q) => {
      const a = bandPoint(q, 8, creekCentre(q, 8)), b = bandPoint(q, 8, creekCentre(q, 8) + 32)
      return [a, b].every((p) => !roadAt(p.x, p.z, line) && !stripsNear(p.x, p.z, line, 42).length && !nearPark(p.x, p.z, line))
    })
    expect(f).toBeTruthy()
    const p = bandPoint(f, 8, creekCentre(f, 8)), side = bandPoint(f, 8, creekCentre(f, 8) + 32)
    expect(heightAt(p.x, p.z, line) - (2130 + p.z * 0.45)).toBeLessThan(-1.5)
    expect(elevationSurface(p.x, p.z, line).creek).toBeGreaterThan(0.7)
    expect(Number.isFinite(heightAt(side.x, side.z, line))).toBe(true)
    const trees = treesInRect(-180, 0, 180, 180, line)
    expect(trees.length).toBeGreaterThan(10)
    expect(trees.every((t) => 2130 + t.z * 0.45 < 2200)).toBe(true)
    expect(logsInRect(-180, 0, 180, 180, line).length).toBeGreaterThan(20)

    const pole = creeks.find((q) => q.pole)
    expect(pole).toBeTruthy()
    const P = pole.pole, x = P.x + P.fx * 0.3, z = P.z + P.fz * 0.3
    expect(railAt(x, z, line)?.rail.label).toBe('pole jam')
    const rider = createPlayer(line, { x: P.x - P.fx * 2, z: P.z - P.fz * 2 })
    rider.vx = P.fx * 12; rider.vz = P.fz * 12
    const events = []
    for (let i = 0; i < 90; i++) events.push(...stepPlayer(rider, {}, line, 1 / 60))
    expect(events.some((e) => e.type === 'grind' && /pole jam/.test(e.name))).toBe(true)
  })

  it('opens rides between clumps of trees in the glades', () => {
    let open = 0, openSamples = 0, thick = 0, thickSamples = 0
    for (const f of features(middle, 'glade')) {
      let laneTrees = 0
      for (const t of treesInRect(f.cx - 35, f.cz - 35, f.cx + 35, f.cz + 35, middle)) {
        const dx = t.x - f.cx, dz = t.z - f.cz, u = dx * f.fx + dz * f.fz, v = -dx * f.fz + dz * f.fx
        if (Math.abs(u) < 25 && Math.abs(v - 12 * Math.sin(u * 0.035 + f.phase)) < 5) laneTrees++
      }
      expect(laneTrees).toBe(0)
      open += laneTrees; openSamples++
      thick += treesInRect(f.cx - 30, f.cz - 30, f.cx + 30, f.cz + 30, middle).length
      thickSamples++
    }
    expect(openSamples).toBeGreaterThan(0)
    expect(thick / thickSamples).toBeGreaterThan(3)
    expect(open).toBe(0)
    expect(treesInRect(-100, -100, 100, 100, { ...middle, treeDensity: 0 })).toHaveLength(0)
  })

  it('puts big, clear jumps with huge landings below the start, and you land them', () => {
    for (const start of [2900, 2130, 1800, 1100]) {
      const c = mountain(start), jumps = landingJumps(c)
      expect(jumps.length).toBeGreaterThan(0)
      for (const j of jumps) {
        expect(j.half * 2).toBeGreaterThan(110)
        for (let u = -j.half; u < j.half; u += 9) for (const v of [-8, 0, 8]) {
          const p = bandPoint(j, u, v)
          expect(treeHit(p.x, p.z, 1, c)).toBeNull()
          expect(rockHit(p.x, p.z, 1, c)).toBeNull()
        }
        const lip = bandPoint(j, j.lip - 0.1, 0)
        expect(heightAt(lip.x, lip.z, c) - (start + lip.z * 0.45)).toBeGreaterThan(3.5)
        const p = createPlayer(c, bandPoint(j, -j.half - 2, 0))
        p.vx = j.fx * 19; p.vz = j.fz * 19
        let far = 0, from = null, crashed = false
        for (let i = 0; i < 300; i++) {
          stepPlayer(p, {}, c, 1 / 60)
          if (!p.grounded) { from ??= { x: p.x, z: p.z }; far = Math.max(far, Math.hypot(p.x - from.x, p.z - from.z)) } else if (far > 10) break
          if (p.crashT > 0) crashed = true
        }
        expect(far).toBeGreaterThan(14) // past the knuckle
        expect(crashed).toBe(false)
      }
    }
    const flat = mountain(2900, 0.02) // where the hill has no room for one there is none
    expect(landingJumps(flat)).toHaveLength(0)
  })

  it('keeps the ice off steep faces and peaks, so the alpine stays gnarled', () => {
    expect(glacierAt(0, 0, mountain(2900))).toBeGreaterThan(0.9)
    expect(glacierAt(0, 0, mountain(2900, 1))).toBe(0)
    expect(features(mountain(2900, 1), 'glacier')).toHaveLength(0)
  })

  it('leaves lakes, parks and resort runs alone', () => {
    // a level basin holding a lake, and a flat sea
    const sea = mountain(0)
    sea.dem.data.fill(-5)
    expect(landingJumps(sea)).toHaveLength(0)
    expect(heightAt(80, -100, sea)).toBe(heightAt(-80, 100, sea))
    expect(surfaceAt(80, -100, 0, 0, sea).pond).toBe(true)

    const resort = { on: () => 1, by: () => 1, at: () => ({ groomed: true }), touches: () => true, parks: [] }
    const c = mountain(2900, 0.45, { resort })
    expect(features(c).every((f) => f.type === 'glade')).toBe(true)
    expect(surfaceAt(100, -100, 0, 0.45, c).groomed).toBe(true)

    const place = { name: 'Test', lat: 46, lon: 7, parks: [] }
    expect(landingJumps({ ...high, place }).length).toBeGreaterThan(0)
  })

  it('is deterministic and continuous across the feature cells', () => {
    const a = mountain(2900), b = mountain(2900)
    for (const z of [-200, -100, 0, 100]) for (let x = -160; x < 160; x += 11) {
      expect(heightAt(x, z, a)).toBeCloseTo(heightAt(x, z, b), 6)
      expect(Math.abs(heightAt(x, z - 0.05, a) - heightAt(x, z + 0.05, a))).toBeLessThan(1.5)
    }
    for (const x of [-100, 100]) for (let z = -160; z < 160; z += 11)
      expect(Math.abs(heightAt(x - 0.05, z, a) - heightAt(x + 0.05, z, a))).toBeLessThan(1.5)
  })
})
