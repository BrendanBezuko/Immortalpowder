import * as THREE from 'three'
import { heightAt } from './terrain.js'
import { makeRider } from './models.js'
import { Tracks } from './tracks.js'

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
    for (const r of this.riders) {
      this.group.remove(r.mesh)
      r.tracks.dispose()
    }
    this.riders = []
    for (let i = 0; i < cfg.crewCount; i++) {
      const g = makeRider(new THREE.Color(cfg.crewColor).offsetHSL((i * 0.11) % 1, 0, 0), new THREE.Color(0x222222).offsetHSL(i * 0.17, 0.7, 0.35))
      this.group.add(g)
      this.riders.push({ tracks: new Tracks(this.group, { segments: 700, opacity: 0.45 }), mesh: g, ox: (i - (cfg.crewCount - 1) / 2) * 8 + (i % 2 ? 3 : -3), oz: i % 2 ? 14 : -12 - i * 3, phase: i * 2.1, pitch: 1 + i * 0.12 })
    }
  }

  reset(p) {
    this.riders.forEach((r) => {
      r.mesh.position.set(p.x + r.ox, heightAt(p.x + r.ox, p.z + r.oz, this.cfg), p.z + r.oz)
      r.tracks.clear()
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
      m.rotation.z = Math.sin(this.t * 1.7 + r.phase) * 0.12
      r.tracks.mesh.visible = this.cfg.tracks > 0
      r.tracks.add(m.position.x, m.position.z, Math.cos(m.rotation.y), -Math.sin(m.rotation.y), 0.14, this.cfg)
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
