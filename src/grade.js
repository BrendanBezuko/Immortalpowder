// Colour grading (pure, no three.js): what a colourist would do to the picture, following the hour and the weather.
// Neutral is { sat 1, contrast 0, lift 0, shadow/high 0, vignette 0 }. shadow and high: colour added to the dark and the bright end.
const NEUTRAL = { sat: 1, contrast: 0, lift: 0, shadow: [0, 0, 0], high: [0, 0, 0], vignette: 0 }
export const LOOKS = {
  off: NEUTRAL,
  natural: { sat: 1.04, contrast: 0.1, lift: 0, shadow: [-0.004, 0, 0.01], high: [0.006, 0.002, -0.006], vignette: 0.08 },
  cinema: { sat: 1.06, contrast: 0.24, lift: 0.004, shadow: [-0.016, 0.004, 0.026], high: [0.018, 0.006, -0.016], vignette: 0.17 },
  vivid: { sat: 1.3, contrast: 0.2, lift: 0, shadow: [0, 0, 0.012], high: [0.006, 0.003, 0], vignette: 0.06 },
  faded: { sat: 0.84, contrast: -0.05, lift: 0.05, shadow: [0.004, 0.006, 0.02], high: [0.016, 0.008, -0.02], vignette: 0.14 },
}
export const LOOK_OPTIONS = [['cinema', 'Cinematic'], ['natural', 'Natural'], ['vivid', 'Vivid'], ['faded', 'Faded film'], ['off', 'Off']]
const clamp = (x) => Math.min(1, Math.max(0, x))
// s: sine of the sun's height, wx: { gray, dark }
export function gradeFor(look, s, wx) {
  const g = LOOKS[look] || LOOKS.cinema
  if (g === NEUTRAL) return NEUTRAL
  const gold = Math.exp(-(((s - 0.06) / 0.2) ** 2)) * (1 - clamp(wx.gray * 1.4)), night = clamp((-s - 0.12) / 0.2), storm = clamp(wx.gray * 0.6 + wx.dark * 0.6)
  const add = (c, ...with_) => c.map((v, i) => with_.reduce((t, [k, w]) => t + k[i] * w, v))
  return {
    sat: g.sat * (1 + 0.1 * gold - 0.14 * night - 0.2 * storm), // colour goes first in the dark and in bad light
    contrast: g.contrast + 0.05 * gold + 0.1 * storm,
    lift: g.lift,
    shadow: add(g.shadow, [[0.006, -0.004, 0.012], gold], [[-0.004, 0.002, 0.014], night], [[-0.004, 0.003, 0.008], storm]),
    high: add(g.high, [[0.022, 0.006, -0.018], gold], [[-0.012, 0, 0.014], night], [[-0.012, 0.002, 0.01], storm]),
    vignette: g.vignette + 0.06 * storm,
  }
}
