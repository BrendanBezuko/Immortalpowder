// Packs the tree models the game uses into public/models: node scripts/build-trees.mjs <MegaKit glTF folder> <Poly Haven folder>
// Sources, both CC0: Stylized Nature MegaKit by Quaternius; dead_tree_trunk and tree_stump_01 by Rob Tuytel, Poly Haven.
// Leaves and needles are thinned out (fewer, larger cards), wood is simplified, and bark is a colour worked out per vertex.
import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { readModelBuffer } from './model-buffer.mjs'
import * as THREE from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { SimplifyModifier } from 'three/examples/jsm/modifiers/SimplifyModifier.js'

const [kit, haven] = process.argv.slice(2)
const out = new URL('../public/models/', import.meta.url).pathname
fs.mkdirSync(out, { recursive: true })
const TYPE = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }

// the parts of a model, wood and leaves apart
function load(file) {
  const g = JSON.parse(fs.readFileSync(file)), bins = g.buffers.map((b) => readModelBuffer(file, b.uri))
  const read = (i) => {
    const a = g.accessors[i], v = g.bufferViews[a.bufferView], T = TYPE[a.componentType], n = N[a.type], b = bins[v.buffer], at = (v.byteOffset || 0) + (a.byteOffset || 0), stride = v.byteStride || n * T.BYTES_PER_ELEMENT
    const r = new Float64Array(a.count * n), view = new DataView(b.buffer, b.byteOffset)
    const get = { 5121: 'getUint8', 5123: 'getUint16', 5125: 'getUint32', 5126: 'getFloat32' }[a.componentType]
    for (let k = 0; k < a.count; k++) for (let j = 0; j < n; j++) r[k * n + j] = view[get](at + k * stride + j * T.BYTES_PER_ELEMENT, true)
    return r
  }
  return g.meshes[0].primitives.map((p) => {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(Float32Array.from(read(p.attributes.POSITION)), 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(Float32Array.from(read(p.attributes.NORMAL)), 3))
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(Float32Array.from(read(p.attributes.TEXCOORD_0)), 2))
    geo.setIndex(Array.from(read(p.indices)))
    return { name: g.materials[p.material]?.name || '', geo }
  })
}
const rand = (i) => { const s = Math.sin(i * 127.1 + 3.7) * 43758.5453; return s - Math.floor(s) }

// keeps some of the loose cards of a crown, each made larger, so it stays as full with fewer triangles
function thin(geo, want) {
  const idx = geo.index.array, pos = geo.attributes.position, tris = idx.length / 3
  if (tris <= want) return geo
  const root = Array.from({ length: pos.count }, (_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i }
  for (let i = 0; i < idx.length; i += 3) { root[find(idx[i])] = find(idx[i + 1]); root[find(idx[i + 1])] = find(idx[i + 2]) }
  const cards = new Map()
  for (let i = 0; i < idx.length; i += 3) { const r = find(idx[i]); if (!cards.has(r)) cards.set(r, []); cards.get(r).push(idx[i], idx[i + 1], idx[i + 2]) }
  const all = [...cards.values()], keep = want / tris, grow = Math.min(1.7, Math.sqrt(1 / keep) * 0.95), res = []
  all.forEach((card, k) => {
    if (rand(k) > keep) return
    const vs = [...new Set(card)], c = new THREE.Vector3(), v = new THREE.Vector3()
    for (const i of vs) c.add(v.fromBufferAttribute(pos, i))
    c.divideScalar(vs.length)
    for (const i of vs) { v.fromBufferAttribute(pos, i).sub(c).multiplyScalar(grow).add(c); pos.setXYZ(i, v.x, v.y, v.z) }
    res.push(...card)
  })
  geo.setIndex(res)
  return geo
}
// fewer triangles in solid wood
async function carveDown(geo, want) {
  geo.deleteAttribute('uv')
  geo.deleteAttribute('normal')
  let g = mergeVertices(geo, 1e-3)
  const tris = g.index.count / 3
  if (tris > want) g = await new SimplifyModifier().modify(g, Math.max(0, Math.floor(g.attributes.position.count * (1 - want / tris))))
  g.computeVertexNormals()
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2))
  return g
}

