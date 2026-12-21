// Original dynamic weather: a small Markov chain over weather types with smooth blending.
// Pure (no three.js) so it is unit-testable. Every parameter is data, so new types are one table row.
export const TYPES = {
  clear:     { label: 'Clear',          cloud: 0.08, snow: 0,    wind: 2,  fogNear: 60, fogFar: 150, light: 1,    gray: 0 },
  partly:    { label: 'Partly cloudy',  cloud: 0.45, snow: 0,    wind: 4,  fogNear: 55, fogFar: 145, light: 0.85, gray: 0.1 },
  overcast:  { label: 'Overcast',       cloud: 0.9,  snow: 0,    wind: 5,  fogNear: 40, fogFar: 120, light: 0.45, gray: 0.55 },
  lightSnow: { label: 'Light snow',     cloud: 0.85, snow: 0.35, wind: 4,  fogNear: 35, fogFar: 105, light: 0.4,  gray: 0.5 },
  snowfall:  { label: 'Snowfall',       cloud: 1,    snow: 0.7,  wind: 7,  fogNear: 28, fogFar: 85,  light: 0.3,  gray: 0.6 },
  heavySnow: { label: 'Heavy snow',     cloud: 1,    snow: 1,    wind: 10, fogNear: 18, fogFar: 60,  light: 0.22, gray: 0.7 },
  blizzard:  { label: 'Blizzard',       cloud: 1,    snow: 1,    wind: 22, fogNear: 8,  fogFar: 38,  light: 0.15, gray: 0.85 },
  fog:       { label: 'Fog',            cloud: 0.6,  snow: 0,    wind: 1,  fogNear: 5,  fogFar: 55,  light: 0.35, gray: 0.5 },
}
export const MODES = ['dynamic', ...Object.keys(TYPES)]

// Where each type tends to go next (weights). Weather fronts build and clear gradually.
const NEXT = {
  clear:     { clear: 2, partly: 5, fog: 1, overcast: 1 },
  partly:    { clear: 3, partly: 2, overcast: 4, lightSnow: 1 },
  overcast:  { partly: 2, overcast: 1, lightSnow: 4, snowfall: 2, fog: 1 },
  lightSnow: { overcast: 2, snowfall: 4, partly: 1, lightSnow: 1 },
  snowfall:  { lightSnow: 3, heavySnow: 3, overcast: 1 },
  heavySnow: { snowfall: 3, blizzard: 2, lightSnow: 2 },
  blizzard:  { heavySnow: 4, snowfall: 2 },
  fog:       { clear: 2, partly: 2, overcast: 2, lightSnow: 1 },
}

const NUM = ['cloud', 'snow', 'wind', 'fogNear', 'fogFar', 'light', 'gray']
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (t) => t * t * (3 - 2 * t)

export function blend(a, b, t) {
  const k = smooth(Math.min(1, Math.max(0, t)))
  const out = { label: t < 0.5 ? a.label : b.label }
  for (const n of NUM) out[n] = lerp(a[n], b[n], k)
  return out
}

export function pickNext(cur, rnd = Math.random) {
  const row = NEXT[cur]
  const total = Object.values(row).reduce((s, w) => s + w, 0)
  let r = rnd() * total
  for (const [k, w] of Object.entries(row)) if ((r -= w) < 0) return k
  return cur
}

export class Weather {
  constructor({ mode = 'dynamic', pace = 1, rnd = Math.random, start = 'partly' } = {}) {
    this.rnd = rnd
    this.pace = pace
    this.cur = start
    this.next = start
    this.t = 1 // blend progress cur -> next
    this.hold = 60
    this.blendTime = 25
    this.mode = 'dynamic'
    this.setMode(mode, true)
  }

  setMode(mode, instant = false) {
    this.mode = mode
    if (mode !== 'dynamic' && TYPES[mode]) {
      if (instant) {
        this.cur = this.next = mode
        this.t = 1
      } else {
        this.cur = this.params.label ? this.nearest() : this.cur
        this.next = mode
        this.t = 0
      }
    }
    this.hold = 60 + this.rnd() * 90
  }

  // jump straight to a weather type (used for regional defaults like snowy Japan)
  forceType(type) {
    if (!TYPES[type]) return
    this.cur = this.next = type
    this.t = 1
    this.hold = 60 + this.rnd() * 90
  }

  nearest() {
    return this.t >= 0.5 ? this.next : this.cur
  }

  get params() {
    return blend(TYPES[this.cur], TYPES[this.next], this.t)
  }

  update(dt) {
    const d = dt * Math.max(0.05, this.pace)
    if (this.t < 1) {
      this.t = Math.min(1, this.t + d / this.blendTime)
      if (this.t >= 1) this.cur = this.next
      return this.params
    }
    if (this.mode === 'dynamic') {
      this.hold -= d
      if (this.hold <= 0) {
        this.next = pickNext(this.cur, this.rnd)
        this.t = this.next === this.cur ? 1 : 0
        this.hold = 60 + this.rnd() * 90
      }
    }
    return this.params
  }
}
