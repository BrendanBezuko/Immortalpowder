import * as THREE from 'three'
import { heightAt } from './terrain.js'

// The marks boards and boots leave. Every line is a ring buffer of strips in world space, and it is used twice. Near you
// they are drawn from straight above into a picture of how deep the snow has been cut and how high it is heaped (SnowCut),
// and the snow's own shader looks down into that picture (cutshader.js): a trench has walls, a floor and a shadow, and
// what is behind its near edge is hidden by it. Further off than that picture reaches, on faces too steep to be seen from
// above, and up on roofs, the strips themselves are drawn on the snow.
const COMMON = /* glsl */ `
  float tHash(vec2 p){ return fract(sin(dot(mod(p, 289.0), vec2(127.1,311.7)))*43758.5453); }
  float tNoise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(tHash(i),tHash(i+vec2(1.0,0.0)),f.x), mix(tHash(i+vec2(0.0,1.0)),tHash(i+vec2(1.0,1.0)),f.x), f.y); }`
const ATTRS = /* glsl */ `attribute vec3 aAcross; attribute vec3 aRight; attribute vec4 aStyle; attribute vec3 aFlat;
  varying vec3 vAcross; varying vec3 vRight; varying vec4 vStyle; varying vec3 vFlat; varying vec3 vAt;`
const VARY = 'varying vec3 vAcross; varying vec3 vRight; varying vec4 vStyle; varying vec3 vFlat; varying vec3 vAt;'
const PASS = 'vAcross = aAcross; vRight = aRight; vStyle = aStyle; vFlat = aFlat; vAt = position;'
const STEP = 0.35 // metres from one row to the next

// Metres deep, and metres heaped beside it, for a snow's track style (SNOW_FX in snow.js). Soft snow goes far deeper than firm.
export const cutDepth = (fx, bite = 0) => 0.27 * Math.pow(Math.min(1, fx.depth * (0.78 + 0.45 * bite)), 1.6)
export const heapOf = (fx) => 0.12 * Math.pow(fx.berm, 1.3)
// How wide the wall and the heap are. The wall is inside the width of what made it, so a trench is never wider than the board.
const WALL = [0.04, 0.25], BRIM = [0.03, 1]
const wallOf = (depth) => WALL[0] + depth * WALL[1], brimOf = (berm) => BRIM[0] + berm * BRIM[1]
const glsl = (v) => v.toFixed(3), wallGl = (d) => `${glsl(WALL[0])} + ${d} * ${glsl(WALL[1])}`, brimGl = (b) => `${glsl(BRIM[0])} + ${b} * ${glsl(BRIM[1])}`
// half the floor of a trench as wide as what made it (half-width hw), and how much snow it heaps up beside it: riding straight
// presses the snow down and throws next to none aside; on edge or across the hill (bite) it does
export const floorHalf = (hw, depth) => Math.max(0.02, hw - wallOf(depth))
export const heapShare = (bite) => 0.15 + 0.85 * Math.min(1, bite * 1.4)

