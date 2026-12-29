import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { heightAt } from './terrain.js'
import { makeRider } from './rider.js'
import { MOVES } from './party.js'
import { box, cyl, part, CHALET_R } from './liftmodels.js'

// The parties outside the lodges, drawn: fires, lights on poles, hot tubs, a DJ, and people in their snow clothes
// dancing. A yard is put up as you come near it and taken down behind you. Each is a handful of draw calls: its things
// are one mesh, and its people are instanced from riders posed twice, with the graphics card swinging them from one pose
// to the other on the beat.
const SEE = 260, GONE = 320, MOST = 4 // metres; yards standing at once
export const BPM = 118
const LOG = [0.16, 0.1, 0.06], DECK = [0.3, 0.18, 0.1], ROCK = [0.36, 0.35, 0.33], WHITE = [0.92, 0.95, 0.98], BLACK = [0.03, 0.03, 0.035], METAL = [0.5, 0.53, 0.56]
const EMBER = [2.6, 0.7, 0.12], PINK = [2.4, 0.25, 1.5], CYAN = [0.2, 1.7, 2.3], WATER = [0.12, 0.55, 0.62], ORANGE = [0.9, 0.35, 0.05]
const BULBS = [[1.5, 0.75, 0.16], [1.4, 0.1, 0.07], [0.08, 0.95, 0.2], [0.08, 0.3, 1.5], [1.5, 0.95, 0.06]]
const BOARDS = [[0.7, 0.12, 0.1], [0.1, 0.35, 0.7], [0.9, 0.65, 0.1], [0.15, 0.5, 0.3], [0.55, 0.2, 0.6]]
const TINTS = [0xd8432f, 0x2f7fd8, 0xf0b323, 0x2fa36b, 0xe86a1f, 0x8a4fd0, 0xe8e4d8, 0x1fb5b0, 0xd83a86, 0x3c4658]
const POLE_H = 3.3
const rnd = (n) => { const s = Math.sin(n * 91.7 + 13.1) * 43758.5453; return s - Math.floor(s) }

