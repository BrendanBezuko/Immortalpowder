import * as THREE from 'three'

// Soft, round, size/alpha-animated particles for powder spray, snow clouds and landing bursts.
const N = 4000
const VERT = `
attribute float aSize; attribute float aAlpha; varying float vA;
uniform float uScale;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(0.5, -mv.z), 0.0, 220.0);
  vA = aAlpha;
}`
const FRAG = `
uniform vec3 uTint; varying float vA;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d); a *= a * vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(uTint, a);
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
    this.head = 0
    this.acc = new Map()
    for (let i = 0; i < N; i++) this.pos[i * 3 + 1] = -9999
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1))
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1))
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 600 }, uTint: { value: new THREE.Color(1, 1, 1) } },
    })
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

  emit(x, y, z, vx, vy, vz, { life = 0.8, s0 = 0.4, s1 = 1, alpha = 0.7, drag = 1.2, grav = 6 } = {}) {
    const i = this.head
    this.head = (this.head + 1) % N
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz
    this.age[i] = 0; this.life[i] = life
    this.s0[i] = s0; this.s1[i] = s1; this.a0[i] = alpha; this.drag[i] = drag; this.grav[i] = grav
  }

  // rate-based emission: how many particles this frame, with fractional carry per key
  count(key, rate, dt) {
    const v = (this.acc.get(key) || 0) + rate * dt
    const n = Math.floor(v)
    this.acc.set(key, v - n)
    return n
  }

  // Edge spray + trailing powder cloud for any rider state p (player or crew).
  carve(key, p, dt) {
    if (!p.grounded) return
    const speed = Math.hypot(p.vx, p.vz)
    if (speed < 2.5) return
    const rx = Math.cos(p.h), rz = Math.sin(p.h)
    const side = Math.sign(p.edge) || ((p.vx * rx + p.vz * rz) >= 0 ? 1 : -1)
    const dnx = p.vx / speed, dnz = p.vz / speed
    const m = p.surfP || { sprayMul: 1, cloudMul: 1, chunky: false }
    const nSpray = this.count(key + 's', (25 + speed * 5 + p.skid * 140 + Math.abs(p.edge) * 40) * m.sprayMul, dt)
    for (let i = 0; i < nSpray; i++) {
      const out = 2 + Math.random() * (3 + 6 * (0.3 + p.skid))
      this.emit(
        p.x + rx * side * 0.25, p.y + 0.15, p.z + rz * side * 0.25,
        -p.vx * 0.12 + rx * side * out + (Math.random() - 0.5) * 1.2,
        1.5 + Math.random() * (2.5 + speed * 0.12),
        -p.vz * 0.12 + rz * side * out + (Math.random() - 0.5) * 1.2,
        m.chunky ? { life: 0.35 + Math.random() * 0.3, s0: 0.35, s1: 0.7, alpha: 0.9, drag: 0.9, grav: 11 } : { life: 0.45 + Math.random() * 0.5, s0: 0.25, s1: 0.8 + Math.random() * 0.5, alpha: 0.75 * Math.min(1, 0.4 + m.sprayMul), drag: 1.4, grav: 7 }
      )
    }
    const nCloud = this.count(key + 'c', (speed * 1.2 + p.skid * 30) * m.cloudMul, dt)
    for (let i = 0; i < nCloud; i++) {
      this.emit(
        p.x - dnx * 0.6 + (Math.random() - 0.5) * 0.6, p.y + 0.25, p.z - dnz * 0.6 + (Math.random() - 0.5) * 0.6,
        -dnx * speed * 0.08 + (Math.random() - 0.5) * 0.8, 0.5 + Math.random() * 1.2, -dnz * speed * 0.08 + (Math.random() - 0.5) * 0.8,
        { life: 1.1 + Math.random() * 1.0, s0: 0.8, s1: 2.4 + Math.random() * 1.6, alpha: 0.28, drag: 1.6, grav: -0.15 }
      )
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
    a.position.needsUpdate = a.aSize.needsUpdate = a.aAlpha.needsUpdate = true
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
