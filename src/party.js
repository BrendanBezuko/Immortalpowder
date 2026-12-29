// The parties outside a resort's buildings: what stands in each yard and who is there. Pure (no three.js), so it can be
// tested; partymodel.js draws them. Everything comes out in world metres, facing along (sin turn, cos turn).
const hash = (n, k) => { const s = Math.sin(n * 127.1 + k * 311.7) * 43758.5453; return s - Math.floor(s) }
const FRONT = 4.75 // how far the balcony stands out from the middle of the house as it was modelled, 7.3 m deep
export const YARD = { lodge: 9.5, chalet: 6, hut: 3.6 } // the room each kind of party takes, as a radius
const OFTEN = { lodge: 1, chalet: 0.6, hut: 0.45 }
// what people are doing, in the order partymodel.js has them
export const MOVES = ['handsUp', 'sway', 'cheers', 'warm', 'chat', 'guitar']
// the things you would crash into, and how big they are
const SOLID = { bonfire: [1.25, 'BONFIRE!'], pit: [0.7, 'FIRE PIT!'], tub: [1.3, 'HOT TUB!'], dj: [1.5, 'DJ BOOTH!'], table: [1, 'TABLE!'], snowman: [0.5, 'SNOWMAN!'], barrel: [0.4, 'BARREL!'], grill: [0.5, 'GRILL!'] }

// chalets: from planLifts. clear(x, z, r): is there room for a yard of radius r there. tilt(x, z): how steep it is.
// Returns [{ x, z, turn, kind, r, house, things: [{ kind, x, z, turn, s }], people: [{ x, z, turn, move, pace, hop, seed }], lights: [[a, b], ...] }]
export function planParties(chalets, clear, tilt = () => 0) {
  const out = []
  chalets.forEach((k, n) => {
    const kind = YARD[k.kind] ? k.kind : 'chalet', r = YARD[kind], h = (i) => hash(k.x * 0.37 + k.z * 0.11 + n, i)
    if (h(1) > OFTEN[kind]) return
    const deep = k.w ? (k.d / 7.3) * FRONT : (k.r / 5.8) * FRONT, wide = k.w ? k.w / 2 : (k.r / 5.8) * 4.7
    // in front if there is room, else by whichever other side lies flattest
    let best = null
    for (const [a, reach, cost] of [[0, deep, 0], [Math.PI / 2, wide, 0.12], [-Math.PI / 2, wide, 0.12], [Math.PI, deep, 0.2]]) {
      const turn = k.turn + a, far = reach + r + 0.5, x = k.x + Math.sin(turn) * far, z = k.z + Math.cos(turn) * far
      if (!clear(x, z, r, k) || out.some((p) => Math.hypot(p.x - x, p.z - z) < p.r + r)) continue
      const c = tilt(x, z) + cost
      if (!best || c < best.c) best = { c, x, z, turn }
    }
    if (best) out.push(furnish({ x: best.x, z: best.z, turn: best.turn, kind, r, house: k, things: [], people: [], lights: [] }, h))
  })
  return out
}

