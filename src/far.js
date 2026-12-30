import * as THREE from 'three'
import { demHeight, treeLine } from './dem.js'
import { panoramaHeight } from './terrain.js'
import { hazeLength } from './mid.js'
import { air, AIR_GLSL } from './air.js'
import { stillOf, frozenOf } from './still.js'

// Distant terrain. On a real mountain: a coarse mesh of the whole downloaded elevation area, so the real
// ridgelines around the pick are on the horizon. On a generated mountain: a ring of procedural ranges around the
// rider. Own haze shader (scene fog would hide it at normal fog distances).
const VERT = /* glsl */ `
  varying vec3 vN; varying vec3 vW; varying vec3 vL; varying float vSlope;
  attribute vec2 aStill; varying vec2 vStill; // open water, snow on ice
  void main() {
    vStill = aStill;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz; vL = position; vN = normal; vSlope = 1.0 - normal.y;
    gl_Position = projectionMatrix * viewMatrix * w;
  }`
const FRAG = /* glsl */ `
  uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uSkyCol;
  uniform float uDensity; uniform float uTree; uniform float uSnowLine; uniform float uValley;
  uniform vec4 uHole;
  varying vec3 vN; varying vec3 vW; varying vec3 vL; varying float vSlope; varying vec2 vStill;${AIR_GLSL}
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
  float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
    return mix(mix(hash(i),hash(i+vec2(1.0,0.0)),f.x), mix(hash(i+vec2(0.0,1.0)),hash(i+vec2(1.0,1.0)),f.x), f.y); }
  void main() {
    if (vW.x > uHole.x && vW.x < uHole.z && vW.z > uHole.y && vW.z < uHole.w) discard; // the middle distance is there
    vec3 n = normalize(vN);
    float n1 = noise(vL.xz * 0.0045) * 0.6 + noise(vL.xz * 0.019) * 0.4;
    float n2 = noise(vL.xz * 0.05 + 40.0);
    float slope = vSlope + (n1 - 0.5) * 0.22;
    float h = vL.y + (n1 - 0.5) * 260.0;
    // snow holds on everything but steep faces; gullies and ledges keep streaks of it
    float snow = smoothstep(uSnowLine - 160.0, uSnowLine + 160.0, h) * (1.0 - smoothstep(0.38, 0.72, slope - n2 * 0.12));
    vec3 rock = mix(vec3(0.105, 0.1, 0.1), vec3(0.2, 0.185, 0.17), n2) * (0.75 + 0.5 * n1);
    vec3 albedo = mix(rock, vec3(0.9, 0.93, 0.97), snow);
    // snow-dusted forest on the lower, gentler slopes
    float forest = (1.0 - smoothstep(uTree - 220.0, uTree + 80.0, h)) * (1.0 - smoothstep(0.3, 0.62, slope)) * smoothstep(0.25, 0.5, n1 * 0.6 + n2 * 0.5);
    albedo = mix(albedo, mix(vec3(0.03, 0.05, 0.04), vec3(0.75, 0.8, 0.86), 0.22 + 0.3 * n2 * snow), forest * 0.9);
    float wet = smoothstep(0.35, 0.65, vStill.x), ice = smoothstep(0.35, 0.65, vStill.y);
    albedo = mix(mix(albedo, vec3(0.86, 0.9, 0.95), ice), vec3(0.012, 0.055, 0.085), wet); // no forest on a lake
    n = normalize(mix(n, vec3(0.0, 1.0, 0.0), max(wet, ice)));
    float diff = max(dot(n, normalize(uSun)), 0.0);
    vec3 lit = albedo * (uSkyCol * (0.55 + 0.45 * n.y) + uSunCol * diff);
    if (wet > 0.0) { // the sky in it
      vec3 eye = normalize(cameraPosition - vW), up = vec3(0.0, 1.0, 0.0), r = reflect(-eye, up);
      lit = mix(lit, airSky(vec3(r.x, abs(r.y), r.z)) * 0.85, wet * (0.02 + 0.7 * pow(1.0 - clamp(eye.y, 0.0, 1.0), 5.0)));
    }
    float d = distance(vW, cameraPosition);
    float haze = 1.0 - exp(-d * uDensity);
    // haze pools in the valleys below the rider
    haze = max(haze, smoothstep(0.0, -uValley, vW.y - cameraPosition.y) * 0.97);
    // blue goes first and comes back as the air's own light: near ranges blue, far ones pale, golden towards a low sun
    gl_FragColor = vec4(mix(lit, airlight(dot(normalize(vW - cameraPosition), uAirSun)), airLoss(clamp(haze, 0.0, 0.985))), 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`

