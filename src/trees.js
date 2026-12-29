// Which trees grow where, and how big they get (pure, no three.js). Heights and trunk widths of the North American ones are
// from the USDA Forest Service's Silvics of North America; see docs/references.md.
// h: metres tall when grown, from an ordinary one to a big one. d: metres across the trunk of the big one.
// form: how it is built (models.js). bare: it has dropped its leaves or needles for the winter.
export const SPECIES = {
  engelmann: { name: 'Engelmann spruce', h: [16, 40], d: 0.76, form: 'spruce' },
  whiteSpruce: { name: 'White spruce', h: [14, 32], d: 0.75, form: 'spruce' },
  redSpruce: { name: 'Red spruce', h: [14, 30], d: 0.6, form: 'spruce' },
  sitka: { name: 'Sitka spruce', h: [27, 61], d: 2.4, form: 'spruce' },
  norway: { name: 'Norway spruce', h: [20, 45], d: 1, form: 'spruce' },
  subalpineFir: { name: 'Subalpine fir', h: [12, 30], d: 0.6, form: 'fir' },
  balsamFir: { name: 'Balsam fir', h: [11, 25], d: 0.55, form: 'fir' },
  silverFir: { name: 'Silver fir', h: [24, 55], d: 1.2, form: 'fir' },
  redFir: { name: 'Red fir', h: [22, 50], d: 1.4, form: 'fir' },
  japanFir: { name: 'Veitch and Sakhalin fir', h: [12, 25], d: 0.5, form: 'fir' },
  douglas: { name: 'Douglas fir', h: [35, 76], d: 1.8, form: 'douglas' },
  innerDouglas: { name: 'Interior Douglas fir', h: [20, 42], d: 1, form: 'douglas' },
  sequoia: { name: 'Giant sequoia', h: [55, 82], d: 6.1, form: 'sequoia' },
  lodgepole: { name: 'Lodgepole pine', h: [13, 27], d: 0.4, form: 'slimPine' },
  jackPine: { name: 'Jack pine', h: [11, 20], d: 0.3, form: 'slimPine' },
  ponderosa: { name: 'Ponderosa and Jeffrey pine', h: [22, 53], d: 1.4, form: 'pine' },
  whitePine: { name: 'Eastern white pine', h: [20, 45], d: 1.2, form: 'pine' },
  scots: { name: 'Scots pine', h: [14, 30], d: 0.7, form: 'pine' },
  stonePine: { name: 'Swiss stone pine', h: [10, 22], d: 0.8, form: 'pine' },
  whitebark: { name: 'Whitebark pine', h: [5, 15], d: 0.6, form: 'gnarl' },
  westernLarch: { name: 'Western larch', h: [25, 52], d: 1.2, form: 'larch', bare: true },
  larch: { name: 'Larch', h: [16, 38], d: 1, form: 'larch', bare: true },
  tamarack: { name: 'Tamarack', h: [10, 23], d: 0.5, form: 'larch', bare: true },
  maple: { name: 'Maple', h: [17, 35], d: 0.9, form: 'maple', bare: true },
  beech: { name: 'Beech', h: [12, 28], d: 0.9, form: 'maple', bare: true },
  poplar: { name: 'Balsam poplar and cottonwood', h: [16, 34], d: 1, form: 'poplar', bare: true },
  aspen: { name: 'Quaking aspen', h: [10, 24], d: 0.4, form: 'birch', bare: true },
  birch: { name: 'Birch', h: [10, 22], d: 0.4, form: 'birch', bare: true },
  snowGum: { name: 'Snow gum', h: [5, 14], d: 0.7, form: 'gnarl' },
  juhyo: { name: 'Snow monster', h: [4, 8], d: 1.6, form: 'juhyo' },
}

