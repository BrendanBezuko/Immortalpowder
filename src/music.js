// Music while you ride: rock that comes with the game (CC0, so it plays offline too), and stations of whole albums
// streamed from the Internet Archive, every one of them released by its maker as CC0 or CC BY. A station is only
// contacted once you pick it. Credits and links: docs/references.md; the track playing is always named on screen.
const IA = 'https://archive.org/download/'
const album = (id, artist, licence, list) => list.map(([file, title]) => ({ title, artist, licence, url: `${IA}${id}/${encodeURIComponent(file)}`, page: `https://archive.org/details/${id}` }))
const own = (file, title) => ({ title, artist: 'Ragnar Random', licence: 'CC0', file })
export const STATIONS = [
  { id: 'rock', name: 'Rock (built in)', tracks: [
    own('cheap-speed-think-fast', 'Cheap Speed, Think Fast'), own('downtown-destruction', 'Downtown Destruction'), own('last-spike', 'Last Spike'), own('we-got-the-crud', 'We Got the Crud'),
    own('plutonian-thrash', 'Plutonian Thrash'), own('rock-city-ransom', 'Rock City Ransom'), own('hammer-of-the-berserker', 'Hammer of the Berserker'), own('groovy-goblins', 'Groovy Goblins'),
    own('poison-the-sultan', 'Poison the Sultan with Saltpeter'), own('welcome-to-warp-zone', 'Welcome to Warp Zone'),
  ] },
  { id: 'garage', name: 'Garage and stoner rock (stream)', stream: true, tracks: album('gt427PureCamomileJam-PureCamomileJam', 'Pure Camomile Jam', 'CC0', [
    ['01Rebellion.mp3', 'Rebellion'], ['02AnotherQueen.mp3', 'Another Queen'], ['03YouDontUnderstand.mp3', "You Don't Understand"], ['04TwilightTime.mp3', 'Twilight Time'], ['05Grass.mp3', 'Grass'],
    ['06BornToFight.mp3', 'Born to Fight'], ['07Unity.mp3', 'Unity'], ['08Beast.mp3', 'Beast'], ['09VampireGirl.mp3', 'Vampire Girl'], ['10PureCamomileJam.mp3', 'Pure Camomile Jam'],
  ]) },
  { id: 'metal', name: 'Metal (stream)', stream: true, tracks: [
    ...album('metvse2', 'METVSE Project', 'CC BY 3.0', [['01HauntedSoldier.mp3', 'Haunted Soldier'], ['02EvilInside.mp3', 'Evil Inside'], ['03CrushingTheEuphobia.mp3', 'Crushing the Euphobia']]),
    ...album('OMR002', 'Balthasar', 'CC BY 3.0', [['01_-_From_Hell.mp3', 'From Hell'], ['02_-_Dracula_pt_1.mp3', 'Dracula, part 1'], ['03_-_The_Island_of_Dr_Moreau.mp3', 'The Island of Dr Moreau'], ['05_-_Frankenstein.mp3', 'Frankenstein']]),
  ] },
  { id: 'beats', name: 'Beats, dub and drum and bass (stream)', stream: true, tracks: [
    ...album('buckram017', 'Mylar Man', 'CC BY 3.0', [['01-buckram017-sankalpa_trailhead.mp3', 'Sankalpa Trailhead'], ['02-buckram017-timberline_dub.mp3', 'Timberline Dub'], ['03-buckram017-summit.mp3', 'Summit'], ['04-buckram017-peak.mp3', 'Peak'], ['05-buckram017-descent.mp3', 'Descent'], ['06-buckram017-bummin.mp3', 'Bummin']]),
    ...album('yarn014', 'Chump Change feat. Deserved', 'CC BY 4.0', [['01-Chump_Change-Footage_feat._Deserved.mp3', 'Footage'], ['02-Chump_Change-East_feat._Deserved.mp3', 'East']]),
    ...album('onmp115', 'Humdrm', 'CC BY 3.0', [['01Humdrm_Yakoezi.mp3', 'Yakoezi'], ['02Humdrm_Anythingcanhappen.mp3', 'Anything Can Happen'], ['04Humdrm_Mixedpickles.mp3', 'Mixed Pickles']]),
  ] },
  { id: 'electronic', name: 'Techno and trance (stream)', stream: true, tracks: [
    ...album('unfound53', 'raymundo mendoza', 'CC BY 3.0', [['unfound53_01_-_raymundo_mendoza_-_wrist_watch.mp3', 'wrist watch'], ['unfound53_02_-_raymundo_mendoza_-_toodaze.mp3', 'toodaze'], ['unfound53_03_-_raymundo_mendoza_-_we_lift_offd.mp3', 'we lift offd']]),
    ...album('tou255', 'Risey', 'CC BY 3.0', [['tou255a.mp3', 'Tribal Echo (JMD remake)'], ['tou255b.mp3', 'House Trancefusion (Beat Doctor remix)']]),
  ] },
  { id: 'chill', name: 'Ambient, for a quiet morning (stream)', stream: true, tracks: [
    ...album('BLUnderwood_Geo_Sync_Deluxe', 'BLUnderwood', 'CC BY 3.0', [['01_Geo_Sync_Deluxe.mp3', 'Geo-Sync Deluxe'], ['02_Apollo.mp3', 'Apollo'], ['03_Columbia.mp3', 'Columbia'], ['04_Mir.mp3', 'Mir'], ['05_Salyut.mp3', 'Salyut'], ['06_Voyager.mp3', 'Voyager']]),
    ...album('mt012', 'Softspace', 'CC BY 3.0', [['01_-_spinner.mp3', 'Spinner'], ['02_-_eric_satie.mp3', 'Eric Satie'], ['04_-_flowing.mp3', 'Flowing'], ['08_-_in_the_flow.mp3', 'In the Flow']]),
  ] },
]
export const STATION_OPTIONS = [...STATIONS.map((s) => [s.id, s.name]), ['off', 'No music']]

