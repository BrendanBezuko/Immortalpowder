// Pure day/night palette (no three.js) so it can be tested. Hour is 0..24.
const hex = (h) => [(h >> 16) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]
const K = (h, top, hor, sun, si, hi, stars) => ({ h, top: hex(top), hor: hex(hor), sun: hex(sun), si, hi, stars })
const NIGHT = [0x05070f, 0x0b1426, 0x8fb0ff, 0.12, 0.45, 1]
const KEYS = [
  K(0, ...NIGHT),
  K(5, 0x1a2040, 0x4a4a70, 0x9fb0ff, 0.2, 0.55, 0.7),
  K(6.5, 0x4a6fa5, 0xf4a56a, 0xffb070, 1.3, 0.9, 0.1),
  K(9, 0x4f8fd8, 0xbcd8f2, 0xfff3e0, 2.2, 1.5, 0),
  K(16.5, 0x4f8fd8, 0xbcd8f2, 0xfff3e0, 2.2, 1.5, 0),
  K(18.5, 0x5a5d9a, 0xf08a5a, 0xff9a60, 1.4, 0.9, 0.1),
  K(20, 0x1d2145, 0x5a3f6a, 0xa0a8ff, 0.25, 0.55, 0.6),
  K(22, ...NIGHT),
  K(24, ...NIGHT),
]
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t)

export function skyAt(hour) {
  const h = ((hour % 24) + 24) % 24
  let i = 0
  while (i < KEYS.length - 2 && h >= KEYS[i + 1].h) i++
  const a = KEYS[i], b = KEYS[i + 1]
  const t = (h - a.h) / (b.h - a.h)
  return {
    top: mix(a.top, b.top, t), hor: mix(a.hor, b.hor, t), sun: mix(a.sun, b.sun, t),
    si: a.si + (b.si - a.si) * t, hi: a.hi + (b.hi - a.hi) * t, stars: a.stars + (b.stars - a.stars) * t,
  }
}

// Direction toward the light source (sun by day, moon by night), unit-ish vector.
export function lightDir(hour) {
  const a = ((hour - 6) / 12) * Math.PI
  let x = Math.cos(a), y = Math.sin(a)
  const moon = y < 0
  if (moon) { x = -x; y = -y }
  const v = [x, Math.max(y, 0.14), 0.35]
  const l = Math.hypot(...v)
  return { dir: v.map((c) => c / l), moon, elevation: y }
}

// Where the sun itself is, also when it is below the horizon: the sky needs that, while the light above never lies quite flat.
export function sunDir(hour) {
  const a = ((hour - 6) / 12) * Math.PI, v = [Math.cos(a), Math.sin(a), 0.35], l = Math.hypot(...v)
  return v.map((c) => c / l)
}

export function clock(hour) {
  const h = ((hour % 24) + 24) % 24
  const hh = Math.floor(h), mm = Math.floor((h - hh) * 60)
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}
