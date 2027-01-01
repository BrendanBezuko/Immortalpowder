import { describe, it, expect, afterEach, vi } from 'vitest'
import fs from 'node:fs'
import { textTooltip, placeTooltip } from '../src/tooltip.js'

afterEach(() => vi.unstubAllGlobals())

function stubDocument() {
  const make = (tag) => ({
    tag, textContent: '', children: [],
    appendChild(c) { this.children.push(c); return c },
    set innerHTML(_) { throw new Error('Tooltip content must not be parsed as HTML') },
  })
  vi.stubGlobal('document', { createElement: make, createTextNode: (text) => ({ tag: '#text', textContent: text }) })
}

describe('map tooltips', () => {
  it('keeps map names as literal text', () => {
    stubDocument()
    const name = 'North <Loop> & "South" \'Run\''
    const tip = textTooltip(name)
    expect(tip.tag).toBe('span')
    expect(tip.textContent).toBe(name)
    expect(tip.children).toEqual([])
    expect(textTooltip(null).textContent).toBe('')
  })
  it('keeps the formatting of place tooltips while treating names as text', () => {
    stubDocument()
    const tip = placeTooltip({ name: 'A & B', parks: [{ name: '<One>' }, { name: 'Two' }] })
    expect(tip.children.map((c) => [c.tag, c.textContent])).toEqual([
      ['b', 'A & B'], ['br', ''], ['#text', 'Terrain parks: <One>, Two'],
    ])
    expect(placeTooltip({ name: 'Solo' }).children.map((c) => c.tag)).toEqual(['b'])
  })
  it('uses text tooltips for every dynamic tooltip on both maps', () => {
    for (const f of ['map.js', 'mini.js']) {
      const s = fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')
      const calls = [...s.matchAll(/\.bindTooltip\((.{0,30})/g)].map((m) => m[1])
      expect(calls.length).toBeGreaterThan(0)
      for (const c of calls) expect(c).toMatch(/^(textTooltip\(|placeTooltip\(|'Road gap')/)
    }
  })
})
