import * as THREE from 'three'
import './style.css'
import { loadConfig } from './config.js'
import { heightAt, gradAt } from './terrain.js'
import { createPlayer, stepPlayer } from './physics.js'
import { scoreLanding } from './scoring.js'
import { World } from './world.js'
import { Crew } from './crew.js'
import { Sound } from './audio.js'
import { Spray, Snowfall } from './particles.js'
import { buildSettings } from './settings.js'
import { makeFirstPersonRig } from './models.js'
import { Sky } from './sky.js'
import { skyAt, lightDir, clock } from './daynight.js'
import { readPad, rumble } from './gamepad.js'
import { setupMap } from './map.js'
import { Tracks } from './tracks.js'

const cfg = loadConfig()
cfg.dem = null // set when a real mountain is chosen
const $ = (id) => document.getElementById(id)
const EYE = 1.3

// ---------- renderer / scene ----------
const canvas = $('game')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFSoftShadowMap
const scene = new THREE.Scene()
scene.fog = new THREE.Fog(0xbcd8f2, 40, 135)
const camera = new THREE.PerspectiveCamera(cfg.fov, 1, 0.1, 600)
camera.rotation.order = 'YXZ'
scene.add(camera)
const hemi = new THREE.HemisphereLight(0xdfeeff, 0x8aa0bf, 1.5)
scene.add(hemi)
const sun = new THREE.DirectionalLight(0xfff3e0, 2.2)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 320 })
sun.shadow.bias = -0.0004
sun.shadow.normalBias = 0.5
scene.add(sun, sun.target)
const lamp = new THREE.SpotLight(0xfff2d0, 0, 90, 0.7, 0.5, 1.2)
const lampTarget = new THREE.Object3D()
lampTarget.position.set(0, -0.4, -10)
camera.add(lamp, lampTarget)
lamp.target = lampTarget

const boardMat = new THREE.MeshLambertMaterial()
const accentMat = new THREE.MeshLambertMaterial()
const { rig, hands } = makeFirstPersonRig(boardMat, accentMat)
rig.position.set(0, -EYE + 0.03, -1.5)
camera.add(rig, hands)

const world = new World(scene)
const crew = new Crew(scene)
const spray = new Spray(scene)
const snowfall = new Snowfall(scene)
const skyDome = new Sky(scene)
const sound = new Sound()
const tracks = new Tracks(scene)
let lookBack = 0

// ---------- state ----------
let state = 'menu' // menu | playing | paused | map
let player, score, combo, hour
let best = Number(localStorage.getItem('powder.best') || 0)
let nextMilestone = 500
const keys = new Set()
let jumpPressed = false
let pitch = 0, roll = 0, shake = 0

function applyLive() {
  camera.fov = cfg.fov
  camera.updateProjectionMatrix()
  boardMat.color.set(cfg.boardColor)
  accentMat.color.set(cfg.boardAccent)
  sound.setVolume(cfg.volume)
  crew.riders.forEach((r, i) => r.mesh.userData.jacketMat.color.set(cfg.crewColor).offsetHSL((i * 0.11) % 1, 0, 0))
}

function newRun() {
  world.rebuild(cfg)
  player = createPlayer(cfg)
  world.update(player.x, player.z, Infinity)
  crew.rebuild(cfg)
  crew.reset(player)
  tracks.clear()
  score = 0
  combo = 0
  nextMilestone = 500
  hour = cfg.timeOfDay
  pitch = roll = shake = 0
  applyLive()
  hud()
}

