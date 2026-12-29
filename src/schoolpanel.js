import { LESSONS } from './school.js'

// The coach's card at the top of the screen: what to do now, and what is ticked off.
const make = (tag, text, cls) => Object.assign(document.createElement(tag), { textContent: text || '', className: cls || '' })
export class SchoolPanel {
  constructor(root, { onSkip, onBack, onLeave }) {
    this.root = root
    const click = (id, fn) => root.querySelector(id).addEventListener('click', (e) => {
      e.currentTarget.blur() // or Space would press it again
      fn()
    })
    click('#school-skip', onSkip)
    click('#school-prev', onBack)
    click('#school-leave', onLeave)
  }
  draw(s) {
    const l = s.lesson, $ = (id) => this.root.querySelector(id)
    $('#school-count').textContent = l ? `Coach Polly · ${s.i + 1} of ${LESSONS.length}` : 'Coach Polly'
    $('#school-title').textContent = l ? l.title : 'That is everything!'
    const keys = l ? l.keys : 'Keep riding, the jumps never run out. Or leave and pick a mountain: [G] opens the map, [R] restarts a run, [P] pauses, [H] hides the controls.'
    const said = make('span', '', 'keys')
    for (const part of keys.split(/(\[[^\]]+\])/)) said.append(part[0] === '[' ? make('kbd', part.slice(1, -1)) : part)
    $('#school-say').replaceChildren(said, make('span', l ? l.thumb : 'Keep riding, the jumps never run out. Or leave and pick a mountain.', 'thumbs'))
    $('#school-steps').replaceChildren(...(l ? l.steps.map((q, k) => make('li', q.text, s.done[k] ? 'on' : '')) : []))
    $('#school-skip').hidden = !l
    $('#school-prev').disabled = s.i === 0
    $('#school-bar').style.width = (s.i / LESSONS.length) * 100 + '%'
  }
}
