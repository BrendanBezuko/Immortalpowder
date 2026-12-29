import { heightAt } from './terrain.js'
import { naturalAt, icefallSize, CAVE, caveSize, downOf, acrossOf, fromFeature } from './features.js'
import { caveRadius, CAVE_SINK, CAVE_FLAT } from './shapes.js'

// The arch lies along the slope it stands on: its floor height and how steeply it runs. Where the gully humps up in the
// middle or at an end, the whole arch is lifted to leave headroom.
export function caveBase(f, c) {
  const L = CAVE.L * caveSize(f).sz
  const h = [-1, -0.5, 0, 0.5, 1].map((k) => { const q = fromFeature(f, 0, (k * L) / 2); return heightAt(q.x, q.z, c) }), grade = (h[4] - h[0]) / L
  return { y: Math.max(...h.map((y, i) => y - (grade * L * (i - 2)) / 4)), grade }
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
    if (Math.abs(v) > W * 0.62 || du < 0.4 || du > 3.1 || y > heightAt(lip.x, lip.z, c) - 1.6) return null
    return { nx: 0, nz: -1, d: 3.1 - du }
  }
  if (f.type !== 'cave') return null
  // measured in the arch as it was built, before this cave was stretched to its own size
  const k = caveSize(f), base = caveBase(f, c), V = v / k.sx, Wz = w / k.sz
  const past = (CAVE.L / 2 - Math.abs(Wz)) * k.sz + PAD
  if (past <= 0 || Math.abs(V) > CAVE.R * 2 || Math.abs(v) < LANE) return null
  const up = (y + EYE - (base.y + base.grade * w)) / k.sy + CAVE_SINK
  if (up < 0) return null
  const a = Math.atan2(up, V), r = Math.hypot(V, up), zz = Math.max(-CAVE.L / 2, Math.min(CAVE.L / 2, Wz)), pad = PAD / Math.min(k.sx, k.sy)
  const inA = Math.atan2(up / CAVE_FLAT, V), inR = Math.hypot(V, up / CAVE_FLAT)
  const toIn = (inR - (caveRadius(inA, zz, false, CAVE.R, CAVE.L) - pad)) * k.sx, toOut = (caveRadius(a, zz, true, CAVE.R, CAVE.L) + pad - r) * k.sx
  if (toIn <= 0 || toOut <= 0) return null
  const side = Math.sign(V) || 1, flat = Math.max(0.05, Math.abs(Math.cos(a)))
  const ways = [{ nx: 0, nz: Math.sign(w) || 1, d: past }]
  if (Math.sin(a) < 0.85) ways.push({ nx: -side, nz: 0, d: toIn / flat }, { nx: side, nz: 0, d: toOut / flat })
  const best = ways.reduce((m, q) => (q.d < m.d ? q : m))
  return best.d < 2.5 ? { ...best, d: best.d + 0.05 } : null // a finger's width clear, not just touching
}
