import * as THREE from 'three'
import './style.css'
import { DEFAULTS, loadConfig, saveConfig, isPhone } from './config.js'
import { heightAt, gradAt, bareRock, treesInRect } from './terrain.js'
import { bouldersAt } from './boulders.js'
import { roofAt, floorAt, floorGrad } from './roofs.js'
import { plastered } from './alpine.js'
import { MiniMap, insideDem } from './mini.js'
import { pickSnow } from './pick.js'
import { setTileCache } from './tiles.js'
import { stuckTick, wayOut } from './escape.js'
import { openWater } from './water.js'
import { createPlayer, clearSpot, stepPlayer, corkAxisOf, STOP_YAW, WALK_ENTER, grindName } from './physics.js'
import { scoreLanding, scoreButter, scoreGrind, scorePark, airCallout, speedInk } from './scoring.js'
import { GRABS } from './tricks.js'
import { World, snowMaterial } from './world.js'
import { MegaForest } from './megaforest.js'
import { setRockAnisotropy } from './rocktex.js'
import { Crew } from './crew.js'
import { DevMode } from './devmode.js'
import { Sound } from './audio.js'
import { Powder } from './particles.js'
import { Snowfall } from './snowfall.js'
import { CloudSea } from './cloudsea.js'
import { Front } from './front.js'
import { inCave } from './features.js'
import { nearestParty } from './party.js'
import { BPM } from './partymodel.js'
import { Weather, TYPES, gustAt, inSea, stormNow } from './weather.js'
import { FarTerrain } from './far.js'
import { MidTerrain, fogFor } from './mid.js'
import { turnHead } from './view.js'
import { buildSettings, buildQuick } from './settings.js'
import { KIND_LABEL, CONDITIONS, snowFx, trackShape } from './snow.js'
import { PRESETS } from './places.js'
import { fallLine, steepFor, RunWatch, RUN_WORD } from './resort.js'
import { parksOf, parkTop, parkOutline, pipeAt } from './park.js'
import { Music, STATION_OPTIONS } from './music.js'
import { boardTexture } from './gear.js'
import { boardGeo } from './models.js'
import { makeBoard, makeFirstPersonRig, makeHollowGeometry, makeContactShadow, flexAt, flexTilt, PRESS_FLAT, PRESS_RISE } from './models.js'
import { Sky } from './sky.js'
import { skyAt, lightDir, sunDir, clock } from './daynight.js'
import { Air, installAir } from './air.js'
import { swellAt } from './waves.js'
import { lakeAt, SHORE } from './features.js'
import { readPad, rumble } from './gamepad.js'
import { setupMap } from './map.js'
import { Tracks, SnowCut, heapOf, heapShare, cutDepth } from './tracks.js'
import { Post } from './post.js'
import { Clouds } from './clouds.js'
import { gradeFor } from './grade.js'
import { seatOf } from './seat.js'
import { Wake } from './wakemesh.js'
import { startTumble, stepTumble } from './tumble.js'
import { qualityOf } from './quality.js'
import { Garage } from './garage.js'
import { Touch, mergePads } from './touch.js'
import { windLabel } from './wind.js'
import { KeyHelp } from './keyhelp.js'
import { GrabList, fillGrabMenu } from './grabmenu.js'
import { Goals, rankOf } from './goals.js'
import { School, SCHOOL_CFG } from './school.js'
import { SchoolPanel } from './schoolpanel.js'

const cfg = loadConfig()
cfg.dem = null // set when a real mountain is chosen
cfg.resort = null // its real runs and lifts (resort.js)
cfg.place = null // the marked place it belongs to, with its terrain parks
const $ = (id) => document.getElementById(id)
const EYE = 1.3

// ---------- renderer / scene ----------
installAir() // before anything is drawn
const airNow = new Air()
const canvas = $('game')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping // filmic roll-off: bright snow keeps its shape instead of clipping to white
const scene = new THREE.Scene()
scene.fog = new THREE.Fog(0xbcd8f2, 40, 135)
const camera = new THREE.PerspectiveCamera(cfg.fov, 1, 0.1, 600)
camera.rotation.order = 'YXZ'
scene.add(camera)
const hemi = new THREE.HemisphereLight(0xdfeeff, 0x8aa0bf, 1.5)
scene.add(hemi)
const sun = new THREE.DirectionalLight(0xfff3e0, 2.2)
sun.castShadow = true
Object.assign(sun.shadow.camera, { near: 1, far: 360 }) // size and reach come from the graphics level, see setShadows
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.5
scene.add(sun, sun.target)
const lamp = new THREE.SpotLight(0xfff2d0, 0, 90, 0.7, 0.5, 1.2)
const lampTarget = new THREE.Object3D()
lampTarget.position.set(0, -0.4, -10)
camera.add(lamp, lampTarget)
lamp.target = lampTarget

