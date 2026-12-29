import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// What a snowboarder wears on the board, made to look like the real thing: lace-up boots, strap bindings with a
// highback, and leather-palmed gloves. All of it is built here from swept tubes and bent plates; the leather, the
// cloth weave and the wood of the topsheet are photographs from Poly Haven (CC0), see docs/references.md.
//
// A foot's own frame: toes to +x, up +y, the sole on y = 0. Sizes in metres.

// ---------- textures ----------
const loaded = new Map()
// A texture from public/textures, tiled. It is handed back at once and fills in when the picture arrives.
export function tex(name, { color = false, repeat = 1 } = {}) {
  const key = name + repeat
  if (loaded.has(key)) return loaded.get(key)
  const t = new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'textures/' + name + '.jpg')
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  t.anisotropy = 8
  if (color) t.colorSpace = THREE.SRGBColorSpace
  loaded.set(key, t)
  return t
}

// ---------- building blocks ----------
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z)
function finish(pos, col, uv, idx) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g.toNonIndexed()
}
// A tube swept along a path. path: [{ p: [x, y, z], r: [across, side], c: colour, sq }]. Its section is an oval (sq > 2
// squares it off) lying across the path, with `side` taken along `ref`. shape(angle, i) can push the section in or out.
function sweep(path, { sides = 14, ref = [0, 0, 1], shape = null, color = null, uv = 6, caps = true } = {}) {
  const pos = [], col = [], uvs = [], idx = [], b0 = V(...ref), t = V(), a = V(), b = V(), q = V()
  let len = 0
  path.forEach((s, i) => {
    const prev = path[Math.max(0, i - 1)].p, next = path[Math.min(path.length - 1, i + 1)].p
    t.set(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]).normalize()
    b.copy(b0).addScaledVector(t, -b0.dot(t)).normalize()
    a.crossVectors(b, t)
    if (i) len += Math.hypot(s.p[0] - path[i - 1].p[0], s.p[1] - path[i - 1].p[1], s.p[2] - path[i - 1].p[2])
    for (let k = 0; k <= sides; k++) {
      const an = (k / sides) * Math.PI * 2, c = Math.cos(an), sn = Math.sin(an), n = s.sq || 2
      const m = (n === 2 ? 1 : Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(sn), n), -1 / n)) * (shape ? shape(an, i, s) : 1)
      q.set(...s.p).addScaledVector(a, c * s.r[0] * m).addScaledVector(b, sn * s.r[1] * m)
      pos.push(q.x, q.y, q.z)
      col.push(...(color ? color(q, an, i) : s.c || [1, 1, 1]))
      uvs.push((k / sides) * Math.max(1, Math.round((s.r[0] + s.r[1]) * Math.PI * uv)), len * uv)
    }
  })
  const row = sides + 1
  for (let i = 0; i < path.length - 1; i++) for (let k = 0; k < sides; k++) {
    const o = i * row + k
    idx.push(o, o + 1, o + row, o + 1, o + row + 1, o + row)
  }
  if (caps) for (const [i, flip] of [[0, false], [path.length - 1, true]]) {
    const o = pos.length / 3, s = path[i]
    pos.push(...s.p)
    col.push(...(color ? color(q.set(...s.p), 0, i) : s.c || [1, 1, 1]))
    uvs.push(0, 0)
    for (let k = 0; k < sides; k++) flip ? idx.push(o, i * row + k, i * row + k + 1) : idx.push(o, i * row + k + 1, i * row + k)
  }
  return finish(pos, col, uvs, idx)
}
// A bent plate with thickness: at(s, t) gives a point of its middle surface for s, t in 0..1.
function plate(at, { nu = 14, nv = 6, thick = 0.006, color = [1, 1, 1], uv = 6 } = {}) {
  const pos = [], col = [], uvs = [], idx = [], P = (s, t) => V(...at(s, t)), e = 1e-3
  const paint = typeof color === 'function' ? color : () => color
  for (const side of [1, -1]) for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const s = i / nu, t = j / nv, p = P(s, t)
    const n = P(Math.min(1, s + e), t).sub(P(Math.max(0, s - e), t)).cross(P(s, Math.min(1, t + e)).sub(P(s, Math.max(0, t - e)))).normalize()
    p.addScaledVector(n, (side * thick) / 2)
    pos.push(p.x, p.y, p.z)
    col.push(...paint(s, t))
    uvs.push(s * uv * 0.2, t * uv * 0.2)
  }
  const row = nu + 1, layer = row * (nv + 1)
  for (let k = 0; k < 2; k++) for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const o = k * layer + j * row + i
    k ? idx.push(o, o + row, o + 1, o + 1, o + row, o + row + 1) : idx.push(o, o + 1, o + row, o + 1, o + row + 1, o + row)
  }
  const rim = [] // round the edge once, sewing the two faces together
  for (let i = 0; i < nu; i++) rim.push([i, i + 1])
  for (let j = 0; j < nv; j++) rim.push([j * row + nu, (j + 1) * row + nu])
  for (let i = nu; i > 0; i--) rim.push([nv * row + i, nv * row + i - 1])
  for (let j = nv; j > 0; j--) rim.push([j * row, (j - 1) * row])
  for (const [p, q] of rim) idx.push(p, p + layer, q, q, p + layer, q + layer)
  return finish(pos, col, uvs, idx)
}
function solid(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = geo.toNonIndexed()
  g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x, y, z)
  const n = g.attributes.position.count, col = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) col.set(color, i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  return g
}
const box = (w, h, d, c, ...at) => solid(new THREE.BoxGeometry(w, h, d), c, ...at)
const rod = (r, h, c, ...at) => solid(new THREE.CylinderGeometry(r, r, h, 12), c, ...at)

