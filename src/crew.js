import * as THREE from 'three'
import { heightAt, gradAt, treeHit, rockHit } from './terrain.js'
import { makeRider } from './models.js'
import { Tracks } from './tracks.js'
import { snowFx, trackShape } from './snow.js'
import { createPlayer, stepPlayer, wrapPi, STOP_YAW } from './physics.js'

const SHOUTS = ['Yeeew!', 'Send it!', 'Hoooo!', 'Sick!', 'Look at that line!', 'Stomped it!', 'Pow day!']
const OOPS = ['Ohhh!', 'You okay?!', 'Tree!', 'Yard sale!', 'Brutal!']
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

// Crew are AI riders running the exact same physics as the player: they carve, skid, jump cliffs,
// butter-free but stylish (occasional 180s and grabs), dodge trees and rocks, and can wipe out.
export class Crew {
  constructor(scene) {
    this.group = new THREE.Group()
    scene.add(this.group)
    this.riders = []
    this.t = 0
    this.nextIdle = 8
    this.powder = null
  }

  rebuild(cfg) {
    this.cfg = cfg
    for (const r of this.riders) {
      this.group.remove(r.mesh)
      r.tracks.dispose()
    }
    this.riders = []
    for (let i = 0; i < cfg.crewCount; i++) {
      const g = makeRider(new THREE.Color(cfg.crewColor).offsetHSL((i * 0.11) % 1, 0, 0), new THREE.Color(0x222222).offsetHSL(i * 0.17, 0.7, 0.35), i)
      this.group.add(g)
      this.riders.push({
        mesh: g,
        p: createPlayer(cfg),
        tracks: new Tracks(this.group, { segments: 700, opacity: 0.9 }),
        side: (i - (cfg.crewCount - 1) / 2) * 8 + (i % 2 ? 3 : -3),
        along: i % 2 ? -14 : 12 + i * 3,
        pitch: 1 + i * 0.12,
        trick: 0, grabber: false, wasAir: false, phase: i * 2.1,
      })
    }
  }

  frame(P) {
    const { gx, gz } = gradAt(P.x, P.z, this.cfg)
    const gl = Math.hypot(gx, gz) || 1
    const f = { x: -gx / gl, z: -gz / gl }
    return { f, r: { x: -f.z, z: f.x } }
  }

  place(r, P, extraAhead = 0) {
    const { f, r: rr } = this.frame(P)
    const a = r.along + extraAhead
    const p = r.p
    p.x = P.x + f.x * a + rr.x * r.side
    p.z = P.z + f.z * a + rr.z * r.side
    p.y = heightAt(p.x, p.z, this.cfg)
    p.vx = P.vx; p.vz = P.vz; p.vy = 0
    p.h = Math.atan2(f.x, -f.z)
    p.grounded = true
    p.crashT = 0; p.edge = 0
    r.tracks.clear()
  }

  reset(P) {
    this.riders.forEach((r) => this.place(r, P))
  }

  shout(kind) {
    if (!this.riders.length) return null
    const r = this.riders[Math.floor(Math.random() * this.riders.length)]
    const list = kind === 'oops' ? OOPS : SHOUTS
    return { text: list[Math.floor(Math.random() * list.length)], pitch: r.pitch * (kind === 'oops' ? 0.9 : 1) }
  }

