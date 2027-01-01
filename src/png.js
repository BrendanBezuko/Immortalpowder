// Reads the exact bytes of an 8-bit RGB/RGBA PNG. Elevation tiles pack metres into colour channels, and a canvas
// cannot be trusted with them: browsers and extensions that guard against fingerprinting nudge canvas pixels at
// random, and one step of red is 256 metres, a tower in the middle of a slope.
// Elevation tiles are 256 x 256. Bound both the dimensions and the decompressed data before allocating it.
export const MAX_PNG_SIZE = 256
export class PngLimitError extends Error {}

export async function decodePng(buf) {
  const b = new Uint8Array(buf)
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength)
  if (b.length < 33 || dv.getUint32(0) !== 0x89504e47) throw new Error('not a PNG')
  const width = dv.getUint32(16), height = dv.getUint32(20)
  if (width > MAX_PNG_SIZE || height > MAX_PNG_SIZE) throw new PngLimitError('PNG dimensions are too large')
  if (!width || !height) throw new Error('empty PNG')
  const depth = b[24], type = b[25], interlace = b[28]
  const bpp = type === 6 ? 4 : type === 2 ? 3 : 0
  if (depth !== 8 || !bpp || interlace) throw new Error('unsupported PNG layout')
  const parts = []
  for (let o = 8; o + 8 <= b.length;) {
    const len = dv.getUint32(o), kind = dv.getUint32(o + 4)
    if (o + 12 + len > b.length) throw new Error('PNG chunk cut short')
    if (kind === 0x49444154) parts.push(b.subarray(o + 8, o + 8 + len)) // IDAT
    o += 12 + len
  }
  const row = width * bpp
  const raw = new Uint8Array((row + 1) * height)
  const reader = new Blob(parts).stream().pipeThrough(new DecompressionStream('deflate')).getReader()
  let filled = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      if (value.length > raw.length - filled) throw new PngLimitError('PNG data exceeds its declared size')
      raw.set(value, filled)
      filled += value.length
    }
  } catch (e) {
    await reader.cancel().catch(() => {})
    throw e
  } finally {
    reader.releaseLock()
  }
  if (filled < raw.length) throw new Error('PNG cut short')
  const out = new Uint8Array(row * height)
  for (let y = 0; y < height; y++) {
    const f = raw[y * (row + 1)], s = y * (row + 1) + 1, d = y * row
    for (let i = 0; i < row; i++) {
      const l = i >= bpp ? out[d + i - bpp] : 0, u = y ? out[d + i - row] : 0
      let p = 0
      if (f === 1) p = l
      else if (f === 2) p = u
      else if (f === 3) p = (l + u) >> 1
      else if (f === 4) {
        const c = y && i >= bpp ? out[d + i - row - bpp] : 0
        const q = l + u - c, da = Math.abs(q - l), db = Math.abs(q - u), dc = Math.abs(q - c)
        p = da <= db && da <= dc ? l : db <= dc ? u : c
      }
      out[d + i] = raw[s + i] + p
    }
  }
  return { width, height, bpp, data: out }
}
