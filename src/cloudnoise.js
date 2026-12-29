// The stuff clouds are made of (pure, no three.js): a small block of 3D noise that repeats every way.
// r: heaped billows, spread so that the share of it above 1 - c is c, which makes cloud cover mean what it says. g: fine wisps.
export const CN = 64
const h = (i, j, k, s) => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7 + s * 53.3) * 43758.5453; return v - Math.floor(v) }

// round cells: 1 in the middle of one, falling away to 0. n: cells a side
function cells(n, s, out, w) {
  const pts = new Float32Array(n * n * n * 3)
  for (let k = 0; k < n; k++) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) pts[((k * n + j) * n + i) * 3 + c] = h(i, j, k, s + c * 7)
  for (let z = 0, o = 0; z < CN; z++) for (let y = 0; y < CN; y++) for (let x = 0; x < CN; x++, o++) {
    const px = (x / CN) * n, py = (y / CN) * n, pz = (z / CN) * n, i = Math.floor(px), j = Math.floor(py), k = Math.floor(pz)
    let best = 9
    for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const q = ((((k + c + n) % n) * n + ((j + b + n) % n)) * n + ((i + a + n) % n)) * 3
      const dx = i + a + pts[q] - px, dy = j + b + pts[q + 1] - py, dz = k + c + pts[q + 2] - pz, d = dx * dx + dy * dy + dz * dz
      if (d < best) best = d
    }
    out[o] += w * Math.max(0, 1 - Math.sqrt(best))
  }
}
function smoothNoise(n, s, out, w) {
  const f = (t) => t * t * (3 - 2 * t), m = (a, b, t) => a + (b - a) * t
  for (let z = 0, o = 0; z < CN; z++) for (let y = 0; y < CN; y++) for (let x = 0; x < CN; x++, o++) {
    const px = (x / CN) * n, py = (y / CN) * n, pz = (z / CN) * n, i = Math.floor(px), j = Math.floor(py), k = Math.floor(pz), a = f(px - i), b = f(py - j), c = f(pz - k)
    const v = (p, q, r) => h((i + p) % n, (j + q) % n, (k + r) % n, s)
    out[o] += w * m(m(m(v(0, 0, 0), v(1, 0, 0), a), m(v(0, 1, 0), v(1, 1, 0), a), b), m(m(v(0, 0, 1), v(1, 0, 1), a), m(v(0, 1, 1), v(1, 1, 1), a), b), c)
  }
}
export function makeCloudNoise() {
  const N = CN ** 3, heap = new Float32Array(N), wisp = new Float32Array(N), out = new Uint8Array(N * 2)
  smoothNoise(4, 1, heap, 0.9); cells(4, 11, heap, 0.6); cells(8, 23, heap, 0.3); cells(16, 31, heap, 0.12)
  cells(8, 41, wisp, 0.6); cells(16, 53, wisp, 0.4)
  const rank = (src, c) => { // each value becomes the share of the block that lies below it
    let lo = Infinity, hi = -Infinity
    for (const v of src) { if (v < lo) lo = v; if (v > hi) hi = v }
    const B = 4096, count = new Float64Array(B + 1), at = (v) => Math.floor(((v - lo) / (hi - lo)) * (B - 1))
    for (const v of src) count[at(v) + 1]++
    for (let i = 1; i <= B; i++) count[i] += count[i - 1]
    for (let i = 0; i < N; i++) out[i * 2 + c] = Math.round((count[at(src[i])] / N) * 255)
  }
  rank(heap, 0); rank(wisp, 1)
  return out
}
