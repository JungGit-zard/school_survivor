import * as THREE from 'three'
import { flatGeometry, rect, upTris, getSchoolyardGroundMaterial } from './schoolyardGround.js'

// Stage 8 「새싹 상점가」 textured ground (2026-12-05, phase A; plan §3-3·§3-8). No flat single-colour floor anywhere:
// every surface carries one of the painted CC0 detail maps already shipped for Stage 6/7 (src/assets/textures/schoolyard/,
// ambientCG — PROVENANCE.json there), tinted per surface, so the market adds 0 texture bytes:
//   kerb.webp  (Concrete034)     → aisle concrete (central lane), drain groove, kerbs, stains, plaza rings, paint
//   paving.webp(PavingStones128) → faded red stall-row tiles (small tile), sidewalk interlocking pavers, plaza granite
//                                   slabs (large tile), the market floor beyond the arena
//   track.webp (Rubber003)       → asphalt at both gates and the parking lot past the south arch
// One mesh per surface; the small coloured details (kerbs, stains, drain, plaza rings, stop lines, per-shop paver patches)
// are vertex-coloured so they cost one draw call each group: 8 draw calls in all.
export const MARKET_GROUND_COLORS = Object.freeze({
  // Mid-tones (Lab L ≈ 45–60) so the yellow caution and red danger telegraphs read on every surface (same rule as S7).
  outer: '#948A80', aisle: '#A09280', aisleBand: '#9A7464', tile: '#9A5E52', sidewalk: '#958B82', plaza: '#8E8A84', asphalt: '#5D6064',
  kerb: '#B9B5AC', drain: '#66686C', grate: '#7A7D82', stainTile: '#7A4C44', stainAisle: '#8C8272', ring: '#A9A49B', ringDark: '#7F7B75',
  line: '#F4F2EA', yellow: '#E2B23A', joint: '#7C7266', shade: '#7A6E62', shadeSoft: '#8C8072', iron: '#6E7074', ironRim: '#A3A5A8',
  cardboard: '#B8936A', cardboardDark: '#9A7650', paper: '#EDE8DC', leaf: '#6E9A4A', chili: '#B8443A',
  // per-shop paver patches in front of each shop (west/east, north → south, plan §4-3)
  patchesWest: ['#A0857E', '#9C9078', '#7F9488', '#A08894', '#8A8098', '#8E9A7E'],
  patchesEast: ['#A09078', '#86949A', '#7F8C9E', '#A0889A', '#A08A90', '#8C9096'],
})
const TILE = Object.freeze({ aisle: 1.05, tile: 0.9, sidewalk: 1.6, plaza: 3.2, asphalt: 1.6, kerb: 1.4, outer: 2.2 })
const Y = Object.freeze({ outer: -0.03, asphalt: -0.022, sidewalk: -0.02, plaza: -0.018, aisle: -0.016, tile: -0.014, patch: -0.012, details: -0.006 })
const FAR = 48
// The coplanar details mesh draws after every other opaque ground piece (renderOrder 0), see createMarketGround.
export const MARKET_GROUND_DETAILS_RENDER_ORDER = 1

// Child order = Studio part order (append only).
export const MARKET_GROUND_PIECES = Object.freeze(['outer-floor', 'gate-asphalt', 'sidewalks', 'shop-patches', 'plaza-granite', 'aisle-paving', 'stall-tiles', 'details'])

// Stall-row centre |x| from the stage data (median |x| of the exp_s8_stall_* obstacles); the plan §3-3 value is 3.5.
// Every band of the cross-section follows it, so a narrower central lane in the data moves the ground with it.
export const MARKET_ROW_HALF_WIDTH = 0.8 // stall row = rowCenter ± 0.8 (1.6u)
export function getMarketRowCenter(obstacles = []) {
  const xs = obstacles.filter((o) => /^exp_s8_stall_/.test(o.id)).map((o) => Math.abs(o.xUnits)).sort((a, b) => a - b)
  return xs.length ? xs[Math.floor(xs.length / 2)] : 3.5
}

