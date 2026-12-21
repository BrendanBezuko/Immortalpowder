import * as THREE from 'three'
import { heightAt, gradAt, treesInRect, rocksInRect } from './terrain.js'
import { makePineGeometry, makeSpruceGeometry, makeAspenGeometry, makeJuhyoGeometry, makeRockGeometry } from './models.js'
import { surfaceAt } from './snow.js'
import { PARK_RAILS } from './features.js'

const CHUNK = 40
const SEGS = 32
const RADIUS = 4
const CAP = 2500
const RANGE = 140

// Tiling grayscale bump map: soft wind ripples + fine grain so powder doesn't look like flat plastic.
function snowBumpTexture() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')
  const img = g.createImageData(S, S)
  const wrap = (v) => ((v % S) + S) % S
  const val = new Float32Array(S * S)
  const rnd = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
    return s - Math.floor(s)
  }
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      let v = 0
      for (const [f, a] of [[4, 0.5], [8, 0.3], [32, 0.12], [128, 0.08]]) {
        const fx = (x / S) * f, fy = (y / S) * f
        const ix = Math.floor(fx), iy = Math.floor(fy)
        const u = fx - ix, w = fy - iy
        const sm = (t) => t * t * (3 - 2 * t)
        const a0 = rnd(ix % f, iy % f), b0 = rnd((ix + 1) % f, iy % f), c0 = rnd(ix % f, (iy + 1) % f), d0 = rnd((ix + 1) % f, (iy + 1) % f)
        v += a * (a0 + (b0 - a0) * sm(u) + (c0 - a0) * sm(w) + (a0 - b0 - c0 + d0) * sm(u) * sm(w))
      }
      // gentle diagonal ripples
      v += 0.08 * Math.sin((x + y * 0.4) * 0.35)
      val[y * S + x] = v
    }
  for (let i = 0; i < S * S; i++) {
    const b = Math.max(0, Math.min(255, Math.round(val[i] * 255 * 0.9)))
    img.data.set([b, b, b, 255], i * 4)
  }
  void wrap
  g.putImageData(img, 0, 0)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.anisotropy = 4
  return tex
}

