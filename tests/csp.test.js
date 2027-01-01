import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import config, { contentSecurityPolicy } from '../vite.config.js'

describe('production Content Security Policy', () => {
  const plugin = config.plugins.find((p) => p.name === 'production-content-security-policy')
  it('adds the policy to the production page before any resources', () => {
    expect(plugin.apply).toBe('build')
    const html = plugin.transformIndexHtml(fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8'))
    const at = html.indexOf('http-equiv="Content-Security-Policy"')
    expect(at).toBeGreaterThan(html.indexOf('<meta charset="UTF-8" />'))
    expect(at).toBeLessThan(html.indexOf('<script'))
    expect(html).toContain(contentSecurityPolicy)
  })
  it('restricts scripts and external connections', () => {
    const p = Object.fromEntries(contentSecurityPolicy.split('; ').map((d) => { const [k, ...v] = d.split(' '); return [k, v] }))
    expect(p['script-src']).toEqual(["'self'"])
    expect(p['object-src']).toEqual(["'none'"])
    expect(p['base-uri']).toEqual(["'self'"])
    expect(p['connect-src']).toContain('https://tile.opentopomap.org')
    expect(p['connect-src']).toContain('https://s3.amazonaws.com/elevation-tiles-prod/')
    expect(Object.values(p).flat()).not.toContain('*')
  })
})
