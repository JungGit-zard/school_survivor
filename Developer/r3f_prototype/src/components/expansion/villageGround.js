import * as THREE from 'three'
import { flatGeometry, rect, getSchoolyardGroundMaterial } from './schoolyardGround.js'
import { createSignQuadBuilder } from './villageSigns.js'

// Stage 7 「학교 앞 마을」 textured ground (2026-11-29, phase A). Every surface is a flat mesh with a real CC0
// detail map from src/assets/textures/schoolyard/ (ambientCG, PROVENANCE.json there) tinted per surface — no
// flat single-colour floor anywhere. Since 2026-12-05 the maps are painted (blurred, posterised, low contrast —
// scripts/build_schoolyard_ground_textures.mjs) so the village floor matches the painted Stage 1-5 floors:
//   paving.webp(PavingStones128) → interlocking pavers: alley, school-wall sidewalk, village, per-shop colour patches
//   track.webp (Rubber003)       → granular surfaces: red anti-slip school-zone road A, grey asphalt road B,
//                                   asphalt repair patches, light-green playground urethane
//   kerb.webp  (Concrete034)     → kerbs, road paint (white/yellow lines, crosswalks, zigzags)
//   sand.webp  (Ground054)       → playground sand patch
//   grass.webp (Grass004, colour)→ school field behind the wall, verge below the village
// Zones come from the stage data (EXPANSION_STAGES.stage7.layout.zonesUnits); the ground runs far past the arena
// edges so no void ever shows. Everything is below the telegraph decals (y 0.035+) and the bus warning (y 0.03).
//
// One mesh per surface (≈ 17 draw calls), each piece a named child so a later polish can swap one surface.
export const VILLAGE_GROUND_COLORS = Object.freeze({
  // Averages on screen (detail maps are multipliers with mean 0.8; the material colour is the average tone).
  // Mid-tone (Lab L ≈ 53–59) so both the yellow caution (#d9b861) and the red danger (#c74249) telegraphs change
  // each surface by ΔE76 ≥ 19 at 0.45 opacity (VillageGround.test.js); light pavers gave yellow only 13–19.
  paver: '#948A80', paverWall: '#8B837A', paverPink: '#A08884', paverWarm: '#93796A', paverCool: '#7F8C94',
  // Road A: muted dark brick red (Korean school-zone anti-slip paving, L ≈ 32), deliberately dark/desaturated so
  // red telegraphs (ΔE ≈ 22) and above all a WHITE or bright-red (≥ #FF2A2A) bus warning hatch (ΔE ≈ 43–48) read on it.
  roadA: '#6E3D39', roadB: '#5D6064', roadBPatch: '#4B4E52', crack: '#303236',
  kerb: '#B9B5AC', urethane: '#6FA86E', sand: '#86745A', grass: '#A9BFA0',
  line: '#F4F2EA', yellow: '#E2B23A',
})
const MAP = Object.freeze({ paver: 'paving', road: 'track', kerb: 'kerb', sand: 'sand', grass: 'grass' })
const TILE = Object.freeze({ paver: 2.2, road: 1.6, kerb: 1.6, sand: 2.4, grass: 6, urethane: 2.2 })
// Top faces (all below the telegraphs and the bus warning).
// Overlapping layers keep ≥ 0.003 apart (2026-12-11 깜빡임): white stop lines cross the yellow centre lines and the
// 「어린이 보호구역」 letters cross the white zigzags, so white / yellow / letters each get their own height
// (they used to share 0.0015 / sit 0.0005 apart and flickered).
// Every surface a prop stands on sits ≥ 0.003 below −0.006: background outline hulls reach ≈0.0061 under the floor line
// (backgroundOutline cap = Rosari's line), and kerbs / sand / cracks at −0.005…−0.006 tied with those hull bottoms.
const Y = Object.freeze({ outer: -0.036, grass: -0.032, paver: -0.029, patch: -0.026, road: -0.022, roadPatch: -0.019, kerb: -0.016, urethane: -0.022, sand: -0.016, crack: -0.0155, paint: 0.0015, paintYellow: 0.005, letters: 0.009 })
// 2026-12-18: the whole stack sits 6 mm lower to make room for the plaza inlay (−0.0225) and the decals (−0.0105) of
// villageGroundDetail.js with the same gaps.
// Opaque draw order (2026-12-18 Stage 7 phone fill fix, same idea as SCHOOLYARD_GROUND_RENDER_ORDER): the highest surface
// draws first and the full-screen outer pavers last, so the depth test throws away every paver / front / road pixel that
// a surface above already covers before it is shaded. The picture is the same (each surface keeps its own height, and
// overlapping ones are ≥ 0.0005 apart, far above the depth precision). Before, all 17 were order 0 and drew by material
// id, so the outer pavers were shaded under the whole of both roads. The road lettering (alpha-tested) stays last (2).
// All stay below the plaza inlay (0.4), which never writes depth and must draw over the pavers and fronts.
export const VILLAGE_GROUND_RENDER_ORDER = Object.freeze({
  'paint-yellow': -10, 'paint-white': -9.5, 'road-b-cracks': -9, kerbs: -8.5, 'playground-sand': -8.5, 'road-b-patches': -8,
  'road-a': -7, 'road-b': -7, 'playground-urethane': -7, 'stationery-front': -6, 'snack-front': -6, 'store-front': -6,
  'wall-sidewalk': -5, 'school-field': -4, 'village-verge': -4, 'outer-pavers': -3,
})
const FAR = 48 // ground half-extent past the arena (the camera never frames past ±15 x / ±22 z)

