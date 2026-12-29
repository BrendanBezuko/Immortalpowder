// A whole tree down in the forest: a bent trunk with the snapped stubs of its boughs, its roots torn up with it (or a
// splintered break), and a loaf of snow lying all along the top. In metres, along x, 8 long, the butt at -4.
// Two groups: 0 the wood, 1 the snow.
import * as THREE from 'three'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { hash } from './shapes.js'

const HALF = 4
export function makeFallenTree(roots, seed = 1) {
  const h = (a, b = 0) => hash(a + seed * 13, b + seed * 7), RING = 22, SIDE = 12
  const mid = (t) => [0.1 * Math.sin(t * 3 + seed), 0.13 * Math.sin(t * 2.2 + seed * 2)] // it never lies quite straight
  const thick = (t) => 0.33 - 0.17 * t + 0.13 * Math.max(0, 0.12 - t) * 8 * (roots ? 1 : 0.3)
  const wood = []
  const tube = (g) => { g.deleteAttribute('uv'); wood.push(g.index ? g.toNonIndexed() : g) }
  const skin = (from, to, at, rings, sides) => { // a sheet of quads over (along, round)
    const pos = [], idx = []
    for (let i = 0; i <= rings; i++) for (let k = 0; k <= sides; k++) pos.push(...at(from + (to - from) * (i / rings), k / sides, i / rings))
    for (let i = 0; i < rings; i++) for (let k = 0; k < sides; k++) { const a = i * (sides + 1) + k, b = a + sides + 1; idx.push(a, b, a + 1, a + 1, b, b + 1) }
    let g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setIndex(idx)
    g = mergeVertices(g, 1e-3) // closes the seam, so the shading runs across it
    g.computeVertexNormals()
    return g.toNonIndexed()
  }
  wood.push(skin(0, 1, (t, u) => {
    const a = -u * Math.PI * 2, [my, mz] = mid(t), end = t > 0.96 ? 0.25 + 0.75 * h(Math.round(u * SIDE) % SIDE, 5) : 1
    const r = thick(t) * (1 + 0.09 * Math.sin(a * 5 + t * 4) + 0.06 * Math.sin(a * 9 - t * 9)) * end
    return [(t * 2 - 1) * HALF, my + Math.cos(a) * r, mz + Math.sin(a) * r]
  }, RING, SIDE))
  for (let i = 0; i < 13; i++) { // stubs of its boughs
    const t = 0.25 + 0.72 * h(i, 1), a = h(i, 2) * 6.283, len = 0.2 + 0.75 * h(i, 3) ** 2, [my, mz] = mid(t)
    const g = new THREE.CylinderGeometry(0.018, 0.05, len + thick(t), 5, 1)
    g.translate(0, (len + thick(t)) / 2, 0).rotateZ(-0.5).rotateX(a).translate((t * 2 - 1) * HALF, my, mz)
    tube(g)
  }
  const [by, bz] = mid(0)
  if (roots) for (let i = 0; i < 17; i++) { // the root plate, stood up on edge
    const a = (i / 17) * 6.283 + h(i, 11) * 0.3, len = 0.6 + 0.75 * h(i, 12), g = new THREE.CylinderGeometry(0.02, 0.13, len, 5, 3), p = g.attributes.position
    g.translate(0, len / 2 + 0.12, 0)
    for (let v = 0; v < p.count; v++) { const y = p.getY(v); p.setX(v, p.getX(v) - 0.35 * y * y * (h(i, 13) - 0.3)); p.setZ(v, p.getZ(v) + 0.25 * Math.sin(y * 4 + i)) }
    g.rotateX(a).translate(-HALF - 0.02, by, bz)
    g.computeVertexNormals()
    tube(g)
  }
  if (roots) tube(new THREE.IcosahedronGeometry(1, 2).scale(0.24, 0.62, 0.62).translate(-HALF, by, bz)) // earth held in them
  else for (let i = 0; i < 9; i++) { // splinters where it broke
    const a = (i / 9) * 6.283, len = 0.25 + 0.6 * h(i, 21)
    tube(new THREE.ConeGeometry(0.09, len, 4).rotateZ(Math.PI / 2).translate(-HALF - len / 2 + 0.06, by + Math.cos(a) * 0.23, bz + Math.sin(a) * 0.23))
  }
  // the snow: a rounded loaf over the top, lumpy, thinner to the tip, broken where some has slid off
  const snow = skin(0.015, 0.985, (t, u, on) => {
    const a = (u - 0.5) * 2.5, [my, mz] = mid(t), gap = Math.max(0, Math.sin(t * 17 + seed * 3) * Math.sin(t * 7.3 + seed) - 0.62) * 2.4
    const deep = Math.max(0, (0.2 + 0.09 * Math.sin(t * 23 + seed) + 0.05 * Math.sin(t * 41)) * (1 - gap) * Math.min(1, on * 14, (1 - on) * 10)) * Math.cos(a * 1.2) ** 0.7
    const r = thick(t) * (deep > 0.02 ? 0.98 : 0.8) + (deep || 0)
    return [(t * 2 - 1) * HALF, my + Math.cos(a) * r, mz - Math.sin(a) * r * 0.95]
  }, 38, 9)
  const all = mergeGeometries([mergeGeometries(wood), snow], true)
  return all
}
