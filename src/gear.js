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

// ---------- the boot ----------
const PAD = [0.028, 0.028, 0.031], SHELL = [0.02, 0.02, 0.022], PANEL = [0.034, 0.034, 0.037], RUBBER = [0.01, 0.01, 0.011], METAL = [0.3, 0.31, 0.33]
// the middle of the boot from the toe back to the heel and up the leg: [x, y, across (top to bottom), side]. Broad and
// blunt over the toes, narrowest at the arch, as a snowboard boot is.
const SPINE = [
  [0.166, 0.046, 0.016, 0.034], [0.152, 0.052, 0.036, 0.055], [0.118, 0.06, 0.05, 0.066], [0.066, 0.068, 0.058, 0.065], [0.012, 0.082, 0.068, 0.059],
  [-0.035, 0.102, 0.078, 0.055], [-0.062, 0.14, 0.076, 0.055], [-0.066, 0.18, 0.068, 0.056], [-0.064, 0.225, 0.065, 0.058], [-0.062, 0.262, 0.067, 0.062], [-0.061, 0.28, 0.064, 0.06],
]
const lerp = (a, b, k) => a + (b - a) * k
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const curve = (a, b, c, d, f) => b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))) // smooth through b and c
// The boot's section k of the way along its spine (whole numbers are the sections above): its middle, the axis that
// points under the foot and then behind the leg, and its two radii.
function section(k) {
  const L = SPINE.length - 1, i = Math.min(L - 1, Math.max(0, Math.floor(k))), f = k - i
  const a = SPINE[Math.max(0, i - 1)], b = SPINE[i], c = SPINE[i + 1], d = SPINE[Math.min(L, i + 2)], at = (j, u = f) => curve(a[j], b[j], c[j], d[j], u)
  const tx = at(0, f + 0.05) - at(0, f - 0.05), ty = at(1, f + 0.05) - at(1, f - 0.05), l = Math.hypot(tx, ty)
  return { x: at(0), y: at(1), ax: -ty / l, ay: tx / l, ra: at(2), rs: at(3) }
}
// A point on the boot's skin at section k, `an` round it from the top of the foot (the front of the leg), `out` metres
// proud. The top, where the laces run, is a flat broad panel with rounded shoulders; the back of it is rounder.
function skin(k, an, out = 0) {
  const q = section(k), c = Math.cos(an), s = Math.sin(an), top = c > 0, foot = 1 - ease(3.6, 6, k)
  const ra = top ? q.ra * (1 - 0.2 * foot) : q.ra, n = top ? lerp(3, 3.8, foot) : 2.5
  const m = Math.pow(Math.pow(Math.abs(c), n) + Math.pow(Math.abs(s), n), -1 / n), u = c * m, v = s * m
  const nu = (Math.sign(u) * Math.pow(Math.abs(u), n - 1)) / ra, nv = (Math.sign(v) * Math.pow(Math.abs(v), n - 1)) / q.rs, l = Math.hypot(nu, nv)
  const a = u * ra + (nu / l) * out
  return [q.x - q.ax * a, q.y - q.ay * a, v * q.rs + (nv / l) * out]
}
// the point of the lace panel at section k, z metres off its middle line
function front(k, out, z) {
  let lo = 0, hi = 1.3
  for (let i = 0; i < 14; i++) { const an = (lo + hi) / 2; if (skin(k, an)[2] < Math.abs(z)) lo = an; else hi = an }
  const q = skin(k, lo, out)
  return [q[0], q[1], z]
}
// the skin of the boot from section k0 to k1, closed at the toe
function upper(k0, k1, rings, sides, color) {
  const pos = [], col = [], uvs = [], idx = [], row = sides + 1
  for (let i = 0; i <= rings; i++) for (let j = 0; j <= sides; j++) {
    const k = lerp(k0, k1, i / rings), an = (j / sides) * Math.PI * 2, p = skin(k, an)
    pos.push(...p); col.push(...color(p, k, Math.min(an, Math.PI * 2 - an))); uvs.push((j / sides) * 3, (i / rings) * 3)
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) { const o = i * row + j; idx.push(o, o + row, o + 1, o + 1, o + row, o + row + 1) }
  const o = pos.length / 3, q = section(k0)
  pos.push(q.x + 0.004, q.y, 0); col.push(...RUBBER); uvs.push(0, 0)
  for (let j = 0; j < sides; j++) idx.push(o, j, j + 1)
  return finish(pos, col, uvs, idx)
}
// A freestyle boot, black all over: a broad toe with a rubber rand, a flat lace panel up the front with thin cords through
// webbing guides in two zones, and the two pull handles tucked in at the sides of the cuff.
export function bootGeometry(accent = [0.6, 0.06, 0.04]) {
  const parts = [], CORD = [0.13, 0.135, 0.145], WEB = [0.055, 0.056, 0.06]
  parts.push(upper(0, 10, 60, 40, (p, k, an) => (p[1] < 0.056 && (k < 2 || p[0] < -0.08) ? RUBBER // the rand
    : k < 1.7 ? PANEL // toe cap
    : p[0] < -0.1 && p[1] < 0.16 ? PANEL // heel counter
    : an > 2.9 && k > 6 ? WEB // the backstay
    : SHELL)))
  // the sole: a thin lugged outsole with a midsole over it, as broad at the toes as the boot
  const sole = (y0, y1, grow, c) => {
    const path = []
    for (let i = 0; i <= 22; i++) {
      const u = i / 22, x = lerp(-0.148, 0.172, u), end = Math.pow(Math.abs(u * 2 - 1), 4)
      const wide = lerp(0.054, 0.068, ease(0.3, 0.75, u)) + grow
      path.push({ p: [x, (y0 + y1) / 2 + end * 0.003, 0], r: [(y1 - y0) / 2, wide * Math.sqrt(Math.max(0.05, 1 - Math.pow(Math.abs(u * 2 - 1), 4.5)))], c, sq: 5 })
    }
    return sweep(path, { sides: 16 })
  }
  parts.push(sole(0, 0.016, 0.001, RUBBER), sole(0.015, 0.03, 0, [0.05, 0.05, 0.054]))
  // the lace panel: a flat tongue lying on the front, edged by the two stays the guides are sewn to
  const strip = (z0, z1, out, thick, c) => plate((s, t) => front(2.35 + t * 7.2, out, lerp(z0, z1, s)), { nu: 3, nv: 30, thick, color: c })
  parts.push(strip(-0.024, 0.024, 0.001, 0.003, PANEL), strip(-0.034, -0.024, 0.002, 0.004, WEB), strip(0.024, 0.034, 0.002, 0.004, WEB))
  // cords crossing between the guides: the lower zone over the foot, the upper zone up the shin
  const ROWS = [2.6, 3.15, 3.7, 4.25, 6.3, 7, 7.7, 8.4], eye = (k, side) => V(...front(k, 0.0055, side * 0.027))
  ROWS.forEach((k, i) => {
    for (const side of [-1, 1]) {
      const a = eye(k, side), tilt = front(k + 0.1, 0, 0), t0 = front(k - 0.1, 0, 0)
      parts.push(box(0.009, 0.0035, 0.008, [0.12, 0.122, 0.13], a.x, a.y, a.z, 0, 0, Math.atan2(tilt[1] - t0[1], tilt[0] - t0[0])))
      if (i === 3 || i === 7) continue
      const b = eye(ROWS[i + 1], -side), mid = a.clone().add(b).multiplyScalar(0.5), d = b.clone().sub(a), l = d.length()
      const g = solid(new THREE.CylinderGeometry(0.0016, 0.0016, l, 5), CORD)
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()))
      g.translate(mid.x, mid.y, mid.z)
      parts.push(g)
    }
  })
  // the two handles, one for each zone, parked in their pockets beside the cuff
  for (const [side, c] of [[1, accent], [-1, [0.2, 0.2, 0.21]]]) {
    const q = skin(8.7, side * 1.15, 0.004)
    parts.push(solid(new THREE.CapsuleGeometry(0.0045, 0.024, 3, 8), c, q[0], q[1], q[2], 0, 0, 0.1))
  }
  // a strap across the shin, the padded collar, the liner going down inside it, and the loop to pull the boot on by
  parts.push(plate((u, t) => skin(8.75 + t * 0.6, (u - 0.5) * 3, 0.003), { nu: 26, nv: 2, thick: 0.004, color: WEB }))
  const c = SPINE[10], ring = (list, col, caps) => sweep(list.map(([dy, r]) => ({ p: [c[0], c[1] + dy, 0], r: [c[2] + r, c[3] + r], c: col, sq: 2.4 })), { sides: 28, caps })
  parts.push(ring([[-0.006, 0], [0.002, 0.004], [0.01, 0.003], [0.014, -0.003]], WEB, false))
  parts.push(plate((u, t) => { const an = u * Math.PI * 2, r = -0.005 - 0.006 * t; return [c[0] + Math.cos(an) * (c[2] + r), c[1] + lerp(0.015, -0.035, t), Math.sin(an) * (c[3] + r)] }, { nu: 28, nv: 3, thick: 0.018, color: PAD }))
  parts.push(ring([[-0.04, -0.012], [-0.034, -0.012]], [0.006, 0.006, 0.007], true))
  parts.push(solid(new THREE.TorusGeometry(0.013, 0.003, 5, 10, Math.PI), WEB, -0.127, 0.272, 0, 0, Math.PI / 2, 0))
  return mergeGeometries(parts)
}

