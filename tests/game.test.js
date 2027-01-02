import { turnHead } from '../src/view.js'
import { rockTop, bouldersAt } from '../src/boulders.js'
import { rockPoint, rockReach, rockShapeOf, rockTurnOf } from '../src/shapes.js'
import { propHit } from '../src/solids.js'
import { SEATS, seatOf } from '../src/seat.js'
import { SNOW_FX } from '../src/snow.js'
import { roofAt, floorAt, overHouse } from '../src/roofs.js'
import { joinRoads, packLine } from '../scripts/road-lines.mjs'
import { cutDepth, floorHalf, heapShare } from '../src/tracks.js'
import { FlightLog } from '../src/flightlog.js'
import { wakeAt, ringAt, armAt } from '../src/wake.js'
import { ribbon, restOn } from '../src/watermesh.js'
import { existsSync } from 'fs'
import { STATIONS, STATION_OPTIONS, shuffle } from '../src/music.js'
import { pipeAt, parkDig, parkSurface, KICK, kickHeight, HIP } from '../src/park.js'
import { pickSnow } from '../src/pick.js'
import { describe, it, expect, vi } from 'vitest'
import { DEFAULTS, loadConfig, saveConfig } from '../src/config.js'
import { heightAt, treesInRect, treeHit } from '../src/terrain.js'
import { createPlayer, stepPlayer, popSpeed } from '../src/physics.js'
import { scoreLanding, scoreButter, airCallout, speedInk } from '../src/scoring.js'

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
  const cfg = { ...DEFAULTS, park: 0 } // the bare hill below the start, without the road gap on it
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
    const c = { ...cfg, treeDensity: 0, cliffs: 0, pillows: 0, features: 0 }
    const run = (holdSteps) => {
      const p = createPlayer(c)
      for (let i = 0; i < 30; i++) stepPlayer(p, none, c, 1 / 60)
      for (let i = 0; i < holdSteps; i++) stepPlayer(p, { jumpHeld: true }, c, 1 / 60)
      expect(p.grounded).toBe(true)
      expect(p.charge).toBeGreaterThan(0)
      const ev = stepPlayer(p, none, c, 1 / 60)
      expect(ev.some((e) => e.type === 'launch' && e.pop)).toBe(true)
      expect(p.grounded).toBe(false)
      let clear = 0, landed = null // height above the snow: on a steep face every jump ends lower than it began
      for (let i = 0; i < 400 && !landed; i++) {
        clear = Math.max(clear, p.y - heightAt(p.x, p.z, c))
        landed = stepPlayer(p, none, c, 1 / 60).find((e) => e.type === 'land')
      }
      expect(landed).toBeTruthy()
      return clear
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
  it('a fast carve runs a long way across the hill, giving up little height and keeping its speed', () => {
    const traverse = (slope, aim, conditions = 'packed') => {
      const c = { ...cfg, slope, conditions, bumpiness: 0, treeDensity: 0, cliffs: 0, pillows: 0, features: 0, park: 0, balance: 0 }
      const p = createPlayer(c), a = (aim * Math.PI) / 180
      Object.assign(p, { human: true, vx: 0, vz: -20 })
      for (let i = 0; i < 600 && p.h < a; i++) stepPlayer(p, { right: true }, c, 1 / 60)
      const from = { x: p.x, y: p.y, v: Math.hypot(p.vx, p.vz) }
      for (let i = 0; i < 360; i++) { stepPlayer(p, none, c, 1 / 60); p.h = a }
      return { across: p.x - from.x, down: from.y - p.y, turned: from.v, v: Math.hypot(p.vx, p.vz) }
    }
    for (const slope of [0.35, 0.6, 1]) {
      const level = traverse(slope, 90), falling = traverse(slope, 75)
      expect(level.turned).toBeGreaterThan(17) // of 20: the turn keeps it
      expect(level.across).toBeGreaterThan(70)
      expect(level.down).toBeLessThan(level.across * 0.12)
      expect(falling.v).toBeGreaterThan(12) // a slight angle down holds its speed
      expect(falling.v).toBeLessThan(32)
    }
    expect(traverse(0.6, 75, 'icy').down / traverse(0.6, 75, 'icy').across).toBeGreaterThan(traverse(0.6, 75).down / traverse(0.6, 75).across)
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
  it('names the trick being built while airborne', () => {
    expect(airCallout({ grounded: true, airTime: 1, grabName: 'Indy' })).toBe('')
    expect(airCallout({ grounded: false, airTime: 0.1, grabName: 'Indy' })).toBe('')
    expect(airCallout({ grounded: false, grind: true, airTime: 1, grabName: 'Indy' })).toBe('')
    const line = airCallout({ grounded: false, airTime: 1.24, spin: Math.PI, flip: Math.PI / 2, grabName: 'Indy' })
    expect(line).toContain('Indy')
    expect(line).toContain('Front 90°')
    expect(line).toContain('180°')
    expect(line).toContain('1.2s')
    expect(airCallout({ grounded: false, airTime: 0.8, flip: -Math.PI / 2 })).toContain('Back 90°')
    expect(airCallout({ grounded: false, airTime: 0.4 })).toBe('0.4s')
  })
  it('warms the speed number as pace climbs', () => {
    expect(speedInk(0)).toBe('rgb(255,255,255)')
    expect(speedInk(18)).toBe('rgb(255,255,255)')
    const blue = (s) => Number(s.match(/,(\d+)\)$/)[1])
    expect(blue(speedInk(80))).toBeLessThan(blue(speedInk(20)))
  })
})

import { lonLatToTile, decodeTerrarium, demHeight, metersPerPixel, treelineAt, wrapTileX, clampTileY, isSeaLevel } from '../src/dem.js'
import { skyAt, lightDir, sunDir, clock } from '../src/daynight.js'
import { skyTable, clearness, lum } from '../src/atmosphere.js'
import { swellAt, WAVES, seaOf, WAVE_GLSL } from '../src/waves.js'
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
    const c = { ...cfg, dem, bumpiness: 0, relief: 1, pillows: 0 }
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

import { Weather, TYPES, MODES, pickNext, blend, gustAt, inSea, SEA_DEEP, STORMS, HITS, arrive, surgeAt, stormNow } from '../src/weather.js'
import { planParties, partySolids, nearestParty, MOVES } from '../src/party.js'
import { SCHEMA } from '../src/config.js'
import { stormMix } from '../src/audio.js'

