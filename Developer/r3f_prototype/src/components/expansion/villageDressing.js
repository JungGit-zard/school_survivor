import { SCHOOLYARD_DRESSING_NODES, schoolyardDressingFootprint, buildDressingChunks, cullDressingSlot, disposeSchoolyardDressing } from './schoolyardDressing.js'

// Stage 7 「학교 앞 마을」 free-pack dressing (2026-11-29, phase A): the SAME CC0 GLB as Stage 6
// (src/assets/models/schoolyard/schoolyard_dressing.glb — Kenney Modular Buildings / Racing / Fantasy Town,
// KayKit, Tiny Treats Fun Playground; provenance in src/assets/models/schoolyard/PROVENANCE.json), so no
// extra bytes: the school block and its yard trees behind the wall, street lamps, bins, hydrants and benches on
// the side pavements, a little park (swing, seesaw, merry-go-round, sandbox) left of the playground, hedges,
// flowers and trees past the bottom edge. Every piece stands beyond the arena (|x| > halfX or |z| > halfZ).
// Low pieces only right past the bottom edge (the camera looks down at 45°: a thing h tall at distance d past
// the edge covers the arena only if h > d).
export const VILLAGE_DRESSING_CHUNKS = Object.freeze(['school', 'schoolTrees', 'westStreet', 'eastStreet', 'park', 'bottom'])
const JOINT = new Set(['school'])
const HALF_PI = Math.PI / 2

export function getVillageDressingLayout({ halfX, halfZ }) {
  const X = halfX, Z = halfZ, items = []
  const put = (chunk, node, x, z, { s = 1, r = 0, y = 0 } = {}) => items.push({ chunk, node, p: [x, y, z], s: Array.isArray(s) ? s : [s, s, s], r })

  // ── Behind the school wall: 3-storey school block (Kenney tiles) + yard trees ──
  const tile = 2.6, floorH = SCHOOLYARD_DRESSING_NODES.school_wall_windows[1] * tile, schoolZ = -Z - 5.2
  for (let floor = 0; floor < 3; floor++) for (let i = 0; i < 10; i++) {
    const door = floor === 0 && (i === 4 || i === 5)
    put('school', door ? 'school_wall_door' : 'school_wall_windows', -11.7 + i * tile, schoolZ, { s: tile, y: floor * floorH })
  }
  for (let i = 0; i < 10; i++) put('school', 'school_roof', -11.7 + i * tile, schoolZ, { s: [tile / 1.1, tile, tile / 1.1], y: 3 * floorH })
  put('schoolTrees', 'tree_round', -7.2, -Z - 2.3, { s: 0.75 })
  put('schoolTrees', 'tree_round', 8.6, -Z - 2.4, { s: 0.7, r: 1.1 })
  put('schoolTrees', 'tree_tall', -12.4, -Z - 2.4, { s: 0.85, r: HALF_PI })
  put('schoolTrees', 'tree_tall', 13.0, -Z - 2.2, { s: 0.85 })
  for (const x of [-4.2, 3.6]) put('schoolTrees', 'bush_round', x, -Z - 1.5, { s: 0.8 })

  // ── Side pavements beyond the arena: lamps at the road corners, bins, hydrants, a bench, cones ──
  for (const [side, chunk] of [[-1, 'westStreet'], [1, 'eastStreet']]) {
    put(chunk, 'street_lantern', side * (X + 0.75), -8.95, { s: 0.62 })
    put(chunk, 'street_lantern', side * (X + 0.75), 2.6, { s: 0.62 })
    put(chunk, 'street_lantern', side * (X + 0.75), -13.6, { s: 0.62 })
    put(chunk, 'bin', side * (X + 0.7), -1.25, { s: 0.45 })
    put(chunk, 'hydrant', side * (X + 0.5), 7.6, { s: 2.6 })
  }
  put('westStreet', 'cone_blue', -(X + 0.45), -9.4, { s: 0.6 })
  put('eastStreet', 'park_bench', X + 0.8, -14.7, { s: 0.5, r: -HALF_PI })
  put('eastStreet', 'cone_green', X + 0.45, 2.7, { s: 0.6 })

  // ── Little park left of the playground (beyond the west edge) ──
  put('park', 'swing', -(X + 1.6), 10.6, { s: 0.5, r: HALF_PI })
  put('park', 'seesaw', -(X + 1.2), 14.2, { s: 0.5 })
  put('park', 'merry_go_round', -(X + 4.6), 12.4, { s: 0.45 })
  put('park', 'sandbox', -(X + 4.4), 9.2, { s: 0.45 })
  put('park', 'tree_round', -(X + 5.6), 15.4, { s: 0.8, r: 0.4 })
  put('park', 'flower_pink', -(X + 0.6), 8.6, { s: 2.2 })
  put('park', 'flower_white', -(X + 0.6), 12.6, { s: 1.6 })

  // ── Past the bottom edge: low hedges with a gap at the exit, flowers, then trees further out ──
  for (const x of [-6.8, -3.2, 3.2, 6.8]) put('bottom', 'hedge_long', x, Z + 1.0, { s: [0.75, 0.4, 0.45] })
  ;[-8.6, -1.6, 1.6, 8.6].forEach((x, i) => put('bottom', i % 2 ? 'flower_pink' : 'flower_white', x, Z + 1.05, { s: i % 2 ? 2.2 : 1.6, r: x }))
  for (const [x, z, node, s] of [[-7, Z + 4.8, 'tree_round', 0.8], [0.8, Z + 5.4, 'tree_tall', 0.8], [7.4, Z + 4.6, 'tree_round', 0.75], [-13, Z + 3.2, 'tree_tall', 0.8], [13.2, Z + 3.4, 'tree_round', 0.8]]) put('bottom', node, x, z, { s, r: x })
  put('bottom', 'street_lantern', -X + 1.0, Z + 1.0, { s: 0.45 })
  put('bottom', 'street_lantern', X - 1.0, Z + 1.0, { s: 0.45 })
  return items
}

export function villageDressingFootprints(bounds) {
  return getVillageDressingLayout(bounds).map((item) => schoolyardDressingFootprint(item))
}

export function attachVillageDressing(slot, scene) {
  if (!slot || !scene) return null
  return buildDressingChunks(slot, scene, getVillageDressingLayout(slot.userData.bounds), VILLAGE_DRESSING_CHUNKS, { jointHullChunks: JOINT, namePrefix: 'village-dressing' })
}
export const cullVillageDressing = cullDressingSlot
export const disposeVillageDressing = disposeSchoolyardDressing