// ---------- the binding ----------
const WHITE = [0.8, 0.81, 0.83], SHADE = [0.55, 0.56, 0.585], DARK = [0.06, 0.062, 0.067]
export const FOOTBED = 0.0045 // metres of binding under the sole: next to nothing, the boot stands flat on the board
// A modern strap binding, white: a thin plate, one low moulded piece that runs along both sides and round the heel, a tall
// highback that follows the leg, a broad ankle strap and a cap strap over the toes, dark ratchets.
export function bindingGeometry() {
  const parts = [], over = [] // over: what goes round the boot, which stands on the footbed
  // the plate, rounded at the heel, and the thin foam the boot stands on
  const bed = (x0, x1, w, y0, y1, c) => plate((u, t) => { const x = lerp(x0, x1, t); return [x, (y0 + y1) / 2, (u - 0.5) * 2 * w * Math.sqrt(Math.max(0.12, 1 - Math.pow(ease(x0 + 0.06, x0, x), 2)))] }, { nu: 2, nv: 16, thick: y1 - y0, color: c })
  parts.push(bed(-0.15, 0.095, 0.067, 0, 0.0032, WHITE), bed(-0.142, 0.132, 0.06, 0.0002, FOOTBED, PAD))
  // sides and heel cup in one: x from the ball of the foot, round behind the heel, and back
  const X0 = 0.088, XC = -0.086, W = 0.0685, RUN = X0 - XC, ARC = Math.PI * W, ALL = RUN * 2 + ARC
  const rail = (u) => { // [x, z, how far back: 0 at the toes, 1 behind the heel]
    const d = u * ALL
    if (d < RUN) return [X0 - d, -W, (d / RUN) * 0.75]
    if (d > RUN + ARC) return [X0 - (ALL - d), W, ((ALL - d) / RUN) * 0.75]
    const an = ((d - RUN) / ARC) * Math.PI
    return [XC - Math.sin(an) * W, -Math.cos(an) * W, 0.75 + 0.25 * Math.sin(an)]
  }
  parts.push(plate((u, t) => { const [x, z, b] = rail(u); return [x, t * lerp(0.009, 0.05, ease(0.1, 0.95, b)), z] }, { nu: 72, nv: 3, thick: 0.0045, color: WHITE }))
  // the highback: a smooth shield up the back of the leg, waisted at the ankle and round at the top, leaning a little forward
  const back = (u, t, out = 0) => {
    const e = Math.abs(u * 2 - 1), half = lerp(1.2, 0.86, ease(0, 0.45, t)) + 0.14 * ease(0.5, 0.85, t), an = (u - 0.5) * 2 * half
    const y = lerp(0.03, 0.24, t) - 0.045 * Math.pow(e, 2.6) * ease(0.45, 1, t), cx = -0.07, rx = lerp(0.084, 0.069, ease(0.02, 0.24, y)) + out
    return [cx - Math.cos(an) * rx, y, Math.sin(an) * (0.0675 + out)]
  }
  over.push(plate((u, t) => back(u, t), { nu: 30, nv: 22, thick: 0.0045, color: WHITE }))
  over.push(plate((u, t) => back(lerp(0.12, 0.88, u), lerp(0.55, 0.97, t), -0.0035), { nu: 20, nv: 10, thick: 0.003, color: PAD })) // padding where the leg leans on it
  // two slots moulded into it, and the block on the spine that sets how far it leans
  for (const s of [-1, 1]) over.push(plate((u, t) => back(0.5 + s * lerp(0.07, 0.07 + 0.17 * Math.sin(Math.PI * (0.12 + 0.76 * t)), u), lerp(0.4, 0.82, t), 0.0022), { nu: 5, nv: 14, thick: 0.001, color: DARK }))
  over.push(plate((u, t) => back(lerp(0.455, 0.545, u), lerp(0.2, 0.34, t), 0.0045), { nu: 4, nv: 3, thick: 0.007, color: DARK }))
  // straps: a white moulded face over dark padding, broad on top and narrowing to where they join the sides
  const strap = (k, wide, reach, inset, out, thick, c) => plate((u, t) => {
    const a = Math.abs(u * 2 - 1), q = skin(k + (t - 0.5) * (wide - inset) * (1 - 0.5 * ease(0.35, 0.95, a)), (u - 0.5) * 2 * reach, out)
    const j = ease(0.74, 1, a) // and down on to the rail at each end
    return [q[0] - 0.012 * j, lerp(Math.max(0.014, q[1]), 0.012, j), lerp(q[2], Math.sign(q[2]) * (W + out - 0.004), j)]
  }, { nu: 44, nv: 6, thick, color: c })
  for (const [k, wide, reach] of [[4.75, 1.3, 1.95], [1.75, 0.85, 1.8]]) {
    over.push(strap(k, wide, reach, 0, 0.0045, 0.005, PAD), strap(k, wide, reach, wide * 0.24, 0.0085, 0.003, WHITE), strap(k, wide, reach * 0.55, wide * 0.8, 0.0105, 0.0015, SHADE))
    // the ratchet on the outside, with its lever
    const a = skin(k, 1.4, 0.014)
    over.push(box(0.026, 0.026, 0.008, DARK, a[0], a[1], a[2], 0.2), box(0.014, 0.02, 0.006, METAL, a[0], a[1] + 0.006, a[2] + 0.005, 0.35))
  }
  for (const g of over) g.translate(0, FOOTBED, 0)
  return mergeGeometries([...parts, ...over])
}

