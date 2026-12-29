// The wave a board makes planing over water (pure, no three.js): a wall of water thrown up along both sides, two crests that run
// out behind it in a V, the hole it leaves, the hump where that closes again (the rooster tail), and the foam it all turns to.
// lat: metres to the right of the way you went, back: metres behind the nose, v: m/s it was made at, age: s since,
// lean: -1..1, the edge it was on: the outside of a turn gets most of the water.
const bell = (x) => Math.exp(-x * x)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
export const LONG = 26 // metres of it that are drawn
export const armAt = (back) => 0.16 + Math.max(0, back - 0.3) * 0.3 // how far out the crests are
export function wakeAt(lat, back, v, age, lean = 0) {
  if (back <= 0) return { h: 0, foam: 0 }
  const k = Math.min(1.25, v / 13), old = Math.exp(-age / 2.4), w = Math.abs(lat), side = Math.max(0.25, 1 - 0.75 * lean * Math.sign(lat))
  const d = w - armAt(back)
  const wall = 0.3 * k * smooth(0.25, 0.9, back) * smooth(2.9, 1.3, back) * bell(d / 0.12) * side
  const crest = 0.16 * k * old * smooth(0.6, 2, back) * bell(d / (0.16 + 0.035 * back)) * side
  const after = d < 0 ? 0.05 * k * old * smooth(1.5, 4, back) * Math.cos(d * 6.5) * bell(d / 1.3) * side : 0 // smaller ones following inside
  const hole = -0.12 * k * smooth(0.3, 1, back) * Math.exp(-Math.max(0, back - 1.4) / 0.9) * bell(lat / 0.24) - 0.05 * k * old * smooth(1, 3, back) * bell((w - armAt(back) * 0.55) / (armAt(back) * 0.35))
  const tail = 0.24 * k * smooth(1.6, 2.5, back) * smooth(4.6, 2.6, back) * bell(lat / 0.26)
  const foam = Math.min(1, 1.1 * wall / 0.3 + 0.85 * Math.exp(-age / 1.1) * smooth(0.6, 1.6, back) * bell(d / 0.2) * side * k + 0.95 * Math.exp(-age / 1.5) * smooth(1.3, 2, back) * bell(lat / (0.2 + 0.07 * back)) * Math.min(1, k * 1.3))
  return { h: wall + crest + after + hole + tail, foam }
}
// The rings where something came down in it: r metres from there, size 0..1.5
export function ringAt(r, age, size) {
  const c = 2.1, front = c * age, a = 0.2 * size * Math.exp(-age / 1.1) / (1 + front * 0.35)
  const crown = 0.35 * size * bell((r - 0.45 - age * 1.6) / 0.16) * Math.exp(-age / 0.22)
  return { h: a * Math.cos((r - front) * 5.2) * bell((r - front) / 0.95) * smooth(0, 0.15, age) + crown, foam: Math.min(1, (bell((r - front * 0.5) / 0.7) * 0.9 + crown * 2) * Math.exp(-age / 0.8) * Math.min(1, size * 1.4)) }
}
