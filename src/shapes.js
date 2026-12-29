// The shapes of the solid scenery, as plain numbers: models.js draws them and the physics bumps into the same thing,
// so your eye never ends up inside a boulder or a cave wall.
export const hash = (a, b) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s)
}

// ---------- boulders: a ball cut by planes ----------
export const ROCK_SHAPES = 4
const planesOf = (shape) => Array.from({ length: 13 }, (_, i) => {
  const y = hash(i, shape + 1) * 1.7 - 0.75, a = hash(i, shape + 2) * Math.PI * 2, r = Math.sqrt(Math.max(0, 1 - y * y))
  return [Math.cos(a) * r, y, Math.sin(a) * r, 0.6 + 0.3 * hash(i, shape + 3)]
})
const PLANES = Array.from({ length: ROCK_SHAPES }, (_, i) => planesOf(i))
// where the surface is in the direction (x, y, z), a unit vector
export function rockPoint(shape, x, y, z) {
  let k = 1.05
  for (const [nx, ny, nz, d] of PLANES[shape]) {
    const along = x * nx + y * ny + z * nz
    if (along * k > d) k = d / along
  }
  k *= 1 + 0.035 * Math.sin(x * 9 + shape) * Math.sin(y * 8 + 1) * Math.sin(z * 10 + 2) // worn, not machined
  return [x * k * (1.05 + 0.35 * hash(shape, 5)), y * k * (0.75 + 0.35 * hash(shape, 6)) + 0.3, z * k]
}
const SIDES = 48
const outlines = PLANES.map((_, shape) => {
  const out = new Float32Array(SIDES)
  for (let i = 0; i < 160; i++) for (let j = 0; j <= 24; j++) {
    const a = (i / 160) * Math.PI * 2, e = (j / 24 - 0.3) * 1.5
    const [x, , z] = rockPoint(shape, Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e))
    const at = Math.floor(((Math.atan2(z, x) / (Math.PI * 2) + 1) % 1) * SIDES)
    out[at] = Math.max(out[at], Math.hypot(x, z))
  }
  return out
})
export const rockShapeOf = (r) => Math.abs(Math.floor(r.x * 7.7 + r.z * 3.3)) % ROCK_SHAPES
export const rockTurnOf = (r) => r.x * 5.3
// how far the boulder reaches from its middle towards (dx, dz), in metres
export function rockReach(r, dx, dz) {
  const t = rockTurnOf(r), c = Math.cos(t), s = Math.sin(t)
  const a = Math.atan2(dx * s + dz * c, dx * c - dz * s)
  return r.s * outlines[rockShapeOf(r)][Math.floor(((a / (Math.PI * 2) + 1) % 1) * SIDES) % SIDES]
}

// ---------- the ice cave's arch ----------
export const CAVE_THICK = 3, CAVE_SINK = 1.2, CAVE_FLAT = 0.92 // its feet are sunk in the shoulders; the ceiling is a little flat
// radius of the shell at angle a (0..PI over the top), z metres along it. outer: the outside of the rock.
export function caveRadius(a, z, outer, R, L) {
  const k = outer ? 3 : 0
  const lump = 1 + 0.1 * Math.sin(a * 5.3 + z * 0.9 + k) + 0.07 * Math.sin(a * 11.1 - z * 1.7 + k * 2)
  return (outer ? R + CAVE_THICK * (0.8 + 0.5 * Math.sin(a) + 0.7 * Math.pow(Math.abs(Math.cos(a)), 3)) : R) * lump * (1 + 0.12 * Math.pow(Math.min(1, Math.abs(z / L) * 2), 3))
}
