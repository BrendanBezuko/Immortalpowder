// Waves on open water (pure, no three.js): a handful of Gerstner waves, which heap up into sharp crests over long flat
// troughs as real ones do. The longer three move the surface itself; all of them tilt it, so light breaks up on it.
// The shader and swellAt share one table, so the board rides the same waves you see.
// Each: metres from crest to crest, height for a stiff breeze, and how far round from the wind it runs.
export const WAVES = [[9.5, 0.05, 0.25], [6.1, 0.034, -0.5], [4.4, 0.022, 0.8], [2.3, 0.0105, -0.95], [1.35, 0.0062, 0.45], [0.8, 0.0034, -0.2]]
const RAISED = 3 // how many move the surface
const WIND = 0.9 // the way it blows (main.js)
const parts = WAVES.map(([L, a, off]) => { const k = (2 * Math.PI) / L; return { k, a, w: Math.sqrt(9.81 * k), x: Math.cos(WIND + off), z: Math.sin(WIND + off) } }) // long waves run faster
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
// how high they stand in this wind, m/s: never quite glassy, and a small lake can only grow them so far
export const seaOf = (wind) => 0.22 + 1.5 * smooth(1, 20, wind)
export const shoal = (inside) => smooth(0.3, 6, inside) // they die away towards the shore, metres from the edge
// metres the surface stands above its level
export function swellAt(x, z, t, wind, inside) {
  let y = 0
  for (let i = 0; i < RAISED; i++) { const p = parts[i]; y += p.a * Math.sin(p.k * (p.x * x + p.z * z) - p.w * t) }
  return y * seaOf(wind) * shoal(inside)
}
const f = (v) => v.toFixed(5)
const each = (fn, n = parts.length) => parts.slice(0, n).map(fn).join('\n')
export const WAVE_GLSL = /* glsl */ `
  // where the surface at p has moved to, from its place at rest. sea: seaOf(wind)
  vec3 waveMove(vec2 p, float t, float sea){
    vec3 o = vec3(0.0); float th;
    ${each((p) => `th = ${f(p.k)} * dot(vec2(${f(p.x)}, ${f(p.z)}), p) - ${f(p.w)} * t; o += vec3(${f(p.x * p.a)} * cos(th), ${f(p.a)} * sin(th), ${f(p.z * p.a)} * cos(th));`, RAISED)}
    return o * sea;
  }
  // xy: how steeply it rises along x and z, z: how sharply the crest is folding (0 flat, near 1 about to break)
  vec3 waveTilt(vec2 p, float t, float sea, float dist){
    vec3 o = vec3(0.0); float th, s;
    ${each((p) => `th = ${f(p.k)} * dot(vec2(${f(p.x)}, ${f(p.z)}), p) - ${f(p.w)} * t; s = ${f(p.k * p.a)} * (1.0 - smoothstep(${f((2 * Math.PI / p.k) * 14)}, ${f((2 * Math.PI / p.k) * 60)}, dist)); o += vec3(vec2(${f(p.x)}, ${f(p.z)}) * cos(th), sin(th)) * s;`)}
    return o * sea;
  }`
