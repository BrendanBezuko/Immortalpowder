import * as THREE from 'three'
import { FORM_H, YOUNG_H } from './trees.js'
import { bindingGeometry, bootGeometry, gloveGeometry, tex } from './gear.js'
import { hash, rockPoint, caveRadius, CAVE_SINK, CAVE_FLAT } from './shapes.js'
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// Everything in here is generated in code. The trees that come from free packs are in forest.js.

// mergeGeometries returns null unless every part is indexed (or none is), which would crash the render loop.
function merge(parts) {
  const bough = parts.some((p) => p.attributes.aBough)
  for (const p of parts) {
    p.deleteAttribute('uv') // nothing is textured; built-in shapes carry uvs, lofted ones don't
    if (bough && !p.attributes.aBough) p.setAttribute('aBough', new THREE.BufferAttribute(new Float32Array(p.attributes.position.count * 2), 2))
  }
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

// Weld duplicate vertices and recompute normals, so a displaced shape shades as one rounded surface.
function smoothed(geo) {
  geo.deleteAttribute('uv')
  geo.deleteAttribute('normal')
  const g = mergeVertices(geo, 1e-4)
  g.computeVertexNormals()
  return g
}

const SNOW = new THREE.Color(0.86, 0.9, 0.96)

// Conifer built the way the real tree grows: whorls of boughs around the trunk, each whorl a star of drooping
// lobes, short at the top and long at the bottom. Snow loads the outer, upper side of each bough; the inside
// stays dark. The underside is darkened in the tree shader, so from below you see needles, not snow.
// fine: points per bough and rings along it. gap: how thin the boughs are. top: crown stays wide to the top (0) or comes to a spire (1).
function conifer({ height, radius, tiers, lobes, droop, trunkR, trunkH, taper, inner, tip, snow, seed, seg = 3, rings = 3, gap = 0.7, top = 1, bark = [0.085, 0.06, 0.045], flare = 0 }) {
  const parts = []
  const trunk = new THREE.CylinderGeometry(trunkR * 0.3, trunkR, height * 0.94, 8, 5)
  trunk.translate(0, height * 0.47, 0)
  if (flare) for (let i = 0, p = trunk.attributes.position; i < p.count; i++) { const k = 1 + flare * Math.exp(-p.getY(i) / 2.5); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k) }
  parts.push(paint(trunk, (c, x, y) => c.setRGB(...bark).multiplyScalar(0.65 + 0.7 * hash(Math.round(y * 6), seed))))
  const SEG = lobes * seg, RINGS = rings
  const cIn = new THREE.Color(...inner), cTip = new THREE.Color(...tip), c = new THREE.Color()
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1) // 0 lowest whorl, 1 top
    const R = radius * (Math.pow(1 - t * 0.94, taper) * top + (1 - top) * Math.sin(Math.PI * (0.2 + 0.74 * t))) * (0.86 + 0.28 * hash(i, seed + 3))
    const yc = trunkH + (height - trunkH) * Math.pow(t, 0.9) * 0.97
    const twist = hash(i, seed + 5) * Math.PI * 2
    const pos = [], col = [], idx = [], bough = []
    for (let j = 0; j <= RINGS; j++) {
      const q = j / RINGS
      for (let k = 0; k < SEG; k++) {
        const ph = (k / SEG) * lobes
        const li = Math.round(ph) % lobes
        const lobe = Math.pow(Math.abs(Math.cos(ph * Math.PI)), gap) // 1 along a bough, 0 in the gap between two
        const len = 0.7 + 0.3 * hash(li + i * 13, seed + 7)
        const r = R * (0.04 + 0.96 * q * (0.4 + 0.6 * lobe) * len)
        const a = (k / SEG) * Math.PI * 2 + twist
        // boughs leave the trunk angled slightly up, then sag under their own weight and the snow
        const y = yc + R * 0.2 * q * (1 - q) * 2 - droop * R * Math.pow(q, 1.35) * (0.6 + 0.4 * lobe) - (1 - lobe) * 0.12 * R * q
        pos.push(Math.cos(a) * r, y, Math.sin(a) * r)
        const loaded = hash(li + i * 13, seed + 9) < snow ? 1 : 0.12
        const s = smoothstep(0.38, 0.8, q * (0.3 + 0.7 * lobe)) * loaded
        c.copy(cIn).lerp(cTip, q).multiplyScalar(0.8 + 0.4 * hash(li, i + seed)).lerp(SNOW, s * 0.94)
        col.push(c.r, c.g, c.b)
        bough.push(Math.max(q, 0.001), k / SEG + i * 7.13) // how far out along the bough, and where around the trunk
      }
    }
    for (let j = 0; j < RINGS; j++)
      for (let k = 0; k < SEG; k++) {
        const a0 = j * SEG + k, b0 = j * SEG + ((k + 1) % SEG)
        idx.push(a0, b0, a0 + SEG, b0, b0 + SEG, a0 + SEG)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.setAttribute('aBough', new THREE.Float32BufferAttribute(bough, 2))
    g.setIndex(idx)
    g.computeVertexNormals()
    parts.push(g)
  }
  const tipOf = new THREE.ConeGeometry(radius * 0.07, height * 0.09, 6)
  tipOf.translate(0, height * 0.985, 0)
  parts.push(paint(tipOf, (cc) => cc.copy(cTip).lerp(SNOW, 0.5)))
  return merge(parts)
}
const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Broad fir/pine: long lower boughs, heavy snow load.
export function makePineGeometry() {
  return conifer({ height: 9.6, radius: 2.9, tiers: 14, lobes: 7, droop: 0.58, trunkR: 0.4, trunkH: 1.3, taper: 1.05, inner: [0.012, 0.03, 0.016], tip: [0.04, 0.085, 0.04], snow: 0.62, seed: 11 })
}

