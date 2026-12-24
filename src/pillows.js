// Fat pillows shoulder to shoulder, each on its own boulder: flat on top, steep at the sides, a crease between
// neighbours. Pure. down, across: metres in the field's own frame; S: from one pillow to the next.
import { hash2 } from './terrain.js'

export function pillowTops(down, across, S, kx, ky, seed) {
  const j0 = Math.floor(down / S)
  let top = 0
  for (let j = j0 - 1; j <= j0 + 1; j++) {
    const shift = j & 1 ? 0.5 : 0, i0 = Math.floor(across / S - shift)
    for (let i = i0 - 1; i <= i0 + 1; i++) {
      const h = (n) => hash2(kx * 97 + i, ky * 89 + j, seed + n)
      const pa = (i + 0.5 + shift + (h(720) - 0.5) * 0.3) * S, pd = (j + 0.5 + (h(721) - 0.5) * 0.3) * S
      const R = S * (0.6 + 0.12 * h(723)), A = 2.2 + 2 * h(722)
      const ea = (across - pa) / R, ed = (down - pd) / (down < pd ? R * 1.15 : R * 0.95), d2 = ea * ea + ed * ed
      if (d2 < 1) top = Math.max(top, A * (1 - d2 * d2))
    }
  }
  return top
}
