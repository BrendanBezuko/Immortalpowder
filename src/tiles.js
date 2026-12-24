// Map and elevation tiles, kept on this device after the first download (Cache Storage), so a mountain you have
// been to opens quickly and without a connection. Only what you look at is saved: the tile servers' rules do
// not allow copying whole regions in advance. The player can turn saving off or clear it.
const NAME = 'powder.tiles.v1'
const MAX = 4000 // tiles, roughly 150-250 MB; the oldest go first
const RAM = 400 // and the last ones used stay in memory, so moving the map about does not even read them back
const store = { on: true }
export const setTileCache = (on) => (store.on = !!on)

const open = async () => (typeof caches === 'undefined' ? null : caches.open(NAME).catch(() => null))
let puts = 0

const ram = new Map()
export function tileBlob(url) {
  let hit = ram.get(url)
  if (hit) ram.delete(url)
  else {
    hit = getTile(url)
    hit.catch(() => ram.delete(url)) // a failed one may be tried again
  }
  ram.set(url, hit)
  if (ram.size > RAM) ram.delete(ram.keys().next().value)
  return hit
}
async function getTile(url) {
  const c = store.on ? await open() : null
  const hit = c && (await c.match(url).catch(() => null))
  if (hit) return hit.blob()
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' })
  if (!res.ok) throw new Error(`tile failed to load (${res.status})`)
  if (c) {
    try {
      await c.put(url, res.clone())
      if (!puts) navigator.storage?.persist?.().catch(() => {}) // ask the browser not to clear them when space runs low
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
export const clearTiles = () => (ram.clear(), typeof caches === 'undefined' ? Promise.resolve(false) : caches.delete(NAME))
