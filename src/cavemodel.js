// Caves: a mass of broken rock bridging a gully, with water ice where it seeps. The big shape is caveRadius (shapes.js),
// which the physics bumps into; the broken surface added here stays within a hand's breadth or two of it.
// Runs along z, feet sunk into the gully shoulders.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { hash, caveRadius, CAVE_SINK, CAVE_FLAT } from './shapes.js'
import { slabs } from './icefall.js'

const A = 72, S = 44, LIP = 9
export function makeCaveRock(R, L) {
  const pos = []
  const at = (i, z, sh) => { // sh: 0 the inside .. 1 the outside
    const a = (i / A) * Math.PI, ca = Math.cos(a), sa = Math.sin(a)
    const r0 = caveRadius(a, z, false, R, L), r1 = caveRadius(a, z, true, R, L)
    const chip = slabs(a * 7, z + sh * 20, 2.6, 5) * 0.5 + slabs(a * 7 + 3, z + sh * 9, 0.95, 8) * 0.24
    const r = r0 + (r1 - r0) * sh + (sh > 0.5 ? chip * 1.5 * (1 - 0.8 * Math.max(0, sa - 0.55) / 0.45) : -Math.abs(chip) * 0.2 + chip * 0.45)
    // the rim of the mouth is broken back unevenly, its top jutting out furthest
    const lip = Math.sin(sh * Math.PI) * 0.8 + slabs(a * 6 + 11, sh * 4, 1.5, 21) * 0.9 - sh * 1.6 * (1.2 - sa)
    const end = Math.max(0, Math.abs(z) / (L / 2) - 0.8) * 5
    return [ca * r, sa * r * (CAVE_FLAT + (1 - CAVE_FLAT) * sh) - CAVE_SINK, z + Math.sign(z) * lip * end]
  }
  const tri = (a, b, c, toward) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0) pos.push(...a, ...c, ...b)
    else pos.push(...a, ...b, ...c)
  }
  const quad = (a, b, c, d, toward) => { tri(a, b, c, toward); tri(b, d, c, toward) }
  for (const sh of [0, 1]) for (let j = 0; j < S; j++) for (let i = 0; i < A; i++) {
    const z0 = (j / S - 0.5) * L, z1 = ((j + 1) / S - 0.5) * L, m = ((i + 0.5) / A) * Math.PI, k = sh ? 1 : -1
    quad(at(i, z0, sh), at(i + 1, z0, sh), at(i, z1, sh), at(i + 1, z1, sh), [Math.cos(m) * k, Math.sin(m) * k, 0])
  }
  for (const z of [-L / 2, L / 2]) for (let q = 0; q < LIP; q++) for (let i = 0; i < A; i++)
    quad(at(i, z, q / LIP), at(i + 1, z, q / LIP), at(i, z, (q + 1) / LIP), at(i + 1, z, (q + 1) / LIP), [0, 0, z])
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}

// Icicles in clusters where the roof drips, thick at the mouths, and a few columns that reached the floor by the walls.
export function makeCaveIce(R, L) {
  const parts = []
  const spike = (x, y, z, len, r, tip, seed) => {
    const g = new THREE.CylinderGeometry(r, tip, len, 8, 10, true), p = g.attributes.position, c = new Float32Array(p.count * 3), pale = 0.3 + 0.6 * hash(seed, 3)
    for (let v = 0; v < p.count; v++) {
      const yy = p.getY(v), k = 1 + 0.17 * Math.sin(yy * 9 + seed) + 0.1 * Math.sin(yy * 21 + seed * 2)
      p.setXYZ(v, p.getX(v) * k, yy, p.getZ(v) * k)
      c.set([0.36 + 0.5 * pale, 0.62 + 0.33 * pale, 0.78 + 0.2 * pale], v * 3)
    }
    g.translate(x, y - len / 2, z)
    g.computeVertexNormals()
    g.deleteAttribute('uv')
    g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    parts.push(g.toNonIndexed())
  }
  const roof = (a, z) => { const r = caveRadius(a, z, false, R, L); return [Math.cos(a) * r, Math.sin(a) * r * CAVE_FLAT - CAVE_SINK + 0.25] }
  for (let d = 0; d < 30; d++) { // drips
    const h = (k) => hash(d, 60 + k), mouth = d < 18
    const a0 = 0.45 + h(1) * (Math.PI - 0.9), z0 = mouth ? (d % 2 ? 1 : -1) * (L / 2 - 0.2 - h(2) * 0.8) : (h(2) - 0.5) * L * 0.8, big = 0.4 + 1.7 * h(3) * h(3)
    for (let i = 0; i < 4 + h(4) * 9; i++) {
      const q = (k) => hash(d * 20 + i, 70 + k), a = a0 + (q(1) - 0.5) * 0.3, z = z0 + (q(2) - 0.5) * (mouth ? 0.5 : 1.4), [x, y] = roof(a, z)
      const len = 0.25 + big * (0.3 + q(3))
      spike(x, y, z, Math.abs(x) < 4.2 ? Math.min(len, 1.6) : len, 0.045 + len * 0.045, 0.006, d * 20 + i)
    }
  }
  for (let d = 0; d < 7; d++) { // columns, clear of the way through
    const h = (k) => hash(d, 90 + k), a0 = d % 2 ? 0.5 : Math.PI - 0.5, z0 = (h(1) - 0.5) * L * 0.85
    for (let i = 0; i < 5; i++) {
      const q = (k) => hash(d * 9 + i, 95 + k), a = a0 + (q(1) - 0.5) * 0.16, z = z0 + (i - 2) * 0.35 + (q(2) - 0.5) * 0.2, [x, y] = roof(a, z), r = 0.12 + 0.2 * q(3)
      spike(x, y + 0.3, z, y + 0.3 + CAVE_SINK, r, r * 1.5, d * 9 + i + 700)
    }
  }
  return mergeGeometries(parts)
}
