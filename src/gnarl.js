// How a shoreline wanders: coves, spits and nicks of every size, as one small repeating map. The ground, the physics and
// the water shaders all read this same map, so the edge you see is the edge you fall in at. (Pure, no three.js.)
export const GN = 256, GSPAN = 64 // samples a side, and the metres they cover before repeating
const h = (i, j, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v) }
function noise(u, v, n, s) { // u, v 0..1, n cells across, wraps round
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, a = f * f * (3 - 2 * f), b = g * g * (3 - 2 * g)
  const at = (p, q) => h((p + n) % n, (q + n) % n, s)
  return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
}
export const GNARL = new Uint8Array(GN * GN)
for (let j = 0; j < GN; j++) for (let i = 0; i < GN; i++) {
  const u = i / GN, v = j / GN
  // the ridged one gives the pointed spits; the rest are bays, then the nicks between stones
  const spit = 1 - Math.abs(noise(u, v, 13, 2) * 2 - 1) * 2
  const e = (noise(u, v, 7, 1) - 0.5) * 1.5 + spit * 0.3 + (noise(u, v, 27, 3) - 0.5) * 0.75 + (noise(u, v, 55, 4) - 0.5) * 0.4
  GNARL[j * GN + i] = Math.round(Math.min(1, Math.max(0, e * 0.5 + 0.5)) * 255)
}
// -1..1 at a place, read the way the graphics card reads a texture
export function gnarl(x, z) {
  const u = (x / GSPAN) * GN - 0.5, v = (z / GSPAN) * GN - 0.5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, m = GN - 1
  const i0 = i & m, i1 = (i + 1) & m, j0 = (j & m) * GN, j1 = ((j + 1) & m) * GN
  return ((GNARL[j0 + i0] * (1 - a) + GNARL[j0 + i1] * a) * (1 - b) + (GNARL[j1 + i0] * (1 - a) + GNARL[j1 + i1] * a) * b) / 127.5 - 1
}
// metres a stream's edge is out from where its width w (half of it) says: narrow ones wander less
export const streamAmp = (w) => Math.min(1.7, 0.5 * w)
export const streamEdge = (x, z, w) => streamAmp(w) * gnarl(x, z)
// metres a lake's shore has come in from its circle, never below 0. R: the lake's radius
export const lakeEdge = (x, z, R) => Math.max(0, R * (0.27 + 0.42 * gnarl(x * 0.62, z * 0.62)) + 0.9 * gnarl(x * 1.6, z * 1.6))
export const GNARL_GLSL = /* glsl */ `
  uniform sampler2D uGnarl;
  float gnarl(vec2 p){ return texture2D(uGnarl, p / ${GSPAN}.0).r * 2.0 - 1.0; }
  float streamEdge(vec2 p, float w){ return min(1.7, 0.5 * w) * gnarl(p); }
  float lakeEdge(vec2 p, float R){ return max(0.0, R * (0.27 + 0.42 * gnarl(p * 0.62)) + 0.9 * gnarl(p * 1.6)); }`
