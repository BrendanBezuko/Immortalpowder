// Standard-mapping gamepad. Left stick steers (analog), RT tuck, LT/B brake, A jump/grab,
// LB/RB or right stick spin, hold R3/L3 to look back, Start pause, Y restart, Back = settings.
const dz = (v, d = 0.15) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d))
let prev = {}
let lastPad = null

export function readPad() {
  const pads = (navigator.getGamepads && navigator.getGamepads()) || []
  const p = [...pads].find((g) => g && g.connected)
  lastPad = p || null
  if (!p) return null
  const b = (i) => !!p.buttons[i]?.pressed
  const v = (i) => p.buttons[i]?.value || 0
  const rx = dz(p.axes[2] || 0)
  const cur = { jump: b(0), start: b(9), restart: b(3), back: b(8), walk: b(2) }
  const edge = (k) => cur[k] && !prev[k]
  const out = {
    steer: dz(p.axes[0] || 0) || (b(14) ? -1 : b(15) ? 1 : 0),
    tuck: v(7) > 0.3 || b(12),
    brake: v(6) > 0.3 || b(1) || b(13),
    jumpHeld: cur.jump,
    jumpPressed: edge('jump'),
    walkPressed: edge('walk'),
    spinL: b(4) || rx < -0.4,
    spinR: b(5) || rx > 0.4,
    look: b(11) || b(10),
    pause: edge('start'),
    restart: edge('restart'),
    settings: edge('back'),
  }
  prev = cur
  return out
}

export function rumble(strength = 0.5, ms = 150, scale = 1) {
  // no gamepad: buzz the phone instead (Android; iPhones do not offer this to web pages)
  if (!lastPad && scale > 0 && matchMedia('(pointer: coarse)').matches) navigator.vibrate?.(Math.round(ms * Math.min(1, strength * scale)))
  const a = lastPad && lastPad.vibrationActuator
  if (!a || scale <= 0) return
  a.playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strength * scale), weakMagnitude: Math.min(1, strength * scale * 0.7) }).catch(() => {})
}
