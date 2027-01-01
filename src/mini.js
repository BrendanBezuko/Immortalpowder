import { treeLine } from './dem.js'
import L from 'leaflet'
import { heightAt } from './terrain.js'
import { parksOf, parkOutline, parkTop } from './park.js'
import { roadsNear } from './roads.js'
import { tileBlob } from './tiles.js'
import { runColor } from './resort.js'
import { textTooltip } from './tooltip.js'

// OpenTopoMap tiles, read through the on-device cache.
export const OTM = 'https://tile.opentopomap.org/{z}/{x}/{y}.png'
const CachedLayer = L.TileLayer.extend({
  createTile(coords, done) {
    const img = document.createElement('img')
    img.alt = ''
    tileBlob(this.getTileUrl(coords)).then((b) => {
      const u = URL.createObjectURL(b)
      const end = (e) => {
        URL.revokeObjectURL(u)
        done(e, img)
      }
      img.addEventListener('load', () => end(null), { once: true })
      img.addEventListener('error', () => end(new Error('bad tile')), { once: true })
      img.src = u
    }).catch((e) => done(e, img))
    return img
  },
})
export const cachedTiles = (options) => new CachedLayer(OTM, { maxZoom: 15, ...options })

// ---------- positions ----------
// World metres <-> pixels of the web map at the elevation's own zoom level. +x east, +z south, origin at the pick.
export const worldToPixel = (dem, x, z) => ({ x: dem.gx + x / dem.res, y: dem.gy + z / dem.res })
export const pixelToWorld = (dem, px, py) => ({ x: (px - dem.gx) * dem.res, z: (py - dem.gy) * dem.res })
export function insideDem(dem, x, z, margin = 20) {
  const px = dem.px0 + x / dem.res, pz = dem.pz0 + z / dem.res
  return px > margin && pz > margin && px < dem.size - margin && pz < dem.size - margin
}

// ---------- a topo map drawn here, from the terrain itself ----------
// Hill shading and contours. It is the whole map for generated mountains, and what shows under the web map on real
// ones until (or if ever) its tiles arrive.
const TILE = 128, CELLS = 32
function* paintTile(canvas, cfg, toWorld, mpp) {
  const n = CELLS + 1, h = new Float32Array(n * n), step = TILE / CELLS
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const w = toWorld(i * step, j * step)
      h[j * n + i] = heightAt(w.x, w.z, cfg)
    }
    yield
  }
  const cx = canvas.getContext('2d')
  const im = cx.createImageData(TILE, TILE), d = im.data
  const gap = mpp < 3 ? 20 : mpp < 12 ? 50 : 200
  const H = (px, py) => {
    const fx = Math.min(CELLS - 0.001, px / step), fy = Math.min(CELLS - 0.001, py / step)
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, o = j * n + i
    return (h[o] * (1 - u) + h[o + 1] * u) * (1 - v) + (h[o + n] * (1 - u) + h[o + n + 1] * u) * v
  }
  for (let y = 0; y < TILE; y++) {
    if (y % 8 === 7) yield
    for (let x = 0; x < TILE; x++) {
      const a = H(x, y), b = H(x + 1, y), c = H(x, y + 1)
      const gx = (H(x + 2, y) - H(x - 2 < 0 ? 0 : x - 2, y)) / (4 * mpp), gz = (H(x, y + 2) - H(x, y - 2 < 0 ? 0 : y - 2)) / (4 * mpp)
      const l = 1 / Math.hypot(gx, 1, gz)
      let s = 0.42 + 0.72 * Math.max(0, (gx * 0.55 + 0.62 + gz * 0.55) * l) // lit from the north west, as maps are
      const k = Math.floor(a / gap)
      if (k !== Math.floor(b / gap) || k !== Math.floor(c / gap)) s *= Math.max(k, Math.floor(b / gap), Math.floor(c / gap)) % 5 ? 0.82 : 0.6
      const rock = Math.min(1, Math.max(0, (Math.hypot(gx, gz) - 1.5) / 0.6))
      const wood = cfg.dem && a < treeLine(cfg) - 100 ? 1 : 0
      const o = (y * TILE + x) * 4
      d[o] = (236 - 70 * rock - 46 * wood) * s
      d[o + 1] = (241 - 72 * rock - 14 * wood) * s
      d[o + 2] = (249 - 74 * rock - 62 * wood) * s
      d[o + 3] = 255
    }
  }
  cx.putImageData(im, 0, 0)
}

