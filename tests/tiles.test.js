import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

const deferred = () => {
  let resolve
  const promise = new Promise((r) => (resolve = r))
  return { promise, resolve }
}
const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }

let tiles, data, cache, persist
beforeEach(async () => {
  vi.resetModules()
  data = new Map()
  cache = {
    match: async (url) => data.has(url) ? new Response(data.get(url)) : undefined,
    put: async (url, res) => { data.set(url, await res.text()) },
    keys: async () => [...data.keys()],
    delete: async (url) => data.delete(url),
  }
  persist = vi.fn(async () => true)
  vi.stubGlobal('caches', { open: async () => cache, delete: async () => { data.clear(); return true } })
  vi.stubGlobal('navigator', { storage: { persist } })
  tiles = await import('../src/tiles.js')
})
afterEach(() => vi.unstubAllGlobals())

describe('saved map tiles', () => {
  it('saves downloaded tiles and reuses them', async () => {
    const f = vi.fn(async () => new Response('tile'))
    vi.stubGlobal('fetch', f)
    expect(await (await tiles.tileBlob('a')).text()).toBe('tile')
    expect(await tiles.savedTiles()).toBe(1)
    vi.resetModules()
    const again = await import('../src/tiles.js')
    expect(await (await again.tileBlob('a')).text()).toBe('tile')
    expect(f).toHaveBeenCalledTimes(1)
  })

  for (const action of ['clear', 'disable']) {
    it('does not save a pending download after the player chooses to ' + action, async () => {
      const pending = deferred(), started = deferred()
      vi.stubGlobal('fetch', vi.fn(() => { started.resolve(); return pending.promise }))
      const result = tiles.tileBlob('a')
      await started.promise
      if (action === 'clear') await tiles.clearTiles()
      else tiles.setTileCache(false)
      pending.resolve(new Response('tile'))
      expect(await (await result).text()).toBe('tile')
      expect(await tiles.savedTiles()).toBe(0)
      expect(persist).not.toHaveBeenCalled()

      tiles.setTileCache(true)
      vi.stubGlobal('fetch', vi.fn(async () => new Response('new')))
      await tiles.tileBlob('b')
      await tiles.savedTiles() // saving goes on behind it
      expect([...data.keys()]).toEqual(['b'])
    })
  }

  it('finishes clearing after a write that was already in progress', async () => {
    const started = deferred(), release = deferred()
    const put = cache.put
    cache.put = async (url, res) => { started.resolve(); await release.promise; await put(url, res) }
    vi.stubGlobal('fetch', vi.fn(async () => new Response('tile')))
    const result = tiles.tileBlob('a')
    await started.promise
    const cleared = tiles.clearTiles()
    release.resolve()
    await Promise.all([result, cleared])
    expect(await tiles.savedTiles()).toBe(0)
  })

  it('hands a tile over without waiting for any to be saved', async () => {
    cache.put = () => new Promise(() => {}) // a disk that never finishes
    vi.stubGlobal('fetch', vi.fn(async () => new Response('tile')))
    for (const u of ['a', 'b', 'c']) expect(await (await tiles.tileBlob(u)).text()).toBe('tile')
  })

  it('keeps saving pending downloads when an unrelated setting leaves saving enabled', async () => {
    const pending = deferred(), started = deferred()
    vi.stubGlobal('fetch', vi.fn(() => { started.resolve(); return pending.promise }))
    const result = tiles.tileBlob('a')
    await started.promise
    tiles.setTileCache(true)
    pending.resolve(new Response('tile'))
    await result
    expect(await tiles.savedTiles()).toBe(1)
  })
})
