import { heightAt } from './terrain.js'

// Where a line of sight meets the snow: from o along d (a unit vector), up to max metres. Null if it never does.
export function pickSnow(o, d, max, c) {
  const over = (t) => o.y + d.y * t - heightAt(o.x + d.x * t, o.z + d.z * t, c)
  if (over(0) <= 0) return null
  let t = 0, last = 0
  for (let i = 0; i < 600 && t < max; i++) {
    const h = over(t)
    if (h <= 0) {
      let lo = last, hi = t
      for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (over(m) > 0) lo = m; else hi = m }
      const x = o.x + d.x * hi, z = o.z + d.z * hi
      return { x, z, y: heightAt(x, z, c), d: hi }
    }
    last = t
    t += Math.max(0.4 + t * 0.004, h * 0.3) // long strides high over the snow, short ones close to it
  }
  return null
}
