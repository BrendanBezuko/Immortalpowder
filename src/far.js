import * as THREE from 'three'
import { demHeight } from './dem.js'

// Distant terrain for real-mountain mode: a coarse mesh of the whole downloaded elevation area, so the real
// ridgelines around the pick are on the horizon. Own haze shader (scene fog would hide it at normal fog distances).
const VERT = /* glsl */ `
  varying vec3 vN; varying vec3 vW; varying float vH; varying float vSlope;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz; vN = normalize(normalMatrix * normal); vH = position.y; vSlope = 1.0 - normal.y;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`
const FRAG = /* glsl */ `
  uniform vec3 uHaze; uniform vec3 uSun; uniform float uLight; uniform float uDensity; uniform float uTree; uniform float uSnowLine;
  varying vec3 vN; varying vec3 vW; varying float vH; varying float vSlope;
  void main() {
    vec3 n = normalize(vN);
    float snow = smoothstep(uSnowLine - 120.0, uSnowLine + 120.0, vH) * (1.0 - smoothstep(0.35, 0.75, vSlope));
    vec3 forest = vec3(0.13, 0.19, 0.14);
    vec3 rock = vec3(0.36, 0.34, 0.33);
    vec3 ground = mix(forest, rock, smoothstep(uTree - 200.0, uTree + 150.0, vH));
    ground = mix(ground, rock, smoothstep(0.3, 0.7, vSlope));
    vec3 albedo = mix(ground, vec3(0.93, 0.96, 1.0), snow);
    float diff = max(dot(n, normalize(uSun)), 0.0);
    vec3 lit = albedo * (0.35 + 0.85 * diff) * uLight;
    float d = distance(vW, cameraPosition);
    float haze = 1.0 - exp(-d * uDensity);
    gl_FragColor = vec4(mix(lit, uHaze, clamp(haze, 0.0, 0.97)), 1.0);
    #include <colorspace_fragment>
  }`

export class FarTerrain {
  constructor(scene) {
    this.scene = scene
    this.mesh = null
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, fog: false,
      uniforms: {
        uHaze: { value: new THREE.Color(0xbcd8f2) }, uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
        uLight: { value: 1 }, uDensity: { value: 1 / 9000 }, uTree: { value: 1800 }, uSnowLine: { value: 2400 },
      },
    })
  }

  rebuild(cfg) {
    if (this.mesh) {
      this.scene.remove(this.mesh)
      this.mesh.geometry.dispose()
      this.mesh = null
    }
    const dem = cfg.dem
    if (!dem) return
    const N = 192, span = (dem.size - 2) // pixels
    const pos = new Float32Array((N + 1) * (N + 1) * 3)
    const idx = []
    for (let j = 0; j <= N; j++)
      for (let i = 0; i <= N; i++) {
        const px = 1 + (i / N) * span, pz = 1 + (j / N) * span
        const x = (px - dem.px0) * dem.res, z = (pz - dem.pz0) * dem.res
        const o = (j * (N + 1) + i) * 3
        pos[o] = x
        pos[o + 1] = demHeight(dem, x, z) * (cfg.relief ?? 1) - 6 // sits under the detailed chunks near you
        pos[o + 2] = z
      }
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i
        idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setIndex(idx)
    g.computeVertexNormals()
    this.mat.uniforms.uTree.value = dem.treeline
    this.mat.uniforms.uSnowLine.value = dem.treeline + 450
    this.mesh = new THREE.Mesh(g, this.mat)
    this.mesh.frustumCulled = false
    this.scene.add(this.mesh)
  }

  // haze: horizon colour, vis: visibility distance (from weather fog far), sun: direction, light: 0..1.4
  update(hazeColor, fogFar, sunDir, light) {
    const u = this.mat.uniforms
    u.uHaze.value.copy(hazeColor)
    u.uDensity.value = 1 / Math.min(14000, Math.max(1800, fogFar * 28))
    u.uSun.value.copy(sunDir)
    u.uLight.value = light
  }

  get active() {
    return !!this.mesh
  }
}
