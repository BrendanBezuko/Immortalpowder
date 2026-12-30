// Developer mode: a flight recorder. While you ride it keeps the last few minutes of what you pressed, what the game did and
// how it ran, and notices by itself when something looks wrong. It is read from the page (window.powderDev), for instance by
// Claude in Chrome watching you play. It lives in this tab's memory only: nothing is saved and nothing is sent anywhere.
// Pure: no three.js, no page.
const EVERY = 0.1, KEEP = 180 // seconds between samples, and how far back they go
const KEYS = [['tuck', 'W'], ['brake', 'S'], ['left', 'A'], ['right', 'D'], ['jumpHeld', 'Space'], ['halt', 'brake'], ['walkPressed', 'F']]
const deg = (a) => Math.round((a * 180) / Math.PI)
const n1 = (v) => (Number.isFinite(v) ? Math.round(v * 10) / 10 : String(v))
export const doing = (p) => (p.swim ? 'swim' : p.walking ? 'foot' : p.crashT > 0 ? 'down' : p.grind ? 'rail' : p.stall ? 'stall' : !p.grounded ? 'air' : p.skim ? 'skim' : 'ride')

export class FlightLog {
  constructor() {
    this.t = 0
    this.samples = []
    this.notes = [] // { n, t, kind: 'event' | 'odd' | 'error' | 'mark', text, at }
    this.n = 0
    this.last = {}
    this.wait = 0
    this.was = null
    this.settle = 0.5 // seconds after being put somewhere in which the view and the frame rate are not judged
    this.idle = 0
    this.frames = { n: 0, ms: 0, worst: 0, slow: 0 }
  }
  // one thing that happened. The same oddity over and over is only written down every few seconds.
  note(kind, text, p = this.was, key = null) {
    if (key) {
      if (this.t - (this.last[key] ?? -99) < 3) return null
      this.last[key] = this.t
    }
    const e = { n: ++this.n, t: this.t, kind, text, at: p ? [n1(p.x), n1(p.y), n1(p.z)] : null }
    this.notes.push(e)
    if (this.notes.length > 600) this.notes.shift()
    return e
  }
  moved() { this.was = null; this.settle = 0.5 } // put somewhere else on purpose: not a jump
  event(ev, p) {
    const bits = Object.entries(ev).filter(([k, v]) => k !== 'type' && v != null && v !== false && v !== 0 && v !== '')
      .map(([k, v]) => `${k} ${['spin', 'flip', 'cork'].includes(k) ? deg(v) + '°' : typeof v === 'number' ? n1(v) : v}`)
    this.note('event', [ev.type, ...bits].join(', '), p)
    if (ev.type === 'land' && !ev.clean) this.note('event', 'crashed that landing', p)
  }
  // q: { p, input, ms: the real length of the frame, floor: the height of what is under you, eye: how far the eye is above it }
  // Returns what it found odd this time.
  tick(dt, { p, input = {}, ms = 0, floor = null, eye = null }) {
    this.t += dt
    const found = [], odd = (key, text) => { const e = this.note('odd', text, p, key); if (e) found.push(e) }
    const f = this.frames, calm = (this.settle -= dt) <= 0
    if (calm) {
      f.n++
      f.ms += ms
      f.worst = Math.max(f.worst, ms)
      if (ms > 50) f.slow++
    }
    if (calm && ms > 120) odd('slow', `the picture hung for ${Math.round(ms)} ms`)
    const speed = Math.hypot(p.vx, p.vz)
    if (![p.x, p.y, p.z, p.vx, p.vz, p.h].every(Number.isFinite)) odd('nan', 'position or speed is not a number')
    if (floor != null && !p.swim && !p.stall && !p.grind) {
      if (p.y < floor - 0.6) odd('under', `${n1(floor - p.y)} m under the snow (${doing(p)})`)
      if (p.grounded && !p.walking && p.y > floor + 0.8) odd('float', `${n1(p.y - floor)} m above the snow, but riding`)
    }
    if (calm && eye != null && eye < 0.15) odd('eye', `the view is ${n1(eye)} m above the snow`)
    if (this.was) {
      const step = Math.hypot(p.x - this.was.x, p.y - this.was.y, p.z - this.was.z), could = Math.hypot(speed, p.vy || 0, this.was.v) * dt
      if (step > could * 2 + 2.5) odd('jump', `jumped ${n1(step)} m in one frame (${this.was.doing} to ${doing(p)})`)
    }
    this.was = { x: p.x, y: p.y, z: p.z, v: Math.hypot(speed, p.vy || 0), doing: doing(p) }
    this.idle = input.tuck && speed < 0.3 && !p.crashT && p.grounded ? this.idle + dt : 0
    if (this.idle > 2.5) odd('stuck', `W held for ${n1(this.idle)} s and going nowhere (${doing(p)})`)
    if ((this.wait -= dt) <= 0) {
      this.wait = EVERY
      this.samples.push({ t: this.t, doing: doing(p), kmh: Math.round(speed * 3.6), x: n1(p.x), y: n1(p.y), z: n1(p.z), over: floor == null ? null : n1(p.y - floor), h: deg(p.h), spin: deg(p.spin || 0), flip: deg((p.flip || 0) + (p.cork || 0)), grab: p.grabName || '', snow: p.surf?.kind || '', keys: KEYS.filter(([k]) => input[k]).map(([, s]) => s).join('+') + (input.steer ? ` steer ${n1(input.steer)}` : ''), ms: Math.round(ms) })
      if (this.samples.length > KEEP / EVERY) this.samples.shift()
    }
    return found
  }
  // The report. since: only notes after that number. around: a mark or an oddity to see the seconds before, sample by sample.
  report({ since = 0, around = null, secs = 6 } = {}) {
    const f = this.frames, clock = (t) => t.toFixed(1).padStart(6), line = (s) => `${clock(s.t)} ${s.doing} ${s.kmh}km/h over ${s.over} head ${s.h}° spin ${s.spin} flip ${s.flip}${s.grab ? ' grab ' + s.grab : ''} ${s.snow} [${s.keys}] ${s.ms}ms @${s.x},${s.y},${s.z}`
    const out = [`t ${this.t.toFixed(1)} s, frames: ${f.n ? (f.ms / f.n).toFixed(1) : 0} ms on average, worst ${Math.round(f.worst)}, ${f.slow} over 50 ms`]
    for (const e of this.notes) if (e.n > since) out.push(`#${e.n} ${clock(e.t)} ${e.kind.toUpperCase()} ${e.text}${e.at ? ` @${e.at.join()}` : ''}`)
    const mid = around == null ? null : this.notes.find((e) => e.n === around)
    if (mid) out.push(`-- ${secs} s before #${around} and 1 after`, ...this.samples.filter((s) => s.t >= mid.t - secs && s.t <= mid.t + 1).map(line))
    else if (this.samples.length) out.push('-- now', line(this.samples[this.samples.length - 1]))
    return out.join('\n')
  }
}
