import * as THREE from 'three'
import { riversNear, riverAt, levelOf, coverAt, stuffAlong } from './water.js'
import { heightAt } from './terrain.js'
import { featurePropsInRect, lakeRadius, SHORE } from './features.js'
import { GNARL_GLSL, streamAmp, lakeEdge } from './gnarl.js'
import { makeRockGeometry } from './models.js'
import { ROCK_GLSL, NOISE_GLSL } from './rock.js'
import { addRock, addShore } from './rocktex.js'

// The streams and rivers: a ribbon of clear water along each, with its stony bed, the light playing on it, the current
// and the ice along its banks all drawn in the shader, and the stones and fallen trunks that lie in it. Nothing to download.
const REACH = 1400 // metres of a generated mountain's creeks to keep built
const STUFF = 170 // metres around you that have their stones and logs
const ROCKS = 420, LOGS = 90 // the most of each shape to draw

function waterMaterial(shared, near) {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.1, metalness: 0, transparent: true })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime
    sh.uniforms.uNear = near
    addShore(sh)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aFlow; attribute float aIce; varying vec4 vFlow; varying float vIce; varying vec3 vWp; varying vec2 vWay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlow = aFlow; vIce = aIce; vWp = (modelMatrix * vec4(position, 1.0)).xyz; vWay = normal.xz / max(length(normal.xz), 1e-4);')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        varying vec4 vFlow; varying float vIce; varying vec3 vWp; uniform vec4 uNear; uniform float uTime; float foamW; float iceW; vec2 wRip; float wStand; varying vec2 vWay;${GNARL_GLSL}
        float wH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        vec3 wN(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*(3.0-2.0*f), du = 6.0*f*(1.0-f);
          float a = wH(i), b = wH(i+vec2(1,0)), c = wH(i+vec2(0,1)), d = wH(i+vec2(1,1));
          return vec3(a+(b-a)*u.x+(c-a)*u.y+(a-b-c+d)*u.x*u.y, du*vec2(b-a+(a-b-c+d)*u.y, c-a+(a-b-c+d)*u.x)); }
        // stones lying side by side. x: how far into this one, y: how far to the next, z: which one it is
        vec3 wVor(vec2 p){ vec2 i = floor(p), f = fract(p); float d1 = 9.0, d2 = 9.0, id = 0.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 g = vec2(float(x), float(y)); float d = length(g + vec2(wH(i + g), wH(i + g + 17.3)) - f);
            if (d < d1) { d2 = d1; d1 = d; id = wH(i + g + 5.1); } else if (d < d2) d2 = d;
          }
          return vec3(d1, d2, id); }
        // river stones: greys and browns, a rusty one now and then, and the odd pale lump of granite
        // each is rounded: lit on its crown, dark in the gaps between it and the next, and mottled
        vec3 wStone(vec3 v, vec2 p){
          vec3 c = mix(vec3(0.2, 0.19, 0.18), vec3(0.46, 0.41, 0.33), fract(v.z * 7.3));
          c = mix(c, vec3(0.38, 0.21, 0.13), step(0.87, v.z));
          c = mix(c, vec3(0.62, 0.61, 0.58), step(v.z, 0.1));
          return c * (0.42 + 0.72 * (1.0 - smoothstep(0.0, 0.7, v.x))) * mix(0.22, 1.0, smoothstep(0.02, 0.22, v.y - v.x)) * (0.8 + 0.4 * wN(p * 5.0).x); }`)
      // vFlow: metres downstream, metres across from the middle, half the width, how steeply it falls
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        // only over the ground its bed is cut into: the coarse squares further off have no bed, and show it as a colour
        if (vWp.x < uNear.x || vWp.z < uNear.y || vWp.x > uNear.z || vWp.z > uNear.w) discard;
        float wDist = length(vViewPosition);
        float hw = max(vFlow.z + streamEdge(vWp.xz, vFlow.z), 0.1), inside = hw - abs(vFlow.y); // where the edge has wandered to
        if (inside < -0.25) discard;
        float side = abs(vFlow.y) / hw, fall = clamp(vFlow.w * 1.2, 0.0, 1.0);
        float run = 1.3 + 4.5 * fall + 1.2 * (1.0 - side * side); // quicker down a drop and in the middle
        // ice: a sheet grown out from the banks where the water is under one, and a thin rim of it along every edge
        float shelf = hw * (1.05 - 1.4 * vIce);
        iceW = smoothstep(shelf - 1.5, shelf - 0.5, abs(vFlow.y) + (wN(vWp.xz * 1.1).x - 0.5) * 0.9) * smoothstep(0.0, 0.12, vIce);
        // it has grown out in the slack corners and is missing where the current runs along the bank
        float grown = min(1.3, 0.45 * hw) * smoothstep(0.42, 0.75, wN(vWp.xz * 0.33 + 5.0).x) * (1.0 - 0.7 * fall);
        iceW = max(iceW, 0.85 * smoothstep(0.2, -0.05, inside - grown + 0.35 * gnarl(vWp.xz * 2.3)) * step(0.05, grown));
        // the ripples on it, which also bend what you see through it
        vec2 q = vec2(vFlow.y * 1.4, vFlow.x * 0.42 - uTime * (0.5 + 1.6 * fall));
        float nearW = 1.0 - smoothstep(30.0, 160.0, wDist);
        wRip = (wN(q).yz * 0.1 + wN(q * 2.7 + 4.0).yz * 0.08) * nearW * (0.6 + fall) * (1.0 - iceW);
        // standing waves: where it runs quick they stay in place, sharp crested, bowed downstream, trembling as it passes under
        float st = vFlow.x * (6.283 / (0.7 + 0.45 * vFlow.z)) - 2.2 * side * side + 6.0 * wN(vec2(vFlow.x * 0.3, vFlow.y * 0.55)).x + 0.35 * sin(uTime * 5.0 + vFlow.x);
        wStand = smoothstep(0.03, 0.3, fall) * (1.0 - smoothstep(0.4, 0.95, side)) * nearW * (1.0 - iceW) * smoothstep(0.4, 0.75, wN(vec2(vFlow.x * 0.35, vFlow.y * 0.6 + 7.0)).x) * (1.0 - smoothstep(12.0, 45.0, wDist));
        wRip += vWay * cos(st) * (0.75 + 0.25 * sin(st)) * 0.2 * wStand;
        // how deep it is: it shelves up to the banks, runs thin over riffles and stands in pools
        float depth = (0.1 + 0.11 * vFlow.z) * smoothstep(1.03, 0.3, side) * (0.45 + 1.1 * wN(vec2(vFlow.x * 0.07, 3.0)).x);
        // the bed, seen where the line of sight really meets it
        vec3 vd = normalize(cameraPosition - vWp);
        vec2 bp = vWp.xz - vd.xz / max(vd.y, 0.3) * depth * 0.7 + wRip * depth * 2.6;
        float lod = smoothstep(35.0, 120.0, wDist);
        vec3 bed = vec3(0.2, 0.19, 0.165);
        if (lod < 1.0) {
          float big = smoothstep(0.35, 0.6, wN(bp * 0.35).x + 0.25 * fall); // cobbles in the current, gravel in the slack
          vec3 near = mix(wStone(wVor(bp * 9.0 + 3.0), bp * 9.0), wStone(wVor(bp * 3.4), bp * 3.4), big);
          near = mix(near, vec3(0.1, 0.16, 0.055), 0.55 * smoothstep(0.5, 0.75, wN(bp * 0.9 + 11.0).x) * (1.0 - fall)); // weed on them where it is slow
          // sunlight gathered by the ripples, wandering over the stones
          float ca = wN(bp * 2.6 + vec2(uTime * 0.31, uTime * 0.2)).x, cb = wN(bp * 3.4 - vec2(uTime * 0.26, -uTime * 0.29) + 7.0).x;
          near *= 0.8 + 1.2 * pow(1.0 - abs(ca - cb), 9.0) * smoothstep(0.02, 0.2, depth);
          bed = mix(near, bed, lod);
        }
        // clear water takes the red out first, and a deep pool goes green
        bed *= exp(-depth * vec3(1.5, 0.42, 0.36));
        bed = mix(bed, vec3(0.012, 0.075, 0.08), 1.0 - exp(-depth * 0.4));
        // white water: where it drops over one little ledge after another, with clear tongues between
        float streak = wN(vec2(vFlow.y * 3.2, vFlow.x * 0.55 - uTime * 0.42 * run)).x * 0.6 + wN(vec2(vFlow.y * 7.0 + 9.0, vFlow.x * 1.3 - uTime * 0.9 * (0.7 + fall))).x * 0.4;
        float ledge = smoothstep(0.45, 0.8, wN(vec2(vFlow.x * 0.33, 1.0)).x);
        foamW = smoothstep(0.88 - (0.13 + 0.38 * ledge) * fall, 1.02 - 0.2 * fall, streak + 0.06 * side) * (1.0 - iceW);
        vec3 iceC = mix(vec3(0.4, 0.57, 0.66), vec3(0.86, 0.91, 0.95), smoothstep(0.3, 0.75, wN(vWp.xz * 2.3).x + 0.5 * iceW - 0.25));
        bed += vec3(0.05, 0.065, 0.07) * smoothstep(0.5, 0.8, streak) * (1.0 - lod); // the skin of the current, catching the light
        diffuseColor.rgb = mix(mix(bed, vec3(0.8, 0.87, 0.91), foamW), mix(bed, iceC, 0.82), iceW);
        if (vIce > 0.0 && abs(vFlow.y) > shelf + 1.5) discard; // past its edge the sheet is snow, and the ground draws that
        diffuseColor.a = smoothstep(-0.2, 0.12, inside);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.75, foamW), 0.32, iceW);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(-wRip.x, 0.0, -wRip.y, 0.0)).xyz);')
      .replace('#include <opaque_fragment>', /* glsl */ `
        {
          // the sky lies on it, the more so the flatter you look across: straight down you see only the bed
          float ndv = max(dot(normal, normalize(vViewPosition)), 0.0);
          float mirror = min(0.5, 0.02 + 0.98 * pow(1.0 - ndv, 5.0)) * (1.0 - foamW) * (1.0 - 0.55 * iceW);
          vec3 r = reflect(-vd, normalize((vec4(normal, 0.0) * viewMatrix).xyz)); r.y = abs(r.y);
          outgoingLight = mix(outgoingLight, airSky(r) * 0.85, mirror);
        }
        #include <opaque_fragment>`)
  }
  return mat
}