// ---------- the things ---------- each with its foot on the snow at the origin, its front to +z
const ringOf = (n, R, make) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return make(Math.sin(a) * R, Math.cos(a) * R, a, i) })
const THINGS = {
  bonfire: () => [
    ...ringOf(11, 1.15, (x, z, a, i) => part(new THREE.DodecahedronGeometry(0.2 + 0.07 * rnd(i)), ROCK, x, 0.08, z, a, a)),
    ...ringOf(9, 0.42, (x, z, a, i) => cyl(0.07, 0.1, 1.7 + rnd(i) * 0.3, LOG, x, 0.7, z, -0.42, a)), // logs stood up against each other
    ...ringOf(5, 0.6, (x, z, a) => cyl(0.1, 0.1, 1.2, LOG, x, 0.12, z, 0, a, Math.PI / 2)),
    part(new THREE.SphereGeometry(0.5, 8, 5), EMBER, 0, 0, 0),
  ],
  pit: () => [
    ...ringOf(10, 0.62, (x, z, a, i) => part(new THREE.DodecahedronGeometry(0.17 + 0.05 * rnd(i + 20)), ROCK, x, 0.1, z, a, a)),
    ...ringOf(4, 0.14, (x, z, a) => cyl(0.05, 0.07, 0.75, LOG, x, 0.22, z, -1, a)),
    part(new THREE.SphereGeometry(0.34, 8, 5), EMBER, 0, 0, 0),
  ],
  seat: () => [cyl(0.24, 0.26, 1.7, LOG, 0, 0.26, 0, 0, 0, Math.PI / 2, 10), box(1.5, 0.05, 0.2, WHITE, 0, 0.5, 0.05)],
  tub: () => [
    part(new THREE.CylinderGeometry(1.25, 1.2, 1.5, 22, 1, true), DECK, 0, 0.15, 0),
    part(new THREE.TorusGeometry(1.25, 0.09, 6, 24).rotateX(Math.PI / 2), LOG, 0, 0.9, 0),
    ...[0.25, 0.65].map((y) => part(new THREE.TorusGeometry(1.25, 0.022, 4, 24).rotateX(Math.PI / 2), METAL, 0, y, 0)),
    part(new THREE.CircleGeometry(1.2, 22).rotateX(-Math.PI / 2), WATER, 0, 0.72, 0),
    box(0.8, 0.3, 0.4, DECK, 0, 0.1, 1.5), box(0.8, 0.6, 0.35, DECK, 0, 0.1, 1.35),
  ],
  dj: () => [
    box(2.6, 1.05, 0.7, BLACK, 0, 0.5, 0), box(2.7, 0.06, 0.8, METAL, 0, 1.05, 0), box(2.5, 0.07, 0.03, PINK, 0, 0.8, 0.36), box(2.5, 0.07, 0.03, CYAN, 0, 0.3, 0.36),
    ...[-0.7, 0.7].map((x) => cyl(0.24, 0.24, 0.05, BLACK, x, 1.11, 0, 0, 0, 0, 18)), box(0.4, 0.07, 0.5, METAL, 0, 1.11, 0),
    ...[-1.45, 1.45].map((x) => box(0.09, 3.6, 0.09, METAL, x, 1.5, -0.9)), box(3.4, 0.1, 1.9, DECK, 0, 3.05, -0.4, 0.12), box(3.5, 0.24, 2, WHITE, 0, 3.22, -0.4, 0.12), // a little roof against the snow
  ],
  speaker: () => [
    box(0.95, 2.1, 0.8, BLACK, 0, 0.95, 0), ...[[0.5, 0.34], [1.25, 0.34], [1.78, 0.13]].flatMap(([y, r]) => [cyl(r, r, 0.04, [0.2, 0.21, 0.23], 0, y, 0.4, Math.PI / 2, 0, 0, 18), cyl(r * 0.8, r * 0.5, 0.06, BLACK, 0, y, 0.42, Math.PI / 2, 0, 0, 18)]),
    box(1, 0.16, 0.85, WHITE, 0, 2.06, 0),
  ],
  table: () => [
    box(1.9, 0.07, 0.8, DECK, 0, 0.78, 0), ...[-1, 1].flatMap((s) => [box(1.9, 0.06, 0.28, DECK, 0, 0.45, s * 0.68), box(0.08, 0.95, 0.08, LOG, s * 0.75, 0.35, 0.22, 0.45), box(0.08, 0.95, 0.08, LOG, s * 0.75, 0.35, -0.22, -0.45), box(0.08, 0.08, 1.5, LOG, s * 0.75, 0.4, 0)]),
    ...[-0.6, -0.2, 0.25, 0.65].map((x, i) => cyl(0.045, 0.04, 0.12, i % 2 ? ORANGE : METAL, x, 0.87, i % 2 ? 0.15 : -0.16)), box(0.3, 0.05, 0.22, WHITE, 0.02, 0.84, 0.05),
  ],
  barrel: () => [cyl(0.34, 0.34, 0.95, DECK, 0, 0.42, 0, 0, 0, 0, 12), ...[0.15, 0.7].map((y) => cyl(0.36, 0.36, 0.05, METAL, 0, y, 0, 0, 0, 0, 12)), cyl(0.33, 0.33, 0.06, WHITE, 0, 0.92, 0, 0, 0, 0, 12), box(0.05, 0.05, 0.2, METAL, 0, 0.62, 0.38)],
  grill: () => [part(new THREE.SphereGeometry(0.36, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), BLACK, 0, 0.95, 0), cyl(0.34, 0.34, 0.03, EMBER, 0, 0.93, 0, 0, 0, 0, 14), ...ringOf(3, 0.22, (x, z) => box(0.04, 0.9, 0.04, METAL, x, 0.35, z)), ...[-0.12, 0, 0.12].map((x) => cyl(0.03, 0.03, 0.3, [0.4, 0.14, 0.07], x, 0.97, 0, Math.PI / 2))],
  rack: () => BOARDS.flatMap((c, i) => { // boards stood up in the snow, none quite straight
    const g = new THREE.CapsuleGeometry(0.135, 1.2, 3, 8).scale(1, 1, 0.09)
    return [part(g, c, (i - 2) * 0.5, 0.5, rnd(i) * 0.3, -0.12 - 0.1 * rnd(i + 5), (rnd(i + 9) - 0.5) * 0.6, (rnd(i + 3) - 0.5) * 0.2)]
  }),
  snowman: () => [
    part(new THREE.IcosahedronGeometry(0.55, 2), WHITE, 0, 0.38, 0), part(new THREE.IcosahedronGeometry(0.39, 2), WHITE, 0, 1.12, 0), part(new THREE.IcosahedronGeometry(0.27, 2), WHITE, 0, 1.67, 0),
    part(new THREE.ConeGeometry(0.045, 0.3, 7), ORANGE, 0, 1.67, 0.38, Math.PI / 2), ...[-0.09, 0.09].map((x) => box(0.05, 0.05, 0.04, BLACK, x, 1.75, 0.25)), ...[0.95, 1.12, 1.29].map((y) => box(0.05, 0.05, 0.04, BLACK, 0, y, 0.37)),
    cyl(0.27, 0.27, 0.09, [0.7, 0.1, 0.1], 0, 1.43, 0, 0, 0, 0, 12), cyl(0.018, 0.025, 0.8, LOG, 0.6, 1.3, 0, 0, 0, -0.9), cyl(0.018, 0.025, 0.8, LOG, -0.6, 1.3, 0, 0, 0, 0.9),
    cyl(0.3, 0.3, 0.03, BLACK, 0, 1.88, 0, 0, 0, 0, 14), cyl(0.19, 0.19, 0.3, BLACK, 0, 2.03, 0, 0, 0, 0, 14),
  ],
  torch: () => [cyl(0.03, 0.04, 2.2, LOG, 0, 0.8, 0), cyl(0.1, 0.06, 0.2, METAL, 0, 1.95, 0)],
  pole: () => [cyl(0.045, 0.06, POLE_H + 0.8, LOG, 0, POLE_H / 2 - 0.4, 0), cyl(0.06, 0.06, 0.07, WHITE, 0, POLE_H, 0)],
}
// flames: [x, y, z off the thing, size]
const BURNS = { bonfire: [[0, 0.1, 0, 2.3], [0.3, 0, 0.2, 1.5], [-0.3, 0, 0.15, 1.6], [0.05, 0, -0.35, 1.5]], pit: [[0, 0.05, 0, 1], [0.13, 0, 0.1, 0.7], [-0.14, 0, 0.02, 0.7]], torch: [[0, 1.98, 0, 0.5]], grill: [[0, 0.88, 0, 0.35]] }
const SMOKES = { bonfire: 7, pit: 3, grill: 2 } // puffs a second
const GLOWS = { bonfire: 120, pit: 42 } // candela in the dark

