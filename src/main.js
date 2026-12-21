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

const cfg = loadConfig()
const $ = (id) => document.getElementById(id)
const EYE = 1.3

// ---------- renderer / scene ----------
const canvas = $('game')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true })
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio))
const scene = new THREE.Scene()
scene.fog = new THREE.Fog(cfg.skyColor, 40, 135)
const camera = new THREE.PerspectiveCamera(cfg.fov, 1, 0.1, 400)
camera.rotation.order = 'YXZ'
scene.add(camera)
scene.add(new THREE.HemisphereLight(0xdfeeff, 0x8aa0bf, 1.5))
const sun = new THREE.DirectionalLight(0xfff3e0, 2.2)
sun.position.set(-40, 80, 30)
scene.add(sun)

// the rider's board, parented to the camera so it sits at the bottom of the view
const boardMat = new THREE.MeshLambertMaterial()
const accentMat = new THREE.MeshLambertMaterial()
const board = new THREE.Group()
const deck = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.05, 1.9), boardMat)
const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 1.9), accentMat)
board.add(deck, stripe)
board.position.set(0, -EYE + 0.05, -1.3)
camera.add(board)

const world = new World(scene)
const crew = new Crew(scene)
const spray = new Spray(scene)
const snowfall = new Snowfall(scene)
let nextMilestone = 500
const sound = new Sound()

// ---------- state ----------
let state = 'menu' // menu | playing | paused
let player, score, combo, best
best = Number(localStorage.getItem('powder.best') || 0)
const settingsEl = $('settings')
const keys = new Set()
let jumpPressed = false
let pitch = 0, roll = 0, shake = 0

function applyLive() {
  scene.background = new THREE.Color(cfg.skyColor)
  scene.fog.color.set(cfg.skyColor)
  boardMat.color.set(cfg.boardColor)
  accentMat.color.set(cfg.boardAccent)
  sound.setVolume(cfg.volume)
  crew.riders.forEach((r, i) => r.mesh.children[0].material.color.set(cfg.crewColor).offsetHSL((i * 0.11) % 1, 0, 0))
}

function newRun() {
  world.rebuild(cfg)
  player = createPlayer(cfg)
  world.update(player.x, player.z, Infinity)
  crew.rebuild(cfg)
  crew.reset(player)
  score = 0
  combo = 0
  nextMilestone = 500
  pitch = roll = shake = 0
  applyLive()
  hud()
}

// ---------- HUD ----------
const el = { speed: $('speed'), dist: $('dist'), score: $('score'), best: $('best'), combo: $('combo'), trick: $('trick'), chat: $('chat'), vig: $('vignette') }
let trickTimer, chatTimer
function hud() {
  el.speed.textContent = Math.round(Math.hypot(player.vx, player.vz) * 3.6)
  el.dist.textContent = Math.max(0, Math.round(-player.z))
  el.score.textContent = score
  el.best.textContent = 'Best ' + best
  el.combo.textContent = combo > 1 ? `Combo x${(1 + combo * 0.25).toFixed(2)}` : ''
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
  shake = 1
  el.vig.className = 'crash'
  setTimeout(() => (el.vig.className = ''), 250)
}

function handle(ev) {
  if (ev.type === 'tree') {
    combo = 0
    flash('TREE!', true)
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
      if (r.big || Math.random() < 0.5) say(crew.shout('cheer'))
      if (score > best) {
        best = score
        localStorage.setItem('powder.best', best)
      }
    } else if (ev.impact > 8) sound.thump(ev.impact / 20)
  }
}

// ---------- input ----------
const MAP = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyW: 'tuck', ArrowUp: 'tuck', KeyS: 'brake', ArrowDown: 'brake', Space: 'jump', KeyQ: 'spinL', KeyE: 'spinR' }
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return
  if (e.code === 'KeyO' || e.code === 'Tab') {
    e.preventDefault()
    toggleSettings()
    return
  }
  if (e.code === 'KeyP' && state !== 'menu' && settingsEl.hidden) return void (state = state === 'paused' ? 'playing' : 'paused')
  if (e.code === 'KeyM') return void sound.toggleMute()
  if (e.code === 'KeyR' && state !== 'menu') return void newRun()
  if (e.code === 'Space') {
    e.preventDefault()
    if (!keys.has('Space')) jumpPressed = true
  }
  keys.add(e.code)
})
addEventListener('keyup', (e) => keys.delete(e.code))
addEventListener('blur', () => keys.clear())

