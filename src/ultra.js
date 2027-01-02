// The manifest stays deliberately small: Blender exports can arrive independently of the game code.
const safeFile = (file) => typeof file === 'string' && /^[a-zA-Z0-9._-]+\.glb$/.test(file)

export function parseUltraManifest(value) {
  if (!value || typeof value !== 'object') return { trees: [], rocks: [] }
  const trees = Array.isArray(value.trees) ? value.trees.flatMap((entry) => {
    if (!entry || !safeFile(entry.file) || !Number.isFinite(entry.height) || entry.height <= 0 || !Array.isArray(entry.species)) return []
    const species = entry.species.filter((s) => typeof s === 'string' && /^[a-zA-Z][a-zA-Z0-9]*$/.test(s))
    if (!species.length) return []
    const lod = Array.isArray(entry.lod) ? entry.lod.filter(safeFile) : []
    return [{ file: entry.file, species, height: entry.height, lod }]
  }) : []
  const rocks = Array.isArray(value.rocks) ? value.rocks.flatMap((entry) => {
    if (!entry || !safeFile(entry.file) || !Number.isFinite(entry.size) || entry.size <= 0 || !['face', 'boulder'].includes(entry.kind)) return []
    return [{ file: entry.file, size: entry.size, kind: entry.kind }]
  }) : []
  return { trees, rocks }
}

// `lod` entries are ordered nearest first; the last choice is the existing game's inexpensive representation.
export function lodIndex(distance, cuts) {
  let index = 0
  while (index < cuts.length && distance >= cuts[index]) index++
  return index
}

// Cell bounds are inclusive extents in world metres. A caller may pass the camera's six plane tests as a function.
export function visibleCells(cells, intersects = () => true) {
  return cells.filter((cell) => intersects(cell.bounds, cell))
}

// Load one GLB at a time after the run starts. A missing manifest or asset is an ordinary fallback case.
export class UltraModels {
  constructor(base = import.meta.env.BASE_URL + 'models/ultra/') {
    this.base = base
    this.trees = []
    this.rocks = []
    this.ready = false
    this.loading = false
  }
  async load(onModel = () => {}) {
    if (this.loading || this.ready) return
    this.loading = true
    try {
      const response = await fetch(this.base + 'manifest.json')
      if (!response.ok) return
      const manifest = parseUltraManifest(await response.json())
      const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
      const loader = new GLTFLoader()
      const queue = [
        ...manifest.trees.flatMap((entry) => [...entry.lod.map((file, lod) => ({ ...entry, file, lod, category: 'tree' })), { ...entry, lod: entry.lod.length, category: 'tree' }]),
        ...manifest.rocks.map((entry) => ({ ...entry, category: 'rock' })),
      ]
      for (const entry of queue) {
        try {
          const gltf = await loader.loadAsync(this.base + entry.file)
          const model = { ...entry, sourceFile: entry.file, scene: gltf.scene }
          this[entry.category === 'tree' ? 'trees' : 'rocks'].push(model)
          onModel(model)
        } catch { /* Blender exports can be added later without breaking this run */ }
      }
      this.ready = true
    } catch { /* no manifest or offline: keep the procedural models */ }
    finally { this.loading = false }
  }
}
