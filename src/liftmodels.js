import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { heightAt } from './terrain.js'
import { standLift, carriersAt } from './lifts.js'
import { tex } from './gear.js'
import { houseScale, SUNK, roofLine, EAVE, GABLE } from './roofs.js'

// A resort's lifts, chalets and power lines, drawn. Everything is built from boxes and cylinders here: nothing to download.
// Lifts are stood up as you come within sight of them and taken down again behind you; their chairs, cabins and bars
// travel round the cable all the while.
const SEE = 1700, GONE = 2100 // metres
export const STEEL = [0.5, 0.53, 0.56], DARK = [0.06, 0.07, 0.08], SNOW = [0.9, 0.93, 0.97], GLASS = [0.02, 0.035, 0.06]
export const WOOD = [0.3, 0.18, 0.1], OLD = [0.16, 0.1, 0.06], STONE = [0.36, 0.35, 0.33], WARM = [1.6, 1.05, 0.45], WHITE = [1, 1, 1]
const TINTS = [[0.72, 0.1, 0.08], [0.08, 0.27, 0.62], [0.82, 0.58, 0.06], [0.1, 0.42, 0.2], [0.8, 0.33, 0.06], [0.12, 0.14, 0.17]]

export function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.toNonIndexed()
  if (rx) g.rotateX(rx)
  if (rz) g.rotateZ(rz)
  if (ry) g.rotateY(ry)
  g.translate(x, y, z)
  g.deleteAttribute('uv')
  const n = g.attributes.position.count, col = new Float32Array(n * 3), P = g.attributes.position, N = g.attributes.normal
  for (let i = 0; i < n; i++) col.set(color, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  // timber and stone carry a photograph, laid on flat by whichever way each face looks, three metres to a tile
  const tuv = new Float32Array(n * 2), kind = color === WOOD || color === OLD ? 1 : color === STONE ? 2 : 0
  for (let i = 0; i < n; i++) {
    const ax = Math.abs(N.getX(i)), ay = Math.abs(N.getY(i)), az = Math.abs(N.getZ(i))
    tuv.set(ay > ax && ay > az ? [P.getX(i) / 3, P.getZ(i) / 3] : ax > az ? [P.getZ(i) / 3, P.getY(i) / 3] : [P.getX(i) / 3, P.getY(i) / 3], i * 2)
  }
  g.setAttribute('aTuv', new THREE.BufferAttribute(tuv, 2))
  g.setAttribute('aTex', new THREE.BufferAttribute(new Float32Array(n).fill(kind), 1))
  return g
}
export const box = (w, h, d, color, x, y, z, rx, ry, rz) => part(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz)
export const cyl = (r1, r2, h, color, x, y, z, rx, ry, rz, seg = 8) => part(new THREE.CylinderGeometry(r1, r2, h, seg), color, x, y, z, rx, ry, rz)

