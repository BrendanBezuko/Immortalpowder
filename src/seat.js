// How the board sits in what it is riding on (pure, no three.js). Every kind of snow holds it up differently: powder lets it down
// till only the nose shows, corduroy takes a shallow groove, crust breaks under it in plates, ice carries it on one steel edge.
//  bury: how far under the surface it rides at speed, m     dig: how much further a full edge cuts in
//  hold: how much of a tilted board stands up out of the snow on that edge (1: all of it, it rests on the edge itself)
//  tilt: nose up when planing, rad     ragged: how broken the line of the snow is where it meets the board, m
//  berm: snow pushed up along the sides, m     lump: how uneven that is, 0..1     dust: how much snow lies on the deck, 0..1
//  cover: the most of the board the snow washes over, m: below that it lies in a trench with the deck still showing
//  rattle: how it shakes at speed, 0..1     dark: how plain its shadow is
export const SEATS = {
  powder:  { bury: 0.03, dig: 0.07, hold: 0.25, tilt: 0.09,  ragged: 0.05,  berm: 0.045, lump: 0.25, dust: 0.42, rattle: 0,    dark: 0.35, cover: 0.044 },
  crud:    { bury: 0.02, dig: 0.05,  hold: 0.45, tilt: 0.05,  ragged: 0.055, berm: 0.04,  lump: 0.8,  dust: 0.36, rattle: 0.55, dark: 0.45, cover: 0.034 },
  slush:   { bury: 0.02, dig: 0.05,  hold: 0.45, tilt: 0.035, ragged: 0.022, berm: 0.035, lump: 0.4,  dust: 0.3,  rattle: 0.1,  dark: 0.5, cover: 0.031 },
  crust:   { bury: 0.017, dig: 0.045, hold: 0.55, tilt: 0.02,  ragged: 0.03,  berm: 0.03,  lump: 1,    dust: 0.2,  rattle: 0.8,  dark: 0.55, cover: 0.027 },
  groomed: { bury: 0.009, dig: 0.024, hold: 0.8,  tilt: 0.008, ragged: 0.008, berm: 0.01,  lump: 0.1,  dust: 0.16, rattle: 0.08, dark: 0.75, cover: 0.018 },
  packed:  { bury: 0.007, dig: 0.018, hold: 0.88, tilt: 0.005, ragged: 0.008, berm: 0.008, lump: 0.2,  dust: 0.12, rattle: 0.2,  dark: 0.8, cover: 0.014 },
  thin:    { bury: 0.006, dig: 0.01,  hold: 0.9,  tilt: 0,     ragged: 0.02,  berm: 0.006, lump: 0.9,  dust: 0.06, rattle: 0.9,  dark: 0.85, cover: 0.012 },
  ice:     { bury: 0,     dig: 0.003, hold: 1,    tilt: 0,     ragged: 0.002, berm: 0,     lump: 0,    dust: 0.03, rattle: 0.45, dark: 1, cover: 0.004 },
  water:   { bury: 0.03,  dig: 0.06,  hold: 0.4,  tilt: 0.085, ragged: 0.03,  berm: 0,     lump: 0,    dust: 0,    rattle: 0.3,  dark: 0.25, cover: 0.03 },
}
export const HALF = 0.125 // metres from the middle of the board to its edge
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
// sink: how far the snow has let you down, m (p.sinkD). roll: how far the board is tipped on edge, rad. bare: 1 on snow, 0 on rock.
// over: metres the surface stands above the base of the board, in the middle of it. Below 0 the board is up on its edge.
export function seatOf({ kind = 'packed', speed = 0, sink = 0, roll = 0, bare = 1 }) {
  const s = SEATS[kind] || SEATS.packed, plane = clamp((speed - 3) / 11), r = Math.abs(roll), edge = clamp(r / 0.5)
  const wet = kind === 'water'
  const deep = (wet ? s.bury + 0.05 * (1 - clamp((speed - 6) / 12)) : s.bury + sink * 0.42) * bare
  const over = deep + s.dig * edge * bare - Math.sin(r) * HALF * (s.hold + (1 - s.hold) * (1 - bare))
  return {
    over, cover: Math.min(over, s.cover),
    deep: deep + s.dig * edge * bare * 0.6, // the groove it leaves
    tilt: s.tilt * plane * (1 - 0.5 * edge),
    ragged: s.ragged, berm: s.berm * (0.5 + 0.5 * plane) * bare, lump: s.lump, dust: s.dust * bare,
    rattle: s.rattle * clamp(speed / 18), dark: s.dark,
  }
}