const zero = { value: new THREE.Vector4(0, 0, 1, 0) }
export class Tracks {
  // cut: the uniform saying where the picture of the cuts lies (SnowCut.at)
  constructor(parent, { segments = 2000, opacity = 1, cut = zero } = {}) {
    this.n = segments
    const V = segments * 6 // left, middle and right, at the back and the front of each strip: it folds over the snow it lies on
    const g = new THREE.BufferGeometry(), nor = new Float32Array(V * 3)
    this.pos = new Float32Array(V * 3)
    this.across = new Float32Array(V * 3) // metres across from the middle, metres along, 0 where a line ends and fades out
    this.right = new Float32Array(V * 3)
    this.style = new Float32Array(V * 4) // metres deep, metres heaped on the left and on the right, how ragged
    this.flat = new Float32Array(V * 3) // half the width of the floor, 1 for boots, 1 where it cannot be cut into the snow
    this.col = new Float32Array(V * 3)
    for (let i = 1; i < nor.length; i += 3) nor[i] = 1
    const idx = new Uint32Array(segments * 12)
    for (let s = 0; s < segments; s++) idx.set([0, 1, 3, 1, 4, 3, 1, 2, 4, 2, 5, 4].map((i) => s * 6 + i), s * 12)
    this.parts = []
    for (const [name, array, size] of [['position', this.pos, 3], ['aAcross', this.across, 3], ['aRight', this.right, 3], ['aStyle', this.style, 4], ['aFlat', this.flat, 3], ['color', this.col, 3]]) {
      const a = new THREE.BufferAttribute(array, size)
      g.setAttribute(name, a)
      this.parts.push(a)
    }
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setIndex(new THREE.BufferAttribute(idx, 1))
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })
    this.mat.onBeforeCompile = (sh) => {
      sh.uniforms.uCutAt = cut
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + ATTRS)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + PASS)
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uCutAt; float tFloor; float tHeap; float tWall;' + VARY + COMMON)
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          {
            vec2 rel = abs(vAt.xz - uCutAt.xy) / uCutAt.z;
            float inside = uCutAt.w * (1.0 - smoothstep(0.8, 0.98, max(rel.x, rel.y))) * (1.0 - vFlat.z);
            float side = vAcross.x < 0.0 ? vStyle.y : vStyle.z, jag = (tNoise(vec2(vAcross.y * 6.0, sign(vAcross.x) * 3.0)) - 0.5) * vStyle.w * 0.12;
            float a = abs(vAcross.x) + jag, w = vFlat.x, wall = ${wallGl('vStyle.x')}, brim = ${brimGl('side')};
            tFloor = 1.0 - smoothstep(w, w + wall, a);
            tWall = smoothstep(w - 0.01, w + wall * 0.5, a) * (1.0 - smoothstep(w + wall * 0.5, w + wall + 0.01, a));
            tHeap = smoothstep(w + wall, w + wall + brim * 0.4, a) * (1.0 - smoothstep(w + wall + brim * 0.5, w + wall + brim, a));
            float deep = clamp(vStyle.x * 5.0, 0.0, 1.0);
            diffuseColor.rgb = mix(vec3(0.9, 0.93, 0.98), diffuseColor.rgb * (1.0 - 0.18 * deep), tFloor);
            diffuseColor.a *= max(tFloor * (0.35 + 0.55 * deep), max(tWall * (0.3 + 0.5 * deep), tHeap * 0.5)) * (1.0 - inside) * smoothstep(0.0, 1.0, vAcross.z);
            if (diffuseColor.a < 0.004) discard;
          }`)
        .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
          {
            float side = vAcross.x < 0.0 ? vStyle.y : vStyle.z;
            float slope = tWall * min(1.3, 0.25 + vStyle.x * 5.0) - tHeap * side * 3.0;
            normal = normalize(normal - (viewMatrix * vec4(normalize(vRight), 0.0)).xyz * sign(vAcross.x) * slope);
          }`)
    }
    this.mesh = new THREE.Mesh(g, this.mat)
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    parent.add(this.mesh)
    this.head = 0
    this.prev = null
    this.written = 0
    this.dist = 0
    this.depth = 0 // how deep the last of it is, metres
  }

  clear() {
    this.pos.fill(0)
    this.head = 0
    this.prev = null
    this.written = 0
    for (const a of this.parts) { a.clearUpdateRanges(); a.needsUpdate = true }
  }

  // end the current line (e.g. while airborne) so jumps leave a gap
  lift() {
    this.prev = null
    this.depth = 0
  }

  // x,z: board centre. rx,rz: unit vector across the track. hw: half-width of what the board touches.
  // fx: the snow's track style ({ depth, berm, ragged, floor }). bite: 0..1 extra depth from edge pressure.
  // more: { side: -1..1 the way the snow is thrown (+ to the right), feet: true on foot, top: the ground's height,
  // soft: 1 on snow .. 0 on bare rock, which takes no mark }
  add(x, z, rx, rz, hw, cfg, fx = { depth: 0.5, berm: 0.5, ragged: 0.3, floor: [0.8, 0.85, 0.93] }, bite = 0, { side = 0, feet = false, top = heightAt, roof = false, soft = 1 } = {}) {
    const depth = cutDepth(fx, bite) * (feet ? 1.15 : 1) * soft, heap = soft * heapOf(fx) * (feet ? 0.4 : heapShare(bite)) * Math.min(1.25, 0.75 + hw), bl = heap * (1 - 0.8 * side), br = heap * (1 + 0.8 * side)
    if (!feet) hw = floorHalf(hw, depth)
    const w = hw + wallOf(depth) + brimOf(Math.max(bl, br)) + 0.03 // the strip carries the walls and the heaps too
    this.depth = depth
    const prev = this.prev, step = prev ? Math.hypot(x - prev.x, z - prev.z) : 0
    if (prev && step < 0.04) return
    const lx = x - rx * w, lz = z - rz * w, qx = x + rx * w, qz = z + rz * w
    const yl = top(lx, lz, cfg), y = top(x, z, cfg), yq = top(qx, qz, cfg)
    const cur = { p: [lx, yl + 0.1, lz, x, y + 0.1, z, qx, yq + 0.1, qz], x, y, z, rx, rz, w, end: 0, style: [depth, bl, br, fx.ragged], hw, up: 0 }
    if (!prev) {
      this.prev = cur
      return
    }
    // seen from above a wall is squeezed to nothing: there, and on a roof, the strip is drawn as it is
    const tilt = Math.hypot((yq - yl) / (2 * w), step > 0.02 ? (y - prev.y) / step : 0), ny = 1 / Math.hypot(1, tilt)
    cur.up = roof ? 1 : 1 - Math.min(1, Math.max(0, (ny - 0.3) / 0.2))
    const s = this.head * 6, o = s * 3
    this.pos.set(prev.p, o)
    this.pos.set(cur.p, o + 9)
    if (prev.end) for (let v = 0; v < 3; v++) this.across[prev.end + v * 3 + 2] = 1 // the line goes on: no longer its end
    const d0 = this.dist, d1 = d0 + step, on = prev.end ? 1 : 0
    this.across.set([-prev.w, d0, on, 0, d0, on, prev.w, d0, on, -w, d1, 0, 0, d1, 0, w, d1, 0], o)
    for (let v = 0; v < 6; v++) {
      const q = v < 3 ? prev : cur
      this.right.set([q.rx, 0, q.rz], o + v * 3)
      this.style.set(q.style, (s + v) * 4)
      this.flat.set([q.hw, feet ? 1 : 0, Math.max(q.up, cur.up)], o + v * 3)
      this.col.set(fx.floor, o + v * 3)
    }
    for (const a of this.parts) {
      if (prev.end) a.addUpdateRange(((prev.end - 9) / 3) * a.itemSize, 6 * a.itemSize)
      a.addUpdateRange(s * a.itemSize, 6 * a.itemSize)
      a.needsUpdate = true
    }
    if (step < STEP) return // the last strip is drawn out up to the board until it is long enough to stay
    this.dist = d1 % 4096
    cur.end = o + 9
    this.head = (this.head + 1) % this.n
    this.written = Math.min(this.n, this.written + 1)
    this.prev = cur
  }

  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mat.dispose()
  }
}

