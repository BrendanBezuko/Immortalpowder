import { heightAt } from './terrain.js'
import { naturalAt, icefallSize, CAVE, downOf, acrossOf, fromFeature } from './features.js'
import { caveRadius, CAVE_SINK, CAVE_FLAT } from './shapes.js'

// The arch lies along the slope it stands on: its floor height and how steeply it runs. Where the gully humps up in the
// middle or at an end, the whole arch is lifted to leave headroom.
export function caveBase(f, c) {
  const h = [-1, -0.5, 0, 0.5, 1].map((k) => { const q = fromFeature(f, 0, (k * CAVE.L) / 2); return heightAt(q.x, q.z, c) }), grade = (h[4] - h[0]) / CAVE.L
  return { y: Math.max(...h.map((y, i) => y - (grade * CAVE.L * (i - 2)) / 4)), grade }
}

const PAD = 0.5 // metres kept between your eye and the rock or ice
const EYE = 1.3
const LANE = 4 // metres either side of the middle of a cave that are always open
// Is someone standing at (x, y, z) in the rock of a cave or the ice of a frozen waterfall? Returns the shortest way out
// (nx, nz a unit vector, d metres), or null. A cave roof seen from above has no sideways way out: that is left alone.
export function propHit(x, y, z, c) {
  const f = naturalAt(x, z, c)
  if (!f || (f.type !== 'icefall' && f.type !== 'cave')) return null
  const hit = hitIn(f, acrossOf(f, x, z), -downOf(f, x, z), y, c)
  // from the feature's own frame (across, up the hill) to the world's
  return hit && { nx: -hit.nx * f.fz - hit.nz * f.fx, nz: hit.nx * f.fx - hit.nz * f.fz, d: hit.d }
}
// v: metres across the feature. w: metres up the hill from its middle.
function hitIn(f, v, w, y, c) {
  if (f.type === 'icefall') {
    // the columns hang down the face, thickest at the foot (downhill is -z)
    const { W } = icefallSize(f), du = -w
    const lip = fromFeature(f, 0, 1.6)
    if (Math.abs(v) > W * 0.85 || du < 0.4 || du > 2.2 || y > heightAt(lip.x, lip.z, c) - 1.6) return null
    return { nx: 0, nz: -1, d: 2.2 - du }
  }
  if (f.type !== 'cave') return null
  const past = CAVE.L / 2 + PAD - Math.abs(w)
  if (past <= 0 || Math.abs(v) > CAVE.R * 2 || Math.abs(v) < LANE) return null
  const base = caveBase(f, c)
  const up = y + EYE - (base.y + base.grade * w) + CAVE_SINK
  if (up < 0) return null
  const a = Math.atan2(up, v), r = Math.hypot(v, up), zz = Math.max(-CAVE.L / 2, Math.min(CAVE.L / 2, w))
  const inA = Math.atan2(up / CAVE_FLAT, v), inR = Math.hypot(v, up / CAVE_FLAT)
  const toIn = inR - (caveRadius(inA, zz, false, CAVE.R, CAVE.L) - PAD), toOut = caveRadius(a, zz, true, CAVE.R, CAVE.L) + PAD - r
  if (toIn <= 0 || toOut <= 0) return null
  const side = Math.sign(v) || 1, flat = Math.max(0.05, Math.abs(Math.cos(a)))
  const ways = [{ nx: 0, nz: Math.sign(w) || 1, d: past }]
  if (Math.sin(a) < 0.85) ways.push({ nx: -side, nz: 0, d: toIn / flat }, { nx: side, nz: 0, d: toOut / flat })
  const best = ways.reduce((m, q) => (q.d < m.d ? q : m))
  return best.d < 2.5 ? { ...best, d: best.d + 0.05 } : null // a finger's width clear, not just touching
}
