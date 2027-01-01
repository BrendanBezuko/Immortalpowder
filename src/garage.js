import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { SLED, createSled, stepSled, sledExit, sledKeys } from './sled.js'
import { HELI, createHeli, stepHeli, heliExit, heliKeys, autopilot, summitNear } from './heli.js'

// The snow sled and the helicopter: called to you with a key, driven in place of the rider, and left standing where you
// get off. How they move is in sled.js and heli.js; here is what you see of them, and the view from them.
// The models are made by scripts/blender/machines.py; they are only loaded when one is first called.
const MAKE = { sled: createSled, heli: createHeli }, LOW = { sled: SLED.ride, heli: HELI.skid }
const eye = new THREE.Vector3(), aim = new THREE.Vector3()

export class Garage {
  constructor(scene, base = import.meta.env.BASE_URL + 'models/machines/') {
    Object.assign(this, { scene, base, on: null, inside: { sled: true, heli: false }, at: {}, show: {}, auto: null, dip: 0, swing: null })
  }
  get machine() { return this.on && this.at[this.on] }
  // everything goes back: another mountain, another run
  clear() {
    this.on = this.auto = null
    this.at = {}
    for (const o of Object.values(this.show)) o.visible = false
  }
  async load(kind) {
    if (this.show[kind]) return
    const root = this.show[kind] = new THREE.Group() // at once, so that it is asked for only once
    this.scene.add(root)
    try {
      const { scene } = await new GLTFLoader().loadAsync(this.base + kind + '.glb')
      scene.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true })
      root.add(scene)
      root.userData.part = (n) => scene.getObjectByName(n)
    } catch (e) { // it still drives; you just do not see it
      console.warn('no model of the ' + kind, e)
    }
  }
  // brings one to where the rider is and gets on
  board(kind, p, cfg) {
    this.load(kind)
    const old = this.machine
    this.on = kind
    this.auto = null
    this.swing = null
    this.at[kind] = MAKE[kind](cfg, { x: p.x, z: p.z, h: old ? old.h : p.h })
  }
  // where and how fast the rider is after getting off
  leave(cfg) {
    const s = this.machine, heli = this.on === 'heli'
    const to = heli ? heliExit(s, cfg) : { ...sledExit(s, cfg), vx: 0, vy: 0, vz: 0, h: s.h, air: false }
    if (!heli) { s.parked = true; s.vx = s.vy = s.vz = 0 }
    // left up in the air, it is flown away by itself, and is there again when it is called
    if (heli && to.air) { this.away = { vx: s.vx, vz: s.vz, t: 0 } }
    this.on = this.auto = null
    return to
  }
  toTop(cfg) {
    const s = this.machine
    if (this.on !== 'heli') return null
    const top = summitNear(s.x, s.z, cfg, 1000)
    return (this.auto = top)
  }
  step(input, cfg, dt) {
    const s = this.machine
    if (this.on === 'sled') return stepSled(s, sledKeys(input), cfg, dt)
    let keys = heliKeys(input)
    if (keys.forward || keys.turn || keys.lift) this.auto = null // your hands on the stick: it is yours again
    if (this.auto) {
      keys = autopilot(s, this.auto, cfg)
      if (s.grounded && Math.hypot(this.auto.x - s.x, this.auto.z - s.z) < 9) { this.auto = null; return [{ type: 'arrived' }] }
    }
    return stepHeli(s, keys, cfg, dt)
  }
  // puts the models where the machines are
  draw(dt) {
    const gone = this.away, h = this.at.heli
    if (gone && h && this.on !== 'heli') {
      gone.t += dt
      const v = 8 + gone.t * 6
      h.vx += (Math.sin(h.h) * v - h.vx) * dt; h.vz += (-Math.cos(h.h) * v - h.vz) * dt
      h.x += h.vx * dt; h.z += h.vz * dt; h.y += 7 * dt; h.rotorA += 50 * dt; h.tailA += 70 * dt
      h.pitch += (-0.2 - h.pitch) * dt; h.roll *= Math.exp(-dt)
      if (gone.t > 30) { delete this.at.heli; this.away = null }
    } else this.away = null
    for (const kind of Object.keys(this.show)) {
      const s = this.at[kind], root = this.show[kind]
      root.visible = !!s && !(this.on === kind && kind === 'heli' && this.inside.heli)
      if (!s) continue
      root.position.set(s.x, s.y - LOW[kind], s.z)
      root.rotation.set(s.pitch, -s.h, kind === 'heli' ? -s.roll : s.roll, 'YXZ')
      const part = root.userData.part
      if (!part) continue
      if (kind === 'sled') {
        for (const n of ['ski_l', 'ski_r', 'bars']) { const o = part(n); if (o) o.rotation.y = -s.skiTurn * (n === 'bars' ? 0.45 : 0.4) }
        const belt = part('track')
        if (belt) belt.position.y = 0.21 + Math.sin(s.track * 9) * 0.006 * Math.min(1, Math.abs(s.trackV) / 6)
      } else {
        const r = part('rotor'), q = part('tail_rotor')
        if (r) r.rotation.y = s.rotorA
        if (q) q.rotation.x = s.tailA
      }
    }
  }
  // the view: from the seat, or from behind, kept out of the snow. ground: how high it is somewhere
  look(camera, ground, dt) {
    const s = this.machine, heli = this.on === 'heli', fx = Math.sin(s.h), fz = -Math.cos(s.h)
    if (this.inside[this.on]) {
      // your head is fixed to the machine: on a side hill it leans over with it
      const root = this.show[this.on]
      camera.position.copy(eye.set(heli ? 0.36 : 0, heli ? 1.95 : 1.48, heli ? -2.2 : 0.42).applyQuaternion(root.quaternion).add(root.position))
      camera.rotation.set(s.pitch * 0.85 - (heli ? 0.06 : 0.17), -s.h, (heli ? -s.roll : s.roll) * 0.8, 'YXZ')
      return
    }
    const back = heli ? 17 : 6.2, up = heli ? 5.2 : 2.5
    // it swings round after the machine a little late, so that you see it turn
    this.swing = this.swing == null ? s.h : this.swing + Math.atan2(Math.sin(s.h - this.swing), Math.cos(s.h - this.swing)) * (1 - Math.exp(-(heli ? 2.6 : 4.5) * dt))
    const bx = Math.sin(this.swing), bz = -Math.cos(this.swing)
    eye.set(s.x - bx * back, s.y + up, s.z - bz * back)
    eye.y = Math.max(eye.y, ground(eye.x, eye.z) + 1.2, ground(s.x - bx * back * 0.5, s.z - bz * back * 0.5) + 1.6)
    camera.position.copy(eye)
    camera.lookAt(aim.set(s.x + fx * (heli ? 9 : 4), s.y + (heli ? 1.2 : 0.9), s.z + fz * (heli ? 9 : 4)))
  }
  // snow thrown up by the track, or blown away by the rotor
  spray(powder, ground, dt) {
    const s = this.machine, r = Math.random
    if (this.on === 'sled') {
      const v = Math.abs(s.trackV), soft = 1 - (s.surf?.hard ?? 0.5)
      if (!s.grounded || (v < 1 && s.throttle < 0.1)) return
      const fx = Math.sin(s.h), fz = -Math.cos(s.h), way = Math.sign(s.trackV || 1)
      for (let n = powder.count('sled', (20 + 150 * s.throttle) * Math.min(1, 0.3 + v / 14) * (0.25 + soft), dt); n > 0; n--) {
        const side = (r() - 0.5) * 0.45, k = (2 + 5 * s.throttle) * (0.5 + r())
        powder.emit(s.x - fx * 1.5 * way + Math.cos(s.h) * side, s.y - 0.3, s.z - fz * 1.5 * way + Math.sin(s.h) * side, s.vx * 0.55 - fx * k * way + (r() - 0.5) * 2, 1.2 + r() * (1.5 + 3.5 * s.throttle), s.vz * 0.55 - fz * k * way + (r() - 0.5) * 2, { life: 0.7 + r() * 0.8, s0: 0.25, s1: 1.1 + soft, alpha: 0.55 })
      }
    } else if (s.alt < 14 && s.rotor > 0.4) {
      for (let n = powder.count('wash', 130 * s.wash, dt); n > 0; n--) {
        const a = r() * 6.283, d = 2.5 + r() * 4, v = 7 + 9 * r(), x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d
        powder.emit(x, ground(x, z) + 0.15, z, Math.cos(a) * v + s.vx * 0.3, 0.6 + r() * 2.4, Math.sin(a) * v + s.vz * 0.3, { life: 0.9 + r() * 0.9, s0: 0.5, s1: 3, alpha: 0.4 * s.wash, grav: 1.5 })
      }
    }
  }
  // where the keys act, for the help on the screen
  get keys() {
    return !this.on ? null : this.on === 'sled' ? 'sled' : 'heli'
  }
}
