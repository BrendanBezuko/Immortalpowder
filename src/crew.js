import * as THREE from 'three'
import { ashore } from './still.js'
import { heightAt, gradAt, treeHit, rockHit } from './terrain.js'
import { solidHit } from './park.js'
import { makeRider } from './rider.js'
import { Tracks } from './tracks.js'
import { snowFx, trackShape } from './snow.js'
import { seatOf } from './seat.js'
import { createPlayer, stepPlayer, wrapPi, airLeft, startCork, corkAxisOf, STOP_YAW } from './physics.js'
import { startTumble, stepTumble } from './tumble.js'
import { planTrick, flyTrick } from './crewtricks.js'

const SHOUTS = ['Yeeew!', 'Send it!', 'Hoooo!', 'Sick!', 'Look at that line!', 'Stomped it!', 'Pow day!']
const OOPS = ['Ohhh!', 'You okay?!', 'Tree!', 'Yard sale!', 'Brutal!']
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

// Crew are AI riders running the exact same physics as the player: they carve, skid, jump cliffs,
// pop off the snow, spin, flip, cork, grab and butter (crewtricks.js), dodge trees and rocks, and can wipe out.
const Y = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3(), axis = new THREE.Vector3(), pivot = new THREE.Vector3()
const q = new THREE.Quaternion(), qInv = new THREE.Quaternion(), turnQ = new THREE.Quaternion()
export class Crew {
  constructor(scene, cut) {
    this.cut = cut // where the near snow is really cut (tracks.js)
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
      r.mesh.userData.dispose()
      r.tracks.dispose()
    }
    this.riders = []
    for (let i = 0; i < cfg.crewCount; i++) {
      const g = makeRider(new THREE.Color(cfg.crewColor).offsetHSL((i * 0.11) % 1, 0, 0), new THREE.Color(0x222222).offsetHSL(i * 0.17, 0.7, 0.35), i, cfg.crewStyle)
      this.group.add(g)
      this.riders.push({
        mesh: g,
        p: createPlayer(cfg),
        tracks: new Tracks(this.group, { segments: 700, opacity: 0.9, cut: this.cut?.at }),
        side: (i - (cfg.crewCount - 1) / 2) * 8 + (i % 2 ? 3 : -3),
        along: i % 2 ? -14 : 12 + i * 3,
        pitch: 1 + i * 0.12,
        plan: null, popIn: 3 + i * 2, hold: 0, cork: 0, butterIn: 2 + i * 1.5, butter: 0, cheer: 0, up: new THREE.Vector3(0, 1, 0), phase: i * 2.1,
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
    Object.assign(p, ashore(p.x, p.z, this.cfg)) // not out on a lake
    p.y = heightAt(p.x, p.z, this.cfg)
    p.vx = P.vx; p.vz = P.vz; p.vy = 0
    p.h = Math.atan2(f.x, -f.z)
    p.grounded = true
    p.crashT = 0; p.edge = 0
    Object.assign(p, { spin: 0, flip: 0, butter: 0, charge: 0, gvy: null, grabName: null })
    Object.assign(r, { plan: null, hold: 0, cork: 0, butter: 0 })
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

  // is the way ahead open for this many metres
  clear(p, sp, metres) {
    for (let d = 4; d < metres; d += 3) {
      const x = p.x + (p.vx / sp) * d, z = p.z + (p.vz / sp) * d
      if (treeHit(x, z, 1.4, this.cfg) || rockHit(x, z, 1.4, this.cfg)) return false
    }
    return true
  }

  // on the snow: every so often crouch and pop (sometimes wound up for a cork), or butter round a half turn or a full one
  play(r, sp, dt, input) {
    const p = r.p
    if (p.crashT > 0) {
      r.hold = r.butter = 0
      return
    }
    if (r.butter) {
      if (sp > 4 && Math.abs(p.butter) < Math.abs(r.butter) - 0.05) input[r.butter > 0 ? 'spinR' : 'spinL'] = true
      else r.butter = 0
      return
    }
    if (r.hold > 0) {
      r.hold -= dt
      if (r.hold > 0) input.jumpHeld = true
      else if (r.cork) p.wind = { kind: Math.random() < 0.4 ? 'rodeo' : 'cork', dir: r.cork, way: 1, amt: 0.3 }
      return
    }
    r.popIn -= dt
    r.butterIn -= dt
    if (r.butterIn < 0 && sp > 5 && sp < 21) {
      r.butterIn = 3 + Math.random() * 4
      r.butter = (Math.random() < 0.5 ? -1 : 1) * Math.PI * (Math.random() < 0.6 ? 1 : 2)
    } else if (r.popIn < 0 && sp > 8) {
      if (!this.clear(p, sp, sp * 1.8)) return void (r.popIn = 0.7)
      r.popIn = 3.5 + Math.random() * 5
      r.hold = 0.3 + Math.random() * 0.3
      r.cork = Math.random() < 0.4 ? (Math.random() < 0.5 ? -1 : 1) : 0
    }
  }

  ai(r, P, fr, dt) {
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
        const hit = treeHit(qx, qz, 1.5, cfg) || rockHit(qx, qz, 1.6, cfg) || solidHit(qx, qz, 1, cfg)
        if (hit) {
          const side = (hit.x - p.x) * Math.cos(p.h) + (hit.z - p.z) * Math.sin(p.h)
          steer = side > 0 ? -1 : 1
          break
        }
      }
      input.steer = steer
      this.play(r, sp, dt, input)
      const alongRel = (p.x - P.x) * fr.f.x + (p.z - P.z) * fr.f.z - r.along
      if (alongRel > 7) input.brake = true
      else if (alongRel < -9) input.tuck = true
    } else {
      return flyTrick(p, r.plan, r.plan?.grab ? airLeft(p, cfg) : 1)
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
      const events = stepPlayer(p, this.ai(r, P, fr, dt), cfg, dt)
      for (const ev of events) {
        if (ev.type === 'launch') {
          r.plan = ev.grind || p.throw || p.spin ? null : planTrick(airLeft(p, cfg))
          if (r.plan?.cork) {
            p.corkDir = r.plan.cork
            startCork(p, cfg)
          }
          r.hold = r.cork = r.butter = 0
          // off a real jump or a drop they pop on the lip, like you would
          if (!ev.pop && !ev.grind && Math.random() < 0.8 && airLeft(p, cfg) > 0.4) p.charge = 0.5
        } else if (ev.type === 'land') {
          if (ev.airTime > 0.4) this.powder?.burst(p.x, p.y, p.z, Math.min(1, ev.impact / 18))
          if (ev.clean && ev.airTime > 0.5 && Math.abs(ev.spin) + Math.abs(ev.flip) + Math.abs(ev.cork) > 3) r.cheer = 1.4 // stomped it
          r.plan = null
        }
      }

      // pose + place the mesh from the physics state
      const m = r.mesh
      const sp = Math.hypot(p.vx, p.vz)
      r.cheer = Math.max(0, r.cheer - dt)
      // square to the slope on the snow; in the air easing back towards level
      const { gx, gz } = gradAt(p.x, p.z, cfg)
      n.set(-gx, 1, -gz).normalize()
      if (!p.grounded) n.lerp(Y, 0.6)
      r.up.lerp(n, 1 - Math.exp(-(p.grounded ? 14 : 3) * dt)).normalize()
      const rel = (p.switch ? Math.PI : 0) + (p.grounded ? p.butter : p.spin) + p.yawOff + p.stop * STOP_YAW
      m.position.set(p.x, p.y - (p.grounded && !p.grind ? seatOf({ kind: p.surf?.kind, speed: sp, sink: p.sinkD }).deep : p.sinkD * 0.42), p.z)
      m.quaternion.setFromUnitVectors(Y, r.up).multiply(q.setFromAxisAngle(Y, -(p.h + rel)))
      const fx = Math.sin(p.h), fz = -Math.cos(p.h), corkA = p.cork + p.corkOff
      if (p.flip + p.flipOff || corkA) { // round the middle of the body, not the board
        pivot.copy(r.up).multiplyScalar(0.8)
        m.position.add(pivot)
        if (corkA) {
          const [f, s, u] = corkAxisOf(p)
          axis.set(fx * f - fz * s, u, fz * f + fx * s).normalize()
        }
        else axis.set(fz, 0, -fx)
        q.setFromAxisAngle(axis, corkA ? -corkA : p.flip + p.flipOff)
        m.quaternion.premultiply(q)
        m.position.sub(pivot.applyQuaternion(q))
      }
      const air = p.grounded || p.grind ? 0 : 1, turning = Math.min(1, Math.abs(p.flip) + p.cork)
      m.userData.pose({
        crouch: clamp(0.28 + p.landDip * 1.8 + p.charge * 0.9 + (p.tuck ? 0.3 : 0) + air * (0.12 + 0.4 * turning) + Math.abs(p.edge) * 0.25 + Math.abs(p.stop) * 0.2, 0, 1),
        edge: (p.edge * Math.min(1, sp / 14) - p.stop * 0.6) * (1 - air) * (p.switch ? -1 : 1),
        up: turning ? Y : axis.copy(Y).applyQuaternion(qInv.copy(m.quaternion).invert()),
        look: wrapPi(Math.PI / 2 + rel),
        grab: air ? p.grabName : null, air, t: this.t + r.phase,
        spin: air ? clamp(-(r.plan?.spin || 0) * 0.4 - p.corkDir * p.cork, -1, 1) : 0,
        cheer: r.cheer > 0 && r.cheer < 1.1 ? 1 : 0, crash: Math.min(1, p.crashT * 1.5), press: p.press * (p.switch ? -1 : 1),
      }, dt)
      if (p.fall && p.fall !== r.fell) { r.fell = p.fall; r.tumble = startTumble({ ...p.fall, tall: 1.25, mid: 0.5 }) }
      if (r.tumble && p.crashT <= 0) r.tumble = null
      if (r.tumble) { // over and over, about the middle of the body
        const T = r.tumble, hit = stepTumble(T, dt, sp, p.crashT, p.grounded)
        if (hit > 1.5) this.powder?.burst(p.x, p.y, p.z, Math.min(0.9, hit / 6))
        q.setFromAxisAngle(Y, -p.fall.h)
        q.multiply(turnQ.fromArray(T.q)).multiply(qInv.setFromAxisAngle(Y, p.fall.h))
        pivot.copy(r.up).multiplyScalar(T.mid)
        m.position.add(pivot)
        m.quaternion.premultiply(q)
        m.position.addScaledVector(Y, T.y).sub(pivot.applyQuaternion(q))
      }
      r.tracks.mesh.visible = cfg.tracks > 0
      const shape = p.grounded ? trackShape(p.vx, p.vz, p.h + p.butter + p.stop * STOP_YAW, p.edge) : null
      if (shape && !(p.surf && p.surf.deep)) r.tracks.add(p.x, p.z, shape.rx, shape.rz, shape.hw, cfg, snowFx(p.surf && p.surf.kind), Math.abs(p.edge), { side: -p.edge * 0.9 })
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
