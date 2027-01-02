// The high resolution models for the ultra and extreme levels, listed in public/models/ultra/manifest.json, and which of
// them to draw at what distance. Pure but for the loading itself, which starts only once one of those levels is in use.
const FILE = /^[a-zA-Z0-9._-]+\.glb$/, WORD = /^[a-zA-Z][a-zA-Z0-9]*$/

// { trees: [{ file, forms: ['spruce'], height }] }; forms as in trees.js. A broken entry is left out, the rest still counts.
export function readManifest(value) {
  const list = value && Array.isArray(value.trees) ? value.trees : []
  return list.filter((e) => e && typeof e.file === 'string' && FILE.test(e.file) && e.height > 0 && Number.isFinite(e.height) && Array.isArray(e.forms) && e.forms.length && e.forms.every((f) => typeof f === 'string' && WORD.test(f)))
    .map(({ file, forms, height, bare }) => ({ file, forms, height, ...(bare === true && { bare }) })) // bare: twigs without needles
}

// Which grade a tree d metres away is drawn in, and how far it has faded into the next: [grade, share of the next 0..1].
// cuts: where each grade ends. Over the last part of each, both are drawn, each leaving out the dots the other one has.
export const BLEND = 0.14
export function gradeAt(d, cuts) {
  let g = 0
  while (g < cuts.length && d >= cuts[g]) g++
  if (g >= cuts.length) return [cuts.length, 0]
  const from = cuts[g] * (1 - BLEND)
  return [g, d > from && g < cuts.length - 1 ? (d - from) / (cuts[g] - from) : 0]
}

// The squares of a grid whose middles lie within `reach`, nearest first: [dx, dz, distance] in squares.
export function ringOrder(reach) {
  const out = [], n = Math.ceil(reach)
  for (let x = -n; x <= n; x++) for (let z = -n; z <= n; z++) { const d = Math.hypot(x, z); if (d <= reach) out.push([x, z, d]) }
  return out.sort((a, b) => a[2] - b[2])
}

export async function loadUltra(base = import.meta.env.BASE_URL + 'models/ultra/', onModel = () => {}) {
  try {
    const r = await fetch(base + 'manifest.json')
    if (!r.ok) return
    const list = readManifest(await r.json()), { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js'), loader = new GLTFLoader()
    for (const e of list) { // one at a time, so that the game goes on meanwhile
      try { onModel(e, (await loader.loadAsync(base + e.file)).scene) } catch (err) { console.warn('model ' + e.file, err.message) }
    }
  } catch (err) { console.warn('high resolution models', err.message) } // the ordinary trees stay
}
