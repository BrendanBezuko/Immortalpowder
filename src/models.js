import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// All models are generated in code: no external assets, no licensing questions, fully editable.

// mergeGeometries returns null unless every part is indexed (or none is), which would crash the render loop.
function merge(parts) {
  const g = mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))
  if (!g) throw new Error('model geometry merge failed (attribute mismatch)')
  return g
}

function paint(geo, fn) {
  const pos = geo.attributes.position
  const arr = new Float32Array(pos.count * 3)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    fn(c, pos.getX(i), pos.getY(i), pos.getZ(i))
    arr.set([c.r, c.g, c.b], i * 3)
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3))
  return geo
}
const hash = (a, b) => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return s - Math.floor(s)
}

// Layered snowy pine. Snow is heaviest toward each tier's top and fades to green at the skirt.
export function makePineGeometry() {
  const parts = []
  const trunk = new THREE.CylinderGeometry(0.2, 0.42, 2.4, 7)
  trunk.translate(0, 1.2, 0)
  parts.push(paint(trunk, (c) => c.set(0x5a4030)))
  const tiers = 5
  for (let i = 0; i < tiers; i++) {
    const r = 2.7 - i * 0.48
    const h = 2.7 - i * 0.18
    const y0 = 1.5 + i * 1.45
    const cone = new THREE.ConeGeometry(r, h, 10, 1, true)
    cone.translate(0, y0 + h / 2, 0)
    // irregular skirt
    const p = cone.attributes.position
    for (let v = 0; v < p.count; v++) {
      const rad = Math.hypot(p.getX(v), p.getZ(v))
      if (rad > 0.01) {
        const k = 1 + (hash(v, i) - 0.5) * 0.18
        p.setX(v, p.getX(v) * k)
        p.setZ(v, p.getZ(v) * k)
      }
    }
    cone.computeVertexNormals()
    parts.push(
      paint(cone, (c, x, y, z) => {
        const t = 1 - Math.min(1, Math.hypot(x, z) / r) // 0 at skirt, 1 at tip
        c.setRGB(0.12 + hash(i, 1) * 0.05, 0.3 + hash(i, 2) * 0.06, 0.22)
        c.lerp(new THREE.Color(0xf6faff), 0.15 + 0.8 * t * t)
      })
    )
  }
  return merge(parts)
}

// Lumpy boulder with a snow cap.
export function makeRockGeometry() {
  const g = new THREE.IcosahedronGeometry(1, 1)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const k = 0.78 + hash(Math.round(p.getX(i) * 9), Math.round(p.getZ(i) * 9 + p.getY(i) * 5)) * 0.4
    p.setXYZ(i, p.getX(i) * k * 1.15, p.getY(i) * k * 0.8, p.getZ(i) * k)
  }
  g.computeVertexNormals()
  paint(g, (c, x, y) => {
    c.set(0x70757e).lerp(new THREE.Color(0xf6faff), Math.min(1, Math.max(0, y * 1.6 + 0.2)))
  })
  g.translate(0, 0.35, 0)
  return g
}

function boardGeometry(len = 1.9, wid = 0.28) {
  const a = wid / 2, b = len / 2, n = 4
  const shape = new THREE.Shape()
  for (let i = 0; i <= 56; i++) {
    const t = (i / 56) * Math.PI * 2
    const cx = Math.cos(t), sy = Math.sin(t)
    const x = a * Math.sign(cx) * Math.abs(cx) ** (2 / n)
    const y = b * Math.sign(sy) * Math.abs(sy) ** (2 / n)
    i === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)
  }
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 2, curveSegments: 4 })
  g.rotateX(-Math.PI / 2)
  g.translate(0, -0.02, 0)
  return g
}
const BOARD_GEO = boardGeometry()

export function makeBoard(boardMat, accentMat) {
  const g = new THREE.Group()
  const deck = new THREE.Mesh(BOARD_GEO, boardMat)
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.006, 1.55), accentMat)
  stripe.position.y = 0.032
  const dark = new THREE.MeshLambertMaterial({ color: 0x1d2330 })
  for (const z of [-0.38, 0.38]) {
    const bind = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.2), dark)
    bind.position.set(0, 0.05, z)
    g.add(bind)
  }
  g.add(deck, stripe)
  deck.castShadow = true
  return g
}

// What you see in first person: board, two boots with pant legs, gloved hands.
export function makeFirstPersonRig(boardMat, accentMat) {
  const rig = new THREE.Group()
  const board = makeBoard(boardMat, accentMat)
  rig.add(board)
  const boot = new THREE.MeshLambertMaterial({ color: 0x20242c })
  const pants = new THREE.MeshLambertMaterial({ color: 0x27344f })
  for (const z of [-0.38, 0.38]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.2, 0.16), boot)
    b.position.set(0, 0.17, z)
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.9, 8), pants)
    leg.position.set(0, 0.62, z * 0.9 + 0.1)
    leg.rotation.x = -0.35
    board.add(b, leg)
  }
  const glove = new THREE.MeshLambertMaterial({ color: 0x1b1b1f })
  const sleeve = new THREE.MeshLambertMaterial({ color: 0xd9412a })
  const hands = new THREE.Group()
  for (const s of [-1, 1]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), glove)
    hand.scale.set(1, 0.8, 1.3)
    hand.position.set(s * 0.5, -0.62, -0.85)
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.8, 8), sleeve)
    arm.position.set(s * 0.55, -0.7, -0.42)
    arm.rotation.set(Math.PI / 2 - 0.25, 0, s * -0.12)
    hands.add(hand, arm)
  }
  rig.userData.hands = hands
  return { rig, board, hands }
}