// Per region: [species, share, from, to], 0 the valley floor .. 1 the tree line; bank: what stands along the water.
const FLORA = {
  sierra: { bank: ['aspen', 'poplar'], list: [['sequoia', 0.09, 0.12, 0.62], ['ponderosa', 5, 0, 0.7], ['redFir', 5, 0.25, 0.92], ['lodgepole', 3, 0.45, 1], ['innerDouglas', 1.5, 0, 0.4], ['whitebark', 4, 0.86, 1.1]] },
  pacific: { bank: ['poplar', 'sitka'], list: [['douglas', 6, 0, 0.62], ['sitka', 1.5, 0, 0.3], ['silverFir', 4, 0.3, 0.9], ['subalpineFir', 4, 0.7, 1.1], ['engelmann', 1, 0.6, 1], ['maple', 0.6, 0, 0.2]] },
  northRockies: { bank: ['poplar', 'aspen', 'engelmann'], list: [['lodgepole', 5, 0, 0.7], ['innerDouglas', 3.5, 0, 0.45], ['westernLarch', 3, 0.05, 0.75], ['engelmann', 4, 0.35, 1], ['subalpineFir', 5, 0.6, 1.1], ['whitebark', 1.2, 0.85, 1.1], ['aspen', 1, 0, 0.3]] },
  southRockies: { bank: ['poplar', 'aspen'], list: [['ponderosa', 2.5, 0, 0.3], ['innerDouglas', 3, 0, 0.45], ['lodgepole', 4, 0.15, 0.75], ['aspen', 3, 0.05, 0.6], ['engelmann', 4.5, 0.4, 1.1], ['subalpineFir', 4, 0.5, 1.1]] },
  parkland: { bank: ['poplar', 'aspen'], list: [['poplar', 4, 0, 1.1], ['aspen', 4, 0, 1.1], ['whiteSpruce', 4, 0, 1.1], ['tamarack', 2, 0, 0.6], ['jackPine', 1.5, 0.3, 1.1]] },
  east: { bank: ['tamarack', 'birch'], list: [['maple', 6, 0, 0.55], ['birch', 3, 0, 0.8], ['whitePine', 1.5, 0, 0.35], ['tamarack', 1.2, 0, 0.35], ['redSpruce', 3.5, 0.35, 1.1], ['balsamFir', 5, 0.5, 1.1]] },
  alaska: { bank: ['poplar', 'birch'], list: [['sitka', 3, 0, 0.5], ['whiteSpruce', 5, 0, 1.1], ['birch', 3, 0, 0.6], ['poplar', 1.5, 0, 0.4], ['tamarack', 0.7, 0, 0.3]] },
  japan: { bank: ['birch', 'larch'], list: [['birch', 6, 0, 1], ['maple', 1.5, 0, 0.35], ['larch', 2, 0, 0.5], ['japanFir', 3, 0.3, 1], ['juhyo', 2.5, 0.72, 1.1]] },
  asia: { bank: ['poplar', 'birch'], list: [['larch', 4, 0.1, 1.1], ['scots', 3, 0, 0.7], ['birch', 4, 0, 0.9], ['maple', 1, 0, 0.3]] },
  himalaya: { bank: ['birch', 'poplar'], list: [['silverFir', 5, 0.1, 1], ['scots', 4, 0, 0.6], ['birch', 3, 0.6, 1.1]] },
  alps: { bank: ['poplar', 'birch'], list: [['norway', 6, 0, 0.9], ['larch', 4, 0.3, 1.1], ['silverFir', 1.5, 0, 0.5], ['stonePine', 2.5, 0.75, 1.1], ['maple', 0.8, 0, 0.25], ['beech', 1, 0, 0.25]] },
  nordic: { bank: ['birch', 'aspen'], list: [['norway', 5, 0, 0.9], ['scots', 4, 0, 0.8], ['birch', 4, 0.2, 1.1]] },
  europe: { bank: ['poplar', 'birch'], list: [['scots', 5, 0.1, 1.1], ['silverFir', 3, 0, 0.8], ['beech', 3, 0, 0.5], ['norway', 2, 0.2, 0.9]] },
  australia: { bank: ['snowGum'], list: [['snowGum', 1, 0, 1.1]] },
  andes: { bank: ['beech'], list: [['beech', 1, 0, 1.1]] }, // southern beech
  mixed: { bank: ['poplar', 'birch', 'tamarack'], list: [['engelmann', 4, 0.2, 1.1], ['subalpineFir', 4, 0.45, 1.1], ['lodgepole', 3, 0.1, 0.8], ['innerDouglas', 3, 0, 0.45], ['westernLarch', 2, 0, 0.7], ['aspen', 1, 0, 0.4], ['maple', 0.8, 0, 0.15], ['whitebark', 1, 0.85, 1.1]] },
}
export function regionOf(c) {
  if (!c.dem || c.dem.lat == null) return c.region === 'japan' ? 'japan' : 'mixed'
  const { lat, lon } = c.dem
  if (lat < -10) return lon > 110 && lon < 155 ? 'australia' : 'andes'
  if (lon < -30) {
    if (lat > 58) return 'alaska'
    if (lat < 40.5 && lon < -114.5) return 'sierra'
    if (lon < -120.6) return 'pacific'
    if (lat > 52.4 && lon > -115.6 && lon < -95) return 'parkland'
    return lon > -97 ? 'east' : lat > 44.5 ? 'northRockies' : 'southRockies'
  }
  if (lon > 60) return lat < 36 && lon < 100 ? 'himalaya' : lon > 129.5 ? 'japan' : 'asia'
  if (lat > 56) return 'nordic'
  return lat > 43.8 && lat < 48.6 && lon > 4.5 && lon < 16.5 ? 'alps' : 'europe'
}
// How high the forest climbs (metres) by region: [height, at latitude, metres lower for every degree towards the pole].
// Rough: far higher in the dry middle of a continent than by a snowy coast.
const LINE = {
  northRockies: [3500, 39.5, 112], southRockies: [3500, 39.5, 112], parkland: [3500, 39.5, 112], sierra: [3150, 37.6, 130], pacific: [1900, 48, 45], east: [1450, 44.3, 100],
  alaska: [700, 61, 30], japan: [2500, 36.7, 160], asia: [2100, 41, 60], himalaya: [4100, 28, 85], alps: [2200, 46.5, 60], nordic: [1050, 60.8, 70], europe: [2300, 42.6, 115], australia: [1850, 36.4, 80], andes: [1650, 41, 100],
}
export function treelineAt(lat, lon) {
  const [h, at, per] = LINE[regionOf({ dem: { lat, lon } })]
  return Math.max(300, h - per * (Math.abs(lat) - at))
}
export const floraOf = (c) => FLORA[regionOf(c)]

