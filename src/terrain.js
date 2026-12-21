// Pure, deterministic terrain + tree functions (no three.js) so they are unit-testable.
export function hash2(x, z, seed) {
  let h = (Math.imul(x, 374761393) + Math.imul(z, 668265263) + Math.imul(seed, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967295
}
const smooth = (t) => t * t * (3 - 2 * t)
export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

function vnoise(x, z, seed) {
  const xi = Math.floor(x), zi = Math.floor(z)
  const u = smooth(x - xi), v = smooth(z - zi)
  const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed)
  const c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed)
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}

export function fbm(x, z, seed, oct = 4) {
  let s = 0, a = 1, f = 1, n = 0
  for (let i = 0; i < oct; i++) {
    s += a * vnoise(x * f, z * f, seed + i * 17)
    n += a
    a *= 0.5
    f *= 2
  }
  return s / n
}

const LEDGE_SPACING = 85 // metres between cliff bands

// Downhill is -Z. Cliffs are always drops (never walls) so every ledge is a jump.
export function heightAt(x, z, c) {
  const base = z * c.slope
  const rolling = (fbm(x * 0.02, z * 0.02, c.seed, 4) - 0.5) * c.bumpiness * 5
  const fine = (fbm(x * 0.13, z * 0.13, c.seed + 99, 2) - 0.5) * c.bumpiness * 0.25
  let ledge = 0
  if (c.cliffs > 0) {
    const warp = (fbm(x * 0.012, z * 0.01, c.seed + 5, 3) - 0.5) * 2.2
    const t = -z / LEDGE_SPACING + warp
    const k = Math.floor(t)
    const frac = t - k
    // no ledge in the first band so the start is gentle
    const kk = Math.max(k, 0)
    ledge = -c.cliffs * 11 * (kk + (k >= 0 ? smoothstep(0.9, 0.935, frac) : 0))
  }
  return base + rolling + fine + ledge
}

export function gradAt(x, z, c) {
  const e = 0.5
  return {
    gx: (heightAt(x + e, z, c) - heightAt(x - e, z, c)) / (2 * e),
    gz: (heightAt(x, z + e, c) - heightAt(x, z - e, c)) / (2 * e),
  }
}

export const TREE_CELL = 7
const CLEAR_START = 16

// One potential tree per cell, deterministic from the seed.
export function treeInCell(ix, iz, c) {
  const x = (ix + hash2(ix, iz, c.seed + 2)) * TREE_CELL
  const z = (iz + hash2(ix, iz, c.seed + 3)) * TREE_CELL
  if (x * x + z * z < CLEAR_START * CLEAR_START) return null
  const local = c.treeDensity * (0.35 + 1.3 * fbm(x * 0.012 + 9, z * 0.012, c.seed + 11, 2))
  if (hash2(ix, iz, c.seed + 1) > local) return null
  return { x, z, s: 0.8 + hash2(ix, iz, c.seed + 4) * 0.7 }
}

export function treesInRect(x0, z0, x1, z1, c) {
  const out = []
  for (let ix = Math.floor(x0 / TREE_CELL); ix <= Math.floor(x1 / TREE_CELL); ix++)
    for (let iz = Math.floor(z0 / TREE_CELL); iz <= Math.floor(z1 / TREE_CELL); iz++) {
      const t = treeInCell(ix, iz, c)
      if (t) out.push(t)
    }
  return out
}

export function treeHit(x, z, radius, c) {
  for (const t of treesInRect(x - radius - TREE_CELL, z - radius - TREE_CELL, x + radius + TREE_CELL, z + radius + TREE_CELL, c)) {
    const dx = x - t.x, dz = z - t.z
    const r = radius + 0.5 * t.s
    if (dx * dx + dz * dz < r * r) return t
  }
  return null
}
