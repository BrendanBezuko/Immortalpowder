import * as THREE from 'three'
import { makeBoard, PRESS_FLAT, STANCE_TURN } from './models.js'
import { GRABS } from './tricks.js'

// A companion: one smooth skinned body in loose snow clothes, on a board. Every limb is solved from where its boot is
// strapped or its glove is holding, so knees fold when the board comes up and a hand really reaches the edge it grabs.
//
// Everything is in the board's own frame: nose -z, toe edge +x, up +y. The rider stands regular: chest to +x, left
// (leading) side to -z.
const HIP = 0.92, HIP_W = 0.1, SHOULDER = 0.47, SHOULDER_W = 0.185 // bind pose, metres; shoulders measured up from the hips
const THIGH = 0.42, SHIN = 0.42, UPPER = 0.29, FORE = 0.27, PALM = 0.07
const ANKLE = 0.143, STANCE = 0.29
export const REACH = UPPER + FORE + PALM
const B = { pelvis: 0, chest: 1, armL: 2, foreL: 3, armR: 4, foreR: 5, thighL: 6, shinL: 7, thighR: 8, shinR: 9 }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
const lerp = (a, b, k) => a + (b - a) * k
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const X = V(1), Y = V(0, 1), Z = V(0, 0, 1)

// ---------- cloth ----------
// keys: [y, front-back radius, side radius, centre x, centre z, bone a, bone b, share of b, shade]. Rings are filled in
// between them, folded a little like cloth. sq > 2 squares the section off.
let chunky = false // build everything out of a handful of flat faces, like a game of 1996
function loft(keys, { sides = 20, gap = 0.022, fold = 0, seed = 0, sq = 2, place = null } = {}) {
  if (chunky) { sides = 6; gap = 0.4; fold = 0 }
  const rings = []
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1], n = Math.max(1, Math.round(Math.abs(b[0] - a[0]) / gap))
    for (let j = 0; j < n; j++) {
      const t = j / n, s = t * t * (3 - 2 * t)
      const same = a[5] === b[5] && a[6] === b[6]
      rings.push([lerp(a[0], b[0], t), lerp(a[1], b[1], s), lerp(a[2], b[2], s), lerp(a[3], b[3], s), lerp(a[4], b[4], s), a[5], a[6], same ? lerp(a[7], b[7], t) : a[7], a[8] ?? 1])
    }
  }
  rings.push(keys[keys.length - 1])
  const pos = [], col = [], si = [], sw = [], idx = []
  const v = V()
  const put = (x, y, z, r) => {
    v.set(x, y, z)
    if (place) place(v)
    pos.push(v.x, v.y, v.z)
    const c = r[8] ?? 1
    col.push(c, c, c)
    si.push(r[5] ?? 0, r[6] ?? 0, 0, 0)
    sw.push(1 - (r[7] ?? 0), r[7] ?? 0, 0, 0)
  }
  for (const r of rings) for (let k = 0; k < sides; k++) {
    const a = (k / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
    const m = sq === 2 ? 1 : Math.pow(Math.pow(Math.abs(c), sq) + Math.pow(Math.abs(s), sq), -1 / sq)
    const f = 1 + fold * (Math.sin(r[0] * 61 + Math.sin(a + seed) * 2.6 + seed) * 0.6 + Math.sin(r[0] * 103 - a * 2 + seed * 3) * 0.4)
    put(r[3] + c * r[1] * m * f, r[0], r[4] + s * r[2] * m * f, r)
  }
  const down = keys[keys.length - 1][0] < keys[0][0]
  const tri = (a, b, c) => (down ? idx.push(a, b, c) : idx.push(a, c, b))
  for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + ((k + 1) % sides)
    tri(a, b, a + sides)
    tri(b, b + sides, a + sides)
  }
  for (const [i, flip] of [[0, true], [rings.length - 1, false]]) { // close both ends
    const r = rings[i], o = pos.length / 3
    put(r[3], r[0], r[4], r)
    for (let k = 0; k < sides; k++) {
      const a = i * sides + k, b = i * sides + ((k + 1) % sides)
      if (flip) tri(o, b, a)
      else tri(o, a, b)
    }
  }
  return { pos, col, si, sw, idx }
}