// ---------- the parts of a lift ----------
// A tower's head: the cross arm and the trains of wheels the two cables run over. Its origin is at cable height.
function headGeo(sp) {
  const g = sp.gauge / 2, k = Math.max(0.35, sp.tower / 0.45), parts = [box(sp.gauge + 1.1 * k, 0.3 * k, 0.34 * k, STEEL, 0, 0.62 * k, 0)]
  for (const s of [-1, 1]) parts.push(box(0.22 * k, 0.26 * k, 2.8 * k, DARK, s * g, 0.14 * k, 0), box(0.14 * k, 0.5 * k, 0.14 * k, STEEL, s * g, 0.4 * k, 0))
  return mergeGeometries(parts)
}
// What rides the cable. Origin where it grips the cable, facing +z, hanging plumb. White parts take the lift's colour.
function carrierGeo(type, sp) {
  if (type === 'chair') return mergeGeometries([
    box(0.24, 0.18, 0.5, DARK, 0, 0, 0), box(0.09, 2.3, 0.09, STEEL, 0, -1.15, 0), box(2.5, 0.08, 0.08, STEEL, 0, -2.3, -0.1),
    box(2.5, 0.09, 0.6, DARK, 0, -3.05, 0.12), box(2.5, 0.55, 0.07, WHITE, 0, -2.68, -0.2, -0.12), // seat and back
    box(0.07, 0.8, 0.07, STEEL, -1.25, -2.68, -0.14), box(0.07, 0.8, 0.07, STEEL, 1.25, -2.68, -0.14),
    box(2.5, 0.05, 0.05, STEEL, 0, -2.05, 0.5), box(0.05, 0.05, 0.62, STEEL, -1.25, -2.2, 0.2, 0.45), box(0.05, 0.05, 0.62, STEEL, 1.25, -2.2, 0.2, 0.45), // the bar, up
  ])
  if (type === 'gondola' || type === 'tram') return mergeGeometries([
    box(0.3, 0.2, 0.7, DARK, 0, 0, 0), box(0.13, 1.3, 0.13, STEEL, 0, -0.65, 0), box(1.5, 0.1, 0.1, STEEL, 0, -1.3, 0),
    box(1.9, 2.05, 2.3, WHITE, 0, -2.4, 0), box(1.94, 0.9, 2.34, GLASS, 0, -2.05, 0), box(1.75, 0.12, 2.15, STEEL, 0, -1.34, 0), box(1.7, 0.1, 2.1, DARK, 0, -3.46, 0),
  ])
  if (type === 'rope') return mergeGeometries([box(0.05, 0.32, 0.05, DARK, 0, -0.16, 0), box(0.32, 0.05, 0.05, DARK, 0, -0.32, 0)])
  // a bar on a sprung cord, to lean against: a T for two, or a button for one
  const drop = sp.high - 1.3
  return mergeGeometries([
    box(0.16, 0.5, 0.16, DARK, 0, -0.25, 0), box(0.04, drop, 0.04, STEEL, 0, -drop / 2, 0),
    type === 'tbar' ? box(1.15, 0.07, 0.07, WHITE, 0, -drop, 0) : cyl(0.17, 0.17, 0.05, WHITE, 0, -drop, 0, 0, 0, 0, 10),
  ])
}
// A station. Origin on the snow where the line ends, the lift leaving towards +z.
function stationGeo(type, sp, tint) {
  const g = sp.gauge, hut = (x, z) => [box(2.8, 2.6, 2.8, WOOD, x, 1.3, z), box(1.2, 0.9, 0.08, WARM, x, 1.6, z + 1.41), box(3.2, 0.18, 3.2, OLD, x, 2.7, z), box(3.3, 0.4, 3.3, SNOW, x, 2.98, z)]
  if (type === 'gondola' || type === 'tram') return mergeGeometries([
    box(13, 7.6, 18, [0.62, 0.64, 0.66], 0, 3.2, -7), box(13.1, 1.5, 14, GLASS, 0, 5.2, -7), box(9, 5.2, 0.3, DARK, 0, 3.2, 2.05), // the hall the cabins turn round in
    box(13.2, 0.7, 18.2, tint, 0, 7.2, -7), box(13.8, 0.5, 18.8, OLD, 0, 7.6, -7), box(13.9, 0.55, 18.9, SNOW, 0, 8.1, -7),
    box(13.4, 3, 18.4, STONE, 0, -1.5, -7),
  ])
  if (type === 'chair') return mergeGeometries([
    cyl(g / 2, g / 2, 0.28, DARK, 0, sp.end, -2.5, 0, 0, 0, 16), cyl(0.36, 0.46, sp.end + 1, STEEL, 0, sp.end / 2 - 0.5, -2.5), // the bull wheel on its mast
    box(g + 3, 0.5, 10, tint, 0, sp.end + 1.5, -1.5), box(g + 3.3, 0.4, 10.3, SNOW, 0, sp.end + 1.93, -1.5), // the roof over it
    ...[-1, 1].flatMap((s) => [-5.5, 2.5].map((z) => box(0.3, sp.end + 2.5, 0.3, STEEL, s * (g / 2 + 1.2), sp.end / 2 + 0.2, z))),
    ...hut(g / 2 + 3.4, -1),
  ])
  if (type === 'carpet' || type === 'rope') return mergeGeometries([...hut(2.6, -1.5), cyl(0.12, 0.14, 2, STEEL, 0, 0.7, -0.6)])
  return mergeGeometries([cyl(g / 2, g / 2, 0.2, DARK, 0, sp.end, -1.5, 0, 0, 0, 14), cyl(0.26, 0.34, sp.end + 1, STEEL, 0, sp.end / 2 - 0.5, -1.5), box(0.3, 0.3, 3.6, tint, 0, sp.end + 0.35, -1.5), ...hut(g / 2 + 2.6, -1)])
}

