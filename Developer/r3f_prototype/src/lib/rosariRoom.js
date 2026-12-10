import { ROOM_RECORD_STAGE_IDS, getStageBossType } from './stageConfig.js'
import { isTitleSnowActive } from './seasonalSnow.js'
import { isSantaEventActive } from './santaEvent.js'

// Room shell (world units). Walls are 0.12 thick boxes; these are their inner faces.
// The floor slab runs past the side walls' front ends to a lip at frontZ so the follow camera has floor
// under its bottom edge when Rosari stands at the front.
export const ROSARI_ROOM_SHELL = Object.freeze({
  floorTop: 0.01,
  backZ: -2.99,
  sideX: 3.99,
  wallTop: 3.025,
  frontZ: 3.75,
})

// Rosari's drawn body, measured on the room GLB at its room scale (1.32 tall) over the whole walk cycle
// (2026-12-10): mittens reach 0.353 to her side and 0.383 from her centre at the worst yaw; shoes 0.33.
// ROSARI_RADIUS is her furniture footprint (side reach + outline): with 0.28 her hands sank 6-7 cm into
// the bed, wardrobe and shelf when she walked along them.
export const ROSARI_RADIUS = 0.37
// Walls: she can turn any way while pressed against one, so they keep her full reach plus the pixel
// outline and a little air. With the old ±3.6 / -2.8 limits her arm went into the side walls' wainscot
// and 17 cm into the back wall.
export const ROSARI_BODY_REACH = 0.39
export const ROSARI_WALL_GAP = 0.04
const WALL_CLEARANCE = ROSARI_BODY_REACH + ROSARI_WALL_GAP
export const ROSARI_ROOM_BOUNDS = Object.freeze({
  minX: -(ROSARI_ROOM_SHELL.sideX - WALL_CLEARANCE),
  maxX: ROSARI_ROOM_SHELL.sideX - WALL_CLEARANCE,
  minZ: ROSARI_ROOM_SHELL.backZ + WALL_CLEARANCE,
  // The front is open (camera side, no wall).
  maxZ: 2.8,
})

export const ROSARI_MAX_FRAME_DELTA = 1 / 30
export const ROSARI_MAX_MOVE_STEP = ROSARI_RADIUS * 0.5
export const WARDROBE_INTERACT_MARGIN = 0.5

// Furniture placement, shared by the meshes (RosariRoom.jsx / rosariBedroomMesh.js) and the colliders
// below so a collider can never drift away from what is drawn. Floor props stand on the floor; the
// wardrobe, bed and nightstand sit 1.5-3 cm off the back wall (no hide-behind strip, no z-fighting).
export const ROSARI_ROOM_FURNITURE = Object.freeze({
  wardrobe: Object.freeze({ x: -3.2, z: -2.62, width: 1.35, depth: 0.7 }),
  bed: Object.freeze({ x: 2.88, z: -1.94, width: 2.0, depth: 1.75, headboardWidth: 2.18, headboardDepth: 0.16 }),
  nightstand: Object.freeze({ x: 1.45, z: -2.75, width: 0.5, depth: 0.42, top: 0.52 }),
  vanity: Object.freeze({ x: -2.8, z: 1.45, width: 1.28, depth: 0.55 }),
  plush: Object.freeze({ x: 3.15, z: 2.3 }),
  pouf: Object.freeze({ x: -3.25, z: 2.45, radius: 0.36 }),
  rug: Object.freeze({ x: 0, z: 0.75 }),
  window: Object.freeze({ x: 2.88, y: 1.78 }),
  art: Object.freeze({ x: -0.75, y: 1.75 }),
  // Record shelf (기록 선반): a low bookcase under the picture, back 1.5 cm off the back wall.
  // Its top (1.18) stays under the picture's bottom edge (1.42) even with the trophies on it.
  // 2026-12-01: 1.3 -> 1.5 wide so the inside (1.4) holds seven 0.2 trophy slots (Stage 7 village).
  shelf: Object.freeze({ x: -0.75, z: -2.795, width: 1.5, depth: 0.36, top: 1.18 }),
})