function build(parts) {
  const all = { pos: [], col: [], si: [], sw: [], idx: [] }
  for (const p of parts) {
    const o = all.pos.length / 3
    for (const k of ['pos', 'col', 'si', 'sw']) for (const n of p[k]) all[k].push(n)
    for (const i of p.idx) all.idx.push(i + o)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(all.pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(all.col, 3))
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(all.si, 4))
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(all.sw, 4))
  g.setIndex(all.idx)
  g.computeVertexNormals()
  return g
}

const ARM_OUT = 0.75 // how far the arms stand off in the bind pose
const armPlace = (s) => (v) => v.applyAxisAngle(X, -s * ARM_OUT).add(V(0, HIP + SHOULDER - 0.03, s * SHOULDER_W))

// cut: 0 dark yoke, 1 dark lower half, 2 chest band, 3 dark sleeves
function jacketGeometry(cut) {
  const k = 0.2, p = B.pelvis, c = B.chest
  const low = cut === 1 ? k : 1, mid = cut === 2 ? k : 1, top = cut === 0 ? k : 1, arm = cut === 3 || cut === 0 ? k : 1
  const at = (y) => HIP + y
  const parts = [loft([
    [at(-0.1), 0.13, 0.16, 0, 0, p, c, 0, low], [at(-0.145), 0.165, 0.195, 0, 0, p, c, 0, low], [at(-0.12), 0.176, 0.205, 0, 0, p, c, 0, low],
    [at(0), 0.165, 0.195, 0, 0, p, c, 0.05, low], [at(0.12), 0.15, 0.182, 0, 0, p, c, 0.5, low], [at(0.2), 0.152, 0.186, 0, 0, p, c, 0.85, mid],
    [at(0.3), 0.158, 0.198, 0.005, 0, p, c, 1, top], [at(0.4), 0.142, 0.218, 0, 0, p, c, 1, top], [at(0.46), 0.115, 0.19, -0.005, 0, p, c, 1, top],
    [at(0.5), 0.088, 0.105, -0.005, 0, p, c, 1, top], [at(0.53), 0.082, 0.085, 0, 0, p, c, 1, top], [at(0.6), 0.09, 0.09, 0.012, 0, p, c, 1, top], [at(0.59), 0.07, 0.07, 0.012, 0, p, c, 1, k],
  ], { sides: 28, fold: 0.022, seed: cut })]
  // the hood, folded down behind the neck
  parts.push(loft([[-0.05, 0.02, 0.05, -0.1, 0, c, c, 0, top], [-0.03, 0.055, 0.1, -0.11, 0, c, c, 0, top], [0.03, 0.062, 0.115, -0.1, 0, c, c, 0, top], [0.075, 0.03, 0.09, -0.075, 0, c, c, 0, top]],
    { sides: 16, fold: 0.05, seed: 2, place: (v) => { v.y += HIP + 0.5 } }))
  for (const [s, a, f] of [[-1, B.armL, B.foreL], [1, B.armR, B.foreR]]) {
    const e = -UPPER, w = -UPPER - FORE
    parts.push(loft([
      [0.05, 0.046, 0.036, 0, 0, c, a, 0.35, top], [0.015, 0.074, 0.066, 0, 0, c, a, 0.6, top], [-0.06, 0.077, 0.074, 0, 0, c, a, 0.95, top], [-0.12, 0.074, 0.072, 0, 0, c, a, 1, arm],
      [e + 0.07, 0.066, 0.066, 0, 0, a, f, 0, arm], [e, 0.066, 0.064, 0, 0, a, f, 0.5, arm], [e - 0.07, 0.064, 0.062, 0, 0, a, f, 1, arm],
      [w + 0.06, 0.056, 0.055, 0, 0, a, f, 1, arm], [w + 0.01, 0.052, 0.05, 0, 0, a, f, 1, k], [w, 0.03, 0.03, 0, 0, a, f, 1, k],
    ], { sides: 16, fold: 0.045, seed: s + cut * 2, place: armPlace(s) }))
  }
  return build(parts)
}

