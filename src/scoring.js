// Pure scoring so it can be tested and tweaked independently.
export function scoreLanding(ev, combo) {
  if (!ev.clean) return { points: 0, name: 'WIPEOUT', combo: 0, good: false, crash: true }
  if (ev.airTime < 0.45) return { points: 0, name: '', combo, good: false, crash: false }
  const half = Math.round(Math.abs(ev.spin) / Math.PI)
  let base = Math.round(ev.airTime * 40) + Math.round(ev.drop * 4)
  if (half > 0) base += half * 90
  if (ev.grab) base += 60
  const name = (ev.grab ? 'Grab ' : '') + (half > 0 ? `${half * 180}` : 'Air')
  const points = Math.round(base * (1 + combo * 0.25))
  const big = half >= 2 || ev.drop > 8 || ev.airTime > 1.5
  return { points, name, combo: combo + 1, good: true, crash: false, big }
}
