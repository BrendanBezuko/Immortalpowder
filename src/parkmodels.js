// The metal, wood and plastic of a terrain park, built in code from the plan in park.js. Everything in one stretch of
// park is merged into one mesh with colours in its vertices, so a park with sixty features costs a handful of draws.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1)
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), col = new THREE.Color()
const STEEL = 0xaab4c0, DARK = 0x2b303a, WOOD = 0x8a6038, DYE = 0x2f7fe0
const PAINT = [0xff4d2e, 0x2e86ff, 0xffd23f, 0x23c16b, 0xb04dff]
const BOW = [0xe5383b, 0xff8c1a, 0xffd23f, 0x2fbf5b, 0x2e86ff, 0x8a4dff]
const STRETCH = 90 // metres of park per mesh

export function buildParkMeshes(park, heightAt) {
  const bins = new Map() // stretch -> { metal: [], paint: [] }
  let here = null
  const at = (a) => {
    const k = Math.floor(a / STRETCH)
    if (!bins.has(k)) bins.set(k, { metal: [], paint: [], sheet: [] })
    here = bins.get(k)
  }
  const add = (geo, color, matrix, metal = false) => {
    const g = geo.index ? geo.toNonIndexed() : geo
    if (g !== geo) geo.dispose()
    g.applyMatrix4(matrix)
    const n = g.attributes.position.count, c = new Float32Array(n * 3)
    col.set(color)
    for (let i = 0; i < n; i++) c.set([col.r, col.g, col.b], i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    here[metal ? 'metal' : 'paint'].push(g)
  }
  const place = (x, y, z, rot = q.identity()) => m4.compose(p0.set(x, y, z), rot, one)
  const tube = (A, B, r, color, metal = true, sides = 8) => {
    p1.set(B.x - A.x, B.y - A.y, B.z - A.z)
    const len = p1.length()
    if (len < 0.01) return
    const rot = new THREE.Quaternion().setFromUnitVectors(Y, p1.normalize())
    add(new THREE.CylinderGeometry(r, r, len + r * 0.4, sides), color, place((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2, rot), metal)
  }
  // a plank from A to B: w wide, h thick, its top face on the line
  const plank = (A, B, w, h, color, metal = false, drop = 0) => {
    const dir = new THREE.Vector3(B.x - A.x, B.y - A.y, B.z - A.z), len = dir.length()
    const side = new THREE.Vector3(dir.z, 0, -dir.x).normalize(), f = dir.normalize(), up = new THREE.Vector3().crossVectors(f, side)
    const rot = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(side, up, f))
    const d = h / 2 + drop
    add(new THREE.BoxGeometry(w, h, len + 0.04), color, place((A.x + B.x) / 2 - up.x * d, (A.y + B.y) / 2 - up.y * d, (A.z + B.z) / 2 - up.z * d, rot), metal)
  }
  // a shape drawn along a rail's whole path in one piece, so that bends are bends and not a row of planks.
  // prof: [across, up] points round it. round: shaded as a curve. uv: [metres a repeat, row of the sheet] for printed ones
  const V = (x, y, z) => new THREE.Vector3(x, y, z)
  const frames = (pts) => pts.map((P, i) => {
    const A = pts[Math.max(0, i - 1)], B = pts[Math.min(pts.length - 1, i + 1)], f = V(B.x - A.x, B.y - A.y, B.z - A.z).normalize()
    const side = V(f.z, 0, -f.x).normalize()
    return { P, side, up: V().crossVectors(f, side), f }
  })
  const sweep = (pts, prof, color, { bucket = 'paint', round = false, closed = true, caps = true, print = null } = {}) => {
    const fr = frames(pts), n = prof.length, m = closed ? n : n - 1, pos = [], nor = [], uv = []
    const pt = (F, [x, y]) => V(F.P.x, F.P.y, F.P.z).addScaledVector(F.side, x).addScaledVector(F.up, y)
    const flat = Array.from({ length: m }, (_, k) => { const [x0, y0] = prof[k], [x1, y1] = prof[(k + 1) % n], l = Math.hypot(x1 - x0, y1 - y0) || 1; return [-(y1 - y0) / l, (x1 - x0) / l] })
    const dir = (F, [x, y]) => V().addScaledVector(F.side, x).addScaledVector(F.up, y)
    const face = (list, ns, us) => { for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(list[k].x, list[k].y, list[k].z); nor.push(ns[k].x, ns[k].y, ns[k].z); uv.push(us[k][0], us[k][1]) } }
    for (let i = 1; i < fr.length; i++) for (let k = 0; k < m; k++) {
      const A = fr[i - 1], B = fr[i], a = prof[k], b = prof[(k + 1) % n], na = round ? prof[k] : flat[k], nb = round ? prof[(k + 1) % n] : flat[k]
      const ua = print ? [pts[i - 1].s / print[0], pts[i].s / print[0]] : [0, 0], row = print?.[1] ?? 0
      const l0 = (row + 0.03) / ROWS, l1 = (row + 0.97) / ROWS
      face([pt(A, a), pt(B, a), pt(B, b), pt(A, b)], [dir(A, na), dir(B, na), dir(B, nb), dir(A, nb)].map((q) => q.normalize()), [[ua[0], l0], [ua[1], l0], [ua[1], l1], [ua[0], l1]])
    }
    if (caps && closed) for (const [F, s] of [[fr[0], -1], [fr[fr.length - 1], 1]]) for (let k = 1; k < n - 1; k++) {
      const t = [prof[0], prof[k], prof[k + 1]].map((q) => pt(F, q))
      if (s > 0) t.reverse()
      for (const q of t) { pos.push(q.x, q.y, q.z); nor.push(F.f.x * s, F.f.y * s, F.f.z * s); uv.push(0, 0) }
    }
    const c = new Float32Array(pos.length)
    col.set(color)
    for (let i = 0; i < c.length; i += 3) c.set([col.r, col.g, col.b], i)
    const g = new THREE.BufferGeometry()
    for (const [k, a, w] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(a), w))
    g.setAttribute('color', new THREE.BufferAttribute(c, 3))
    here[bucket].push(g)
  }
  // (round it clockwise as you look down the rail, so that its skin faces out)
  const ring = (R, n = 12, x = 0, y = -R) => Array.from({ length: n }, (_, i) => { const a = (-i / n) * Math.PI * 2; return [x + R * Math.cos(a), y + R * Math.sin(a)] })
  const pipe = (pts, R, color, { x = 0, y = -R, bucket = 'metal', n = 12 } = {}) => {
    // its shading runs round its own middle, so the path is moved there instead of the ring
    const fr = frames(pts)
    sweep(pts.map((P, i) => ({ ...P, x: P.x + fr[i].side.x * x + fr[i].up.x * y, y: P.y + fr[i].up.y * y, z: P.z + fr[i].side.z * x + fr[i].up.z * y })), ring(R, n, 0, 0), color, { bucket, round: true })
  }
  const slab = (x0, x1, y0, y1) => [[x0, y1], [x1, y1], [x1, y0], [x0, y0]].reverse()
  // a point beside the rail, d metres down: where its legs stand
  const beside = (pts, i, x, d) => { const F = frames(pts.slice(Math.max(0, i - 1), i + 2))[Math.min(1, i)]; const P = pts[i]; return { x: P.x + F.side.x * x, y: P.y - d, z: P.z + F.side.z * x, snow: P.y - P.off } }
  const leg = (P, r, color, foot = 0.16) => {
    if (P.y - P.snow < 0.06) return
    tube({ x: P.x, y: P.snow - 0.35, z: P.z }, P, r, color, true, 8)
    if (foot) add(new THREE.CylinderGeometry(foot, foot, 0.03, 12), DARK, place(P.x, P.snow + 0.03, P.z), true)
  }
  const cross = Math.atan2(-park.dx, -park.dz) // turns a model's -z down the park

  park.rails.forEach((r, n) => {
    const { pts, look } = r, paint = PAINT[n % PAINT.length], last = pts.length - 1
    at(pts[last >> 1].a)
    // every few metres along it, never right at its ends
    const every = (d, f) => { const k = Math.max(1, Math.round(r.len / d)); for (let i = 0; i <= k; i++) f(Math.min(last - 1, Math.max(1, Math.round((i / k) * last)))) }
    // both ends turn down into the snow, as they do so that nothing can catch
    const nosed = (drop = 0.5) => {
      const bend = (P, Q, turn) => { const l = Math.hypot(P.x - Q.x, P.z - Q.z) || 1, fx = (P.x - Q.x) / l, fz = (P.z - Q.z) / l, k = Math.min(P.off + 0.15, drop); return [0.35, 0.7, 1].map((t) => ({ ...P, x: P.x + fx * Math.sin(t * 1.4) * 0.45, y: P.y - (1 - Math.cos(t * 1.5)) * k, z: P.z + fz * Math.sin(t * 1.4) * 0.45, s: P.s + turn * t * 0.5 })) }
      return [...bend(pts[0], pts[1], -1).reverse(), ...pts, ...bend(pts[last], pts[last - 1], 1)]
    }
    if (look === 'rail') { // a round bar on a truss: a second bar under it, uprights with feet, and a stay across each bay
      const c = r.label ? paint : STEEL, tall = Math.min(...pts.map((P) => P.off)) > 0.45
      pipe(nosed(), 0.057, c)
      if (tall) pipe(pts.slice(1, -1), 0.032, c, { y: -0.34, n: 8 })
      let before = null
      every(2.4, (i) => {
        leg(beside(pts, i, 0, 0.05), 0.036, DARK)
        if (tall && before != null) tube(beside(pts, before, 0, 0.34), beside(pts, i, 0, 0.08), 0.014, DARK, true, 5)
        before = i
      })
    } else if (look === 'tube' || look === 'pole') { // a length of culvert in saddles, flanged where the pieces are bolted up
      const R = look === 'pole' ? 0.12 : 0.24, c = look === 'pole' ? 0xffd23f : paint
      pipe(pts, R, c, { bucket: 'paint', n: 18 })
      if (look === 'tube') {
        every(4.5, (i) => pipe([pts[i], { ...pts[Math.min(last, i + 1)], x: pts[i].x + (pts[Math.min(last, i + 1)].x - pts[i].x) * 0.12, y: pts[i].y + (pts[Math.min(last, i + 1)].y - pts[i].y) * 0.12, z: pts[i].z + (pts[Math.min(last, i + 1)].z - pts[i].z) * 0.12 }], R + 0.014, STEEL, { y: -R, n: 18 }))
        for (const i of [0, last - 1]) pipe([pts[i], pts[i + 1]].map((P, k, A) => (k ? { ...P, x: A[0].x + (P.x - A[0].x) * 0.3, y: A[0].y + (P.y - A[0].y) * 0.3, z: A[0].z + (P.z - A[0].z) * 0.3 } : P)), R + 0.02, 0xffffff, { bucket: 'paint', y: -R, n: 18 })
      }
      every(3, (i) => { for (const s of [-1, 1]) leg(beside(pts, i, s * R * 0.75, R * 1.35), 0.045, DARK) })
    } else if (look === 'coping') pipe(pts, 0.07, DYE, { bucket: 'paint', y: 0 })
    else if (look === 'table') {
      for (const x of [-0.72, -0.36, 0, 0.36, 0.72]) sweep(pts, slab((x - 0.17) * r.hw / 0.9, (x + 0.17) * r.hw / 0.9, -0.07, 0), WOOD)
      for (const s of [-1, 1]) sweep(pts.map((P) => ({ ...P, y: P.y - 0.35 })), slab(s * (r.hw + 0.38) - 0.16, s * (r.hw + 0.38) + 0.16, -0.06, 0), 0x9c7044)
      every(2, (i) => { for (const s of [-1, 1]) tube({ ...beside(pts, i, s * (r.hw + 0.35), 0), y: beside(pts, i, 0, 0).snow - 0.2 }, beside(pts, i, s * r.hw * 0.35, 0.08), 0.06, 0x5d4126, false, 6) })
    } else { // boxes, rainbows, containers, ledges and ships
      const w = r.hw, body = look === 'ship' ? 0x4d5764 : look === 'container' ? 0xb84522 : look === 'hubba' ? 0x8b949e : DARK
      // the top: a printed plastic sheet, or bare concrete on a ledge
      if (look === 'hubba') sweep(pts, slab(-w, w, -0.06, 0), 0xb9c0c9)
      else if (look === 'rainbow') { sweep(pts, slab(-w, w, -0.03, 0), 0xffffff, { bucket: 'sheet', print: [r.len * 1.001, 4] }) }
      else sweep(pts, slab(-w, w, -0.03, 0), look === 'container' ? 0xffb199 : 0xffffff, { bucket: 'sheet', print: [7, n % 4] })
      // square steel along both edges, standing a hair over the sheet
      for (const s of [-1, 1]) sweep(pts, slab(s * w - 0.032, s * w + 0.032, -0.06, 0.008), STEEL, { bucket: 'metal' })
      if (look === 'rainbow') every(2.2, (i) => { for (const s of [-1, 1]) leg(beside(pts, i, s * w * 0.85, 0.06), 0.045, DARK) })
      else {
        // its side panels, a stringer under the edge, and a rib at every joint; they go down into the snow
        const deep = (d) => pts.map((P) => ({ ...P, y: P.y - Math.max(0.1, P.off + 0.3) + d }))
        for (const s of [-1, 1]) {
          const x = s * w * 0.95, fr = frames(pts), low = deep(0), g = []
          for (let i = 1; i < pts.length; i++) {
            const A = pts[i - 1], B = pts[i], o = (P, F, y) => V(P.x + F.side.x * x, y, P.z + F.side.z * x)
            const q = [o(A, fr[i - 1], A.y - 0.05), o(B, fr[i], B.y - 0.05), o(B, fr[i], low[i].y), o(A, fr[i - 1], low[i - 1].y)]
            const order = s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]
            for (const k of order) g.push(q[k])
          }
          const geo = new THREE.BufferGeometry().setFromPoints(g)
          geo.computeVertexNormals()
          geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.length * 2), 2))
          add(geo, body, new THREE.Matrix4())
          sweep(pts, slab(x - 0.03, x + 0.03, -0.19, -0.12), look === 'ship' ? paint : STEEL, { bucket: look === 'ship' ? 'paint' : 'metal' })
          every(look === 'container' ? 0.6 : 2.4, (i) => { const P = beside(pts, i, x, 0.06); tube({ x: P.x, y: P.snow - 0.2, z: P.z }, P, look === 'container' ? 0.05 : 0.035, look === 'container' ? 0xa33c1d : STEEL, false, 6) })
        }
        for (const i of [0, last]) { const A = beside(pts, i ? last : 0, -w * 0.95, 0.05), B = beside(pts, i ? last : 0, w * 0.95, 0.05), h = A.y - A.snow + 0.3; if (h > 0.35) plank({ ...A, y: A.y }, { ...B, y: B.y }, 0.05, h, body) }
      }
      if (look === 'ship') { // a mast with a flag at the bow
        const P = pts[Math.floor(pts.length * 0.3)], F = { x: P.x - park.dz * 1.45, z: P.z + park.dx * 1.45 }
        tube({ ...F, y: P.y - P.off }, { ...F, y: P.y + 2.2 }, 0.05, STEEL)
        add(new THREE.BoxGeometry(0.03, 0.5, 0.9), paint, place(F.x + park.dx * 0.48, P.y + 1.9, F.z + park.dz * 0.48, new THREE.Quaternion().setFromAxisAngle(Y, cross)))
      }
    }
  })

  for (const o of park.solids) {
    at(o.a)
    const turn = new THREE.Quaternion().setFromAxisAngle(Y, cross), paint = PAINT[Math.abs(Math.round(o.a)) % PAINT.length]
    if (o.id === 'ball') add(new THREE.SphereGeometry(o.r, 20, 14), paint, place(o.x, o.y + o.h - o.r, o.z))
    else if (o.id === 'barrel') {
      add(new THREE.CylinderGeometry(o.r, o.r, o.h, 16), 0x2e6fd0, place(o.x, o.y + o.h / 2, o.z))
      for (const k of [0.25, 0.75]) add(new THREE.CylinderGeometry(o.r + 0.02, o.r + 0.02, 0.08, 16), 0xffffff, place(o.x, o.y + o.h * k, o.z))
    } else if (o.id === 'tyre') add(new THREE.TorusGeometry(o.r - 0.17, 0.17, 10, 20), 0x17191d, place(o.x, o.y + o.h - o.r, o.z, turn))
    else {
      add(new THREE.BoxGeometry(0.1, o.h, 0.1), WOOD, place(o.x, o.y + o.h / 2, o.z))
      add(new THREE.BoxGeometry(0.34, 0.34, 0.6), 0xd23c3c, place(o.x, o.y + o.h - 0.17, o.z, turn))
    }
  }

  // the stone along the top of a wall
  const sweepEdge = (o, w, color) => {
    const pts = []
    for (let a = o.a0; a <= o.a1 + 0.01; a += (o.a1 - o.a0) / 8) { const q = park.at(a, o.v + w); pts.push({ ...q, y: park.ground(a) + o.h + 0.06, a, v: o.v + w, off: 0, s: a }) }
    sweep(pts, slab(-0.18, 0.18, -0.25, 0), color)
  }
  for (const o of park.props) {
    at(o.a ?? o.a0)
    if (o.t === 'lip') { // the blue dye line along a take-off
      for (let v = -o.W; v < o.W - 0.1; v += 0.8) {
        const A = park.at(o.a - 0.25, o.v + v), B = park.at(o.a - 0.25, o.v + v + 0.8)
        plank({ ...A, y: heightAt(A.x, A.z) + 0.07 }, { ...B, y: heightAt(B.x, B.z) + 0.07 }, 0.3, 0.04, DYE)
      }
    } else if (o.t === 'kicker') {
      // dye as the crews spray it, to see it by in flat light: the lip, both edges of the run up, and a dashed line on the knuckle
      const line = (a0, v0, a1, v1, w = 0.22) => {
        const A = park.at(a0, v0), B = park.at(a1, v1)
        plank({ ...A, y: heightAt(A.x, A.z) + 0.06 }, { ...B, y: heightAt(B.x, B.z) + 0.06 }, w, 0.04, DYE)
      }
      for (let v = -o.W + 0.4; v < o.W - 0.5; v += 0.8) line(o.a - 0.25, o.v + v, o.a - 0.25, o.v + v + 0.8, 0.45)
      for (const k of [-1, 1]) for (let u = 1; u < o.L - 0.5; u += 1.2) line(o.a - o.L + u, o.v + k * (o.W - 0.9), o.a - o.L + Math.min(o.L - 0.3, u + 1.2), o.v + k * (o.W - 0.9))
      for (let v = -o.W - 1; v < o.W + 1; v += 1.8) line(o.a + o.T, o.v + v, o.a + o.T, o.v + v + 0.9, 0.3)
      // a flag either side in the colour of its size: green, blue, red, black
      for (const k of [-1, 1]) {
        const P = park.at(o.a - 0.4, o.v + k * (o.W + 1.1)), y = heightAt(P.x, P.z), c = [0x23c16b, 0x2e86ff, 0xe5383b, 0x15171c][o.s ?? 2], top = o.H + 2.6
        tube({ ...P, y: y - 0.4 }, { ...P, y: y + top }, 0.035, 0xe8c27a, false, 6)
        add(new THREE.BoxGeometry(0.03, 1.5, 0.55), c, place(P.x + park.dx * 0.3, y + top - 0.8, P.z + park.dz * 0.3, new THREE.Quaternion().setFromAxisAngle(Y, cross)))
      }
    } else if (o.t === 'stairs') {
      // concrete steps with a strip of snow left on each and a dark edge to its nose
      const turn = new THREE.Quaternion().setFromAxisAngle(Y, cross), deep = o.L / o.n
      for (let i = 0; i < o.n; i++) {
        const a = o.a + (i + 0.5) * deep, P = park.at(a, o.v), y = park.ground(a - deep / 2) + o.H + ((o.H1 - o.H) * i) / o.n + 0.05
        add(new THREE.BoxGeometry(o.W * 2, 1.2, deep), i % 2 ? 0x8f979f : 0xa1a8b0, place(P.x, y - 0.6, P.z, turn))
        const N = park.at(a + deep / 2 - 0.05, o.v), B = park.at(a - deep * 0.2, o.v)
        add(new THREE.BoxGeometry(o.W * 2, 0.02, 0.07), 0x5a616a, place(N.x, y + 0.005, N.z, turn))
        add(new THREE.BoxGeometry(o.W * 1.96, 0.05, deep * 0.5), 0xf1f5fb, place(B.x, y + 0.01, B.z, turn))
      }
    } else if (o.t === 'cliff') {
      // the rock the road was blasted through: broken, sheer, in buttresses and clefts, with snow on whatever sticks out
      const nx = Math.round(o.W * 1.5), ny = 12, r = (i, j, k) => { const s = Math.sin(i * 127.1 + j * 311.7 + k * 74.7 + o.a) * 43758.5453; return s - Math.floor(s) }
      const P = (i, j) => {
        const w = (i / nx * 2 - 1) * o.W + (j && j < ny ? (r(i, j, 2) - 0.5) * 0.9 : 0), h = j / ny, tall = o.top(w) + 0.3
        const out = j === ny ? 0.04 : 0.25 + (0.9 * (0.5 + 0.5 * Math.sin(w * 0.9 + o.a)) + 1.1 * r(i, j, 1)) * (1 - 0.6 * h * h)
        const q = park.at(o.a + out, o.v + w)
        return new THREE.Vector3(q.x, o.y - 0.4 + (j + (j && j < ny ? 0.8 * (r(i, j, 3) - 0.5) : 0)) / ny * tall, q.z)
      }
      const out = new THREE.Vector3(park.dx, 0, park.dz), faces = []
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) for (const T of [[P(i, j), P(i + 1, j), P(i + 1, j + 1)], [P(i, j), P(i + 1, j + 1), P(i, j + 1)]]) {
        const n = new THREE.Vector3().subVectors(T[1], T[0]).cross(new THREE.Vector3().subVectors(T[2], T[0])).normalize()
        if (n.dot(out) < 0) { T.reverse(); n.negate() }
        const white = n.y > 0.5
        faces.push({ T, c: white ? 0xeef3fa : [0x5c5d62, 0x6a6a6d, 0x525156, 0x736f6b][Math.floor(r(i, j, 4) * 4)] })
      }
      for (const c of new Set(faces.map((f) => f.c))) { // one piece for each colour
        const pts = faces.filter((f) => f.c === c).flatMap((f) => f.T), g = new THREE.BufferGeometry().setFromPoints(pts)
        g.computeVertexNormals()
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pts.length * 2), 2))
        add(g, c, new THREE.Matrix4())
      }
    } else if (o.t === 'building') {
      // its walls stand just outside the snow on its roof, and go down into the ground all round
      const look = { brick: [0x8c4a3a, 0x743b2e], plaster: [0xb9ad97, 0x9d917c], concrete: [0x9aa1a9, 0x868d95], dock: [0x8b9098, 0x70757c] }[o.look]
      const W = o.W + 1.1, n = Math.max(1, Math.round((o.a1 - o.a0) / 2.5)), course = o.look === 'brick' ? 0.3 : 1.2
      const P = (a, w, h) => { const q = park.at(a, o.v + w); return new THREE.Vector3(q.x, park.ground(a) + h, q.z) }
      const quad = (A, B, C, D, color) => { const g = new THREE.BufferGeometry().setFromPoints([A, B, C, A, C, D, A, C, B, A, D, C]); g.computeVertexNormals(); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(24), 2)); add(g, color, new THREE.Matrix4()) }
      const wall = (p, tall, k) => { // p(t, h): a point of it, t 0..1 along
        for (let h = -1.5, i = 0; h < tall - 0.01; h += course, i++) { const t = Math.min(tall, h + course); quad(p(0, h), p(1, h), p(1, t), p(0, t), look[(i + k) % 2]) }
      }
      for (const s of [-1, 1]) {
        for (let i = 0; i < n; i++) { const a = (t) => o.a0 + ((o.a1 - o.a0) * (i + t)) / n; wall((t, h) => P(a(t), s * W, h), o.h, 0) }
        sweepEdge(o, s * W, look[1])
        if (o.windows) for (let i = 1; i < n; i += 2) for (let h = 1.6; h < o.h - 1.6; h += 2.6) {
          const a = o.a0 + ((o.a1 - o.a0) * (i + 0.5)) / n, lit = (i * 7 + Math.round(h * 3)) % 3 === 0
          for (const [d, m, c] of [[0.03, 0.12, 0xe8e4da], [0.05, 0, lit ? 0xffd27a : 0x2c3a4a]]) quad(P(a - 0.7 - m, s * (W + d), h - m), P(a + 0.7 + m, s * (W + d), h - m), P(a + 0.7 + m, s * (W + d), h + 1.3 + m), P(a - 0.7 - m, s * (W + d), h + 1.3 + m), c)
        }
      }
      for (const a of [o.a0, o.a1]) {
        const d = a === o.a1 ? 0.12 : -0.12
        wall((t, h) => P(a + d, (t * 2 - 1) * W, h), o.h - 0.12, 1)
        if (a === o.a1 && o.look === 'dock') for (const x of [-3, 0, 3]) quad(P(a + 0.16, x - 1.2, 0.4), P(a + 0.16, x + 1.2, 0.4), P(a + 0.16, x + 1.2, 3.4), P(a + 0.16, x - 1.2, 3.4), 0x4a5560)
        if (o.windows) for (let x = -W + 2; x < W - 1; x += 2.6) quad(P(a + d * 1.4, x - 0.6, 2.2), P(a + d * 1.4, x + 0.6, 2.2), P(a + d * 1.4, x + 0.6, 3.6), P(a + d * 1.4, x - 0.6, 3.6), 0x2c3a4a)
      }
    } else if (o.t === 'brick') {
      // courses of brick laid up the face, a painted panel in the middle of it, and a stone coping along the top
      const n = 16
      for (let i = 0; i <= n; i++) {
        const t = 0.16 + (i / n) * 0.84, v = o.v - o.s * o.T * (1 - t), m = 10
        for (let j = 0; j < m; j++) {
          const a0 = o.a + 1.6 + ((o.L - 3.2) * j) / m, a1 = o.a + 1.6 + ((o.L - 3.2) * (j + 1)) / m, art = j > 2 && j < 7 && i > 5 && i < 15
          const X = (a, w) => { const q = park.at(a, w); return { ...q, y: heightAt(q.x, q.z) + 0.05 } }, w1 = v + (o.s * o.T * 0.84) / n
          const A = X(a0, v), B = X(a1, v), C = X(a1, w1), D = X(a0, w1), V3 = (q) => new THREE.Vector3(q.x, q.y, q.z)
          const g = new THREE.BufferGeometry().setFromPoints([A, B, C, A, C, D, A, C, B, A, D, C].map(V3))
          g.computeVertexNormals()
          g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(24), 2))
          add(g, i === n ? 0xc9ccd0 : art ? PAINT[(j + ((i / 3) | 0)) % PAINT.length] : (i + j) % 2 ? 0x8c4a3a : 0x7a3f31, new THREE.Matrix4())
        }
      }
    } else if (o.t === 'wall') { // boards laid up the face
      for (let i = 0; i < 9; i++) {
        const t0 = 0.12 + i * 0.1, a0 = o.a + 1.6, a1 = o.a + o.L - 1.6, v = o.v - o.s * o.T * (1 - t0 - 0.05)
        const A = park.at(a0, v), B = park.at(a1, v)
        const A2 = park.at(a0, v + o.s * 0.13), up = { y: heightAt(A2.x, A2.z) - heightAt(A.x, A.z) }
        const pitch = Math.atan2(up.y, 0.13), g = new THREE.BoxGeometry(0.42, 0.06, a1 - a0)
        const rot = new THREE.Quaternion().setFromAxisAngle(Y, Math.atan2(B.x - A.x, B.z - A.z))
        const M = park.at((a0 + a1) / 2, v)
        const dy = park.ground(a1) - park.ground(a0), tip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.atan2(dy, a1 - a0))
        // which way is outward in the plank's own frame
        const out = new THREE.Vector3(-park.dz * o.s, 0, park.dx * o.s).applyQuaternion(rot.clone().invert()).x > 0 ? 1 : -1
        const roll = new THREE.Quaternion().setFromAxisAngle(Z, pitch * out)
        add(g, i % 2 ? 0xb8875a : 0xa87848, place(M.x, heightAt(M.x, M.z) + 0.1, M.z, rot.multiply(tip).multiply(roll)))
      }
    }
  }

  // the pipe: a dyed line along both lips and one across the way in, and tall poles to see it by from up the hill
  const o = park.halfpipe
  if (o) for (const k of [-1, 1]) {
    const path = [], lip = o.fw + o.R
    for (let u = 20; u <= o.L + 8; u += 4) { const a = o.a + u, P = park.at(a, o.v + k * (lip + 0.22)); path.push({ ...P, y: heightAt(P.x, P.z) + 0.03, a, off: 0, s: u }) }
    for (let i = 0; i < path.length - 1; i += 12) { at(path[i].a); sweep(path.slice(i, i + 13), slab(-0.09, 0.09, -0.02, 0.005), DYE, { caps: false }) }
    for (let u = 20; u <= o.L; u += 24) {
      const P = park.at(o.a + u, o.v + k * (lip + 2.4)), y = heightAt(P.x, P.z)
      at(o.a + u)
      tube({ ...P, y: y - 0.3 }, { ...P, y: y + 2.4 }, 0.03, 0xe8c27a, false, 5)
      add(new THREE.BoxGeometry(0.03, 0.9, 0.4), (u / 24) % 2 < 1 ? DYE : 0xff5a1f, place(P.x + park.dx * 0.22, y + 1.9, P.z + park.dz * 0.22, new THREE.Quaternion().setFromAxisAngle(Y, cross)))
    }
  }

  // bamboo with orange discs down both edges
  if (!park.endless) for (let a = 4; a < park.L; a += 16) for (const k of [-1, 1]) {
    at(a)
    const P = park.at(a, k * (park.hw + 1.5)), y = heightAt(P.x, P.z)
    tube({ ...P, y: y - 0.3 }, { ...P, y: y + 1.7 }, 0.03, 0xe8c27a, false, 5)
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 10), 0xff7a1a, place(P.x, y + 1.5, P.z, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(park.dz, 0, -park.dx), Math.PI / 2)))
  }

  // the way in: two posts and a banner with the park's name
  at(0)
  const W = Math.min(park.hw, 14)
  const L = park.at(-6, park.mid - W), Rr = park.at(-6, park.mid + W), gy = Math.max(heightAt(L.x, L.z), heightAt(Rr.x, Rr.z))
  for (const S of [L, Rr]) tube({ ...S, y: heightAt(S.x, S.z) - 0.5 }, { ...S, y: gy + 7 }, 0.16, DARK, false)

  const group = new THREE.Group()
  const mats = {
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.45 }),
    sheet: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.28, map: sheetPrint() }),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
  }
  for (const b of bins.values()) for (const k of ['metal', 'paint', 'sheet']) {
    if (!b[k].length) continue
    const mesh = new THREE.Mesh(mergeGeometries(b[k]), mats[k])
    b[k].forEach((g) => g.dispose())
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  group.add(banner(park.name, W * 2, (L.x + Rr.x) / 2, gy + 6, (L.z + Rr.z) / 2, cross))
  return group
}

