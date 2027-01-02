// What each graphics level costs. "mobile" is the low-resolution mode phones start in.
export const QUALITY = {
  high: { radius: 7, range: 235, near: 3, view: 1.7, mid: [900, 3200], trees: 1400, shadow: 4096, shadowSpan: 95, lite: false },
  ultra: { radius: 9, range: 330, near: 4, view: 2.1, mid: [1300, 4800], trees: 2400, shadow: 6144, shadowSpan: 135, lite: false, treeRange: 900, treeBudget: 12000, cheapTreeBudget: 50000, forestScale: 1.35, undergrowth: 1.5, treeNear: 300, cellTrees: true, cellWidth: 640, cellCapacity: 4096, terrainSegs: 48, anisotropy: 12, pixelRatio: 2.25, modelLoader: true },
  extreme: { radius: 11, range: 430, near: 5, view: 2.6, mid: [1800, 6800], trees: 3200, shadow: 8192, shadowSpan: 180, lite: false, treeRange: 4300, treeBudget: 20000, cheapTreeBudget: 200000, forestScale: 1.7, undergrowth: 2, treeNear: 1200, cellTrees: true, cellWidth: 640, cellCapacity: 4096, terrainSegs: 56, anisotropy: 16, pixelRatio: 2.75, modelLoader: true },
  low: { radius: 4, range: 140, near: 3, view: 1, mid: [480, 1900], trees: 560, shadow: 4096, shadowSpan: 95, lite: false },
  mobile: { radius: 4, range: 100, near: 1, view: 0.75, mid: [0, 0], trees: 0, shadow: 1024, shadowSpan: 45, lite: true },
}
export const qualityOf = (q) => QUALITY[q] || QUALITY.high

const STEPS = [1, 0.85, 0.7, 0.55]
const WINDOW = 90 // frames averaged per decision
const SLOW_MS = 21 // below about 48 fps

// Lowers the render resolution while frames are slow. If a step does not help, the limit is not the GPU's
// pixel rate (a phone in low-power mode is capped at 30 fps, say), so it goes back up and stops trying.
export class ResScaler {
  constructor() {
    this.reset()
  }
  reset() {
    this.i = 0
    this.sum = this.n = 0
    this.before = 0 // average before the last step down
    this.done = false
  }
  get scale() {
    return STEPS[this.i]
  }
  // feed one frame time; returns true when the scale changed
  sample(ms) {
    if (this.done || ms > 250) return false // ignore hitches such as a tab switch
    this.sum += ms
    if (++this.n < WINDOW) return false
    const avg = this.sum / this.n
    this.sum = this.n = 0
    if (this.before && avg > this.before * 0.93) {
      this.i--
      this.done = true
      return true
    }
    this.before = 0
    if (avg <= SLOW_MS || this.i === STEPS.length - 1) return false
    this.before = avg
    this.i++
    return true
  }
}
