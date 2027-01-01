import { GRAB_POINTS } from './tricks.js'

// Pure scoring so it can be tested and tweaked independently.
export function scoreLanding(ev, combo) {
  if (!ev.clean) return { points: 0, name: 'WIPEOUT', combo: 0, good: false, crash: true }
  if (ev.airTime < 0.45) return { points: 0, name: '', combo, good: false, crash: false }
  const half = Math.round(Math.abs(ev.spin) / Math.PI)
  const flips = Math.round(Math.abs(ev.flip || 0) / (Math.PI * 2))
  let base = Math.round(ev.airTime * 40) + Math.round(ev.drop * 4)
  const corks = Math.round(Math.abs(ev.cork || 0) / (Math.PI * 2))
  if (half > 0) base += half * 90
  if (corks > 0) base += corks * 260
  if (flips > 0) base += flips * 160
  const gp = ev.grabName ? GRAB_POINTS[ev.grabName] || 60 : ev.grab ? 60 : 0
  base += gp
  if (ev.road) base += 250
  const parts = []
  if (ev.road) parts.push('Road gap')
  if (ev.grab) parts.push(ev.grabName || 'Grab')
  if (flips > 0) parts.push((ev.flip > 0 ? 'Front' : 'Back') + 'flip' + (flips > 1 ? ` x${flips}` : ''))
  if (corks > 0) parts.push(`${corks > 2 ? 'Triple ' : corks > 1 ? 'Double ' : ''}${ev.back ? 'Back ' : ''}${ev.rodeo ? 'Rodeo' : 'Cork'} ${corks * 360 + half * 180}`)
  else if (half > 0) parts.push(`${half * 180}`)
  const name = parts.length ? parts.join(' ') : 'Air'
  const points = Math.round(base * (1 + combo * 0.25))
  const big = half >= 2 || flips >= 1 || corks >= 1 || ev.drop > 8 || ev.airTime > 1.5 || !!ev.road
  return { points, name, combo: combo + 1, good: true, crash: false, big }
}

export function scoreButter(half, combo, time = 0, end = '') {
  const points = Math.round((35 * half + Math.min(6, time) * 25) * (1 + combo * 0.25))
  return { points, name: half ? `${end ? end + ' b' : 'B'}utter ${half * 180}` : `${end} press`, combo: combo + 1 }
}

export function scoreGrind(ev, combo) {
  const base = 40 + (ev.on || 0) * 0.5 + ev.time * 140 + (/slide/i.test(ev.name) ? (/^(Nose|Tail)/.test(ev.name) ? 50 : 30) : 0) + (ev.worth || 0) + (ev.press || 0) * 90
  return { points: Math.round(base * (1 + combo * 0.25)), name: ev.on ? `${ev.on} on, ${ev.name}` : ev.name, combo: combo + 1 }
}

// Taps, stalls and wall rides.
export function scorePark(ev, combo) {
  const [base, name] = ev.type === 'bonk' ? [70, `${ev.name[0].toUpperCase()}${ev.name.slice(1)} bonk`]
    : ev.type === 'stall' ? [60 + ev.time * 70, ev.name]
      : [40 + ev.time * 90, 'Wall ride']
  return { points: Math.round(base * (1 + combo * 0.25)), name, combo: combo + 1 }
}

// Live readout while the trick is still in the air. Empty once the rider is down,
// grinding, or has only just left the snow.
export function airCallout({ grounded, airTime = 0, spin = 0, flip = 0, cork = 0, rodeo = false, grabName = '', grind = false } = {}) {
  if (grounded || grind || airTime < 0.15) return ''
  const parts = []
  if (grabName) parts.push(grabName)
  const flipDeg = Math.round(Math.abs(flip) * 180 / Math.PI)
  const spinDeg = Math.round(Math.abs(spin) * 180 / Math.PI)
  if (flipDeg >= 45) parts.push(`${flip > 0 ? 'Front' : 'Back'} ${flipDeg}°`)
  const corkDeg = Math.round(cork * 180 / Math.PI)
  if (corkDeg >= 20) parts.push(`${rodeo ? 'Rodeo' : 'Cork'} ${corkDeg + (spinDeg >= 45 ? spinDeg : 0)}°`)
  else if (spinDeg >= 45) parts.push(`${spinDeg}°`)
  const clock = `${airTime.toFixed(1)}s`
  return parts.length ? `${parts.join(' ')}  ${clock}` : clock
}

// Speed number stays white in the flats and warms toward gold as km/h climbs.
export function speedInk(kmh) {
  const t = Math.min(1, Math.max(0, (kmh - 18) / 55))
  const g = Math.round(255 - 55 * t)
  const b = Math.round(255 - 175 * t)
  return `rgb(255,${g},${b})`
}