// Boulder: a lump split along flat planes, the way rock breaks, with crisp edges between the faces. Colour, cracks
// and the snow on top come from the shader (rock.js). shape picks which way it broke.
export function makeRockGeometry(shape = 0, detail = 9) {
  let g = new THREE.IcosahedronGeometry(1, detail)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...rockPoint(shape, p.getX(i), p.getY(i), p.getZ(i)))
  g.deleteAttribute('uv')
  g.deleteAttribute('normal')
  g = toCreasedNormals(mergeVertices(g, 1e-4), 0.42)
  paint(g, (c) => c.setRGB(1, 1, 1))
  return g
}

// A real snowboard outline: wide tips, narrower waist (sidecut), tapered rounded nose/tail,
// and rocker-camber profile with upturned tips. Lofted from cross-sections along the length.
const boardProfile = (u) => { // camber in the middle, tips rolled up
  const a = Math.abs(u)
  return a < 0.72 ? 0.012 * Math.cos((a / 0.72) * Math.PI / 2) : 0.0595 * Math.pow((a - 0.72) / 0.28, 2.2)
}
// How far the bent board lifts at z along its length. The board's shader does the same sum (see main.js).
// A press (1 nose .. -1 tail) keeps the pressed end flat on the snow and peels the rest up off it.
export const PRESS_FLAT = 0.5 // metres from the middle of the board to where it starts to peel
export const PRESS_RISE = 0.6
export function flexAt(z, flex, press) {
  const s = Math.max(0, (press > 0 ? z : -z) + PRESS_FLAT)
  return flex * z * z * 0.2 + (Math.abs(press) * PRESS_RISE * s * s) / (s + 0.5)
}
// how steep the bent board is at z: what is strapped to it tilts by this much
export const flexTilt = (z, flex, press) => (flexAt(z + 0.01, flex, press) - flexAt(z - 0.01, flex, press)) / 0.02
// The centre strip: a ribbon laid on the topsheet, with enough segments to bend with it.
function stripeGeometry(length = 1.24, half = 0.79) {
  const g = new THREE.PlaneGeometry(0.035, length, 1, 40).rotateX(-Math.PI / 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) p.setY(i, boardProfile(p.getZ(i) / half) + 0.0115)
  g.computeVertexNormals()
  return g
}
// The shapes a board comes in. len, waist: metres. nose, tail: the widest point at each end. round: how much of each end
// is its rounded tip (a race board's tail is cut nearly square). rise: how far each tip turns up, against a twin's.
// back: how far the bindings sit behind the middle.
export const BOARD_SHAPES = {
  twin: { len: 1.58, waist: 0.25, nose: 0.292, tail: 0.292, round: [0.12, 0.12], rise: [1, 1], back: 0 },
  directional: { len: 1.62, waist: 0.252, nose: 0.302, tail: 0.284, round: [0.17, 0.085], rise: [1.35, 0.6], back: 0.035 },
  wide: { len: 1.6, waist: 0.272, nose: 0.312, tail: 0.312, round: [0.12, 0.12], rise: [1, 1], back: 0 },
  race: { len: 1.78, waist: 0.2, nose: 0.25, tail: 0.236, round: [0.2, 0.025], rise: [0.8, 0.12], back: 0.05 },
}
function boardGeometry(shape = BOARD_SHAPES.twin) {
  const { len, waist, back } = shape
  const N = 56, M = 7 // along length, across width
  const half = len / 2
  const widthAt = (u) => { // u in -1..1 along the board, the nose at -1
    const a = Math.abs(u), tip = u < 0 ? shape.nose : shape.tail, r = shape.round[u < 0 ? 0 : 1]
    const sidecut = waist / 2 + (tip - waist) / 2 * Math.pow(a, 2.2)
    const round = a > 1 - r ? Math.sqrt(Math.max(0, 1 - Math.pow((a - (1 - r)) / r, 2))) : 1
    return sidecut * (0.18 + 0.82 * round)
  }
  const profile = (u) => { const a = Math.abs(u); return a < 0.72 ? boardProfile(u) : boardProfile(u) * shape.rise[u < 0 ? 0 : 1] }
  const pos = [], idx = [], uv = []
  const T = 0.028
  for (let k = 0; k < 2; k++) // 0 = top, 1 = base
    for (let i = 0; i <= N; i++) {
      const u = (i / N) * 2 - 1
      for (let m = 0; m <= M; m++) {
        const v = (m / M) * 2 - 1
        const x = v * widthAt(u)
        const edgeRoll = Math.pow(Math.abs(v), 3) * 0.012
        const y = profile(u) + (k === 0 ? T - edgeRoll : 0)
        pos.push(x, y, u * half - back)
        uv.push((1 - k + (v + 1) / 2) / 2, 1 - i / N) // the picture: topsheet on its left half, base on its right, nose at the top. (The layer that faces up is the second one.)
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
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  g.translate(0, -0.02, 0)
  return g
}
const BOARD_GEOS = {}
// the deck of a board of that shape (made once)
export const boardGeo = (shape) => { const k = BOARD_SHAPES[shape] ? shape : 'twin'; return (BOARD_GEOS[k] ||= boardGeometry(BOARD_SHAPES[k])) }
export const STRIPE_GEO = stripeGeometry()

const BINDING_GEO = bindingGeometry()
export const STANCE_TURN = [0.26, -0.16] // duck stance: the front foot turned to the nose, the back foot a little to the tail
export function makeBoard(boardMat, accentMat, shape = 'twin') {
  const g = new THREE.Group()
  const deck = new THREE.Mesh(boardGeo(shape), boardMat)
  const stripe = new THREE.Mesh(STRIPE_GEO, accentMat)
  const gearMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1 })
  g.userData.bindings = [-0.3, 0.3].map((z, i) => {
    const b = new THREE.Group()
    b.position.set(-0.008, 0.014, z)
    b.rotation.y = STANCE_TURN[i]
    b.add(new THREE.Mesh(BINDING_GEO, gearMat))
    g.add(b)
    return b
  })
  g.userData.stripe = stripe
  g.userData.deck = deck
  g.add(deck, stripe)
  deck.castShadow = true
  return g
}