describe('weather', () => {
  it('blends smoothly between two types', () => {
    const mid = blend(TYPES.clear, TYPES.blizzard, 0.5)
    expect(mid.snow).toBeGreaterThan(0.3)
    expect(mid.snow).toBeLessThan(0.7)
    expect(blend(TYPES.clear, TYPES.blizzard, 1).fogFar).toBe(TYPES.blizzard.fogFar)
  })
  it('only moves to a plausible next type', () => {
    for (let i = 0; i < 200; i++) expect(['partly', 'clear', 'fog', 'overcast', 'spindrift', 'diamond', 'cloudSea']).toContain(pickNext('clear'))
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

describe('the wilder weather', () => {
  it('every kind of weather can be reached, left, chosen in the settings, and has every number', () => {
    const seen = new Set(['partly'])
    let cur = 'partly', n = 7
    const rnd = () => ((n = (n * 9301 + 49297) % 233280), n / 233280)
    for (let i = 0; i < 20000; i++) { cur = pickNext(cur, rnd); seen.add(cur) }
    expect([...seen].sort()).toEqual(Object.keys(TYPES).sort())
    expect(SCHEMA.find((s) => s.key === 'weatherMode').options.map((o) => o[0]).sort()).toEqual([...MODES].sort())
    for (const [name, t] of Object.entries(TYPES)) for (const [k, v] of Object.entries(t)) if (k !== 'label') expect(Number.isFinite(v), name + ' ' + k).toBe(true)
  })
  it('gusts come and go around the average, and steady air stays steady', () => {
    let sum = 0, lo = 9, hi = 0
    for (let i = 0; i < 20000; i++) { const g = gustAt(i * 0.1, 1); sum += g; lo = Math.min(lo, g); hi = Math.max(hi, g) }
    expect(sum / 20000).toBeGreaterThan(0.95)
    expect(sum / 20000).toBeLessThan(1.08)
    expect(lo).toBeLessThan(0.4)
    expect(hi).toBeGreaterThan(1.6)
    expect(gustAt(12.3, 0)).toBe(1)
  })
  it('you ride down out of the sun into the cloud and out below it, with no jump on the way', () => {
    const top = inSea(TYPES.cloudSea, 200)
    expect(top.fogFar).toBe(TYPES.cloudSea.fogFar)
    expect(inSea(TYPES.cloudSea, -5).fogFar).toBeLessThan(35)
    const under = inSea(TYPES.cloudSea, -SEA_DEEP - 20)
    expect(under.fogFar).toBeCloseTo(TYPES.overcast.fogFar, 5)
    expect(under.light).toBeCloseTo(TYPES.overcast.light, 5)
    for (let u = 100; u > -150; u -= 0.5) expect(Math.abs(inSea(TYPES.cloudSea, u).fogFar - inSea(TYPES.cloudSea, u - 0.5).fogFar)).toBeLessThan(4)
    expect(inSea(TYPES.clear, -5)).toBe(TYPES.clear)
  })
})

describe('storms', () => {
  it('come at you: calm and dark, a wall closing in, then all at once, with no jump in anything', () => {
    for (const name of STORMS) {
      let last = arrive(TYPES.partly, TYPES[name], 0), wall = 0
      expect(last.fogFar).toBeCloseTo(TYPES.partly.fogFar, 5)
      for (let t = 0.001; t <= 1; t += 0.001) {
        const w = arrive(TYPES.partly, TYPES[name], t)
        expect(w.front).toBeLessThanOrEqual(last.front)
        for (const k of ['fogFar', 'light', 'cloud', 'snow', 'wind', 'dark']) expect(Math.abs(w[k] - last[k]), `${name} ${k} ${t}`).toBeLessThan((k === 'fogFar' || k === 'wind' ? 2.2 : 0.03))
        wall = Math.max(wall, w.wall)
        last = w
      }
      const eve = arrive(TYPES.partly, TYPES[name], HITS - 0.05), end = arrive(TYPES.partly, TYPES[name], 1)
      expect(eve.wind).toBeLessThan(2) // the lull before it
      expect(eve.label).toBe(TYPES[name].label + ' coming')
      expect(wall).toBeCloseTo(1, 2)
      for (const k of ['fogFar', 'wind', 'snow', 'dark']) expect(end[k]).toBeCloseTo(TYPES[name][k], 5)
      expect([end.blast, end.wall]).toEqual([0, 0].map((v) => expect.closeTo(v, 3)))
    }
  })
  it('swell and slacken once they are here, never past their full strength, and fair weather does not', () => {
    let lo = 1, hi = 0
    for (let t = 0; t < 600; t += 0.5) { const s = surgeAt(t, 1); lo = Math.min(lo, s); hi = Math.max(hi, s) }
    expect(lo).toBeLessThan(0.5)
    expect(hi).toBeGreaterThan(0.95)
    expect(hi).toBeLessThanOrEqual(1)
    expect(stormNow(TYPES.clear, 40)).toBe(TYPES.clear)
    for (let t = 0; t < 200; t += 3) { const w = stormNow(TYPES.whiteout, t); expect(w.wind).toBeLessThanOrEqual(TYPES.whiteout.wind + 1e-9); expect(w.fogFar).toBeGreaterThanOrEqual(TYPES.whiteout.fogFar - 1e-9) }
  })
  it('weather that turns stormy on its own arrives as a front', () => {
    const w = new Weather({ mode: 'blizzard' })
    w.forceType('partly')
    w.setMode('blizzard')
    expect(w.coming).toBe(true)
    let nearest = Infinity
    for (let i = 0; i < 80; i++) nearest = Math.min(nearest, w.update(0.5).front)
    expect(nearest).toBe(0)
    for (let i = 0; i < 40; i++) w.update(0.5)
    expect([w.coming, w.params.label]).toEqual([false, 'Blizzard'])
  })
  it('sound follows: every layer grows with the wind, a front is heard before it hits', () => {
    const calm = stormMix({ blow: 2 }), gale = stormMix({ blow: 30, snow: 1, drift: 1 })
    for (const k of ['gale', 'roar', 'howl', 'hiss']) expect(gale[k]).toBeGreaterThan(calm[k] + 0.05)
    expect(stormMix({ blow: 1, front: 300 }).roar).toBeGreaterThan(0.4)
    expect(stormMix({ blow: 1 }).roar).toBe(0)
    for (let b = 0; b < 60; b++) for (const v of Object.values(stormMix({ blow: b, snow: 1, pelt: 1, drift: 1, speed: 40 }))) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThan(2.2) }
    for (const f of ['wind', 'gale', 'carve', 'fire', 'crowd', 'creak', 'step1', 'step6']) expect(existsSync(new URL(`../public/sounds/${f}.mp3`, import.meta.url)), f).toBe(true)
  })
})

describe('parties outside the lodges', () => {
  const houses = [{ x: 0, z: 0, kind: 'lodge', r: 9, turn: 0.4 }, ...Array.from({ length: 30 }, (_, i) => ({ x: 60 + (i % 6) * 40, z: Math.floor(i / 6) * 40, kind: i % 5 ? 'chalet' : 'hut', r: i % 5 ? 6 : 3.5, turn: i }))]
  const clear = (x, z, r, own) => houses.every((k) => k === own || Math.hypot(k.x - x, k.z - z) > k.r + r)
  const parties = planParties(houses, clear)
  it('every lodge has a big one, some chalets a small one, always the same ones', () => {
    expect(parties[0].house).toBe(houses[0])
    expect(parties[0].people.length).toBeGreaterThan(12)
    expect(parties.length).toBeGreaterThan(8)
    expect(parties.length).toBeLessThan(28)
    expect(planParties(houses, clear)).toEqual(parties)
    expect(planParties(houses, () => false)).toEqual([])
    for (const p of parties) expect(p.things.some((t) => t.kind === 'bonfire' || t.kind === 'pit')).toBe(true) // all round a fire
  })
  it('stands outside the house, clear of the others, with nobody in the fire or inside a wall', () => {
    for (const p of parties) {
      expect(Math.hypot(p.x - p.house.x, p.z - p.house.z)).toBeGreaterThan(p.r)
      for (const o of parties) if (o !== p) expect(Math.hypot(o.x - p.x, o.z - p.z)).toBeGreaterThanOrEqual(o.r + p.r)
      const solid = partySolids([p])
      for (const k of p.people) {
        expect(MOVES[k.move]).toBeDefined()
        expect(Math.hypot(k.x - p.x, k.z - p.z)).toBeLessThan(p.r + 1)
        for (const s of solid) if (s.what !== 'HOT TUB!') expect(Math.hypot(k.x - s.x, k.z - s.z), `${p.kind} ${s.what}`).toBeGreaterThan(s.what === 'DJ BOOTH!' ? 0.6 : s.r * 0.75) // the DJ is right behind the decks
        expect(Math.hypot(k.x - p.house.x, k.z - p.house.z)).toBeGreaterThan(p.house.r * 0.75)
      }
    }
  })
  it('you hear the nearest one, and only from near', () => {
    expect(nearestParty(parties, parties[2].x + 1, parties[2].z, 100).p).toBe(parties[2])
    expect(nearestParty(parties, 5000, 5000, 170)).toBeNull()
    expect(nearestParty(undefined, 0, 0, 170)).toBeNull()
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

import { makePineGeometry, makeSpruceGeometry, makeAspenGeometry, makeTree, makeRockGeometry, makeHollowGeometry, STRIPE_GEO, flexAt } from '../src/models.js'

describe('models', () => {
  it('every generated geometry is valid (a null geometry crashes the renderer)', () => {
    for (const make of [makePineGeometry, makeSpruceGeometry, makeAspenGeometry, makeRockGeometry, makeHollowGeometry]) {
      const g = make()
      expect(g, make.name).toBeTruthy()
      expect(g.attributes.position.count, make.name).toBeGreaterThan(30)
      expect(g.attributes.color, make.name).toBeTruthy()
      expect(g.attributes.normal, make.name).toBeTruthy()
    }
  })
})

import { surfaceAt, surfaceParams, CONDITIONS, REGIONS } from '../src/snow.js'
import { featureAdd, naturalInCell, NCELL } from '../src/features.js'
import { PARK, parkRelief, parksOf, railAt, railPoint, inPark, FEATURES, parkTop } from '../src/park.js'
import { PRESETS, placeNear } from '../src/places.js'
import { grabList, grabName, GRAB_POINTS, GRABS, holdOf } from '../src/tricks.js'

const surf = (c, x = 40, z = -120) => {
  const { gx, gz } = gradAt(x, z, c)
  return surfaceAt(x, z, gx, gz, c, 0, 0)
}
import { gradAt } from '../src/terrain.js'

describe('snow surfaces', () => {
  const base = { ...cfg, park: 0, features: 0 }
  it('conditions bias the surface the way their names say', () => {
    const powder = surf({ ...base, conditions: 'powder' })
    const icy = surf({ ...base, conditions: 'icy' })
    const thin = surf({ ...base, conditions: 'thin' })
    expect(powder.hard).toBeLessThan(icy.hard)
    expect(powder.depth).toBeGreaterThan(thin.depth)
    expect(['ice', 'crud', 'packed', 'crust']).toContain(icy.kind)
  })
  it('ice grips far less than packed snow, powder drags more than packed at low speed', () => {
    const ice = surfaceParams({ depth: 0.6, hard: 0.9, crust: 0, wet: 0, kind: 'ice' }, 10)
    const packed = surfaceParams({ depth: 0.8, hard: 0.55, crust: 0, wet: 0, kind: 'packed' }, 10)
    const powder = surfaceParams({ depth: 1, hard: 0.05, crust: 0, wet: 0, kind: 'powder' }, 4)
    expect(ice.grip).toBeLessThan(packed.grip * 0.5)
    expect(powder.drag).toBeGreaterThan(packed.drag)
    expect(powder.landSoft).toBeGreaterThan(packed.landSoft)
    expect(powder.sprayMul).toBeGreaterThan(ice.sprayMul * 3)
  })
  it('powder planes up: less drag at speed than when slow', () => {
    const s = { depth: 1, hard: 0.05, crust: 0, wet: 0, kind: 'powder' }
    expect(surfaceParams(s, 20).drag).toBeLessThan(surfaceParams(s, 3).drag)
  })
  it('wind crust chatters and catches; thin cover scrapes', () => {
    const crust = surfaceParams({ depth: 0.7, hard: 0.4, crust: 1, wet: 0, kind: 'crust' }, 15)
    const thin = surfaceParams({ depth: 0.1, hard: 0.5, crust: 0, wet: 0, kind: 'thin' }, 15)
    expect(crust.chatter).toBeGreaterThan(0.5)
    expect(crust.catchRate).toBeGreaterThan(0)
    expect(thin.scrape).toBeGreaterThan(0.5)
  })
  it('fresh snowfall softens and deepens the surface', () => {
    const c = { ...base, conditions: 'packed' }
    const { gx, gz } = gradAt(40, -120, c)
    const a = surfaceAt(40, -120, gx, gz, c, 0, 0), b = surfaceAt(40, -120, gx, gz, c, 1, 0)
    expect(b.hard).toBeLessThan(a.hard)
    expect(b.depth).toBeGreaterThanOrEqual(a.depth)
  })
  it('Japan is deeper and softer than the Alps by default', () => {
    expect(REGIONS.japan.depth).toBeGreaterThan(REGIONS.alps.depth)
    expect(REGIONS.japan.hard).toBeLessThan(REGIONS.alps.hard)
    expect(Object.keys(CONDITIONS)).toContain('icy')
  })
  it('the park is groomed', () => {
    const c = { ...cfg, park: 1 }
    expect(surf(c, 0, -(PARK.s0 + 100)).kind).toBe('groomed')
  })
  it('a hard edge on ice slides more than the same edge on packed snow', () => {
    const run = (conditions) => {
      const c = { ...cfg, treeDensity: 0, cliffs: 0, park: 0, features: 0, conditions }
      const p = createPlayer(c)
      p.vx = 0; p.vz = -16
      let skid = 0
      for (let i = 0; i < 90; i++) { stepPlayer(p, { steer: 1 }, c, 1 / 60); skid += p.skid }
      return skid
    }
    expect(run('icy')).toBeGreaterThan(run('packed'))
  })
})

describe('terrain features', () => {
  const c = { ...cfg, park: 1, features: 0.8, treeDensity: 0 }
  it('park relief only flattens inside the park and is continuous', () => {
    expect(parkRelief(-100, c)).toBe(0)
    expect(parkRelief(-(PARK.s0 + 300), c)).toBeGreaterThan(0)
    const a = parkRelief(-(PARK.s1 + 50), c), b = parkRelief(-(PARK.s1 + 500), c)
    expect(a).toBeCloseTo(b, 5)
    for (let s = 400; s < 1500; s += 25) expect(Math.abs(parkRelief(-(s + 1), c) - parkRelief(-s, c))).toBeLessThan(c.slope)
  })
  it('natural features are deterministic, keep the start clear, and thin out with the slider', () => {
    let a = 0, b = 0
    for (let ix = -6; ix < 6; ix++) for (let iz = -14; iz < 2; iz++) {
      const f = naturalInCell(ix, iz, { ...cfg, features: 1 })
      expect(f).toEqual(naturalInCell(ix, iz, { ...cfg, features: 1 }))
      if (f) { a++; expect(Math.hypot(f.cx, f.cz)).toBeGreaterThan(44) }
      if (naturalInCell(ix, iz, { ...cfg, features: 0.2 })) b++
    }
    expect(a).toBeGreaterThan(b)
    expect(naturalInCell(3, -5, { ...cfg, features: 0 })).toBeNull()
    void NCELL
  })
})

describe('grabs and grinds', () => {
  it('direction picks the grab', () => {
    expect(grabName(0, 0)).toBe('Indy')
    expect(grabName(-1, 1)).toBe('Japan')
    expect(grabName(1, 1)).toBe('Method')
    expect(grabName(0, -1)).toBe('Tail')
    expect(Object.keys(GRAB_POINTS)).toContain('Japan')
  })
  it('landing a named grab scores it and puts the name in the trick', () => {
    const b = { clean: true, airTime: 1, spin: 0, flip: 0, drop: 2, grab: true }
    const japan = scoreLanding({ ...b, grabName: 'Japan' }, 0)
    expect(japan.name).toBe('Japan')
    expect(scoreLanding({ ...b, grabName: 'Method' }, 0).points).toBeGreaterThan(scoreLanding({ ...b, grabName: 'Indy' }, 0).points)
  })
  it('holding grab in the air records which grab, and flips are disabled while grabbing', () => {
    const c = { ...cfg, treeDensity: 0, cliffs: 0, park: 0, features: 0 }
    const p = createPlayer(c)
    p.grounded = false; p.vy = 12; p.airTime = 0
    for (let i = 0; i < 20; i++) stepPlayer(p, { jumpHeld: true, grabX: -1, grabY: 1, tuck: true }, c, 1 / 60)
    expect(p.grabName).toBe('Japan')
    expect(p.flip).toBe(0)
  })
})
import { scoreGrind } from '../src/scoring.js'

describe('distant ranges (generated mountain backdrop)', async () => {
  const { ridged, panoramaHeight } = await import('../src/terrain.js')
  it('ridged noise stays in 0..1 and is deterministic', () => {
    for (let i = 0; i < 200; i++) {
      const v = ridged(i * 0.37, i * 0.91, 7)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThanOrEqual(1)
    }
    expect(ridged(1.5, 2.5, 7)).toBe(ridged(1.5, 2.5, 7))
  })
  it('leaves a valley below the rider close in', () => {
    for (let a = 0; a < 6.28; a += 0.3) expect(panoramaHeight(Math.cos(a) * 640, -Math.abs(Math.sin(a)) * 640, 7)).toBeLessThan(-200)
  })
  it('raises real peaks a few kilometres out, different per seed', () => {
    let top = -Infinity, other = -Infinity
    for (let a = 0; a < 6.28; a += 0.02)
      for (const r of [4000, 6000, 9000]) {
        top = Math.max(top, panoramaHeight(Math.cos(a) * r, Math.sin(a) * r, 7))
        other = Math.max(other, panoramaHeight(Math.cos(a) * r, Math.sin(a) * r, 8))
      }
    expect(top).toBeGreaterThan(500)
    expect(Number.isFinite(top)).toBe(true)
    expect(top).not.toBe(other)
  })
  it('puts higher ground behind the rider (uphill) than across the valley floor', () => {
    expect(panoramaHeight(0, 2600, 7)).toBeGreaterThan(panoramaHeight(0, 700, 7))
  })
})

describe('flat spots', async () => {
  const { BOOST_MAX } = await import('../src/physics.js')
  const flat = { ...DEFAULTS, slope: 0, bumpiness: 0, cliffs: 0, features: 0, park: 0, treeDensity: 0 }
  const run = (input, secs) => {
    const p = createPlayer(flat)
    p.vx = p.vz = 0
    const x0 = p.x, z0 = p.z
    for (let i = 0; i < secs * 60; i++) stepPlayer(p, input, flat, 1 / 60)
    return { p, moved: Math.hypot(p.x - x0, p.z - z0) }
  }
  it('stays put on dead flat ground with no input', () => {
    expect(run(none, 4).moved).toBeLessThan(1)
  })
  it('holding W gets you off a flat in one smooth push, and helps less the faster you go', () => {
    const { p, moved } = run({ tuck: true }, 6)
    expect(moved).toBeGreaterThan(10)
    expect(Math.hypot(p.vx, p.vz)).toBeLessThan(BOOST_MAX / 2)
    const q = createPlayer(flat)
    q.vx = q.vz = 0
    let v = 0, a = null
    for (let i = 0; i < 400; i++) { // no strokes in it: the pull never jumps from one step to the next
      stepPlayer(q, { tuck: true }, flat, 1 / 60)
      const now = Math.hypot(q.vx, q.vz), acc = (now - v) * 60
      if (a !== null) expect(Math.abs(acc - a)).toBeLessThan(0.35)
      expect(acc).toBeGreaterThan(-0.5) // softer snow under you, not a stroke
      v = now
      a = acc
    }
  })
})

describe('snow types and tracks', async () => {
  const { SNOW_FX, snowFx, trackShape, KIND_LABEL } = await import('../src/snow.js')
  it('every kind of snow has its own track and spray', () => {
    for (const kind of Object.keys(KIND_LABEL)) {
      const f = SNOW_FX[kind]
      expect(f, kind).toBeTruthy()
      expect(f.floor).toHaveLength(3)
      expect(f.spray.rate).toBeGreaterThan(0)
    }
    expect(snowFx('nonsense')).toBe(SNOW_FX.crud)
  })
  it('powder cuts the deepest trench, ice only a scratch', () => {
    expect(SNOW_FX.powder.depth).toBeGreaterThan(SNOW_FX.packed.depth)
    expect(SNOW_FX.packed.depth).toBeGreaterThan(SNOW_FX.ice.depth)
    expect(SNOW_FX.ice.berm).toBe(0)
  })
  it('a carve leaves a thinner line than a flat board, and a sideways board a wide swath', () => {
    const flat = trackShape(0, -10, 0, 0), carve = trackShape(0, -10, 0, 1), slide = trackShape(0, -10, Math.PI / 2, 0)
    expect(carve.hw).toBeLessThan(flat.hw)
    expect(slide.hw).toBeGreaterThan(flat.hw * 4)
    expect(Math.hypot(flat.rx, flat.rz)).toBeCloseTo(1)
    expect(flat.rx * 0 + flat.rz * -10).toBeCloseTo(0) // across the direction of travel
  })
  it('going forward the track is never wider than the board, in any snow', () => {
    for (const drift of [0, 0.05, 0.1, 0.2]) for (const edge of [0, 0.5, 1]) expect(trackShape(0, -10, drift, edge).hw).toBeLessThanOrEqual(0.146) // half of 29 cm
    for (const kind of Object.keys(SNOW_FX)) {
      const d = cutDepth(SNOW_FX[kind], 0), floor = floorHalf(0.14, d)
      expect(floor).toBeGreaterThan(0.04)
      expect(floor).toBeLessThan(0.14)
    }
    expect(heapShare(0)).toBeLessThan(0.2) // and riding straight heaps next to nothing beside it
    expect(heapShare(1)).toBe(1)
  })
  it('leaves no track when standing still', () => {
    expect(trackShape(0.1, 0.1, 0, 0)).toBe(null)
  })
})

describe('balance and flex', () => {
  const smooth = { ...DEFAULTS, bumpiness: 0, cliffs: 0, features: 0, park: 0, treeDensity: 0, conditions: 'packed', balance: 1 }
  const ride = (input, speed, secs, human = true, c = smooth) => {
    const p = createPlayer(c)
    p.human = human
    let fell = false, peak = 0
    for (let i = 0; i < secs * 60; i++) {
      const sp = Math.hypot(p.vx, p.vz) || 1
      p.vx = (p.vx / sp) * speed // hold the speed so only balance is being tested
      p.vz = (p.vz / sp) * speed
      for (const ev of stepPlayer(p, input, c, 1 / 60)) if (ev.type === 'tree') fell = true
      peak = Math.max(peak, Math.abs(p.bal))
    }
    return { fell, peak, p }
  }
  it('is steady at an easy pace', () => {
    const r = ride(none, 10, 8)
    expect(r.fell).toBe(false)
    expect(r.peak).toBeLessThan(0.05)
  })
  it('gets harder with speed: a flat base wobbles more the faster you go, and bombing flat out throws you', () => {
    expect(ride(none, 22, 4).peak).toBeGreaterThan(ride(none, 16, 4).peak)
    expect(ride(none, 38, 12).fell).toBe(true)
  })
  it('a tuck is steadier than standing tall at the same speed', () => {
    expect(ride({ tuck: true }, 26, 6).peak).toBeLessThan(ride(none, 26, 6).peak)
  })
  it('the crew never have to balance', () => {
    expect(ride(none, 38, 12, false).fell).toBe(false)
  })
  it('balance can be turned off', () => {
    expect(ride(none, 38, 12, true, { ...smooth, balance: 0 }).fell).toBe(false)
  })
  it('crouching loads the board and it springs back', () => {
    const p = createPlayer(smooth)
    for (let i = 0; i < 40; i++) stepPlayer(p, { jumpHeld: true }, smooth, 1 / 60)
    expect(p.flex).toBeGreaterThan(0.3)
    for (let i = 0; i < 240; i++) stepPlayer(p, none, smooth, 1 / 60)
    expect(Math.abs(p.flex)).toBeLessThan(0.2)
  })
})

import { moundAdd, moundInCell, MCELL, lakeAt as lakeAtF } from '../src/features.js'

describe('steep mountains and powder mounds', () => {
  const c = { ...DEFAULTS, treeDensity: 0 }
  it('the default mountain averages 40 degrees or more', () => {
    const open = { ...c, park: 0 } // the park is a bench
    const drop = heightAt(0, 0, open) - heightAt(0, -2000, open)
    expect(Math.atan(drop / 2000) * 180 / Math.PI).toBeGreaterThan(40)
  })
  it('mounds gather in a few tight fields, deterministic, and follow the slider', () => {
    const count = (pillows) => {
      let n = 0
      for (let ix = -20; ix < 20; ix++) for (let iz = -200; iz < -70; iz++) if (moundInCell(ix, iz, { ...c, pillows, park: 0, features: 0 })) n++
      return n
    }
    expect(count(0.7) / 5200).toBeGreaterThan(0.06)
    expect(count(0.7) / 5200).toBeLessThan(0.3) // most of the mountain is open slope
    expect(count(1)).toBeGreaterThan(count(0.3))
    expect(moundAdd(33, -217, c)).toBe(moundAdd(33, -217, { ...c }))
    expect(moundAdd(33, -217, { ...c, pillows: 0 })).toBe(0)
  })
  it('a mound is a smooth shelf: full height at its centre, nothing a cell away, steeper downhill than up', () => {
    const cc = { ...c, park: 0, features: 0 }
    let m = null
    for (let ix = 5; ix < 60 && !m; ix++) m = moundInCell(ix, -30, cc)
    expect(moundAdd(m.cx, m.cz, cc)).toBeGreaterThanOrEqual(m.A)
    expect(m.id2).toBeGreaterThan(m.iu2)
    expect(1 / Math.sqrt(Math.min(m.ix2, m.iu2, m.id2))).toBeLessThanOrEqual(MCELL)
  })
  it('the start, the park and frozen lakes stay clear of mounds', () => {
    expect(moundAdd(0, 0, c)).toBe(0)
    expect(moundAdd(0, -(PARK.s0 + 200), { ...c, park: 1 })).toBe(0)
    const cc = { ...c, park: 0, features: 1 }
    let lake = null
    for (let ix = -8; ix < 8 && !lake; ix++) for (let iz = -40; iz < 0 && !lake; iz++) {
      const f = naturalInCell(ix, iz, cc)
      if (f && f.type === 'lake') lake = f
    }
    expect(lake).toBeTruthy()
    expect(lakeAtF(lake.cx, lake.cz, cc).m).toBe(1)
    expect(moundAdd(lake.cx + 5, lake.cz, cc)).toBe(0)
  })
  it('mounds hold deeper, softer snow than the slope beside them', () => {
    const cc = { ...c, park: 0, features: 0 }
    let m = null
    for (let ix = 5; ix < 60 && !m; ix++) m = moundInCell(ix, -30, cc)
    const on = surfaceAt(m.cx, m.cz, 0, 1, cc, 0, 0), off = surfaceAt(m.cx, m.cz, 0, 1, { ...cc, pillows: 0 }, 0, 0)
    expect(on.hard).toBeLessThanOrEqual(off.hard)
    expect(on.depth).toBeGreaterThanOrEqual(off.depth)
  })
  it('landing on a steep face is judged by speed into the snow, not speed downward', () => {
    const cc = { ...c, cliffs: 0, features: 0, park: 0, pillows: 0, bumpiness: 0, conditions: 'packed' }
    const p = createPlayer(cc)
    p.z = -300; p.y = heightAt(0, -300, cc) + 0.5; p.grounded = false
    p.vx = 0; p.vz = -28; p.vy = -28 // flying parallel to a 45 degree face at 40 m/s
    let land = null
    for (let i = 0; i < 200 && !land; i++) land = stepPlayer(p, none, cc, 1 / 60).find((e) => e.type === 'land')
    expect(land.clean).toBe(true)
    expect(land.impact).toBeLessThan(15)
  })
  it('a rider with no input gets down a default mountain without the simulation breaking', () => {
    const p = createPlayer(c)
    let air = 0
    for (let i = 0; i < 60 * 40; i++) { stepPlayer(p, none, c, 1 / 60); if (!p.grounded) air++ }
    expect(Number.isFinite(p.x + p.y + p.z)).toBe(true)
    expect(p.z).toBeLessThan(-300)
    expect(air).toBeGreaterThan(0) // pillows throw you
  })
})

import { STOP_YAW } from '../src/physics.js'
import { trackShape } from '../src/snow.js'

describe('carving and the hockey stop', () => {
  const c = { ...DEFAULTS, treeDensity: 0, cliffs: 0, features: 0, park: 0, pillows: 0, bumpiness: 0, conditions: 'packed', balance: 0 }
  const ride = (input, steps, v = 20) => {
    const p = createPlayer(c)
    p.z = -200; p.y = heightAt(0, -200, c); p.vx = 0; p.vz = -v
    for (let i = 0; i < steps; i++) stepPlayer(p, input, c, 1 / 60)
    return p
  }
  it('braking to a side throws the board across the line, one to each side, and it comes back when released', () => {
    expect(ride({ brake: true, left: true }, 30).stop).toBeLessThan(-0.95)
    expect(ride({ brake: true, right: true }, 30).stop).toBeGreaterThan(0.95)
    const p = ride({ brake: true, right: true }, 30)
    for (let i = 0; i < 60; i++) stepPlayer(p, none, c, 1 / 60)
    expect(p.stop).toBe(0)
    expect(STOP_YAW).toBeGreaterThan(1.2)
  })
  it('stops dead from 72 km/h on a 45 degree face within three seconds and holds there', () => {
    const p = ride({ brake: true, left: true }, 180)
    expect(Math.hypot(p.vx, p.vz)).toBeLessThan(0.5)
    const z = p.z
    for (let i = 0; i < 120; i++) stepPlayer(p, { brake: true, left: true }, c, 1 / 60)
    expect(Math.abs(p.z - z)).toBeLessThan(1.5)
    expect(Math.hypot(ride(none, 180).vx, ride(none, 180).vz)).toBeGreaterThan(15)
  })
  it('a stop skids hard and ploughs a board-length swath; ice gives the edge less to bite', () => {
    const p = ride({ brake: true, right: true }, 20)
    expect(p.skid).toBeGreaterThan(0.8)
    expect(trackShape(p.vx, p.vz, p.h + p.stop * STOP_YAW, p.edge).hw).toBeGreaterThan(0.6)
    const dist = (conditions) => {
      const cc = { ...c, conditions }
      const q = createPlayer(cc)
      q.z = -200; q.y = heightAt(0, -200, cc); q.vx = 0; q.vz = -20
      for (let i = 0; i < 120; i++) stepPlayer(q, { brake: true, right: true }, cc, 1 / 60)
      return -200 - q.z
    }
    expect(dist('icy')).toBeGreaterThan(dist('packed'))
  })
  it('a plain brake stops on the side you are leaning to', () => {
    expect(ride({ brake: true, steer: -1 }, 30).stop).toBeLessThan(-0.9)
    expect(ride({ brake: true, steer: 1 }, 30).stop).toBeGreaterThan(0.9)
  })
})

import { SINK_MAX, WALK_SPEED } from '../src/physics.js'

describe('sinking into powder and walking out', () => {
  const flat = { ...DEFAULTS, slope: 0, bumpiness: 0, cliffs: 0, features: 0, park: 0, pillows: 0, treeDensity: 0, balance: 0 }
  const settle = (c, v) => {
    const p = createPlayer(c)
    for (let i = 0; i < 240; i++) { p.vx = 0; p.vz = -v; stepPlayer(p, none, c, 1 / 60) }
    return p
  }
  it('you settle deep into powder at a standstill, float at speed, and barely mark hardpack', () => {
    const pow = { ...flat, conditions: 'powder' }
    expect(settle(pow, 0).sinkD).toBeGreaterThan(0.35)
    expect(settle(pow, 0).sinkD).toBeLessThanOrEqual(SINK_MAX)
    expect(settle(pow, 20).sinkD).toBeLessThan(0.02)
    expect(settle({ ...flat, conditions: 'icy' }, 0).sinkD).toBeLessThan(0.15)
  })
  it('being sunk in holds you back', () => {
    const pow = { ...flat, conditions: 'powder' }
    const coast = (sinkD) => {
      const p = createPlayer(pow)
      p.vx = 0; p.vz = -6; p.sinkD = sinkD
      stepPlayer(p, none, pow, 1 / 60)
      return Math.hypot(p.vx, p.vz)
    }
    expect(coast(0.5)).toBeLessThan(coast(0))
  })
  it('the walk key steps off the board only when you are nearly stopped', () => {
    const p = createPlayer(flat)
    p.vx = 0; p.vz = -15
    expect(stepPlayer(p, { walkPressed: true }, flat, 1 / 60).find((e) => e.type === 'walk').denied).toBe(true)
    expect(p.walking).toBe(false)
    p.vz = -1
    expect(stepPlayer(p, { walkPressed: true }, flat, 1 / 60).find((e) => e.type === 'walk').on).toBe(true)
    expect(p.walking).toBe(true)
  })
  it('on foot you walk where you look, slower in deep snow, and strap back in where you stand', () => {
    const walk = (c, input, steps = 120) => {
      const p = createPlayer(c)
      p.vx = p.vz = 0
      stepPlayer(p, { walkPressed: true }, c, 1 / 60)
      for (let i = 0; i < steps; i++) stepPlayer(p, input, c, 1 / 60)
      return p
    }
    const firm = { ...flat, conditions: 'packed' }
    const a = walk(firm, { tuck: true })
    expect(-a.z).toBeGreaterThan(WALK_SPEED * 2 * 0.6)
    expect(-a.z).toBeLessThanOrEqual(WALK_SPEED * 2 + 0.01)
    expect(-walk({ ...flat, conditions: 'powder' }, { tuck: true }).z).toBeLessThan(-a.z)
    expect(walk(firm, { brake: true }).z).toBeGreaterThan(0)
    expect(walk(firm, { right: true }, 30).h).toBeGreaterThan(0.5)
    expect(walk(firm, none).z).toBe(0) // no sliding while on foot, even with no input
    const ev = stepPlayer(a, { walkPressed: true }, firm, 1 / 60)
    expect(ev.find((e) => e.type === 'walk').on).toBe(false)
    expect(a.walking).toBe(false)
    expect(Math.hypot(a.vx, a.vz)).toBe(0)
  })
  it('you can walk up out of a hollow but not up a wall, and gravity does not move you on foot', () => {
    const hill = { ...flat, slope: 0.5, conditions: 'packed' }
    const up = createPlayer(hill)
    up.vx = up.vz = 0; up.h = Math.PI // face uphill
    stepPlayer(up, { walkPressed: true }, hill, 1 / 60)
    for (let i = 0; i < 120; i++) stepPlayer(up, { tuck: true }, hill, 1 / 60)
    expect(up.z).toBeGreaterThan(1.5)
    expect(up.y).toBeGreaterThan(heightAt(0, 0, hill))
    const wall = { ...flat, slope: 1.6, conditions: 'packed' }
    const w = createPlayer(wall)
    w.vx = w.vz = 0; w.h = Math.PI
    stepPlayer(w, { walkPressed: true }, wall, 1 / 60)
    for (let i = 0; i < 120; i++) stepPlayer(w, { tuck: true }, wall, 1 / 60)
    expect(w.z).toBeLessThan(0.01)
  })
})

describe('solid scenery', () => {
  const c = { ...DEFAULTS, conditions: 'packed', balance: 0, park: 0 }
  const drawn = (r, dx, dz) => { // how far the boulder that is drawn reaches that way
    const n = 90, t = rockTurnOf(r), a = Math.atan2(dx * Math.sin(t) + dz * Math.cos(t), dx * Math.cos(t) - dz * Math.sin(t))
    let far = 0
    for (let i = 0; i < 720; i++) for (let j = -20; j < 60; j += 4) {
      const e = j / n * 2, b = (i / 720) * Math.PI * 2, [x, , z] = rockPoint(rockShapeOf(r), Math.cos(b) * Math.cos(e), Math.sin(e), Math.sin(b) * Math.cos(e))
      if (Math.abs(Math.atan2(Math.sin(Math.atan2(z, x) - a), Math.cos(Math.atan2(z, x) - a))) < 0.01) far = Math.max(far, Math.hypot(x, z))
    }
    return far * r.s
  }
  it('a boulder is as wide to ride into as it looks, so the eye never gets inside it', () => {
    const rocks = rocksInRect(-400, -900, 400, 0, c).slice(0, 12)
    expect(rocks.length).toBeGreaterThan(5)
    for (const r of rocks) {
      for (const a of [0.3, 2, 4.4]) expect(rockReach(r, Math.cos(a), Math.sin(a))).toBeGreaterThan(drawn(r, Math.cos(a), Math.sin(a)) - 0.12)
      const p = createPlayer(c, { x: r.x + 6, z: r.z })
      Object.assign(p, { human: true, h: -Math.PI / 2, vx: -14, vz: 0 })
      for (let i = 0; i < 180; i++) {
        stepPlayer(p, none, c, 1 / 60)
        const d = Math.hypot(p.x - r.x, p.z - r.z)
        if (p.y < (rockTop(r, p.x, p.z, c) ?? Infinity) - 0.5 && p.y - heightAt(p.x, p.z, c) < r.s * 0.5) expect(d).toBeGreaterThan(rockReach(r, p.x - r.x, p.z - r.z) - 0.05)
      }
    }
  })
  const find = (type) => {
    for (let seed = 1; seed < 60; seed++) for (let iz = -8; iz < 0; iz++) for (let ix = -6; ix < 6; ix++) {
      const cc = { ...c, seed }, f = naturalInCell(ix, iz, cc)
      if (f?.type === type) return { f, cc }
    }
  }
  it('you ride through an ice cave, but not through its walls or a frozen waterfall', () => {
    const { f, cc } = find('cave'), at = (v, w = 0) => propHit(f.cx + v, heightAt(f.cx + v, f.cz + w, cc), f.cz + w, cc)
    for (const w of [-9, -4, 0, 4, 9]) expect(at(0, w)).toBeNull()
    expect(at(0, 30)).toBeNull()
    expect([-1, 1].some((s) => [6, 7, 8, 9].some((v) => at(v * s)))).toBe(true)
    for (const s of [-1, 1]) for (let v = 4; v < 12; v += 0.5) for (let w = -10; w <= 10; w += 2) {
      let x = f.cx + v * s, z = f.cz + w, hit, n = 0
      while ((hit = propHit(x, heightAt(x, z, cc), z, cc)) && n++ < 30) { x += hit.nx * Math.min(hit.d, 0.7); z += hit.nz * Math.min(hit.d, 0.7) }
      expect(n).toBeLessThan(30) // there is always a way out
    }
    const ice = find('icefall'), y = heightAt(ice.f.cx, ice.f.cz - 1.5, ice.cc)
    expect(propHit(ice.f.cx, y, ice.f.cz - 1.5, ice.cc)).toMatchObject({ nz: -1 })
    expect(propHit(ice.f.cx, y, ice.f.cz - 4, ice.cc)).toBeNull()
  })
  it('a spot picked by eye is the first snow along the line of sight', () => {
    const o = { x: 0, z: 0, y: heightAt(0, 0, c) + 20 }
    for (const [x, y, z] of [[0, -1, -0.5], [0.8, -0.9, 0.2], [0, -1, 0]]) {
      const l = Math.hypot(x, y, z), d = { x: x / l, y: y / l, z: z / l }, hit = pickSnow(o, d, 3000, c)
      expect(Math.abs(o.y + d.y * hit.d - heightAt(hit.x, hit.z, c))).toBeLessThan(0.1)
      for (let t = 0; t < hit.d - 0.5; t += 0.5) expect(o.y + d.y * t).toBeGreaterThan(heightAt(o.x + d.x * t, o.z + d.z * t, c) - 0.3)
    }
    expect(pickSnow(o, { x: 0, y: 1, z: 0 }, 3000, c)).toBeNull()
  })
  it('settings saved with the old six minute day move to the long one', () => {
    const load = (v) => { vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(v) }); const r = loadConfig(); vi.unstubAllGlobals(); return r.dayLength }
    expect([load({ dayLength: 6 }), load({ dayLength: 0 }), load({ dayLength: 60 })]).toEqual([120, 0, 60])
  })
})

describe('riding switch', () => {
  const c = { ...DEFAULTS, slope: 0.3, bumpiness: 0, cliffs: 0, features: 0, park: 0, pillows: 0, treeDensity: 0, balance: 0, conditions: 'packed' }
  const land = (spin, sw = false) => {
    const p = createPlayer(c)
    Object.assign(p, { grounded: false, switch: sw, spin, vx: 0, vz: -12, vy: -8, y: p.y + 0.01 })
    stepPlayer(p, none, c, 1 / 60)
    expect(p.grounded).toBe(true)
    return p
  }
  it('a 180 lands switch, either way round, and stays there; a 360 does not', () => {
    for (const s of [1, -1]) {
      const p = land(s * Math.PI)
      expect(p.switch).toBe(true)
      expect(Math.abs(p.yawOff)).toBeLessThan(0.05) // nothing left to swing back
      for (let i = 0; i < 180; i++) stepPlayer(p, none, c, 1 / 60)
      expect(p.switch).toBe(true)
      expect(p.vz).toBeLessThan(-5)
    }
    expect(land(Math.PI * 2).switch).toBe(false)
    expect(land(Math.PI, true).switch).toBe(false) // a 180 out of switch comes back to regular
    expect(land(0, true).switch).toBe(true)
  })
  it('a butter let go half way round leaves you switch, a small one does not', () => {
    const butter = (steps) => {
      const p = createPlayer(c)
      p.vx = 0; p.vz = -12
      for (let i = 0; i < steps; i++) stepPlayer(p, { spinR: true }, c, 1 / 60)
      stepPlayer(p, none, c, 1 / 60)
      return p.switch
    }
    expect(butter(34)).toBe(true)
    expect(butter(8)).toBe(false)
  })
  it('steers the same way riding switch', () => {
    const p = land(0, true)
    const h = p.h
    for (let i = 0; i < 40; i++) stepPlayer(p, { right: true }, c, 1 / 60)
    expect(p.h).toBeGreaterThan(h + 0.1)
  })
  it('rolling back down a bank tail first turns into riding switch, without turning the board or losing speed', () => {
    const p = createPlayer(c)
    p.h = Math.PI; p.vx = 0; p.vz = -3 // facing uphill, sliding down
    let swaps = 0
    for (let i = 0; i < 120; i++) swaps += stepPlayer(p, none, c, 1 / 60).filter((e) => e.type === 'fakie').length
    expect(swaps).toBe(1)
    expect(p.switch).toBe(true)
    expect(Math.cos(p.h)).toBeGreaterThan(0.95)
    expect(p.vz).toBeLessThan(-3)
  })
  it('strapping back in starts you regular', () => {
    const p = createPlayer(c)
    Object.assign(p, { switch: true, vx: 0, vz: 0 })
    stepPlayer(p, { walkPressed: true }, c, 1 / 60)
    stepPlayer(p, { walkPressed: true }, c, 1 / 60)
    expect(p.switch).toBe(false)
  })
})

describe('sinking depends on the snow', () => {
  const at = (hard, depth, more = {}) => surfaceParams({ hard, depth, crust: 0, wet: 0, kind: 'powder', ...more }, 0).settle * SINK_MAX
  it('powder swallows the board, corduroy and hardpack hold it up', () => {
    expect(at(0.08, 0.95)).toBeGreaterThan(0.4)
    expect(at(0.52, 0.9, { kind: 'groomed', groomed: true })).toBeLessThan(0.02)
    expect(at(0.6, 0.8, { kind: 'packed' })).toBeLessThan(0.02)
    expect(at(0.2, 0.65, { kind: 'slush', wet: 1 })).toBeLessThan(at(0.2, 0.65) * 0.5)
  })
})

describe('corks and the second set of grabs', () => {
  it('the grabs list has every grab once, under the direction that does it', () => {
    const names = grabList().flatMap((g) => g.sets.map((s, set) => (expect(grabName(g.gx, g.gy, set)).toBe(s.name), s.name)))
    expect(names.sort()).toEqual(Object.keys(GRABS).sort())
    expect([holdOf(GRABS.Indy), holdOf(GRABS['Rocket Air']), holdOf(GRABS['Truck Driver'])]).toEqual(['Back hand, toe edge', 'Both hands, nose', 'Front hand, heel edge; back hand, toe edge'])
  })
  const c = { ...DEFAULTS, slope: 0.5, bumpiness: 0, cliffs: 0, features: 0, park: 0, pillows: 0, treeDensity: 0, balance: 0, conditions: 'packed' }
  const jump = (held, { crouch = 36, after = none, slope = 0.5, drop = 0, more = 0 } = {}) => {
    const cc = { ...c, slope }
    const p = createPlayer(cc)
    p.human = true
    p.vx = 0; p.vz = -10
    const keys = Object.keys(held) // Space first, then the directions one after another, all kept down
    stepPlayer(p, { jumpHeld: true, jumpPressed: true }, cc, 1 / 60)
    for (let i = 0; i < crouch; i++) stepPlayer(p, { ...Object.fromEntries(keys.filter((_, k) => i >= k * 5).map((k) => [k, true])), jumpHeld: true }, cc, 1 / 60)
    let maxFlip = 0
    for (let i = 0; i < 400; i++) {
      if (i === 0) p.y += drop // as if off a cliff
      if (i === 1) p.y += more // and it turns out higher than it looked
      const land = stepPlayer(p, after, cc, 1 / 60).find((e) => e.type === 'land')
      maxFlip = Math.max(maxFlip, Math.abs(p.flip))
      if (land) return { land, p, maxFlip }
    }
    throw new Error('never landed')
  }
  it('the order of the keys picks the trick, and it comes round clean on its own', () => {
    const T = Math.PI * 2
    for (const side of ['left', 'right']) {
      const dir = side === 'right' ? 1 : -1
      const cork = jump({ [side]: true, tuck: true }, { drop: 5 }), rodeo = jump({ tuck: true, [side]: true }, { drop: 5 }), spin = jump({ [side]: true })
      expect([cork.p.corkDir, cork.land.rodeo, cork.land.clean]).toEqual([dir, false, true])
      expect(cork.land.cork).toBeGreaterThan(T - 0.1)
      expect(scoreLanding(cork.land, 0).name).toMatch(/Cork \d+$/)
      expect([rodeo.p.corkDir, rodeo.land.rodeo, rodeo.land.clean]).toEqual([dir, true, true])
      expect(scoreLanding(rodeo.land, 0).name).toMatch(/Rodeo \d+$/)
      expect(spin.land.spin * dir).toBeGreaterThan(Math.PI - 0.1)
      expect([spin.land.clean, spin.land.cork, spin.maxFlip]).toEqual([true, 0, 0])
    }
    expect(jump({ tuck: true }, { drop: 5 }).land.flip).toBeGreaterThan(T - 0.1)
    expect(jump({ brake: true }, { drop: 5 }).land.flip).toBeLessThan(-T + 0.1)
    expect(jump({ brake: true, left: true }, { drop: 5 }).land.back).toBe(true)
  })
  it('an ollie is 3 ft at most, with time for a spin or a quick front flip and nothing bigger', () => {
    const T = Math.PI * 2
    for (const gravity of [12, 18, 28]) for (const slope of [0, 0.5, 1]) {
      const cc = { ...c, slope, gravity }, p = createPlayer(cc)
      Object.assign(p, { human: true, vx: 0, vz: -15 })
      for (let i = 0; i < 60; i++) stepPlayer(p, { jumpHeld: true }, cc, 1 / 60)
      let top = 0
      for (let i = 0; i < 90; i++) { stepPlayer(p, none, cc, 1 / 60); top = Math.max(top, p.y - heightAt(p.x, p.z, cc)) }
      expect(top).toBeLessThan(0.95)
      expect(top).toBeGreaterThan(0.7)
    }
    const front = jump({ tuck: true }, { crouch: 60 }).land
    expect([front.flip > T - 0.1, front.clean]).toEqual([true, true])
    expect(jump({ tuck: true }, { crouch: 15 }).land.flip).toBe(0)
    for (const held of [{ brake: true }, { left: true, tuck: true }, { tuck: true, right: true }]) {
      const { land } = jump(held, { crouch: 70 })
      expect([land.flip, land.cork, land.clean]).toEqual([0, 0, true])
    }
    expect(Math.abs(jump({ right: true }).land.spin)).toBeGreaterThan(3)
  })
  it('a pop on the lip of a jump goes higher than the lip and the pop do on their own', () => {
    const cc = { ...DEFAULTS, treeDensity: 0, balance: 0, conditions: 'packed' }, park = parksOf(cc)[0]
    const gain = (lip) => { // how much faster upward you leave, with a pop on the lip against just riding off it
      const off = (pop) => {
        const q = park.at(lip.a - 11, lip.v), p = createPlayer(cc, q)
        Object.assign(p, { human: true, h: Math.atan2(park.dx, -park.dz), vx: park.dx * 15, vz: park.dz * 15 })
        for (let i = 0; i < 90; i++) {
          const a = (p.x - park.x0) * park.dx + (p.z - park.z0) * park.dz
          if (stepPlayer(p, { jumpHeld: pop && a < lip.a - 0.4 }, cc, 1 / 60).some((e) => e.type === 'launch') && (!pop || p.charge === 0)) return p.vy
        }
        return NaN
      }
      return off(true) - off(false)
    }
    const lips = park.props.filter((q) => q.t === 'lip').map(gain).filter(Number.isFinite)
    expect(lips.length).toBeGreaterThan(3)
    expect(Math.max(...lips)).toBeGreaterThan(popSpeed(0.5, cc) * 1.1)
    expect(Math.max(...lips)).toBeLessThan(popSpeed(0.5, cc) * 1.6) // a little, not a rocket
  })
  it('winding longer spins faster and further, off the same jump', () => {
    const far = (crouch) => Math.abs(jump({ right: true }, { crouch, drop: 14 }).land.spin)
    expect(far(50)).toBeGreaterThan(far(14) + Math.PI * 0.9)
    const w = (amt, air) => throwTurns({ kind: 'spin', dir: 1, way: 1, amt }, air)
    expect(w(1, 1.5).rate).toBeGreaterThan(w(0.1, 1.5).rate)
    expect(w(1, 0.7).n).toBeLessThan(w(1, 1.6).n) // never more than there is air for
    expect(throwTurns({ kind: 'flip', dir: 1, way: 1, amt: 1 }, 0.4)).toBe(null)
  })
  it('lands clean whatever was wound, off anything from a hop to a cliff', () => {
    for (const held of [{ left: true }, { tuck: true }, { brake: true }, { left: true, tuck: true }, { tuck: true, right: true }])
      for (const crouch of [10, 25, 45, 70]) for (const drop of [0, 3, 9]) for (const slope of [0.3, 0.7])
        expect(jump(held, { crouch, drop, slope }).land.clean, JSON.stringify({ held, crouch, drop, slope })).toBe(true)
  })
  it('big air with the keys held goes round again', () => {
    const keys = { right: true, tuck: true }
    const { land } = jump(keys, { after: keys, drop: 5, more: 30, crouch: 12 })
    expect(land.cork).toBeGreaterThan(Math.PI * 4 - 0.1)
    expect(land.clean).toBe(true)
    expect(scoreLanding(land, 0).name).toMatch(/^(Double|Triple) Cork/)
  })
  const wound = (at, n = 40, more = {}) => { // at: the step each key goes down on
    const p = Object.assign(createPlayer(c), { human: true, vx: 0, vz: -10, ...more })
    for (let i = 0; i < n; i++) stepPlayer(p, Object.fromEntries(Object.entries(at).map(([k, s]) => [k, i >= s])), c, 1 / 60)
    return p.wind
  }
  it('a spin winds the same whether the direction or Space went down first', () => {
    const before = wound({ right: 0, jumpHeld: 10 }), after = wound({ jumpHeld: 0, right: 10 })
    expect([before.kind, before.dir, after.kind, after.dir]).toEqual(['spin', 1, 'spin', 1])
    expect(before.amt).toBeCloseTo(after.amt, 1)
    expect(wound({ right: 0, jumpHeld: 34 })).toBe(null) // a tap out of a carve is just a pop
  })
  it('between a cork and a rodeo only the order of the two directions counts', () => {
    expect(wound({ left: 0, jumpHeld: 10, tuck: 20 })).toMatchObject({ kind: 'cork', dir: -1 })
    expect(wound({ jumpHeld: 0, left: 10, tuck: 20 })).toMatchObject({ kind: 'cork', dir: -1 })
    expect(wound({ jumpHeld: 0, tuck: 10, left: 20 })).toMatchObject({ kind: 'rodeo', dir: -1 })
  })
  it('a full ollie off flat snow has time for a 360, and a short one for a 180', () => {
    const half = (crouch) => { const { land } = jump({ right: true }, { crouch, slope: 0 }); return [Math.round(land.spin / Math.PI), land.clean] }
    expect([half(20), half(40), half(70)]).toEqual([[1, true], [2, true], [2, true]])
  })
  it('no direction has to wait for Space, and only a rodeo cares that the flip was loaded first', () => {
    expect(wound({ tuck: 0, jumpHeld: 10 })).toMatchObject({ kind: 'flip', way: 1 })
    expect(wound({ tuck: 0, right: 5, jumpHeld: 10 })).toMatchObject({ kind: 'rodeo', dir: 1 })
    expect(wound({ right: 0, tuck: 5, jumpHeld: 10 })).toMatchObject({ kind: 'cork', dir: 1 })
    expect(wound({ tuck: 0, jumpHeld: 34 })).toBe(null) // a quick tap in a tuck is just a pop
    const p = Object.assign(createPlayer({ ...c, slope: 0 }), { human: true, vx: 0, vz: -12 }) // an ollie on the flat, W down all the way: still no flip
    for (let i = 0; i < 160; i++) { stepPlayer(p, { tuck: true, jumpHeld: i > 20 && i < 80 }, { ...c, slope: 0 }, 1 / 60); expect(p.flip).toBe(0) }
  })
  const fly = (setup, input = () => none, n = 60) => { // in the air with plenty of room, the throw already made
    const p = Object.assign(createPlayer(c), { human: true, vx: 0, vz: -10, vy: 14, grounded: false, airTime: 0.2 }, setup)
    startThrow(p, c)
    const at = []
    for (let i = 0; i < n && !p.grounded; i++) { stepPlayer(p, input(i), c, 1 / 60); at.push(p.spin + p.flip) }
    return { p, at }
  }
  const spun = { wind: { kind: 'spin', dir: 1, way: 1, amt: 0.6 } }
  it('a spin never stops in the air: it is still turning right down to the snow', () => {
    for (const wind of [spun.wind, { kind: 'flip', dir: 1, way: 1, amt: 0.5 }]) {
      const { at } = fly({ wind }, () => none, 400)
      const steps = at.slice(0, -1).map((v, i) => at[i + 1] - v).slice(0, -2)
      expect(steps.length).toBeGreaterThan(40)
      expect(Math.min(...steps) * 60).toBeGreaterThan(1.5)
    }
  })
  it('in the air A or D speeds a spin up the way it turns and slows it the other way; W and S do nothing to it', () => {
    const end = (wind, input) => { const { p } = fly({ wind }, (i) => (i < 5 ? none : input), 50); return Math.abs(p.spin) + Math.abs(p.flip) + Math.abs(p.cork) }
    for (const kind of ['spin', 'cork', 'rodeo']) for (const dir of [1, -1]) {
      const w = { kind, dir, way: 1, amt: 0.6 }, free = end(w, none), same = dir > 0 ? { right: true } : { left: true }, other = dir > 0 ? { left: true } : { right: true }
      expect(end(w, same), kind).toBeGreaterThan(free * 1.2)
      expect(end(w, other), kind).toBeLessThan(free * 0.8)
      expect(end(w, other), kind).toBeGreaterThan(free * 0.35)
      for (const input of [{ tuck: true }, { brake: true }]) expect(end(w, input), kind).toBeCloseTo(free, 5)
    }
    const flip = { kind: 'flip', dir: 1, way: 1, amt: 0.6 } // no side to a flip
    expect(end(flip, { tuck: true })).toBeGreaterThan(end(flip, none) * 1.2)
    expect(end(flip, { brake: true })).toBeLessThan(end(flip, none) * 0.8)
    expect(end(flip, { right: true })).toBeCloseTo(end(flip, none), 5)
  })
  it('carving into a jump spins you that way, and adds to what you wound up', () => {
    expect(fly({ setup: 0 }).p.throw).toBe(null)
    expect(fly({ setup: 0.9 }).at.pop()).toBeGreaterThan(2)
    expect(fly({ setup: -0.9 }).at.pop()).toBeLessThan(-2)
    const rate = (setup) => throwRate({ ...spun, setup })
    expect(rate(0.9)).toBeGreaterThan(rate(0))
    expect(rate(-0.9)).toBe(rate(0)) // against the carve it is only what you wound
  })
  const throwRate = (setup) => { const p = Object.assign(createPlayer(c), { human: true, vx: 0, vz: -10, vy: 14, grounded: false }, setup); startThrow(p, c); return p.throw.rate }
  it('a grab locks in: Space, then a direction, and W and S are free again', () => {
    const p = Object.assign(createPlayer(c), { human: true, vx: 0, vz: -10, vy: 16, grounded: false })
    const hold = (input, n) => { for (let i = 0; i < n; i++) stepPlayer(p, { jumpHeld: true, jumpPressed: false, grabX: 0, grabY: 0, ...input }, c, 1 / 60) }
    hold({ grabX: 1 }, 3)
    hold({ grabX: 1, grabY: 1, tuck: true }, 6)
    expect(p.grabName).toBe('Method') // two keys a moment apart still make a corner
    hold({}, 5)
    hold({ grabY: -1, brake: true }, 10)
    expect(p.grabName).toBe('Method')
    stepPlayer(p, none, c, 1 / 60)
    expect(p.grabName).toBe(null)
    hold({ grabX: -1, jumpPressed: true }, 1)
    hold({ grabX: -1 }, 8)
    expect(p.grabName).toBe('Melon') // every grab starts afresh
    stepPlayer(p, none, c, 1 / 60)
    for (let i = 0; i < 15; i++) stepPlayer(p, { tuck: true, grabY: 1 }, c, 1 / 60)
    p.vy = 14
    hold({ grabY: 1, tuck: true, jumpPressed: true }, 1)
    hold({ grabY: 1, tuck: true }, 40)
    expect(p.grabName).toBe('Indy') // W was down before Space: it picks nothing
    hold({}, 2)
    hold({ grabX: 1 }, 8)
    expect(p.grabName).toBe('Mute') // however late the direction comes
  })
  it('a tap with no air is just a pop', () => {
    const small = jump({ right: true, tuck: true }, { crouch: 1, slope: 0 }).land
    expect([small.cork, small.flip, small.clean]).toEqual([0, 0, true]) // no room for more than a quick 180
  })
  it('Space + W is a nose grab; let go, and Space + S is a tail grab, whatever is still held', () => {
    for (const still of [false, true]) { // W let go with Space, or W still down
      const p = Object.assign(createPlayer(c), { human: true, vx: 0, vz: -10, vy: 16, grounded: false }), W = { tuck: true }, S = { brake: true }
      const go = (input, n) => { for (let i = 0; i < n; i++) stepPlayer(p, { ...input, grabX: 0, grabY: (input.tuck ? 1 : 0) - (input.brake ? 1 : 0) }, c, 1 / 60) }
      go({ jumpHeld: true, ...W }, 12)
      expect(p.grabName).toBe('Nose')
      go(still ? W : {}, 8)
      expect([p.grabName, p.grabSet, p.grabLock]).toEqual([null, 0, 0])
      go({ jumpHeld: true, ...(still ? W : {}), ...S }, 12)
      expect(p.grabName).toBe('Tail')
      go({}, 4)
      go({ jumpHeld: true, ...S }, 12)
      expect(p.grabName).toBe('Bloody Dracula') // the same way twice running
      go({}, 4)
      go({ jumpHeld: true, ...W }, 12)
      expect(p.grabName).toBe('Nose')
    }
  })
  it('off the snow without a turn, a tap of A or D still swings you round to a clean 180', () => {
    for (const side of ['left', 'right']) for (const vy of [6, 9, 13]) for (const held of [3, 25]) {
      const p = Object.assign(createPlayer({ ...c, slope: 0.3 }), { human: true, vx: 0, vz: -12, vy, grounded: false }), cc = { ...c, slope: 0.3, bumpiness: 0, features: 0, pillows: 0, park: 0 }
      p.y = heightAt(p.x, p.z, cc) + 0.3
      let land = null
      for (let i = 0; i < 300 && !land; i++) land = stepPlayer(p, i > 4 && i < 4 + held ? { [side]: true } : {}, cc, 1 / 60).find((e) => e.type === 'land')
      expect(land.clean).toBe(true)
      expect((land.spin * (side === 'right' ? 1 : -1) * 180) / Math.PI, `${side} ${vy} ${held}`).toBeGreaterThan(140)
      expect(Math.abs(land.spin)).toBeLessThan(4)
    }
  })
  it('in the air you start no flip or cork, but pressing Space again grabs', () => {
    const p = createPlayer(c)
    Object.assign(p, { human: true, grounded: false, vy: 14, holdover: true })
    stepPlayer(p, { jumpHeld: true, tuck: true, grabX: 0, grabY: 1 }, c, 1 / 60)
    expect(p.grabName).toBe(null) // still the crouch
    stepPlayer(p, { tuck: true, right: true }, c, 1 / 60)
    expect([p.flip, p.cork]).toEqual([0, 0])
    stepPlayer(p, { jumpHeld: true, jumpPressed: true, grabX: 0, grabY: 1 }, c, 1 / 60)
    expect(p.grabName).toBe('Nose')
  })
  it('landing half way round a cork is a wipeout', () => {
    const p = createPlayer(c)
    Object.assign(p, { grounded: false, cork: Math.PI, vx: 0, vz: -12, vy: -12, y: p.y + 0.01 })
    expect(stepPlayer(p, none, c, 1 / 60).find((e) => e.type === 'land').clean).toBe(false)
  })
  it('letting go and grabbing again picks from the second set', () => {
    const p = createPlayer(c)
    Object.assign(p, { grounded: false, vy: 14 })
    const hold = { jumpHeld: true, grabX: 0, grabY: 1 }
    stepPlayer(p, { ...hold, jumpPressed: true }, c, 1 / 60)
    expect(p.grabName).toBe('Nose')
    stepPlayer(p, hold, c, 1 / 60)
    stepPlayer(p, none, c, 1 / 60)
    stepPlayer(p, { ...hold, jumpPressed: true }, c, 1 / 60)
    expect(p.grabName).toBe('Rocket Air')
  })
  it('every grab has its own board position and a hand on the board', () => {
    const all = Object.values(GRABS)
    expect(all.length).toBe(18)
    expect(new Set(all.map((g) => JSON.stringify(g.pose))).size).toBe(18)
    for (const g of all) expect(g.lead || g.rear, g.name).toBeTruthy()
  })
  it('the centre strip has the segments to bend, and presses lift one end only', () => {
    const zs = new Set(Array.from({ length: STRIPE_GEO.attributes.position.count }, (_, i) => STRIPE_GEO.attributes.position.getZ(i).toFixed(3)))
    expect(zs.size).toBeGreaterThan(20)
    expect(flexAt(0.5, 0, 1)).toBeGreaterThan(0)
    expect(flexAt(-0.5, 0, 1)).toBe(0)
    expect(flexAt(0.5, 1, 0)).toBe(flexAt(-0.5, 1, 0))
  })
})

import { deflateSync } from 'node:zlib'
import { decodePng } from '../src/png.js'
import { despike } from '../src/dem.js'
import { naturalAt, settlePile } from '../src/features.js'
import { clearSpot, startThrow } from '../src/physics.js'
import { treeHit, rockHit } from '../src/terrain.js'

describe('elevation is read exactly', () => {
  // a tiny RGB PNG using every row filter
  const png = (w, h, px) => {
    const row = w * 3, raw = Buffer.alloc((row + 1) * h)
    for (let y = 0; y < h; y++) {
      const f = y % 5
      raw[y * (row + 1)] = f
      for (let i = 0; i < row; i++) {
        const at = (yy, ii) => (yy < 0 || ii < 0 ? 0 : px[yy * row + ii])
        const l = at(y, i - 3), u = at(y - 1, i), c = i < 3 ? 0 : at(y - 1, i - 3)
        const q = l + u - c, da = Math.abs(q - l), db = Math.abs(q - u), dc = Math.abs(q - c)
        const p = [0, l, u, (l + u) >> 1, da <= db && da <= dc ? l : db <= dc ? u : c][f]
        raw[y * (row + 1) + 1 + i] = px[y * row + i] - p
      }
    }
    const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length); b.write(t, 4, 'latin1'); d.copy(b, 8); return b }
    const head = Buffer.alloc(13); head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
  }
  it('decodes every pixel of a PNG, whichever way its rows are packed', async () => {
    const px = Uint8Array.from({ length: 9 * 10 * 3 }, (_, i) => (i * 73 + (i >> 3) * 31) & 255)
    const out = await decodePng(png(9, 10, px))
    expect([out.width, out.height, out.bpp]).toEqual([9, 10, 3])
    expect(Array.from(out.data)).toEqual(Array.from(px))
    await expect(decodePng(new Uint8Array(50))).rejects.toThrow()
  })
  it('takes out a 256 m tower or pit and leaves a steep mountain alone', () => {
    const n = 32, real = Float32Array.from({ length: n * n }, (_, i) => 3000 - 26 * Math.hypot((i % n) - 16, Math.floor(i / n) - 16))
    const d = real.slice()
    d[10 * n + 12] += 256
    d[20 * n + 5] -= 256
    d[0] += 256
    expect(despike(d, n)).toBe(3)
    for (let i = 0; i < d.length; i++) expect(Math.abs(d[i] - real[i])).toBeLessThan(40)
    expect(despike(real, n)).toBe(0)
  })
})

describe('nothing sticks out of the mountain', () => {
  it('lakes sit into a steep face instead of standing out of it, and the park has no wild features in it', () => {
    const N = 12, R = 16
    let worst = 0, lakes = 0
    for (const seed of [1, 3, 7]) {
      const c = { ...DEFAULTS, seed }
      const proud = (x, z) => {
        let m = 0
        for (let i = 0; i < N; i++) m += heightAt(x + Math.cos((i / N) * 6.2832) * R, z + Math.sin((i / N) * 6.2832) * R, c)
        return heightAt(x, z, c) - m / N
      }
      for (let ix = -4; ix < 4; ix++) for (let iz = -20; iz < 0; iz++) {
        const f = naturalInCell(ix, iz, c)
        if (!f) continue
        expect(inPark(f.cx, f.cz, c)).toBe(false)
        if (f.type !== 'lake' && f.type !== 'couloir') continue
        lakes++
        for (let a = -28; a <= 28; a += 7) for (let b = -28; b <= 28; b += 7) worst = Math.max(worst, proud(f.cx + a, f.cz + b))
      }
    }
    expect(lakes).toBeGreaterThan(5)
    expect(worst).toBeLessThan(13) // was over 20; a couloir has a cornice over its mouth
  })
  it('overlapping piles of snow stop growing at about head height', () => {
    expect(settlePile(1.5)).toBe(1.5)
    expect(settlePile(9)).toBeLessThan(3.3)
    expect(settlePile(4)).toBeGreaterThan(settlePile(3))
  })
})

describe('mini map drops and slower butters', () => {
  const c = { ...DEFAULTS, treeDensity: 0.8 }
  it('starts you where you picked, clear of trees and rocks, facing down', () => {
    for (let i = 0; i < 30; i++) {
      const s = clearSpot(40 + i * 17, -300 - i * 23, c)
      expect(treeHit(s.x, s.z, 1.5, c) || rockHit(s.x, s.z, 1.5, c)).toBeNull()
      expect(Math.hypot(s.x - 40 - i * 17, s.z + 300 + i * 23)).toBeLessThan(21)
    }
    const p = createPlayer(c, { x: 50, z: -400 })
    expect([p.x, p.z, p.y]).toEqual([50, -400, heightAt(50, -400, c)])
    const g = gradAt(50, -400, c)
    expect(p.vx * g.gx + p.vz * g.gz).toBeLessThan(0)
  })
  it('a butter costs you speed, more in powder', () => {
    const lose = (conditions, spin) => {
      const cc = { ...DEFAULTS, slope: 0, bumpiness: 0, cliffs: 0, features: 0, park: 0, pillows: 0, treeDensity: 0, balance: 0, conditions }
      const p = createPlayer(cc)
      p.vx = 0; p.vz = -14
      for (let i = 0; i < 32; i++) stepPlayer(p, { spinR: spin }, cc, 1 / 60)
      return 14 - Math.hypot(p.vx, p.vz)
    }
    expect(lose('packed', true)).toBeGreaterThan(lose('packed', false) + 4)
    expect(lose('powder', true)).toBeGreaterThan(lose('packed', true))
  })
})

describe('gravity is all that holds you to the snow', () => {
  const c = { ...DEFAULTS, treeDensity: 0, balance: 0, crewCount: 0 }
  const ride = (seed, fps, seconds = 40) => {
    const cc = { ...c, seed }, p = createPlayer(cc)
    let air = 0, on = 0, stuck = 0, y = null, v = null
    for (let i = 0; i < seconds * fps; i++) {
      stepPlayer(p, {}, cc, 1 / fps)
      if (!p.grounded) { air++; y = v = null; continue }
      on++
      if (y !== null) {
        const nv = (p.y - y) * fps
        if (v !== null && (nv - v) * fps < -1.5 * cc.gravity) stuck++ // pulled down harder than you can fall
        v = nv
      }
      y = p.y
    }
    return { air: air / (seconds * fps), stuck: stuck / on }
  }
  it('rolls and drops throw you, instead of dragging you down their far side', () => {
    const all = [7, 42, 300, 1, 2, 3].map((seed) => ride(seed, 60)) // (one line down one mountain may happen to miss most of them)
    expect(all.reduce((n, r) => n + r.air, 0) / all.length).toBeGreaterThan(0.25)
    for (const r of all) {
      expect(r.air).toBeGreaterThan(0.12)
      expect(r.stuck).toBeLessThan(0.06) // the ripples your knees soak up
    }
  })
  it('touching down right at the edge of a cliff does not drag you down its face', () => {
    const cc = { ...c, seed: 7 }, p = stripsNear(0, -100, cc, 900)[2], g = p.props.find((o) => o.t === 'kicker')
    for (let off = 0.02; off < 0.5; off += 0.04) for (const w of [0, 8]) {
      const q = p.at(g.a - off, w), r = createPlayer(cc, q)
      Object.assign(r, { human: true, y: heightAt(q.x, q.z, cc), vx: p.dx * 20, vz: p.dz * 20, h: Math.atan2(p.dx, -p.dz), grounded: true, gvy: null })
      for (let i = 0; i < 4; i++) stepPlayer(r, {}, cc, 1 / 60)
      expect(r.grounded).toBe(false)
      expect(r.vy).toBeGreaterThan(-30)
    }
  })
  it('gives the same air at 120 frames a second as at 60', () => {
    const mean = (fps) => [7, 42, 300].reduce((s, seed) => s + ride(seed, fps).air, 0) / 3
    expect(Math.abs(mean(120) - mean(60))).toBeLessThan(0.12)
  })
  it('a smooth face never bounces you', () => {
    const cc = { ...c, bumpiness: 0, cliffs: 0, features: 0, pillows: 0, park: 0 }
    const p = createPlayer(cc)
    let air = 0
    for (let i = 0; i < 600; i++) { stepPlayer(p, { steer: Math.sin(i / 40) }, cc, 1 / 60); if (!p.grounded) air++ }
    expect(air / 600).toBeLessThan(0.05)
  })
  it('tucking over a bump does not flip you; pressing again in the air does', () => {
    const p = createPlayer(c)
    for (let i = 0; i < 1200 && !(p.airTime > 0.1 && !p.grounded); i++) stepPlayer(p, { tuck: true }, c, 1 / 60)
    expect(p.grounded).toBe(false)
    expect(p.flip).toBe(0)
    stepPlayer(p, {}, c, 1 / 60)
    stepPlayer(p, { tuck: true }, c, 1 / 60)
    expect(p.flip).toBeGreaterThan(0)
  })
  it('letting go of a crouch just after the edge still pops; much later does not', () => {
    const late = (airTime) => {
      const p = createPlayer(c)
      Object.assign(p, { grounded: false, y: p.y + 5, vy: 0, charge: 0.5, airTime })
      stepPlayer(p, {}, c, 1 / 60)
      return p
    }
    expect(late(0.05).vy).toBeGreaterThan(4.5)
    expect(late(0.5).vy).toBeLessThan(0)
    expect(late(0.5).charge).toBe(0) // and it does not go off on landing
  })
})

describe('a track lies on the snow', () => {
  it('folds over the slope and fades out only at its ends', () => {
    const t = new Tracks(new Group(), { segments: 10 })
    for (let i = 0; i < 4; i++) t.add(30, -60 - i, 1, 0, 0.8, cfg)
    for (let v = 0; v < 18; v++) expect(t.pos[v * 3 + 1] - heightAt(t.pos[v * 3], t.pos[v * 3 + 2], cfg)).toBeCloseTo(0.1, 2)
    const fade = [...Array(18)].map((_, v) => t.across[v * 3 + 2])
    expect(fade.slice(0, 3)).toEqual([0, 0, 0])
    expect(fade.slice(3, 15).every((a) => a === 1)).toBe(true)
    expect(fade.slice(15)).toEqual([0, 0, 0])
  })
})

import { Vector3, Color } from 'three'
import { makeRider } from '../src/rider.js'
import { planTrick, flyTrick } from '../src/crewtricks.js'
import { Crew } from '../src/crew.js'

describe('companions', () => {
  const r = makeRider(new Color('#2ec4b6'), new Color('#ff0000'), 0)
  it('a hand reaches the board in every grab', () => {
    for (const [name, g] of Object.entries(GRABS)) {
      r.userData.pose({}, 9)
      r.userData.pose({ grab: name, air: 1, crouch: 0.5 }, 9)
      r.updateMatrixWorld(true)
      ;[g.lead, g.rear].forEach((at, i) => {
        if (!at) return
        const palm = r.userData.palms[i].localToWorld(new Vector3(0, -0.07, 0))
        const hold = r.userData.board.localToWorld(new Vector3(at[0], 0.02, at[1]))
        expect(palm.distanceTo(hold), name).toBeLessThan(0.12)
      })
    }
  })
  it('no pose breaks the skeleton', () => {
    for (const crouch of [0, 1]) for (const edge of [-1, 0, 1]) for (const extra of [{}, { air: 1, spin: 1 }, { cheer: 1 }, { crash: 1 }, { press: 1, look: -3 }]) {
      r.userData.pose({ crouch, edge, ...extra }, 9)
      r.updateMatrixWorld(true)
      r.traverse((o) => expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true))
    }
  })
  it('only throws what fits the air', () => {
    for (let i = 0; i < 400; i++) {
      const air = 0.3 + (i % 20) * 0.1, plan = planTrick(air)
      expect(Math.abs(plan.spin) / 7).toBeLessThan(air)
      if (plan.flip) expect((Math.PI * 2) / 5.5).toBeLessThan(air)
      if (air < 0.5) expect(plan).toEqual({ spin: 0, flip: 0, cork: 0, grab: null })
    }
    expect(flyTrick({ airTime: 0, spin: 0, flip: 0 }, { spin: 3, flip: 1, grab: null }, 1)).toEqual({})
  })
  it('ride down doing tricks of every kind, and land most of them', () => {
    const cc = { ...DEFAULTS, crewCount: 6, treeDensity: 0, conditions: 'packed' }
    let seed = 5
    const random = vi.spyOn(Math, 'random').mockImplementation(() => (seed = (seed * 16807) % 2147483647) / 2147483647)
    const crew = new Crew(new Group())
    const lead = createPlayer(cc)
    crew.rebuild(cc)
    crew.reset(lead)
    let spins = 0, flips = 0, corks = 0, grabs = 0, butters = 0, wipeouts = 0, airs = 0
    const was = crew.riders.map(() => ({}))
    for (let i = 0; i < 60 * 40; i++) {
      stepPlayer(lead, {}, cc, 1 / 60)
      crew.update(lead, 1 / 60)
      crew.riders.forEach(({ p }, k) => {
        const w = was[k]
        if (w.air && p.grounded) {
          airs++
          if (Math.abs(w.spin) > 2.8) spins++
          if (Math.abs(w.flip) > 5) flips++
          if (w.cork > 5) corks++
          if (w.grab) grabs++
          if (p.crashT > 1.4) wipeouts++
          w.grab = false
        }
        if (Math.abs(w.butter) > 2.5 && p.butter === 0) butters++
        Object.assign(w, { air: !p.grounded, spin: p.spin, flip: p.flip, cork: p.cork, butter: p.butter, grab: !p.grounded && (w.grab || !!p.grabName) })
      })
    }
    random.mockRestore()
    for (const n of [spins, flips, corks, grabs, butters]) expect(n).toBeGreaterThan(2)
    expect(wipeouts / airs).toBeLessThan(0.15)
  }, 20000) // seven riders for 40 seconds: slow on a busy machine
})

import { alpineAt, massifIn, massifAt, massifAdd, inMassif, plastered } from '../src/alpine.js'
import { makeFallenTree } from '../src/deadfall.js'
import { gnarl, streamEdge } from '../src/gnarl.js'
import { makeFallIce, makeFallRock, runWater, rockFace, FALL_H } from '../src/icefall.js'
import { FIELD_R, featurePropsInRect, fromFeature, turnOf, caveSize, icefallLook, icefallIce, creekLen, pillowCountry, lakeOpen } from '../src/features.js'

describe('the alpine', () => {
  const c = { ...DEFAULTS }
  const massifs = (cc, kind) => {
    const out = []
    for (let ix = -8; ix < 8; ix++) for (let iz = -14; iz < 0; iz++) { const m = massifIn(ix, iz, cc); if (m && (!kind || m.kind === kind)) out.push(m) }
    return out
  }
  it('a run starts high, drops into the trees by the park, and comes over high ground again later', () => {
    expect(alpineAt(0, -100, c)).toBe(1)
    expect(alpineAt(0, -900, c)).toBe(0)
    expect(alpineAt(0, -2200, c)).toBe(1)
    expect(alpineAt(0, -3300, c)).toBe(0)
  })
  it('real mountains go by their tree line', () => {
    const at = (h) => alpineAt(0, 0, { ...c, relief: 1, dem: { size: 4, data: new Float32Array(16).fill(h), res: 10, px0: 1, pz0: 1, treeline: 2000 } })
    expect(at(2500)).toBe(1)
    expect(at(1500)).toBe(0)
  })
  it('massive rock stands up there with chutes through it, and nowhere else', () => {
    const all = [1, 7, 42].flatMap((seed) => massifs({ ...c, seed }, 'rock').map((m) => [m, { ...c, seed }]))
    expect(all.length).toBeGreaterThan(15) // (peaks stand in some of their places)
    let tall = 0, chutes = 0
    for (const [m, cc] of all) {
      expect(alpineAt(m.cx, m.cz, cc)).toBeGreaterThan(0.5)
      expect(Math.hypot(m.cx, m.cz)).toBeGreaterThan(150) // room to start
      let top = 0, was = false, gaps = 0
      for (let v = -95; v <= 95; v += 2) {
        const h = massifAdd(m.cx + v, m.cz + 5, cc)
        expect(Number.isFinite(h) && h >= 0).toBe(true)
        top = Math.max(top, h)
        if (h > 8) was = true
        else if (was && h < 0.5) { gaps++; was = false }
      }
      if (top > 15) tall++
      chutes += gaps
    }
    expect(tall / all.length).toBeGreaterThan(0.7)
    expect(chutes / all.length).toBeGreaterThan(0.7)
    expect(massifAt(0, -900, c)).toBeNull() // the park
    expect(massifAdd(0, -330, { ...c, features: 0 })).toBe(0)
  })
  it('its rock is steep but never torn', () => {
    // close in on the biggest change in every half metre: a cliff shrinks to nothing, a tear stays
    const jump = (f, lo, hi) => {
      let flo = f(lo), fhi = f(hi)
      if (Math.abs(fhi - flo) < 1) return 0
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2, fm = f(mid)
        if (Math.abs(fm - flo) > Math.abs(fhi - fm)) { hi = mid; fhi = fm } else { lo = mid; flo = fm }
      }
      return Math.abs(fhi - flo)
    }
    let worst = 0
    for (const m of massifs(c)) for (let a = -100; a <= 100; a += 9) for (let b = -100; b < 100; b += 0.5) {
      worst = Math.max(worst, jump((q) => massifAdd(m.cx + a, m.cz + q, c), b, b + 0.5), jump((q) => massifAdd(m.cx + q, m.cz + a, c), b, b + 0.5))
    }
    expect(worst).toBeLessThan(0.05)
  })
  it('on a real mountain it stands above the tree line and faces down the real slope', () => {
    const size = 256, res = 30, data = new Float32Array(size * size)
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) data[j * size + i] = 2600 - (i - 128) * res * 0.8 // falls away to +x
    const cc = { ...c, relief: 1, dem: { size, data, res, px0: 128, pz0: 128, treeline: 2000 } }
    const all = []
    for (let ix = -8; ix < 9; ix++) for (let iz = -8; iz < 9; iz++) { const m = massifIn(ix, iz, cc); if (m) all.push(m) }
    expect(all.length).toBeGreaterThan(10)
    for (const m of all) {
      expect(m.fx).toBeCloseTo(1, 1)
      if (m.kind !== 'ridge') expect(2600 - m.cx * 0.8).toBeGreaterThan(1750)
    }
  })
  it('loose boulders are a lower mountain thing', () => {
    const open = { ...c, features: 0, park: 0 }
    const high = rocksInRect(-400, -380, 400, -60, open).length, low = rocksInRect(-400, -1000, 400, -680, open).length
    expect(low).toBeGreaterThan(40)
    expect(high).toBeLessThan(low * 0.2)
  })
  it('keeps boulders, trees and pillows out of the chutes', () => {
    for (const m of massifs(c)) {
      for (const r of [...rocksInRect(m.cx - 60, m.cz - 60, m.cx + 60, m.cz + 60, c), ...treesInRect(m.cx - 60, m.cz - 60, m.cx + 60, m.cz + 60, c)]) expect(inMassif(r.x, r.z, c)).toBe(false)
    }
  })
  it('pillow fields are rare, low down, tight and tall', () => {
    let fields = 0, all = 0
    for (const seed of [1, 7, 42]) for (let ix = -10; ix < 10; ix++) for (let iz = -19; iz < 0; iz++) {
      const cc = { ...c, seed, park: 0, pillows: 0 }, f = naturalInCell(ix, iz, cc)
      if (f) all++
      if (!f || (f.type !== 'pillows' && f.type !== 'garden')) continue
      fields++
      expect(alpineAt(f.cx, f.cz, cc)).toBeLessThan(0.4)
      let covered = 0, n = 0, top = 0
      for (let a = -20; a <= 20; a += 2) for (let b = -20; b <= 20; b += 2) {
        if (Math.hypot(a, b) > FIELD_R - 12) continue
        const h = featureAdd(f.cx + a, f.cz + b, cc)
        n++
        if (h > 0.8) covered++
        top = Math.max(top, h)
      }
      expect(covered / n).toBeGreaterThan(0.7)
      expect(top).toBeGreaterThan(2.5)
    }
    expect(fields).toBeGreaterThan(10)
    expect(fields / all).toBeLessThan(0.3)
  })
  it('sheer rock stops you instead of letting you ride up it', () => {
    let walls = 0
    for (const seed of [7, 42]) for (const m of massifs({ ...c, seed }, 'rock')) for (const side of [1, -1]) {
      const cc = { ...c, seed, treeDensity: 0 }, p = createPlayer(cc, { x: m.cx - side * 30, z: m.cz + 5 })
      Object.assign(p, { vx: side * 14, vz: 0, h: side * Math.PI / 2, y: heightAt(p.x, p.z, cc) })
      let y = p.y
      for (let i = 0; i < 90; i++) {
        const ev = stepPlayer(p, {}, cc, 1 / 60)
        if (p.grounded) expect(p.y - y).toBeLessThan(1.2) // never hauled up a face in a single frame
        y = p.y
        if (ev.some((e) => e.what === 'ROCK WALL!')) walls++
      }
    }
    expect(walls).toBeGreaterThan(0)
  })
  it('there is a big face straight below the start of every run, and all three kinds turn up', () => {
    const kinds = {}
    for (let seed = 1; seed <= 60; seed++) {
      const m = massifAt(0, -330, { ...c, seed })
      expect(m && m.cx === 0).toBe(true)
      kinds[m.kind] = (kinds[m.kind] || 0) + 1
    }
    for (const k of ['rock', 'spines', 'ridge']) expect(kinds[k]).toBeGreaterThan(5)
  })
  it('a spine wall is a steep face of sharp ridges, plastered with powder', () => {
    for (const seed of [1, 7, 42]) for (const m of massifs({ ...c, seed }, 'spines')) {
      const cc = { ...c, seed }
      let crests = 0
      const h = (v) => massifAdd(m.cx + v, m.cz - 15, cc)
      for (let v = -60; v <= 60; v++) if (h(v) > h(v - 4) + 1.5 && h(v) > h(v + 4) + 1.5 && h(v) >= h(v - 1) && h(v) > h(v + 1)) crests++
      expect(crests).toBeGreaterThanOrEqual(3)
      let drop = 0
      for (let v = -40; v <= 40; v += 2) drop += (massifAdd(m.cx + v, m.cz + 30, cc) - massifAdd(m.cx + v, m.cz - 50, cc)) / 41
      expect(drop).toBeGreaterThan(m.lift * 0.6) // the whole face, crests and gullies alike, is steeper than the slope around it
      expect(plastered(m.cx, m.cz, cc)).toBe(1)
      const { gx, gz } = gradAt(m.cx, m.cz, cc)
      expect(surfaceAt(m.cx, m.cz, gx, gz, cc).depth).toBeGreaterThan(0.6)
    }
  })
  it('a pillow ridge stands well above its gullies', () => {
    for (const seed of [1, 7, 42]) for (const m of massifs({ ...c, seed }, 'ridge')) {
      const cc = { ...c, seed }, hs = []
      for (let v = -45; v <= 45; v++) hs.push(massifAdd(m.cx + v, m.cz - 10, cc))
      expect(Math.max(...hs) - Math.min(...hs)).toBeGreaterThan(8)
    }
  })
  it('you can ride both from top to bottom', () => {
    let rides = 0, stuck = 0
    for (const kind of ['spines', 'ridge']) for (const seed of [1, 7, 42]) for (const m of massifs({ ...c, seed }, kind).slice(0, 8)) {
      const cc = { ...c, seed, treeDensity: 0 }, p = createPlayer(cc, { x: m.cx, z: m.cz + 70 })
      let i = 0
      while (p.z > m.cz - 80 && i < 60 * 40) { stepPlayer(p, {}, cc, 1 / 60); i++ }
      rides++
      if (p.z > m.cz - 80) stuck++
    }
    expect(rides).toBeGreaterThan(20)
    expect(stuck / rides).toBeLessThan(0.08) // hands off the controls: a bench now and then is the mountain's own
  })
})

