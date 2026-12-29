// How sunlight scatters in the air (pure, no three.js). Air molecules throw blue light about far more than red (Rayleigh),
// dust and fine ice throw all of it, mostly onwards (Mie), and ozone takes out some of the orange. Following the light
// through all three gives the blue overhead, the pale horizon, red sunsets and the blue band of the earth's shadow.
// Distances in km. Coefficients: Hillaire 2020 and Bruneton 2017 (docs/references.md); written from the formulas.
const GROUND = 6360, TOP = 6460, EYE = GROUND + 2.2 // you stand high on a mountain
const RAY = [5.802e-3, 13.558e-3, 33.1e-3], MIE = 3.996e-3, MIE_OUT = 4.44e-3, OZONE = [0.65e-3, 1.881e-3, 0.085e-3]
const AGAIN = [0.7, 0.85, 1.6] // light on its second bounce comes from a blue sky
export const G = 0.8 // how strongly dust throws light onwards
export const AZ = 32, EL = 48 // the table: columns round from the sun, rows up from the horizon
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x))
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t) }
export const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722
export const phaseR = (mu) => 0.0596831 * (1 + mu * mu)
export const phaseM = (mu) => (0.1193662 * (1 - G * G) * (1 + mu * mu)) / ((2 + G * G) * Math.pow(1 + G * G - 2 * G * mu, 1.5))

const airAt = (h) => Math.exp(-h / 8), dustAt = (h) => Math.exp(-h / 1.2), ozoneAt = (h) => Math.max(0, 1 - Math.abs(h - 25) / 15)
const toTop = (r, mu) => -r * mu + Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + TOP * TOP))
const hitsGround = (r, mu) => mu < 0 && r * r * (mu * mu - 1) + GROUND * GROUND > 0

// what is left of sunlight at radius r, coming from a sun whose height above the horizontal has the sine mu
export function sunThrough(r, mu, out = [0, 0, 0]) {
  if (hitsGround(r, mu)) return (out[0] = out[1] = out[2] = 0), out
  const N = 20, L = toTop(r, mu)
  let a = 0, d = 0, o = 0
  for (let i = 0; i < N; i++) { // closer steps near the start, where the air is thick
    const t0 = (i / N) ** 2 * L, t1 = ((i + 1) / N) ** 2 * L, t = (t0 + t1) / 2, h = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * mu * t) - GROUND)
    a += airAt(h) * (t1 - t0); d += dustAt(h) * (t1 - t0); o += ozoneAt(h) * (t1 - t0)
  }
  for (let k = 0; k < 3; k++) out[k] = Math.exp(-(RAY[k] * a + MIE_OUT * d + OZONE[k] * o))
  return out
}

// The same, read from a table made once: the sky asks for it tens of thousands of times. Rows by height, columns by the sun's
// height, both closer together where it changes fast (near the ground, near the horizon).
const TH = 48, TM = 128
let through = null
function fillThrough() {
  through = new Float32Array(TH * TM * 3)
  const c = [0, 0, 0]
  for (let j = 0; j < TH; j++) for (let i = 0; i < TM; i++) {
    const h = (j / (TH - 1)) ** 2 * (TOP - GROUND), m = (i / (TM - 1)) * 2 - 1
    through.set(sunThrough(GROUND + h, Math.sign(m) * m * m, c), (j * TM + i) * 3)
  }
}
function sunRead(r, mu, out) {
  const v = Math.sqrt(clamp((r - GROUND) / (TOP - GROUND))) * (TH - 1), u = (Math.sign(mu) * Math.sqrt(Math.min(1, Math.abs(mu))) * 0.5 + 0.5) * (TM - 1)
  const j = Math.min(TH - 2, Math.floor(v)), i = Math.min(TM - 2, Math.floor(u)), a = u - i, b = v - j, o = (j * TM + i) * 3, q = o + TM * 3
  for (let k = 0; k < 3; k++) out[k] = (through[o + k] * (1 - a) + through[o + 3 + k] * a) * (1 - b) + (through[q + k] * (1 - a) + through[q + 3 + k] * a) * b
}