const F = ROSARI_ROOM_FURNITURE
// Every collider is the visible floor footprint of its prop (+<=2 cm). Flat wall decor (window,
// curtains, picture) and the rug have no collider: nothing stands on the floor there.
export const ROSARI_ROOM_COLLIDERS = Object.freeze([
  // body + doors + knobs (the crown overhang is above her head)
  { id: 'wardrobe', x: F.wardrobe.x, z: F.wardrobe.z + 0.04, halfX: 0.69, halfZ: 0.4 },
  { id: 'bed', x: F.bed.x, z: F.bed.z, halfX: 1.05, halfZ: 0.885 },
  { id: 'bed-headboard', x: F.bed.x, z: F.bed.z - 0.955, halfX: 1.1, halfZ: 0.09 },
  // top slab + drawer knob; the radio sits inside the top
  { id: 'nightstand', x: F.nightstand.x, z: F.nightstand.z + 0.0225, halfX: 0.28, halfZ: 0.245 },
  // desk + drawer knobs
  { id: 'vanity', x: F.vanity.x, z: F.vanity.z + 0.0275, halfX: 0.66, halfZ: 0.305 },
  { id: 'plush', x: F.plush.x - 0.24, z: F.plush.z + 0.03, halfX: 0.48, halfZ: 0.22 },
  { id: 'pouf', x: F.pouf.x, z: F.pouf.z, halfX: F.pouf.radius + 0.01, halfZ: F.pouf.radius + 0.01 },
  // bookcase body + crown/plinth lip
  { id: 'shelf', x: F.shelf.x, z: F.shelf.z + 0.01, halfX: F.shelf.width / 2 + 0.04, halfZ: 0.2 },
].map((collider) => Object.freeze(collider)))

export function clampRosariRoomPosition(position) {
  return {
    x: Math.min(ROSARI_ROOM_BOUNDS.maxX, Math.max(ROSARI_ROOM_BOUNDS.minX, position.x)),
    z: Math.min(ROSARI_ROOM_BOUNDS.maxZ, Math.max(ROSARI_ROOM_BOUNDS.minZ, position.z)),
  }
}

export function isRosariRoomPositionBlocked(position) {
  return ROSARI_ROOM_COLLIDERS.some((collider) => (
    Math.abs(position.x - collider.x) < collider.halfX + ROSARI_RADIUS
    && Math.abs(position.z - collider.z) < collider.halfZ + ROSARI_RADIUS
  ))
}

export function moveRosariRoomPosition(position, delta) {
  const distance = Math.hypot(delta.x, delta.z)
  const steps = Math.max(1, Math.ceil(distance / ROSARI_MAX_MOVE_STEP))
  let current = position

  for (let index = 0; index < steps; index += 1) {
    const next = clampRosariRoomPosition({
      x: current.x + delta.x / steps,
      z: current.z + delta.z / steps,
    })
    if (isRosariRoomPositionBlocked(next)) return current
    current = next
  }

  return current
}

export function normalizeRosariMoveVector(keys) {
  const x = (keys.right ? 1 : 0) - (keys.left ? 1 : 0)
  const z = (keys.down ? 1 : 0) - (keys.up ? 1 : 0)
  const length = Math.hypot(x, z)
  if (length <= 0) return { x: 0, z: 0 }
  return { x: x / length, z: z / length }
}

export function capRosariFrameDelta(delta) {
  if (!Number.isFinite(delta) || delta <= 0) return 0
  return Math.min(delta, ROSARI_MAX_FRAME_DELTA)
}