// The hollow the board presses into soft snow: floor, walls and a soft rim around the outline of the board. One
// unit deep (scale y to the depth), floor at y = 0, fading out into the slope around it.
export function makeHollowGeometry(N = 72) {
  const rings = [ // distance out from the board's edge, height, brightness, opacity
    [-0.15, 0, 0.6, 1], [0.015, 0, 0.62, 1], [0.05, 0.4, 0.76, 1], [0.1, 0.85, 0.92, 1],
    [0.17, 1.04, 1, 0.9], [0.27, 1.02, 1, 0.5], [0.46, 1.01, 1, 0],
  ]
  const half = 0.62, r = 0.15, pos = [], col = [], idx = [], out = []
  rings.forEach(([d, h, c, a], k) => {
    for (let i = 0; i <= N; i++) {
      const t = (i / N) * Math.PI * 2, nx = Math.cos(t), nz = Math.sin(t)
      const wob = k > 1 && k < 4 ? Math.sin(t * 5 + 1) * 0.35 + Math.sin(t * 11) * 0.25 : 0 // snow does not break in a perfect line
      const o = r + d * (1 + 0.3 * wob)
      pos.push(nx * o, h * (1 + 0.08 * wob), nz * o + half * Math.max(-1, Math.min(1, nz * 3)))
      out.push(nx, nz)
      col.push(c * (0.94 + 0.06 * c), c * (0.97 + 0.03 * c), c + (1 - c) * 0.12, a) // shade in the hollow is blue
    }
  })
  for (let k = 0; k < rings.length - 1; k++)
    for (let i = 0; i < N; i++) {
      const a = k * (N + 1) + i, b = a + N + 1
      idx.push(a, a + 1, b, a + 1, b + 1, b)
    }
  // the innermost ring is folded flat along the middle; sewn across, it opens into the floor when the trail is drawn out sideways
  for (let i = -N / 4; i < N / 4; i++) {
    const at = (k) => (k + N) % N, over = (k) => at(N / 2 - k) // and the point across the board from it
    idx.push(at(i), over(i), at(i + 1), at(i + 1), over(i), over(i + 1))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4))
  g.setAttribute('aOut', new THREE.Float32BufferAttribute(out, 2)) // which way each point faces: the ones facing back are drawn out into the trail
  g.setIndex(idx)
  g.computeVertexNormals()
  const nor = g.attributes.normal // light scatters about inside snow: the shaded wall is dim, not dark
  for (let i = 0; i < nor.count; i++) nor.setXYZ(i, nor.getX(i) * 0.4, nor.getY(i), nor.getZ(i) * 0.4)
  g.normalizeNormals()
  return g
}

// What you see in first person: board, boots in their bindings, and gloved hands.
export function makeFirstPersonRig(boardMat, accentMat) {
  const rig = new THREE.Group()
  const board = makeBoard(boardMat, accentMat)
  rig.add(board)
  const std = (color, roughness) => new THREE.MeshStandardMaterial({ color, roughness, metalness: 0 })
  // boots in the bindings: just the boots, no legs (owner's call)
  board.userData.stripe.visible = false // the topsheet has its own graphics
  const weave = tex('weave_n', { repeat: 3 })
  const bootMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, normalMap: tex('leather_n'), normalScale: new THREE.Vector2(0.6, 0.6) })
  const bootGeo = bootGeometry()
  for (const b of board.userData.bindings) {
    const boot = new THREE.Mesh(bootGeo, bootMat)
    boot.position.y = 0.011 // flat on the tray
    b.add(boot)
  }
  board.children.forEach((o) => { if (o.position.z) o.userData.rest = { x: o.position.x, y: o.position.y, z: o.position.z, q: o.quaternion.clone() } }) // boots and bindings ride on the flex
  // Grabs: a snowboard glove closed over the edge of the board, leather fingers wrapped under it. No arm (owner's call).
  const glove = gloveGeometry()
  const shellMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, normalMap: weave, normalScale: new THREE.Vector2(0.7, 0.7) })
  const leatherMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, map: tex('leather', { color: true }), normalMap: tex('leather_n') })
  const mitts = [0, 1].map(() => {
    const m = new THREE.Group()
    m.add(new THREE.Mesh(glove.shell, shellMat), new THREE.Mesh(glove.leather, leatherMat))
    m.scale.setScalar(1.25)
    m.visible = false
    board.add(m)
    return m
  })
  // Arms in a sideways stance, in the body's frame (board nose is -z, chest faces +x for a regular rider):
  // the lead arm reaches down the hill over the nose, the rear arm is carried forward over the toe edge. The
  // group turns part of the way with the board, since the shoulders stay more open to the hill than the feet.
  const gloveM = std(0x24262c, 0.7), palm = std(0x3a3d45, 0.85), sleeve = std(0xc93a26, 0.9)
  const hands = new THREE.Group()
  const up = new THREE.Vector3(0, 1, 0)
  for (const [sh, hd] of [
    [new THREE.Vector3(-0.32, -0.56, -0.2), new THREE.Vector3(-0.3, -0.5, -1.08)], // lead arm, out over the nose
    [new THREE.Vector3(0.6, -0.62, -0.05), new THREE.Vector3(0.8, -0.56, -0.74)], // rear arm, carried wide and lower over the toe edge
  ]) {
    const dir = hd.clone().sub(sh)
    const len = dir.length()
    const limb = new THREE.Group()
    limb.position.copy(sh)
    limb.quaternion.setFromUnitVectors(up, dir.normalize())
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.075, len - 0.2, 6, 12), sleeve)
    arm.position.y = len / 2 - 0.06
    const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.085, 0.13, 14), gloveM)
    gauntlet.position.y = len - 0.1
    const mitt = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), gloveM)
    mitt.scale.set(0.8, 1.15, 0.6)
    mitt.position.y = len + 0.04
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.06, 4, 8), palm)
    thumb.position.set(-0.075, len + 0.01, 0)
    thumb.rotation.z = 0.7
    limb.add(arm, gauntlet, mitt, thumb)
    hands.add(limb)
  }
  rig.userData.hands = hands
  return { rig, board, hands, mitts }
}

