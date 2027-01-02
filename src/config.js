import { STATION_OPTIONS } from './music.js'
import { LOOK_OPTIONS } from './grade.js'
// All tweakable game settings live here. The settings panel (press O) is generated from SCHEMA.
export const DEFAULTS = {
  seed: 7,
  stretch: 0,
  slope: 1,
  bumpiness: 4,
  cliffs: 0.6,
  treeDensity: 0.3,
  snowColor: '#f4f8ff',
  boardColor: '#ff4d2e',
  boardShape: 'twin',
  boardAccent: '#ffffff',
  gravity: 18,
  grip: 3,
  turnRate: 1.9,
  balance: 0.5,
  assist: 1,
  crewCount: 3,
  crewColor: '#2ec4b6',
  crewChatter: 0.5,
  crewStyle: 'real',
  camera: 'turn',
  fov: 80,
  fovKick: 0.5,
  tracks: 1,
  conditions: 'auto',
  features: 0.8,
  pillows: 0.7,
  park: 1,
  weatherMode: 'dynamic',
  weatherPace: 1,
  timeOfDay: 10,
  dayLength: 120,
  headlamp: 0.6,
  rumble: 0.7,
  snowfall: 0.6,
  party: 1,
  volume: 0.5,
  stormVolume: 1,
  music: 'rock',
  musicVolume: 0.4,
  quality: 'high',
  smooth: 'auto',
  look: 'cinema',
  motionBlur: 0.5,
  clouds: 1,
  viewDist: 1,
  touch: 'auto',
  minimap: 1,
  showKeys: 1,
  showGrabs: 1,
  goals: 1,
  mapCache: 1,
  dev: 0,
}

// Phones and tablets: the main pointer is a finger.
export const isPhone = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
// Defaults for this device: phones start in the low-resolution mode.
export const deviceDefaults = (phone = isPhone()) => (phone ? { ...DEFAULTS, quality: 'mobile' } : { ...DEFAULTS })

