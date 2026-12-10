import * as THREE from 'three'
import { createStallBuilder } from './bungeoppangStallModel.js'
import { toonMat } from '../../lib/toon.js'

// Stage 8 「새싹 상점가」 뻥튀기 기계 (H08 「뻥이요!」) — dedicated model (2026-12-06 threemini). Old hand-cranked street machine:
// black cast-iron drum lying on an A-frame stand over a burner, crank on the far end, pressure gauge on top, lid on the aisle
// end and a long wire-mesh catch cage with a cloth sack in front of the lid. Same recipe as the other board props (vertex-colour
// toon body + inverted-hull outline). Visual only: the collider is the stage data rectangle exp_s8_pop_machine (1.4 × 1.4 u);
// every piece stays inside it (MarketProps.test 7a).
//
// Two parts:
//   static (merged into the popMachine prop by marketProps.js) — stand, burner, catch cage + sack, grains in the cage
//   drum   (its own group, appended to the prop) — drum + lid + crank + gauge; the runtime (MarketPopCannonVisual) shakes it
//          and heats it red during the 1.5 s warning (poseMarketPopDrum). Own toon material (emissive = heat), 2 draw calls.
// The gauge needle and every effect are instances of the runtime's effect pools (marketPopCannonFx.js), not part of this model.
//
// Local frame: u = along the drum, towards the aisle (side = +1 when the machine stands west of the centre lane), so the
// lid and cage face the aisle and the crank the shop row. Units: u (1 block = 4 u).

export const POP_MACHINE_COLORS = Object.freeze({
  drum: '#2B2A30', hoop: '#4A4A52', lid: '#3A3A42', stand: '#6E747A', standDark: '#55595E', flame: '#FF8A3D', pan: '#5E6266',
  grip: '#8A4E2A', gaugeRim: '#8C9399', gaugeFace: '#FFF8E8', gaugeRed: '#E04B4B', cage: '#C9CDD1', sack: '#F4F1EA', grain: '#F2E2B0',
})
const C = POP_MACHINE_COLORS
// Drum: axis height, radius, body from u0 to u1 (local u), centre offset towards the camera (+z).
export const POP_DRUM = Object.freeze({ y: 0.74, r: 0.23, u0: -0.38, u1: 0.18, uc: -0.1, dz: 0.1 })
// Gauge (drum-local, drum centre = origin): dial centre and the face normal tilted 45° towards the camera.
const GAUGE_U = -0.16
const GAUGE_Y = POP_DRUM.r + 0.17
const S2 = Math.SQRT1_2

/** World anchors of the machine standing on the obstacle centre (x, z). Shared by the model and the runtime effects. */
export function getMarketPopMachineAnchors(x, z) {
  const side = x < 0 ? 1 : -1
  const sx = (u) => x + side * u
  const zc = z + POP_DRUM.dz
  return {
    side,
    drum: [sx(POP_DRUM.uc), POP_DRUM.y, zc],
    // lid mouth (where the bang and the steam come out) and the far end of the catch cage
    lid: [sx(0.27), POP_DRUM.y, zc],
    cageEnd: [sx(0.54), 0.61, zc],
    // gauge dial centre (world, at rest), face normal, and the face's own up / right (needle angle 0 = up, + = clockwise)
    gauge: { c: [sx(GAUGE_U), POP_DRUM.y + GAUGE_Y, zc + 0.02], n: [0, S2, S2], up: [0, S2, -S2], right: [1, 0, 0], faceR: 0.085 },
    // grandpa (merged vendor rig) faces the crank
    grandpa: { p: [x - side * 0.4, 0, z - 0.45], yaw: -side * 0.39 },
    // 「뻥이요~」 board hangs from an arm on the bulb-string post (marketProps addOverhead, post at (x, z − 0.6))
    sign: { arm: [[x, 1.62, z - 0.6], [sx(0.7), 1.62, z - 0.53]], board: [sx(0.38), 1.43, z - 0.53], width: 0.72 },
  }
}

