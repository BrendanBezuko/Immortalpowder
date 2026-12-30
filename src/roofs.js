// The roofs of a resort's buildings, as something to ride (pure, no three.js). liftmodels.js draws the houses and the lift
// stations; here is where the top of their snow is. A roof only counts for someone who is up there or coming down on it:
// from below you walk under the eaves as ever. And as nobody can jump on to a roof from the flat, the wind has laid a drift
// against the uphill side of a house wherever there is room for one, to ride up on to it by.
import { heightAt } from './terrain.js'

// How the one chalet model is stretched to each house: across, up, along.
export const houseScale = (k) => {
  if (k.w) return [k.w / 9.3, Math.min(1.7, Math.max(0.55, Math.sqrt((k.w * k.d) / 68) * 0.85)), k.d / 7.3]
  const s = k.r / 5.8
  return [s, k.kind === 'lodge' ? s * 0.8 : s, s]
}
export const SUNK = 0.2 // metres the houses are let into the ground
// the model's own measures: the ridge, how steeply the snow falls from it, and how far out the eaves and the gables reach
const RIDGE = 8.352, PITCH = 0.7139, CREST = 0.6
export const EAVE = 4.71, GABLE = 4.35
// the top of the snow u metres out from the ridge: a blanket rounded over the crest. The model is built from this too.
export const roofLine = (u) => RIDGE - PITCH * Math.hypot(u, CREST)
const EAVE_Y = roofLine(EAVE), TOP = roofLine(0)
const REACH = 0.9 // metres: how far under the top of a roof you may be and still be on it
const CELL = 24, key = (x, z) => (Math.floor(x / CELL) + 32768) * 65536 + Math.floor(z / CELL) + 32768

// the flat ones, in the frame of a lift station: [x, z, half across, half along, height]
function flats(l) {
  const g = l.spec.gauge, hut = (x, z) => [x, z, 1.65, 1.65, 3.18]
  if (l.type === 'gondola' || l.type === 'tram') return [[0, -7, 6.95, 9.45, 8.375]]
  if (l.type === 'chair') return [[0, -1.5, (g + 3.3) / 2, 5.15, l.spec.end + 2.13], hut(g / 2 + 3.4, -1)]
  if (l.type === 'carpet' || l.type === 'rope') return [hut(2.6, -1.5)]
  return [hut(g / 2 + 2.6, -1)]
}
let kept = {}
function roofsOf(c) {
  const r = c.resort
  if (kept.chalets === r.chalets && kept.dem === c.dem && kept.relief === c.relief && kept.lifts === r.lifts) return kept
  const cells = new Map(), all = []
  kept = { chalets: r.chalets, lifts: r.lifts, dem: c.dem, relief: c.relief, cells, all }
  const add = (o) => {
    o.cos = Math.cos(o.turn)
    o.sin = Math.sin(o.turn)
    const R = Math.hypot(o.hu, o.hv)
    for (let i = Math.floor((o.x - R) / CELL); i <= Math.floor((o.x + R) / CELL); i++) for (let j = Math.floor((o.z - R) / CELL); j <= Math.floor((o.z + R) / CELL); j++) {
      const k = key(i * CELL, j * CELL)
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k).push(o)
    }
    all.push(o)
  }
  for (const k of r.chalets || []) {
    const [sx, sy, sz] = houseScale(k), base = heightAt(k.x, k.z, c) - SUNK
    add({ x: k.x, z: k.z, turn: k.turn, hu: EAVE * sx, hv: GABLE * sz, top: base + TOP * sy, eave: base + EAVE_Y * sy, sx, sy, base, house: k, chimney: { u: 2.5 * sx, v: -1.6 * sz, r: 0.58 * Math.sqrt(sx * sz), y: base + 8.85 * sy } })
  }
  for (const l of r.lifts || []) for (const [q, flip] of [[l.a, 0], [l.b, Math.PI]]) {
    const turn = Math.atan2(q.ux, q.uz) + flip, s = l.type === 'tram' ? 1.5 : 1, y = heightAt(q.x, q.z, c), cos = Math.cos(turn), sin = Math.sin(turn)
    for (const [u, v, hu, hv, h] of flats(l)) add({ x: q.x + (u * cos + v * sin) * s, z: q.z + (v * cos - u * sin) * s, turn, hu: hu * s, hv: hv * s, top: y + h * s, eave: y + h * s })
  }
  return kept
}
export const roofList = (c) => (c.resort ? roofsOf(c).all : [])

