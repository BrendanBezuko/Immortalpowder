import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { PRESETS, randomPreset, loadDem, demHeight, isSeaLevel } from './dem.js'

// World map picker. Leaflet is bundled, but no map tiles are requested until the player opts in,
// so by default the game makes no network calls.
export function setupMap(root, hooks) {
  const $ = (s) => root.querySelector(s)
  const consent = $('#map-consent'), body = $('#map-body'), canvas = $('#map-canvas')
  const status = $('#map-status'), bar = $('#map-bar'), ride = $('#map-ride')
  let map = null, marker = null, pick = null, busy = false
  let rideGen = 0
  let pending = null
  let readySea = null // { key, dem } after a near-ocean pick, waiting for a second click

  const setStatus = (t) => (status.textContent = t)
  const pickKey = () => pick && `${pick.lat.toFixed(5)},${pick.lon.toFixed(5)}`
  function invalidateRide() {
    rideGen++
    busy = false
    readySea = null
    bar.hidden = true
    bar.value = 0
    ride.disabled = !pick
    ride.textContent = 'Ride here'
  }
  function setPick(lat, lon, name, region = 'default') {
    lon = ((((lon + 180) % 360) + 360) % 360) - 180
    pick = { lat, lon, name, region }
    invalidateRide() // drop an in-flight download so it cannot start the previous spot
    if (marker) marker.setLatLng([lat, lon])
    else marker = L.circleMarker([lat, lon], { radius: 9, color: '#ff4d2e', weight: 3, fillOpacity: 0.3 }).addTo(map)
    ride.disabled = false
    setStatus(`${name}  (${lat.toFixed(4)}, ${lon.toFixed(4)})`)
  }

  async function ensureMap() {
    if (map) return
    map = L.map(canvas, { worldCopyJump: true, minZoom: 2 }).setView([46.5, 8], 5)
    L.tileLayer('https://tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 15,
      attribution: 'Map data © OpenStreetMap contributors, SRTM | Style © OpenTopoMap (CC-BY-SA) | Elevation: Terrain Tiles (AWS Open Data)',
    }).addTo(map)
    map.on('click', (e) => setPick(e.latlng.lat, e.latlng.lng, 'Custom pick'))
    const list = $('#map-presets')
    list.innerHTML = ''
    const sel = document.createElement('select')
    sel.add(new Option('Jump to a famous mountain…', ''))
    const groups = {}
    PRESETS.forEach((p, i) => {
      const g = (groups[p.group] ||= Object.assign(document.createElement('optgroup'), { label: p.group }))
      g.appendChild(new Option(p.name, String(i)))
    })
    Object.values(groups).forEach((g) => sel.appendChild(g))
    sel.addEventListener('change', () => {
      if (sel.value !== '') goTo(PRESETS[Number(sel.value)])
    })
    list.appendChild(sel)
  }

  function goTo(p) {
    map.setView([p.lat, p.lon], 12)
    setPick(p.lat, p.lon, p.name, p.region)
  }

  async function reveal() {
    consent.hidden = true
    body.hidden = false
    try {
      await ensureMap()
      setTimeout(() => map.invalidateSize(), 50)
    } catch (e) {
      console.error(e)
      setStatus('Could not start the map: ' + (e && e.message ? e.message : e))
    }
  }

  $('#map-consent-ok').addEventListener('click', () => {
    sessionStorage.setItem('powder.mapConsent', '1')
    reveal().then(() => {
      if (pending && map) {
        goTo(pending)
        pending = null
        ride.click()
      }
    })
  })
  $('#map-random').addEventListener('click', () => {
    if (!map) return
    goTo(randomPreset())
  })
  $('#map-cancel').addEventListener('click', () => hooks.onClose())
  $('#map-cancel2').addEventListener('click', () => hooks.onClose())
  $('#map-procedural').addEventListener('click', () => {
    invalidateRide()
    hooks.onProcedural()
  })
  ride.addEventListener('click', async () => {
    if (!pick || busy) return
    if (readySea && readySea.key === pickKey()) {
      const dem = readySea.dem
      readySea = null
      ride.textContent = 'Ride here'
      hooks.onRide(dem, pick)
      return
    }
    const gen = ++rideGen
    busy = true
    ride.disabled = true
    bar.hidden = false
    bar.value = 0
    setStatus(`Downloading elevation for ${pick.name}…`)
    try {
      const dem = await loadDem(pick.lon, pick.lat, {
        onProgress: (f) => { if (gen === rideGen) bar.value = f },
      })
      if (gen !== rideGen) return
      const elev = demHeight(dem, 0, 0)
      if (!Number.isFinite(elev)) {
        setStatus('Elevation for that spot came back empty. Try another mountain.')
        return
      }
      if (isSeaLevel(dem)) {
        readySea = { key: pickKey(), dem }
        ride.textContent = 'Ride anyway'
        setStatus(`Heads up: that spot is about ${Math.round(elev)} m, near sea level, so it will be flat. Ride anyway, or pick a mountain.`)
        return
      }
      hooks.onRide(dem, pick)
    } catch (e) {
      if (gen === rideGen) setStatus('Elevation download failed: ' + (e && e.message ? e.message : e))
    } finally {
      if (gen === rideGen) {
        busy = false
        ride.disabled = !pick
        bar.hidden = true
      }
    }
  })

  return {
    // preset (optional): jump straight to a mountain and start the download; asks consent first if needed
    async open(preset) {
      root.hidden = false
      pending = preset || null
      if (sessionStorage.getItem('powder.mapConsent')) {
        await reveal()
        if (pending && map) {
          goTo(pending)
          pending = null
          ride.click()
        }
      } else {
        consent.hidden = false
        body.hidden = true
      }
    },
    close() {
      invalidateRide()
      root.hidden = true
    },
  }
}
