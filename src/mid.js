import * as THREE from 'three'
import { heightAt, treesInRect } from './terrain.js'

// The middle distance: the same mountain in coarser and coarser squares around the detailed world, out to where the
// horizon mesh (far.js) takes over, with simple trees on the nearer ones. Each ring is cut away where a finer one is
// complete, and sits a little lower so nothing pokes through at the join.
const LEVELS = [
  { size: 160, segs: 20, drop: 1.1, skirt: 9 }, // 8 m between points
  { size: 640, segs: 24, drop: 4.5, skirt: 34 }, // 27 m
]
const NONE = [0, 0, 0, 0], GREEN = new THREE.Color(1, 1, 1), BARE = new THREE.Color(0, 1, 1) // no red: twigs, see the shader
const WIDE = { spruce: 0.68, fir: 0.6, douglas: 0.66, sequoia: 0.65, slimPine: 0.5, pine: 0.78, larch: 0.62, juhyo: 1.3 } // how broad each stands, against the simple tree

// Cuts everything inside a square (metres: x0, z0, x1, z1) out of a material.
export function cutOut(mat, hole) {
  const first = mat.onBeforeCompile
  mat.onBeforeCompile = (sh, r) => {
    first?.call(mat, sh, r)
    sh.uniforms.uHole = hole
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vHole;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHole = (modelMatrix * vec4(position, 1.0)).xz;')
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vHole; uniform vec4 uHole;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vHole.x > uHole.x && vHole.x < uHole.z && vHole.y > uHole.y && vHole.y < uHole.w) discard;')
  }
  mat.customProgramCacheKey = () => 'cut'
  return mat
}

// The largest square round the centre tile with every tile in it built.
export function wholeSquare(has, cx, cz, R, size) {
  let k = -1
  ring: for (let r = 0; r <= R; r++) {
    for (let i = -r; i <= r; i++) if (!has(cx + i, cz - r) || !has(cx + i, cz + r) || !has(cx - r, cz + i) || !has(cx + r, cz + i)) break ring
    k = r
  }
  return k < 0 ? NONE : [(cx - k) * size, (cz - k) * size, (cx + k + 1) * size, (cz + k + 1) * size]
}

