// Original dynamic weather: a small Markov chain over weather types with smooth blending.
// Pure (no three.js) so it is unit-testable. Every parameter is data, so new types are one table row.
//  gust: how much the wind comes and goes (0 steady .. 1 slams)   drift: snow blowing along the ground
//  bolts: lightning strikes a minute     dust: ice crystals glittering in still, cold sun     flake: size of the flakes
//  sea: 1 when the valley is full of cloud and you stand above it     aurora: northern lights, if it is night
//  dark: how black the sky goes   surge: how much a storm swells and slackens   pelt: hard pellets rather than flakes
//  sheet: far lightning a minute, lighting the clouds with no bolt to see
const row = (r) => ({ gust: 0.3, drift: 0, bolts: 0, dust: 0, flake: 1, sea: 0, aurora: 0, dark: 0, surge: 0, pelt: 0, sheet: 0, ...r })
export const TYPES = {
  clear:     row({ label: 'Clear',          cloud: 0.08, snow: 0,    wind: 2,  fogNear: 60, fogFar: 150, light: 1,    gray: 0,    aurora: 1 }),
  partly:    row({ label: 'Partly cloudy',  cloud: 0.45, snow: 0,    wind: 4,  fogNear: 55, fogFar: 145, light: 0.85, gray: 0.1,  aurora: 0.4 }),
  overcast:  row({ label: 'Overcast',       cloud: 0.9,  snow: 0,    wind: 5,  fogNear: 40, fogFar: 120, light: 0.45, gray: 0.55, dark: 0.08 }),
  lightSnow: row({ label: 'Light snow',     cloud: 0.85, snow: 0.35, wind: 4,  fogNear: 35, fogFar: 105, light: 0.4,  gray: 0.5 }),
  snowfall:  row({ label: 'Snowfall',       cloud: 1,    snow: 0.7,  wind: 7,  fogNear: 28, fogFar: 85,  light: 0.3,  gray: 0.6, dark: 0.1, surge: 0.2 }),
  bigFlakes: row({ label: 'Huge soft flakes', cloud: 0.95, snow: 0.8, wind: 1, fogNear: 30, fogFar: 90,  light: 0.42, gray: 0.5,  flake: 2.6, gust: 0 }),
  heavySnow: row({ label: 'Heavy snow',     cloud: 1,    snow: 1,    wind: 10, fogNear: 18, fogFar: 60,  light: 0.22, gray: 0.7,  gust: 0.5, drift: 0.25, flake: 1.2, dark: 0.3, surge: 0.6 }),
  squall:    row({ label: 'Snow squall',    cloud: 0.8,  snow: 0.95, wind: 15, fogNear: 12, fogFar: 62,  light: 0.35, gray: 0.55, gust: 1, drift: 0.6, dark: 0.4, surge: 0.9 }),
  thunder:   row({ label: 'Thundersnow',    cloud: 1,    snow: 1,    wind: 13, fogNear: 16, fogFar: 62,  light: 0.16, gray: 0.92, gust: 0.7, drift: 0.35, bolts: 6, flake: 1.3, dark: 0.7, surge: 0.8, sheet: 9 }),
  blizzard:  row({ label: 'Blizzard',       cloud: 1,    snow: 1,    wind: 22, fogNear: 8,  fogFar: 38,  light: 0.15, gray: 0.85, gust: 0.6, drift: 1, dark: 0.35, surge: 0.7 }),
  whiteout:  row({ label: 'Whiteout',       cloud: 1,    snow: 1,    wind: 31, fogNear: 2,  fogFar: 22,  light: 0.12, gray: 0.9,  gust: 0.8, drift: 1, dark: 0.5, surge: 1 }),
  graupel:   row({ label: 'Graupel',        cloud: 1,    snow: 0.9,  wind: 9,  fogNear: 22, fogFar: 80,  light: 0.25, gray: 0.7,  gust: 0.6, drift: 0.3, flake: 0.7, dark: 0.45, surge: 0.8, pelt: 1, sheet: 3 }),
  spindrift: row({ label: 'Ground blizzard', cloud: 0.2, snow: 0,    wind: 17, fogNear: 45, fogFar: 135, light: 0.9,  gray: 0.05, gust: 0.8, drift: 1, surge: 0.6 }),
  diamond:   row({ label: 'Diamond dust',   cloud: 0.04, snow: 0,    wind: 1,  fogNear: 50, fogFar: 145, light: 1,    gray: 0,    gust: 0, dust: 1, aurora: 1 }),
  cloudSea:  row({ label: 'Above the clouds', cloud: 0.12, snow: 0,  wind: 2,  fogNear: 60, fogFar: 150, light: 1,    gray: 0,    gust: 0.1, sea: 1, aurora: 1 }),
  fog:       row({ label: 'Fog',            cloud: 0.6,  snow: 0,    wind: 1,  fogNear: 5,  fogFar: 55,  light: 0.35, gray: 0.5,  gust: 0 }),
}
export const STORMS = ['heavySnow', 'squall', 'thunder', 'blizzard', 'whiteout', 'graupel']
export const MODES = ['dynamic', ...Object.keys(TYPES)]

