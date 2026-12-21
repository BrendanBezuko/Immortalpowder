import * as THREE from 'three'
import { heightAt } from './terrain.js'

const SHOUTS = ['Yeeew!', 'Send it!', 'Hoooo!', 'Sick!', 'Look at that line!', 'Stomped it!', 'Pow day!']
const OOPS = ['Ohhh!', 'You okay?!', 'Tree!', 'Yard sale!', 'Brutal!']

export class Crew {
  constructor(scene) {
    this.group = new THREE.Group()
    scene.add(this.group)
    this.riders = []
    this.t = 0
    this.nextIdle = 8
  }

  rebuild(cfg) {
    this.cfg = cfg
    for (const r of this.riders) this.group.remove(r.mesh)
    this.riders = []
    for (let i = 0; i < cfg.crewCount; i++) {
      const g = new THREE.Group()
      const jacket = new THREE.Color(cfg.crewColor).offsetHSL((i * 0.11) % 1, 0, 0)
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.35), new THREE.MeshLambertMaterial({ color: jacket }))
      body.position.y = 1.15
      const legs = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.3), new THREE.MeshLambertMaterial({ color: 0x23304a }))
      legs.position.y = 0.45
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshLambertMaterial({ color: 0xe8b894 }))
      head.position.y = 1.85
      const hat = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: jacket }))
      hat.position.y = 1.9
      const board = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 1.5), new THREE.MeshLambertMaterial({ color: new THREE.Color(0x222222).offsetHSL(i * 0.17, 0.7, 0.35) }))
      board.position.y = 0.05
      g.add(body, legs, head, hat, board)
      this.group.add(g)
      this.riders.push({ mesh: g, ox: (i - (cfg.crewCount - 1) / 2) * 8 + (i % 2 ? 3 : -3), oz: i % 2 ? 14 : -12 - i * 3, phase: i * 2.1, pitch: 1 + i * 0.12 })
    }
  }

  reset(p) {
    this.riders.forEach((r) => {
      r.mesh.position.set(p.x + r.ox, heightAt(p.x + r.ox, p.z + r.oz, this.cfg), p.z + r.oz)
    })
  }

  // returns {text, pitch} when a rider speaks
  shout(kind) {
    if (!this.riders.length) return null
    const r = this.riders[Math.floor(Math.random() * this.riders.length)]
    const list = kind === 'oops' ? OOPS : SHOUTS
    return { text: list[Math.floor(Math.random() * list.length)], pitch: r.pitch * (kind === 'oops' ? 0.9 : 1) }
  }

  update(p, dt) {
    this.t += dt
    for (const r of this.riders) {
      const tx = p.x + r.ox + Math.sin(this.t * 0.35 + r.phase) * 5
      const tz = p.z + r.oz + Math.sin(this.t * 0.5 + r.phase) * 4
      const m = r.mesh
      const px = m.position.x, pz = m.position.z
      const k = Math.min(1, 1.6 * dt)
      m.position.x += (tx - px) * k
      m.position.z += (tz - pz) * k
      m.position.y = heightAt(m.position.x, m.position.z, this.cfg)
      const dx = m.position.x - px, dz = m.position.z - pz
      if (dx * dx + dz * dz > 1e-6) m.rotation.y = Math.atan2(-dx, -dz)
      m.rotation.z = Math.sin(this.t * 1.7 + r.phase) * 0.15
    }
  }

  // occasional unprompted hollers while the player is moving fast
  idle(dt, speed) {
    if (!this.riders.length || this.cfg.crewChatter <= 0) return null
    this.nextIdle -= dt * (speed > 8 ? 1 : 0.2)
    if (this.nextIdle > 0) return null
    this.nextIdle = (6 + Math.random() * 10) / this.cfg.crewChatter
    return this.shout('cheer')
  }
}
