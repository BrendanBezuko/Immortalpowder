import * as THREE from 'three'
import { skyTable, clearness, lum, G, AZ, EL } from './atmosphere.js'

// The scattering of atmosphere.js on the graphics card. Sky, fog, far ranges and the reflections in water all read the
// same few values from here, so the air in front of a mountain and the sky behind it are one and the same.
const table = () => {
  const t = new THREE.DataTexture(new Uint16Array(AZ * EL * 4), AZ, EL, THREE.RGBAFormat, THREE.HalfFloatType)
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.needsUpdate = true
  return t
}
const v3 = (...a) => ({ value: new Float32Array(a) }) // plain arrays: three copies vectors per material, but shares these
export const air = {
  uAirHaze: v3(0.5, 0.7, 0.9), // the air's colour at the horizon, away from the sun
  uAirTop: v3(0.1, 0.25, 0.6), // and overhead
  uAirGlow: v3(0, 0, 0), // what dust adds towards the sun
  uAirSun: v3(0, 1, 0), // where the sun is, whether it is up or not
  uAirExt: v3(1, 1, 1), // how fast red, green and blue are lost with distance
}
export const skyAir = { uRay: { value: table() }, uMie: { value: table() }, uAirE: { value: 1 }, uAirAmt: { value: 0 } }

const PHASE = `float airPhase(float mu){ return ${(0.1193662 * (1 - G * G) / (2 + G * G)).toFixed(6)} * (1.0 + mu * mu) / pow(${(1 + G * G).toFixed(4)} - ${(2 * G).toFixed(4)} * mu, 1.5); }`
export const AIR_GLSL = /* glsl */ `
  uniform vec3 uAirHaze; uniform vec3 uAirTop; uniform vec3 uAirGlow; uniform vec3 uAirSun; uniform vec3 uAirExt;
  ${PHASE}
  // light the air itself sends you along a line of sight, mu: how near that is to the sun
  vec3 airlight(float mu){ return uAirHaze + uAirGlow * min(airPhase(mu), 1.6); }
  // the sky as water sees it, in the direction d of the world
  vec3 airSky(vec3 d){ float h = max(d.y, 0.0); return mix(airlight(dot(d, uAirSun)), uAirTop, pow(h, 0.42)); }
  // how much of what is behind the air is lost, per colour, from how much would be in plain fog
  vec3 airLoss(float fog){ return 1.0 - pow(vec3(max(1.0 - fog, 0.0)), uAirExt); }`
// for the sky dome, d: direction, s: the sun's
export const SKY_AIR_GLSL = /* glsl */ `
  uniform sampler2D uRay; uniform sampler2D uMie; uniform float uAirE; uniform float uAirAmt;
  vec3 scattered(vec3 d, vec3 s){
    float mu = clamp(dot(d, s), -1.0, 1.0);
    float az = acos(clamp(dot(d.xz, s.xz) / max(length(d.xz) * length(s.xz), 1e-5), -1.0, 1.0)) / 3.14159265;
    vec2 at = (vec2(az * ${AZ - 1}.0, sqrt(max(d.y, 0.0)) * ${EL - 1}.0) + 0.5) / vec2(${AZ}.0, ${EL}.0);
    return uAirE * (texture2D(uRay, at).rgb * 0.0596831 * (1.0 + mu * mu) + texture2D(uMie, at).rgb * min(airPhase(mu), 4.0));
  }`

// Every built-in material's fog becomes this air. Has to run before any material is compiled.
export function installAir() {
  const C = THREE.ShaderChunk
  C.fog_pars_vertex = C.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth; varying vec3 vFogPos;')
  C.fog_vertex = C.fog_vertex.replace('vFogDepth = - mvPosition.z;', 'vFogDepth = - mvPosition.z; vFogPos = mvPosition.xyz;')
  C.fog_pars_fragment = C.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth; varying vec3 vFogPos;' + AIR_GLSL)
  C.fog_fragment = C.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );', /* glsl */ `
    if (fogFactor > 0.0) {
      vec4 airC = vec4(airlight(dot(normalize(vFogPos), (viewMatrix * vec4(uAirSun, 0.0)).xyz)), 1.0);
      #ifdef TONE_MAPPING
        airC.rgb = toneMapping(airC.rgb);
      #endif
      gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(airC).rgb, airLoss(fogFactor));
    }`)
  for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms?.fogColor) Object.assign(lib.uniforms, air)
}

export class Air {
  constructor() {
    this.at = 9 // the sun's height the table was made for
    this.t = null
    this.haze = new THREE.Color()
    this.sun = new THREE.Color()
    this.amount = 0
  }
  // sunDir: unit, also below the horizon. top, hor: the palette's sky, linear, after the weather has greyed it.
  // want: how bright the sky should come out, as an eye or camera would settle on it
  update(sunDir, wx, top, hor, want) {
    const s = sunDir[1]
    this.amount = clearness(s, wx)
    if (this.amount > 0 && Math.abs(s - this.at) > 0.003) {
      this.at = s
      this.t = skyTable(s, this.t || undefined)
      for (const [u, from] of [[skyAir.uRay, this.t.ray], [skyAir.uMie, this.t.mie]]) {
        const to = u.value.image.data
        for (let i = 0; i < to.length; i++) to[i] = THREE.DataUtils.toHalfFloat(Math.min(from[i], 60000))
        u.value.needsUpdate = true
      }
    }
    const t = this.t, k = this.amount, E = t ? want / Math.max(1e-7, (lum(t.top) + lum(t.hor)) / 2) : 0
    skyAir.uAirE.value = E
    skyAir.uAirAmt.value = k
    const put = (u, i, a, b) => (u.value[i] = a + (b - a) * k)
    const H = [hor.r, hor.g, hor.b], T = [top.r, top.g, top.b]
    for (let i = 0; i < 3; i++) {
      put(air.uAirHaze, i, H[i], t ? t.hor[i] * E : H[i])
      put(air.uAirTop, i, T[i], t ? t.top[i] * E : T[i])
      put(air.uAirGlow, i, 0, t ? t.glow[i] * E * 0.8 : 0)
      put(air.uAirExt, i, 1, [0.8, 1, 1.4][i]) // softened from the real 1 : 2.3 : 5.7, which is for air with no dust in it at all
      air.uAirSun.value[i] = sunDir[i]
    }
    this.haze.fromArray(air.uAirHaze.value)
    if (t) this.sun.fromArray(t.sun)
    return this
  }
  // a flash of lightning lights the air as well
  flash(color, k) {
    this.haze.lerp(color, k).toArray(air.uAirHaze.value)
  }
}
