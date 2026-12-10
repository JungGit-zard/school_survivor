import * as THREE from 'three'
import { flatGeometry, rect, upTris, getSchoolyardGroundMaterial } from './schoolyardGround.js'
import { expansionObstacleRotationY } from '../../lib/expansionContent.js'

// Stage 8 「JY상점가」 textured ground (2026-12-05, phase A; plan §3-3·§3-8). No flat single-colour floor anywhere:
// every surface carries one of the painted CC0 detail maps already shipped for Stage 6/7 (src/assets/textures/schoolyard/,
// ambientCG — PROVENANCE.json there), tinted per surface, so the market adds 0 texture bytes:
//   kerb.webp  (Concrete034)     → kerbs, drain covers, stains, plaza rings, paint (details)
//   paving.webp(PavingStones128) → paving blocks across both alleys, the red-brick street path (small tile), faded red tiles
//                                   under the stalls, plaza granite slabs (large tile), the market floor beyond the arena
//   track.webp (Rubber003)       → asphalt at both gates and the parking lot past the south arch
// 2026-12-09 layout A2 (Planner/stage8_market_layout_replan_20261206.md §5): the stalls stand in zigzag pairs facing the camera,
// so the old straight central lane is gone. The red-brick street path now follows the S-shaped walk between the rows (from the
// north gate around each row's open end, west of the clock tower, to the exit and out of the south gate) — derived from the
// stage data (stall centres + yawDeg), never a second copy of the table; each stall stands on a faded red tile laid at its own
// angle (stall-local UVs); everything else is paving block / plaza granite / gate asphalt.
// One mesh per surface; the small coloured details are vertex-coloured: 8 draw calls in all.
export const MARKET_GROUND_COLORS = Object.freeze({
  // Mid-tones (Lab L ≈ 45–60) so the yellow caution and red danger telegraphs read on every surface (same rule as S7).
  outer: '#948A80', path: '#A65E4C', pathBand: '#8E4E40', tile: '#A27A70', sidewalk: '#958B82', plaza: '#8E8A84', asphalt: '#5D6064',
  kerb: '#B9B5AC', drain: '#66686C', grate: '#7A7D82', stainTile: '#7E5A52', stainPath: '#8A5A4C', ring: '#A9A49B', ringDark: '#7F7B75',
  line: '#F4F2EA', yellow: '#E2B23A', joint: '#7C7266', shade: '#7A6E62', shadeSoft: '#8C8072', iron: '#6E7074', ironRim: '#A3A5A8',
  cardboard: '#B8936A', cardboardDark: '#9A7650', paper: '#EDE8DC', leaf: '#6E9A4A', chili: '#B8443A',
  // per-shop paver patches in front of each shop (west/east, north → south, plan §4-3)
  patchesWest: ['#A0857E', '#9C9078', '#7F9488', '#A08894', '#8A8098', '#8E9A7E'],
  patchesEast: ['#A09078', '#86949A', '#7F8C9E', '#A0889A', '#A08A90', '#8C9096'],
})
const TILE = Object.freeze({ path: 1.05, tile: 0.9, sidewalk: 1.6, plaza: 3.2, asphalt: 1.6, kerb: 1.4, outer: 2.2 })
// details −0.009 (was −0.006, 2026-12-11 깜빡임): background/character outline hulls reach ≈0.006 below the floor line
// (Rosari's line ≈ 0.0061 world), so their bottoms sat exactly on the details paint and flickered around shoes and stalls.
// The stall tiles move down with them (−0.012 → −0.015) so the details stay ≥ 6 mm above every other ground piece.
const Y = Object.freeze({ outer: -0.03, asphalt: -0.026, sidewalk: -0.024, plaza: -0.022, patch: -0.02, path: -0.018, tile: -0.015, details: -0.009 })
const FAR = 48
// The stall tiles overlap at the paired stalls' seams and the coplanar details overlap each other: both draw after every other
// opaque ground piece without writing depth (later paints cover earlier ones by build order, never z-fight), see createMarketGround.
export const MARKET_GROUND_TILES_RENDER_ORDER = 0.5
export const MARKET_GROUND_DETAILS_RENDER_ORDER = 1

// Child order = Studio part order (append only). 'aisle-paving' is the red-brick street path since 2026-12-09.
export const MARKET_GROUND_PIECES = Object.freeze(['outer-floor', 'gate-asphalt', 'sidewalks', 'shop-patches', 'plaza-granite', 'aisle-paving', 'stall-tiles', 'details'])
export const MARKET_PATH_HALF_WIDTH = 1.05
// Stall tile around each collider (stall local): sides and back margin, front apron where customers stand.
export const MARKET_STALL_TILE = Object.freeze({ side: 0.3, back: 0.3, front: 0.55 })

