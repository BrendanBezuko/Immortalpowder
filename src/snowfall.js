import * as THREE from 'three'

// Falling snow and everything else that hangs in the air, worked out by the graphics card: each flake is a card that is
// drawn out along the way it is moving past you, so it is a flake when you stand still and a streak when you do not.
//  near flakes: a thick box round your head    far flakes: a thinner, bigger box    curtains: snow too far off to be flakes
//  dust: ice crystals that flash as they turn in the sun
const VERT = `
  attribute vec4 aSeed; varying vec2 vQ; varying float vA; varying float vSoft; varying float vTurn; varying float vRun;
  uniform vec3 uCam; uniform vec3 uMove; uniform vec3 uVel; uniform vec3 uBox; uniform float uTime; uniform float uSize; uniform float uFlutter; uniform float uStretch; uniform float uDust;
  void main() {
    float k = 0.75 + 0.5 * aSeed.w; // every flake falls at its own pace
    vec3 q = aSeed.xyz * uBox + uMove * k;
    q.xz += vec2(sin(uTime * (0.8 + aSeed.w) + aSeed.x * 40.0), cos(uTime * (0.7 + aSeed.y) + aSeed.z * 40.0)) * uFlutter;
    vec3 rel = mod(q - uCam, uBox) - uBox * 0.5;
    vec4 mv = viewMatrix * vec4(uCam + rel, 1.0);
    float d = max(-mv.z, 0.01), size = uSize * (0.55 + 0.9 * aSeed.w * aSeed.w);
    vec3 v = (viewMatrix * vec4(uVel * k, 0.0)).xyz; // how it goes past you
    vec2 flow = v.xy + mv.xy / d * v.z; // coming at you, it spreads out from the middle of the view
    float run = length(flow), len = min(run * uStretch, size * 14.0);
    vec2 along = run > 0.001 ? flow / run : vec2(0.0, 1.0), across = vec2(along.y, -along.x);
    mv.xy += along * position.y * (size + len) + across * position.x * size;
    vRun = smoothstep(0.2, 1.2, len / size); // a streak has no arms
    vQ = position.xy; vSoft = smoothstep(2.6, 0.7, d); vTurn = aSeed.x * 6.28 + uTime * (aSeed.y - 0.5) * 2.0;
    vec3 r = abs(rel) / (uBox * 0.5);
    float edge = 1.0 - smoothstep(0.75, 1.0, max(r.x, max(r.y, r.z)));
    vA = edge * size / (size + len * 0.22) * smoothstep(0.25, 0.8, d);
    if (uDust > 0.5) vA = edge * pow(max(0.0, sin(uTime * (1.5 + 4.0 * aSeed.y) + aSeed.x * 60.0)), 24.0);
    gl_Position = projectionMatrix * mv;
  }`
const FRAG = `
  varying vec2 vQ; varying float vA; varying float vSoft; varying float vTurn; varying float vRun; uniform vec3 uTint; uniform float uAlpha; uniform float uDust; uniform float uPelt;
  void main() {
    float d = length(vQ);
    // one close enough to see is a clump of crystals with ragged arms; one against your face is a blur
    float arm = 0.72 + 0.28 * cos(6.0 * (atan(vQ.y, vQ.x) + vTurn));
    float a = mix(smoothstep(1.0, 0.35, d / mix(arm, 1.0, max(max(0.55, vRun), uPelt))), pow(max(0.0, 1.0 - d), 1.5) * 0.4, vSoft) * vA * uAlpha;
    if (uDust > 0.5) a = pow(max(0.0, 1.0 - d), 2.0) * vA * uAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uTint, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`
// sheets of snow a way off, sweeping across the view
const VEIL_VERT = 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
const VEIL_FRAG = `
  varying vec3 vP; uniform vec3 uTint; uniform float uAlpha; uniform float uFall; uniform float uSide; uniform float uSlant; uniform float uSeed;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1.0,0.0)),f.x), mix(h(i+vec2(0.0,1.0)),h(i+vec2(1.0,1.0)),f.x), f.y); }
  void main() {
    vec3 d = normalize(vP);
    // the four sides of a prism, faded into each other, so there is no seam behind you
    float a = 0.0;
    for (int i = 0; i < 2; i++) {
      float along = i == 0 ? d.x / (abs(d.z) + 0.25) : d.z / (abs(d.x) + 0.25), w = i == 0 ? abs(d.z) : abs(d.x);
      vec2 q = vec2(along * 9.0 + uSeed + uSide, d.y * 9.0 + uFall);
      q.x += q.y * uSlant;
      float sheet = smoothstep(0.35, 0.8, n(vec2(q.x * 0.35 + uSeed, q.y * 0.09)));
      float grain = n(vec2(q.x * 9.0, q.y * 2.2)) * 0.6 + n(vec2(q.x * 21.0, q.y * 5.0)) * 0.4;
      a += (0.25 + 0.75 * sheet) * smoothstep(0.35, 0.85, grain) * w * w;
    }
    gl_FragColor = vec4(uTint, a * uAlpha * smoothstep(-0.75, -0.2, d.y) * (1.0 - smoothstep(0.5, 0.95, d.y)));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`