// restart:true => needs the mountain regenerated.
export const SCHEMA = [
  { group: 'Terrain & trees' },
  { key: 'seed', label: 'Mountain seed', type: 'range', min: 1, max: 999, step: 1, restart: true },
  { key: 'slope', label: 'Steepness (0.58 = 30°, 1 = 45°, 1.6 = 58°)', type: 'range', min: 0.2, max: 1.6, step: 0.01, restart: true },
  { key: 'bumpiness', label: 'Bumpiness', type: 'range', min: 0, max: 10, step: 0.5, restart: true },
  { key: 'cliffs', label: 'Cliff drop height', type: 'range', min: 0, max: 1, step: 0.05, restart: true },
  { key: 'treeDensity', label: 'Tree density', type: 'range', min: 0, max: 0.8, step: 0.02, restart: true },
  { key: 'stretch', label: 'Real mountain height x (0 = fit its blue runs)', type: 'range', min: 0, max: 3, step: 0.05, restart: true },
  { key: 'snowColor', label: 'Snow tint', type: 'color', restart: true },
  { key: 'conditions', label: 'Snow conditions', type: 'select', options: [['auto', 'Auto (by region)'], ['powder', 'Perfect powder'], ['packed', 'Groomed / packed'], ['icy', 'Icy / blue ice'], ['crust', 'Wind crust'], ['thin', 'Low snow cover'], ['spring', 'Spring slush'], ['mixed', 'Mixed bag']], restart: true },
  { key: 'features', label: 'Natural features', type: 'range', min: 0, max: 1, step: 0.05, restart: true },
  { key: 'pillows', label: 'Powder pillows & mounds', type: 'range', min: 0, max: 1, step: 0.05, restart: true },
  { key: 'park', label: 'Terrain parks (0 off, 1 on)', type: 'range', min: 0, max: 1, step: 1, restart: true },
  { group: 'Board & rider' },
  { key: 'boardShape', label: 'Board shape', type: 'select', options: [['twin', 'Twin (normal)'], ['directional', 'Directional'], ['wide', 'Wide'], ['race', 'Race (alpine)']] },
  { key: 'boardColor', label: 'Board color', type: 'color' },
  { key: 'boardAccent', label: 'Board accent', type: 'color' },
  { key: 'gravity', label: 'Gravity', type: 'range', min: 10, max: 30, step: 1 },
  { key: 'grip', label: 'Edge grip', type: 'range', min: 0.5, max: 8, step: 0.1 },
  { key: 'turnRate', label: 'Turn rate', type: 'range', min: 0.8, max: 3, step: 0.05 },
  { key: 'balance', label: 'Balance difficulty (0 off)', type: 'range', min: 0, max: 1, step: 0.05 },
  { key: 'assist', label: 'Drawn on to rails and landings (0 off)', type: 'range', min: 0, max: 1, step: 0.1 },
  { group: 'Crew' },
  { key: 'crewCount', label: 'Crew size', type: 'range', min: 0, max: 6, step: 1, restart: true },
  { key: 'crewStyle', label: 'Crew look', type: 'select', options: [['real', 'Real riders'], ['retro', 'Retro 90s low-poly']], restart: true },
  { key: 'crewColor', label: 'Crew jackets', type: 'color' },
  { key: 'crewChatter', label: 'Crew chatter', type: 'range', min: 0, max: 1, step: 0.05 },
  { group: 'Time of day' },
  { key: 'timeOfDay', label: 'Start hour', type: 'range', min: 0, max: 24, step: 0.25 },
  { key: 'dayLength', label: 'Day length (min, 0 = frozen)', type: 'range', min: 0, max: 240, step: 10 },
  { key: 'headlamp', label: 'Night headlamp', type: 'range', min: 0, max: 1, step: 0.05 },
  { group: 'Weather' },
  { key: 'weatherMode', label: 'Weather', type: 'select', options: [['dynamic', 'Dynamic (changes over time)'], ['clear', 'Clear'], ['partly', 'Partly cloudy'], ['cloudSea', 'Above the clouds'], ['diamond', 'Diamond dust (glittering cold)'], ['overcast', 'Overcast'], ['fog', 'Fog'], ['lightSnow', 'Light snow'], ['snowfall', 'Snowfall'], ['bigFlakes', 'Huge soft flakes'], ['heavySnow', 'Heavy snow'], ['squall', 'Snow squall'], ['blizzard', 'Blizzard'], ['whiteout', 'Whiteout'], ['graupel', 'Graupel (hard pellets)'], ['spindrift', 'Ground blizzard']] },
  { key: 'weatherPace', label: 'Weather change speed', type: 'range', min: 0.25, max: 4, step: 0.25 },
  { group: 'View & sound' },
  { key: 'camera', label: 'Camera on flips and spins (V)', type: 'select', options: [['turn', 'Turns with you'], ['still', 'Stays still, only the board turns']] },
  { key: 'quality', label: 'Graphics', type: 'select', options: [['high', 'High (long view, glare)'], ['ultra', 'Ultra (strong graphics card)'], ['extreme', 'Extreme (top graphics cards, huge forests)'], ['low', 'Low (faster)'], ['mobile', 'Phone (low resolution)']], restart: true },
  { key: 'smooth', label: 'When High runs slow', type: 'select', options: [['auto', 'Lower the resolution to stay smooth'], ['off', 'Always full sharpness']] },
  { key: 'look', label: 'Colour look (high graphics)', type: 'select', options: LOOK_OPTIONS },
  { key: 'motionBlur', label: 'Motion blur (0 off, high graphics)', type: 'range', min: 0, max: 1, step: 0.05 },
  { key: 'clouds', label: 'Deep clouds (0 = flat, high graphics)', type: 'range', min: 0, max: 1, step: 1 },
  { key: 'viewDist', label: 'View distance x (0 = short, not on phones)', type: 'range', min: 0, max: 1.5, step: 0.25, restart: true },
  { key: 'touch', label: 'Touch controls', type: 'select', options: [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']] },
  { key: 'showKeys', label: 'Show controls on screen (H)', type: 'range', min: 0, max: 1, step: 1 },
  { key: 'showGrabs', label: 'Show the grabs list on screen (B)', type: 'range', min: 0, max: 1, step: 1 },
  { key: 'goals', label: 'Goals and ranks (0 off, 1 on)', type: 'range', min: 0, max: 1, step: 1 },
  { key: 'minimap', label: 'Mini map (0 off, 1 on)', type: 'range', min: 0, max: 1, step: 1 },
  { key: 'mapCache', label: 'Save maps on this device (0 off)', type: 'range', min: 0, max: 1, step: 1 },
  { key: 'fov', label: 'Field of view', type: 'range', min: 60, max: 110, step: 1 },
  { key: 'fovKick', label: 'Speed FOV kick', type: 'range', min: 0, max: 1, step: 0.05 },
  { key: 'tracks', label: 'Snow tracks (0 off, 1 on)', type: 'range', min: 0, max: 1, step: 1 },
  { key: 'snowfall', label: 'Snowfall', type: 'range', min: 0, max: 1, step: 0.05 },
  { key: 'party', label: 'Parties outside the lodges (0 off)', type: 'range', min: 0, max: 1, step: 1, restart: true },
  { key: 'volume', label: 'Volume', type: 'range', min: 0, max: 1, step: 0.05 },
  { key: 'music', label: 'Music', type: 'select', options: STATION_OPTIONS },
  { key: 'musicVolume', label: 'Music loudness', type: 'range', min: 0, max: 1, step: 0.05 },
  { key: 'stormVolume', label: 'Storm loudness', type: 'range', min: 0, max: 1.5, step: 0.05 },
  { key: 'rumble', label: 'Gamepad rumble', type: 'range', min: 0, max: 1, step: 0.05 },
  { group: 'Developer' },
  { key: 'dev', label: 'Developer mode: records your ride to find bugs, in this tab only (0 off)', type: 'range', min: 0, max: 1, step: 1 },
]

const KEY = 'powder.settings.v1'

export function loadConfig() {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}')
    if (isPhone() && !('touch' in raw)) delete raw.quality // saved before the phone mode existed
    if (!('pillows' in raw)) for (const k of ['slope', 'features']) delete raw[k] // saved before the mountains got steeper
    if (raw.showKeys === 0 && !('showGrabs' in raw)) raw.showGrabs = 0 // had turned the help off before the grabs list existed
    if (raw.dayLength > 0 && raw.dayLength < 10) delete raw.dayLength // saved when a whole day went by in 6 minutes
    if (raw.weatherMode === 'thunder') raw.weatherMode = 'heavySnow' // there is no thunder any more
    delete raw.relief // worked out from the run length now
    return { ...deviceDefaults(), ...raw }
  } catch {
    return deviceDefaults()
  }
}

export function saveConfig(cfg) {
  try {
    const { dem, place, resort, relief, runLength, school, own, ...rest } = cfg // never persist the big elevation grid
    const plain = { ...rest, ...own } // in the tutorial, own is what the player had set
    localStorage.setItem(KEY, JSON.stringify(plain))
  } catch {
    /* storage unavailable: settings just won't persist */
  }
}
