import * as THREE from 'three'
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js'
import { air, AIR_GLSL } from './air.js'
import { makeCloudNoise, CN } from './cloudnoise.js'

// Clouds with real depth: a layer a couple of kilometres thick, followed step by step along each line of sight, and from
// each step towards the sun to see how much light gets there. It is drawn into a round map of the whole sky, one tile a
// frame, and the sky dome fades from the last finished map to the newest. So it costs the same however fast you spin.
const SIZE = 1280, TILES = 8
// a direction on the map: the middle is straight up, the rim the horizon, even steps of angle between
export const CLOUD_MAP_GLSL = /* glsl */ `
  vec2 cloudAt(vec3 d){ return 0.5 + 0.5 * normalize(d.xz + 1e-6) * min(1.0, acos(clamp(d.y, 0.0, 1.0)) * 0.63661977) * 0.995; }`
const FRAG = /* glsl */ `
  precision highp sampler3D;
  varying vec2 vUv; uniform sampler3D uNoise; uniform float uCover; uniform float uDark; uniform float uTime; uniform vec2 uDrift; uniform vec2 uEye;
  uniform vec3 uSunDir; uniform vec3 uLight; uniform vec3 uShade;${AIR_GLSL}
  const float R = 6360.0, LOW = 1.3; // km
  float high; float need;
  float shell(float y, float h){ float q = 2.0 * R * h + h * h; return q / (R * y + sqrt(R * R * y * y + q)); } // how far off the layer at height h is
  uniform float uTurn;
  float rnd(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 97.0 + uTurn); } // other steps in the next map, so the two shown together even out
  // how thick the cloud is at p (km); near: also the fine wisps
  float cloud(vec3 p, bool near){
    float alt = (p.y + dot(p.xz, p.xz) / (2.0 * R) - LOW) / high;
    if (alt < 0.0 || alt > 1.0) return 0.0;
    vec3 q = vec3(p.x + uDrift.x + uEye.x, p.y, p.z + uDrift.y + uEye.y);
    float patchy = texture(uNoise, vec3(q.xz * 0.027, 0.37)).r - 0.5; // gathered into fields with clear sky between
    float d = texture(uNoise, q * vec3(0.2, 0.26, 0.2) + vec3(0.0, uTime * 0.0006, 0.0)).r - need + patchy * 0.55 * uCover * (1.4 - uCover);
    d -= alt * alt * 0.42 * (1.25 - uCover); // flat underneath, heaped and narrower on top
    d *= smoothstep(0.0, 0.09, alt) * smoothstep(1.0, 0.75, alt);
    if (d <= 0.0) return 0.0;
    d = min(d * 4.0, 1.0);
    if (near) d = clamp(d - (1.0 - d) * (1.0 - texture(uNoise, q * 1.15 + vec3(uTime * 0.0015)).g) * 0.75, 0.0, 1.0);
    return d;
  }
  float hg(float mu, float g){ return (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5); }
  void main(){
    vec2 q = (vUv * 2.0 - 1.0) / 0.995; float r = length(q);
    gl_FragColor = vec4(0.0);
    if (r > 1.02 || uCover < 0.02) return;
    float a = min(r, 0.9995) * 1.5707963; vec3 d = vec3(q / max(r, 1e-5) * sin(a), cos(a)).xzy;
    high = mix(1.1, 2.3, uCover); need = 1.0 - uCover * 1.02;
    float t0 = shell(d.y, LOW), t1 = min(shell(d.y, LOW + high), t0 + 14.0);
    const int N = 54;
    float dt = (t1 - t0) / float(N), t = t0 + dt * rnd(gl_FragCoord.xy), through = 1.0, mu = dot(d, uSunDir), far = 0.0, seen = 0.0;
    // light goes mostly straight on through a cloud, a little comes back: the bright rims
    float phase = min(0.72 * hg(mu, 0.62) + 0.5 * hg(mu, -0.25), 4.0);
    vec3 sum = vec3(0.0), sunD = normalize(vec3(uSunDir.x, max(uSunDir.y, 0.06), uSunDir.z));
    for (int i = 0; i < N; i++, t += dt) {
      vec3 p = d * t; float k = cloud(p, true);
      if (k <= 0.0) continue;
      float tau = 0.0, st = 0.07;
      for (int j = 0; j < 5; j++) { tau += cloud(p + sunD * st * 1.5, false) * st; st *= 1.75; }
      tau *= 11.0;
      float lit = max(exp(-tau), 0.42 * exp(-tau * 0.22)) * (1.0 - 0.55 * exp(-k * 5.0)); // the second: light that has bounced about inside
      float alt = clamp((p.y + dot(p.xz, p.xz) / (2.0 * R) - LOW) / high, 0.0, 1.0);
      vec3 c = uLight * lit * phase + uShade * (0.55 + 0.6 * alt);
      c *= mix(1.0, 0.16 + 0.55 * texture(uNoise, vec3((p.xz + uDrift) * 0.11, 0.7)).r, uDark); // a storm's bruised bellies
      float stop = 1.0 - exp(-k * 12.0 * dt);
      sum += c * stop * through; far += t * stop * through; seen += stop * through;
      through *= 1.0 - stop;
      if (through < 0.015) break;
    }
    if (seen < 0.002) return;
    float alpha = min(1.0, (1.0 - through) * 1.015), haze = 1.0 - exp(-far / seen / 42.0);
    gl_FragColor = vec4(mix(sum, airlight(mu) * alpha, haze), alpha);
  }`

