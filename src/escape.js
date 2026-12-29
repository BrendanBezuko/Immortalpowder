// Getting out of a terrain trap (pure, no three.js). A pit, a creek bed, a tree well or a flat with no way on: you are
// stuck when you have been riding at a crawl for a while, and the way out is the nearest spot that has room to stand
// and a clear line running downhill from it.
import { heightAt } from './terrain.js'

export const STUCK_AFTER = 4 // seconds at a crawl before the game offers to pull you out
const CRAWL = 1.3 // metres a second

// Call every step (braking: you are holding yourself there on purpose). Returns true once you have been stuck long enough (and stays true until you move off).
export function stuckTick(p, dt, braking = false) {
  const slow = !braking && !p.walking && p.grounded && !p.grind && Math.hypot(p.vx, p.vz) < CRAWL
  p.stuck = slow ? (p.stuck || 0) + dt : 0
  return p.stuck > STUCK_AFTER
}

// Does the ground run on downhill from here: following the fall line for `far` metres it keeps dropping and stays clear.
function runsOn(x, z, c, clear, far = 56) {
  let y = heightAt(x, z, c), dir = null
  const top = y
  for (let s = 0; s < far; s += 7) {
    const e = 3, gx = heightAt(x + e, z, c) - heightAt(x - e, z, c), gz = heightAt(x, z + e, c) - heightAt(x, z - e, c), g = Math.hypot(gx, gz)
    if (g < 0.3) return null // level: a hole or a flat
    const ux = -gx / g, uz = -gz / g
    dir ||= { ux, uz }
    x += ux * 7
    z += uz * 7
    const ny = heightAt(x, z, c)
    if (ny > y - 0.35 || !clear(x, z)) return null
    y = ny
  }
  return top - y > 6 ? dir : null
}

// The nearest good place to be put down, and the way to face there (h, the heading: forward is (sin h, -cos h)).
// clear(x, z): is there room to stand there. Returns null when there is nowhere within 110 m.
export function wayOut(x, z, c, clear = () => true) {
  const here = heightAt(x, z, c)
  let best = null
  for (const r of [7, 12, 18, 26, 36, 50, 70, 90, 110]) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + r, qx = x + Math.cos(a) * r, qz = z + Math.sin(a) * r
      if (!clear(qx, qz)) continue
      const dir = runsOn(qx, qz, c, clear)
      if (!dir) continue
      // being carried up the hill is a longer pull than being set down below
      const cost = r + Math.max(0, heightAt(qx, qz, c) - here) * 2.5
      if (!best || cost < best.cost) best = { x: qx, z: qz, h: Math.atan2(dir.ux, -dir.uz), cost }
    }
    if (best && best.cost < r * 1.5) break
  }
  return best
}