// Crew member: crouched sideways stance, helmet + goggles, backpack, jacket tint exposed for live recolor.
export function makeRider(jacketColor, boardColor) {
  const root = new THREE.Group()
  const jacket = new THREE.MeshLambertMaterial({ color: jacketColor })
  const pants = new THREE.MeshLambertMaterial({ color: 0x23304a })
  const skin = new THREE.MeshLambertMaterial({ color: 0xe8b894 })
  const dark = new THREE.MeshLambertMaterial({ color: 0x1c1f26 })
  const goggle = new THREE.MeshLambertMaterial({ color: 0xffb347, emissive: 0x442200 })
  const bm = new THREE.MeshLambertMaterial({ color: boardColor })
  const am = new THREE.MeshLambertMaterial({ color: 0xffffff })
  root.add(makeBoard(bm, am).translateY(0.02))

  const body = new THREE.Group()
  body.rotation.y = Math.PI / 2 // sideways stance
  body.rotation.x = 0.18 // crouch lean
  body.position.y = 0.2
  const add = (m, x, y, z) => {
    m.position.set(x, y, z)
    m.castShadow = true
    body.add(m)
    return m
  }
  for (const s of [-1, 1]) {
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.62, 8), pants), s * 0.18, 0.5, 0.06).rotation.x = s * 0.2
    add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.3), dark), s * 0.18, 0.07, 0.02)
    add(new THREE.Mesh(new THREE.CapsuleGeometry(0.075, 0.45, 4, 8), jacket), s * 0.38, 1.0, 0.1).rotation.z = s * -0.5
    add(new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 6), dark), s * 0.5, 0.78, 0.12)
  }
  add(new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.4, 4, 10), jacket), 0, 1.0, 0)
  add(new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.42, 0.18), dark), 0, 1.05, 0.2) // backpack
  add(new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 10), skin), 0, 1.58, -0.02)
  add(new THREE.Mesh(new THREE.SphereGeometry(0.21, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), jacket), 0, 1.62, -0.02) // helmet
  add(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.1), goggle), 0, 1.58, -0.17)
  root.add(body)
  root.userData.jacketMat = jacket
  return root
}

// Tall, narrow spruce: many small drooping tiers.
export function makeSpruceGeometry() {
  const parts = []
  const trunk = new THREE.CylinderGeometry(0.15, 0.3, 2, 6)
  trunk.translate(0, 1, 0)
  parts.push(paint(trunk, (c) => c.set(0x4a3a2c)))
  const tiers = 8
  for (let i = 0; i < tiers; i++) {
    const r = 1.75 - i * 0.19
    const h = 1.8
    const y0 = 1.3 + i * 0.95
    const cone = new THREE.ConeGeometry(r, h, 8, 1, true)
    cone.translate(0, y0 + h / 2, 0)
    parts.push(
      paint(cone, (c, x, y, z) => {
        const t = 1 - Math.min(1, Math.hypot(x, z) / r)
        c.setRGB(0.07, 0.2 + hash(i, 7) * 0.05, 0.17)
        c.lerp(new THREE.Color(0xf2f7ff), 0.1 + 0.7 * t * t)
      })
    )
  }
  return merge(parts)
}

// Leafless aspen/larch: pale trunk, a few angled branches, snow clumps.
export function makeAspenGeometry() {
  const parts = []
  const trunk = new THREE.CylinderGeometry(0.1, 0.2, 7, 6)
  trunk.translate(0, 3.5, 0)
  parts.push(paint(trunk, (c, x, y) => c.set(hash(Math.round(y * 3), 1) > 0.8 ? 0x3a3a38 : 0xe6e2d6)))
  for (let i = 0; i < 7; i++) {
    const br = new THREE.CylinderGeometry(0.03, 0.07, 1.8, 4)
    br.translate(0, 0.9, 0)
    br.rotateZ(0.7 + (i % 2) * 0.3)
    br.rotateY(i * 2.4)
    br.translate(0, 2.6 + i * 0.6, 0)
    parts.push(paint(br, (c) => c.set(0xcfc9b8)))
    const clump = new THREE.IcosahedronGeometry(0.28, 0)
    clump.translate(Math.cos(i * 2.4) * -1.1 * (0.7 + (i % 2) * 0.3) * -1, 3.7 + i * 0.6, Math.sin(i * 2.4) * 1.1)
    parts.push(paint(clump, (c) => c.set(0xf6faff)))
  }
  return merge(parts)
}
