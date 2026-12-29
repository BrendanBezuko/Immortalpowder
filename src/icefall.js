// Frozen waterfalls, grown rather than drawn. Water is let go at the lip and followed down a broken rock face: it clings
// to the rock, slides into the hollows, falls clear where the rock is cut back, lands on the next ledge and splits. Every
// stream leaves ice where it ran. All that ice is one distance field, melted together, and a single skin is drawn round it
// (surface nets), so columns run into curtains and curtains into the apron with no seams. Free-hanging icicles are added after.
// In metres: x across, y 0 at the lip down to -H at the foot, z out from the face (the hill is behind z < 0).
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { hash } from './shapes.js'

export const FALL_W = 20, FALL_H = 10
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const lerp = (a, b, t) => a + (b - a) * t
// smooth noise, -1..1
function wave(x, y, s) {
  const i = Math.floor(x), j = Math.floor(y), u = smooth(0, 1, x - i), v = smooth(0, 1, y - j), h = (a, b) => hash(i + a + s * 17, j + b - s * 5) * 2 - 1
  return lerp(lerp(h(0, 0), h(1, 0), u), lerp(h(0, 1), h(1, 1), u), v)
}

// ---------- the rock ----------
// Slabs that broke along slanting joints: each a tilted flat facet of its own, no two the same size and none of them square.
export function slabs(x, y, size, s) {
  const c = 0.88, n = 0.47, u = (x * c + y * n) / size, v = (y * c - x * n) / (size * 0.62), i0 = Math.floor(u), j0 = Math.floor(v)
  let best = 1e9, out = 0
  for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) {
    const h = (k) => hash(i * 1.7 + k + s, j * 2.3 - k), du = u - i - h(1), dv = v - j - h(2), d = du * du + dv * dv
    if (d < best) { best = d; out = h(3) - 0.5 + du * (h(4) - 0.5) * 1.3 + dv * (h(5) - 0.72) * 1.5 } // most lean out at the bottom
  }
  return out
}
export function rockFace(kind) {
  const s = kind * 31 + 3
  const ledge = [-2.3 - hash(s, 1), -4.9 - hash(s, 2), -7.4 - hash(s, 3) * 0.8]
  return (x, y) => {
    let z = 0.1 - y * 0.1 // leans back a little, as a whole
    for (let i = 0; i < 3; i++) {
      const at = ledge[i] + 0.9 * wave(x * 0.22, i * 5, s) + x * 0.09 * (hash(s, 9 + i) - 0.5) * 2 // ledges slope and come and go
      const big = 0.5 + 0.9 * smooth(-0.5, 0.6, wave(x * 0.2 + 9, i * 7, s))
      if (y < at) z += big * (0.35 + 0.65 * Math.exp((y - at) * 1.1)) // stands out at the ledge, cut back below it
      else z += big * 0.35 * Math.exp((at - y) * 3.5)
    }
    return z + slabs(x, y, 3.1, s) * 1.3 + slabs(x + 4, y, 1.15, s + 7) * 0.5
  }
}
// where the bare rock shows: 1 in the face .. 0 where it has gone back into the hill, along a ragged outline
const faceMask = (x, y, s) => {
  const r = Math.hypot(x / 8.6, (y + 5.6) / 6.6) + 0.2 * wave(x * 0.35, y * 0.35, s + 2) + 0.09 * wave(x * 1.1, y * 1.1, s + 4)
  return smooth(1.05, 0.72, r) * smooth(0.15, -0.7, y + 0.5 * wave(x * 0.6, 3, s))
}
export function makeFallRock(kind = 0) {
  const rock = rockFace(kind), nx = 110, ny = 66, pos = [], idx = []
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const jx = (hash(i, j + kind) - 0.5) * 0.13, jy = (hash(i + 50, j + kind) - 0.5) * 0.13 // no grid showing in the facets
    const x = (i / nx - 0.5) * FALL_W * 1.1 + jx, y = 0.3 - (j / ny) * (FALL_H + 1.6) + jy, m = faceMask(x, y, kind * 31)
    pos.push(x, y + FALL_H, lerp(-3.2, rock(x, y), m)) // measured from its foot: the boulder shader banks snow there
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * (nx + 1) + i, b = a + nx + 1
    if ((i + j) % 2) idx.push(a, b, a + 1, a + 1, b, b + 1)
    else idx.push(a, b, b + 1, a, b + 1, a + 1)
  }
  let g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g = g.toNonIndexed() // broken rock: every facet flat
  g.computeVertexNormals()
  return g
}