function pantsGeometry() {
  const parts = [loft([[HIP + 0.08, 0.13, 0.16, 0, 0, 0, 0, 0], [HIP - 0.04, 0.14, 0.17, 0, 0, 0, 0, 0], [HIP - 0.13, 0.1, 0.12, 0, 0, 0, 0, 0]], { sides: 20 })]
  for (const [s, a, b] of [[-1, B.thighL, B.shinL], [1, B.thighR, B.shinR]]) {
    const z = s * HIP_W, k = HIP - THIGH, p = B.pelvis
    parts.push(loft([
      [HIP + 0.04, 0.1, 0.085, 0, z, p, a, 0.2], [HIP - 0.05, 0.125, 0.1, 0, z, p, a, 0.6], [HIP - 0.14, 0.118, 0.1, 0, z, p, a, 1],
      [k + 0.1, 0.096, 0.09, 0, z, a, b, 0], [k, 0.09, 0.088, 0.004, z, a, b, 0.5], [k - 0.1, 0.088, 0.086, -0.004, z, a, b, 1],
      [HIP - 0.74, 0.092, 0.09, 0, z, a, b, 1], [HIP - 0.8, 0.098, 0.093, 0, z, a, b, 1], [HIP - 0.79, 0.06, 0.06, 0, z, a, b, 1],
    ], { sides: 20, fold: 0.04, seed: s * 2 }))
  }
  return build(parts)
}

const rigid = (keys, o) => build([loft(keys.map(([y, rx, rz, cx = 0, cz = 0]) => [y, rx, rz, cx, cz, 0, 0, 0, 1]), o)])
const BUILT = {}
function geometries(retro) {
  if (BUILT[retro]) return BUILT[retro]
  chunky = retro
  const lens = new THREE.SphereGeometry(0.128, 24, 10, -1.02, 2.04, 1.22, 0.6) // wraps the front of the face, which is +x
  lens.rotateY(Math.PI)
  const frame = new THREE.SphereGeometry(0.123, 24, 10, -1.16, 2.32, 1.12, 0.8)
  frame.rotateY(Math.PI)
  const GEO = {
    jackets: [0, 1, 2, 3].map(jacketGeometry),
    pants: pantsGeometry(),
    boot: rigid([[0.028, 0.145, 0.058, 0.035], [0.045, 0.15, 0.063, 0.035], [0.075, 0.146, 0.062, 0.035], [0.11, 0.12, 0.055, 0.018], [0.15, 0.086, 0.054, -0.008], [0.24, 0.076, 0.06, -0.018], [0.3, 0.08, 0.064, -0.02]], { sides: 20, sq: 2.6, gap: 0.015 }),
    sole: rigid([[0.012, 0.142, 0.06, 0.035], [0.034, 0.154, 0.066, 0.035]], { sides: 20, sq: 2.6 }),
    strap: new THREE.TorusGeometry(0.066, 0.011, 6, 18, Math.PI),
    glove: rigid([[0.05, 0.044, 0.042], [0.0, 0.05, 0.046], [-0.03, 0.04, 0.034], [-0.08, 0.05, 0.034, 0.004], [-0.13, 0.044, 0.03, 0.014], [-0.165, 0.022, 0.018, 0.026]], { sides: 14, sq: 2.4, gap: 0.012 }),
    thumb: rigid([[0, 0.018, 0.018], [-0.05, 0.018, 0.017, 0.012], [-0.07, 0.008, 0.008, 0.014]], { sides: 8, gap: 0.012 }),
    head: rigid([[-0.1, 0.03, 0.03, 0.03], [-0.085, 0.066, 0.055, 0.02], [-0.04, 0.09, 0.074, 0.008], [0.02, 0.1, 0.08, 0], [0.07, 0.09, 0.076, -0.004], [0.115, 0.04, 0.04, -0.004]], { sides: 20, gap: 0.012 }),
    buff: rigid([[-0.17, 0.08, 0.078, 0], [-0.11, 0.078, 0.073, 0.01], [-0.06, 0.099, 0.082, 0.011], [-0.022, 0.108, 0.086, 0.006], [-0.02, 0.08, 0.07, 0.006]], { sides: 20, gap: 0.012, fold: 0.03 }),
    helmet: rigid([[-0.075, 0.07, 0.112, -0.05], [-0.06, 0.082, 0.12, -0.044], [0.0, 0.1, 0.124, -0.032], [0.045, 0.133, 0.127, -0.004], [0.09, 0.125, 0.115, -0.004], [0.13, 0.092, 0.085, -0.004], [0.153, 0.045, 0.042, -0.004], [0.158, 0.01, 0.01, -0.004]], { sides: 26, gap: 0.01, sq: 2.15 }),
    brim: rigid([[0.044, 0.142, 0.116, 0.004], [0.054, 0.145, 0.118, 0.005], [0.064, 0.13, 0.112, 0]], { sides: 26 }),
    beanie: rigid([[0.03, 0.112, 0.104, -0.006], [0.075, 0.116, 0.106, -0.006], [0.08, 0.108, 0.1, -0.008], [0.13, 0.09, 0.085, -0.014], [0.17, 0.05, 0.05, -0.022], [0.185, 0.012, 0.012, -0.024]], { sides: 24, gap: 0.008, fold: 0.012 }),
    pom: new THREE.IcosahedronGeometry(0.036, 2),
    lens, frame,
    band: new THREE.CylinderGeometry(0.128, 0.128, 0.034, 24, 1, true),
    pack: rigid([[-0.02, 0.05, 0.1], [0.0, 0.075, 0.13], [0.2, 0.085, 0.14], [0.34, 0.07, 0.125], [0.4, 0.035, 0.09]], { sides: 24, sq: 4, fold: 0.012 }),
    shoulderStrap: new THREE.TorusGeometry(0.15, 0.016, 6, 20, Math.PI * 1.05),
  }
  chunky = false
  for (const g of Object.values(GEO).flat()) g.userData.shared = true
  return (BUILT[retro] = GEO)
}

