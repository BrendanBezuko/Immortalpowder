import { describe, it, expect } from 'vitest'
import { plan, ENOUGH } from '../scripts/photos/plan.mjs'

describe('photos into models', () => {
  const round = Array.from({ length: ENOUGH }, (_, i) => `IMG_${i}.HEIC`)
  it('scans a rock photographed all round, and lays a single photo on a boulder and a cliff', () => {
    const { jobs } = plan({ rocks: [{ name: 'Big Rock', photos: round }, { name: 'granite.JPG' }], bark: [{ name: 'fir bark.png' }] })
    expect(jobs.map((j) => [j.kind, j.out])).toEqual([['scan', 'big-rock'], ['boulder', 'granite-boulder'], ['face', 'granite-face'], ['bark', 'fir-bark-spruce']])
  })
  it('says what is missing and never writes two over each other', () => {
    const { jobs, notes } = plan({ rocks: [{ name: 'few', photos: round.slice(1) }, { name: 'a b.jpg' }, { name: 'a-b.jpg' }, { name: 'notes.txt' }], trees: [{ name: 't.jpg' }] })
    expect(new Set(jobs.map((j) => j.out)).size).toBe(4)
    expect(notes).toHaveLength(3)
  })
  it('can make just one', () => expect(plan({ rocks: [{ name: 'granite.jpg' }, { name: 'slate.jpg' }] }, 'Slate').jobs).toHaveLength(2))
})