  ai(r, P, fr) {
    const p = r.p, cfg = this.cfg
    const input = {}
    const sp = Math.hypot(p.vx, p.vz)
    if (p.grounded) {
      const { gx, gz } = gradAt(p.x, p.z, cfg)
      const gl = Math.hypot(gx, gz) || 1
      const dd = { x: -gx / gl, z: -gz / gl }
      const rr = { x: -dd.z, z: dd.x }
      const tx = P.x + fr.f.x * r.along + fr.r.x * r.side + Math.sin(this.t * 0.4 + r.phase) * 3 * rr.x
      const tz = P.z + fr.f.z * r.along + fr.r.z * r.side + Math.sin(this.t * 0.4 + r.phase) * 3 * rr.z
      const lateral = clamp(((tx - p.x) * rr.x + (tz - p.z) * rr.z) * 0.07, -1.1, 1.1)
      const dx = dd.x + rr.x * lateral, dz = dd.z + rr.z * lateral
      const want = Math.atan2(dx, -dz) + Math.sin(this.t * 0.9 + r.phase) * 0.18 // lazy S-turns
      let steer = clamp(wrapPi(want - p.h) * 2.4, -1, 1)

      // look ahead for trees and rocks
      const vx = sp > 1 ? p.vx / sp : Math.sin(p.h), vz = sp > 1 ? p.vz / sp : -Math.cos(p.h)
      for (const d of [5, 9, 14]) {
        const qx = p.x + vx * d, qz = p.z + vz * d
        const hit = treeHit(qx, qz, 1.5, cfg) || rockHit(qx, qz, 1.6, cfg)
        if (hit) {
          const side = (hit.x - p.x) * Math.cos(p.h) + (hit.z - p.z) * Math.sin(p.h)
          steer = side > 0 ? -1 : 1
          break
        }
      }
      input.steer = steer
      const alongRel = (p.x - P.x) * fr.f.x + (p.z - P.z) * fr.f.z - r.along
      if (alongRel > 7) input.brake = true
      else if (alongRel < -9) input.tuck = true
    } else {
      // in the air: sometimes a 180 and a grab
      if (r.trick && Math.abs(p.spin) < Math.PI - 0.5) {
        if (r.trick > 0) input.spinR = true
        else input.spinL = true
      }
      if (r.grabber) input.jumpHeld = true
    }
    return input
  }

  update(P, dt) {
    this.t += dt
    if (!this.riders.length) return
    const fr = this.frame(P)
    const cfg = this.cfg
    for (const r of this.riders) {
      const p = r.p
      if (!Number.isFinite(p.x + p.y + p.z) || Math.hypot(p.x - P.x, p.z - P.z) > 120 || p.y < heightAt(p.x, p.z, cfg) - 60) this.place(r, P, 18)
      const wasAir = !p.grounded
      const events = stepPlayer(p, this.ai(r, P, fr), cfg, dt)
      for (const ev of events) {
        if (ev.type === 'launch') {
          r.trick = Math.random() < 0.35 ? (Math.random() < 0.5 ? 1 : -1) : 0
          r.grabber = Math.random() < 0.5
        } else if (ev.type === 'land' && ev.airTime > 0.4) this.powder?.burst(p.x, p.y, p.z, Math.min(1, ev.impact / 18))
      }
      void wasAir

      // pose + place the mesh from the physics state
      const m = r.mesh
      const sp = Math.hypot(p.vx, p.vz)
      const { gx, gz } = gradAt(p.x, p.z, cfg)
      const slope = p.grounded ? Math.atan(gx * Math.sin(p.h) + gz * -Math.cos(p.h)) : Math.atan2(p.vy, Math.max(1, sp)) * 0.7
      m.position.set(p.x, p.y - p.landDip * 0.5 - p.sinkD * 0.8, p.z)
      m.rotation.order = 'YXZ'
      m.rotation.set(slope * 0.85, -(p.h + (p.switch ? Math.PI : 0) + p.spin + p.yawOff + p.stop * STOP_YAW), -p.edge * 0.5 * Math.min(1, sp / 14))
      m.userData.pose(clamp(0.25 + p.landDip * 1.5 + (p.tuck ? 0.25 : 0) + (p.grounded ? 0 : 0.25) + Math.abs(p.edge) * 0.2, 0, 1), this.t, p.edge)
      if (p.crashT > 0) m.rotation.z += Math.sin(this.t * 14) * 0.15 * Math.min(1, p.crashT)
      r.tracks.mesh.visible = cfg.tracks > 0
      const shape = p.grounded ? trackShape(p.vx, p.vz, p.h + p.stop * STOP_YAW, p.edge) : null
      if (shape) r.tracks.add(p.x, p.z, shape.rx, shape.rz, shape.hw, cfg, snowFx(p.surf && p.surf.kind), Math.abs(p.edge))
      else r.tracks.lift()
      this.powder?.carve('c' + r.phase, p, dt)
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
