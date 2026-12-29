// All audio is synthesized with WebAudio. No microphone, no recording, nothing stored or sent.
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
    this.master.connect(ctx.destination)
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
    this.crowd = loop('bandpass', 620, 1.1)
    this.howl = loop('bandpass', 900, 9)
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
    this.wind.g.gain.setTargetAtTime(Math.min(0.6, speed / 60 + wind / 70), t, 0.1)
    this.wind.f.frequency.setTargetAtTime(300 + speed * 45, t, 0.1)
    this.hiss.f.frequency.setTargetAtTime(2200 + hard * 4200, t, 0.1)
    this.hiss.g.gain.setTargetAtTime(grounded ? Math.min(0.35, skid * 0.25 + speed / 200 + scrape * 0.3 + hard * 0.06) : 0, t, 0.08)
  }

  // the wind in its gusts whistles; g: this moment's wind over its average
  gust(wind, g) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    this.howl.g.gain.setTargetAtTime(Math.min(0.3, Math.max(0, wind * g - 9) * 0.014), t, 0.25)
    this.howl.f.frequency.setTargetAtTime(420 + Math.min(900, wind * g * 26), t, 0.3)
  }

  // thunder: a crack if it is close, then a long roll that comes back off the mountains
  thunder(far) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime, near = Math.max(0, 1 - far / 1200), loud = 0.95 - 0.6 * Math.min(1, far / 3500), long = 3.5 + far / 900
    const src = ctx.createBufferSource()
    src.buffer = this.noise
    src.loop = true
    const f = ctx.createBiquadFilter(), g = ctx.createGain()
    f.type = 'lowpass'
    f.frequency.setValueAtTime(180 + 1800 * near, t)
    f.frequency.exponentialRampToValueAtTime(70, t + long)
    g.gain.setValueAtTime(0.001, t)
    g.gain.linearRampToValueAtTime(loud, t + 0.04 + 0.35 * (1 - near))
    for (let i = 1; i < 6; i++) g.gain.linearRampToValueAtTime(loud * (0.75 - i * 0.12) * (0.5 + Math.random() * 0.7), t + (long * i) / 7)
    g.gain.linearRampToValueAtTime(0.0001, t + long)
    src.connect(f).connect(g).connect(this.master)
    src.start(t, Math.random())
    src.stop(t + long + 0.1)
  }

  // near: 0..1 how close the party is. beat: how many beats have gone by. fire: 0..1 how close a fire is
  party(near, beat, bpm, fire = 0) {
    if (!this.ctx) return
    const ctx = this.ctx, t = ctx.currentTime
    this.room.gain.setTargetAtTime(near * near * 0.55, t, 0.2)
    this.wall.frequency.setTargetAtTime(140 + 9000 * near ** 3, t, 0.2)
    this.crowd.g.gain.setTargetAtTime(near ** 3 * 0.09 * (0.8 + 0.4 * Math.sin(t * 2.1) * Math.sin(t * 0.9)), t, 0.3)
    if (fire > 0.03 && Math.random() < 0.25 * fire) this.crackle(fire)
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
