import * as THREE from 'three'
import { air, skyAir, AIR_GLSL, SKY_AIR_GLSL } from './air.js'
import { CLOUD_MAP_GLSL } from './clouds.js'

// Sky dome: scattered sunlight (air.js), sun disc, moon, and two cloud layers that are lit from
// the sun's side (bright rims, darker cores). Stars are points. Everything follows the camera.
const FRAG = /* glsl */ `
  uniform vec3 top; uniform vec3 hor; uniform float cover; uniform float uTime; uniform vec2 uWind;
  uniform vec3 cloudLight; uniform vec3 cloudDark; uniform vec3 uSunDir; uniform vec3 uSunCol;
  uniform float uSunAmt; uniform float uMoonAmt; uniform float uAurora; uniform float uFlash; uniform vec4 uBolt; uniform float uFork; uniform float uDust; uniform float uDark;
  varying vec3 vP;${AIR_GLSL}${SKY_AIR_GLSL}${CLOUD_MAP_GLSL}
  uniform sampler2D uCloudA; uniform sampler2D uCloudB; uniform float uCloudMix; uniform float uVol;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y); }
  float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p=p*2.03+vec2(17.0,5.0); a*=0.5; } return s; }
  // one sheet of northern lights: a ribbon that folds back on itself, ragged and rayed, green at the foot and violet above
  vec3 aurora(vec3 d, float seed){
    float lift = max(d.y, 0.02);
    vec2 q = vec2(d.x, -d.z) / (lift + 0.12); // they hang in the north
    float fold = q.y + 0.9 * sin(q.x * 0.55 + uTime * 0.045 + seed) + 0.45 * sin(q.x * 1.3 - uTime * 0.07 + seed * 2.0) + (noise(q * 0.7 + seed) - 0.5) * 1.1;
    float off = 1.5 + seed * 1.1 - fold; // up the sky is towards us
    float sheet = exp(-pow(max(off, 0.0) * 1.1, 2.0)) * smoothstep(-0.16, 0.0, off); // sharp below, trailing off above
    float rays = 0.45 + 0.55 * noise(vec2(q.x * 7.0 + seed * 9.0 + uTime * 0.25, uTime * 0.12));
    float patches = smoothstep(0.25, 0.7, noise(vec2(q.x * 0.5 - uTime * 0.03, seed * 7.0)));
    vec3 tone = mix(vec3(0.10, 1.0, 0.45), vec3(0.42, 0.16, 0.85), smoothstep(0.05, 1.1, off));
    return tone * sheet * rays * patches * smoothstep(0.04, 0.22, d.y);
  }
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
    // by day, in clear air, the real thing: sunlight followed through the atmosphere (the gradient is for night and cloud)
    if (uAirAmt > 0.0) {
      col = mix(col, scattered(d, uAirSun), uAirAmt);
      halo = mix(halo, uSunCol * pow(mu, 400.0) * 0.8, uAirAmt);
    }

    // ice in the air bends the light: a ring round the sun, a bright dog either side of it, a pillar through it
    if (uDust > 0.01) {
      vec3 s = normalize(uSunDir);
      float ang = acos(clamp(dot(d, s), -1.0, 1.0)), level = exp(-pow((d.y - s.y) * 16.0, 2.0));
      float ring = exp(-pow((ang - 0.384) * (ang < 0.384 ? 70.0 : 22.0), 2.0));
      vec3 hue = mix(vec3(1.0, 0.45, 0.25), mix(vec3(1.0, 0.95, 0.6), vec3(0.65, 0.8, 1.0), smoothstep(0.39, 0.43, ang)), smoothstep(0.365, 0.39, ang));
      halo += uSunCol * uDust * (hue * ring * (0.22 + 1.5 * level) + vec3(0.3) * exp(-pow(length(d.xz - s.xz * (length(d.xz) / max(length(s.xz), 0.001))) * 26.0, 2.0)) * smoothstep(0.6, 0.0, ang));
    }
    if (uAurora > 0.01) col += (aurora(d, 0.3) + aurora(d, 1.7) * 0.7) * uAurora * 0.6;

    float n = 0.5, c = 0.0, cAmt = 0.0; vec3 cc = vec3(0.0);
    if (uVol > 0.5) { // the deep ones (clouds.js)
      vec4 v = mix(texture2D(uCloudA, cloudAt(d)), texture2D(uCloudB, cloudAt(d)), uCloudMix);
      cAmt = v.a; cc = v.rgb / max(v.a, 0.001);
    } else {
    // flat ones: a slow main deck plus finer detail moving a little faster
    vec2 uv = d.xz / (h + 0.2) * 1.25 + uWind * uTime * 0.012;
    n = fbm(uv) * 0.74 + fbm(uv * 2.9 + uWind * uTime * 0.02 + 31.0) * 0.26;
    float thr = 1.0 - cover * 0.97;
    c = smoothstep(thr - 0.03, thr + 0.3, n) * smoothstep(-0.01, 0.13, d.y);
    // how much cloud sits between this point and the sun: thin toward the sun = bright rim
    float toward = fbm(uv + normalize(uSunDir.xz + vec2(0.0001)) * 0.22) * 0.74 + 0.13;
    float lit = clamp(0.55 + (n - toward) * 3.2, 0.0, 1.0);
    cc = mix(cloudDark, cloudLight, lit * (1.0 - 0.45 * smoothstep(thr + 0.15, thr + 0.6, n)));
    // a storm's cloud hangs: bruised dark bellies with ragged paler seams between them
    if (uDark > 0.01) {
      float belly = fbm(uv * 0.55 + 9.0) * 0.72 + noise(uv * 2.6 - uWind * uTime * 0.03) * 0.28;
      cc = mix(cc, cc * mix(vec3(0.1, 0.12, 0.145), vec3(0.62, 0.66, 0.68), smoothstep(0.34, 0.7, belly)), uDark);
    }
    cc += uSunCol * (1.0 - uDark) * pow(mu, 8.0) * 0.5 * (1.0 - c * 0.8); // silver lining near the sun
    cAmt = c * (0.4 + 0.6 * cover);
    }

    float sunDisc = smoothstep(0.99972, 0.99988, mu) * uSunAmt;
    float moonDisc = smoothstep(0.99955, 0.99975, mu) * uMoonAmt;
    col += halo * (uSunAmt + uMoonAmt * 0.25) * (1.0 - cAmt * 0.7);
    col += (uSunCol * sunDisc * 26.0 + vec3(0.8, 0.86, 1.0) * moonDisc * 1.6) * (1.0 - cAmt);
    // lightning lights the cloud up from inside, most where it struck
    if (uFlash > 0.01) {
      float by = pow(max(dot(normalize(d.xz + 1e-4), uBolt.xy), 0.0), 5.0) * smoothstep(0.95, 0.1, d.y);
      cc += vec3(0.75, 0.82, 1.0) * uFlash * (0.25 + 1.9 * by) * (0.5 + n);
    }
    col = mix(col, cc, cAmt);
    if (uFlash > 0.01 && uFork > 0.5 && dot(d.xz, uBolt.xy) > 0.0) { // and the bolt itself, forking down to the ridge
      float x = dot(d.xz, vec2(-uBolt.y, uBolt.x)), y = d.y, seed = uBolt.z;
      float path = (noise(vec2(y * 9.0, seed)) - 0.5) * 0.16 + (noise(vec2(y * 34.0, seed + 3.0)) - 0.5) * 0.045;
      float fork = path + max(0.24 - y, 0.0) * 0.55 * (noise(vec2(y * 20.0, seed + 8.0)) - 0.15);
      float line = exp(-abs(x - path) * uBolt.w) + 0.45 * exp(-abs(x - fork) * uBolt.w * 1.6) * step(y, 0.24);
      col += vec3(0.8, 0.86, 1.0) * uFlash * smoothstep(0.5, 0.38, y) * (line * 6.0 + 0.35 * exp(-abs(x - path) * 14.0));
    }
    // the last few degrees melt into the haze colour so fogged terrain meets the sky without a seam
    col = mix(col, airlight(dot(d, uAirSun)) + halo * 0.35 * uSunAmt * (1.0 - uAirAmt), smoothstep(0.07, 0.0, d.y) * 0.85);
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

export class Sky {
  constructor(scene, clouds) {
    this.top = new THREE.Color()
    this.hor = new THREE.Color()
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(380, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
        uniforms: {
          ...air, ...skyAir, ...clouds.out,
          top: { value: this.top }, hor: { value: this.hor },
          cover: { value: 0.1 }, uTime: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) },
          cloudLight: { value: new THREE.Color(1, 1, 1) }, cloudDark: { value: new THREE.Color(0.6, 0.65, 0.72) },
          uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) }, uSunCol: { value: new THREE.Color(1, 1, 1) },
          uSunAmt: { value: 1 }, uMoonAmt: { value: 0 }, uAurora: { value: 0 }, uFlash: { value: 0 }, uBolt: { value: new THREE.Vector4(1, 0, 0, 200) }, uDust: { value: 0 }, uFork: { value: 1 }, uDark: { value: 0 },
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

  // sun: { dir, color, amount } of the scattered sky (air.js), haze: the air's colour at the horizon
  update(camPos, sky, light, sun, wx = { cloud: 0.1, bright: 1, wind: 2, time: 0, windDir: 0 }) {
    const u = this.dome.material.uniforms
    u.cover.value = wx.cloud
    u.uTime.value = wx.time
    u.uAurora.value = (wx.aurora || 0) * sky.stars
    u.uDust.value = (wx.dust || 0) * (light.moon ? 0.25 : 1)
    u.uFlash.value = wx.flash || 0
    u.uDark.value = wx.dark || 0
    u.uFork.value = wx.bolt?.sheet ? 0 : 1
    if (wx.bolt) u.uBolt.value.set(Math.cos(wx.bolt.dir), Math.sin(wx.bolt.dir), wx.bolt.seed, 130 + wx.bolt.far * 0.08)
    u.uWind.value.set(Math.cos(wx.windDir) * Math.max(1, wx.wind * 0.4), Math.sin(wx.windDir) * Math.max(1, wx.wind * 0.4))
    const set = (c, rgb) => c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
    set(this.top, sky.top)
    set(this.hor, sky.hor)
    if (sky.gain) {
      this.top.multiplyScalar(sky.gain)
      this.hor.multiplyScalar(sky.gain)
    }
    this.hor.copy(sun.haze)
    const b = Math.max(0.06, Math.min(1, wx.bright))
    set(u.uSunCol.value, light.moon ? [0.7, 0.8, 1] : sky.sun)
    if (!light.moon) u.uSunCol.value.lerp(sun.sun, sun.amount * 0.7)
    // sunlit cloud tops take the sun's colour; cores and bases take the sky's
    u.cloudLight.value.setRGB(b, b, b).lerp(u.uSunCol.value, 0.35).multiplyScalar(1.25).lerp(this.hor, 0.2)
    u.cloudDark.value.setRGB(b, b, b).multiplyScalar(0.5).lerp(this.top, 0.3).lerp(this.hor, 0.25)
    u.uSunDir.value.fromArray(light.moon ? light.dir : air.uAirSun.value)
    u.uSunAmt.value = light.moon ? 0 : Math.min(1, Math.max(0, light.elevation * 8 + 0.4))
    u.uMoonAmt.value = light.moon ? Math.min(1, Math.max(0, -light.elevation * 8)) : 0
    for (const o of [this.dome, this.stars]) o.position.copy(camPos)
    this.stars.material.color.setScalar(sky.stars * (1 - wx.cloud * 0.9))
    this.stars.visible = sky.stars > 0.02
  }
}
