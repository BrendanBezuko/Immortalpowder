import * as THREE from 'three'

// The front of a storm: a wall of snow and cloud standing across the valley on the side the wind comes from, churning as
// it closes on you, lit from inside when there is lightning in it. When it arrives you are in the storm, and it is gone.
const ARC = Math.PI * 1.15
const VERT = 'varying vec2 vUv; varying vec3 vW; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }'
const FRAG = `
  varying vec2 vUv; varying vec3 vW; uniform float uTime; uniform float uAlpha; uniform float uFlash; uniform float uTall; uniform vec3 uPale; uniform vec3 uDeep;
  float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1.0,0.0)),f.x), mix(h(i+vec2(0.0,1.0)),h(i+vec2(1.0,1.0)),f.x), f.y); }
  float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<4;i++){ s+=a*n(p); p=p*2.07+vec2(13.0,7.0); a*=0.5; } return s; }
  // heaped, like the heads of a cloud: round tops with sharp creases between them
  float heap(vec2 p){ float s=0.0, a=0.55; for(int i=0;i<4;i++){ s+=a*(1.0-abs(n(p)*2.0-1.0)); p=mat2(1.7,1.1,-1.1,1.7)*p+vec2(13.0,7.0); a*=0.48; } return s; }
  void main(){
    vec2 q = vec2(vUv.x, vUv.y * uTall) * 13.0;
    vec2 w = q + vec2(fbm(q * 0.6 + uTime * 0.03), fbm(q * 0.6 + 5.0 - uTime * 0.025)) * 0.9 - vec2(0.0, uTime * 0.06); // it boils upwards
    float body = heap(w), over = heap(w + vec2(0.05, 0.22));
    float deep = fbm(q * 0.35 + vec2(uTime * 0.02, 0.0));
    float lit = clamp(0.42 + (body - over) * 1.5 + (deep - 0.5) * 0.9, 0.0, 1.0);
    float top = 0.62 + (fbm(vec2(vUv.x * 7.0, uTime * 0.02)) - 0.5) * 0.5;
    float a = smoothstep(top + 0.16, top - 0.12, vUv.y + (body - 0.6) * 0.35) * smoothstep(0.0, 0.16, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
    vec3 col = mix(uDeep, uPale, lit * 0.7 + 0.35 * smoothstep(0.5, 0.05, vUv.y)); // white at the foot, where it is tearing up the snow
    col += vec3(0.7, 0.8, 1.0) * uFlash * smoothstep(0.35, 0.65, deep) * 1.3;
    gl_FragColor = vec4(col, a * uAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class Front {
  constructor(scene) {
    this.u = { uTime: { value: 0 }, uAlpha: { value: 0 }, uFlash: { value: 0 }, uTall: { value: 0.3 }, uPale: { value: new THREE.Color() }, uDeep: { value: new THREE.Color() } }
    const geo = new THREE.CylinderGeometry(1, 1, 1, 48, 1, true, -ARC / 2, ARC)
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide }))
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = -1
    this.mesh.visible = false
    scene.add(this.mesh)
  }
  // away: metres to it, wall 0..1, from: { x, z } the way the wind blows, haze: the colour of the air
  update(away, wall, cam, from, time, haze, flash) {
    this.mesh.visible = wall > 0.01
    if (!this.mesh.visible) return
    const R = Math.max(70, away), high = 500 + R * 0.42
    this.mesh.position.set(cam.x, cam.y - 260 + high / 2 - R * 0.12, cam.z)
    this.mesh.scale.set(R, high, R)
    this.mesh.rotation.y = Math.atan2(-from.x, -from.z) // it stands where the wind comes from
    this.u.uTall.value = high / (R * ARC)
    this.u.uTime.value = time
    this.u.uAlpha.value = wall * (0.8 + 0.2 * Math.min(1, 900 / R))
    this.u.uFlash.value = flash
    this.u.uPale.value.copy(haze).multiplyScalar(1.12)
    this.u.uDeep.value.copy(haze).multiplyScalar(0.3)
  }
}
