// Touch controls: a floating thumb stick on the left half of the screen, buttons on the right.
// readTouch() returns the same shape as readPad(), so the game treats a phone like an analog gamepad.
const RADIUS = 56 // px of thumb travel for full lock

// thumb offset -> steering. Up is W, down is S; both only past a clear push so carving never triggers them.
export function stickOutput(dx, dy, r = RADIUS) {
  const clamp = (v) => Math.max(-1, Math.min(1, v / r))
  const x = clamp(dx), y = clamp(dy)
  const dead = 0.12
  const steer = Math.abs(x) < dead ? 0 : Math.sign(x) * ((Math.abs(x) - dead) / (1 - dead)) ** 1.2 // gentle near centre
  return { steer, tuck: y < -0.5, brake: y > 0.5 }
}

// Merges two pads (gamepad and touch); either may be null.
export function mergePads(a, b) {
  if (!a || !b) return a || b
  const out = { ...b }
  for (const k of Object.keys(a)) out[k] = a[k] || b[k]
  return out
}

export class Touch {
  constructor(root) {
    this.root = root
    this.zone = root.querySelector('#stick-zone')
    this.base = root.querySelector('#stick')
    this.knob = root.querySelector('#stick i')
    this.held = {}
    this.tapped = {} // latched so a tap shorter than one frame still counts
    this.stick = null
    this.zone.addEventListener('pointerdown', (e) => {
      if (this.stick) return
      this.zone.setPointerCapture(e.pointerId)
      const b = this.zone.getBoundingClientRect()
      this.stick = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 }
      this.base.style.left = e.clientX - b.left + 'px'
      this.base.style.top = e.clientY - b.top + 'px'
      this.base.classList.add('on')
      this.drawKnob()
    })
    this.zone.addEventListener('pointermove', (e) => {
      const s = this.stick
      if (!s || e.pointerId !== s.id) return
      s.dx = e.clientX - s.x
      s.dy = e.clientY - s.y
      this.drawKnob()
    })
    const endStick = (e) => {
      if (this.stick && e.pointerId === this.stick.id) this.releaseStick()
    }
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) this.zone.addEventListener(t, endStick)
    root.querySelectorAll('[data-hold]').forEach((b) => {
      const k = b.dataset.hold
      b.addEventListener('pointerdown', (e) => {
        b.setPointerCapture(e.pointerId)
        this.held[k] = this.tapped[k] = true
        b.classList.add('on')
      })
      const up = () => {
        this.held[k] = false
        b.classList.remove('on')
      }
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, up)
    })
    root.addEventListener('contextmenu', (e) => e.preventDefault())
  }

  drawKnob() {
    const { dx, dy } = this.stick
    const k = Math.min(1, RADIUS / (Math.hypot(dx, dy) || 1))
    this.knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`
  }
  releaseStick() {
    this.stick = null
    this.base.classList.remove('on')
    this.base.style.left = this.base.style.top = ''
    this.knob.style.transform = ''
  }

  show(on) {
    if (this.root.hidden === !on) return
    this.root.hidden = !on
    if (on) return
    this.held = {}
    this.tapped = {}
    this.releaseStick()
    this.root.querySelectorAll('.on').forEach((b) => b.classList.remove('on'))
  }

  // null while hidden
  read() {
    if (this.root.hidden) return null
    const on = (k) => !!(this.held[k] || this.tapped[k])
    const out = {
      ...stickOutput(this.stick ? this.stick.dx : 0, this.stick ? this.stick.dy : 0),
      jumpHeld: on('jump'),
      jumpPressed: !!this.tapped.jump,
      walkPressed: !!this.tapped.walk,
      outPressed: !!this.tapped.out,
      scoutPressed: !!this.tapped.scout,
      halt: on('halt'),
      look: on('look'),
    }
    this.tapped = {}
    return out
  }
}
