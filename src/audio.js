// Sound: real recordings of storms, thunder, snow and fire (public domain and CC0, see docs/references.md) played in
// layers that follow the weather and the board, and WebAudio synthesis for the rest. Until a recording has loaded, or if
// it cannot be had, its synthetic stand-in plays. No microphone, no recording, nothing stored or sent.
const LOOPS = ['wind', 'gale', 'carve', 'fire', 'crowd'], SHOTS = ['thunder_near', 'thunder_mid', 'thunder_far1', 'thunder_far2', 'thunder_far3', 'thunder_far4', 'slide', 'creak', 'step1', 'step2', 'step3', 'step4', 'step5', 'step6']
const PAD = 0.25 // seconds of itself a loop carries at each end (scripts/make-sounds.py)
const ramp = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

// How loud each layer of a storm is, 0..1 or so. Pure, so it can be tested. blow: wind now, m/s. inside: 0 open .. 1 deep in a cave
export function stormMix({ blow = 0, snow = 0, pelt = 0, drift = 0, speed = 0, front = Infinity }) {
  const coming = front < 2600 ? (1 - front / 2600) ** 2 : 0 // you hear a front before it reaches you: a low roar growing up the valley
  return {
    wind: 0.1 + 0.6 * ramp(0, 10, blow) - 0.35 * ramp(14, 28, blow),
    gale: 1.7 * ramp(7, 27, blow),
    roar: 1.9 * ramp(13, 34, blow) + 0.8 * coming,
    howl: 0.55 * ramp(11, 30, blow),
    rush: 0.75 * ramp(4, 36, speed), // the air you ride through
    hiss: 0.075 * Math.min(1, snow * 0.6 + drift * 0.6) * ramp(3, 18, blow) * (1 - pelt * 0.4),
    pelt: pelt * snow,
  }
}
// Which recording a strike `far` metres off plays, how loud and how dull it is by the time it gets here.
export function thunderOf(far) {
  return { kind: far < 1000 ? 'near' : far < 2300 ? 'mid' : 'far', loud: 1.6 * Math.exp(-far / 4200) * (far > 2300 ? 0.75 : 1), cut: 260 + 15000 * Math.exp(-far / 750) }
}
export class Sound {
  constructor() {
    this.ctx = null
    this.muted = false
    this.volume = 0.5
  }

  start() {
    if (this.ctx) {
      this.ctx.resume()
      return
    }
    const C = window.AudioContext || window.webkitAudioContext
    if (!C) return
    const ctx = (this.ctx = new C())
    this.master = ctx.createGain()
    const limit = ctx.createDynamicsCompressor() // a strike on top of a gale must not crackle
    limit.threshold.value = -10
    limit.ratio.value = 8
    limit.attack.value = 0.004
    limit.release.value = 0.3
    this.master.connect(limit).connect(ctx.destination)
    this.out = limit
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = buf.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.noise = buf
    const loop = (type, freq, q) => {
      const src = ctx.createBufferSource()
      src.buffer = buf
      src.loop = true
      const f = ctx.createBiquadFilter()
      f.type = type
      f.frequency.value = freq
      f.Q.value = q
      const g = ctx.createGain()
      g.gain.value = 0
      src.connect(f).connect(g).connect(this.master)
      src.start()
      return { f, g }
    }
    this.wind = loop('bandpass', 400, 0.7)
    this.hiss = loop('highpass', 3000, 0.5)
    // the party: everything it plays goes through one filter, so from up the hill you only get the thump
    this.room = ctx.createGain()
    this.room.gain.value = 0
    this.wall = ctx.createBiquadFilter()
    this.wall.type = 'lowpass'
    this.wall.frequency.value = 200
    this.room.connect(this.wall).connect(this.master)
    this.murmur = loop('bandpass', 620, 1.1)
    this.build()
    this.applyVolume()
  }

  applyVolume() {
    if (this.master) this.master.gain.value = this.muted ? 0 : this.volume
  }
  setVolume(v) {
    this.volume = v
    this.applyVolume()
  }
  toggleMute() {
    this.muted = !this.muted
    this.applyVolume()
    return this.muted
  }