import { scorePark } from '../src/scoring.js'
// a made-up resort: a 45 m river hill, falling to the east at about 14 degrees and flat above and below
const hill = (drop = 45, run = 260) => {
  const size = 768, res = 11.4, data = new Float32Array(size * size)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i - 384) * res, t = Math.min(1, Math.max(0, x / run + 0.5))
    data[j * size + i] = 680 - drop * t - Math.max(0, x) * 0.004 + 1.5 * Math.sin(j * 0.21) * Math.sin(i * 0.17)
  }
  return { size, data, res, px0: 384, pz0: 384, treeline: 2200 }
}
import { roadAt, roadsNear, stripsNear, nearRoad, ROAD_W } from '../src/roads.js'
describe('terrain parks', () => {
  const c = { ...cfg, treeDensity: 0, crewCount: 0, weatherMode: 'clear' }
  const park = parksOf(c)[0]
  // set the rider rolling straight down the park toward a point
  const roll = (cc, p, a, v, speed) => {
    const q = p.at(a, v), r = createPlayer(cc, q)
    Object.assign(r, { x: q.x, z: q.z, y: heightAt(q.x, q.z, cc), vx: p.dx * speed, vz: p.dz * speed, h: Math.atan2(p.dx, -p.dz) })
    return r
  }
  it('the big park has nearly every feature in it', () => {
    const left = [...Object.keys(FEATURES), 'pipe'].filter((id) => id !== 'jump' && !park.used.has(id)) // (that one is the training slope's)
    expect(left.length).toBeLessThanOrEqual(4)
    for (const id of ['stairs', 'doubleSet', 'roofGap', 'dockGap', 'tripleKink', 'brickWall', 'roadGap', 'stepDown', 'stepUp']) expect(left).not.toContain(id)
    expect(park.rails.length).toBeGreaterThan(30)
  })
  it('is groomed, falls steadily and holds a steady pitch', () => {
    for (let a = 0; a < park.L - 4; a += 4) {
      const s = (park.ground(a) - park.ground(a + 4)) / 4
      expect(s).toBeGreaterThan(0.1)
      expect(s).toBeLessThan(0.5)
    }
    const q = park.at(300, -7)
    expect(inPark(q.x, q.z, c)).toBe(true)
    expect(treesInRect(-40, -1370, 40, -510, { ...c, treeDensity: 0.8 })).toHaveLength(0)
  })
  it('every rail is found under its own path and never dips into the snow', () => {
    for (const r of park.rails) {
      const m = railPoint(r, r.len / 2), hit = railAt(m.x, m.z, c)
      expect(hit).toBeTruthy()
      expect(hit.y).toBeCloseTo(m.y, 0)
      for (let s = 0.3; s < r.len; s += 0.7) {
        const q = railPoint(r, s)
        if (!r.coping) expect([r.label, q.y - heightAt(q.x, q.z, c) > -0.12]).toEqual([r.label, true])
      }
    }
  })
  it('ride straight at any rail or box and you slide it, all the way or near enough', () => {
    const missed = [], short = []
    for (const r of park.rails) {
      if (r.coping || r.label === 'handrail' || r.label === 'hubba' || r.label === 'battleship rail') continue // those you ollie on to
      const p = roll(c, park, r.pts[0].a - 9, r.pts[0].v, 11), ev = []
      let far = 0
      for (let i = 0; i < 300 && !ev.some((e) => e.type === 'grind'); i++) { ev.push(...stepPlayer(p, {}, c, 1 / 60)); if (p.grind) far = p.grind.s }
      const g = ev.find((e) => e.type === 'grind')
      if (!g || !g.name.startsWith('50-50')) missed.push(r.label)
      else if (far < r.len * 0.9) short.push(r.label)
    }
    expect(missed).toEqual([])
    expect(short).toEqual([])
  })
  it('a C rail bends you round with it, and a pole jam throws you up', () => {
    const on = (label) => park.rails.find((r) => r.label === label)
    let r = on('C rail'), p = roll(c, park, r.pts[0].a - 9, r.pts[0].v, 11), side = 0
    for (let i = 0; i < 240; i++) { stepPlayer(p, {}, c, 1 / 60); if (p.grind) side = Math.max(side, Math.abs(park.local(p.x, p.z).v - r.pts[0].v)) }
    expect(side).toBeGreaterThan(2.5)
    r = on('pole jam')
    p = roll(c, park, r.pts[0].a - 6, r.pts[0].v, 10)
    let up = 0
    for (let i = 0; i < 240; i++) { stepPlayer(p, {}, c, 1 / 60); if (!p.grounded && !p.grind) up = Math.max(up, p.vy) }
    expect(up).toBeGreaterThan(1.5)
  })
  it('landing at a bad angle on a rail bails', () => {
    const r = park.rails.find((q) => q.look === 'rail' && !q.label), q = railPoint(r, 2)
    const p = createPlayer(c, q)
    Object.assign(p, { x: q.x, z: q.z, y: q.y + 0.1, vy: -1, grounded: false, vx: q.tx * 8, vz: q.tz * 8, h: Math.atan2(q.tx, -q.tz) + 0.9 })
    expect(stepPlayer(p, {}, c, 1 / 60).some((e) => e.what === 'BAIL!')).toBe(true)
    expect(p.grind).toBeNull()
  })
  it('balls, barrels, tyres and mailboxes can be tapped', () => {
    for (const o of park.solids) {
      const p = roll(c, park, o.a - 12, o.v, 11), ev = []
      for (let i = 0; i < 150; i++) ev.push(...stepPlayer(p, {}, c, 1 / 60))
      expect([o.id, ev.some((e) => e.type === 'bonk')]).toEqual([o.id, true])
    }
    expect(scorePark({ type: 'bonk', name: 'ball' }, 0)).toMatchObject({ name: 'Ball bonk', points: 70 })
  })
  it('roll up a quarter pipe slowly and you stall on the coping, then drop back in', () => {
    const k = park.rails.find((r) => r.coping), m = k.pts[Math.floor(k.pts.length / 2)], s = k.coping
    let got = null
    for (let v0 = 6; v0 < 14 && !got; v0 += 0.5) {
      const q = park.at(m.a - 2, m.v - s * 6), p = createPlayer(c, q), out = { x: -park.dz * s, z: park.dx * s }, ev = []
      Object.assign(p, { x: q.x, z: q.z, y: heightAt(q.x, q.z, c), vx: out.x * v0, vz: out.z * v0, h: Math.atan2(out.x, -out.z) })
      for (let i = 0; i < 240 && !got; i++) { ev.push(...stepPlayer(p, {}, c, 1 / 60)); if (ev.some((e) => e.type === 'stall')) got = { p, out } }
    }
    expect(got).toBeTruthy()
    expect(got.p.vx * got.out.x + got.p.vz * got.out.z).toBeLessThan(0)
  })
  const jumps = (p) => p.props.filter((o) => o.t === 'kicker'), kicks = (p) => jumps(p).filter((o) => KICK.some((k) => k.T === o.T && k.F === o.F)) // every jump, and the tables among them
  it('kickers clear their deck at riding speed, further the bigger they are, and land clean', () => {
    const air = [0, 0, 0, 0]
    for (const o of kicks(park)) {
      const p = Object.assign(roll(c, park, o.a - o.L - 22, o.v, 14), { human: true }), ev = []
      let off = 0
      for (let i = 0; i < 300 && !(off && ev.some((e) => e.type === 'land')); i++) { ev.push(...stepPlayer(p, {}, { ...c, balance: 0 }, 1 / 60)); const at = park.local(p.x, p.z).a; if (!off) ev.length = 0; if (!off && !p.grounded && at > o.a - 3) off = at }
      const l = ev.find((e) => e.type === 'land')
      expect([o.a, o.s, Math.abs(off - o.a) < 3, l?.clean]).toEqual([o.a, o.s, true, true])
      expect(park.local(p.x, p.z).a - o.a).toBeGreaterThan(o.T - 1.5) // on the landing, not the deck
      air[o.s] = Math.max(air[o.s], l.airTime)
    }
    expect(Math.min(...air)).toBeGreaterThan(0.9)
    expect(air[3]).toBeGreaterThan(air[0])
  })
  // ride at a jump: how far past its lip you come down, how far to a side, and the landing itself
  const send = (cc, o, speed, side = 0, input = {}) => {
    const p = Object.assign(roll(cc, park, o.a - 14, o.v - side * 14, speed), { human: true }), ang = p.h + side
    Object.assign(p, { h: ang, vx: Math.sin(ang) * speed, vz: -Math.cos(ang) * speed })
    let off = false
    for (let i = 0; i < 500; i++) {
      const e = stepPlayer(p, input, cc, 1 / 60), at = park.local(p.x, p.z)
      off ||= !p.grounded && at.a > o.a - 3
      const l = off && e.find((k) => k.type === 'land')
      if (l) return { u: at.a - o.a, w: at.v - o.v, l, p }
    }
  }
  const still = { ...c, balance: 0 }
  it('landings are far longer than you can fly past, and wide', () => {
    for (const k of KICK) {
      expect(k.F).toBeGreaterThan(k.T * 3.5)
      expect(k.LW).toBeGreaterThanOrEqual(8) // 16 metres across at the least
      const y = (u, w) => kickHeight(u, w, k, 0.42)
      expect(y(k.L + k.T + 5, k.W + 2)).toBeGreaterThan(y(k.L + k.T + 5, 0) * 0.95)
    }
    for (const o of kicks(park)) for (const v of [16, 22, 28, 34]) {
      const { u, l } = send(still, o, v)
      expect([o.s, v, u > o.T - 1.5, u < o.T + o.F * 0.85, l.clean]).toEqual([o.s, v, true, true, true])
    }
  })
  it('every kind of big jump, in the park and on the training slope, comes down clean on a landing made for it', () => {
    for (const [cc, p] of [[{ ...DEFAULTS, ...SCHOOL_CFG, balance: 0 }, schoolPark(0)], [still, park]]) for (const o of jumps(p)) for (const v of [18, 24, 30]) {
      const r = Object.assign(roll(cc, p, o.a - o.L - 10, o.v, v), { human: true })
      let off = false, got = null
      for (let i = 0; i < 500 && !got; i++) {
        const e = stepPlayer(r, {}, cc, 1 / 60), at = p.local(r.x, r.z)
        off ||= !r.grounded && at.a > o.a - 3
        const l = off && e.find((k) => k.type === 'land')
        if (l) got = { l, u: at.a - o.a }
      }
      expect([o.a, v, got.l.clean, got.u > o.T - 3, got.u < o.T + o.F * 0.85]).toEqual([o.a, v, true, true, true])
      expect(got.l.airTime).toBeGreaterThan(v < 20 ? 0.85 : 1.1)
    }
    const kinds = schoolPark(0).props.filter((o) => o.t === 'kicker') // what the training slope has: tables, a step-down, a step-up, a road gap
    expect(kinds.filter((o) => o.drop > 5).length).toBe(1)
    expect(kinds.filter((o) => o.drop < 0).length).toBe(1)
    expect(schoolPark(0).roads.length).toBe(1)
  })
  it('stair sets go down in real steps with a handrail you can lock on to, and the gaps off roofs and docks land clean', () => {
    const cc = { ...DEFAULTS, ...SCHOOL_CFG, balance: 0 }, p = schoolPark(0), stairs = p.props.filter((o) => o.t === 'stairs')
    expect(stairs.length).toBe(3) // one flight, and two with a landing between
    for (const o of stairs) { expect(o.n).toBeGreaterThanOrEqual(12); expect(o.H - o.H1).toBeGreaterThan(3) }
    const kinked = p.rails.find((r) => r.label === 'kinked handrail'), y = kinked.pts.map((q) => q.y), fall = y.slice(1).map((v, i) => (y[i] - v) / (kinked.pts[i + 1].a - kinked.pts[i].a))
    const bends = fall.slice(1).filter((v, i) => Math.abs(v - fall[i]) > 0.12).length
    expect(bends).toBeGreaterThanOrEqual(3)
    for (const b of p.props.filter((o) => o.t === 'building' && o.look !== 'concrete' && o.look !== 'plaster')) for (const v of [14, 18, 22]) {
      const r = Object.assign(roll(cc, p, b.a1 - 14, b.v, v), { human: true }), ev = []
      for (let i = 0; i < 400 && p.local(r.x, r.z).a < b.a1 + 90; i++) ev.push(...stepPlayer(r, {}, cc, 1 / 60))
      const lands = ev.filter((e) => e.type === 'land')
      expect(lands.length).toBeGreaterThan(0)
      expect([b.look, v, lands.every((l) => l.clean)]).toEqual([b.look, v, true])
      expect(ev.some((e) => e.type === 'tree')).toBe(false)
    }
  })
  it('there are plenty of hips, each with room beside it, and you come down on their banks', () => {
    const hips = park.lands.filter((o) => !park.props.some((q) => q.a === o.a && q.v === o.v && q.t === 'kicker') && park.shapes.some((s) => s.v === o.v && s.cut && Math.abs(s.a0 + s.cut - o.a) < 0.01 && s.a1 - s.a0 === HIP[3].len))
    expect(hips.length).toBeGreaterThanOrEqual(8)
    const box = (o) => { const s = park.shapes.find((q) => q.v === o.v && Math.abs(q.a0 + q.cut - o.a) < 0.01); return [s.a0, s.a1, s.v - s.w + 1, s.v + s.w - 1] }
    for (const o of hips) {
      const [a0, a1, v0, v1] = box(o)
      for (const r of park.rails) if (!r.coping) for (const q of r.pts) expect(q.a > a0 && q.a < a1 && q.v > v0 && q.v < v1).toBe(false)
      if (park.halfpipe) { const { a, v, L, R, fw } = park.halfpipe; expect(a0 < a + L && a1 > a && v1 > v - R - fw).toBe(false) }
      for (const side of [-0.1, 0.1]) {
        const { l, w } = send(still, o, 17, side)
        expect(l.clean).toBe(true)
        expect(Math.abs(w)).toBeGreaterThan(0.5)
        expect(l.impact).toBeLessThan(9)
      }
    }
  })
  it('the riding help brings you down on the landing, and slow is still short', () => {
    const o = kicks(park).find((q) => q.s === 3), off = { ...still, assist: 0 }
    expect(send(still, o, 16, 0).u).toBeGreaterThan(send(off, o, 16, 0).u + 3)
    expect(send(still, o, 16, 0).u).toBeGreaterThan(o.T)
    expect(send(off, o, 16, 0).u - send(off, o, 16, 0.05).u).toBeLessThan(3)
    expect(send(still, o, 7, 0)?.u ?? 0).toBeLessThan(o.T)
  })
  it('heading near enough for a rail draws you on to it, unless you steer away or turn the help off', () => {
    const go = (cc, r, dv, ang, input = {}) => {
      const p = Object.assign(roll(cc, park, r.pts[0].a - 14, r.pts[0].v + dv, 11), { human: true }), h = p.h + ang
      Object.assign(p, { h, vx: Math.sin(h) * 11, vz: -Math.cos(h) * 11 })
      for (let i = 0; i < 200 && !p.grind; i++) stepPlayer(p, input, cc, 1 / 60)
      return !!p.grind
    }
    const rails = park.rails.filter((r) => !r.coping && !/handrail|hubba|battleship|double|dock|triple/.test(r.label))
    let on = 0, off = 0, n = 0
    for (const r of rails) for (const dv of [-2, 2]) for (const ang of [-0.08, 0.08]) { n++; on += go(still, r, dv, ang); off += go({ ...still, assist: 0 }, r, dv, ang) }
    expect(on / n).toBeGreaterThan(0.95)
    expect(off / n).toBeLessThan(0.6)
    expect(go(still, rails[0], 1.5, 0, { right: true })).toBe(false)
  })
  it('on a real mountain it is long, never flat, and its banks blend into the hill', () => {
    const cc = { ...c, features: 0, pillows: 0, relief: 1.35, dem: hill(260, 1500), place: { name: 'X', parks: [{ name: 'Main Park', size: 4 }] } }, p = parksOf(cc)[0]
    expect(p.L).toBeGreaterThan(700)
    for (let a = 0; a < p.L; a += 10) expect(p.ground(a) - p.ground(a + 10)).toBeGreaterThan(1.9)
    let steep = 0
    for (let a = -150; a < p.L + 150; a += 9) for (let v = p.hw + 4; v < p.hw + 170; v += 4) { const q = p.at(a, v), r = p.at(a, v + 4); steep = Math.max(steep, Math.abs(heightAt(q.x, q.z, cc) - heightAt(r.x, r.z, cc)) / 4) }
    expect(steep).toBeLessThan(1.3) // no cliffs beside it
  })
  it('is laid out in sections as real ones are, with nothing on top of anything else', () => {
    const at = (name, size, L, hw, pipe) => { // a park of that name on an even hill
      const place = { name: 'X', parks: [{ name, size, pipe }] }, p = parksOf({ ...c, relief: 1.35, dem: hill(), place })[0]
      return p
    }
    const absolut = at('Absolut Park', 4), levels = (p) => [...new Set(kicks(p).map((o) => Math.round(o.a)))]
    expect(absolut.style).toBe('kickers')
    expect(levels(absolut).length).toBeGreaterThanOrEqual(3) // jump after jump
    expect(Math.min(...absolut.rails.map((r) => r.pts[0].a))).toBeLessThan(levels(absolut)[0]) // rails first
    const stash = at('The Stash', 3)
    expect([stash.style, kicks(stash).length, stash.rails.some((r) => r.look === 'log')]).toEqual(['stash', 0, false]) // no logs in a park
    expect(kicks(at('Grom Park', 1)).every((o) => o.s <= 1)).toBe(true)
    for (const p of [park, absolut, stash, at('Freeway', 4, 0, 0, true)]) {
      const boxes = [...kicks(p).map((o) => [o.a - o.L, o.a + o.T, o.v - o.W, o.v + o.W]), ...p.rails.filter((r) => !/battleship|double|handrail|hubba/.test(r.label)).map((r) => [r.pts[0].a, r.pts[r.pts.length - 1].a, Math.min(...r.pts.map((q) => q.v)) - r.hw, Math.max(...r.pts.map((q) => q.v)) + r.hw])]
      if (p.halfpipe) { const { a, v, R, fw, L } = p.halfpipe; boxes.push([a, a + L, v - R - fw, v + R + fw]) }
      boxes.forEach((q, i) => boxes.forEach((r, k) => { if (i < k) expect([q, r, q[0] < r[1] && r[0] < q[1] && q[2] < r[3] && r[2] < q[3]]).toEqual([q, r, false]) }))
      for (const q of boxes) expect(Math.max(-q[2], q[3])).toBeLessThan(p.hw + 1)
    }
  })
  it('a small city hill still gets its three parks, on its real slope and clear of each other', () => {
    const place = PRESETS.find((p) => p.name.startsWith('Sunridge'))
    const cc = { ...c, relief: 1.35, dem: hill(), place }
    const parks = parksOf(cc)
    expect(parks.map((p) => p.name)).toEqual(['Big Park', 'Yellowhead', 'Porcupine'])
    for (const p of parks) {
      expect(p.dx).toBeGreaterThan(0.85) // down the hill
      const t = parkTop(p), end = p.at(p.L, 0)
      expect(heightAt(t.x, t.z, cc)).toBeGreaterThan(heightAt(end.x, end.z, cc) + 15)
      for (let a = 0; a <= p.L; a += 5) expect(Math.abs(p.ground(a) - demHeight(cc.dem, p.at(a, 0).x, p.at(a, 0).z) * cc.relief)).toBeLessThan(26)
      const r = createPlayer(cc, t)
      let i = 0
      while (p.local(r.x, r.z).a < p.L * 0.8 && i < 60 * 60) { stepPlayer(r, { tuck: true }, cc, 1 / 60); i++ }
      expect(i).toBeLessThan(60 * 60)
      for (const q of parks) if (q !== p) for (let a = 0; a <= p.L; a += 20) for (const v of [-p.hw, p.hw]) { const w = p.at(a, v), l = q.local(w.x, w.z); expect(l.a > 0 && l.a < q.L && Math.abs(l.v) < q.hw).toBe(false) }
    }
  })
  it('real mountains only have parks at marked places, and the setting turns them off', () => {
    expect(parksOf({ ...c, dem: hill(), place: null })).toHaveLength(0)
    expect(parksOf({ ...c, park: 0 })).toHaveLength(0)
  })
  it('marks resorts and spots all over the world, the two Edmonton hills included', () => {
    expect(PRESETS.length).toBeGreaterThan(100)
    expect(new Set(PRESETS.map((p) => p.name)).size).toBe(PRESETS.length)
    for (const p of PRESETS) { expect(Math.abs(p.lat)).toBeLessThan(70); expect(p.kind === 'spot' || p.parks.length > 0).toBe(true); expect(REGIONS[p.region]).toBeTruthy() }
    // a resort whose map came back without runs has its pin in the wrong place
    for (const p of PRESETS.filter((q) => q.kind === 'resort')) {
      const f = new URL(`../public/resorts/${slugOf(p)}.json`, import.meta.url)
      if (existsSync(f)) expect(JSON.parse(readFileSync(f)).runs.length, p.name).toBeGreaterThan(0)
    }
    for (const n of ['Sunridge', 'Rabbit Hill']) expect(PRESETS.find((p) => p.name.startsWith(n)).parks).toHaveLength(3)
    expect(placeNear(53.566, -113.372).name).toMatch(/Sunridge/)
    expect(placeNear(0, 0)).toBeNull()
  })
})

