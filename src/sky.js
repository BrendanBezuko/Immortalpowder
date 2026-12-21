import * as THREE from 'three'

// Gradient sky dome, sun/moon sprite, stars and a ring of distant peaks. All follow the camera.
export class Sky {
  constructor(scene) {
    this.top = new THREE.Color()
    this.hor = new THREE.Color()
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(380, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, fog: false,
        uniforms: {
          top: { value: this.top }, hor: { value: this.hor },
          cover: { value: 0.1 }, uTime: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0) },
          cloudLight: { value: new THREE.Color(1, 1, 1) }, cloudDark: { value: new THREE.Color(0.6, 0.65, 0.72) },
        },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        // #include is only expanded when it starts a line. Mid-line, the sky shader fails to compile.
        fragmentShader: [
          'uniform vec3 top; uniform vec3 hor; uniform float cover; uniform float uTime; uniform vec2 uWind;',
          'uniform vec3 cloudLight; uniform vec3 cloudDark; varying vec3 vP;',
          'float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }',
          'float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);',
          '  return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y); }',
          'float fbm(vec2 p){ float s=0.0, a=0.5; for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.03; a*=0.5; } return s; }',
          'void main(){',
          '  vec3 d = normalize(vP);',
          '  float t = clamp(pow(max(d.y,0.0),0.5),0.0,1.0);',
          '  vec3 col = mix(hor, top, t);',
          '  vec2 uv = d.xz / (max(d.y,0.0) + 0.22) * 1.4 + uWind * uTime * 0.012;',
          '  float n = fbm(uv);',
          '  float thr = 1.0 - cover * 0.95;',
          '  float c = smoothstep(thr - 0.02, thr + 0.28, n);',
          '  c *= smoothstep(-0.02, 0.12, d.y);',
          '  vec3 cc = mix(cloudDark, cloudLight, smoothstep(0.3, 0.85, n));',
          '  col = mix(col, cc, c * (0.35 + 0.65 * cover));',
          '  gl_FragColor = vec4(col, 1.0);',
          '  #include <colorspace_fragment>',
          '}',
        ].join('\n'),
      })
    )
    this.dome.renderOrder = -10
    this.dome.frustumCulled = false
    scene.add(this.dome)

    const N = 700
    const sp = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      const u = Math.random() * Math.PI * 2, v = Math.acos(Math.random()) // upper hemisphere
      sp.set([360 * Math.sin(v) * Math.cos(u), 360 * Math.cos(v), 360 * Math.sin(v) * Math.sin(u)], i * 3)
    }
    const sg = new THREE.BufferGeometry()
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3))
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 1.8, sizeAttenuation: false, transparent: true, fog: false, depthWrite: false }))
    this.stars.frustumCulled = false
    this.stars.renderOrder = -9
    scene.add(this.stars)

    const cv = document.createElement('canvas')
    cv.width = cv.height = 128
    const cx = cv.getContext('2d')
    const gr = cx.createRadialGradient(64, 64, 0, 64, 64, 64)
    gr.addColorStop(0, 'rgba(255,255,255,1)')
    gr.addColorStop(0.18, 'rgba(255,255,255,1)')
    gr.addColorStop(0.3, 'rgba(255,255,255,0.35)')
    gr.addColorStop(1, 'rgba(255,255,255,0)')
    cx.fillStyle = gr
    cx.fillRect(0, 0, 128, 128)
    this.sun = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), fog: false, depthWrite: false, transparent: true }))
    this.sun.renderOrder = -8
    scene.add(this.sun)

    this.peaksMat = new THREE.MeshBasicMaterial({ fog: false })
    this.peaks = new THREE.Group()
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2 + Math.random() * 0.1
      const h = 50 + Math.random() * 90
      const m = new THREE.Mesh(new THREE.ConeGeometry(40 + Math.random() * 40, h, 6), this.peaksMat)
      m.position.set(Math.cos(a) * 320, h / 2 - 70, Math.sin(a) * 320)
      m.rotation.y = Math.random() * 3
      this.peaks.add(m)
    }
    scene.add(this.peaks)
  }

  update(camPos, sky, light, wx = { cloud: 0.1, bright: 1, wind: 2, time: 0, windDir: 0 }) {
    const u = this.dome.material.uniforms
    u.cover.value = wx.cloud
    u.uTime.value = wx.time
    u.uWind.value.set(Math.cos(wx.windDir) * Math.max(1, wx.wind * 0.4), Math.sin(wx.windDir) * Math.max(1, wx.wind * 0.4))
    const b = Math.max(0.1, Math.min(1, wx.bright))
    u.cloudLight.value.setRGB(b, b * 1.0, b * 1.02).lerp(this.hor, 0.25)
    u.cloudDark.value.copy(u.cloudLight.value).multiplyScalar(0.62)
    const set = (c, rgb) => c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace)
    set(this.top, sky.top)
    set(this.hor, sky.hor)
    for (const o of [this.dome, this.stars, this.peaks]) o.position.copy(camPos)
    this.peaks.position.y = camPos.y - 20
    this.peaksMat.color.copy(this.hor).lerp(this.top, 0.35).multiplyScalar(0.85)
    this.stars.material.opacity = sky.stars
    this.stars.visible = sky.stars > 0.02
    this.sun.position.set(camPos.x + light.dir[0] * 340, camPos.y + light.dir[1] * 340, camPos.z + light.dir[2] * 340)
    set(this.sun.material.color, light.moon ? [0.85, 0.9, 1] : sky.sun)
    this.sun.scale.setScalar(light.moon ? 38 : 70)
    this.sun.material.opacity = light.elevation < -0.05 && !light.moon ? 0 : 1
  }
}