// Torus hoop (wire ring) with its axis along x — the builder has no torus, so it goes in through b.geo().
const _m = new THREE.Matrix4(); const _q = new THREE.Quaternion(); const _p = new THREE.Vector3(); const _one = new THREE.Vector3(1, 1, 1)
const _xAxis = new THREE.Vector3(1, 0, 0); const _zAxis = new THREE.Vector3(0, 0, 1)
function hoop(b, center, radius, tube, color, t = 0.008) {
  _q.setFromUnitVectors(_zAxis, _xAxis)
  const M = _m.compose(_p.fromArray(center), _q, _one).clone()
  b.geo(new THREE.TorusGeometry(radius, tube, 3, 10), t > 0 ? new THREE.TorusGeometry(radius, tube + b.outlineWidth(t), 3, 10) : null, M, color)
}

/** Static part (stand, burner, cage, sack, grains) into an existing builder b (world coords). */
export function addPopMachineStatic(b, x, z) {
  const A = getMarketPopMachineAnchors(x, z)
  const { side } = A
  const sx = (u) => x + side * u
  const zc = A.drum[2]
  // A-frame stand: two splayed leg pairs + a saddle under the drum at each pair, one cross rail
  for (const u of [-0.3, 0.1]) {
    for (const s of [-1, 1]) b.bar([sx(u), 0.56, zc + s * 0.05], [sx(u), 0, zc + s * 0.27], 0.045, C.stand)
    b.box([0.07, 0.07, 0.22], [sx(u), 0.5, zc], C.standDark)
  }
  b.bar([sx(-0.3), 0.2, zc - 0.2], [sx(0.1), 0.2, zc - 0.2], 0.035, C.standDark, { t: 0.015 })
  // burner pan under the drum + flame (flame = effect colour, no outline)
  b.cyl(0.16, 0.19, 0.1, [sx(POP_DRUM.uc), 0.12, zc], C.pan, { seg: 10 })
  b.box([0.26, 0.04, 0.22], [sx(POP_DRUM.uc), 0.19, zc], C.flame, { outline: false })
  b.cyl(0.04, 0.08, 0.12, [sx(POP_DRUM.uc), 0.27, zc], '#FFC15A', { seg: 5, outline: false })
  // long wire-mesh catch cage in front of the lid: three hoops sloping down, six long wires, two little feet, cloth sack at the end
  const hoops = [[0.3, 0.72, 0.19], [0.43, 0.66, 0.18], [0.54, 0.61, 0.16]]
  for (const [u, y, r] of hoops) hoop(b, [sx(u), y, zc], r, 0.012, C.cage, 0) // thin wire: no hull (the long wires carry the outline)
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a)
    const [u0, y0, r0] = hoops[0], [u1, y1, r1] = hoops[2]
    b.bar([sx(u0), y0 + c * r0, zc + s * r0], [sx(u1), y1 + c * r1, zc + s * r1], 0.016, C.cage, { t: 0.008 })
  }
  for (const [u, y, r] of [hoops[1], hoops[2]]) for (const s of [-1, 1]) b.bar([sx(u), y - r * 0.9, zc + s * r * 0.4], [sx(u), 0, zc + s * 0.2], 0.03, C.stand, { t: 0.012 })
  b.ball(0.15, [sx(0.6), 0.5, zc], C.sack, { scale: [0.8, 1, 1.05], detail: 1 })
  b.cyl(0.05, 0.08, 0.06, [sx(0.55), 0.6, zc], C.sack, { axis: [side, 0, 0], seg: 8, t: 0.012 }) // the tied neck
  // puffed grains caught in the cage (no outline: effect-sized bits)
  for (let i = 0; i < 5; i++) b.ball(0.045, [sx(0.36 + (i % 3) * 0.07), 0.53 + (i % 2) * 0.03, zc + Math.sin(i * 1.7) * 0.09], C.grain, { outline: false })
  return A
}

/**
 * The moving drum (drum + end caps + hoops + lid + lever + crank + gauge housing) as its own group, positioned at the drum centre.
 * Own toon material (vertex colours, emissive = heat glow set by poseMarketPopDrum). userData: { basePosition, popDrumMaterial }.
 */
