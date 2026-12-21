import * as THREE from 'three'

// Sky dome: atmosphere gradient, sun disc with a scattering halo, moon, and two cloud layers that are lit from
// the sun's side (bright rims, darker cores). Stars are points. Everything follows the camera.
const FRAG = /* glsl */ `
  uniform vec3 top; uniform vec3 hor; uniform float cover; uniform float uTime; uniform vec2 uWind;
  uniform vec3 cloudLight; uniform vec3 cloudDark; uniform vec3 uSunDir; uniform vec3 uSunCol;
  uniform float uSunAmt; uniform float uMoonAmt;
  varying vec3 vP;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y); }
  float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+vec2(17.0,5.0); a*=0.5; } return s; }
  void main(){
    vec3 d = normalize(vP);
    float h = max(d.y, 0.0);
    float mu = max(dot(d, normalize(uSunDir)), 0.0);
    // atmosphere: pale at the horizon, deep overhead, a little darker straight up
    vec3 col = mix(hor, top, pow(h, 0.42));
    col *= mix(1.0, 0.8, smoothstep(0.35, 1.0, h));
    // forward scattering around the sun, strongest in the low hazy air
    float lowAir = 1.0 - smoothstep(0.0, 0.55, h);
    vec3 halo = uSunCol * (pow(mu, 6.0) * (0.10 + 0.22 * lowAir) + pow(mu, 48.0) * 0.35 + pow(mu, 400.0) * 1.2);

    // clouds: a slow main deck plus finer detail moving a little faster
    vec2 uv = d.xz / (h + 0.2) * 1.25 + uWind * uTime * 0.012;
    float n = fbm(uv) * 0.74 + fbm(uv * 2.9 + uWind * uTime * 0.02 + 31.0) * 0.26;
    float thr = 1.0 - cover * 0.97;
    float c = smoothstep(thr - 0.03, thr + 0.3, n) * smoothstep(-0.01, 0.13, d.y);
    // how much cloud sits between this point and the sun: thin toward the sun = bright rim
    float toward = fbm(uv + normalize(uSunDir.xz + vec2(0.0001)) * 0.22) * 0.74 + 0.13;
    float lit = clamp(0.55 + (n - toward) * 3.2, 0.0, 1.0);
    vec3 cc = mix(cloudDark, cloudLight, lit * (1.0 - 0.45 * smoothstep(thr + 0.15, thr + 0.6, n)));
    cc += uSunCol * pow(mu, 8.0) * 0.5 * (1.0 - c * 0.8); // silver lining near the sun
    float cAmt = c * (0.4 + 0.6 * cover);

    float sunDisc = smoothstep(0.99972, 0.99988, mu) * uSunAmt;
    float moonDisc = smoothstep(0.99955, 0.99975, mu) * uMoonAmt;
    col += halo * (uSunAmt + uMoonAmt * 0.25) * (1.0 - cAmt * 0.7);
    col += (uSunCol * sunDisc * 26.0 + vec3(0.8, 0.86, 1.0) * moonDisc * 1.6) * (1.0 - cAmt);
    col = mix(col, cc, cAmt);
    // the last few degrees melt into the haze colour so fogged terrain meets the sky without a seam
    col = mix(col, hor + halo * 0.35 * uSunAmt, smoothstep(0.07, 0.0, d.y) * 0.85);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class Sky {
  constructor(scene) {
    this.top = new THREE.Color()
    this.hor = new THREE.Color()
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(380, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
        uniforms: {
          top: { value: this.top }, hor: { value: this.hor },
          cover: { value: 0.1 }, uTime: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) },
          cloudLight: { value: new THREE.Color(1, 1, 1) }, cloudDark: { value: new THREE.Color(0.6, 0.65, 0.72) },
          uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
          uSunAmt: { value: 1 }, uMoonAmt: { value: 0 },
        },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: FRAG,
      })
    )
    this.dome.renderOrder = -10
    this.dome.frustumCulled = false
    scene.add(this.dome)

    const N = 1400
    const sp = new Float32Array(N * 3), sc = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.acos(Math.random()) // upper hemisphere
      sp.set([360 * Math.sin(v) * Math.cos(u), 360 * Math.cos(v), 360 * Math.sin(v) * Math.sin(u)], i * 3)
      const b = Math.pow(Math.random(), 3) * 0.9 + 0.1 // a few bright stars, many faint ones
      const warm = Math.random()
      sc.set([b * (0.85 + 0.15 * warm), b * 0.92, b * (1 - 0.2 * warm)], i * 3)
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3))
    sg.setAttribute('color', new THREE.BufferAttribute(sc, 3))
    // drawn in the opaque pass right after the dome, so mountains and trees cover the stars behind them
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, vertexColors: true, size: 2, sizeAttenuation: false, blending: THREE.AdditiveBlending, fog: false, depthWrite: false, depthTest: false }))
    this.stars.frustumCulled = false
    this.stars.renderOrder = -9
    scene.add(this.stars)
  }

  update(camPos, sky, light, wx = { cloud: 0.1, bright: 1, wind: 2, time: 0, windDir: 0 }) {
    const u = this.dome.material.uniforms
    u.cover.value = wx.cloud
    u.uTime.value = wx.time
    u.uWind.value.set(Math.cos(wx.windDir) * Math.max(1, wx.wind * 0.4), Math.sin(wx.windDir) * Math.max(1, wx.wind * 0.4))
    const set = (c, rgb) => c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
    set(this.top, sky.top)
    set(this.hor, sky.hor)
    if (sky.gain) {
      this.top.multiplyScalar(sky.gain)
      this.hor.multiplyScalar(sky.gain)
    }
    const b = Math.max(0.06, Math.min(1, wx.bright))
    set(u.uSunCol.value, light.moon ? [0.7, 0.8, 1] : sky.sun)
    // sunlit cloud tops take the sun's colour; cores and bases take the sky's
    u.cloudLight.value.setRGB(b, b, b).lerp(u.uSunCol.value, 0.35).multiplyScalar(1.25).lerp(this.hor, 0.2)
    u.cloudDark.value.setRGB(b, b, b).multiplyScalar(0.5).lerp(this.top, 0.3).lerp(this.hor, 0.25)
    u.uSunDir.value.set(light.dir[0], light.dir[1], light.dir[2])
    u.uSunAmt.value = light.moon ? 0 : Math.min(1, Math.max(0, light.elevation * 8 + 0.4))
    u.uMoonAmt.value = light.moon ? Math.min(1, Math.max(0, -light.elevation * 8)) : 0
    for (const o of [this.dome, this.stars]) o.position.copy(camPos)
    this.stars.material.color.setScalar(sky.stars * (1 - wx.cloud * 0.9))
    this.stars.visible = sky.stars > 0.02
  }
}
