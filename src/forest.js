import * as THREE from 'three'
import { makeFallenTree } from './deadfall.js'
// Tree, log and plant models from free packs (CC0; see docs/references.md), packed by scripts/build-trees.mjs. The shapes are
// theirs; bark, needles, grass and the snow lying on them are coloured here so that they belong with the rest.

const NOISE = /* glsl */ `
  float fHash(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float fNoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(fHash(i), fHash(i+vec3(1,0,0)), f.x), mix(fHash(i+vec3(0,1,0)), fHash(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(fHash(i+vec3(0,0,1)), fHash(i+vec3(1,0,1)), f.x), mix(fHash(i+vec3(0,1,1)), fHash(i+vec3(1,1,1)), f.x), f.y), f.z); }`
const LOOK = {
  // wood that lies on the ground: grain along it, moss down its flanks, snow over everything that faces up
  fallen: `vec3 base = mix(vec3(0.05, 0.04, 0.033), vec3(0.21, 0.17, 0.135), fNoise(vec3(vL.x * 1.3, vL.y * 9.0, vL.z * 9.0)));
    base *= 0.6 + 0.8 * fNoise(vL * 17.0);
    base = mix(base, vec3(0.06, 0.1, 0.03) * (0.6 + 0.9 * fNoise(vL * 23.0)), 0.8 * smoothstep(0.55, 0.72, fNoise(vL * 2.3 + 7.0)) * smoothstep(-0.6, 0.1, vN.y));
    float snowy = smoothstep(0.12, 0.5, vN.y + (fNoise(vL * 3.1) - 0.5) * 0.5);`,
  wood: `vec3 base = mix(vec3(0.06, 0.048, 0.04), vec3(0.2, 0.17, 0.145), fNoise(vec3(vL.x * 7.0, vL.y * 1.3, vL.z * 7.0)));
    base *= 0.6 + 0.8 * fNoise(vL * 19.0);
    float snowy = smoothstep(0.45, 0.8, vN.y + (fNoise(vL * 3.0) - 0.5) * 0.5);`,
  needles: `vec3 base = mix(vec3(0.012, 0.034, 0.018), vec3(0.05, 0.1, 0.05), fNoise(vL * 6.0) * (0.35 + 0.65 * smoothstep(-0.4, 0.8, vN.y)));
    float snowy = smoothstep(0.42, 0.78, vN.y * 0.8 + (fNoise(vL * 2.1) - 0.5) * 1.1 + 0.02);`,
  leaves: `vec3 base = mix(vec3(0.05, 0.035, 0.022), vec3(0.17, 0.115, 0.06), fNoise(vL * 9.0));
    float snowy = smoothstep(0.25, 0.6, vN.y + (fNoise(vL * 4.0) - 0.5) * 0.8);`,
  grass: `vec3 base = mix(vec3(0.2, 0.14, 0.065), vec3(0.52, 0.4, 0.2), clamp(vL.y * 1.3, 0.0, 1.0)) * (0.8 + 0.4 * fNoise(vL * 9.0));
    float snowy = smoothstep(0.16, 0.05, vL.y);`,
}
function material(kind, shared, map) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0, side: kind === 'wood' || kind === 'fallen' ? THREE.FrontSide : THREE.DoubleSide })
  if (map) Object.assign(mat, { map, alphaTest: 0.45 })
  const sway = kind === 'fallen' ? '0.0' : kind === 'grass' ? '0.045 * position.y * position.y' : 'position.y * position.y * 0.0005'
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime
    sh.uniforms.uWind = shared.uWind
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind; varying vec3 vL; varying vec3 vN;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vL = position;
        vN = normal;
        #ifdef USE_INSTANCING
          vN = normalize(mat3(instanceMatrix) * normal);
          float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23, bend = ${sway} * uWind;
          transformed.x += sin(uTime * ${kind === 'grass' ? '2.3' : '1.1'} + ph) * bend + sin(uTime * 3.7 + ph * 2.0 + position.z) * bend * 0.25;
          transformed.z += cos(uTime * 0.9 + ph * 1.3) * bend * 0.6;
        #endif`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vL; varying vec3 vN;' + NOISE)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        ${LOOK[kind]}
        diffuseColor.rgb = mix(base, vec3(0.86, 0.9, 0.96), snowy);
        float cd = length(vViewPosition);
        if (cd < 1.6 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) > smoothstep(0.7, 1.6, cd)) discard;`)
  }
  mat.customProgramCacheKey = () => 'forest-' + kind
  return mat
}

// Loads them all: { name: { geometry, material: [..] } }
export async function loadForest(shared, base = import.meta.env.BASE_URL + 'models/') {
  const got = async (f) => { const r = await fetch(base + f); if (!r.ok) throw new Error(f + ' ' + r.status); return r }
  const tex = async (f) => { const t = await new THREE.TextureLoader().loadAsync(base + f); t.flipY = false; return t }
  const [index, bin, needles, leaves] = await Promise.all([got('forest.json').then((r) => r.json()), got('forest.bin').then((r) => r.arrayBuffer()), tex('needles.png'), tex('leaves.png')])
  const mats = { wood: material('wood', shared), needles: material('needles', shared, needles), leaves: material('leaves', shared, leaves), grass: material('grass', shared), fallen: material('fallen', shared) }
  const out = {}
  for (const [name, parts] of Object.entries(index)) out[name] = { geometry: unpackParts(parts, bin), material: parts.map((p) => mats[name === 'log' || name === 'stump' ? 'fallen' : p.kind]) }
  const snow = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.86, 0.9, 0.96), roughness: 0.85, metalness: 0, side: THREE.DoubleSide })
  out.fallen = { geometry: makeFallenTree(true, 1), material: [mats.fallen, snow] }
  out.snapped = { geometry: makeFallenTree(false, 2), material: [mats.fallen, snow] }
  return out
}
// One geometry from the packed parts, with a group for each material.
export function unpackParts(parts, bin) {
  const n = parts.reduce((s, p) => s + p.n, 0), pos = new Float32Array(n * 3), nor = new Int8Array(n * 3), uv = new Float32Array(n * 2), idx = [], g = new THREE.BufferGeometry()
  let o = 0
  parts.forEach((p, k) => {
    const q = new Int16Array(bin, p.pos, p.n * 3)
    for (let i = 0; i < q.length; i++) pos[o * 3 + i] = q[i] * p.unit
    nor.set(new Int8Array(bin, p.nor, p.n * 3), o * 3)
    if (p.uv !== undefined) uv.set(new Float32Array(bin, p.uv, p.n * 2), o * 2)
    g.addGroup(idx.length, p.i, k)
    for (const i of new Uint16Array(bin, p.idx, p.i)) idx.push(i + o)
    o += p.n
  })
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  return g
}
