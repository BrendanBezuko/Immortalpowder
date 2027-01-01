// Kept apart because both park.js and roads.js need it the moment they load.
// A road gap: run up a bank on to the lip of a cliff CLIFF metres over a road, and land below the far side of it. mid: from the lip to
// the middle of the road, cut: how far the road is cut into the hill.
export const ROAD_GAP = { lead: 46, L: 9, H: 2.4, T: 17, W: 6.5, LW: 15, F: 105, O: 42, D: 6, mid: 9, cut: 1.4 }
// A road from its upper edge to its lower one, u metres downhill of its middle: how high it is there. It leans down the hill, so that
// whoever comes down on it rolls off it again, and the plough has left its ridge along the upper side.
export const ROAD_W = 4.6 // half the width of the tarmac
export const ROAD_HALF = 5.7 // and with what the plough left
export const LEAN = 0.13
export const roadTop = (u) => {
  const a = Math.min(1, Math.max(0, (Math.abs(u) - ROAD_W) / (ROAD_HALF - ROAD_W)))
  return -LEAN * Math.max(-ROAD_HALF, Math.min(ROAD_HALF, u)) + (u < 0 ? 0.45 : 0) * a * a * (3 - 2 * a)
}
