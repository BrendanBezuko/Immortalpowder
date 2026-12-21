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
        uniforms: { top: { value: this.top }, hor: { value: this.hor } },
        vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'uniform vec3 top; uniform vec3 hor; varying vec3 vP; void main(){ float t = clamp(pow(max(vP.y,0.0),0.5),0.0,1.0); gl_FragColor = vec4(mix(hor, top, t),1.0); #include <colorspace_fragment>\n }',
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

  update(camPos, sky, light) {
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
