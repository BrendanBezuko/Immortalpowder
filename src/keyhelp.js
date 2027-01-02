import { grabName } from './tricks.js'

// The controls on the screen: which keys do something right now, lit while they are down. Text only depends on what
// you are doing (keysFor), so it can be tested; KeyHelp draws it, and labels the thumb stick on a phone.
export function modeOf(p) {
  if (p.ride) return p.ride
  if (p.swim) return 'swim'
  if (p.walking) return 'walk'
  if (p.grind) return 'rail'
  if (!p.grounded) return 'air'
  if (p.charge > 0) return 'crouch'
  if (p.railIn > 0) return 'toRail'
  if (p.wallV != null) return 'pipe'
  if (p.pressEnd) return 'press'
  return 'ride'
}
export function keysFor(mode) {
  return {
    ride: [['A D', 'Carve'], ['W', 'Faster, nose press'], ['S', 'Tail press · skims water'], ['W>D', 'Butter (S or A too)'], ['D>W', 'Brake (S or A too)'], ['Space', 'Hold: crouch'], ['C', 'Look back'], ['V', 'Camera: turns or stays still'], ['F', 'On foot (stopped)'], ['T', 'Look round, go'], ['U', 'Stuck: get out']],
    crouch: [['A D', 'Spin'], ['W', 'Front flip'], ['S', 'Back flip'], ['W>A', 'Rodeo'], ['W>D', 'Rodeo'], ['A>W', 'Cork'], ['D>W', 'Cork'], ['Space', 'Let go: jump']],
    air: [['A D', 'Start a 180. With your spin: faster, against: slower'], ['W S', 'Flip: faster, slower'], ['Space', 'Hold, then a direction: grab'], ['C', 'Look back'], ['V', 'Camera: turns or stays still']],
    press: [['A D', 'Butter round'], ['W', 'Nose press'], ['S', 'Tail press · skims water'], ['Space', 'Pop off it']],
    toRail: [['A D', 'Hold: boardslide'], ['W', 'Hold: nose press'], ['S', 'Hold: tail press'], ['W+A', 'Nose slide'], ['W+D', 'Nose slide'], ['S+A', 'Tail slide'], ['S+D', 'Tail slide'], ['Space', 'Hold: crouch']],
    pipe: [['A D', 'Carve'], ['W', 'Straight at the wall: out on the deck'], ['S', 'At an angle: pump, back in'], ['Space', 'Hold: crouch, let go: pop'], ['C', 'Look back'], ['U', 'Stuck: get out']],
    rail: [['A D', 'Balance'], ['W', 'Nose press'], ['S', 'Tail press · skims water'], ['Space', 'Hold, let go: hop']],
    swim: [['W', 'Swim'], ['A D', 'Turn'], ['S', 'Back up'], ['U', 'Get out']],
    sled: [['W', 'Gas'], ['S', 'Brake, back up'], ['A D', 'Steer'], ['Space', 'Lean back'], ['F', 'Get off'], ['V', 'Seat or behind'], ['2', 'Helicopter']],
    heli: [['W S', 'Forward, back'], ['A D', 'Turn'], ['Space', 'Up'], ['Shift', 'Down'], ['F', 'Out: you drop in on your board'], ['3', 'Fly me to the top'], ['V', 'Cockpit or behind']],
    walk: [['W S', 'Run'], ['A D', 'Turn'], ['F', 'Strap in'], ['T', 'Look round, go'], ['Mouse', 'Drag: look'], ['Click', 'Go there']],
  }[mode]
}
// what the thumb stick does, by direction: up, down, left, right, and the corners
export function stickFor(mode, set = 0) {
  if (mode === 'crouch') return { up: 'Front flip', down: 'Back flip', left: 'Spin', right: 'Spin', tl: 'Up first: rodeo', tr: 'Side first: cork' }
  if (mode === 'air') return { up: grabName(0, 1, set), down: grabName(0, -1, set), left: grabName(-1, 0, set), right: grabName(1, 0, set) }
  if (mode === 'ride') return { up: 'Faster, nose press', down: 'Tail press', left: 'Carve', right: 'Carve', tr: 'Up then side: butter' }
  if (mode === 'pipe') return { up: 'Straight: out on the deck', down: 'Angled: pump, back in', left: 'Carve', right: 'Carve' }
  if (mode === 'toRail') return { up: 'Nose press', down: 'Tail press', left: 'Boardslide', right: 'Boardslide', tr: 'Corners: nose / tail slide' }
  if (mode === 'rail') return { up: 'Nose press', down: 'Tail press', left: 'Balance', right: 'Balance' }
  if (mode === 'press') return { left: 'Butter', right: 'Butter' }
  if (mode === 'sled') return { up: 'Gas', down: 'Brake, back up', left: 'Steer', right: 'Steer' }
  if (mode === 'heli') return { up: 'Forward', down: 'Back', left: 'Turn', right: 'Turn' }
  if (mode === 'swim') return { up: 'Swim', down: 'Back up', left: 'Turn', right: 'Turn' }
  return { up: 'Run', down: 'Back' }
}
const CODE = { A: ['KeyA', 'ArrowLeft'], D: ['KeyD', 'ArrowRight'], W: ['KeyW', 'ArrowUp'], S: ['KeyS', 'ArrowDown'] }
const codes = (k) => CODE[k] || (k === 'Space' ? ['Space'] : k === 'Shift' ? ['ShiftLeft', 'ShiftRight'] : /\d/.test(k) ? ['Digit' + k] : ['Key' + k])

export class KeyHelp {
  constructor(root, stick, jump) {
    Object.assign(this, { root, stick, jump, mode: null, set: 0, caps: [] })
  }
  update(p, keys, touch) {
    const mode = modeOf(p)
    if (mode !== this.mode || p.grabSet !== this.set || touch !== this.touch) {
      Object.assign(this, { mode, set: p.grabSet, touch })
      if (touch) this.drawStick()
      else this.draw()
    }
    if (touch) return
    for (const [el, list] of this.caps) {
      const on = list.some((c) => keys.has(c))
      if (on !== el.on) el.classList.toggle('on', (el.on = on))
    }
  }
  draw() {
    this.caps = []
    this.root.replaceChildren(...keysFor(this.mode).map(([combo, text]) => {
      const row = document.createElement('div')
      for (const part of combo.split(/([ +>])/)) {
        if (part === ' ') continue
        if (part === '+' || part === '>') {
          row.append(part === '>' ? 'then' : '+')
          continue
        }
        const k = document.createElement('kbd')
        k.textContent = part
        this.caps.push([k, codes(part)])
        row.append(k)
      }
      const t = document.createElement('span')
      t.textContent = text
      row.append(t)
      return row
    }))
  }
  drawStick() {
    const words = stickFor(this.mode, this.set)
    for (const el of this.stick.querySelectorAll('[data-dir]')) el.textContent = words[el.dataset.dir] || ''
    this.jump.textContent = { air: 'Grab', rail: 'Hop', crouch: 'Let go' }[this.mode] || 'Jump'
  }
}