// Where each type tends to go next (weights). Weather fronts build and clear gradually.
const NEXT = {
  clear:     { clear: 1, partly: 5, fog: 1, overcast: 1, spindrift: 2, diamond: 2, cloudSea: 2 },
  partly:    { clear: 3, partly: 1, overcast: 4, lightSnow: 1, squall: 3, spindrift: 1, graupel: 1 },
  overcast:  { partly: 2, overcast: 1, lightSnow: 4, snowfall: 2, bigFlakes: 2, fog: 1, squall: 1, thunder: 2, blizzard: 2, graupel: 1 },
  lightSnow: { overcast: 2, snowfall: 4, partly: 1, bigFlakes: 2 },
  snowfall:  { lightSnow: 2, heavySnow: 4, overcast: 1, bigFlakes: 1 },
  bigFlakes: { lightSnow: 2, snowfall: 3, overcast: 2, diamond: 1 },
  heavySnow: { snowfall: 3, blizzard: 3, lightSnow: 1, thunder: 3, whiteout: 1 },
  squall:    { partly: 4, clear: 2, heavySnow: 1, spindrift: 2 },
  thunder:   { heavySnow: 3, blizzard: 2, snowfall: 2, graupel: 2 },
  blizzard:  { heavySnow: 2, spindrift: 2, whiteout: 2, snowfall: 2 },
  whiteout:  { blizzard: 3, heavySnow: 1, spindrift: 2 },
  graupel:   { partly: 2, thunder: 2, snowfall: 2, overcast: 1 },
  spindrift: { clear: 3, partly: 3, squall: 1 },
  diamond:   { clear: 4, partly: 1, cloudSea: 1 },
  cloudSea:  { clear: 3, partly: 2, fog: 1 },
  fog:       { clear: 2, partly: 2, overcast: 2, cloudSea: 3 },
}

const NUM = ['cloud', 'snow', 'wind', 'fogNear', 'fogFar', 'light', 'gray', 'gust', 'drift', 'bolts', 'dust', 'flake', 'sea', 'aurora', 'dark', 'surge', 'pelt', 'sheet']
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (t) => t * t * (3 - 2 * t)

export function blend(a, b, t) {
  const k = smooth(Math.min(1, Math.max(0, t)))
  const out = { label: t < 0.5 ? a.label : b.label, front: Infinity, wall: 0, blast: 0 }
  for (const n of NUM) out[n] = lerp(a[n], b[n], k)
  return out
}

// A storm does not fade in. It comes: the wind drops, the sky goes dark, a wall of snow stands up the valley and closes on
// you with thunder in it (front: metres to it, wall: how solid it looks), and then it hits all at once (blast: 0..1).
export const HITS = 0.8 // how far through its coming the wall reaches you
export function arrive(a, b, t) {
  const eve = { ...TYPES.overcast, gray: 0.8, wind: 1.5, gust: 0.1, dark: Math.max(0.3, b.dark * 0.8), sheet: b.bolts || b.sheet ? 8 : 0, light: 0.4 }
  if (t < HITS) {
    const u = t / HITS, out = blend(a, eve, u * 1.5)
    out.front = 2600 * (1 - u) ** 1.25
    out.wall = smooth(Math.min(1, u * 5))
    out.label = u > 0.12 ? `${b.label} coming` : a.label
    return out
  }
  const k = Math.min(1, (t - HITS) / (1 - HITS)), out = blend(eve, b, k * 2.5)
  out.label = b.label
  out.front = 0
  out.wall = 1 - smooth(Math.min(1, k * 2.5))
  out.blast = Math.sin(Math.PI * k) ** 0.7
  return out
}

// How hard a storm is blowing within itself: it swells and slackens over half a minute or so. 1 at its height, less in a lull.
export function surgeAt(t, surge) {
  const a = Math.sin(t * 0.19) * 0.6 + Math.sin(t * 0.083 + 2) * 0.4 + Math.sin(t * 0.31 + 1) * 0.25
  return 1 - surge * 0.6 * smooth(Math.min(1, Math.max(0, 0.5 - a * 0.6)))
}
// The weather as it is this second: t seconds in, with the surges and the blow of a front's arrival in it.
export function stormNow(wx, t) {
  const blast = wx.blast || 0
  if (!(wx.surge > 0.01) && !blast) return wx
  const s = surgeAt(t, wx.surge), out = { ...wx }
  out.wind = wx.wind * (0.55 + 0.45 * s) * (1 + 0.9 * blast)
  out.snow = wx.snow * (0.45 + 0.55 * s)
  out.drift = Math.min(1, wx.drift * (0.6 + 0.4 * s) + blast * 0.6)
  const open = 1 + (1 - s) * 1.3 // in a lull you can see again
  out.fogNear = (wx.fogNear * open) / (1 + blast)
  out.fogFar = (wx.fogFar * open) / (1 + 1.2 * blast)
  return out
}