import { throwTurns, trickOf, windLabel } from '../src/wind.js'

describe('presses, butters and balance', () => {
  const c = { ...DEFAULTS, slope: 0.35, bumpiness: 0, cliffs: 0, features: 0, park: 0, pillows: 0, treeDensity: 0, balance: 0, conditions: 'packed' }
  const ride = (steps, v = 12, more = {}) => {
    const cc = { ...c, ...more }, p = createPlayer(cc), events = []
    Object.assign(p, { human: true, vx: 0, vz: -v })
    for (const [input, n] of steps) for (let i = 0; i < n; i++) events.push(...stepPlayer(p, typeof input === 'function' ? input(p) : input, cc, 1 / 60))
    return { p, events }
  }
  it('holds a press straight, and only comes round when you steer', () => {
    const { p } = ride([[{ pressF: true }, 60]])
    expect([p.press > 0.9, p.butter]).toEqual([true, 0])
    expect(ride([[{ pressB: true }, 60]]).p.press).toBeLessThan(-0.9)
    expect(ride([[{ pressF: true, right: true }, 30]]).p.butter).toBeGreaterThan(2)
    expect(ride([[{ pressB: true, left: true }, 30]]).p.butter).toBeLessThan(-2)
    expect(Math.abs(ride([[{ pressB: true, left: true }, 30]]).p.h)).toBeLessThan(0.15) // you keep going where you were going
  })
  it('W is a nose press that still drives you on and S a tail press; with A or D they butter', () => {
    const v = (p) => Math.hypot(p.vx, p.vz), W = ride([[{ tuck: true }, 60]]), S = ride([[{ brake: true }, 60], [none, 3]]), N = ride([[none, 60]])
    expect(W.p.press).toBeGreaterThan(0.9)
    expect(v(W.p)).toBeGreaterThan(v(N.p) + 0.5)
    expect(S.events.find((e) => e.type === 'butter').end).toBe('Tail')
    for (const [end, sign] of [['tuck', 1], ['brake', -1]]) for (const [side, way] of [['left', -1], ['right', 1]]) {
      const { p } = ride([[{ [end]: true }, 20], [{ [end]: true, [side]: true }, 30]])
      expect([p.press * sign > 0.9, p.butter * way > 2, Math.abs(p.stop) < 0.01, modeOf(p)]).toEqual([true, true, true, 'press'])
      const half = ride([[{ [end]: true }, 12], [{ [end]: true, [side]: true }, 34], [none, 5]])
      expect([half.p.switch, half.events.some((e) => e.type === 'butter' && e.half === 1)]).toEqual([true, true])
    }
  })
  it('with Space held W, S, A and D are the preload: no press, no butter, and S does not brake', () => {
    for (const held of [{ tuck: true }, { brake: true }, { tuck: true, right: true }, { brake: true, left: true }]) {
      const { p } = ride([[{ ...held, jumpHeld: true }, 40]])
      expect([Math.abs(p.press) < 0.01, p.butter, Math.abs(p.stop) < 0.01, !!p.wind]).toEqual([true, 0, true, true])
    }
    const { events } = ride([[{ tuck: true, right: true }, 18], [{ jumpHeld: true }, 25], [none, 120]]) // popped out of a butter
    expect(events.find((e) => e.type === 'land').clean).toBe(true)
  })
  it('the Brake button of a phone or gamepad: A on the heels, D on the toes, and it beats W and S', () => {
    for (const more of [{}, { tuck: true }, { brake: true }]) for (const [side, way] of [['left', -1], ['right', 1]]) {
      const { p } = ride([[{ halt: true, [side]: true, ...more }, 60]])
      expect([p.stop * way > 0.9, p.butter, Math.hypot(p.vx, p.vz) < 7]).toEqual([true, 0, true])
    }
    expect(Math.hypot(...['vx', 'vz'].map((k) => ride([[{ halt: true }, 240]]).p[k]))).toBeLessThan(0.5)
  })
  it('W or S and then a side butters; a side and then W or S, or both at once, brakes', () => {
    for (const end of ['tuck', 'brake']) for (const [side, way] of [['left', -1], ['right', 1]]) {
      const both = { [end]: true, [side]: true }
      const butter = ride([[{ [end]: true }, 12], [both, 25]]).p
      expect([butter.butter * way > 1.5, Math.abs(butter.stop) < 0.01]).toEqual([true, true])
      for (const first of [[{ [side]: true }, 12], [none, 1], [{ [end]: true }, 3]]) { // side first, together, near enough together
        const { p } = ride([first, [both, 60]])
        expect([p.stop * way > 0.9, p.butter, Math.hypot(p.vx, p.vz) < 8]).toEqual([true, 0, true])
      }
      const held = ride([[{ [side]: true }, 12], [both, 300]]).p
      expect(Math.hypot(held.vx, held.vz)).toBeLessThan(0.5) // and it holds you there
    }
    const push = ride([[{ right: true, tuck: true }, 40]], 1).p // hardly moving there is nothing to brake: W pushes you along
    expect([push.pair, Math.abs(push.stop) < 0.01]).toEqual(['none', true])
  })
  it('nose is always the nose and tail the tail, whichever end of the board leads', () => {
    const end = (input, sw) => {
      const r = ride([[(p) => { if (sw !== undefined && !p.pressEnd) p.switch = sw; return input }, 60], [none, 2]])
      return r.events.find((e) => e.type === 'butter').end
    }
    expect([end({ pressF: true }, false), end({ pressB: true }, false), end({ pressF: true }, true), end({ pressB: true }, true)]).toEqual(['Nose', 'Tail', 'Nose', 'Tail'])
    expect(scoreButter(0, 0, 2, 'Nose').name).toBe('Nose press')
    expect(scoreButter(2, 0, 1, 'Tail').name).toBe('Tail butter 360')
  })
  it('keeps the pressed end down and lifts the other, and a half butter eases down the same tip', () => {
    expect(flexAt(-0.6, 0, 1)).toBe(0)
    expect(flexAt(0.79, 0, 1)).toBeGreaterThan(0.4)
    expect(flexAt(-0.79, 0, -1)).toBeCloseTo(flexAt(0.79, 0, 1))
    const tip = (p) => Math.sign(p.press) * (p.switch ? -1 : 1)
    const butter = [{ pressF: true, right: true }, 34]
    const during = ride([butter]).p, after = ride([butter, [none, 3]]).p
    expect([during.switch, after.switch]).toEqual([false, true])
    expect(tip(after)).toBe(tip(during))
  })
  it('a butter popped off the snow carries on to a straight landing', () => {
    const { p, events } = ride([[{ pressF: true, right: true }, 18], [{ pressF: true, jumpHeld: true }, 25], [none, 120]])
    const land = events.find((e) => e.type === 'land')
    expect(land.clean).toBe(true)
    expect(p.switch).toBe(true)
  })
  const falls = (input, v, slope, s = 6) => ride([[(p) => { const k = v / Math.hypot(p.vx, p.vz); if (v > 5) { p.vx *= k; p.vz *= k } return typeof input === 'function' ? input(p) : input }, s * 60]], v, { balance: DEFAULTS.balance, slope }).events.filter((e) => e.type === 'tree').length
  const keep = (p) => ({ steer: Math.max(-1, Math.min(1, -2.5 * p.bal - 0.8 * p.balV)) })
  it('ordinary riding never needs it: turns at 40 km/h, straight at 70', () => {
    let i = 0
    expect(falls(() => ({ steer: Math.sign(Math.sin(i++ / 25)) }), 11, 0.35, 20)).toBe(0)
    expect(falls(none, 19.5, 0.35, 20)).toBe(0)
  })
  it('a full edge held at speed washes out, easing off in time does not', () => {
    expect(falls({ right: true }, 25, 0.35)).toBeGreaterThan(0)
    let i = 0
    expect(falls(() => ({ right: i++ % 50 < 22 }), 25, 0.35)).toBe(0)
  })
  it('flat out you have to hold it, and can', () => {
    expect(falls(none, 38, 0.5, 15)).toBeGreaterThan(0)
    expect(falls(keep, 38, 0.5, 15)).toBe(0)
  })
  it('directions name the trick in the order they went down', () => {
    expect(trickOf(['left', 'up'])).toMatchObject({ kind: 'cork', dir: -1, way: 1 })
    expect(trickOf(['up', 'right'])).toMatchObject({ kind: 'rodeo', dir: 1 })
    expect(windLabel({ kind: 'rodeo', dir: 1, way: 1, amt: 0.5 })).toBe('⟳ Rodeo ●●○○')
  })
  it('on a rail you fall off to the side unless you steer against it, and Space hops off when let go', () => {
    const cc = { ...DEFAULTS, seed: 7 }
    const park = parksOf(cc)[0], r = park.rails.filter((q) => q.kind === 'rail' && !/handrail|triple|kink|down-flat/.test(q.label)).sort((a, b) => b.len - a.len)[0]
    const slide = (input) => {
      const at = railPoint(r, 0.5), p = createPlayer(cc)
      Object.assign(p, { human: true, x: at.x, z: at.z, y: at.y + 0.05, grounded: false, vy: -0.5, vx: at.tx * 5, vz: at.tz * 5, h: Math.atan2(at.tx, -at.tz) })
      const ev = []
      for (let i = 0; i < 240 && !(i > 3 && !p.grind); i++) ev.push(...stepPlayer(p, input(p, i), cc, 1 / 60))
      return ev
    }
    expect(slide((p, i) => ({ right: i > 4 })).some((e) => e.what === 'SLIPPED OFF')).toBe(true)
    expect(slide(keep).some((e) => e.type === 'grind')).toBe(true)
    const end = (k) => slide((p, i) => ({ ...keep(p), [k]: i > 4 })).find((e) => e.type === 'grind')?.name
    expect([end('tuck'), end('brake')]).toEqual([expect.stringMatching(/nose press$/), expect.stringMatching(/tail press$/)]) // W and S on metal
    const hop = slide((p, i) => ({ ...keep(p), jumpHeld: i > 5 && i < 20 })).find((e) => e.type === 'grind')
    expect(hop.time).toBeLessThan(0.6)
  })
  // riding at the first rail or box of the training slope, keys(p, seconds to it) held
  const goAt = (keys, more = {}, from = 12) => {
    const cc = { ...DEFAULTS, ...SCHOOL_CFG, ...more }, p = createPlayer(cc, { x: -31, z: 6 - from }), ev = []
    Object.assign(p, { human: true, h: 0, vx: 0, vz: -9 })
    let t = 0, on = null
    for (let i = 0; i < 400 && !ev.some((e) => e.type === 'grind' || e.what); i++) {
      ev.push(...stepPlayer(p, keys(p, i), cc, 1 / 60))
      if (p.grind && (t += 1 / 60) > 0.5 && !on) on = { spin: p.spin, press: p.press, lat: p.grind.lat * p.grind.sign, wait: { ...p.leanWait } }
    }
    return { on, p, ev, name: ev.find((e) => e.type === 'grind')?.name }
  }
  it('what you hold going into a rail picks the slide, and it locks in', () => {
    const late = (held) => (p) => (p.grind || (p.railIn > 0 && p.railIn < 0.5) ? held : {})
    const cases = [[{}, '50-50', 0, 0], [{ right: true }, 'Boardslide', 1, 0], [{ left: true }, 'Boardslide', -1, 0], [{ tuck: true }, '50-50 nose press', 0, 1], [{ brake: true }, '50-50 tail press', 0, -1],
      [{ right: true, tuck: true }, 'Noseslide', 1, 1], [{ left: true, tuck: true }, 'Noseslide', -1, 1], [{ right: true, brake: true }, 'Tailslide', 1, -1], [{ left: true, brake: true }, 'Tailslide', -1, -1]]
    for (const x of [-31]) for (const [held, name, side, end] of cases) {
      const { on, name: got } = goAt(late(held), { balance: 0 })
      const words = got?.split(' ').filter((q) => !['box', 'rail'].includes(q)).join(' ')
      expect([words, Math.sign(Math.round(on.spin)), Math.round(on.press)], JSON.stringify(held) + x).toEqual([name, side, end + 0])
      if (side) expect(Math.abs(on.spin)).toBeGreaterThan(1.4)
      expect(Math.sign(Math.round(on.lat * 5)) + 0).toBe(-side * end + 0) // you hang out on the other side from the end that slides
    }
  })
  it('W or S can be down all the way in, and a slide stays locked when you let go', () => {
    const { name } = goAt((p) => (p.grind ? {} : { tuck: true, right: p.railIn > 0 && p.railIn < 0.4 }), { balance: 0 })
    expect(name).toMatch(/^Noseslide/)
    expect(goAt((p) => ({ jumpHeld: true, right: true }), { balance: 0 }).name || '').not.toMatch(/slide/) // Space held is the preload
  })
  it('going into a rail either order is a nose slide, not a brake or a butter', () => {
    for (const first of ['tuck', 'right']) {
      const { name, p } = goAt((p) => ({ [first]: p.grind || (p.railIn > 0 && p.railIn < 0.5), [first === 'tuck' ? 'right' : 'tuck']: p.grind || (p.railIn > 0 && p.railIn < 0.3) }), { balance: 0 })
      expect(name, first).toMatch(/^Noseslide/)
      expect(Math.hypot(p.vx, p.vz)).toBeGreaterThan(5)
    }
  })
  it('the side that picked the slide is not balance until it is pressed again', () => {
    const run = (after) => { // how far off balance a third of a second in
      let bal = null, t = 0
      goAt((p) => { if (p.grind && (t += 1 / 60) > 0.33) bal ??= p.bal; return p.grind ? after(t) : { right: p.railIn > 0 && p.railIn < 0.5 } })
      return bal
    }
    const none = run(() => ({}))
    expect(run(() => ({ right: true }))).toBeCloseTo(none, 5)
    expect(run((t) => ({ right: t > 0.1 }))).toBeGreaterThan(none + 0.05)
    expect(run(() => ({ right: true, left: true }))).toBeLessThan(none - 0.05)
  })
  it('a side on the snow still carves when no rail is coming', () => {
    const cc = { ...DEFAULTS, ...SCHOOL_CFG }, p = createPlayer(cc, { x: 4, z: -12 })
    Object.assign(p, { human: true, h: 0, vx: 0, vz: -9 })
    for (let i = 0; i < 40; i++) stepPlayer(p, { right: true }, cc, 1 / 60)
    expect(p.h).toBeGreaterThan(0.2)
  })
})

