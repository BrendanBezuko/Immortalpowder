import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'

// The frame is rendered in HDR, the brightest parts (sun, glitter, sunlit snow) bleed a soft glare like they do
// through goggles or a lens, and only then is it tone mapped for the screen. "low" quality skips all of this
// and renders straight to the canvas.
export class Post {
  constructor(renderer, scene, camera) {
    this.renderer = renderer
    this.scene = scene
    this.camera = camera
    this.composer = null
    this.quality = 'high'
  }

  build(w, h) {
    const r = this.renderer
    const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: 4 })
    this.composer = new EffectComposer(r, target)
    this.composer.addPass(new RenderPass(this.scene, this.camera))
    this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.22, 0.6, 1.6)
    this.composer.addPass(this.bloom)
    this.composer.addPass(new OutputPass())
  }

  setQuality(q) {
    this.quality = q === 'low' ? 'low' : 'high'
    this.renderer.setPixelRatio(this.quality === 'low' ? 1 : Math.min(2, window.devicePixelRatio))
    this.renderer.shadowMap.enabled = true
    this.resize(innerWidth, innerHeight)
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false)
    if (this.quality === 'low') return
    if (!this.composer) this.build(w, h)
    this.composer.setPixelRatio(this.renderer.getPixelRatio())
    this.composer.setSize(w, h)
  }

  // glare: 0 at night or in a storm, 1 in full sun
  render(glare = 1) {
    if (this.quality === 'low' || !this.composer) return void this.renderer.render(this.scene, this.camera)
    this.bloom.strength = 0.08 + 0.14 * glare
    this.composer.render()
  }
}
