import * as THREE from 'three'
import { heightAt } from './terrain.js'

// Persistent snow tracks: a ring buffer of quads in world space, so your line stays on the slope. Each strip is
// shaded as a real trench: a compacted floor with fine grooves along the direction of travel, walls that catch
// or lose the sun, and a berm of displaced snow along each rim. How deep, how ragged and what colour comes from
// the snow it was cut in (see SNOW_FX in snow.js).
const COMMON = /* glsl */ `
  float tHash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float tNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(tHash(i),tHash(i+vec2(1.0,0.0)),f.x), mix(tHash(i+vec2(0.0,1.0)),tHash(i+vec2(1.0,1.0)),f.x), f.y); }`

export class Tracks {
  constructor(parent, { segments = 1600, opacity = 1 } = {}) {
    this.n = segments
    const V = segments * 6 // left, middle and right, at the back and the front of each strip: it folds over the snow it lies on
    this.pos = new Float32Array(V * 3)
    this.across = new Float32Array(V * 3) // u (-1..1 across the strip), distance along, 0 where a line ends and fades out
    this.right = new Float32Array(V * 3)
    this.style = new Float32Array(V * 3) // depth, berm, ragged
    this.col = new Float32Array(V * 3)
    const nor = new Float32Array(V * 3)
    for (let i = 1; i < nor.length; i += 3) nor[i] = 1
    const idx = new Uint32Array(segments * 12)
    for (let s = 0; s < segments; s++) idx.set([0, 1, 3, 1, 4, 3, 1, 2, 4, 2, 5, 4].map((i) => s * 6 + i), s * 12)
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setAttribute('aAcross', new THREE.BufferAttribute(this.across, 3))
    g.setAttribute('aRight', new THREE.BufferAttribute(this.right, 3))
    g.setAttribute('aStyle', new THREE.BufferAttribute(this.style, 3))
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3))
    g.setIndex(new THREE.BufferAttribute(idx, 1))
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
    this.mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 aAcross; attribute vec3 aRight; attribute vec3 aStyle; varying vec3 vAcross; varying vec3 vRight; varying vec3 vStyle;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAcross = aAcross; vRight = aRight; vStyle = aStyle;')
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAcross; varying vec3 vRight; varying vec3 vStyle; float tAu; float tEdge;' + COMMON)
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          tAu = abs(vAcross.x);
          // broken rim: crust and crud leave a jagged edge, powder a clean one
          float jag = (tNoise(vec2(vAcross.y * 5.0, sign(vAcross.x) * 3.0)) - 0.5) * vStyle.z * 0.5;
          tEdge = 1.0 - smoothstep(0.82, 1.0, tAu + jag);
          float floorM = 1.0 - smoothstep(0.42, 0.6, tAu + jag * 0.5);
          // the floor is compacted and sits in its own shade; the rim is loose snow thrown out of the trench
          vec3 rim = vec3(0.9, 0.93, 0.98);
          diffuseColor.rgb = mix(rim, diffuseColor.rgb * (1.0 - 0.42 * vStyle.x), floorM);
          diffuseColor.rgb *= 0.93 + 0.14 * tNoise(vec2(vAcross.x * 22.0, vAcross.y * 0.7));
          diffuseColor.a *= tEdge * mix(0.6, 1.0, vStyle.x) * smoothstep(0.0, 1.0, vAcross.z);`)
        .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
          {
            // cross-section slope, rising outward: up the wall, over the berm, back down to the slope
            float wall = smoothstep(0.4, 0.52, tAu) * (1.0 - smoothstep(0.56, 0.7, tAu));
            float fall = smoothstep(0.7, 0.82, tAu) * (1.0 - smoothstep(0.86, 1.0, tAu));
            float slope = wall * (3.2 * vStyle.x + 0.8 * vStyle.y) - fall * 1.9 * vStyle.y;
            slope += (tNoise(vec2(vAcross.x * 30.0, vAcross.y * 0.5)) - 0.5) * 0.9 * (1.0 - smoothstep(0.3, 0.5, tAu)) * (0.3 + vStyle.x); // grooves
            slope += (tNoise(vec2(vAcross.y * 7.0, vAcross.x * 4.0)) - 0.5) * vStyle.z * 1.2 * smoothstep(0.5, 0.8, tAu); // lumpy berm
            vec3 outward = (viewMatrix * vec4(normalize(vRight), 0.0)).xyz * sign(vAcross.x);
            normal = normalize(normal - outward * slope);
          }`)
    }
    this.mesh = new THREE.Mesh(g, this.mat)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    parent.add(this.mesh)
    this.head = 0
    this.prev = null
    this.written = 0
    this.dist = 0
  }

  clear() {
    this.pos.fill(0)
    this.head = 0
    this.prev = null
    this.written = 0
    for (const a of Object.values(this.mesh.geometry.attributes)) a.needsUpdate = true
  }

  // end the current line (e.g. while airborne) so jumps leave a gap
  lift() {
    this.prev = null
  }

  // x,z: board centre. rx,rz: unit vector across the track. hw: half-width of what the board touches.
  // fx: the snow's track style ({ depth, berm, ragged, floor }). bite: 0..1 extra depth from edge pressure.
  add(x, z, rx, rz, hw, cfg, fx = { depth: 0.5, berm: 0.5, ragged: 0.3, floor: [0.8, 0.85, 0.93] }, bite = 0) {
    const w = hw * 1.9 // the strip also carries the walls and berms either side of the contact patch
    const lx = x - rx * w, lz = z - rz * w, qx = x + rx * w, qz = z + rz * w
    const cur = { p: [lx, heightAt(lx, lz, cfg) + 0.1, lz, x, heightAt(x, z, cfg) + 0.1, z, qx, heightAt(qx, qz, cfg) + 0.1, qz], x, z, rx, rz, end: 0 }
    const prev = this.prev
    if (!prev) {
      this.prev = cur
      return
    }
    const step = Math.hypot(x - prev.x, z - prev.z)
    if (step < 0.4) return
    const o = this.head * 18
    this.pos.set(prev.p, o)
    this.pos.set(cur.p, o + 9)
    if (prev.end) for (let v = 0; v < 3; v++) this.across[prev.end + v * 3 + 2] = 1 // the line goes on: no longer its end
    const d0 = this.dist, d1 = (this.dist += step)
    const on = prev.end ? 1 : 0
    this.across.set([-1, d0, on, 0, d0, on, 1, d0, on, -1, d1, 0, 0, d1, 0, 1, d1, 0], o)
    for (let v = 0; v < 6; v++) this.right.set(v < 3 ? [prev.rx, 0, prev.rz] : [rx, 0, rz], o + v * 3)
    cur.end = o + 9
    const depth = Math.min(1, fx.depth * (0.75 + 0.5 * bite))
    for (let v = 0; v < 6; v++) {
      this.style.set([depth, fx.berm, fx.ragged], o + v * 3)
      this.col.set(fx.floor, o + v * 3)
    }
    this.head = (this.head + 1) % this.n
    this.written = Math.min(this.n, this.written + 1)
    this.prev = cur
    for (const a of Object.values(this.mesh.geometry.attributes)) a.needsUpdate = true
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mat.dispose()
  }
}