const chunks = [], index = {}
let at = 0
const put = (arr) => { const b = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), pad = (4 - (b.length % 4)) % 4, o = at; chunks.push(b, Buffer.alloc(pad)); at += b.length + pad; return o }
// parts: [kind, geometry]; height: metres the finished model stands (or, for a log, is long)
function pack(name, parts, height, along = 'y') {
  const box = new THREE.Box3()
  for (const [, g] of parts) box.union(new THREE.Box3().setFromBufferAttribute(g.attributes.position))
  const size = box.getSize(new THREE.Vector3()), k = height / size[along], foot = Math.min(0, box.min.y) === box.min.y ? 0 : box.min.y
  const list = []
  let tris = 0
  for (const [kind, g0] of parts) {
    let g = g0.index ? g0.toNonIndexed() : g0
    g = mergeVertices(g, 1e-5)
    const p = g.attributes.position, m = g.attributes.normal, u = g.attributes.uv, n = p.count, q = new Int16Array(n * 3), nn = new Int8Array(n * 3), uv = new Float32Array(n * 2)
    const unit = (Math.max(size.x, size.y, size.z) * k * 1.3) / 32767
    for (let i = 0; i < n; i++) {
      q.set([p.getX(i) * k, (p.getY(i) - foot) * k, p.getZ(i) * k].map((v) => Math.round(v / unit)), i * 3)
      const l = Math.hypot(m.getX(i), m.getY(i), m.getZ(i)) || 1
      nn.set([m.getX(i), m.getY(i), m.getZ(i)].map((v) => Math.round((v / l) * 127)), i * 3)
      uv.set([u.getX(i), u.getY(i)], i * 2)
    }
    tris += g.index.count / 3
    list.push({ kind, unit, n, i: g.index.count, pos: put(q), nor: put(nn), uv: kind === 'wood' || kind === 'grass' ? undefined : put(uv), idx: put(Uint16Array.from(g.index.array)) })
    if (n > 65535) throw new Error('too big')
  }
  index[name] = list
  console.log(name, 'triangles', tris)
}
const wood = async (parts, want) => { const w = parts.find((p) => /bark|trunk|stump/i.test(p.name)) || parts[0]; return ['wood', await carveDown(w.geo, want)] }
const leaves = (parts, kind, want) => [kind, thin(parts.find((p) => /lea|grass/i.test(p.name)).geo, want)]
const from = (n) => load(path.join(kit, n + '.gltf'))

for (let i = 1; i <= 5; i++) { const p = from('Pine_' + i); pack('pine' + i, [await wood(p, 260), leaves(p, 'needles', 900)], [9.4, 9, 9.8, 12, 11][i - 1]) }
for (const i of [1, 3, 5]) pack('dead' + i, [await wood(from('DeadTree_' + i), 700)], [8, 10, 11.5][(i - 1) / 2])
for (const i of [1, 3, 4]) pack('gnarl' + i, [await wood(from('TwistedTree_' + i), 800)], 6.5)
for (const i of [1, 3, 4]) pack('bare' + i, [await wood(from('CommonTree_' + i), 800)], [7, 9, 9][[1, 3, 4].indexOf(i)])
pack('bush', [leaves(from('Bush_Common'), 'leaves', 300)], 1.3)
pack('grass1', [leaves(from('Grass_Common_Tall'), 'grass', 200)], 0.95)
pack('grass2', [leaves(from('Grass_Wispy_Tall'), 'grass', 260)], 0.8)
const ph = (n) => load(path.join(haven, n, n + '.gltf'))
{ const g = ph('dead_tree_trunk'), b = new THREE.Box3().setFromBufferAttribute(g[0].geo.attributes.position).getSize(new THREE.Vector3()); console.log('log is', b.toArray().map((v) => +v.toFixed(2))); pack('log', [await wood(g, 900)], 6, b.x > b.z ? 'x' : 'z') }
pack('stump', [await wood(ph('tree_stump_01'), 600)], 0.8)
fs.writeFileSync(out + 'forest.bin', Buffer.concat(chunks))
fs.writeFileSync(out + 'forest.json', JSON.stringify(index))
for (const [a, b] of [['Leaf_Pine_C.png', 'needles.png'], ['Leaves_TwistedTree_C.png', 'leaves.png']]) execFileSync('sips', ['-Z', '256', path.join(kit, a), '--out', out + b]) // only their outline is used
console.log('bytes', at)
