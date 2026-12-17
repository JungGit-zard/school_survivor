// Toon ramp for the zombie crowd (2026-12-18). Same five hard steps as lib/toon.js, but the two shadow steps are lifted:
// the shared ramp drops to almost black on every side facing away from the light, which turned a crowd into one dark
// lump. Rosari, bosses and props keep the shared ramp. A DataTexture (no canvas), made once for the whole game.
import * as THREE from 'three'

export const CROWD_TOON_STEPS = Object.freeze([0.2, 0.27, 0.42, 0.76, 1]) // linear light per step, dark → lit

let _ramp = null
export function getCrowdToonGradient() {
  if (_ramp) return _ramp
  const data = new Uint8Array(CROWD_TOON_STEPS.length * 4)
  CROWD_TOON_STEPS.forEach((v, i) => { data.fill(Math.round(v * 255), i * 4, i * 4 + 3); data[i * 4 + 3] = 255 })
  _ramp = new THREE.DataTexture(data, CROWD_TOON_STEPS.length, 1)
  _ramp.minFilter = _ramp.magFilter = THREE.NearestFilter
  _ramp.generateMipmaps = false
  _ramp.needsUpdate = true
  return _ramp
}