// ---------- the people ----------
// Each thing people do, as two poses to swing between. reach: where each hand goes, from its shoulder.
const L = 0, R = 1
const POSES = {
  handsUp: [{ crouch: 0.05, reach: [[0.18, 0.46, -0.14], [0.18, 0.46, 0.14]] }, { crouch: 0.42, reach: [[0.05, 0.57, -0.26], [0.05, 0.57, 0.26]] }],
  sway: [{ crouch: 0.15, spin: -0.7, edge: -0.12, reach: [[0.12, 0.54, -0.2], [0.34, -0.12, 0.1]] }, { crouch: 0.32, spin: 0.7, edge: 0.12, reach: [[0.34, -0.12, -0.1], [0.12, 0.54, 0.2]] }],
  cheers: [{ crouch: 0.03, reach: [[0.12, -0.46, -0.16], [0.36, -0.1, -0.04]] }, { crouch: 0.12, spin: 0.2, reach: [[0.1, -0.42, -0.22], [0.26, 0.42, 0.06]] }],
  warm: [{ crouch: 0.16, reach: [[0.46, -0.2, 0.05], [0.46, -0.2, -0.05]] }, { crouch: 0.24, reach: [[0.5, -0.12, 0.03], [0.44, -0.24, -0.02]] }],
  chat: [{ crouch: 0.02, spin: -0.15, reach: [[0.14, -0.46, -0.12], [0.3, -0.24, 0.12]] }, { crouch: 0.08, spin: 0.25, reach: [[0.36, -0.02, -0.26], [0.16, -0.44, 0.14]] }],
  guitar: [{ crouch: 0.25, spin: -0.3, reach: [[0.3, 0.08, -0.36], [0.24, -0.34, -0.1]] }, { crouch: 0.55, spin: -0.5, reach: [[0.34, 0.16, -0.32], [0.26, -0.16, -0.16]] }],
}
const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), nm = new THREE.Matrix3()
// A rider off the board, posed twice and frozen: position and normal are the first pose, aPosB and aNorB the second.
// aCoat marks the jacket, which takes the colour of whoever wears it.
function bake(move, variant, style) {
  const man = makeRider(0xffffff, 0xffffff, variant, style), u = man.userData, feet = new Set(u.feet)
  u.feet.forEach((f, i) => { f.position.z = i ? 0.13 : -0.13; f.updateMatrix() }) // standing, not strapped in
  if (move === 'cheers') { // something hot to drink
    const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.12, 8), new THREE.MeshStandardMaterial({ color: 0xe0482f }))
    mug.position.set(0.05, -0.07, 0)
    mug.rotation.z = Math.PI / 2
    u.palms[R].add(mug)
  }
  const meshes = []
  const walk = (o) => {
    if (o.isMesh && o !== u.board) meshes.push(o)
    for (const c of o.children) if (!(o === u.board && !feet.has(c))) walk(c)
  }
  walk(man)
  const total = meshes.reduce((n, m) => n + m.geometry.attributes.position.count, 0), F = () => new Float32Array(total * 3)
  const out = { position: F(), normal: F(), aPosB: F(), aNorB: F(), color: F() }, coat = new Float32Array(total), index = []
  let base = 0
  for (const m of meshes) {
    const g = m.geometry, n = g.attributes.position.count, C = m.material.vertexColors && g.attributes.color, own = m.material === u.jacketMat, k = m.material.color
    for (let i = 0; i < n; i++) {
      const s = C ? [C.getX(i), C.getY(i), C.getZ(i)] : [1, 1, 1]
      out.color.set(own ? s : [s[0] * k.r, s[1] * k.g, s[2] * k.b], (base + i) * 3)
      if (own) coat[base + i] = 1
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(base + g.index.getX(i))
    else for (let i = 0; i < n; i++) index.push(base + i)
    base += n
  }
  POSES[move].forEach((pose, w) => {
    u.pose({ look: 0, ...pose }, 9)
    man.updateMatrixWorld(true)
    const P = w ? out.aPosB : out.position, N = w ? out.aNorB : out.normal
    let at = 0
    for (const m of meshes) {
      const g = m.geometry, A = g.attributes.position, B = g.attributes.normal
      nm.getNormalMatrix(m.matrixWorld)
      for (let i = 0; i < A.count; i++, at += 3) {
        p0.fromBufferAttribute(A, i)
        p1.fromBufferAttribute(B, i)
        if (m.isSkinnedMesh) {
          p1.multiplyScalar(0.01).add(p0)
          m.applyBoneTransform(i, p0).applyMatrix4(m.matrixWorld)
          m.applyBoneTransform(i, p1).applyMatrix4(m.matrixWorld)
          p1.sub(p0).normalize()
        } else {
          p0.applyMatrix4(m.matrixWorld)
          p1.applyMatrix3(nm).normalize()
        }
        // they are built facing +x; everything here faces +z
        P[at] = -p0.z; P[at + 1] = p0.y - 0.04; P[at + 2] = p0.x
        N[at] = -p1.z; N[at + 1] = p1.y; N[at + 2] = p1.x
      }
    }
  })
  const geo = new THREE.BufferGeometry()
  for (const [k, v] of Object.entries(out)) geo.setAttribute(k, new THREE.BufferAttribute(v, 3))
  geo.setAttribute('aCoat', new THREE.BufferAttribute(coat, 1))
  geo.setIndex(index)
  u.dispose()
  return geo
}