export class World {
  constructor(scene) {
    this.group = new THREE.Group()
    scene.add(this.group)
    this.chunks = new Map()
    this.cfg = null
    this.treeCenter = null
    const mk = (geo, cap = CAP) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), cap)
      m.count = 0
      m.frustumCulled = false
      m.castShadow = true
      m.receiveShadow = true
      this.group.add(m)
      return m
    }
    this.kinds = [mk(makePineGeometry()), mk(makeSpruceGeometry()), mk(makeAspenGeometry()), mk(makeJuhyoGeometry())]
    this.park = new THREE.Group()
    this.group.add(this.park)
    this.rocks = mk(makeRockGeometry(), 1500)
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, bumpMap: snowBumpTexture(), bumpScale: 1.6 })
    this.tmp = new THREE.Object3D()
    this.color = new THREE.Color()
  }

  rebuild(cfg) {
    for (const c of this.chunks.values()) this.disposeChunk(c)
    this.chunks.clear()
    this.cfg = cfg
    this.treeCenter = null
    this.buildPark(cfg)
  }

  // rails and boxes follow the terrain at a fixed offset, like a real park
  buildPark(cfg) {
    for (const m of [...this.park.children]) {
      this.park.remove(m)
      m.traverse((o) => o.geometry && o.geometry.dispose())
    }
    if (!cfg.park || cfg.dem) return
    const steel = new THREE.MeshStandardMaterial({ color: 0xaab4c0, roughness: 0.35, metalness: 0.8 })
    const dark = new THREE.MeshStandardMaterial({ color: 0x2b303a, roughness: 0.6 })
    const stripe = new THREE.MeshStandardMaterial({ color: 0xff4d2e, roughness: 0.5 })
    for (const r of PARK_RAILS) {
      const y0 = heightAt(r.x0, r.z0, cfg) + r.off, y1 = heightAt(r.x1, r.z1, cfg) + r.off
      const g = new THREE.Group()
      g.position.set((r.x0 + r.x1) / 2, (y0 + y1) / 2, (r.z0 + r.z1) / 2)
      g.lookAt(r.x1, y1, r.z1)
      if (r.kind === 'box') {
        const slab = new THREE.Mesh(new THREE.BoxGeometry(r.hw * 2, 0.16, r.len), dark)
        slab.position.y = -0.08
        const top = new THREE.Mesh(new THREE.BoxGeometry(r.hw * 2.05, 0.03, r.len + 0.05), stripe)
        top.position.y = 0.005
        const leg = new THREE.Mesh(new THREE.BoxGeometry(r.hw * 1.6, r.off, r.len * 0.9), dark)
        leg.position.y = -r.off / 2 - 0.14
        g.add(slab, top, leg)
      } else {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, r.len, 10), steel)
        bar.rotation.x = Math.PI / 2
        g.add(bar)
        for (const t of [-0.45, 0, 0.45]) {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, r.off, 8), steel)
          post.position.set(0, -r.off / 2, t * r.len)
          g.add(post)
        }
      }
      g.traverse((o) => {
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true }
      })
      this.park.add(g)
    }
  }

  disposeChunk(c) {
    this.group.remove(c)
    c.geometry.dispose()
  }

  buildChunk(cx, cz) {
    const cfg = this.cfg
    const n = SEGS + 1
    const pos = new Float32Array(n * n * 3)
    const nor = new Float32Array(n * n * 3)
    const col = new Float32Array(n * n * 3)
    const uv = new Float32Array(n * n * 2)
    const snow = new THREE.Color(cfg.snowColor)
    const rock = new THREE.Color(0x6f747c)
    const forest = new THREE.Color(0x4d5a45) // exposed ground below the snow line on real mountains
    const ice = new THREE.Color(0x9cc4ea), crustC = new THREE.Color(0xdcdfe3), slush = new THREE.Color(0xc4d0dc)
    const groundLow = new THREE.Color(0x5a5a42), groundHigh = new THREE.Color(0x6b6a68)
    const c = new THREE.Color()
    let i = 0
    for (let j = 0; j < n; j++)
      for (let k = 0; k < n; k++) {
        const x = cx * CHUNK + (k / SEGS) * CHUNK
        const z = cz * CHUNK + (j / SEGS) * CHUNK
        const y = heightAt(x, z, cfg)
        const { gx, gz } = gradAt(x, z, cfg)
        const il = 1 / Math.hypot(gx, 1, gz)
        pos.set([x, y, z], i)
        uv.set([x * 0.18, z * 0.18], (i / 3) * 2)
        nor.set([-gx * il, il, -gz * il], i)
        const steep = Math.min(1, Math.max(0, (1 - il - 0.2) / 0.2))
        c.copy(snow)
        const sf = surfaceAt(x, z, gx, gz, cfg, 0, y)
        let stripe = 1
        if (sf.hard > 0.62) c.lerp(ice, Math.min(1, (sf.hard - 0.6) / 0.3) * 0.6)
        if (sf.crust > 0.15) c.lerp(crustC, Math.min(1, sf.crust) * 0.45)
        if (sf.wet > 0.5) c.lerp(slush, 0.4)
        if (sf.depth < 0.34) c.lerp(cfg.dem && y > cfg.dem.treeline ? groundHigh : groundLow, Math.min(1, (0.34 - sf.depth) / 0.26) * 0.9)
        if (sf.groomed) stripe = 0.965 + 0.035 * (Math.sin(x * 3.2) > 0 ? 1 : 0)
        if (cfg.dem) {
          const low = Math.min(1, Math.max(0, (cfg.dem.treeline - 500 - y) / 600))
          c.lerp(forest, low * 0.55 * (0.6 + 0.4 * Math.sin(x * 0.11) * Math.cos(z * 0.13)))
        }
        c.lerp(rock, steep)
        const v = (0.95 + 0.05 * Math.sin(x * 0.7) * Math.cos(z * 0.9)) * stripe
        col.set([c.r * v, c.g * v, c.b * v], i)
        i += 3
      }
    const idx = []
    for (let j = 0; j < SEGS; j++)
      for (let k = 0; k < SEGS; k++) {
        const a = j * n + k, b = a + 1, d = a + n, e = d + 1
        idx.push(a, d, b, b, d, e)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
    g.setIndex(idx)
    g.computeBoundingSphere()
    const mesh = new THREE.Mesh(g, this.mat)
    mesh.receiveShadow = true
    this.group.add(mesh)
    return mesh
  }

  update(px, pz, budget = 3) {
    const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK)
    const want = []
    for (let dz = -RADIUS; dz <= RADIUS; dz++)
      for (let dx = -RADIUS; dx <= RADIUS; dx++) want.push([pcx + dx, pcz + dz, dx * dx + dz * dz])
    want.sort((a, b) => a[2] - b[2])
    let built = 0
    for (const [cx, cz] of want) {
      const key = cx + ',' + cz
      if (!this.chunks.has(key) && built < budget) {
        this.chunks.set(key, this.buildChunk(cx, cz))
        built++
      }
    }
    for (const [key, ch] of this.chunks) {
      const [cx, cz] = key.split(',').map(Number)
      if (Math.abs(cx - pcx) > RADIUS + 1 || Math.abs(cz - pcz) > RADIUS + 1) {
        this.disposeChunk(ch)
        this.chunks.delete(key)
      }
    }
    if (!this.treeCenter || Math.hypot(px - this.treeCenter.x, pz - this.treeCenter.z) > 25) this.refreshProps(px, pz)
  }

  refreshProps(px, pz) {
    this.treeCenter = { x: px, z: pz }
    const o = this.tmp
    const trees = treesInRect(px - RANGE, pz - RANGE, px + RANGE, pz + RANGE, this.cfg)
    const counts = [0, 0, 0, 0]
    for (const t of trees) {
      const m = this.kinds[t.kind]
      const n = counts[t.kind]
      if (n >= CAP) continue
      o.position.set(t.x, heightAt(t.x, t.z, this.cfg) - 0.2, t.z)
      o.scale.setScalar(t.s)
      o.rotation.set(0, t.x * 3.1, 0)
      o.updateMatrix()
      m.setMatrixAt(n, o.matrix)
      const tint = 0.85 + ((t.x * 7.3 + t.z * 3.1) % 1 + 1) % 1 * 0.25
      m.setColorAt(n, this.color.setRGB(tint, tint, tint))
      counts[t.kind]++
    }
    this.kinds.forEach((m, i) => {
      m.count = counts[i]
      m.instanceMatrix.needsUpdate = true
      if (m.instanceColor) m.instanceColor.needsUpdate = true
    })
    const rocks = rocksInRect(px - RANGE, pz - RANGE, px + RANGE, pz + RANGE, this.cfg)
    let n = 0
    for (const r of rocks) {
      if (n >= 1500) break
      o.position.set(r.x, heightAt(r.x, r.z, this.cfg) - 0.15, r.z)
      o.scale.setScalar(r.s)
      o.rotation.set(0, r.x * 5.3, 0)
      o.updateMatrix()
      this.rocks.setMatrixAt(n, o.matrix)
      this.rocks.setColorAt(n++, this.color.setRGB(1, 1, 1))
    }
    this.rocks.count = n
    this.rocks.instanceMatrix.needsUpdate = true
    if (this.rocks.instanceColor) this.rocks.instanceColor.needsUpdate = true
  }
}
