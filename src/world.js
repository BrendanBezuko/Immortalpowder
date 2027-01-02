import { treeLine } from './dem.js'
import { BAND_CELL, bandFeatureInCell, bandPoint, landingJumps, poleRail } from './elevation.js'
import * as THREE from 'three'
import { heightAt, fbm, smoothstep, bareRock, treesInRect, rocksInRect, plantsInRect, logsInRect } from './terrain.js'
import { plastered, alpineAt } from './alpine.js'
import { makeTree, makeRockGeometry } from './models.js'
import { makeCaveRock, makeCaveIce } from './cavemodel.js'
import { makeFallIce, makeFallRock, FALL_H } from './icefall.js'
import { ROCK_GLSL, NOISE_GLSL } from './rock.js'
import { addRock, addShore } from './rocktex.js'
import { GNARL_GLSL } from './gnarl.js'
import { loadForest } from './forest.js'
import { Water, restOn } from './watermesh.js'
import { Lifts } from './liftmodels.js'
import { Parties } from './partymodel.js'
import { riverAt, lowAt } from './water.js'
import { FORM_H, KIT_H, YOUNG, YOUNG_H } from './trees.js'
import { surfaceAt } from './snow.js'
import { corniceAt } from './relief.js'
import { LEE } from './horns.js'
import { parksOf, schoolPark, SCHOOL, parkDig, combAt } from './park.js'
import { buildParkSnow, layParkSnow } from './parksnow.js'
import { rockBase } from './boulders.js'
import { CUT_PARS, CUT_FIND, CUT_COLOR, CUT_NORMAL, CUT_LIGHT } from './cutshader.js'
import { Roads } from './roadmesh.js'
import { roadAt, stripsNear, ROAD_W } from './roads.js'
import { buildParkMeshes, disposePark } from './parkmodels.js'
import { rockShapeOf, rockTurnOf } from './shapes.js'
import { caveBase } from './solids.js'
import { featurePropsInRect, icefallSize, icefallLook, caveSize, CAVE, fromFeature, turnOf, lakeRadius, lakeAt, SHORE } from './features.js'
import { WAVE_GLSL, seaOf } from './waves.js'
import { STILL_GLSL } from './still.js'
import { StillWater } from './stillmesh.js'

// What a groomer leaves: fine ridges down the hill, the way vSurf.w says, and a low seam where one pass meets the next.
const CORDUROY = /* glsl */ `
  vec2 corduroy(vec2 q, float nf){
    float an = (clamp(vSurf.w, 0.5, 1.0) - 0.5) * 6.28318;
    vec2 d = vec2(cos(an), sin(an));
    float s = dot(q, d), far = fwidth(s);
    float ridge = cos(s * 70.0) * 0.5 * nf * (1.0 - smoothstep(0.02, 0.06, far));
    float m = fract(s / 5.2) - 0.5;
    float seam = -m * exp(-m * m * 900.0) * 9.0 * (1.0 - smoothstep(0.1, 0.5, far));
    return d * (ridge + seam);
  }`
const CHUNK = 40
const SEGS = 32
const WET_SEGS = 48 // and close to a stream, whose bed and banks are finer than the ordinary squares can show
const FAR_SEGS = 20 // chunks past NEAR_RING are coarse: at that distance only the outline matters
const NEAR_RING = 3 // default; phones use fewer full-detail rings
const CAP = 2500
const NEAR_TREES = 80 // metres within which trees have all their boughs

// Snow and rock in one material. Nothing is textured: wind ripples, grain, rock strata and the glitter of
// ice crystals are computed from world position, so there is no tiling and no download.
// Photographs of real snow, as normal maps (Poly Haven, CC0): flat until they have loaded.
const flatN = () => { const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1); t.needsUpdate = true; return t }
const snowSkin = { uSnowN: { value: flatN() }, uDriftN: { value: flatN() } }
if (typeof document !== 'undefined') for (const [key, file] of [['uSnowN', 'snow_n.jpg'], ['uDriftN', 'drift_n.jpg']])
  new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'textures/' + file, (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; snowSkin[key].value = t }, undefined, () => {})