// River stones: the mountain's own rock, dark where the water wets it, mossed over above that, and the bigger ones
// with a cap of snow. Per stone (in its colour): r where the water stands on it, g how mossy, b how much snow it holds.
function stoneMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0 })
  mat.onBeforeCompile = (sh) => {
    addRock(sh)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN; varying float vUp;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vUp = position.y;
        vWPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        vWN = mat3(instanceMatrix) * objectNormal;`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN; varying float vUp; float rockH; float wetM;' + NOISE_GLSL + ROCK_GLSL)
      .replace('#include <color_fragment>', /* glsl */ `
        float wDist = length(vViewPosition);
        vec3 wn = normalize(vWN);
        vec4 rk = rockAt(vWPos * 2.4, wn, wDist);
        float above = vUp - vColor.r; // how far above the water, in the stone's own measure
        wetM = smoothstep(0.26, 0.03, above + (rN(vWPos * 6.0) - 0.5) * 0.12);
        vec3 col = rk.rgb * mix(1.25, 0.42, wetM);
        float moss = smoothstep(0.78 - 0.3 * vColor.g, 0.92 - 0.3 * vColor.g, rN(vWPos * 3.7) * 0.6 + rN(vWPos * 12.0) * 0.4 + 0.22 * wn.y) * smoothstep(0.0, 0.2, above);
        col = mix(col, mix(vec3(0.045, 0.085, 0.02), vec3(0.17, 0.23, 0.05), rN(vWPos * 23.0)), 0.92 * moss);
        float cap = vColor.b * smoothstep(0.66, 0.82, wn.y + (rN(vWPos * 3.1) - 0.5) * 0.4) * smoothstep(0.25, 0.5, above);
        rockH = rk.a * (1.0 - cap);
        diffuseColor.rgb = mix(col, vec3(0.86, 0.9, 0.96), cap);
        wetM *= 1.0 - cap;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.28, wetM);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(rockN, 0.0)).xyz * 0.7 * step(0.001, rockH));')
  }
  return mat
}