// Drawn in slices of a few milliseconds, so riding stays smooth while the map fills in.
const SLICE = 3
const queue = []
let working = false
function work() {
  const end = performance.now() + SLICE
  while (queue.length && performance.now() < end) {
    const job = queue[0]
    // tiles are handed out just before they join the page; ones that never do, or have left it, are dropped
    if (!job.tile.isConnected && job.waited++ > 20) {
      queue.shift()
      continue
    }
    if (!job.tile.isConnected) {
      queue.push(queue.shift())
      break
    }
    if (job.steps.next().done) {
      queue.shift()
      job.done()
    }
  }
  if (!queue.length) return void (working = false)
  setTimeout(work, 14)
}
function reliefLayer(cfg) {
  const c = { ...cfg, pillows: 0 } // too small to see on a map
  const Relief = L.GridLayer.extend({
    createTile(coords, done) {
      const cv = document.createElement('canvas')
      cv.width = cv.height = TILE
      const f = cfg.dem ? 2 ** (cfg.dem.z - coords.z) : 2 ** -coords.z
      const at = (px, py) => {
        const gx = (coords.x * TILE + px) * f, gy = (coords.y * TILE + py) * f
        return cfg.dem ? pixelToWorld(cfg.dem, gx, gy) : { x: gx, z: gy }
      }
      queue.push({ tile: cv, waited: 0, steps: paintTile(cv, c, at, cfg.dem ? cfg.dem.res * f : f), done: () => done(null, cv) })
      if (!working) {
        working = true
        setTimeout(work, 0)
      }
      return cv
    },
  })
  return new Relief({ tileSize: TILE, minZoom: -6, maxZoom: 18, noWrap: true })
}

// ---------- the mini map ----------
// Beside the slope while you ride: where you are, the line you have ridden, and anywhere you click to go next.
export class MiniMap {
  constructor(root, { onDrop, onFar }) {
    this.root = root
    this.box = root.querySelector('#mini-canvas')
    this.go = root.querySelector('#mini-go')
    this.info = root.querySelector('#mini-info')
    this.onDrop = onDrop
    this.onFar = onFar
    this.map = null
    this.follow = true
    this.wait = 0
    const press = (id, fn) => root.querySelector(id).addEventListener('click', (e) => {
      e.currentTarget.blur() // or Space would press it again instead of jumping
      fn()
    })
    press('#mini-go', () => this.drop())
    press('#mini-size', () => this.resize())
    this.parkBtn = root.querySelector('#mini-park')
    press('#mini-park', () => this.parks.length && this.aimPark(this.parks[this.nextPark++ % this.parks.length]))
    press('#mini-me', () => {
      this.follow = true
      this.setTarget(null)
    })
  }

  resize() {
    this.root.classList.toggle('big')
    this.map?.invalidateSize({ pan: false })
  }

  setRun(cfg) {
    this.map?.remove()
    queue.length = 0
    this.cfg = cfg
    const dem = cfg.dem
    const map = (this.map = L.map(this.box, {
      crs: dem ? L.CRS.EPSG3857 : L.CRS.Simple, zoomControl: false, keyboard: false, attributionControl: false,
      zoomSnap: 1, minZoom: dem ? 9 : -4, maxZoom: dem ? 16 : 0, fadeAnimation: false, boxZoom: false,
    }))
    this.ll = dem
      ? (x, z) => map.unproject(L.point(worldToPixel(dem, x, z)), dem.z)
      : (x, z) => L.latLng(-z, x)
    this.world = dem
      ? (ll) => { const p = map.project(ll, dem.z); return pixelToWorld(dem, p.x, p.y) }
      : (ll) => ({ x: ll.lng, z: -ll.lat })
    map.setView(this.ll(0, 0), dem ? 14 : -2)
    reliefLayer(cfg).addTo(map)
    if (dem) {
      cachedTiles({ maxNativeZoom: 15, maxZoom: 16, opacity: 0.92 }).addTo(map)
      L.control.attribution({ prefix: false }).addAttribution('© OpenStreetMap contributors, SRTM | OpenTopoMap (CC-BY-SA)').addTo(map)
    }
    // a resort's own runs and lifts; click a run to start from its top
    if (cfg.resort) {
      const line = (e, o) => L.polyline((e.area ? [...e.pts, e.pts[0]] : e.pts).map((q) => this.ll(q.x, q.z)), { opacity: 0.85, bubblingMouseEvents: false, ...o })
      const drawn = L.canvas({ padding: 0.2, tolerance: 4 })
      for (const e of cfg.resort.lifts) line(e, { renderer: drawn, color: '#c22', weight: 1.5, dashArray: '2 4', interactive: false }).addTo(map)
      for (const e of cfg.resort.runs) line(e, { renderer: drawn, color: runColor(e.d), weight: 2.5 }).bindTooltip(textTooltip(e.name || 'Unnamed run'), { sticky: true })
        .on('click', () => { this.setTarget(e.pts[0]); this.info.textContent = `${e.name || 'Unnamed run'}, ${Math.round(e.len)} m` }).addTo(map)
    }
    // every terrain park, by name: click one to start from its top
    this.parks = parksOf(cfg)
    for (const p of this.parks)
      L.polygon(parkOutline(p).map((q) => this.ll(q.x, q.z)), { color: '#ff7a3d', weight: 2, fillOpacity: 0.22, bubblingMouseEvents: false })
        .bindTooltip(textTooltip(p.name), { sticky: true }).on('click', () => this.aimPark(p)).addTo(map)
    // the roads, and where to jump them
    for (const r of cfg.school ? [] : roadsNear(0, -1500, cfg, cfg.dem ? 1e5 : 3800)) L.polyline(r.pts.map((q) => this.ll(q.x, q.z)), { color: '#4b5058', weight: 2.5, opacity: 0.9, interactive: false }).addTo(map)
    for (const r of cfg.school ? [] : roadsNear(0, -1500, cfg, cfg.dem ? 1e5 : 3800)) for (const p of r.strips) {
      const q = p.at(p.roads[0].a, 0)
      L.circleMarker(this.ll(q.x, q.z), { radius: 5, color: '#ffb020', weight: 2, fillOpacity: 0.6, bubblingMouseEvents: false }).bindTooltip('Road gap', { sticky: true }).on('click', () => this.aimPark(p)).addTo(map)
    }
    this.parkBtn.hidden = !this.parks.length
    this.nextPark = 0
    this.trail = L.polyline([], { color: '#ff4d2e', weight: 3, opacity: 0.9, interactive: false }).addTo(map)
    this.me = L.marker(this.ll(0, 0), { interactive: false, icon: L.divIcon({ className: '', html: '<div class="mini-me"></div>', iconSize: [18, 18], iconAnchor: [9, 9] }) }).addTo(map)
    this.pin = null
    this.target = null
    this.follow = true
    this.last = null
    this.shown = false
    this.go.hidden = true
    this.info.textContent = 'Click to choose where to ride'
    map.on('dragstart', () => (this.follow = false))
    map.on('click', (e) => this.setTarget(this.world(e.latlng)))
  }

