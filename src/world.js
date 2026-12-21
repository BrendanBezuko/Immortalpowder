import * as THREE from 'three'
import { heightAt, gradAt, treesInRect } from './terrain.js'

const CHUNK = 40
const SEGS = 32
const RADIUS = 3
const TREE_CAP = 3500
const TREE_RANGE = 135

export class World {
  constructor(scene) {
    this.group = new THREE.Group()
    scene.add(this.group)
    this.chunks = new Map()
    this.cfg = null

    const trunkGeo = new THREE.CylinderGeometry(0.3, 0.45, 1.8, 6)
    trunkGeo.translate(0, 0.9, 0)
    const leafGeo = new THREE.ConeGeometry(2.3, 6.5, 8)
    leafGeo.translate(0, 3.25 + 1.4, 0)
    const capGeo = new THREE.ConeGeometry(1.35, 3.2, 8)
    capGeo.translate(0, 5.3 + 1.4, 0)
    const mk = (g, color) => {
      const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color }), TREE_CAP)
      m.count = 0
      m.frustumCulled = false
      this.group.add(m)
      return m
    }
    this.trunks = mk(trunkGeo, 0x5a4030)
    this.leaves = mk(leafGeo, 0x2f5d46)
    this.caps = mk(capGeo, 0xf2f7ff)
    this.treeCenter = null
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true })
    this.tmp = new THREE.Object3D()
  }

  rebuild(cfg) {
    for (const c of this.chunks.values()) this.disposeChunk(c)
    this.chunks.clear()
    this.cfg = cfg
    this.treeCenter = null
  }

  disposeChunk(c) {
    this.group.remove(c)
    c.geometry.dispose()
  }

  buildChunk(cx, cz) {
    const cfg = this.cfg
    const n = SEGS + 1
    const pos = new Float32Array(n * n * 3)
    const nor = new Float32Array(n * n * 3)
    const col = new Float32Array(n * n * 3)
    const snow = new THREE.Color(cfg.snowColor)
    const rock = new THREE.Color(0x6f747c)
    const c = new THREE.Color()
    let i = 0
    for (let j = 0; j < n; j++)
      for (let k = 0; k < n; k++) {
        const x = cx * CHUNK + (k / SEGS) * CHUNK
        const z = cz * CHUNK + (j / SEGS) * CHUNK
        const y = heightAt(x, z, cfg)
        const { gx, gz } = gradAt(x, z, cfg)
        const il = 1 / Math.hypot(gx, 1, gz)
        pos.set([x, y, z], i)
        nor.set([-gx * il, il, -gz * il], i)
        const steep = Math.min(1, Math.max(0, ((1 - il) - 0.2) / 0.2))
        c.copy(snow).lerp(rock, steep)
        const v = 0.95 + 0.05 * Math.sin(x * 0.7) * Math.cos(z * 0.9)
        col.set([c.r * v, c.g * v, c.b * v], i)
        i += 3
      }
    const idx = []
    for (let j = 0; j < SEGS; j++)
      for (let k = 0; k < SEGS; k++) {
        const a = j * n + k, b = a + 1, d = a + n, e = d + 1
        idx.push(a, d, b, b, d, e)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setIndex(idx)
    g.computeBoundingSphere()
    const mesh = new THREE.Mesh(g, this.mat)
    this.group.add(mesh)
    return mesh
  }

  // budget = max new chunks this frame (Infinity for the initial load)
  update(px, pz, budget = 3) {
    const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK)
    const want = []
    for (let dz = -RADIUS; dz <= RADIUS; dz++)
      for (let dx = -RADIUS; dx <= RADIUS; dx++) want.push([pcx + dx, pcz + dz, dx * dx + dz * dz])
    want.sort((a, b) => a[2] - b[2])
    let built = 0
    for (const [cx, cz] of want) {
      const key = cx + ',' + cz
      if (!this.chunks.has(key) && built < budget) {
        this.chunks.set(key, this.buildChunk(cx, cz))
        built++
      }
    }
    for (const [key, ch] of this.chunks) {
      const [cx, cz] = key.split(',').map(Number)
      if (Math.abs(cx - pcx) > RADIUS + 1 || Math.abs(cz - pcz) > RADIUS + 1) {
        this.disposeChunk(ch)
        this.chunks.delete(key)
      }
    }
    if (!this.treeCenter || Math.hypot(px - this.treeCenter.x, pz - this.treeCenter.z) > 25) this.refreshTrees(px, pz)
  }

  refreshTrees(px, pz) {
    this.treeCenter = { x: px, z: pz }
    const list = treesInRect(px - TREE_RANGE, pz - TREE_RANGE, px + TREE_RANGE, pz + TREE_RANGE, this.cfg)
    const count = Math.min(list.length, TREE_CAP)
    const o = this.tmp
    for (let i = 0; i < count; i++) {
      const t = list[i]
      o.position.set(t.x, heightAt(t.x, t.z, this.cfg) - 0.2, t.z)
      o.scale.setScalar(t.s)
      o.rotation.y = t.x * 3.1
      o.updateMatrix()
      this.trunks.setMatrixAt(i, o.matrix)
      this.leaves.setMatrixAt(i, o.matrix)
      this.caps.setMatrixAt(i, o.matrix)
    }
    for (const m of [this.trunks, this.leaves, this.caps]) {
      m.count = count
      m.instanceMatrix.needsUpdate = true
    }
  }
}