export function getMarketGroundLayout({ halfX, halfZ }) {
  return {
    halfX, halfZ,
    north: [-halfZ, -14], foodAlley: [-14, -4], plaza: [-4, 4], goodsAlley: [4, 14], south: [14, halfZ],
    // shop segments along each side (plan §4-3): [z0, z1]
    shopSegments: [[-14, -9], [-9, -3], [-3, 3], [3, 8], [8, 12], [12, 17]],
    clockRing: [1.25, 1.6], plazaRing: [3.0, 3.25],
    stopLines: [-14.6, 15.8],
  }
}

// Turned-box corners of an obstacle (world xz).
function corners(o) {
  const r = expansionObstacleRotationY(o), c = Math.cos(r), s = Math.sin(r), hx = o.halfXUnits, hz = o.halfZUnits
  return [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => [o.xUnits + x * c + z * s, o.zUnits - x * s + z * c])
}
const isRowObject = (o) => /^exp_s8_(stall_|pop_machine)/.test(o.id)

/**
 * The S-shaped street path (plan §5-1) as control points [x, z], from the stage data. Stalls (+ the 뻥튀기 machine) are grouped
 * into rows by z; at each row the path passes through its widest free gap within the player bounds (hugging the row end, at
 * most 1.5 u off it, when the gap runs to the wall), detours west/east of the clock tower, reaches the exit anchor and leaves
 * through the gap of the south row. start = player start, exit = portal anchor.
 */
export function getMarketStreetPath(obstacles = [], { halfX, halfZ, start = [0, -11], exit = [0, halfZ - 3.5] }) {
  const bound = halfX - 2
  const objs = obstacles.filter(isRowObject).map((o) => { const c = corners(o); return { z: o.zUnits, x0: Math.min(...c.map((p) => p[0])), x1: Math.max(...c.map((p) => p[0])) } }).sort((a, b) => a.z - b.z)
  const rows = []
  for (const o of objs) { const r = rows[rows.length - 1]; if (r && o.z - r.z1 < 1.5) { r.items.push(o); r.z1 = o.z } else rows.push({ z0: o.z, z1: o.z, items: [o] }) }
  const pass = (row) => {
    const segs = row.items.map((i) => [i.x0, i.x1]).sort((a, b) => a[0] - b[0])
    const gaps = []; let x = -bound
    for (const [a, b] of segs) { if (a > x) gaps.push([x, a]); x = Math.max(x, b) }
    if (x < bound) gaps.push([x, bound])
    const [g0, g1] = gaps.reduce((best, g) => (g[1] - g[0] > best[1] - best[0] ? g : best), [0, 0])
    const w = g1 - g0
    if (g0 <= -bound + 1e-6 && g1 < bound) return g1 - Math.min(w / 2, 1.5)
    if (g1 >= bound - 1e-6 && g0 > -bound) return g0 + Math.min(w / 2, 1.5)
    return (g0 + g1) / 2
  }
  const zc = (row) => row.items.reduce((s, i) => s + i.z, 0) / row.items.length
  const pts = []
  const first = rows.find((r) => zc(r) < start[1])
  if (first) { const x = pass(first); pts.push([x, -halfZ - 1], [x, zc(first) + 1.2]) } // round the row's open end, then in front of it
  pts.push([start[0], start[1]])
  for (const r of rows) { const z = zc(r); if (z > start[1] && z < exit[1]) pts.push([pass(r), z]) }
  pts.push([exit[0], exit[1]])
  const last = rows.find((r) => zc(r) > exit[1])
  if (last) { const x = pass(last); pts.push([x, zc(last)], [x, halfZ + 1.5]) }
  // clock tower detour: a leg passing within 2.1 u of the tower gets a waypoint 2.4 u beside it, on the side the path goes next
  const tower = obstacles.find((o) => o.id === 'exp_s8_clock_tower')
  if (tower) {
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i], [bx, bz] = pts[i + 1]
      if ((az - tower.zUnits) * (bz - tower.zUnits) > 0) continue
      const t = (tower.zUnits - az) / (bz - az || 1), x = ax + (bx - ax) * t
      if (Math.abs(x - tower.xUnits) > 2.1) continue
      pts.splice(i + 1, 0, [tower.xUnits + Math.sign(bx - tower.xUnits || -1) * (tower.halfXUnits + 1.5), tower.zUnits])
      break
    }
  }
  return pts
}
// Smooth samples along the path: [{ x, z, tx, tz (unit tangent), s (arc length) }].
export function sampleMarketStreetPath(points, step = 0.35) {
  if (points.length < 2) return []
  const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal')
  const n = Math.max(8, Math.ceil(curve.getLength() / step)), out = []
  let s = 0, prev = null
  for (let i = 0; i <= n; i++) {
    const p = curve.getPointAt(i / n), t = curve.getTangentAt(i / n)
    if (prev) s += Math.hypot(p.x - prev.x, p.z - prev.z)
    const l = Math.hypot(t.x, t.z) || 1
    out.push({ x: p.x, z: p.z, tx: t.x / l, tz: t.z / l, s }); prev = p
  }
  return out
}