// ---------- HUD ----------
const el = { speed: $('speed'), dist: $('dist'), score: $('score'), best: $('best'), combo: $('combo'), trick: $('trick'), chat: $('chat'), vig: $('vignette'), clock: $('clock'), place: $('place') }
let trickTimer, chatTimer
function hud() {
  el.speed.textContent = Math.round(Math.hypot(player.vx, player.vz) * 3.6)
  el.dist.textContent = Math.round(Math.hypot(player.x, player.z))
  el.score.textContent = score
  el.best.textContent = 'Best ' + best
  el.combo.textContent = combo > 1 ? `Combo x${(1 + combo * 0.25).toFixed(2)}` : ''
  el.clock.textContent = clock(hour)
  el.place.textContent = cfg.dem ? `${cfg.mountainName} · ${Math.round(player.y)} m` : 'Generated mountain'
}
function flash(text, bad) {
  el.trick.textContent = text
  el.trick.className = 'show' + (bad ? ' bad' : '')
  clearTimeout(trickTimer)
  trickTimer = setTimeout(() => (el.trick.className = ''), 1400)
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

function handle(ev) {
  if (ev.type === 'tree') {
    combo = 0
    flash(ev.what || 'TREE!', true)
    crashFx()
    setTimeout(() => say(crew.shout('oops')), 500)
  } else if (ev.type === 'land') {
    const r = scoreLanding(ev, combo)
    combo = r.combo
    if (r.crash) {
      flash(r.name, true)
      crashFx()
      setTimeout(() => say(crew.shout('oops')), 500)
    } else if (r.good) {
      score += r.points
      flash(`${r.name}  +${r.points}`)
      sound.thump(Math.min(2, ev.impact / 12))
      rumble(0.45, 140, cfg.rumble)
      if (r.big || Math.random() < 0.5) say(crew.shout('cheer'))
      if (score > best) {
        best = score
        localStorage.setItem('powder.best', best)
      }
    } else if (ev.impact > 8) {
      sound.thump(ev.impact / 20)
      rumble(0.25, 80, cfg.rumble)
    }
  }
}

// ---------- input ----------
const MAP = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyW: 'tuck', ArrowUp: 'tuck', KeyS: 'brake', ArrowDown: 'brake', Space: 'jump', KeyQ: 'spinL', KeyE: 'spinR' }
// C (hold) = look back at your line
const settingsEl = $('settings')
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
  if (state === 'map') {
    if (e.code === 'Escape') closeMap()
    return
  }
  if (e.code === 'KeyO' || e.code === 'Tab') {
    e.preventDefault()
    toggleSettings()
    return
  }
  if (state === 'menu') return
  if (e.code === 'KeyG') return void openMap()
  if (e.code === 'KeyP' && settingsEl.hidden) return void (state = state === 'paused' ? 'playing' : 'paused')
  if (e.code === 'KeyM') return void sound.toggleMute()
  if (e.code === 'KeyR') return void newRun()
  if (e.code === 'Space') {
    e.preventDefault()
    if (!keys.has('Space')) jumpPressed = true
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
  if (pad) {
    if (pad.steer) i.steer = pad.steer // analog stick wins over keys when used
    i.tuck ||= pad.tuck
    i.brake ||= pad.brake
    i.spinL ||= pad.spinL
    i.spinR ||= pad.spinR
    i.jumpHeld ||= pad.jumpHeld
    i.jumpPressed ||= pad.jumpPressed
  }
  return i
}

// ---------- menu / settings / map ----------
const panel = buildSettings(settingsEl, cfg, {
  onLive: (k) => {
    if (k === 'timeOfDay' || k === '*') hour = cfg.timeOfDay
    applyLive()
  },
  onApply: () => newRun(),
  onClose: () => toggleSettings(false),
})
function toggleSettings(force) {
  if (state === 'menu' || state === 'map') return
  const open = force ?? settingsEl.hidden
  settingsEl.hidden = !open
  if (open) state = 'paused'
  else {
    panel.apply()
    state = 'playing'
  }
}
$('close-settings').addEventListener('click', () => toggleSettings(false))

function startGame() {
  sound.start()
  sound.setVolume(cfg.volume)
  $('menu').hidden = true
  $('hud').hidden = false
  state = 'playing'
}
$('start').addEventListener('click', startGame)

let cameFrom = 'menu'
const mapUI = setupMap($('map'), {
  onClose: () => closeMap(),
  onProcedural: () => {
    cfg.dem = null
    newRun()
    closeMap(true)
  },
  onRide: (dem, pick) => {
    cfg.dem = dem
    cfg.mountainName = pick.name
    newRun()
    closeMap(true)
  },
})
function openMap() {
  cameFrom = state
  state = 'map'
  mapUI.open()
}
function closeMap(ride = false) {
  mapUI.close()
  if (ride) {
    if (cameFrom === 'menu') startGame()
    else state = 'playing'
  } else state = cameFrom
}
$('open-map').addEventListener('click', openMap)