import { Goals, GOALS, rankOf } from '../src/goals.js'
import { keysFor, stickFor, modeOf } from '../src/keyhelp.js'
import { stuckTick, wayOut, STUCK_AFTER } from '../src/escape.js'
import { BOARD_SHAPES, boardGeo } from '../src/models.js'
import { bootGeometry, bindingGeometry, gloveGeometry, FOOTBED } from '../src/gear.js'
import { boardGeo, makeBoard } from '../src/models.js'

describe('getting out of a terrain trap', () => {
  const c = { ...DEFAULTS, features: 0, pillows: 0, park: 0 }
  it('you are stuck after crawling for a while, but not while you hold the brake, walk, or fly', () => {
    const p = { vx: 0.2, vz: 0.1, grounded: true }
    for (let t = 0; t < STUCK_AFTER - 0.5; t += 0.1) expect(stuckTick(p, 0.1)).toBe(false)
    for (let t = 0; t < 1; t += 0.1) stuckTick(p, 0.1)
    expect(stuckTick(p, 0.1)).toBe(true)
    p.vz = -6
    expect(stuckTick(p, 0.1)).toBe(false)
    p.vz = 0
    for (let t = 0; t < 10; t += 0.1) expect(stuckTick(p, 0.1, true)).toBe(false)
    for (let t = 0; t < 10; t += 0.1) expect(stuckTick({ ...p, walking: true }, 0.1)).toBe(false)
  })
  it('the way out is near, has room, and the ground runs on downhill from it', () => {
    const blocked = (x, z) => Math.hypot(x - 300, z + 400) > 9 // a hole 9 m across with no room in it
    const to = wayOut(300, -400, c, blocked)
    expect(to).toBeTruthy()
    const d = Math.hypot(to.x - 300, to.z + 400)
    expect(d).toBeGreaterThan(9)
    expect(d).toBeLessThan(60)
    // facing down the hill, and it keeps going down for a good way
    const fx = Math.sin(to.h), fz = -Math.cos(to.h)
    expect(heightAt(to.x + fx * 8, to.z + fz * 8, c)).toBeLessThan(heightAt(to.x, to.z, c) - 1)
    expect(heightAt(to.x + fx * 40, to.z + fz * 40, c)).toBeLessThan(heightAt(to.x, to.z, c) - 5)
    expect(wayOut(300, -400, c, () => false)).toBeNull() // nowhere to stand anywhere: say so
  })
})

describe('the board and what is strapped to it', () => {
  it('comes in four shapes: a twin is the same both ways, a directional is not, a wide is wider, a race board long and narrow', () => {
    const size = (name) => { const g = boardGeo(name); g.computeBoundingBox(); const b = g.boundingBox; return { len: b.max.z - b.min.z, wide: b.max.x - b.min.x, nose: -b.min.z, tail: b.max.z } }
    const twin = size('twin'), dir = size('directional'), wide = size('wide'), race = size('race')
    expect(Object.keys(BOARD_SHAPES)).toEqual(['twin', 'directional', 'wide', 'race'])
    expect(twin.nose).toBeCloseTo(twin.tail, 3)
    expect(dir.nose).toBeGreaterThan(dir.tail + 0.05) // set back
    expect(wide.wide).toBeGreaterThan(twin.wide + 0.015)
    expect(race.len).toBeGreaterThan(twin.len + 0.15)
    expect(race.wide).toBeLessThan(twin.wide - 0.03)
    expect(boardGeo('nonsense')).toBe(boardGeo('twin'))
    for (const n of Object.keys(BOARD_SHAPES)) expect(boardGeo(n).attributes.uv.count).toBe(boardGeo(n).attributes.position.count)
  })
  it('boots, bindings and gloves are built to the size of a foot and a hand', () => {
    const box = (g) => { g.computeBoundingBox(); return g.boundingBox }
    const boot = box(bootGeometry()), binding = box(bindingGeometry()), glove = gloveGeometry()
    expect(boot.max.x - boot.min.x).toBeGreaterThan(0.28)
    expect(boot.max.x - boot.min.x).toBeLessThan(0.34)
    expect(boot.max.y).toBeGreaterThan(0.26)
    expect(boot.min.y).toBeGreaterThan(-0.01)
    expect(binding.max.y).toBeGreaterThan(0.12) // a low highback: over the heel, well short of the top of the boot
    expect(binding.max.y).toBeLessThan(boot.max.y - 0.04)
    expect(binding.max.z - binding.min.z).toBeLessThan(0.2)
    for (const g of [glove.shell, glove.leather]) for (const v of g.attributes.position.array) expect(Number.isFinite(v)).toBe(true)
    const hand = box(glove.leather)
    expect(hand.max.z - hand.min.z).toBeGreaterThan(0.09)
    expect(hand.max.z - hand.min.z).toBeLessThan(0.16)
    for (const g of [hand, box(glove.shell)]) expect(g.max.y).toBeLessThan(0.14) // it ends where the hand does: no cuff
  })
})


describe('goals, close calls and rank', () => {
  it('counts what a goal asks for, pays once and draws a different one', () => {
    const g = new Goals(() => 0)
    expect(g.active.map((a) => a.g.id)).toEqual(['spin3', 'spin5', 'flip'])
    expect(g.event({ type: 'land', clean: false, airTime: 1, spin: 7, flip: 0, cork: 0 })).toEqual([])
    const done = g.event({ type: 'land', clean: true, airTime: 1, spin: 6.3, flip: 0, cork: 0 })
    expect(done.map((d) => d.id)).toEqual(['spin3'])
    expect(g.active.length).toBe(3)
    expect(g.active.some((a) => a.g.id === 'spin3')).toBe(false)
  })
  it('only asks for rails where there is a park', () => {
    for (let k = 0; k < 40; k++) expect(new Goals().active.some((a) => ['rails', 'board', 'park'].includes(a.g.id))).toBe(false)
    expect(new Set(GOALS.map((g) => g.id)).size).toBe(GOALS.length)
  })
  it('sees a tree go by close, once, and not one you hit', () => {
    const c = { ...DEFAULTS, treeDensity: 0.8, features: 0, park: 0 }
    let tree = null
    for (let i = 0; i < 4000 && !tree; i++) tree = treeHit(40 + (i % 60) * 1.3, -300 - Math.floor(i / 60) * 1.3, 0.5, c)
    const pass = (off) => {
      const g = new Goals(), p = { vx: 0, vz: -15, crashT: 0, x: tree.x + off, z: tree.z + 6, y: 0 }
      let n = 0
      for (let i = 0; i < 60; i++) { p.z -= 0.25; p.y = heightAt(p.x, p.z, c); if (g.near(p, 15, c, 1 / 60)) n++ }
      return n
    }
    expect(pass(1.2)).toBeGreaterThan(0)
  })
  it('ranks climb with points', () => {
    expect(rankOf(0).name).toBe('First tracks')
    expect(rankOf(8000).i).toBe(2)
    expect(rankOf(1e9)).toMatchObject({ next: null, part: 1 })
  })
  it('the keys on screen follow what you are doing', () => {
    const p = createPlayer(DEFAULTS)
    expect(modeOf(p)).toBe('ride')
    expect(modeOf({ ...p, charge: 0.2 })).toBe('crouch')
    expect(modeOf({ ...p, grounded: false })).toBe('air')
    for (const m of ['ride', 'crouch', 'air', 'press', 'rail', 'walk', 'pipe', 'swim']) expect(keysFor(m).length * Object.keys(stickFor(m)).length).toBeGreaterThan(0)
  })
})

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { layResort, parkDefs, namedRuns, unpack, fallLine, reliefFor, steepFor, BLUE, RunWatch } from '../src/resort.js'
import { slugOf, FAMOUS } from '../src/places.js'
import { KINDS, standLift, cableAt, carriersAt } from '../src/lifts.js'

describe('real runs, lifts and parks', () => {
  const place = PRESETS.find((p) => /Sunridge/.test(p.name))
  const data = JSON.parse(readFileSync(new URL(`../public/resorts/${slugOf(place)}.json`, import.meta.url)))
  const size = 768, z = 13, n = 2 ** z, r = (place.lat * Math.PI) / 180
  const tx = ((place.lon + 180) / 360) * n, ty = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n
  const res = (156543.03392 * Math.cos(r)) / n
  const grid = new Float32Array(size * size)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) grid[j * size + i] = 700 + Math.max(-60, Math.min(60, (size / 2 - j) * res * 0.2)) + ((i * 7 + j * 13) % 29) * 0.012 // falls to the south; never dead level, or it would be a lake
  const dem = { data: grid, size, res, z, lat: place.lat, lon: place.lon, gx: tx * 256, gy: ty * 256, px0: 384, pz0: 384, treeline: 2300 }
  const resort = layResort(data, place, dem)
  const c = { ...DEFAULTS, treeDensity: 0.8, dem, place, resort, relief: 1.35, conditions: 'auto' }
  it('uses the parks and runs that are really there, by name', () => {
    expect(parkDefs(place, data).map((p) => p.name)).toEqual(expect.arrayContaining(['Big Park']))
    expect(namedRuns(data).map((q) => q.name)).toEqual(expect.arrayContaining(['Kona Avenue', "Andy's Gully"]))
    expect(parkDefs(place, null)).toBe(place.parks) // nothing mapped: the listed ones
    const p = parksOf(c).find((q) => q.name === 'Big Park'), at = resort.parks.find((q) => q.name === 'Big Park').at, m = p.at(p.L / 2, 0)
    expect(Math.hypot(m.x - at.x, m.z - at.z)).toBeLessThan(290)
  })
  it('a real mountain has ice caves and frozen waterfalls too, turned to face down the slope they are on', () => {
    // a mountain that falls to the south-east, so nothing lies along the grid
    const g2 = new Float32Array(size * size)
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) g2[j * size + i] = 1500 + ((size / 2 - j) * 0.8 + (size / 2 - i) * 0.6) * res * 0.45
    const cc = { ...DEFAULTS, features: 1, dem: { ...dem, data: g2 }, place: null, resort: null, relief: 1, seed: 3 }
    const props = featurePropsInRect(-2500, -2500, 2500, 2500, cc), falls = props.filter((f) => f.type === 'icefall'), caves = props.filter((f) => f.type === 'cave')
    expect(falls.length).toBeGreaterThan(2)
    expect(caves.length).toBeGreaterThan(2)
    for (const f of props) expect(f.fx * 0.6 + f.fz * 0.8).toBeGreaterThan(0.8) // it faces down the hill: east and south
    for (const f of falls) {
      const top = fromFeature(f, 0, 3), foot = fromFeature(f, 0, -6), y = heightAt(foot.x, foot.z, cc)
      expect(heightAt(top.x, top.z, cc) - y).toBeGreaterThan(5) // a real drop
      const face = fromFeature(f, 0, -1.5), hit = propHit(face.x, heightAt(face.x, face.z, cc), face.z, cc)
      expect(hit.nx * f.fx + hit.nz * f.fz).toBeCloseTo(1, 5) // the ice pushes you out down the hill
      expect(surfaceAt(face.x, face.z, 0, 1, cc, 0, 0).water).toBe(true)
    }
    for (const f of caves) {
      for (const w of [-9, 0, 9]) { const q = fromFeature(f, 0, w); expect(propHit(q.x, heightAt(q.x, q.z, cc), q.z, cc)).toBeNull() } // straight through
      expect([-1, 1].some((s) => [6, 7, 8, 9].some((v) => { const q = fromFeature(f, v * s * caveSize(f).sx, 0); return propHit(q.x, heightAt(q.x, q.z, cc), q.z, cc) }))).toBe(true) // not through its walls
      expect(turnOf(f)).toBeCloseTo(Math.atan2(-f.fx, -f.fz), 9)
    }
  })
  it('pillows lie in whole hillsides and boulders in gardens, low down and round the tree line; frozen waterfalls are fed by a creek; no two caves alike', () => {
    const cc = { ...DEFAULTS, features: 1, pillows: 1, seed: 5 }
    // pillow country: a good share of the lower mountain, in fields far bigger than the old 34 m patch, and bumpy
    let on = 0, n = 0, run = 0, best = 0
    for (let x = -2000; x < 2000; x += 40) { run = 0; for (let z = -4000; z < 0; z += 40) { n++; if (pillowCountry(x, z, cc) > 0.3) { on++; best = Math.max(best, ++run) } else run = 0 } }
    expect(on / n).toBeGreaterThan(0.04)
    expect(on / n).toBeLessThan(0.45)
    expect(best * 40).toBeGreaterThan(4 * FIELD_R)
    expect(pillowCountry(0, -20, cc)).toBe(0) // not at the start
    expect(pillowCountry(300, -900, { ...cc, pillows: 0 })).toBe(0)
    // boulder gardens: cells of the hill where the rocks lie many times thicker than on the rest
    const count = (c2) => { const per = []; for (let x = -3000; x < 3000; x += 200) for (let z = -5000; z < -200; z += 200) per.push(rocksInRect(x, z, x + 200, z + 200, c2).length); return per.sort((a, b) => a - b) }
    const per = count(cc), plain = count({ ...cc, features: 0 })
    expect(per[per.length - 1]).toBeGreaterThan(100) // of some 236 places for a rock
    expect(per[Math.floor(per.length * 0.97)]).toBeGreaterThan(plain[Math.floor(plain.length * 0.97)] * 1.25)
    expect(per[Math.floor(per.length / 2)]).toBeLessThan(90) // most of the hill is not a garden
    // every frozen waterfall has ice all the way down its creek to the lip and out over its foot, and none beside it
    const props = featurePropsInRect(-4000, -6000, 4000, 0, cc), falls = props.filter((f) => f.type === 'icefall'), caves = props.filter((f) => f.type === 'cave')
    expect(falls.length).toBeGreaterThan(3)
    for (const f of falls) {
      for (const du of [-38, -25, -12, -4].filter((d) => d > 3 - creekLen(f))) { const q = fromFeature(f, 3.2 * Math.sin(du * 0.11 + f.r1 * 6) * Math.min(1, -du / 9), -du); expect(surfaceAt(q.x, q.z, 0, 1, cc, 0, 0).water, du).toBe(true) }
      expect(icefallIce(f, 0, 0) && icefallIce(f, 8, 0)).toBe(true)
      expect(icefallIce(f, -25, 9) || icefallIce(f, 8, 20) || icefallIce(f, 30, 0)).toBe(false)
    }
    expect(falls.filter((f) => creekLen(f) > 30).length).toBeGreaterThan(falls.length / 3)
    expect(new Set(falls.map((f) => icefallLook(f).kind)).size).toBeGreaterThan(1)
    expect(new Set(falls.map((f) => icefallLook(f).tint.join())).size).toBeGreaterThan(1)
    const sizes = caves.map(caveSize)
    for (const k of ['sx', 'sy', 'sz', 'ice']) expect(Math.max(...sizes.map((q) => q[k])) / Math.min(...sizes.map((q) => q[k]))).toBeGreaterThan(1.25)
    for (const f of caves) for (const w of [-0.4, 0, 0.4]) { const q = fromFeature(f, 0, w * 20 * caveSize(f).sz); expect(propHit(q.x, heightAt(q.x, q.z, cc), q.z, cc)).toBeNull() } // every one can be ridden through
  })
  it('a frozen waterfall grows over its rock: water clings, falls clear and freezes, inside one closed skin; the three kinds all differ', () => {
    const sums = new Set()
    for (const kind of [0, 1, 2]) {
      const rock = rockFace(kind), { streams, hangs } = runWater(kind)
      expect(hangs.length).toBeGreaterThan(20) // it hangs from the overhangs
      let on = 0, clear = 0
      for (const path of streams) for (const [x, y, z, r] of path) { if (z - rock(x, y) > 0.35) clear++; else on++; expect(z).toBeGreaterThan(rock(x, y) - 2.2); expect(r).toBeGreaterThan(0) }
      expect(on).toBeGreaterThan(100) // some of it runs on the rock ..
      expect(clear).toBeGreaterThan(100) // .. and some hangs with air behind it
      expect(streams.filter((p) => p[p.length - 1][1] < -FALL_H).length).toBeGreaterThan(5) // it reaches the foot
      const g = makeFallIce(kind), p = g.attributes.position.array, n = g.attributes.normal.array
      expect(p.length / 9).toBeLessThan(90000)
      let good = 0, all = 0
      for (let i = 0; i < g.userData.skin * 3; i += 9) {
        const a = [p[i + 3] - p[i], p[i + 4] - p[i + 1], p[i + 5] - p[i + 2]], b = [p[i + 6] - p[i], p[i + 7] - p[i + 1], p[i + 8] - p[i + 2]]
        all++
        if ((a[1] * b[2] - a[2] * b[1]) * n[i] + (a[2] * b[0] - a[0] * b[2]) * n[i + 1] + (a[0] * b[1] - a[1] * b[0]) * n[i + 2] >= 0) good++
      }
      expect(good / all).toBeGreaterThan(0.98) // you see the outside of the ice, not the inside
      expect([...p].every(Number.isFinite) && [...n].every(Number.isFinite)).toBe(true)
      sums.add(p.length)
      expect(makeFallRock(kind).attributes.position.count).toBeGreaterThan(10000)
    }
    expect(sums.size).toBe(3)
  })
  it('shores wander: no lake is round, no stream is even, and nothing grows in the water', () => {
    const cc = { ...DEFAULTS, bumpiness: 1 }, lakes = featurePropsInRect(-3000, -6000, 3000, 0, cc).filter((f) => f.type === 'lake')
    expect(lakes.length).toBeGreaterThan(3)
    for (const f of lakes) {
      const reach = []
      for (let a = 0; a < 48; a++) { // how far out the water goes, all the way round
        let r = 0
        while (r < 40 && surfaceAt(f.cx + Math.cos(a / 48 * 6.2832) * (r + 0.25), f.cz + Math.sin(a / 48 * 6.2832) * (r + 0.25), 0, 0, cc).pond) r += 0.25
        reach.push(r)
      }
      expect(Math.max(...reach) - Math.min(...reach)).toBeGreaterThan(2)
      expect(Math.min(...reach)).toBeGreaterThan(1.5) // still a lake
      for (const p of plantsInRect(f.cx - 30, f.cz - 30, f.cx + 30, f.cz + 30, cc)) expect(surfaceAt(p.x, p.z, 0, 0, cc).pond).toBeFalsy()
    }
    for (const w of [0.5, 2, 5]) for (let i = 0; i < 300; i++) expect(w + streamEdge(i * 1.7, i * 0.9, w)).toBeGreaterThan(w * 0.49) // never pinched shut
    const edge = Array.from({ length: 200 }, (_, i) => streamEdge(i * 0.5, 40, 3))
    expect(Math.max(...edge) - Math.min(...edge)).toBeGreaterThan(1)
    expect(gnarl(12.3, -45.6)).toBeCloseTo(gnarl(12.3 + 64, -45.6 - 64), 6) // the map repeats without a seam
  })
  it('some lakes are open water: lean back with speed and you skim across, otherwise you are in, cold, and swim out to walk', () => {
    const cc = { ...DEFAULTS, features: 1, pillows: 0, treeDensity: 0, bumpiness: 0, cliffs: 0, park: 0, slope: 0.3, seed: 5 }
    const lakes = []
    for (let ix = -60; ix < 60; ix++) for (let iz = -80; iz < 0; iz++) { const f = naturalInCell(ix, iz, cc); if (f && f.type === 'lake') lakes.push(f) }
    const open = lakes.filter(lakeOpen), frozen = lakes.filter((f) => !lakeOpen(f))
    expect(open.length).toBeGreaterThan(3)
    expect(frozen.length).toBeGreaterThan(3)
    expect(surfaceAt(frozen[0].cx, frozen[0].cz, 0, 1, cc, 0, 0)).toMatchObject({ water: true }) // ice carries you
    expect(featurePropsInRect(open[0].cx - 5, open[0].cz - 5, open[0].cx + 5, open[0].cz + 5, cc).some((f) => f.type === 'lake')).toBe(true) // its water is drawn
    const f = open.find((q) => lakeAtF(q.cx, q.cz, cc).R > 12), R = lakeAtF(f.cx, f.cz, cc).R
    expect(surfaceAt(f.cx, f.cz, 0, 1, cc, 0, 0)).toMatchObject({ pond: true, deep: true })
    const cross = (input, secs = 4) => {
      const p = createPlayer(cc), events = []
      Object.assign(p, { human: true, x: f.cx, z: f.cz + R - 1, vx: 0, vz: -15, h: 0 })
      p.y = heightAt(p.x, p.z, cc)
      for (let i = 0; i < secs * 60; i++) events.push(...stepPlayer(p, typeof input === 'function' ? input(p, i) : input, cc, 1 / 60))
      return { p, events }
    }
    // leaning back: across, dry
    const dry = cross({ pressB: true }, 5)
    expect(dry.events.some((e) => e.type === 'skim' && e.on)).toBe(true)
    expect(dry.events.some((e) => e.type === 'dunk')).toBe(false)
    expect(dry.p.swim).toBe(false)
    expect(dry.events.find((e) => e.type === 'skim' && !e.on).dist).toBeGreaterThan(R)
    // a butter on the water works, and costs speed four times as fast
    const speedOf = (q) => Math.hypot(q.p.vx, q.p.vz)
    const straight = cross({ pressB: true }, 0.9), buttered = cross((p, i) => ({ pressB: true, right: i > 12 }), 0.9)
    expect(buttered.p.swim).toBe(false)
    expect(buttered.events.some((e) => e.type === 'butter') || buttered.p.butter !== 0).toBe(true)
    expect(speedOf(buttered)).toBeLessThan(speedOf(straight) - 1.5)
    // so does a hop: off the water, back down on it still planing, a fifth slower for the landing
    const hop = cross((p, i) => ({ pressB: i < 20 || !p.grounded || p.downT < 0.2 || i > 70, jumpHeld: i >= 20 && i < 40 }), 1.6)
    expect(hop.events.some((e) => e.type === 'launch')).toBe(true)
    expect(hop.events.filter((e) => e.type === 'skip').length).toBe(1)
    expect(hop.events.some((e) => e.type === 'dunk')).toBe(false)
    expect(speedOf(hop)).toBeLessThan(speedOf(cross({ pressB: true }, 1.6)) - 1)
    // not leaning back: in, stopped, and the cold closes in
    const wet = cross({}, 3)
    expect(wet.events.filter((e) => e.type === 'dunk').length).toBe(1)
    expect(wet.p.swim).toBe(true)
    expect(Math.hypot(wet.p.vx, wet.p.vz)).toBeLessThan(0.5)
    expect(wet.p.cold).toBeGreaterThan(0.4)
    expect(wet.p.y).toBeLessThan(heightAt(wet.p.x, wet.p.z, cc) - 0.5)
    // letting go of the lean half way over drops you in too
    expect(cross((p, i) => ({ pressB: i < 25 }), 2).p.swim).toBe(true)
    // W swims you to the bank, where you are on foot and warm up
    const out = cross((p) => (p.swim ? { tuck: true } : {}), 60)
    expect(out.events.some((e) => e.type === 'ashore')).toBe(true)
    expect([out.p.swim, out.p.walking]).toEqual([false, true])
    expect(out.p.cold).toBeLessThan(0.2)
  })
  it('a resort has its lifts, each of its own kind, with chalets and power lines, and all of it stands clear and solid', () => {
    const big = JSON.parse(readFileSync(new URL('../public/resorts/whistler-blackcomb-canada.json', import.meta.url)))
    const kinds = new Set(big.lifts.map((l) => KINDS[l.k]))
    for (const k of ['chair', 'gondola', 'tbar']) expect([...kinds]).toContain(k)
    for (const f of readdirSync(new URL('../public/resorts/', import.meta.url)).filter((f) => f.endsWith('.json'))) for (const l of JSON.parse(readFileSync(new URL(`../public/resorts/${f}`, import.meta.url))).lifts) expect(KINDS[l.k], l.k).toBeTruthy()
    // on a made-up hill: a chair, a gondola, a T-bar, a rope tow and a carpet side by side up the fall line
    const lifts = ['chair_lift', 'gondola', 't-bar', 'rope_tow', 'magic_carpet', 'cable_car'].map((k, i) => ({ n: k, k, p: k === 'rope_tow' || k === 'magic_carpet' ? [-500 + i * 200, 200, 0, -120] : [-500 + i * 200, 900, 0, -1500] })) // the short ones on the slope itself
    const laid = layResort({ runs: [{ n: 'Home', d: 'easy', p: [-400, -600, 0, 1500] }], lifts, parks: [] }, place, dem), cc = { ...c, resort: laid, place: { ...place, parks: [] } }
    expect(laid.lifts.map((l) => l.type)).toEqual(['chair', 'gondola', 'tbar', 'rope', 'carpet', 'tram'])
    for (const l of laid.lifts) {
      const { cable, towers } = standLift(l, cc), sp = l.spec
      expect(heightAt(l.a.x, l.a.z, cc)).toBeLessThan(heightAt(l.b.x, l.b.z, cc)) // it goes up
      expect(standLift(l, cc).cable).toBe(cable)
      if (l.type === 'carpet') { expect(towers).toHaveLength(0); continue }
      expect(towers.length).toBe(l.towers.length)
      if (l.len > 500 && l.type !== 'tram') expect(Math.abs(l.len / (towers.length + 1) - sp.every)).toBeLessThan(sp.every * 0.2)
      for (let s = 15; s < l.len - 15; s += 7) { // the cable never comes down to the snow
        const q = cableAt(cable, s)
        expect(q.y - heightAt(q.x, q.z, cc), l.type).toBeGreaterThan(s > 80 && s < l.len - 80 ? sp.clear * 0.8 : Math.min(sp.end, sp.clear) * 0.5) // it comes down to the stations
      }
      for (const t of towers) {
        expect(t.y - t.g).toBeGreaterThanOrEqual(sp.high - 1e-6)
        expect(laid.solid(t.x + 0.2, t.z, 0.45).what).toBe('LIFT TOWER!')
        expect(treesInRect(t.x - 4, t.z - 4, t.x + 4, t.z + 4, cc).filter((k) => Math.hypot(k.x - t.x, k.z - t.z) < 2.5)).toHaveLength(0) // the line is cut through the forest
      }
      // chairs go up on the right and come down on the left, evenly spaced, and keep moving
      const at = (time) => { const out = []; carriersAt(l, cable, time, (i, x, y, z, ux, uz, grade, up) => out.push({ x, y, z, ux, uz, up })); return out }
      const now = at(100), later = at(101)
      expect(now.length).toBe(l.type === 'tram' ? 2 : Math.floor((2 * l.len) / sp.apart))
      for (const k of now) {
        expect(Math.sign((k.x - l.a.x) * -l.a.uz + (k.z - l.a.z) * l.a.ux)).toBe(k.up ? 1 : -1)
        expect(Math.sign(l.a.ux * k.ux + l.a.uz * k.uz)).toBe(k.up ? 1 : -1)
      }
      if (l.type !== 'tram') now.forEach((k, n) => { if (k.up && later[n].up) expect(Math.hypot(later[n].x - k.x, later[n].z - k.z)).toBeCloseTo(sp.speed, 1) })
    }
    expect(laid.chalets.length).toBeGreaterThan(5)
    expect(laid.chalets.some((k) => k.kind === 'lodge')).toBe(true)
    for (const k of laid.chalets) {
      expect(laid.on(k.x, k.z)).toBeLessThan(0.1) // none stands on a run
      expect(laid.solid(k.x, k.z, 0.45).what).toBe('CHALET!')
      for (const o of laid.chalets) if (o !== k) expect(Math.hypot(o.x - k.x, o.z - k.z)).toBeGreaterThan(o.r + k.r)
    }
    // and people are out in front of some of them, off the runs and out of the trees
    expect(laid.parties.length).toBeGreaterThan(2)
    for (const p of laid.parties) {
      expect(laid.on(p.x, p.z)).toBeLessThan(0.1)
      for (const k of laid.chalets) expect(Math.hypot(k.x - p.x, k.z - p.z)).toBeGreaterThan(p.r)
      expect(treesInRect(p.x - p.r, p.z - p.r, p.x + p.r, p.z + p.r, cc).filter((k) => Math.hypot(k.x - p.x, k.z - p.z) < p.r - 2)).toHaveLength(0)
      const f = p.things[0]
      expect(laid.solid(f.x, f.z, 0.45).what).toMatch(/BONFIRE|FIRE PIT/)
      laid.quiet = true
      expect(laid.solid(f.x, f.z, 0.45)).toBeNull()
      laid.quiet = false
    }
    expect(laid.power.length).toBeGreaterThanOrEqual(4)
    for (const p of laid.power) for (let i = 1; i < p.pts.length; i++) expect(Math.hypot(p.pts[i].x - p.pts[i - 1].x, p.pts[i].z - p.pts[i - 1].z)).toBeLessThan(60)
    expect(laid.solid(laid.power[0].pts[1].x, laid.power[0].pts[1].z, 0.45).what).toBe('POLE!')
    expect(laid.solid(-300, 0, 0.45)).toBeNull()
    expect(resort.lifts.length).toBeGreaterThan(0) // and the real one has its own
    // where the map has the real buildings and power lines, those are what stands: each on its own footprint
    const builds = [-400, 300, 40, 14, 90, 1, -430, 250, 9, 7, 20, 0, -360, 260, 4, 3, 0, 2, -500, 900, 12, 10, 0, 0] // the last is on a lift station
    const mapped = layResort({ runs: [], lifts, parks: [], builds, power: [{ p: [-700, 200, 0, -900], k: 1 }, { p: [-650, 300, 300, -100], k: 0 }] }, place, dem)
    expect(mapped.chalets.map((k) => k.kind)).toEqual(['lodge', 'chalet', 'hut'])
    const lodge = mapped.chalets[0]
    expect([lodge.x, lodge.z, lodge.w, lodge.d]).toEqual([-400, 300, 40, 14])
    expect(Math.abs(Math.cos(lodge.turn))).toBeCloseTo(1, 5) // its long side lies east to west, as mapped
    for (const t of [-18, -8, 0, 8, 18]) expect(mapped.solid(-400 + t, 300, 0.45).what).toBe('BUILDING!') // solid all along it
    expect(mapped.solid(-400, 320, 0.45)).toBeNull()
    expect(mapped.under(-400, 300)).toBe(true)
    expect(mapped.power.map((p) => [!!p.big, p.pts.length])).toEqual([[true, 6], [false, 8]]) // pylons far apart, poles close
    expect(mapped.solid(mapped.power[0].pts[2].x, mapped.power[0].pts[2].z, 0.45).what).toBe('PYLON!')
    // every downloaded file that has buildings has whole ones, of a sane size
    for (const f of readdirSync(new URL('../public/resorts/', import.meta.url)).filter((f) => f.endsWith('.json'))) {
      const d = JSON.parse(readFileSync(new URL(`../public/resorts/${f}`, import.meta.url)))
      if (!d.builds) continue
      expect(d.builds.length % 6, f).toBe(0)
      for (let i = 0; i < d.builds.length; i += 6) expect(d.builds[i + 2] >= d.builds[i + 3] && d.builds[i + 3] >= 2 && d.builds[i + 2] <= 160 && [0, 1, 2].includes(d.builds[i + 5]), f).toBe(true)
    }
  })
  it('the famous parks on the map can all be ridden, and every mapped one is by its resort', () => {
    const file = (p) => { const f = new URL(`../public/resorts/${slugOf(p)}.json`, import.meta.url); return existsSync(f) ? JSON.parse(readFileSync(f)) : null }
    for (const [name, parks] of Object.entries(FAMOUS)) {
      const p = PRESETS.find((q) => q.name === name)
      expect([name, !!p]).toEqual([name, true])
      expect(parkDefs(p, file(p)).map((k) => k.name)).toEqual(expect.arrayContaining(parks))
    }
    const all = JSON.parse(readFileSync(new URL('../src/realparks.json', import.meta.url)))
    expect(Object.values(all).flat().length).toBeGreaterThan(120)
    for (const [name, parks] of Object.entries(all)) {
      const p = PRESETS.find((q) => q.name === name)
      expect(parkDefs(p, file(p)).map((k) => k.name)).toEqual(expect.arrayContaining(parks.map((k) => k[0]))) // up to date
      for (const [, lat, lon] of parks) expect(Math.hypot(lat - p.lat, (lon - p.lon) * Math.cos((lat * Math.PI) / 180)) * 111).toBeLessThan(6)
    }
  })
  it('every run starts at its top, and has no tree or boulder on it', () => {
    let on = 0, off = 0
    for (const run of resort.runs.filter((q) => !q.area)) {
      expect(run.drop).toBeGreaterThanOrEqual(0)
      for (const q of run.pts) {
        expect(resort.on(q.x, q.z)).toBeGreaterThan(0.6)
        if (treeHit(q.x, q.z, 1, c) || rockHit(q.x, q.z, 1, c)) on++
        if (treeHit(q.x + 600, q.z + 900, 6, c)) off++
      }
    }
    expect(on).toBe(0)
    expect(off).toBeGreaterThan(3)
    const g = resort.runs.find((q) => q.groomed && !q.area).pts[1]
    expect(surfaceAt(g.x, g.z, 0, 0.2, c).kind).toBe('groomed')
  })
  it('knows when a run has been ridden top to bottom', () => {
    const run = resort.find('Kona Avenue'), w = new RunWatch(), seen = []
    for (let i = 1; i < run.pts.length; i++) for (let k = 0; k <= 10; k++) {
      const a = run.pts[i - 1], b = run.pts[i], e = w.update(resort, a.x + ((b.x - a.x) * k) / 10, a.z + ((b.z - a.z) * k) / 10)
      if (e?.finished) seen.push(e.finished.name)
    }
    expect(seen).toContain('Kona Avenue')
  })
  it('a resort is made steep enough for its blue runs to ride like blues, and keeps its trees', () => {
    // three straight runs down one even 20 percent hill, blue only on one
    const hill = { ...dem, data: grid.map((_, i) => 1500 - Math.floor(i / size) * res * 0.2) }
    const line = (d, x) => ({ n: d, d, p: [x, -900, ...Array(18).fill([0, 100]).flat()] })
    const laid = layResort({ runs: [line('easy', -200), line('intermediate', 0), line('advanced', 200)] }, place, hill)
    expect(laid.blue).toBeCloseTo(0.2, 2)
    expect(steepFor(laid.blue, 5000)).toBeCloseTo(BLUE / 0.2, 1)
    const cc = { ...DEFAULTS, bumpiness: 0, features: 0, pillows: 0, cliffs: 0, park: 0, dem: hill, place, resort: laid, relief: steepFor(laid.blue, 5000) }
    const [a, b] = [laid.find('intermediate').pts[3], laid.find('intermediate').pts[12]]
    expect((heightAt(a.x, a.z, cc) - heightAt(b.x, b.z, cc)) / Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(BLUE, 1)
    expect([steepFor(0.05, 5000), steepFor(0.6, 5000), steepFor(0, 5000), steepFor(undefined, 300)]).toEqual([2.5, 1, 1, reliefFor(300)])
    const trees = (relief) => treesInRect(-600, -900, 600, 0, { ...cc, treeDensity: 0.8, relief, dem: { ...hill, treeline: 2300 } }).length
    expect(trees(2.5)).toBeGreaterThan(trees(1) * 0.8) // the tree line goes up with the mountain
  })
  it('a long run keeps its true height, a short hill is made taller', () => {
    expect([reliefFor(300) > 1.5, reliefFor(1200) < reliefFor(600), reliefFor(5000)]).toEqual([true, true, 1])
    expect(fallLine(dem).len).toBeGreaterThan(200)
    expect(fallLine(dem).len).toBeLessThan(700)
  })
  it('packed points unpack to where they were', () => expect(unpack([5, 5, 3, -2])).toEqual([{ x: 5, z: 5 }, { x: 8, z: 3 }]))
})