// ---------- the boot ----------
const SHELL = [0.085, 0.09, 0.1], PANEL = [0.2, 0.21, 0.23], RUBBER = [0.025, 0.025, 0.028], MID = [0.82, 0.82, 0.8], LACE = [0.72, 0.72, 0.7], METAL = [0.62, 0.64, 0.67]
// the middle of the boot from the toe back to the heel and up the leg: [x, y, across (top to bottom), side]
const SPINE = [
  [0.158, 0.05, 0.02, 0.03], [0.142, 0.056, 0.04, 0.047], [0.11, 0.062, 0.05, 0.056], [0.06, 0.068, 0.056, 0.058], [0.01, 0.08, 0.066, 0.057],
  [-0.035, 0.1, 0.078, 0.056], [-0.062, 0.14, 0.076, 0.055], [-0.066, 0.19, 0.066, 0.055], [-0.058, 0.25, 0.063, 0.057], [-0.048, 0.3, 0.066, 0.061], [-0.045, 0.318, 0.06, 0.056],
]
const lerp = (a, b, k) => a + (b - a) * k
// The boot's section k of the way along its spine (whole numbers are the sections above): its middle, the axis that
// points under the foot and then behind the leg, and its two radii.
function section(k) {
  const i = Math.min(SPINE.length - 2, Math.max(0, Math.floor(k))), f = k - i, a = SPINE[i], b = SPINE[i + 1]
  const p = SPINE[Math.max(0, i - 1)], n = SPINE[Math.min(SPINE.length - 1, i + 2)], tx = n[0] - p[0], ty = n[1] - p[1], l = Math.hypot(tx, ty)
  return { x: lerp(a[0], b[0], f), y: lerp(a[1], b[1], f), ax: -ty / l, ay: tx / l, ra: lerp(a[2], b[2], f), rs: lerp(a[3], b[3], f) }
}
// a point on the boot's skin at section k, `an` round it from the top of the foot (the front of the leg), `out` metres proud
function skin(k, an, out = 0) {
  const q = section(k), c = Math.cos(an)
  return [q.x - q.ax * c * (q.ra + out), q.y - q.ay * c * (q.ra + out), Math.sin(an) * (q.rs + out)]
}
const front = (k, out = 0, z = 0) => { const q = skin(k, 0, out); return [q[0], q[1], z] }
// A freestyle team boot with speed laces: a clean dark upper with a rubber rand round toe and heel, thin cords run
// through webbing guides in two zones, and the two pull handles tucked in at the sides of the cuff.
export function bootGeometry(accent = [0.8, 0.16, 0.1]) {
  const parts = [], CORD = [0.3, 0.31, 0.33], WEB = [0.16, 0.165, 0.18]
  parts.push(sweep(SPINE.map(([x, y, a, s]) => ({ p: [x, y, 0], r: [a, s], sq: 2.5 })), {
    sides: 26, shape: (an, i) => (i < 6 && Math.cos(an) > 0.2 ? 0.78 : 1), // the across axis points down under the foot
    color: (q) => (q.y < 0.062 && (q.x > 0.1 || q.x < -0.09) ? RUBBER // the rand
      : q.x < -0.1 && q.y < 0.17 ? PANEL // heel counter
      : Math.abs(q.z) < 0.012 && q.x < -0.1 && q.y > 0.17 ? WEB // the backstay
      : q.y > 0.296 ? PANEL : Math.abs(q.z) > 0.043 && q.y > 0.1 && q.y < 0.2 && q.x > -0.1 ? PANEL : SHELL),
  }))
  // the sole: a lugged rubber outsole with a midsole over it, rockered at toe and heel
  const sole = (y0, y1, grow, c) => {
    const path = []
    for (let i = 0; i <= 12; i++) {
      const u = i / 12, x = lerp(-0.146, 0.164, u), end = Math.pow(Math.abs(u * 2 - 1), 3)
      path.push({ p: [x, (y0 + y1) / 2 + end * 0.012, 0], r: [(y1 - y0) / 2, (0.058 + grow) * Math.sqrt(Math.max(0.04, 1 - Math.pow(Math.abs(u * 2 - 1), 3.2))) * (u < 0.5 ? 0.93 : 1)], c, sq: 4 })
    }
    return sweep(path, { sides: 12 })
  }
  parts.push(sole(0, 0.024, 0.004, RUBBER), sole(0.022, 0.038, 0.002, [0.13, 0.13, 0.14]))
  // the tongue, standing a little proud up the front
  parts.push(plate((s, t) => { const k = 2.6 + t * 7.2, w = 0.021 + 0.006 * t; return front(k, 0.004 - 0.004 * Math.pow(Math.abs(s * 2 - 1), 2), (s - 0.5) * 2 * w) }, { nu: 4, nv: 14, thick: 0.007, color: PANEL }))
  // cords crossing between webbing guides: the lower zone over the foot, the upper zone up the shin
  const eye = (k, side) => V(...front(k, 0.0045, side * (0.025 + 0.004 * (k / 9))))
  for (let i = 0; i < 8; i++) {
    const k = 2.8 + i * 0.8 + (i > 3 ? 0.25 : 0)
    for (const side of [-1, 1]) {
      const a = eye(k, side), e = a.clone()
      parts.push(box(0.013, 0.004, 0.011, WEB, e.x, e.y + 0.001, e.z + side * 0.004))
      if (i === 3 || i === 7) continue
      const b = eye(k + 0.8, -side), mid = a.clone().add(b).multiplyScalar(0.5), d = b.clone().sub(a), l = d.length()
      const g = solid(new THREE.CylinderGeometry(0.0017, 0.0017, l, 5), CORD)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()))
      g.translate(mid.x, mid.y + 0.002, mid.z)
      parts.push(g)
    }
  }
  // the lace locks and the two handles: one for each zone, parked in their pockets beside the cuff
  for (const [side, c] of [[1, accent], [-1, [0.55, 0.56, 0.58]]]) {
    const q = skin(8.7, side * 1.0, 0.006), lock = skin(8.9, side * 0.5, 0.005)
    parts.push(box(0.012, 0.016, 0.012, [0.2, 0.2, 0.22], lock[0], lock[1], lock[2]))
    parts.push(solid(new THREE.CapsuleGeometry(0.005, 0.026, 3, 8), c, q[0], q[1], q[2], 0, 0, 0.15), box(0.004, 0.02, 0.004, CORD, q[0] + 0.004, q[1] + 0.018, q[2] * 0.97))
  }
  // the padded collar, a strap across the shin, and the loop to pull the boot on by
  const cuff = SPINE[9]
  parts.push(sweep([[-0.006, 0.0], [0.004, 0.006], [0.014, 0.0]].map(([dy, r]) => ({ p: [cuff[0] + 0.002, cuff[1] + 0.006 + dy, 0], r: [cuff[2] + r, cuff[3] + r], c: WEB })), { sides: 22, caps: false }))
  parts.push(plate((u, t) => skin(7.6 + t * 0.55, (u - 0.5) * 2.9, 0.004), { nu: 14, nv: 2, thick: 0.004, color: WEB }))
  parts.push(solid(new THREE.TorusGeometry(0.014, 0.0035, 5, 10, Math.PI), WEB, -0.118, 0.292, 0, 0, Math.PI / 2, 0))
  return mergeGeometries(parts)
}