// ---------- main loop ----------
function resize() {
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()
newRun()

const clockT = new THREE.Clock()
let t = 0
const tmpC = new THREE.Color()
function frame() {
  requestAnimationFrame(frame)
  const dt = Math.min(clockT.getDelta(), 1 / 30)
  t += dt
  const p = player
  const pad = readPad()
  const lookHeld = state !== 'menu' && state !== 'map' && (keys.has('KeyC') || !!pad?.look)

  if (pad) {
    if (state === 'menu' && pad.jumpPressed) startGame()
    else if (pad.pause && (state === 'playing' || state === 'paused') && settingsEl.hidden) state = state === 'paused' ? 'playing' : 'paused'
    else if (pad.restart && state === 'playing') newRun()
    else if (pad.settings) toggleSettings()
  }

  if (state === 'playing') {
    hour = (hour + (cfg.dayLength > 0 ? (dt * 24) / (cfg.dayLength * 60) : 0)) % 24
    for (const ev of stepPlayer(p, readInput(pad), cfg, dt)) handle(ev)
    crew.update(p, dt)
    const speed = Math.hypot(p.vx, p.vz)
    const idle = crew.idle(dt, speed)
    if (idle) say(idle)
    sound.update(speed, p.skid, p.grounded)

    if (p.grounded && speed > 3) {
      const n = Math.round(speed * 0.25 + p.skid * 8)
      const rx = Math.cos(p.h), rz = Math.sin(p.h)
      const side = (p.vx * rx + p.vz * rz) >= 0 ? 1 : -1
      for (let i = 0; i < n; i++)
        spray.emit(p.x, p.y + 0.2, p.z, -p.vx * 0.15 + side * rx * (2 + Math.random() * 3 * p.skid) + (Math.random() - 0.5), 1.5 + Math.random() * 2.5, -p.vz * 0.15 + side * rz * (2 + Math.random() * 3 * p.skid) + (Math.random() - 0.5))
    }
    tracks.mesh.visible = cfg.tracks > 0
    if (p.grounded) tracks.add(p.x, p.z, Math.cos(p.h), Math.sin(p.h), 0.16 + p.skid * 0.25, cfg)
    else tracks.lift()
    world.update(p.x, p.z)
    if (p.y < heightAt(p.x, p.z, cfg) - 80) newRun() // safety net
    if (Math.hypot(p.x, p.z) > nextMilestone) {
      score += nextMilestone
      flash(`${nextMilestone} m  +${nextMilestone}`)
      say(crew.shout('cheer'))
      nextMilestone += 500
    }
    hud()
  }
  spray.update(dt)
  snowfall.update(dt, camera.position, cfg.snowfall)

  // ---------- day / night ----------
  const sky = skyAt(hour)
  const light = lightDir(hour)
  scene.fog.color.setRGB(sky.hor[0], sky.hor[1], sky.hor[2], THREE.SRGBColorSpace)
  scene.background = scene.fog.color
  hemi.color.setRGB(...sky.top, THREE.SRGBColorSpace).lerp(tmpC.set(0xffffff), 0.45)
  hemi.groundColor.setRGB(...sky.hor, THREE.SRGBColorSpace).multiplyScalar(0.7)
  hemi.intensity = sky.hi
  sun.color.setRGB(...sky.sun, THREE.SRGBColorSpace)
  sun.intensity = sky.si
  sun.target.position.set(p.x, p.y, p.z)
  sun.position.set(p.x + light.dir[0] * 120, p.y + light.dir[1] * 120, p.z + light.dir[2] * 120)
  lamp.intensity = cfg.headlamp * sky.stars * 700
  skyDome.update(camera.position, sky, light)

  // ---------- camera ----------
  const fx = Math.sin(p.h), fz = -Math.cos(p.h)
  let targetPitch
  if (p.grounded) {
    const { gx, gz } = gradAt(p.x, p.z, cfg)
    targetPitch = Math.atan(gx * fx + gz * fz) - 0.12
  } else {
    targetPitch = Math.atan2(p.vy, Math.hypot(p.vx, p.vz)) * 0.6 - 0.1
  }
  pitch += (targetPitch - pitch) * Math.min(1, 5 * dt)
  const speedNow = Math.hypot(p.vx, p.vz)
  const fovT = cfg.fov + Math.min(1, speedNow / 30) * 18 * cfg.fovKick
  if (Math.abs(camera.fov - fovT) > 0.05) {
    camera.fov += (fovT - camera.fov) * Math.min(1, 4 * dt)
    camera.updateProjectionMatrix()
  }
  lookBack += ((lookHeld ? 1 : 0) - lookBack) * Math.min(1, 9 * dt)
  roll += (-p.steerVis * 0.14 * Math.min(1, speedNow / 15) - roll) * Math.min(1, 6 * dt)
  shake = Math.max(0, shake - dt * 2)
  camera.position.set(p.x, p.y + EYE + Math.sin(t * 40) * 0.01 * Math.min(1, speedNow / 20) * (p.grounded ? 1 : 0), p.z)
  camera.rotation.set(
    pitch * (1 - 2 * lookBack) + Math.sin(t * 50) * 0.02 * shake,
    -(p.h + (p.grounded ? p.yawOff : p.spin + p.yawOff)) + Math.PI * lookBack,
    roll + Math.sin(t * 35) * 0.04 * shake + (p.crashT > 0 ? Math.sin(t * 9) * 0.03 : 0),
    'YXZ'
  )
  rig.visible = hands.visible = lookBack < 0.35
  rig.rotation.y = p.grounded ? -p.steerVis * 0.25 : 0
  hands.rotation.z = p.steerVis * 0.08
  renderer.render(scene, camera)
}
frame()

if (import.meta.hot) import.meta.hot.dispose(() => location.reload())
