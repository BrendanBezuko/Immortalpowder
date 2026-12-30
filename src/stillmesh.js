import * as THREE from 'three'
import { stillOf, stillAt, frozenOf, BELOW } from './still.js'

// The open water of a real mountain: every unfrozen lake and the sea, out to the edge of the map. Flat sheets cover it all,
// and round you lies one fine patch in which the waves really move. Both read the shore from one small map, the same one
// the ground and the physics go by. Frozen lakes are snow, so the ground itself draws those.
const SIDE = 176, FINE = 132, STEP = 4 // metres across the patch, squares along its side, metres it moves on at a time

// Rows of squares joined into long strips: a lake of any shape in as few triangles as that allows.
export function sheet(dem, k) {
  const s = stillOf(dem), n = dem.size, pos = [], idx = [], wet = (o) => s.who[o] === k && s.dist[o] > -1.5 * dem.res
  const X = (i) => (i - dem.px0) * dem.res, Z = (j) => (j - dem.pz0) * dem.res
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const on = (q) => { const o = j * n + q; return wet(o) || wet(o + 1) || wet(o + n) || wet(o + n + 1) }
    if (!on(i)) continue
    const from = i
    while (i < n - 1 && on(i)) i++
    const o = pos.length / 3
    pos.push(X(from), 0, Z(j), X(i), 0, Z(j), X(from), 0, Z(j + 1), X(i), 0, Z(j + 1))
    idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3)
  }
  return { pos, idx }
}

export class StillWater {
  constructor(scene, material) {
    this.group = new THREE.Group()
    scene.add(this.group)
    const none = new THREE.DataTexture(new Float32Array([-99, 0]), 1, 1, THREE.RGFormat, THREE.FloatType)
    this.u = { uShore: { value: none }, uShoreAt: { value: new THREE.Vector4(0, 0, 1, 1) }, uPatch: { value: new THREE.Vector4(1, 1, 0, 0) }, uPatchY: { value: 0 } }
    this.flat = material(this.u)
    this.fine = material(this.u)
    this.fine.defines = { ...this.fine.defines, PATCH: '' }
    this.patch = new THREE.Mesh(new THREE.PlaneGeometry(SIDE, SIDE, FINE, FINE).rotateX(-Math.PI / 2), this.fine)
    this.patch.frustumCulled = false
    this.patch.receiveShadow = true
    this.patch.visible = false
    this.group.add(this.patch)
    this.sheets = []
  }
  rebuild(cfg) {
    this.cfg = cfg
    this.patch.visible = false
    this.u.uPatch.value.set(1, 1, 0, 0)
    for (const m of this.sheets) { this.group.remove(m); m.geometry.dispose() }
    this.sheets = []
    const dem = cfg.dem, s = dem && stillOf(dem)
    if (!s || s.none) return
    if (this.dem !== dem) {
      this.dem = dem
      const n = dem.size, px = new Uint16Array(n * n * 2), half = THREE.DataUtils.toHalfFloat, sea = half(1)
      for (let o = 0; o < n * n; o++) { px[o * 2] = half(Math.max(-200, Math.min(200, s.dist[o]))); px[o * 2 + 1] = s.lakes[s.who[o]]?.sea ? sea : 0 }
      this.u.uShore.value.dispose()
      const t = (this.u.uShore.value = new THREE.DataTexture(px, n, n, THREE.RGFormat, THREE.HalfFloatType))
      t.magFilter = t.minFilter = THREE.LinearFilter
      t.needsUpdate = true
      const k = 1 / (n * dem.res)
      this.u.uShoreAt.value.set((-0.5 - dem.px0) * dem.res, (-0.5 - dem.pz0) * dem.res, k, k)
    }
    for (let k = 1; k < s.lakes.length; k++) {
      if (!s.lakes[k].area || frozenOf(k, cfg)) continue
      const { pos, idx } = sheet(dem, k)
      if (!idx.length) continue
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3))
      g.setIndex(idx)
      const m = new THREE.Mesh(g, this.flat)
      m.position.y = s.lakes[k].level * (cfg.relief ?? 1) - BELOW + 0.08
      this.sheets.push(m)
      this.group.add(m)
    }
  }
  update(px, pz) {
    if (!this.sheets.length) return
    // the open water nearest to you, if there is any about
    let best = null
    for (const [a, r] of [[0, 0], [0, 40], [1.57, 40], [3.14, 40], [4.71, 40], [0.78, 80], [2.36, 80], [3.93, 80], [5.5, 80]]) {
      const s = stillAt(px + Math.cos(a) * r, pz + Math.sin(a) * r, this.cfg)
      if (s && !s.frozen && s.in > -45 && (!best || s.in - r > best.in - best.r)) best = { ...s, r }
    }
    this.patch.visible = !!best
    if (!best) return void this.u.uPatch.value.set(1, 1, 0, 0)
    const x = Math.round(px / STEP) * STEP, z = Math.round(pz / STEP) * STEP, h = SIDE / 2
    this.patch.position.set(x, best.y + 0.08, z)
    this.u.uPatch.value.set(x - h, z - h, x + h, z + h)
    this.u.uPatchY.value = best.y + 0.08
  }
}
