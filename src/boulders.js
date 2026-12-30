// The tops of the boulders, as something to ride (pure, no three.js): the same shapes that are drawn (shapes.js), seen from
// above. From the snow a low one, or the low shoulder of a big one, is ridden over; from the air you can come down on any.
import { heightAt, rocksInRect } from './terrain.js'
import { ROCK_SHAPES, rockPoint, rockReach, rockShapeOf, rockTurnOf } from './shapes.js'

const N = 44, SPAN = 1.55 // dots across, and how far out they reach, for a boulder of size 1
let tops = null
function topsOf(shape) {
  tops ||= Array.from({ length: ROCK_SHAPES }, (_, k) => {
    const g = new Float32Array(N * N).fill(NaN)
    for (let j = 0; j <= 110; j++) for (let i = 0; i < 260; i++) {
      const e = -0.3 + (j / 110) * (Math.PI / 2 + 0.3), a = (i / 260) * Math.PI * 2
      const [x, y, z] = rockPoint(k, Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e))
      const o = Math.round((z / SPAN + 1) * 0.5 * (N - 1)) * N + Math.round((x / SPAN + 1) * 0.5 * (N - 1))
      if (!(g[o] >= y)) g[o] = y
    }
    return g
  })
  return tops[shape]
}
// Bedded into the slope: its downhill side must not hang in the air. The height of its middle.
const beds = new WeakMap()
export function rockBase(r, c) {
  const was = beds.get(r)
  if (was !== undefined) return was
  const at = (dx, dz) => heightAt(r.x + dx * r.s * 0.8, r.z + dz * r.s * 0.8, c)
  const mid = at(0, 0), low = Math.min(at(1, 0), at(-1, 0), at(0, 1), at(0, -1)), y = mid - 0.15 - Math.min(r.s * 0.6, Math.max(0, mid - low) * 0.6)
  beds.set(r, y)
  return y
}
// how high the top of this boulder is over (x, z), or null beside it
export function rockTop(r, x, z, c) {
  const dx = x - r.x, dz = z - r.z
  if (dx * dx + dz * dz > (r.s * SPAN) ** 2) return null
  const t = rockTurnOf(r), cs = Math.cos(t), sn = Math.sin(t), g = topsOf(rockShapeOf(r))
  const u = ((dx * cs - dz * sn) / r.s / SPAN + 1) * 0.5 * (N - 1), v = ((dx * sn + dz * cs) / r.s / SPAN + 1) * 0.5 * (N - 1), i = Math.floor(u), j = Math.floor(v)
  if (i < 0 || j < 0 || i > N - 2 || j > N - 2) return null
  let sum = 0, w = 0
  for (const [a, b, k] of [[i, j, (1 - u + i) * (1 - v + j)], [i + 1, j, (u - i) * (1 - v + j)], [i, j + 1, (1 - u + i) * (v - j)], [i + 1, j + 1, (u - i) * (v - j)]]) {
    const y = g[b * N + a]
    if (y === y) { sum += y * k; w += k }
  }
  return w > 0.3 ? rockBase(r, c) + (sum / w) * r.s : null
}
const REACH = 8 // metres: no boulder is wider
const near = (x, z, c) => rocksInRect(x - REACH, z - REACH, x + REACH, z + REACH, c)
// the highest boulder top over (x, z) that is below `under`, or null
export function bouldersAt(x, z, c, list = near(x, z, c), under = Infinity) {
  let best = null
  for (const r of list) { const y = rockTop(r, x, z, c); if (y != null && y < under && (best == null || y > best)) best = y }
  return best
}
// Does it stop someone whose feet are at y, standing at its edge? Not if they are up level with that edge.
export function rockStops(r, x, z, y, c) {
  const dx = x - r.x, dz = z - r.z, d = Math.hypot(dx, dz) || 1e-6, k = Math.min(1, (0.85 * rockReach(r, dx, dz)) / d)
  const top = rockTop(r, r.x + dx * k, r.z + dz * k, c) ?? rockBase(r, c) + r.s
  return y < top - 0.3
}
// the boulder that is in the way of someone at (x, y, z), or null: two may lie against each other
export function rockInWay(x, y, z, radius, c) {
  for (const r of near(x, z, c)) if (Math.hypot(x - r.x, z - r.z) < radius + rockReach(r, x - r.x, z - r.z) && rockStops(r, x, z, y, c)) return r
  return null
}
export const LOW = 0.8 // metres a rock may stand out of the snow, along the line you take, and still be ridden over
const SOON = 0.24 // seconds before it that you start up it
// Riding on at (vx, vz) from (x, y, z), is there a low rock just ahead? How fast you have to go up to get over it, m/s, or 0.
export function overRock(x, y, z, vx, vz, c) {
  const list = near(x, z, c)
  if (!list.length) return 0
  let first = null, need = 0
  for (let t = 0.02; t < 0.6; t += 0.03) {
    const X = x + vx * t, Z = z + vz * t, top = bouldersAt(X, Z, c, list)
    if (top == null) { if (first != null) break; continue }
    const snow = heightAt(X, Z, c)
    if (top < snow + 0.06) continue
    if (first == null && (first = t) > SOON) return 0
    if (top - snow > LOW) return 0
    need = Math.max(need, (top + 0.06 - y) / t + 0.5 * c.gravity * t)
  }
  return need > 7.5 ? 0 : need
}
