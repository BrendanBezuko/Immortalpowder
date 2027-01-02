import * as THREE from 'three'
import { qualityOf, ResScaler, RatioScaler } from './quality.js'
import { MotionBlur, Glow, Grade } from './lens.js'

// The frame is rendered in HDR, the brightest parts (sun, glitter, sunlit snow) bleed a soft glare like they do
// through goggles or a lens, and only then is it tone mapped for the screen
// and graded. What rushes past you is blurred first (lens.js). "low" and "mobile" quality skip all
// of this and render straight to the canvas; "mobile" and "high" also drop their resolution when frames are slow.
// Only the picture of the mountain itself has its edges smoothed (samples). The steps after it work on finished pictures: smoothing
// those again looks no different and costs a sharp screen a third of its frame.
export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer
    this.scene = scene
    this.camera = camera
    this.shot = null
    this.blur = new MotionBlur(camera)
    this.grade = new Grade()
    this.quality = 'high'
    this.scaler = new ResScaler()
    this.sharp = new RatioScaler()
    this.auto = true // high lowers its resolution when frames are slow
    this.slowFor = 0
    this.offered = false
    this.onSlow = () => {}
  }

  get direct() {
    return this.quality === 'low' || this.quality === 'mobile'
  }

  build(w, h) {
    this.shot = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) })
    this.flat = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false })
    this.bloom = new Glow(new THREE.Vector2(w, h), 0.22, 0.6, 1.6)
  }

  setQuality(q) {
    this.quality = ['low', 'mobile', 'ultra', 'extreme'].includes(q) ? q : 'high'
    this.scaler.reset()
    this.slowFor = 0
    this.offered = false
    const cap = qualityOf(this.quality).pixelRatio || 2
    this.full = this.direct ? 1 : Math.min(cap, window.devicePixelRatio)
    this.sharp.reset(this.full)
    this.renderer.setPixelRatio(this.full)
    this.renderer.shadowMap.enabled = true
    this.resize(innerWidth, innerHeight)
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false)
    this.fit(w, h)
  }
  fit(w, h) {
    if (this.direct) return
    const k = this.renderer.getPixelRatio(), W = Math.floor(w * k), H = Math.floor(h * k)
    if (!this.shot) this.build(W, H)
    for (const t of [this.shot, this.flat, this.bloom]) t.setSize(W, H)
  }

  setRatio(k) {
    this.renderer.setPixelRatio(k) // (this sizes the canvas too)
    this.fit(innerWidth, innerHeight)
  }
  // on: lower the resolution when frames are slow. off: always as sharp as the screen
  setAuto(on) {
    if (on === this.auto) return
    this.auto = on
    this.sharp.reset(this.full)
    if (this.quality === 'high') this.setRatio(this.full)
  }

  // call once per played frame with the real frame time
  adapt(ms) {
    if (this.quality === 'mobile') {
      if (this.scaler.sample(ms)) this.renderer.setPixelRatio(this.scaler.scale)
      return
    }
    if (this.quality === 'high') {
      if (this.auto && this.sharp.sample(ms)) this.setRatio(this.sharp.ratio)
      return
    }
    if (this.quality !== 'ultra' && this.quality !== 'extreme') return
    // (one quick frame among slow ones does not clear it, and a hitch such as a tab switch does not count)
    if (ms < 250) this.slowFor = Math.max(0, this.slowFor + (ms > 33.4 ? ms : -ms * 2))
    if (this.slowFor >= 5000 && !this.offered) {
      this.offered = true
      this.onSlow()
    }
  }

  // glare: 0 at night or in a storm, 1 in full sun. lens: { dt, blur 0..1, grade (grade.js) }
  render(glare = 1, lens = null) {
    if (this.direct || !this.shot) return void this.renderer.render(this.scene, this.camera)
    this.bloom.strength = 0.08 + 0.14 * glare
    if (lens) {
      this.blur.amount = lens.blur
      this.blur.enabled = lens.blur > 0
      this.blur.step(lens.dt)
      this.grade.set(lens.grade)
    }
    const r = this.renderer
    r.setRenderTarget(this.shot)
    r.render(this.scene, this.camera)
    let from = this.shot
    if (this.blur.enabled) {
      this.blur.render(r, this.flat, from)
      from = this.flat
    }
    this.grade.glow = this.bloom.glow(r, from)
    this.grade.render(r, null, from)
  }
}