const LAYERS = [{ n: 9000, box: [24, 16, 24], size: 0.034 }, { n: 16000, box: [80, 36, 80], size: 0.085 }]
const DUST = { n: 2600, box: [34, 16, 34], size: 0.014 }

export class Snowfall {
  constructor(scene) {
    this.tint = new THREE.Color(1, 1, 1)
    this.dustTint = new THREE.Color(1, 1, 1)
    this.cam = new THREE.Vector3()
    this.last = null
    this.vel = new THREE.Vector3()
    this.move = new THREE.Vector3()
    this.time = { value: 0 }
    this.pelt = { value: 0 }
    const layer = ({ n, box, size }, dust) => {
      const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(n * 4)
      g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
      g.setIndex([0, 1, 2, 0, 2, 3])
      for (let i = 0; i < seed.length; i++) seed[i] = Math.random()
      g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4))
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: dust ? THREE.AdditiveBlending : THREE.NormalBlending,
        uniforms: {
          uCam: { value: this.cam }, uMove: { value: dust ? new THREE.Vector3() : this.move }, uVel: { value: dust ? new THREE.Vector3() : this.vel }, uBox: { value: new THREE.Vector3(...box) }, uTime: this.time,
          uSize: { value: size }, uFlutter: { value: 0.3 }, uStretch: { value: 0.013 }, uDust: { value: dust ? 1 : 0 }, uPelt: this.pelt, uTint: { value: dust ? this.dustTint : this.tint }, uAlpha: { value: 0.9 },
        },
      })
      const m = new THREE.Mesh(g, mat)
      m.frustumCulled = false
      m.renderOrder = 6
      m.visible = false
      scene.add(m)
      return { m, n, size, u: mat.uniforms, g }
    }
    this.layers = LAYERS.map((l) => layer(l))
    this.dust = layer(DUST, true)
    this.veils = [0, 1].map((i) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(i ? 75 : 34, 24, 16), new THREE.ShaderMaterial({
        vertexShader: VEIL_VERT, fragmentShader: VEIL_FRAG, transparent: true, depthWrite: false, side: THREE.BackSide,
        uniforms: { uTint: { value: this.tint }, uAlpha: { value: 0 }, uFall: { value: 0 }, uSide: { value: 0 }, uSlant: { value: 0 }, uSeed: { value: i * 37.3 } },
      }))
      m.frustumCulled = false
      m.renderOrder = 5
      m.visible = false
      scene.add(m)
      return m
    })
  }

  // amount 0..1 and flake: how much snow and how big. wind: { x, z } m/s. dust 0..1. right: the way that is to your right
  update(dt, cam, amount, wind, { flake = 1, dust = 0, pelt = 0, right = { x: 1, z: 0 } } = {}) {
    this.time.value = (this.time.value + dt) % 3600
    this.pelt.value = pelt
    const on = amount > 0.01, fall = (1.5 + amount * 1.4) / Math.sqrt(flake) + pelt * 6, blow = 0.8
    const w = { x: wind.x * blow, y: -fall - Math.hypot(wind.x, wind.z) * 0.06, z: wind.z * blow }
    this.move.x += w.x * dt; this.move.y += w.y * dt; this.move.z += w.z * dt
    // what matters to the eye is how it goes past you
    const went = this.last && dt > 0 ? cam.clone().sub(this.last).divideScalar(dt) : new THREE.Vector3()
    if (went.length() > 80) went.set(0, 0, 0) // you were put somewhere else
    this.last = (this.last || new THREE.Vector3()).copy(cam)
    this.vel.lerp(new THREE.Vector3(w.x, w.y, w.z).sub(went), Math.min(1, dt * 12))
    this.cam.copy(cam)
    for (const l of this.layers) {
      l.m.visible = on
      l.g.instanceCount = Math.floor((l.n * Math.min(1, amount)) / Math.max(1, flake * 0.8))
      l.u.uSize.value = l.size * (0.8 + 0.35 * amount) * (1 + (flake - 1) * 0.65)
      l.u.uFlutter.value = 0.18 + 0.3 * flake
    }
    this.dust.m.visible = dust > 0.02
    this.dust.u.uAlpha.value = dust
    this.veils.forEach((m, i) => {
      const u = m.material.uniforms, side = wind.x * right.x + wind.z * right.z
      m.visible = amount > 0.25
      m.position.copy(cam)
      u.uFall.value = (u.uFall.value + dt * (i ? 1.1 : 2.2) * (1 + amount)) % 1000
      u.uSide.value = (u.uSide.value - side * dt * (i ? 0.12 : 0.24)) % 1000
      u.uSlant.value += (Math.max(-1.6, Math.min(1.6, side * 0.1)) - u.uSlant.value) * Math.min(1, dt)
      u.uAlpha.value = Math.max(0, amount - 0.25) * (0.22 + Math.min(0.35, Math.hypot(wind.x, wind.z) * 0.014))
    })
  }
}