// ---------- the ice ----------
const CELL = 0.17, X0 = -11, Y0 = -13.8, Z0 = -2.4, NX = 130, NY = 86, NZ = 50, FAR = 1.5
class Field {
  constructor() {
    this.f = new Float32Array(NX * NY * NZ).fill(FAR)
    this.t = new Float32Array(NX * NY * NZ).fill(FAR) // the stream being laid down now
    this.touched = []
  }
  // a tapered rod of ice from a to b, squashed front to back by flat
  rod(a, b, ra, rb) {
    const R = Math.max(ra, rb) + 0.55, lo = (k, o) => Math.max(0, Math.floor((Math.min(a[k], b[k]) - R - o) / CELL)), hi = (k, o, n) => Math.min(n - 1, Math.ceil((Math.max(a[k], b[k]) + R - o) / CELL))
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l2 = dx * dx + dy * dy + dz * dz || 1e-6
    const i0 = lo(0, X0), i1 = hi(0, X0, NX), j0 = lo(1, Y0), j1 = hi(1, Y0, NY), k0 = lo(2, Z0), k1 = hi(2, Z0, NZ)
    for (let k = k0; k <= k1; k++) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const px = X0 + i * CELL - a[0], py = Y0 + j * CELL - a[1], pz = Z0 + k * CELL - a[2]
      const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / l2)), d = Math.hypot(px - dx * t, py - dy * t, pz - dz * t) - lerp(ra, rb, t), o = (k * NY + j) * NX + i
      if (d < this.t[o]) { if (this.t[o] === FAR) this.touched.push(o); this.t[o] = d }
    }
  }
  // the stream is done: melt it into what is there
  settle(soft) {
    for (const o of this.touched) {
      const a = this.f[o], b = this.t[o], h = Math.max(0, soft - Math.abs(a - b)) / soft
      this.f[o] = Math.min(a, b) - h * h * soft * 0.25
      this.t[o] = FAR
    }
    this.touched.length = 0
  }
  at(x, y, z) {
    const u = (x - X0) / CELL, v = (y - Y0) / CELL, w = (z - Z0) / CELL, i = Math.floor(u), j = Math.floor(v), k = Math.floor(w)
    if (i < 0 || j < 0 || k < 0 || i >= NX - 1 || j >= NY - 1 || k >= NZ - 1) return FAR
    const a = u - i, b = v - j, c = w - k, o = (k * NY + j) * NX + i, f = this.f, P = NX * NY
    return lerp(lerp(lerp(f[o], f[o + 1], a), lerp(f[o + NX], f[o + NX + 1], a), b), lerp(lerp(f[o + P], f[o + P + 1], a), lerp(f[o + P + NX], f[o + P + NX + 1], a), b), c)
  }
  // one vertex in every cell the surface passes through, joined to its neighbours
  skin() {
    const f = this.f, P = NX * NY, id = new Int32Array(f.length).fill(-1), pos = [], idx = []
    const corner = [0, 1, NX, NX + 1, P, P + 1, P + NX, P + NX + 1]
    const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
    for (let k = 0; k < NZ - 1; k++) for (let j = 0; j < NY - 1; j++) for (let i = 0; i < NX - 1; i++) {
      const o = (k * NY + j) * NX + i
      let mask = 0
      for (let q = 0; q < 8; q++) if (f[o + corner[q]] < 0) mask |= 1 << q
      if (mask === 0 || mask === 255) continue
      let x = 0, y = 0, z = 0, n = 0
      for (const [p, q] of EDGES) {
        if (((mask >> p) & 1) === ((mask >> q) & 1)) continue
        const a = f[o + corner[p]], t = a / (a - f[o + corner[q]])
        x += lerp(p & 1, q & 1, t); y += lerp((p >> 1) & 1, (q >> 1) & 1, t); z += lerp(p >> 2, q >> 2, t); n++
      }
      id[o] = pos.length / 3
      pos.push(X0 + (i + x / n) * CELL, Y0 + (j + y / n) * CELL, Z0 + (k + z / n) * CELL)
    }
    const quad = (a, b, c, d, flip) => (flip ? idx.push(a, b, c, a, c, d) : idx.push(a, c, b, a, d, c))
    for (let k = 1; k < NZ - 1; k++) for (let j = 1; j < NY - 1; j++) for (let i = 1; i < NX - 1; i++) {
      const o = (k * NY + j) * NX + i, inside = f[o] < 0
      if (inside !== f[o + 1] < 0) quad(id[o], id[o - NX], id[o - NX - P], id[o - P], inside)
      if (inside !== f[o + NX] < 0) quad(id[o], id[o - P], id[o - P - 1], id[o - 1], inside)
      if (inside !== f[o + P] < 0) quad(id[o], id[o - 1], id[o - 1 - NX], id[o - NX], inside)
    }
    return { pos, idx }
  }
}

