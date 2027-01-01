import { describe, it, expect } from 'vitest'
import fs from 'node:fs'

describe('GitHub Pages deployment permissions', () => {
  const workflow = fs.readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8')
  const [top, jobs] = workflow.split('\njobs:\n')
  const [build, deploy] = jobs.split('\n  deploy:\n')

  it('keeps default permissions read-only', () => {
    expect(top).toContain('\npermissions:\n  contents: read\n')
    expect(top).not.toMatch(/:\s*write/)
  })
  it('installs dependencies and builds without deployment permissions', () => {
    expect(build).toMatch(/^  build:\n/)
    expect(build).toContain('    permissions:\n      contents: read\n')
    expect(build).toContain('npm ci')
    expect(build).toContain('actions/upload-pages-artifact@')
    expect(build).not.toMatch(/:\s*write/)
  })
  it('gives deployment permissions only to the job that publishes the built artifact', () => {
    expect(deploy).toContain('    needs: build')
    expect(deploy).toContain('      pages: write')
    expect(deploy).toContain('      id-token: write')
    expect(deploy).toContain('actions/deploy-pages@')
    expect(deploy).not.toMatch(/\brun:|actions\/checkout|npm /)
  })
})
