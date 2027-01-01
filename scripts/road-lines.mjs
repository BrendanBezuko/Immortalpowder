// The map has a road in many short pieces, split wherever anything about it changes. Pieces of one kind and name that meet end to
// end become one line, each way, and short leftovers go. pts: { x, z } metres.
const key = (q) => Math.round(q.x) + ',' + Math.round(q.z)
const long = (pts) => pts.reduce((s, q, i) => (i ? s + Math.hypot(q.x - pts[i - 1].x, q.z - pts[i - 1].z) : 0), 0)
export function joinRoads(lines, least = 120) {
  const left = new Set(lines.map((l) => ({ ...l, pts: [...l.pts] }))), ends = new Map()
  const note = (l, q) => { const k = key(q); if (!ends.has(k)) ends.set(k, new Set()); ends.get(k).add(l) }
  for (const l of left) { note(l, l.pts[0]); note(l, l.pts.at(-1)) }
  const out = []
  for (const l of left) {
    left.delete(l)
    for (const back of [false, true]) {
      if (back) l.pts.reverse()
      for (;;) {
        const at = l.pts.at(-1), was = l.pts.at(-2)
        let best = null, turn = 0.3 // it goes on the straightest way, and never doubles back
        for (const m of ends.get(key(at)) || []) {
          if (!left.has(m) || m.k !== l.k || (m.n !== l.n && m.n && l.n)) continue
          const p = key(m.pts[0]) === key(at) ? m.pts : [...m.pts].reverse(), ax = at.x - was.x, az = at.z - was.z, bx = p[1].x - p[0].x, bz = p[1].z - p[0].z
          const c = (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) || 1)
          if (c > turn) { turn = c; best = { m, p } }
        }
        if (!best) break
        left.delete(best.m)
        l.pts.push(...best.p.slice(1))
        l.n ||= best.m.n
      }
    }
    if (long(l.pts) >= least) out.push(l)
  }
  return out.sort((a, b) => a.k - b.k || long(b.pts) - long(a.pts))
}
// whole metres, each point as the step from the one before; points nearer than `gap` to the last one are dropped
export function packLine(pts, gap = 8) {
  const out = []
  let px = 0, pz = 0, last = null
  pts.forEach((q, i) => {
    const x = Math.round(q.x), z = Math.round(q.z)
    if (last && i < pts.length - 1 && Math.hypot(x - last[0], z - last[1]) < gap) return
    out.push(x - px, z - pz)
    px = x; pz = z; last = [x, z]
  })
  return out
}