// Every stream: a list of [x, y, z, r], and where ice hangs free: [x, y, z, how long]. Pure numbers, so it can be tested.
export function runWater(kind = 0) {
  const s = kind * 53 + 11, rock = rockFace(kind), streams = [], hangs = []
  let seed = 0
  const rnd = () => hash(++seed + s, 77)
  const run = (x, y, z, r, depth) => {
    const path = []
    let hang = 0, stop = 0, drift = (rnd() - 0.5) * 0.05
    while (y > -FALL_H - 0.6 && path.length < 90) {
      const w = r * (1 + 0.2 * Math.sin(y * 3.1 + seed) + 0.14 * Math.sin(y * 7.3 + x * 3))
      path.push([x, y, z, stop ? w * Math.max(0.2, 1 - hang / stop) : w])
      if (stop && hang >= stop) break
      y -= 0.17
      const bare = faceMask(x, y, kind * 31) // keep to the rock: beyond its edge there is only the hill
      if (bare < 0.35 && y < -1.8 && y > -FALL_H + 1.2) break
      if (bare < 0.9 && y < -1) x -= Math.sign(x) * 0.07
      const face = rock(x, y) + r * 0.35
      if (face < z - 0.12) { // nothing under it: it falls, and freezes hanging
        if (!hang) {
          if (rnd() < 0.8) hangs.push([x, y + 0.1, z, 0.35 + rnd() * rnd() * 2.6])
          if (depth && rnd() < 0.45) stop = 0.5 + rnd() * 1.9
        }
        hang += 0.17
        z -= 0.012
      } else {
        if (hang > 0.5) { // it lands, and runs off along the ledge both ways
          for (const side of [-1, 1]) if (depth < 2 && rnd() < 0.6) run(x + side * (0.3 + rnd() * 0.9), y, z, r * (0.7 + rnd() * 0.35), depth + 1)
        }
        hang = stop = 0
        z = lerp(z, face, 0.7)
        drift = drift * 0.86 - (rock(x + 0.3, y) - rock(x - 0.3, y)) * 0.05 + (rnd() - 0.5) * 0.03 // into the hollows
        x += Math.max(-0.14, Math.min(0.14, drift))
      }
    }
    if (path.length > 1) streams.push(path)
  }
  const lips = kind === 2 ? [[-3.9, 1.5, 9], [3.4, 1.1, 7]] : kind === 1 ? [[0.3, 1.3, 11]] : [[-0.4, 3.6, 19]]
  for (const [mid, wide, n] of lips) for (let i = 0; i < n; i++) {
    const a = (i + rnd() * 0.8) / n * 2 - 1, x = mid + a * wide
    run(x, 0.12 - 0.35 * a * a - rnd() * 0.2, rock(x, -0.3) * 0.4, (0.2 + rnd() * 0.24) * (1.15 - 0.4 * a * a), 0)
  }
  // and where the rock only seeps, a few thin ones by themselves off to the sides
  for (let i = 0; i < 7; i++) {
    const x = (i % 2 ? 1 : -1) * (3.5 + rnd() * 3.6), y = -1.4 - rnd() * 4
    if (faceMask(x, y, kind * 31) > 0.9) run(x, y, rock(x, y), 0.09 + rnd() * 0.09, 2)
  }
  return { streams, hangs }
}