export function getRosariWardrobeProximity(position) {
  const wardrobe = ROSARI_ROOM_COLLIDERS.find((candidate) => candidate.id === 'wardrobe')
  const dx = Math.max(Math.abs(position.x - wardrobe.x) - wardrobe.halfX, 0)
  const dz = Math.max(Math.abs(position.z - wardrobe.z) - wardrobe.halfZ, 0)
  return Math.hypot(dx, dz)
}

// The wardrobe opens only from its front side. It stands against the back wall (back face -2.97,
// front face -2.27), so nothing is behind it; standing beside its back half (z behind the box centre)
// is refused too, which keeps the +z view-mode camera from looking at it from the side.
export const WARDROBE_FRONT_FACE_Z = F.wardrobe.z + F.wardrobe.depth / 2
export const WARDROBE_OPEN_MIN_Z = WARDROBE_FRONT_FACE_Z - 0.35

export function isRosariNearWardrobe(position) {
  return position.z >= WARDROBE_OPEN_MIN_Z && getRosariWardrobeProximity(position) <= WARDROBE_INTERACT_MARGIN
}

// Retro radio on the nightstand (left of the bed). World position of the radio body's centre.
export const ROSARI_RADIO_POSITION = Object.freeze({ x: F.nightstand.x, y: F.nightstand.top + 0.1, z: F.nightstand.z - 0.02 })
export const RADIO_INTERACT_MARGIN = 0.5

// Distance from Rosari's centre to the nightstand footprint (0 when touching it).
export function getRosariRadioProximity(position) {
  const stand = ROSARI_ROOM_COLLIDERS.find((candidate) => candidate.id === 'nightstand')
  const dx = Math.max(Math.abs(position.x - stand.x) - stand.halfX, 0)
  const dz = Math.max(Math.abs(position.z - stand.z) - stand.halfZ, 0)
  return Math.hypot(dx, dz)
}

export function isNearRosariRadio(position) {
  return getRosariRadioProximity(position) <= RADIO_INTERACT_MARGIN
}

// Floating-joystick (analog, magnitude 0..1) wins over keys while a finger is down.
// Writes into `out` so the per-frame caller does not allocate.
export function resolveRosariMoveVector(keys, joystick, out = { x: 0, z: 0 }) {
  if (joystick?.active && (joystick.x !== 0 || joystick.z !== 0)) {
    const length = Math.hypot(joystick.x, joystick.z)
    const scale = length > 1 ? 1 / length : 1
    out.x = joystick.x * scale
    out.z = joystick.z * scale
    return out
  }
  const x = ((keys.right ? 1 : 0) - (keys.left ? 1 : 0))
  const z = ((keys.down ? 1 : 0) - (keys.up ? 1 : 0))
  const length = Math.hypot(x, z)
  out.x = length > 0 ? x / length : 0
  out.z = length > 0 ? z / length : 0
  return out
}

export function isRosariTextEntryTarget(target) {
  if (!target || typeof target !== 'object') return false
  if (target.isContentEditable) return true
  const tag = typeof target.tagName === 'string' ? target.tagName.toLowerCase() : ''
  return tag === 'input' || tag === 'textarea' || tag === 'select'
}

// ---- furniture reactions (record shelf, bed, dolls, vanity) --------------------------------------
function colliderDistance(id, position) {
  const c = ROSARI_ROOM_COLLIDERS.find((candidate) => candidate.id === id)
  const dx = Math.max(Math.abs(position.x - c.x) - c.halfX, 0)
  const dz = Math.max(Math.abs(position.z - c.z) - c.halfZ, 0)
  return Math.hypot(dx, dz)
}

export const ROOM_PROP_INTERACT_MARGIN = 0.6
// Props with a reaction; the nearest one wins. The wardrobe and the radio keep their own checks above.
export const ROSARI_REACTION_PROPS = Object.freeze(['shelf', 'bed', 'plush', 'vanity'])

