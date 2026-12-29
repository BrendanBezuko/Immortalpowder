import * as THREE from 'three'

// A valley full of cloud, seen from above: a few wide sheets laid over each other, each a little thinner than the one
// below, so together they are a rolling top that the ridges stand out of. It moves as slowly as real cloud does.
const SHEETS = 9, WIDE = 16000, THICK = 46 // metres across, and from the lowest sheet to the highest
const VERT = `
  varying vec3 vW; varying float vD;
  void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vec4 mv = viewMatrix * w; vD = length(mv.xyz); gl_Position = projectionMatrix * mv; }`
const FRAG = `
  varying vec3 vW; varying float vD; uniform float uTime; uniform float uLayer; uniform float uAlpha; uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uHaze; uniform vec2 uSun;
  float h(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 97.0); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1.0,0.0)),f.x), mix(h(i+vec2(0.0,1.0)),h(i+vec2(1.0,1.0)),f.x), f.y); }
  float top(vec2 p){ return n(p) * 0.52 + n(p * 2.3 + 7.0) * 0.28 + n(p * 5.1 + 3.0) * 0.13 + n(p * 11.0) * 0.07; }
  void main() {
    vec2 q = vW.xz * 0.0042 + vec2(uTime * 0.006, uTime * 0.0035);
    float a = top(q), b = top(q + uSun * 0.16); // higher towards the sun: this side is in shade
    float over = a - (0.16 + uLayer * 0.5); // the higher the sheet, the less of the cloud reaches it
    float k = smoothstep(0.0, 0.13, over);
    vec3 col = mix(uShade, uLit, clamp(0.3 + uLayer * 0.4 + (a - b) * 5.5, 0.0, 1.0));
    float far = smoothstep(2500.0, 7500.0, vD);
    col = mix(col, uHaze, far * 0.85);
    k = mix(k, uLayer < 0.01 ? 1.0 : 0.0, smoothstep(1800.0, 4000.0, vD)); // a long way off it is one flat floor
    gl_FragColor = vec4(col, k * uAlpha * smoothstep(3.0, 60.0, vD));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class CloudSea {
  constructor(scene) {
    this.group = new THREE.Group()
    this.group.visible = false
    scene.add(this.group)
    this.level = null // how high its top is, metres
    this.lit = new THREE.Color(); this.shade = new THREE.Color(); this.haze = new THREE.Color()
    this.sun = new THREE.Vector2()
    this.time = { value: 0 }
    this.alpha = { value: 0 }
    const geo = new THREE.PlaneGeometry(WIDE, WIDE, 24, 24).rotateX(-Math.PI / 2)
    for (let i = 0; i < SHEETS; i++) {
      const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uTime: this.time, uLayer: { value: i / (SHEETS - 1) }, uAlpha: this.alpha, uLit: { value: this.lit }, uShade: { value: this.shade }, uHaze: { value: this.haze }, uSun: { value: this.sun } },
      }))
      m.position.y = (i / (SHEETS - 1) - 1) * THICK
      m.renderOrder = -2 + i * 0.1 // after the mountain, before what is close to you
      this.group.add(m)
    }
  }
  // sea 0..1. y: how high the rider is; the cloud lies some way below wherever they were when it formed
  update(sea, cam, y, time, { haze, light, sun }) {
    if (sea < 0.02) { this.level = null; this.group.visible = false; return }
    this.level ??= y - 130
    this.group.visible = cam.y > this.level - THICK * 0.5 // from inside and below it is only mist
    this.group.position.set(cam.x, this.level, cam.z)
    this.time.value = time
    this.alpha.value = Math.min(1, sea * 1.4) * Math.min(1, Math.max(0, (cam.y - this.level + 6) / 30))
    this.haze.copy(haze)
    this.lit.copy(light).multiplyScalar(1.05).lerp(haze, 0.12)
    this.shade.copy(light).multiplyScalar(0.36).lerp(haze, 0.3)
    const l = Math.hypot(sun.x, sun.z) || 1
    this.sun.set(sun.x / l, sun.z / l)
  }
}
