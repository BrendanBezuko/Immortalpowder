import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { qualityOf, ResScaler } from './quality.js'
import { MotionBlur, Grade } from './lens.js'

// The frame is rendered in HDR, the brightest parts (sun, glitter, sunlit snow) bleed a soft glare like they do
// through goggles or a lens, and only then is it tone mapped for the screen
// and graded. What rushes past you is blurred first (lens.js). "low" and "mobile" quality skip all
// of this and render straight to the canvas; "mobile" also drops its resolution when frames are slow.
export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer
    this.scene = scene
    this.camera = camera
    this.composer = null
    this.blur = new MotionBlur(camera)
    this.grade = new Grade()
    this.quality = 'high'
    this.scaler = new ResScaler()
    this.slowFor = 0
    this.offered = false
    this.onSlow = () => {}
  }

  get direct() {
    return this.quality === 'low' || this.quality === 'mobile'
  }

  build(w, h) {
    const r = this.renderer
    const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) })
    this.composer = new EffectComposer(r, target)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.composer.addPass(this.blur)
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.6, 1.6)
    this.composer.addPass(this.bloom)
    this.composer.addPass(this.grade)
  }

  setQuality(q) {
    this.quality = ['low', 'mobile', 'ultra', 'extreme'].includes(q) ? q : 'high'
    this.scaler.reset()
    this.slowFor = 0
    this.offered = false
    const cap = qualityOf(this.quality).pixelRatio || 2
    this.renderer.setPixelRatio(this.direct ? 1 : Math.min(cap, window.devicePixelRatio))
    this.renderer.shadowMap.enabled = true
    this.resize(innerWidth, innerHeight)
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false)
    if (this.direct) return
    if (!this.composer) this.build(w, h)
    this.composer.setPixelRatio(this.renderer.getPixelRatio())
    this.composer.setSize(w, h)
  }

  // call once per played frame with the real frame time
  adapt(ms) {
    if (this.quality === 'mobile') {
      if (this.scaler.sample(ms)) this.renderer.setPixelRatio(this.scaler.scale)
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
    if (this.direct || !this.composer) return void this.renderer.render(this.scene, this.camera)
    this.bloom.strength = 0.08 + 0.14 * glare
    if (lens) {
      this.blur.amount = lens.blur
      this.blur.enabled = lens.blur > 0
      this.blur.step(lens.dt)
      this.grade.set(lens.grade)
    }
    this.composer.render()
  }
}