// A shuffled run through n tracks that never plays one twice in a row, also not where one run meets the next.
export function shuffle(n, last = -1, rnd = Math.random) {
  const a = Array.from({ length: n }, (_, i) => i)
  for (let i = n - 1; i > 0; i--) { const k = Math.floor(rnd() * (i + 1)); [a[i], a[k]] = [a[k], a[i]] }
  if (n > 1 && a[0] === last) [a[0], a[n - 1]] = [a[n - 1], a[0]]
  return a
}

export class Music {
  constructor({ onTrack = () => {}, onFail = () => {} } = {}) {
    Object.assign(this, { onTrack, onFail, volume: 0.4, muted: false, duck: 1, station: null, queue: [], now: -1, misses: 0, turn: 0 })
  }
  // needs a click or a key first, as browsers will not play anything before one
  start(id) {
    if (!this.el) {
      this.el = new Audio()
      this.el.addEventListener('ended', () => this.next())
      this.el.addEventListener('playing', () => (this.misses = 0))
      this.el.addEventListener('error', () => this.el.getAttribute('src') && this.missed())
    }
    if (this.station?.id === id || (!this.station && id === 'off')) return
    this.station = STATIONS.find((s) => s.id === id) || null
    this.queue = []
    this.now = -1
    this.misses = 0
    if (this.station) this.next()
    else this.stop()
  }
  stop() {
    this.turn++
    this.el?.pause()
    this.el?.removeAttribute('src')
  }
  missed() {
    if (++this.misses < 3) this.next()
    else { this.stop(); this.onFail(this.station) } // no internet, most likely: leave it be
  }
  async next() {
    if (!this.station || !this.el) return
    if (!this.queue.length) this.queue = shuffle(this.station.tracks.length, this.now)
    this.now = this.queue.shift()
    const t = this.station.tracks[this.now], turn = ++this.turn
    try {
      let url = t.url
      if (t.file) { // fetched whole, so that it is kept for when there is no internet
        const r = await fetch(`${import.meta.env.BASE_URL}music/${t.file}.mp3`)
        if (!r.ok) throw new Error(r.status)
        url = URL.createObjectURL(await r.blob())
      }
      if (turn !== this.turn) return void (t.file && URL.revokeObjectURL(url)) // you have moved on
      if (this.blob) URL.revokeObjectURL(this.blob)
      this.blob = t.file ? url : null
      this.el.src = url
      this.level()
      await this.el.play()
      this.onTrack(t)
    } catch (e) {
      // (a file that will not load reports itself through the error event; a skipped one is no error)
      if (turn === this.turn && t.file && e.name !== 'AbortError') this.missed()
    }
  }
  level() { if (this.el) this.el.volume = this.muted ? 0 : Math.min(1, Math.max(0, this.volume * this.duck)) }
  set(o) { Object.assign(this, o); this.level() }
  hold(on) { if (this.el?.src && this.station) on ? this.el.pause() : this.el.play().catch(() => {}) }
}
