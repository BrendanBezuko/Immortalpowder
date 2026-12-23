// Loading screen for a mountain: its ridge line draws itself as the elevation arrives, snow falling over it.
export class Loading {
  constructor(root, onCancel) {
    this.root = root
    this.line = root.querySelector('.ridge')
    this.title = root.querySelector('h2')
    this.note = root.querySelector('p')
    this.pct = root.querySelector('b')
    const snow = root.querySelector('.flakes')
    for (let i = 0; i < 40; i++) {
      const s = document.createElement('i')
      s.style.cssText = `left:${(i * 61.8) % 100}%;animation-delay:${-((i * 1.37) % 7)}s;animation-duration:${4.5 + ((i * 7) % 5)}s;opacity:${0.3 + ((i * 3) % 7) / 10};scale:${0.5 + ((i * 5) % 6) / 5}`
      snow.append(s)
    }
    root.querySelector('button').addEventListener('click', onCancel)
  }
  show(name) {
    this.title.textContent = name
    this.set(0, 'Fetching the shape of the mountain')
    this.root.hidden = false
  }
  set(f, note) {
    const v = Math.min(1, Math.max(0, f))
    this.line.style.strokeDashoffset = String(1 - v)
    this.pct.textContent = Math.round(v * 100) + '%'
    if (note) this.note.textContent = note
  }
  hide() {
    this.root.hidden = true
  }
}
// lets the browser paint before a long piece of work
export const painted = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)))
