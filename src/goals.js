import { heightAt, treeHit, rockHit } from './terrain.js'

// Things to go for on a run, close calls, and the rank your points add up to. Pure, so it can be tested.
const TAU = Math.PI * 2
const land = (f) => (ev) => (ev.type === 'land' && ev.clean && ev.airTime > 0.45 && f(ev) ? 1 : 0)
const G = (id, text, need, points, on, best) => ({ id, text, need, points, on, best })
// on(event): how much it adds. best(player, state): a value to beat instead of a count.
export const GOALS = [
  G('spin3', 'Land a 360', 1, 200, land((e) => Math.abs(e.spin) > TAU - 0.5)),
  G('spin5', 'Land a 540', 1, 350, land((e) => Math.abs(e.spin) > 3 * Math.PI - 0.5)),
  G('flip', 'Land a back flip', 1, 300, land((e) => e.flip < -5.5)),
  G('front', 'Land a front flip', 1, 300, land((e) => e.flip > 5.5)),
  G('cork', 'Land a cork', 1, 400, land((e) => e.cork > 5.5 && !e.rodeo)),
  G('rodeo', 'Land a rodeo', 1, 400, land((e) => e.cork > 5.5 && e.rodeo)),
  G('grabs', 'Land 3 grabs', 3, 300, land((e) => e.grab)),
  G('combo', 'Grab a spinning trick', 1, 350, land((e) => e.grab && Math.abs(e.spin) + Math.abs(e.flip) + e.cork > 3)),
  G('air', 'Stay up for 2 seconds', 1, 300, land((e) => e.airTime >= 2)),
  G('drop', 'Drop 12 metres', 1, 300, land((e) => e.drop >= 12)),
  G('road', 'Jump over a road', 1, 400, land((e) => e.road)),
  G('press', 'Hold a press for 2 seconds', 1, 250, (e) => (e.type === 'butter' && e.time >= 2 ? 1 : 0)),
  G('butter', 'Butter round a 360', 1, 250, (e) => (e.type === 'butter' && e.half >= 2 ? 1 : 0)),
  G('fast', 'Reach 100 km/h', 100, 250, null, (p) => Math.floor(Math.hypot(p.vx, p.vz) * 3.6)),
  G('far', 'Ride 800 m without a fall', 800, 400, null, (p, s) => Math.floor(s.clean)),
  G('close', '3 close calls', 3, 300, (e) => (e.type === 'close' ? 1 : 0)),
  G('rails', 'Slide 3 rails or boxes', 3, 400, (e) => (e.type === 'grind' && e.time > 0.3 ? 1 : 0)),
  G('board', 'Slide one sideways', 1, 250, (e) => (e.type === 'grind' && /slide/i.test(e.name) ? 1 : 0)),
  G('park', 'Bonk, stall or wall ride', 1, 250, (e) => (e.type === 'bonk' || e.type === 'stall' || e.type === 'wall' ? 1 : 0)),
]
const PARK = new Set(['rails', 'board', 'park', 'road'])

export class Goals {
  constructor(rnd = Math.random) {
    this.rnd = rnd
    this.reset()
  }
  reset(park = false) {
    this.active = []
    this.recent = []
    this.park = park
    this.clean = 0
    this.miss = null
    while (this.active.length < 3) this.active.push(this.draw())
  }
  draw() {
    const out = new Set([...this.active.map((a) => a.g.id), ...this.recent])
    const pool = GOALS.filter((g) => !out.has(g.id) && (this.park || !PARK.has(g.id)))
    const g = pool[Math.floor(this.rnd() * pool.length)]
    return { g, have: 0 }
  }
  finish() {
    const done = this.active.filter((a) => a.have >= a.g.need).map((a) => a.g)
    if (!done.length) return done
    this.active = this.active.filter((a) => a.have < a.g.need)
    this.recent = [...this.recent, ...done.map((g) => g.id)].slice(-6)
    while (this.active.length < 3) this.active.push(this.draw())
    return done
  }
  // something happened: returns the goals it completed
  event(ev) {
    if (ev.type === 'tree' || (ev.type === 'land' && !ev.clean)) {
      this.clean = 0
      this.miss = null
    }
    for (const a of this.active) if (a.g.on) a.have = Math.min(a.g.need, a.have + a.g.on(ev))
    return this.finish()
  }
  // every step while riding: returns the events it noticed (a close call) and any goals done
  tick(p, cfg, dt) {
    const v = Math.hypot(p.vx, p.vz)
    if (!p.walking) this.clean += v * dt
    for (const a of this.active) if (a.g.best) a.have = Math.min(a.g.need, Math.max(a.have, a.g.best(p, this)))
    return { close: this.near(p, v, cfg, dt), done: this.finish() }
  }
  // Past a tree or a boulder at speed with less than a metre to spare. It counts once you are clear of it.
  near(p, v, cfg, dt) {
    const h = v > 11 && p.crashT <= 0 && p.y - heightAt(p.x, p.z, cfg) < 2 ? treeHit(p.x, p.z, 1.25, cfg) || rockHit(p.x, p.z, 1.1, cfg) : null
    if (h) {
      const same = this.miss && this.miss.x === h.x && this.miss.z === h.z
      this.miss = { x: h.x, z: h.z, t: 0, told: same && this.miss.told }
      return false
    }
    if (!this.miss) return false
    this.miss.t += dt
    if (p.crashT > 0 || this.miss.t > 1) this.miss = null
    else if (this.miss.t > 0.25 && !this.miss.told) return (this.miss.told = true)
    return false
  }
}

export const RANKS = [[0, 'First tracks'], [2500, 'Weekender'], [8000, 'Regular'], [20000, 'Local'], [45000, 'Ripper'], [90000, 'Pro'], [180000, 'Legend'], [400000, 'Immortal']]
export function rankOf(points) {
  let i = 0
  while (i + 1 < RANKS.length && points >= RANKS[i + 1][0]) i++
  const next = RANKS[i + 1]
  return { i, name: RANKS[i][1], next: next ? next[0] : null, part: next ? (points - RANKS[i][0]) / (next[0] - RANKS[i][0]) : 1 }
}
