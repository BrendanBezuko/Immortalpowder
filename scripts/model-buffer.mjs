import fs from 'node:fs'
import path from 'node:path'

// Third-party glTF files may only refer to buffer files inside their own folder.
export function readModelBuffer(file, uri) {
  if (typeof uri !== 'string' || !uri) throw new Error('Model buffer must have a relative file path')
  const rel = decodeURIComponent(uri)
  if (path.isAbsolute(rel) || path.win32.isAbsolute(rel) || /^[a-z][a-z0-9+.-]*:/i.test(rel) || rel.includes('\\') || rel.includes('\0')) {
    throw new Error('Model buffer must have a relative file path')
  }
  const root = fs.realpathSync(path.dirname(file))
  const inside = (p) => {
    const r = path.relative(root, p)
    return r !== '' && r !== '..' && !r.startsWith('..' + path.sep) && !path.isAbsolute(r)
  }
  const target = path.resolve(root, rel)
  if (!inside(target)) throw new Error('Model buffer is outside the model folder')
  const real = fs.realpathSync(target)
  if (!inside(real)) throw new Error('Model buffer is outside the model folder')
  if (!fs.statSync(real).isFile()) throw new Error('Model buffer is not a regular file')
  return fs.readFileSync(real)
}