// Tall, narrow subalpine spruce: many short whorls that droop hard, shaped to shed snow.
export function makeSpruceGeometry() {
  return conifer({ height: 10.4, radius: 1.75, tiers: 18, lobes: 6, droop: 0.95, trunkR: 0.28, trunkH: 0.9, taper: 0.9, inner: [0.008, 0.024, 0.02], tip: [0.025, 0.07, 0.05], snow: 0.5, seed: 29 })
}

// The forms our own trees come in, at their real size in metres (heights: FORM_H in trees.js).
const RED = [0.17, 0.075, 0.04], GREY = [0.1, 0.085, 0.07]
const CONIFERS = {
  spruce: { radius: 3.1, tiers: 24, lobes: 7, droop: 0.95, trunkR: 0.38, trunkH: 2.2, taper: 0.85, inner: [0.008, 0.024, 0.02], tip: [0.025, 0.07, 0.05], snow: 0.55, seed: 29 },
  fir: { radius: 2.3, tiers: 25, lobes: 7, droop: 0.72, trunkR: 0.3, trunkH: 1.2, taper: 0.95, inner: [0.01, 0.03, 0.02], tip: [0.03, 0.08, 0.055], snow: 0.68, seed: 53 },
  douglas: { radius: 5.4, tiers: 26, lobes: 8, droop: 0.6, trunkR: 0.75, trunkH: 14, taper: 0.75, inner: [0.01, 0.028, 0.014], tip: [0.045, 0.085, 0.04], snow: 0.5, seed: 71, bark: GREY, flare: 0.4 },
  sequoia: { radius: 7.6, tiers: 22, lobes: 9, droop: 0.5, trunkR: 2.6, trunkH: 31, taper: 0.8, top: 0.3, inner: [0.012, 0.035, 0.016], tip: [0.05, 0.105, 0.045], snow: 0.45, seed: 83, bark: RED, flare: 0.55 },
  slimPine: { radius: 1.9, tiers: 16, lobes: 6, droop: 0.4, trunkR: 0.19, trunkH: 9, taper: 0.7, top: 0.6, inner: [0.014, 0.032, 0.014], tip: [0.055, 0.095, 0.04], snow: 0.5, seed: 11 },
  pine: { radius: 4.2, tiers: 15, lobes: 7, droop: 0.32, trunkR: 0.5, trunkH: 11, taper: 0.7, top: 0.35, inner: [0.014, 0.034, 0.016], tip: [0.05, 0.1, 0.045], snow: 0.55, seed: 17, bark: [0.16, 0.085, 0.05], flare: 0.25 },
  larch: { radius: 3.4, tiers: 32, lobes: 7, droop: 0.42, trunkR: 0.45, trunkH: 5, taper: 0.85, gap: 1.9, inner: [0.06, 0.04, 0.026], tip: [0.24, 0.155, 0.075], snow: 0.3, seed: 97, bark: [0.13, 0.08, 0.055] },
}
const LEAFLESS = {
  poplar: { height: 26, trunkR: 0.42, base: 0.32, limbs: 13, spread: 0.55, long: 0.27, bark: [0.3, 0.29, 0.25], seed: 5 },
  birch: { height: 17, trunkR: 0.17, base: 0.35, limbs: 12, spread: 0.75, long: 0.22, bark: [0.62, 0.6, 0.54], scars: true, seed: 9 },
  maple: { height: 26, trunkR: 0.4, base: 0.2, limbs: 12, spread: 1.15, long: 0.4, bark: [0.13, 0.115, 0.1], seed: 21 },
}
// size: 'old', 'young' (5 m, boughs to the ground) or 'far' (the grown one in a tenth of the triangles)
export function makeTree(form, size = 'old') {
  if (form === 'juhyo') return makeJuhyoGeometry()
  const p = CONIFERS[form], b = LEAFLESS[form]
  if (p) {
    const height = FORM_H[form]
    if (size === 'young') return conifer({ ...p, height: YOUNG_H, radius: form === 'larch' ? 0.95 : form === 'slimPine' || form === 'fir' ? 0.95 : 1.25, tiers: 9, lobes: 6, seg: 2, rings: 2, trunkR: 0.07, trunkH: 0.25, top: 1, flare: 0, taper: 0.95 })
    if (size === 'far') return conifer({ ...p, height, tiers: Math.ceil(p.tiers / 3.4), lobes: 5, seg: 2, rings: 1, gap: Math.min(p.gap || 0.7, 1.4), radius: p.radius * 1.06 })
    return conifer({ ...p, height })
  }
  const q = b || LEAFLESS.maple
  return leafless(size === 'young' ? { ...q, height: YOUNG_H, trunkR: 0.045, limbs: 7, fine: 1, snowy: false } : size === 'far' ? { ...q, limbs: 8, fine: 0, snowy: false } : q)
}

