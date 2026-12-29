// The places marked on the map: ski resorts, and spots people hike, skin or fly to. Coordinates are approximate, which
// is enough: the ground comes from real elevation data. region drives the default snow character (see snow.js REGIONS).
// parks: the terrain parks to lay out there, as [name, size 1 small .. 4 huge, halfpipe]. Names are only given where
// the resort has a well known one; the exact line and features are the game's own (see park.js).
const P = (name, lat, lon, parks, kind = 'resort') => ({ name, lat, lon, kind, parks: parks && parks.map(([n, size, pipe]) => ({ name: n, size, pipe: !!pipe })) })
const R = (name, lat, lon, size = 2, pipe = 0) => P(name, lat, lon, [[name.split(',')[0] + ' park', size, pipe]])
const S = (name, lat, lon) => P(name, lat, lon, [['Backcountry booter session', 1]], 'spot') // hand built, small
const ALL = {
  Edmonton: ['rockies',
    P('Sunridge Ski Area, Edmonton', 53.5642, -113.3706, [['Big Park', 3], ['Yellowhead', 2], ['Porcupine', 1]]),
    P('Rabbit Hill, Edmonton', 53.38, -113.6711, [['Rabbit Hill large park', 3], ['Rabbit Hill medium park', 2], ['Grom Park', 1]]),
  ],
  'Western Canada': [
    'rockies',
    R('Cypress, Canada', 49.396, -123.204, 3), R('Big White, Canada', 49.725, -118.93, 3), R('Sun Peaks, Canada', 50.8863, -119.8977, 3),
    R('Revelstoke, Canada', 50.963, -118.122, 2), R('Banff Sunshine, Canada', 51.0787, -115.7666, 3), R('Lake Louise, Canada', 51.4521, -116.1339, 3),
    R('Kicking Horse, Canada', 51.287, -117.085, 1), R('Fernie, Canada', 49.46, -115.1, 2),
    S('Rogers Pass, Canada', 51.3, -117.52),
  ],
  'Western USA': [
    'rockies',
    P('Park City, USA', 40.635, -111.53, [['3 Kings', 4, 1], ["Pick 'N Shovel", 1]]), R('Brighton, USA', 40.59, -111.575, 3), R('Snowbird, USA', 40.565, -111.655, 2), R('Alta, USA', 40.5884, -111.6386, 1),
    P('Breckenridge, USA', 39.475, -106.09, [['Freeway', 4, 1], ['Park Lane', 3]]), P('Copper Mountain, USA', 39.482, -106.155, [['Woodward Copper', 4, 1], ['Copper small park', 1]]),
    P('Keystone, USA', 39.582, -105.945, [['Area 51', 4]]), R('Vail, USA', 39.61, -106.37, 3), R('Winter Park, USA', 39.865, -105.77, 3), R('Steamboat, USA', 40.455, -106.77, 3), R('Arapahoe Basin, USA', 39.63, -105.875, 2),
    P('Aspen Buttermilk, USA', 39.2, -106.865, [['Buttermilk park', 4, 1]]), R('Aspen Highlands, USA', 39.1822, -106.8556, 1), R('Telluride, USA', 37.92, -107.83, 3), R('Taos, USA', 36.58, -105.45, 2),
    R('Jackson Hole, USA', 43.5872, -110.8479, 2), R('Big Sky, USA', 45.28, -111.43, 3), R('Sun Valley, USA', 43.66, -114.41, 3, 1),
    S('Teton Pass, USA', 43.497, -110.96), S('Berthoud Pass, USA', 39.8, -105.777), S('Silverton, USA', 37.884, -107.666),
  ],
  'Pacific coast': [
    'coastal',
    P('Whistler Blackcomb, Canada', 50.0589, -122.9482, [['Blackcomb park', 4, 1], ['Whistler park', 2]]),
    R('Mount Baker, USA', 48.857, -121.6671, 2, 1), R('Stevens Pass, USA', 47.74, -121.09, 3), R('Crystal Mountain, USA', 46.928, -121.5, 2),
    P('Timberline, Mount Hood, USA', 45.342, -121.709, [['Timberline freestyle park', 4, 1]]), S('Mount Hood, USA', 45.3735, -121.6959), R('Mount Bachelor, USA', 43.989, -121.685, 3),
  ],
  California: [
    'southern',
    P('Mammoth, USA', 37.6308, -119.0326, [['Main Park', 4, 1], ['South Park', 3], ['Forest Trail', 2]]), R('Palisades Tahoe, USA', 39.19, -120.26, 3), R('Northstar, USA', 39.255, -120.125, 4, 1),
    R('Boreal, USA', 39.332, -120.35, 3), R('Heavenly, USA', 38.928, -119.905, 2), R('Bear Mountain, USA', 34.22, -116.86, 4, 1),
  ],
  'Eastern North America': [
    'alps',
    P('Killington, USA', 43.62, -72.8, [['The Stash', 2], ['Killington main park', 4, 1]]), P('Mount Snow, USA', 42.965, -72.915, [['Carinthia', 4, 1]]), R('Stratton, USA', 43.1043, -72.906, 3), R('Stowe, USA', 44.54, -72.79, 3),
    R('Jay Peak, USA', 44.925, -72.525, 2), R('Loon, USA', 44.04, -71.63, 4), R('Sunday River, USA', 44.47, -70.87, 3), R('Seven Springs, USA', 40.02, -79.3, 3), R('Mont Tremblant, Canada', 46.22, -74.56, 3),
    S('Tuckerman Ravine, USA', 44.262, -71.301),
  ],
  Japan: [
    'japan',
    R('Niseko Annupuri', 42.8528, 140.6417, 3), R('Rusutsu', 42.736, 140.912, 2), R('Kiroro', 43.0629, 141.0055, 2), R('Furano', 43.3333, 142.3427, 2), R('Tomamu', 43.0646, 142.617, 2),
    R('Hakuba Happo-one', 36.6986, 137.8286, 2), R('Hakuba 47', 36.662, 137.817, 3, 1), R('Myoko Kogen', 36.8943, 138.1752, 2), R('Nozawa Onsen', 36.923, 138.44, 2), R('Shiga Kogen', 36.777, 138.496, 2), R('Naeba', 36.7936, 138.78, 3),
    R('Zao (snow monsters)', 38.1432, 140.4433, 1), R('Appi Kogen', 39.9884, 140.972, 2),
    S('Mt Yotei', 42.8269, 140.8114), S('Asahidake', 43.664, 142.854), P('Mount Fuji', 35.3606, 138.7274, null, 'spot'),
  ],
  Alps: [
    'alps',
    P('Laax, Switzerland', 46.833, 9.214, [['Snowpark Laax', 4, 1], ['Laax beginner park', 1]]), R('Davos, Switzerland', 46.772, 9.849, 3, 1), R('Corvatsch, Switzerland', 46.418, 9.821, 4, 1), R('Saas-Fee, Switzerland', 46.085, 7.92, 3, 1),
    R('Verbier, Switzerland', 46.0961, 7.2288, 3), R('Crans-Montana, Switzerland', 46.33, 7.49, 3), R('Engelberg, Switzerland', 46.7934, 8.4199, 2), R('Andermatt, Switzerland', 46.656, 8.616, 2),
    R('Livigno, Italy', 46.544, 10.158, 4, 1), R('Cervinia, Italy', 45.935, 7.68, 3), R('Cortina, Italy', 46.537, 12.1357, 2), R('Courmayeur, Italy', 45.8, 6.94, 1),
    P('Mayrhofen, Austria', 47.165, 11.808, [['Penken Park', 4]]), P('Stubai Glacier, Austria', 46.988, 11.118, [['Stubai Zoo', 4]]), P('Flachauwinkl, Austria', 47.296, 13.384, [['Absolut Park', 4]]), R('Kitzsteinhorn, Austria', 47.198, 12.683, 3, 1),
    R('Innsbruck Nordkette, Austria', 47.312, 11.383, 2), R('St. Anton, Austria', 47.1293, 10.2686, 2), R('Ischgl, Austria', 46.985, 10.318, 3), R('Sölden, Austria', 46.94, 10.93, 3), R('Kitzbühel, Austria', 47.42, 12.37, 3),
    P('Avoriaz, France', 46.191, 6.77, [['Avoriaz main park', 3, 1], ['The Stash Avoriaz', 2]]), R("Val d'Isère, France", 45.435, 6.99, 3), R('Tignes, France', 45.45, 6.89, 3, 1), R('Les Arcs, France', 45.565, 6.83, 3), R('Les Deux Alpes, France', 45.01, 6.16, 4, 1),
    R('Val Thorens, France', 45.29, 6.58, 3), R('Courchevel, France', 45.39, 6.64, 2), R("Alpe d'Huez, France", 45.11, 6.1, 3), R('Chamonix Grands Montets, France', 45.96, 6.95, 2),
    S('La Grave, France', 45.015, 6.27), P('Matterhorn, Switzerland', 45.9763, 7.6586, null, 'spot'), P('Mont Blanc, France', 45.8326, 6.8652, null, 'spot'),
  ],
  'Rest of Europe': [
    'alps',
    R('Åre, Sweden', 63.427, 13.08, 3), R('Hemsedal, Norway', 60.848, 8.5, 3), R('Trysil, Norway', 61.3, 12.2, 3), R('Ruka, Finland', 66.165, 29.15, 3), R('Grandvalira, Andorra', 42.55, 1.67, 3), R('Baqueira, Spain', 42.7, 0.94, 2),
    R('Sierra Nevada, Spain', 37.07, -3.38, 3, 1), R('Jasná, Slovakia', 48.97, 19.59, 2), R('Bansko, Bulgaria', 41.79, 23.44, 2), R('Gudauri, Georgia', 42.49, 44.5, 2),
  ],
  'Southern hemisphere': [
    'southern',
    R('Cardrona, New Zealand', -44.872, 168.95, 4, 1), R('The Remarkables, New Zealand', -45.0494, 168.8187, 3), R('Coronet Peak, New Zealand', -44.92, 168.735, 2), R('Treble Cone, New Zealand', -44.63, 168.89, 1),
    R('Perisher, Australia', -36.405, 148.4, 4, 1), R('Thredbo, Australia', -36.505, 148.29, 3), R('Falls Creek, Australia', -36.87, 147.27, 3),
    R('Valle Nevado, Chile', -33.35, -70.25, 2), R('Portillo, Chile', -32.8359, -70.1292, 1), R('Cerro Catedral, Argentina', -41.17, -71.47, 2), R('Las Leñas, Argentina', -35.15, -70.1, 2),
  ],
  'Rest of Asia': ['japan', R('Yongpyong, South Korea', 37.645, 128.68, 3, 1), R('Chongli Secret Garden, China', 40.9538, 115.4017, 4, 1), R('Gulmarg, India', 34.0322, 74.3653, 1)],
  'Alaska and the giants': [
    'alaska',
    R('Alyeska, USA', 60.96, -149.07, 2), S('Thompson Pass (Valdez), USA', 61.1333, -145.7167), P('Denali, USA', 63.0692, -151.007, null, 'spot'), P('Mount Everest, Nepal', 27.9881, 86.925, null, 'spot'),
  ],
}
export const PRESETS = Object.entries(ALL).flatMap(([group, [region, ...list]]) => list.map((p) => ({ ...p, group, region })))
export const randomPreset = (rnd = Math.random) => PRESETS[Math.floor(rnd() * PRESETS.length)]

