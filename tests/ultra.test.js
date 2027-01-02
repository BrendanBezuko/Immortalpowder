import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { SPECIES } from '../src/trees.js'
import { QUALITY } from '../src/quality.js'
import { BLEND, gradeAt, readManifest, ringOrder } from '../src/ultra.js'

describe('high-end graphics data', () => {
  it('keeps existing levels unchanged and makes each added level a superset', () => {
    expect(QUALITY.high).toEqual({ radius: 7, range: 235, near: 3, view: 1.7, mid: [900, 3200], trees: 1400, shadow: 4096, shadowSpan: 95, lite: false })
    expect(QUALITY.low).toEqual({ radius: 4, range: 140, near: 3, view: 1, mid: [480, 1900], trees: 560, shadow: 4096, shadowSpan: 95, lite: false })
    expect(QUALITY.mobile).toEqual({ radius: 4, range: 100, near: 1, view: 0.75, mid: [0, 0], trees: 0, shadow: 1024, shadowSpan: 45, lite: true })
    for (const key of ['radius', 'range', 'near', 'view', 'trees', 'shadow', 'shadowSpan']) {
      expect(QUALITY.ultra[key]).toBeGreaterThan(QUALITY.high[key])
      expect(QUALITY.extreme[key]).toBeGreaterThan(QUALITY.ultra[key])
    }
    expect(QUALITY.extreme.forest.range).toBeGreaterThan(QUALITY.ultra.forest.range)
  })
})

describe('the big forest', () => {
  it('takes the good entries of the list of models and leaves out broken ones', () => {
    expect(readManifest(null)).toEqual([])
    expect(readManifest({ trees: 'x' })).toEqual([])
    const good = { file: 'spruce.glb', forms: ['spruce'], height: 26 }
    expect(readManifest({ trees: [good, {}, null, { ...good, file: '../x.glb' }, { ...good, height: 0 }, { ...good, forms: [] }, { ...good, forms: [3] }] })).toEqual([good])
  })
  it('lists only models that are there, for forms the game has', () => {
    const list = JSON.parse(fs.readFileSync('public/models/ultra/manifest.json')), forms = new Set(Object.values(SPECIES).map((q) => q.form))
    expect(readManifest(list)).toHaveLength(list.trees.length)
    for (const e of list.trees) { expect(fs.existsSync('public/models/ultra/' + e.file)).toBe(true); for (const f of e.forms) expect(forms.has(f)).toBe(true) }
  })
  it('draws a tree coarser the further it is, and fades from one grade into the next without a jump', () => {
    const cuts = [70, 220, 600]
    expect([5, 100, 400, 900].map((d) => gradeAt(d, cuts)[0])).toEqual([0, 1, 2, 3])
    expect(gradeAt(70 * (1 - BLEND) - 0.01, cuts)[1]).toBe(0)
    expect(gradeAt(69.99, cuts)[1]).toBeGreaterThan(0.99)
    expect(gradeAt(599, cuts)[1]).toBe(0) // the last one has nothing to fade into
  })
  it('works outwards from where you are', () => {
    const r = ringOrder(5)
    expect(r[0]).toEqual([0, 0, 0])
    for (let i = 1; i < r.length; i++) expect(r[i][2]).toBeGreaterThanOrEqual(r[i - 1][2])
    expect(new Set(r.map((q) => q[0] + ',' + q[1])).size).toBe(r.length)
  })
})
