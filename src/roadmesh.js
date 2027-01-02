// The roads you see: ploughed tarmac with its lines, and the tall orange poles that tell the plough where it is.
import * as THREE from 'three'
import { heightAt } from './terrain.js'
import { roadsNear, roadAt, ROAD_W } from './roads.js'

const REACH = 620, LONG = 24 // metres: how far off they are built, and how much of a road one picture covers
// track: ploughed down to packed snow, with the dirt of the wheel tracks showing through and no lines
function paint(track) {
  const cv = document.createElement('canvas'), W = (cv.width = 256), H = (cv.height = 512), g = cv.getContext('2d')
  g.fillStyle = track ? '#c9ccd0' : '#3d4046'
  g.fillRect(0, 0, W, H)
  let s = 7
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 9000; i++) { const v = (track ? 165 : 40) + r() * 60; g.fillStyle = `rgba(${v},${v + 2},${v + 6},.5)`; g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2) }
  if (track) for (const at of [W * 0.3, W * 0.7]) for (let i = 0; i < 2600; i++) { const v = 70 + r() * 50; g.fillStyle = `rgba(${v + 22},${v + 6},${v - 12},.35)`; g.fillRect(at + (r() + r() + r() - 1.5) * 26, r() * H, 2 + r() * 4, 2 + r() * 6) }
  // packed snow left between the wheel tracks and along the edges. It has to meet itself top to bottom
  for (const [at, wide, a] of [[0, 30, 0.95], [W, 30, 0.95], [W * 0.27, 14, 0.22], [W * 0.73, 14, 0.22], [W / 2, 20, 0.16]])
    for (let y = 0; y < H; y += 2) {
      const w = wide * (0.75 + 0.3 * Math.sin((y / H) * 6.2832 * 3 + at) + 0.3 * r())
      const f = g.createLinearGradient(at - w, 0, at + w, 0)
      f.addColorStop(0, 'rgba(232,238,246,0)'); f.addColorStop(0.5, `rgba(232,238,246,${a})`); f.addColorStop(1, 'rgba(232,238,246,0)')
      g.fillStyle = f
      g.fillRect(at - w, y, w * 2, 2)
    }
  if (!track) {
    g.fillStyle = 'rgba(236,236,230,.8)'
    for (const x of [30, W - 34]) g.fillRect(x, 0, 4, H)
    g.fillStyle = 'rgba(240,186,52,.9)'
    for (const y of [0, H / 2]) g.fillRect(W / 2 - 3, y + 40, 6, H / 4)
  }
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapT = THREE.RepeatWrapping
  t.anisotropy = 8
  return t
}

export class Roads {
  constructor(parent) {
    this.group = new THREE.Group()
    parent.add(this.group)
    this.built = new Map()
    this.poleGeo = new THREE.CylinderGeometry(0.035, 0.045, 2.4, 6).translate(0, 1.2, 0)
    this.poleMat = new THREE.MeshStandardMaterial({ color: 0xff7a1a, roughness: 0.6 })
  }
  rebuild(cfg) {
    for (const m of this.built.values()) this.drop(m)
    this.built.clear()
    this.cfg = cfg
    this.job = null
    this.at = null
  }
  drop(g) {
    this.group.remove(g)
    for (const m of g.children) { if (m.isInstancedMesh) m.dispose(); else m.geometry.dispose() }
  }
  update(px, pz) {
    if (!this.at || Math.hypot(px - this.at.x, pz - this.at.z) >= 60) {
      const first = !this.at
      this.at = { x: px, z: pz }
      const near = new Set(roadsNear(px, pz, this.cfg, REACH)), far = (r) => r.pts.reduce((d, q) => Math.min(d, Math.hypot(q.x - px, q.z - pz)), Infinity)
      for (const [r, g] of this.built) if (!near.has(r)) { this.drop(g); this.built.delete(r) }
      this.todo = [...near].filter((r) => !this.built.has(r) && r !== this.job?.r && r.pts.length > 3).map((r) => [far(r), r]).sort((a, b) => a[0] - b[0]).map((q) => q[1])
      this.slice = first ? 120 : 4 // ms a frame: a town has dozens of them
    }
    const t = performance.now()
    // a long road takes longer than a frame: it is built a few metres at a time, and shown once it is whole
    while ((this.job || this.todo?.length) && performance.now() - t < this.slice) {
      if (!this.job) { const r = this.todo.shift(); this.job = { r, steps: this.build(r) } }
      const { value, done } = this.job.steps.next()
      if (done) { this.built.set(this.job.r, value); this.group.add(value); this.job = null }
    }
    this.slice = 4
  }
  *build(r) {
    const look = r.kind === 2 ? 1 : 0
    this.mats ||= []
    const mat = (this.mats[look] ||= new THREE.MeshStandardMaterial({ map: paint(look), roughness: 0.82, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }))
    const g = new THREE.Group(), pos = [], uv = [], idx = [], poles = [], n = r.pts.length, o = new THREE.Object3D()
    let along = 0
    for (let i = 0; i < n; i++) {
      if (i % 4 === 3) yield
      const p = r.pts[i], a = r.pts[Math.max(0, i - 1)], b = r.pts[Math.min(n - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, sx = -(b.z - a.z) / l, sz = (b.x - a.x) / l
      if (i) along += Math.hypot(p.x - r.pts[i - 1].x, p.z - r.pts[i - 1].z)
      const W = ROAD_W + 0.25
      for (const k of [-1, 0, 1]) {
        const x = p.x + sx * W * k, z = p.z + sz * W * k
        pos.push(x, heightAt(x, z, this.cfg) + 0.07 - 1.5 * (1 - p.m), z) // at its end it goes down under the snow
        uv.push((k + 1) / 2, along / LONG)
      }
      if (i) for (const k of [0, 1]) { const q = (i - 1) * 3 + k; idx.push(q, q + 1, q + 3, q + 1, q + 4, q + 3) }
      // none where somebody is going to be landing
      if (i % 3 === 0 && p.m > 0.9) for (const k of [-1, 1]) {
        const x = p.x + sx * (ROAD_W + 0.9) * k, z = p.z + sz * (ROAD_W + 0.9) * k
        if (!this.keep(x, z, r)) poles.push([x, heightAt(x, z, this.cfg), z])
      }
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geo.setIndex(idx)
    geo.computeVertexNormals()
    if (geo.attributes.normal.getY(0) < 0) { geo.setIndex(idx.flatMap((_, i) => (i % 3 ? [] : [idx[i], idx[i + 2], idx[i + 1]]))); geo.computeVertexNormals() }
    const m = new THREE.Mesh(geo, mat)
    m.receiveShadow = true
    g.add(m)
    if (poles.length) {
      const s = new THREE.InstancedMesh(this.poleGeo, this.poleMat, poles.length)
      poles.forEach(([x, y, z], i) => { o.position.set(x, y - 0.1, z); o.updateMatrix(); s.setMatrixAt(i, o.matrix) })
      s.castShadow = true
      g.add(s)
    }
    return g
  }
  keep(x, z, r) {
    return r.strips.some((p) => { const q = p.local(x, z); return q.a > 0 && q.a < p.L && Math.abs(q.v) < p.hw + 4 }) || (!r.strips.length && roadAt(x, z, this.cfg)?.road === r && Math.abs(x) < 44)
  }
}