// ---------- the binding ----------
const FRAME = [0.035, 0.036, 0.04], PAD = [0.07, 0.072, 0.078], ALU = [0.5, 0.52, 0.55], RIB = [0.12, 0.125, 0.135]
// An all-mountain strap binding for the boot above, the workhorse kind: a bare black tray on bushings, an aluminium heel
// cup, a tall ribbed highback with two windows in it, a wide webbed ankle strap, a cap strap over the toes, metal ratchets.
export function bindingGeometry(accent = [0.62, 0.63, 0.65]) {
  const parts = []
  // base: the tray the boot stands in, the disc that bolts it to the board, bushings and a ramp under the toes
  parts.push(box(0.2, 0.011, 0.13, FRAME, -0.012, 0.0055, 0), rod(0.05, 0.004, [0.16, 0.16, 0.18], 0, 0.0125, 0))
  for (const [x, z] of [[0.02, 0.02], [-0.02, 0.02], [0.02, -0.02], [-0.02, -0.02]]) parts.push(rod(0.0055, 0.006, ALU, x, 0.0135, z))
  parts.push(box(0.075, 0.012, 0.112, PAD, 0.118, 0.012, 0, 0, 0, 0.12), box(0.06, 0.006, 0.112, PAD, -0.085, 0.013, 0), box(0.012, 0.004, 0.09, accent, 0.15, 0.022, 0, 0, 0, 0.12))
  // side rails, low at the toes and rising to carry the heel cup
  for (const s of [-1, 1]) parts.push(plate((u, t) => [lerp(0.085, -0.125, u), 0.006 + t * lerp(0.022, 0.075, Math.pow(u, 1.6)), s * (0.066 + 0.003 * u)], { nu: 10, nv: 3, thick: 0.006, color: FRAME }))
  // the heel cup: one band of aluminium round the back of the boot
  parts.push(plate((u, t) => { const an = (u - 0.5) * Math.PI * 1.08; return [-0.094 - Math.cos(an) * 0.076, 0.05 + t * 0.026 + 0.014 * Math.cos(an), Math.sin(an) * 0.07] }, { nu: 18, nv: 2, thick: 0.007, color: ALU }))
  // the highback
  parts.push(plate((u, t) => {
    const wide = lerp(1.3, 0.7, Math.pow(t, 1.2)), an = Math.PI + (u - 0.5) * 2 * wide, q = skin(5.7 + t * 3.15, an, 0.012)
    return [q[0], q[1] - (t > 0.72 ? Math.pow(Math.abs(u * 2 - 1), 2.2) * (t - 0.72) * 0.2 : 0), q[2]]
  }, { nu: 30, nv: 22, thick: 0.008, color: (s, t) => {
    const a = Math.abs(s - 0.5)
    if (t > 0.3 && t < 0.72 && a > 0.1 && a < 0.3 - (t - 0.3) * 0.12) return [0.012, 0.012, 0.014] // the windows
    if (a < 0.05 || Math.abs(a - 0.36) < 0.025) return RIB // the spine and the ribs
    return t > 0.93 ? PAD : FRAME
  } }))
  parts.push(box(0.014, 0.04, 0.034, ALU, -0.155, 0.118, 0, 0, 0, -0.1)) // the block that sets how far it leans
  // straps: webbing over padding, down both sides to the rails
  const strap = (k, wide, reach, lattice) => plate((u, t) => {
    const q = skin(k + (t - 0.5) * wide, (u - 0.5) * 2 * reach, 0.012)
    return [q[0], Math.max(0.026, q[1]), q[2]]
  }, { nu: 44, nv: 10, thick: 0.011, color: (s, t) => {
    const a = Math.abs(s - 0.5)
    if (a > 0.36) return FRAME // the plain ends that go to the ratchets
    const x = s * lattice, d = Math.min(Math.abs(((x + t * 2) % 1) - 0.5), Math.abs(((x - t * 2 + 8) % 1) - 0.5))
    return t < 0.12 || t > 0.88 || d > 0.36 ? RIB : PAD
  } })
  parts.push(strap(4.5, 1.35, 1.95, 11), strap(1.65, 1.0, 1.8, 9))
  // a ratchet on the outside of each, the ladder it climbs, and the mount on the inside
  for (const k of [4.5, 1.65]) {
    const a = skin(k, 1.3, 0.022), b = skin(k, 1.75, 0.018), m = skin(k, -1.5, 0.018)
    parts.push(box(0.032, 0.03, 0.012, ALU, a[0], a[1], a[2], 0.35), box(0.02, 0.012, 0.016, accent, a[0], a[1] + 0.012, a[2] + 0.002, 0.35))
    parts.push(box(0.012, 0.05, 0.005, [0.2, 0.2, 0.22], b[0], b[1] - 0.012, b[2], 0.1), box(0.016, 0.03, 0.006, [0.2, 0.2, 0.22], m[0], m[1], m[2], -0.2))
  }
  return mergeGeometries(parts)
}