const DANCE_VERT = {
  common: `#include <common>
    attribute vec3 aPosB; attribute vec3 aNorB; attribute float aCoat; attribute vec3 aTint; attribute vec4 aDance; // pace, phase, hop, size
    uniform float uBeat; uniform float uHype;
    float swing() { float s = 0.5 - 0.5 * cos(3.14159265 * (uBeat * aDance.x) + aDance.y); return s * s * (3.0 - 2.0 * s); }`,
  normal: '#include <beginnormal_vertex>\nobjectNormal = normalize(mix(objectNormal, aNorB, swing()));',
  begin: `#include <begin_vertex>
    transformed = mix(position, aPosB, swing()) * aDance.w;
    transformed.y += abs(sin(1.5707963 * uBeat + aDance.y)) * (aDance.z + uHype * 0.22);`,
}
function danceMaterial(uniforms, flat) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0, flatShading: flat })
  const patch = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader.replace('#include <common>', DANCE_VERT.common).replace('#include <beginnormal_vertex>', DANCE_VERT.normal)
      .replace('#include <begin_vertex>', DANCE_VERT.begin).replace('#include <color_vertex>', '#include <color_vertex>\nvColor.rgb *= mix(vec3(1.0), aTint, aCoat);')
  }
  mat.onBeforeCompile = patch
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }) // their shadows dance too
  depth.onBeforeCompile = patch
  return { mat, depth }
}