export function makeFallIce(kind = 0) {
  const { streams, hangs } = runWater(kind), F = new Field(), rock = rockFace(kind)
  for (const path of streams) {
    for (let i = 1; i < path.length; i++) F.rod(path[i - 1], path[i], path[i - 1][3], path[i][3])
    const [x0, y0, z0, r0] = path[0], end = path[path.length - 1]
    if (y0 > -0.8) F.rod([x0, y0 + 0.12, -2.2], [x0, y0, z0], r0 * 1.2, r0) // back over the lip to the creek
    if (end[1] < -FALL_H + 0.4) for (const [a, b, r] of [[0, 0.7, 0.5], [0.4, 1.5, 0.4]]) F.rod([end[0] + a * 0.3, -FALL_H + 0.3 - a, end[2] - 0.2], [end[0] * 1.05, -FALL_H - 2.3, end[2] + b], end[3] + r * 0.6, end[3] + r) // the apron it built at the foot, on down into the snow
    F.settle(0.16)
  }
  // fluted down its length, the way it froze in runs
  for (let k = 0, o = 0; k < NZ; k++) for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++, o++) {
    if (Math.abs(F.f[o]) > 0.5) continue
    const x = X0 + i * CELL, y = Y0 + j * CELL, z = Z0 + k * CELL
    F.f[o] += 0.085 * wave((x + z * 0.6) * 1.9, y * 0.28, kind + 40) + 0.04 * wave(x * 3.4 - z, y * 0.9, kind + 41)
  }
  const { pos, idx } = F.skin()
  const n = pos.length / 3, nor = new Float32Array(n * 3), col = new Float32Array(n * 3), e = CELL * 0.8
  const DEEP = [0.1, 0.36, 0.56], CLEAR = [0.42, 0.68, 0.8], WHITE = [0.9, 0.96, 1]
  const shade = (o, x, y, z, nx, ny, nz) => {
    const open = Math.min(1, Math.max(0, F.at(x + nx * 0.5, y + ny * 0.5, z + nz * 0.5) / 0.5)) // 0 down between the columns .. 1 out on them
    const thick = Math.min(1, Math.max(0, -F.at(x - nx * 0.45, y - ny * 0.45, z - nz * 0.45) / 0.4))
    const rime = Math.min(1, smooth(0.35, 0.9, ny) + 0.55 * smooth(0.1, 0.7, wave(x * 0.8, y * 0.5, kind + 60)) * open) // snow lodged on top, aerated white ice in bands
    for (let k = 0; k < 3; k++) col[o + k] = lerp(lerp(DEEP[k], CLEAR[k], smooth(0.15, 0.9, open) * (1.1 - 0.35 * thick)), WHITE[k], Math.min(1, rime * 0.85 + 0.25 * open * thick))
  }
  for (let i = 0; i < n; i++) {
    const o = i * 3, x = pos[o], y = pos[o + 1], z = pos[o + 2]
    let nx = F.at(x + e, y, z) - F.at(x - e, y, z), ny = F.at(x, y + e, z) - F.at(x, y - e, z), nz = F.at(x, y, z + e) - F.at(x, y, z - e)
    const l = Math.hypot(nx, ny, nz) || 1
    nx /= l; ny /= l; nz /= l
    nor.set([nx, ny, nz], o)
    shade(o, x, y, z, nx, ny, nz)
  }
  let body = new THREE.BufferGeometry()
  body.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  body.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  body.setAttribute('color', new THREE.BufferAttribute(col, 3))
  body.setIndex(idx)
  const parts = [body.toNonIndexed()]
  // icicles too fine for the skin: a fringe along everything the water fell from
  hangs.forEach(([x, y, , long], h) => {
    const many = 2 + Math.floor(hash(h, kind + 5) * 4)
    for (let i = 0; i < many; i++) {
      const q = (k) => hash(h * 9 + i, kind * 7 + k), px = x + (q(1) - 0.5) * 1.1, L = long * (0.25 + 0.95 * q(3) * q(3)), R = 0.035 + L * 0.045
      // hung from the outside of the ice, where there is air under it
      let pz = 5
      while (pz > -0.5 && F.at(px, y, pz) > 0) pz -= 0.08
      pz -= R * 0.8
      if (pz < rock(px, y) - 0.2 || F.at(px, y - 0.45, pz) < 0.04) continue
      const g = new THREE.ConeGeometry(R, L + 0.3, 6, 4, true).rotateX(Math.PI), p = g.attributes.position
      for (let v = 0; v < p.count; v++) {
        const yy = p.getY(v), k = 1 + 0.16 * Math.sin(yy * 15 + i) + 0.1 * Math.sin(yy * 31)
        p.setXYZ(v, p.getX(v) * k + yy * (q(4) - 0.5) * 0.05, yy, p.getZ(v) * k)
      }
      g.translate(px, y - L / 2 + 0.15, pz)
      g.computeVertexNormals()
      g.deleteAttribute('uv')
      const c = new Float32Array(p.count * 3), pale = 0.45 + 0.5 * q(5)
      for (let v = 0; v < p.count; v++) c.set([lerp(0.4, 0.92, pale), lerp(0.66, 0.97, pale), lerp(0.8, 1, pale)], v * 3)
      g.setAttribute('color', new THREE.BufferAttribute(c, 3))
      parts.push(g.toNonIndexed())
    }
  })
  const all = mergeGeometries(parts)
  all.userData.skin = parts[0].attributes.position.count // how much of it is the skin; the rest is icicles
  return all
}
