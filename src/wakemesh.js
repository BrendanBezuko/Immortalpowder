import * as THREE from 'three'
import { NOISE_GLSL } from './rock.js'
import { wakeAt, ringAt, armAt, LONG } from './wake.js'

// Draws the waves of wake.js on whatever water you are on: a strip along the way you came, and rings where you came down.
const ROWS = 72, COLS = 37, RINGS = 4, RR = 26, RA = 40, REACH = 5.5
const VERT_DEPTH = /* glsl */ `#include <project_vertex>
  { // sorted as if a hand's breadth nearer than it is: it lies on the lake's own surface, and dips below it
    vec4 near = projectionMatrix * vec4(mvPosition.xyz * (1.0 - min(0.5, 0.35 / max(length(mvPosition.xyz), 0.1))), 1.0);
    gl_Position.z = near.z / near.w * gl_Position.w;
  }`
function material(uTime) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.08, metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aWake; varying vec3 vWake; varying vec3 vWp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWake = aWake; vWp = position;')
      .replace('#include <project_vertex>', VERT_DEPTH)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWake; varying vec3 vWp; uniform float uTime;' + NOISE_GLSL)
      .replace('#include <color_fragment>', /* glsl */ `
        // vWake: foam, how much of it there is here, metres above the still water
        float fr1 = wNoiseD(vWp.xz * 4.0 + uTime * 0.25).x, fr2 = wNoiseD(vWp.xz * 11.0 - uTime * 0.4).x, fr3 = wNoiseD(vWp.xz * 29.0 + uTime * 0.6).x;
        float lace = fr1 * 0.4 + fr2 * 0.36 + fr3 * 0.24;
        float foam = smoothstep(0.68 - 0.42 * vWake.x, 0.84 - 0.4 * vWake.x, lace) * smoothstep(0.03, 0.2, vWake.x);
        // water with air in it is pale and green, thin tops most of all
        diffuseColor.rgb = mix(vec3(0.014, 0.062, 0.09), vec3(0.035, 0.17, 0.195), clamp(vWake.z * 2.4 + vWake.x * 0.4, 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.9, 0.93), foam);
        diffuseColor.a = clamp(vWake.y, 0.0, 1.0) * mix(0.92, 1.0, foam);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, foam);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          vec2 rip = (wNoiseD(vWp.xz * 3.0 + uTime * 0.7).yz * 0.05 + wNoiseD(vWp.xz * 8.0 - uTime * 0.9).yz * 0.035) * (1.0 + vWake.x);
          normal = normalize(normal * (dot(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz) < 0.0 ? -1.0 : 1.0) + (viewMatrix * vec4(-rip.x, 0.0, -rip.y, 0.0)).xyz);
        }`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        {
          vec3 toEye = normalize(cameraPosition - vWp), wn = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
          float fr = (0.02 + 0.98 * pow(1.0 - clamp(dot(wn, toEye), 0.0, 1.0), 5.0)) * (1.0 - foam);
          outgoingLight = min(outgoingLight, vec3(6.0));
          vec3 r = reflect(-toEye, wn); r.y = abs(r.y);
          outgoingLight = mix(outgoingLight, airSky(r) * 0.85, fr);
        }
        #include <opaque_fragment>`)
  }
  return mat
}
function grid(rows, cols) {
  const g = new THREE.BufferGeometry(), idx = []
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rows * cols * 3), 3))
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(rows * cols * 3).fill(1), 3))
  g.setAttribute('aWake', new THREE.BufferAttribute(new Float32Array(rows * cols * 3), 3))
  for (let i = 1; i < rows; i++) for (let k = 1; k < cols; k++) { const a = (i - 1) * cols + k - 1, b = i * cols + k - 1; idx.push(a, b, a + 1, a + 1, b, b + 1) }
  g.setIndex(idx)
  return g
}
const fade = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