// Street cross-section (plan §3-3) and zones (§3-2), shared with the props and the tests.
export function getMarketGroundLayout({ halfX, halfZ, rowCenter = 3.5 }) {
  return {
    halfX, halfZ, rowCenter,
    aisleHalf: rowCenter - MARKET_ROW_HALF_WIDTH, rowOuter: rowCenter + MARKET_ROW_HALF_WIDTH, // stall rows (plan: |x| 2.7 … 4.3)
    north: [-halfZ, -14], foodAlley: [-14, -4], plaza: [-4, 4], goodsAlley: [4, 14], south: [14, halfZ],
    // shop segments along each side (plan §4-3): [z0, z1]
    shopSegments: [[-14, -9], [-9, -3], [-3, 3], [3, 8], [8, 12], [12, 17]],
    clockRing: [1.25, 1.6], plazaRing: [3.0, 3.25],
    stopLines: [-14.6, 15.8],
  }
}

export function createMarketGround({ halfX, halfZ, obstacles = [] }) {
  const L = getMarketGroundLayout({ halfX, halfZ, rowCenter: getMarketRowCenter(obstacles) })
  const C = MARKET_GROUND_COLORS
  const group = new THREE.Group(); group.name = 'market-textured-ground'
  let pieces = 0
  const mat = (surface, map, color, vertexColors = false) => getSchoolyardGroundMaterial(`market-${surface}`, { map, color, vertexColors })
  const add = (name, P, I, { y, tile, material, colors = null }) => {
    const mesh = new THREE.Mesh(flatGeometry(P, I, { y, tile, colors }), material)
    mesh.name = `market-ground-${name}`; mesh.userData.schoolyardOwnedGeometry = true; mesh.matrixAutoUpdate = false
    group.add(mesh); pieces += I.length / 6
    return mesh
  }
  const box = (x0, x1, z0, z1) => [(x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0]
  const fill = (name, rects, opts) => { const P = [], I = []; for (const r of rects) rect(P, I, ...r); return add(name, P, I, opts) }
  const X = halfX, edgeOut = X + 0.6 // ground under the shop thresholds
  const alleys = [L.foodAlley, L.goodsAlley]

  // outer market floor (beyond everything) + asphalt at the gates / parking lot
  fill('outer-floor', [box(-FAR, FAR, -FAR, FAR)], { y: Y.outer, tile: TILE.outer, material: mat('outer', 'paving', C.outer) })
  fill('gate-asphalt', [box(-X - 0.6, X + 0.6, -halfZ - 2.6, L.north[1]), box(-FAR, FAR, L.south[0], FAR)], { y: Y.asphalt, tile: TILE.asphalt, material: mat('asphalt', 'track', C.asphalt) })
  // sidewalks: from the stall rows out to the shop thresholds along both alleys (the plaza has its own granite)
  {
    const rects = []
    for (const [z0, z1] of alleys) for (const s of [-1, 1]) rects.push(box(Math.min(s * L.rowOuter, s * edgeOut), Math.max(s * L.rowOuter, s * edgeOut), z0, z1))
    fill('sidewalks', rects, { y: Y.sidewalk, tile: TILE.sidewalk, material: mat('sidewalk', 'paving', C.sidewalk) })
  }
  // per-shop paver patches in front of each shop (the edge strip and the outer sidewalk metre), vertex-coloured
  {
    const P = [], I = [], colors = []
    L.shopSegments.forEach(([z0, z1], i) => {
      if (z0 >= L.plaza[0] && z1 <= L.plaza[1] + 0.01) return // pharmacy / stationery stand on the plaza granite
      for (const [s, list] of [[-1, C.patchesWest], [1, C.patchesEast]]) {
        const zz0 = Math.max(z0, L.north[1]) + 0.12, zz1 = Math.min(z1, L.south[0] + 3.2) - 0.12
        const n0 = P.length / 2
        rect(P, I, ...box(Math.min(s * (X - 2.6), s * edgeOut), Math.max(s * (X - 2.6), s * edgeOut), zz0, zz1))
        const c = new THREE.Color(list[i])
        for (let k = n0; k < P.length / 2; k++) colors.push(c.r, c.g, c.b)
      }
    })
    add('shop-patches', P, I, { y: Y.patch, tile: TILE.sidewalk, material: mat('patch', 'paving', '#ffffff', true), colors })
  }
  // plaza: granite slabs wall to wall between the alleys
  fill('plaza-granite', [box(-edgeOut, edgeOut, L.plaza[0], L.plaza[1])], { y: Y.plaza, tile: TILE.plaza, material: mat('plaza', 'paving', C.plaza) })
  // central lane: warm market-street pavers (small brick), not grey concrete
  fill('aisle-paving', alleys.map(([z0, z1]) => box(-L.aisleHalf, L.aisleHalf, z0, z1)), { y: Y.aisle, tile: TILE.aisle, material: mat('aisle', 'paving', C.aisle) })
  // faded red tiles under the stall rows
  {
    const rects = []
    for (const [z0, z1] of alleys) for (const s of [-1, 1]) rects.push(box(Math.min(s * L.aisleHalf, s * L.rowOuter), Math.max(s * L.aisleHalf, s * L.rowOuter), z0, z1))
    fill('stall-tiles', rects, { y: Y.tile, tile: TILE.tile, material: mat('tile', 'paving', C.tile) })
  }
  // details (one vertex-coloured mesh): kerbs, drain groove + grates, oil stains / water marks, plaza rings, stop lines
  {
    const P = [], I = [], colors = []
    const paint = (hex, fn) => { const n0 = P.length / 2; fn(); const c = new THREE.Color(hex); for (let k = n0; k < P.length / 2; k++) colors.push(c.r, c.g, c.b) }
    const ring = (cx, cz, r1, r2, n = 40) => {
      const b = P.length / 2, tris = []
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; P.push(cx + Math.cos(a) * r1, cz + Math.sin(a) * r1, cx + Math.cos(a) * r2, cz + Math.sin(a) * r2) }
      for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = b + i * 2, c = b + j * 2; tris.push(a, a + 1, c, c, a + 1, c + 1) }
      I.push(...upTris(P, tris))
    }
    const blob = (cx, cz, rx, rz, seed) => {
      const n = 14, b = P.length / 2, tris = []
      P.push(cx, cz)
      for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, j = 0.75 + 0.25 * Math.abs(Math.sin(a * 3 + seed)); P.push(cx + Math.cos(a) * rx * j, cz + Math.sin(a) * rz * j) }
      for (let i = 0; i < n; i++) tris.push(b, b + 1 + i, b + 1 + ((i + 1) % n))
      I.push(...upTris(P, tris))
    }
    // kerbs along both edges of each stall row (tile ↔ concrete, tile ↔ pavers) and along the plaza
    paint(C.kerb, () => {
      for (const [z0, z1] of alleys) for (const s of [-1, 1]) for (const x of [L.aisleHalf, L.rowOuter]) rect(P, I, ...box(s * x - 0.06, s * x + 0.06, z0, z1))
      for (const z of [L.plaza[0], L.plaza[1]]) rect(P, I, ...box(-edgeOut, edgeOut, z - 0.06, z + 0.06))
      for (const z of [L.north[1], L.south[0]]) rect(P, I, ...box(-edgeOut, edgeOut, z - 0.08, z + 0.08))
    })
    const A = L.aisleHalf, RC = L.rowCenter, sx = A / 2.7 // lane-relative positions (designed on the 2.7 lane)
    const hash = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }
    const tilted = (cx, cz, w, d, yaw) => rect(P, I, cx, cz, w, d, yaw)
    // awning shade along both lane edges (two steps, darker next to the stalls) + a shadow pool in front of every stall
    paint(C.shadeSoft, () => { for (const [z0, z1] of alleys) for (const s2 of [-1, 1]) rect(P, I, ...box(Math.min(s2 * (A - 0.75), s2 * (A - 0.35)), Math.max(s2 * (A - 0.75), s2 * (A - 0.35)), z0 + 0.1, z1 - 0.1)) })
    paint(C.shade, () => {
      for (const o of obstacles) {
        if (!/^exp_s8_stall_/.test(o.id)) continue
        const s2 = Math.sign(o.xUnits), inner = Math.abs(o.xUnits) - o.halfXUnits
        rect(P, I, ...box(Math.min(s2 * inner, s2 * (inner - 0.38)), Math.max(s2 * inner, s2 * (inner - 0.38)), o.zUnits - o.halfZUnits + 0.1, o.zUnits + o.halfZUnits - 0.1))
      }
    })
    // centre band of darker red pavers with an iron drain cover every 3u (frame + slots)
    paint(C.aisleBand, () => { for (const [z0, z1] of alleys) rect(P, I, ...box(-0.16, 0.16, z0 + 0.1, z1 - 0.1)) })
    paint(C.ironRim, () => { for (const [z0, z1] of alleys) for (let z = z0 + 1.5; z < z1 - 0.5; z += 3) rect(P, I, ...box(-0.3, 0.3, z - 0.2, z + 0.2)) })
    paint(C.iron, () => { for (const [z0, z1] of alleys) for (let z = z0 + 1.5; z < z1 - 0.5; z += 3) for (const dz of [-0.1, 0, 0.1]) rect(P, I, ...box(-0.24, 0.24, z + dz - 0.03, z + dz + 0.03)) })
    // two round manhole covers per alley
    paint(C.ironRim, () => { for (const [x, z] of [[-0.55, -11.6], [0.6, -6.1], [0.55, 7.4], [-0.6, 12.2]]) ring(x * sx, z, 0.26, 0.34, 18) })
    paint(C.iron, () => { for (const [x, z] of [[-0.55, -11.6], [0.6, -6.1], [0.55, 7.4], [-0.6, 12.2]]) ring(x * sx, z, 0.0, 0.26, 18) })
    paint(C.ironRim, () => { for (const [x, z] of [[-0.55, -11.6], [0.6, -6.1], [0.55, 7.4], [-0.6, 12.2]]) { rect(P, I, x * sx, z, 0.4, 0.04, 0.5); rect(P, I, x * sx, z, 0.4, 0.04, 0.5 + Math.PI / 2) } })
    // oil stains on the stall tiles and water marks on the lane (deterministic)
    paint(C.stainTile, () => {
      for (const [dx, z, rx, rz, sd] of [[-0.2, -12.2, 0.5, 0.32, 1], [0.1, -9.6, 0.4, 0.3, 2], [-0.3, -5.9, 0.55, 0.35, 3], [-0.1, 5.9, 0.45, 0.3, 4], [0.1, 8.4, 0.5, 0.3, 5], [-0.2, 11.4, 0.42, 0.28, 6], [0, 12.9, 0.36, 0.3, 7]]) blob((sd % 2 ? -1 : 1) * (RC + dx), z, rx, rz, sd)
    })
    paint(C.stainAisle, () => {
      for (const [x, z, rx, rz, sd] of [[-1.4, -12.8, 0.7, 0.4, 1], [1.2, -7.4, 0.6, 0.4, 2], [-0.9, 6.6, 0.8, 0.42, 3], [1.5, 11.2, 0.65, 0.35, 4], [0.6, -10.2, 0.45, 0.3, 5]]) blob(x * sx, z, rx, rz, sd)
    })
    // worn yellow vendor line (broken dashes) a little inside each lane edge
    paint(C.yellow, () => {
      for (const [z0, z1] of alleys) for (const s2 of [-1, 1]) for (let z = z0 + 0.25, k = 0; z < z1 - 0.4; z += 0.9, k++) {
        const len = 0.45 + 0.3 * hash(k * 7 + s2 + z0); if (hash(k * 3 + s2 * 11 + z0) < 0.18) continue // worn-away gaps
        rect(P, I, ...box(s2 * (A - 0.16) - 0.045, s2 * (A - 0.16) + 0.045, z, z + len))
      }
    })
    // market litter, flat on the ground (no collider needed): flattened cardboard boxes at the stall feet, receipts and
    // flyers, cabbage leaves and a dropped chili near the food stalls
    paint(C.cardboard, () => {
      for (const [s2, z, yaw, w, d] of [[-1, -11.0, 0.3, 0.6, 0.42], [1, -9.2, -0.5, 0.55, 0.4], [-1, -7.4, 0.9, 0.5, 0.38], [1, 6.9, 0.2, 0.62, 0.44], [-1, 9.6, -0.4, 0.55, 0.4], [1, 12.0, 0.7, 0.5, 0.36]]) tilted(s2 * (A - 0.45), z, w, d, yaw)
    })
    paint(C.cardboardDark, () => {
      for (const [s2, z, yaw] of [[-1, -11.0, 0.3], [1, -9.2, -0.5], [1, 6.9, 0.2], [-1, 9.6, -0.4]]) tilted(s2 * (A - 0.45), z, 0.05, 0.4, yaw)
    })
    paint(C.paper, () => {
      for (let k = 0; k < 9; k++) tilted((hash(k * 5.3) * 2 - 1) * (A - 0.4), -13.5 + hash(k * 9.1) * 27 + (hash(k) > 0.5 ? 0 : 0), 0.22, 0.16, hash(k * 2.7) * 3)
    })
    paint(C.leaf, () => { for (let k = 0; k < 7; k++) blob((k % 2 ? -1 : 1) * (A - 0.3 - hash(k * 4.4) * 0.6), -13 + k * 1.3, 0.13, 0.09, k) })
    paint(C.chili, () => { tilted(-(A - 0.6), -6.8, 0.16, 0.05, 0.6); tilted(A - 0.7, 5.8, 0.15, 0.05, -0.4) })
    // plaza: light ring around the clock tower, darker outer ring
    paint(C.ring, () => ring(0, 0, L.clockRing[0], L.clockRing[1]))
    paint(C.ringDark, () => ring(0, 0, L.plazaRing[0], L.plazaRing[1], 56))
    // white stop lines on the gate asphalt + a yellow zig line at the south (parking entrance)
    paint(C.line, () => { for (const z of L.stopLines) rect(P, I, ...box(-X + 0.4, X - 0.4, z - 0.12, z + 0.12)) })
    paint(C.yellow, () => { for (const s2 of [-1, 1]) rect(P, I, ...box(s2 * (A + 0.5) - 0.06, s2 * (A + 0.5) + 0.06, L.south[0] + 2.4, halfZ + 2.5)) })
    // The details are many overlapping paints in ONE mesh at ONE height (yellow dashes and kerbs over the shade pools,
    // drain slots over their frames, cardboard over shade…). With depth writes on they z-fought each other: any
    // sub-pixel camera move flipped which paint won, so the lane edges flickered (Terry 12-06 「바닥이 깜빡거린다」).
    // Drawn after the other ground pieces without writing depth, each paint is tested only against the ground below
    // (6 mm down) and props/characters in front, and later paints cover earlier ones in build order.
    const details = add('details', P, I, { y: Y.details, tile: TILE.kerb, material: mat('details', 'kerb', '#ffffff', true), colors })
    details.renderOrder = MARKET_GROUND_DETAILS_RENDER_ORDER
    details.material.depthWrite = false
  }

  group.updateMatrixWorld(true)
  for (const m of group.children) m.updateMatrix()
  group.userData.layout = L
  group.userData.pieces = pieces
  return group
}

export function disposeMarketGround(group) {
  group?.traverse((node) => { if (node.userData.schoolyardOwnedGeometry) node.geometry?.dispose() })
}
