// Kept apart because both park.js and roads.js need it the moment they load.
// A road gap: powder down to the edge of a cliff some `cliff` metres sheer over a road, a small booter built on the edge, and powder
// again below the far side of the road. L, H, W: the booter. C: half the width of the cliff. mid: from the edge to the middle of the
// road, cut: how far the road is cut into the hill, most: how much the ground above may be raised to make the cliff that high.
export const ROAD_GAP = { lead: 50, L: 5, H: 1.1, W: 2.6, C: 16, cliff: 15.5, most: 10, T: 17, LW: 17, F: 110, O: 42, D: 7, mid: 9, cut: 2.6 }
// A road from its upper edge to its lower one, u metres downhill of its middle: how high it is there. It leans down the hill, so that
// whoever comes down on it rolls off it again, and the plough has left its ridge along the upper side.
export const ROAD_W = 4.6 // half the width of the tarmac
export const ROAD_HALF = 5.7 // and with what the plough left
export const LEAN = 0.13
export const roadTop = (u) => {
  const a = Math.min(1, Math.max(0, (Math.abs(u) - ROAD_W) / (ROAD_HALF - ROAD_W)))
  return -LEAN * Math.max(-ROAD_HALF, Math.min(ROAD_HALF, u)) + (u < 0 ? 0.45 : 0) * a * a * (3 - 2 * a)
}