  update(speed, skid, grounded, wind = 0, hard = 0.3, scrape = 0) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.wind.g.gain.setTargetAtTime(this.layers ? 0 : Math.min(0.6, speed / 60 + wind / 70), t, 0.1) // only until the recordings are here
    this.wind.f.frequency.setTargetAtTime(300 + speed * 45, t, 0.1)
    this.hiss.f.frequency.setTargetAtTime(2200 + hard * 4200, t, 0.1)
    const L = this.layers
    // on hard snow an edge rasps; in soft snow it is the crunch and hush of the tread
    this.hiss.g.gain.setTargetAtTime(grounded ? Math.min(0.35, skid * 0.25 + speed / 200 + scrape * 0.3 + hard * 0.06) * (L ? 0.25 + 0.6 * hard : 1) : 0, t, 0.08)
    if (!L) return
    L.carve.g.gain.setTargetAtTime(grounded && speed > 0.6 ? Math.min(1.1, 0.12 + speed / 48 + skid * 0.6 + scrape * 0.3) * ramp(0.4, 3, speed) : 0, t, 0.07)
    L.carve.f.frequency.setTargetAtTime(700 + hard * 5200 + skid * 2600 + speed * 40, t, 0.1)
    L.carve.src.playbackRate.setTargetAtTime(0.7 + Math.min(0.75, speed / 40) + hard * 0.12, t, 0.15)
  }

  // ---------- recordings ----------
  build() {
    const ctx = this.ctx
    this.samples = {}
    // everything outdoors goes through `air`, which a cave closes down
    this.air = ctx.createBiquadFilter()
    this.air.type = 'lowpass'
    this.air.frequency.value = 20000
    this.stormOut = ctx.createGain()
    this.air.connect(this.stormOut).connect(this.master)
    // the mountains answer: a few hard echoes off the walls of the valley, then a long tail
    const len = 4.5, imp = ctx.createBuffer(2, ctx.sampleRate * len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) {
      const d = imp.getChannelData(c)
      let low = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / ctx.sampleRate, k = Math.min(0.9, 0.12 + t * 0.3) // it gets duller as it goes
        low += (Math.random() * 2 - 1 - low) * (1 - k)
        d[i] = low * Math.exp(-t * 1.35) * 0.5
      }
      for (const [at, k] of [[0.31, 0.7], [0.74, 0.5], [1.32, 0.38], [2.1, 0.22]]) {
        const from = Math.floor((at + c * 0.045) * ctx.sampleRate)
        for (let i = 0; i < 900; i++) d[from + i] += (Math.random() * 2 - 1) * k * Math.exp(-i / 260)
      }
    }
    this.echo = ctx.createConvolver()
    this.echo.buffer = imp
    const wet = ctx.createGain()
    wet.gain.value = 0.5
    this.echo.connect(wet).connect(this.stormOut)
    const get = async (name) => {
      const r = await fetch(`${import.meta.env.BASE_URL}sounds/${name}.mp3`)
      if (!r.ok) throw new Error(name + ' ' + r.status)
      this.samples[name] = await ctx.decodeAudioData(await r.arrayBuffer())
    }
    Promise.all(LOOPS.map(get)).then(() => this.lay()).catch((e) => console.warn('sounds', e.message)) // the stand-ins go on playing
    for (const n of SHOTS) get(n).catch((e) => console.warn('sounds', e.message))
  }
  // the loops, all turning silently until something asks for them
  lay() {
    const ctx = this.ctx, S = this.samples
    const layer = (name, { type = 'lowpass', freq = 20000, q = 0.5, rate = 1, at = 0, out = this.air, pan = false } = {}) => {
      const src = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = pan && ctx.createStereoPanner ? ctx.createStereoPanner() : null
      src.buffer = S[name]
      src.loop = true
      src.loopStart = PAD
      src.loopEnd = S[name].duration - PAD
      src.playbackRate.value = rate
      f.type = type
      f.frequency.value = freq
      f.Q.value = q
      g.gain.value = 0
      src.connect(f).connect(g)
      if (p) g.connect(p).connect(out)
      else g.connect(out)
      src.start(0, PAD + at)
      return { src, f, g, p }
    }
    this.layers = {
      wind: layer('wind', { pan: true }),
      gale: layer('gale', { pan: true }),
      roar: layer('gale', { freq: 210, rate: 0.55, at: 17, q: 0.9 }), // the same storm at half speed: the weight of it
      rush: layer('wind', { type: 'highpass', freq: 420, at: 11 }),
      howls: [[430, 0, -0.5], [655, 9, 0.5], [980, 21, 0.1]].map(([hz, at, side]) => { // wind singing over edges and wires
        const l = layer('gale', { type: 'bandpass', freq: hz, q: 24, at, pan: true })
        if (l.p) l.p.pan.value = side
        return { ...l, hz }
      }),
      carve: layer('carve', { out: this.master }),
      fire: layer('fire', { out: this.master }),
      crowd: layer('crowd', { out: this.room }),
    }
  }
  // play a recording once. pan -1..1, cut: how dull, wet: how much the mountains send back
  shot(name, { vol = 1, rate = 1, pan = 0, cut = 0, wet = 0, out = this.air, at = 0 } = {}) {
    const b = this.samples?.[name]
    if (!b) return false
    const ctx = this.ctx, s = ctx.createBufferSource(), g = ctx.createGain()
    let end = s
    s.buffer = b
    s.playbackRate.value = rate
    g.gain.value = vol
    if (cut) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; end = end.connect(f) }
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); end = end.connect(p) }
    end.connect(g).connect(out)
    if (wet) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w).connect(this.echo) }
    s.start(ctx.currentTime + at)
    return true
  }

  // The storm this moment; see stormMix. side: -1..1, which ear the wind is in. trees 0..1 around you. loud: the setting
  storm(o) {
    const L = this.layers
    if (!this.ctx || !L) return
    const t = this.ctx.currentTime, m = stormMix(o), { blow, side, inside, trees } = o, set = (p, v, k = 0.25) => p.setTargetAtTime(v, t, k)
    set(this.stormOut.gain, o.loud)
    set(this.air.frequency, 20000 * (1 - inside) ** 3 + 420, 0.3) // from in a cave it is a boom outside
    set(L.wind.g.gain, m.wind); set(L.gale.g.gain, m.gale); set(L.roar.g.gain, m.roar, 0.5); set(L.rush.g.gain, m.rush, 0.12)
    set(L.wind.src.playbackRate, 0.85 + blow * 0.018); set(L.gale.src.playbackRate, 0.84 + blow * 0.0095)
    set(L.gale.f.frequency, 900 + blow * 420)
    set(L.rush.src.playbackRate, 1 + o.speed / 55)
    for (const l of [L.wind, L.gale]) if (l.p) set(l.p.pan, side * 0.6, 0.15) // turn your head and it moves
    L.howls.forEach((h, i) => { // each edge comes in at its own strength of wind and bends in pitch with it
      set(h.f.frequency, h.hz * (0.72 + blow * 0.014) * (1 + 0.05 * Math.sin(t * (0.7 + i * 0.4) + i)), 0.35)
      set(h.g.gain, m.howl * 4 * ramp(0.2, 1, 0.55 + 0.45 * Math.sin(t * (0.23 + i * 0.11) + i * 2)) * (i === 1 ? 0.4 + trees * 0.6 : 0.8), 0.5)
    })
    this.fine ||= this.grit()
    set(this.fine.gain, m.hiss)
    if (m.pelt > 0.02) for (let n = m.pelt * 90 * o.dt + Math.random(); n >= 1; n--) this.tick(Math.random() * 0.05, m.pelt)
    if (trees > 0.3 && blow > 9 && Math.random() < o.dt * 0.14 * trees * Math.min(2, blow / 12)) this.shot('creak', { vol: 0.35 + Math.random() * 0.4, rate: 0.6 + Math.random() * 0.5, pan: Math.random() * 1.6 - 0.8, wet: 0.2, cut: 3500 })
  }
  // dry snow streaming past your hood
  grit() {
    const ctx = this.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.noise
    s.loop = true
    f.type = 'bandpass'
    f.frequency.value = 5600
    f.Q.value = 0.6
    g.gain.value = 0
    s.connect(f).connect(g).connect(this.air)
    s.start()
    return g
  }
  // one pellet off your helmet or your jacket
  tick(at, k) {
    const ctx = this.ctx, t = ctx.currentTime + at, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), hat = Math.random() < 0.35
    s.buffer = this.noise
    f.type = 'bandpass'
    f.frequency.value = hat ? 1700 + Math.random() * 900 : 3200 + Math.random() * 4200
    f.Q.value = hat ? 5 : 1.6
    g.gain.setValueAtTime((0.05 + Math.random() ** 3 * 0.5) * (0.4 + 0.6 * k), t)
    g.gain.exponentialRampToValueAtTime(0.0005, t + (hat ? 0.03 : 0.014))
    s.connect(f).connect(g).connect(this.air)
    s.start(t, Math.random() * 1.9)
    s.stop(t + 0.04)
  }

  // Thunder: from far off metres away, on the side it struck. Near, a crack you feel; far, a roll that takes its time.
  thunder(far, side = 0) {
    if (!this.ctx) return
    const { kind, loud, cut } = thunderOf(far), rate = 0.84 + Math.random() * 0.28
    let name = 'thunder_' + kind
    if (kind === 'far') { // never the same one twice running
      const n = (this.rolled = ((this.rolled ?? 0) + 1 + Math.floor(Math.random() * 3)) % 4)
      name += n + 1
    }
    if (!this.shot(name, { vol: loud, rate, pan: side * 0.65, cut, wet: 0.45 })) return
    if (kind !== 'near') return
    const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain() // the blow in the chest
    o.frequency.setValueAtTime(72, t)
    o.frequency.exponentialRampToValueAtTime(24, t + 1.6)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.75 * (1 - far / 1200), t + 0.03)
    g.gain.exponentialRampToValueAtTime(0.0005, t + 1.9)
    o.connect(g).connect(this.air)
    o.start(t)
    o.stop(t + 2)
    if (Math.random() < 0.3) this.shot('slide', { at: 3 + Math.random() * 3, vol: 0.8, rate: 0.55, cut: 900, pan: -side * 0.7, wet: 0.6 }) // and somewhere it shakes a slope loose
  }
  step() {
    if (this.ctx) this.shot('step' + (1 + Math.floor(Math.random() * 6)), { vol: 0.35 + Math.random() * 0.15, rate: 0.85 + Math.random() * 0.3, out: this.master })
  }
  // coming down into snow: k 0..1
  land(k) {
    if (!this.ctx) return
    for (let i = 0; i < 2 + k * 2; i++) this.shot('step' + (1 + Math.floor(Math.random() * 6)), { vol: 0.3 + 0.5 * k, rate: 0.5 + Math.random() * 0.35, at: i * 0.035, cut: 5200, out: this.master })
  }

  // near: 0..1 how close the party is. beat: how many beats have gone by. fire: 0..1 how close a fire is
  party(near, beat, bpm, fire = 0) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime
    this.room.gain.setTargetAtTime(near * near * 0.55, t, 0.2)
    this.wall.frequency.setTargetAtTime(140 + 9000 * near ** 3, t, 0.2)
    const L = this.layers
    if (L) {
      L.crowd.g.gain.setTargetAtTime(near ** 2 * 0.8, t, 0.3)
      L.fire.g.gain.setTargetAtTime(fire * 0.9, t, 0.3)
    }
    this.murmur.g.gain.setTargetAtTime((L ? 0 : 1) * near ** 3 * 0.09 * (0.8 + 0.4 * Math.sin(t * 2.1) * Math.sin(t * 0.9)), t, 0.3)
    if (!L && fire > 0.03 && Math.random() < 0.25 * fire) this.crackle(fire)
    if (near < 0.02) return void (this.step = null)
    // sixteenths, laid down a little ahead of time
    const now = beat * 4, ahead = now + 0.16 * (bpm / 60) * 4
    if (this.step == null || this.step < now - 4) this.step = Math.ceil(now)
    for (; this.step < ahead; this.step++) this.bar(this.step, t + Math.max(0, ((this.step - now) / 4) * (60 / bpm)))
  }
  note(type, freq, at, len, vol, cut = 0) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain()
    o.type = type
    o.frequency.value = freq
    g.gain.setValueAtTime(vol, at)
    g.gain.exponentialRampToValueAtTime(0.001, at + len)
    if (cut) {
      const f = ctx.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.setValueAtTime(cut, at)
      f.frequency.exponentialRampToValueAtTime(cut * 0.25, at + len)
      o.connect(f).connect(g)
    } else o.connect(g)
    g.connect(this.room)
    o.start(at)
    o.stop(at + len + 0.02)
    return o
  }
  hit(at, len, vol, freq) {
    const ctx = this.ctx, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.noise
    f.type = 'highpass'
    f.frequency.value = freq
    g.gain.setValueAtTime(vol, at)
    g.gain.exponentialRampToValueAtTime(0.001, at + len)
    s.connect(f).connect(g).connect(this.room)
    s.start(at, Math.random())
    s.stop(at + len + 0.02)
  }
  // our own tune: four chords going round, a bass that answers the kick, stabs off the beat
  bar(n, at) {
    const s = ((n % 16) + 16) % 16, bar = Math.floor(n / 16), root = [57, 53, 60, 55][((bar % 4) + 4) % 4], hz = (m) => 440 * 2 ** ((m - 69) / 12), minor = root === 57
    if (s % 4 === 0) this.note('sine', 120, at, 0.28, 0.95).frequency.exponentialRampToValueAtTime(42, at + 0.12)
    if (s % 8 === 4) this.hit(at, 0.16, 0.4, 1500)
    if (s % 4 === 2) this.hit(at, 0.05, 0.25, 7000)
    if (s % 4 !== 0) this.note('sawtooth', hz(root - 24 + (s === 14 ? 12 : 0)), at, 0.13, 0.32, 700)
    if ([3, 6, 11, 14].includes(s)) for (const i of [0, minor ? 3 : 4, 7]) this.note('square', hz(root + i), at, 0.16, 0.07, 2600)
    if (((bar % 8) + 8) % 8 > 3 && s % 2 === 0) this.note('triangle', hz(root + 12 + [0, 7, 12, 7, minor ? 3 : 4, 7, 12, 16][s / 2]), at, 0.2, 0.13)
  }
  crackle(vol) {
    const ctx = this.ctx, t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.noise
    f.type = 'bandpass'
    f.frequency.value = 900 + Math.random() * 3000
    g.gain.setValueAtTime(vol * (0.05 + Math.random() * 0.25), t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.03 + Math.random() * 0.04)
    s.connect(f).connect(g).connect(this.master)
    s.start(t, Math.random())
    s.stop(t + 0.1)
  }
  // a yard full of people seeing you land it
  roar(k = 1) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain()
    s.buffer = this.noise
    s.loop = true
    f.type = 'bandpass'
    f.Q.value = 1.4
    f.frequency.setValueAtTime(600, t)
    f.frequency.linearRampToValueAtTime(1150, t + 0.4)
    f.frequency.linearRampToValueAtTime(700, t + 1.9)
    g.gain.setValueAtTime(0.001, t)
    g.gain.linearRampToValueAtTime(0.3 * k, t + 0.25)
    g.gain.exponentialRampToValueAtTime(0.001, t + 2)
    s.connect(f).connect(g).connect(this.master)
    s.start(t)
    s.stop(t + 2.1)
    for (let i = 0; i < 3; i++) setTimeout(() => this.holler(0.8 + Math.random() * 0.8), i * 160)
  }

  // synthesized "yeeew": a sawtooth through two vowel-ish formant filters with vibrato
  holler(pitch = 1) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    const base = 150 * pitch
    osc.frequency.setValueAtTime(base * 0.8, t)
    osc.frequency.linearRampToValueAtTime(base * 1.5, t + 0.25)
    osc.frequency.linearRampToValueAtTime(base * 1.0, t + 0.8)
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 6
    const lg = ctx.createGain()
    lg.gain.value = 6
    lfo.connect(lg).connect(osc.frequency)
    const env = ctx.createGain()
    env.gain.setValueAtTime(0, t)
    env.gain.linearRampToValueAtTime(0.35, t + 0.08)
    env.gain.linearRampToValueAtTime(0.0, t + 0.85)
    for (const [fr, q] of [[700, 6], [1250, 8]]) {
      const f = ctx.createBiquadFilter()
      f.type = 'bandpass'
      f.frequency.setValueAtTime(fr * 0.8, t)
      f.frequency.linearRampToValueAtTime(fr * 1.2, t + 0.3)
      f.Q.value = q
      osc.connect(f).connect(env)
    }
    env.connect(this.master)
    if (this.echo) { const w = ctx.createGain(); w.gain.value = 0.25; env.connect(w).connect(this.echo) } // off the far side of the valley
    osc.start(t); lfo.start(t)
    osc.stop(t + 0.9); lfo.stop(t + 0.9)
  }

  thump(strength = 1) {
    if (!this.ctx) return
    // Landing while still rising (impact < 0) used to pass a non-positive gain into
    // exponentialRamp, which throws and stops the whole frame loop.
    const mag = Math.abs(strength)
    if (!(mag > 0)) return
    const ctx = this.ctx, t = ctx.currentTime
    const o = ctx.createOscillator()
    o.frequency.setValueAtTime(110, t)
    o.frequency.exponentialRampToValueAtTime(40, t + 0.25)
    const g = ctx.createGain()
    g.gain.setValueAtTime(Math.min(0.8, Math.max(0.001, 0.3 * mag)), t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3)
    o.connect(g).connect(this.master)
    o.start(t); o.stop(t + 0.32)
  }

  crash() {
    if (!this.ctx) return
    this.land(1)
    const ctx = this.ctx, t = ctx.currentTime
    const s = ctx.createBufferSource()
    s.buffer = this.noise
    const f = ctx.createBiquadFilter()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(2500, t)
    f.frequency.exponentialRampToValueAtTime(200, t + 0.5)
    const g = ctx.createGain()
    g.gain.setValueAtTime(0.6, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.55)
    s.connect(f).connect(g).connect(this.master)
    s.start(t); s.stop(t + 0.6)
    this.thump(2)
  }
}
