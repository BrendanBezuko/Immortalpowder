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
