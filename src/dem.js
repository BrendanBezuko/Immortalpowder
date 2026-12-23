// Real-world elevation: AWS "Terrarium" terrain tiles (public, no key, CORS-enabled).
// Only tile coordinates are requested. No identity, no cookies, nothing stored remotely.
import { tileBlob } from './tiles.js'
import { decodePng } from './png.js'

export const TILE_URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`

export function lonLatToTile(lon, lat, z) {
  const n = 2 ** z
  const r = (lat * Math.PI) / 180
  return {
    x: ((lon + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n,
  }
}

// Tile x wraps at the date line. Tile y does not exist past the mercator poles, so clamp it.
export function wrapTileX(x, z) {
  const n = 2 ** z
  return ((x % n) + n) % n
}
export function clampTileY(y, z) {
  const n = 2 ** z
  return Math.min(n - 1, Math.max(0, y))
}
export const metersPerPixel = (lat, z) => (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z
export const decodeTerrarium = (r, g, b) => r * 256 + g + b / 256 - 32768

// Rough tree line (metres) by latitude. Approximation only; used for forest/rock placement.
export const treelineAt = (lat) => Math.max(300, 2000 + (60 - Math.abs(lat)) * 40)

// Pixels of one tile: { data, bpp }. Decoded from the file itself (see png.js); the canvas is only a last resort.
async function loadTile(z, x, y) {
  const blob = await tileBlob(TILE_URL(z, x, y))
  try {
    return await decodePng(await blob.arrayBuffer())
  } catch {
    const bm = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
    const c = document.createElement('canvas')
    c.width = c.height = 256
    const cx = c.getContext('2d', { willReadFrequently: true })
    cx.drawImage(bm, 0, 0)
    return { data: cx.getImageData(0, 0, 256, 256).data, bpp: 4 }
  }
}

// Takes out single bad pixels: anything standing far above or below every neighbour's middle value. Real summits
// are never this sharp (the steepest true pixel in the tiles is a few tens of metres from its neighbours).
export function despike(data, size, limit = 60) {
  let fixed = 0
  const n = new Float32Array(8)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const i = y * size + x, h = data[i]
      const l = data[x ? i - 1 : i + 1], r = data[x < size - 1 ? i + 1 : i - 1]
      if (Math.abs(h - (l + r) / 2) < limit) continue
      let k = 0
      for (let b = -1; b <= 1; b++)
        for (let a = -1; a <= 1; a++) {
          if (!a && !b) continue
          const yy = Math.min(size - 1, Math.max(0, y + b)), xx = Math.min(size - 1, Math.max(0, x + a))
          n[k++] = data[yy * size + xx]
        }
      n.sort()
      const mid = (n[3] + n[4]) / 2
      if (Math.abs(h - mid) > limit) {
        data[i] = mid
        fixed++
      }
    }
  return fixed
}

// Builds a (2r+1)^2-tile mosaic centred on the pick. World origin (0,0) = the pick; +x east, +z south.
export async function loadDem(lon, lat, { z = 13, radius = 1, onProgress = () => {} } = {}) {
  const t = lonLatToTile(lon, lat, z)
  const tx = Math.floor(t.x), ty = Math.floor(t.y)
  const tiles = 2 * radius + 1
  const size = tiles * 256
  const data = new Float32Array(size * size)
  let done = 0
  const jobs = []
  const inflight = new Map()
  const cachedTile = (x, y) => {
    const key = x + '/' + y
    if (!inflight.has(key)) inflight.set(key, loadTile(z, x, y))
    return inflight.get(key)
  }
  for (let j = 0; j < tiles; j++)
    for (let i = 0; i < tiles; i++)
      jobs.push(
        cachedTile(wrapTileX(tx - radius + i, z), clampTileY(ty - radius + j, z)).then(({ data: px, bpp }) => {
          for (let y = 0; y < 256; y++)
            for (let x = 0; x < 256; x++) {
              const k = (y * 256 + x) * bpp
              data[(j * 256 + y) * size + i * 256 + x] = decodeTerrarium(px[k], px[k + 1], px[k + 2])
            }
          onProgress(++done / jobs.length)
        })
      )
  await Promise.all(jobs)
  despike(data, size)
  return {
    data, size, res: metersPerPixel(lat, z), lat, lon, z,
    gx: t.x * 256, gy: t.y * 256, // pick position on the whole web map, in pixels at zoom z
    px0: (t.x - (tx - radius)) * 256, // pick position inside the mosaic, in pixels
    pz0: (t.y - (ty - radius)) * 256,
    treeline: treelineAt(lat),
  }
}

// True when the chosen point (world origin), not the mosaic center, is near the ocean.
export function isSeaLevel(dem, limit = 20) {
  return demHeight(dem, 0, 0) < limit
}

export function demHeight(dem, x, z) {
  const fx = Math.min(dem.size - 1.001, Math.max(0, x / dem.res + dem.px0))
  const fz = Math.min(dem.size - 1.001, Math.max(0, z / dem.res + dem.pz0))
  const ix = Math.floor(fx), iz = Math.floor(fz)
  const u = fx - ix, v = fz - iz
  const d = dem.data, s = dem.size
  const a = d[iz * s + ix], b = d[iz * s + ix + 1], c = d[(iz + 1) * s + ix], e = d[(iz + 1) * s + ix + 1]
  return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v
}

// Approximate summit/resort coordinates. region drives the default snow character (see snow.js REGIONS).
export const PRESETS = [
  { group: 'Japan', region: 'japan', name: 'Niseko Annupuri', lat: 42.8528, lon: 140.6417 },
  { group: 'Japan', region: 'japan', name: 'Mt Yotei', lat: 42.8269, lon: 140.8114 },
  { group: 'Japan', region: 'japan', name: 'Hakuba Happo-one', lat: 36.6986, lon: 137.8286 },
  { group: 'Japan', region: 'japan', name: 'Myoko Kogen', lat: 36.8943, lon: 138.1752 },
  { group: 'Japan', region: 'japan', name: 'Furano', lat: 43.3447, lon: 142.3856 },
  { group: 'Japan', region: 'japan', name: 'Nozawa Onsen', lat: 36.923, lon: 138.44 },
  { group: 'Japan', region: 'japan', name: 'Zao (snow monsters)', lat: 38.1432, lon: 140.4433 },
  { group: 'Japan', region: 'japan', name: 'Mount Fuji', lat: 35.3606, lon: 138.7274 },
  { group: 'Alps', region: 'alps', name: 'Matterhorn, Switzerland', lat: 45.9763, lon: 7.6586 },
  { group: 'Alps', region: 'alps', name: 'Mont Blanc, France', lat: 45.8326, lon: 6.8652 },
  { group: 'Alps', region: 'alps', name: 'St. Anton, Austria', lat: 47.1293, lon: 10.2686 },
  { group: 'Alps', region: 'alps', name: 'Verbier, Switzerland', lat: 46.0961, lon: 7.2288 },
  { group: 'Alps', region: 'alps', name: 'Cortina, Italy', lat: 46.537, lon: 12.1357 },
  { group: 'North America', region: 'coastal', name: 'Whistler, Canada', lat: 50.0589, lon: -122.9482 },
  { group: 'North America', region: 'coastal', name: 'Mount Baker, USA', lat: 48.857, lon: -121.6671 },
  { group: 'North America', region: 'coastal', name: 'Mount Hood, USA', lat: 45.3735, lon: -121.6959 },
  { group: 'North America', region: 'rockies', name: 'Revelstoke, Canada', lat: 51.0027, lon: -118.163 },
  { group: 'North America', region: 'rockies', name: 'Banff Sunshine, Canada', lat: 51.0787, lon: -115.7666 },
  { group: 'North America', region: 'rockies', name: 'Jackson Hole, USA', lat: 43.5872, lon: -110.8479 },
  { group: 'North America', region: 'rockies', name: 'Alta, USA', lat: 40.5884, lon: -111.6386 },
  { group: 'North America', region: 'rockies', name: 'Aspen Highlands, USA', lat: 39.1822, lon: -106.8556 },
  { group: 'North America', region: 'southern', name: 'Mammoth, USA', lat: 37.6308, lon: -119.0326 },
  { group: 'Big mountains', region: 'alaska', name: 'Denali, USA', lat: 63.0692, lon: -151.007 },
  { group: 'Big mountains', region: 'alaska', name: 'Thompson Pass (Valdez), USA', lat: 61.1333, lon: -145.7167 },
  { group: 'Big mountains', region: 'alaska', name: 'Mount Everest, Nepal', lat: 27.9881, lon: 86.925 },
  { group: 'Southern hemisphere', region: 'southern', name: 'The Remarkables, New Zealand', lat: -45.0494, lon: 168.8187 },
  { group: 'Southern hemisphere', region: 'southern', name: 'Portillo, Chile', lat: -32.8359, lon: -70.1292 },
]
export const randomPreset = (rnd = Math.random) => PRESETS[Math.floor(rnd() * PRESETS.length)]
