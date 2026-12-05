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

// Swap the two head-skin primitives of a v9 clone for their block-face copies. Returns the meshes changed.
export function applyPlayerV9BlockHead(root) {
  const changed = []
  if (!root) return changed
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
