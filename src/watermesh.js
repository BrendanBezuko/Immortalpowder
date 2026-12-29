import * as THREE from 'three'
import { riversNear, levelOf } from './water.js'

// The surface of the streams and rivers: a ribbon along each, with the current drawn in the shader. Nothing to download.
const REACH = 1400 // metres of a generated mountain's creeks to keep built

function waterMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.12, metalness: 0, transparent: true })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aFlow; varying vec4 vFlow;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec4 vFlow; uniform float uTime; float foamW;
        float wH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        vec3 wN(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.0-2.0*f), du = 6.0*f*(1.0-f);
          float a = wH(i), b = wH(i+vec2(1,0)), c = wH(i+vec2(0,1)), d = wH(i+vec2(1,1));
          return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y, du*vec2(b-a+(a-b-c+d)*u.y, c-a+(a-b-c+d)*u.x)); }`)
      // vFlow: metres downstream, metres across from the middle, half the width, how steeply it falls
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float side = abs(vFlow.y) / max(vFlow.z, 0.1), fall = clamp(vFlow.w * 3.2, 0.0, 1.0);
        float run = 1.3 + 4.5 * fall + 1.2 * (1.0 - side * side); // quicker down a drop and in the middle
        vec2 q = vec2(vFlow.y * 1.4, vFlow.x * 0.42 - uTime * (0.5 + 1.6 * fall));
        float streak = wN(vec2(vFlow.y * 3.2, vFlow.x * 0.55 - uTime * 0.42 * run)).x * 0.6 + wN(vec2(vFlow.y * 7.0 + 9.0, vFlow.x * 1.3 - uTime * 0.9 * (0.7 + fall))).x * 0.4;
        foamW = smoothstep(0.86 - 0.42 * fall, 1.02 - 0.3 * fall, streak + 0.08 * side);
        foamW = max(foamW, 0.75 * smoothstep(0.86, 1.0, side + 0.12 * (wN(vec2(vFlow.x * 1.7, 3.0)).x - 0.5))); // a rim of ice along the bank
        vec3 deep = mix(vec3(0.03, 0.085, 0.1), vec3(0.012, 0.045, 0.065), smoothstep(1.0, 6.0, vFlow.z) * (1.0 - side));
        diffuseColor.rgb = mix(deep, vec3(0.78, 0.86, 0.9), foamW);
        diffuseColor.a = mix(0.94, 1.0, foamW) * smoothstep(1.0, 0.93, side);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.75, foamW);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          float nearW = 1.0 - smoothstep(30.0, 160.0, length(vViewPosition));
          vec2 g = wN(q).yz * 0.1 + wN(q * 2.7 + 4.0).yz * 0.08;
          normal = normalize(normal + (viewMatrix * vec4(-g.x, 0.0, -g.y, 0.0)).xyz * nearW * (0.6 + fall));
        }`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        // the sky in it, the more so the flatter you look across
        outgoingLight += fogColorW * pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 3.0) * 0.2 * (1.0 - foamW);
        #include <opaque_fragment>`.replace('fogColorW', '\n#ifdef USE_FOG\nfogColor\n#else\nvec3(0.6)\n#endif\n'))
  }
  return mat
}

function ribbon(pts, c) {
  const n = pts.length, pos = new Float32Array(n * 9), flow = new Float32Array(n * 12), nor = new Float32Array(n * 9), idx = []
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1
    const y = levelOf(p, c), fall = (levelOf(a, c) - levelOf(b, c)) / l, w = p.w * 1.06 + 0.15, il = 1 / Math.hypot(1, fall)
    for (let k = -1; k <= 1; k++) {
      const o = i * 3 + k + 1
      pos.set([p.x + (dz / l) * w * k, y, p.z - (dx / l) * w * k], o * 3)
      nor.set([(dx / l) * fall * il, il, (dz / l) * fall * il], o * 3)
      flow.set([p.s, w * k, w, fall], o * 4)
    }
    if (i) for (let k = 0; k < 2; k++) { const o = (i - 1) * 3 + k; idx.push(o, o + 1, o + 3, o + 1, o + 4, o + 3) }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('aFlow', new THREE.BufferAttribute(flow, 4))
  g.setIndex(idx)
  return g
}

export class Water {
  constructor(scene, shared) {
    this.group = new THREE.Group()
    scene.add(this.group)
    this.mat = waterMaterial(shared)
    this.mat.side = THREE.DoubleSide
    this.made = new Map()
  }
  rebuild(cfg) {
    this.cfg = cfg
    this.at = null
    for (const m of this.made.values()) this.drop(m)
    this.made.clear()
  }
  drop(m) {
    this.group.remove(m)
    m.geometry.dispose()
  }
  update(px, pz) {
    if (this.at && (this.cfg.dem || Math.hypot(px - this.at.x, pz - this.at.z) < 200)) return
    this.at = { x: px, z: pz }
    const want = riversNear(px, pz, this.cfg, REACH), keys = new Set(want.map((r) => r.key))
    for (const [k, m] of this.made) if (!keys.has(k)) { this.drop(m); this.made.delete(k) }
    for (const { key, pts } of want) {
      if (this.made.has(key) || pts.length < 2) continue
      const m = new THREE.Mesh(ribbon(pts, this.cfg), this.mat)
      m.receiveShadow = true
      this.group.add(m)
      this.made.set(key, m)
    }
  }
}