// cut: { map, at } from SnowCut, for the squares near enough to have cuts in them (cutshader.js)
export function snowMaterial(shared, cut = null) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, metalness: 0 })
  if (cut) mat.defines.CUT = ''
  mat.onBeforeCompile = (sh) => {
    for (const k of ['uSparkle', 'uTime', 'uDrift', 'uBlow', 'uClouds']) sh.uniforms[k] = shared[k]
    addRock(sh)
    sh.uniforms.uSnowN = snowSkin.uSnowN
    sh.uniforms.uDriftN = snowSkin.uDriftN
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; attribute vec4 aSurf; varying vec4 vSurf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz; vSurf = aSurf;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec4 vSurf; uniform float uSparkle; uniform float uTime; uniform vec2 uDrift; uniform vec2 uBlow; uniform float uClouds; uniform sampler2D uSnowN; uniform sampler2D uDriftN; float snowM; float iceM; float rockH;' + NOISE_GLSL + ROCK_GLSL + CORDUROY)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        snowM = smoothstep(0.42, 0.72, min(diffuseColor.r, diffuseColor.g));
        iceM = smoothstep(0.16, 0.3, diffuseColor.b - diffuseColor.r) * snowM;
        float wDist = length(vViewPosition);
        rockH = 0.0;
        float bare = max(-vSurf.w, 0.0); // how much of the ground here is rock, not how dark the snow happens to be
        if (bare > 0.02) {
          vec4 rk = rockAt(vWPos, inverseTransformDirection(normalize(vNormal), viewMatrix), wDist);
          // snow lodges in the joints and on the ledges of a face, so where it thins out it breaks along the rock
          float shows = smoothstep(0.3, 0.7, bare + (0.09 - rk.a) * 2.5);
          rockH = rk.a * shows;
          diffuseColor.rgb = mix(mix(max(diffuseColor.rgb, vec3(0.7, 0.74, 0.8)), diffuseColor.rgb, smoothstep(250.0, 700.0, wDist)), mix(rk.rgb, diffuseColor.rgb * rk.rgb * 9.0, 0.35), shows);
          snowM = 1.0 - shows;
        }
        // faint large-scale drifts so open snowfields are not one flat tone
        diffuseColor.rgb *= mix(1.0, 0.94 + 0.08 * wNoiseD(vWPos.xz * 0.07).x, snowM);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.22, iceM);\nroughnessFactor = mix(roughnessFactor, 0.38, vSurf.z * snowM); // wet snow shines')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        {
          float nf = 1.0 - smoothstep(25.0, 110.0, wDist);
          vec2 q = vWPos.xz;
          // wind ripples run across the wind, grain is the soft pillowing of settled powder
          #ifdef LITE
          // phones: the two patterns you notice most, at a third of the noise lookups
          vec2 g = wNoiseD(q * 1.3).yz * (0.09 + 0.1 * vSurf.x + 0.12 * vSurf.z)
                 + wNoiseD(vec2(q.x * 0.8 + q.y * 0.45, q.y * 3.0 - q.x * 1.1)).yz * (0.05 + 0.2 * vSurf.y);
          g = mix(g, corduroy(q, nf), smoothstep(0.2, 0.48, vSurf.w));
          g *= snowM;
          #else
          vec2 g = wNoiseD(vec2(q.x * 0.55 + q.y * 0.25, q.y * 2.2 - q.x * 0.5)).yz * 0.05
                 + wNoiseD(q * 1.3).yz * 0.07 + wNoiseD(q * 5.5).yz * 0.035 * nf;
          // each snow has its own skin: powder pillows, wind crust is carved into sastrugi, slush is pocked,
          // a groomer leaves corduroy
          g += wNoiseD(q * 0.4).yz * 0.14 * vSurf.x;
          g += wNoiseD(vec2(q.x * 0.8 + q.y * 0.45, q.y * 3.6 - q.x * 1.1)).yz * 0.22 * vSurf.y;
          g += wNoiseD(q * 3.3).yz * 0.16 * vSurf.z;
          // and the skin of real snow, photographed: crystals and settled lumps close to, drifts across the slope
          g += ((texture2D(uSnowN, q * 0.31).xy - 0.5) * 0.9 + (texture2D(uSnowN, q * 1.7 + 0.37).xy - 0.5) * 0.45) * nf * (0.45 + 0.55 * vSurf.x);
          g += (texture2D(uDriftN, q * 0.043).xy - 0.5) * (0.5 + 0.5 * vSurf.y);
          g = mix(g, corduroy(q, nf), smoothstep(0.2, 0.48, vSurf.w));
          g *= snowM; // these are the skin of snow; rock has its own
          #endif
          normal = normalize(normal + (viewMatrix * vec4(-g.x, 0.0, -g.y, 0.0)).xyz * (0.35 + 0.65 * nf));
          if (rockH > 0.0) normal = normalize(normal + (viewMatrix * vec4(rockN, 0.0)).xyz * (1.0 - snowM));
        }`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        {
          // glitter: each tiny patch of snow has one crystal facet; it flashes when it mirrors the sun at you
          #if NUM_DIR_LIGHTS > 0 && !defined(LITE)
          vec3 vv = normalize(vViewPosition);
          vec3 hv = normalize(directionalLights[0].direction + vv);
          float sun = dot(reflectedLight.directDiffuse, vec3(0.33));
          float glint = 0.0;
          for (int i = 0; i < 2; i++) {
            float sc = i == 0 ? 95.0 : 34.0;
            vec2 gp = vWPos.xz * sc;
            vec2 cell = floor(gp);
            float pick = step(i == 0 ? 0.93 : 0.975, wHash(cell + 3.7)); // only a few grains are big clean facets
            float dotM = smoothstep(0.32, 0.08, length(fract(gp) - 0.5 + (vec2(wHash(cell), wHash(cell + 9.1)) - 0.5) * 0.4));
            vec3 fn = normalize(vec3(wHash(cell + 1.3), wHash(cell + 5.9) * 0.6 + 0.2, wHash(cell + 8.2)) - vec3(0.5, 0.0, 0.5));
            float fade = 1.0 - smoothstep(i == 0 ? 5.0 : 18.0, i == 0 ? 16.0 : 55.0, wDist);
            glint += pow(max(dot((viewMatrix * vec4(fn, 0.0)).xyz, hv), 0.0), 28.0) * pick * dotM * fade;
          }
          outgoingLight += directionalLights[0].color * glint * 7.0 * uSparkle * snowM * (0.35 + 1.2 * vSurf.x) * (1.0 - 0.8 * vSurf.z) * smoothstep(0.03, 0.2, sun);
          // snow glows a little when you look across it toward the light
          outgoingLight += reflectedLight.directDiffuse * snowM * pow(1.0 - max(dot(normal, vv), 0.0), 4.0) * 0.5;
          #endif
          // the shadows of clouds slide over the mountain
          if (uClouds > 0.01) {
            vec2 cq = vWPos.xz * 0.0021 - uBlow * uTime * 0.018;
            float cn = wNoiseD(cq).x * 0.62 + wNoiseD(cq * 2.7 + 5.0).x * 0.38;
            outgoingLight -= reflectedLight.directDiffuse * 0.8 * uClouds * smoothstep(0.46, 0.6, cn);
          }
          // snow on the move: long snakes of it streaming down the wind, a hand high, over everything (x: how much, y: metres blown)
          if (uDrift.x > 0.01) {
            vec2 sq = vec2(dot(vWPos.xz, uBlow), dot(vWPos.xz, vec2(-uBlow.y, uBlow.x)));
            sq.y += (wNoiseD(vec2(sq.x * 0.05 - uDrift.y * 0.02, sq.y * 0.09)).x - 0.5) * 7.0;
            float sheet = smoothstep(0.3, 0.75, wNoiseD(vec2(sq.x * 0.018 - uDrift.y * 0.011, sq.y * 0.03)).x);
            float snake = wNoiseD(vec2((sq.x - uDrift.y) * 0.085, sq.y * 0.75)).x * 0.6 + wNoiseD(vec2((sq.x - uDrift.y * 1.25) * 0.21, sq.y * 2.3 + 9.0)).x * 0.4;
            float blown = smoothstep(0.42, 0.72, snake) * (0.35 + 0.65 * sheet) * uDrift.x * (1.0 - smoothstep(300.0, 900.0, length(vViewPosition)));
            vec3 lit = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) / max(diffuseColor.rgb, vec3(0.08));
            outgoingLight = mix(outgoingLight * (1.0 - 0.3 * uDrift.x * snowM), min(lit, vec3(1.7)) * 1.12, blown * 0.9);
          }
        }
        #include <opaque_fragment>`)
    if (!cut) return
    sh.uniforms.uCut = cut.map
    sh.uniforms.uCutAt = cut.at
    // everything the snow is made of is worked out where the eye meets it, not on the smooth surface over it
    const main = sh.fragmentShader.indexOf('void main() {')
    sh.fragmentShader = sh.fragmentShader.slice(0, main) + CUT_PARS + '\n' + sh.fragmentShader.slice(main).replace(/vWPos/g, 'gP')
      .replace('#include <color_fragment>', CUT_FIND + '\n#include <color_fragment>\n' + CUT_COLOR)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + CUT_NORMAL)
      .replace('g = mix(g, corduroy(q, nf), smoothstep(0.2, 0.48, vSurf.w));', 'g = mix(g, corduroy(q, nf), smoothstep(0.2, 0.48, vSurf.w)) * (1.0 - 0.85 * max(cutPack, cutHeap));')
      .replace('// snow on the move:', CUT_LIGHT + '\n// snow on the move:')
  }
  return mat
}

// Anything the eye does end up against melts away in the last half metre, rather than being sliced open by the screen.
const MELT_GLSL = /* glsl */ `
  {
    float cd = length(vViewPosition);
    if (cd < 0.9 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) > smoothstep(0.4, 0.9, cd)) discard;
  }`
