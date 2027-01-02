import * as THREE from 'three'
import { Pass, FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const quad = (uniforms, fragmentShader, toneMapped = false) => new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: VERT, fragmentShader, depthTest: false, depthWrite: false, toneMapped }))
const draw = (pass, r, to) => { r.setRenderTarget(pass.renderToScreen ? null : to); pass.quad.render(r) }

// Motion blur, as a shutter left open for a moment: from its depth, each point of the picture is placed in the world and
// looked up in the view of the frame before, and smeared along the way it came. Your own board does not move past you and
// stays sharp: it is drawn in the very front sliver of the depth range (inFront in main.js), which is how it is told apart.
const RIG = 0.0156
export class MotionBlur extends Pass {
  constructor(camera) {
    super()
    this.camera = camera
    this.amount = 0 // 0..1
    this.now = new THREE.Matrix4(); this.before = new THREE.Matrix4(); this.at = new THREE.Vector3()
    this.fresh = true
    this.u = { tMap: { value: null }, tDepth: { value: null }, uBack: { value: new THREE.Matrix4() }, uOpen: { value: 0 }, uShape: { value: new THREE.Vector2(1, 1) } }
    this.quad = quad(this.u, /* glsl */ `
      varying vec2 vUv; uniform sampler2D tMap; uniform sampler2D tDepth; uniform mat4 uBack; uniform float uOpen; uniform vec2 uShape;
      void main(){
        vec4 here = texture2D(tMap, vUv); gl_FragColor = here;
        float z = texture2D(tDepth, vUv).r;
        if (uOpen <= 0.0 || z < ${RIG}) return;
        vec4 was = uBack * vec4(vec3(vUv, z) * 2.0 - 1.0, 1.0);
        if (was.w <= 0.0) return;
        vec2 run = (vUv - (was.xy / was.w * 0.5 + 0.5)) * uOpen;
        float len = length(run * uShape);
        run *= min(1.0, 0.045 / max(len, 1e-6)); // a spin smears, it never turns to soup
        if (len < 0.0006) return;
        float jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5, n = 1.0;
        vec3 sum = min(here.rgb, 12.0);
        for (int i = 0; i < 11; i++) {
          vec2 at = vUv + run * ((float(i) + 0.5 + jit) / 11.0 - 0.5);
          if (at.x < 0.0 || at.y < 0.0 || at.x > 1.0 || at.y > 1.0 || texture2D(tDepth, at).r < ${RIG}) continue;
          sum += min(texture2D(tMap, at).rgb, 12.0); n += 1.0;
        }
        gl_FragColor = vec4(sum / n, 1.0);
      }`)
  }
  // once a frame. dt: its real length, 0 when time stands still
  step(dt) {
    const c = this.camera
    c.updateMatrixWorld()
    this.now.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)
    const jumped = this.fresh || this.at.distanceTo(c.position) > 6 || dt <= 0 // put down somewhere else, or nothing is moving
    this.u.uBack.value.copy(this.now).invert().premultiply(this.before) // worked out here in full precision
    this.u.uOpen.value = jumped ? 0 : Math.min(1.5, (this.amount / 45) / dt) // at full, open for a 45th of a second
    this.u.uShape.value.set(c.aspect, 1)
    this.before.copy(this.now)
    this.at.copy(c.position)
    this.fresh = false
  }
  render(r, write, read) {
    this.u.tMap.value = read.texture
    this.u.tDepth.value = read.depthTexture
    draw(this, r, write)
  }
  dispose() { this.quad.material.dispose(); this.quad.dispose() }
}

// The soft glare round the brightest parts. Three's own bloom, except that the glare comes back as a small picture of its own for the
// last step to add, in place of one more pass over the whole screen.
export class Glow extends UnrealBloomPass {
  glow(r, from) {
    const q = this._fsQuad, to = (material, target) => { q.material = material; r.setRenderTarget(target); q.render(r) }
    this.highPassUniforms.tDiffuse.value = from.texture
    this.highPassUniforms.luminosityThreshold.value = this.threshold
    to(this.materialHighPassFilter, this.renderTargetBright)
    let last = this.renderTargetBright
    for (let i = 0; i < this.nMips; i++) {
      const m = this.separableBlurMaterials[i], u = m.uniforms
      for (const [way, target] of [[UnrealBloomPass.BlurDirectionX, this.renderTargetsHorizontal[i]], [UnrealBloomPass.BlurDirectionY, this.renderTargetsVertical[i]]]) {
        u.colorTexture.value = last.texture
        u.direction.value = way
        to(m, target)
        last = target
      }
    }
    const u = this.compositeMaterial.uniforms
    u.bloomStrength.value = this.strength
    u.bloomRadius.value = this.radius
    to(this.compositeMaterial, this.renderTargetsHorizontal[0])
    return this.renderTargetsHorizontal[0].texture
  }
}

// The last step, to the screen: the tone curve every material uses when there is no post-processing, then the grading, in
// one go. grade.js decides how much of each.
export class Grade extends Pass {
  constructor() {
    super()
    this.glow = null
    this.u = { tMap: { value: null }, tGlow: { value: null }, uSat: { value: 1 }, uContrast: { value: 0 }, uLift: { value: 0 }, uShadow: { value: new THREE.Vector3() }, uHigh: { value: new THREE.Vector3() }, uVignette: { value: 0 } }
    this.quad = quad(this.u, /* glsl */ `
      varying vec2 vUv; uniform sampler2D tMap; uniform sampler2D tGlow; uniform float uSat; uniform float uContrast; uniform float uLift; uniform vec3 uShadow; uniform vec3 uHigh; uniform float uVignette;
      void main(){
        gl_FragColor = vec4(texture2D(tMap, vUv).rgb + texture2D(tGlow, vUv).rgb, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 c = clamp(gl_FragColor.rgb, 0.0, 1.0);
        c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c += uShadow * (1.0 - l) * (1.0 - l) + uHigh * l * l * (1.0 - smoothstep(0.88, 1.0, l)); // the whitest snow stays white
        c = mix(vec3(l), c, uSat) * (1.0 - uLift) + uLift;
        vec2 q = vUv - 0.5;
        c *= 1.0 - uVignette * smoothstep(0.12, 0.62, dot(q, q) * 1.25);
        c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0; // so a clear sky has no bands
        gl_FragColor = vec4(c, 1.0);
      }`, true)
  }
  set(g) {
    const u = this.u
    u.uSat.value = g.sat; u.uContrast.value = g.contrast; u.uLift.value = g.lift; u.uVignette.value = g.vignette
    u.uShadow.value.fromArray(g.shadow); u.uHigh.value.fromArray(g.high)
  }
  render(r, write, read) {
    this.u.tGlow.value = this.glow
    this.u.tMap.value = read.texture
    draw(this, r, write)
  }
  dispose() { this.quad.material.dispose(); this.quad.dispose() }
}