// A broadleaf tree in winter: limbs that fork and fork again into fine twigs, with snow along the tops of the thick ones.
function leafless({ height, trunkR, base, limbs, spread, long, bark, scars = false, fine = 2, snowy = true, seed }) {
  const parts = [], up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), q = new THREE.Quaternion(), k = height / 20
  const wood = (c, x, y, z) => c.setRGB(...bark).multiplyScalar(scars && hash(Math.round(y * 3), Math.round(Math.atan2(z, x) * 2)) > 0.86 ? 0.14 : 0.75 + 0.4 * hash(Math.round(y * 5), seed))
  const twig = (c) => c.setRGB(bark[0] * 0.5 + 0.03, bark[1] * 0.45 + 0.02, bark[2] * 0.42 + 0.02)
  const limb = (from, d, len, r0, r1, paintFn, sides) => {
    const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1, true)
    g.translate(0, len / 2, 0)
    g.applyQuaternion(q.setFromUnitVectors(up, dir.set(...d).normalize()))
    g.translate(...from)
    parts.push(paint(g, paintFn))
    return [from[0] + dir.x * len, from[1] + dir.y * len, from[2] + dir.z * len]
  }
  let at = [0, 0, 0]
  const stem = []
  for (let i = 0; i < 5; i++) { // the trunk leans this way and that
    stem.push(at)
    at = limb(at, [(hash(i, seed) - 0.5) * 0.16 * spread, 1, (hash(i, seed + 1) - 0.5) * 0.16 * spread], height * 0.19, trunkR * (1 - i * 0.18), trunkR * (1 - (i + 1) * 0.18), wood, fine ? 8 : 5)
  }
  stem.push(at)
  for (let i = 0; i < limbs; i++) {
    const t = base + (0.97 - base) * (i / (limbs - 1)), s = Math.min(4.99, t * 5), n = Math.floor(s), f = s - n
    const from = stem[n].map((v, j) => v + (stem[n + 1][j] - v) * f), a = i * 2.4 + hash(i, seed + 2), rise = (0.55 + 0.7 * t + 0.4 * hash(i, seed + 3)) / spread
    const len = height * long * (1.1 - 0.75 * t) * (0.8 + 0.4 * hash(i, seed + 4)), r = trunkR * (0.42 - 0.3 * t)
    const end = limb(from, [Math.cos(a), rise, Math.sin(a)], len, r, r * 0.45, wood, fine ? 5 : 3)
    if (snowy && i % 2 === 0) {
      const clump = new THREE.IcosahedronGeometry(r * 1.5, 1)
      clump.scale(4, 0.5, 1)
      clump.rotateZ(Math.atan(rise))
      clump.rotateY(-a)
      clump.translate(...from.map((v, j) => v + (end[j] - v) * 0.4 + (j === 1 ? r * 1.1 : 0)))
      parts.push(paint(clump, (c) => c.copy(SNOW)))
    }
    for (let j = 0; j < 4; j++) {
      const u = 0.4 + 0.2 * j, p = from.map((v, m) => v + (end[m] - v) * u), b = a + (j % 2 ? 0.8 : -0.8) + (hash(i, j + seed) - 0.5) * 0.7, l = len * (0.62 - 0.1 * j)
      const e = limb(p, [Math.cos(b), rise + 0.35, Math.sin(b)], l, r * 0.36 + 0.004, 0.012 * k + 0.003, twig, 3)
      for (let m = 0; m < fine * 2; m++) {
        const g = b + (m % 2 ? 0.75 : -0.75), w = 0.35 + 0.18 * m
        limb(p.map((v, o) => v + (e[o] - v) * w), [Math.cos(g), rise + 0.5, Math.sin(g)], l * 0.5, 0.014 * k + 0.003, 0.002, twig, 3)
      }
    }
  }
  return merge(parts)
}

// Leafless birch/aspen: pale bark with dark scars, branches that fork and reach upward, snow along the big limbs.
export function makeAspenGeometry() {
  const parts = []
  const bark = (c, x, y, z) => {
    const scar = hash(Math.round(y * 5), Math.round(Math.atan2(z, x) * 2)) > 0.86
    c.setRGB(0.62, 0.6, 0.54).multiplyScalar(scar ? 0.12 : 0.8 + 0.3 * hash(Math.round(y * 9), 3))
  }
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), q = new THREE.Quaternion()
  // a tapered limb from a point, along a direction
  const limb = (x, y, z, dx, dy, dz, len, r0, r1, paintFn, sides = 5) => {
    const g = new THREE.CylinderGeometry(r1, r0, len, sides, 1)
    g.translate(0, len / 2, 0)
    g.applyQuaternion(q.setFromUnitVectors(up, dir.set(dx, dy, dz).normalize()))
    g.translate(x, y, z)
    parts.push(paint(g, paintFn))
    return [x + dir.x * len, y + dir.y * len, z + dir.z * len]
  }
  const twig = (c) => c.setRGB(0.2, 0.17, 0.15)
  limb(0, 0, 0, 0.02, 1, 0.01, 8.2, 0.2, 0.05, bark, 8)
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + hash(i, 1) * 0.8
    const y = 2.6 + i * 0.6
    const len = 2.3 - i * 0.15
    const rise = 0.9 + hash(i, 2) * 0.5
    const [ex, ey, ez] = limb(0, y, 0, Math.cos(a), rise, Math.sin(a), len, 0.07 - i * 0.004, 0.025, i < 5 ? bark : twig)
    for (let j = 0; j < 3; j++) { // each limb forks into finer twigs
      const b = a + (j - 1) * 0.9 + hash(i, j + 4) * 0.4
      const t = 0.45 + j * 0.27
      limb(ex * t, y + (ey - y) * t, ez * t, Math.cos(b), rise + 0.5, Math.sin(b), 0.9 + hash(i, j) * 0.6, 0.022, 0.006, twig, 4)
    }
    if (i % 2 === 0) { // snow sits along the top of the thicker limbs
      const clump = new THREE.IcosahedronGeometry(0.12, 1)
      clump.scale(2.4, 0.5, 1)
      clump.rotateZ(Math.atan(rise) * 0.8)
      clump.rotateY(-a)
      clump.translate(ex * 0.42, y + (ey - y) * 0.42 + 0.07, ez * 0.42)
      parts.push(paint(clump, (c) => c.copy(SNOW)))
    }
  }
  return merge(parts)
}

