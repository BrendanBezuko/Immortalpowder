// The rock photographs as shader uniforms (see rock.js): plain grey stone until they have loaded.
import * as THREE from 'three'
import { GNARL, GN } from './gnarl.js'

const flat = (...c) => { const t = new THREE.DataTexture(new Uint8Array([...c, 255]), 1, 1); t.needsUpdate = true; return t }
const skin = { uRockA: { value: flat(105, 147, 110) }, uRockB: { value: flat(128, 128, 118) }, uRockC: { value: flat(128, 128, 255) } }
if (typeof document !== 'undefined') for (const [key, file] of [['uRockA', 'rock_a.jpg'], ['uRockB', 'rock_b.jpg'], ['uRockC', 'rock_c.jpg']])
  new THREE.TextureLoader().load(import.meta.env.BASE_URL + 'textures/' + file, (t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; skin[key].value = t }, undefined, () => {})
// the shoreline map (gnarl.js), for the water shaders
const shore = new THREE.DataTexture(GNARL, GN, GN, THREE.RedFormat)
shore.wrapS = shore.wrapT = THREE.RepeatWrapping
shore.magFilter = shore.minFilter = THREE.LinearFilter
shore.needsUpdate = true
export const addShore = (sh) => (sh.uniforms.uGnarl = { value: shore })
export const addRock = (sh) => Object.assign(sh.uniforms, skin)
export const setRockAnisotropy = (value) => Object.values(skin).forEach((slot) => { slot.value.anisotropy = value })
