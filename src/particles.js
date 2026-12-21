import * as THREE from 'three'

const N = 700

export class Spray {
  constructor(scene) {
    this.pos = new Float32Array(N * 3)
    this.vel = new Float32Array(N * 3)
    this.life = new Float32Array(N)
    this.head = 0
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, transparent: true, opacity: 0.85, depthWrite: false }))
    this.points.frustumCulled = false
    scene.add(this.points)
    for (let i = 0; i < N; i++) this.pos[i * 3 + 1] = -9999
  }

  emit(x, y, z, vx, vy, vz) {
    const i = this.head
    this.head = (this.head + 1) % N
    this.pos.set([x, y, z], i * 3)
    this.vel.set([vx, vy, vz], i * 3)
    this.life[i] = 0.6 + Math.random() * 0.5
  }

  update(dt) {
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) continue
      this.life[i] -= dt
      if (this.life[i] <= 0) {
        this.pos[i * 3 + 1] = -9999
        continue
      }
      this.vel[i * 3 + 1] -= 9 * dt
      this.pos[i * 3] += this.vel[i * 3] * dt
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
    }
    this.points.geometry.attributes.position.needsUpdate = true
  }
}