// ---------- fire ----------
const FIRE_VERT = `
  attribute vec3 aAt; attribute vec2 aSize; varying vec2 vQ; varying float vSeed; varying float vFar; uniform float uTime; uniform vec2 uLean;
  void main() {
    vQ = position.xy; vSeed = aSize.y;
    vec4 c = viewMatrix * vec4(aAt, 1.0);
    vec3 up = (viewMatrix * vec4(uLean.x * position.y, 1.0, uLean.y * position.y, 0.0)).xyz, side = normalize(cross(up, c.xyz)); // stands up, turned to face you
    vec4 mv = c + vec4(side * position.x * aSize.x * 0.62 + up * position.y * aSize.x, 0.0);
    vFar = length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`
const FIRE_FRAG = `
  varying vec2 vQ; varying float vSeed; varying float vFar; uniform float uTime; uniform float uFog;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1.0,0.0)),f.x), mix(h(i+vec2(0.0,1.0)),h(i+vec2(1.0,1.0)),f.x), f.y); }
  void main() {
    float t = uTime * 1.7 + vSeed * 17.0, y = vQ.y;
    // tongues of it tear loose as they climb
    float w = n(vec2(vQ.x * 2.2 + vSeed * 9.0, y * 2.2 - t * 1.5)) * 0.65 + n(vec2(vQ.x * 5.0 - vSeed, y * 4.6 - t * 2.9)) * 0.35;
    float x = vQ.x + (w - 0.5) * 0.9 * y;
    float body = 1.0 - abs(x) / (0.62 * pow(max(1.0 - y, 0.0), 0.65) * smoothstep(-0.12, 0.2, y) + 0.001);
    float k = clamp(body * 1.5 - (1.0 - w) * (0.35 + y * 1.5), 0.0, 1.0);
    if (k < 0.01) discard;
    vec3 col = mix(vec3(1.7, 0.16, 0.02), vec3(3.0, 0.95, 0.12), smoothstep(0.05, 0.45, k));
    col = mix(col, vec3(3.6, 2.4, 0.9), smoothstep(0.45, 0.95, k));
    gl_FragColor = vec4(col, smoothstep(0.0, 0.3, k) * 0.92 * (1.0 - smoothstep(uFog * 0.5, uFog, vFar)));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`
// sparks climb out of the fire on a wandering line and go out
const SPARK_VERT = `
  attribute vec4 aSpark; uniform float uTime; uniform float uPx; uniform vec2 uLean; varying float vK;
  void main() {
    float k = fract(uTime * (0.22 + 0.25 * aSpark.y) + aSpark.x), a = aSpark.x * 44.0;
    vec3 q = position + vec3(0.0, k * (2.5 + 4.5 * aSpark.z) * aSpark.w, 0.0);
    q.xz += (vec2(cos(a), sin(a)) * (0.25 + k * 0.9) + vec2(sin(k * 9.0 + a), cos(k * 7.0 + a * 2.0)) * 0.22 * k + uLean * k * 6.0) * aSpark.w;
    vec4 mv = viewMatrix * vec4(q, 1.0);
    vK = (1.0 - k) * (0.6 + 0.4 * sin(uTime * 30.0 + a));
    gl_PointSize = clamp(0.035 * uPx / max(0.5, -mv.z), 1.0, 9.0);
    gl_Position = projectionMatrix * mv;
  }`
