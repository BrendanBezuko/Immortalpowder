import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readModelBuffer } from '../scripts/model-buffer.mjs'

let dir, model
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'powder-model-'))
  fs.mkdirSync(path.join(dir, 'models', 'buffers'), { recursive: true })
  model = path.join(dir, 'models', 'tree.gltf')
  fs.writeFileSync(path.join(dir, 'models', 'my tree.bin'), 'inside')
  fs.writeFileSync(path.join(dir, 'models', 'buffers', 'data.bin'), 'nested')
  fs.writeFileSync(path.join(dir, 'other.bin'), 'outside')
})
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('model buffer files', () => {
  it('reads buffers beside the model and in its subfolders', () => {
    expect(readModelBuffer(model, 'my%20tree.bin').toString()).toBe('inside')
    expect(readModelBuffer(model, 'buffers/data.bin').toString()).toBe('nested')
  })
  it('rejects references that are not files within the model folder', () => {
    for (const uri of ['../other.bin', '%2e%2e/other.bin', path.join(dir, 'other.bin'), 'https://example.com/data.bin', '', undefined, 'buffers']) {
      expect(() => readModelBuffer(model, uri)).toThrow()
    }
  })
  it('follows symbolic links only when they stay within the model folder', () => {
    fs.symlinkSync(path.join(dir, 'models', 'my tree.bin'), path.join(dir, 'models', 'same.bin'))
    fs.symlinkSync(path.join(dir, 'other.bin'), path.join(dir, 'models', 'different.bin'))
    expect(readModelBuffer(model, 'same.bin').toString()).toBe('inside')
    expect(() => readModelBuffer(model, 'different.bin')).toThrow(/outside/)
  })
})