// ---------- limbs ----------
const q1 = new THREE.Quaternion(), m1 = new THREE.Matrix4()
const ax = V(), ay = V(), az = V(), toT = V(), joint = V(), end = V(), pl = V()
// a bone hanging along its own -y, its front (+x) turned towards the pole
function aim(bone, from, to, pole) {
  ay.copy(from).sub(to).normalize()
  ax.copy(pole).addScaledVector(ay, -pole.dot(ay))
  if (ax.lengthSq() < 1e-6) ax.set(ay.y, -ay.x, 0)
  ax.normalize()
  az.crossVectors(ax, ay)
  bone.position.copy(from)
  bone.quaternion.setFromRotationMatrix(m1.makeBasis(ax, ay, az))
}
// two bones from a to t, bending towards the pole. front: which way the cloth's front points when it is not the pole.
function limb(b1, b2, a, t, l1, l2, pole, back = false) {
  toT.copy(t).sub(a)
  const d = clamp(toT.length(), Math.abs(l1 - l2) + 0.05, l1 + l2 - 0.002)
  toT.normalize()
  pl.copy(pole).addScaledVector(toT, -pole.dot(toT)).normalize()
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x))
  joint.copy(a).addScaledVector(toT, x).addScaledVector(pl, h)
  end.copy(a).addScaledVector(toT, d)
  if (back) pl.negate()
  aim(b1, a, joint, pl)
  aim(b2, joint, end, pl)
}

const PANTS = [0x26324a, 0x6b5a3e, 0x2a2c31, 0x45543f, 0x5a2f35, 0x7d8590]
const SKIN = [0xe8b894, 0xc68c64, 0x8d5a3c, 0xf1c9a5]
const HEAD = [0x23262e, 0xc9482f, 0xe6e4dc, 0x2d5a4d, 0xd9a02f, 0x3a4a78]