// ---------- the glove ----------
const CLOTH = [0.07, 0.075, 0.085], TAN = [1, 1, 1]
// A glove closed over the edge of the board. In its own frame the board's edge runs along z through the origin with the
// deck to -x: the fingers go over the edge at +x and curl under, the thumb lies on the topsheet, the cuff comes up
// towards you. Returns { shell, leather, sleeve }: the cloth back and cuff (vertex colours), the leather palm and
// fingers (to carry the leather photograph), and the jacket sleeve it disappears into (alpha in its colours).
export function gloveGeometry(accent = [0.95, 0.66, 0.12]) {
  const leather = [], shell = []
  const K = [0.024, 0.036] // the knuckles: x, y
  for (let i = 0; i < 4; i++) {
    const z = (i - 1.5) * 0.0255, short = i === 3 ? 0.82 : i === 0 ? 0.93 : 1, r = i === 3 ? 0.0112 : 0.0125
    const path = [[K[0] - 0.012, K[1] + 0.006], [K[0] + 0.006, K[1] + 0.004], [0.04, 0.012], [0.043, -0.014], [0.034, -0.04 * short], [0.014, -0.05 * short], [-0.008 * short, -0.05 * short]]
    leather.push(sweep(path.map(([x, y], k) => ({ p: [x, y, z + (i - 1.5) * 0.002 * k], r: [r * (k === 6 ? 0.7 : 1), r * (k === 6 ? 0.7 : 1)], c: TAN })), { sides: 9, uv: 10 }))
    shell.push(solid(new THREE.SphereGeometry(r * 1.12, 8, 6), CLOTH, K[0] + 0.004, K[1] + 0.006, z)) // a padded knuckle
  }
  // the thumb, flat on the topsheet
  leather.push(sweep([[0.03, 0.05, -0.045], [0.012, 0.036, -0.058], [-0.014, 0.02, -0.062], [-0.04, 0.014, -0.058], [-0.052, 0.013, -0.054]].map((p, k) => ({ p, r: [0.0135 * (k === 4 ? 0.6 : 1), 0.015 * (k === 4 ? 0.6 : 1)], c: TAN })), { sides: 9, uv: 10 }))
  // the hand itself: leather under the palm, cloth over the back
  const hand = [[0.02, 0.03, 0.02, 0.05], [0.034, 0.056, 0.024, 0.052], [0.05, 0.09, 0.024, 0.047], [0.062, 0.12, 0.023, 0.04], [0.068, 0.135, 0.024, 0.036]]
  const body = sweep(hand.map(([x, y, a, s]) => ({ p: [x, y, 0], r: [a, s], sq: 3 })), { sides: 16, color: (q, an) => (Math.cos(an) > 0.15 ? TAN : CLOTH), uv: 10 })
  leather.push(body)
  // the gauntlet: flaring cuff, a cinch strap round the wrist and its tab
  shell.push(sweep([[0.066, 0.128, 0.03, 0.04], [0.072, 0.15, 0.037, 0.044], [0.086, 0.2, 0.046, 0.05], [0.098, 0.245, 0.052, 0.055], [0.1, 0.252, 0.049, 0.052]].map(([x, y, a, s]) => ({ p: [x, y, 0], r: [a, s], c: CLOTH })), { sides: 16, uv: 14 }))
  shell.push(sweep([[0.069, 0.14], [0.072, 0.152], [0.075, 0.164]].map(([x, y], k) => ({ p: [x, y, 0], r: [0.0385 + (k === 1 ? 0.003 : 0), 0.0455 + (k === 1 ? 0.003 : 0)], c: accent })), { sides: 16, caps: false }))
  shell.push(box(0.008, 0.03, 0.02, accent, 0.04, 0.152, 0.03, 0, 0, 0.25), box(0.05, 0.004, 0.026, accent, 0.062, 0.088, 0, 0, 0, -1.2)) // strap tab, and a stripe across the back
  // the sleeve, fading out up the arm
  const sl = [[0.098, 0.235, 0.055, 0.058, 1], [0.118, 0.31, 0.06, 0.062, 1], [0.15, 0.43, 0.064, 0.066, 0.75], [0.2, 0.62, 0.07, 0.07, 0]]
  const sleeve = sweep(sl.map(([x, y, a, s]) => ({ p: [x, y, 0], r: [a, s] })), { sides: 16, uv: 14, caps: false })
  const p = sleeve.attributes.position, alpha = new Float32Array(p.count * 4)
  for (let i = 0; i < p.count; i++) alpha.set([1, 1, 1, Math.min(1, Math.max(0, (0.6 - p.getY(i)) / 0.2))], i * 4)
  sleeve.setAttribute('color', new THREE.BufferAttribute(alpha, 4))
  return { shell: mergeGeometries(shell), leather: mergeGeometries(leather), sleeve }
}

