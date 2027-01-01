import { describe, it, expect } from 'vitest'
import fs from 'node:fs'

const read = (f) => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8')
const lines = (f) => read(f).split('\n').map((s) => s.trim()).filter((s) => s && !s.startsWith('#'))

function ignored(file) {
  let result = false
  for (const raw of lines('.dockerignore')) {
    const include = raw.startsWith('!')
    const p = include ? raw.slice(1) : raw
    let re = '^'
    for (let i = 0; i < p.length; i++) {
      if (p.startsWith('**/', i)) { re += '(?:.*/)?'; i += 2 }
      else if (p.startsWith('**', i)) { re += '.*'; i++ }
      else if (p[i] === '*') re += '[^/]*'
      else re += p[i].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    }
    const rx = new RegExp(re + '$')
    const parts = file.split('/')
    if (parts.some((_, i) => rx.test(parts.slice(0, i + 1).join('/')))) result = !include
  }
  return result
}

describe('Docker build context', () => {
  it('excludes every credential pattern that Git excludes, at the root and in nested folders', () => {
    const patterns = [...new Set(lines('.gitignore').filter((p) => /^(\.env|\*\.env|\*\.key|\*\.pem|\*\.pfx|\*\.p12|\*\.keystore|\*\.jks|id_|\*\.ppk|credentials|\*credentials|\*secret|\*\.local|\.netrc|\.pgpass|\.htpasswd|service-account|gcloud-|aws-credentials|\.aws|\.bw-session|bw-session)/.test(p)))]
    expect(patterns.length).toBeGreaterThan(20)
    for (const p of patterns) {
      const sample = p.replaceAll('*', 'example')
      for (const prefix of ['', 'public/', 'public/nested/', 'src/']) expect(ignored(prefix + sample), prefix + sample).toBe(true)
    }
    expect(ignored('.npmrc')).toBe(true)
  })
  it('keeps the files and assets needed to build the game', () => {
    for (const f of ['package.json', 'package-lock.json', 'index.html', 'vite.config.js']) expect(ignored(f), f).toBe(false)
    for (const dir of ['src', 'public']) {
      const walk = (d) => {
        for (const e of fs.readdirSync(new URL('../' + d + '/', import.meta.url), { withFileTypes: true })) {
          const f = d + '/' + e.name
          if (e.isDirectory()) walk(f)
          else expect(ignored(f), f).toBe(false)
        }
      }
      walk(dir)
    }
  })
})