// The printed top sheets, all on one picture: four designs of our own and the rainbow. They repeat down the box.
const ROWS = 5
function sheetPrint() {
  const cv = document.createElement('canvas')
  cv.width = 1024
  cv.height = 128 * ROWS
  const g = cv.getContext('2d'), row = (i, f) => { g.save(); g.translate(0, 128 * (ROWS - 1 - i)); g.beginPath(); g.rect(0, 0, 1024, 128); g.clip(); f(); g.restore() }
  const word = (t, x, c, size = 74) => { g.fillStyle = c; g.font = `italic 900 ${size}px system-ui, sans-serif`; g.textBaseline = 'middle'; g.fillText(t, x, 66) }
  const fill = (c) => { g.fillStyle = c; g.fillRect(0, 0, 1024, 128) }
  row(0, () => { fill('#e9edf2'); g.fillStyle = '#ff4d2e'; for (let x = -128; x < 1024; x += 512) { g.beginPath(); g.moveTo(x, 128); g.lineTo(x + 128, 0); g.lineTo(x + 208, 0); g.lineTo(x + 80, 128); g.fill() } word('IMMORTAL', 130, '#15171c'); word('POWDER', 650, '#15171c') })
  row(1, () => { fill('#1b4fd1'); g.fillStyle = '#ffd23f'; g.fillRect(0, 12, 1024, 10); g.fillRect(0, 106, 1024, 10); word('SEND IT', 60, '#ffffff'); word('SEND IT', 572, '#ffd23f') })
  row(2, () => { fill('#15171c'); for (let x = 0; x < 1024; x += 64) for (let y = 0; y < 128; y += 64) { g.fillStyle = (x + y) % 128 ? '#23c16b' : '#1c2128'; g.fillRect(x, y, 64, 64) } g.fillStyle = '#15171c'; g.fillRect(256, 20, 512, 88); word('GOOD SNOW', 280, '#ffffff', 70) })
  row(3, () => { const k = g.createLinearGradient(0, 0, 1024, 0); [['0', '#ff4d9d'], ['0.33', '#b04dff'], ['0.66', '#2ec5ff'], ['1', '#ff4d9d']].forEach(([a, c]) => k.addColorStop(+a, c)); g.fillStyle = k; g.fillRect(0, 0, 1024, 128); g.fillStyle = 'rgba(255,255,255,.9)'; for (let x = 0; x < 1024; x += 256) { g.beginPath(); g.moveTo(x + 20, 118); g.lineTo(x + 100, 20); g.lineTo(x + 134, 64); g.lineTo(x + 160, 36); g.lineTo(x + 226, 118); g.fill() } })
  row(4, () => BOW.forEach((c, i) => { g.fillStyle = '#' + c.toString(16).padStart(6, '0'); g.fillRect((i * 1024) / BOW.length, 0, 1024 / BOW.length + 1, 128) }))
  // scratches from a season of edges
  g.strokeStyle = 'rgba(255,255,255,.16)'
  for (let i = 0; i < 260; i++) { const x = (i * 379) % 1024, y = (i * 173) % cv.height; g.lineWidth = 0.6 + (i % 3) * 0.5; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 60 + (i % 7) * 22, y + ((i % 9) - 4) * 2); g.stroke() }
  const map = new THREE.CanvasTexture(cv)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = THREE.RepeatWrapping
  map.anisotropy = 8
  return map
}

function banner(name, w, x, y, z, turn) {
  const cv = document.createElement('canvas')
  cv.width = 1024
  cv.height = 96
  const g = cv.getContext('2d')
  g.fillStyle = '#ff4d2e'
  g.fillRect(0, 0, 1024, 96)
  g.fillStyle = '#fff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  let size = 66
  do g.font = `800 ${size}px system-ui, sans-serif`
  while (g.measureText(name.toUpperCase()).width > 960 && (size -= 4) > 20)
  g.fillText(name.toUpperCase(), 512, 50)
  const map = new THREE.CanvasTexture(cv)
  map.colorSpace = THREE.SRGBColorSpace
  const group = new THREE.Group()
  for (const back of [0, Math.PI]) { // readable from both sides
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, (w * 96) / 1024), new THREE.MeshStandardMaterial({ map, roughness: 0.8 }))
    m.rotation.y = turn + back
    group.add(m)
  }
  group.position.set(x, y, z)
  return group
}

export function disposePark(group) {
  group.traverse((o) => {
    if (!o.isMesh) return
    o.geometry.dispose()
    if (o.userData.shared) return
    o.material.map?.dispose()
    o.material.dispose()
  })
}
