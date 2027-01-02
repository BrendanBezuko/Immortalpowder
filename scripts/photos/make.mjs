// Photos in, models out: node scripts/photos/make.mjs [only names with this word]
//   refs/rocks/<name>/   20 or more photos taken all the way round one rock   -> scanned: that very rock
//   refs/rocks/*.jpg     one photo of rock                                    -> a boulder and a cliff face with that surface
//   refs/bark/*.jpg      one photo of bark, straight on                       -> a spruce with that bark
//   refs/trees/*.jpg     whole trees                                          -> nothing by itself: looked at when the tree scripts are written
// Results go to refs/out with a picture of each. refs is never committed: photos can hold a place and a date. Needs Blender and a Mac with Apple silicon.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { plan } from './plan.mjs'

const root = new URL('../../', import.meta.url).pathname, refs = path.join(root, 'refs'), out = path.join(refs, 'out'), only = process.argv[2] || ''
const BLENDER = process.env.BLENDER || '/Applications/Blender.app/Contents/MacOS/Blender'
for (const d of ['rocks', 'bark', 'trees', 'out']) fs.mkdirSync(path.join(refs, d), { recursive: true })
const list = (d) => fs.readdirSync(path.join(refs, d), { withFileTypes: true }).filter((e) => !e.name.startsWith('.'))
const files = { rocks: list('rocks').map((e) => e.isDirectory() ? { name: e.name, photos: list('rocks/' + e.name).map((f) => f.name) } : { name: e.name }), bark: list('bark').map((e) => ({ name: e.name })), trees: list('trees').map((e) => ({ name: e.name })) }
const { jobs, notes } = plan(files, only)
for (const n of notes) console.log('- ' + n)
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'photos-'))
const run = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 1e8 }); const t = (r.stdout || '') + (r.stderr || ''); if (r.status || /Traceback|FAILED/.test(t)) throw new Error(t.split('\n').filter((l) => /Error|FAILED|cannot/.test(l)).slice(-3).join(' | ') || 'stopped with ' + (r.status ?? r.signal)); return t }
const blender = (script, ...args) => /EXPORTED .*: (.*)/.exec(run(BLENDER, ['-b', '--factory-startup', '-P', script, '--', ...args]))?.[1]
let scanner = null, failed = 0
for (const [i, j] of jobs.entries()) {
  const bar = '#'.repeat(Math.round((i / jobs.length) * 20)).padEnd(20, '.'), glb = path.join(out, j.out + '.glb'), png = path.join(out, j.out + '.png'), from = path.join(refs, j.from)
  console.log(`[${bar}] ${i + 1}/${jobs.length} ${j.out} (${j.kind})`)
  try {
    let made
    if (j.kind === 'scan') {
      if (!scanner) { scanner = path.join(tmp, 'object'); run('swiftc', ['-O', path.join(root, 'scripts/photos/object.swift'), '-o', scanner]) }
      const usd = path.join(tmp, j.out + '.usdz')
      run(scanner, [from, usd, 'medium'])
      made = blender('scripts/photos/clean.py', usd, glb, png, '4', '60000')
    } else {
      let photo = from
      if (/\.hei[cf]$/i.test(from)) { photo = path.join(tmp, j.out + '.jpg'); run('sips', ['-s', 'format', 'jpeg', from, '--out', photo]) }
      made = j.kind === 'bark' ? blender('scripts/blender/spruce.py', glb, png, String(j.seed), '24', 'spruce', photo)
        : blender('scripts/blender/rock.py', glb, png, j.kind, String(j.seed), j.kind === 'face' ? '14' : '5', j.kind === 'face' ? '260' : '160', '1024', photo, '3')
    }
    console.log('    ' + made)
  } catch (e) { failed++; console.log('    FAILED: ' + e.message) }
}
fs.rmSync(tmp, { recursive: true, force: true })
console.log(`done: ${jobs.length - failed} made, ${failed} failed, in ${out}`)
process.exitCode = failed ? 1 : 0
