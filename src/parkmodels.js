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
    if (!bins.has(k)) bins.set(k, { metal: [], paint: [] })
    here = bins.get(k)
  }
  const add = (geo, color, matrix, metal = false) => {
    const g = geo.index ? geo.toNonIndexed() : geo
    if (g !== geo) geo.dispose()
    g.deleteAttribute('uv')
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
  const post = (P, r = 0.045, color = STEEL) => P.off > 0.2 && tube({ x: P.x, y: P.y - P.off - 0.3, z: P.z }, { x: P.x, y: P.y - 0.05, z: P.z }, r, color)
  const cross = Math.atan2(-park.dx, -park.dz) // turns a model's -z down the park

  park.rails.forEach((r, n) => {
    const { pts, look } = r, paint = PAINT[n % PAINT.length]
    const each = (f) => { for (let i = 1; i < pts.length; i++) { at(pts[i].a); f(pts[i - 1], pts[i], i) } }
    const posts = (every, f = (P) => post(P)) => { for (let i = 1; i < pts.length; i += every) { at(pts[i].a); f(pts[Math.min(i, pts.length - 1)]) } }
    // a skirt under a box, down into the snow
    const skirt = (w, color) => each((A, B) => {
      const h = (A.off + B.off) / 2 + 0.3, len = Math.hypot(B.x - A.x, B.z - A.z) + 0.02
      const g = new THREE.BoxGeometry(w, h, len), P = g.attributes.position
      for (let i = 0; i < P.count; i++) P.setY(i, P.getY(i) + (P.getZ(i) / len) * (B.y - A.y)) // its top runs with the sheet above
      add(g, color, place((A.x + B.x) / 2, (A.y + B.y) / 2 - h / 2 - 0.05, (A.z + B.z) / 2, new THREE.Quaternion().setFromAxisAngle(Y, Math.atan2(B.x - A.x, B.z - A.z))))
    })
    const lower = (P, d) => ({ ...P, y: P.y - d })
    if (look === 'rail') {
      each((A, B) => tube(lower(A, 0.05), lower(B, 0.05), 0.05, r.label ? paint : STEEL, true))
      posts(4)
    } else if (look === 'tube' || look === 'pole') {
      const R = look === 'pole' ? 0.11 : 0.17
      each((A, B) => tube(lower(A, R), lower(B, R), R, look === 'pole' ? 0xffd23f : paint, false, 12))
      posts(6, (P) => post(lower({ ...P, off: P.off - R }, R), 0.07, DARK))
    } else if (look === 'coping') {
      each((A, B) => tube(A, B, 0.06, DYE, false))
    } else if (look === 'log') {
      each((A, B) => tube(lower(A, 0.26), lower(B, 0.26), 0.26, WOOD, false, 10))
      posts(6, (P) => post(lower(P, 0.4), 0.12, 0x5d4126))
    } else if (look === 'rainbow') {
      each((A, B, i) => plank(A, B, r.hw * 2, 0.12, BOW[Math.floor(((i - 1) / (pts.length - 1)) * BOW.length)]))
      posts(5, (P) => { for (const s of [-1, 1]) post({ ...P, x: P.x - park.dz * s * r.hw * 0.8, z: P.z + park.dx * s * r.hw * 0.8 }, 0.05, DARK) })
    } else if (look === 'table') {
      each((A, B) => plank(A, B, r.hw * 2, 0.08, WOOD))
      for (const s of [-1, 1]) { // the benches
        const o = (P) => ({ ...P, x: P.x - park.dz * s * (r.hw + 0.35), y: P.y - 0.35, z: P.z + park.dx * s * (r.hw + 0.35) })
        plank(o(pts[0]), o(pts[pts.length - 1]), 0.32, 0.06, 0x9c7044)
      }
      posts(3, (P) => post(P, 0.09, 0x5d4126))
    } else if (look === 'container') {
      each((A, B, i) => plank(A, B, r.hw * 2, 0.06, i % 2 ? 0xd8542f : 0xc4481f))
      skirt(r.hw * 1.96, 0xb84522)
    } else { // boxes, ledges and ships: a dark body, a bright top sheet, steel along both edges
      each((A, B) => plank(A, B, r.hw * 2, 0.05, look === 'hubba' ? 0xb9c0c9 : paint))
      skirt(r.hw * 1.8, look === 'ship' ? 0x59626f : DARK)
      each((A, B) => { for (const s of [-1, 1]) {
        const o = (P) => ({ x: P.x - park.dz * s * r.hw, y: P.y - 0.02, z: P.z + park.dx * s * r.hw })
        tube(o(A), o(B), 0.035, STEEL)
      } })
      if (look === 'ship') { // a mast with a flag at the bow
        const P = pts[Math.floor(pts.length * 0.3)]
        const F = { x: P.x - park.dz * 1.45, z: P.z + park.dx * 1.45 }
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

  for (const o of park.props) {
    at(o.a)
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
        const P = park.at(o.a - 0.4, o.v + k * (o.W + 1.1)), y = heightAt(P.x, P.z), c = [0x23c16b, 0x2e86ff, 0xe5383b, 0x15171c][o.s], top = o.H + 2.6
        tube({ ...P, y: y - 0.4 }, { ...P, y: y + top }, 0.035, 0xe8c27a, false, 6)
        add(new THREE.BoxGeometry(0.03, 1.5, 0.55), c, place(P.x + park.dx * 0.3, y + top - 0.8, P.z + park.dz * 0.3, new THREE.Quaternion().setFromAxisAngle(Y, cross)))
      }
    } else if (o.t === 'stairs') {
      const n = 11
      for (let i = 0; i < n; i++) {
        const a = o.a + ((i + 0.5) / n) * o.L, P = park.at(a, o.v), h = o.H * (1 - i / n)
        add(new THREE.BoxGeometry(o.W * 2, h + 0.1, o.L / n), i % 2 ? 0x8d959f : 0xa3abb5, place(P.x, park.ground(a) + h / 2, P.z, new THREE.Quaternion().setFromAxisAngle(Y, cross)))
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
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.75 }),
    paint: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
  }
  for (const b of bins.values()) for (const k of ['metal', 'paint']) {
    if (!b[k].length) continue
    const mesh = new THREE.Mesh(mergeGeometries(b[k]), mats[k])
    b[k].forEach((g) => g.dispose())
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  group.add(banner(park.name, W * 2, (L.x + Rr.x) / 2, gy + 6, (L.z + Rr.z) / 2, cross))
  return group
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
    o.material.map?.dispose()
    o.material.dispose()
  })
}