const boardMat = new THREE.MeshStandardMaterial({ roughness: 0.32, map: boardTexture() }) // glossy topsheet, with its graphics
const accentMat = new THREE.MeshStandardMaterial({ roughness: 0.4 })
const adriftMat = new THREE.MeshStandardMaterial({ roughness: 0.32, map: boardMat.map }), adrift = makeBoard(adriftMat, new THREE.MeshStandardMaterial({ roughness: 0.4 })) // the board you let go of in the water
adrift.visible = false
scene.add(adrift)
const { rig, board, hands, mitts } = makeFirstPersonRig(boardMat, accentMat)
rig.position.set(0, -EYE + 0.2, -2.1)
camera.add(rig, hands)
// The first-person rig always draws over the snow (never clipped by bumps ahead of you): its depth is squeezed
// into the front sliver of the depth range, so it still sorts correctly against itself.
// And whatever of it is under the surface is hidden by it: that part is painted as snow (or water), with a broken edge.
// plane: the surface in the camera's frame, and how far off; look: how ragged, how much snow lies on the deck, 1 on water, wetness
const seatU = { uSeatPlane: { value: new THREE.Vector4(0, 1, 0, 9) }, uSeatCol: { value: new THREE.Color() }, uSeatLook: { value: new THREE.Vector4() }, uSeatEnds: { value: new THREE.Vector2() }, uSeatCut: { value: new THREE.Vector2(9, 9) } } // uSeatEnds: how much more snow there is over its nose and its tail, m; uSeatCut: how far out along each the snow closes over it, m
const seated = (sh) => {
  Object.assign(sh.uniforms, seatU)
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSeatP;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeatP = position;')
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vSeatP; uniform vec4 uSeatPlane; uniform vec3 uSeatCol; uniform vec4 uSeatLook; uniform vec2 uSeatEnds; uniform vec2 uSeatCut; float seatC;
      float sH(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float sN(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(sH(i), sH(i+vec3(1,0,0)), f.x), mix(sH(i+vec3(0,1,0)), sH(i+vec3(1,1,0)), f.x), f.y),
                   mix(mix(sH(i+vec3(0,0,1)), sH(i+vec3(1,0,1)), f.x), mix(sH(i+vec3(0,1,1)), sH(i+vec3(1,1,1)), f.x), f.y), f.z); }`)
    .replace('#include <color_fragment>', `#include <color_fragment>
      {
        float up = dot(uSeatPlane.xyz, -vViewPosition) + uSeatPlane.w; // metres above the surface
        up -= uSeatEnds.x * pow(smoothstep(0.0, 0.75, -vSeatP.z), 1.5) + uSeatEnds.y * pow(smoothstep(0.0, 0.75, vSeatP.z), 1.5);
        float n1 = sN(vSeatP * 17.0), n2 = sN(vSeatP * 49.0 + 7.0), n = n1 * 0.65 + n2 * 0.35;
        float line = up - (n - 0.5) * uSeatLook.x * 2.0;
        seatC = smoothstep(0.007, -0.007, line);
        if (line < 0.0 && abs(vSeatP.z) + (n - 0.5) * 0.12 > (vSeatP.z < 0.0 ? uSeatCut.x : uSeatCut.y)) discard; // under the snow: what you see there is the snow
        // snow lying on what faces up: thickest near the surface, in clumps
        float flatOn = smoothstep(0.55, 0.9, abs(dot(normalize(vNormal), uSeatPlane.xyz)));
        float lies = uSeatLook.y * flatOn * (0.55 + 0.75 * smoothstep(0.16, 0.0, up));
        lies = smoothstep(1.0 - lies, 1.12 - lies, n * 0.9 + 0.08) * (1.0 - uSeatLook.z);
        diffuseColor.rgb *= 1.0 - 0.3 * uSeatLook.w;
        vec3 seatCol = uSeatCol;
        if (uSeatLook.z > 0.5) { // on water: clear near the top, then the deck goes under, with a line of foam where it does
          seatCol = mix(diffuseColor.rgb * vec3(0.4, 0.66, 0.7), uSeatCol, smoothstep(-0.02, -0.3, line));
          seatCol = mix(seatCol, vec3(0.84, 0.9, 0.93), smoothstep(-0.05, -0.005, line) * smoothstep(0.35, 0.6, n));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, seatCol, max(seatC, lies));
        seatC = max(seatC, lies * 0.85);
      }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(roughnessFactor, 0.16, uSeatLook.w), mix(0.9, 0.2, uSeatLook.z), seatC);')
    .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, uSeatPlane.xyz, seatC * 0.92));')
}
const inFront = (sh) => {
  seated(sh)
  sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = gl_Position.z * 0.01 - 0.99 * gl_Position.w;')
}
// The board bends: both tips lift when the middle is loaded (crouch, landing), in a press it peels up off the pressed end (flexAt in models.js).
const boardFlex = { uFlex: { value: 0 }, uPress: { value: 0 } }
// the hollow gets the sliver behind that one: over the slope, never over the board or boots
const behindRig = (sh) => {
  sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\ngl_Position.z = gl_Position.z * 0.01 - 0.97 * gl_Position.w;')
}
const flexing = (sh) => {
  inFront(sh)
  Object.assign(sh.uniforms, boardFlex)
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', `#include <common>\nuniform float uFlex; uniform float uPress;
      float bendAt(float z) {
        float s = max(0.0, (uPress > 0.0 ? z : -z) + ${PRESS_FLAT.toFixed(3)});
        return uFlex * z * z * 0.2 + abs(uPress) * ${PRESS_RISE.toFixed(3)} * s * s / (s + 0.5);
      }`)
    .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
      objectNormal.z -= objectNormal.y * (bendAt(position.z + 0.01) - bendAt(position.z - 0.01)) / 0.02;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      transformed.y += bendAt(transformed.z);`) // along the board, nose is -z
}
// In soft snow the board sits down in a hollow it has pressed for itself. It turns with the board but does not roll with it.
const hollow = new THREE.Mesh(makeHollowGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.9, side: THREE.DoubleSide }))
// The trail runs out behind it: every point of the rim that faces back the way you came is drawn out in that direction.
const holU = { value: new THREE.Vector2() } // how high the snow is heaped along its sides, in its own depths, and how uneven
const trailBack = { value: new THREE.Vector3() } // from the board to the far end, in the hollow's own frame
let trailLen = 0, backAng = 0
// Board and hollow lie on the slope that is really there, whatever the camera is doing. lay: 1 on the snow, 0 in the air.
const SIDE = new THREE.Vector3(1, 0, 0) // across the board
const snowUp = new THREE.Vector3(0, 1, 0), layQ = new THREE.Quaternion(), tmpQ = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0)
const boardAt = new THREE.Vector3(), trailEnd = new THREE.Vector3()
const lookQ = new THREE.Quaternion()
let lay = 0
let cutAt = 1.2 // metres in front of you that the board is seen to touch the snow
const seen = { x: 0, z: 0, k: 1 } // where that is, exactly, and how much bigger than itself the board looks there
hollow.material.onBeforeCompile = (sh) => {
  behindRig(sh)
  sh.uniforms.uBack = trailBack
  sh.uniforms.uHol = holU
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec2 aOut; uniform vec3 uBack; uniform vec2 uHol; float hoH(float a){ return fract(sin(a * 91.7) * 43758.5); } varying float vTrail;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
    {
      // plates and clods along the rim where the snow breaks, a smooth heaped lip where it flows
      float a = atan(aOut.y, aOut.x), rim = smoothstep(0.6, 1.0, position.y) * (1.0 - smoothstep(0.24, 0.5, length(max(abs(position.xz) - vec2(0.0, 0.62), 0.0)) - 0.15));
      float bit = mix(hoH(floor(a * 7.0)), hoH(floor(a * 17.0) + 40.0), 0.4);
      transformed.y += rim * uHol.x * (1.0 + uHol.y * (bit * 2.4 - 1.2));
      transformed.xz += aOut * rim * uHol.y * (bit - 0.5) * 0.07;
    }
    vTrail = step(0.0001, dot(aOut, uBack.xz)); transformed += vTrail * uBack;`)
  // and it melts into the slope towards the far end
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vTrail;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= 1.0 - smoothstep(0.1, 0.95, vTrail);')
}
hollow.frustumCulled = false
hollow.receiveShadow = true
hollow.renderOrder = 5 // over the tracks and the slope
camera.add(hollow)
const contact = makeContactShadow((m) => { m.vertexShader = m.vertexShader.replace('#include <project_vertex>', 'gl_Position = projectionMatrix * mvPosition; gl_Position.z = gl_Position.z * 0.004 - 0.976 * gl_Position.w;') })
camera.add(contact)
const seat = { over: 0, cover: 0, deep: 0, tilt: 0, ragged: 0, berm: 0, lump: 0, dust: 0, rattle: 0, dark: 0, snowOn: 0, water: 0 } // how the board sits just now (seat.js), eased
const seatP = new THREE.Vector3(), seatN = new THREE.Vector3(0, 1, 0), sprayAt = { x: 0, y: 0, z: 0 }
const SNOW_BASE = new THREE.Color(), WATER_COL = new THREE.Color(0.02, 0.09, 0.12)
for (const g of [rig, hands]) g.traverse((o) => {
  if (!o.isMesh) return
  o.castShadow = false
  o.frustumCulled = false
  for (const m of [].concat(o.material)) m.onBeforeCompile = m === boardMat || m === accentMat ? flexing : inFront
})

const post = new Post(renderer, scene, camera)
// offline: the built game keeps a copy of itself on the device (public/sw.js). Not while developing.
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {})
let glare = 1
const cut = new SnowCut(renderer)
const world = new World(scene, cut)
const far = new FarTerrain(scene)
const mid = new MidTerrain(scene, world, () => snowMaterial(world.shared))
const mega = new MegaForest(scene, world) // the ultra and extreme levels
mid.forest = mega
far.mat.uniforms.uHole = mid.outer
const crew = new Crew(scene, cut)
const powder = new Powder(scene)
const garage = new Garage(scene)
const wake = new Wake(scene, world.shared.uTime)
// How high open water stands at a point, waves and all, or null on land. Where the water is does not change: remembered.
let shores = new Map()
// what is under the player's feet there: the snow, or up on a roof the roof
const floor = (x, z) => Math.max(floorAt(x, z, player.y, cfg), player.onRock ? bouldersAt(x, z, cfg, undefined, player.y + 0.45) ?? -Infinity : -Infinity), floorSlope = (x, z) => floorGrad(x, z, player.y, cfg, gradAt)
const waterAt = (x, z) => {
  if (shores.size > 60000) shores.clear()
  const k = Math.round(x * 3) * 4194304 + Math.round(z * 3) // one number for the two: much quicker to look up than text
  let q = shores.get(k)
  if (q === undefined) {
    const l = lakeAt(x, z, cfg), r = l ? null : openWater(x, z, cfg)
    q = l ? (l.open && l.d < l.R + SHORE - 0.25 ? { y: heightAt(l.cx, l.cz, cfg) + 0.08, in: l.R + SHORE - l.d } : null) : r && r.d < r.w - 0.2 ? { y: r.y, in: -1 } : null
    shores.set(k, q)
  }
  return q ? q.y + (q.in > 0 ? swellAt(x, z, wxTime, blownNow, q.in) : 0) : null
}
let blownNow = 0
crew.powder = powder
const weather = new Weather({ mode: cfg.weatherMode, pace: cfg.weatherPace })
const calmEyes = matchMedia('(prefers-reduced-motion: reduce)')
let wxTime = 0, blown = 0, wxNow = weather.params // metres the ground snow has blown; what it is like where the rider is
let partyNear = null, partySaid = 0
let fresh = 0
const grab = { lift: 0, rx: 0, ry: 0, rz: 0, hold: [0, 0] } // where the board and the two gloves are now, easing towards the grab
const corkAxis = new THREE.Vector3(), corkQ = new THREE.Quaternion(), trickQ = new THREE.Quaternion() // trickQ: how far over a flip or a cork has you
const snowfall = new Snowfall(scene)
const cloudSea = new CloudSea(scene)
const stormFront = new Front(scene)
let buffet = 0, around = { cave: 0, trees: 0, wait: 0 }, strode = 0 // how the wind shoves you; what stands round you; metres walked since a step
const clouds = new Clouds(), skyDome = new Sky(scene, clouds)
const sound = new Sound()
const tracks = new Tracks(scene, { cut: cut.at })
let lookBack = 0
const dev = new DevMode({ canvas, say: (s) => toast(s), where: () => {
  const i = renderer.info
  const trees = mega.drawn + [...mid.trees.values()].reduce((n, m) => n + (m?.count || 0), 0)
  return `${state}, ${cfg.dem ? `${cfg.mountainName} (relief ${cfg.relief?.toFixed(2)})` : `generated mountain, seed ${cfg.seed}`}, ${cfg.quality}, snow ${cfg.conditions}, ${canvas.width}x${canvas.height}\nGPU: ${i.render.triangles} triangles, ${i.render.calls} calls, ${trees} trees, ${i.memory.textures} textures, ${Math.round((performance.memory?.usedJSHeapSize || 0) / 1048576)} MB JS heap`
} })
post.onSlow = () => toast(`Graphics are staying under 30 fps. Choose ${cfg.quality === 'extreme' ? 'Ultra' : 'High'} in Settings to step down a level`)

// ---------- state ----------
let school = null // the tutorial, while it runs
let state = 'menu' // menu | playing | paused | map | scout
let player, score, combo, hour
let floored = 0 // 0..1, how far down in the snow your head is
let tumble = null, fallN = 0 // the wipeout you are in, and which one it is
const tumbleQ = new THREE.Quaternion(), slopeQ = new THREE.Quaternion(), headQ = new THREE.Quaternion()
let afloat = 0 // how high the wave under you stands
let origin = { x: 0, z: 0 } // where this ride began: distance counts from here
let best = 0
try {
  const savedBest = Number(localStorage.getItem('powder.best'))
  if (Number.isFinite(savedBest) && savedBest > 0) best = savedBest
} catch { /* private mode or blocked storage */ }
let nextMilestone = 500
const keys = new Set()
let jumpPressed = false
let walkPressed = false
const lean3 = { at: 0, dx: 0, dz: -1 }, bankAxis = new THREE.Vector3() // leaned over on the wall of a halfpipe
let head = null // view.js
let pitch = 0, roll = 0, shake = 0, neck = 0, armYaw = 0, sink = 0, boardEdge = 0, walkAmt = 0, stance = 1

// Crisp shadows over a wide area are a big share of the cost, so each graphics level sets its own.
function setShadows({ shadow, shadowSpan: s }) {
  const sh = sun.shadow
  shadow = Math.min(shadow, renderer.capabilities.maxTextureSize)
  if (sh.mapSize.x === shadow && sh.camera.right === s) return
  sh.mapSize.set(shadow, shadow)
  Object.assign(sh.camera, { left: -s, right: s, top: s, bottom: -s })
  sh.camera.updateProjectionMatrix()
  sh.map?.dispose()
  sh.map = null
}

// ---------- touch ----------
const touch = new Touch($('touch'))
let touchOn = false
function applyTouch() {
  touchOn = cfg.touch === 'on' || (cfg.touch !== 'off' && isPhone())
  document.body.classList.toggle('touch', touchOn)
}
// Upright phones are narrow: open the view up so you can still see where you are turning.
const baseFov = () => Math.min(115, cfg.fov + (innerWidth < innerHeight ? 14 : 0))

// what is playing, named at the top for a few seconds as each track starts (its makers ask for that, and it is good to know)
let songTimer = 0
const songSays = (title, by) => {
  $('song').replaceChildren(Object.assign(document.createElement('b'), { textContent: title }), document.createTextNode(by))
  $('song').className = 'show'
  clearTimeout(songTimer)
  songTimer = setTimeout(() => ($('song').className = ''), 6000)
}
const music = new Music({ onTrack: (t) => songSays('♪ ' + t.title, `${t.artist} · ${t.licence}`), onFail: (st) => songSays('Music stopped', st?.stream ? 'Cannot reach the stream. K: another station' : 'The track would not load') })
function applyLive() {
  applyTouch()
  setShadows(qualityOf(cfg.quality))
  const fine = qualityOf(cfg.quality), aniso = Math.min(fine.anisotropy || 0, renderer.capabilities.getMaxAnisotropy())
  world.setDetail(fine.detail, aniso)
  setRockAnisotropy(aniso || 8)
  if (post.quality !== cfg.quality) post.setQuality(cfg.quality)
  post.setAuto(cfg.smooth !== 'off')
  camera.fov = baseFov()
  camera.updateProjectionMatrix()
  boardMat.map.userData.paint(cfg.boardColor)
  board.userData.deck.geometry = boardGeo(cfg.boardShape)
  accentMat.color.set(cfg.boardAccent)
  dev.set(cfg.dev > 0)
  sound.setVolume(cfg.volume)
  music.set({ volume: cfg.musicVolume * Math.min(1, cfg.volume * 2) })
  if (music.el) music.start(cfg.music)
  weather.pace = cfg.weatherPace
  setTileCache(cfg.mapCache > 0)
  $('mini').hidden = !(cfg.minimap > 0)
  $('keys').hidden = !(cfg.showKeys > 0)
  $('grabs').hidden = !(cfg.showGrabs > 0)
  $('touch').classList.toggle('plain', !(cfg.showKeys > 0))
  $('goals').hidden = !(cfg.goals > 0) || !!school
  if (cfg.crewStyle !== 'retro') crew.riders.forEach((r, i) => r.mesh.userData.jacketMat.color.set(cfg.crewColor).offsetHSL((i * 0.11) % 1, 0, 0))
}

// How far you can see. High draws 1.7x further than low (more terrain and trees); phones a bit less.
// Set before anything is built: how tall a real mountain stands, from how steep its blue runs are or how long the ride down is.
const runWatch = new RunWatch()
function fitRelief() {
  if (!cfg.dem) return void (cfg.resort = cfg.place = null)
  cfg.runLength = Math.max(cfg.resort?.longest || 0, fallLine(cfg.dem).len)
  cfg.relief = (cfg.dem.big || 1) * (cfg.stretch > 0 ? cfg.stretch : steepFor(cfg.resort?.blue, cfg.runLength))
}
const viewScale = () => qualityOf(cfg.quality).view
function newRun() {
  fitRelief()
  runWatch.run = null
  const q = qualityOf(cfg.quality)
  world.setView(q.radius, q.range, q.near, q.lite)
  if (mega.on !== (q.forest || null)) mega.setView(q.forest, Math.min(q.anisotropy || 8, renderer.capabilities.getMaxAnisotropy()))
  mid.setView(q.mid.map((m) => m * cfg.viewDist), q.trees * Math.min(1.2, cfg.viewDist))
  world.rebuild(cfg)
  mid.rebuild(cfg)
  mega.rebuild(cfg)
  far.rebuild(cfg)
  camera.near = 0.15
  camera.far = cfg.dem ? 45000 : 16000
  camera.updateProjectionMatrix()
  dev.moved()
  adrift.visible = false
  garage.clear()
  player = createPlayer(cfg)
  player.human = true // the player has to balance; the crew do not
  origin = { x: 0, z: 0 }
  mini.setRun(cfg)
  world.update(player.x, player.z, Infinity)
  mid.update(player.x, player.z, true)
  mega.update(player.x, player.z, 330)
  crew.rebuild(cfg)
  crew.reset(player)
  tracks.clear()
  wake.clear()
  shores.clear()
  if (!cfg.dem) cfg.region = 'default'
  weather.setMode(cfg.weatherMode, true)
  if (cfg.dem && cfg.region === 'japan' && cfg.weatherMode === 'dynamic') weather.forceType('snowfall')
  cloudSea.level = null
  runName = ''
  fresh = cfg.region === 'japan' ? 0.6 : 0
  score = 0
  combo = 0
  nextMilestone = 500
  goals.reset(parksOf(cfg).length > 0)
  ridden = 0
  flashUntil = 0
  clearTimeout(trickTimer)
  el.trick.className = ''
  el.trick.textContent = ''
  el.hint.classList.remove('quiet')
  hour = cfg.timeOfDay
  pitch = roll = shake = neck = 0
  head = null
  applyLive()
  hud()
}

// Picked on the mini map: carry on from somewhere else on the same mountain, score and weather as they were.
function dropAt(x, z) {
  const was = player
  dev.moved()
  adrift.visible = false
  player = createPlayer(cfg, clearSpot(x, z, cfg))
  player.human = true
  if (was.ride) garage.leave(cfg)
  else if (was.walking) Object.assign(player, { walking: true, h: was.h, vx: 0, vz: 0 })
  look.yaw = 0
  footY = null
  origin = { x: player.x, z: player.z }
  nextMilestone = 500
  combo = 0
  pitch = roll = shake = neck = trailLen = 0
  head = null
  world.update(player.x, player.z, Infinity)
  mid.update(player.x, player.z, true)
  mega.update(player.x, player.z, 330)
  crew.reset(player)
  tracks.clear()
  wake.clear()
  shores.clear()
  if (state === 'paused' || state === 'scout') state = 'playing'
  keys.clear()
  hud()
}
// You swim better without it: the board floats away from where you went in, turning slowly, up and down with the water.
let adriftT = 0
function letGoOfBoard() {
  adriftMat.map = boardMat.map
  adrift.userData.deck.geometry = boardGeo(cfg.boardShape)
  adrift.userData.stripe.material.color.set(cfg.boardAccent)
  adrift.position.set(sprayAt.x, player.y, sprayAt.z)
  adrift.rotation.set(0, -player.h, 0)
  adrift.visible = true
  adriftT = 0
}
function floatBoard(dt) {
  if (!adrift.visible) return
  adriftT += dt
  const k = Math.exp(-adriftT * 0.7) * 1.6 + 0.12, x = adrift.position.x + Math.cos(adrift.rotation.y) * k * dt, z = adrift.position.z - Math.sin(adrift.rotation.y) * k * dt, y = waterAt(x, z)
  adrift.rotation.y += (0.1 + 0.8 * Math.exp(-adriftT)) * dt
  if (y != null) adrift.position.set(x, y + 0.02, z) // it stops at the bank
  adrift.rotation.x = Math.sin(wxTime * 1.3) * 0.05
  adrift.rotation.z = Math.sin(wxTime * 0.9 + 1) * 0.06
}
// Out of a hole: set down at the nearest spot with a clear line downhill, facing down it, with everything else as it was.
let stuckTold = false
// On to the sled or into the helicopter: it comes to you, wherever you stand.
function callUp(kind) {
  const p = player
  if (school) return void flash('First finish the lesson, or leave it')
  if (p.ride === kind) return
  if (p.swim || p.skim) return void flash('Get to land first')
  if (!p.grounded || p.grind || p.crashT > 0) return void flash('Not in mid air: land first')
  garage.board(kind, p, cfg)
  Object.assign(p, { ride: kind, walking: true, grounded: true, vx: 0, vy: 0, vz: 0, charge: 0, edge: 0, press: 0, pressEnd: 0, butter: 0, stop: 0, bal: 0, landDip: 0 })
  look.yaw = look.pitch = 0
  flash(kind === 'sled' ? 'Snow sled: W gas, F to get off' : 'Helicopter: Space up, W forward, F to jump out, 3 flies you to the top')
}
function getOff() {
  const to = garage.leave(cfg), was = player
  player = createPlayer(cfg, { x: to.x, z: to.z })
  player.human = true
  Object.assign(player, { h: to.h, vx: to.vx, vy: to.vy, vz: to.vz, walking: !to.air })
  if (to.air) Object.assign(player, { y: to.y, grounded: false })
  player.landT = was.landT
  footY = null
  neck = 0
  look.yaw = look.pitch = 0
  if (to.air) flash('Drop in!')
}
// One frame of driving: the machine moves, and you with it.
let offNow = false
function drive(p, input, dt) {
  input.lower = keys.has('ShiftLeft') || keys.has('ShiftRight')
  for (const ev of garage.step(input, cfg, dt)) {
    if (ev.type === 'land' || ev.type === 'touchdown') { if (ev.impact > 1.5) { sound.land(Math.min(1, ev.impact / 12)); shake = Math.max(shake, Math.min(1, ev.impact / 16)) } }
    else if (ev.type === 'crash') { sound.crash(); shake = 1; flash('Crash!') }
    else if (ev.type === 'hit' || ev.type === 'bump') shake = Math.max(shake, 0.35)
    else if (ev.type === 'splash') { powder.splash(p.x, p.y, p.z, 1); flash('That was water') }
    else if (ev.type === 'arrived') flash('The top. F to step out')
  }
  const s = garage.machine
  Object.assign(p, { x: s.x, z: s.z, y: s.y - (p.ride === 'sled' ? 0.42 : 1.35), vx: s.vx, vy: s.vy, vz: s.vz, h: s.h, grounded: s.grounded, surf: s.surf || p.surf, skid: 0, airTime: 0 })
  garage.spray(powder, floor, dt)
}
function getOut() {
  const roomy = (x, z) => { const q = clearSpot(x, z, cfg); return Math.hypot(q.x - x, q.z - z) < 0.5 && !openWater(x, z, cfg) && !lakeAt(x, z, cfg)?.open }
  const to = wayOut(player.x, player.z, cfg, roomy)
  if (!to) return void flash('No way out near here: R starts again', true)
  const was = { o: origin, m: nextMilestone, c: combo }
  dropAt(to.x, to.z)
  Object.assign(player, { h: to.h, vx: Math.sin(to.h) * 3, vz: -Math.cos(to.h) * 3, walking: false })
  origin = was.o
  nextMilestone = was.m
  combo = was.c
  stuckTold = false
  flash('Pulled out')
}
const mini = new MiniMap($('mini'), {
  onDrop: dropAt,
  onFar: (lat, lon) => openMap({ lat, lon, name: 'Custom pick', region: cfg.region }),
})

// ---------- looking around, and going where you point ----------
// Drag to look: riding, the view swings back when you let go; on foot you turn. T lifts you off the snow to look the
// mountain over, and a click puts you down on the spot under it. On foot a click does that straight away.
const look = { yaw: 0, pitch: 0, held: null }
const mouse = { x: 0, y: 0, over: false }
let footY = null // the height your eye follows on foot, so a run over rough ground does not rattle it
let scout = null // { x, z, y, alt, yaw, pitch } while looking around from above
const pickMark = new THREE.Group()
{
  const mat = new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.9, depthTest: false, fog: false, side: THREE.DoubleSide })
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 40).rotateX(-Math.PI / 2), mat)
  const dot = new THREE.Mesh(new THREE.CircleGeometry(0.16, 20).rotateX(-Math.PI / 2), mat)
  pickMark.add(ring, dot)
  for (const m of pickMark.children) m.renderOrder = 20
  pickMark.visible = false
  scene.add(pickMark)
}
const pickDir = new THREE.Vector3()
function spotUnder(x, y) {
  pickDir.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2, 0.5).unproject(camera).sub(camera.position).normalize()
  const hit = pickSnow(camera.position, pickDir, Math.min(4000, scene.fog.far), cfg)
  return hit && (!cfg.dem || insideDem(cfg.dem, hit.x, hit.z)) ? hit : null
}
function markSpot(hit) {
  pickMark.visible = !!hit
  if (!hit) return
  const { gx, gz } = gradAt(hit.x, hit.z, cfg)
  pickMark.position.set(hit.x, hit.y + 0.1, hit.z)
  pickMark.quaternion.setFromUnitVectors(UP, tmpV.set(-gx, 1, -gz).normalize())
  pickMark.scale.setScalar(Math.max(0.3, hit.d * 0.03))
}
function startScout() {
  if (state !== 'playing') return
  state = 'scout'
  jumpPressed = walkPressed = false
  keys.clear()
  const back = 9, x = player.x - Math.sin(player.h) * back, z = player.z + Math.cos(player.h) * back
  // tipped down past the slope, or on a steep mountain you would look out over all of it
  const down = Math.atan((heightAt(player.x + Math.sin(player.h) * 60, player.z - Math.cos(player.h) * 60, cfg) - player.y) / 60)
  scout = { x, z, y: heightAt(x, z, cfg) + 16, alt: 16, yaw: player.h, pitch: Math.max(-1.3, Math.min(-0.3, down - 0.12)) }
}
function endScout() {
  state = 'playing'
  keys.clear()
  world.update(player.x, player.z, Infinity)
  mid.update(player.x, player.z, true)
  mega.update(player.x, player.z, 330)
}
function flyScout(dt) {
  const s = scout, on = (...k) => k.some((c) => keys.has(c)) ? 1 : 0
  const f = on('KeyW', 'ArrowUp') - on('KeyS', 'ArrowDown'), r = on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft')
  const v = (22 + s.alt * 1.3) * dt / (Math.hypot(f, r) || 1)
  const x = s.x + (Math.sin(s.yaw) * f + Math.cos(s.yaw) * r) * v, z = s.z + (-Math.cos(s.yaw) * f + Math.sin(s.yaw) * r) * v
  if (!cfg.dem || insideDem(cfg.dem, x, z, 30)) Object.assign(s, { x, z })
  const ground = heightAt(s.x, s.z, cfg)
  s.y = Math.max(ground + 3, s.y + (ground + s.alt - s.y) * Math.min(1, 5 * dt))
  world.update(s.x, s.z)
  mid.update(s.x, s.z)
  mega.update(s.x, s.z)
  camera.position.set(s.x, s.y, s.z)
  camera.rotation.set(s.pitch, -s.yaw, 0, 'YXZ')
  camera.updateMatrixWorld()
  const hit = mouse.over && !look.held?.moved ? spotUnder(mouse.x, mouse.y) : null
  markSpot(hit)
  const dh = hit ? hit.y - player.y : 0
  $('scout-info').textContent = hit ? `Go here: ${metres(Math.hypot(hit.x - player.x, hit.z - player.z))} away, ${Math.abs(Math.round(dh))} m ${dh > 0 ? 'up' : 'down'}` : touchOn ? 'Tap a spot to go there' : 'Click a spot to go there'
}
canvas.addEventListener('pointerdown', (e) => {
  if (e.button || look.held || (state !== 'playing' && state !== 'scout')) return
  canvas.setPointerCapture(e.pointerId)
  look.held = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, moved: false, in: state }
})
canvas.addEventListener('pointermove', (e) => {
  Object.assign(mouse, { x: e.clientX, y: e.clientY, over: e.pointerType === 'mouse' })
  const g = look.held
  if (!g || g.id !== e.pointerId) return
  if (!g.moved && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 6) return
  g.moved = true
  const dx = (e.clientX - g.x) * 0.0042, dy = (e.clientY - g.y) * 0.0042
  g.x = e.clientX
  g.y = e.clientY
  if (state === 'scout') {
    scout.yaw += dx
    scout.pitch = Math.max(-1.45, Math.min(0.6, scout.pitch - dy))
  } else if (state === 'playing') {
    if (player.walking && !player.ride) player.h += dx
    else look.yaw = Math.max(-2.9, Math.min(2.9, look.yaw + dx))
    look.pitch = Math.max(-1.1, Math.min(1.1, look.pitch - dy))
    if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 60) teach({ ev: { type: 'did', what: 'look' } })
  }
})
canvas.addEventListener('pointerleave', () => (mouse.over = false))
const letGo = (e) => {
  const g = look.held
  if (!g || g.id !== e.pointerId) return
  look.held = null
  if (e.type !== 'pointerup' || g.moved || state !== g.in || !(state === 'scout' || (state === 'playing' && player.walking && !player.ride))) return
  const hit = spotUnder(e.clientX, e.clientY)
  if (!hit) return
  const above = state === 'scout'
  dropAt(hit.x, hit.z)
  if (above) teach({ ev: { type: 'did', what: 'goto' } })
}
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(t, letGo)
canvas.addEventListener('wheel', (e) => {
  if (state === 'scout') scout.alt = Math.min(220, Math.max(5, scout.alt * Math.exp(Math.sign(e.deltaY) * 0.09)))
}, { passive: true })
$('scout-back').addEventListener('click', () => state === 'scout' && endScout())

// ---------- HUD ----------
const help = new KeyHelp($('keys'), $('touch'), $('touch-jump'))
const grabHelp = new GrabList($('grabs'))
fillGrabMenu($('grab-sets'))
const el = { speed: $('speed'), dist: $('dist'), score: $('score'), best: $('best'), combo: $('combo'), trick: $('trick'), frost: $('frost'), paused: $('paused'), chat: $('chat'), vig: $('vignette'), bal: $('balance'), balDot: $('balance-dot'), clock: $('clock'), place: $('place'), wx: $('weather'), snow: $('snow'), mute: $('mute'), look: $('look'), hint: $('hint') }
let trickTimer, chatTimer
let ridden = 0
let flashUntil = 0
function hud() {
  const kmh = (player.wallV ?? Math.hypot(player.vx, player.vz)) * 3.6
  el.speed.textContent = Math.round(kmh)
  el.speed.style.color = speedInk(kmh)
  el.dist.textContent = Math.round(Math.hypot(player.x - origin.x, player.z - origin.z))
  el.score.textContent = score
  el.best.textContent = 'Best ' + best
  el.combo.textContent = combo > 1 ? `Combo x${(1 + combo * 0.25).toFixed(2)}` : ''
  el.clock.textContent = clock(hour)
  el.wx.textContent = wxNow.label
  el.snow.textContent = player.swim || player.surf?.deep ? '≈ Open water' : player.surf ? '❄ ' + (KIND_LABEL[player.surf.kind] || '') : ''
  el.place.textContent = cfg.dem ? `${cfg.mountainName}${runName ? ' · ' + runName : ''} · ${Math.round(player.y / (cfg.relief || 1))} m` : school ? 'Snowboard school' : 'Generated mountain'
}
function bank(add) {
  if (!(add > 0)) return
  score += add
  const was = rankOf(xp).i
  xp += add
  if (cfg.goals > 0 && rankOf(xp).i > was) toast(`Rank up: ${rankOf(xp).name}`)
  try { localStorage.setItem('powder.xp', String(xp)) } catch { /* storage unavailable */ }
  if (score > best) {
    best = score
    try { localStorage.setItem('powder.best', String(best)) } catch { /* storage unavailable */ }
  }
}
function flash(text, bad) {
  el.trick.textContent = text
  el.trick.className = 'show' + (bad ? ' bad' : '')
  flashUntil = performance.now() + 1400
  clearTimeout(trickTimer)
  trickTimer = setTimeout(() => {
    el.trick.className = ''
    flashUntil = 0
  }, 1400)
}
function showAir(p) {
  if (performance.now() < flashUntil && !p.wind) return
  const text = p.wind ? windLabel(p.wind) : p.grind ? grindName(p.grind) : airCallout(p)
  if (!text) {
    if (el.trick.classList.contains('air')) el.trick.className = ''
    return
  }
  el.trick.textContent = text
  el.trick.className = 'show air'
}
function say(s) {
  if (!s) return
  el.chat.textContent = s.text
  el.chat.className = 'show'
  clearTimeout(chatTimer)
  chatTimer = setTimeout(() => (el.chat.className = ''), 1500)
  sound.holler(s.pitch)
}
function crashFx() {
  sound.crash()
  rumble(0.9, 300, cfg.rumble)
  shake = 1
  el.vig.className = 'crash'
  setTimeout(() => (el.vig.className = ''), 250)
}

// ---------- goals and rank ----------
const goals = new Goals()
let xp = 0
try {
  xp = Math.max(0, Number(localStorage.getItem('powder.xp')) || 0)
} catch { /* storage unavailable */ }
function goalsHud() {
  const r = rankOf(xp)
  $('rank').textContent = r.next ? `${r.name} · ${r.next - xp} to go` : r.name
  $('rank-bar').style.width = r.part * 100 + '%'
  $('goal-list').replaceChildren(...goals.active.map(({ g, have }) => {
    const li = document.createElement('li')
    li.textContent = g.text + (g.need > 1 ? `  ${have}/${g.need}` : '')
    return li
  }))
}
function goalDone(list) {
  for (const g of list) {
    bank(g.points)
    toast(`Goal: ${g.text}  +${g.points}`)
    say(crew.shout('cheer'))
  }
}
let runName = '', runWait = 0
const metres = (m) => (m > 950 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m')
const enteredRun = (r) => toast(`${r.name} · ${RUN_WORD[r.d] ? RUN_WORD[r.d] + ' · ' : ''}${metres(r.len)} long · ${Math.max(0, Math.round(r.drop))} m drop`)
function followRun(p) {
  runWait = 0.2
  const r = runWatch.update(cfg.resort, p.x, p.z)
  runName = runWatch.on?.name || ''
  if (r?.entered) enteredRun(r.entered)
  if (r?.finished) {
    const points = 100 + Math.round(Math.min(1500, r.finished.len / 5))
    bank(points)
    toast(`${r.finished.name}, top to bottom  +${points}`)
  }
}
let toastTimer
function toast(text) {
  const t = $('toast')
  t.textContent = text
  t.className = 'show'
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (t.className = ''), 2600)
}
let goalKey = ''
function goalTick(p, dt) {
  const { close, done } = goals.tick(p, cfg, dt)
  goalDone(done)
  if (close) {
    bank(25)
    toast('Close call  +25')
    goalDone(goals.event({ type: 'close' }))
  }
  const key = goals.active.map((a) => a.g.id + a.have).join() + xp
  if (key !== goalKey) {
    goalKey = key
    goalsHud()
  }
}

function handle(ev) {
  dev.event(ev, player)
  if (school) teach({ ev })
  else if (cfg.goals > 0) goalDone(goals.event(ev))
  if (ev.type === 'skip') {
    powder.splash(sprayAt.x, sprayAt.y, sprayAt.z, 0.45)
    wake.ring(sprayAt.x, sprayAt.z, 0.8)
    flash('Skipped it!')
  } else if (ev.type === 'skim') {
    if (ev.on) flash('Skimming! Keep leaning back')
    else if (ev.dist > 3) flash(`Water skim · ${Math.round(ev.dist)} m`)
  } else if (ev.type === 'dunk') {
    combo = 0
    powder.splash(sprayAt.x, sprayAt.y, sprayAt.z, 0.6 + Math.min(1.2, ev.speed / 14))
    wake.ring(sprayAt.x, sprayAt.z, 0.9 + Math.min(0.9, ev.speed / 25))
    letGoOfBoard()
    if (ev.drop > 3) {
      sound.thump(1)
      shake = Math.max(shake, 0.5)
    }
    flash(ev.skim > 3 ? `Skimmed ${Math.round(ev.skim)} m, then in! W swims out` : ev.drop > 3 ? `SPLASH! ${Math.round(ev.drop)} m down · W swims out` : 'In the water! W swims, A D turn', true)
  } else if (ev.type === 'ashore') {
    flash('Out, with a fresh board · F to strap in')
  } else if (ev.type === 'walk') {
    flash(ev.denied ? `Stop first (under ${Math.round(WALK_ENTER * 3.6)} km/h) to step off` : ev.on ? 'On foot · W runs · click a spot to go there · F to strap in' : 'Strapped in')
  } else if (ev.type === 'tree') {
    combo = 0
    flash(ev.what || 'TREE!', true)
    crashFx()
    setTimeout(() => say(crew.shout('oops')), 500)
  } else if (ev.type === 'butter') {
    const r = scoreButter(ev.half, combo, ev.time, ev.end)
    combo = r.combo
    bank(r.points)
    flash(`${r.name}  +${r.points}`)
  } else if (ev.type === 'fakie') {
    neck -= Math.PI // the heading swapped ends: the head turns round to it instead of the view jumping
  } else if (ev.type === 'overRock') { // up and over a low rock
    shake = Math.max(shake, 0.3)
    sound.thump(0.35 + ev.speed * 0.02)
    rumble(0.3, 90, cfg.rumble)
  } else if (ev.type === 'brush') { // shouldered past a tree or a rock: felt, but no crash
    shake = Math.max(shake, 0.15 + ev.speed * 0.04)
    sound.thump(0.12 + ev.speed * 0.05)
  } else if (ev.type === 'catch') {
    shake = Math.max(shake, 0.4)
    sound.thump(0.5)
    rumble(0.35, 90, cfg.rumble)
  } else if (ev.type === 'grind') {
    const r = scoreGrind(ev, combo)
    combo = r.combo
    bank(r.points)
    flash(`${r.name}  +${r.points}`)
    rumble(0.3, 120, cfg.rumble)
  } else if (ev.type === 'bonk' || ev.type === 'stall' || ev.type === 'wall') {
    const r = scorePark(ev, combo)
    combo = r.combo
    bank(r.points)
    flash(`${r.name}  +${r.points}`)
    if (ev.type === 'bonk') sound.thump(0.9)
    rumble(0.35, 90, cfg.rumble)
  } else if (ev.type === 'nojump') {
    flash(ev.what ? `${ev.what}: needs a jump or a drop` : 'Hold it longer for a front flip')
  } else if (ev.type === 'launch') {
    if (ev.pop) sound.thump(0.4)
  } else if (ev.type === 'land') {
    powder.burst(player.x, player.y, player.z, Math.min(1.6, ev.impact / 14))
    const r = scoreLanding(ev, combo)
    combo = r.combo
    if (r.crash) {
      flash(r.name, true)
      crashFx()
      setTimeout(() => say(crew.shout('oops')), 500)
    } else if (r.good) {
      bank(r.points)
      flash(`${r.name}${ev.pipe > 0.8 ? ` · ${Math.round(ev.pipe * 3.28)} ft out of the pipe` : ev.out ? ' · out on the deck' : ''}  +${r.points}`)
      sound.thump(Math.min(2, ev.impact / 12))
      sound.land(Math.min(1, ev.impact / 16))
      rumble(0.45, 140, cfg.rumble)
      if (partyNear && partyNear.far < 45) { // you landed it in front of everyone
        sound.roar(1)
        world.parties.cheer(1)
      } else if (r.big || Math.random() < 0.5) say(crew.shout('cheer'))
    } else if (ev.impact > 8) {
      sound.thump(ev.impact / 20)
      sound.land(ev.impact / 24)
      rumble(0.25, 80, cfg.rumble)
    }
  }
}

// ---------- input ----------
const MAP = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyW: 'tuck', ArrowUp: 'tuck', KeyS: 'brake', ArrowDown: 'brake', Space: 'jump' }
// C (hold) = look back at your line
const settingsEl = $('settings')
const grabMenu = $('grab-menu')
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
  if (state === 'map') {
    if (e.code === 'Escape') closeMap()
    return
  }
  if (state === 'scout') {
    if (e.code === 'Escape' || (e.code === 'KeyT' && !e.repeat)) endScout()
    else if (e.code === 'KeyN') mini.resize()
    else keys.add(e.code)
    return
  }
  if (!grabMenu.hidden) {
    if (e.code === 'Escape' || e.code === 'KeyB' || e.code === 'KeyP') grabMenu.hidden = true
    return
  }
  if (e.code === 'Escape') {
    if (!settingsEl.hidden) return void toggleSettings(false)
    if (state === 'playing' || state === 'paused') {
      state = state === 'paused' ? 'playing' : 'paused'
      jumpPressed = false
      keys.clear()
    }
    return
  }
  if (e.code === 'KeyO' || e.code === 'Tab') {
    e.preventDefault()
    toggleSettings()
    return
  }
  if (state === 'menu') return
  if (e.code === 'Backquote' && dev.on) return void (e.repeat || dev.mark())
  if (e.code === 'KeyU' && state === 'playing' && !e.repeat) return void getOut()
  if (e.code === 'KeyG') return void openMap()
  if (e.code === 'KeyN') return void mini.resize()
  if (e.code === 'KeyP' && settingsEl.hidden) {
    state = state === 'paused' ? 'playing' : 'paused'
    if (state !== 'playing') jumpPressed = false
    return
  }
  if (e.code === 'KeyV' && player.ride) return void (e.repeat || (garage.inside[player.ride] = !garage.inside[player.ride]))
  if (e.code === 'KeyV') {
    if (e.repeat) return
    cfg.camera = cfg.camera === 'still' ? 'turn' : 'still'
    saveConfig(cfg)
    flash(cfg.camera === 'still' ? 'Camera stays still' : 'Camera turns with you')
    quick.refresh()
    mapQuick.refresh()
    return
  }
  if (e.code === 'KeyJ' && !e.repeat) return void music.next()
  if (e.code === 'KeyK' && !e.repeat) {
    const at = STATION_OPTIONS.findIndex(([id]) => id === cfg.music), [id, name] = STATION_OPTIONS[(at + 1) % STATION_OPTIONS.length]
    cfg.music = id
    saveConfig(cfg)
    songSays(name, 'K: next station')
    music.start(id)
    quick.refresh()
    return
  }
  if (e.code === 'KeyM') {
    const muted = sound.toggleMute()
    music.set({ muted })
    el.mute.hidden = !muted
    flash(muted ? 'Muted' : 'Sound on')
    return
  }
  if (e.code === 'KeyH') {
    cfg.showKeys = cfg.showGrabs = cfg.showKeys > 0 ? 0 : 1
    saveConfig(cfg)
    applyLive()
    return
  }
  if (e.code === 'KeyB') {
    if (e.repeat) return
    cfg.showGrabs = cfg.showGrabs > 0 ? 0 : 1
    saveConfig(cfg)
    applyLive()
    return
  }
  if (e.code === 'KeyR') return void newRun()
  if (state === 'playing' && !e.repeat) {
    if (e.code === 'Digit1') return void callUp('sled')
    if (e.code === 'Digit2') return void callUp('heli')
    if (e.code === 'Digit3' && player.ride === 'heli') return void (garage.toTop(cfg), flash('Flying to the top. Any key takes over'))
  }
  if (e.code === 'KeyT' && !e.repeat) return void startScout()
  if (e.code === 'KeyF' && state === 'playing' && !e.repeat) walkPressed = true
  if (e.code === 'Space') {
    e.preventDefault()
    if (state === 'playing' && !keys.has('Space')) jumpPressed = true
  }
  keys.add(e.code)
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => keys.clear())
addEventListener('gamepadconnected', () => {
  if (state !== 'menu') flash('Gamepad connected')
})

function readInput(pad) {
  const i = {}
  for (const [code, name] of Object.entries(MAP)) if (keys.has(code)) i[name] = true
  i.jumpHeld = !!i.jump
  i.jumpPressed = jumpPressed
  jumpPressed = false
  i.walkPressed = walkPressed
  walkPressed = false
  if (pad) {
    if (pad.steer) i.steer = pad.steer // analog stick wins over keys when used
    i.tuck ||= pad.tuck
    i.brake ||= pad.brake
    i.halt ||= pad.halt
    i.pressF ||= pad.pressF
    i.pressB ||= pad.pressB
    i.jumpHeld ||= pad.jumpHeld
    i.jumpPressed ||= pad.jumpPressed
    i.walkPressed ||= pad.walkPressed
    i.outPressed ||= pad.outPressed
  }
  // which grab: Space + direction (A/D side, W/S nose/tail)
  const sx = pad && pad.steer ? Math.sign(pad.steer) * (Math.abs(pad.steer) > 0.4 ? 1 : 0) : 0
  i.grabX = sx || (i.right ? 1 : 0) - (i.left ? 1 : 0)
  i.grabY = (i.tuck ? 1 : 0) - (i.brake ? 1 : 0)
  return i
}

// ---------- tutorial ----------
// Coach Polly's endless slope (school.js): the settings it needs are lent to it, and handed back when you leave.
const card = new SchoolPanel($('school'), {
  onSkip: () => turnTo(school.i + 1),
  onBack: () => turnTo(school.i - 1),
  onLeave: () => goToMenu(),
})
function turnTo(i) {
  school.go(i)
  card.draw(school)
}
function teach(q) {
  const did = school?.see(q)
  if (!did) return
  card.draw(school)
  sound.thump(0.5)
  if (did === 'step') return
  toast(school.lesson ? 'Nice! Next up: ' + school.lesson.title : 'You know it all. Go ride!')
  say(crew.shout('cheer'))
}
function startSchool() {
  endSchool()
  cfg.own = Object.fromEntries(Object.keys(SCHOOL_CFG).filter((k) => k in DEFAULTS).map((k) => [k, cfg[k]]))
  Object.assign(cfg, SCHOOL_CFG)
  school = new School()
  document.body.classList.add('school')
  $('school').hidden = false
  card.draw(school)
  newRun()
  mapUI.close()
  startGame()
}
// back to the player's own settings; what is ridden next builds itself
function endSchool() {
  if (!school) return
  school = null
  Object.assign(cfg, cfg.own)
  delete cfg.own
  cfg.school = false
  document.body.classList.remove('school')
  $('school').hidden = true
}
for (const id of ['open-school', 'map-school']) $(id).addEventListener('click', startSchool)

// ---------- menu / settings / map ----------
const panel = buildSettings(settingsEl, cfg, {
  onLive: (k) => {
    if (k === 'timeOfDay' || k === '*') hour = cfg.timeOfDay
    if (k === 'weatherMode' || k === '*') weather.setMode(cfg.weatherMode)
    applyLive()
  },
  onApply: () => newRun(),
  onClose: () => toggleSettings(false),
})
let resumeState = 'playing'
function toggleSettings(force) {
  const open = force ?? settingsEl.hidden
  if (state === 'menu' || state === 'map') {
    settingsEl.hidden = !open
    if (!open) {
      panel.apply()
      refreshMenu()
    }
    return
  }
  settingsEl.hidden = !open
  if (open) {
    panel.refresh() // keys may have changed some
    resumeState = state === 'paused' ? 'paused' : 'playing'
    state = 'paused'
    jumpPressed = false
  } else {
    panel.apply()
    state = resumeState
  }
}
$('close-settings').addEventListener('click', () => toggleSettings(false))

function goToMenu() {
  const learnt = !!school
  endSchool()
  if (learnt) newRun()
  state = 'menu'
  jumpPressed = false
  keys.clear()
  $('hud').hidden = true
  toggleSettings(false)
  openMap() // the map is the home screen
}
$('to-menu').addEventListener('click', goToMenu)
$('resume').addEventListener('click', () => {
  if (state === 'paused') state = 'playing'
})
$('restart').addEventListener('click', () => {
  newRun()
  state = 'playing'
})
for (const id of ['pause-grabs', 'open-grabs']) $(id).addEventListener('click', (e) => {
  grabMenu.hidden = false
  e.currentTarget.blur() // or Space would press it again
})
$('close-grabs').addEventListener('click', () => (grabMenu.hidden = true))
$('pause-settings').addEventListener('click', () => toggleSettings(true))
$('touch-pause').addEventListener('click', () => {
  if (state === 'playing') state = 'paused'
})
const fullBtn = $('fullscreen')
fullBtn.hidden = !document.fullscreenEnabled // iPhones only go full screen from "Add to Home Screen"
fullBtn.addEventListener('click', () => {
  const p = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  p.catch(() => {})
})
// A phone call or app switch should not cost you the run.
document.addEventListener('visibilitychange', () => {
  music.hold(document.hidden)
  if (document.hidden && touchOn && state === 'playing') state = 'paused'
})
// Phones only let sound start inside a tap, and a mountain download can outlast the tap that began it.
addEventListener('pointerup', () => {
  if (touchOn && state === 'playing') sound.start()
})

function startGame() {
  sound.start()
  sound.setVolume(cfg.volume)
  music.start(cfg.music)
  $('menu').hidden = true
  $('hud').hidden = false
  state = 'playing'
}
$('start').addEventListener('click', startGame)

let cameFrom = 'menu'
const mapUI = setupMap($('map'), {
  onClose: () => closeMap(),
  onSettings: () => toggleSettings(true),
  onDice: () => rollDice(true),
  onProcedural: () => {
    endSchool()
    cfg.dem = null
    newRun()
    closeMap(true)
  },
  onRide: (dem, pick) => {
    endSchool()
    cfg.dem = dem
    cfg.mountainName = pick.name
    cfg.region = pick.region || 'default'
    cfg.place = pick.place
    cfg.resort = pick.resort
    newRun()
    const parks = parksOf(cfg)
    mapUI.showParks(dem, parks.map((p) => ({ name: p.name, line: parkOutline(p) })))
    const park = parks.find((p) => p.name === pick.start)
    if (park) {
      const t = parkTop(park)
      dropAt(t.x, t.z)
    }
    const run = pick.start.startsWith('run:') && cfg.resort?.find(pick.start.slice(4))
    if (run) {
      dropAt(run.pts[0].x, run.pts[0].z)
      runWatch.start(run, player.x, player.z)
      enteredRun(run)
      const b = run.pts[1]
      player.h = Math.atan2(b.x - player.x, -(b.z - player.z)) // down the run, whichever way the hill tips
      player.vx = Math.sin(player.h) * 2
      player.vz = -Math.cos(player.h) * 2
    }
    closeMap(true)
  },
})
function openMap(preset) {
  cameFrom = state
  jumpPressed = false
  state = 'map'
  mapUI.open(preset)
}
function closeMap(ride = false) {
  mapUI.close()
  refreshMenu()
  if (ride) {
    if (cameFrom === 'menu') startGame()
    else state = 'playing'
  } else {
    state = cameFrom
    if (cameFrom === 'menu') $('menu').hidden = false
  }
}
$('open-map').addEventListener('click', () => openMap())

// ---------- main menu ----------
const mountainSel = $('mountain')
function fillMountains() {
  mountainSel.innerHTML = ''
  mountainSel.add(new Option(`Generated mountain (seed ${cfg.seed})`, 'gen'))
  const groups = {}
  PRESETS.forEach((p, i) => {
    const g = (groups[p.group] ||= Object.assign(document.createElement('optgroup'), { label: p.group }))
    g.appendChild(new Option(p.name, String(i)))
  })
  Object.values(groups).forEach((g) => mountainSel.appendChild(g))
  if (cfg.dem) {
    const i = PRESETS.findIndex((p) => p.name === cfg.mountainName)
    if (i < 0) mountainSel.add(new Option(cfg.mountainName || 'Custom pick', 'custom'))
    mountainSel.value = i < 0 ? 'custom' : String(i)
  } else mountainSel.value = 'gen'
}
function refreshMenu() {
  fillMountains()
  const mt = cfg.dem ? cfg.mountainName : `Generated mountain · seed ${cfg.seed}`
  const cond = (CONDITIONS[cfg.conditions] || CONDITIONS.auto).label
  const wx = cfg.weatherMode === 'dynamic' ? 'Dynamic weather' : TYPES[cfg.weatherMode]?.label
  const bestLine = best > 0 ? `<br />★ Best ${best}` : ''
  $('summary').innerHTML = `🏔 <b>${mt}</b><br />❄ ${cfg.dem && cfg.conditions === 'auto' ? 'Real-region snow' : cond} &nbsp;·&nbsp; ☁ ${wx} &nbsp;·&nbsp; 🕒 ${clock(cfg.timeOfDay)}${bestLine}`
  document.querySelectorAll('#swatches button, #map-swatches button').forEach((b) => b.classList.toggle('on', b.dataset.c.toLowerCase() === String(cfg.boardColor).toLowerCase()))
}
mountainSel.addEventListener('change', () => {
  const v = mountainSel.value
  if (v === 'gen') {
    cfg.dem = null
    newRun()
    refreshMenu()
  } else if (v !== 'custom') openMap(PRESETS[Number(v)])
})
const quick = buildQuick($('quick'), ['music', 'camera', 'conditions', 'weatherMode', 'timeOfDay', 'crewCount'], cfg, (key, restart) => {
  if (key === 'timeOfDay') hour = cfg.timeOfDay
  if (key === 'weatherMode') weather.setMode(cfg.weatherMode)
  if (restart) newRun()
  applyLive()
  refreshMenu()
})
const mapQuick = buildQuick($('map-quick'), ['camera', 'conditions', 'weatherMode', 'timeOfDay', 'crewCount'], cfg, (key, restart) => {
  quick.refresh()
  if (key === 'timeOfDay') hour = cfg.timeOfDay
  if (key === 'weatherMode') weather.setMode(cfg.weatherMode)
  if (restart) newRun()
  applyLive()
  refreshMenu()
})
for (const c of ['#ff4d2e', '#2e86ff', '#ffd23f', '#23c16b', '#b04dff', '#14161c', '#ffffff']) {
  const b = document.createElement('button')
  b.dataset.c = c
  b.style.background = c
  b.title = c
  b.addEventListener('click', () => {
    cfg.boardColor = c
    saveConfig(cfg)
    applyLive()
    refreshMenu()
  })
  $('swatches').appendChild(b)
  const b2 = b.cloneNode()
  b2.addEventListener('click', () => b.click())
  $('map-swatches').appendChild(b2)
}
function rollDice(startNow = false) {
  endSchool()
  for (const b of [$('dice'), $('map-dice')]) {
    b.classList.remove('rolling')
    void b.offsetWidth
    b.classList.add('rolling')
  }
  const r = (lo, hi) => lo + Math.random() * (hi - lo)
  const pick = (a) => a[Math.floor(Math.random() * a.length)]
  cfg.dem = null
  cfg.seed = Math.floor(r(1, 999))
  cfg.slope = +r(0.7, 1.25).toFixed(2)
  cfg.bumpiness = Math.round(r(1, 8))
  cfg.cliffs = +r(0.1, 1).toFixed(2)
  cfg.treeDensity = +r(0.05, 0.55).toFixed(2)
  cfg.features = +r(0.5, 1).toFixed(2)
  cfg.pillows = +r(0.45, 1).toFixed(2)
  cfg.conditions = pick(['auto', 'powder', 'packed', 'icy', 'crust', 'thin', 'spring', 'mixed'])
  cfg.weatherMode = pick(['dynamic', 'dynamic', 'clear', 'partly', 'overcast', 'lightSnow', 'snowfall', 'heavySnow', 'blizzard', 'fog', 'bigFlakes', 'squall', 'whiteout', 'graupel', 'spindrift', 'diamond', 'cloudSea'])
  cfg.timeOfDay = Math.round(r(6.5, 17) * 4) / 4
  cfg.boardColor = '#' + new THREE.Color().setHSL(Math.random(), 0.85, 0.55).getHexString()
  saveConfig(cfg)
  newRun()
  quick.refresh()
  mapQuick.refresh()
  refreshMenu()
  if (startNow) closeMap(true) // dice from the map starts the run right away
}
$('dice').addEventListener('click', () => rollDice(false))
$('open-settings').addEventListener('click', () => toggleSettings(true))
refreshMenu()
$('menu').hidden = true
openMap() // the map is the home screen

// ---------- main loop ----------
function resize() {
  post.resize(innerWidth, innerHeight)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
post.setAuto(cfg.smooth !== 'off')
post.setQuality(cfg.quality)
resize()
newRun()

const clockT = new THREE.Timer()
clockT.connect(document)
let t = 0
const tmpC = new THREE.Color()
const tmpC2 = new THREE.Color()
const tmpV = new THREE.Vector3()
function frame(now) {
  requestAnimationFrame(frame)
  clockT.update(now)
  // Paused is stopped: no time passes, for the snow and the clouds or for the shake in your view. (real: for the menus)
  const real = Math.min(clockT.getDelta(), 1 / 30), dt = state === 'paused' ? 0 : real
  t += dt
  const p = player
  touch.show(touchOn && state === 'playing')
  const pad = mergePads(readPad(), touch.read())
  if (state === 'playing') post.adapt(clockT.getDelta() * 1000)
  if (pad?.scoutPressed) startScout()
  const lookHeld = (state === 'playing' || state === 'paused') && (keys.has('KeyC') || !!pad?.look)

  let suppressJump = false
  if (pad && !grabMenu.hidden) {
    if (pad.pause || pad.jumpPressed) grabMenu.hidden = true
    suppressJump = true
  } else if (pad) {
    if (state === 'menu' && pad.jumpPressed) {
      startGame()
      suppressJump = true // A starts the run; don't also treat it as a jump
    } else if (pad.pause && (state === 'playing' || state === 'paused') && settingsEl.hidden) {
      state = state === 'paused' ? 'playing' : 'paused'
      if (state !== 'playing') jumpPressed = false
    } else if (pad.restart && state === 'playing') newRun()
    else if (pad.settings && state !== 'scout') toggleSettings()
  }

  document.body.classList.toggle('scouting', state === 'scout')
  $('scout').hidden = state !== 'scout'
  if (state !== 'scout') pickMark.visible = false
  el.paused.hidden = state !== 'paused' || !settingsEl.hidden
  if (state === 'paused') el.hint.classList.remove('quiet')

  if (state === 'playing') {
    hour = (hour + (cfg.dayLength > 0 ? (dt * 24) / (cfg.dayLength * 60) : 0)) % 24
    const input = readInput(pad)
    if (suppressJump) input.jumpPressed = false
    if (p.ride) drive(p, input, dt) // (getting off is at the end of the frame: it makes a new player)
    else for (const ev of stepPlayer(p, input, cfg, dt)) handle(ev)
    offNow = !!p.ride && input.walkPressed
    if (dev.on) dev.tick(dt, { p, input, ms: clockT.getDelta() * 1000, floor: floor(p.x, p.z), eye: camera.position.y - floor(camera.position.x, camera.position.z) })
    if (input.outPressed) getOut()
    // stuck in a hole: say how to get out, once each time
    const stuck = !p.ride && stuckTick(p, dt, !!(input.brake || input.halt))
    if (stuck && !stuckTold) flash(p.swim ? (touchOn ? 'Swim for the bank, or tap Get out' : 'W swims to the bank · U pulls you out') : touchOn ? 'Stuck? Tap Get out' : 'Stuck? U pulls you out · F to walk')
    stuckTold = stuck
    $('touch-out').hidden = !stuck
    if (school) teach({ p, input, dt, look: lookHeld })
    else if (cfg.goals > 0) goalTick(p, dt)
    if (cfg.resort && (runWait -= dt) < 0) followRun(p)
    crew.update(p, dt)
    const speed = Math.hypot(p.vx, p.vz)
    const idle = crew.idle(dt, speed)
    if (idle) say(idle)
    // it all flies up from the board you see, out in front of you, not from under your chin
    const ox = Math.sin(p.h + neck), oz = -Math.cos(p.h + neck)
    sprayAt.x = p.x + ox * cutAt; sprayAt.z = p.z + oz * cutAt
    sprayAt.y = p.skim ? waterAt(sprayAt.x, sprayAt.z) ?? p.y : floor(sprayAt.x, sprayAt.z)
    if (p.skim && p.grounded) powder.wake(p, dt, sprayAt)
    else if (!p.walking && !p.swim) powder.carve('player', p, dt, true, sprayAt)
    {
      const k = speed > 0.5 ? 0.8 / speed : 0 // to the nose of it, the end that meets the water
      wake.update(dt, sprayAt.x + p.vx * k, sprayAt.z + p.vz * k, speed, Math.max(-1, Math.min(1, p.edge + Math.sin(p.butter) * 0.6)), p.grounded && (!!p.skim || (p.swim && speed > 3)), waterAt)
      if (p.swim && speed > 3) for (let n = powder.count('swim', 26 * speed / 14, dt); n > 0; n--) powder.emit(sprayAt.x + (Math.random() - 0.5) * 1.2, sprayAt.y + 0.1, sprayAt.z + (Math.random() - 0.5) * 1.2, p.vx * 0.5 + (Math.random() - 0.5) * 3, 1 + Math.random() * 2, p.vz * 0.5 + (Math.random() - 0.5) * 3, { life: 0.5, s0: 0.12, s1: 0.6, alpha: 0.5, drag: 1, grav: 9, shade: [0.8, 0.9, 1] })
    }
    el.frost.style.opacity = (p.cold || 0) > 0.01 ? Math.min(1, p.cold * 1.15).toFixed(2) : '0'
    tracks.mesh.visible = cfg.tracks > 0
    world.update(p.x, p.z)
    mid.update(p.x, p.z)
    mega.update(p.x, p.z)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.z) || p.y < heightAt(p.x, p.z, cfg) - 80) newRun()
    if (Math.hypot(p.x - origin.x, p.z - origin.z) > nextMilestone) {
      const mark = nextMilestone
      bank(mark)
      flash(`${mark} m  +${mark}`)
      say(crew.shout('cheer'))
      nextMilestone += 500
    }
    ridden += dt
    el.hint.classList.toggle('quiet', ridden > 7)
    hud()
  }
  if (state === 'playing' || state === 'paused') {
    showAir(player)
    if (cfg.showKeys > 0 || touchOn) help.update(player, keys, touchOn)
    if (cfg.showGrabs > 0 && !touchOn) grabHelp.update(player.grabName)
    mini.update(player, real)
  } else if (state === 'scout') mini.update(player, dt)
  // ---------- weather ----------
  wxTime += dt
  const wx = (wxNow = stormNow(inSea(state === 'playing' ? weather.update(dt) : weather.params, cloudSea.level == null ? 999 : camera.position.y - cloudSea.level), wxTime))
  const windDir = 0.9, gust = gustAt(wxTime, wx.gust), blow = Math.min(46, wx.wind * gust), push = Math.min(24, blow); blownNow = blow // it can howl past what it is fair to be shoved by
  cfg.wind = { x: Math.cos(windDir) * push, z: Math.sin(windDir) * push }
  blown = (blown + blow * 0.75 * dt) % 40000
  const cm = camera.matrixWorld.elements, toRight = (x, z) => x * cm[0] + z * cm[2] // how far round to your right a direction is, -1..1
  // a gust picks the snow up and takes the view with it
  const thick = 1 - Math.max(0, gust - 1) * 0.45 * Math.min(1, wx.snow + wx.drift * 0.4)
  wx.fogNear *= thick
  wx.fogFar *= thick
  fresh = Math.min(1, Math.max(0, fresh + (wx.snow * 0.014 - 0.0015) * (state === 'playing' ? dt : 0)))
  cfg.fresh = fresh
  sound.update(p.wallV ?? Math.hypot(p.vx, p.vz), p.skid, p.grounded, blow, p.surf ? p.surf.hard : 0.3, p.scrape)
  if ((around.wait -= dt) < 0) around = { wait: 0.4, cave: p.y - heightAt(p.x, p.z, cfg) < 6 ? inCave(p.x, p.z, cfg) : 0, trees: Math.min(1, treesInRect(p.x - 16, p.z - 16, p.x + 16, p.z + 16, cfg).length / 9) }
  sound.storm({ dt, blow, wind: wx.wind, snow: wx.snow, pelt: wx.pelt, drift: wx.drift, side: -toRight(Math.cos(windDir), Math.sin(windDir)), inside: around.cave, trees: around.trees, front: wx.front, speed: Math.hypot(p.vx, p.vz), loud: cfg.stormVolume * (state === 'playing' ? 1 : 0.4) })
  sound.engine(state === 'playing' && p.ride, p.ride === 'heli' ? garage.machine.rotor : garage.machine?.rpm, p.ride === 'heli' ? garage.machine.power : garage.machine?.throttle)
  if (p.walking && !p.ride && p.grounded && state === 'playing') { if ((strode += Math.hypot(p.vx, p.vz) * dt) > 0.7) { strode = 0; sound.step() } }
  // a real gale shoves you about
  buffet += ((calmEyes.matches || around.cave > 0.5 ? 0 : Math.min(1, Math.max(0, blow - 13) / 24)) - buffet) * Math.min(1, dt * 2)
  // ---------- the parties outside the lodges ----------
  const beat = (wxTime * BPM) / 60
  partyNear = cfg.party > 0 ? nearestParty(cfg.resort?.parties, p.x, p.z, 170) : null
  const close = partyNear && state === 'playing' ? Math.max(0, 1 - Math.max(0, partyNear.far - 5) / (partyNear.p.kind === 'lodge' ? 165 : 70)) : 0
  music.set({ duck: 1 - 0.9 * (partyNear?.p.kind === 'hut' ? 0 : close) }) // the DJ has the floor
  sound.party(partyNear?.p.kind === 'hut' ? 0 : close, beat, BPM, close > 0.8 ? close : 0)
  if (close > 0.85 && wxTime > partySaid) {
    partySaid = wxTime + 25
    world.parties.cheer(0.8)
    say(crew.shout('cheer'))
  }
  const night = Math.min(1, Math.max(0, 1.15 - skyAt(hour).si / 1.3))
  world.parties.update(p.x, p.z, { time: wxTime, dt: state === 'paused' ? 0 : dt, beat, wind: cfg.wind, night, fog: wx.fogFar * 2.2 * viewScale(), px: (renderer.domElement.clientHeight || innerHeight) / (2 * Math.tan((camera.fov * Math.PI) / 360)) * renderer.getPixelRatio(), powder })
  world.lifts.night.value = 0.05 + 0.4 * Math.max(night, (1 - wx.light) * 0.7)
  // snow streaming along the ground also lifts off it around you
  if (wx.drift > 0.05 && state === 'playing') for (let n = powder.count('drift', wx.drift * 70 * gust, dt); n > 0; n--) {
    const a = Math.random() * Math.PI * 2, r = 3 + Math.random() * 22, x = p.x + Math.cos(a) * r - cfg.wind.x * 0.6, z = p.z + Math.sin(a) * r - cfg.wind.z * 0.6
    powder.emit(x, heightAt(x, z, cfg) + 0.1, z, cfg.wind.x * 0.8, 0.3 + Math.random() * 0.8, cfg.wind.z * 0.8, { life: 1.5, s0: 0.5, s1: 2.6, alpha: 0.16, drag: 0.15, grav: 0.3 })
  }
  powder.update(dt)
  floatBoard(dt)
  powder.setView(renderer.domElement.clientHeight || innerHeight, camera.fov)
  snowfall.update(dt, camera.position, Math.min(1, wx.snow * cfg.snowfall * 1.3), cfg.wind, { flake: wx.flake, pelt: wx.pelt, dust: wx.dust * Math.min(1, skyAt(hour).si), right: { x: cm[0], z: cm[2] } })

  // ---------- day / night ----------
  const sky = skyAt(hour)
  const light = lightDir(hour)
  // storms desaturate and dim the sky; the sun is cut by cloud cover, ambient light gets a little more diffuse
  const grayMix = (rgb, g) => {
    const l = rgb[0] * 0.3 + rgb[1] * 0.55 + rgb[2] * 0.15
    return rgb.map((c) => c + (l * 0.9 - c) * g)
  }
  const brood = (rgb, k) => rgb.map((c, i) => c * (1 - wx.dark * (k + [0.02, 0, -0.02][i]))) // a storm sky is dark, and a little cold
  const SKY_GAIN = 1.3 // the palette is authored for display; lift it so it lands there after tone mapping
  const skyW = { ...sky, top: brood(grayMix(sky.top, wx.gray), 0.72), hor: brood(grayMix(sky.hor, wx.gray), 0.58), gain: SKY_GAIN }
  const linear = (c, rgb) => c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace).multiplyScalar(SKY_GAIN), bright1 = (c) => c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
  const want = (bright1(linear(tmpC, sky.top)) + bright1(linear(tmpC2, sky.hor))) / 2
  airNow.update(sunDir(hour), wx, linear(tmpC, skyW.top), linear(tmpC2, skyW.hor), want)
  scene.fog.color.copy(airNow.haze)
  const air = fogFor(wx, viewScale(), mid.on)
  scene.fog.near = air.near
  scene.fog.far = air.far
  scene.background = scene.fog.color
  // Real snow light: a strong warm sun and a much weaker blue sky, so shadows fall cool and deep.
  // Under cloud the sun goes and the sky takes over: flat light, the kind that hides every bump.
  const direct = wx.light * wx.light
  hemi.color.setRGB(...skyW.top, THREE.SRGBColorSpace).lerp(tmpC.set(0xffffff), 0.25 + 0.5 * wx.gray)
  hemi.groundColor.setRGB(...skyW.hor, THREE.SRGBColorSpace).lerp(tmpC.set(0xffffff), 0.5).multiplyScalar(0.85)
  hemi.intensity = sky.hi * (0.62 + (1 - direct) * 1.25 * wx.light + (1 - wx.light) * 0.35)
  hemi.intensity *= 1 - wx.dark * 0.42
  sun.color.setRGB(...sky.sun, THREE.SRGBColorSpace)
  sun.intensity = sky.si * 2.3 * direct
  renderer.toneMappingExposure = 0.84 + 0.3 * sky.stars
  tmpV.set(light.dir[0], light.dir[1], light.dir[2])
  far.update(camera.position, wx.fogFar, tmpV, tmpC.copy(sun.color).multiplyScalar(sun.intensity / Math.PI), tmpC2.copy(hemi.color).multiplyScalar(hemi.intensity / Math.PI))
  glare = Math.min(1, direct) * Math.min(1, sky.si / 2)
  world.setAtmosphere(wxTime, blow, Math.min(1, direct * 1.2) * (light.moon ? 0.5 : 1))
  world.shared.uDrift.value.set(wx.drift * Math.min(1.2, 0.55 + 0.45 * gust), blown)
  world.shared.uBlow.value.set(Math.cos(windDir), Math.sin(windDir))
  world.shared.uClouds.value = light.moon ? 0 : Math.max(0, 1 - Math.abs(wx.cloud - 0.5) / 0.38) // only a broken sky throws shadows
  // spray and powder clouds take the light that is actually falling on the slope (white at noon, orange at dusk, dim at night)
  const bright = Math.min(1, sky.hi / 1.5) * (0.55 + 0.45 * wx.light) * (1 - wx.dark * 0.45)
  tmpC.copy(sun.color).multiplyScalar((sun.intensity / Math.PI) * 0.45).add(tmpC2.copy(hemi.color).multiplyScalar((hemi.intensity / Math.PI) * 1.05))
  powder.setTint(Math.min(1, tmpC.r), Math.min(1, tmpC.g), Math.min(1, tmpC.b))
  snowfall.tint.setRGB(Math.min(1.5, tmpC.r * 1.7), Math.min(1.5, tmpC.g * 1.7), Math.min(1.5, tmpC.b * 1.7))
  snowfall.dustTint.copy(sun.color).multiplyScalar(2.2)
  cloudSea.update(wx.sea, camera.position, p.y, wxTime, { haze: scene.fog.color, light: tmpC, sun: tmpV.set(light.dir[0], light.dir[1], light.dir[2]) })
  sun.target.position.set(p.x, p.y, p.z)
  sun.position.set(p.x + light.dir[0] * 120, p.y + light.dir[1] * 120, p.z + light.dir[2] * 120)
  lamp.intensity = cfg.headlamp * Math.max(0, (sky.stars - 0.25) / 0.75) * 130
  skyDome.update(camera.position, skyW, light, airNow, { cloud: wx.cloud, bright, wind: wx.wind, time: wxTime, windDir, aurora: wx.aurora, dust: wx.dust, dark: wx.dark })
  stormFront.update(wx.front, wx.wall, camera.position, { x: Math.cos(windDir), z: Math.sin(windDir) }, wxTime, scene.fog.color)

  clouds.update(renderer, cfg.clouds > 0 && !post.direct, skyDome, camera.position)
  const lens = { dt, blur: calmEyes.matches ? 0 : cfg.motionBlur * (p.ride ? 0.2 : 1), // (the blur cannot tell that the machine keeps pace with you)
    grade: gradeFor(cfg.look, sunDir(hour)[1], wx) }

  if (state === 'menu' || state === 'map') {
    el.look.hidden = true
    // slow cinematic orbit of the chosen mountain behind the menu
    const a = t * 0.07
    camera.position.set(p.x + Math.sin(a) * 15, p.y + 5.2 + Math.sin(t * 0.2) * 0.8, p.z + Math.cos(a) * 15)
    camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z, cfg) + 2.5) // on a steep face the orbit would dip into the slope
    camera.lookAt(p.x, p.y + 1.3, p.z)
    rig.visible = hands.visible = hollow.visible = contact.visible = false
    mega.draw(camera)
  post.render(glare, lens)
    return
  }

  if (state === 'scout') {
    flyScout(dt)
    el.look.hidden = true
    rig.visible = hands.visible = hollow.visible = contact.visible = false
    mega.draw(camera)
  post.render(glare, lens)
    return
  }

  // ---------- a wipeout ----------
  if (p.fall && p.fall !== fallN) { fallN = p.fall; tumble = startTumble(p.fall) }
  if (tumble && (p.crashT <= 0 || fallN !== p.fall)) tumble = null
  if (tumble) {
    const hit = stepTumble(tumble, dt, Math.hypot(p.vx, p.vz), p.crashT, p.grounded)
    if (hit > 1.2) {
      powder.burst(p.x + Math.sin(p.h) * 1.8, floor(p.x + Math.sin(p.h) * 1.8, p.z - Math.cos(p.h) * 1.8), p.z - Math.cos(p.h) * 1.8, Math.min(1.2, hit / 5))
      sound.thump(Math.min(1.4, hit / 4))
      sound.land(Math.min(1, hit / 6))
      shake = Math.max(shake, Math.min(0.8, hit / 6))
    }
  }
  const reel = calmEyes.matches ? 0.15 : 1, down = tumble ? Math.min(1, p.crashT / 0.5) : 0
  floored += (down - floored) * Math.min(1, 9 * dt)

  // ---------- camera ----------
  const fx = Math.sin(p.h), fz = -Math.cos(p.h)
  let targetPitch
  if (p.walking) {
    const { gx, gz } = floorSlope(p.x, p.z)
    targetPitch = Math.atan(gx * fx + gz * fz) * 0.5 - 0.1 // on foot you look more level than the slope
  } else if (p.grounded) {
    const { gx, gz } = floorSlope(p.x, p.z)
    targetPitch = Math.atan(gx * fx + gz * fz) - 0.12
  } else {
    targetPitch = Math.atan2(p.vy, Math.hypot(p.vx, p.vz)) * 0.6 - 0.1
  }
  // On the wall of a halfpipe you stand out from the snow, not up from the map: you and your view lean over with it, and
  // stay leaned in the air until you are back on the same wall.
  const P = cfg.park && !p.walking ? pipeAt(p.x, p.z, cfg) : null, inAir = p.pipeAir
  const wallT = inAir ? inAir.side * inAir.lean : P && p.grounded ? Math.atan(P.k) : P ? lean3.at * 0.98 : 0
  lean3.at += (wallT - lean3.at) * Math.min(1, 14 * dt)
  if (P || inAir) [lean3.dx, lean3.dz] = [(P || inAir.P).p.dx, (P || inAir.P).p.dz]
  const banked = lean3.at * (calmEyes.matches ? 0.35 : 0.78), out = Math.abs(lean3.at) > 0.01
  let yawTo = p.h
  if (out) {
    // the way you head on the wall itself: the map shows it foreshortened
    const a = fx * lean3.dx + fz * lean3.dz, w = (-fx * lean3.dz + fz * lean3.dx) / Math.max(0.12, Math.cos(lean3.at))
    yawTo = Math.atan2(lean3.dx * a - lean3.dz * w, -(lean3.dz * a + lean3.dx * w))
    if (P && p.grounded) targetPitch = Math.atan(P.up * a / Math.hypot(a, w)) - 0.14
    else if (inAir) targetPitch = inAir.exit ? -0.2 : -0.24
  }
  const bankYaw = Math.atan2(Math.sin(yawTo - p.h), Math.cos(yawTo - p.h))
  pitch += (targetPitch - pitch) * Math.min(1, 5 * dt)
  const speedNow = p.wallV ?? Math.hypot(p.vx, p.vz)
  const fovT = baseFov() + Math.min(1, speedNow / 30) * 18 * cfg.fovKick
  if (Math.abs(camera.fov - fovT) > 0.05) {
    camera.fov += (fovT - camera.fov) * Math.min(1, 4 * dt)
    camera.updateProjectionMatrix()
  }
  lookBack += ((lookHeld ? 1 : 0) - lookBack) * Math.min(1, 9 * real)
  el.look.hidden = lookBack < 0.45
  // you lean into a carve with the board, and sit back against the edge in a stop
  roll += (-p.steerVis * 0.24 * Math.min(1, speedNow / 12) - roll) * Math.min(1, 6 * dt)
  const stopAmt = p.grounded ? p.stop : 0
  // the board rolls onto its edge: the inside edge in a carve (more the faster you go), the uphill edge in a stop
  const lean = p.edge + p.hang * 0.45 * (1 - Math.abs(p.edge)) // on the uphill edge in a traverse
  const edgeT = p.grounded ? -lean * 0.55 * Math.min(1, 0.25 + speedNow / 12) * (1 - Math.abs(stopAmt)) - stopAmt * 0.5 : 0
  stance += ((p.switch ? -1 : 1) - stance) * Math.min(1, 14 * dt) // riding switch the board rolls the other way in its own frame
  boardEdge += (edgeT - boardEdge) * Math.min(1, 12 * dt)
  shake = Math.max(0, shake - dt * 2)
  // Head and neck. You stand sideways and look where you are going, so the view holds on the line of travel
  // while the board turns underneath (butters, spins). The neck and shoulders only twist so far: once the
  // chest is turned well away from the view, the head has to whip round, which is the blind part of a spin.
  // In the air the camera mode decides (view.js): the view goes round with you, or stays put and only the board turns.
  const still = cfg.camera === 'still'
  const bodyOff = (p.switch ? Math.PI : 0) + (p.grounded ? p.butter : p.spin) + p.yawOff
  head = turnHead(head, { still, air: !p.grounded && !p.grind, spin: p.spin, off: bodyOff, h: p.h, neck }, dt)
  neck = head.neck
  const boardRel = bodyOff - neck // where the board points, relative to where you are looking
  // soft snow lets the board settle in until speed makes it plane; you ride lower in powder at a crawl
  sink = p.sinkD
  walkAmt += ((p.walking ? 1 : 0) - walkAmt) * Math.min(1, 7 * dt)
  const bob = p.walking ? Math.sin(p.walkT * 2.6) ** 2 * 0.045 : 0
  const dip = p.landDip + Math.abs(stopAmt) * 0.12 + Math.abs(boardEdge) * 0.1 + (p.grounded ? p.charge * 0.5 : 0) - (p.chatter || 0) * Math.sin(t * 90) * 0.02 + sink + bob + floored * 0.45
  footY = p.walking ? (footY === null ? p.y : footY + (p.y - footY) * Math.min(1, 14 * dt)) : null
  // on open water you go up and down with the waves (only the view: the ride itself is on level water)
  const lake = p.skim || p.swim ? lakeAt(p.x, p.z, cfg) : null
  afloat += ((lake ? swellAt(p.x, p.z, wxTime, blow, lake.R + SHORE - lake.d) : 0) - afloat) * Math.min(1, 10 * dt)
  camera.position.set(p.x, (footY ?? p.y) + afloat + EYE - dip + Math.sin(t * 40) * 0.004 * Math.min(1, speedNow / 20) * (p.grounded ? 1 : 0), p.z)
  camera.rotation.set(
    (still ? pitch : (pitch + 0.1) * Math.cos(neck) - 0.1) * (1 - 2 * lookBack) + Math.sin(t * 50) * 0.02 * shake + Math.abs(stopAmt) * 0.07 + (tumble ? tumble.pitch * reel : 0),
    -(p.h + bankYaw + neck) + Math.PI * lookBack,
    roll + Math.sin(t * 35) * 0.04 * shake + (p.chatter || 0) * Math.sin(t * 70) * 0.012 + (tumble ? tumble.roll * reel : 0) + p.bal * 0.1 + buffet * (Math.sin(t * 2.3) * 0.022 + Math.sin(t * 7.1 + 1) * 0.009 + Math.sin(t * 17.3) * 0.003),
    'YXZ'
  )
  garage.draw(dt)
  if (p.ride) garage.look(camera, floor, dt)
  if (out) { // lean about the line of the pipe, and stand out from its wall
    bankAxis.set(lean3.dx, 0, lean3.dz)
    camera.quaternion.premultiply(corkQ.setFromAxisAngle(bankAxis, -banked))
    tmpV.set(0, 1, 0).applyAxisAngle(bankAxis, -banked)
    const tall = camera.position.y - (footY ?? p.y)
    camera.position.x += tmpV.x * tall
    camera.position.z += tmpV.z * tall
    camera.position.y += (tmpV.y - 1) * tall
  }
  const corkA = p.cork + p.corkOff, flipA = p.flip + p.flipOff
  trickQ.setFromAxisAngle(corkAxis.set(Math.cos(p.h + bankYaw), 0, Math.sin(p.h + bankYaw)), -flipA) // a flip goes round the line across the way you go
  if (corkA) {
    // round an axis tipped 50 degrees off vertical, along the line of travel and a little across it
    const [f, r, u] = corkAxisOf(p)
    corkAxis.set(fx * f + Math.cos(p.h) * r, u, fz * f + Math.sin(p.h) * r).normalize()
    trickQ.premultiply(corkQ.setFromAxisAngle(corkAxis, -corkA))
  }
  if (!still) camera.quaternion.premultiply(trickQ)
  // never let the eye go under the snow: not where it is, and not just ahead of it on a roll or a landing
  {
    const cx = camera.position.x, cz = camera.position.z
    const ahead = floor(cx + fx * 1.2, cz + fz * 1.2) + 0.4
    // a steep bank or a crouch brings the slope beside you close too: keep half a metre off it all round
    const beside = Math.max(floor(cx + fz * 0.6, cz - fx * 0.6), floor(cx - fz * 0.6, cz + fx * 0.6), floor(cx - fx * 0.6, cz - fz * 0.6)) + 0.25
    if (!out) camera.position.y = Math.max(camera.position.y, floor(cx, cz) + 0.6, Math.min(Math.max(ahead, beside), camera.position.y + 0.5))
  }
  boardFlex.uFlex.value = Math.max(-0.6, Math.min(1.4, p.flex))
  const pressed = p.press * (p.switch ? -1 : 1) // by the board's own nose and tail
  boardFlex.uPress.value = pressed
  // balance meter: only there when it matters
  const showBal = state === 'playing' && cfg.balance > 0 && !p.walking && (p.grind || (p.grounded && (Math.abs(p.bal) > 0.15 || (p.pressEnd !== 0 && !p.pressLight))))
  el.bal.classList.toggle('show', showBal)
  el.bal.classList.toggle('danger', Math.abs(p.bal) > 0.65)
  el.balDot.style.left = 50 + Math.max(-1, Math.min(1, p.bal)) * 50 + '%'
  // grabs: the board is pulled up and tweaked into each one's own shape, with a glove where the hand takes hold
  const g = !p.grounded && !p.grind ? GRABS[p.grabName] : null
  const gk = Math.min(1, (g ? 11 : 8) * dt)
  for (const k of ['lift', 'rx', 'ry', 'rz']) grab[k] += ((g ? g.pose[k] : 0) - grab[k]) * gk
  board.rotation.set(grab.rx, grab.ry, grab.rz)
  for (const o of board.children) {
    const b = o.userData.rest
    if (!b) continue
    // boots and bindings stand square on the bent board: they tilt about the deck under them
    const a = Math.atan(flexTilt(b.z, boardFlex.uFlex.value, pressed))
    o.position.set(b.x, flexAt(b.z, boardFlex.uFlex.value, pressed) + b.y * Math.cos(a), b.z + b.y * Math.sin(-a))
    o.quaternion.setFromAxisAngle(SIDE, -a).multiply(b.q)
  }
  mitts.forEach((m, i) => {
    const at = g && (i ? g.rear : g.lead)
    if (at) {
      const [x, z] = at, tip = Math.abs(z) > 0.6
      const fresh = grab.hold[i] < 0.05
      m.userData.x = fresh ? x : m.userData.x + (x - m.userData.x) * gk
      m.userData.z = fresh ? z : m.userData.z + (z - m.userData.z) * gk
      m.rotation.y = tip ? (z < 0 ? Math.PI / 2 : -Math.PI / 2) : x < 0 ? Math.PI : 0 // palm to the board, whichever edge it is on
    }
    grab.hold[i] += ((at ? 1 : 0) - grab.hold[i]) * gk
    const h = grab.hold[i]
    m.visible = h > 0.05
    if (m.visible) m.position.set(m.userData.x, 0.01 + (1 - h) * 0.45 + (Math.abs(m.userData.z) > 0.6 ? 0.04 : 0) + flexAt(m.userData.z, boardFlex.uFlex.value, boardFlex.uPress.value), m.userData.z)
  })
  rig.position.y = -EYE + 0.2 + grab.lift
  rig.rotation.x = 0
  rig.rotation.z = (-p.bal * 0.12 + boardEdge) * stance
  rig.visible = !p.ride && lookBack < 0.35 && state !== 'menu' && state !== 'map' && !p.swim // (in the water you have let it go)
  hands.visible = false // arms stay out of view (owner's call); the grab still shows in the board and the callout
  rig.rotation.y = -boardRel - stopAmt * STOP_YAW + (p.grounded ? -p.steerVis * 0.25 * (1 - Math.abs(stopAmt)) : 0)  // (a press by itself never turns the board: it stays pointed the way you ride)
  if (walkAmt > 0.001) {
    // on foot the board is carried upright under the right arm, swinging a little with each step
    const w = walkAmt, sw = Math.sin(p.walkT * 2.6) * 0.04
    rig.position.set(0.62 * w, rig.position.y * (1 - w) + (-0.5 + bob) * w, -2.1 + 1.15 * w)
    rig.rotation.set(rig.rotation.x * (1 - w) + (1.25 + sw) * w, rig.rotation.y * (1 - w) + 0.2 * w, rig.rotation.z * (1 - w) + 0.12 * w)
  } else {
    // your weight goes over the pressed end, so the board slides the other way under you
    const off = pressed * 0.3
    rig.position.set(Math.sin(rig.rotation.y) * off, rig.position.y, -2.1 + Math.cos(rig.rotation.y) * off)
  }
  const under = floorSlope(p.x, p.z)
  const bare = 1 - bareRock(under.gx, under.gz) * (1 - plastered(p.x, p.z, cfg)) // no snow to sink into on a bare face
  const onSnow = p.grounded && !p.grind && walkAmt < 0.02
  {
    const T = seatOf({ kind: p.skim ? 'water' : p.surf?.kind, speed: speedNow, sink, roll: rig.rotation.z, bare }), k = Math.min(1, 11 * dt)
    for (const q in T) seat[q] += (T[q] - seat[q]) * k
    seat.water = p.skim ? 1 : 0
    // snow gathers on the deck, falls off in the air and washes off on water, and it stays wet a while
    const on = onSnow && !p.skim ? Math.min(1, T.dust * (0.45 + 0.55 * Math.min(1, speedNow / 6)) + wx.snow * 0.25) : 0
    seat.snowOn += (on - seat.snowOn) * Math.min(1, (on > seat.snowOn ? 0.9 : p.skim ? 7 : 1.3) * dt)
    seat.damp = Math.max(p.skim ? 1 : p.surf?.kind === 'slush' && onSnow ? 0.6 : 0, (seat.damp || 0) - dt * 0.12)
  }
  const depth = Math.max(seat.deep, seat.berm * 0.5)
  hollow.visible = rig.visible && !tumble && onSnow && !p.skim && depth > 0.004
  if (onSnow) { // nose up as it planes, and the shake of rough snow under it
    rig.rotateX(seat.tilt * stance * (0.3 + 0.7 * Math.max(0, -p.press)) + seat.rattle * (Math.sin(t * 61) * 0.012 + Math.sin(t * 97 + 1) * 0.008))
    rig.position.y += seat.rattle * (Math.sin(t * 83) * 0.006 + Math.sin(t * 53 + 2) * 0.005)
  }
  hollow.userData.yaw = rig.rotation.y
  hollow.rotation.set(0, rig.rotation.y, 0)
  camera.updateMatrixWorld()
  boardAt.copy(rig.position).applyMatrix4(camera.matrixWorld)
  if (lookBack < 0.02 && p.grounded && !p.walking) {
    // follow the line of sight through the board to the surface
    tmpV.copy(boardAt).sub(camera.position)
    const over = (k) => camera.position.y + tmpV.y * k - floor(camera.position.x + tmpV.x * k, camera.position.z + tmpV.z * k)
    let lo = 0, hi = 1.6
    for (let i = 0; i < 14; i++) { const k = (lo + hi) / 2; if (over(k) > 0) lo = k; else hi = k }
    Object.assign(seen, { x: camera.position.x + tmpV.x * lo, z: camera.position.z + tmpV.z * lo, k: lo })
    cutAt += (Math.hypot(tmpV.x, tmpV.z) * lo - cutAt) * Math.min(1, 10 * dt)
  }
  {
    const wasUp = lay > 0.02
    lay += ((p.grounded && !p.walking ? 1 : 0) - lay) * Math.min(1, 14 * dt)
    const g = floorSlope(boardAt.x, boardAt.z)
    tmpV.set(-g.gx, 1, -g.gz).normalize()
    snowUp.lerp(tmpV, wasUp ? Math.min(1, 16 * dt) : 1).normalize()
    tmpV.copy(snowUp).applyQuaternion(tmpQ.copy(camera.quaternion).invert())
    layQ.identity().slerp(tmpQ.setFromUnitVectors(UP, tmpV), lay)
    rig.quaternion.premultiply(layQ)
    hollow.quaternion.premultiply(layQ)
  }
  // where the surface is: `over` metres above the base of the board, square to the slope. In the air it is well out of the way.
  seatN.copy(UP).applyQuaternion(layQ)
  seatP.copy(rig.position).addScaledVector(seatN, onSnow ? seat.over - 0.02 - (1 - lay) * 0.5 : -9)
  hollow.position.copy(seatP).addScaledVector(seatN, -depth)
  contact.visible = rig.visible && onSnow && !p.skim
  if (contact.visible) {
    contact.quaternion.copy(hollow.quaternion)
    contact.position.copy(seatP).addScaledVector(seatN, 0.004 - Math.max(0, seat.over)) // on the floor of the trench, if it is in one
    // thrown to the side away from the sun, the further the higher the board stands
    const lift = Math.max(0, -seat.over) + Math.abs(rig.rotation.z) * 0.04 + (tumble ? tumble.y : 0), up = Math.max(0.25, light.dir[1])
    tmpV.set(-light.dir[0] / up, 0, -light.dir[2] / up).multiplyScalar(lift).applyQuaternion(tmpQ.copy(camera.quaternion).invert()).applyQuaternion(tmpQ.copy(contact.quaternion).invert())
    const u = contact.material.uniforms
    u.uOff.value.set(tmpV.x, tmpV.z)
    u.uBlur.value = 0.035 + lift * 0.5
    u.uDark.value = seat.dark * lay * 0.8 / (1 + lift * 2.5)
  }
  if (still && (flipA || corkA)) {
    // the view stays put, so the board does the turning, about its own middle; what is left of it on landing stands it on its end
    tmpQ.copy(camera.quaternion).invert()
    tumbleQ.copy(trickQ).premultiply(tmpQ).multiply(camera.quaternion)
    rig.position.addScaledVector(tmpV.copy(UP).applyQuaternion(tmpQ), 0.78 * lay * Math.abs(Math.sin(flipA + corkA)))
    tmpV.set(0, 0.14, 0).applyQuaternion(rig.quaternion)
    rig.position.add(tmpV).sub(tmpV.applyQuaternion(tumbleQ))
    rig.quaternion.premultiply(tumbleQ)
  }
  if (tumble) {
    // thrown about on the lie of the snow, along the way you were going, boots and all
    slopeQ.setFromUnitVectors(UP, snowUp).multiply(headQ.setFromAxisAngle(UP, -p.fall.h))
    tumbleQ.copy(slopeQ).multiply(tmpQ.fromArray(tumble.q)).multiply(slopeQ.invert())
    tmpQ.copy(camera.quaternion).invert()
    tumbleQ.premultiply(tmpQ).multiply(camera.quaternion) // from the world's frame to the view's
    tmpV.copy(snowUp).applyQuaternion(tmpQ)
    rig.position.addScaledVector(tmpV, tumble.y + tumble.mid)
    rig.position.sub(tmpV.multiplyScalar(tumble.mid).applyQuaternion(tumbleQ))
    rig.quaternion.premultiply(tumbleQ)
  }
  if (speedNow > 0.4) backAng = Math.atan2(p.vx, -p.vz)
  trailLen = p.grounded ? Math.min(2.4, trailLen + speedNow * dt) : 0 // a landing punches a fresh hole, then you ride out of it
  hollow.scale.y = Math.max(0.004, depth)
  holU.value.set(seat.berm / hollow.scale.y, seat.lump)
  {
    // the far end follows the lie of the snow behind the board, not the camera's own flat plane
    const len = trailLen * (1 - 0.45 * Math.abs(Math.sin(backAng - p.h - neck + hollow.userData.yaw))) // broadside it is as wide as the board is long
    const bx = -Math.sin(backAng) * len, bz = Math.cos(backAng) * len
    trailEnd.set(bx, floor(boardAt.x + bx, boardAt.z + bz) - floor(boardAt.x, boardAt.z), bz)
    trailEnd.addScaledVector(snowUp, -Math.max(0, trailEnd.dot(snowUp))) // never up over the tail of the board
    trailEnd.applyQuaternion(tmpQ.copy(camera.quaternion).invert())
    trailBack.value.copy(trailEnd).applyQuaternion(tmpQ.copy(hollow.quaternion).invert())
    trailBack.value.y /= hollow.scale.y
  }
  hollow.material.opacity = Math.min(1, depth / 0.02)
  hollow.material.color.set(cfg.snowColor).multiplyScalar(0.93)
  // shoulders follow the board about halfway; riding switch is the same stance seen from the other end
  let sh = boardRel % (Math.PI * 2)
  if (sh > Math.PI) sh -= Math.PI * 2
  else if (sh < -Math.PI) sh += Math.PI * 2
  if (sh > Math.PI / 2) sh -= Math.PI
  else if (sh < -Math.PI / 2) sh += Math.PI
  armYaw += (sh * 0.5 - armYaw) * Math.min(1, 9 * dt)
  hands.rotation.set(0, -armYaw, p.steerVis * 0.08)
  // looking around turns only your head: the board stays where it is under you
  if (!look.held) {
    const ease = Math.exp(-5 * dt)
    if (state === 'playing') look.yaw *= ease
    if (state === 'playing' && (!p.walking || p.ride)) look.pitch *= ease
  }
  if (Math.abs(look.yaw) + Math.abs(look.pitch) > 0.002) {
    lookQ.copy(camera.quaternion)
    camera.quaternion.premultiply(tmpQ.setFromAxisAngle(UP, -look.yaw)).multiply(tmpQ.setFromAxisAngle(SIDE, look.pitch))
    lookQ.premultiply(tmpQ.copy(camera.quaternion).invert())
    seatN.applyQuaternion(lookQ)
    seatP.applyQuaternion(lookQ)
    if (!p.walking) for (const o of [rig, hollow, contact]) {
      o.position.applyQuaternion(lookQ)
      o.quaternion.premultiply(lookQ)
    }
  }
  seatU.uSeatPlane.value.set(seatN.x, seatN.y, seatN.z, -seatN.dot(seatP) + Math.max(0, seat.over - seat.cover))
  seatU.uSeatLook.value.set(seat.ragged, walkAmt > 0.02 ? 0 : seat.snowOn, seat.water, seat.damp || 0)
  {
    // the leading tip is just under the snow, more so on a nose press; on a tail press it is up in the air and the tail is down
    const soft = onSnow && !p.skim && !p.onRock ? Math.min(1, seat.deep / 0.008) : 0, tail = Math.max(0, -p.press), lead = soft * (0.038 * (1 - tail) + 0.026 * Math.max(0, p.press)), back = soft * 0.04 * tail, k = (stance + 1) / 2
    seatU.uSeatEnds.value.set(back + (lead - back) * k, lead + (back - lead) * k)
  }
  if (seat.water) seatU.uSeatCol.value.copy(WATER_COL)
  else seatU.uSeatCol.value.copy(SNOW_BASE.set(cfg.snowColor)).multiplyScalar(0.93)
  if (state === 'playing' && p.walking && !p.ride && mouse.over && !look.held) {
    camera.updateMatrixWorld()
    markSpot(spotUnder(mouse.x, mouse.y))
  } else pickMark.visible = false
  layTrack(p, bare)
  cutSnow(p, onSnow, bare, pressed)
  if (import.meta.env.DEV && window.__view) { const v = window.__view; camera.position.set(v[0], v[1], v[2]); camera.lookAt(v[3], v[4], v[5]) } // dev: look at a spot from anywhere
  mega.draw(camera)
  post.render(glare, lens)
  dev.drawn()
  if (offNow) { offNow = false; getOff() }
}
// The track is laid where the board is seen on the snow, the way it is seen to lie, once everything is in its place.
function layTrack(p, bare) {
  if (state !== 'playing') return
  const speed = Math.hypot(p.vx, p.vz)
  if (lookBack > 0.02 || p.walking) Object.assign(seen, { x: p.x + Math.sin(p.h + neck) * cutAt * (1 - walkAmt), z: p.z - Math.cos(p.h + neck) * cutAt * (1 - walkAmt), k: 1 })
  hollow.getWorldQuaternion(tmpQ)
  tmpV.set(0, 0, -1).applyQuaternion(tmpQ)
  const at = p.h + p.butter + p.stop * STOP_YAW
  // on foot you break a narrow trail instead of a board track
  const shape = p.ride === 'heli' ? null : p.walking ? (speed > 0.3 ? { rx: -p.vz / speed, rz: p.vx / speed, hw: p.ride ? 0.3 : 0.2 } : null) : p.grounded ? trackShape(p.vx, p.vz, at, p.edge, lookBack > 0.02 ? at : Math.atan2(tmpV.x, -tmpV.z)) : null
  if (shape && !tumble && !p.swim && !p.onRock && !(p.surf && p.surf.deep) && bare > 0.15) tracks.add(seen.x, seen.z, shape.rx, shape.rz, shape.hw * seen.k, cfg, snowFx(p.surf && p.surf.kind), Math.max(Math.abs(p.edge), Math.abs(p.stop), 0.6 * Math.abs(p.press)), { side: -p.edge * 0.9, feet: p.walking && !p.ride, top: floor, roof: !!roofAt(p.x, p.z, p.y, cfg), soft: bare })
  else tracks.lift()
}
// Presses the board and every track near you into the snow, for the snow to be drawn with (cutshader.js).
function cutSnow(p, onSnow, bare, pressed) {
  // how far the leading tip has gone in under the snow, 0..1: not on a tail press, nor turned across the way you go, nor on hard snow
  const tuck = onSnow && !p.skim && !p.onRock ? bare * Math.min(1, seat.deep / 0.02) * (1 - Math.min(1, Math.max(0, -pressed) * 3)) * Math.max(0, 1 - Math.abs(p.stop) * 2) * Math.max(0, Math.cos(p.butter)) : 0
  const from = tuck > 0.05 ? 0.8 - tuck * (0.16 + 0.07 * Math.max(0, pressed)) : 9
  seatU.uSeatCut.value.set(stance > 0 ? from : 9, stance > 0 ? 9 : from)
  if (cfg.quality === 'mobile' || !(cfg.tracks > 0) || state === 'menu' || state === 'map') { seatU.uSeatCut.value.set(9, 9); cut.off(); world.cutNear(); return }
  hollow.visible = false // the snow itself has the hollow in it
  camera.updateMatrixWorld()
  hollow.getWorldQuaternion(tmpQ)
  tmpV.set(0, 0, -1).applyQuaternion(tmpQ).setY(0).normalize()
  if (lookBack > 0.02) tmpV.set(Math.sin(p.h + p.butter), 0, -Math.cos(p.h + p.butter)) // the drawn board turns away with your head; the one in the snow stays under you
  const fx = snowFx(p.surf?.kind), board = onSnow && !p.swim && !p.skim && !tumble && !p.onRock && !roofAt(p.x, p.z, p.y, cfg) ? { x: seen.x, z: seen.z, lead: lookBack > 0.02 ? 1 : stance, press: lookBack > 0.02 ? p.press : pressed, scale: seen.k, tuck, dx: tmpV.x, dz: tmpV.z, deep: tracks.depth || cutDepth(fx) * bare, heap: bare * heapOf(fx) * heapShare(Math.max(Math.abs(p.edge), Math.abs(p.stop))), ragged: fx.ragged } : null
  camera.getWorldDirection(tmpV)
  cut.draw([tracks, ...crew.riders.map((r) => r.tracks)], camera.position.x + tmpV.x * 7, camera.position.z + tmpV.z * 7, board)
  world.cutNear()
}
frame()

// dev server only: lets a test session move the rider to a feature and look at it
if (import.meta.env.DEV) window.__game = { mega, renderer, world, post, sound, dropAt, get state() { return state }, get school() { return school }, get player() { return player }, cfg, weather, get hour() { return hour }, set hour(h) { hour = h }, newRun, hollow, wake, crew, cut, camera, world, mid, far, scene, post, renderer }
if (import.meta.hot) import.meta.hot.dispose(() => location.reload())