// ---------- the glove ----------
const CLOTH = [0.06, 0.064, 0.072], QUILT = [0.1, 0.105, 0.115], TAN = [1, 1, 1], TRIM = [0.02, 0.02, 0.022]
// A snowboard glove closed over the edge of the board: a bulky insulated shell with a long gauntlet cuff, padded
// knuckles and a quilted back, leather over the palm and round every finger, a strap at the wrist and a drawcord with
// its toggle at the hem. In its own frame the board's edge runs along z through the origin with the deck to -x: the
// fingers go over the edge at +x and curl under, the thumb lies on the topsheet, the cuff comes up towards you.
// Returns { shell, leather }: the cloth (vertex colours) and the leather (to carry the leather photograph).
export function gloveGeometry(accent = [0.95, 0.66, 0.12]) {
  const leather = [], shell = []
  const K = [0.026, 0.04] // the knuckles: x, y
  for (let i = 0; i < 4; i++) {
    const z = (i - 1.5) * 0.0285, short = i === 3 ? 0.8 : i === 0 ? 0.92 : 1, r = i === 3 ? 0.0128 : 0.0145
    // knuckle, over the edge, down the side, and curled under the base: fatter at each joint
    const path = [[K[0] - 0.014, K[1] + 0.004, 1.05], [K[0] + 0.004, K[1] + 0.004, 1.12], [0.04, 0.018, 1], [0.046, -0.004, 1.08], [0.044, -0.024 * short, 0.98], [0.034, -0.044 * short, 1.05], [0.016, -0.054 * short, 0.95], [-0.006 * short, -0.054 * short, 0.8], [-0.016 * short, -0.052 * short, 0.5]]
    leather.push(sweep(path.map(([x, y, f], k) => ({ p: [x, y, z + (i - 1.5) * 0.0015 * k], r: [r * f, r * f * 1.06], c: k < 2 ? [0.5, 0.5, 0.5] : TAN })), { sides: 10, uv: 10 }))
    shell.push(solid(new THREE.SphereGeometry(r * 1.2, 10, 8), QUILT, K[0] + 0.003, K[1] + 0.009, z)) // a padded knuckle
    shell.push(plate((u, t) => [lerp(K[0] + 0.012, 0.046, t) + 0.006 + 0.004 * Math.sin(u * Math.PI), lerp(K[1] - 0.004, 0.0, t), z + (u - 0.5) * 0.02], { nu: 3, nv: 3, thick: 0.004, color: CLOTH })) // cloth down the back of each finger
  }
  // the thumb, flat on the topsheet
  leather.push(sweep([[0.034, 0.056, -0.046, 1.1], [0.014, 0.042, -0.062, 1.15], [-0.012, 0.026, -0.068, 1], [-0.036, 0.018, -0.065, 1.05], [-0.054, 0.015, -0.06, 0.9], [-0.064, 0.014, -0.058, 0.5]].map(([x, y, z, f]) => ({ p: [x, y, z], r: [0.0155 * f, 0.017 * f], c: TAN })), { sides: 10, uv: 10 }))
  // the hand: leather under the palm, cloth over the back, narrowing to the wrist
  const hand = [[0.02, 0.03, 0.022, 0.058], [0.034, 0.058, 0.028, 0.061], [0.05, 0.092, 0.029, 0.056], [0.062, 0.122, 0.027, 0.046], [0.068, 0.138, 0.027, 0.04]]
  leather.push(sweep(hand.map(([x, y, a, s]) => ({ p: [x, y, 0], r: [a, s], sq: 3 })), { sides: 18, color: (q, an) => (Math.cos(an) > 0.1 ? TAN : [0.22, 0.22, 0.24]), uv: 10 }))
  // quilted padding across the back of the hand, in three ribs
  for (let k = 0; k < 3; k++) shell.push(plate((u, t) => { const y = 0.062 + k * 0.021 + t * 0.016, x = lerp(0.034, 0.062, (y - 0.058) / 0.064) + 0.03 - 0.016 * Math.pow(u * 2 - 1, 2); return [x + 0.003 * Math.sin(t * Math.PI), y, (u - 0.5) * 0.094] }, { nu: 8, nv: 2, thick: 0.007, color: QUILT }))
  // the wrist strap and its tab
  shell.push(sweep([[0.066, 0.13], [0.069, 0.14], [0.072, 0.15]].map(([x, y], k) => ({ p: [x, y, 0], r: [0.031 + (k === 1 ? 0.002 : 0), 0.042 + (k === 1 ? 0.002 : 0)], c: TRIM })), { sides: 18, caps: false }))
  shell.push(box(0.007, 0.018, 0.034, accent, 0.1, 0.142, 0.012, 0, 0, 0.2))
  // the gauntlet: a long flaring cuff, a hem with the drawcord in it, the cord's loop and its toggle
  shell.push(sweep([[0.07, 0.146, 0.031, 0.041], [0.078, 0.17, 0.042, 0.05], [0.09, 0.215, 0.054, 0.059], [0.102, 0.262, 0.061, 0.065], [0.106, 0.278, 0.062, 0.066]].map(([x, y, a, s]) => ({ p: [x, y, 0], r: [a, s], c: CLOTH })), { sides: 20, uv: 14, caps: false }))
  shell.push(sweep([[0.1045, 0.272], [0.106, 0.279], [0.1075, 0.286]].map(([x, y], k) => ({ p: [x, y, 0], r: [0.063 + (k === 1 ? 0.0025 : 0), 0.067 + (k === 1 ? 0.0025 : 0)], c: TRIM })), { sides: 20, caps: false }))
  // the top is closed: a knit inner cuff gathered in to a low dome, so the glove is never seen hollow
  shell.push(sweep([[0.106, 0.28, 0.06, 0.064], [0.109, 0.291, 0.054, 0.058], [0.1115, 0.3, 0.04, 0.043], [0.113, 0.305, 0.02, 0.022]].map(([x, y, a, r]) => ({ p: [x, y, 0], r: [a, r], c: [0.035, 0.035, 0.04] })), { sides: 20, uv: 30 }))
  shell.push(solid(new THREE.TorusGeometry(0.012, 0.0022, 5, 10), accent, 0.172, 0.262, 0.01, 0, 0, 0.4), solid(new THREE.CapsuleGeometry(0.0055, 0.012, 3, 8), TRIM, 0.168, 0.272, 0.01, 0, 0, 1.2))
  shell.push(box(0.05, 0.004, 0.03, accent, 0.094, 0.2, 0, 0, 0, -1.33)) // a flash across the back of the cuff
  return { shell: mergeGeometries(shell), leather: mergeGeometries(leather) }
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