const melts = (mat) => {
  mat.onBeforeCompile = (sh) => (sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>' + MELT_GLSL))
  return mat
}

// Boulders: the same stone as the cliffs, with snow settled on whatever faces up.
function rockMaterial() {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 })
  mat.onBeforeCompile = (sh) => {
    addRock(sh)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN; varying float vUp;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vUp = position.y;
        vWPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        vWN = mat3(instanceMatrix) * objectNormal;`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vWN; varying float vUp; float rockH; float capM;' + NOISE_GLSL + ROCK_GLSL)
      .replace('#include <color_fragment>', /* glsl */ `
        float wDist = length(vViewPosition);
        vec3 wn = normalize(vWN);
        vec4 rk = rockAt(vWPos * 1.6, wn, wDist);
        // a cap on top, dust on the ledges, and snow banked up around the foot
        capM = smoothstep(0.74, 0.86, wn.y + (rN(vWPos * 3.1) - 0.5) * 0.4 + (rk.a - 0.09) * 0.9);
        capM = max(capM, smoothstep(0.02, -0.12, vUp + (rN(vWPos * 2.2) - 0.5) * 0.3));
        rockH = rk.a * (1.0 - capM) + capM * 0.16;
        diffuseColor.rgb = mix(rk.rgb, vec3(0.86, 0.9, 0.96), capM);` + MELT_GLSL)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(rockN, 0.0)).xyz * 0.9 * (1.0 - capM));')
  }
  return mat
}

// Water ice. The model's colours say how thick and how aerated it is; this lets the sun through it, puts the sky in it at
// a glancing angle, and ripples the surface the way running water leaves it.
function iceMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.17, metalness: 0 })
  mat.onBeforeCompile = (sh) => {
    addRock(sh)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;' + NOISE_GLSL + ROCK_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat milk = rN(vWPos * vec3(1.6, 0.5, 1.6)) * 0.6 + rN(vWPos * vec3(6.0, 2.2, 6.0)) * 0.4;\ndiffuseColor.rgb *= 0.72 + 0.56 * milk;' + MELT_GLSL)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.1, 0.5, smoothstep(0.5, 0.95, diffuseColor.r));')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        float iceD = length(vViewPosition);
        normal = rockBump(normal, -vViewPosition, rN(vWPos * vec3(4.5, 1.5, 4.5)) * 0.09 + rN(vWPos * vec3(13.0, 5.0, 13.0)) * 0.02, 1.0 - smoothstep(18.0, 70.0, iceD));`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        {
          vec3 vv = normalize(vViewPosition);
          float rim = pow(1.0 - clamp(dot(normal, vv), 0.0, 1.0), 4.0);
          #if NUM_HEMI_LIGHTS > 0
            outgoingLight += hemisphereLights[0].skyColor * (rim * 0.22 + 0.05 * diffuseColor.rgb);
          #endif
          #if NUM_DIR_LIGHTS > 0
            vec3 ld = directionalLights[0].direction;
            float through = pow(clamp(dot(-vv, ld), 0.0, 1.0), 3.0) * 0.16 + 0.05 * smoothstep(-1.0, 0.5, dot(normal, ld));
            outgoingLight += directionalLights[0].color * diffuseColor.rgb * through;
          #endif
        }
        #include <opaque_fragment>`)
  }
  return mat
}

// Open lake: dark and clear, waves running before the wind (waves.js), the sky in it at a glancing angle, light glowing
// through the crests, white tops in a gale, and water lapping at its thin, pale edge.
// real: the sea and the lakes of a real mountain, of any shape. It reads its shore from a map (still.js), not off a circle.
function pondMaterial(shared, real = null) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.06, metalness: 0, transparent: true })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime
    sh.uniforms.uSea = shared.uSea
    addShore(sh)
    if (real) Object.assign(sh.uniforms, real)
    const OF = GNARL_GLSL + WAVE_GLSL + (real ? STILL_GLSL + ' uniform vec4 uPatch; uniform float uPatchY;' : '')
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vPond; varying float vHigh; uniform float uTime; uniform float uSea;' + OF)
      .replace('#include <begin_vertex>', real ? /* glsl */ `#include <begin_vertex>
        vWPos = (modelMatrix * vec4(position, 1.0)).xyz; vPond = vec3(0.0); vHigh = 0.0;
        #ifdef PATCH
          vec2 pe = 88.0 - abs(position.xz); // level again at the edge, where it meets the flat sheet
          vec3 wv = waveMove(vWPos.xz, uTime, uSea) * smoothstep(0.3, 6.0, stillIn(vWPos.xz).x) * smoothstep(1.0, 30.0, min(pe.x, pe.y));
          vHigh = wv.y;
          transformed += wv;
        #endif` : /* glsl */ `#include <begin_vertex>
        vWPos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz; float pR = length(instanceMatrix[0].xyz); vPond = vec3(position.xz * pR, pR);
        // they stand highest out in the middle and die away at the shore; vWPos stays where the water was at rest
        vec3 wv = waveMove(vWPos.xz, uTime, uSea) * smoothstep(0.3, 6.0, pR - length(vPond.xy) - lakeEdge(vWPos.xz, pR - 2.0));
        vHigh = wv.y;
        transformed += vec3(wv.x / pR, wv.y, wv.z / pR);`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWPos; varying vec3 vPond; varying float vHigh; uniform float uTime; uniform float uSea;' + NOISE_GLSL + OF)
      .replace('#include <color_fragment>', /* glsl */ `
        ${real ? `
        #ifndef PATCH
          if (vWPos.x > uPatch.x && vWPos.x < uPatch.z && vWPos.z > uPatch.y && vWPos.z < uPatch.w && abs(vWPos.y - uPatchY) < 0.3) discard; // the fine patch is there
        #endif
        vec2 st = stillIn(vWPos.xz); float pIn = st.x, isSea = smoothstep(0.4, 0.6, st.y);`
        : 'float pIn = vPond.z - length(vPond.xy) - lakeEdge(vWPos.xz, vPond.z - 2.0), isSea = 0.0; // 2.0: SHORE'}
        if (pIn < -0.6) discard; // under the bank by then
        float pDeep = smoothstep(0.0, 6.0, pIn);
        diffuseColor.rgb = mix(vec3(0.10, 0.27, 0.28), vec3(0.012, 0.055, 0.085), pDeep);
        diffuseColor.a = mix(0.35, 0.94, smoothstep(-0.4, 3.5, pIn)) + 0.06 * smoothstep(8.0, 25.0, pIn);
        float grown = ${real ? '1.6' : '3.2'} * smoothstep(0.45, 0.75, wNoiseD(vWPos.xz * 0.16 + 5.0).x) * (1.0 - isSea); // ice reaches out in the still corners and is missing elsewhere
        float rim = smoothstep(0.25, -0.1, pIn - grown + 0.8 * gnarl(vWPos.xz * 1.7)) * step(0.05, grown);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.76, 0.82), rim * 0.8);
        diffuseColor.a = max(diffuseColor.a, rim * 0.85);
        float pDist = length(vViewPosition);
        vec3 tilt = waveTilt(vWPos.xz, uTime, uSea, pDist) * (0.25 + 0.75 * smoothstep(0.0, 6.0, pIn)) * (1.0 - rim);
        // white tops where a gale folds the crests over, and a thin line of foam that runs up the shore and slides back
        float froth = wNoiseD(vWPos.xz * 3.1 + uTime * 0.2).x * 0.45 + wNoiseD(vWPos.xz * 8.3 - uTime * 0.3).x * 0.33 + wNoiseD(vWPos.xz * 21.0 + uTime * 0.4).x * 0.22;
        float caps = 0.8 * smoothstep(0.13, 0.26, tilt.z + (froth - 0.5) * 0.16) * smoothstep(0.42, 0.68, froth) * smoothstep(0.8, 1.6, uSea);
        float lap = pIn - 0.45 - 0.35 * sin(uTime * 0.9 + 5.0 * gnarl(vWPos.xz * 0.4));
        float foam = max(caps, smoothstep(0.22, 0.0, abs(lap)) * smoothstep(0.42, 0.62, froth) * 0.55 * min(1.0, uSea * 1.6)) * (1.0 - rim);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.88, 0.91), foam);
        diffuseColor.a = max(diffuseColor.a, foam);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor + 0.05 * min(uSea, 1.0), 0.42, rim), 0.8, foam);')
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        vec2 rip = tilt.xy + (wNoiseD(vWPos.xz * 0.9 + vec2(uTime * 0.5, uTime * 0.32)).yz * 0.05 + wNoiseD(vWPos.xz * 2.7 - vec2(uTime * 0.7, -uTime * 0.4)).yz * 0.035) * (1.0 - rim) / (1.0 + pDist * 0.02);
        normal = normalize((viewMatrix * vec4(normalize(vec3(-rip.x, 1.0, -rip.y)), 0.0)).xyz);`)
      .replace('#include <opaque_fragment>', /* glsl */ `
        {
          vec3 toEye = normalize(cameraPosition - vWPos), wn = normalize(vec3(-rip.x, 1.0, -rip.y));
          float fr = (0.02 + 0.98 * pow(1.0 - clamp(dot(wn, toEye), 0.0, 1.0), 5.0)) * (1.0 - foam);
          #if NUM_DIR_LIGHTS > 0
            // the sun shines through the thin tops of the waves
            vec3 sunW = (vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz;
            outgoingLight += directionalLights[0].color * vec3(0.01, 0.075, 0.07) * smoothstep(0.0, 0.1, vHigh) * pow(clamp(dot(-toEye, sunW) * 0.5 + 0.5, 0.0, 1.0), 3.0) * (1.0 - foam);
          #endif
          outgoingLight = min(outgoingLight, vec3(mix(8.0, 1.0, rim))); // ice is too dull to throw the sun back whole
          vec3 r = reflect(-toEye, wn); r.y = abs(r.y);
          outgoingLight = mix(outgoingLight, airSky(r) * 0.85, fr);
          diffuseColor.a = max(diffuseColor.a, fr);
        }
        #include <opaque_fragment>`)
  }
  return mat
}