function readInput() {
  const i = {}
  for (const [code, name] of Object.entries(MAP)) if (keys.has(code)) i[name] = true
  i.jumpHeld = !!i.jump
  i.jumpPressed = jumpPressed
  jumpPressed = false
  return i
}

// ---------- menu / settings ----------
const panel = buildSettings(settingsEl, cfg, {
  onLive: () => applyLive(),
  onApply: () => newRun(),
  onClose: () => toggleSettings(false),
})
function toggleSettings(force) {
  if (state === 'menu') return
  const open = force ?? settingsEl.hidden
  settingsEl.hidden = !open
  if (open) state = 'paused'
  else {
    panel.apply()
    state = 'playing'
  }
}
$('close-settings').addEventListener('click', () => toggleSettings(false))
$('start').addEventListener('click', () => {
  sound.start()
  sound.setVolume(cfg.volume)
  $('menu').hidden = true
  $('hud').hidden = false
  state = 'playing'
})

// ---------- main loop ----------
function resize() {
  renderer.setSize(innerWidth, innerHeight, false)
  camera.aspect = innerWidth / innerHeight
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize)
resize()
newRun()

const clock = new THREE.Clock()
let t = 0
function frame() {
  requestAnimationFrame(frame)
  const dt = Math.min(clock.getDelta(), 1 / 30)
  t += dt
  const p = player

  if (state === 'playing') {
    const input = readInput()
    for (const ev of stepPlayer(p, input, cfg, dt)) handle(ev)
    crew.update(p, dt)
    const speed = Math.hypot(p.vx, p.vz)
    const idle = crew.idle(dt, speed)
    if (idle) say(idle)
    sound.update(speed, p.skid, p.grounded)

    // snow spray off the edges when carving / skidding, plus a powder trail
    if (p.grounded && speed > 3) {
      const n = Math.round(speed * 0.25 + p.skid * 8)
      const rx = Math.cos(p.h), rz = Math.sin(p.h)
      const side = (p.vx * rx + p.vz * rz) >= 0 ? 1 : -1
      for (let i = 0; i < n; i++)
        spray.emit(p.x, p.y + 0.2, p.z, -p.vx * 0.15 + side * rx * (2 + Math.random() * 3 * p.skid) + (Math.random() - 0.5), 1.5 + Math.random() * 2.5, -p.vz * 0.15 + side * rz * (2 + Math.random() * 3 * p.skid) + (Math.random() - 0.5))
    }
    world.update(p.x, p.z)
    if (p.y < heightAt(p.x, p.z, cfg) - 80) newRun() // safety net
    if (-p.z > nextMilestone) {
      score += nextMilestone
      flash(`${nextMilestone} m  +${nextMilestone}`)
      say(crew.shout('cheer'))
      nextMilestone += 500
    }
    hud()
  }
  spray.update(dt)
  snowfall.update(dt, camera.position, cfg.snowfall)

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
  roll += (-p.steerVis * 0.14 * Math.min(1, speedNow / 15) - roll) * Math.min(1, 6 * dt)
  shake = Math.max(0, shake - dt * 2)
  camera.position.set(p.x, p.y + EYE + Math.sin(t * 40) * 0.01 * Math.min(1, speedNow / 20) * (p.grounded ? 1 : 0), p.z)
  camera.rotation.set(
    pitch + Math.sin(t * 50) * 0.02 * shake,
    -(p.h + (p.grounded ? p.yawOff : p.spin + p.yawOff)),
    roll + Math.sin(t * 35) * 0.04 * shake + (p.crashT > 0 ? Math.sin(t * 9) * 0.03 : 0),
    'YXZ'
  )
  board.rotation.y = p.grounded ? -p.steerVis * 0.25 : 0
  board.rotation.x = p.grounded ? 0 : 0.2 // nose pitched up/down feel is cosmetic
  renderer.render(scene, camera)
}
frame()

if (import.meta.hot) import.meta.hot.dispose(() => location.reload())