// retro: a woman off an early 3D console: flat faces, loud ski suit, painted eyes and a ponytail.
const LOUD = [[0xff2f92, 0x19c8c4], [0x7a3cff, 0xffd21f], [0x10b7a0, 0xff6a2b]], HAIR = [0xd8a531, 0x5a2a1a, 0x1d1a20]
export function makeRider(jacketColor, boardColor, variant = 0, style = 'real') {
  const retro = style === 'retro'
  const G = geometries(retro)
  const root = new THREE.Group()
  const std = (color, roughness = 0.85, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, flatShading: retro, ...more })
  const loud = LOUD[variant % LOUD.length]
  const jacket = std(retro ? loud[0] : jacketColor, 0.78, { vertexColors: true })
  const pants = std(retro ? loud[1] : PANTS[variant % PANTS.length], 0.88)
  const dark = std(0x17181b, 0.7), skin = std(SKIN[variant % 4], 0.65)
  const gear = std(HEAD[variant % HEAD.length], variant % 3 === 1 ? 0.95 : 0.35)
  const buffM = std(HEAD[(variant + 3) % HEAD.length], 0.95)
  const lensM = std([0xff9a3c, 0x4fa8ff, 0xb6f0c8, 0xd070ff][variant % 4], 0.12, { metalness: 0.65 })
  const mesh = (geo, mat, parent, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    m.castShadow = true
    parent.add(m)
    return m
  }

  // the board, with the boots strapped to it
  const board = makeBoard(new THREE.MeshStandardMaterial({ color: boardColor, roughness: 0.35 }), std(0xffffff, 0.5))
  root.add(board)
  const feet = [-1, 1].map((s) => {
    const f = new THREE.Group()
    f.position.set(-0.012, 0.0085, s * STANCE) // soles down on the bindings' footbeds
    f.rotation.y = STANCE_TURN[s < 0 ? 0 : 1] // duck stance: toes turned out, as the bindings are
    board.add(f)
    mesh(G.boot, dark, f)
    mesh(G.sole, dark, f)
    return f
  })

  const bones = Object.keys(B).map((name) => Object.assign(new THREE.Bone(), { name }))
  root.add(...bones)
  const set = (i, x, y, z, rx = 0) => {
    bones[i].position.set(x, y, z)
    bones[i].rotation.set(rx, 0, 0)
  }
  set(B.pelvis, 0, HIP, 0)
  set(B.chest, 0, HIP, 0)
  for (const [s, a, f, t, sh] of [[-1, B.armL, B.foreL, B.thighL, B.shinL], [1, B.armR, B.foreR, B.thighR, B.shinR]]) {
    const o = V(0, 0, 0), e = V(0, -UPPER, 0)
    armPlace(s)(o)
    armPlace(s)(e)
    set(a, o.x, o.y, o.z, -s * ARM_OUT)
    set(f, e.x, e.y, e.z, -s * ARM_OUT)
    set(t, 0, HIP, s * HIP_W)
    set(sh, 0, HIP - THIGH, s * HIP_W)
  }
  root.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton(bones)
  for (const [geo, mat] of [[G.jackets[variant % 4], jacket], [G.pants, pants]]) {
    const m = new THREE.SkinnedMesh(geo, mat)
    m.castShadow = true
    m.frustumCulled = false // its bounds are those of the bind pose
    root.add(m)
    m.bind(skeleton, new THREE.Matrix4())
  }

  const chest = bones[B.chest], pelvis = bones[B.pelvis]
  const head = new THREE.Group()
  root.add(head)
  mesh(G.head, skin, head)
  if (retro) {
    const box = (x, y, z, sx, sy, sz, mat, parent = head) => mesh(new THREE.BoxGeometry(sx, sy, sz), mat, parent, x, y, z)
    const hair = std(HAIR[variant % HAIR.length], 0.8), white = std(0xffffff, 0.6), iris = std(0x1c2a4a, 0.5), lips = std(0xb8333f, 0.6)
    box(-0.03, 0.095, 0, 0.17, 0.07, 0.19, hair) // the crown, a fringe, the sides
    box(0.075, 0.085, 0, 0.05, 0.035, 0.17, hair)
    for (const k of [-1, 1]) {
      box(-0.02, 0.01, k * 0.085, 0.12, 0.15, 0.025, hair)
      box(0.088, 0.03, k * 0.034, 0.012, 0.024, 0.036, white)
      box(0.095, 0.03, k * 0.03, 0.006, 0.02, 0.016, iris)
    }
    box(0.088, -0.045, 0, 0.02, 0.012, 0.045, lips)
    box(0.1, 0.0, 0, 0.022, 0.034, 0.02, skin)
    mesh(G.band, buffM, head, -0.01, 0.07, 0).scale.set(0.82, 1.1, 0.86)
    const tail = new THREE.Group() // tied up high, and it swings
    tail.position.set(-0.11, 0.1, 0)
    head.add(tail)
    box(-0.02, 0.01, 0, 0.05, 0.05, 0.06, buffM, tail)
    box(-0.06, -0.06, 0, 0.07, 0.16, 0.075, hair, tail)
    box(-0.08, -0.19, 0, 0.05, 0.14, 0.05, hair, tail)
    head.userData.tail = tail
  } else {
  mesh(G.buff, buffM, head)
  mesh(G.frame, dark, head, -0.002, 0.012, 0)
  mesh(G.lens, lensM, head, 0.002, 0.012, 0)
  if (variant % 3 === 1) {
    mesh(G.beanie, gear, head)
    if (variant % 2) mesh(G.pom, buffM, head, -0.024, 0.2, 0)
  } else {
    mesh(G.helmet, gear, head)
    mesh(G.brim, dark, head)
  }
  mesh(G.band, dark, head, -0.01, 0.02, 0).scale.set(0.98, 1, variant % 3 === 1 ? 0.86 : 0.985) // goggle strap
  }
  if (variant % 2 === 0 && !retro) {
    mesh(G.pack, std([0x30343c, 0x7a3b2a, 0x2f4d45][(variant / 2) % 3], 0.85), chest, -0.225, 0.04, 0)
    for (const s of [-1, 1]) mesh(G.shoulderStrap, dark, chest, -0.01, 0.33, s * 0.1).rotation.z = -0.45
  }
  const palms = [B.foreL, B.foreR].map((i, k) => {
    const hand = new THREE.Group()
    hand.position.y = -FORE
    bones[i].add(hand)
    mesh(G.glove, dark, hand)
    const th = mesh(G.thumb, dark, hand, 0.035, -0.05, k ? -0.02 : 0.02)
    th.rotation.set(0, 0, 0.7)
    return hand
  })

  // ---------- posing ----------
  const s = { crouch: 0.3, air: 0, edge: 0, look: Math.PI / 2, grab: 0, cheer: 0, crash: 0, twist: 0, press: 0, up: V(0, 1, 0), hold: [0, 0], at: [V(), V()], lift: 0, rx: 0, ry: 0, rz: 0 }
  const U = V(), hipC = V(), qBody = new THREE.Quaternion(), qC = new THREE.Quaternion(), tmp = V(), tmp2 = V(), pole = V(), want = V()
  const shoulders = [V(), V()], hands = [V(), V()]
  // o: crouch 0..1, edge -1..1, up (which way is up, in the board's frame), look (yaw of the line of travel; pi/2 is
  // over the nose), grab (a name from GRABS), air / cheer / crash 0..1, spin (-1..1 winding), press (-1 tail .. 1 nose)
  root.userData.pose = (o = {}, dt = 1) => {
    const ease = (rate) => 1 - Math.exp(-rate * dt)
    const g = GRABS[o.grab] || null
    const to = (key, v, rate) => { s[key] += ((v ?? 0) - s[key]) * ease(rate) }
    to('crouch', clamp(o.crouch ?? 0.3, 0, 1), 12)
    to('air', o.air, 9)
    to('edge', o.edge, 12)
    to('cheer', o.cheer, 8)
    to('crash', o.crash, 10)
    to('twist', o.spin, 7)
    to('press', o.press, 9)
    to('grab', g ? 1 : 0, 10)
    for (const k of ['lift', 'rx', 'ry', 'rz']) to(k, g ? g.pose[k] : 0, 10)
    s.look += (clamp(o.look ?? Math.PI / 2, -1.9, 1.9) - s.look) * ease(9)
    s.up.lerp(o.up || Y, ease(8)).normalize()
    const t = o.t || 0

    // the board: on its edge in a carve, tipped up off the pressed end in a press, pulled up and tweaked in a grab
    const roll = -s.edge * 0.5
    board.position.set(0, 0.02 + Math.abs(Math.sin(roll)) * 0.12 + PRESS_FLAT * Math.sin(Math.abs(s.press) * 0.32) + s.lift * 0.85, 0)
    board.rotation.set(s.rx - s.press * 0.32, s.ry, s.rz + roll)
    board.updateMatrix()

    // hips: over the board, between square to the slope and plumb, leaning into the turn, sitting back as they bend
    const c = clamp(s.crouch + s.grab * 0.15 + s.crash * 0.3, 0, 1)
    U.copy(Y).multiplyScalar(0.4).addScaledVector(s.up, 0.6)
    U.x += Math.cos(s.look - Math.PI / 2) * s.edge * 0.42
    U.z += -Math.sin(s.look - Math.PI / 2) * s.edge * 0.42 + s.press * -0.5
    U.normalize()
    const tall = lerp(0.9, 0.55, c)
    hipC.copy(U).multiplyScalar(tall)
    hipC.x -= 0.05 + 0.13 * c
    hipC.z += 0.03
    // never further than the legs are long, never folded through the knees
    for (let k = 0; k < 3; k++) for (const f of feet) {
      tmp.set(0, ANKLE, 0).applyMatrix4(f.matrix).applyMatrix4(board.matrix)
      tmp2.copy(hipC).sub(tmp)
      const d = tmp2.length(), lim = clamp(d, 0.34, THIGH + SHIN - 0.03)
      hipC.addScaledVector(tmp2.multiplyScalar(1 / d), lim - d)
    }
    ay.copy(U)
    ax.copy(X).addScaledVector(ay, -ay.x).normalize()
    az.crossVectors(ax, ay)
    qBody.setFromRotationMatrix(m1.makeBasis(ax, ay, az))
    const open = clamp(s.look, -1.2, 1.2) // the shoulders open towards where you are going
    pelvis.position.copy(hipC)
    pelvis.quaternion.copy(qBody).multiply(q1.setFromAxisAngle(Y, open * 0.16 + s.twist * 0.2))

    // hands: out for balance, up in the air, or closed on the board
    const at = g ? [g.lead, g.rear] : [null, null]
    const bendTo = (pitch, side) => {
      qC.copy(qBody).multiply(q1.setFromAxisAngle(Y, (open * 0.36 + s.twist * 0.55) * (1 - s.grab * 0.6)))
      qC.multiply(q1.setFromAxisAngle(X, side)).multiply(q1.setFromAxisAngle(Z, -pitch))
      for (const i of [0, 1]) shoulders[i].set(0, SHOULDER - 0.03, (i ? 1 : -1) * SHOULDER_W).applyQuaternion(qC).add(hipC)
    }
    const rest = 0.16 + 0.5 * c + s.crash * 0.4
    let pitch = rest, side = 0
    for (const i of [0, 1]) {
      s.hold[i] += ((at[i] ? 1 : 0) - s.hold[i]) * ease(11)
      if (at[i]) s.at[i].set(at[i][0], 0.02, at[i][1])
    }
    const held = [0, 1].filter((i) => s.hold[i] > 0.02)
    bendTo(pitch, 0)
    if (held.length) {
      // fold at the waist just far enough for the hand to get there
      let bestD = Infinity, bp = pitch, bs = 0
      for (let a = 0; a <= 6; a++) for (let b = -3; b <= 3; b++) {
        const pp = rest + a * 0.17, ss = b * 0.2
        bendTo(pp, ss)
        let miss = a * 0.012 + Math.abs(b) * 0.012
        for (const i of held) miss += Math.max(0, shoulders[i].distanceTo(tmp.copy(s.at[i]).applyMatrix4(board.matrix)) - REACH + 0.03) * 4
        if (miss < bestD) { bestD = miss; bp = pp; bs = ss }
      }
      const k = Math.max(...s.hold)
      s.bp = lerp(s.bp ?? rest, bp, ease(14))
      s.bs = lerp(s.bs ?? 0, bs, ease(14))
      pitch = lerp(rest, s.bp, k)
      side = s.bs * k
      bendTo(pitch, side)
    } else { s.bp = rest; s.bs = 0 }
    chest.position.copy(hipC)
    chest.quaternion.copy(qC)

    for (const i of [0, 1]) {
      const sg = i ? 1 : -1, wob = Math.sin(t * 1.7 + i * 2)
      const lowX = 0.2, lowY = -0.3 + 0.1 * c, lowZ = sg * 0.27
      want.set(lerp(lowX, 0.1, s.air), lerp(lowY, 0.02, s.air) + wob * 0.025 - s.edge * sg * 0.06, lerp(lowZ, sg * 0.42, s.air))
      want.x += s.twist * sg * 0.18 // wound into the spin
      if (i) want.lerp(tmp.set(0.12, 0.5 + Math.sin(t * 11) * 0.05, 0.12), s.cheer) // fist up
      if (s.crash > 0.01) want.lerp(tmp.set(0.2, 0.3 + 0.25 * Math.sin(t * 13 + i * 2), sg * 0.38), s.crash)
      if (o.reach?.[i]) want.set(...o.reach[i]) // told exactly where: metres from the shoulder, in front, up, to the right
      want.applyQuaternion(qC).add(shoulders[i])
      if (s.hold[i] > 0.001) want.lerp(tmp.copy(s.at[i]).applyMatrix4(board.matrix), s.hold[i])
      // stop short by the length of the palm, along the line of the arm
      tmp.copy(want).sub(shoulders[i])
      const d = tmp.length()
      hands[i].copy(shoulders[i]).addScaledVector(tmp, Math.max(0.12, d - PALM) / d)
      pole.set(-0.7, -0.45, sg * 0.55).applyQuaternion(qC)
      limb(bones[i ? B.armR : B.armL], bones[i ? B.foreR : B.foreL], shoulders[i], hands[i], UPPER, FORE, pole, true)
    }
    for (const i of [0, 1]) {
      const sg = i ? 1 : -1
      tmp.set(0, 0, sg * HIP_W).applyQuaternion(pelvis.quaternion).add(hipC)
      tmp2.set(-0.015, ANKLE, 0).applyMatrix4(feet[i].matrix).applyMatrix4(board.matrix)
      pole.set(1, 0.1, sg * 0.35).applyQuaternion(board.quaternion)
      limb(bones[i ? B.thighR : B.thighL], bones[i ? B.shinR : B.shinL], tmp, tmp2, THIGH, SHIN, pole)
    }
    // the head stays level and looks down the line
    head.position.set(0.02, SHOULDER + 0.19, 0).applyQuaternion(qC).add(hipC)
    head.quaternion.copy(qBody).multiply(q1.setFromAxisAngle(Y, s.look)).multiply(q1.setFromAxisAngle(Z, -0.12 - 0.12 * s.grab))
    const tail = head.userData.tail
    if (tail) tail.rotation.set(Math.sin(t * 5.3) * 0.16 - s.edge * 0.4, 0, -0.35 - 0.5 * s.air + Math.sin(t * 7.1) * 0.09)
  }
  for (const f of feet) f.updateMatrix()
  root.userData.jacketMat = jacket
  root.userData.palms = palms
  root.userData.board = board
  root.userData.feet = feet
  root.userData.dispose = () => {
    skeleton.dispose()
    root.traverse((m) => m.material && [].concat(m.material).forEach((x) => x.dispose()))
  }
  root.userData.pose({}, 9)
  return root
}
