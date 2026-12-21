// Real-world elevation: AWS "Terrarium" terrain tiles (public, no key, CORS-enabled).
// Only tile coordinates are requested. No identity, no cookies, nothing stored remotely.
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

function loadTile(z, x, y) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = c.height = 256
      const cx = c.getContext('2d', { willReadFrequently: true })
      cx.drawImage(img, 0, 0)
      resolve(cx.getImageData(0, 0, 256, 256).data)
    }
    img.onerror = () => reject(new Error(`elevation tile ${z}/${x}/${y} failed to load`))
    img.src = TILE_URL(z, x, y)
  })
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
        cachedTile(wrapTileX(tx - radius + i, z), clampTileY(ty - radius + j, z)).then((px) => {
          for (let y = 0; y < 256; y++)
            for (let x = 0; x < 256; x++) {
              const k = (y * 256 + x) * 4
              data[(j * 256 + y) * size + i * 256 + x] = decodeTerrarium(px[k], px[k + 1], px[k + 2])
            }
          onProgress(++done / jobs.length)
        })
      )
  await Promise.all(jobs)
  return {
    data, size, res: metersPerPixel(lat, z), lat, lon,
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

export const PRESETS = [
  { name: 'Whistler, Canada', lat: 50.0589, lon: -122.9482 },
  { name: 'Matterhorn, Switzerland', lat: 45.9763, lon: 7.6586 },
  { name: 'Mont Blanc, France', lat: 45.8326, lon: 6.8652 },
  { name: 'Mount Fuji, Japan', lat: 35.3606, lon: 138.7274 },
  { name: 'Niseko, Japan', lat: 42.8528, lon: 140.6417 },
  { name: 'Mount Hood, USA', lat: 45.3735, lon: -121.6959 },
  { name: 'Aspen Highlands, USA', lat: 39.1822, lon: -106.8556 },
  { name: 'Denali, USA', lat: 63.0692, lon: -151.007 },
  { name: 'Mount Everest, Nepal', lat: 27.9881, lon: 86.925 },
]
