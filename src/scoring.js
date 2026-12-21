import { GRAB_POINTS } from './tricks.js'

// Pure scoring so it can be tested and tweaked independently.
export function scoreLanding(ev, combo) {
  if (!ev.clean) return { points: 0, name: 'WIPEOUT', combo: 0, good: false, crash: true }
  if (ev.airTime < 0.45) return { points: 0, name: '', combo, good: false, crash: false }
  const half = Math.round(Math.abs(ev.spin) / Math.PI)
  const flips = Math.round(Math.abs(ev.flip || 0) / (Math.PI * 2))
  let base = Math.round(ev.airTime * 40) + Math.round(ev.drop * 4)
  if (half > 0) base += half * 90
  if (flips > 0) base += flips * 160
  const gp = ev.grabName ? GRAB_POINTS[ev.grabName] || 60 : ev.grab ? 60 : 0
  base += gp
  const parts = []
  if (ev.grab) parts.push(ev.grabName || 'Grab')
  if (flips > 0) parts.push((ev.flip > 0 ? 'Front' : 'Back') + 'flip' + (flips > 1 ? ` x${flips}` : ''))
  if (half > 0) parts.push(`${half * 180}`)
  const name = parts.length ? parts.join(' ') : 'Air'
  const points = Math.round(base * (1 + combo * 0.25))
  const big = half >= 2 || flips >= 1 || ev.drop > 8 || ev.airTime > 1.5
  return { points, name, combo: combo + 1, good: true, crash: false, big }
}

export function scoreButter(half, combo) {
  const points = Math.round(35 * half * (1 + combo * 0.25))
  return { points, name: `Butter ${half * 180}`, combo: combo + 1 }
}

export function scoreGrind(ev, combo) {
  const base = 40 + ev.time * 140 + (/Boardslide/.test(ev.name) ? 30 : 0)
  return { points: Math.round(base * (1 + combo * 0.25)), name: ev.name, combo: combo + 1 }
}
