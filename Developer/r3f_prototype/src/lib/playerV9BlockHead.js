// Block-style face for the gameplay player (PLAYER_v9_final.glb), Terry 2026-12-04:
// "중간 모델처럼 블록형으로 좀 펴라 그게 더 귀엽다" — the v9 face panel curved back from z 0.44 at the
// centre to 0.19 at the cheeks and the chin tapered (half width 0.47 → 0.32), so from the front the
// toon ramp put shade bands down both sides and the face read as bending away. Like the title's block
// player, the face is now one flat front plane with a square jaw.
//
// How: a per-clone vertex remap of the two head-skin primitives of Head_skin_broad_short_chin, in its
// own space. Nothing else changes: same vertices, triangles, indices and UVs (so the painted face atlas
// maps exactly as it did seen from the front), same node tree (Studio part index paths do not move),
// hair untouched. Called by clonePlayerV9Scene before the outfit details and outlines are built, so the
// outline hull follows the new shape.
//   - face panel (Face_source_surface_uv): every vertex up to the fringe line pushed forward onto the
//     plane z = V9_BLOCK_FACE_FRONT_Z; above it (under the fringe) it blends back to the original curve
//     so nothing pokes through the fringe.
//   - head skin (Face_skin_plain): its front rim (the ring the face panel meets) follows the same plane,
//     so the face meets the side walls at a square corner.
//   - jaw: the chin rows are widened to the full face half width, so the bottom corners are square.
// The geometry copy is marked userData.ownedGeometry so disposePlayerV9Clone frees it.

import * as THREE from 'three'

export const V9_BLOCK_FACE_MATERIALS = Object.freeze(['Face_source_surface_uv', 'Face_skin_plain'])
export const V9_BLOCK_FACE_FRONT_Z = 0.44 // Head_skin local; grp_head z = local + 0.205
export const V9_BLOCK_FACE_HALF_WIDTH = 0.46
// The face panel is low-poly: one band of triangles spans local y −0.15..0.15 across the eyes, so its
// top row (0.15, under the fringe: fringe bottom is grp_head y 0.535 = local 0.06) is flattened too, or
// the band would lean back. Flat fully up to 0.16, back to the original curve by 0.25 (under the fringe).
const FLAT_FULL_Y = 0.16
const FLAT_NONE_Y = 0.25
// Original jaw outline (local y, half width) measured from the GLB face panel rim.
const JAW_PROFILE = [[-0.41, 0.32], [-0.39, 0.32], [-0.37, 0.39], [-0.33, 0.44], [-0.28, 0.47], [-0.22, 0.46]]
const FRONT_RIM_MIN_Z = 0.1

function jawWiden(y) {
  if (y >= JAW_PROFILE[JAW_PROFILE.length - 1][0]) return 1
  if (y <= JAW_PROFILE[0][0]) return V9_BLOCK_FACE_HALF_WIDTH / JAW_PROFILE[0][1]
  for (let i = 0; i < JAW_PROFILE.length - 1; i += 1) {
    const [y0, w0] = JAW_PROFILE[i]
    const [y1, w1] = JAW_PROFILE[i + 1]
    if (y >= y0 && y <= y1) {
      const half = w0 + ((y - y0) / (y1 - y0)) * (w1 - w0)
      return Math.max(1, V9_BLOCK_FACE_HALF_WIDTH / half)
    }
  }
  return 1
}

function flatWeight(y) {
  if (y <= FLAT_FULL_Y) return 1
  if (y >= FLAT_NONE_Y) return 0
  return (FLAT_NONE_Y - y) / (FLAT_NONE_Y - FLAT_FULL_Y)
}

// A remapped copy of one head-skin primitive geometry (the input is never modified).
export function blockifyPlayerV9HeadGeometry(geometry, materialName) {
  const out = geometry.clone()
  const position = out.attributes.position
  const isFace = materialName === 'Face_source_surface_uv'
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i)
    const y = position.getY(i)
    const z = position.getZ(i)
    let nextZ = z
    if (isFace || z > FRONT_RIM_MIN_Z) {
      const w = flatWeight(y)
      nextZ = z + (Math.max(z, V9_BLOCK_FACE_FRONT_Z) - z) * w
    }
    position.setXYZ(i, x * jawWiden(y), y, nextZ)
  }
  position.needsUpdate = true
  out.computeVertexNormals()
  out.computeBoundingBox()
  out.computeBoundingSphere()
  return out
}