// A trunk fallen across the water: bark, moss down its flanks, snow along the top.
function logMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 })
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN; varying vec3 vLp;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vLp = position;
        vWPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        vWN = mat3(instanceMatrix) * objectNormal;`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN; varying vec3 vLp;' + NOISE_GLSL)
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 wn = normalize(vWN);
        float ang = atan(vLp.z, vLp.y);
        // furrowed bark running along it, pale wood where it snapped
        float furrow = wNoiseD(vec2(ang * 5.0, vWPos.x * 1.1 + vWPos.z * 0.9)).x * 0.6 + wNoiseD(vec2(ang * 17.0, vWPos.x * 3.0 + vWPos.z * 2.3)).x * 0.4;
        vec3 col = mix(vec3(0.045, 0.032, 0.022), vec3(0.2, 0.15, 0.105), furrow);
        col = mix(col, vec3(0.42, 0.33, 0.2) * (0.6 + 0.6 * furrow), smoothstep(0.492, 0.498, abs(vLp.x)));
        float mossy = wNoiseD(vWPos.xz * 2.1).x * 0.6 + wNoiseD(vWPos.xz * 7.0 + vWPos.y * 5.0).x * 0.4;
        col = mix(col, mix(vec3(0.05, 0.095, 0.02), vec3(0.18, 0.25, 0.055), furrow), 0.9 * smoothstep(0.38, 0.6, mossy + 0.25 * wn.y));
        float snow = smoothstep(0.42, 0.62, wn.y + (mossy - 0.5) * 0.35);
        diffuseColor.rgb = mix(col, vec3(0.86, 0.9, 0.96), snow);`)
  }
  return mat
}
// along x, one metre long and one thick, a little thinner towards the top of the tree
function logGeometry() {
  const g = new THREE.CylinderGeometry(0.78, 1, 1, 10, 3)
  g.rotateZ(Math.PI / 2)
  return g
}

