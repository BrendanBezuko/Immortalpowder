import * as THREE from 'three'
import { snowFx } from './snow.js'

// Soft, round, size/alpha-animated particles for powder spray, snow clouds and landing bursts.
const N = 5000
const WHITE = [1, 1, 1]
const VERT = `
attribute float aSize; attribute float aAlpha; attribute vec4 aShade; varying float vA; varying vec4 vS; varying float vK;
uniform float uScale;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(0.5, -mv.z), 0.0, 220.0);
  vA = aAlpha; vS = aShade;
  vK = fract(float(gl_VertexID) * 0.6180339); // which puff this one is, and how it is turned
}`
const FRAG = `
uniform vec3 uTint; uniform sampler2D uPuff; uniform float uPuffOn; varying float vA; varying vec4 vS; varying float vK;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float soft = smoothstep(1.0, 0.0, d); soft *= soft;
  // a soft puff is a real billow of cloud (four of them, each turned its own way), not a round blob
  float an = vK * 6.2832, cs = cos(an), sn = sin(an);
  vec2 pc = mat2(cs, -sn, sn, cs) * (gl_PointCoord - 0.5) * 1.35 + 0.5;
  float cell = floor(vK * 4.0);
  vec4 puff = texture2D(uPuff, (clamp(pc, 0.02, 0.98) + vec2(mod(cell, 2.0), floor(cell * 0.5))) * 0.5);
  float billow = puff.a * smoothstep(1.0, 0.75, d) * step(abs(pc.x - 0.5), 0.48) * step(abs(pc.y - 0.5), 0.48);
  soft = mix(soft, billow * 1.25, uPuffOn);
  float a = mix(soft, smoothstep(1.0, 0.72, d), vS.a) * vA; // vS.a: 0 soft puff .. 1 solid chip
  if (a < 0.003) discard;
  gl_FragColor = vec4(uTint * vS.rgb, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export class Powder {
  constructor(scene) {
    this.pos = new Float32Array(N * 3)
    this.vel = new Float32Array(N * 3)
    this.age = new Float32Array(N).fill(1e9)
    this.life = new Float32Array(N).fill(1)
    this.s0 = new Float32Array(N); this.s1 = new Float32Array(N); this.a0 = new Float32Array(N)
    this.drag = new Float32Array(N); this.grav = new Float32Array(N)
    this.size = new Float32Array(N); this.alpha = new Float32Array(N)
    this.shade = new Float32Array(N * 4).fill(1)
    this.head = 0
    this.acc = new Map()
    for (let i = 0; i < N; i++) this.pos[i * 3 + 1] = -9999
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1))
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1))
    g.setAttribute('aShade', new THREE.BufferAttribute(this.shade, 4))
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 600 }, uTint: { value: new THREE.Color(1, 1, 1) }, uPuff: { value: null }, uPuffOn: { value: 0 } },
    })
    // billows of cloud for the soft puffs: Kenney's smoke particles (CC0). Round blobs until they are here.
    new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'textures/puffs.png', (t) => { this.mat.uniforms.uPuff.value = t; this.mat.uniforms.uPuffOn.value = 1 }, undefined, () => {})
    this.points = new THREE.Points(g, this.mat)
    this.points.frustumCulled = false
    scene.add(this.points)
  }

  setView(heightPx, fovDeg) {
    this.mat.uniforms.uScale.value = heightPx / (2 * Math.tan((fovDeg * Math.PI) / 360))
  }
  setTint(r, g, b) {
    this.mat.uniforms.uTint.value.setRGB(r, g, b)
  }

  emit(x, y, z, vx, vy, vz, { life = 0.8, s0 = 0.4, s1 = 1, alpha = 0.7, drag = 1.2, grav = 6, shade = WHITE, hard = 0 } = {}) {
    const i = this.head
    this.head = (this.head + 1) % N
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz
    this.age[i] = 0; this.life[i] = life
    this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = alpha; this.drag[i] = drag; this.grav[i] = grav
    this.shade.set([shade[0], shade[1], shade[2], hard], i * 4)
  }

  // rate-based emission: how many particles this frame, with fractional carry per key
  count(key, rate, dt) {
    const v = (this.acc.get(key) || 0) + rate * dt
    const n = Math.floor(v)
    this.acc.set(key, v - n)
    return n
  }

  // What the board throws up, by the snow it is in: a hanging plume in powder, a low fine fan on hardpack,
  // bright chips off ice, plates of crust, heavy grey gobs of slush, dirt on thin cover. Works for any rider
  // state p (player or crew). view: true for the player, who also gets powder in the face.
  carve(key, p, dt, view = false) {
    if (!p.grounded) return
    const speed = Math.hypot(p.vx, p.vz)
    if (speed < 2.5) return
    const f = snowFx(p.surf && p.surf.kind).spray
    const rx = Math.cos(p.h), rz = Math.sin(p.h)
    const side = Math.sign(p.edge) || ((p.vx * rx + p.vz * rz) >= 0 ? 1 : -1)
    const dnx = p.vx / speed, dnz = p.vz / speed
    const push = Math.abs(p.edge) + p.skid // how hard the board is working the snow
    const nSpray = this.count(key + 's', (20 + speed * 5 + p.skid * 140 + Math.abs(p.edge) * 45) * f.rate, dt)
    for (let i = 0; i < nSpray; i++) {
      const out = 2 + Math.random() * (3 + 6 * (0.3 + p.skid))
      const chip = Math.random() < f.hard // a solid piece (chip, plate, gob) rather than dust
      this.emit(
        p.x + rx * side * 0.25, p.y + 0.15, p.z + rz * side * 0.25,
        -p.vx * 0.12 + rx * side * out + (Math.random() - 0.5) * 1.2,
        (1.5 + Math.random() * (2.5 + speed * 0.12)) * f.up,
        -p.vz * 0.12 + rz * side * out + (Math.random() - 0.5) * 1.2,
        chip
          ? { life: (0.35 + Math.random() * 0.35) * f.life * 1.4, s0: 0.1 + Math.random() * 0.16 * f.size, s1: 0.08, alpha: 1, drag: 0.5, grav: f.grav * 1.1, shade: f.shade, hard: 1 }
          : { life: (0.45 + Math.random() * 0.5) * f.life, s0: 0.25 * f.size, s1: (0.8 + Math.random() * 0.5) * f.size, alpha: f.alpha, drag: 1.4, grav: f.grav, shade: f.shade, hard: 0 }
      )
    }
    // hockey stop: the whole length of the board ploughs a wall of snow out ahead of you
    const stop = Math.abs(p.stop || 0)
    if (stop > 0.15) {
      const nWall = this.count(key + 'w', stop * (60 + speed * 22) * f.rate, dt)
      for (let i = 0; i < nWall; i++) {
        const along = (Math.random() - 0.5) * 1.5, out = 2.5 + speed * (0.25 + Math.random() * 0.35)
        const chip = Math.random() < f.hard
        this.emit(
          p.x + rx * along + dnx * 0.2, p.y + 0.12, p.z + rz * along + dnz * 0.2,
          dnx * out + (Math.random() - 0.5) * 1.5, (1.2 + Math.random() * (2 + speed * 0.16)) * f.up, dnz * out + (Math.random() - 0.5) * 1.5,
          chip
            ? { life: (0.35 + Math.random() * 0.35) * f.life * 1.4, s0: 0.1 + Math.random() * 0.16 * f.size, s1: 0.08, alpha: 1, drag: 0.5, grav: f.grav * 1.1, shade: f.shade, hard: 1 }
            : { life: (0.5 + Math.random() * 0.6) * f.life, s0: 0.3 * f.size, s1: (1 + Math.random() * 0.7) * f.size, alpha: f.alpha, drag: 1.6, grav: f.grav, shade: f.shade, hard: 0 }
        )
      }
    }
    // the cloud that hangs behind you: only dry, loose snow makes one
    const nCloud = this.count(key + 'c', (speed * 1.2 + p.skid * 30) * f.cloud, dt)
    for (let i = 0; i < nCloud; i++) {
      this.emit(
        p.x - dnx * 0.6 + (Math.random() - 0.5) * 0.6, p.y + 0.25, p.z - dnz * 0.6 + (Math.random() - 0.5) * 0.6,
        -dnx * speed * 0.08 + (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 1.2, -dnz * speed * 0.08 + (Math.random() - 0.5) * 0.8,
        { life: 1.2 + Math.random() * 1.2, s0: 0.8, s1: 2.6 + Math.random() * 1.8, alpha: 0.26, drag: 1.6, grav: -0.15 }
      )
    }
    // bow wake: deep snow parts round the nose and rolls off both sides, even riding straight
    const nWake = this.count(key + 'w', speed * 2.2 * f.wake, dt)
    for (let i = 0; i < nWake; i++) {
      const s = Math.random() < 0.5 ? -1 : 1
      this.emit(
        p.x + dnx * 0.7 + rx * s * 0.12, p.y + 0.08, p.z + dnz * 0.7 + rz * s * 0.12,
        p.vx * 0.35 + rx * s * (1.2 + Math.random() * 1.6), 0.6 + Math.random() * 1.1, p.vz * 0.35 + rz * s * (1.2 + Math.random() * 1.6),
        { life: 0.5 + Math.random() * 0.4, s0: 0.3, s1: 0.9 + Math.random() * 0.5, alpha: 0.5, drag: 2.2, grav: 6 }
      )
    }
    // face shot: lay it over hard in deep powder and the plume comes up over your head
    if (view && f.faceShot && speed > 8 && push > 0.75) {
      const nFace = this.count(key + 'f', 26 * (push - 0.6) * Math.min(1.5, speed / 14), dt)
      for (let i = 0; i < nFace; i++) {
        this.emit(
          p.x + dnx * (0.8 + Math.random() * 1.2) + rx * side * (0.2 + Math.random() * 0.5), p.y + 0.5 + Math.random() * 0.6, p.z + dnz * (0.8 + Math.random() * 1.2) + rz * side * (0.2 + Math.random() * 0.5),
          p.vx * 0.82, 1.2 + Math.random() * 1.5, p.vz * 0.82,
          { life: 0.45 + Math.random() * 0.35, s0: 0.7, s1: 2.2, alpha: 0.2, drag: 0.6, grav: 2 }
        )
      }
    }
  }

  // Planing across water: a sheet of it thrown up and out from each side of the board, like behind a jet ski, and a
  // rooster tail off the back. More of it the faster you go.
  wake(p, dt) {
    const speed = Math.hypot(p.vx, p.vz)
    if (speed < 1) return
    const dx = p.vx / speed, dz = p.vz / speed, rx = -dz, rz = dx, WATER = [0.93, 0.97, 1]
    const n = this.count('wake', 320 + speed * 30, dt)
    for (let i = 0; i < n; i++) {
      // two sheets, thrown up and out from under the board and carried along with it, and a rooster tail behind
      const tail = Math.random() < 0.18, side = Math.random() < 0.5 ? -1 : 1, out = tail ? (Math.random() - 0.5) * 1.2 : side * (2.2 + Math.random() * 3.6)
      const along = tail ? -0.8 - Math.random() * 0.6 : -0.6 + Math.random() * 1.6, keep = tail ? 0.55 : 0.8 + Math.random() * 0.14
      this.emit(
        p.x + rx * (tail ? 0 : side * 0.22) + dx * along, p.y + 0.08, p.z + rz * (tail ? 0 : side * 0.22) + dz * along,
        dx * speed * keep + rx * out, (tail ? 5 : 2.4) + Math.random() * (2.6 + speed * 0.14), dz * speed * keep + rz * out,
        { life: 0.55 + Math.random() * 0.6, s0: 0.09 + Math.random() * 0.07, s1: 0.22 + Math.random() * 0.4, alpha: 0.95, drag: 0.25, grav: 11, shade: WATER, hard: Math.random() < 0.8 ? 1 : 0 })
    }
  }
  // going in: a column of water
  splash(x, y, z, strength = 1) {
    for (let i = 0; i < 110; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.random() * 4.2 * strength
      this.emit(x + Math.cos(a) * 0.3, y + 0.1, z + Math.sin(a) * 0.3, Math.cos(a) * r, 3 + Math.random() * 7.5 * strength, Math.sin(a) * r,
        { life: 0.8 + Math.random() * 0.8, s0: 0.25, s1: 1.4 + Math.random() * 1.6, alpha: 0.65, drag: 0.8, grav: 11, shade: [0.78, 0.9, 1], hard: Math.random() < 0.3 ? 1 : 0 })
    }
  }

  burst(x, y, z, strength = 1) {
    const n = Math.round(35 + 45 * Math.min(2, strength))
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const r = (1.5 + Math.random() * 4.5) * (0.6 + 0.5 * strength)
      this.emit(x, y + 0.2, z, Math.cos(a) * r, 1 + Math.random() * 3.5 * strength, Math.sin(a) * r,
        { life: 0.8 + Math.random() * 0.9, s0: 0.7, s1: 2.6 + Math.random() * 1.4, alpha: 0.45, drag: 2, grav: 2 })
    }
  }

  update(dt) {
    for (let i = 0; i < N; i++) {
      if (this.age[i] >= this.life[i]) {
        this.alpha[i] = 0
        continue
      }
      this.age[i] += dt
      const t = Math.min(1, this.age[i] / this.life[i])
      const damp = Math.exp(-this.drag[i] * dt)
      this.vel[i * 3] *= damp; this.vel[i * 3 + 2] *= damp
      this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * damp - this.grav[i] * dt
      this.pos[i * 3] += this.vel[i * 3] * dt
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * Math.sqrt(t)
      this.alpha[i] = this.a0[i] * (1 - t) * Math.min(1, t * 8)
    }
    const a = this.points.geometry.attributes
    a.position.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = a.aShade.needsUpdate = true
  }
}

const FLAKES = 3200
const BOX = 70

// Falling snow, driven by the weather: amount, wind vector, and a streak effect in high wind.
export class Snowfall {
  constructor(scene) {
    this.pos = new Float32Array(FLAKES * 3)
    for (let i = 0; i < FLAKES; i++) this.pos.set([(Math.random() - 0.5) * BOX, Math.random() * 30, (Math.random() - 0.5) * BOX], i * 3)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    const cv = document.createElement('canvas')
    cv.width = cv.height = 32
    const cx = cv.getContext('2d')
    const gr = cx.createRadialGradient(16, 16, 0, 16, 16, 16)
    gr.addColorStop(0, 'rgba(255,255,255,1)')
    gr.addColorStop(0.5, 'rgba(255,255,255,0.7)')
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    cx.fillStyle = gr
    cx.fillRect(0, 0, 32, 32)
    this.mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.12, map: new THREE.CanvasTexture(cv), alphaTest: 0.02, transparent: true, opacity: 0.85, depthWrite: false })
    this.points = new THREE.Points(g, this.mat)
    this.points.frustumCulled = false
    scene.add(this.points)
  }

  update(dt, cam, amount, wind = { x: 0, z: 0 }) {
    this.points.visible = amount > 0.01
    if (!this.points.visible) return
    this.points.geometry.setDrawRange(0, Math.floor(FLAKES * Math.min(1, amount)))
    this.mat.size = 0.08 + 0.07 * amount
    const p = this.pos
    const t = performance.now() * 0.0004
    for (let i = 0; i < FLAKES; i++) {
      const fall = 2.2 + (i % 5) * 0.35 + amount * 1.5
      p[i * 3 + 1] -= fall * dt
      p[i * 3] += (wind.x * 0.55 + Math.sin(i + t) * 0.5) * dt
      p[i * 3 + 2] += (wind.z * 0.55 + Math.cos(i * 1.3 + t) * 0.5) * dt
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
