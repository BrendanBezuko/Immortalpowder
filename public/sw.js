// Keeps the game playable with no internet: everything of its own that it has loaded once (the page, its code, models,
// textures, the resort files you have opened) is saved on the device. The network is always tried first, so a new
// version is picked up as soon as you are online; the saved copy is only the fallback.
const NAME = 'powder-app-v1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== self.location.origin) return // map and elevation tiles have their own cache (tiles.js)
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(NAME).then((c) => c.put(e.request, copy)).catch(() => {}) }
        return res
      })
      .catch(() => caches.match(e.request, { ignoreSearch: url.pathname.endsWith('/') }).then((hit) => hit || Response.error())),
  )
})