// A conifer in 15 triangles: enough for anything further off than a stone's throw.
function treeGeometry() {
  const pos = [], col = [], idx = [], S = 5
  const dark = [0.03, 0.065, 0.035], white = [0.62, 0.68, 0.74]
  for (const [y0, y1, r] of [[0.8, 6.4, 1.75], [3.8, 10.4, 1.15]]) {
    const o = pos.length / 3
    for (let i = 0; i < S; i++) {
      const a = (i / S) * Math.PI * 2 + y0
      pos.push(Math.cos(a) * r, y0, Math.sin(a) * r)
      col.push(...dark)
    }
    pos.push(0, y1, 0)
    col.push(...white)
    for (let i = 0; i < S; i++) idx.push(o + i, o + S, o + ((i + 1) % S))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export class MidTerrain {
  constructor(scene, world, snow) {
    this.world = world
    this.group = new THREE.Group()
    scene.add(this.group)
    this.treeHole = { value: new THREE.Vector4() }
    this.levels = LEVELS.map((l) => {
      const hole = { value: new THREE.Vector4() }
      return { ...l, tiles: new Map(), hole, mat: cutOut(snow(), hole), R: 0 }
    })
    this.outer = { value: new THREE.Vector4() } // what the horizon mesh leaves to us
    this.trees = new Map()
    this.treeGeo = treeGeometry()
    this.treeMat = new THREE.MeshLambertMaterial({ vertexColors: true })
    this.treeMat.onBeforeCompile = (sh) => {
      sh.uniforms.uHole = this.treeHole
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform vec4 uHole;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec2 at = instanceMatrix[3].xz;\nif (at.x > uHole.x && at.x < uHole.z && at.y > uHole.y && at.y < uHole.w) transformed = vec3(0.0);')
        .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\nif (instanceColor.r < 0.5) vColor.rgb = mix(vec3(0.1, 0.075, 0.055), vec3(0.42, 0.4, 0.4), color.g);\n#endif')
    }
  }

  // reach: metres for each level (0 is off); treeReach: metres of simple trees
  setView(reach, treeReach) {
    this.levels.forEach((l, i) => (l.R = Math.ceil((reach[i] || 0) / l.size)))
    this.treeR = Math.ceil(treeReach / LEVELS[0].size)
    this.on = this.levels[0].R > 0
  }
  rebuild(cfg) {
    this.cfg = cfg
    for (const l of this.levels) {
      for (const m of l.tiles.values()) this.drop(m)
      l.tiles.clear()
    }
    for (const m of this.trees.values()) this.dropTrees(m)
    this.trees.clear()
  }
  drop(m) {
    this.group.remove(m)
    m.geometry.dispose()
  }
  dropTrees(m) {
    if (!m) return
    this.group.remove(m)
    m.dispose()
  }

  // One tile a frame at most, nearest first. all: everything but the trees at once, behind the loading screen.
  update(px, pz, all = false) {
    if (!this.on) return
    const w = this.world
    let budget = all ? Infinity : 1
    let finer = wholeSquare((x, z) => w.chunks.has(x + ',' + z), Math.floor(px / 40), Math.floor(pz / 40), w.radius, 40)
    for (const l of this.levels) {
      const cx = Math.floor(px / l.size), cz = Math.floor(pz / l.size), has = (x, z) => l.tiles.has(x + ',' + z)
      l.hole.value.fromArray(finer)
      budget -= this.fill(l.tiles, cx, cz, l.R, budget, (x, z) => {
        const m = w.buildChunk(x, z, l.segs, l)
        w.group.remove(m)
        this.group.add(m)
        return m
      }, (m) => this.drop(m))
      if (l.R > 0) finer = wholeSquare(has, cx, cz, l.R, l.size)
    }
    this.outer.value.fromArray(this.cfg.dem ? finer : NONE) // the ranges round a generated mountain travel with you, valley and all
    const big = w.treeless && this.forest?.hole, t = big || w.treeCenter, r = big ? big.r : w.range
    if (t) this.treeHole.value.set(t.x - r, t.z - r, t.x + r, t.z + r)
    if (budget > 0 && !all) this.fill(this.trees, Math.floor(px / LEVELS[0].size), Math.floor(pz / LEVELS[0].size), this.treeR, budget, (x, z) => this.buildTrees(x, z), (m) => this.dropTrees(m))
  }
  // builds up to `budget` missing tiles of a round patch and drops those well outside it; returns how many it built
  fill(map, cx, cz, R, budget, build, drop) {
    if (map.at === cx + ',' + cz && map.full) return 0
    map.at = cx + ',' + cz
    let n = 0
    const want = []
    for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) if (!map.has(cx + i + ',' + (cz + j))) want.push([i, j, i * i + j * j])
    want.sort((a, b) => a[2] - b[2])
    for (const [i, j] of want) {
      if (n >= budget) break
      map.set(cx + i + ',' + (cz + j), build(cx + i, cz + j))
      n++
    }
    map.full = n === want.length
    for (const [key, m] of map) {
      const [x, z] = key.split(',').map(Number)
      if (Math.abs(x - cx) <= R + 1 && Math.abs(z - cz) <= R + 1) continue
      drop(m)
      map.delete(key)
    }
    return n
  }
  buildTrees(cx, cz) {
    const S = LEVELS[0].size, list = treesInRect(cx * S, cz * S, (cx + 1) * S - 0.01, (cz + 1) * S - 0.01, this.cfg).filter((t) => t.x >= cx * S && t.x < (cx + 1) * S && t.z >= cz * S && t.z < (cz + 1) * S)
    if (!list.length) return null
    const m = new THREE.InstancedMesh(this.treeGeo, this.treeMat, list.length), o = new THREE.Object3D()
    list.forEach((t, i) => {
      o.position.set(t.x, heightAt(t.x, t.z, this.cfg, true) - 1.2, t.z)
      const s = t.h / 10.4, w = s * t.w * (WIDE[t.form] || 0.6)
      o.scale.set(w, s, w)
      m.setColorAt(i, t.bare ? BARE : GREEN)
      o.rotation.y = t.x
      o.updateMatrix()
      m.setMatrixAt(i, o.matrix)
    })
    m.computeBoundingSphere()
    this.group.add(m)
    return m
  }
}

// How far the air lets you see, from the weather: storms close in as before, and on a clear day it is kilometres.
// Returns the near and far of the fog. far.js fades the horizon by the same measure.
export function fogFor(wx, view, long) {
  const near = wx.fogNear * view, far = wx.fogFar * view
  if (!long) return { near, far }
  const t = Math.min(1, Math.max(0, (wx.fogFar - 85) / 60)), k = t * t * (3 - 2 * t)
  return { near: near + 240 * k, far: far + (hazeLength(wx.fogFar) * 1.15 - far) * k }
}
export const hazeLength = (fogFar) => Math.min(15000, Math.max(350, fogFar * fogFar * 0.55))