export class Wake {
  // level(x, z): how high the water stands there now, or null where it is land
  constructor(scene, uTime) {
    const mat = material(uTime), add = (g) => { const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.visible = false; m.receiveShadow = true; m.renderOrder = 2; scene.add(m); return m }
    this.strip = add(grid(ROWS, COLS))
    this.rings = Array.from({ length: RINGS }, () => Object.assign(add(grid(RR, RA + 1)), { age: 99 }))
    this.path = [] // where the nose has been, newest first
    this.t = 0
    this.next = 0
  }
  clear() {
    this.path.length = 0
    this.strip.visible = false
    for (const m of this.rings) { m.age = 99; m.visible = false }
  }
  ring(x, z, size) {
    const m = this.rings[this.next++ % RINGS]
    Object.assign(m, { age: 0, at: { x, z }, size })
  }
  // x, z: the nose of the board on the water. on: planing now
  update(dt, x, z, v, lean, on, level) {
    this.t += dt
    for (const m of this.rings) if (m.age < 4) this.drawRing(m, dt, level)
    const P = this.path, head = P[0]
    if (!on && !P.some((q) => q.on)) { P.length = 0; this.strip.visible = false; return }
    if (head) {
      const step = Math.hypot(x - head.x, z - head.z)
      if (step > 6) { P.length = 0; this.strip.visible = false; return } // put somewhere else
      const s = (P[1]?.s ?? 0) + (P[1] ? Math.hypot(x - P[1].x, z - P[1].z) : 0)
      Object.assign(head, { x, z, v, lean, on: on ? 1 : 0, t: this.t, s })
      if (P[1] && s - P[1].s > 0.3) P.unshift({ ...head })
    }
    while (P.length < 2) P.unshift({ x, z, v, lean, on: on ? 1 : 0, t: this.t, s: 0 })
    while (P.length > 2 && P[0].s - P[P.length - 2].s > LONG) P.pop()
    this.drawStrip(level)
  }
  drawStrip(level) {
    const P = this.path, g = this.strip.geometry, pos = g.attributes.position, wk = g.attributes.aWake, S = P[0].s
    let j = 0, y0 = this.strip.userData.y || 0, dx = 0, dz = -1, any = false
    for (let i = 0; i < ROWS; i++) {
      const back = LONG * (i / (ROWS - 1)) ** 1.9, s = S - back
      while (j < P.length - 2 && P[j + 1].s > s) j++
      const a = P[j], b = P[j + 1], len = a.s - b.s, f = len > 1e-4 ? Math.min(1, (a.s - s) / len) : 0, there = s >= P[P.length - 1].s - 0.01 ? 1 : 0
      const far = P[Math.min(P.length - 1, j + 3)], near = P[Math.max(0, j - 2)], l = Math.hypot(near.x - far.x, near.z - far.z)
      if (l > 0.05) { dx = (near.x - far.x) / l; dz = (near.z - far.z) / l }
      const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f, m = (q) => a[q] + (b[q] - a[q]) * f
      const v = m('v'), age = this.t - m('t'), on = m('on') * there * fade(LONG, LONG * 0.6, back) * fade(5, 2.5, age), wide = armAt(back) + 1.1
      if (on > 0.002) y0 = level(x, z) ?? y0
      for (let k = 0; k < COLS; k++) {
        const u = (k / (COLS - 1)) * 2 - 1, lat = Math.sign(u) * wide * Math.abs(u) ** 1.25, px = x - dz * lat, pz = z + dx * lat, o = i * COLS + k
        const y = on > 0.002 ? level(px, pz) : null
        if (y === null) { pos.setXYZ(o, px, y0, pz); wk.setXYZ(o, 0, 0, 0); continue }
        any = true
        const q = wakeAt(lat, back, v, age, m('lean'))
        pos.setXYZ(o, px, y + q.h * on, pz)
        wk.setXYZ(o, q.foam * on, on * fade(1, 0.72, Math.abs(u)) * fade(0, 0.35, back), q.h * on)
      }
    }
    this.strip.userData.y = y0
    this.strip.visible = any
    this.done(g)
  }
  drawRing(m, dt, level) {
    m.age += dt
    m.visible = m.age < 3.6
    if (!m.visible) return
    const g = m.geometry, pos = g.attributes.position, wk = g.attributes.aWake, y0 = level(m.at.x, m.at.z) ?? 0
    for (let i = 0; i < RR; i++) {
      const r = REACH * (i / (RR - 1)), q = ringAt(r, m.age, m.size)
      for (let k = 0; k <= RA; k++) {
        const a = (k / RA) * Math.PI * 2, x = m.at.x + Math.cos(a) * r, z = m.at.z + Math.sin(a) * r, o = i * (RA + 1) + k, y = level(x, z)
        pos.setXYZ(o, x, (y ?? y0) + q.h, z)
        wk.setXYZ(o, q.foam, y === null ? 0 : fade(REACH, REACH * 0.6, r) * fade(3.6, 1.6, m.age) * fade(1.6, 0.4, r - m.age * 2.1), q.h)
      }
    }
    this.done(g)
  }
  done(g) {
    g.attributes.position.needsUpdate = g.attributes.aWake.needsUpdate = true
    g.computeVertexNormals()
  }
}