export function createMarketGround({ halfX, halfZ, obstacles = [], start, exit }) {
  const L = getMarketGroundLayout({ halfX, halfZ })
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
  const stalls = obstacles.filter((o) => /^exp_s8_stall_/.test(o.id))
  const path = sampleMarketStreetPath(getMarketStreetPath(obstacles, { halfX, halfZ, ...(start ? { start } : {}), ...(exit ? { exit } : {}) }))
  // stall-local (x, z) → world, for an obstacle
  const local = (o) => { const r = expansionObstacleRotationY(o), c = Math.cos(r), s = Math.sin(r); return { r, at: (x, z) => [o.xUnits + x * c + z * s, o.zUnits - x * s + z * c] } }

  // outer market floor (beyond everything) + asphalt at the gates / parking lot
  fill('outer-floor', [box(-FAR, FAR, -FAR, FAR)], { y: Y.outer, tile: TILE.outer, material: mat('outer', 'paving', C.outer) })
  fill('gate-asphalt', [box(-X - 0.6, X + 0.6, -halfZ - 2.6, L.north[1]), box(-FAR, FAR, L.south[0], FAR)], { y: Y.asphalt, tile: TILE.asphalt, material: mat('asphalt', 'track', C.asphalt) })
  // paving blocks wall to wall across both alleys (the plaza has its own granite)
  fill('sidewalks', alleys.map(([z0, z1]) => box(-edgeOut, edgeOut, z0, z1)), { y: Y.sidewalk, tile: TILE.sidewalk, material: mat('sidewalk', 'paving', C.sidewalk) })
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
  // the red-brick street path: a ribbon along the S-path
  {
    const P = [], I = [], hw = MARKET_PATH_HALF_WIDTH
    ribbon(P, I, path, -hw, hw)
    add('aisle-paving', P, I, { y: Y.path, tile: TILE.path, material: mat('path', 'paving', C.path) })
  }
  // faded red tiles under each stall, laid at the stall's angle (stall-local UVs so the tile joints turn with it)
  {
    const P = [], I = [], uv = [], T = MARKET_STALL_TILE
    for (const o of stalls) {
      const { at } = local(o), x0 = -o.halfXUnits - T.side, x1 = o.halfXUnits + T.side, z0 = -o.halfZUnits - T.back, z1 = o.halfZUnits + T.front
      const b = P.length / 2
      for (const [lx, lz] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) { P.push(...at(lx, lz)); uv.push(lx / TILE.tile, -lz / TILE.tile) }
      I.push(...upTris(P, [b, b + 1, b + 2, b, b + 2, b + 3]))
    }
    const tiles = add('stall-tiles', P, I, { y: Y.tile, tile: TILE.tile, material: mat('tile', 'paving', C.tile) })
    if (uv.length) tiles.geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    tiles.renderOrder = MARKET_GROUND_TILES_RENDER_ORDER
    tiles.material.depthWrite = false
  }
  // details (one vertex-coloured mesh): kerbs, drain covers, stains, plaza rings, stop lines, litter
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
    const hash = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v) }
    // a rectangle in stall-local coordinates (turned with the stall)
    const stallRect = (o, cx, cz, w, d, yaw = 0) => { const { r, at } = local(o); const [x, z] = at(cx, cz); rect(P, I, x, z, w, d, r + yaw) }
    // a point on the path: arc fraction f, sideways offset (+ = right of the walking direction)
    const onPath = (f, off = 0) => {
      if (!path.length) return [0, 0, 0]
      const p = path[Math.min(path.length - 1, Math.max(0, Math.round(f * (path.length - 1))))]
      return [p.x - p.tz * off, p.z + p.tx * off, Math.atan2(p.tx, p.tz)]
    }
    // kerbs: around every stall tile, along the plaza edges and the gate lines
    paint(C.kerb, () => {
      const T = MARKET_STALL_TILE, k = 0.1
      for (const o of stalls) {
        const x0 = -o.halfXUnits - T.side, x1 = o.halfXUnits + T.side, z0 = -o.halfZUnits - T.back, z1 = o.halfZUnits + T.front
        stallRect(o, (x0 + x1) / 2, z0, x1 - x0 + k, k); stallRect(o, (x0 + x1) / 2, z1, x1 - x0 + k, k)
        stallRect(o, x0, (z0 + z1) / 2, k, z1 - z0 + k); stallRect(o, x1, (z0 + z1) / 2, k, z1 - z0 + k)
      }
      for (const z of [L.plaza[0], L.plaza[1]]) rect(P, I, ...box(-edgeOut, edgeOut, z - 0.06, z + 0.06))
      for (const z of [L.north[1], L.south[0]]) rect(P, I, ...box(-edgeOut, edgeOut, z - 0.08, z + 0.08))
    })
    // path edges: a soft worn line where the bricks meet the paving blocks
    paint(C.joint, () => { ribbon(P, I, path, -MARKET_PATH_HALF_WIDTH - 0.05, -MARKET_PATH_HALF_WIDTH + 0.03); ribbon(P, I, path, MARKET_PATH_HALF_WIDTH - 0.03, MARKET_PATH_HALF_WIDTH + 0.05) })
    // awning shade on the apron in front of every stall
    paint(C.shade, () => { for (const o of stalls) stallRect(o, 0, o.halfZUnits + 0.2, o.halfXUnits * 2 - 0.2, 0.4) })
    // centre band of darker bricks along the path, with an iron drain cover every 3 u of walk
    paint(C.pathBand, () => ribbon(P, I, path, -0.16, 0.16))
    const drains = []
    if (path.length) for (let s = 1.5, i = 0; s < path[path.length - 1].s - 0.5; s += 3) { while (i < path.length - 1 && path[i].s < s) i++; drains.push(path[i]) }
    paint(C.ironRim, () => { for (const p of drains) rect(P, I, p.x, p.z, 0.4, 0.6, Math.atan2(p.tx, p.tz)) })
    paint(C.iron, () => { for (const p of drains) for (const d of [-0.1, 0, 0.1]) rect(P, I, p.x + p.tx * d, p.z + p.tz * d, 0.48, 0.06, Math.atan2(p.tx, p.tz)) })
    // round manhole covers on the paving beside the path
    const holes = [onPath(0.18, 1.7), onPath(0.42, -1.8), onPath(0.66, 1.75), onPath(0.88, -1.7)]
    paint(C.ironRim, () => { for (const [x, z] of holes) ring(x, z, 0.26, 0.34, 18) })
    paint(C.iron, () => { for (const [x, z] of holes) ring(x, z, 0.0, 0.26, 18) })
    paint(C.ironRim, () => { for (const [x, z] of holes) { rect(P, I, x, z, 0.4, 0.04, 0.5); rect(P, I, x, z, 0.4, 0.04, 0.5 + Math.PI / 2) } })
    // oil stains on the stall tiles (stall-local, deterministic) and water marks on the path
    paint(C.stainTile, () => stalls.forEach((o, k) => { const { at } = local(o); const [x, z] = at((hash(k * 3.3) - 0.5) * o.halfXUnits, o.halfZUnits + 0.25); blob(x, z, 0.4, 0.22, k) }))
    paint(C.stainPath, () => { for (const [f, off, sd] of [[0.1, -0.4, 1], [0.3, 0.5, 2], [0.52, -0.3, 3], [0.74, 0.4, 4], [0.92, -0.2, 5]]) { const [x, z] = onPath(f, off); blob(x, z, 0.6, 0.36, sd) } })
    // worn yellow vendor line (broken dashes) a little inside each path edge
    paint(C.yellow, () => {
      const off = MARKET_PATH_HALF_WIDTH - 0.16
      for (const side of [-1, 1]) for (let i = 0, k = 0; i < path.length - 2; i += 3, k++) {
        if (hash(k * 3 + side * 11) < 0.2) continue // worn-away gaps
        const a = path[i], b = path[i + 2]
        const ax = a.x - a.tz * off * side, az = a.z + a.tx * off * side, bx = b.x - b.tz * off * side, bz = b.z + b.tx * off * side
        rect(P, I, (ax + bx) / 2, (az + bz) / 2, 0.09, Math.hypot(bx - ax, bz - az), Math.atan2(bx - ax, bz - az))
      }
    })
    // market litter, flat on the ground (no collider needed): flattened cardboard at the back corners of the stalls, receipts
    // and flyers along the path, cabbage leaves and a dropped chili near the food stalls
    paint(C.cardboard, () => stalls.forEach((o, k) => { if (k % 2) return; stallRect(o, (k % 4 ? -1 : 1) * (o.halfXUnits - 0.35), -o.halfZUnits - 0.55, 0.6, 0.42, (hash(k) - 0.5) * 1.2) }))
    paint(C.cardboardDark, () => stalls.forEach((o, k) => { if (k % 4) return; stallRect(o, o.halfXUnits - 0.35, -o.halfZUnits - 0.55, 0.05, 0.4, (hash(k) - 0.5) * 1.2) }))
    paint(C.paper, () => { for (let k = 0; k < 9; k++) { const [x, z] = onPath(0.05 + k * 0.105, (hash(k * 5.3) - 0.5) * 1.6); rect(P, I, x, z, 0.22, 0.16, hash(k * 2.7) * 3) } })
    paint(C.leaf, () => stalls.filter((o) => o.zUnits < 0).forEach((o, k) => { const { at } = local(o); for (let j = 0; j < 3; j++) { const [x, z] = at((hash(k * 7 + j) - 0.5) * 2 * o.halfXUnits, o.halfZUnits + 0.7 + hash(j * 3.1 + k) * 0.5); blob(x, z, 0.13, 0.09, j + k) } }))
    paint(C.chili, () => { const [ax, az] = onPath(0.2, 0.7); rect(P, I, ax, az, 0.16, 0.05, 0.6); const [bx, bz] = onPath(0.6, -0.6); rect(P, I, bx, bz, 0.15, 0.05, -0.4) })
    // plaza: light ring around the clock tower, darker outer ring
    paint(C.ring, () => ring(0, 0, L.clockRing[0], L.clockRing[1]))
    paint(C.ringDark, () => ring(0, 0, L.plazaRing[0], L.plazaRing[1], 56))
    // white stop lines on the gate asphalt + yellow lines at the parking entrance past the south edge
    paint(C.line, () => { for (const z of L.stopLines) rect(P, I, ...box(-X + 0.4, X - 0.4, z - 0.12, z + 0.12)) })
    paint(C.yellow, () => { for (const s2 of [-1, 1]) rect(P, I, ...box(s2 * 2.6 - 0.06, s2 * 2.6 + 0.06, halfZ, halfZ + 2.5)) })
    // The details are many overlapping paints in ONE mesh at ONE height (yellow dashes and kerbs over the shade pools,
    // drain slots over their frames, cardboard over shade…). With depth writes on they z-fought each other: any
    // sub-pixel camera move flipped which paint won, so the edges flickered (Terry 12-06 「바닥이 깜빡거린다」).
    // Drawn after the other ground pieces without writing depth, each paint is tested only against the ground below
    // (3 mm down) and props/characters in front, and later paints cover earlier ones in build order.
    const details = add('details', P, I, { y: Y.details, tile: TILE.kerb, material: mat('details', 'kerb', '#ffffff', true), colors })
    details.renderOrder = MARKET_GROUND_DETAILS_RENDER_ORDER
    details.material.depthWrite = false
  }

  group.updateMatrixWorld(true)
  for (const m of group.children) m.updateMatrix()
  group.userData.layout = L
  group.userData.pieces = pieces
  group.userData.streetPath = path
  return group
}

// A strip between sideways offsets a < b along the path samples (offset + = right of the walking direction).
function ribbon(P, I, path, a, b) {
  if (path.length < 2) return
  const base = P.length / 2, tris = []
  for (const p of path) P.push(p.x - p.tz * a, p.z + p.tx * a, p.x - p.tz * b, p.z + p.tx * b)
  for (let i = 0; i < path.length - 1; i++) { const k = base + i * 2; tris.push(k, k + 1, k + 2, k + 2, k + 1, k + 3) }
  I.push(...upTris(P, tris))
}

export function disposeMarketGround(group) {
  group?.traverse((node) => { if (node.userData.schoolyardOwnedGeometry) node.geometry?.dispose() })
}