const ACROSS = 4 // squares across the water
export function ribbon(coarse, c) {
  // a row every 3 metres or so, each point at the level its bed was cut for: that way it also lies right round a bend
  const pts = []
  coarse.forEach((b, i) => {
    const a = coarse[i - 1], m = a ? Math.max(1, Math.round((b.s - a.s) / 3.3)) : 1
    for (let k = a ? 1 : m; k <= m; k++) { const t = k / m, f = (q) => (a ? a[q] + (b[q] - a[q]) * t : b[q]); pts.push({ x: f('x'), z: f('z'), y: f('y'), w: f('w'), s: f('s') }) }
  })
  const n = pts.length, M = ACROSS + 1, pos = new Float32Array(n * M * 3), flow = new Float32Array(n * M * 4), nor = new Float32Array(n * M * 3), ice = new Float32Array(n * M), idx = []
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 2)], b = pts[Math.min(n - 1, i + 2)], dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1
    const own = levelOf(p, c), fall = (levelOf(a, c) - levelOf(b, c)) / l, w = p.w + streamAmp(p.w) + 0.3, il = 1 / Math.hypot(1, fall), cover = coverAt(p.x, p.z, c)
    for (let j = 0; j < M; j++) {
      const o = i * M + j, k = (j / ACROSS) * 2 - 1, x = p.x + (dz / l) * w * k, z = p.z - (dx / l) * w * k, r = k ? riverAt(x, z, c) : null
      pos.set([x, r && Math.abs(r.y - own) < 1.5 ? r.y : own, z], o * 3) // (further off than that is another stream's)
      nor.set([(dx / l) * fall * il, il, (dz / l) * fall * il], o * 3)
      flow.set([p.s, w * k, p.w, fall], o * 4)
      ice[o] = cover
    }
    if (i) for (let k = 0; k < ACROSS; k++) { const o = (i - 1) * M + k; idx.push(o, o + M, o + 1, o + 1, o + M, o + M + 1) } // wound so that its face is the side you see from above
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
  g.setAttribute('aFlow', new THREE.BufferAttribute(flow, 4))
  g.setAttribute('aIce', new THREE.BufferAttribute(ice, 1))
  g.setIndex(idx)
  return g
}

