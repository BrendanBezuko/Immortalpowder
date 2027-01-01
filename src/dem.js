import { treelineAt } from './trees.js'
// Real-world elevation: AWS "Terrarium" terrain tiles (public, no key, CORS-enabled).
// Only tile coordinates are requested. No identity, no cookies, nothing stored remotely.
import { stillOf, sizeUp } from './still.js'
import { tileBlob } from './tiles.js'
import { decodePng, PngLimitError, MAX_PNG_SIZE } from './png.js'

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

// The tree line on the mountain as it is ridden: it goes up with everything else when the height is stretched.
export const treeLine = (c) => c.dem.treeline * (c.relief ?? 1)
export { treelineAt }

// Pixels of one tile: { data, bpp }. Decoded from the file itself (see png.js); the canvas is only a last resort.
async function loadTile(z, x, y) {
  const blob = await tileBlob(TILE_URL(z, x, y))
  try {
    return await decodePng(await blob.arrayBuffer())
  } catch (e) {
    if (e instanceof PngLimitError) throw e
    // The browser fallback must not decode an image larger than an elevation tile either.
    const head = new Uint8Array(await blob.slice(0, 24).arrayBuffer())
    const dv = new DataView(head.buffer, head.byteOffset, head.byteLength)
    if (head.length < 24 || dv.getUint32(0) !== 0x89504e47) throw e
    if (dv.getUint32(16) > MAX_PNG_SIZE || dv.getUint32(20) > MAX_PNG_SIZE) throw new PngLimitError('PNG dimensions are too large')
    const bm = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
    if (bm.width > MAX_PNG_SIZE || bm.height > MAX_PNG_SIZE) {
      bm.close()
      throw new PngLimitError('PNG dimensions are too large')
    }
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
export async function loadDem(lon, lat, { onProgress = () => {}, wide = true } = {}) {
  // and, much coarser, the country for some 35 km around: the real ranges on the horizon. Riding does not need it.
  const [near, far] = await Promise.all([loadGrid(lon, lat, 13, 1, onProgress), wide ? loadGrid(lon, lat, 10, 1).catch(() => null) : null])
  near.wide = far
  sizeUp(near, far) // finds the lakes and the sea
  return near
}
async function loadGrid(lon, lat, z, radius, onProgress = () => {}) {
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
  if (z > 11) despike(data, size) // at the coarse scale a real peak is that sharp
  return {
    data, size, res: metersPerPixel(lat, z) * BIGGER, big: BIGGER, lat, lon, z,
    gx: t.x * 256, gy: t.y * 256, // pick position on the whole web map, in pixels at zoom z
    px0: (t.x - (tx - radius)) * 256, // pick position inside the mosaic, in pixels
    pz0: (t.y - (ty - radius)) * 256,
    treeline: treelineAt(lat, lon),
  }
}

// True when the chosen point (world origin), not the mosaic center, is near the ocean.
export function isSeaLevel(dem, limit = 20) {
  return demHeight(dem, 0, 0) < limit
}

// Real mountains are made this much bigger, in every direction, than they are: the slopes keep their angle and last longer.
export const BIGGER = 1.25

// A smooth surface through the points of the map (Catmull-Rom), so no flat facets and no creases between them.
export function demHeight(dem, x, z) {
  const fx = Math.min(dem.size - 1.001, Math.max(0, x / dem.res + dem.px0))
  const fz = Math.min(dem.size - 1.001, Math.max(0, z / dem.res + dem.pz0))
  const ix = Math.floor(fx), iz = Math.floor(fz)
  const u = fx - ix, v = fz - iz
  const d = dem.data, s = dem.size
  const x0 = ix ? ix - 1 : 0, x2 = ix + 1, x3 = ix < s - 2 ? ix + 2 : ix + 1
  const u2 = u * u, u3 = u2 * u, p0 = (2 * u2 - u3 - u) / 2, p1 = (3 * u3 - 5 * u2 + 2) / 2, p2 = (4 * u2 - 3 * u3 + u) / 2, p3 = (u3 - u2) / 2
  const row = (j) => { const o = j * s; return d[o + x0] * p0 + d[o + ix] * p1 + d[o + x2] * p2 + d[o + x3] * p3 }
  const v2 = v * v, v3 = v2 * v
  return (row(iz ? iz - 1 : 0) * (2 * v2 - v3 - v) + row(iz) * (3 * v3 - 5 * v2 + 2) + row(iz + 1) * (4 * v2 - 3 * v3 + v) + row(iz < s - 2 ? iz + 2 : iz + 1) * (v3 - v2)) / 2
}