// A spot picked by hand belongs to the place it is next to, so that place's parks are there too.
export function placeNear(lat, lon, km = 4) {
  let best = null, d = km
  for (const p of PRESETS) {
    const e = Math.hypot((p.lat - lat) * 111.3, (((p.lon - lon + 540) % 360) - 180) * 111.3 * Math.cos((lat * Math.PI) / 180))
    if (e < d) { d = e; best = p }
  }
  return best
}

// The best known terrain parks, marked by name on the world map. By place, as its park is called there (see parkDefs).
export const FAMOUS = {
  'Sunridge Ski Area, Edmonton': ['Big Park'],
  'Park City, USA': ['3 Kings'], 'Breckenridge, USA': ['Freeway Terrain Park & Pipe', 'Park Lane'], 'Copper Mountain, USA': ['Woodward Copper'], 'Keystone, USA': ['Area 51'],
  'Aspen Buttermilk, USA': ['Buttermilk park'], 'Winter Park, USA': ['Railyard'], 'Whistler Blackcomb, Canada': ['Blackcomb park'], 'Mammoth, USA': ['Main Park', 'South Park'], 'Bear Mountain, USA': ['Bear Mountain park'],
  'Killington, USA': ['The Stash'], 'Mount Snow, USA': ['Carinthia'],
  'Laax, Switzerland': ['Snowpark Curnius', 'Superpipe'], 'Mayrhofen, Austria': ['Vans Penken Park'], 'Stubai Glacier, Austria': ['Stubai Zoo'], 'Flachauwinkl, Austria': ['Absolut Park'],
  'Avoriaz, France': ['The Stash'], 'Les Deux Alpes, France': ['Freestyle Land'], 'Livigno, Italy': ['Snowpark'], 'Grandvalira, Andorra': ['Snowpark El Tarter'], 'Hakuba 47': ['Hakuba 47 park'],
  'Cardrona, New Zealand': ['Cardrona park'], 'Perisher, Australia': ['Slopestyle Park'],
}

// The file name of a place's real runs, lifts and parks in public/resorts (see scripts/fetch-resorts.mjs).
export const slugOf = (p) => p.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
