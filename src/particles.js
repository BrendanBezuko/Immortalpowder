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

const FLAKES = 900
const BOX = 60

export class Snowfall {
  constructor(scene) {
    this.pos = new Float32Array(FLAKES * 3)
    for (let i = 0; i < FLAKES; i++) this.pos.set([(Math.random() - 0.5) * BOX, Math.random() * 30, (Math.random() - 0.5) * BOX], i * 3)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.18, transparent: true, opacity: 0.8, depthWrite: false }))
    this.points.frustumCulled = false
    scene.add(this.points)
  }

  update(dt, cam, amount) {
    this.points.visible = amount > 0
    this.points.geometry.setDrawRange(0, Math.floor(FLAKES * amount))
    const p = this.pos
    for (let i = 0; i < FLAKES; i++) {
      p[i * 3 + 1] -= (2.5 + (i % 5) * 0.3) * dt
      p[i * 3] += Math.sin(i + performance.now() * 0.0004) * 0.4 * dt
      // wrap into a box centred on the camera
      for (const [k, c] of [[0, cam.x], [2, cam.z]]) {
        const d = p[i * 3 + k] - c
        if (d > BOX / 2) p[i * 3 + k] -= BOX
        else if (d < -BOX / 2) p[i * 3 + k] += BOX
      }
      if (p[i * 3 + 1] < cam.y - 8) p[i * 3 + 1] = cam.y + 22
      else if (p[i * 3 + 1] > cam.y + 24) p[i * 3 + 1] = cam.y - 6
    }
    this.points.geometry.attributes.position.needsUpdate = true
  }
}