// ---------- chalets ----------
// The snow on a chalet's roof: one blanket over the crest and down to both eaves, thinning out at its edges.
function roofSnow() {
  const shape = new THREE.Shape(), n = 24, at = (i) => -EAVE + (2 * EAVE * i) / n
  shape.moveTo(-EAVE, roofLine(EAVE) - 0.5)
  for (let i = 0; i <= n; i++) shape.lineTo(at(i), roofLine(at(i)))
  for (let i = n; i > 0; i--) shape.lineTo(at(i), roofLine(at(i)) - 0.5)
  return part(new THREE.ExtrudeGeometry(shape, { depth: 2 * GABLE, bevelEnabled: false, steps: 1 }), SNOW, 0, 0, -GABLE)
}
// A timber chalet on a stone footing that goes down into the slope, a steep roof under a thick slab of snow, a balcony
// across the front, and the lights on. Origin on the snow at its middle, front towards +z. About 9 m by 7.
function chaletGeo() {
  const lean = 0.62, roof = (s) => [box(5.5, 0.26, 8.6, OLD, s * 2.42, 6.0, 0, 0, 0, -s * lean)]
  const win = (x, y, z, ry) => box(1.05, 1.15, 0.12, WARM, x, y, z, 0, ry)
  return mergeGeometries([
    box(9.3, 6, 7.3, STONE, 0, -2.3, 0), box(9, 2.6, 7, WOOD, 0, 2, 0), box(9.3, 1.7, 7.3, OLD, 0, 4.1, 0),
    box(5.5, 1.2, 7.2, OLD, 0, 5.5, 0), box(2.5, 1.1, 7.2, OLD, 0, 6.6, 0), // the gable, under the roof
    ...roof(1), ...roof(-1), roofSnow(),
    box(0.95, 2.6, 0.95, STONE, 2.5, 7.3, -1.6), box(1.15, 0.3, 1.15, SNOW, 2.5, 8.7, -1.6), // the chimney
    box(9.6, 0.16, 1.3, OLD, 0, 3.3, 4.1), box(9.6, 0.08, 0.08, OLD, 0, 4.2, 4.72), ...[-4.7, -2.35, 0, 2.35, 4.7].map((x) => box(0.09, 0.9, 0.09, OLD, x, 3.75, 4.72)), // the balcony
    box(9.7, 0.2, 1.4, SNOW, 0, 3.48, 4.1),
    box(1.05, 2, 0.12, OLD, 0, 1.7, 3.52), win(-2.9, 2.1, 3.52, 0), win(2.9, 2.1, 3.52, 0), win(-2.6, 4.2, 3.67, 0), win(0, 4.2, 3.67, 0), win(2.6, 4.2, 3.67, 0),
    win(4.52, 2.1, 1, Math.PI / 2), win(-4.52, 2.1, 1, Math.PI / 2), win(4.67, 4.2, -1, Math.PI / 2), win(-4.67, 4.2, -1, Math.PI / 2), win(0, 2.1, -3.52, 0),
  ])
}
export const CHALET_R = 5.8 // the footprint the model is drawn at: a lodge is the same house made bigger, a hut made smaller

// ---------- power lines ----------
const POLE_H = 8.6, ARMS = [-1.05, 0, 1.05]
function poleGeo() {
  return mergeGeometries([
    cyl(0.12, 0.17, 10, OLD, 0, 4, 0), box(2.5, 0.14, 0.14, OLD, 0, POLE_H - 0.3, 0), box(2.5, 0.07, 0.17, SNOW, 0, POLE_H - 0.2, 0),
    ...ARMS.map((x) => cyl(0.05, 0.07, 0.3, [0.5, 0.6, 0.55], x, POLE_H - 0.1, 0)),
  ])
}
// A steel pylon for a main line: four legs leaning in to a waist, a mast, three arms. 26 m to the top wire.
const PYLON_H = 24, PYLON_ARMS = [-5.2, 0, 5.2]
function pylonGeo() {
  const parts = []
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(box(0.22, 15.4, 0.22, STEEL, sx * 1.75, 7.2, sz * 1.75, sz * 0.165, 0, -sx * 0.165))
  for (const y of [3.2, 7.5, 11.5]) { const w = 2 * (3 - y * 0.17); parts.push(box(w, 0.12, 0.12, STEEL, 0, y, w / 2), box(w, 0.12, 0.12, STEEL, 0, y, -w / 2), box(0.12, 0.12, w, STEEL, w / 2, y, 0), box(0.12, 0.12, w, STEEL, -w / 2, y, 0)) }
  parts.push(box(0.9, 12.5, 0.9, STEEL, 0, 20, 0), box(11.6, 0.3, 0.5, STEEL, 0, PYLON_H + 0.6, 0), box(7, 0.25, 0.4, STEEL, 0, PYLON_H - 4, 0))
  for (const x of PYLON_ARMS) parts.push(cyl(0.09, 0.09, 1.2, [0.5, 0.6, 0.55], x, PYLON_H, 0))
  return mergeGeometries(parts)
}
// straight pieces of wire from a list of points: [x, y, z, x, y, z, ...]
function wires(points, mat) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3))
  const m = new THREE.LineSegments(g, mat)
  m.frustumCulled = false
  return m
}

