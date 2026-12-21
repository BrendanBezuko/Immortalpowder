import { PRESETS, loadDem } from './dem.js'

// World map picker. Leaflet and its tiles are loaded only after the player opts in,
// so by default the game makes no network calls.
export function setupMap(root, hooks) {
  const $ = (s) => root.querySelector(s)
  const consent = $('#map-consent'), body = $('#map-body'), canvas = $('#map-canvas')
  const status = $('#map-status'), bar = $('#map-bar'), ride = $('#map-ride')
  let L = null, map = null, marker = null, pick = null, busy = false

  const setStatus = (t) => (status.textContent = t)
  function setPick(lat, lon, name) {
    lon = ((((lon + 180) % 360) + 360) % 360) - 180
    pick = { lat, lon, name }
    if (marker) marker.setLatLng([lat, lon])
    else marker = L.circleMarker([lat, lon], { radius: 9, color: '#ff4d2e', weight: 3, fillOpacity: 0.3 }).addTo(map)
    ride.disabled = false
    setStatus(`${name}  (${lat.toFixed(4)}, ${lon.toFixed(4)})`)
  }

  async function ensureMap() {
    if (map) return
    const [mod] = await Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')])
    L = mod.default || mod
    map = L.map(canvas, { worldCopyJump: true, minZoom: 2 }).setView([46.5, 8], 5)
    L.tileLayer('https://tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 15,
      attribution: 'Map data © OpenStreetMap contributors, SRTM | Style © OpenTopoMap (CC-BY-SA) | Elevation: Terrain Tiles (AWS Open Data)',
    }).addTo(map)
    map.on('click', (e) => setPick(e.latlng.lat, e.latlng.lng, 'Custom pick'))
    const list = $('#map-presets')
    list.innerHTML = ''
    for (const p of PRESETS) {
      const b = document.createElement('button')
      b.textContent = p.name
      b.addEventListener('click', () => {
        map.setView([p.lat, p.lon], 12)
        setPick(p.lat, p.lon, p.name)
      })
      list.appendChild(b)
    }
  }

  async function reveal() {
    consent.hidden = true
    body.hidden = false
    try {
      await ensureMap()
      setTimeout(() => map.invalidateSize(), 50)
    } catch {
      setStatus('Could not load the map library or tiles. Check your connection.')
    }
  }

  $('#map-consent-ok').addEventListener('click', () => {
    sessionStorage.setItem('powder.mapConsent', '1')
    reveal()
  })
  $('#map-cancel').addEventListener('click', () => hooks.onClose())
  $('#map-cancel2').addEventListener('click', () => hooks.onClose())
  $('#map-procedural').addEventListener('click', () => hooks.onProcedural())
  ride.addEventListener('click', async () => {
    if (!pick || busy) return
    busy = true
    ride.disabled = true
    bar.hidden = false
    setStatus(`Downloading elevation for ${pick.name}…`)
    try {
      const dem = await loadDem(pick.lon, pick.lat, { onProgress: (f) => (bar.value = f) })
      const mid = dem.data[Math.floor(dem.size / 2) * dem.size + Math.floor(dem.size / 2)]
      if (mid < 20) setStatus('Heads up: that spot is at sea level, so it will be flat. Pick a mountain!')
      hooks.onRide(dem, pick)
    } catch (e) {
      setStatus('Elevation download failed: ' + e.message)
    } finally {
      busy = false
      ride.disabled = false
      bar.hidden = true
    }
  })

  return {
    open() {
      root.hidden = false
      if (sessionStorage.getItem('powder.mapConsent')) reveal()
      else {
        consent.hidden = false
        body.hidden = true
      }
    },
    close() {
      root.hidden = true
    },
  }
}