const SPARK_FRAG = `
  varying float vK;
  void main() {
    if (length(gl_PointCoord - 0.5) > 0.5) discard;
    gl_FragColor = vec4(vec3(3.2, 1.1, 0.2) * vK, vK);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class Parties {
  // mat: the painted timber and steel the lifts are made of, which knows planks and stone
  constructor(scene, mat) {
    this.group = new THREE.Group()
    scene.add(this.group)
    this.mat = mat
    this.made = new Map()
    this.shapes = {}
    this.people = {}
    this.uniforms = { uBeat: { value: 0 }, uHype: { value: 0 } }
    this.air = { uTime: { value: 0 }, uFog: { value: 300 }, uPx: { value: 600 }, uLean: { value: new THREE.Vector2() } }
    this.fire = new THREE.ShaderMaterial({ vertexShader: FIRE_VERT, fragmentShader: FIRE_FRAG, uniforms: this.air, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    this.spark = new THREE.ShaderMaterial({ vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG, uniforms: this.air, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })
    this.bulb = new THREE.MeshBasicMaterial({ vertexColors: true })
    this.cord = new THREE.LineBasicMaterial({ color: 0x14171a })
    // the light the two nearest fires throw. They are always in the scene: adding a light would rebuild every shader
    this.lamps = [0, 1].map(() => { const l = new THREE.PointLight(0xff9a4e, 0, 30, 1.7); scene.add(l); return l })
    this.tmp = new THREE.Object3D()
    this.hype = 0
  }
  rebuild(cfg, lite = false) {
    for (const u of this.made.values()) this.drop(u)
    this.made.clear()
    this.cfg = cfg
    this.list = cfg.party > 0 && cfg.resort?.parties ? cfg.resort.parties : []
    if (cfg.resort) cfg.resort.quiet = !(cfg.party > 0)
    this.houses = cfg.resort?.chalets || []
    for (const l of this.lamps) { l.visible = !lite && this.list.length > 0; l.intensity = 0 }
    this.lite = lite
    this.at = null
    const style = cfg.crewStyle === 'retro' ? 'retro' : 'real'
    if (style !== this.style) { // everyone changes into the look chosen for the crew
      for (const g of Object.values(this.people)) g.dispose()
      this.people = {}
      this.dance = danceMaterial(this.uniforms, style === 'retro')
      this.style = style
    }
  }
  drop(u) {
    this.group.remove(u.group)
    u.group.traverse((o) => { if (o.isInstancedMesh) { o.dispose(); o.geometry.dispose() } else if (o.geometry) o.geometry.dispose() })
  }
  // everybody jumps: 0..1, dies away
  cheer(k = 1) { this.hype = Math.max(this.hype, k) }

  // px, pz: the rider. wx: { time, dt, wind: {x, z}, night 0..1, fog metres, px (pixels a metre takes at one metre), powder }
  update(px, pz, wx) {
    if (!this.list?.length && !this.houses?.length) return
    if (!this.at || Math.hypot(px - this.at.x, pz - this.at.z) > 15) this.look(px, pz)
    this.hype = Math.max(0, this.hype - wx.dt * 0.45)
    this.uniforms.uBeat.value = wx.beat
    this.uniforms.uHype.value = this.hype
    this.air.uTime.value = wx.time
    this.air.uFog.value = Math.max(60, wx.fog)
    this.air.uPx.value = wx.px
    this.air.uLean.value.set(wx.wind.x, wx.wind.z).multiplyScalar(0.022)
    const near = []
    for (const u of this.made.values()) for (const f of u.fires) near.push([Math.hypot(f.x - px, f.z - pz), f])
    near.sort((a, b) => a[0] - b[0])
    this.lamps.forEach((l, i) => {
      const f = near[i]?.[1], t = wx.time
      if (!f) return void (l.intensity = 0)
      l.position.set(f.x + Math.sin(t * 9 + i) * 0.06, f.y + 1.1, f.z + Math.cos(t * 7.3) * 0.06)
      l.intensity = f.glow * (0.12 + 0.88 * wx.night) * (0.82 + 0.1 * Math.sin(t * 13.1 + i * 3) + 0.08 * Math.sin(t * 23.7) + 0.06 * Math.sin(t * 5.3)) * (1 + this.hype * 0.4)
    })
    this.puff(near, px, pz, wx)
    for (const u of this.made.values()) if (Math.hypot(u.p.x - px, u.p.z - pz) < u.p.r + 5) this.makeWay(u, px, pz)
    else if (u.moved) this.makeWay(u, 1e9, 1e9)
  }
  // which yards stand, one new one at a time
  look(px, pz) {
    this.at = { x: px, z: pz }
    const by = this.list.map((p, i) => [Math.hypot(p.x - px, p.z - pz), i]).sort((a, b) => a[0] - b[0])
    const want = by.filter(([d], n) => n < MOST && d < SEE).map(([, i]) => i)
    for (const [d, i] of by) if (this.made.has(i) && (d > GONE || !want.includes(i))) { this.drop(this.made.get(i)); this.made.delete(i) }
    const next = want.find((i) => !this.made.has(i))
    if (next !== undefined) {
      const u = this.build(this.list[next])
      this.group.add(u.group)
      this.made.set(next, u)
      if (want.some((i) => !this.made.has(i))) this.at = null
    }
    this.smoking = this.houses.map((k) => [Math.hypot(k.x - px, k.z - pz), k]).filter(([d]) => d < 220).sort((a, b) => a[0] - b[0]).slice(0, 5).map(([, k]) => {
      const sx = k.w ? k.w / 9.3 : k.r / CHALET_R, sz = k.w ? k.d / 7.3 : k.r / CHALET_R, sy = k.w ? Math.min(1.7, Math.max(0.55, Math.sqrt((k.w * k.d) / 68) * 0.85)) : k.kind === 'lodge' ? sx * 0.8 : sx
      const u = 2.5 * sx, v = -1.6 * sz, c = Math.cos(k.turn), s = Math.sin(k.turn)
      return { x: k.x + u * c + v * s, y: heightAt(k.x, k.z, this.cfg) + 8.8 * sy, z: k.z - u * s + v * c }
    })
  }
  shape(kind) {
    return (this.shapes[kind] ||= mergeGeometries(THINGS[kind]()))
  }
  build(p) {
    const group = new THREE.Group(), o = this.tmp, H = (x, z) => heightAt(x, z, this.cfg), fires = [], steam = [], parts = [], flames = [], sparks = []
    for (const t of p.things) {
      const y = H(t.x, t.z), sn = Math.sin(t.turn), cs = Math.cos(t.turn)
      o.position.set(t.x, y, t.z); o.rotation.set(0, t.turn, 0); o.scale.setScalar(t.s); o.updateMatrix()
      parts.push(this.shape(t.kind).clone().applyMatrix4(o.matrix))
      for (const [a, b, c, s] of BURNS[t.kind] || []) flames.push([t.x + a * cs + c * sn, y + b, t.z - a * sn + c * cs, s])
      if (SMOKES[t.kind]) fires.push({ x: t.x, y, z: t.z, smoke: SMOKES[t.kind], glow: GLOWS[t.kind] || 8, big: t.kind === 'bonfire' })
      if (t.kind === 'bonfire' || t.kind === 'pit') for (let i = 0; i < (t.kind === 'bonfire' ? 70 : 22); i++) sparks.push([t.x, y + 0.4, t.z, t.kind === 'bonfire' ? 1 : 0.5])
      if (t.kind === 'tub') steam.push({ x: t.x, y: y + 0.8, z: t.z })
    }
    const things = new THREE.Mesh(mergeGeometries(parts), this.mat)
    things.castShadow = things.receiveShadow = true
    group.add(things)
    for (const g of parts) g.dispose()

    // flames: a quad each, standing up out of the fire
    const fg = new THREE.BufferGeometry(), q = [[-1, -0.1], [1, -0.1], [1, 1], [-1, -0.1], [1, 1], [-1, 1]]
    fg.setAttribute('position', new THREE.Float32BufferAttribute(flames.flatMap(() => q.flatMap(([x, y]) => [x, y, 0])), 3))
    fg.setAttribute('aAt', new THREE.Float32BufferAttribute(flames.flatMap((f) => q.flatMap(() => f.slice(0, 3))), 3))
    fg.setAttribute('aSize', new THREE.Float32BufferAttribute(flames.flatMap((f, i) => q.flatMap(() => [f[3], rnd(i + p.x)])), 2))
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sparks.flatMap((s) => s.slice(0, 3)), 3))
    sg.setAttribute('aSpark', new THREE.Float32BufferAttribute(sparks.flatMap((s, i) => [rnd(i), rnd(i + 300), rnd(i + 600), s[3]]), 4))
    for (const m of [new THREE.Mesh(fg, this.fire), new THREE.Points(sg, this.spark)]) { m.frustumCulled = false; m.renderOrder = 3; group.add(m) }

    // coloured bulbs on a sagging cord from pole to pole
    if (p.lights.length) {
      const line = [], bulbs = []
      p.lights.forEach(([a, b], n) => {
        const ya = H(a.x, a.z) + POLE_H, yb = H(b.x, b.z) + POLE_H, m = Math.max(4, Math.round(Math.hypot(a.x - b.x, a.z - b.z) / 0.7))
        const pt = (t) => [a.x + (b.x - a.x) * t, ya + (yb - ya) * t - 0.55 * 4 * t * (1 - t), a.z + (b.z - a.z) * t]
        for (let i = 0; i < m; i++) {
          line.push(...pt(i / m), ...pt((i + 1) / m))
          const [x, y, z] = pt((i + 0.5) / m)
          bulbs.push(part(new THREE.IcosahedronGeometry(0.06, 1), BULBS[(i + n) % BULBS.length], x, y - 0.08, z))
        }
      })
      const lg = new THREE.BufferGeometry()
      lg.setAttribute('position', new THREE.Float32BufferAttribute(line, 3))
      group.add(new THREE.LineSegments(lg, this.cord), new THREE.Mesh(mergeGeometries(bulbs), this.bulb))
    }

    // the people, one mesh for everyone doing the same thing
    const crowds = []
    for (const move of new Set(p.people.map((k) => k.move))) {
      const who = p.people.filter((k) => k.move === move)
      const body = (this.people[move] ||= bake(MOVES[move], move, this.style))
      const geo = new THREE.BufferGeometry()
      geo.setIndex(body.index.clone())
      for (const [k, a] of Object.entries(body.attributes)) geo.setAttribute(k, a.clone())
      geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(who.flatMap((k) => new THREE.Color(TINTS[Math.floor(k.seed * TINTS.length)]).toArray())), 3))
      const calm = move === MOVES.indexOf('warm') || move === MOVES.indexOf('chat') || move === MOVES.indexOf('cheers')
      geo.setAttribute('aDance', new THREE.InstancedBufferAttribute(new Float32Array(who.flatMap((k) => [k.pace * (calm ? 0.22 + 0.2 * k.seed : 1), calm ? k.seed * 6.28 : k.seed * 0.6, k.hop, 0.93 + 0.14 * ((k.seed * 7) % 1)])), 4))
      const m = new THREE.InstancedMesh(geo, this.dance.mat, who.length)
      m.customDepthMaterial = this.dance.depth
      m.castShadow = m.receiveShadow = true
      m.frustumCulled = false
      for (const k of who) k.y = H(k.x, k.z)
      group.add(m)
      crowds.push({ m, who })
    }
    const u = { p, group, fires, steam, crowds, moved: true }
    this.makeWay(u, 1e9, 1e9)
    return u
  }
  // they step out of your way
  makeWay(u, px, pz) {
    const o = this.tmp
    o.scale.setScalar(1)
    u.moved = false
    for (const { m, who } of u.crowds) {
      who.forEach((k, i) => {
        const dx = k.x - px, dz = k.z - pz, d = Math.hypot(dx, dz), push = d < 1.7 ? (1.7 - d) / Math.max(d, 0.1) : 0
        if (push) u.moved = true
        const x = k.x + dx * push, z = k.z + dz * push
        o.position.set(x, push ? heightAt(x, z, this.cfg) : k.y, z)
        o.rotation.set(0, k.turn, 0)
        o.updateMatrix()
        m.setMatrixAt(i, o.matrix)
      })
      m.instanceMatrix.needsUpdate = true
    }
  }
  // smoke from the fires and the chimneys, steam off the tubs
  puff(near, px, pz, { powder, dt, wind }) {
    if (!powder || !(dt > 0)) return
    const r = () => Math.random() - 0.5
    for (const [d, f] of near) if (d < 160) for (let n = powder.count('fire' + Math.round(f.x * 7 + f.z), f.smoke, dt); n > 0; n--)
      powder.emit(f.x + r() * 0.5, f.y + (f.big ? 2 : 1), f.z + r() * 0.5, wind.x * 0.3 + r() * 0.3, 1.5 + Math.random(), wind.z * 0.3 + r() * 0.3, { life: 4.5, s0: f.big ? 0.8 : 0.35, s1: f.big ? 4 : 2, alpha: 0.2, drag: 0.12, grav: -0.12, shade: SMOKE })
    for (const u of this.made.values()) for (const s of u.steam) if (Math.hypot(s.x - px, s.z - pz) < 90) for (let n = powder.count('tub' + Math.round(s.x * 7 + s.z), 9, dt); n > 0; n--)
      powder.emit(s.x + r() * 1.8, s.y, s.z + r() * 1.8, wind.x * 0.15 + r() * 0.2, 0.5 + Math.random() * 0.4, wind.z * 0.15 + r() * 0.2, { life: 2.2, s0: 0.35, s1: 1.4, alpha: 0.17, drag: 0.3, grav: -0.1 })
    for (const c of this.smoking || []) for (let n = powder.count('roof' + Math.round(c.x * 7 + c.z), 3, dt); n > 0; n--)
      powder.emit(c.x + r() * 0.3, c.y, c.z + r() * 0.3, wind.x * 0.35 + r() * 0.2, 1.1 + Math.random() * 0.5, wind.z * 0.35 + r() * 0.2, { life: 6, s0: 0.6, s1: 3.6, alpha: 0.2, drag: 0.1, grav: -0.05, shade: CHIMNEY })
  }
}
const SMOKE = [0.42, 0.42, 0.44], CHIMNEY = [0.8, 0.81, 0.84]