import { wholeSquare, fogFor, hazeLength } from '../src/mid.js'

describe('the long view', () => {
  it('cuts a ring away only where the finer one is complete', () => {
    const has = (x, z) => Math.abs(x) <= 2 && Math.abs(z) <= 2 && !(x === 2 && z === 0)
    expect(wholeSquare(has, 0, 0, 3, 40)).toEqual([-40, -40, 80, 80])
    expect(wholeSquare(() => false, 0, 0, 3, 40)).toEqual([0, 0, 0, 0])
  })
  it('opens up to kilometres on a clear day and closes in as before in a storm', () => {
    expect(fogFor({ fogNear: 60, fogFar: 150 }, 1.7, true).far).toBeGreaterThan(9000)
    expect(fogFor({ fogNear: 60, fogFar: 150 }, 1.7, false).far).toBe(255)
    expect(fogFor({ fogNear: 8, fogFar: 38 }, 1.7, true)).toEqual(fogFor({ fogNear: 8, fogFar: 38 }, 1.7, false))
    expect(hazeLength(150)).toBeGreaterThan(hazeLength(100))
  })
})

import { LESSONS, School, SCHOOL_CFG } from '../src/school.js'
import { SCHOOL, schoolPark } from '../src/park.js'

describe('roads and road gaps', () => {
  const gen = { ...DEFAULTS, treeDensity: 0, balance: 0 }
  const jumpIt = (cc, p, v) => {
    const g = p.props.find((o) => o.t === 'kicker'), q = p.at(g.a - g.L - 12, 0), r = createPlayer(cc, q), ev = []
    Object.assign(r, { human: true, y: heightAt(q.x, q.z, cc), vx: p.dx * v, vz: p.dz * v, h: Math.atan2(p.dx, -p.dz) })
    for (let i = 0; i < 400 && !ev.some((e) => e.type === 'land'); i++) { ev.push(...stepPlayer(r, {}, cc, 1 / 60)); if (p.local(r.x, r.z).a < g.a - 3) ev.length = 0 }
    return ev.find((e) => e.type === 'land')
  }
  const check = (cc, p) => {
    const g = p.props.find((o) => o.t === 'kicker'), road = p.roads[0], y = (a, v = 0) => { const q = p.at(a, v); return heightAt(q.x, q.z, cc) }
    // a massive cliff, all the way across and not only under the jump, with a small booter on its edge
    for (const v of [-14, -7, 7, 14]) expect(y(g.a - 0.1, v) - y(road.a, v)).toBeGreaterThan(13.7) // 45 feet
    const booter = y(g.a - 0.1) - (y(g.a - 0.1, -7) + y(g.a - 0.1, 7)) / 2
    expect(booter).toBeGreaterThan(0.6); expect(booter).toBeLessThan(1.8)
    for (const a of [g.a - 30, g.a - 12, g.a + 40, g.a + 90]) { // powder above it and below the road: nobody grooms it
      const q = p.at(a, 0), s = gradAt(q.x, q.z, cc), snow = surfaceAt(q.x, q.z, s.gx, s.gz, cc, 0, y(a))
      expect([snow.kind, !!snow.groomed]).toEqual(['powder', false])
    }
    for (const v of [-10, 0, 10]) for (const d of [-3.5, 0, 3.5]) expect(Math.abs(y(road.a + d, v) - road.y)).toBeLessThan(0.6) // the road is all but level
    const m = p.at(road.a, 0)
    expect(roadAt(m.x, m.z, cc).d).toBeLessThan(1.5)
    for (const v of [15, 20, 26, 32]) { const l = jumpIt(cc, p, v); expect([v, l?.clean, l?.road]).toEqual([v, true, true]) }
  }
  it('a generated mountain has roads across it with cliffs to jump them off, and a landing below every one', () => {
    for (const seed of [1, 7]) {
      const cc = { ...gen, seed }, near = stripsNear(0, -100, cc, 900)
      expect(near.length).toBeGreaterThanOrEqual(5)
      for (const p of near) check(cc, p)
      expect(near.some((p) => Math.abs(p.x0) < 1)).toBe(true) // one straight below the start
      check(cc, stripsNear(0, -3760, cc, 300)[0])
    }
  })
  it('the road is level from side to side all the way along, and nothing grows on it', () => {
    const r = roadsNear(0, -100, gen, 100)[0]
    for (let i = 20; i < r.pts.length - 20; i += 3) {
      const q = r.pts[i]
      for (const d of [-3, 3]) expect(Math.abs(heightAt(q.x, q.z + d, gen) - heightAt(q.x, q.z, gen))).toBeLessThan(1.2)
      expect(Math.abs(q.y - r.pts[i - 1].y)).toBeLessThan(6)
    }
    const all = { ...DEFAULTS, treeDensity: 1 }
    for (const t of treesInRect(-400, -130, 400, -60, all)) expect((roadAt(t.x, t.z, all)?.d ?? 99)).toBeGreaterThan(ROAD_W)
  })
  it('a real mountain gets a few, where the hill has room for them, and none without hills', () => {
    const size = 512, res = 12, data = new Float32Array(size * size)
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) data[j * size + i] = 2600 - 0.5 * (i * res) + 40 * Math.sin(j / 30) * Math.sin(i / 25)
    const cc = { ...gen, features: 0, pillows: 0, relief: 1, resort: null, place: null, dem: { size, res, data, px0: 256, pz0: 256, treeline: 1500 } }
    const all = roadsNear(0, 0, cc, 1e5)
    expect(all.length).toBeGreaterThanOrEqual(3)
    for (const r of all) { check(cc, r.strips[0]); expect(r.pts.length).toBeGreaterThan(20) }
    expect(roadsNear(0, 0, { ...cc, dem: { ...cc.dem, data: new Float32Array(size * size) } }, 1e5)).toHaveLength(0)
    expect(roadsNear(0, 0, { ...cc, park: 0 }, 1e5)).toHaveLength(0)
  })
  // a hill that is steep up to z = 0 and nearly flat below it, with real roads given to it
  const resortHill = (roads, pitch = 0.5) => {
    const size = 512, res = 12, data = new Float32Array(size * size)
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const z = (j - 256) * res; data[j * size + i] = 2600 + (z < 0 ? -z * pitch : -z * 0.06) }
    return { ...gen, features: 0, pillows: 0, relief: 1, place: null, resort: { roads, parks: [], on: () => 0 }, dem: { size, res, data, px0: 256, pz0: 256, treeline: 1500 } }
  }
  const line = (z, kind = 0, x = 1500) => ({ name: 'Road', kind, pts: [{ x: -x, z }, { x, z }] })
  it('a resort has its real roads, and a gap only over those with enough vertical above and below', () => {
    const cc = resortHill([line(-900), line(700)]), all = roadsNear(0, 0, cc, 1e5)
    expect(all).toHaveLength(2)
    const [steep, flat] = [all.find((r) => r.pts[0].z < 0), all.find((r) => r.pts[0].z > 0)]
    expect(steep.strips.length).toBeGreaterThan(0)
    expect(flat.strips).toHaveLength(0) // it is there, with nothing to jump
    for (const p of steep.strips) check(cc, p)
    expect(roadsNear(0, 0, resortHill([line(-900)], 0.22), 1e5)[0].strips).toHaveLength(0) // too gentle a hill
    for (const q of flat.pts.slice(10, -10)) expect(Math.abs(roadAt(q.x, q.z, cc).d)).toBeLessThan(0.5)
  })
  it('nobody is sent over a gap on to another road, and a track without a gap stays under the snow', () => {
    const two = resortHill([line(-900), line(-800)])
    for (const r of roadsNear(0, 0, two, 1e5)) for (const p of r.strips) for (let a = 0; a < p.L; a += 5) {
      const q = p.at(a, 0), d = Math.min(...roadsNear(0, 0, two, 1e5).filter((o) => o !== r).flatMap((o) => o.pts.map((w) => Math.hypot(w.x - q.x, w.z - q.z))))
      expect(d).toBeGreaterThan(12)
    }
    expect(roadsNear(0, 0, resortHill([line(700, 2)]), 1e5)).toHaveLength(0)
    expect(roadsNear(0, 0, resortHill([line(-900, 2)]), 1e5)[0].strips.length).toBeGreaterThan(0)
  })
  it('roads that meet are level with each other, and the ground between two of them has no step in it', () => {
    const cc = resortHill([line(-900), { name: '', kind: 1, pts: [{ x: 600, z: -900 }, { x: 900, z: -860 }, { x: 1500, z: -700 }] }])
    for (let x = 560; x < 1300; x += 7) for (let z = -930; z < -720; z += 6) {
      if (stripsNear(x, z, cc, 14).length) continue
      expect(Math.abs(heightAt(x, z + 0.25, cc) - heightAt(x, z - 0.25, cc))).toBeLessThan(1.2) // no steeper than the bank of one road by itself
    }
  })
  it('a road straight down a steep hill stays on the ground', () => {
    const cc = resortHill([{ name: '', kind: 1, pts: [{ x: 300, z: -2000 }, { x: 300, z: -200 }] }])
    for (const q of roadsNear(0, 0, cc, 1e5)[0].pts) expect(Math.abs(q.y - (2600 - q.z * 0.5))).toBeLessThan(6)
  })
  it('the real roads are saved with the resorts, joined up out of the short pieces of the map', () => {
    const P = (...a) => a.map(([x, z]) => ({ x, z }))
    const got = joinRoads([{ n: 'A', k: 0, pts: P([0, 0], [100, 0]) }, { n: 'A', k: 0, pts: P([220, 5], [100, 0]) }, { n: '', k: 2, pts: P([100, 0], [100, 300]) }, { n: '', k: 1, pts: P([500, 0], [520, 0]) }])
    expect(got.map((r) => [r.k, r.pts.length])).toEqual([[0, 3], [2, 2]]) // one road, one track off it, and the 20 m stub is gone
    expect(packLine(P([10, 5], [12, 5], [30, 9]))).toEqual([10, 5, 20, 4])
    const have = PRESETS.map((p) => new URL(`../public/resorts/${slugOf(p)}.json`, import.meta.url)).filter((u) => existsSync(u)).map((u) => JSON.parse(readFileSync(u)))
    const done = have.filter((d) => d.roads)
    expect(done.length).toBe(have.length)
    for (const d of done) for (const r of d.roads) { expect([0, 1, 2]).toContain(r.k); expect(r.p.length).toBeGreaterThanOrEqual(4) }
    expect(done.filter((d) => d.roads.some((r) => r.k < 2)).length).toBeGreaterThan(done.length * 0.8)
  })
  it('clearing one is named and worth more', () => {
    const ev = { clean: true, airTime: 1.5, spin: 0, flip: 0, drop: 9 }
    expect(scoreLanding({ ...ev, road: true }, 0).name).toBe('Road gap')
    expect(scoreLanding({ ...ev, road: true }, 0).points).toBe(scoreLanding(ev, 0).points + 250)
  })
})

describe('the tutorial', () => {
  const c = { ...DEFAULTS, ...SCHOOL_CFG, balance: 0 }
  it('the slope never ends: every stretch is the same, with no step between them', () => {
    for (const k of [1, 7, 400]) for (const [x, a] of [[0, 67], [0, 5], [-31, 130], [31, 170], [4, 175]])
      expect(heightAt(x, -a - k * SCHOOL.every, c) + k * SCHOOL.every * SCHOOL.slope).toBeCloseTo(heightAt(x, -a, c), 4)
    for (const x of [-31, 0, 31]) expect(Math.abs(heightAt(x, -SCHOOL.every + 0.01, c) - heightAt(x, -SCHOOL.every - 0.01, c))).toBeLessThan(0.02)
    expect(schoolPark(3).rails.length).toBe(schoolPark(0).rails.length)
    for (const t of treesInRect(-90, -3000, 90, 0, c)) expect(Math.abs(t.x)).toBeGreaterThan(SCHOOL.hw)
  })
  // a pupil who does as the card says, off the big jump each time round
  const pupil = (id, press, { x = 0, from = 0, seconds = 60, lip = 43, crouch = 11, v = 15 } = {}) => {
    const s = new School(LESSONS.findIndex((l) => l.id === id)), p = createPlayer(c, { x, z: -from })
    Object.assign(p, { human: true, h: 0, vx: 0, vz: -v })
    for (let i = 0; i < seconds * 60; i++) {
      const a = (((-p.z) % SCHOOL.every) + SCHOOL.every) % SCHOOL.every, held = p.grounded && a > lip - crouch && a < lip - 0.7
      const steer = Math.max(-1, Math.min(1, (x - p.x) * 0.15 - p.h * 2))
      const base = held ? { jumpHeld: true } : p.grounded ? { steer } : {}
      const input = { ...base, ...press({ p, a, held, i }) }
      for (const ev of stepPlayer(p, input, c, 1 / 60)) if (s.see({ ev }) === 'lesson') return true
      if (s.see({ p, input, dt: 1 / 60, look: input.look }) === 'lesson') return true
    }
    return s.done
  }
  it('every trick it teaches can be done on it the way it says', () => {
    const wind = (keys) => ({ held }) => (held ? { ...keys, steer: undefined } : {})
    const grab = ({ p }) => (p.grounded ? {} : { jumpHeld: p.airTime > 0.15 && p.airTime < 0.95, jumpPressed: false, grabX: p.airTime > 0.25 && p.airTime < 0.95 ? -1 : 0 })
    const results = {
      carve: pupil('carve', ({ i }) => ({ steer: i % 180 < 90 ? -1 : 1 })),
      fast: pupil('fast', () => ({ tuck: true, steer: 0 })),
      tail: pupil('tail', () => ({ brake: true, steer: 0, jumpHeld: false })),
      brake: pupil('brake', ({ i }) => ({ brake: i % 200 > 5 && i % 200 < 80, steer: i % 400 < 200 ? -1 : 1, jumpHeld: false })),
      butter: pupil('butter', ({ i }) => ({ tuck: i % 120 < 46, right: i % 120 > 11 && i % 120 < 46, steer: undefined, jumpHeld: false }), { from: 220 }),
      back: pupil('back', () => ({ look: true })),
      ollie: pupil('ollie', () => ({})),
      jump: pupil('jump', () => ({})),
      spin: pupil('spin', wind({ right: true }), { crouch: 14 }),
      air: pupil('air', ({ p, held }) => (held ? { right: true, steer: undefined } : p.throw ? { right: p.airTime > 0.2 && p.airTime < 0.45, left: p.airTime > 0.5 } : {})),
      grab: pupil('grab', grab),
      regrab: pupil('regrab', ({ p }) => { const t = p.airTime, on = !p.grounded && ((t > 0.1 && t < 0.35) || (t > 0.45 && t < 0.75)); return p.grounded ? {} : { jumpHeld: on, jumpPressed: on && Math.abs(t - 0.46) < 0.009, grabX: (t > 0.15 && t < 0.35) || t > 0.5 ? 1 : 0 } }),
      front: pupil('front', wind({ tuck: true })),
      backflip: pupil('backflip', wind({ brake: true })),
      cork: pupil('cork', ({ held, a }) => (held ? { right: true, tuck: a > 36, steer: undefined } : {})),
      rodeo: pupil('rodeo', ({ held, a }) => (held ? { tuck: true, right: a > 36, steer: undefined } : {})),
      rail: pupil('rail', () => ({ jumpHeld: false }), { x: -31, v: 9 }),
      boardslide: pupil('boardslide', ({ p }) => ({ jumpHeld: false, ...(p.railIn > 0 && p.railIn < 0.5 ? { steer: undefined, right: true } : {}) }), { x: -31, v: 9 }),
      noseslide: pupil('noseslide', ({ p, i }) => ({ jumpHeld: false, ...(p.railIn > 0 && p.railIn < 0.5 ? { steer: undefined, left: true, tuck: i < 600, brake: i >= 600 } : {}) }), { x: -31, v: 9, seconds: 90 }),
      railpress: pupil('railpress', ({ p }) => ({ jumpHeld: false, tuck: !!p.grind && p.grind.time > 0.1 }), { x: -31, v: 9 }),
    }
    for (const [k, v] of Object.entries(results)) expect(v, k).toBe(true)
  }, 20000)
  it('covers riding on foot and going places too, one lesson after another to the end', () => {
    const s = new School(LESSONS.findIndex((l) => l.id === 'look'))
    expect(s.see({ ev: { type: 'did', what: 'goto' } })).toBeNull()
    expect(s.see({ ev: { type: 'did', what: 'look' } })).toBe('lesson')
    expect(s.see({ ev: { type: 'walk', on: true } })).toBe('step')
    for (let i = 0; i < 60; i++) s.see({ p: { walking: true, walkV: 9 }, input: {}, dt: 1 / 60 })
    expect(s.see({ ev: { type: 'walk', on: false } })).toBe('lesson')
    expect(s.see({ ev: { type: 'did', what: 'goto' } })).toBe('lesson')
    expect([s.lesson, s.see({ ev: { type: 'land' } })]).toEqual([null, null])
  })
  it('leaves the player\'s own settings alone when they are saved half way through', () => {
    let kept = null
    vi.stubGlobal('localStorage', { setItem: (_, v) => (kept = JSON.parse(v)) })
    saveConfig({ ...DEFAULTS, ...SCHOOL_CFG, volume: 0.2, own: { features: 0.8, crewCount: 5, weatherMode: 'fog' } })
    vi.unstubAllGlobals()
    expect(kept).toMatchObject({ features: 0.8, crewCount: 5, weatherMode: 'fog', volume: 0.2 })
    expect([kept.school, kept.own]).toEqual([undefined, undefined])
  })
})

import { SPECIES, FORM_H, regionOf, floraOf, speciesAt, treelineAt } from '../src/trees.js'
import { riversNear, riverAt, levelOf, lowAt, openWater, bankAt, iceAt, shoreAt, stuffAlong, ICE_TOP } from '../src/water.js'
import { plantsInRect, logsInRect, trunkOf } from '../src/terrain.js'
import { carve, ridgeAt, cragAt, corniceAt, wildAt } from '../src/relief.js'
import { hornsNear } from '../src/horns.js'
import { unpackParts } from '../src/forest.js'
import { PRESETS as PLACES } from '../src/places.js'
import fs from 'node:fs'

