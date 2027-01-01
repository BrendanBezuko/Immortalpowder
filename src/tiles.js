// Map and elevation tiles, kept on this device after the first download (Cache Storage), so a mountain you have
// been to opens quickly and without a connection. Only what you look at is saved: the tile servers' rules do
// not allow copying whole regions in advance. The player can turn saving off or clear it.
const NAME = 'powder.tiles.v1'
const MAX = 4000 // tiles, roughly 150-250 MB; the oldest go first
const RAM = 400 // and the last ones used stay in memory, so moving the map about does not even read them back
const store = { on: true }
let generation = 0
// Keep writes and deletions in order, so clearing also removes a write that had already started.
let operations = Promise.resolve()
function ordered(fn) {
  const next = operations.then(fn, fn)
  operations = next.catch(() => {})
  return next
}
export const setTileCache = (on) => {
  on = !!on
  if (store.on !== on) generation++
  return (store.on = on)
}

const open = async () => (typeof caches === 'undefined' ? null : caches.open(NAME).catch(() => null))
let puts = 0

const ram = new Map()
export function tileBlob(url) {
  let hit = ram.get(url)
  if (hit) ram.delete(url)
  else {
    const loading = getTile(url)
    hit = loading
    loading.catch(() => { if (ram.get(url) === loading) ram.delete(url) }) // a failed one may be tried again
  }
  ram.set(url, hit)
  if (ram.size > RAM) ram.delete(ram.keys().next().value)
  return hit
}
async function getTile(url) {
  const gen = generation
  const allowed = () => store.on && gen === generation
  const c = store.on ? await open() : null
  const hit = c && allowed() && (await c.match(url).catch(() => null))
  if (hit) return hit.blob()
  const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' })
  if (!res.ok) throw new Error(`tile failed to load (${res.status})`)
  if (c && allowed()) {
    const copy = res.clone()
    ordered(async () => { // saved while you already look at it: no tile waits for the others to be written
      if (!allowed()) return
      await c.put(url, copy)
      if (!allowed()) return
      if (!puts) navigator.storage?.persist?.().catch(() => {}) // ask the browser not to clear them when space runs low
      if (++puts % 40 === 0) trim(c)
    }).catch(() => {}) // storage full or blocked: play on without saving
  }
  return res.blob()
}
async function trim(c) {
  const keys = await c.keys()
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX))) await c.delete(k)
}
export async function savedTiles() {
  return ordered(async () => {
    const c = await open()
    return c ? (await c.keys()).length : 0
  })
}
export const clearTiles = () => {
  generation++
  ram.clear()
  return typeof caches === 'undefined' ? Promise.resolve(false) : ordered(() => caches.delete(NAME))
}