// The picture from above. Red: metres dug out. Green: metres heaped up. Blue: how much of the floor is dirt and not snow.
// Alpha: how packed the snow is there. Where lines cross, the deepest and the highest win.
const SIZE = 1536 // 2 cm to a dot: a wall is two or more of them wide, or its edge would show as steps
export const HALF_CUT = 15 // metres from its middle to its edge
export class SnowCut {
  constructor(renderer) {
    this.renderer = renderer
    this.at = { value: new THREE.Vector4(0, 0, HALF_CUT, 0) } // its middle, half its width, and 1 while it is in use
    this.map = { value: null }
    this.scene = new THREE.Scene()
    this.scene.matrixWorldAutoUpdate = false
    this.camera = new THREE.Camera()
    const mat = (vertex, fragment, uniforms) => new THREE.ShaderMaterial({
      uniforms: { uCutAt: this.at, ...uniforms }, vertexShader: vertex, fragmentShader: fragment, side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true,
      blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    })
    this.strip = mat(ATTRS + /* glsl */ `attribute vec3 color; uniform vec4 uCutAt; varying vec3 vCol;
      void main(){ ${PASS} vCol = color; gl_Position = vec4((position.xz - uCutAt.xy) / uCutAt.z, 0.0, aFlat.z > 0.99 ? -2.0 : 1.0); }`, VARY + COMMON + /* glsl */ `
      varying vec3 vCol;
      void main(){
        float x = vAcross.x, along = vAcross.y, end = smoothstep(0.0, 1.0, vAcross.z) * (1.0 - vFlat.z);
        float deep = vStyle.x, side = x < 0.0 ? vStyle.y : vStyle.z, w = vFlat.x, wall = ${wallGl('deep')}, brim = ${brimGl('side')};
        // where the snow breaks off in plates and clods the edge wanders; loose snow runs smooth
        float n1 = tNoise(vec2(along * 5.0, sign(x) * 7.0)) - 0.5, n2 = tNoise(vec2(along * 17.0, x * 13.0)) - 0.5;
        float a = abs(x) + (n1 * 0.16 + n2 * 0.09) * vStyle.w * (0.35 + 6.0 * deep) * 0.6;
        float dug, pack;
        if (vFlat.y > 0.5) { // boots: one hole after another, left and right
          float k = along / 0.42, i = floor(k), s = mod(i, 2.0) * 2.0 - 1.0;
          vec2 q = vec2(x - s * 0.13, (fract(k) - 0.5) * 0.42) / vec2(0.075 + deep * 0.18, 0.15 + deep * 0.12);
          float r = length(q);
          dug = deep * (1.0 - smoothstep(0.6, 1.0, r));
          pack = 1.0 - smoothstep(0.5, 0.8, r);
          side *= smoothstep(0.9, 1.15, r) * (1.0 - smoothstep(1.3, 2.0, r)) * 1.6;
          a = w + wall + brim * 0.35;
        } else {
          pack = 1.0 - smoothstep(w - 0.01, w + 0.02, a);
          float t = clamp((a - w) / wall, 0.0, 1.0);
          dug = deep * (1.0 - t * t * (3.0 - 2.0 * t));
          // on edge it cuts deeper on the side away from the snow it throws, and the base leaves its fine lines
          float lean = (vStyle.z - vStyle.y) / max(vStyle.y + vStyle.z, 0.001);
          dug *= 1.0 - 0.3 * lean * clamp(x / max(w, 0.02), -1.0, 1.0) * pack;
          dug += (sin(x * 95.0) * 0.0022 + n2 * 0.004 + (tNoise(vec2(along * 1.3, x * 40.0)) - 0.5) * 0.006) * pack * smoothstep(0.0, 0.03, deep);
        }
        float b = (a - w - wall * 0.8) / brim;
        float clods = 0.72 + 0.5 * tNoise(vec2(along * 6.0, x * 9.0)) + (tNoise(vec2(along * 21.0, x * 24.0)) - 0.5) * (0.5 + 0.9 * vStyle.w);
        float heap = side * smoothstep(0.0, 0.3, b) * (1.0 - smoothstep(0.3, 1.0, b)) * clods;
        float dirt = clamp((0.6 - vCol.b) * 1.6, 0.0, 1.0) * pack;
        gl_FragColor = vec4(max(dug, 0.0), max(heap, 0.0), dirt, pack) * end;
      }`, {})
    // the board itself, pressed into the snow where it is now
    this.own = { uBoard: { value: new THREE.Vector4() }, uPress: { value: new THREE.Vector4() }, uEnds: { value: new THREE.Vector4(1, 0, 1, 0) } } // x, z and which way it points; metres deep, heaped, ragged, on or off
    this.board = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat(/* glsl */ `uniform vec4 uCutAt; uniform vec4 uBoard; uniform vec4 uEnds; varying vec2 vQ;
      void main(){ vQ = position.xy * vec2(0.62, 1.2); vec2 at = uBoard.xy + (vec2(-uBoard.w, uBoard.z) * vQ.x + uBoard.zw * vQ.y) * uEnds.z; gl_Position = vec4((at - uCutAt.xy) / uCutAt.z, 0.0, 1.0); }`, COMMON + /* glsl */ `
      uniform vec4 uPress; uniform vec4 uBoard; uniform vec4 uEnds; varying vec2 vQ;
      void main(){
        // Your weight is not the same all along it. s: 1 at the leading tip, -1 at the other. Standing flat the nose digs in a
        // touch and the floor comes up from there to the middle; on the tail nothing in front of the middle touches the
        // snow; on the nose it is buried, and the tail lightens.
        float s = vQ.y / 0.785 * uEnds.x, press = uEnds.y * uEnds.x, tail = max(-press, 0.0), nose = max(press, 0.0), front = smoothstep(-0.05, 0.95, s);
        float load = 1.0 + 0.3 * front * (1.0 - tail) + 0.35 * nose * front + 0.3 * tail * smoothstep(0.1, -0.9, s);
        load *= mix(1.0, 1.0 - smoothstep(-0.3, 0.12, s), tail) * mix(1.0, smoothstep(-0.6, 0.1, s), nose * 0.5);
        // and the snow falls back in over the tip that is under it
        load *= 1.0 - 0.85 * uEnds.w * smoothstep(0.8 - 0.08 * nose, 0.94 - 0.08 * nose, s + (tNoise(vQ * 16.0 + uBoard.xy * 3.0) - 0.5) * 0.12);
        float on = min(load, 1.0);
        float d = length(max(abs(vQ) - vec2(0.0, 0.64), 0.0)) - 0.15, wall = ${wallGl('uPress.x')};
        d += wall * 0.5; // tight round the board
        d += (tNoise(vQ * 14.0 + uBoard.xy * 3.0) - 0.5) * (0.02 + 0.08 * uPress.z);
        float t = clamp(d / wall, 0.0, 1.0), brim = ${brimGl('uPress.y')}, b = (d - wall * 0.8) / brim;
        gl_FragColor = vec4(min(uPress.x * load, 0.34) * (1.0 - t * t * (3.0 - 2.0 * t)), on * uPress.y * smoothstep(0.0, 0.3, b) * (1.0 - smoothstep(0.3, 1.0, b)) * (0.7 + 0.6 * tNoise(vQ * 11.0 + uBoard.xy * 5.0)), 0.0, on * (1.0 - smoothstep(-0.02, 0.02, d)));
      }`, this.own))
    this.board.frustumCulled = false
    this.stamps = new Map()
    this.clear = new THREE.Color()
  }
  // lines: every Tracks there is. x, z: the middle of what you can see close to. board: { x, z, dx, dz, deep, heap, ragged,
  // lead: 1 with its own nose in front .. -1 with its tail, press: 1 on its own nose .. -1 on its tail, scale,
  // tuck: how far the leading tip is under the snow, 0..1 } or null
  draw(lines, x, z, board) {
    if (!this.target) {
      this.target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter })
      this.map.value = this.target.texture
    }
    const px = (2 * HALF_CUT) / SIZE, r = this.renderer
    this.at.value.set(Math.round(x / px) * px, Math.round(z / px) * px, HALF_CUT, 1) // whole dots at a time, or the edges would crawl
    for (const [t, m] of this.stamps) if (!lines.includes(t)) { this.scene.remove(m); this.stamps.delete(t) }
    for (const t of lines) {
      if (this.stamps.has(t)) continue
      const m = new THREE.Mesh(t.mesh.geometry, this.strip)
      m.frustumCulled = false
      this.stamps.set(t, m)
      this.scene.add(m)
    }
    if (board) {
      this.own.uBoard.value.set(board.x, board.z, board.dx, board.dz)
      this.own.uPress.value.set(board.deep, board.heap, board.ragged, 1)
      this.own.uEnds.value.set(board.lead, board.press, board.scale, board.tuck)
      if (!this.board.parent) this.scene.add(this.board)
    } else this.board.removeFromParent()
    const was = r.getRenderTarget(), alpha = r.getClearAlpha()
    r.getClearColor(this.clear)
    r.setClearColor(0x000000, 0)
    r.setRenderTarget(this.target)
    r.clear(true, false, false)
    r.render(this.scene, this.camera)
    r.setRenderTarget(was)
    r.setClearColor(this.clear, alpha)
  }
  off() { this.at.value.w = 0 }
}
