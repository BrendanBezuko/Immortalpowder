import { grabName } from './tricks.js'

// The controls on the screen: which keys do something right now, lit while they are down. Text only depends on what
// you are doing (keysFor), so it can be tested; KeyHelp draws it, and labels the thumb stick on a phone.
export function modeOf(p) {
  if (p.walking) return 'walk'
  if (p.grind) return 'rail'
  if (!p.grounded) return 'air'
  if (p.charge > 0) return 'crouch'
  if (p.pressEnd) return 'press'
  return 'ride'
}
export function keysFor(mode) {
  return {
    ride: [['A D', 'Carve'], ['W', 'Tuck, go faster'], ['S+A', 'Brake, heels'], ['S+D', 'Brake, toes'], ['Space', 'Hold: crouch'], ['Q+E', 'Nose press'], ['Z+X', 'Tail press'], ['C', 'Look back'], ['F', 'On foot (stopped)'], ['T', 'Look round, go']],
    crouch: [['A D', 'Spin'], ['W', 'Front flip'], ['S', 'Back flip'], ['W>A', 'Rodeo'], ['W>D', 'Rodeo'], ['A>W', 'Cork'], ['D>W', 'Cork'], ['Space', 'Let go: jump']],
    air: [['Space', 'Hold: grab'], ['A D', 'Melon, Mute'], ['W S', 'Nose, Tail'], ['W+A', 'Japan'], ['W+D', 'Method'], ['S+A', 'Stalefish'], ['S+D', 'Roast Beef'], ['C', 'Look back']],
    press: [['A D', 'Butter round'], ['Q+E', 'Nose press'], ['Z+X', 'Tail press'], ['Space', 'Pop off it']],
    rail: [['A D', 'Balance'], ['Q+E', 'Nose press'], ['Z+X', 'Tail press'], ['Space', 'Hold, let go: hop']],
    walk: [['W S', 'Run'], ['A D', 'Turn'], ['F', 'Strap in'], ['T', 'Look round, go'], ['Mouse', 'Drag: look'], ['Click', 'Go there']],
  }[mode]
}
// what the thumb stick does, by direction: up, down, left, right, and the corners
export function stickFor(mode, set = 0) {
  if (mode === 'crouch') return { up: 'Front flip', down: 'Back flip', left: 'Spin', right: 'Spin', tl: 'Up first: rodeo', tr: 'Side first: cork' }
  if (mode === 'air') return { up: grabName(0, 1, set), down: grabName(0, -1, set), left: grabName(-1, 0, set), right: grabName(1, 0, set) }
  if (mode === 'ride') return { up: 'Tuck', down: 'Brake' }
  if (mode === 'rail') return { left: 'Balance', right: 'Balance' }
  if (mode === 'press') return { left: 'Butter', right: 'Butter' }
  return { up: 'Run', down: 'Back' }
}
const CODE = { A: ['KeyA', 'ArrowLeft'], D: ['KeyD', 'ArrowRight'], W: ['KeyW', 'ArrowUp'], S: ['KeyS', 'ArrowDown'] }
const codes = (k) => CODE[k] || (k === 'Space' ? ['Space'] : ['Key' + k])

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
