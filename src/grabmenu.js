import { grabList, holdOf } from './tricks.js'

// The grabs, there to learn at any time: a small list that stays on the screen while you ride (GrabList), and a full
// page with where each hand goes and what it pays (fillGrabMenu).
const make = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text || '', className: cls || '' })
const keyCaps = (g) => {
  const box = make('span', '', 'caps')
  const list = [g.gy > 0 ? 'W' : g.gy < 0 ? 'S' : '', g.gx < 0 ? 'A' : g.gx > 0 ? 'D' : ''].filter(Boolean)
  if (!list.length) box.append(make('i', 'no direction'))
  list.forEach((k, i) => box.append(i ? '+' : '', make('kbd', k)))
  return box
}
const ARROWS = ['↖', '↑', '↗', '←', '•', '→', '↙', '↓', '↘']
const arrow = (g) => ARROWS[(1 - g.gy) * 3 + g.gx + 1]

export class GrabList {
  constructor(root) {
    this.on = null
    this.cells = {}
    const head = make('div', '', 'head')
    head.append(make('span', 'In the air:'), make('b', 'Space'), make('b', 'Space again'))
    root.replaceChildren(head, ...grabList().map((g) => {
      const row = make('div')
      const names = g.sets.map((s) => (this.cells[s.name] = make('span', s.name)))
      row.append(keyCaps(g), ...names)
      return row
    }))
  }
  update(name) {
    if (name === this.on) return
    this.cells[this.on]?.classList.remove('on')
    this.cells[name]?.classList.add('on')
    this.on = name
  }
}

export function fillGrabMenu(root) {
  root.replaceChildren(...[0, 1].map((set) => {
    const box = make('section')
    const grid = make('div', '', 'compass')
    // laid out the way you push: up is the nose, down the tail
    for (const gy of [1, 0, -1]) for (const gx of [-1, 0, 1]) {
      const g = grabList().find((q) => q.gx === gx && q.gy === gy), s = g.sets[set]
      const cell = make('div'), push = make('div', '', 'push')
      const caps = keyCaps(g)
      caps.classList.add('keys')
      push.append(caps, make('span', arrow(g), 'thumbs'), make('em', `+${s.points}`))
      cell.append(push, make('b', s.name), make('small', holdOf(s)))
      grid.append(cell)
    }
    box.append(make('h3', set ? 'Let go, then hold again in the same air' : 'First hold in the air'), grid)
    return box
  }))
}
