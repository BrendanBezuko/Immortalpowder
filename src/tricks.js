// Grab names by direction held while grabbing (Space + A/D for side, W/S for nose/tail).
export const GRABS = {
  '0,0': 'Indy', '-1,0': 'Melon', '1,0': 'Mute', '0,1': 'Nose', '0,-1': 'Tail',
  '-1,1': 'Japan', '1,1': 'Method', '-1,-1': 'Stalefish', '1,-1': 'Roast Beef',
}
export const GRAB_POINTS = { Indy: 50, Melon: 60, Mute: 60, Nose: 60, Tail: 60, Japan: 75, Method: 90, Stalefish: 80, 'Roast Beef': 80 }
export function grabName(gx, gy) {
  return GRABS[`${Math.sign(gx || 0)},${Math.sign(gy || 0)}`]
}
