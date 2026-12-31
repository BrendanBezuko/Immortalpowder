// Which way you look while the board turns (pure, no three.js). Two camera modes, cfg.camera:
// 'turn': flips and spins turn the view with you. 'still': they only turn the board, and the view never moves for them.
const NECK = 2.6 // radians the neck and shoulders twist on the ground before the head has to whip round
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

// The view's angle off the way you head, this frame. was: what this returned the frame before (null: start afresh).
// off: the board's angle to the way you head, on the snow or a rail. air: really in the air, spin: how far round you are.
export function turnHead(was, { still, air, spin, off, h, neck }, dt) {
  // coming down, or off a rail, lines your heading up with the way you go: the view eases over to it and does not jump
  if (was && was.air !== air) neck = wrap(neck) + wrap(was.h - h)
  if (air && !still) {
    if (was?.air) neck += spin - was.spin // round with every bit of the spin
    neck += (spin - neck) * Math.min(1, 6 * dt)
  } else {
    const chest = wrap(off + Math.PI / 2), to = still ? 0 : chest - Math.max(-NECK, Math.min(NECK, chest))
    neck += (to - neck) * Math.min(1, 11 * dt)
  }
  return { air, spin, h, neck }
}
