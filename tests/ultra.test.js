import { describe, expect, it } from 'vitest'
import { QUALITY } from '../src/quality.js'
import { lodIndex, parseUltraManifest, visibleCells } from '../src/ultra.js'

describe('high-end graphics data', () => {
  it('keeps existing levels unchanged and makes each added level a superset', () => {
    expect(QUALITY.high).toEqual({ radius: 7, range: 235, near: 3, view: 1.7, mid: [900, 3200], trees: 1400, shadow: 4096, shadowSpan: 95, lite: false })
    expect(QUALITY.low).toEqual({ radius: 4, range: 140, near: 3, view: 1, mid: [480, 1900], trees: 560, shadow: 4096, shadowSpan: 95, lite: false })
    expect(QUALITY.mobile).toEqual({ radius: 4, range: 100, near: 1, view: 0.75, mid: [0, 0], trees: 0, shadow: 1024, shadowSpan: 45, lite: true })
    for (const key of ['radius', 'range', 'near', 'view', 'trees', 'shadow', 'shadowSpan']) {
      expect(QUALITY.ultra[key]).toBeGreaterThan(QUALITY.high[key])
      expect(QUALITY.extreme[key]).toBeGreaterThan(QUALITY.ultra[key])
    }
    expect(QUALITY.extreme.treeBudget).toBeGreaterThanOrEqual(20000)
    expect(QUALITY.extreme.cheapTreeBudget).toBeGreaterThanOrEqual(200000)
    expect(QUALITY.extreme.treeRange).toBeGreaterThan(QUALITY.ultra.treeRange)
  })
})

describe('ultra manifest and cell helpers', () => {
  it('accepts valid entries and drops missing or broken entries', () => {
    expect(parseUltraManifest(null)).toEqual({ trees: [], rocks: [] })
    expect(parseUltraManifest({ trees: [{ file: '../bad.glb', species: ['spruce'], height: 20 }, { file: 'spruce_a.glb', species: ['spruce', 3], height: 24, lod: ['spruce_b.glb', '../x.glb'] }, {}], rocks: [{ file: 'cliff.glb', size: 12, kind: 'face' }, { file: 'x.glb', size: 3, kind: 'unknown' }] })).toEqual({
      trees: [{ file: 'spruce_a.glb', species: ['spruce'], height: 24, lod: ['spruce_b.glb'] }],
      rocks: [{ file: 'cliff.glb', size: 12, kind: 'face' }],
    })
  })
  it('selects distance LODs and rejects cells outside the frustum', () => {
    expect([lodIndex(4, [10, 30]), lodIndex(20, [10, 30]), lodIndex(40, [10, 30])]).toEqual([0, 1, 2])
    const cells = [{ id: 1, bounds: [0, 0, 1, 1] }, { id: 2, bounds: [2, 2, 3, 3] }]
    expect(visibleCells(cells, (bounds) => bounds[0] === 0).map((cell) => cell.id)).toEqual([1])
  })
})