// Ground surfaces in build order (child order = Studio part order; append only).
export const VILLAGE_GROUND_PIECES = Object.freeze([
  'outer-pavers', 'school-field', 'wall-sidewalk', 'stationery-front', 'snack-front', 'store-front', 'village-verge',
  'road-a', 'road-b', 'road-b-patches', 'road-b-cracks', 'kerbs', 'playground-urethane', 'playground-sand',
  'paint-white', 'paint-yellow', 'road-lettering',
])

// Shared layout (props, tests and the bus use the same numbers as the data).
export function getVillageGroundLayout({ halfX, halfZ, zones }) {
  const z = zones ?? { schoolWall: [-16, -13], roadA: [-13, -9], alley: [-9, 3], roadB: [3, 7], village: [7, 16] }
  return {
    halfX, halfZ, zones: z,
    wallZ: -halfZ - 0.6, // school wall line (beyond the arena)
    crosswalkA: { x: 0, half: 1.5 }, crosswalkB: { x: -3, half: 1.5 },
    shopFronts: {
      stationery: { x0: -FAR, x1: -5.2, z0: -8.6, z1: -1.4 },
      snack: { x0: 5.2, x1: FAR, z0: -8.6, z1: -1.4 },
      store: { x0: 4.8, x1: FAR, z0: 8.4, z1: 15.6 },
    },
    playground: { x0: -13, x1: -3, z0: 8, z1: halfZ + 0.6 },
    sand: { x0: -8.9, x1: -6.3, z0: 13.2, z1: 15.5 },
    kerbW: 0.22,
  }
}