export class Lifts {
  constructor(scene) {
    this.group = new THREE.Group()
    scene.add(this.group)
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.08 })
    const planks = tex('planks', { color: true }), stone = tex('stone', { color: true })
    this.mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uPlanks: { value: planks }, uStone: { value: stone }, uNight: this.night })
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aTuv; attribute float aTex; varying vec2 vTuv; varying float vTex;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTuv = aTuv; vTex = aTex;')
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNight; uniform sampler2D uPlanks; uniform sampler2D uStone; varying vec2 vTuv; varying float vTex;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          if (vTex > 0.5) {
            vec3 t = vTex > 1.5 ? texture2D(uStone, vTuv).rgb * 0.9 : texture2D(uPlanks, vTuv).rgb * (0.55 + 2.2 * diffuseColor.g);
            diffuseColor.rgb = t;
          }`)
        // windows and lamps, anything painted brighter than white, shine once it gets dark
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nif (max(vColor.r, max(vColor.g, vColor.b)) > 1.2) totalEmissiveRadiance += vColor.rgb * uNight;')
    }
    this.night = { value: 0 } // 0 by day .. 1 in the dark
    this.wire = new THREE.LineBasicMaterial({ color: 0x14171a })
    this.geos = new Map() // made once, shared by every lift of a kind
    this.made = new Map()
    this.tmp = new THREE.Object3D()
    this.color = new THREE.Color()
    this.time = 0
  }
  geo(key, make) {
    if (!this.geos.has(key)) this.geos.set(key, make())
    return this.geos.get(key)
  }
  many(geo, n, parent) {
    const m = new THREE.InstancedMesh(geo, this.mat, Math.max(1, n))
    m.count = n
    m.frustumCulled = false
    m.castShadow = m.receiveShadow = true
    parent.add(m)
    return m
  }
  rebuild(cfg) {
    for (const u of this.made.values()) this.drop(u)
    this.made.clear()
    this.cfg = cfg
    this.at = null
  }
  drop(u) {
    this.group.remove(u.group)
    u.group.traverse((o) => { if (o.isLineSegments || o.userData.own) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose() })
  }
  update(px, pz) {
    const r = this.cfg?.resort
    if (!r?.lifts || (this.at && Math.hypot(px - this.at.x, pz - this.at.z) < 120)) return
    this.at = { x: px, z: pz }
    const far = (pts) => {
      let d = Infinity
      for (const p of pts) d = Math.min(d, Math.hypot(p.x - px, p.z - pz))
      return d
    }
    const units = [...r.lifts.map((l, i) => ['l' + i, l.pts, () => this.lift(l, i)]), ...r.power.map((p, i) => ['p' + i, p.pts, () => this.power(p)]), ['c', r.chalets, () => this.chalets(r.chalets)]]
    for (const [key, pts, make] of units) {
      const d = far(pts), have = this.made.get(key)
      if (have && d > GONE) { this.drop(have); this.made.delete(key) }
      else if (!have && d < SEE && pts.length) { const u = make(); this.group.add(u.group); this.made.set(key, u) }
    }
  }
  place(m, i, x, y, z, turn, sx = 1, sy = 1, sz = 1) {
    const o = this.tmp
    o.position.set(x, y, z)
    o.rotation.set(0, turn, 0)
    o.scale.set(sx, sy, sz)
    o.updateMatrix()
    m.setMatrixAt(i, o.matrix)
  }
  lift(l, n) {
    const c = this.cfg, sp = l.spec, group = new THREE.Group(), { cable, towers } = standLift(l, c), tint = TINTS[n % TINTS.length]
    const G = (q) => heightAt(q.x, q.z, c), turn = (q) => Math.atan2(q.ux, q.uz)
    const unit = { group, lift: l, cable }
    if (l.type === 'carpet') {
      // a moving belt on the snow, between two low kerbs
      const pos = [], idx = []
      cable.forEach((q, i) => {
        for (const [s, up] of [[-0.75, 0.3], [-0.6, 0.02], [0.6, 0.02], [0.75, 0.3]]) pos.push(q.x - q.uz * s, q.y + up, q.z + q.ux * s)
        if (i) for (let k = 0; k < 3; k++) { const o = (i - 1) * 4 + k; idx.push(o, o + 4, o + 1, o + 1, o + 4, o + 5) }
      })
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3))
      g.setIndex(idx)
      g.computeVertexNormals()
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x1b1e22, roughness: 0.9, side: THREE.DoubleSide }))
      m.userData.own = true
      m.receiveShadow = true
      group.add(m)
    } else {
      const poles = this.many(this.geo('pole', () => cyl(0.24, 0.3, 1, STEEL, 0, 0.5, 0)), towers.length, group), heads = this.many(this.geo('head ' + l.type, () => headGeo(sp)), towers.length, group), w = sp.tower / 0.3
      towers.forEach((t, i) => {
        this.place(poles, i, t.x, t.g - 0.6, t.z, 0, w, t.y - t.g + 0.6 + 0.6 * Math.max(0.35, sp.tower / 0.45), w)
        this.place(heads, i, t.x, t.y, t.z, turn(t))
      })
      // the two cables, and the turn round the wheel at each end
      const line = [], half = sp.gauge / 2
      for (const s of [-1, 1]) for (let i = 1; i < cable.length; i++) {
        const a = cable[i - 1], b = cable[i]
        line.push(a.x - a.uz * half * s, a.y, a.z + a.ux * half * s, b.x - b.uz * half * s, b.y, b.z + b.ux * half * s)
      }
      for (const q of [cable[0], cable[cable.length - 1]]) line.push(q.x - q.uz * half, q.y, q.z + q.ux * half, q.x + q.uz * half, q.y, q.z - q.ux * half)
      group.add(wires(line, this.wire))
      unit.carriers = this.many(this.geo('carrier ' + l.type, () => carrierGeo(l.type, sp)), carriersAt(l, cable, 0, () => {}), group)
      this.color.setRGB(...tint)
      for (let i = 0; i < unit.carriers.count; i++) unit.carriers.setColorAt(i, this.color)
      this.ride(unit)
    }
    // a station at each end, open towards the line
    const st = this.geo(`station ${l.type} ${n % TINTS.length}`, () => stationGeo(l.type, sp, tint)), big = l.type === 'tram' ? 1.5 : 1
    for (const [q, flip] of [[l.a, 0], [l.b, Math.PI]]) {
      const m = new THREE.Mesh(st, this.mat)
      m.position.set(q.x, G(q), q.z)
      m.rotation.y = turn(q) + flip
      m.scale.setScalar(big)
      m.castShadow = m.receiveShadow = true
      group.add(m)
    }
    return unit
  }
  // moves a lift's chairs, cabins or bars to where they are now
  ride(u) {
    const big = u.lift.type === 'tram' ? 2.3 : 1
    carriersAt(u.lift, u.cable, this.time, (i, x, y, z, ux, uz) => this.place(u.carriers, i, x, y, z, Math.atan2(ux, uz), big, big * (big > 1 ? 0.75 : 1), big))
    u.carriers.instanceMatrix.needsUpdate = true
  }
  power(p) {
    const c = this.cfg, group = new THREE.Group(), poles = this.many(p.big ? this.geo('pylon', pylonGeo) : this.geo('power', poleGeo), p.pts.length, group), line = []
    const high = p.big ? PYLON_H : POLE_H, arms = p.big ? PYLON_ARMS : ARMS
    const top = p.pts.map((q, i) => {
      const a = p.pts[Math.max(0, i - 1)], b = p.pts[Math.min(p.pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / l, uz = (b.z - a.z) / l, g = heightAt(q.x, q.z, c)
      this.place(poles, i, q.x, g, q.z, Math.atan2(ux, uz))
      return { x: q.x, y: g + high, z: q.z, ux, uz }
    })
    // three wires, sagging between the poles
    for (let i = 1; i < top.length; i++) for (const off of arms) for (let k = 0; k < 8; k++) {
      const at = (t) => {
        const a = top[i - 1], b = top[i], ox = a.uz * off * (1 - t) + b.uz * off * t, oz = -a.ux * off * (1 - t) - b.ux * off * t
        return [a.x + (b.x - a.x) * t + ox, a.y + (b.y - a.y) * t - (p.big ? 22 : 3.6) * t * (1 - t), a.z + (b.z - a.z) * t + oz]
      }
      line.push(...at(k / 8), ...at((k + 1) / 8))
    }
    group.add(wires(line, this.wire))
    return { group }
  }
  chalets(list) {
    const group = new THREE.Group(), m = this.many(this.geo('chalet', chaletGeo), list.length, group)
    list.forEach((k, i) => {
      // a real building is the same house drawn to its own footprint, with a roof no taller than a big lodge's
      this.place(m, i, k.x, heightAt(k.x, k.z, this.cfg) - SUNK, k.z, k.turn, ...houseScale(k))
    })
    return { group }
  }
  // t: seconds. Everything on a cable moves on.
  animate(t) {
    this.time = t
    for (const u of this.made.values()) if (u.carriers) this.ride(u)
  }
}
