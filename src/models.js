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

// A real snowboard outline: wide tips, narrower waist (sidecut), tapered rounded nose/tail,
// and rocker-camber profile with upturned tips. Lofted from cross-sections along the length.
function boardGeometry(len = 1.58, waist = 0.25, tip = 0.292) {
  const N = 48, M = 7 // along length, across width
  const half = len / 2
  const widthAt = (u) => { // u in -1..1 along the board
    const a = Math.abs(u)
    const sidecut = waist / 2 + (tip - waist) / 2 * Math.pow(a, 2.2)
    const round = a > 0.88 ? Math.sqrt(Math.max(0, 1 - Math.pow((a - 0.88) / 0.12, 2))) : 1
    return sidecut * (0.18 + 0.82 * round)
  }
  const heightAt = (u) => { // camber in the middle, tips rolled up
    const a = Math.abs(u)
    return a < 0.72 ? 0.012 * Math.cos((a / 0.72) * Math.PI / 2) : 0.012 * 0 + 0.17 * Math.pow((a - 0.72) / 0.28, 2.2) * 0.35
  }
  const pos = [], idx = []
  const T = 0.028
  for (let k = 0; k < 2; k++) // 0 = top, 1 = base
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * 2 - 1
      for (let m = 0; m <= M; m++) {
        const v = (m / M) * 2 - 1
        const x = v * widthAt(u)
        const edgeRoll = Math.pow(Math.abs(v), 3) * 0.012
        const y = heightAt(u) + (k === 0 ? T - edgeRoll : 0)
        pos.push(x, y, u * half)
      }
    }
  const row = M + 1
  const layer = (N + 1) * row
  const quad = (a, b, c, d, flip) => (flip ? idx.push(a, c, b, b, c, d) : idx.push(a, b, c, b, d, c))
  for (let k = 0; k < 2; k++)
    for (let i = 0; i < N; i++)
      for (let m = 0; m < M; m++) {
        const a = k * layer + i * row + m
        quad(a, a + 1, a + row, a + row + 1, k === 1)
      }
  for (const m of [0, M]) // side walls
    for (let i = 0; i < N; i++) {
      const t0 = i * row + m, t1 = (i + 1) * row + m
      quad(t0, t1, t0 + layer, t1 + layer, m === 0)
    }
  for (const i of [0, N]) // nose / tail caps
    for (let m = 0; m < M; m++) {
      const t0 = i * row + m
      quad(t0, t0 + 1, t0 + layer, t0 + 1 + layer, i === N)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  g.translate(0, -0.02, 0)
  return g
}
const BOARD_GEO = boardGeometry()

export function makeBoard(boardMat, accentMat) {
  const g = new THREE.Group()
  const deck = new THREE.Mesh(BOARD_GEO, boardMat)
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.004, 1.1), accentMat)
  stripe.position.y = 0.012
  const dark = new THREE.MeshLambertMaterial({ color: 0x1d2330 })
  for (const z of [-0.3, 0.3]) { // binding: base plate, heel cup and highback
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.025, 0.17), dark)
    plate.position.set(0, 0.026, z)
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.2, 0.17), dark) // highback on the heel edge
    back.position.set(-0.12, 0.13, z)
    back.rotation.z = 0.25
    g.add(plate, back)
  }
  g.add(deck, stripe)
  deck.castShadow = true
  return g
}

// What you see in first person: board, boots, and gloved hands.
export function makeFirstPersonRig(boardMat, accentMat) {
  const rig = new THREE.Group()
  const board = makeBoard(boardMat, accentMat)
  rig.add(board)
  const boot = new THREE.MeshLambertMaterial({ color: 0x20242c })
  for (const z of [-0.3, 0.3]) { // boots sit across the board
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.31, 0.2, 0.14), boot)
    b.position.set(0, 0.14, z)
    board.add(b)
  }
  const glove = new THREE.MeshLambertMaterial({ color: 0x1b1b1f })
  const sleeve = new THREE.MeshLambertMaterial({ color: 0xd9412a })
  const hands = new THREE.Group()
  for (const s of [-1, 1]) {
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), glove)
    hand.scale.set(0.8, 0.65, 1.1)
    hand.position.set(s * 0.5, -0.62, -0.85)
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.09, 0.8, 8), sleeve)
    arm.position.set(s * 0.55, -0.7, -0.42)
    arm.rotation.set(Math.PI / 2 - 0.25, 0, s * -0.12)
    hands.add(hand, arm)
  }
  rig.userData.hands = hands
  return { rig, board, hands }
}

