import * as THREE from 'three'
import { heightAt } from './terrain.js'

// Persistent ribbon of snow tracks: a ring buffer of quads in world space, so your line stays on the slope.
export class Tracks {
  constructor(parent, { segments = 1600, color = 0x6f86a6, opacity = 0.6 } = {}) {
    this.n = segments
    this.pos = new Float32Array(segments * 4 * 3)
    const nor = new Float32Array(segments * 4 * 3)
    for (let i = 1; i < nor.length; i += 3) nor[i] = 1
    const idx = new Uint32Array(segments * 6)
    for (let s = 0; s < segments; s++) idx.set([s * 4, s * 4 + 1, s * 4 + 2, s * 4 + 1, s * 4 + 3, s * 4 + 2], s * 6)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setIndex(new THREE.BufferAttribute(idx, 1))
    this.mat = new THREE.MeshLambertMaterial({ color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
    this.mesh = new THREE.Mesh(g, this.mat)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    parent.add(this.mesh)
    this.head = 0
    this.prev = null
    this.written = 0
  }

  clear() {
    this.pos.fill(0)
    this.head = 0
    this.prev = null
    this.written = 0
    this.mesh.geometry.attributes.position.needsUpdate = true
  }

  // end the current line (e.g. while airborne) so jumps leave a gap
  lift() {
    this.prev = null
  }

  add(x, z, rx, rz, hw, cfg) {
    const lx = x - rx * hw, lz = z - rz * hw, qx = x + rx * hw, qz = z + rz * hw
    const cur = [lx, heightAt(lx, lz, cfg) + 0.12, lz, qx, heightAt(qx, qz, cfg) + 0.12, qz, x, z]
    const prev = this.prev
    if (!prev) {
      this.prev = cur
      return
    }
    if (Math.hypot(x - prev[6], z - prev[7]) < 0.5) return
    this.pos.set([prev[0], prev[1], prev[2], prev[3], prev[4], prev[5], cur[0], cur[1], cur[2], cur[3], cur[4], cur[5]], this.head * 12)
    this.head = (this.head + 1) % this.n
    this.written = Math.min(this.n, this.written + 1)
    this.prev = cur
    this.mesh.geometry.attributes.position.needsUpdate = true
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mat.dispose()
  }
}