export function pickNext(cur, rnd = Math.random) {
  const row = NEXT[cur]
  const total = Object.values(row).reduce((s, w) => s + w, 0)
  let r = rnd() * total
  for (const [k, w] of Object.entries(row)) if ((r -= w) < 0) return k
  return cur
}

// How hard the wind blows at a moment, as a share of its strength: 1 on average, in lulls and gusts that never quite
// repeat. Ripples of it cross you in seconds; how rough it is, is the weather's `gust`.
export function gustAt(t, gust) {
  const a = Math.sin(t * 0.37) + Math.sin(t * 0.83 + 1.7) + 0.7 * Math.sin(t * 1.71 + 0.4) + 0.4 * Math.sin(t * 3.9)
  return Math.max(0.1, 1 + (a / 3.1) * 0.95 * gust)
}

// Lightning. One strike is a few flickers in a third of a second; the thunder comes after it at the speed of sound.
const FLICKER = [[0, 1], [0.09, 0.55], [0.2, 0.85]]
export const flashAt = (age) => FLICKER.reduce((m, [at, k]) => Math.max(m, age >= at ? k * Math.exp(-(age - at) * 11) : 0), 0)
export class Lightning {
  constructor(rnd = Math.random) {
    this.rnd = rnd
    this.bolts = [] // { age, far (metres), dir (which way), seed, rumbled }
    this.wait = 0
  }
  // rate: strikes a minute, sheet: far flashes a minute. Returns the ones whose thunder reaches you now.
  update(dt, bolts, sheet = 0) {
    const rate = bolts + sheet
    for (const b of this.bolts) b.age += dt
    if (rate > 0.3) {
      if (!(this.wait > 0)) this.wait = this.rnd() * 60 / rate // the first one of a storm
      this.wait -= dt
      if (this.wait <= 0) {
        const inside = this.rnd() * rate < sheet // lost in the cloud, a long way off
        this.bolts.push({ sheet: inside, age: 0, far: inside ? 3000 + 5000 * this.rnd() : 350 + 3200 * this.rnd() ** 1.5, dir: this.rnd() * Math.PI * 2, seed: this.rnd() * 100, rumbled: false })
        this.wait = (0.35 + 1.3 * this.rnd()) * 60 / rate
      }
    } else this.wait = 0
    const heard = this.bolts.filter((b) => !b.rumbled && b.age >= b.far / 340)
    for (const b of heard) b.rumbled = true
    this.bolts = this.bolts.filter((b) => !b.rumbled || b.age < 1)
    return heard
  }
  // how bright the sky is lit now, 0..1, and by which strike
  get flash() {
    let k = 0
    this.bolt = null
    for (const b of this.bolts) {
      const f = flashAt(b.age) * (b.sheet ? 0.55 - b.far / 22000 : 1.15 - b.far / 4200)
      if (f > k) { k = f; this.bolt = b }
    }
    return Math.min(1, k)
  }
}

// A valley full of cloud, seen from `up` metres above its top (negative: under it). High over it the day is clear; you
// ride down into thick mist, and come out underneath into a grey one.
export const SEA_DEEP = 90 // metres from its top to its underside
export function inSea(wx, up) {
  if (!(wx.sea > 0.01) || up > 45) return wx
  const into = (v) => smooth(Math.min(1, Math.max(0, v)))
  const mist = into((45 - up) / 45) * (1 - into((-SEA_DEEP * 0.6 - up) / (SEA_DEEP * 0.4))), under = into((-SEA_DEEP * 0.5 - up) / (SEA_DEEP * 0.5)), k = wx.sea
  const out = { ...wx, label: mist > 0.5 ? 'In the cloud' : under > 0.5 ? 'Under the clouds' : wx.label }
  for (const n of ['cloud', 'fogNear', 'fogFar', 'light', 'gray']) {
    out[n] = lerp(out[n], TYPES.overcast[n], under * k)
    out[n] = lerp(out[n], { cloud: 0.7, fogNear: 2, fogFar: 26, light: 0.45, gray: 0.35 }[n], mist * k)
  }
  return out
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

  get coming() {
    return this.t < 1 && STORMS.includes(this.next) && !STORMS.includes(this.cur)
  }

  get params() {
    return (this.coming ? arrive : blend)(TYPES[this.cur], TYPES[this.next], this.t)
  }

  update(dt) {
    const d = dt * Math.max(0.05, this.pace)
    if (this.t < 1) {
      this.t = Math.min(1, this.t + d / (this.coming ? 45 : this.blendTime))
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