// Snow monster (juhyo): a conifer completely plastered in rime and snow.
export function makeJuhyoGeometry() {
  const parts = []
  const rimeStops = [[0, 0, 2.3, 1.7], [0.1, 1.9, 1.9, 1.4], [-0.1, 3.5, 1.5, 1.2], [0.1, 4.8, 1.1, 1.0], [0, 5.8, 0.65, 0.8]]
  rimeStops.forEach(([ox, y, r, h], i) => {
    let g = new THREE.IcosahedronGeometry(r, 3)
    const p = g.attributes.position
    for (let v = 0; v < p.count; v++) {
      const k = 0.85 + hash(Math.round(p.getX(v) * 6) + i, Math.round(p.getY(v) * 6 + p.getZ(v) * 4)) * 0.3
      p.setXYZ(v, p.getX(v) * k, p.getY(v) * k * (h / r) * 0.85, p.getZ(v) * k)
    }
    g.translate(ox, y + 0.9, 0)
    parts.push(paint(smoothed(g), (c, x, yy) => c.set(0xf3f8ff).lerp(new THREE.Color(0xb9d0ea), Math.max(0, 0.5 - (yy - y) * 0.4) * 0.5)))
  })
  return merge(parts)
}

// Frozen waterfall, in a unit box (x -0.5..0.5 wide, y 0 at the lip down to -1 at the pool, z 0 back wall to +z
// outward; it is drawn about 17 m wide, 10 m high and 2.2 m deep). There are two models of it, built from the same
// form: the rock (makeIcefallRockGeometry), and the ice that froze running over that rock (makeIcefallGeometry).
// The rock is a broken face: ledges at no fixed height stepping out as it goes down, cut into square-edged blocks
// by joints, each ledge overhanging the face below it. The water found its way down that: it pours from a notch at
// the lip, spreads on each ledge and runs along it to a low point, goes over there, and hangs from every overhang as a
// curtain of icicles with bare rock behind it and either side. kind 0: a broad fall. 1: a narrow one, of pillars. 2:
// two that run side by side with a rib of rock between.
const FALL = { W: 17, H: 10, D: 2.2 }
function fallForm(kind) {
  const S = kind * 37, rnd = (i, n) => hash(i + S, n)
  const tiers = [0, -0.2 - rnd(1, 2) * 0.1, -0.44 - rnd(2, 2) * 0.1, -0.68 - rnd(3, 2) * 0.1] // the ledges, top first
  const block = (x, band) => Math.floor((x * FALL.W + rnd(band, 40) * 3) / (1.1 + rnd(band, 41) * 1.5)) // which block of the face
  const ledgeAt = (x, i) => tiers[i] + (i ? (hash(block(x, i + 20) + S, 42 + i) - 0.5) * 0.07 : 0) // a ledge is not level
  // metres the rock stands out from the back wall
  const rockOut = (x, y) => {
    let o = 0.15, band = 0
    for (let i = 1; i < tiers.length; i++) {
      const t = ledgeAt(x, i)
      if (y < t) { o += 0.3 + 0.5 * hash(block(x, i + 20) + S, 50 + i) - 0.32 * Math.min(1, (t - y) / 0.16); band = i } // out at the ledge, cut back under it
    }
    o += (hash(block(x, band) + S, 60 + band) - 0.5) * 0.75 // each block stands out or back by itself
    o += (hash(Math.floor(x * FALL.W / 0.55) + S, Math.floor(y * FALL.H / 0.7) + 70) - 0.5) * 0.22 // and is chipped
    return o
  }
  const flows = kind === 2 ? [[-0.23, 0.17], [0.24, 0.15]] : [[0, kind === 1 ? 0.2 : 0.36]]
  // the middle of a flow at height y: it steps sideways along every ledge it lands on
  const mid = (f, y) => {
    let m = f[0] + 0.02 * Math.sin(y * 19 + S)
    for (let i = 1; i < tiers.length; i++) m += (rnd(i + (f[0] > 0 ? 9 : 0), 80) - 0.5) * 0.2 * smoothstep(tiers[i] + 0.02, tiers[i] - 0.03, y)
    return m
  }
  // and half its width: a spout at the lip, spreading as it goes down, and widest where it pools on a ledge
  const half = (f, y) => {
    let w = f[1] * (0.3 + 0.7 * Math.min(1, -y * 1.7)) * (1 + 0.14 * Math.sin(y * 13 + S))
    for (let i = 1; i < tiers.length; i++) if (y < tiers[i]) w *= 1 + 0.55 * Math.exp((y - tiers[i]) * 38)
    return w
  }
  // metres the ice stands out at (x, y): on the rock where it runs down a face, and hanging straight from the lip
  // above where the rock is cut back, so there is air behind the curtain
  const iceOut = (x, y, u) => {
    let o = rockOut(x, y)
    for (let i = 1; i < tiers.length; i++) {
      const t = ledgeAt(x, i)
      if (y < t) o = Math.max(o, rockOut(x, t - 0.004) - 0.05 - (t - y) * 0.6 + 0.35 * Math.exp((y - t) * 12))
    }
    return o + 0.12 + 0.3 * (1 - u * u) + 0.1 * Math.sin(u * 9 + y * 23 + S) + 0.06 * Math.sin(u * 21 - y * 31)
  }
  return { S, rnd, tiers, flows, mid, half, rockOut, iceOut, ledgeAt }
}
export function makeIcefallRockGeometry(kind = 0) {
  const { rockOut } = fallForm(kind)
  let g = new THREE.PlaneGeometry(1, 1, 96, 72)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 1.16, y = p.getY(i) * 1.14 - 0.5, edge = smoothstep(0.57, 0.3, Math.abs(x)) * smoothstep(0.07, -0.02, y) // it goes back into the hill at the sides and the top
    p.setXYZ(i, x, y + 1, (rockOut(x, Math.min(-0.001, y)) * edge - 0.45 * (1 - edge)) / FALL.D) // its foot at 0: the boulder shader banks snow there
  }
  g = g.toNonIndexed() // every facet flat: broken rock has edges
  g.computeVertexNormals()
  paint(g, (c) => c.setRGB(1, 1, 1))
  g.deleteAttribute('uv')
  return g
}
export function makeIcefallGeometry(kind = 0) {
  const parts = [], c = new THREE.Color(), WM = FALL.W, HM = FALL.H, DM = FALL.D
  const { S, rnd, tiers, flows, mid, half, iceOut, ledgeAt } = fallForm(kind)
  const WHITE = [0.94, 0.98, 1], BLUE = [0.46, 0.72, 0.9], DEEP = [0.22, 0.5, 0.74]
  const tone = (cc, k, rime) => cc.setRGB(...DEEP).lerp(c.setRGB(...BLUE), Math.min(1, k * 2)).lerp(c.setRGB(...WHITE), Math.min(1, Math.max(0, k * 2 - 0.7) * 0.8 + rime * 0.6))
  flows.forEach((f, n) => {
    const at = (u, y) => mid(f, y) + u * half(f, y)
    const sheet = new THREE.PlaneGeometry(1, 1, 30, 90), p = sheet.attributes.position
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2, y = p.getY(i) - 0.5, x = at(u, y), thin = 1 - Math.pow(Math.abs(u), 5)
      p.setXYZ(i, x, y, (iceOut(x, y, u) * thin + (1 - thin) * -0.25) / DM) // feathered out to nothing at its edges
    }
    sheet.computeVertexNormals()
    parts.push(paint(sheet, (cc, x, y, z) => tone(cc, 0.2 + z * DM * 0.3 + 0.2 * Math.sin(x * 60 + y * 9), smoothstep(-0.08, 0, y))))
    // spray ice: knobbly lumps where it lands, on the ledges and at the foot
    for (let k = 0; k < (kind === 1 ? 8 : 12); k++) {
      const onLedge = k % 3 ? tiers[1 + Math.floor(rnd(k + n * 50, 11) * 3)] - 0.02 : -0.9 - rnd(k, 11) * 0.1
      const y = onLedge, u = (rnd(k + n * 50, 12) - 0.5) * 1.6, r = 0.3 + rnd(k + n * 50, 13) * 0.6 + (y < -0.85 ? 0.6 : 0), x = at(u, y)
      const b = new THREE.IcosahedronGeometry(1, 2), q = b.attributes.position
      for (let v = 0; v < q.count; v++) { // drawn down into drips: nothing like a ball
        const bx = q.getX(v), by2 = q.getY(v), bz = q.getZ(v), w = 1 + 0.22 * Math.sin(bx * 5 + k) * Math.cos(bz * 6 + k * 2) + 0.16 * Math.sin(by2 * 9 + bx * 7)
        q.setXYZ(v, bx * w, by2 * w * (by2 < 0 ? 1.8 : 0.7), bz * w)
      }
      b.scale(r / WM * 1.5, (r * (0.6 + 0.5 * rnd(k, 14))) / HM, (r * 0.5) / DM)
      b.translate(x, y, (iceOut(x, y, u) - 0.05) / DM)
      b.computeVertexNormals()
      parts.push(paint(b, (cc, bx, by) => tone(cc, 0.55 + 0.4 * rnd(k, 15) + (by - y) * 4, 0.3)))
    }
    // icicles: in curtains from the lip of every ledge the water goes over, of every length; a few grew down to the
    // next ledge and became pillars. Some hang off to the side, where the rock only seeps.
    for (let k = 0; k < (kind === 1 ? 100 : 160); k++) {
      const ti = Math.floor(rnd(k + n * 90, 21) * tiers.length), seep = rnd(k + n * 90, 19) < 0.12
      const u = seep ? (rnd(k, 22) < 0.5 ? -1 : 1) * (1.15 + rnd(k, 18) * 0.9) : Math.max(-0.95, Math.min(0.95, (rnd(Math.floor(k / 5) + n * 90, 22) - 0.5) * 1.9 + (rnd(k, 20) - 0.5) * 0.3))
      const x0 = at(u, tiers[ti] - 0.02), y = ledgeAt(x0, ti) - 0.012 - rnd(k, 27) * 0.02, room = (ti < tiers.length - 1 ? y - tiers[ti + 1] : 1 + y) * HM
      const pillar = !seep && rnd(k + n * 90, 23) < (kind === 1 ? 0.22 : 0.08), reach = pillar ? room + 0.3 : Math.min(room * 0.95, (seep ? 0.3 : 0.5) + Math.pow(rnd(k + n * 90, 24), 1.8) * (seep ? 1.6 : 4.2))
      const r = pillar ? 0.25 + rnd(k, 25) * 0.35 : 0.08 + rnd(k + n * 90, 25) * 0.13 + reach * 0.035
      const ic = pillar ? new THREE.CylinderGeometry(r * 1.2, r * 1.6, reach, 7, 5) : new THREE.ConeGeometry(r, reach, 5, 3)
      const q = ic.attributes.position
      for (let v = 0; v < q.count; v++) { // waists and bulges, like ice that froze in pulses; and none hangs quite plumb
        const yy = q.getY(v), w = 1 + (pillar ? 0.3 : 0.16) * Math.sin(yy * 5 + k) + 0.1 * Math.sin(yy * 13 + k * 2)
        q.setXYZ(v, q.getX(v) * w + yy * (rnd(k, 28) - 0.5) * 0.06, yy, q.getZ(v) * w)
      }
      if (!pillar) ic.rotateX(Math.PI)
      ic.scale(1 / WM, 1 / HM, 1 / DM)
      ic.translate(x0, y - reach / HM / 2, (iceOut(x0, y - 0.01, seep ? 1 : u) - (seep ? 0.3 : 0.12) + rnd(k, 26) * 0.12) / DM)
      ic.computeVertexNormals()
      const clear = rnd(k + n * 90, 29)
      parts.push(paint(ic, (cc, bx, by) => tone(cc, 0.35 + 0.6 * clear + (pillar ? 0.15 * Math.sin(by * 40) : 0), 0.15)))
    }
  })
  // blocks that have broken off and lie about below
  for (let k = 0; k < 9; k++) {
    const r = 0.25 + rnd(k, 31) * 0.5, b = new THREE.DodecahedronGeometry(1, 0)
    b.scale(r / WM, r / HM * 0.8, r / DM)
    b.rotateY(rnd(k, 32) * 6)
    b.translate((rnd(k, 33) - 0.5) * 0.9, -1.0 + r / HM * 0.3, 1 + rnd(k, 34) * 1.2)
    parts.push(paint(b, (cc) => tone(cc, 0.5 + rnd(k, 35) * 0.5, 0.2)))
  }
  void S
  return merge(parts)
}