  setTarget(t) {
    this.target = t
    this.go.hidden = !t
    this.pin?.remove()
    this.pin = null
    if (!t) return void (this.info.textContent = 'Click to choose where to ride')
    this.follow = false
    this.pin = L.circleMarker(this.ll(t.x, t.z), { radius: 7, color: '#ffd23f', weight: 3, fillOpacity: 0.35, interactive: false }).addTo(this.map)
    const p = this.p, far = this.cfg.dem && !insideDem(this.cfg.dem, t.x, t.z)
    if (far) return void (this.info.textContent = 'Off this map: loads a new mountain')
    const dist = Math.hypot(t.x - p.x, t.z - p.z), dh = (heightAt(t.x, t.z, this.cfg) - p.y)
    this.info.textContent = `${dist > 950 ? (dist / 1000).toFixed(1) + ' km' : Math.round(dist) + ' m'} away, ${Math.abs(Math.round(dh))} m ${dh > 0 ? 'higher' : 'lower'}`
  }

  aimPark(p) {
    const t = parkTop(p)
    this.map.panTo(this.ll(t.x, t.z), { animate: false })
    this.setTarget(t)
    this.info.textContent = p.name
  }

  drop() {
    const t = this.target
    if (!t) return
    this.setTarget(null)
    this.follow = true
    this.last = null
    if (this.cfg.dem && !insideDem(this.cfg.dem, t.x, t.z)) {
      const ll = this.map.wrapLatLng(this.ll(t.x, t.z))
      this.onFar(ll.lat, ll.lng)
    } else this.onDrop(t.x, t.z)
  }

  // p: the rider. Cheap, and only a few times a second.
  update(p, dt) {
    this.p = p
    this.wait -= dt
    if (!this.map || this.wait > 0) return
    this.wait = 0.15
    const on = this.root.offsetParent !== null || this.root.getClientRects().length > 0
    if (!on) return void (this.shown = false)
    if (!this.shown) {
      this.shown = true
      this.map.invalidateSize({ pan: false })
    }
    const ll = this.ll(p.x, p.z)
    this.me.setLatLng(ll)
    const arrow = this.me.getElement()?.firstChild
    if (arrow) arrow.style.transform = `rotate(${p.h}rad)`
    const L0 = this.last
    if (!L0 || Math.hypot(p.x - L0.x, p.z - L0.z) > 6) {
      const lines = this.trail.getLatLngs()
      if (!L0) lines.push([]) // a fresh drop starts a new line
      const line = lines[lines.length - 1]
      line.push(ll)
      if (line.length > 800) line.shift()
      this.trail.setLatLngs(lines)
      this.last = { x: p.x, z: p.z }
    }
    if (this.follow) this.map.setView(ll, this.map.getZoom(), { animate: false })
  }
}