// Crew member: jointed rider in a sideways snowboard stance. root.userData.pose(crouch) re-poses the legs
// (two-link knee bend that keeps the boots planted) and leans the torso; jacket tint stays live-editable.
export function makeRider(jacketColor, boardColor, variant = 0) {
  const root = new THREE.Group()
  const std = (color, rough = 0.85) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0 })
  const jacket = std(jacketColor)
  const panel = std(new THREE.Color(jacketColor).offsetHSL(0.04, -0.1, 0.22))
  const pantsColors = [0x23304a, 0x2d3a2f, 0x3a3236, 0x1f2430]
  const pants = std(pantsColors[variant % pantsColors.length])
  const skin = std([0xe8b894, 0xc68c64, 0x8d5a3c, 0xf1c9a5][variant % 4], 0.7)
  const dark = std(0x1c1f26, 0.7)
  const glove = std(0x24262c, 0.6)
  const lens = new THREE.MeshStandardMaterial({ color: [0xffb347, 0x6fb7ff, 0xd9d9e8][variant % 3], roughness: 0.15, metalness: 0.5 })
  const headgear = std([0x2b3140, 0xd8d8d8, 0xb23a2a, 0x2d5a3d][variant % 4], 0.5)
  const bm = new THREE.MeshStandardMaterial({ color: boardColor, roughness: 0.4 })
  const am = std(0xffffff, 0.5)
  const board = makeBoard(bm, am)
  board.position.y = 0.02
  root.add(board)

  const body = new THREE.Group()
  body.rotation.y = -Math.PI / 2 // regular stance: chest toward the rider's right, shoulders along the board
  root.add(body)
  const cast = (m) => {
    m.castShadow = true
    return m
  }

  const L = 0.42
  const legs = []
  for (const sx of [-0.34, 0.34]) {
    const bootM = cast(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.34), dark))
    bootM.position.set(sx, 0.1, -0.02)
    body.add(bootM)
    const shin = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.078, L - 0.12, 4, 8), pants))
    const thigh = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.095, L - 0.14, 4, 8), pants))
    body.add(shin, thigh)
    legs.push({ shin, thigh, sx })
  }
  const pelvis = new THREE.Group()
  body.add(pelvis)
  pelvis.add(cast(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.2, 0.3), pants)))
  const torso = new THREE.Group()
  torso.position.y = 0.08
  pelvis.add(torso)
  const chest = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.21, 0.34, 6, 12), jacket))
  chest.position.y = 0.36
  chest.scale.set(1.15, 1, 0.82)
  torso.add(chest)
  const band = cast(new THREE.Mesh(new THREE.CylinderGeometry(0.255, 0.25, 0.1, 14, 1, true), panel))
  band.position.y = 0.34
  band.scale.set(1.15, 1, 0.82)
  torso.add(band)
  const pack = cast(new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.46, 0.2), std(0x30343c, 0.8)))
  pack.position.set(0, 0.4, 0.24)
  torso.add(pack)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 8), skin)
  neck.position.y = 0.72
  torso.add(neck)
  const head = new THREE.Group()
  head.position.y = 0.88
  torso.add(head)
  head.add(cast(new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), skin)))
  const gear = cast(new THREE.Mesh(new THREE.SphereGeometry(0.135, 14, 10, 0, Math.PI * 2, 0, variant % 2 ? Math.PI * 0.56 : Math.PI * 0.5), headgear))
  gear.position.y = 0.02
  head.add(gear)
  const goggle = new THREE.Mesh(new THREE.CylinderGeometry(0.128, 0.128, 0.07, 14, 1, true, -1.15, 2.3), lens)
  goggle.position.set(0, 0.02, 0)
  goggle.rotation.y = Math.PI // face toward -z (forward)
  head.add(goggle)
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.128, 0.012, 6, 16), dark)
  strap.rotation.x = Math.PI / 2
  strap.position.y = 0.02
  head.add(strap)

  // arms: upper arm angled out, forearm forward, glove
  const arms = []
  for (const s of [-1, 1]) {
    const sh = new THREE.Group()
    sh.position.set(s * 0.29, 0.56, 0)
    torso.add(sh)
    const up = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.2, 4, 8), jacket))
    up.position.y = -0.14
    sh.add(up)
    const el = new THREE.Group()
    el.position.y = -0.3
    sh.add(el)
    const fore = cast(new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.2, 4, 8), jacket))
    fore.position.y = -0.14
    el.add(fore)
    const gl = cast(new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 8), glove))
    gl.position.y = -0.3
    gl.scale.set(0.9, 1.1, 1)
    el.add(gl)
    arms.push({ sh, el, s })
  }

  root.userData.jacketMat = jacket
  root.userData.panelMat = panel
  root.userData.pose = (crouch = 0.3, t = 0, edge = 0) => {
    const phi = 0.14 + 0.62 * Math.min(1, Math.max(0, crouch))
    const c = Math.cos(phi), sn = Math.sin(phi)
    for (const { shin, thigh, sx } of legs) {
      shin.rotation.x = -phi
      shin.position.set(sx, 0.14 + (L / 2) * c, -(L / 2) * sn)
      thigh.rotation.x = phi
      thigh.position.set(sx, 0.14 + L * c + (L / 2) * c, -L * sn + (L / 2) * sn)
    }
    pelvis.position.set(0, 0.14 + 2 * L * c + 0.02, 0)
    torso.rotation.x = -(0.12 + 0.32 * crouch)
    torso.rotation.z = -edge * 0.12
    torso.rotation.y = 0.32 + edge * 0.1 // shoulders open toward the direction of travel
    pelvis.rotation.y = 0.12
    head.rotation.y = Math.PI / 2 - 0.32 + edge * 0.25 // eyes and goggles face downhill, not out the side
    for (const { sh, el, s } of arms) {
      sh.rotation.z = s * (0.55 + 0.25 * crouch) + edge * 0.12 * s
      sh.rotation.x = -0.25 + Math.sin(t * 1.3 + s) * 0.04
      el.rotation.x = -0.9
    }
  }
  root.userData.pose(0.3, 0, 0)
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

// Snow monster (juhyo): a conifer completely plastered in rime and snow.
export function makeJuhyoGeometry() {
  const parts = []
  const rimeStops = [[0, 0, 2.3, 1.7], [0.1, 1.9, 1.9, 1.4], [-0.1, 3.5, 1.5, 1.2], [0.1, 4.8, 1.1, 1.0], [0, 5.8, 0.65, 0.8]]
  rimeStops.forEach(([ox, y, r, h], i) => {
    const g = new THREE.IcosahedronGeometry(r, 2)
    const p = g.attributes.position
    for (let v = 0; v < p.count; v++) {
      const k = 0.85 + hash(Math.round(p.getX(v) * 6) + i, Math.round(p.getY(v) * 6 + p.getZ(v) * 4)) * 0.3
      p.setXYZ(v, p.getX(v) * k, p.getY(v) * k * (h / r) * 0.85, p.getZ(v) * k)
    }
    g.translate(ox, y + 0.9, 0)
    g.computeVertexNormals()
    parts.push(paint(g, (c, x, yy) => c.set(0xf3f8ff).lerp(new THREE.Color(0xb9d0ea), Math.max(0, 0.5 - (yy - y) * 0.4) * 0.5)))
  })
  return merge(parts)
}