// ---------- the board's graphics ----------
// The picture on the board: the topsheet on the left half, the base on the right, nose at the top. Painted here in the
// board's colour; the wood shows through at nose and tail once its photograph has loaded.
export function boardTexture() {
  const cv = document.createElement('canvas')
  cv.width = 512
  cv.height = 1024
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  const wood = new Image()
  let color = '#e8452c'
  const draw = () => {
    const g = cv.getContext('2d'), W = 256, H = 1024
    // topsheet: the board's colour, darker to the tail, with wood at both ends and a ridge line across it
    const grad = g.createLinearGradient(0, 0, 0, H)
    grad.addColorStop(0, color)
    grad.addColorStop(1, '#101216')
    g.fillStyle = color
    g.fillRect(0, 0, W, H)
    g.globalAlpha = 0.55
    g.fillStyle = grad
    g.fillRect(0, 0, W, H)
    g.globalAlpha = 1
    if (wood.complete && wood.naturalWidth) {
      for (const [y0, y1] of [[0, 250], [790, H]]) {
        g.save()
        g.beginPath()
        g.moveTo(0, y0 ? y0 + 60 : y0)
        g.lineTo(W, y0 ? y0 : y0)
        g.lineTo(W, y0 ? y1 : y1 - 60)
        g.lineTo(0, y1)
        g.closePath()
        g.clip()
        g.drawImage(wood, 0, 0, 512, 512, 0, y0, W, y1 - y0)
        g.restore()
      }
    }
    // a range of peaks, drawn as three ridges
    for (const [y, a, c] of [[360, 0.9, '#f4f1ea'], [395, 0.5, '#f4f1ea'], [430, 0.28, '#f4f1ea']]) {
      g.globalAlpha = a
      g.fillStyle = c
      g.beginPath()
      g.moveTo(0, y + 40)
      for (const [x, d] of [[40, -30], [78, 4], [128, -70], [170, -18], [205, -44], [256, 10]]) g.lineTo(x, y + d)
      g.lineTo(W, y + 22)
      g.lineTo(0, y + 62)
      g.fill()
    }
    g.globalAlpha = 1
    g.save()
    g.translate(W / 2, 640)
    g.rotate(-Math.PI / 2)
    g.fillStyle = '#f4f1ea'
    g.font = '700 30px system-ui, sans-serif'
    g.textAlign = 'center'
    g.fillText('IMMORTAL POWDER', 0, 10)
    g.restore()
    // the rows of threaded inserts the bindings bolt into
    g.fillStyle = '#0c0d10'
    for (const y0 of [318, 706]) for (let r = -3; r <= 3; r++) for (const x of [W / 2 - 17, W / 2 + 17]) { g.beginPath(); g.arc(x, y0 + r * 13, 3, 0, 7); g.fill() }
    // base: black, a wide stripe of the board's colour, steel along the edge
    g.fillStyle = '#0e0f12'
    g.fillRect(W, 0, W, H)
    g.fillStyle = color
    g.beginPath()
    g.moveTo(W + 30, 0); g.lineTo(W + 120, 0); g.lineTo(W + 230, H); g.lineTo(W + 140, H)
    g.fill()
    g.fillStyle = '#f4f1ea'
    g.beginPath()
    g.moveTo(W + 130, 0); g.lineTo(W + 150, 0); g.lineTo(W + 256, H * 0.92); g.lineTo(W + 256, H)
    g.fill()
    t.needsUpdate = true
  }
  wood.onload = draw
  wood.src = import.meta.env.BASE_URL + 'textures/veneer.jpg'
  t.userData.paint = (c) => { color = c; draw() }
  draw()
  return t
}

// The bottom of a trouser leg over the top of a boot, fading out towards the knee (alpha in its colours).
export function legGeometry() {
  const g = sweep([[-0.052, 0.27, 0.066, 0.06], [-0.047, 0.305, 0.071, 0.066], [-0.045, 0.34, 0.082, 0.075], [-0.04, 0.44, 0.086, 0.078], [-0.012, 0.7, 0.09, 0.084]].map(([x, y, a, s]) => ({ p: [x, y, 0], r: [a, s] })), { sides: 18, uv: 14, caps: false })
  const p = g.attributes.position, c = new Float32Array(p.count * 4)
  for (let i = 0; i < p.count; i++) c.set([1, 1, 1, Math.pow(Math.min(1, Math.max(0, (0.68 - p.getY(i)) / 0.34)), 1.5)], i * 4)
  g.setAttribute('color', new THREE.BufferAttribute(c, 4))
  return g
}
