// What to make of the photos that were dropped in (see make.mjs).
const PHOTO = /\.(jpe?g|png|hei[cf])$/i
const clean = (s) => s.replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'photo'
export const ENOUGH = 20 // fewer photos than this do not close up round a rock
export function plan({ rocks = [], bark = [], trees = [] }, only = '') {
  const jobs = [], notes = [], used = new Set()
  const name = (s) => { let n = s, k = 2; while (used.has(n)) n = `${s}-${k++}`; used.add(n); return n }
  const add = (kind, base, from) => jobs.push({ kind, out: name(base), from, seed: jobs.length + 1 })
  for (const r of rocks) {
    if (r.photos) {
      const n = r.photos.filter((f) => PHOTO.test(f)).length
      if (n >= ENOUGH) add('scan', clean(r.name + '.x'), 'rocks/' + r.name)
      else notes.push(`rocks/${r.name} has ${n} photos; a scan needs ${ENOUGH} or more, all the way round`)
    } else if (PHOTO.test(r.name)) { add('boulder', clean(r.name) + '-boulder', 'rocks/' + r.name); add('face', clean(r.name) + '-face', 'rocks/' + r.name) }
    else notes.push(`rocks/${r.name} is not a photo I can read`)
  }
  for (const b of bark) PHOTO.test(b.name) ? add('bark', clean(b.name) + '-spruce', 'bark/' + b.name) : notes.push(`bark/${b.name} is not a photo I can read`)
  if (trees.length) notes.push(`${trees.length} in trees: to look at, not turned into models by themselves`)
  return { jobs: jobs.filter((j) => j.out.includes(only.toLowerCase()) || j.from.toLowerCase().includes(only.toLowerCase())), notes }
}