// Trees: smooth shaded, dark needles on the underside of snowy boughs, and tops that move in the wind.
function propMaterial(shared) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, side: THREE.DoubleSide })
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = shared.uTime
    sh.uniforms.uWind = shared.uWind
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind; attribute vec2 aBough; varying vec2 vBough;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        vBough = aBough;
        #ifdef USE_INSTANCING
          float ph = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.23;
          float bend = min(position.y * 0.0005, 0.006) * position.y * uWind; // the big ones hardly move
          transformed.x += sin(uTime * 1.1 + ph) * bend + sin(uTime * 3.7 + ph * 2.0 + position.z) * bend * 0.25;
          transformed.z += cos(uTime * 0.9 + ph * 1.3) * bend * 0.6;
          // boughs bend out of your way as you brush past, instead of passing through your head
          vec3 off = (instanceMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;
          float od = length(off), near = 1.9;
          if (aBough.x > 0.0 && od < near) {
            off *= (mix(1.05, near, od / near) / max(od, 0.05) - 1.0) * smoothstep(0.0, 0.25, aBough.x);
            transformed += (transpose(mat3(instanceMatrix)) * off) / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);
          }
        #endif`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBough;' + NOISE_GLSL)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        if (vBough.x > 0.0) {
          // ragged needle tips instead of a clean cut edge, and streaks of twig and shadow along each bough
          float fr = wNoiseD(vec2(vBough.y * 110.0, 1.5)).x * 0.55 + wNoiseD(vec2(vBough.y * 420.0, 7.5)).x * 0.45;
          if (vBough.x > 0.66 + 0.34 * fr) discard;
          diffuseColor.rgb *= 0.62 + 0.7 * wNoiseD(vec2(vBough.y * 520.0, vBough.x * 7.0)).x;
        }
        if (!gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.01, 0.024, 0.014), 0.9);` + MELT_GLSL)
  }
  return mat
}

export class World {
  constructor(scene, cut = null) {
    this.group = new THREE.Group()
    scene.add(this.group)
    this.chunks = new Map()
    this.cfg = null
    this.treeCenter = null
    this.radius = 4 // chunks drawn around the rider
    this.near = NEAR_RING // rings of full-detail chunks
    this.range = 140 // metres of trees and rocks around the rider
    this.shared = { uTime: { value: 0 }, uWind: { value: 2 }, uSparkle: { value: 1 }, uDrift: { value: new THREE.Vector2() }, uBlow: { value: new THREE.Vector2(1, 0) }, uClouds: { value: 0 }, uSea: { value: 0.3 } }
    const mk = (geo, cap = CAP, mat = propMaterial(this.shared)) => {
      const m = new THREE.InstancedMesh(geo, mat, cap)
      m.count = 0
      m.frustumCulled = false
      m.castShadow = true
      m.receiveShadow = true
      this.group.add(m)
      return m
    }
    // each form of tree, grown, young and seen from afar, built when a mountain first has one
    this.kinds = {}
    const bark = propMaterial(this.shared)
    this.kind = (form, size) => {
      const k = form + ' ' + size
      if (!this.kinds[k]) {
        this.kinds[k] = mk(makeTree(form, size), size === 'far' ? 5000 : CAP, bark)
        this.kinds[k].castShadow = size !== 'far' // they stand past the end of the shadows
      }
      return this.kinds[k]
    }
    this.water = new Water(this.group, this.shared)
    this.lifts = new Lifts(this.group)
    this.parties = new Parties(this.group, this.lifts.mat)
    // the free models: until they are here, or if they cannot be had, our own trees stand in for them
    this.sorts = {}
    this.forest = loadForest(this.shared).then((all) => {
      for (const [name, m] of Object.entries(all)) this.sorts[name] = mk(m.geometry, /grass/.test(name) ? 1500 : 700, m.material)
      for (const n of ['grass1', 'grass2', 'bush']) this.sorts[n].castShadow = false
      this.treeCenter = null // put them in
    }).catch((e) => console.warn('tree models', e.message))
    this.roads = new Roads(this.group)
    this.park = new THREE.Group()
    this.group.add(this.park)
    // Natural pole jams at the tree line: leaning trunks and the stumps that hold them up.
    this.poleWood = mk(new THREE.CylinderGeometry(0.16, 0.22, 1, 9), 200, new THREE.MeshStandardMaterial({ color: 0x76563c, roughness: 0.94 }))
    this.poleStumps = mk(new THREE.CylinderGeometry(0.32, 0.43, 1, 9), 100, new THREE.MeshStandardMaterial({ color: 0x5d4837, roughness: 0.96 }))
    // an orange pole at each side of the lip of a big jump, so you see it coming
    this.lipPoles = mk(new THREE.CylinderGeometry(0.05, 0.05, 2.4, 8), 4, new THREE.MeshStandardMaterial({ color: 0xff6a1a, roughness: 0.6 }))
    this.rockMat = rockMaterial()
    this.rocks = [0, 1, 2, 3].map((i) => mk(makeRockGeometry(i), 600, this.rockMat))
    // frozen waterfalls and cave arches: a handful in view at most
    const prop = (geo, mat) => {
      const m = new THREE.InstancedMesh(geo, mat, 24)
      m.count = 0
      m.frustumCulled = false
      m.castShadow = true
      m.receiveShadow = true
      this.group.add(m)
      return m
    }
    this.icefalls = [0, 1, 2].map((kind) => prop(new THREE.BufferGeometry(), iceMaterial()))
    // each takes a good fraction of a second to grow, so that happens one at a time behind the menu
    this.icefalls.forEach((m, kind) => setTimeout(() => (m.geometry = makeFallIce(kind)), 150 + kind * 120))
    this.fallRocks = [0, 1, 2].map((kind) => prop(makeFallRock(kind), this.rockMat)) // the broken face each one runs down
    this.ponds = prop(new THREE.PlaneGeometry(2, 2, 64, 64).rotateX(-Math.PI / 2), pondMaterial(this.shared))
    this.ponds.receiveShadow = true
    this.still = new StillWater(this.group, (u) => pondMaterial(this.shared, u))
    this.caves = prop(makeCaveRock(CAVE.R, CAVE.L), this.rockMat)
    this.caveIce = prop(makeCaveIce(CAVE.R, CAVE.L), iceMaterial())
    this.mat = snowMaterial(this.shared)
    this.cutMat = cut && snowMaterial(this.shared, cut)
    this.cut = cut
    this.tmp = new THREE.Object3D()
    this.color = new THREE.Color()
  }

  // time drives the tree sway, wind its strength, sparkle (0..1) how much direct sun there is to glitter in
  setAtmosphere(time, wind, sparkle) {
    this.shared.uTime.value = time
    this.lifts.animate(time)
    this.shared.uWind.value = wind
    this.shared.uSea.value = seaOf(wind)
    this.shared.uSparkle.value = sparkle
  }

  // how far the detailed world reaches; changing it takes effect on the next rebuild
  // lite swaps in the cheaper snow shader
  setView(radius, range, near = NEAR_RING, lite = false) {
    this.radius = radius
    this.range = range
    this.near = near
    if (lite === 'LITE' in this.mat.defines) return
    for (const m of [this.mat, this.rockMat]) {
      m.defines ||= {}
      if (lite) m.defines.LITE = ''
      else delete m.defines.LITE
      m.needsUpdate = true
    }
  }

  rebuild(cfg) {
    for (const c of this.chunks.values()) this.disposeChunk(c)
    this.chunks.clear()
    this.cfg = cfg
    this.treeCenter = null
    this.water.rebuild(cfg)
    this.still.rebuild(cfg)
    this.lifts.rebuild(cfg)
    this.parties.rebuild(cfg, 'LITE' in (this.mat.defines || {}))
    this.roads.rebuild(cfg)
    this.buildPark(cfg)
  }

  // the training slope never ends, so only the stretches near you are standing
  updateSchool(pz) {
    const at = Math.floor(-pz / SCHOOL.every)
    for (const g of [...this.park.children]) if (Math.abs(g.userData.k - at) > 2) {
      this.park.remove(g)
      disposePark(g)
    }
    for (let k = at - 1; k <= at + 1; k++) if (!this.park.children.some((g) => g.userData.k === k)) {
      const g = this.standPark(schoolPark(k))
      g.userData.k = k
      this.park.add(g)
    }
  }

  buildPark(cfg) {
    for (const g of [...this.park.children]) {
      this.park.remove(g)
      disposePark(g)
    }
    for (const p of parksOf(cfg)) this.park.add(this.standPark(p))
    this.gapAt = this.gapJob = null
  }
  // the road gaps near you, each a small park of its own, stood up one at a time as you come towards them
  updateGaps(px, pz) {
    if (this.gapJob) { // a few ms a frame, or all of it at once if you are nearly there already
      const { p, g, steps } = this.gapJob, until = Math.hypot(p.x0 - px, p.z0 - pz) < 150 ? Infinity : performance.now() + 3
      do {
        const { value, done } = steps.next()
        if (done) { g.add(value); this.park.add(g); this.gapJob = null }
      } while (this.gapJob && performance.now() < until)
      return
    }
    if (this.gapAt && Math.hypot(px - this.gapAt.x, pz - this.gapAt.z) < 25) return
    const near = new Set(stripsNear(px, pz, this.cfg, 420)), have = new Set()
    for (const g of [...this.park.children]) if (g.userData.gap) {
      if (near.has(g.userData.gap)) have.add(g.userData.gap)
      else { this.park.remove(g); disposePark(g) }
    }
    const next = [...near].filter((p) => !have.has(p)).sort((a, b) => Math.hypot(a.x0 - px, a.z0 - pz) - Math.hypot(b.x0 - px, b.z0 - pz))[0]
    if (!next) return void (this.gapAt = { x: px, z: pz })
    const on = (x, z) => heightAt(x, z, this.cfg), g = buildParkMeshes(next, on)
    g.userData.gap = next
    this.gapJob = { p: next, g, steps: layParkSnow(next, this.cfg, this.mat, on) }
  }
  standPark(p) {
    const on = (x, z) => heightAt(x, z, this.cfg), g = buildParkMeshes(p, on)
    g.add(buildParkSnow(p, this.cfg, this.mat, on))
    return g
  }

  disposeChunk(c) {
    this.group.remove(c)
    c.geometry.dispose()
  }

  // One square of terrain. Coarse chunks get a skirt (an extra rim of vertices dropped below the edge) so no
  // gap shows where they meet a finer neighbour.
  // far: { size, drop, skirt } for the bigger squares of the middle distance (mid.js).
  buildChunk(cx, cz, segs = SEGS, far = null) {
    const CHUNK = far ? far.size : 40, drop = far ? far.drop : 0, rimDrop = far ? far.skirt : 4
    const cfg = this.cfg
    const skirt = segs !== SEGS
    const n = segs + 1 + (skirt ? 2 : 0)
    const pos = new Float32Array(n * n * 3)
    const nor = new Float32Array(n * n * 3)
    const col = new Float32Array(n * n * 3)
    const surf = new Float32Array(n * n * 4) // soft, crust, wet, and groomed (above 0) or bare rock (below 0)
    const snow = new THREE.Color(cfg.snowColor)
    const rock = new THREE.Color(0x4f4f52)
    const forest = new THREE.Color(0x4d5a45) // exposed ground below the snow line on real mountains
    const pines = new THREE.Color(0x3b4a40), river = new THREE.Color(0x2b4c58)
    const lakeIce = new THREE.Color(0x3f7fa8), fallIce = new THREE.Color(0x9cc4da)
    const gravel = new THREE.Color(0x4a4a44), moss = new THREE.Color(0x2c3d14)
    const glacierIce = new THREE.Color(0x8fc5df), crevasseIce = new THREE.Color(0x315f91), moraineRock = new THREE.Color(0x625f59)
    const ice = new THREE.Color(0x9cc4ea), crustC = new THREE.Color(0xdcdfe3), slush = new THREE.Color(0xc4d0dc)
    const groundLow = new THREE.Color(0x5a5a42), groundHigh = new THREE.Color(0x6b6a68)
    const tar = new THREE.Color(0x45484e), c = new THREE.Color()
    // every height once, one point past the edge all round: the slope at a point is read off its neighbours
    const step = CHUNK / segs, G = segs + 3, hs = new Float32Array(G * G)
    for (let j = 0; j < G; j++) for (let k = 0; k < G; k++) hs[j * G + k] = heightAt(cx * CHUNK + (k - 1) * step, cz * CHUNK + (j - 1) * step, cfg, far ? (far.size > 200 ? 2 : 1) : 0)
    let i = 0
    for (let j = 0; j < n; j++)
      for (let k = 0; k < n; k++) {
        const kk = skirt ? Math.min(segs, Math.max(0, k - 1)) : k, jj = skirt ? Math.min(segs, Math.max(0, j - 1)) : j
        const rim = skirt && (k === 0 || j === 0 || k === n - 1 || j === n - 1)
        const x = cx * CHUNK + (kk / segs) * CHUNK
        const z = cz * CHUNK + (jj / segs) * CHUNK
        const o = (jj + 1) * G + kk + 1, y = hs[o], gx = (hs[o + 1] - hs[o - 1]) / (2 * step), gz = (hs[o + G] - hs[o - G]) / (2 * step)
        const il = 1 / Math.hypot(gx, 1, gz)
        pos.set([x, (rim ? y - rimDrop : y) - drop - (far ? 0 : parkDig(x, z, cfg, step * 1.45) * (step > 1.5 ? 1.9 : 1)), z], i)
                nor.set([-gx * il, il, -gz * il], i)
        const sf = surfaceAt(x, z, gx, gz, cfg, 0, y)
        const edge = far || sf.groomed ? null : corniceAt(x, z, cfg)
        const steep = sf.groomed ? 0 : (1 - 0.97 * (edge?.on ?? 0)) * bareRock(gx, gz) * (1 - 0.85 * plastered(x, z, cfg)) // the wall of a pipe is cut snow, not rock
        c.copy(snow)
        surf.set([(1 - sf.hard) * sf.depth, sf.crust, sf.wet > 0.5 ? 1 : 0, sf.groomed ? 0.5 + 0.499 * combAt(x, z, cfg) : sf.water ? 0 : -Math.max(steep, Math.min(1, Math.max(0, (0.34 - sf.depth) / 0.26)) * 0.9)], (i / 3) * 4)
        const stripe = 1
        if (sf.hard > 0.62) c.lerp(ice, Math.min(1, (sf.hard - 0.6) / 0.3) * 0.6)
        if (sf.crust > 0.15) c.lerp(crustC, Math.min(1, sf.crust) * 0.45)
        if (sf.wet > 0.5) c.lerp(slush, 0.4)
        if (sf.water) c.lerp(sf.fall ? fallIce : lakeIce, 0.78 + 0.2 * Math.sin(x * 0.9 + z * 0.4) * Math.cos(z * 1.1)) // water ice: dark, clear, wind-swept
        if (sf.depth < 0.34) c.lerp(cfg.dem && y > treeLine(cfg) ? groundHigh : groundLow, Math.min(1, (0.34 - sf.depth) / 0.26) * 0.9)
        if (cfg.dem && !sf.onLake) {
          const low = Math.min(1, Math.max(0, (treeLine(cfg) - 500 - y) / 600))
          c.lerp(forest, low * 0.55 * (0.6 + (far ? 0 : 0.4 * Math.sin(x * 0.11) * Math.cos(z * 0.13))))
        }
        if (far && far.size > 200 && !cfg.resort?.on(x, z) && !sf.pond && !sf.water && !sf.onLake) {
          // too far for trees one by one: the forest is a tone, and the runs show as cuts through it
          const room = cfg.dem ? Math.min(1, Math.max(0, (treeLine(cfg) - y) / 500)) : 1 - 0.93 * alpineAt(x, z, cfg)
          if (room > 0.05 && steep < 0.5) surf[(i / 3) * 4 + 3] = 0 // thin snow under trees is not bare rock
          const low = lowAt(x, z, y, Math.hypot(gx, gz), cfg)
          c.lerp(pines, Math.min(0.74, cfg.treeDensity * 2.2) * Math.min(1, room * 1.6) * (1 + 0.25 * low.dense) * (1 - 0.8 * low.meadow) * (0.8 + 0.2 * Math.sin(x * 0.013) * Math.cos(z * 0.017)))
        }
        if (!sf.water) c.lerp(rock, steep)
        if (edge) { // the lip of a cornice leans out over its own face, which no height map can do, and the face is blue with shade
          const out = Math.min(2.6, 0.5 * edge.H) * edge.on * Math.min(1, Math.max(0, (edge.d + 6) / 5.5)) * Math.min(1, Math.max(0, (LEE - edge.d) / (LEE - 0.4)))
          pos[i] += edge.ex * out
          pos[i + 2] += edge.ez * out
          if (edge.d > 0) c.lerp(ice, 0.22 * edge.on)
        }
        if (!far) {
          // by the water: wet stones in its bed and along its edge, and moss on the banks that stand over it
          const r = riverAt(x, z, cfg)
          if (sf.pond) { const l = lakeAt(x, z, cfg); if (l) { const inn = l.R + SHORE - l.d; pos[i + 1] -= 0.6 * Math.min(1, Math.max(0, inn / 5)) + (l.real ? Math.min(2.5, Math.max(0, inn - 3) * 0.2) : 0) } } // room for the troughs of the waves
          if (sf.river || sf.pond) { c.copy(gravel); surf[(i / 3) * 4 + 3] = -0.95 }
          else if (r && r.d < r.w + 9) c.lerp(moss, 0.85 * Math.max(steep, Math.min(1, Math.max(0, (0.34 - sf.depth) / 0.26))) * Math.min(1, (r.w + 9 - r.d) / 5) * (0.55 + 0.45 * Math.sin(x * 1.7) * Math.cos(z * 1.3)))
        }
        if (far && sf.pond) { c.setRGB(0.02, 0.06, 0.08); surf[(i / 3) * 4 + 3] = 0; pos[i + 1] -= 2.5 } // the water itself is laid over it (stillmesh.js)
        else if (far) {
          // squares too wide to show a stream's bed still show the water in it
          const r = riverAt(x, z, cfg)
          if (r && r.d < r.w + step * 0.35 && !(cfg.resort?.on(x, z) > 0.1)) { c.lerp(river, Math.min(0.85, r.w / (step * 0.5))); surf[(i / 3) * 4 + 3] = 0 }
        }
        const band = sf.band
        if (band && !sf.pond && !sf.river) {
          const si = (i / 3) * 4
          if (band.glacier > 0) {
            c.lerp(snow, 0.85 * band.glacier)
            surf[si] *= 1 - 0.8 * band.glacier
            surf[si + 1] *= 1 - 0.8 * band.glacier
            surf[si + 3] *= 1 - 0.85 * band.glacier
          }
          if (band.ice > 0) {
            c.lerp(glacierIce, 0.88 * band.ice)
            c.lerp(crevasseIce, 0.9 * Math.sqrt(band.crevasse))
            surf[si] *= 1 - band.ice
            surf[si + 1] *= 1 - band.ice
            surf[si + 3] *= 1 - band.ice
          }
          if (band.moraine > 0) {
            const m = Math.min(1, Math.max(0, (band.moraine - 0.3) / 0.6)) * (0.35 + 0.65 * smoothstep(0.42, 0.6, fbm(x * 0.13, z * 0.13, cfg.seed + 1430, 2))) // rubble with snow lying in it
            c.lerp(moraineRock, 0.8 * m)
            surf[si + 3] = Math.min(surf[si + 3], -0.8 * m)
          }
          if (band.basin > 0) c.lerp(snow, 0.65 * band.basin)
          if (band.creek > 0) {
            c.lerp(fallIce, 0.8 * band.creek)
            surf[si + 3] *= 1 - band.creek
          }
          if (band.jump) {
            const m = Math.min(1, (band.smooth - 0.5) * 3)
            c.lerp(snow, m)
            surf[si + 1] *= 1 - m
            surf[si + 3] *= 1 - m
          }
        }
        if (step > 1.5) { const q = roadAt(x, z, cfg, ROAD_W + step * 0.3); if (q && q.m > 0.5 && q.road.kind !== 2) { c.lerp(tar, 0.8); surf[(i / 3) * 4 + 3] = 0 } } // from far off it is a dark line across the hill
        const v = (0.95 + 0.05 * Math.sin(x * 0.7) * Math.cos(z * 0.9)) * stripe
        col.set([c.r * v, c.g * v, c.b * v], i)
        i += 3
      }
    const idx = []
    for (let j = 0; j < n - 1; j++)
      for (let k = 0; k < n - 1; k++) {
        const a = j * n + k, b = a + 1, d = a + n, e = d + 1
        // split the square along its flatter diagonal, or a cliff that crosses the grid at an angle comes out as saw teeth
        if (Math.abs(pos[a * 3 + 1] - pos[e * 3 + 1]) < Math.abs(pos[b * 3 + 1] - pos[d * 3 + 1])) idx.push(a, d, e, a, e, b)
        else idx.push(a, d, b, b, d, e)
      }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4))
    g.setIndex(idx)
    g.computeBoundingSphere()
    const mesh = new THREE.Mesh(g, far ? far.mat : this.mat)
    mesh.receiveShadow = !far // shadows end long before these begin
    mesh.userData.segs = segs
    this.group.add(mesh)
    return mesh
  }

  // The squares that reach into the picture of the cuts look down into it; the others need not.
  cutNear() {
    if (!this.cutMat) return
    const { x, y, z: R, w } = this.cut.at.value, on = w > 0 && !('LITE' in (this.mat.defines || {}))
    for (const [key, ch] of this.chunks) {
      const [cx, cz] = key.split(',')
      ch.material = on && Math.abs(cx * CHUNK + CHUNK / 2 - x) < CHUNK / 2 + R && Math.abs(cz * CHUNK + CHUNK / 2 - y) < CHUNK / 2 + R ? this.cutMat : this.mat
    }
    for (const g of this.park.children) for (const s of g.children) if (s.userData.skin) for (const m of s.children) {
      const b = m.geometry.boundingSphere
      m.material = on && Math.hypot(b.center.x - x, b.center.z - y) < b.radius + R * 1.42 ? this.cutMat : this.mat
    }
  }

  // is there a stream or its banks in this square
  wetChunk(cx, cz) {
    const r = riverAt((cx + 0.5) * CHUNK, (cz + 0.5) * CHUNK, this.cfg)
    return !!r && r.d - r.w < 32
  }

  update(px, pz, budget = 3) {
    if (this.cfg.school) this.updateSchool(pz)
    else this.updateGaps(px, pz)
    this.roads.update(px, pz)
    this.water.update(px, pz)
    this.still.update(px, pz)
    this.water.near.value.set((Math.floor(px / CHUNK) - this.radius) * CHUNK, (Math.floor(pz / CHUNK) - this.radius) * CHUNK, (Math.floor(px / CHUNK) + this.radius + 1) * CHUNK, (Math.floor(pz / CHUNK) + this.radius + 1) * CHUNK)
    this.lifts.update(px, pz)
    const R = this.radius
    const pcx = Math.floor(px / CHUNK), pcz = Math.floor(pz / CHUNK)
    const want = []
    for (let dz = -R; dz <= R; dz++)
      for (let dx = -R; dx <= R; dx++) want.push([pcx + dx, pcz + dz, dx * dx + dz * dz, Math.max(Math.abs(dx), Math.abs(dz))])
    want.sort((a, b) => a[2] - b[2])
    let built = 0
    const began = performance.now(), late = () => budget < Infinity && built > 0 && performance.now() - began > 6 // ms: the rest can wait for the next frame
    for (const [cx, cz, , ring] of want) {
      const key = cx + ',' + cz
      const have = this.chunks.get(key)
      // one ring of slack before a chunk swaps detail level, so riding along a boundary doesn't rebuild every frame
      const wet = this.near > 1 && ring <= (have?.userData.segs === WET_SEGS ? 2 : 1) && this.wetChunk(cx, cz)
      const segs = wet ? WET_SEGS : have && have.userData.segs !== WET_SEGS ? (ring <= this.near ? SEGS : ring > this.near + 1 ? FAR_SEGS : have.userData.segs) : ring <= this.near ? SEGS : FAR_SEGS
      if (have && have.userData.segs === segs) continue
      if (built >= budget || late()) continue
      if (have) this.disposeChunk(have)
      this.chunks.set(key, this.buildChunk(cx, cz, segs))
      built += segs === WET_SEGS ? 3 : segs === SEGS ? 1 : 0.2
    }
    for (const [key, ch] of this.chunks) {
      const [cx, cz] = key.split(',').map(Number)
      if (Math.abs(cx - pcx) > R + 1 || Math.abs(cz - pcz) > R + 1) {
        this.disposeChunk(ch)
        this.chunks.delete(key)
      }
    }
    if (!this.treeCenter || Math.hypot(px - this.treeCenter.x, pz - this.treeCenter.z) > this.range * 0.16) this.refreshProps(px, pz)
  }

  // Which ordinary model stands for a tree, how tall that is, and what it is stretched by besides (for megaforest.js).
  stand(t) {
    const young = t.h < YOUNG && t.form !== 'juhyo', bent = t.form === 'gnarl'
    return { kind: bent ? 'pine' : t.form, size: young ? 'young' : 'far', tall: young ? YOUNG_H : FORM_H[t.form], k: bent && !young ? FORM_H.gnarl / FORM_H.pine : 1 }
  }
  kitMatrix(t) {
    const o = this.tmp, s = t.h / KIT_H[t.look]
    o.position.set(t.x, t.y, t.z); o.scale.set(s * t.w, s, s * t.w); o.rotation.set(0, t.x * 3.1, 0); o.updateMatrix()
    return Float32Array.from(o.matrix.elements)
  }
  setDetail(on, anisotropy) { // finer grain on the rock near you, and sharper snow and rock at a slant
    for (const slot of Object.values(snowSkin)) if (slot.value && slot.value.isTexture) slot.value.anisotropy = anisotropy || 4
    for (const m of [this.mat, this.cutMat, this.rockMat]) {
      if (!m || !!on === ('ULTRA_DETAIL' in (m.defines || {}))) continue
      m.defines ||= {}
      if (on) m.defines.ULTRA_DETAIL = ''
      else delete m.defines.ULTRA_DETAIL
      m.needsUpdate = true
    }
  }
  refreshProps(px, pz) {
    const RANGE = this.range
    this.treeCenter = { x: px, z: pz }
    const o = this.tmp
    const trees = this.treeless ? [] : treesInRect(px - RANGE, pz - RANGE, px + RANGE, pz + RANGE, this.cfg), used = new Map() // (treeless: megaforest.js draws them)
    const stand = (m, matrix) => {
      const n = used.get(m) || 0
      if (!m || n >= m.instanceMatrix.count) return false
      m.setMatrixAt(n, matrix)
      used.set(m, n + 1)
      return true
    }
    for (const t of trees) {
      const near = Math.max(Math.abs(t.x - px), Math.abs(t.z - pz)) < NEAR_TREES, young = t.h < YOUNG && t.form !== 'juhyo'
      const model = near && t.look ? this.sorts[t.look] : null, tall = model ? KIT_H[t.look] : young ? YOUNG_H : FORM_H[t.form], s = t.h / tall
      o.position.set(t.x, heightAt(t.x, t.z, this.cfg) - 0.2, t.z)
      o.scale.set(s * t.w, s, s * t.w)
      o.rotation.set(0, t.x * 3.1, 0)
      o.updateMatrix()
      if (model && stand(model, o.matrix)) continue
      const form = t.form === 'gnarl' ? 'pine' : t.form
      if (t.form === 'gnarl') { o.scale.multiplyScalar(young ? 1 : FORM_H.gnarl / FORM_H.pine); o.updateMatrix() }
      stand(this.kind(form, young ? 'young' : near ? 'old' : 'far'), o.matrix)
    }
    if (this.sorts.grass1) {
      const P = Math.min(RANGE, 85)
      for (const q of plantsInRect(px - P, pz - P, px + P, pz + P, this.cfg)) {
        o.position.set(q.x, heightAt(q.x, q.z, this.cfg) - 0.06, q.z)
        o.scale.setScalar(q.s)
        o.rotation.set(0, q.x * 5.7, 0)
        o.updateMatrix()
        stand(q.young ? this.kind(q.young === 'gnarl' ? 'pine' : q.young, 'young') : this.sorts[q.look], o.matrix)
      }
      const G = Math.min(RANGE, 150)
      for (const l of logsInRect(px - G, pz - G, px + G, pz + G, this.cfg)) {
        // a trunk lies along the ground it fell on, most of it above the snow on one side
        const g = (x, z) => heightAt(x, z, this.cfg), lie = l.half ? restOn(l.x, l.z, l.dx, l.dz, l.half * 0.95, g) : null
        o.position.set(l.x, !lie || l.look === 'stump' ? g(l.x, l.z) - 0.35 : lie.y + (l.look === 'log' ? -0.12 : 0.02 * l.s), l.z)
        o.scale.setScalar(l.s)
        o.rotation.set(0, -Math.atan2(l.dz, l.dx), lie ? Math.atan(lie.tilt) : 0, 'YXZ')
        o.updateMatrix()
        stand(this.sorts[l.look], o.matrix)
      }
      o.rotation.order = 'XYZ'
    }
    for (const m of [...Object.values(this.kinds), ...Object.values(this.sorts)]) {
      m.count = used.get(m) || 0
      m.instanceMatrix.needsUpdate = true
    }
    const rocks = rocksInRect(px - RANGE, pz - RANGE, px + RANGE, pz + RANGE, this.cfg)
    const nr = [0, 0, 0, 0]
    for (const r of rocks) {
      const pick = rockShapeOf(r)
      if (nr[pick] >= 600) continue
      o.position.set(r.x, rockBase(r, this.cfg), r.z)
      o.scale.setScalar(r.s)
      o.rotation.set(0, rockTurnOf(r), 0)
      o.updateMatrix()
      this.rocks[pick].setMatrixAt(nr[pick]++, o.matrix)
    }
    this.rocks.forEach((m, i) => {
      m.count = nr[i]
      m.instanceMatrix.needsUpdate = true
    })
    let nPole = 0
    const cfg = this.cfg
    if (cfg.dem && !cfg.school && (cfg.features ?? 0) > 0) {
      const P = Math.min(RANGE, 200), dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
      for (let ix = Math.floor((px - P) / BAND_CELL); ix <= Math.floor((px + P) / BAND_CELL); ix++)
        for (let iz = Math.floor((pz - P) / BAND_CELL); iz <= Math.floor((pz + P) / BAND_CELL); iz++) {
          const f = bandFeatureInCell(ix, iz, cfg)
          if (!f?.pole || nPole >= 100) continue
          const r = poleRail(f, cfg, (x, z) => heightAt(x, z, cfg)), A = r.pts[0], B = r.pts[r.pts.length - 1]
          dir.set(B.x - A.x, B.y - A.y, B.z - A.z)
          const len = dir.length()
          o.position.set((A.x + B.x) / 2, (A.y + B.y) / 2 - 0.16, (A.z + B.z) / 2)
          o.quaternion.setFromUnitVectors(up, dir.normalize())
          o.scale.set(1, len, 1)
          o.updateMatrix()
          this.poleWood.setMatrixAt(nPole, o.matrix)
          const ground = heightAt(B.x, B.z, cfg), tall = Math.max(0.4, B.y - ground + 0.25)
          o.position.set(B.x, ground - 0.4 + tall / 2, B.z)
          o.quaternion.identity()
          o.scale.set(1, tall, 1)
          o.updateMatrix()
          this.poleStumps.setMatrixAt(nPole++, o.matrix)
        }
      o.rotation.set(0, 0, 0)
    }
    let nLip = 0
    for (const j of landingJumps(cfg)) for (const side of [-5.6, 5.6]) {
      const q = bandPoint(j, j.lip, side)
      o.position.set(q.x, heightAt(q.x, q.z, cfg) + 1, q.z)
      o.scale.set(1, 1, 1)
      o.updateMatrix()
      this.lipPoles.setMatrixAt(nLip++, o.matrix)
    }
    this.lipPoles.count = nLip
    this.lipPoles.instanceMatrix.needsUpdate = true
    this.poleWood.count = this.poleStumps.count = nPole
    this.poleWood.instanceMatrix.needsUpdate = this.poleStumps.instanceMatrix.needsUpdate = true
    let nCave = 0
    const nIce = [0, 0, 0], tint = new THREE.Color()
    let nPond = 0
    for (const f of featurePropsInRect(px - RANGE, pz - RANGE, px + RANGE, pz + RANGE, this.cfg)) {
      o.rotation.set(0, 0, 0)
      if (f.type === 'lake') { // open water: dark, still and shining
        if (nPond >= 24) continue
        const R = lakeRadius(f, this.cfg) + SHORE
        o.position.set(f.cx, heightAt(f.cx, f.cz, this.cfg) + 0.08, f.cz)
        o.scale.set(R, 1, R)
        o.updateMatrix()
        this.ponds.setMatrixAt(nPond++, o.matrix)
        continue
      }
      const look = f.type === 'icefall' ? icefallLook(f) : null
      if (look && nIce[look.kind] < 24) {
        const { W } = icefallSize(f), k = W / 9.5
        const a = fromFeature(f, 0, 1.6), b = fromFeature(f, 0, -3.2), at = fromFeature(f, 0, 0.3)
        const top = heightAt(a.x, a.z, this.cfg), foot = heightAt(b.x, b.z, this.cfg)
        o.position.set(at.x, top, at.z)
        o.rotation.y = turnOf(f) + Math.PI // the unit model hangs toward +z; it has to hang down the hill
        o.scale.set(k, Math.max(2, top - foot) / FALL_H, k)
        o.updateMatrix()
        this.icefalls[look.kind].setColorAt(nIce[look.kind], tint.setRGB(...look.tint))
        o.position.y -= o.scale.y * FALL_H // the rock model is measured from its foot
        o.updateMatrix()
        this.fallRocks[look.kind].setMatrixAt(nIce[look.kind], o.matrix)
        o.position.y += o.scale.y * FALL_H
        o.updateMatrix()
        this.icefalls[look.kind].setMatrixAt(nIce[look.kind]++, o.matrix)
      } else if (f.type === 'cave' && nCave < 24) {
        // leaned along the slope it stands on: upright walls, a floor and ceiling that follow the gully
        const base = caveBase(f, this.cfg)
        o.position.set(f.cx, base.y, f.cz)
        o.rotation.y = turnOf(f)
        const k = caveSize(f)
        o.scale.set(k.sx, k.sy, k.sz)
        o.updateMatrix()
        o.matrix.elements[9] = base.grade * k.sz // leaned along its own length, whichever way that lies
        this.caveIce.setColorAt(nCave, tint.setRGB(1, 1, 1).lerp(new THREE.Color(0.6, 0.85, 1.25), k.ice * 0.8)) // some are nearly all ice
        this.caves.setMatrixAt(nCave, o.matrix)
        this.caveIce.setMatrixAt(nCave++, o.matrix)
      }
    }
    this.icefalls.forEach((m, i) => { m.count = nIce[i]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true })
    this.fallRocks.forEach((m, i) => { m.count = nIce[i]; m.instanceMatrix.needsUpdate = true })
    this.caves.count = this.caveIce.count = nCave
    this.caveIce.instanceMatrix.needsUpdate = true
    this.ponds.count = nPond
    this.ponds.instanceMatrix.needsUpdate = true
    this.caves.instanceMatrix.needsUpdate = true
    if (this.caveIce.instanceColor) this.caveIce.instanceColor.needsUpdate = true
  }
}
