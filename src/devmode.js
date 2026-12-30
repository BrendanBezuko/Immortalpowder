import { FlightLog } from './flightlog.js'

// Developer mode on the page: the recorder, a badge, and the key (`) that marks "something was wrong just now" and keeps a
// picture of it. On with Settings > Developer mode, or ?dev on the address for one visit.
const asked = () => new URLSearchParams(location.search).has('dev')
export class DevMode {
  // where(): one line about the mountain and the settings, for the head of the report
  constructor({ canvas, where, say }) {
    Object.assign(this, { canvas, where, say, log: null, pics: new Map(), want: null })
    this.badge = Object.assign(document.createElement('div'), { id: 'dev-badge', hidden: true })
    this.badge.textContent = '● Dev recording · ` marks a bug'
    document.getElementById('hud').append(this.badge)
    const err = (text) => this.log && this.keep(this.log.note('error', text))
    addEventListener('error', (e) => err(`${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`))
    addEventListener('unhandledrejection', (e) => err('promise: ' + (e.reason?.message || e.reason)))
  }
  get on() { return !!this.log }
  set(on) {
    on = on || asked()
    this.badge.hidden = !on
    if (on === this.on) return
    this.log = on ? new FlightLog() : null
    this.pics.clear()
    if (!on) return void delete window.powderDev
    const dev = this
    window.powderDev = {
      report: (o) => `${dev.where()}\npictures of: ${[...dev.pics.keys()].map((n) => '#' + n).join(' ') || 'none'}\n${dev.log.report(o)}`,
      show: (n) => dev.show(n),
      hide: () => document.getElementById('dev-pic')?.remove(),
      mark: (text) => dev.mark(text),
    }
  }
  mark(text = 'marked by the player') {
    if (!this.log) return
    this.keep(this.log.note('mark', text))
    this.say('Marked. Carry on riding')
  }
  keep(note) {
    if (!note) return
    console.info(`[powder-dev] #${note.n} ${note.kind}: ${note.text}`)
    this.want = note.n // taken when the next frame has been drawn
  }
  tick(dt, q) { if (this.log) for (const e of this.log.tick(dt, q)) this.keep(e) }
  event(ev, p) { this.log?.event(ev, p) }
  moved() { this.log?.moved() }
  // right after the frame is drawn, while the canvas still holds it
  drawn() {
    if (this.want == null) return
    const c = document.createElement('canvas'), k = 960 / this.canvas.width
    c.width = 960
    c.height = Math.round(this.canvas.height * k)
    c.getContext('2d').drawImage(this.canvas, 0, 0, c.width, c.height)
    this.pics.set(this.want, c)
    if (this.pics.size > 12) this.pics.delete(this.pics.keys().next().value)
    this.want = null
  }
  show(n) {
    document.getElementById('dev-pic')?.remove()
    const c = this.pics.get(n)
    if (!c) return false
    const box = Object.assign(document.createElement('div'), { id: 'dev-pic' })
    box.append(c)
    document.body.append(box)
    return true
  }
}
