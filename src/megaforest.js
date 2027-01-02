import * as THREE from 'three'
import { heightAt, treeInCell, TREE_CELL } from './terrain.js'
import { YOUNG } from './trees.js'
import { gradeAt, ringOrder, loadUltra } from './ultra.js'

// The forest on the ultra and extreme levels: every tree the game knows, drawn one by one out to a kilometre or two.
// The land is cut into squares. Each is worked out once, nearest first, a few milliseconds a frame, and kept while you are
// near. Far squares are drawn as they are, in one piece for each kind of tree; in the near ones every tree is looked at on
// every frame, and put into the list of the model that suits its distance, if it is in view or can throw a shadow into it.
const N = 16, S = N * TREE_CELL // trees across a square, metres
const SHADE = 110 // trees nearer than this are drawn even behind you, for their shadows
const HASH = 'fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))'
const box = new THREE.Sphere(), frustum = new THREE.Frustum(), m4 = new THREE.Matrix4(), o = new THREE.Object3D()

export class MegaForest {
  // trees: world.js, whose ordinary models stand in for kinds without a high resolution one, and for the far squares
  constructor(scene, world) {
    Object.assign(this, { scene, world, on: null, cells: new Map(), lists: new Map(), models: {}, group: new THREE.Group(), ready: 0, drawn: 0, asked: false, job: null })
    scene.add(this.group)
  }
  setView(forest, anisotropy = 8) {
    this.clear()
    this.on = forest || null
    this.world.treeless = !!forest
    this.group.visible = !!forest
    if (!forest) return
    this.order = ringOrder(forest.range / S)
    if (this.asked) return
    this.asked = true
    loadUltra(undefined, (e, scene) => this.add(e, scene, anisotropy))
  }
  rebuild(cfg) {
    this.clear()
    this.cfg = cfg
  }
  clear() {
    for (const c of this.cells.values()) this.drop(c)
    this.cells.clear()
    for (const l of this.lists.values()) l.mesh.count = 0
    this.job = null
    this.ready = 0
  }
  drop(c) {
    for (const m of c.far || []) { this.group.remove(m); m.dispose() }
  }
  // a model that has arrived: three grades of it, each of several parts
  add(e, scene, anisotropy) {
    scene.updateMatrixWorld(true)
    const grades = [0, 1, 2].map((g) => {
      const parts = []
      scene.getObjectByName('lod' + g)?.traverse((q) => { if (q.isMesh) parts.push({ geometry: q.geometry.clone().applyMatrix4(q.matrixWorld), material: q.material }) })
      return parts
    })
    if (!grades.every((g) => g.length)) return console.warn(e.file + ' lacks a grade')
    const made = new Map()
    for (const p of grades.flat()) {
      if (!made.has(p.material)) made.set(p.material, this.dress(p.material, anisotropy, e.bare))
      p.material = made.get(p.material)
    }
    // what throws the shadows: the lighter grades, never seen themselves. The full ones would cost as much again and look the same.
    const ghosts = grades.map((g) => g.map((p) => ({ geometry: p.geometry, material: this.ghost(p.material) })))
    for (const f of e.forms) this.models[f] = { height: e.height, grades, ghosts }
    for (const c of this.cells.values()) for (const t of c.trees) this.fit(t) // those that stand already
  }
  ghost(mat) {
    return (mat.userData.ghost ||= new THREE.MeshBasicMaterial({ map: mat.map, alphaTest: mat.alphaTest, side: mat.side, shadowSide: mat.side, colorWrite: false, depthWrite: false }))
  }
  dress(mat, anisotropy, bare = false) {
    for (const k of ['map', 'normalMap']) if (mat[k]) mat[k].anisotropy = anisotropy
    const leafy = mat.alphaTest > 0 || mat.transparent
    if (bare && leafy) mat.color.setRGB(0.62, 0.6, 0.62)
    Object.assign(mat, { transparent: false, depthWrite: true, alphaTest: leafy ? 0.45 : 0, side: leafy ? THREE.DoubleSide : THREE.FrontSide, metalness: 0 })
    const shared = this.world.shared
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = shared.uTime
      sh.uniforms.uWind = shared.uWind
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind; attribute float aFade; varying float vFade;')
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          vFade = aFade;
          #ifdef USE_INSTANCING
            float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23, far = length(position.xz);
            float bend = min(position.y * 0.0005, 0.006) * position.y * uWind;
            transformed.x += sin(uTime * 1.1 + ph) * bend;
            transformed.z += cos(uTime * 0.9 + ph * 1.3) * bend * 0.6;
            transformed.y += sin(uTime * 2.1 + ph + position.x * 1.7 + position.z * 1.3) * far * 0.0022 * uWind; // each bough by itself
          #endif`)
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vFade;')
        // needles get thinner each time the picture of them is halved: make up for it, or the crowns go bald far off
        .replace('#include <alphatest_fragment>', /* glsl */ `
          #if defined(USE_MAP) && defined(USE_ALPHATEST)
            vec2 tx = vMapUv * vec2(textureSize(map, 0)); vec2 ax = dFdx(tx), ay = dFdy(tx);
            diffuseColor.a *= 1.0 + ${bare ? '0.07' : '0.3'} * max(0.0, 0.5 * log2(max(dot(ax, ax), dot(ay, ay))));
          #endif
          #include <alphatest_fragment>
          float dots = ${HASH};
          if (vFade > 0.0 ? dots > vFade : dots <= -vFade) discard; // above 0: fading out; below: coming in where the other goes
          float cd = length(vViewPosition);
          if (cd < 1.6 && dots > smoothstep(0.7, 1.6, cd)) discard;`)
    }
    mat.customProgramCacheKey = () => 'mega-' + leafy + bare
    return mat
  }
  // the size and turn of a tree for the high resolution model of its kind
  fit(t) {
    const m = this.models[t.form]
    if (!m || t.hi) return
    const s = t.h / m.height
    o.position.set(t.x, t.y, t.z); o.scale.set(s * t.w, s, s * t.w); o.rotation.set(0, t.x * 3.1, 0); o.updateMatrix()
    t.hi = Float32Array.from(o.matrix.elements)
  }
  *build(ix, iz) {
    const c = { ix, iz, x: (ix + 0.5) * S, z: (iz + 0.5) * S, trees: [], far: null, lo: Infinity, hi: -Infinity }
    for (let i = ix * N; i < (ix + 1) * N; i++) {
      for (let j = iz * N; j < (iz + 1) * N; j++) {
        const q = treeInCell(i, j, this.cfg)
        if (!q) continue
        const y = heightAt(q.x, q.z, this.cfg) - 0.2, lowly = this.world.stand(q), s = q.h / lowly.tall, t = { x: q.x, y, z: q.z, h: q.h, w: q.w, form: q.h < YOUNG && q.form !== 'juhyo' ? '' : q.form, look: q.look, kind: lowly.kind, size: lowly.size, hi: null, lo: null }
        o.position.set(q.x, y, q.z); o.scale.set(s * q.w * lowly.k, s * lowly.k, s * q.w * lowly.k); o.rotation.set(0, q.x * 3.1, 0); o.updateMatrix()
        t.lo = Float32Array.from(o.matrix.elements)
        this.fit(t)
        c.trees.push(t)
        c.lo = Math.min(c.lo, y); c.hi = Math.max(c.hi, y + q.h)
      }
      yield
    }
    const kinds = new Map()
    for (const t of c.trees) { const k = t.size === 'young' ? t.kind + ' young' : t.kind + ' far'; kinds.has(k) ? kinds.get(k).push(t) : kinds.set(k, [t]) }
    c.far = [...kinds].map(([k, list]) => {
      const at = k.lastIndexOf(' '), src = this.world.kind(k.slice(0, at), k.slice(at + 1)), m = new THREE.InstancedMesh(src.geometry, src.material, list.length)
      list.forEach((t, i) => m.instanceMatrix.array.set(t.lo, i * 16))
      m.boundingSphere = new THREE.Sphere(new THREE.Vector3(c.x, (c.lo + c.hi) / 2, c.z), Math.hypot(S * 0.72, (c.hi - c.lo) / 2) + 4)
      m.matrixAutoUpdate = false
      m.visible = false
      this.group.add(m)
      return m
    })
    return c
  }
  // now: all within that many metres at once, behind the loading screen
  update(px, pz, now = 0) {
    if (!this.on || !this.cfg) return
    const cx = Math.floor(px / S), cz = Math.floor(pz / S), began = performance.now(), late = () => performance.now() - began > 4
    if (this.cx !== cx || this.cz !== cz) {
      Object.assign(this, { cx, cz, next: 0 })
      const keep = this.on.range / S + 2
      for (const [k, c] of this.cells) if (Math.hypot(c.ix - cx, c.iz - cz) > keep) { this.drop(c); this.cells.delete(k) }
    }
    for (; this.next < this.order.length; this.next++) {
      const [dx, dz, d] = this.order[this.next], key = cx + dx + ',' + (cz + dz)
      if (this.cells.has(key)) continue
      const must = d * S < now
      if (!must && late()) break
      if (!this.job || this.job.key !== key) this.job = { key, it: this.build(cx + dx, cz + dz) }
      let r
      do r = this.job.it.next(); while (!r.done && (must || !late()))
      if (!r.done) break
      this.job = null
      this.cells.set(key, r.value)
    }
    // how far round it is all there: nearer than this the simple trees of the middle distance are left out (mid.js)
    const d = this.next < this.order.length ? this.order[this.next][2] : this.on.range / S
    this.hole = { x: (cx + 0.5) * S, z: (cz + 0.5) * S, r: Math.max(0, (d - 1) * S * 0.707) }
  }
  list(key, part, room, shadow) {
    let l = this.lists.get(key)
    if (!l) {
      const g = new THREE.BufferGeometry()
      g.index = part.geometry.index
      Object.assign(g.attributes, part.geometry.attributes)
      g.groups = part.geometry.groups
      const fade = new THREE.InstancedBufferAttribute(new Float32Array(room).fill(1), 1)
      fade.setUsage(THREE.DynamicDrawUsage)
      g.setAttribute('aFade', fade)
      const mesh = new THREE.InstancedMesh(g, part.material, room)
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      Object.assign(mesh, { frustumCulled: false, castShadow: shadow, receiveShadow: true, matrixAutoUpdate: false })
      this.group.add(mesh)
      this.lists.set(key, (l = { mesh, fade, n: 0, room }))
    }
    return l
  }
  put(key, parts, m, fade, shadow) {
    for (let i = 0; i < parts.length; i++) {
      let l = this.list(key + i, parts[i], 512, shadow)
      if (l.n >= l.room) { // more of them than there was room for: twice the room
        const old = l
        this.group.remove(old.mesh); this.lists.delete(key + i)
        l = this.list(key + i, parts[i], old.room * 2, shadow)
        l.mesh.instanceMatrix.array.set(old.mesh.instanceMatrix.array); l.fade.array.set(old.fade.array); l.n = old.n
        old.mesh.dispose()
      }
      l.mesh.instanceMatrix.array.set(m, l.n * 16)
      l.fade.array[l.n++] = fade
    }
  }
  // what is drawn this frame, once the view is settled
  draw(camera) {
    if (!this.on) return
    const { cuts } = this.on, end = cuts[cuts.length - 1], { x, y, z } = camera.position, W = this.world
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(m4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    for (const l of this.lists.values()) l.n = 0
    let drawn = 0
    for (const c of this.cells.values()) {
      const near = Math.hypot(Math.max(0, Math.abs(x - c.x) - S / 2), Math.max(0, Math.abs(z - c.z) - S / 2)), single = near < end
      for (const m of c.far) m.visible = !single
      if (!c.trees.length) continue
      box.center.set(c.x, (c.lo + c.hi) / 2, c.z); box.radius = Math.hypot(S * 0.72, (c.hi - c.lo) / 2) + 4
      const seen = frustum.intersectsSphere(box)
      if (!single) { if (seen) drawn += c.trees.length; continue }
      if (!seen && near > SHADE) continue
      for (const t of c.trees) {
        const d = Math.hypot(t.x - x, t.y + t.h * 0.4 - y, t.z - z)
        box.center.set(t.x, t.y + t.h / 2, t.z); box.radius = t.h * 0.6
        const inView = seen && frustum.intersectsSphere(box)
        if (!inView && d > SHADE) continue
        if (inView) drawn++
        const model = this.models[t.form], hi = model && t.hi
        if (!hi) { // none for its kind: the best there is
          const kit = t.look && d < end * 0.5 && W.sorts[t.look], src = kit || W.kind(t.kind, t.size === 'young' ? 'young' : d < end * 0.5 ? 'old' : 'far')
          this.put('k' + src.uuid, src.parts ||= [{ geometry: src.geometry, material: src.material }], kit ? (t.kit ||= W.kitMatrix(t)) : t.lo, 1, true)
          continue
        }
        const [g, f] = gradeAt(d, cuts)
        if (g > 2) { this.put('k' + W.kind(t.kind, 'far').uuid, [W.kind(t.kind, 'far')], t.lo, 1, false); continue }
        if (d < SHADE * 1.6) { const k = d < 30 ? 1 : 2; this.put(t.form + 's' + k, model.ghosts[k], hi, 1, true) }
        if (!inView) continue
        this.put(t.form + g, model.grades[g], hi, f > 0 ? 1 - f : 1, false)
        if (f > 0) this.put(t.form + (g + 1), model.grades[g + 1], hi, -(1 - f), false)
      }
    }
    for (const l of this.lists.values()) {
      l.mesh.count = l.n
      l.mesh.visible = l.n > 0
      if (!l.n) continue
      for (const [a, k] of [[l.mesh.instanceMatrix, 16], [l.fade, 1]]) { a.clearUpdateRanges(); a.addUpdateRange(0, l.n * k); a.needsUpdate = true }
    }
    this.drawn = drawn
  }
}