// The species for a tree at height `up` (0..1), from a number 0..1.
export function speciesAt(flora, up, bank, r) {
  if (bank) return flora.bank[Math.min(flora.bank.length - 1, Math.floor(r * flora.bank.length))]
  let sum = 0
  const share = flora.list.map(([sp, w, lo, hi]) => {
    if (sp === 'sequoia') return 0 // those stand by themselves, see giantAt in terrain.js
    const edge = 0.08, k = Math.min(1, Math.max(0, (up - lo + (lo <= 0 ? 1 : edge)) / edge), Math.max(0, (hi - up + edge) / edge)) // they mix where they meet
    return (sum += w * k), w * k
  })
  let q = r * sum
  for (let i = 0; i < share.length; i++) if ((q -= share[i]) < 0) return flora.list[i][0]
  return flora.list.find(([sp]) => sp !== 'sequoia')[0]
}
export const giantShare = (flora, up) => { const g = flora.list[0]; return g[0] === 'sequoia' && up > g[2] && up < g[3] ? g[1] : 0 }

// Models from the free packs that stand in for some of a form, and how tall each was made.
export const KIT = {
  pine: ['pine1', 'pine2', 'pine4', 'pine5'], slimPine: ['pine3'], maple: ['bare1', 'bare3', 'bare4'], gnarl: ['gnarl1', 'gnarl3', 'gnarl4'], dead: ['dead1', 'dead3', 'dead5'],
}
export const KIT_H = { pine1: 9.4, pine2: 9, pine3: 9.8, pine4: 12, pine5: 11, dead1: 8, dead3: 10, dead5: 11.5, gnarl1: 6.5, gnarl3: 6.5, gnarl4: 6.5, bare1: 7, bare3: 9, bare4: 9 }
// The height each of our own forms is drawn at: grown, and young.
export const FORM_H = { spruce: 28, fir: 24, douglas: 50, sequoia: 74, slimPine: 22, pine: 32, larch: 32, poplar: 26, birch: 17, maple: 26, gnarl: 9, juhyo: 7 }
export const YOUNG_H = 5, YOUNG = 6.5 // up to this tall a tree has boughs down to the ground