// Light reaching the eye from the direction with height sine y, az radians round from the sun, for a sun at height sine s.
// Returns the molecules' share and the dust's, before each one's phase (which the shader applies, so the glow stays crisp).
function gather(y, az, s, ray, mie) {
  const N = 24, L = toTop(EYE, y), c = Math.sqrt(1 - y * y), sc = Math.sqrt(1 - s * s), mu = y * s + c * sc * Math.cos(az), sunT = [0, 0, 0], again = [0, 0, 0]
  let a = 0, d = 0, o = 0
  ray.fill(0); mie.fill(0)
  for (let i = 0; i < N; i++) {
    const t0 = (i / N) ** 2 * L, t1 = ((i + 1) / N) ** 2 * L, dt = t1 - t0, t = (t0 + t1) / 2
    const r = Math.sqrt(EYE * EYE + t * t + 2 * EYE * y * t), h = Math.max(0, r - GROUND), A = airAt(h), D = dustAt(h), O = ozoneAt(h)
    const up = (EYE * s + t * mu) / r // the sun's height where this bit of air is
    sunRead(r, up, sunT)
    // light that has already bounced once, off other air and the snow: soft, from everywhere, and it outlasts the sunset
    const day = 0.1 * smooth(-0.14, 0.3, up)
    sunRead(r, Math.max(up, 0.12), again)
    for (let k = 0; k < 3; k++) {
      const seen = Math.exp(-(RAY[k] * (a + A * dt / 2) + MIE_OUT * (d + D * dt / 2) + OZONE[k] * (o + O * dt / 2))) * dt
      ray[k] += seen * (RAY[k] * A * sunT[k] + ((RAY[k] * A + MIE * D) * day * again[k] * AGAIN[k]) / phaseR(mu))
      mie[k] += seen * MIE * D * sunT[k]
    }
    a += A * dt; d += D * dt; o += O * dt
  }
  return mu
}

// The whole sky for one height of the sun: two tables (RGBA rows, horizon first) and the colours read off them.
export function skyTable(s, out = { ray: new Float32Array(AZ * EL * 4), mie: new Float32Array(AZ * EL * 4) }) {
  if (!through) fillThrough()
  const r = [0, 0, 0], m = [0, 0, 0], hor = [0, 0, 0], top = [0, 0, 0]
  for (let j = 0; j < EL; j++) for (let i = 0; i < AZ; i++) {
    const y = (j / (EL - 1)) ** 2, az = (i / (AZ - 1)) * Math.PI, o = (j * AZ + i) * 4, mu = gather(y, az, s, r, m)
    for (let k = 0; k < 3; k++) {
      out.ray[o + k] = r[k]; out.mie[o + k] = m[k]
      const c = r[k] * phaseR(mu) + m[k] * phaseM(mu)
      if (j === 4 && i >= AZ / 2) hor[k] += c / (AZ / 2) // just above the horizon, on the side away from the sun
      if (j === EL - 1 && i === 0) top[k] = c
      if (j === 4 && i === 0) (out.glow ||= [0, 0, 0])[k] = m[k]
    }
    out.ray[o + 3] = out.mie[o + 3] = 1
  }
  out.hor = hor; out.top = top
  const t = sunThrough(EYE, Math.max(s, 0)), p = Math.max(...t, 1e-6)
  out.sun = t.map((v) => v / p) // the colour of the sun's disc
  return out
}

// How much of the sky is this one: none at night (the palette in daynight.js has the moonlit sky) or under heavy cloud.
export const clearness = (s, wx) => smooth(-0.12, -0.05, s) * clamp(1 - wx.gray * 1.5) * clamp(1 - wx.dark * 2)