// Swap the two head-skin primitives of a v9 clone for their block-face copies and every hair piece for
// its block (applyPlayerV9BlockHair below). Returns the meshes changed.
export function applyPlayerV9BlockHead(root) {
  const changed = []
  if (!root) return changed
  changed.push(...applyPlayerV9BlockHair(root))
  root.traverse((node) => {
    if (!node.isMesh || node.userData.studioRenderOutline || node.userData.v9BlockHead) return
    const name = Array.isArray(node.material) ? null : node.material?.name
    if (!V9_BLOCK_FACE_MATERIALS.includes(name)) return
    node.geometry = blockifyPlayerV9HeadGeometry(node.geometry, name)
    node.userData.ownedGeometry = true
    node.userData.v9BlockHead = true
    changed.push(node)
  })
  return changed
}

// ── Block hair (Terry 2026-12-04, second pass: "두번째 처럼 블록에 가깝게 좀 펴") ──────────────────
// The flat face alone still left a round head: the crown is an octagonal dome and the bob/fringe pieces
// curve. Like the title block player, every hair piece becomes one box (12 triangles, far under the
// original counts), same node, same pink material, so the head reads from the front as a box with
// vertical sides and square top corners: a flat-topped crown, straight side bobs that frame the face,
// a back panel and three square fringe blocks (staggered bottoms keep the fringe identity).
// Boxes are given in grp_head space [min, max] and built in each node's own space (the hair nodes are
// pure translations under grp_head). The face plane (z 0.645) sits between the side bobs (inner x 0.46)
// and under the fringe blocks (bottom y ≈0.54, front z 0.70).
export const V9_BLOCK_HAIR_TOP_Y = 1.2
export const V9_BLOCK_HAIR_HALF_WIDTH = 0.71
export const V9_BLOCK_HAIR_BACK_Z = -0.53
export const V9_BLOCK_HAIR_CROWN_FRONT_Z = 0.6
export const V9_BLOCK_FRINGE_FRONT_Z = 0.7
export const V9_BLOCK_FRINGE_TOP_Y = 1.18
export const V9_BLOCK_HAIR_BOXES = Object.freeze({
  Hair_crown_flat_round_skull: [[-0.71, 0.62, -0.53], [0.71, 1.2, 0.6]],
  Hair_bob_side_L: [[-0.71, -0.013, -0.49], [-0.46, 0.77, 0.6]],
  Hair_bob_side_R: [[0.46, -0.013, -0.49], [0.71, 0.77, 0.6]],
  Hair_bob_back: [[-0.47, -0.002, -0.53], [0.47, 0.77, -0.3]],
  Fringe_01: [[-0.46, 0.6, 0.42], [-0.155, 1.18, 0.7]],
  Fringe_02: [[-0.155, 0.535, 0.42], [0.155, 1.18, 0.72]],
  Fringe_03: [[0.155, 0.58, 0.42], [0.46, 1.18, 0.7]],
})
// Like the title block player's darker side hair (PlayerMesh hairSL/hairSR), the side and back bob
// blocks are one toon step darker than the crown and fringe, so the bob still reads as a bob framing
// the face instead of one flat pink square. Per-clone materials only (clonePlayerV9Scene clones them first).
export const V9_BLOCK_BOB_SHADE = 0.84
const BOB_NODES = new Set(['Hair_bob_side_L', 'Hair_bob_side_R', 'Hair_bob_back'])

export function buildPlayerV9BlockHairGeometry(nodeName, nodePosition) {
  const box = V9_BLOCK_HAIR_BOXES[nodeName]
  if (!box) return null
  const [min, max] = box
  const geometry = new THREE.BoxGeometry(max[0] - min[0], max[1] - min[1], max[2] - min[2])
  geometry.translate(
    (min[0] + max[0]) / 2 - nodePosition.x,
    (min[1] + max[1]) / 2 - nodePosition.y,
    (min[2] + max[2]) / 2 - nodePosition.z,
  )
  return geometry
}

// Swap each v9 hair mesh's geometry for its block. Returns the meshes changed.
export function applyPlayerV9BlockHair(root) {
  const changed = []
  if (!root) return changed
  root.traverse((node) => {
    if (!node.isMesh || node.userData.studioRenderOutline || node.userData.v9BlockHair) return
    const geometry = buildPlayerV9BlockHairGeometry(node.name, node.position)
    if (!geometry) return
    node.geometry = geometry
    if (BOB_NODES.has(node.name) && node.material?.color) node.material.color.multiplyScalar(V9_BLOCK_BOB_SHADE)
    node.userData.ownedGeometry = true
    node.userData.v9BlockHair = true
    changed.push(node)
  })
  return changed
}