export class Clouds {
  constructor() {
    this.maps = null
    this.tile = 0
    this.done = 0 // maps finished so far
    this.u = {
      ...air, uNoise: { value: null }, uCover: { value: 0 }, uDark: { value: 0 }, uTurn: { value: 0 }, uTime: { value: 0 }, uDrift: { value: new THREE.Vector2() }, uEye: { value: new THREE.Vector2() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uLight: { value: new THREE.Color() }, uShade: { value: new THREE.Color() },
    }
    this.out = { uCloudA: { value: null }, uCloudB: { value: null }, uCloudMix: { value: 0 }, uVol: { value: 0 } } // what the sky reads
    this.drift = new THREE.Vector2()
    this.last = null
  }
  build() {
    const tex = new THREE.Data3DTexture(makeCloudNoise(), CN, CN, CN)
    Object.assign(tex, { format: THREE.RGFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, unpackAlignment: 1, needsUpdate: true })
    this.u.uNoise.value = tex
    this.maps = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, depthBuffer: false }))
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false }))
  }
  // sky: the dome (its light, colours and wind), eye: the camera. Draws one tile.
  update(renderer, on, sky, eye) {
    if (!on) { this.out.uVol.value = 0; this.done = this.tile = 0; return }
    if (!this.maps) this.build()
    const s = sky.dome.material.uniforms, time = s.uTime.value
    if (this.last !== null) this.drift.addScaledVector(s.uWind.value, -Math.min(1, Math.max(0, time - this.last)) * 0.006) // they cross the sky faster than real ones, or you would never notice
    this.last = time
    if (this.tile === 0) { // everything in one map is from one moment
      const u = this.u
      u.uCover.value = s.cover.value * (0.55 + 0.45 * s.cover.value) // a deep cloud hides more of the sky than its foot covers
      u.uTurn.value = (this.done * 0.618) % 1; u.uDark.value = s.uDark.value; u.uTime.value = time
      u.uDrift.value.copy(this.drift); u.uEye.value.set(eye.x / 1000, eye.z / 1000)
      u.uSunDir.value.copy(s.uSunDir.value).normalize()
      u.uLight.value.copy(s.cloudLight.value).multiplyScalar(1 - 0.5 * s.uMoonAmt.value); u.uShade.value.copy(s.cloudDark.value).multiplyScalar(1 - 0.5 * s.uMoonAmt.value)
    }
    const map = this.maps[2], w = SIZE / TILES, was = renderer.getRenderTarget(), auto = renderer.autoClear
    map.scissorTest = true
    map.scissor.set((this.tile % TILES) * w, Math.floor(this.tile / TILES) * w, w, w)
    renderer.autoClear = false
    renderer.setRenderTarget(map)
    this.quad.render(renderer)
    renderer.setRenderTarget(was)
    renderer.autoClear = auto
    this.tile++
    this.out.uCloudMix.value = this.tile / (TILES * TILES)
    if (this.tile < TILES * TILES) return
    this.tile = 0
    this.done++
    this.maps = [this.maps[1], this.maps[2], this.maps[0]]
    this.out.uCloudA.value = this.maps[0].texture
    this.out.uCloudB.value = this.maps[1].texture
    this.out.uCloudMix.value = 0
    this.out.uVol.value = this.done > 1 ? 1 : 0
  }
}