// Cave: a rock and ice arch spanning a gully, long enough to be a tunnel. Built around the origin on the gully
// floor, running along z. Inside is bare dark rock with ice; the roof outside is drifted over with snow.
export function makeCaveGeometry(R = 7.2, L = 20) {
  const A = 28, S = 14
  const pos = [], col = [], idx = []
  const c = new THREE.Color(), rock = new THREE.Color(0.1, 0.095, 0.09), ice = new THREE.Color(0.3, 0.5, 0.64)
  // two shells: 0 = inner (seen from inside), 1 = outer
  for (let sh = 0; sh < 2; sh++)
    for (let j = 0; j <= S; j++) {
      const z = (j / S - 0.5) * L
      for (let i = 0; i <= A; i++) {
        const a = (i / A) * Math.PI
        const r = caveRadius(a, z, sh === 1, R, L)
        const y = Math.sin(a) * r * (sh ? 1 : CAVE_FLAT) - CAVE_SINK // feet sunk into the gully shoulders
        pos.push(Math.cos(a) * r, y, z)
        if (sh) c.copy(rock).multiplyScalar(1.5).lerp(SNOW, smoothstep(0.35, 0.75, Math.sin(a) + 0.15 * Math.sin(z * 1.3 + a * 4)))
        else c.copy(rock).lerp(ice, Math.max(0, Math.sin(a * 7 + z * 0.8)) * smoothstep(0.5, 1, Math.sin(a)) * 0.8)
        col.push(c.r, c.g, c.b)
      }
    }
  const row = A + 1, shell = (S + 1) * row
  for (let sh = 0; sh < 2; sh++)
    for (let j = 0; j < S; j++)
      for (let i = 0; i < A; i++) {
        const a0 = sh * shell + j * row + i, b0 = a0 + 1, d0 = a0 + row, e0 = d0 + 1
        if (sh) idx.push(a0, b0, d0, b0, e0, d0)
        else idx.push(a0, d0, b0, b0, d0, e0)
      }
  for (const j of [0, S]) // the rock faces around each mouth
    for (let i = 0; i < A; i++) {
      const a0 = j * row + i, b0 = a0 + 1, d0 = a0 + shell, e0 = d0 + 1
      if (j === 0) idx.push(a0, b0, d0, b0, e0, d0)
      else idx.push(a0, d0, b0, b0, d0, e0)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  // icicles along the lip of each mouth
  const parts = [g]
  for (let k = 0; k < 26; k++) {
    const a = 0.5 + (k / 25) * (Math.PI - 1), len = 0.5 + hash(k, 41) * 1.6
    const ic = new THREE.ConeGeometry(0.07 + hash(k, 42) * 0.07, len, 5)
    ic.rotateX(Math.PI)
    ic.translate(Math.cos(a) * R * 0.98, Math.sin(a) * R * 0.9 - 1.2 - len / 2, (k % 2 ? 1 : -1) * (L / 2 + 0.2))
    parts.push(paint(ic, (cc) => cc.setRGB(0.55, 0.75, 0.9)))
  }
  return merge(parts)
}
