import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { cachedTiles, worldToPixel } from './mini.js'
import { savedTiles, clearTiles } from './tiles.js'
import { Loading, painted } from './loading.js'
import { loadDem, demHeight, isSeaLevel } from './dem.js'
import { PRESETS, randomPreset, placeNear } from './places.js'

// World map picker. Leaflet is bundled, but no map tiles are requested until the player opts in,
// so by default the game makes no network calls.
export function setupMap(root, hooks) {
  const $ = (s) => root.querySelector(s)
  const consent = $('#map-consent'), body = $('#map-body'), canvas = $('#map-canvas')
  const status = $('#map-status'), bar = $('#map-bar'), ride = $('#map-ride')
  let map = null, marker = null, pick = null, busy = false
  const pins = []
  const loading = new Loading(document.getElementById('loading'), () => {
    invalidateRide()
    setStatus('Stopped. Pick a spot, or try again.')
  })
  let rideGen = 0
  let pending = null
  let readySea = null // { key, dem } after a near-ocean pick, waiting for a second click

  const setStatus = (t) => (status.textContent = t)
  const pickKey = () => pick && `${pick.lat.toFixed(5)},${pick.lon.toFixed(5)}`
  function invalidateRide() {
    rideGen++
    loading.hide()
    busy = false
    readySea = null
    bar.hidden = true
    bar.value = 0
    ride.disabled = !pick
    ride.textContent = 'Drop in here'
  }
  // where to start: the top of the mountain, or the top of one of its terrain parks
  const start = $('#map-start'), startRow = $('#map-start-row')
  function fillStart(place) {
    const parks = place?.parks || []
    startRow.hidden = !parks.length
    start.innerHTML = ''
    start.add(new Option('Top of the mountain', ''))
    for (const p of parks) start.add(new Option(`Terrain park: ${p.name} (${['small', 'medium', 'large', 'huge'][p.size - 1]}${p.pipe ? ', halfpipe' : ''})`, p.name))
  }
  // the parks of the mountain last loaded, drawn where they really lie on it
  let parkLines = null
  function showParks(dem, parks) {
    parkLines?.remove()
    parkLines = L.layerGroup(parks.map((p) =>
      L.polygon(p.line.map((q) => map.unproject(L.point(worldToPixel(dem, q.x, q.z)), dem.z)), { color: '#ff7a3d', weight: 2, fillOpacity: 0.25, bubblingMouseEvents: false })
        .bindTooltip(p.name, { permanent: true, direction: 'center', className: 'park-name' })
        .on('click', () => { if ([...start.options].some((o) => o.value === p.name)) start.value = p.name })
    )).addTo(map)
  }
  function setPick(lat, lon, name, region = 'default', place = placeNear(lat, lon)) {
    lon = ((((lon + 180) % 360) + 360) % 360) - 180
    if (pick?.place !== place || !start.options.length) fillStart(place)
    pick = { lat, lon, name, region, place }
    invalidateRide() // drop an in-flight download so it cannot start the previous spot
    if (marker) marker.setLatLng([lat, lon])
    else marker = L.circleMarker([lat, lon], { radius: 9, color: '#ff4d2e', weight: 3, fillOpacity: 0.3 }).addTo(map)
    ride.disabled = false
    pins.forEach((m, i) => m.getElement()?.firstChild?.classList.toggle('sel', PRESETS[i].name === name))
    root.querySelectorAll('.pin.sel').forEach((e) => (e.parentElement.style.zIndex = 9999))
    root.querySelectorAll('#map-presets button').forEach((b) => b.classList.toggle('on', b.textContent === name))
    setStatus(`${name}  (${lat.toFixed(4)}, ${lon.toFixed(4)})`)
  }

  async function ensureMap() {
    if (map) return
    map = L.map(canvas, { worldCopyJump: true, minZoom: 2 }).setView([46.5, 8], 5)
    cachedTiles({
      attribution: 'Map data © OpenStreetMap contributors, SRTM | Style © OpenTopoMap (CC-BY-SA) | Elevation: Terrain Tiles (AWS Open Data)',
    }).addTo(map)
    map.on('click', (e) => setPick(e.latlng.lat, e.latlng.lng, 'Custom pick'))
    map.fitBounds(L.latLngBounds(PRESETS.map((p) => [p.lat, p.lon])).pad(0.1))
    // a pin for every preset, plus grouped quick-pick chips in the sidebar
    PRESETS.forEach((p) => {
      const m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="pin ${p.kind}${p.parks && p.kind === 'resort' ? ' park' : ''}"></div>`, iconSize: [18, 18], iconAnchor: [9, 18] }) })
        .addTo(map)
        .bindTooltip(p.parks ? `<b>${p.name}</b><br />${p.parks.length > 1 ? 'Terrain parks' : 'Terrain park'}: ${p.parks.map((k) => k.name).join(', ')}` : `<b>${p.name}</b>`, { direction: 'top', offset: [0, -16] })
      m.on('click', () => goTo(p))
      pins.push(m)
    })
    const list = $('#map-presets')
    list.innerHTML = ''
    const groups = {}, chips = []
    PRESETS.forEach((p) => {
      if (!groups[p.group]) {
        const h = document.createElement('h3')
        h.textContent = p.group
        const box = document.createElement('div')
        box.className = 'chips'
        list.append(h, box)
        groups[p.group] = box
      }
      const b = document.createElement('button')
      b.textContent = p.name
      b.addEventListener('click', () => goTo(p))
      groups[p.group].appendChild(b)
      chips.push({ b, p, words: [p.name, p.group, ...(p.parks || []).map((k) => k.name)].join(' ').toLowerCase() })
    })
    $('#map-find').addEventListener('input', (e) => {
      const q = e.target.value.trim().toLowerCase()
      chips.forEach(({ b, words }) => (b.hidden = !words.includes(q)))
      Object.values(groups).forEach((g) => (g.hidden = g.previousElementSibling.hidden = ![...g.children].some((b) => !b.hidden)))
    })
  }

  function goTo(p) {
    map.setView([p.lat, p.lon], 11)
    setPick(p.lat, p.lon, p.name, p.region, p.group ? p : undefined)
  }

  // what is saved on this device, and a way to wipe it: saved tiles show where you have been looking
  const saved = $('#map-saved')
  async function showSaved() {
    const n = await savedTiles().catch(() => 0)
    saved.hidden = !n
    saved.textContent = `Clear ${n} saved map tiles`
  }
  saved.addEventListener('click', async () => {
    await clearTiles()
    showSaved()
    setStatus('Saved maps cleared from this device.')
  })

  async function reveal() {
    showSaved()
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
  $('#map-settings').addEventListener('click', () => hooks.onSettings && hooks.onSettings())
  $('#map-dice').addEventListener('click', () => hooks.onDice && hooks.onDice())
  $('#map-procedural').addEventListener('click', () => {
    invalidateRide()
    hooks.onProcedural()
  })
  ride.addEventListener('click', async () => {
    if (!pick || busy) return
    if (readySea && readySea.key === pickKey()) {
      const dem = readySea.dem
      readySea = null
      ride.textContent = 'Drop in here'
      hooks.onRide(dem, { ...pick, start: start.value })
      return
    }
    const gen = ++rideGen
    busy = true
    ride.disabled = true
    bar.hidden = false
    bar.value = 0
    setStatus(`Loading elevation for ${pick.name}…`)
    loading.show(pick.name)
    try {
      const dem = await loadDem(pick.lon, pick.lat, {
        onProgress: (f) => {
          if (gen !== rideGen) return
          bar.value = f
          loading.set(f * 0.9)
        },
      })
      if (gen !== rideGen) return
      showSaved()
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
      loading.set(1, 'Laying down the snow')
      await painted()
      if (gen !== rideGen) return
      hooks.onRide(dem, { ...pick, start: start.value })
    } catch (e) {
      if (gen === rideGen) setStatus('Elevation download failed: ' + (e && e.message ? e.message : e))
    } finally {
      if (gen === rideGen) {
        busy = false
        ride.disabled = !pick
        bar.hidden = true
        loading.hide()
      }
    }
  })

  return {
    showParks,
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
