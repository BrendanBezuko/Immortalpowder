// Map and elevation tiles, kept on this device after the first download (Cache Storage), so a mountain you have
// been to opens quickly and without a connection. Only what you look at is saved: the tile servers' rules do
// not allow copying whole regions in advance. The player can turn saving off or clear it.
const NAME = 'powder.tiles.v1'
const MAX = 1500 // tiles, roughly 60-100 MB; the oldest go first
const store = { on: true }
export const setTileCache = (on) => (store.on = !!on)

const open = async () => (typeof caches === 'undefined' ? null : caches.open(NAME).catch(() => null))
let puts = 0

export async function tileBlob(url) {
  const c = store.on ? await open() : null
  const hit = c && (await c.match(url).catch(() => null))
  if (hit) return hit.blob()
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' })
  if (!res.ok) throw new Error(`tile failed to load (${res.status})`)
  if (c) {
    try {
      await c.put(url, res.clone())
      if (++puts % 40 === 0) trim(c)
    } catch { /* storage full or blocked: play on without saving */ }
  }
  return res.blob()
}
async function trim(c) {
  const keys = await c.keys()
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) await c.delete(k)
}
export async function savedTiles() {
  const c = await open()
  return c ? (await c.keys()).length : 0
}
export const clearTiles = () => (typeof caches === 'undefined' ? Promise.resolve(false) : caches.delete(NAME))
