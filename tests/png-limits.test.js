import { describe, it, expect } from 'vitest'
import { deflateSync } from 'node:zlib'
import { decodePng, PngLimitError } from '../src/png.js'

function png(w, h, raw) {
  const chunk = (t, d) => {
    const b = Buffer.alloc(12 + d.length)
    b.writeUInt32BE(d.length); b.write(t, 4, 'latin1'); d.copy(b, 8)
    return b
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))])
}

describe('elevation PNG limits', () => {
  it('decodes a full-size 256 x 256 RGBA tile', async () => {
    const out = await decodePng(png(256, 256, Buffer.alloc((256 * 4 + 1) * 256)))
    expect([out.width, out.height, out.data.length]).toEqual([256, 256, 256 * 256 * 4])
  })
  it('rejects dimensions larger than an elevation tile', async () => {
    await expect(decodePng(png(257, 1, Buffer.alloc(0)))).rejects.toBeInstanceOf(PngLimitError)
    await expect(decodePng(png(1, 257, Buffer.alloc(0)))).rejects.toBeInstanceOf(PngLimitError)
  })
  it('stops decompressing when the data exceeds the size declared by the image', async () => {
    await expect(decodePng(png(2, 2, Buffer.alloc(1000)))).rejects.toBeInstanceOf(PngLimitError)
  })
  it('rejects truncated image data and chunks', async () => {
    await expect(decodePng(png(2, 2, Buffer.alloc(2)))).rejects.toThrow(/short/)
    const p = png(2, 2, Buffer.alloc(18))
    p.writeUInt32BE(0xffffffff, 33)
    await expect(decodePng(p)).rejects.toThrow(/short/)
  })
})