describe('a real mountain', () => {
  // two valleys running down between three ridges, onto a flat
  const size = 192, res = 30, data = new Float32Array(size * size)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) data[j * size + i] = 1900 + Math.max(0, 1500 - j * 10) + Math.abs(Math.sin((i / size) * Math.PI * 2)) * 420 * Math.max(0.05, 1 - j / 170)
  const at = (lat, lon) => ({ ...DEFAULTS, relief: 1, dem: { data, size, res, big: 1, px0: size / 2, pz0: size / 2, lat, lon, treeline: 3000 } })
  const c = at(43.6, -110.8), H = (size * res) / 2 - 200
  const spots = (n) => Array.from({ length: n }, (_, i) => [(((i * 0.7548) % 1) * 2 - 1) * H, (((i * 0.5698) % 1) * 2 - 1) * H])

  it('water runs down the valleys, never uphill, in a bed below its banks', () => {
    const rivers = riversNear(0, 0, c, 1)
    expect(rivers.length).toBeGreaterThan(1)
    let up = 0, wet = 0, over = 0
    for (const { pts } of rivers) for (let i = 1; i < pts.length; i++) {
      if (pts[i].y > pts[i - 1].y + 1e-6) up++
      const p = pts[i]
      if (i % 9 || p.w < 1 || Math.abs(p.x) > H || Math.abs(p.z) > H) continue
      wet++
      // open water lies below its level; where a sheet of ice has closed over it, the snow on that stands just above
      const r = riverAt(p.x, p.z, c), ice = iceAt(p.x, p.z, r, c), y = heightAt(p.x, p.z, c)
      if (ice < 0.5 ? !openWater(p.x, p.z, c) || y > r.y : openWater(p.x, p.z, c) || y > r.y + ICE_TOP + 1e-6) over++
    }
    expect([up, over]).toEqual([0, 0])
    expect(wet).toBeGreaterThan(20)
    expect(levelOf({ y: 100, w: 5 }, c)).toBeLessThan(100)
  })
  it('a generated mountain has creeks too, clear of the park, and the tutorial has none', () => {
    const g = { ...DEFAULTS }, all = riversNear(0, -1500, g, 900)
    expect(all.length).toBeGreaterThan(2)
    for (const { pts } of all) for (let i = 1; i < pts.length; i++) expect(pts[i].y).toBeLessThan(pts[i - 1].y)
    expect(riversNear(0, 0, { ...g, school: true }, 900)).toHaveLength(0)
  })
  it('banks are cut steep in places and shelve gently in others, with ice sheets, stones and fallen trunks', () => {
    const g = { ...DEFAULTS }, n = { steep: 0, gentle: 0, iced: 0, open: 0, rocks: 0, wet: 0, logs: 0, bare: 0 }, rise = { steep: [], gentle: [] }
    for (const { pts } of riversNear(0, -1500, g, 900)) for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], p = pts[i], l = Math.hypot(p.x - a.x, p.z - a.z), ux = (p.x - a.x) / l, uz = (p.z - a.z) / l
      if (p.w < 1.2 || nearRoad(p.x, p.z, g, 34)) continue // it goes under a road in a pipe
      const at = (d) => [p.x - uz * d, p.z + ux * d], r = riverAt(...at(p.w + 0.5), g), steep = bankAt(r, g), kind = steep > 0.8 ? 'steep' : steep < 0.1 ? 'gentle' : null
      // how far the ground climbs in the first three metres back from the water
      if (kind) { n[kind]++; rise[kind].push(heightAt(...at(p.w + 3.3), g) - heightAt(...at(p.w + 0.3), g) - (heightAt(...at(p.w + 13), g) - heightAt(...at(p.w + 10), g))) }
      const mid = riverAt(p.x, p.z, g)
      if (iceAt(p.x, p.z, mid, g) > 0.95) {
        n.iced++
        expect(openWater(p.x, p.z, g)).toBeNull()
        expect(heightAt(p.x, p.z, g)).toBeCloseTo(mid.y + ICE_TOP, 1)
        expect(surfaceAt(p.x, p.z, 0, 0, g).kind).not.toBe('water')
      } else if (openWater(p.x, p.z, g)) {
        n.open++
        if (shoreAt(...at(p.w + 0.3), g) > 0.5) n.bare++
      }
      const stuff = stuffAlong(a, p, g)
      expect(stuffAlong(a, p, g)).toEqual(stuff)
      n.rocks += stuff.rocks.length
      n.wet += stuff.rocks.filter((k) => k.wet).length
      n.logs += stuff.logs.length
      for (const k of stuff.logs) expect(Math.abs(k.dx * ux + k.dz * uz)).toBeLessThan(0.65) // they lie across it, not along it
    }
    const mean = (v) => v.reduce((x, y) => x + y, 0) / v.length
    expect(n.steep).toBeGreaterThan(40)
    expect(n.gentle).toBeGreaterThan(n.steep) // most of it you can ride down to
    expect(mean(rise.steep)).toBeGreaterThan(mean(rise.gentle) + 0.8)
    expect(n.iced).toBeGreaterThan(20)
    expect(n.open).toBeGreaterThan(n.iced * 2)
    expect(n.bare).toBeGreaterThan(n.open * 0.3)
    expect(n.wet).toBeGreaterThan(n.rocks * 0.25)
    expect(n.rocks).toBeGreaterThan(n.logs * 8)
    expect(n.logs).toBeGreaterThan(10)
  })
  it('a crest comes to an edge, with a cornice over its lee side, teeth of bare rock in places, and a pointed summit', () => {
    // a ridge running north to south that rises to a summit, well above the trees
    const n = 256, res = 20, d = new Float32Array(n * n)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) d[j * n + i] = 2600 - Math.abs((i - 128) * res) * 0.7 - Math.abs((j - 128) * res + 600) * 0.22
    const r = { ...DEFAULTS, relief: 1, dem: { data: d, size: n, res, big: 1, px0: 128, pz0: 128, lat: 46, lon: 8, treeline: 1800 } }, plain = { ...r, features: 0 }
    const on = ridgeAt(3, -1500, r), off = ridgeAt(400, -1500, r)
    expect(off).toBeNull() // an even slope is not a crest
    expect(on.k).toBeGreaterThan(0.008)
    expect(Math.abs(on.d - 3 * Math.sign(on.ex))).toBeLessThan(2.5) // it knows how far off the crest line it is, and on which side
    expect(on.ex * Math.cos(0.9) + on.ez * Math.sin(0.9)).toBeGreaterThan(0) // and which side is the lee
    let lips = 0, crags = 0, bare = 0, sharper = 0, spots = 0
    for (let z = -1900; z < 500; z += 9) {
      if (Math.abs(z + 600) < 90 || wildAt(0, z, r) < 0.9) continue
      spots++
      if (heightAt(0, z, r, 1) - heightAt(0, z, plain, 1) > 3) sharper++ // the tent has been given an edge, seen from afar too
      // straight down from the lip on the lee side, more than a rider is tall
      if (cragAt(0, z, r) < 0.05 && Math.max(...[0, 1, 2, 3].map((x) => heightAt(x, z, r) - heightAt(x + 4, z, r))) > 5.5) lips++
      if (cragAt(0, z, r) > 0.5) { crags++; if (surfaceAt(0, z, 0, 0, r, 0, heightAt(0, z, r)).depth < 0.28) bare++ }
    }
    expect(sharper).toBeGreaterThan(spots * 0.7)
    expect(lips).toBeGreaterThan(15)
    // the whole length of it, rocky or not, has a cornice, on the one side only
    let have = 0, n0 = 0
    for (let z = -1900; z < 500; z += 9) {
      if (Math.abs(z + 600) < 130) continue
      const rd = ridgeAt(0, z, r), q = corniceAt(-rd.d * rd.ex, z, r)
      if (wildAt(0, z, r) < 0.9) continue // where you start, and where a road gap comes down over it
      n0++
      if (q && q.H > 2 && q.ex * rd.ex > 0) have++
    }
    expect(have / n0).toBeGreaterThan(0.95)
    expect(corniceAt(0, -1500, { ...r, dem: { ...r.dem, treeline: 3000 } })?.H).toBeGreaterThan(2) // and down among the trees too
    expect(crags).toBeGreaterThan(15)
    expect(crags).toBeLessThan(spots * 0.6) // most of a crest is snow
    expect(bare).toBe(crags)
    expect(rocksInRect(-12, -1900, 12, 500, r).filter((k) => cragAt(k.x, k.z, r) > 0.25).length).toBeGreaterThan(8) // blocks stand out of it
    const top = ridgeAt(4, -596, r)
    expect(top.peak).toBeGreaterThan(0.3)
    expect(top.r).toBeLessThan(15)
    expect(heightAt(0, -600, r, 1) - heightAt(0, -600, plain, 1)).toBeGreaterThan(heightAt(0, -1500, r, 1) - heightAt(0, -1500, plain, 1) + 1.5) // the summit stands above its ridge
    expect(cragAt(0, -1500, { ...r, dem: { ...r.dem, treeline: 3000 } })).toBe(0) // none of it down in the trees
  })
  it('summits come to a steep, sharp apex, on real mountains and beside the way down a generated one', () => {
    const size = 256, res = 12, data = new Float32Array(size * size)
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) data[j * size + i] = 2400 + 260 * Math.exp(-(((i - 150) * res) ** 2 + ((j - 90) * res) ** 2) / 90000) // one round hill
    const real = { ...DEFAULTS, relief: 1, dem: { data, size, res, big: 1, px0: 128, pz0: 128, lat: 46, lon: 8, treeline: 1800 } }, all = hornsNear(0, 0, real, 1e5)
    expect(all.length).toBe(1)
    expect(Math.hypot(all[0].x - 22 * res, all[0].z + 38 * res)).toBeLessThan(20)
    for (const seed of [1, 7]) expect(hornsNear(0, -400, { ...DEFAULTS, seed }, 500).length).toBeGreaterThanOrEqual(1)
    const gen = { ...DEFAULTS }
    for (const [cc, h] of [[real, all[0]], ...hornsNear(0, -2600, gen, 900).map((q) => [gen, q])]) {
      const top = heightAt(h.x, h.z, cc), ring = (d) => Array.from({ length: 16 }, (_, i) => heightAt(h.x + Math.cos(i * 0.3927) * d, h.z + Math.sin(i * 0.3927) * d, cc))
      expect(Math.max(...ring(30))).toBeLessThan(top) // the highest point for a way round
      expect((top - ring(40).reduce((a, b) => a + b) / 16) / 40).toBeGreaterThan(0.75) // and steep on every side of it
    }
    for (let seed = 1; seed < 12; seed++) for (const h of hornsNear(0, 0, { ...DEFAULTS, seed }, 1500)) expect(Math.hypot(h.x, h.z) - h.R).toBeGreaterThan(75) // never where you start
    expect(hornsNear(0, 0, { ...DEFAULTS, school: true }, 1e4)).toHaveLength(0)
  })
  it('the forest is thickest low on the mountain and opens into meadows at the bottom', () => {
    const n = { high: [0, 0], dense: [0, 0], meadow: [0, 0] }
    for (const [x, z] of spots(260)) {
      const y = heightAt(x, z, c, true), low = lowAt(x, z, y, 0.15, c), k = low.meadow > 0.7 ? 'meadow' : low.dense > 0.8 ? 'dense' : low.up > 0.75 ? 'high' : null
      if (k) { n[k][0]++; n[k][1] += treesInRect(x, z, x + 48, z + 48, c).length }
    }
    const [high, dense, meadow] = ['high', 'dense', 'meadow'].map((k) => n[k][1] / n[k][0])
    expect(dense).toBeGreaterThan(high * 1.3)
    expect(dense).toBeGreaterThan(meadow * 2)
  })
  it('each region has its own trees', () => {
    const kinds = (lat, lon) => {
      const s = new Set(), here = at(lat, lon) // one mountain for each region: its lakes and streams are worked out once
      for (const [x, z] of spots(70)) for (const t of treesInRect(x, z, x + 48, z + 48, here)) s.add(t.sp)
      return s
    }
    const has = (s, ...l) => { for (const k of l) expect([...s]).toContain(k) }
    has(kinds(43.6, -110.8), 'lodgepole', 'subalpineFir', 'engelmann', 'innerDouglas')
    has(kinds(51.1, -115.8), 'westernLarch')
    has(kinds(50.06, -122.95), 'douglas', 'silverFir')
    has(kinds(39.2, -120.3), 'sequoia', 'ponderosa')
    has(kinds(53.56, -113.4), 'poplar', 'tamarack', 'whiteSpruce', 'jackPine')
    has(kinds(44.5, -72.8), 'maple', 'tamarack', 'balsamFir')
    has(kinds(46.5, 9.8), 'norway', 'larch')
    for (const p of PLACES) expect(floraOf({ dem: { lat: p.lat, lon: p.lon } }), p.name).toBeTruthy()
    expect([regionOf({ dem: { lat: 43, lon: 141 } }), regionOf({ dem: { lat: -36.4, lon: 148.4 } })]).toEqual(['japan', 'australia'])
  })
  it('trees come in every size up to their real one, giants stand apart, and the big ones are solid', () => {
    const all = spots(160).flatMap(([x, z]) => treesInRect(x, z, x + 60, z + 60, at(39.2, -120.3)))
    for (const t of all) expect(t.h).toBeLessThanOrEqual(SPECIES[t.sp].h[1] + 1e-6)
    const h = all.map((t) => t.h).sort((a, b) => a - b), q = (f) => h[Math.floor(h.length * f)]
    expect(q(0.9)).toBeGreaterThan(q(0.1) * 3)
    const giants = all.filter((t) => t.sp === 'sequoia')
    expect(Math.max(...giants.map((t) => t.h))).toBeGreaterThan(65)
    expect(Math.max(...giants.map(trunkOf))).toBeGreaterThan(2)
    const g = giants[0]
    expect(treeHit(g.x + trunkOf(g) * 0.8, g.z, 0.3, at(39.2, -120.3))).toBeTruthy()
  })
  it('the tree line is where it is in that part of the world', () => {
    for (const [lat, lon, m] of [[43.6, -110.8, 3000], [39.5, -106, 3500], [50.1, -122.9, 1850], [46.5, 9.8, 2200], [42.8, 140.7, 1500], [61, -149, 700], [-45, 168.8, 1250]]) expect(Math.abs(treelineAt(lat, lon) - m)).toBeLessThan(120)
  })
  it('species mix by height, and never fail to give one', () => {
    for (const p of PLACES) for (let up = -0.2; up < 1.3; up += 0.1) for (const r of [0, 0.5, 0.9999]) for (const bank of [true, false]) expect(SPECIES[speciesAt(floraOf({ dem: p }), up, bank, r)]).toBeTruthy()
  })
  it('logs lie about and saplings stick out of the snow', () => {
    let logs = 0
    for (const [x, z] of spots(120)) { logs += logsInRect(x, z, x + 60, z + 60, c).length; }
    expect(logs).toBeGreaterThan(150)
  })
  it('fallen trees lie all through the forest, thickest where a storm came through, and never where you ride a run or the water', () => {
    const g = { ...DEFAULTS }, all = logsInRect(-900, -3000, 900, -600, g), looks = new Set(all.map((l) => l.look))
    expect([...looks].sort()).toEqual(['fallen', 'log', 'snapped', 'stump'])
    const cells = new Map()
    for (const l of all) { const k = Math.floor(l.x / 60) + ',' + Math.floor(l.z / 60); cells.set(k, (cells.get(k) || 0) + 1) }
    const n = [...cells.values()].sort((a, b) => a - b)
    expect(n[n.length - 1]).toBeGreaterThan(12) // a blown-down patch
    expect(n[Math.floor(n.length / 2)]).toBeGreaterThan(3) // some nearly everywhere
    for (const l of all) { expect(openWater(l.x, l.z, g)).toBeNull(); expect(inPark(l.x, l.z, g)).toBe(false); expect(l.half).toBeLessThanOrEqual(5) }
    for (const roots of [true, false]) {
      const t = makeFallenTree(roots, 1), p = t.attributes.position
      expect(t.groups).toHaveLength(2) // wood, and the snow on it
      expect(p.count / 3).toBeLessThan(2500)
      expect([...p.array].every(Number.isFinite)).toBe(true)
      const top = (k) => { let y = -9; for (let i = t.groups[k].start; i < t.groups[k].start + t.groups[k].count; i++) if (Math.abs(p.getX(i)) < 2) y = Math.max(y, t.attributes.normal.getY(i) > 0.8 ? p.getY(i) : -9); return y }
      expect(top(1)).toBeGreaterThan(0.3) // the snow lies on top, facing up
    }
  })
  it('saplings stick out of the snow', () => {
    let young = 0
    for (const [x, z] of spots(120)) young += plantsInRect(x, z, x + 60, z + 60, c).filter((p) => p.young).length
    expect(young).toBeGreaterThan(60)
  })
  it('the ground is broken up, but not on the runs of the tutorial', () => {
    let rough = 0
    for (const [x, z] of spots(200)) rough += Math.abs(carve(x, z, heightAt(x, z, c, true), c))
    expect(rough / 200).toBeGreaterThan(0.25) // metres, flats and river banks included
    expect(carve(0, -500, 0, { ...DEFAULTS, school: true })).toBe(0)
  })
})

describe('tree models', () => {
  it('every form is built at its real height, and light from afar', () => {
    for (const form of Object.keys(FORM_H)) {
      if (form === 'gnarl' || form === 'juhyo') continue
      const [old, far, young] = ['old', 'far', 'young'].map((s) => makeTree(form, s))
      for (const g of [old, far, young]) {
        g.computeBoundingBox()
        expect(g.attributes.position.array.every(Number.isFinite), form).toBe(true)
      }
      expect(Math.abs(old.boundingBox.max.y / FORM_H[form] - 1), form).toBeLessThan(0.15)
      expect(young.boundingBox.max.y, form).toBeLessThan(6.5)
      expect(far.attributes.position.count).toBeLessThan(old.attributes.position.count / 4)
    }
  })
  it('the packed free models are all there and whole', () => {
    const list = JSON.parse(fs.readFileSync('public/models/forest.json')), bin = fs.readFileSync('public/models/forest.bin')
    const names = Object.keys(list.models || list)
    for (const n of ['pine1', 'pine3', 'dead1', 'gnarl1', 'bare1', 'bush', 'grass1', 'log', 'stump']) expect(names).toContain(n)
    expect(bin.length).toBeLessThan(400e3)
    expect(typeof unpackParts).toBe('function')
  })
})

describe('the halfpipe', () => {
  const c = { ...cfg, treeDensity: 0, crewCount: 0, weatherMode: 'clear' }, k = parksOf(c)[0], o = k.halfpipe
  it('is extra long, and has the same clean section from end to end', () => {
    expect(o.L).toBeGreaterThan(400)
    const section = (a) => [-9, -7, -5, -2, 0, 2, 5, 7, 9].map((w) => parkSurface(k, a, o.v + w) - parkSurface(k, a, o.v))
    const first = section(o.a + 60)
    for (let a = o.a + 60; a < o.a + o.L - 60; a += 7) section(a).forEach((y, i) => expect(y).toBeCloseTo(first[i], 1))
    expect(first[0]).toBeCloseTo(first[8], 1)
    expect(first[0]).toBeGreaterThan(3)
  })
  const drop = (aim, secs) => {
    const q = k.at(o.a + 60, o.v), p = createPlayer(c, q), out = []
    const h = Math.atan2(k.dx, -k.dz) + aim
    Object.assign(p, { human: true, x: q.x, z: q.z, y: heightAt(q.x, q.z, c), h, vx: Math.sin(h) * 14, vz: -Math.cos(h) * 14 })
    for (let i = 0; i < secs * 60; i++) for (const e of stepPlayer(p, {}, c, 1 / 60)) out.push({ ...e, w: k.local(p.x, p.z).v - o.v, v: Math.hypot(p.vx, p.vz) })
    return { p, out }
  }
  it('gives you air over the lip, and sets you back down on the same wall still moving', () => {
    for (const aim of [0.9, -0.9]) {
      const { out } = drop(aim, 5), land = out.find((e) => e.type === 'land')
      expect(land.pipe).toBeGreaterThan(0.3)
      expect(land.w * Math.sign(aim)).toBeGreaterThan(6)
      expect(land.clean).toBe(true)
      expect(land.v).toBeGreaterThan(6)
    }
  })
  it('keeps you in it, wall to wall, without running away with you', () => {
    const { p, out } = drop(0.9, 20)
    expect(out.some((e) => e.type === 'tree' || e.type === 'fall')).toBe(false)
    expect(pipeAt(p.x, p.z, c)).toBeTruthy()
    expect(Math.hypot(p.vx, p.vz)).toBeLessThan(24)
  })
  // from the middle of the floor at the wall: aim is the angle off straight down the pipe
  const hit = (aim, input, secs = 3) => {
    const q = k.at(o.a + 60, o.v), p = createPlayer(c, q), h = Math.atan2(k.dx, -k.dz) + aim, ev = []
    Object.assign(p, { human: true, x: q.x, z: q.z, y: heightAt(q.x, q.z, c), h, vx: Math.sin(h) * 15, vz: -Math.cos(h) * 15 })
    let off = null
    for (let i = 0; i < secs * 60; i++) {
      const w = k.local(p.x, p.z).v - o.v, lean = p.pipeAir
      for (const e of stepPlayer(p, input, c, 1 / 60)) { ev.push(e); if (e.type === 'launch' && !off) off = { w, lean: p.pipeAir?.lean ?? lean?.lean } }
    }
    return { p, ev, off, land: ev.find((e) => e.type === 'land'), w: k.local(p.x, p.z).v - o.v }
  }
  it('W straight at the wall takes you out on to the deck; W at an angle does not', () => {
    for (const aim of [1.3, -1.25]) {
      const r = hit(aim, { tuck: true })
      expect([r.land.out, r.land.clean]).toEqual([true, true])
      expect(r.w * Math.sign(aim)).toBeGreaterThan(o.fw + o.R)
      expect(r.p.grounded).toBe(true)
    }
    const back = hit(0.7, { tuck: true })
    expect(back.land.out).toBe(false)
    expect(Math.abs(back.w)).toBeLessThan(o.fw + o.R)
  })
  it('S into the wall at an angle pumps: higher than just riding it, and back in', () => {
    const plain = hit(0.75, {}), pump = hit(0.75, { brake: true })
    expect(pump.land.pipe).toBeGreaterThan(plain.land.pipe + 0.8)
    expect([pump.land.out, pump.land.clean]).toEqual([false, true])
  })
  it('you leave the wall at its lip, not above it, and still leaning with it', () => {
    const { off } = hit(0.75, {})
    expect(off.w).toBeGreaterThan(o.fw + o.R - 1.2)
    expect(off.w).toBeLessThanOrEqual(o.fw + o.R + 0.05)
    expect(Math.abs(off.lean)).toBeGreaterThan(0.6)
  })
  it('from the deck you ride over the lip and down the wall', () => {
    const q = k.at(o.a + 60, o.v + o.fw + o.R + 3), p = createPlayer(c, q), h = Math.atan2(k.dx, -k.dz) - 0.6, ev = []
    Object.assign(p, { human: true, x: q.x, z: q.z, y: heightAt(q.x, q.z, c), h, vx: Math.sin(h) * 9, vz: -Math.cos(h) * 9 })
    for (let i = 0; i < 120; i++) ev.push(...stepPlayer(p, {}, c, 1 / 60).map((e) => e.type))
    expect(ev).toContain('dropIn')
    expect(ev).not.toContain('fall')
    expect(Math.abs(k.local(p.x, p.z).v - o.v)).toBeLessThan(o.fw + o.R)
  })
  it('the coarse mountain under it is let down, and only there', () => {
    const q = k.at(o.a + 100, o.v + 8), far = k.at(o.a + 100, o.v + 300)
    expect(parkDig(q.x, q.z, c, 1.8)).toBeGreaterThan(0)
    expect(parkDig(far.x, far.z, c, 1.8)).toBe(0)
  })
})

describe('music', () => {
  it('every track has a title, a maker and a free licence, and is either in the game or on archive.org', () => {
    for (const s of STATIONS) for (const t of s.tracks) {
      expect(t.title && t.artist).toBeTruthy()
      expect(t.licence).toMatch(/^CC(0| BY \d\.0)$/)
      if (s.stream) expect(t.url).toMatch(/^https:\/\/archive\.org\/download\//)
      else expect(existsSync(`public/music/${t.file}.mp3`)).toBe(true)
    }
    expect(STATIONS[0].stream).toBeFalsy() // nothing off the internet unless you pick it
    expect(DEFAULTS.music).toBe(STATIONS[0].id)
    expect(STATION_OPTIONS.map(([id]) => id)).toContain('off')
  })
  it('plays every track before any comes round again, and never one twice in a row', () => {
    let last = -1
    for (let i = 0; i < 50; i++) {
      const a = shuffle(6, last)
      expect([...a].sort()).toEqual([0, 1, 2, 3, 4, 5])
      expect(a[0]).not.toBe(last)
      last = a[5]
    }
  })
})

describe('running into things', () => {
  const c = { ...cfg, weatherMode: 'clear', treeDensity: 0.8 }
  // point the rider straight at something, from 3 m up the hill
  const at = (o, r, speed, secs = 6) => {
    const { gx, gz } = gradAt(o.x, o.z, c), g = Math.hypot(gx, gz), ux = gx / g, uz = gz / g, d = r + 3
    const p = createPlayer(c, { x: o.x + ux * d, z: o.z + uz * d })
    Object.assign(p, { human: true, x: o.x + ux * d, z: o.z + uz * d, vx: -ux * speed, vz: -uz * speed, h: Math.atan2(-ux, uz) })
    p.y = heightAt(p.x, p.z, c)
    const out = []
    let slow = 0, most = 0
    for (let i = 0; i < secs * 60; i++) {
      for (const e of stepPlayer(p, {}, c, 1 / 60)) if (e.type === 'tree') out.push({ ...e, t: i / 60 })
      slow = Math.hypot(p.vx, p.vz) < 1 ? slow + 1 / 60 : 0
      most = Math.max(most, slow)
    }
    return { p, out, most, gone: Math.hypot(p.x - o.x, p.z - o.z) }
  }
  const trees = treesInRect(-150, -500, 150, -80, c).slice(0, 60)
  it('a slow bump into a tree is no crash: you slide round it and ride on', () => {
    let gone = 0, crashed = 0
    for (const t of trees) {
      const r = at(t, 0.8, 2)
      if (r.out.some((e) => e.t < 0.8)) crashed++ // (rolled down on to it on a steep face, that can be fast enough)
      if (r.gone > 5) gone++
    }
    expect(crashed).toBeLessThanOrEqual(2)
    expect(gone / trees.length).toBeGreaterThan(0.95)
  })
  it('a fast one still knocks you down, once, and then lets you go', () => {
    let hits = 0, again = 0, stuck = 0
    for (const t of trees) {
      const r = at(t, 0.8, 14)
      if (r.out.length) hits++
      if (r.out[1] && r.out[1].t - r.out[0].t < 1.5) again++
      if (r.most > 2.5) stuck++
    }
    expect(hits / trees.length).toBeGreaterThan(0.8)
    expect(again).toBeLessThanOrEqual(3)
    expect(stuck).toBeLessThanOrEqual(3)
  })
  it('boulders too', () => {
    const rocks = rocksInRect(-200, -600, 200, -80, c).slice(0, 60)
    let gone = 0
    for (const o of rocks) if (at(o, o.s, 2, 8).gone > o.s + 3) gone++
    expect(gone / rocks.length).toBeGreaterThan(0.9)
  })
})

describe('water sits in the mountain', () => {
  it('the drawn edge of a stream never hangs over the ground, nor does the ground come up through it', () => {
    const c = { ...DEFAULTS }
    let n = 0, hang = 0, worst = 0
    for (const { pts } of riversNear(0, -800, c, 500)) {
      const p = ribbon(pts, c).attributes.position, M = 5
      for (let i = M * 6; i < p.count - M * 6; i += M) for (const [e, k] of [[i, i + 1], [i + 4, i + 3]]) {
        // just past the edge of the strip, which is itself past the last of the water
        const x = p.getX(e) * 1.02 - p.getX(k) * 0.02, z = p.getZ(e) * 1.02 - p.getZ(k) * 0.02, gap = p.getY(e) - heightAt(x, z, c)
        n++
        if (gap > 0.1) hang++
        worst = Math.max(worst, gap)
      }
    }
    expect(n).toBeGreaterThan(500)
    expect(hang / n).toBeLessThan(0.02)
    expect(worst).toBeLessThan(0.8)
  })
  it('a trunk rests on the ground: never through it, and always touching either side of its middle', () => {
    const ground = (x) => Math.sin(x * 1.3) * 0.6 + x * 0.4
    for (let x = 0; x < 20; x += 0.7) {
      const lie = restOn(x, 0, 1, 0, 3, ground), gaps = Array.from({ length: 17 }, (_, i) => { const d = ((i - 8) / 8) * 3; return [d, lie.y + lie.tilt * d - ground(x + d)] })
      for (const side of [gaps.slice(0, 9), gaps.slice(8)]) expect(Math.min(...side.map((g) => g[1]))).toBeLessThan(0.02)
      expect(Math.min(...gaps.map((g) => g[1]))).toBeGreaterThan(-0.02)
    }
  })
})

describe('scattered sunlight', () => {
  const noon = skyTable(sunDir(12)[1]), dusk = skyTable(Math.sin(0.02))
  it('is deep blue overhead at noon and paler at the horizon', () => {
    expect(noon.top[2]).toBeGreaterThan(noon.top[0] * 2.5)
    expect(noon.hor[2] / noon.hor[0]).toBeLessThan((noon.top[2] / noon.top[0]) * 0.7)
    expect(lum(noon.hor)).toBeGreaterThan(lum(noon.top))
  })
  it('turns the sun and the glow round it red as it sets', () => {
    expect(dusk.sun[2]).toBeLessThan(dusk.sun[0] * 0.3)
    expect(noon.sun[2]).toBeGreaterThan(0.7)
    expect(dusk.glow[0]).toBeGreaterThan(dusk.glow[2] * 1.5)
  })
  it('never gives a broken number, whatever the hour', () => {
    for (let h = 0; h < 24; h += 1.5) { const t = skyTable(sunDir(h)[1]); for (const a of [t.ray, t.mie, t.hor, t.top, t.sun]) expect(a.every((v) => Number.isFinite(v) && v >= 0)).toBe(true) }
  })
  it('gives way to the palette at night and in a storm', () => {
    const calm = { gray: 0, dark: 0 }
    expect(clearness(sunDir(12)[1], calm)).toBe(1)
    expect(clearness(sunDir(0)[1], calm)).toBe(0)
    expect(clearness(sunDir(12)[1], { gray: 0.92, dark: 0.7 })).toBe(0)
  })
})

describe('waves on a lake', () => {
  const high = (wind, inside) => { let m = 0; for (let t = 0; t < 60; t += 0.13) m = Math.max(m, Math.abs(swellAt(3, 4, t, wind, inside))); return m }
  it('grow with the wind and die away at the shore', () => {
    expect(high(20, 12)).toBeGreaterThan(high(2, 12) * 3)
    expect(high(20, 0)).toBe(0)
  })
  it('stay clear of the bed drawn under them and never fold through themselves', () => {
    expect(high(46, 20)).toBeLessThan(0.3)
    expect(WAVES.reduce((s, [L, a]) => s + (2 * Math.PI * a) / L, 0) * seaOf(46)).toBeLessThan(1)
  })
  it('are written into the shader as plain numbers', () => expect(WAVE_GLSL).not.toMatch(/NaN|undefined/))
})

import { makeCloudNoise } from '../src/cloudnoise.js'
import { gradeFor, LOOKS, LOOK_OPTIONS } from '../src/grade.js'
describe('clouds, colour and blur', () => {
  it('cloud noise is spread evenly, so cover means the share of sky covered', () => {
    const a = makeCloudNoise()
    for (const c of [0, 1]) for (const cut of [0.2, 0.5, 0.8]) {
      let n = 0
      for (let i = c; i < a.length; i += 2) if (a[i] / 255 > cut) n++
      expect(n / (a.length / 2)).toBeCloseTo(1 - cut, 1)
    }
  })
  it('every look in the menu exists, and off changes nothing', () => {
    expect(LOOK_OPTIONS.map((o) => o[0]).sort()).toEqual(Object.keys(LOOKS).sort())
    const g = gradeFor('off', 0.06, { gray: 1, dark: 1 })
    expect([g.sat, g.contrast, g.lift, g.vignette, ...g.shadow, ...g.high]).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  })
  it('warms a low sun and drains a storm', () => {
    const calm = { gray: 0, dark: 0 }, noon = gradeFor('cinema', 0.9, calm), gold = gradeFor('cinema', 0.06, calm), storm = gradeFor('cinema', 0.9, { gray: 0.9, dark: 0.7 })
    expect(gold.high[0] - gold.high[2]).toBeGreaterThan(noon.high[0] - noon.high[2])
    expect(storm.sat).toBeLessThan(noon.sat)
  })
})

import { startTumble, stepTumble } from '../src/tumble.js'
describe('a wipeout', () => {
  const run = (speed, side = 0, T = 1.2 + Math.min(1, speed / 26)) => {
    let s = 1
    const t = startTumble({ speed, side, rnd: () => (s = (s * 16807) % 2147483647) / 2147483647 }), dt = 1 / 60
    let v = speed * 0.5, top = 0, over = 1
    for (let left = T; left > 0; left -= dt) {
      stepTumble(t, dt, v, left)
      v *= Math.exp(-1.3 * dt)
      top = Math.max(top, t.y)
      over = Math.min(over, 1 - 2 * (t.q[0] ** 2 + t.q[2] ** 2))
      expect(Number.isFinite(t.y) && Math.abs(Math.hypot(...t.q) - 1) < 1e-6).toBe(true)
    }
    return { t, top, over }
  }
  it('the board goes over and over, further the faster you were, strikes the snow, and ends flat', () => {
    for (const side of [-1, 0, 1]) for (const v of [8, 16, 28]) {
      const { t, top, over } = run(v, side)
      expect(t.turned).toBeGreaterThan(Math.PI * 1.8)
      expect(over).toBeLessThan(-0.5) // base to the sky at some point
      expect([t.hits > 0, top > 0.2, top < 2]).toEqual([true, true, true])
      expect(Math.abs(t.q[3])).toBeGreaterThan(0.97)
      expect(Math.abs(t.y)).toBeLessThan(0.1)
    }
    expect(run(28).t.turned).toBeGreaterThan(run(8).t.turned)
  })
  it('a fall says how it began, and lasts longer at speed', () => {
    const fallAt = (v) => {
      const cc = { ...DEFAULTS, treeDensity: 0, park: 0, features: 0, pillows: 0 }, p = createPlayer(cc)
      Object.assign(p, { vx: 0, vz: -v, vy: -3, grounded: false, y: heightAt(p.x, p.z, cc) + 0.01, spin: Math.PI / 2, human: true })
      for (let i = 0; i < 200 && !p.fall; i++) stepPlayer(p, {}, cc, 1 / 60)
      return p
    }
    const slow = fallAt(5), fast = fallAt(24)
    expect(fast.fall).toMatchObject({ n: 1, side: 1, over: 1 })
    expect(fast.fall.speed).toBeGreaterThan(20)
    expect(fast.crashT).toBeGreaterThan(slow.crashT + 0.4)
  })
})

describe('how the board sits', () => {
  const at = (kind, o = {}) => seatOf({ kind, speed: 12, ...o })
  it('has a seat for every kind of snow, and one for water', () => {
    for (const k of [...Object.keys(SNOW_FX), 'water']) expect(SEATS[k], k).toBeTruthy()
  })
  it('goes deepest in powder, less in chopped snow, hardly at all on a piste, and lies on top of ice', () => {
    const deep = ['powder', 'crud', 'groomed', 'ice'].map((k) => at(k).deep)
    expect(deep).toEqual([...deep].sort((a, b) => b - a))
    expect(new Set(deep).size).toBe(4)
    expect(at('ice').deep).toBe(0)
  })
  it('lifts its nose as it planes, and sinks as it slows', () => {
    expect(at('powder', { speed: 1 }).tilt).toBe(0)
    expect(at('powder', { speed: 16 }).tilt).toBeGreaterThan(0.06)
    expect(at('powder', { sink: 0.5 }).deep).toBeGreaterThan(at('powder').deep + 0.15)
  })
  it('on edge cuts in where it is soft, and stands up on the steel where it is hard, either way round', () => {
    expect(at('powder', { roll: 0.5 }).over).toBeGreaterThan(at('powder').over)
    expect(at('ice', { roll: 0.5 }).over).toBeLessThan(-0.04)
    expect(at('crud', { roll: 0.4 })).toEqual(at('crud', { roll: -0.4 }))
  })
  it('never lets the snow close over the whole board, however far it sinks, and sinks into no rock', () => {
    for (const k in SEATS) expect(at(k, { sink: 0.6, roll: 0.3 }).cover).toBeLessThan(0.05) // the deck is 0.03 up, its tips 0.09
    expect(at('powder', { sink: 0.5, bare: 0 }).deep).toBe(0)
  })
})

describe('wake on water', () => {
  it('runs out behind in a V, and there is none ahead', () => {
    expect(wakeAt(0.3, -1, 14, 0)).toEqual({ h: 0, foam: 0 })
    for (const back of [4, 8, 14]) {
      let best = 0, at = 0
      for (let w = 0; w < armAt(back) + 2; w += 0.02) { const h = wakeAt(w, back, 14, back / 14).h; if (h > best) { best = h; at = w } }
      expect(Math.abs(at - armAt(back)), `${back} m behind`).toBeLessThan(0.3)
    }
  })
  it('is bigger the faster you go, biggest on the outside of a turn, and dies away', () => {
    const h = (v, age, lean = 0, side = 1) => wakeAt(side * armAt(5), 5, v, age, lean).h
    expect(h(14, 0.3)).toBeGreaterThan(h(7, 0.3) * 1.5)
    expect(h(14, 0.3, 1, -1)).toBeGreaterThan(h(14, 0.3, 1, 1) * 1.5)
    expect(h(14, 0.3)).toBeCloseTo(h(14, 0.3, 0, -1))
    expect(Math.abs(h(14, 9))).toBeLessThan(0.01)
  })
  it('rings run outwards and fade', () => {
    const top = (age) => { let b = 0, at = 0; for (let r = 0; r < 9; r += 0.02) { const h = ringAt(r, age, 1).h; if (h > b) { b = h; at = r } } return { b, at } }
    expect(top(2).at).toBeGreaterThan(top(1).at + 1)
    expect(top(2).b).toBeLessThan(top(1).b * 0.6)
  })
})

describe('boots and bindings', () => {
  const pts = (g, keep) => { const p = g.attributes.position, out = []; for (let i = 0; i < p.count; i++) if (keep(p.getX(i), p.getY(i), p.getZ(i))) out.push([p.getX(i), p.getY(i), p.getZ(i)]); return out }
  const wide = (l) => Math.max(...l.map((q) => q[2])) - Math.min(...l.map((q) => q[2]))
  it('the boot is broader over the toes than at the heel, and flat on top where the laces run', () => {
    const boot = bootGeometry()
    expect(wide(pts(boot, (x, y) => x > 0.08 && x < 0.13 && y < 0.1))).toBeGreaterThan(wide(pts(boot, (x, y) => x < -0.07 && y < 0.03)) + 0.008)
    const top = (z) => Math.max(...pts(boot, (x, y, zz) => x > 0.05 && x < 0.075 && Math.abs(Math.abs(zz) - z) < 0.006).map((q) => q[1]))
    expect(top(0) - top(0.034)).toBeLessThan(0.012)
  })
  it('the boot stands on the board: under 5 mm of binding between sole and topsheet', () => {
    expect(FOOTBED).toBeLessThan(0.005)
    const b = makeBoard().userData.bindings[0]
    const deck = Math.max(...pts(boardGeo('twin'), (x, y, z) => Math.abs(x) < 0.05 && Math.abs(z - b.position.z) < 0.04).map((q) => q[1]))
    expect(Math.abs(b.position.y - deck)).toBeLessThan(0.003)
  })
  it('the topsheet faces up and the base faces down', () => {
    const g = boardGeo('twin'), p = g.attributes.position, n = g.attributes.normal
    let top = 0, base = 0
    for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i)) < 0.3 && Math.abs(p.getX(i)) < 0.06) p.getY(i) > 0 ? (top += n.getY(i)) : (base += n.getY(i))
    expect(top).toBeGreaterThan(5)
    expect(base).toBeLessThan(-5)
  })
})