export function getRosariNearbyProp(position) {
  let best = null
  let bestDistance = ROOM_PROP_INTERACT_MARGIN
  for (const id of ROSARI_REACTION_PROPS) {
    const distance = colliderDistance(id, position)
    if (distance <= bestDistance) {
      best = id
      bestDistance = distance
    }
  }
  return best
}

// Where Rosari sits on the bed: on the front edge of the quilt, facing the room. seatTop is the quilt's
// top surface; the room lowers her so her hips rest on it. Her standing spot is put back when she gets up.
export const ROSARI_BED_SEAT = Object.freeze({ x: F.bed.x - 0.3, z: F.bed.z + F.bed.depth / 2 - 0.22, seatTop: 0.72, yaw: 0 })

// ---- record shelf data (read only) ---------------------------------------------------------------
// The room only reads records the game already keeps (progress.records via playerRecords.load()) and
// the ranking's personal best. Nothing here is saved.
// stagesCleared: stage numbers with stageNClears > 0. bossesDefeated: boss ids of stages with
// stageNBossDefeats > 0 (S1-4 = B01-B04, S5 = B10, S6 = B05, S7 = B11). Released stages only.
export function selectRoomRecords({ records = {}, bestScore = 0, stageIds = ROOM_RECORD_STAGE_IDS, bossTypeOf = getStageBossType } = {}) {
  const stagesCleared = []
  const bossesDefeated = []
  for (const stageId of stageIds) {
    const number = Number(String(stageId).replace(/\D/g, ''))
    if (!Number.isInteger(number) || number <= 0) continue
    if (positiveCount(records?.[`stage${number}Clears`])) stagesCleared.push(number)
    if (positiveCount(records?.[`stage${number}BossDefeats`])) bossesDefeated.push(bossTypeOf(stageId))
  }
  const score = Number(bestScore)
  return { stagesCleared, bossesDefeated, bestScore: Number.isFinite(score) && score > 0 ? Math.floor(score) : 0 }
}

function positiveCount(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
}

export function roomRecordsKey(records) {
  return `${records.stagesCleared.join(',')}|${records.bossesDefeated.join(',')}|${records.bestScore}`
}

// ---- window view (real local time + seasonal events) ---------------------------------------------
// The device's local hour picks the sky. Snow uses the title snow window (until Feb 20), the Santa
// sleigh the Santa zombie event window (until Dec 25). `light` tints the window's light on the bed.
export const WINDOW_SKIES = Object.freeze({
  dawn: Object.freeze({ top: '#8ea4ec', bottom: '#ffc7b4', light: '#ffd7c0', lightOpacity: 0.2 }),
  day: Object.freeze({ top: '#7fcbff', bottom: '#d8f1ff', light: '#fff1b0', lightOpacity: 0.28 }),
  evening: Object.freeze({ top: '#6f63cc', bottom: '#ffa66c', light: '#ffad6e', lightOpacity: 0.28 }),
  night: Object.freeze({ top: '#131848', bottom: '#373b84', light: '#9db4ff', lightOpacity: 0.16 }),
})

export function windowPhaseForHour(hour) {
  if (hour >= 7 && hour < 17) return 'day'
  if (hour >= 17 && hour < 19) return 'evening'
  if (hour >= 5 && hour < 7) return 'dawn'
  return 'night'
}

export function windowSceneFor(date = new Date()) {
  const valid = date instanceof Date && Number.isFinite(date.getTime())
  const phase = valid ? windowPhaseForHour(date.getHours()) : 'day'
  return {
    phase,
    sky: WINDOW_SKIES[phase],
    sun: phase === 'day' || phase === 'evening',
    moon: phase === 'night' || phase === 'dawn',
    stars: phase === 'night',
    snow: valid && isTitleSnowActive(date),
    santa: valid && isSantaEventActive(date),
  }
}

export function windowSceneKey(scene) {
  return `${scene.phase}|${scene.snow ? 1 : 0}|${scene.santa ? 1 : 0}`
}