// Ring of procedural ranges, in polar rows that get coarser with distance.
function panoramaGeometry(seed) {
  const A = 384, R = 80, r0 = 620, r1 = 13000
  const pos = new Float32Array(A * (R + 1) * 3)
  for (let k = 0; k <= R; k++) {
    const r = r0 * Math.pow(r1 / r0, k / R)
    for (let i = 0; i < A; i++) {
      const a = (i / A) * Math.PI * 2
      const x = Math.cos(a) * r, z = Math.sin(a) * r
      pos.set([x, panoramaHeight(x, z, seed), z], (k * A + i) * 3)
    }
  }
  const idx = []
  for (let k = 0; k < R; k++)
    for (let i = 0; i < A; i++) {
      const a = k * A + i, b = k * A + ((i + 1) % A)
      idx.push(a, b, a + A, b, b + A, a + A)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// How much of the ground at each point is open water, and how much snow on a frozen lake.
function stillness(dem, cfg, pos) {
  const s = stillOf(dem), n = dem.size, out = new Float32Array((pos.length / 3) * 2), own = dem === cfg.dem
  if (!s.none) for (let k = 0; k < pos.length / 3; k++) {
    const i = Math.round(pos[k * 3] / dem.res + dem.px0), j = Math.round(pos[k * 3 + 2] / dem.res + dem.pz0), o = j * n + i
    if (i < 0 || j < 0 || i >= n || j >= n || !s.who[o]) continue
    out[k * 2 + ((own ? frozenOf(s.who[o], cfg) : s.lakes[s.who[o]].frozen) ? 1 : 0)] = Math.min(1, Math.max(0, 0.5 + s.dist[o] / (dem.res * 1.5)))
  }
  return new THREE.BufferAttribute(out, 2)
}

function demGeometry(cfg) {
  const dem = cfg.dem
  const N = 256, span = dem.size - 2 // pixels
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
  g.setAttribute('aStill', stillness(dem, cfg, pos))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

// The country beyond: rows of points round the pick, closer together near it. Real height, like the mountain in front.
function wideGeometry(cfg) {
  const A = 512, R = 110, r0 = 3000, w = cfg.dem.wide, r1 = (w.size / 2 - 130) * w.res
  const pos = new Float32Array(A * (R + 1) * 3), idx = []
  for (let k = 0; k <= R; k++) {
    const r = r0 * Math.pow(r1 / r0, k / R)
    for (let i = 0; i < A; i++) {
      const a = (i / A) * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r
      pos.set([x, demHeight(w, x, z) * (cfg.relief ?? 1) - 45 - r * r * 6.7e-8, z], (k * A + i) * 3) // the earth curves away under it
      if (k === R) continue
      const p = k * A + i, q = k * A + ((i + 1) % A)
      idx.push(p, q, p + A, q, q + A, p + A)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('aStill', stillness(w, cfg, pos))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

export class FarTerrain {
  constructor(scene) {
    this.scene = scene
    this.mesh = null
    this.follow = false
    this.wide = null // real ranges beyond the mountain's own map
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, fog: false,
      uniforms: {
        ...air, uSun: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
        uSunCol: { value: new THREE.Color(1, 1, 1) }, uSkyCol: { value: new THREE.Color(0.3, 0.4, 0.5) },
        uDensity: { value: 1 / 9000 }, uTree: { value: 1800 }, uSnowLine: { value: 2400 }, uValley: { value: 4000 }, uHole: { value: new THREE.Vector4() },
      },
    })
  }

  get wideMat() {
    if (this._wide) return this._wide
    const m = this.mat.clone(), u = this.mat.uniforms
    for (const k of [...Object.keys(air), 'uSun', 'uSunCol', 'uSkyCol', 'uDensity', 'uValley']) m.uniforms[k] = u[k] // lit and hazed as one
    m.uniforms.uHole = { value: new THREE.Vector4() }
    return (this._wide = m)
  }

  rebuild(cfg) {
    if (this.mesh) {
      this.scene.remove(this.mesh)
      this.mesh.geometry.dispose()
      this.mesh = null
    }
    if (this.wide) {
      this.scene.remove(this.wide)
      this.wide.geometry.dispose()
      this.wide = null
    }
    const u = this.mat.uniforms
    this.follow = !cfg.dem
    if (cfg.dem) {
      u.uTree.value = treeLine(cfg)
      u.uSnowLine.value = treeLine(cfg) - 700 // winter: snow reaches well below the tree line
      u.uValley.value = 5000
    } else {
      // heights are relative to the rider: forested valley sides below, white alpine above
      u.uTree.value = 240
      u.uSnowLine.value = -900
      u.uValley.value = 330
    }
    this.mesh = new THREE.Mesh(cfg.dem ? demGeometry(cfg) : panoramaGeometry(cfg.seed), this.mat)
    this.mesh.frustumCulled = false
    this.scene.add(this.mesh)
    if (!cfg.dem?.wide) return
    // cut away where the mountain itself is mapped in detail
    const d = cfg.dem, w = this.wideMat.uniforms, in_ = 60
    w.uHole.value.set((in_ - d.px0) * d.res, (in_ - d.pz0) * d.res, (d.size - in_ - d.px0) * d.res, (d.size - in_ - d.pz0) * d.res)
    w.uTree.value = u.uTree.value
    w.uSnowLine.value = u.uSnowLine.value - 400
    this.wide = new THREE.Mesh(wideGeometry(cfg), this.wideMat)
    this.wide.frustumCulled = false
    this.scene.add(this.wide)
  }

  // the air's colours come from air.js. fogFar: weather visibility, sun: direction, sunCol/skyCol: light reaching the slopes
  update(camPos, fogFar, sunDir, sunCol, skyCol) {
    if (!this.mesh) return
    const u = this.mat.uniforms
    // the ring travels with the rider, like the far side of a valley that never gets closer
    if (this.follow) this.mesh.position.set(camPos.x, camPos.y, camPos.z)
    u.uDensity.value = 1 / hazeLength(fogFar)
    u.uSun.value.copy(sunDir)
    u.uSunCol.value.copy(sunCol)
    u.uSkyCol.value.copy(skyCol)
  }

  get active() {
    return !!this.mesh
  }
}