export function createPopMachineDrum(x, z) {
  const A = getMarketPopMachineAnchors(x, z)
  const s = A.side
  const b = createStallBuilder()
  const L = (u) => s * (u - POP_DRUM.uc) // drum-local x of machine coordinate u
  const ax = [s, 0, 0]
  const { r, u0, u1 } = POP_DRUM
  b.cyl(r, r, u1 - u0, [L((u0 + u1) / 2), 0, 0], C.drum, { axis: ax, seg: 12 })
  b.cyl(0.15, r, 0.08, [L(u0 - 0.04), 0, 0], C.drum, { axis: [-s, 0, 0], seg: 12 }) // crank-end cap (narrows away from the drum)
  b.cyl(0.18, r, 0.07, [L(u1 + 0.035), 0, 0], C.drum, { axis: ax, seg: 12 }) // lid-end shoulder (narrows to the lid)
  b.cyl(0.2, 0.2, 0.035, [L(0.255), 0, 0], C.lid, { axis: ax, seg: 12 }) // lid plate
  for (const u of [-0.27, 0.07]) b.cyl(r + 0.012, r + 0.012, 0.035, [L(u), 0, 0], C.hoop, { axis: ax, seg: 12, outline: false })
  b.bar([L(0.275), 0.1, 0], [L(0.33), 0.3, 0], 0.035, C.lid, { t: 0.015 }) // lid lever
  // crank: shaft out of the far end, arm towards the camera, wooden grip
  b.cyl(0.035, 0.035, 0.13, [L(u0 - 0.145), 0, 0], C.stand, { axis: ax, seg: 6, t: 0.015 })
  b.bar([L(-0.58), 0, 0], [L(-0.58), -0.06, 0.2], 0.04, C.stand, { t: 0.015 })
  b.cyl(0.03, 0.03, 0.1, [L(-0.62), -0.06, 0.2], C.grip, { axis: ax, seg: 6, t: 0.012 })
  // pressure gauge on a stem, dial tilted to the camera (the needle is a runtime instance)
  const gu = L(GAUGE_U)
  b.cyl(0.028, 0.028, 0.14, [gu, r + 0.06, 0], C.stand, { seg: 6, t: 0.012 })
  const gc = [gu, GAUGE_Y, 0.02], n = [0, S2, S2], up = [0, S2, -S2]
  b.cyl(0.1, 0.1, 0.035, gc, C.gaugeRim, { axis: n, seg: 12, t: 0.015 })
  b.cyl(0.085, 0.085, 0.01, [gc[0], gc[1] + n[1] * 0.018, gc[2] + n[2] * 0.018], C.gaugeFace, { axis: n, seg: 12, outline: false })
  // red zone on the dial's upper right (needle angle +0.6 … +1.1 rad)
  const a = 0.85
  b.box([0.045, 0.006, 0.022], [gc[0] + Math.sin(a) * 0.06, gc[1] + n[1] * 0.024 + up[1] * Math.cos(a) * 0.06, gc[2] + n[2] * 0.024 + up[2] * Math.cos(a) * 0.06], C.gaugeRed, { axis: n, outline: false })
  const group = b.build('market-popMachine-drum')
  const solid = group.userData.solidMesh
  const material = toonMat('#ffffff', 0)
  material.vertexColors = true
  material.emissive.set('#000000')
  material.emissiveIntensity = 1
  material.name = 'market-popMachine-drum-toon'
  solid.material = material
  solid.userData.studioNonTunable = true // the runtime owns its emissive (heat glow)
  for (const m of group.children) if (m.isMesh) m.userData.schoolyardOwnedGeometry = true
  group.position.fromArray(A.drum)
  group.userData.basePosition = group.position.clone()
  group.userData.popDrumMaterial = material
  return group
}

const HEAT_COLOR = new THREE.Color('#FF5A1F')
/** Pose the drum for one frame: shake offset (u) and heat 0…1 (red glow). No allocation. */
export function poseMarketPopDrum(drum, ox = 0, oy = 0, oz = 0, heat = 0) {
  if (!drum) return
  const base = drum.userData.basePosition
  drum.position.set(base.x + ox, base.y + oy, base.z + oz)
  const mat = drum.userData.popDrumMaterial
  if (mat) mat.emissive.copy(HEAT_COLOR).multiplyScalar(Math.max(0, Math.min(1, heat)) * 0.42) // dull red-hot iron, not a red-painted drum
}