// How a straight trunk comes to rest on uneven ground: on the two places, one either side of its middle, that hold it up
// the highest. half: half its length. Returns { y (the ground line at its middle), tilt (rise per metre along dx, dz) }.
export function restOn(x, z, dx, dz, half, ground) {
  const N = 8, h = (k) => ground(x + (dx * half * k) / N, z + (dz * half * k) / N), a = [], b = []
  for (let k = 1; k <= N; k++) { a.push(h(-k)); b.push(h(k)) }
  let y = -Infinity, tilt = 0
  for (let i = 1; i <= N; i++) for (let j = 1; j <= N; j++) {
    const t = ((b[j - 1] - a[i - 1]) / (i + j)), mid = a[i - 1] + t * i
    if (mid > y) { y = mid; tilt = (t * N) / half }
  }
  return { y: Math.max(y, h(0)), tilt }
}

export class Water {
  constructor(scene, shared) {
    this.group = new THREE.Group()
    scene.add(this.group)
    this.near = { value: new THREE.Vector4(0, 0, 0, 0) }
    this.mat = waterMaterial(shared, this.near)
    this.mat.side = THREE.DoubleSide
    this.made = new Map()
    const many = (geo, mat, cap) => {
      const m = new THREE.InstancedMesh(geo, mat, cap)
      m.count = 0
      m.frustumCulled = false
      m.castShadow = m.receiveShadow = true
      this.group.add(m)
      return m
    }
    const stone = stoneMaterial()
    this.stones = [0, 1, 2, 3].map((i) => many(makeRockGeometry(i, 3), stone, ROCKS))
    for (const m of this.stones) m.setColorAt(0, new THREE.Color()) // makes the per-stone colours
    this.logs = many(logGeometry(), logMaterial(), LOGS)
    this.tmp = new THREE.Object3D()
    this.tint = new THREE.Color()
  }
  rebuild(cfg) {
    this.cfg = cfg
    this.at = this.stuffAt = null
    for (const m of this.made.values()) this.drop(m)
    this.made.clear()
  }
  drop(m) {
    this.group.remove(m)
    m.geometry.dispose()
  }
  update(px, pz) {
    if (!this.stuffAt || Math.hypot(px - this.stuffAt.x, pz - this.stuffAt.z) > 45) this.strew(px, pz)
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
  // the stones and fallen trunks of the water near you
  strew(px, pz) {
    this.stuffAt = { x: px, z: pz }
    const c = this.cfg, o = this.tmp, n = [0, 0, 0, 0]
    let logs = 0
    for (const { pts } of riversNear(px, pz, c, STUFF)) for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i]
      if (Math.abs(b.x - px) > STUFF || Math.abs(b.z - pz) > STUFF) continue
      const stuff = stuffAlong(a, b, c)
      for (const r of stuff.rocks) {
        const pick = Math.floor(r.turn * 7) % 4, near = riverAt(r.x, r.z, c)
        if (n[pick] >= ROCKS || !near || c.resort?.on(r.x, r.z) > 0.12) continue
        // one in the water stands out of it; one on the bank is bedded in the ground
        const ground = heightAt(r.x, r.z, c), y = r.wet ? Math.max(ground - 0.25 * r.s, near.y - 0.3 * r.s) : ground - 0.3 * r.s
        o.position.set(r.x, y, r.z)
        o.scale.set(r.s, r.s * (0.62 + 0.3 * (r.turn % 1)), r.s)
        o.rotation.set(0, r.turn, 0)
        o.updateMatrix()
        this.stones[pick].setMatrixAt(n[pick], o.matrix)
        this.stones[pick].setColorAt(n[pick]++, this.tint.setRGB((near.y - y) / o.scale.y, (r.turn * 3) % 1, r.s > 0.42 ? 1 : 0))
      }
      for (const l of stuff.logs) {
        const near = riverAt(l.x, l.z, c)
        if (logs >= LOGS || !near || c.resort?.on(l.x, l.z) > 0.12) continue
        // it rests on whatever is highest under it on either side, clear of the water
        const lie = restOn(l.x, l.z, l.dx, l.dz, l.half, (x, z) => heightAt(x, z, c))
        o.position.set(l.x, Math.max(lie.y + l.r * 0.55, near.y + l.r + 0.12), l.z)
        o.scale.set(l.half * 2, l.r, l.r)
        o.rotation.set(0, -Math.atan2(l.dz, l.dx), Math.atan(lie.tilt), 'YXZ')
        o.updateMatrix()
        this.logs.setMatrixAt(logs++, o.matrix)
      }
    }
    o.rotation.order = 'XYZ'
    // and round the open lakes: stones in clusters along the shore, some in the shallows
    if (!c.school) for (const f of featurePropsInRect(px - STUFF, pz - STUFF, px + STUFF, pz + STUFF, c)) {
      if (f.type !== 'lake') continue
      const R = lakeRadius(f, c), y0 = heightAt(f.cx, f.cz, c) + 0.08, H = (k) => { const v = Math.sin(f.ix * 12.9 + f.iz * 78.2 + k * 37.7) * 43758.5453; return v - Math.floor(v) }
      for (let k = 0; k < R * 7; k++) {
        const g = Math.floor(k / 7), a = (H(g) + (H(k + 200) - 0.5) * 0.06) * 6.283, luck = H(k + 400)
        let r = R
        for (let q = 0; q < 4; q++) r = R + SHORE - lakeEdge(f.cx + Math.cos(a) * r, f.cz + Math.sin(a) * r, R)
        r += (H(k + 600) - 0.6) * 1.8
        const x = f.cx + Math.cos(a) * r, z = f.cz + Math.sin(a) * r, s = 0.16 + 0.35 * luck * luck + 0.45 * luck ** 8, pick = k % 4
        if (n[pick] >= ROCKS) continue
        o.position.set(x, heightAt(x, z, c) - 0.25 * s, z)
        o.scale.set(s, s * (0.6 + 0.3 * H(k + 800)), s)
        o.rotation.set(0, H(k + 900) * 6.283, 0)
        o.updateMatrix()
        this.stones[pick].setMatrixAt(n[pick], o.matrix)
        this.stones[pick].setColorAt(n[pick]++, this.tint.setRGB((y0 - o.position.y) / o.scale.y, H(k + 950), s > 0.42 ? 1 : 0))
      }
    }
    this.stones.forEach((m, i) => {
      m.count = n[i]
      m.instanceMatrix.needsUpdate = m.instanceColor.needsUpdate = true
    })
    this.logs.count = logs
    this.logs.instanceMatrix.needsUpdate = true
  }
}