import { findStill, stillOf, stillAt, frozenOf, freezes, shoreLand, ashore } from '../src/still.js'
describe('into the water', () => {
  const cc = { ...DEFAULTS, features: 1, pillows: 0, treeDensity: 0, bumpiness: 0, cliffs: 0, park: 0, slope: 0.3, seed: 5 }
  const lakes = []
  for (let ix = -60; ix < 60; ix++) for (let iz = -80; iz < 0; iz++) { const f = naturalInCell(ix, iz, cc); if (f && f.type === 'lake' && lakeAtF(f.cx, f.cz, cc).R > 12) lakes.push(f) }
  const fall = (f, o) => {
    const p = Object.assign(createPlayer(cc), { human: true, x: f.cx, z: f.cz, vx: 0, vz: -3, vy: -5, grounded: false, y: heightAt(f.cx, f.cz, cc) + 30 }, o), ev = []
    p.peak = p.y
    for (let i = 0; i < 240 && !p.grounded; i++) ev.push(...stepPlayer(p, {}, cc, 1 / 60))
    return { p, ev }
  }
  it('off a cliff into deep water is a splash however you land; on ice or snow it still hurts', () => {
    const open = lakes.find(lakeOpen), ice = lakes.find((f) => !lakeOpen(f))
    for (const o of [{ flip: 3 }, { spin: 1.6 }, { cork: 3 }, { crashT: 2 }, {}]) {
      const { p, ev } = fall(open, o)
      expect([p.swim, p.crashT, p.flip, ev.some((e) => e.type === 'land')]).toEqual([true, 0, 0, false])
      expect(ev.find((e) => e.type === 'dunk').drop).toBeGreaterThan(25)
    }
    expect(fall(ice, { flip: 3 }).p.crashT).toBeGreaterThan(1)
  })
  it('you swim about as fast as you run, straight out and on up the bank', () => {
    const { p } = fall(lakes.find(lakeOpen), { flip: 3 }), from = p.z
    let top = 0, i = 0
    for (; i < 600 && p.swim; i++) { stepPlayer(p, { tuck: true }, cc, 1 / 60); top = Math.max(top, Math.hypot(p.vx, p.vz)) }
    expect([p.swim, p.walking]).toEqual([false, true])
    expect(top).toBeGreaterThan(10)
    expect(Math.abs(p.z - from) / (i / 60)).toBeGreaterThan(6)
  })
})

describe('spinning on to a rail', () => {
  it('counts the spin and locks you in, along it or across it', () => {
    const c = { ...DEFAULTS, treeDensity: 0, features: 0, pillows: 0, balance: 0 }, k = parksOf(c)[0]
    const got = []
    for (const r of k.rails.filter((q) => !q.coping && !/handrail|hubba|dock|triple/.test(q.label)).slice(0, 14)) {
      const q = k.at(r.pts[0].a - 2.5 - 11 * 0.4 - 2, r.pts[0].v), p = createPlayer(c)
      Object.assign(p, { human: true, x: q.x, z: q.z, y: heightAt(q.x, q.z, c), h: Math.atan2(k.dx, -k.dz), vx: k.dx * 11, vz: k.dz * 11 })
      for (let i = 0; i < 150 && !p.grind; i++) {
        const d = r.pts[0].a - k.local(p.x, p.z).a
        stepPlayer(p, d < 2.5 ? {} : d < 7.4 ? { jumpHeld: true, right: true } : {}, c, 1 / 60)
      }
      got.push(p.grind?.on ?? -1)
    }
    expect(got.filter((on) => on >= 180).length).toBeGreaterThan(got.length * 0.7)
    expect(scoreGrind({ name: 'Boardslide', on: 270, time: 1 }, 0).name).toBe('270 on, Boardslide')
    expect(scoreGrind({ name: 'Boardslide', on: 270, time: 1 }, 0).points).toBeGreaterThan(scoreGrind({ name: 'Boardslide', time: 1 }, 0).points)
  })
})

describe('the flight recorder', () => {
  const at = (o) => ({ x: 0, y: 10, z: 0, vx: 0, vy: 0, vz: -10, h: 0, grounded: true, ...o })
  const run = (list, dt = 1 / 60) => { const log = new FlightLog(); for (let i = 0; i < 60; i++) log.tick(dt, { p: at({ z: -i / 6 }), ms: 16, floor: 10, eye: 1.3 }); const found = list.flatMap((q) => log.tick(dt, { ms: 16, floor: 10, eye: 1.3, input: {}, ...q })); return { log, found } }
  it('has nothing to say about ordinary riding, and speaks up when something is wrong', () => {
    expect(run([{ p: at({ z: -10 }) }]).found).toHaveLength(0)
    for (const [q, word] of [[{ p: at({ z: -10, y: 7 }) }, 'under'], [{ p: at({ z: -10, y: 12 }) }, 'above'], [{ p: at({ z: -90 }) }, 'jumped'], [{ p: at({ z: -10 }), ms: 400 }, 'hung'], [{ p: at({ z: -10 }), eye: -1 }, 'view'], [{ p: at({ x: NaN }) }, 'number']]) expect(run([q]).found.map((e) => e.text).join(), word).toContain(word)
  })
  it('a teleport is not a bug, the same oddity is not repeated, and a mark comes with the seconds before it', () => {
    const { log } = run([])
    log.moved()
    expect(log.tick(1 / 60, { p: at({ x: 900 }), floor: 10, eye: -1, ms: 900 })).toHaveLength(0)
    expect(run(Array(30).fill({ p: at({ z: -10, y: 7 }) })).found.filter((e) => /under/.test(e.text))).toHaveLength(1)
    const m = log.note('mark', 'here')
    expect(log.report({ around: m.n }).split('\n').length).toBeGreaterThan(8)
    for (let i = 0; i < 3000; i++) log.tick(0.1, { p: at({ x: 900 }), floor: 10 })
    expect(log.samples.length).toBeLessThanOrEqual(1801) // it does not grow for ever
  })
})

describe('nothing stands in a park', () => {
  it('no tree, rock, log or bush in any park of the generated mountain, and no log to slide', () => {
    for (const seed of [DEFAULTS.seed, 3, 11]) {
      const c = { ...DEFAULTS, seed, treeDensity: 0.8, features: 1, pillows: 1 }
      for (const q of parksOf(c)) {
        const at = [q.at(-5, -q.hw), q.at(-5, q.hw), q.at(q.L + 5, -q.hw), q.at(q.L + 5, q.hw)], xs = at.map((e) => e.x), zs = at.map((e) => e.z)
        const box = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), c]
        const inside = (o) => { const l = q.local(o.x, o.z); return l.a > 0 && l.a < q.L && Math.abs(l.v) < q.hw }
        for (const f of [treesInRect, rocksInRect, logsInRect, plantsInRect]) expect(f(...box).filter(inside), f.name).toHaveLength(0)
        expect(q.rails.filter((r) => /log/.test(`${r.look} ${r.label}`))).toHaveLength(0)
      }
    }
  })
  it('a resort takes its houses, poles and parties down where a park goes', () => {
    const { c, laid } = village()
    expect(laid.chalets).toHaveLength(2)
    const gone = laid.chalets[0]
    laid.clear((x, z) => Math.hypot(x - gone.x, z - gone.z) < 40)
    expect(laid.chalets).toHaveLength(1)
    expect(laid.solid(gone.x, gone.z, 0.45)).toBeNull()
    expect(roofAt(gone.x, gone.z, 1e9, c)).toBeNull()
  })
})

// two mapped houses on an even slope falling to the south
function village() {
  const size = 256, res = 15, data = new Float32Array(size * size), at = lonLatToTile(9, 47, 13)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) data[j * size + i] = 2000 - (j - 128) * res * 0.25 + ((i * 7 + j * 13) % 29) * 0.012
  const dem = { data, size, res, px0: 128, pz0: 128, z: 13, gx: at.x * 256, gy: at.y * 256, lat: 47, lon: 9, treeline: 2300 }, place = { name: 'X', lat: 47, lon: 9, parks: [] }
  const laid = layResort({ runs: [], lifts: [], parks: [], builds: [0, 0, 14, 10, 0, 1, 200, 60, 12, 9, 0, 1] }, place, dem)
  return { laid, c: { ...DEFAULTS, dem, place, resort: laid, relief: 1.35, treeDensity: 0, features: 0, pillows: 0, park: 0, crewCount: 0 } }
}

describe('roofs', () => {
  const { laid, c } = village(), house = laid.chalets[0], top = roofAt(house.x, house.z, 1e9, c)
  it('hold you up when you come down on one, and slope the way they look', () => {
    expect(top.y).toBeGreaterThan(heightAt(house.x, house.z, c) + 3)
    const p = Object.assign(createPlayer(c), { x: house.x, z: house.z, y: top.y + 2, vx: 0, vz: 0, vy: 0, grounded: false, human: true })
    for (let i = 0; i < 60 && !p.grounded; i++) stepPlayer(p, {}, c, 1 / 60)
    expect(p.grounded).toBe(true)
    expect(Math.abs(p.y - floorAt(p.x, p.z, p.y, c))).toBeLessThan(0.3)
    expect(p.y).toBeGreaterThan(heightAt(p.x, p.z, c) + 2)
    const r = roofAt(house.x + top.roof.cos * 2, house.z - top.roof.sin * 2, 1e9, c), e = 0.01
    const by = (dx, dz) => (roofAt(house.x + top.roof.cos * 2 + dx, house.z - top.roof.sin * 2 + dz, 1e9, c).y - r.y) / e
    expect(r.gx).toBeCloseTo(by(e, 0), 1)
    expect(r.gz).toBeCloseTo(by(0, e), 1)
  })
  it('never catch anyone from below', () => {
    const g = heightAt(house.x, house.z, c)
    expect(roofAt(house.x, house.z, g + 1, c)).toBeNull()
    expect(floorAt(house.x, house.z, g + 1, c)).toBe(g)
    expect(overHouse(house, g + 1, c)).toBe(false)
    expect(overHouse(house, top.y, c)).toBe(true)
  })
  it('are reached by a drift of snow that you can ride up', () => {
    expect(laid.drifts.length).toBeGreaterThan(0)
    const d = laid.drifts[0], far = 26, x = d.x + d.nx * far, z = d.z + d.nz * far, p = createPlayer(c)
    Object.assign(p, { human: true, x, z, y: heightAt(x, z, c), h: Math.atan2(-d.nx, d.nz), vx: -d.nx * 16, vz: -d.nz * 16 })
    let up = false
    for (let i = 0; i < 180 && !up; i++) { stepPlayer(p, {}, c, 1 / 60); up = p.grounded && !!roofAt(p.x, p.z, p.y, c) }
    expect(up).toBe(true)
  })
})

describe('the cut in the snow', () => {
  it('is deep in powder, shallow on a piste, hardly there on ice, and deeper on edge', () => {
    const deep = ['powder', 'groomed', 'ice'].map((s) => cutDepth(SNOW_FX[s]))
    expect(deep).toEqual([...deep].sort((a, b) => b - a))
    expect(deep[0]).toBeGreaterThan(0.12)
    expect(deep[2]).toBeLessThan(0.02)
    expect(cutDepth(SNOW_FX.crud, 1)).toBeGreaterThan(cutDepth(SNOW_FX.crud, 0))
    for (const s of Object.values(SNOW_FX)) expect(cutDepth(s, 1)).toBeLessThan(0.36) // the shader looks no deeper
  })
  it('heaps more snow on the outside of a turn, and lies flat on a roof', () => {
    const t = new Tracks(new Group(), { segments: 10 })
    for (let i = 0; i < 4; i++) t.add(0, -i, 1, 0, 0.2, cfg, SNOW_FX.powder, 0.5, { side: 0.9 })
    expect(t.style[2]).toBeGreaterThan(t.style[1] * 3)
    expect(t.flat[2]).toBeLessThan(1)
    t.clear()
    for (let i = 0; i < 4; i++) t.add(0, -i, 1, 0, 0.2, cfg, SNOW_FX.powder, 0, { top: () => 7, roof: true })
    expect([t.pos[1].toFixed(2), t.flat[2]]).toEqual(['7.10', 1]) // drawn on the roof, not cut into the hill under it
  })
})

describe('the sea and the lakes', () => {
  // a hillside with the sea at its foot, a big low lake, a tarn by the tree line, and a valley floor that is only nearly level
  const n = 256, res = 15, data = new Float32Array(n * n), R = (i, j, a, b) => Math.hypot(i - a, j - b)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let y = (190 - j) * 9 + 14 * Math.sin(i * 0.21) + 9 * Math.cos(j * 0.33 + i * 0.1)
    if (j > 186) y = i < 40 ? 0 : -((i * j) % 7) // some maps hold the sea floor
    if (R(i, j, 80, 120) < 26) y = 610
    if (R(i, j, 190, 40) < 9) y = 1420
    if (R(i, j, 200, 130) < 24) y = 500 + (i - 176) * 0.02 + ((i * 31 + j * 17) % 11) * 0.05
    data[j * n + i] = y
  }
  const dem = { data, size: n, res, big: 1, px0: 128, pz0: 60, lat: 49, lon: -123, treeline: 1700 }
  const c = { ...DEFAULTS, dem, relief: 1.3, treeDensity: 1, features: 1, pillows: 1, park: 0, water: 0 } // whatever the settings are
  const at = (i, j) => [(i - dem.px0) * res, (j - dem.pz0) * res]
  const each = (f) => { for (let j = 3; j < n - 3; j += 2) for (let i = 3; i < n - 3; i += 2) { const [x, z] = at(i + 0.3, j + 0.7), s = stillAt(x, z, c); if (s && s.in > 0) f(x, z, s) } }
  it('are found in the elevation map, and a valley floor is not one', () => {
    const s = stillOf(dem).lakes.slice(1)
    expect(s.map((l) => Math.round(l.level)).sort((a, b) => a - b)).toEqual([0, 610, 1420])
    expect(s.filter((l) => l.sea).length).toBe(1)
    expect(stillAt(...at(200, 130), c)?.in > 0).toBe(false)
  })
  it('in a map of whole metres a lake is told from the level steps of a valley floor by its shore', () => {
    const h = new Float32Array(n * n)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) h[j * n + i] = i < 120 ? 900 + Math.floor(i / 20) : R(i, j, 190, 100) < 20 ? 1200 : 1203 + Math.round(R(i, j, 190, 100))
    expect(findStill(h, n).lakes.slice(1).map((l) => l.level)).toEqual([1200])
  })
  it('holes and dips that a rippled map leaves in a lake are filled in, but not the way out of it', () => {
    const h = new Float32Array(n * n), L = (i, j) => R(i, j, 128, 128)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const d = L(i, j)
      h[j * n + i] = d < 40 ? 700 : d < 46 ? 697.5 + ((i * 7 + j * 5) % 9) * 0.15 : 700 + (d - 46) * 6 + (i % 5) * 0.3 // the map dips before the shore climbs
      if (Math.abs(R(i, j, 120, 120) - 3) < 1.5) h[j * n + i] = 701.4 // and has a ring on the water
      if (Math.abs(i - 128) < 3 && j > 170) h[j * n + i] = 697.5 - (j - 170) * 0.5 // a river leaves it to the south
    }
    const { id, lakes } = findStill(h, n), is = (i, j) => id[j * n + i] > 0
    expect(lakes.filter((l) => l?.area)).toHaveLength(1)
    expect([is(120, 120), is(123, 120), is(128, 85), is(84, 128)]).toEqual([true, true, true, true])
    expect([is(128, 230), is(60, 128)]).toEqual([false, false])
  })
  it('the sea is always open water; a small high lake is under snow, a big low one is not', () => {
    each((x, z, s) => { if (s.sea) { expect(s.frozen).toBe(false); expect(surfaceAt(x, z, 0, 0, { ...c, conditions: 'powder' }, 1, 0).pond).toBe(true) } })
    expect(stillAt(...at(190, 40), c).frozen).toBe(true)
    expect(surfaceAt(...at(190, 40), 0, 0, c, 1, 0)).toMatchObject({ onLake: true })
    expect(freezes(1898, 490, 2970)).toBe(false) // Tahoe
    expect(freezes(1766, 0.8, 2165)).toBe(true) // Lake Louise
  })
  it('a run that crosses a lake crosses it on the ice, but never freezes the sea', () => {
    const run = (j) => ({ ...c, resort: { runs: [{ pts: Array.from({ length: 30 }, (_, k) => { const [x, z] = at(70 + k, j); return { x, z } }) }], on: () => 0, at: () => null, touches: () => false } })
    const k = stillAt(...at(80, 120), c).k, sea = stillAt(...at(80, 230), c).k
    expect([frozenOf(k, c), frozenOf(k, run(120)), frozenOf(sea, run(230))]).toEqual([false, true, false])
  })
  it('nothing at all grows, lies or stands on them', () => {
    const [x0, z0] = at(2, 2), [x1, z1] = at(n - 2, n - 2), on = (q) => stillAt(q.x, q.z, c)?.in > 0
    const trees = treesInRect(x0, z0, x1, z1, c)
    expect(trees.length).toBeGreaterThan(2000)
    expect(trees.filter(on)).toHaveLength(0)
    expect(rocksInRect(x0, z0, x1, z1, c).filter(on)).toHaveLength(0)
    expect(logsInRect(x0, z0, x1, z1, c).filter(on)).toHaveLength(0)
    const [a, b] = at(50, 90), [d, e] = at(110, 150)
    expect(plantsInRect(a, b, d, e, c).filter(on)).toHaveLength(0)
  })
  it('they lie dead level, and the shore comes down to them on every side with no step', () => {
    each((x, z, s) => { expect(heightAt(x, z, c)).toBe(s.y); expect(heightAt(x, z, c, 2)).toBe(s.y) })
    const s = stillAt(...at(80, 120), c), y = s.y
    for (let a = 0; a < 6.28; a += 0.2) {
      const [X, Z] = at(80, 120)
      let was = y
      for (let r = 300; r < 460; r += 0.5) { const x = X + Math.cos(a) * r, z = Z + Math.sin(a) * r, t = stillAt(x, z, c), h = heightAt(x, z, c); if (t && t.in < 0 && t.in > -3) { expect(h).toBeGreaterThanOrEqual(y - 1e-6); expect(Math.abs(h - was)).toBeLessThan(2.5) } was = h }
    }
    expect(shoreLand(50, { in: -400, y: 10 })).toBeCloseTo(50, 5)
  })
  it('you are never set down in open water', () => {
    const [x, z] = at(80, 122), p = clearSpot(x, z, c), s = stillAt(p.x, p.z, c)
    expect(s.in).toBeLessThan(0)
    expect(ashore(...at(190, 40), c)).toEqual({ x: at(190, 40)[0], z: at(190, 40)[1] }) // a frozen one holds you
  })
})

describe('rocks: you crash into them, and you ride over them', () => {
  const c = { ...cfg, weatherMode: 'clear', treeDensity: 0.3, balance: 0 }
  const rocks = rocksInRect(-500, -1500, 500, -80, c).slice(0, 250)
  const ride = (r, speed) => { // straight at it from up the hill
    const { gx, gz } = gradAt(r.x, r.z, c), g = Math.hypot(gx, gz) || 1, ux = gx / g, uz = gz / g, d = r.s * 1.4 + 3
    const p = createPlayer(c, { x: r.x + ux * d, z: r.z + uz * d })
    Object.assign(p, { human: true, x: r.x + ux * d, z: r.z + uz * d, vx: -ux * speed, vz: -uz * speed, h: Math.atan2(-ux, uz) })
    p.y = heightAt(p.x, p.z, c)
    const seen = new Set()
    for (let i = 0; i < 90; i++) {
      for (const e of stepPlayer(p, {}, c, 1 / 60)) seen.add(e.type === 'tree' ? e.what : e.type)
      if (p.onRock) seen.add('top')
    }
    return seen
  }
  it('straight into one is a crash; a low one goes by under you', () => {
    let crash = 0, over = 0
    for (const r of rocks) { const s = ride(r, 14); if (s.has('ROCK!')) crash++; else if (s.has('overRock') || s.has('top')) over++ }
    expect(crash).toBeGreaterThan(rocks.length * 0.3)
    expect(over).toBeGreaterThan(rocks.length * 0.15)
  })
  it('come down on top of one and you stand on it, as high as it is drawn', () => {
    let on = 0, tried = 0
    for (const r of rocks) {
      const top = bouldersAt(r.x, r.z, c)
      if (top < heightAt(r.x, r.z, c) + 0.5) continue
      tried++
      const p = createPlayer(c, { x: r.x, z: r.z })
      Object.assign(p, { human: true, x: r.x, z: r.z, y: top + 1.5, vx: 0, vz: -1, vy: 0, grounded: false })
      for (let i = 0; i < 60 && !p.onRock; i++) for (const e of stepPlayer(p, {}, c, 1 / 60)) expect(e.type).not.toBe('tree')
      if (p.onRock) { on++; expect(Math.abs(p.y - bouldersAt(p.x, p.z, c))).toBeLessThan(0.3) }
    }
    expect(tried).toBeGreaterThan(20)
    expect(on / tried).toBeGreaterThan(0.85)
  })
})

describe('the track lies along the board', () => {
  it('braking sideways its front is the board, and it is no wider for it', () => {
    const square = trackShape(0, -10, 1.2, 0, 0), s = trackShape(0, -10, 1.2, 0, 1.2)
    expect(Math.abs(s.rx * Math.sin(1.2) - s.rz * Math.cos(1.2))).toBeGreaterThan(0.999)
    expect(Math.abs(s.rx) * s.hw).toBeCloseTo(square.hw, 5) // across the way you go
  })
  it('riding straight it is square to the way you go', () => {
    expect(trackShape(0, -10, 0.05, 0, 0.05)).toMatchObject({ rx: 10 / 10, rz: 0 })
  })
})

describe('two camera modes', () => {
  // a jump with a spin and then the landing, as the view sees it
  const jump = (still, turns) => {
    let head = null, neck = 0
    const seen = [], step = (o) => { head = turnHead(head, { still, off: 0, h: 0, spin: 0, air: false, neck, ...o }, 1 / 60); seen.push(neck = head.neck) }
    step({})
    for (let i = 0; i <= 60; i++) step({ air: true, spin: (i / 60) * turns * Math.PI * 2, off: (i / 60) * turns * Math.PI * 2 })
    const top = neck
    for (let i = 0; i < 60; i++) step({ h: 0.1, off: turns % 1 ? Math.PI : 0 })
    return { seen, top, end: neck }
  }
  it('turning: the view goes all the way round with a spin, and is back on your line after it', () => {
    for (const t of [0.5, 1, -1, 1.5]) {
      const r = jump(false, t)
      expect(r.top).toBeCloseTo(t * Math.PI * 2, 1)
      expect(Math.abs(r.end)).toBeLessThan(0.6)
    }
  })
  it('still: the view never turns for a spin', () => {
    for (const t of [0.5, 1, -1, 2]) for (const n of jump(true, t).seen) expect(Math.abs(n)).toBeLessThan(0.11) // 0.1 is the heading lining up on landing
  })
  it('still: a butter does not turn it either', () => {
    expect(turnHead(null, { still: true, air: false, spin: 0, off: 2, h: 0, neck: 0 }, 1 / 60).neck).toBe(0)
  })
  it('is a setting with exactly the two', () => {
    expect(SCHEMA.find((s) => s.key === 'camera').options.map((o) => o[0])).toEqual(['turn', 'still'])
    expect(DEFAULTS.camera).toBe('turn')
  })
})
