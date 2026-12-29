import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { cachedTiles, worldToPixel } from './mini.js'
import { savedTiles, clearTiles } from './tiles.js'
import { Loading, painted } from './loading.js'
import { loadDem, demHeight, isSeaLevel } from './dem.js'
import { FAMOUS, PRESETS, randomPreset, placeNear, slugOf } from './places.js'
import REAL_PARKS from './realparks.json'
import { namedRuns, parkDefs, unpack, toLatLon, runColor, RUN_WORD, layResort } from './resort.js'

// Asked once per device, not on every visit.
const agreed = () => { try { return !!localStorage.getItem('powder.mapConsent') } catch { return false } }
const remember = () => { try { localStorage.setItem('powder.mapConsent', '1') } catch { /* storage unavailable: it asks again next time */ } }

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
  // a resort's real runs, lifts and parks, from this site: { place, data } once it has arrived
  let resort = { place: null, data: null, ready: null }
  let resortLines = null
  let zoomTo = null // the place picked from the list: the map closes in on its runs when they arrive
  function loadResort(place) {
    if (resort.place === place) return
    resortLines?.remove()
    resortLines = null
    const mine = (resort = { place, data: null, ready: null })
    if (!place) return
    mine.ready = fetch(`${import.meta.env.BASE_URL}resorts/${slugOf(place)}.json`)
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((data) => {
        if (resort !== mine || !data) return
        mine.data = data
        fillStart(place)
        const line = (e, o) => L[e.a ? 'polygon' : 'polyline'](unpack(e.p).map((q) => toLatLon(place, q)), { weight: 3, opacity: 0.9, fillOpacity: 0.18, bubblingMouseEvents: false, ...o })
        const choose = (v) => () => { if ([...start.options].some((o) => o.value === v)) start.value = v }
        resortLines = L.layerGroup([
          ...data.lifts.map((e) => line(e, { color: '#c22', weight: 2, dashArray: '2 5' }).bindTooltip(e.n || 'Lift', { sticky: true })),
          ...data.runs.map((e) => line(e, { color: runColor(e.d) }).bindTooltip(`${e.n || 'Unnamed run'}${RUN_WORD[e.d] ? ` (${RUN_WORD[e.d]})` : ''}`, { sticky: true }).on('click', choose('run:' + e.n))),
          ...data.parks.map((e) => line(e, { color: '#ff7a3d', weight: 4 }).bindTooltip(e.n || 'Terrain park', { sticky: true }).on('click', choose(e.n))),
        ])
        showResort()
        const all = [...data.runs, ...data.lifts, ...data.parks].flatMap((e) => unpack(e.p).map((q) => toLatLon(place, q)))
        if (zoomTo === place && all.length) map.fitBounds(L.latLngBounds(all), { padding: [24, 24], maxZoom: 15, animate: false })
      })
  }
  const showResort = () => resortLines && (map.getZoom() >= 11 ? resortLines.addTo(map) : resortLines.remove())
  let wantStart = null // the park that was clicked, until its resort's runs have arrived
  function fillStart(place) {
    const data = resort.place === place ? resort.data : null
    const parks = parkDefs(place, data), runs = namedRuns(data).slice(0, 80)
    startRow.hidden = !parks.length && !runs.length
    start.innerHTML = ''
    start.add(new Option(runs.length ? 'At the pin' : 'Top of the mountain', ''))
    for (const p of parks) start.add(new Option(`Terrain park: ${p.name} (${['small', 'medium', 'large', 'huge'][p.size - 1]}${p.pipe ? ', halfpipe' : ''})`, p.name))
    for (const r of runs) start.add(new Option(`${r.name} (${RUN_WORD[r.d] ? RUN_WORD[r.d] + ', ' : ''}${r.len > 950 ? (r.len / 1000).toFixed(1) + ' km' : Math.round(r.len / 10) * 10 + ' m'})`, 'run:' + r.name))
    if (runs.length) start.value = 'run:' + runs[0].name // the longest way down
    if (wantStart && [...start.options].some((o) => o.value === wantStart)) start.value = wantStart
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
  const lay = (dem) => (resort.data && pick.place ? layResort(resort.data, pick.place, dem) : null)
  function setPick(lat, lon, name, region = 'default', place = placeNear(lat, lon)) {
    lon = ((((lon + 180) % 360) + 360) % 360) - 180
    if (pick?.place !== place || !start.options.length) fillStart(place)
    pick = { lat, lon, name, region, place }
    loadResort(place)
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
      attribution: 'Map data © OpenStreetMap contributors, SRTM | Style © OpenTopoMap (CC-BY-SA) | Runs, lifts and parks © OpenStreetMap contributors (ODbL) | Elevation: Terrain Tiles (AWS Open Data)',
    }).addTo(map)
    map.on('zoomend', showResort)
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
    // real terrain parks, where they are: the well known ones from far out, with their names, and all of them closer in
    const known = L.layerGroup(), rest = L.layerGroup()
    const best = PRESETS.flatMap((p) => (FAMOUS[p.name] || []).map((name) => ({ p, name }))), seen = new Set()
    for (const { p, name } of best) addPark(p, name, null, known)
    for (const [name, parks] of Object.entries(REAL_PARKS)) {
      const p = PRESETS.find((q) => q.name === name)
      for (const [n, lat, lon] of parks) addPark(p, n, [lat, lon], rest)
    }
    function addPark(p, name, at, layer) {
      const spot = at || REAL_PARKS[p.name]?.find((k) => k[0] === name)?.slice(1) || [p.lat, p.lon]
      if (seen.has(spot.join() + name)) return // one park can belong to two places
      seen.add(spot.join() + name)
      L.marker(spot, { icon: L.divIcon({ className: '', html: '<div class="park-pin">P</div>', iconSize: [20, 20], iconAnchor: at || REAL_PARKS[p.name]?.some((k) => k[0] === name) ? [10, 10] : [-8, 20] }), zIndexOffset: 500 })
        .bindTooltip(`${name}${name.includes(p.name.split(',')[0]) ? '' : ` · ${p.name.split(',')[0]}`}`, { permanent: layer === known, direction: 'right', offset: [10, 0], className: 'park-name' })
        .on('click', () => goToPark(p, name, spot))
        .addTo(layer)
    }
    const showKnown = () => {
      const near = map.getZoom() >= 9
      canvas.classList.toggle('park-names', map.getZoom() >= 5)
      known.addTo(map)
      if (near) rest.addTo(map)
      else rest.remove()
    }
    map.on('zoomend', showKnown)
    showKnown()
    const list = $('#map-presets')
    list.innerHTML = ''
    // the best known ones head the list too
    const famous = document.createElement('div'), title = document.createElement('h3')
    title.textContent = 'Famous terrain parks'
    famous.className = 'chips'
    list.append(title, famous)
    const groups = { famous }, chips = []
    for (const { p, name } of best) {
      const b = document.createElement('button')
      b.textContent = p.name === 'Avoriaz, France' || /^(Snowpark|Superpipe|Slopestyle Park)$/.test(name) ? `${name} (${p.name.split(',')[0]})` : name
      b.title = p.name
      b.addEventListener('click', () => goToPark(p, name))
      famous.appendChild(b)
      chips.push({ b, p, words: `${name} ${p.name}`.toLowerCase() })
    }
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

  // a park on the map: close in on it, with it chosen as the start
  function goToPark(p, name, at = REAL_PARKS[p.name]?.find((k) => k[0] === name)?.slice(1)) {
    goTo(p)
    zoomTo = null
    if (at) map.setView(at, 14)
    wantStart = name
    fillStart(p)
    setStatus(`${name}, ${p.name}`)
  }

  function goTo(p) {
    wantStart = null
    map.setView([p.lat, p.lon], 11)
    zoomTo = p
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
    remember()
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
      const dem = readySea.dem, laid = lay(dem)
      readySea = null
      ride.textContent = 'Drop in here'
      hooks.onRide(dem, { ...pick, start: start.value, resort: laid })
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
      await resort.ready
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
      loading.set(1, 'Laying down the snow')
      await painted()
      if (gen !== rideGen) return
      hooks.onRide(dem, { ...pick, start: start.value, resort: lay(dem) })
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
      if (agreed()) {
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