function furnish(p, h) {
  const sn = Math.sin(p.turn), cs = Math.cos(p.turn), r = p.r
  // u to the side, v away from the house, both in metres from the middle of the yard
  const at = (u, v) => ({ x: p.x + u * cs + v * sn, z: p.z - u * sn + v * cs })
  const put = (kind, u, v, turn = 0, s = 1) => p.things.push({ kind, ...at(u, v), turn: p.turn + turn, s })
  let who = 0
  const stand = (move, u, v, turn, hop = 0, pace = 1) => {
    const i = 40 + who++
    p.people.push({ ...at(u + (h(i) - 0.5) * 0.35, v + (h(i + 50) - 0.5) * 0.35), turn: p.turn + turn + (h(i + 100) - 0.5) * 0.5, move: MOVES.indexOf(move), pace, hop, seed: h(i + 150) })
  }
  // people round something at (u, v), looking in at it
  const round = (u, v, R, angles, moves) => angles.forEach((a, i) => stand(moves[i % moves.length], u + Math.sin(a) * R, v + Math.cos(a) * R, a + Math.PI))
  const side = h(2) < 0.5 ? -1 : 1
  if (p.kind === 'lodge') {
    put('bonfire', side * 3.4, 3)
    for (const a of [0.6, 2.2, 3.9, 5.3]) put('seat', side * 3.4 + Math.sin(a) * 2.9, 3 + Math.cos(a) * 2.9, a)
    round(side * 3.4, 3, 2.2, [0, 1.4, 3.1, 4.6], ['warm', 'cheers', 'warm', 'chat'])
    put('dj', -side * 2.4, -7, 0)
    for (const s of [-1, 1]) put('speaker', -side * 2.4 + s * 2.3, -7, -s * 0.25)
    stand('sway', -side * 2.4, -8, 0) // behind the decks
    const moves = ['handsUp', 'sway', 'guitar', 'handsUp', 'cheers', 'sway', 'handsUp']
    for (let i = 0; i < 7; i++) stand(moves[i], -side * 2.4 + ((i % 4) - 1.5) * 1.35 + (i > 3 ? 0.6 : 0), -3.9 + (i > 3 ? 1.5 : 0), Math.PI, i % 3 === 1 ? 0.05 : 0.2)
    put('tub', -side * 6.3, 3.4)
    for (const a of [0.7, 2.7, 4.8]) stand('cheers', -side * 6.3 + Math.sin(a) * 0.55, 3.4 + Math.cos(a) * 0.55, a + Math.PI)
    put('table', side * 6.6, -3.2, Math.PI / 2)
    stand('chat', side * 5.3, -3.2, side * Math.PI / 2)
    stand('cheers', side * 7.9, -3.2, -side * Math.PI / 2)
    put('barrel', side * 4.6, -7.2)
    put('rack', side * 7.6, -6.6, 0)
    put('grill', side * 7.4, 0.2, -side * Math.PI / 2)
    put('snowman', -side * 2, 7.4, 0)
    for (const [u, v] of [[-7.4, 7], [7.4, 7]]) put('torch', u, v)
    ring(p, put, at, [[-8.6, -8], [-8.6, 0], [-8, 8], [0, 8.8], [8, 8], [8.6, 0], [8.6, -8]], true)
  } else if (p.kind === 'chalet') {
    put('pit', 0, 0.6)
    for (const a of [0.5, 2.6, 4.7]) put('seat', Math.sin(a) * 2.1, 0.6 + Math.cos(a) * 2.1, a)
    round(0, 0.6, 1.5, h(3) < 0.5 ? [0, 1.6, 3.7] : [0.2, 1.7, 3.6, 5.6], h(4) < 0.5 ? ['warm', 'cheers', 'chat', 'sway'] : ['guitar', 'warm', 'handsUp', 'cheers'])
    if (h(5) < 0.55) {
      put('tub', side * 4.1, -2.6)
      for (const a of h(6) < 0.5 ? [1] : [0.7, 3.6]) stand('cheers', side * 4.1 + Math.sin(a) * 0.5, -2.6 + Math.cos(a) * 0.5, a + Math.PI)
    } else put('table', side * 4, -2.6, Math.PI / 2)
    put('rack', -side * 3.8, -4, 0)
    if (h(7) < 0.5) put('snowman', -side * 4.2, 2.6, 0)
    ring(p, put, at, [[-4.8, -3.6], [-4.4, 3.6], [0, 5.5], [4.4, 3.6], [4.8, -3.6]], h(8) < 0.7)
  } else {
    put('pit', 0, 0)
    put('seat', 0, 1.7, 0)
    round(0, 0, 1.4, [1.7, 4.4], ['warm', 'cheers'])
    put('rack', 2.2, -2, 0)
  }
  return p
}
// poles round the yard with coloured lights strung between them
function ring(p, put, at, spots, on) {
  if (!on) return
  for (const [u, v] of spots) put('pole', u, v)
  for (let i = 1; i < spots.length; i++) p.lights.push([at(...spots[i - 1]), at(...spots[i])])
}

export function partySolids(parties) {
  const out = []
  for (const p of parties) for (const t of p.things) if (SOLID[t.kind]) out.push({ x: t.x, z: t.z, r: SOLID[t.kind][0] * t.s, what: SOLID[t.kind][1] })
  return out
}
// The party you can hear from (x, z): { p, far } or null. far: metres to its middle.
export function nearestParty(parties, x, z, reach) {
  let best = null
  for (const p of parties || []) {
    const far = Math.hypot(p.x - x, p.z - z)
    if (far < reach && (!best || far < best.far)) best = { p, far }
  }
  return best
}
