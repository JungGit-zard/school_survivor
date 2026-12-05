// Gentler face curve for the gameplay player (PLAYER_v9_final.glb), Terry 2026-12-05:
// "얼굴 안면을 정면으로 하고 각도를 위에서 아래로 내려다 보면 로자리의 얼굴이 급격하게 좌우로 휘어지는데 그 정도를
// 완만하게 하라". Seen from above, the v9 face shell's horizontal cross-section falls back from z 0.44 at the
// centre to z 0.19 at the cheeks (x ±0.46), i.e. it wraps back 0.25 within the last half-width — a sharp
// turn at both sides. This keeps the same shell and only softens that wrap.
//
// How: a per-clone vertex remap of Head_skin_broad_short_chin in its own space. For every vertex of the
// face panel (Face_source_surface_uv), and every vertex of the plain head skin on the panel's rim
// (Face_skin_plain with z > V9_FACE_RIM_MIN_Z, the seam ring shared with the panel), the depth behind its
// row's front is scaled by V9_FACE_CURVE:
//     z' = front(y) - (front(y) - z) * V9_FACE_CURVE
// front(y) = the face panel's own frontmost z at that height (interpolated between its vertex rows), so
// the centre line stays exactly where it is, x and y never move (the face keeps its width and height),
// UVs, vertex count and indices are untouched, and both sides of the seam move by the same rule. The
// hair, the head's back and every other node are untouched. Not flat, not blocky: still an arc, just a
// wider, softer one. The copy is marked userData.ownedGeometry so disposePlayerV9Clone frees it.

// Fraction of the original side wrap depth that is kept (1 = the shipped curve, 0 = flat).
// 0.5 = the cheeks turn back half as far (z 0.19 → 0.315 at x ±0.46).
export const V9_FACE_CURVE = 0.5
export const V9_FACE_PANEL_MATERIAL = 'Face_source_surface_uv'
export const V9_FACE_SKIN_MATERIAL = 'Face_skin_plain'
export const V9_FACE_RIM_MIN_Z = 0.1

// Frontmost z per vertex row of the face panel, sorted by y: [[y, frontZ], ...].
export function measureV9FaceFront(panelGeometry) {
  const position = panelGeometry.attributes.position
  const rows = new Map()
  for (let i = 0; i < position.count; i += 1) {
    const key = Math.round(position.getY(i) * 1000)
    rows.set(key, Math.max(rows.get(key) ?? -Infinity, position.getZ(i)))
  }
  return [...rows.entries()].sort((a, b) => a[0] - b[0]).map(([key, z]) => [key / 1000, z])
}

function frontAt(profile, y) {
  if (y <= profile[0][0]) return profile[0][1]
  if (y >= profile[profile.length - 1][0]) return profile[profile.length - 1][1]
  for (let i = 0; i < profile.length - 1; i += 1) {
    const [y0, z0] = profile[i]
    const [y1, z1] = profile[i + 1]
    if (y >= y0 && y <= y1) return z0 + ((y - y0) / (y1 - y0)) * (z1 - z0)
  }
  return profile[profile.length - 1][1]
}

// A softened copy of one head-skin primitive (the input is never modified). `profile` comes from the
// face panel (measureV9FaceFront) so the panel and the skin rim move by the same rule.
export function softenV9FaceGeometry(geometry, materialName, profile, curve = V9_FACE_CURVE) {
  const out = geometry.clone()
  const position = out.attributes.position
  const isPanel = materialName === V9_FACE_PANEL_MATERIAL
  for (let i = 0; i < position.count; i += 1) {
    const z = position.getZ(i)
    if (!isPanel && z <= V9_FACE_RIM_MIN_Z) continue
    const front = frontAt(profile, position.getY(i))
    if (z >= front) continue
    position.setZ(i, front - (front - z) * curve)
  }
  position.needsUpdate = true
  out.computeVertexNormals()
  out.computeBoundingBox()
  out.computeBoundingSphere()
  return out
}

// Soften the face of a v9 clone in place (geometry copies on the clone's own meshes). Returns the meshes changed.
export function applyPlayerV9FaceCurve(root, curve = V9_FACE_CURVE) {
  const changed = []
  if (!root) return changed
  const meshes = []
  root.traverse((node) => {
    if (!node.isMesh || node.userData.studioRenderOutline || node.userData.v9FaceCurve) return
    const name = Array.isArray(node.material) ? null : node.material?.name
    if (name === V9_FACE_PANEL_MATERIAL || name === V9_FACE_SKIN_MATERIAL) meshes.push([node, name])
  })
  const panel = meshes.find(([, name]) => name === V9_FACE_PANEL_MATERIAL)
  if (!panel) return changed
  const profile = measureV9FaceFront(panel[0].geometry)
  for (const [node, name] of meshes) {
    node.geometry = softenV9FaceGeometry(node.geometry, name, profile, curve)
    node.userData.ownedGeometry = true
    node.userData.v9FaceCurve = true
    changed.push(node)
  }
  return changed
}