export function createVillageGround({ halfX, halfZ, zones }) {
  const L = getVillageGroundLayout({ halfX, halfZ, zones })
  const C = VILLAGE_GROUND_COLORS, Z = L.zones
  const group = new THREE.Group(); group.name = 'village-textured-ground'
  let pieces = 0
  const mat = (surface, map, color) => getSchoolyardGroundMaterial(`village-${surface}`, { map, color })
  const add = (name, P, I, { y, tile, material }) => {
    const mesh = new THREE.Mesh(flatGeometry(P, I, { y, tile }), material)
    mesh.name = `village-ground-${name}`; mesh.userData.schoolyardOwnedGeometry = true; mesh.matrixAutoUpdate = false
    mesh.renderOrder = VILLAGE_GROUND_RENDER_ORDER[name] ?? 0
    group.add(mesh); pieces += I.length / 6
    return mesh
  }
  const box = (x0, x1, z0, z1) => [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0]
  const fill = (name, rects, opts) => { const P = [], I = []; for (const r of rects) rect(P, I, ...r); return add(name, P, I, opts) }
  // A line along x from x0 to x1 at z, skipping [gapX0, gapX1] (crosswalk).
  const lineX = (out, x0, x1, z, w, gap = null) => {
    if (gap && gap[0] < x1 && gap[1] > x0) { if (gap[0] > x0) out.push(box(x0, gap[0], z - w / 2, z + w / 2)); if (gap[1] < x1) out.push(box(gap[1], x1, z - w / 2, z + w / 2)) }
    else out.push(box(x0, x1, z - w / 2, z + w / 2))
  }
  const seg = (out, ax, az, bx, bz, w) => { const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz); out.push([(ax + bx) / 2, (az + bz) / 2, len, w, Math.atan2(-dz, dx)]) }

  // ── Pavers: the whole town floor (beyond everything), the school-wall sidewalk and the per-shop colour patches ──
  fill('outer-pavers', [box(-FAR, FAR, -FAR, FAR)], { y: Y.outer, tile: TILE.paver, material: mat('paver', MAP.paver, C.paver) })
  fill('school-field', [box(-FAR, FAR, -FAR, L.wallZ - 0.3)], { y: Y.grass, tile: TILE.grass, material: getSchoolyardGroundMaterial('village-grass', { map: 'grass', color: C.grass }) })
  fill('wall-sidewalk', [box(-FAR, FAR, L.wallZ - 0.3, Z.schoolWall[1])], { y: Y.paver, tile: TILE.paver, material: mat('paver-wall', MAP.paver, C.paverWall) })
  const F = L.shopFronts
  fill('stationery-front', [box(F.stationery.x0, F.stationery.x1, F.stationery.z0, F.stationery.z1)], { y: Y.patch, tile: TILE.paver, material: mat('paver-pink', MAP.paver, C.paverPink) })
  fill('snack-front', [box(F.snack.x0, F.snack.x1, F.snack.z0, F.snack.z1)], { y: Y.patch, tile: TILE.paver, material: mat('paver-warm', MAP.paver, C.paverWarm) })
  fill('store-front', [box(F.store.x0, F.store.x1, F.store.z0, F.store.z1)], { y: Y.patch, tile: TILE.paver, material: mat('paver-cool', MAP.paver, C.paverCool) })
  // Grass verge past the bottom edge (beyond a 1.4u sidewalk), left of the park and right of the store.
  fill('village-verge', [box(-FAR, FAR, halfZ + 1.4, FAR)], { y: Y.grass, tile: TILE.grass, material: getSchoolyardGroundMaterial('village-grass', { map: 'grass', color: C.grass }) })

  // ── Roads ──
  fill('road-a', [box(-FAR, FAR, Z.roadA[0], Z.roadA[1])], { y: Y.road, tile: TILE.road, material: mat('road-a', MAP.road, C.roadA) })
  fill('road-b', [box(-FAR, FAR, Z.roadB[0], Z.roadB[1])], { y: Y.road, tile: TILE.road, material: mat('road-b', MAP.road, C.roadB) })
  const rb = Z.roadB[0]
  fill('road-b-patches', [[-6.6, rb + 2.8, 1.7, 0.9, 0], [1.4, rb + 0.9, 2.3, 0.8, 0], [5.6, rb + 2.5, 1.3, 1.2, 0.12], [-11.5, rb + 1.4, 2.0, 1.0, 0], [11.8, rb + 3.0, 1.6, 0.7, 0]], { y: Y.roadPatch, tile: TILE.road, material: mat('road-b-patch', MAP.road, C.roadBPatch) })
  {
    const cracks = []
    const poly = (pts, w = 0.045) => { for (let i = 1; i < pts.length; i++) seg(cracks, pts[i - 1][0], rb + pts[i - 1][1], pts[i][0], rb + pts[i][1], w) }
    poly([[-7.6, 0.6], [-6.9, 1.1], [-7.0, 1.6], [-6.2, 2.3], [-6.3, 2.6]])
    poly([[2.2, 3.3], [3.0, 2.9], [3.4, 3.4], [4.3, 3.1], [4.8, 3.5]])
    poly([[6.1, 0.7], [6.6, 1.4], [7.6, 1.5], [8.2, 2.1]])
    poly([[-1.0, 2.9], [-0.4, 3.4], [0.5, 3.2]], 0.035)
    poly([[8.4, 0.5], [9.2, 1.0], [10.4, 0.8]], 0.04)
    fill('road-b-cracks', cracks, { y: Y.crack, tile: TILE.road, material: mat('road-b-crack', MAP.road, C.crack) })
  }
  // Kerbs along both roads (alley/village side and school side) + the playground border.
  {
    const k = L.kerbW, P = L.playground, out = []
    for (const zEdge of [Z.roadA[0], Z.roadA[1], Z.roadB[0], Z.roadB[1]]) {
      const inward = zEdge === Z.roadA[0] || zEdge === Z.roadB[0] ? -1 : 1 // kerb sits on the sidewalk side
      out.push(box(-FAR, FAR, Math.min(zEdge, zEdge + inward * k), Math.max(zEdge, zEdge + inward * k)))
    }
    out.push(box(P.x0, P.x1, P.z0, P.z0 + 0.16), box(P.x1 - 0.16, P.x1, P.z0, P.z1))
    out.push(box(L.sand.x0 - 0.14, L.sand.x1 + 0.14, L.sand.z0 - 0.14, L.sand.z0), box(L.sand.x0 - 0.14, L.sand.x1 + 0.14, L.sand.z1, L.sand.z1 + 0.14), box(L.sand.x0 - 0.14, L.sand.x0, L.sand.z0, L.sand.z1), box(L.sand.x1, L.sand.x1 + 0.14, L.sand.z0, L.sand.z1))
    fill('kerbs', out, { y: Y.kerb, tile: TILE.kerb, material: mat('kerb', MAP.kerb, C.kerb) })
  }
  {
    const P = L.playground
    fill('playground-urethane', [box(P.x0, P.x1, P.z0, P.z1)], { y: Y.urethane, tile: TILE.urethane, material: mat('urethane', MAP.road, C.urethane) })
    fill('playground-sand', [box(L.sand.x0, L.sand.x1, L.sand.z0, L.sand.z1)], { y: Y.sand, tile: TILE.sand, material: mat('sand', MAP.sand, C.sand) })
  }

  // ── Road paint ──
  {
    const white = [], yellow = []
    const A = Z.roadA, B = Z.roadB, cwA = L.crosswalkA, cwB = L.crosswalkB, span = 18
    const gapA = [cwA.x - cwA.half - 0.15, cwA.x + cwA.half + 0.15], gapB = [cwB.x - cwB.half - 0.15, cwB.x + cwB.half + 0.15]
    // Crosswalk A (x 0, 3u wide): white bars along the traffic direction, stacked across the road.
    for (let z = A[0] + 0.45; z < A[1] - 0.2; z += 0.8) white.push(box(cwA.x - cwA.half, cwA.x + cwA.half, z - 0.2, z + 0.2))
    for (let z = B[0] + 0.45; z < B[1] - 0.2; z += 0.8) white.push(box(cwB.x - cwB.half, cwB.x + cwB.half, z - 0.2, z + 0.2))
    // Stop lines before each crosswalk (one per lane).
    const midA = (A[0] + A[1]) / 2, midB = (B[0] + B[1]) / 2
    white.push(box(gapA[0] - 0.55, gapA[0] - 0.3, midA, A[1] - 0.1), box(gapA[1] + 0.3, gapA[1] + 0.55, A[0] + 0.1, midA))
    white.push(box(gapB[0] - 0.55, gapB[0] - 0.3, midB, B[1] - 0.1), box(gapB[1] + 0.3, gapB[1] + 0.55, B[0] + 0.1, midB))
    // Road A school-zone zigzags along both lane edges (Korean 지그재그 노면표시), outside the crosswalk/stop lines.
    for (const zc of [A[0] + 0.4, A[1] - 0.4]) {
      for (const [x0, x1] of [[-span, gapA[0] - 0.8], [gapA[1] + 0.8, span]]) {
        const step = 0.6, n = Math.floor((x1 - x0) / step)
        for (let i = 0; i < n; i++) { const xa = x0 + i * step, xb = xa + step, za = zc + (i % 2 ? 0.16 : -0.16), zb = zc + (i % 2 ? -0.16 : 0.16); seg(white, xa, za, xb, zb, 0.09) }
      }
    }
    // Road B white lane edges.
    for (const zc of [B[0] + 0.32, B[1] - 0.32]) lineX(white, -FAR, FAR, zc, 0.1, gapB)
    // Yellow double centre lines on both roads.
    for (const d of [-0.09, 0.09]) { lineX(yellow, -FAR, FAR, midA + d, 0.08, gapA); lineX(yellow, -FAR, FAR, midB + d, 0.08, gapB) }
    fill('paint-white', white, { y: Y.paint, tile: TILE.kerb, material: mat('paint-white', MAP.kerb, C.line) })
    fill('paint-yellow', yellow, { y: Y.paintYellow, tile: TILE.kerb, material: mat('paint-yellow', MAP.kerb, C.yellow) })
  }
  // Big white 「어린이 보호구역」 lettering in both lanes of road A (+ 「천천히」), from the sign atlas.
  {
    const A = Z.roadA, letters = createSignQuadBuilder()
    letters.onGround('roadZone', -5.0, Y.letters, A[0] + 1.0, 5.0)
    letters.onGround('roadZone', 5.0, Y.letters, A[1] - 1.0, 5.0)
    letters.onGround('roadSlow', -10.6, Y.letters, A[1] - 1.0, 3.2)
    letters.onGround('roadSlow', 10.6, Y.letters, A[0] + 1.0, 3.2)
    const mesh = letters.build('village-ground-road-lettering')
    if (mesh) { mesh.matrixAutoUpdate = false; group.add(mesh); pieces += letters.count() }
  }

  group.updateMatrixWorld(true)
  for (const m of group.children) m.updateMatrix()
  group.userData.layout = L
  group.userData.pieces = pieces
  return group
}

export function disposeVillageGround(group) {
  group?.traverse((node) => { if (node.userData.schoolyardOwnedGeometry) node.geometry?.dispose() })
}