// The roof under someone at height y over (x, z): { y, gx, gz, roof }, or null when there is none, or it is over their head.
export function roofAt(x, z, y, c) {
  if (!c.resort || !c.dem) return null
  const near = roofsOf(c).cells.get(key(x, z))
  if (!near) return null
  let best = null
  for (const o of near) {
    if (y < o.eave - REACH) continue
    const dx = x - o.x, dz = z - o.z, u = dx * o.cos - dz * o.sin, v = dx * o.sin + dz * o.cos
    if (Math.abs(u) > o.hu || Math.abs(v) > o.hv) continue
    const at = o.house ? o.base + o.sy * roofLine(u / o.sx) : o.top
    if (y < at - REACH || (best && best.y > at)) continue
    const s = o.house ? ((-PITCH * u) / o.sx / Math.hypot(u / o.sx, CREST)) * (o.sy / o.sx) : 0
    best = { y: at, gx: s * o.cos, gz: -s * o.sin, roof: o, u, v }
  }
  return best
}
// The ground for someone whose feet are at y: the snow, or a roof. And how it slopes there.
export function floorAt(x, z, y, c) {
  const r = roofAt(x, z, y, c), h = heightAt(x, z, c)
  return r && r.y > h ? r.y : h
}
export function floorGrad(x, z, y, c, grad) {
  const r = roofAt(x, z, y, c)
  return r && r.y > heightAt(x, z, c) ? r : grad(x, z, c)
}
// Up on a roof its chimney is in the way.
export function chimneyHit(x, z, y, reach, c) {
  const r = roofAt(x, z, y, c), h = r?.roof.chimney
  if (!h || y > h.y || Math.hypot(r.u - h.u, r.v - h.v) > h.r + reach) return null
  const { cos, sin } = r.roof
  return { x: r.roof.x + h.u * cos + h.v * sin, z: r.roof.z + h.v * cos - h.u * sin, r: h.r, what: 'CHIMNEY!' }
}
// Are you up level with the roof of this house, so that its walls are no longer in the way?
export function overHouse(k, y, c) {
  const o = roofsOf(c).all.find((q) => q.house === k)
  return !!o && y > o.eave - REACH
}

// ---------- the drifts ----------
export const DRIFT = 34, CLIMB = 5.2 // metres: the longest, and the most it may climb, or you would run out of speed on it
// Which side of each house to lay one on, if any: not over its front door. H({ x, z }): the bare hill. clear(x, z, r, house): room there.
export function planDrifts(chalets, H, clear) {
  const out = []
  for (const k of chalets) {
    const [sx, sy, sz] = houseScale(k), cos = Math.cos(k.turn), sin = Math.sin(k.turn), here = H(k)
    let best = null
    for (const [nu, nv] of [[1, 0], [-1, 0], [0, -1]]) {
      const nx = nu * cos + nv * sin, nz = nv * cos - nu * sin, half = nu ? EAVE * sx : GABLE * sz, up = (nu ? EAVE_Y : TOP) * sy
      const at = (d) => ({ x: k.x + nx * (half + d), z: k.z + nz * (half + d) }), crown = nu ? Math.min(GABLE * sz * 0.75, 4.2) : 1.3
      const climb = (d) => up - (H(at(d)) - here), need = Math.min(...[14, 20, 26, DRIFT].map((d) => climb(d) / d))
      if (need > 0.34 || climb(DRIFT) > CLIMB + 1 || (best && best.need <= need)) continue
      let room = true
      for (let d = 3; d <= DRIFT && room; d += 5) { const q = at(d); room = clear(q.x, q.z, crown + 3, k) }
      if (room) best = { house: k, need, nx, nz, x: k.x + nx * half, z: k.z + nz * half, half, up, crown }
    }
    if (best) out.push(best)
  }
  return out
}
const shaped = new WeakMap()
let busy = false // while one is being worked out the ground is asked for without it
function shapeOf(d, c) {
  const was = shaped.get(d)
  if (was && was.dem === c.dem && was.relief === c.relief && was.bump === c.bumpiness) return was
  busy = true
  const y = heightAt(d.house.x, d.house.z, c) - SUNK + d.up + 0.03, out = { dem: c.dem, relief: c.relief, bump: c.bumpiness, y, len: 0, rise: 0 }
  // as short as it can be without being too steep to ride up
  for (let len = 8; len <= DRIFT; len += 2) {
    const up = y - heightAt(d.x + d.nx * len, d.z + d.nz * len, c), rise = -up / len
    if (up > CLIMB) continue
    if (rise >= -0.2 || (len >= DRIFT - 1 && rise >= -0.32)) { Object.assign(out, { len, rise }); break }
  }
  busy = false
  shaped.set(d, out)
  return out
}
// The ground with the drift on it, h being the ground without.
export function drifted(h, x, z, c) {
  const d = busy ? null : c.resort?.drift?.(x, z)
  if (!d) return h
  const dx = x - d.x, dz = z - d.z, along = dx * d.nx + dz * d.nz
  if (along < -Math.min(2, d.half * 0.55) || along > DRIFT + 8) return h
  const s = shapeOf(d, c)
  if (!s.len) return h
  const off = Math.max(0, Math.abs(dx * d.nz - dz * d.nx) - d.crown), side = off < 1 ? off * off * 0.45 : 0.9 * off - 0.45
  const top = s.y + s.rise * Math.max(0, along) - (along < 0 ? Math.min(0.35, -along) : 0) - Math.max(0, along - s.len) * 0.5 - side, over = top - h
  return over <= -0.5 ? h : over >= 0.5 ? top : h + 0.5 * (over + 0.5) ** 2 // no crease where it meets the hill
}
