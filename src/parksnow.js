// The shaped snow of a terrain park: every jump, ramp and wall, and the halfpipe, as a skin of its own laid along the park,
// with its lines where the shape needs them. The squares the mountain is drawn in are 1.25 metres and lie square to the
// compass, which turned a pipe's lip into the teeth of a saw. (They are let down under these: parkDig in park.js.)
import * as THREE from 'three'
import { treeLine } from './dem.js'
import { parkSurface, combAt, onGap, EDGE } from './park.js'

// low on a real mountain the snow is thin and takes some of the colour of what is under it; the same for the squares and the skin
const FOREST = new THREE.Color(0x4d5a45)
export function lowTint(color, x, y, z, cfg, far = false) {
  if (!cfg.dem) return
  const low = Math.min(1, Math.max(0, (treeLine(cfg) - 500 - y) / 600))
  color.lerp(FOREST, low * 0.55 * (0.6 + (far ? 0 : 0.4 * Math.sin(x * 0.11) * Math.cos(z * 0.13))))
}

const LEN = 80 // metres of park per mesh, so that what is behind you is not drawn

function lines(s) { // where the rows lie down a shape; a lip gets two at the same place, for a crisp edge
  const long = s.a1 - s.a0, step = s.step ?? (long < 16 ? 0.5 : 1.1), out = []
  const cuts = [s.cut ?? -1, ...(s.cuts || [])]
  for (let u = -EDGE; u < long + EDGE; u += u < (s.fine ?? 0) && u > -0.6 ? 0.4 : step) {
    const cut = cuts.find((q) => q > 0 && u >= q - 0.2 && out[out.length - 1]?.u < q - 0.001)
    if (cut) {
      out.push({ u: cut - 0.001 }, { u: cut - 0.001, split: true }, { u: cut + 0.05 }, { u: cut + 0.05, split: true })
      u = cut + 0.05
    } else out.push({ u })
  }
  out.push({ u: long + EDGE })
  return out
}
function columns(s) {
  if (s.cols) { const e = s.w; return [-e - EDGE, -e - 1, -e - 0.02, ...s.cols, e + 0.02, e + 1, e + EDGE] }
  const e = s.w + EDGE, n = Math.max(6, Math.round((2 * e) / (s.a1 - s.a0 < 16 ? 0.4 : 0.55)))
  return Array.from({ length: n + 1 }, (_, i) => -e + (2 * e * i) / n)
}

export function buildParkSnow(...what) {
  const steps = layParkSnow(...what)
  for (;;) { const { value, done } = steps.next(); if (done) return value }
}
// The same in small steps, for one that is laid while you ride: it takes longer than a frame.
export function* layParkSnow(park, cfg, mat, heightAt) {
  const bins = new Map(), mid = park.at(park.L / 2, 0), comb = 0.5 + 0.499 * combAt(mid.x, mid.z, cfg), white = new THREE.Color(cfg.snowColor), shade = new THREE.Color()
  const at = (a, v, q) => (a > 1 && a < park.L - 1 && Math.abs(v) < park.hw + 2.5 ? parkSurface(park, a, v) : heightAt(q.x, q.z))
  for (const s of park.shapes) {
    const rows = lines(s), cols = columns(s)
    for (let from = 0; from < rows.length - 1;) {
      const first = Math.floor((s.a0 + rows[from].u) / LEN)
      let to = from + 1
      while (to < rows.length - 1 && (Math.floor((s.a0 + rows[to].u) / LEN) === first || rows[to].split)) to++
      const b = bins.get(first) || { pos: [], idx: [], nor: [], n: 0 }
      bins.set(first, b)
      const base = b.n
      for (let i = from; i <= to; i++) {
        yield
        const { u, split } = rows[i], a = s.a0 + u
        // which way the snow faces is read off the shape itself, from this side of a lip only
        const lo = split ? 0 : rows[i + 1]?.split ? -0.12 : -0.12, hi = rows[i + 1]?.split ? 0 : 0.12
        for (const w of cols) {
          const v = s.v + w, q = park.at(a, v), y = at(a, v, q)
          b.pos.push(q.x, y + 0.008, q.z)
          const e = s.cols ? 0.03 : 0.12, sa = (at(a + hi, v, park.at(a + hi, v)) - at(a + lo, v, park.at(a + lo, v))) / (hi - lo)
          // the pipe's lip is an edge too: outside it is deck, inside it is wall
          const inn = s.cols && Math.abs(Math.abs(w) - s.w) < 0.001 ? (w > 0 ? [-e, 0] : [0, e]) : [-e, e]
          const sv = (at(a, v + inn[1], park.at(a, v + inn[1])) - at(a, v + inn[0], park.at(a, v + inn[0]))) / (inn[1] - inn[0])
          const gx = park.dx * sa - park.dz * sv, gz = park.dz * sa + park.dx * sv, l = 1 / Math.hypot(gx, 1, gz)
          b.nor.push(-gx * l, l, -gz * l)
        }
      }
      const m = cols.length
      for (let i = 0; i < to - from; i++) {
        if (rows[from + i + 1].split) continue // both at the same place
        for (let k = 0; k < m - 1; k++) {
          const p = base + i * m + k, r = p + m
          // (down the park, then to the right: wound to face up)
          b.idx.push(p, p + 1, r, p + 1, r + 1, r)
        }
      }
      b.n += (to - from + 1) * m
      from = to
    }
  }
  const group = new THREE.Group()
  group.userData.skin = true
  for (const b of bins.values()) {
    const g = new THREE.BufferGeometry(), col = new Float32Array(b.n * 3), surf = new Float32Array(b.n * 4)
    for (let i = 0; i < b.n; i++) {
      const x = b.pos[i * 3], z = b.pos[i * 3 + 2], k = 0.95 + 0.05 * Math.sin(x * 0.7) * Math.cos(z * 0.9) // as the squares round it are
      lowTint(shade.copy(white), x, b.pos[i * 3 + 1], z, cfg)
      col.set([shade.r * k, shade.g * k, shade.b * k], i * 3)
      surf.set(onGap(x, z, cfg) ? [0.86, 0, 0, 0] : [0.43, 0, 0, comb], i * 4) // powder, or groomed
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.pos), 3))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b.nor), 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4))
    g.setIndex(b.idx)
    g.computeBoundingSphere()
    const mesh = new THREE.Mesh(g, mat)
    mesh.receiveShadow = true
    mesh.castShadow = true
    mesh.userData.shared = true // its material is the mountain's
    group.add(mesh)
  }
  return group
}
