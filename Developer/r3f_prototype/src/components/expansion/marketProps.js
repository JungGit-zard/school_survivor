import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { createStallBuilder, buildVendorParts, createSteamMesh, STEAM_PER_SOURCE, triCount } from './bungeoppangStallModel.js'
import { createMarketSignQuadBuilder, MARKET_SHOP_SIGNS } from './marketSigns.js'
import { MARKET_RACK_KINDS } from './marketDressing.js'
import {
  MARKET_STALL_SPECS, MARKET_ROOF_OPAQUE, createMarketSellingStall, buildMarketUnattendedStall, marketStallYaw, marketStallLocalToWorld,
  marketYawFromDeg, getMarketStallShellMaterial, getMarketStallOutlineMaterial, marketRoofAlpha, marketRoofBand, marketBodyBand,
} from './marketStallModel.js'
import { addPopMachineStatic, createPopMachineDrum } from './marketPopMachineModel.js'
import { playerPos } from '../../lib/refs.js'

// 2026-12-09 layout A2 (Planner/stage8_market_layout_replan_20261206.md): stalls turned to the camera at their own angles (stage
// data yawDeg), shop facades in a 35° saw-tooth, string lights over the unattended stalls' roofs, roofs that dither out while
// Rosari stands behind them (one shared shell material, per-stall alpha — stepRoofFade).
// Stage 8 「JY상점가」 hand-built props (2026-12-05, phase A; plan §3-5·§3-7·§4·§11). Same recipe as Stage 6/7: vertex-colour
// toon body + inverted-hull outline per prop (2 draw calls; since 2026-12-06 the big shells — gates, clock tower, shop buildings,
// stall structures — are built with outlines(false), only goods / vendors / small props keep a hull), lettering from one canvas atlas (marketSigns.js, 1 draw call),
// effects without outline (lamps: one instanced emissive mesh; steam: one instanced mesh). Visual only — colliders come from
// the stage data (layout.obstacles → stageObjectPlacements 'expansionObstacle'); nothing here adds one.
//
// Prop kinds (child order = Studio part order, append only):
//   'obstacle' — drawn inside its layout.obstacles rectangle (selling stalls: one group per obstacle id; unattended stalls:
//                one merged body; clock tower; pop machine + grandpa)
//   'outside'  — beyond the arena (|x| > halfX or |z| > halfZ): arches, shop buildings
//   'edge'     — inside the arena only in the edge strip |x| ≥ halfX − 2 (beyond the player's reach) or overhead (y ≥ 2.0):
//                shop awnings, pharmacy / stationery counters
export const MARKET_OVERHEAD_Y = 2.0
export const MARKET_PROP_IDS = Object.freeze([
  'northArch', 'southArch', 'clockTower', 'popMachine', 'shopsWest', 'shopsEast', 'unattendedStalls',
  'stall_wa3', 'stall_ea1', 'stall_wb1', 'stall_eb1',
])
export const MARKET_PROP_KINDS = Object.freeze({
  northArch: 'edge', southArch: 'outside', clockTower: 'obstacle', popMachine: 'obstacle', shopsWest: 'edge', shopsEast: 'edge',
  unattendedStalls: 'obstacle', stall_wa3: 'obstacle', stall_ea1: 'obstacle', stall_wb1: 'obstacle', stall_eb1: 'obstacle',
})
export const MARKET_SELLING_STALL_IDS = Object.freeze(['exp_s8_stall_wa3', 'exp_s8_stall_ea1', 'exp_s8_stall_wb1', 'exp_s8_stall_eb1'])
export const MARKET_UNATTENDED_STALL_IDS = Object.freeze(Object.keys(MARKET_STALL_SPECS).filter((id) => !MARKET_STALL_SPECS[id].sell))
export const MARKET_LANDMARK_OBSTACLES = Object.freeze({ clockTower: 'exp_s8_clock_tower', popMachine: 'exp_s8_pop_machine' })
// Landmark per region (plan §3-7) → prop id (for the readability test and the anchors).
export const MARKET_REGION_LANDMARKS = Object.freeze({ northGate: 'northArch', foodAlley: 'stall_wa3', plaza: 'clockTower', goodsAlley: 'popMachine', southGate: 'southArch' })
// The south arch stands past the camera's bottom reveal (z = halfZ + 3): a 4.6u beam any closer would cover the exit and the
// bottom lane from the 45° camera (S7 rule "h > d covers the arena"); here it covers only z 17.7…18.4 (beyond the player).
export const MARKET_SOUTH_ARCH_DZ = 3.0
export const MARKET_NORTH_ARCH_IN = 1.8 // north gate at z = −halfZ + 1.8 (see buildNorthArch)

export const MARKET_PROP_COLORS = Object.freeze({
  archRed: '#C8312A', archRedDark: '#9E2620', archBlue: '#2F5FB5', archBlueDark: '#244A8E', archGold: '#FFD34A', steel: '#8C9399',
  towerBrick: '#B5644E', towerStone: '#D8D0C0', towerRoof: '#3C8E3A', towerRoofDark: '#2E6E2C', clockFace: '#FFF8E8', clockHand: '#2B2A30', bench: '#A57A4F', leaf: '#6CC04A',
  popDrum: '#2B2A30', popStand: '#6E747A', popFlame: '#FF8A3D', popCage: '#C9CDD1', popBag: '#F4F1EA', grain: '#F2E2B0',
  roofTile: '#8A6A5A', roofTileB: '#6E7A8A', parapet: '#B5A99C', glass: '#9FD3E6', warmGlass: '#F7D08A', door: '#6B4F3A', shutter: '#A9AEB4', wire: '#2B2B2B',
  walls: ['#EBD3BF', '#F3E6C6', '#E6EFE6', '#F4E3EC', '#D9D3EA', '#E6EFD8', '#F2E6C9', '#E6EEF2', '#E9E2D2', '#F6E6F0', '#FBEDEF', '#D9DFE6'],
  goods: ['#F2C94C', '#E04B4B', '#3D7BD9', '#5DAA4F', '#FFFFFF', '#F29CC2'],
})
const C = MARKET_PROP_COLORS
const SHOP_ORDER = Object.freeze({ west: ['bunsik', 'bakery', 'pharmacy', 'clothes', 'arcade', 'fruit'], east: ['oilmill', 'mart', 'stationery', 'accessory', 'florist', 'hardware'] })
const SHOP_SEGMENTS = Object.freeze([[-14, -9], [-9, -3], [-3, 3], [3, 8], [8, 12], [12, 17]])
// Lamp colours (emissive, no outline)
const LAMP = Object.freeze({ warm: '#FFD27A', red: '#FF5A4A', blue: '#5A8CFF', bulb: '#FFF1B8', green: '#5BE08A' })

// ── ① North gate: red steel gate 「새싹상점가」 over the street. It stands over the top no-walk strip (z −halfZ + 1.8, the
// player's top bound is 2.2u further in) rather than past the edge: from the start camera (focus z ≈ −10.6, 45°) a 4u-high
// beam beyond the edge projects off the top of a phone screen, so only its feet would show. Posts are beyond |x| = halfX; the
// beam, the hanging name board and the lanterns are overhead (y ≥ 2.5), so nothing stands in the arena. ──
function buildNorthArch(halfX, halfZ, signs, lamps) {
  const b = createStallBuilder().outlines(false), z = -halfZ + MARKET_NORTH_ARCH_IN, px = halfX + 0.3, H = 4.0 // gate: no outline (Terry 12-06)
  for (const s of [-1, 1]) {
    b.box([0.46, H + 0.3, 0.46], [s * px, (H + 0.3) / 2, z], C.archRed)
    b.box([0.66, 0.3, 0.66], [s * px, 0.15, z], C.archRedDark)
    for (let y = 0.8; y < H - 0.3; y += 0.9) b.box([0.5, 0.06, 0.5], [s * px, y, z], C.archRedDark, { outline: false })
  }
  // shallow arched beam (9 segments) + lower straight rail
  const seg = 9
  for (let i = 0; i < seg; i++) {
    const x0 = -px + (2 * px * i) / seg, x1 = -px + (2 * px * (i + 1)) / seg
    const y0 = H + 0.4 * Math.sin(Math.PI * (i / seg)), y1 = H + 0.4 * Math.sin(Math.PI * ((i + 1) / seg))
    b.bar([x0, y0, z], [x1, y1, z], 0.3, C.archRed)
  }
  b.box([2 * px, 0.12, 0.16], [0, H - 0.4, z], C.archRedDark)
  // name board hanging under the beam (gold frame, red face). by 2.95 (was 3.05, 2026-12-11 깜빡임): at 3.05 the frame's
  // top (3.63) and the red face's top (3.55) ran into the lower rail (3.54–3.66), and the crease where they met the rail's
  // front face shimmered along the whole board width; now the frame top (3.53) stays just under the rail.
  const by = 2.95
  b.box([4.5, 1.16, 0.14], [0, by, z + 0.02], C.archGold)
  b.box([4.3, 1.0, 0.05], [0, by, z + 0.1], C.archRed, { outline: false })
  for (const x of [-1.9, 1.9]) b.bar([x, by + 0.58, z], [x, H - 0.46, z], 0.05, C.archRedDark)
  signs.facingCamera('archNorth', 0, by, z + 0.13, 3.95)
  // 청사초롱 (red / blue) hanging from the rail either side of the board
  for (let i = 0; i < 10; i++) {
    const k = i < 5 ? i : i + 4, x = -px + 1.0 + k * ((2 * px - 2.0) / 13)
    b.bar([x, H - 0.46, z + 0.1], [x, H - 0.72, z + 0.1], 0.015, C.wire, { outline: false })
    lamps.push({ p: [x, H - 0.9, z + 0.1], s: [0.15, 0.21, 0.15], color: i % 2 ? LAMP.blue : LAMP.red })
  }
  return b.build('market-prop-northArch')
}

// ── ⑤ South gate: blue arch 「새싹상점가 남문」 past the bottom edge. Seen from behind (the camera is south of it) at the
// bottom of the screen near the exit; everything on it projects onto ground z ≥ 18 from the bottom-clamped camera, so it
// never hides the exit or the walkable strip.
// 2026-12-10 QA: the old straight 0.36 × 0.4 box beam read from the top-down camera as one flat blue band across the whole
// phone screen (as if the screen were cut). Now it is built like the north gate: a shallow arched beam (curved, two-tone: blue
// beam + gold cap line), a dark lower rail with gold lattice posts between them (the street shows through the gaps) and the
// name board hanging under the rail, so any stretch of it on screen reads as a gate. Shell: still no outline (Terry 12-06). ──
function buildSouthArch(halfX, halfZ, signs, lamps) {
  const b = createStallBuilder().outlines(false), z = halfZ + MARKET_SOUTH_ARCH_DZ, px = halfX + 0.3, H = 4.2 // gate: no outline (Terry 12-06)
  for (const s of [-1, 1]) {
    b.box([0.46, H + 0.3, 0.46], [s * px, (H + 0.3) / 2, z], C.archBlue)
    b.box([0.66, 0.3, 0.66], [s * px, 0.15, z], C.archBlueDark)
    for (let y = 0.8; y < H - 0.3; y += 0.9) b.box([0.5, 0.06, 0.5], [s * px, y, z], C.archBlueDark)
  }
  // shallow arched beam (12 segments) with a gold cap line on top, dark straight rail below, gold lattice posts between
  const seg = 12, rise = 0.45, rail = H - 0.42, beamY = (x) => H + rise * Math.cos((Math.PI / 2) * (x / px))
  for (let i = 0; i < seg; i++) {
    const x0 = -px + (2 * px * i) / seg, x1 = -px + (2 * px * (i + 1)) / seg
    b.bar([x0, beamY(x0), z], [x1, beamY(x1), z], 0.24, C.archBlue)
    b.bar([x0, beamY(x0) + 0.15, z], [x1, beamY(x1) + 0.15, z], 0.05, C.archGold)
  }
  b.box([2 * px, 0.1, 0.14], [0, rail, z], C.archBlueDark)
  for (let x = -px + 0.9; x < px - 0.5; x += 0.9) b.bar([x, rail + 0.05, z], [x, beamY(x) - 0.12, z], 0.05, C.archGold)
  // name board hanging under the rail (gold frame, blue face), lettering on both faces (the camera reads the south face)
  const by = rail - 0.62
  b.box([5.0, 0.98, 0.14], [0, by, z], C.archGold)
  b.box([4.8, 0.84, 0.18], [0, by, z], C.archBlue)
  for (const x of [-2.1, 2.1]) b.bar([x, by + 0.49, z], [x, rail - 0.05, z], 0.05, C.archBlueDark)
  signs.facingCamera('archSouth', 0, by, z + 0.1, 3.3)
  signs.add('archSouth', [0, by, z - 0.1], [-1, 0, 0], [0, 1, 0], 3.3)
  for (let i = 0; i < 8; i++) { const k = i < 4 ? i : i + 3; lamps.push({ p: [-px + 1.0 + k * ((2 * px - 2.0) / 10), rail - 0.22, z], s: [0.14, 0.19, 0.14], color: i % 2 ? LAMP.red : LAMP.blue }) }
  // parking sign on a pole beyond the arch (east) — a sign prop, keeps its outline
  b.outlines(true)
  b.cyl(0.06, 0.06, 2.6, [4.2, 1.3, z + 1.6], C.steel, { seg: 6 })
  b.box([1.7, 0.46, 0.06], [4.2, 2.5, z + 1.6], C.archBlue)
  signs.facingCamera('parking', 4.2, 2.5, z + 1.64, 1.64)
  return b.build('market-prop-southArch')
}

// ── ③ Clock tower on a round bench (obstacle exp_s8_clock_tower) ──
function buildClockTower(o, signs) {
  const b = createStallBuilder().outlines(false), { xUnits: x, zUnits: z } = o, r = Math.min(o.halfXUnits, o.halfZUnits) - 0.04 // tower: no outline (Terry 12-06)
  // round bench + planter ring
  b.cyl(r, r, 0.42, [x, 0.21, z], C.bench, { seg: 16 })
  b.cyl(r - 0.1, r - 0.1, 0.05, [x, 0.445, z], C.towerStone, { seg: 16, outline: false })
  b.outlines(true) // planter shrubs = small props, keep their outline
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.ball(0.1, [x + Math.cos(a) * (r - 0.2), 0.52, z + Math.sin(a) * (r - 0.2)], C.leaf, { t: 0.015 }) }
  b.outlines(false)
  // shaft (brick, slim so it hides little), stone bands, clock head, green roof, sprout vane 「새싹」
  b.box([0.62, 2.9, 0.62], [x, 0.45 + 1.45, z], C.towerBrick)
  for (const y of [0.9, 2.1, 3.25]) b.box([0.7, 0.1, 0.7], [x, y, z], C.towerStone, { t: 0.02 })
  const hy = 3.75
  b.box([0.92, 0.9, 0.92], [x, hy, z], C.towerStone)
  for (const [nx, nz] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
    const fx = x + nx * 0.47, fz = z + nz * 0.47
    b.cyl(0.36, 0.36, 0.04, [fx, hy, fz], C.clockFace, { axis: [nx, 0, nz], seg: 16, t: 0.02 })
    b.box([0.04, 0.24, 0.02], [fx + nx * 0.03, hy + 0.1, fz + nz * 0.03], C.clockHand, { r: [0, Math.atan2(nx, nz), 0], outline: false })
    b.box([0.16, 0.035, 0.02], [fx + nx * 0.03 + nz * 0.07, hy, fz + nz * 0.03 - nx * 0.07], C.clockHand, { r: [0, Math.atan2(nx, nz), 0], outline: false })
  }
  b.cyl(0, 0.7, 0.55, [x, hy + 0.72, z], C.towerRoof, { seg: 4, r: [0, Math.PI / 4, 0] })
  b.cyl(0.02, 0.02, 0.4, [x, hy + 1.18, z], C.steel, { seg: 6, t: 0.012 })
  b.ball(0.1, [x - 0.08, hy + 1.38, z], C.leaf, { scale: [1.4, 0.45, 0.8], t: 0.015 })
  b.ball(0.1, [x + 0.08, hy + 1.42, z], C.leaf, { scale: [1.4, 0.45, 0.8], t: 0.015 })
  // 「새싹」 plate under the clock, facing the camera
  b.box([0.66, 0.2, 0.04], [x, hy - 0.62, z + 0.33], C.towerRoofDark, { t: 0.015 })
  signs.facingCamera('clockTop', x, hy - 0.62, z + 0.355, 0.62)
  return b.build('market-prop-clockTower')
}

// ── ④ 뻥튀기 machine + grandpa (obstacle exp_s8_pop_machine; both inside the rectangle) ──
// The machine itself is marketPopMachineModel.js (2026-12-06): stand / burner / catch cage merged here, the drum as its own
// appended child (userData.popDrum) that MarketPopCannonVisual shakes and heats during the H08 warning.
function buildPopMachine(o, signs) {
  const b = createStallBuilder(), { xUnits: x, zUnits: z } = o
  const A = addPopMachineStatic(b, x, z)
  // 「뻥이요~」 board hung from an arm on a post behind the machine (from the 45° camera it stays clear of the drum and gauge).
  // 2026-12-09 layout A2: the bulb strings now run over the stall roofs, so the machine carries its own post (inside its rectangle).
  const { arm, board: [bx, by, bz], width } = A.sign
  b.bar([arm[0][0], 0, arm[0][2]], [arm[0][0], arm[0][1] + 0.12, arm[0][2]], 0.06, C.steel, { outline: false }) // 12 triangles (pop-cannon budget)
  b.bar(arm[0], arm[1], 0.03, C.door, { t: 0.012 })
  for (const dx of [-0.25, 0.25]) b.bar([bx + dx, arm[0][1], bz], [bx + dx, by + 0.11, bz], 0.012, C.wire, { outline: false })
  b.box([width, 0.22, 0.03], [bx, by, bz], C.popBag, { t: 0.015 })
  signs.facingCamera('popMachine', bx, by, bz + 0.02, width - 0.04)
  const g = b.build('market-prop-popMachine')
  // grandpa: the vendor rig in an old man's clothes, baked static into the machine (rest pose = the rig's own vertices), facing the crank
  const gp = buildVendorParts({ hat: 'cap', tool: 'tongs', mustache: true, palette: { jacket: '#6E6A5E', jacketDark: '#57544A', apron: '#C9BFA9', cap: '#3E5A70', capFold: '#2E4456', hair: '#D8D4CC', mustache: '#D8D4CC', scarf: '#8A4E2A', pants: '#4A4640' } })
  const M = new THREE.Matrix4().compose(new THREE.Vector3(...A.grandpa.p), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, A.grandpa.yaw, 0)), new THREE.Vector3(0.94, 0.94, 0.94))
  mergeStaticInto(g, gp, M)
  const drum = createPopMachineDrum(x, z)
  g.add(drum) // appended after solid + outline (Studio part order: append only)
  g.userData.popDrum = drum
  return g
}

// Merge a (possibly skinned) builder group's solid + outline geometry into another builder group at matrix M.
function mergeStaticInto(target, source, M) {
  const pick = (grp, re) => grp.children.find((c) => c.isMesh && re.test(c.name))
  for (const re of [/-solid$/, /-outline$/]) {
    const a = pick(target, re), s = pick(source, re)
    if (!a || !s) continue
    const add = s.geometry.clone(); add.deleteAttribute('skinIndex'); add.deleteAttribute('skinWeight'); add.applyMatrix4(M)
    const merged = mergeGeometries([a.geometry, add], false)
    a.geometry.dispose(); add.dispose(); a.geometry = merged
  }
  source.traverse((n) => { n.geometry?.dispose?.(); if (n.isSkinnedMesh) n.skeleton?.dispose?.() })
}

// ── Shop fronts (plan §4-3): one merged building row per side beyond the arena; awnings, the pharmacy / stationery
// counters and the vertical banners reach into the edge strip only (|x| ≥ halfX − 2). ──
// face = |x| of the shop fronts (default just beyond the arena; layout.marketShopFaceUnits can pull them into the edge strip,
// which the player never reaches, so a sidewalk view shows shops instead of empty pavers).
// 2026-12-09 layout A2 (plan §10-3): every building keeps its segment but its facade is turned MARKET_SHOP_SAW_DEG towards the
// camera (south) in a saw-tooth — the north end of each facade stays on the face line, the south end steps back — so the signs
// and shop windows of JY약국, 문방구, 오락실… show. Every building uses the same angle (only the stalls have mixed angles). Visual
// only: beyond the player's reach, no collider. The main body is a trapezoid prism (facade at 35°, side walls along x) so
// neighbours never cut into each other; the step faces north (away from the camera).
export const MARKET_SHOP_SAW_DEG = 35
// Convex prism from an xz polygon, flat normals, front faces outwards (shell: no outline).
function prismGeometry(pts, y0, y1) {
  const pos = [], nor = [], n = pts.length
  let cx = 0, cz = 0
  for (const [x, z] of pts) { cx += x / n; cz += z / n }
  const tri = (a, b, c, nx, ny, nz) => { pos.push(...a, ...b, ...c); for (let k = 0; k < 3; k++) nor.push(nx, ny, nz) }
  for (let i = 0; i < n; i++) {
    let [ax, az] = pts[i], [bx, bz] = pts[(i + 1) % n]
    let nx = bz - az, nz = -(bx - ax)
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l
    if (nx * ((ax + bx) / 2 - cx) + nz * ((az + bz) / 2 - cz) < 0) { nx = -nx; nz = -nz }
    // (b − a) × up = (−ez, 0, ex) must point outwards, else walk the edge the other way
    if (-(bz - az) * nx + (bx - ax) * nz < 0) { [ax, bx] = [bx, ax]; [az, bz] = [bz, az] }
    tri([ax, y0, az], [bx, y0, bz], [bx, y1, bz], nx, 0, nz); tri([ax, y0, az], [bx, y1, bz], [ax, y1, az], nx, 0, nz)
  }
  for (let i = 1; i < n - 1; i++) {
    const a = pts[0], b = pts[i], c = pts[i + 1]
    const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0
    tri([a[0], y1, a[1]], up ? [b[0], y1, b[1]] : [c[0], y1, c[1]], up ? [c[0], y1, c[1]] : [b[0], y1, b[1]], 0, 1, 0)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  return g
}
const IDENTITY = new THREE.Matrix4()
// One building on segment [zA, zB] of a side: facade frame (s = along the facade from its north end, d = depth into the
// building, y up) → world; yaw = rotation.y that turns a box's local z onto the facade.
function shopFrame(side, face, zA, zB, depth) {
  const a = MARKET_SHOP_SAW_DEG * Math.PI / 180, sin = Math.sin(a), cos = Math.cos(a)
  const L = (zB - zA) / cos, ux = side * sin, uz = cos, nx = -side * cos, nz = sin // u = along (north → south), n = out of the facade
  const at = (s, d, y) => [side * face + ux * s - nx * d, y, zA + uz * s - nz * d]
  const back = side * (face + (zB - zA) * Math.tan(a) + depth)
  return {
    L, yaw: side * a, at, n: [nx, nz], u: [ux, uz],
    footprint: (grow = 0) => [[side * face + nx * grow, zA + nz * grow], [side * face + ux * L + nx * grow, zB + nz * grow], [back + side * grow, zB], [back + side * grow, zA]],
    // right / up vectors of a board lying on the facade, readable from the street (old facingSide(−side): right = (0, 0, side))
    right: [side * Math.sin(side * a), 0, side * Math.cos(side * a)],
  }
}
function buildShopRow(side, halfX, halfZ, signs, lamps, face = halfX + 0.3) {
  // Buildings, facades, awnings, sign boards and the shuttered neighbour blocks: no outline (Terry 12-06). The pharmacy /
  // stationery counters, their goods and the gacha machines in front of the shops keep theirs (goods displayed out front).
  const b = createStallBuilder().outlines(false), depth = 4.2, list = SHOP_ORDER[side < 0 ? 'west' : 'east']
  const heights = side < 0 ? [3.4, 4.2, 3.6, 3.2, 4.4, 3.4] : [3.2, 4.0, 3.8, 3.4, 3.2, 4.2]
  SHOP_SEGMENTS.forEach(([z0, z1], i) => {
    const id = list[i], [, , bg, border] = MARKET_SHOP_SIGNS[id], h = heights[i], wall = C.walls[(side < 0 ? 0 : 6) + i]
    const cz = (z0 + z1) / 2, F = shopFrame(side, face, z0 + 0.04, z1 - 0.04, depth), L = F.L, r = [0, F.yaw, 0]
    b.geo(prismGeometry(F.footprint(), 0, h), null, IDENTITY, wall)
    b.geo(prismGeometry(F.footprint(0.08), h, h + 0.18), null, IDENTITY, C.parapet)
    // shop window(s) + door on the facade
    const special = id === 'pharmacy' || id === 'stationery'
    b.box([0.08, 1.4, L * 0.5], F.at(L * 0.34, 0.02, 1.15), id === 'bakery' || id === 'arcade' ? C.warmGlass : C.glass, { r })
    b.box([0.08, 1.95, 0.9], F.at(L * 0.8, 0.02, 0.98), C.door, { r })
    // facade sign board above the awning, reading from the street (and, turned 35°, from the camera)
    b.box([0.1, 0.62, Math.min(3.6, L - 0.4)], F.at(L / 2, -0.04, 2.95), border, { r })
    signs.add(id, F.at(L / 2, -0.1, 2.95), F.right, [0, 1, 0], Math.min(2.4, L - 0.6))
    // striped awning sloping out of the facade (lowest edge 2.1u)
    const n = Math.max(4, Math.round(L / 0.5)), w = (L - 0.2) / n, run = 1.1
    for (let k = 0; k < n; k++) b.box([run, 0.05, w], F.at(0.1 + (k + 0.5) * w, -(run / 2 - 0.05), 2.38), k % 2 ? '#FFF6E6' : bg, { r: [0, F.yaw, side * 0.32], t: 0.02, outline: false })
    b.box([0.04, 0.2, L - 0.2], F.at(L / 2, -(run - 0.08), 2.1), bg, { r, t: 0.015 })
    // vertical banner (세로 간판) on the facade's north corner, facing the camera
    const [vx, , vz] = F.at(0.3, -0.12, 3.1), vh = 1.8
    b.box([vh / 4 + 0.06, vh + 0.06, 0.06], [vx, 3.1, vz], border)
    signs.verticalFacingCamera(`${id}V`, vx, 3.1, vz + 0.04, vh)
    if (special) {
      // selling counter in the edge strip (x halfX−1.36 … halfX), goods on top (plan §3-5: no collider needed)
      const kx = side * (Math.min(halfX, face) - 0.67)
      b.outlines(true)
      b.box([1.3, 0.86, 1.9], [kx, 0.43, cz], id === 'pharmacy' ? '#F4F6F8' : '#2F6DB5')
      b.box([1.36, 0.06, 1.96], [kx, 0.89, cz], id === 'pharmacy' ? '#2E9E5B' : '#F2C94C')
      for (let k = 0; k < 6; k++) b.box([0.22, 0.16 + (k % 3) * 0.06, 0.18], [kx + (k % 2 ? 0.25 : -0.25), 1.0 + (k % 3) * 0.03, cz - 0.6 + Math.floor(k / 2) * 0.6], C.goods[(k + i) % C.goods.length], { t: 0.015 })
      b.outlines(false)
      if (id === 'pharmacy') {
        // green cross lamp on the (turned) facade, above the awning
        b.box([0.1, 0.8, 0.8], F.at(L / 2, -0.05, 3.9), '#FFFFFF', { r })
        const p = F.at(L / 2, -0.12, 3.9)
        lamps.push({ p, s: [0.08, 0.32, 0.1], color: LAMP.green, yaw: F.yaw }, { p, s: [0.08, 0.1, 0.32], color: LAMP.green, yaw: F.yaw })
      } else {
        // two gacha machines beside the stationery counter (decor, plan §4-3)
        b.outlines(true)
        for (const dz of [-1.35, 1.35]) {
          const gx = side * (Math.min(halfX, face) - 0.5)
          b.box([0.5, 0.62, 0.5], [gx, 0.31, cz + dz], dz < 0 ? '#E04B4B' : '#3D7BD9')
          b.ball(0.23, [gx, 0.86, cz + dz], '#E4F2F6', { scale: [1, 0.92, 1] })
        }
        b.outlines(false)
      }
      if (id === 'pharmacy') signs.facingSide('pharmacyCross', -side, kx - side * 0.67, 0.5, cz, 1.4)
    }
  })
  // plain neighbour blocks past both gates so no void shows at the ends (roller shutters, beyond the arena)
  // (same saw-tooth: the north one is split in two so its step stays as shallow as a shop's)
  for (const [z0, z1, h] of [[-halfZ - 7, -halfZ - 1.5, 3.4], [-halfZ - 1.5, -14, 3.6], [17, halfZ + 6, 3.4]]) {
    const F = shopFrame(side, face, z0 + 0.05, z1 - 0.05, depth)
    b.geo(prismGeometry(F.footprint(), 0, h), null, IDENTITY, C.walls[11])
    b.geo(prismGeometry(F.footprint(0.08), h, h + 0.18), null, IDENTITY, C.parapet)
    for (let s = 1.2; s < F.L - 0.6; s += 2.2) b.box([0.08, 1.8, 1.8], F.at(s, 0.02, 0.95), C.shutter, { r: [0, F.yaw, 0] })
  }
  return b.build(`market-prop-shops${side < 0 ? 'West' : 'East'}`)
}

// ── Display racks (obstacles exp_s8_rack_*): low frames inside the 0.6 × 1.6 rectangle, aisle side = towards x 0. The pack
// goods on them come from marketDressing.js (MARKET_RACK_KINDS). Everything ≤ 0.95 u tall (never hides Rosari for long). ──
const RACK_C = Object.freeze({ wood: '#B8743E', woodDark: '#7A4626', steel: '#8C9399', rail: '#6E747A', shirts: ['#E04B4B', '#F2C94C', '#3D7BD9', '#F29CC2', '#5DAA4F', '#FFFFFF'], pan: '#3A3A40', pot: '#C9CDD1', basin: '#D2452F' })
function buildRackFrame(b, o) {
  const k = MARKET_RACK_KINDS[o.id]; if (!k) return
  const x = o.drawXUnits ?? o.xUnits, z = o.zUnits, hx = Math.min(o.halfXUnits, 0.3) - 0.03, hz = o.halfZUnits - 0.03, C2 = RACK_C // drawXUnits: the collider is wider on the aisle side (2026-12-10)
  if (k.frame === 'pallet' || k.frame === 'steps') {
    for (const dz of [-hz + 0.05, 0, hz - 0.05]) b.box([hx * 2, 0.08, 0.1], [x, 0.04, z + dz], C2.woodDark)
    for (let i = 0; i < 4; i++) b.box([hx * 2 / 4 - 0.02, 0.05, hz * 2], [x - hx + (i + 0.5) * (hx * 2 / 4), 0.115, z], C2.wood, { t: 0.015 })
    return
  }
  if (k.frame === 'shelf') {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([0.05, 0.64, 0.05], [x + sx * (hx - 0.03), 0.32, z + sz * (hz - 0.03)], C2.woodDark)
    for (const y of [0.28, 0.6]) b.box([hx * 2, 0.04, hz * 2], [x, y, z], C2.wood)
    return
  }
  if (k.frame === 'clothesRack') {
    const side = Math.sign(x) // rail along z, shirts face the street (x)
    for (const sz of [-1, 1]) { b.box([hx * 2, 0.04, 0.06], [x, 0.03, z + sz * (hz - 0.06)], C2.rail); b.box([0.04, 0.92, 0.04], [x, 0.48, z + sz * (hz - 0.06)], C2.rail) }
    b.box([0.04, 0.04, hz * 2 - 0.1], [x, 0.92, z], C2.rail)
    for (let i = 0; i < 6; i++) {
      const sz2 = z - hz + 0.22 + i * ((hz * 2 - 0.44) / 5)
      b.box([0.3, 0.42, 0.05], [x - side * 0.01, 0.66, sz2], C2.shirts[i], { r: [0, Math.PI / 2 + (i % 2 ? 0.12 : -0.12), 0], t: 0.015 })
      b.box([0.36, 0.08, 0.05], [x - side * 0.01, 0.84, sz2], C2.shirts[i], { r: [0, Math.PI / 2 + (i % 2 ? 0.12 : -0.12), 0], outline: false })
    }
    return
  }
  if (k.frame === 'potStand') {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([0.04, 0.6, 0.04], [x + sx * (hx - 0.03), 0.3, z + sz * (hz - 0.03)], C2.steel)
    for (const y of [0.28, 0.58]) b.box([hx * 2, 0.03, hz * 2], [x, y, z], C2.steel, { t: 0.015 })
    for (const [dz, r] of [[-0.45, 0.17], [-0.05, 0.15], [0.35, 0.16]]) { b.cyl(r, r * 0.9, 0.06, [x, 0.63, z + dz], C2.pan, { seg: 12, t: 0.015 }); b.bar([x, 0.64, z + dz + r], [x, 0.66, z + dz + r + 0.18], 0.025, C2.pan, { t: 0.01 }) }
    b.cyl(0.14, 0.13, 0.16, [x, 0.38, z + 0.4], C2.pot, { seg: 10, t: 0.015 })
  }
}

// String lights (2026-12-09 layout A2): every unattended stall with a flat roof carries one string along its long side over its
// roof (marketStallModel buildMarketUnattendedStall: masts + wire, lamp spots). Food alley (north of the plaza): red / blue
// 청사초롱; goods alley and the south gate: warm bulbs. The lamps are this board's instanced emissive mesh (no outline).
function stringLamp(lamps, p, i) {
  if (p[2] < 0) lamps.push({ p: [p[0], p[1] - 0.2, p[2]], s: [0.11, 0.15, 0.11], color: i % 2 ? LAMP.blue : LAMP.red })
  else lamps.push({ p: [p[0], p[1] - 0.06, p[2]], s: [0.06, 0.06, 0.06], color: LAMP.bulb })
}

function buildLamps(entries) {
  const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false })
  mat.name = 'market-lamps'
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), mat, Math.max(1, entries.length))
  mesh.name = 'market-lamps'; mesh.frustumCulled = false; mesh.userData.studioNonTunable = true
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color(), up = new THREE.Vector3(0, 1, 0)
  entries.forEach((e, i) => {
    mesh.setMatrixAt(i, m.compose(new THREE.Vector3(...e.p), q.setFromAxisAngle(up, e.yaw ?? 0), new THREE.Vector3(...e.s)))
    mesh.setColorAt(i, c.set(e.color))
    e.rgb = new THREE.Color(e.color) // per-frame breathing copies this (no colour-string parsing in the frame loop)
  })
  mesh.count = entries.length
  mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  mesh.userData.entries = entries
  return mesh
}

// ── builder ──
export function createMarketProps({ halfX, halfZ, layout }) {
  const group = new THREE.Group(); group.name = 'market-hand-built-props'
  const obstacles = new Map((layout?.obstacles ?? []).map((o) => [o.id, o]))
  const signs = createMarketSignQuadBuilder()
  const lamps = [], steam = []
  const props = {
    northArch: buildNorthArch(halfX, halfZ, signs, lamps),
    southArch: buildSouthArch(halfX, halfZ, signs, lamps),
    clockTower: obstacles.has(MARKET_LANDMARK_OBSTACLES.clockTower) ? buildClockTower(obstacles.get(MARKET_LANDMARK_OBSTACLES.clockTower), signs) : null,
    popMachine: obstacles.has(MARKET_LANDMARK_OBSTACLES.popMachine) ? buildPopMachine(obstacles.get(MARKET_LANDMARK_OBSTACLES.popMachine), signs) : null,
    shopsWest: buildShopRow(-1, halfX, halfZ, signs, lamps, layout?.marketShopFaceUnits ?? halfX + 0.3),
    shopsEast: buildShopRow(1, halfX, halfZ, signs, lamps, layout?.marketShopFaceUnits ?? halfX + 0.3),
  }
  // roof fade registry (plan §10-4): one entry per stall — slot in the shell material's alpha array + the roof's screen band
  const roofFade = []
  // unattended stalls (+ rack frames): one merged static body + outline
  {
    const solids = [], hulls = [], M = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1)
    const take = (grp, matrix) => {
      for (const mesh of grp.children) {
        if (!mesh.isMesh) continue
        const g = mesh.geometry.clone().applyMatrix4(matrix)
        const hull = /-outline$/.test(mesh.name)
        if (!g.attributes.marketRoofSlot) g.setAttribute('marketRoofSlot', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(MARKET_ROOF_OPAQUE), 1))
        ;(hull ? hulls : solids).push(g)
        mesh.geometry.dispose()
      }
    }
    const placed = []
    let lampN = 0
    for (const id of MARKET_UNATTENDED_STALL_IDS) {
      const o = obstacles.get(id); if (!o) continue
      const u = buildMarketUnattendedStall(o)
      const yaw = marketStallYaw(o), origin = marketStallLocalToWorld(o, u.offset[0], u.offset[1])
      M.compose(new THREE.Vector3(origin.x, 0, origin.z), q.setFromEuler(new THREE.Euler(0, yaw, 0)), one)
      const solidMesh = u.group.children.find((m) => m.isMesh && !/-outline$/.test(m.name))
      const band = solidMesh ? marketRoofBand(solidMesh.geometry, u.roofSlot, M) : null
      const bodyBand = solidMesh ? marketBodyBand(solidMesh.geometry, u.bodySlot, M) : null
      if (band) roofFade.push(fadeEntry(id, u.roofSlot, band, u.bodySlot, bodyBand))
      take(u.group, M)
      const w = (p) => new THREE.Vector3(...p).applyMatrix4(M)
      for (const L of u.letters) { const v = w(L.p); signs.yawed(L.id, v.x, v.y, v.z, L.w, yaw, L.pitch ?? 0) }
      for (const p of u.steam) { const v = w(p); steam.push({ p: [v.x, v.y, v.z], rise: 1.0, size: 0.13, speed: 0.36, phase: steam.length * 0.37, drift: [Math.sin(yaw) * 0.5, 0, Math.cos(yaw) * 0.5], stallId: id }) }
      for (const p of u.lights) stringLamp(lamps, w(p).toArray(), lampN++)
      placed.push(id)
    }
    const ob = createStallBuilder()
    for (const o of layout?.obstacles ?? []) if (/^exp_s8_rack_/.test(o.id)) buildRackFrame(ob, o)
    take(ob.build('market-racks'), new THREE.Matrix4())
    const unattended = new THREE.Group(); unattended.name = 'market-prop-unattendedStalls'
    if (solids.length) {
      const solid = new THREE.Mesh(mergeGeometries(solids, false), getMarketStallShellMaterial()); solid.name = 'market-prop-unattendedStalls-solid'
      const hull = new THREE.Mesh(mergeGeometries(hulls, false), getMarketStallOutlineMaterial()); hull.name = 'market-prop-unattendedStalls-outline'; hull.renderOrder = 1
      for (const m of [solid, hull]) m.userData.schoolyardOwnedGeometry = true
      unattended.add(solid, hull)
      solids.forEach((g) => g.dispose()); hulls.forEach((g) => g.dispose())
    }
    unattended.userData.stallIds = placed
    props.unattendedStalls = unattended
  }
  // selling stalls: one group per obstacle id (body + lettering on one skeleton, vendor beside it)
  const selling = {}
  const stallData = new Map((layout?.marketStalls ?? []).map((s) => [s.obstacleId, s]))
  for (const id of MARKET_SELLING_STALL_IDS) {
    const o = obstacles.get(id); if (!o) continue
    const s = stallData.get(id)
    const stall = createMarketSellingStall(o, { home: s?.vendorUnits ?? null, vendorYaw: Number.isFinite(s?.vendorYawDeg) ? marketYawFromDeg(s.vendorYawDeg) : null })
    if (stall.userData.roofBand) roofFade.push(fadeEntry(id, stall.userData.roofSlot, stall.userData.roofBand, stall.userData.bodySlot, stall.userData.bodyBand))
    stall.userData.lampIndex = lamps.length
    lamps.push({ p: stall.userData.lampWorld, s: [0.09, 0.09, 0.09], color: LAMP.warm, breathe: true })
    stall.userData.steamFirst = steam.length
    for (const p of stall.userData.steamWorld) steam.push({ p, rise: 1.05, size: 0.15, speed: 0.4, phase: steam.length * 0.41, drift: [Math.sin(stall.userData.yaw) * 0.6, 0, Math.cos(stall.userData.yaw) * 0.6], stallId: id })
    stall.userData.steamCount = steam.length - stall.userData.steamFirst
    selling[id] = stall
    props[`stall_${id.slice('exp_s8_stall_'.length)}`] = stall
  }
  for (const id of MARKET_PROP_IDS) {
    const prop = props[id] ?? Object.assign(new THREE.Group(), { name: `market-prop-${id}-missing` })
    prop.userData.marketPropId = id
    prop.userData.marketPropKind = MARKET_PROP_KINDS[id]
    group.add(prop)
  }
  const lampMesh = buildLamps(lamps); group.add(lampMesh)
  const steamMesh = createSteamMesh(steam, { opacity: 0.85 }); steamMesh.name = 'market-steam'; group.add(steamMesh)
  const lettering = signs.build('market-prop-lettering')
  const letteringSlot = new THREE.Group(); letteringSlot.name = 'market-lettering'; if (lettering) letteringSlot.add(lettering); group.add(letteringSlot)
  // landmark anchors from the data (named empties)
  const anchors = new THREE.Group(); anchors.name = 'market-landmark-anchors'
  for (const [id, pos] of Object.entries(layout?.landmarksUnits ?? {})) { const a = new THREE.Group(); a.name = `market-landmark-${id}`; a.position.set(pos[0], 0, pos[1]); anchors.add(a) }
  group.add(anchors)
  Object.assign(group.userData, { marketProps: props, sellingStalls: selling, lampMesh, steamMesh, lettering, roofFade: { entries: roofFade, lastT: NaN } })
  return group
}

const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion(), _c = new THREE.Color()
const LAMP_OFF = new THREE.Color('#3A3430')
// Roof fade (plan §10-4): Rosari's screen band (the 45° camera looks north, so a point at height y covers ground s = z − y) is
// [z − ROSARI_SCREEN_H, z] × [x ± ROSARI_SCREEN_HALF_W]. A roof whose band covers more than FADE_ON of it dithers down to
// FADE_ALPHA, back up when the cover drops under FADE_OFF (hysteresis: no flicker at the edge); alpha eases at FADE_RATE / s.
// The cart body (2026-12-10) uses the same rule on its own band and slot, but only while Rosari's feet are north of the body's
// front (bodyBand.zMax − bodyFrontGap): standing on the apron in front of a stall she is drawn over it, so nothing fades.
export const MARKET_ROOF_FADE = Object.freeze({ alpha: 0.4, on: 0.25, off: 0.12, rate: 7, rosariH: 0.95, rosariHalfW: 0.22, bodyFrontGap: 0.1 })
function fadeEntry(id, slot, band, bodySlot, bodyBand) {
  return { id, slot, band, a: 1, on: false, ...(bodyBand ? { bodySlot, bodyBand, ba: 1, bon: false } : {}) }
}
function stepFadeAlpha(a, on, reducedMotion, dt) {
  const F = MARKET_ROOF_FADE, target = on ? F.alpha : 1
  const next = reducedMotion ? target : a + (target - a) * Math.min(1, dt * F.rate)
  return Math.abs(next - target) < 0.004 ? target : next
}
function stepRoofFade(fade, time, reducedMotion) {
  const F = MARKET_ROOF_FADE, list = fade.entries, alpha = marketRoofAlpha()
  const dt = Number.isFinite(fade.lastT) ? Math.min(0.1, Math.max(0, time - fade.lastT)) : 0
  fade.lastT = time
  const px = playerPos.x, pz = playerPos.z
  for (let i = 0; i < list.length; i++) {
    const e = list[i], b = e.band
    const cover = px + F.rosariHalfW > b.x0 && px - F.rosariHalfW < b.x1 ? Math.min(pz, b.s1) - Math.max(pz - F.rosariH, b.s0) : 0
    if (e.on) { if (cover < F.off) e.on = false } else if (cover > F.on) e.on = true
    e.a = stepFadeAlpha(e.a, e.on, reducedMotion, dt)
    alpha[e.slot] = e.a
    const bb = e.bodyBand
    if (!bb) continue
    const behind = pz < bb.zMax - F.bodyFrontGap && px + F.rosariHalfW > bb.x0 && px - F.rosariHalfW < bb.x1
    const bodyCover = behind ? Math.min(pz, bb.s1) - Math.max(pz - F.rosariH, bb.s0) : 0
    if (e.bon) { if (bodyCover < F.off) e.bon = false } else if (bodyCover > F.on) e.bon = true
    e.ba = stepFadeAlpha(e.ba, e.bon, reducedMotion, dt)
    alpha[e.bodySlot] = e.ba
  }
}
// Per-frame effects: selling-stall lamps breathe (1 s), steam rises (per source; a stall's steam can be switched off by
// phase B with setMarketStallSteam), roofs fade when Rosari is behind them. Reduced motion: lamps steady, steam hidden, roof
// fade instant. Nothing here allocates.
export function animateMarketProps(group, time, reducedMotion = false) {
  const lamps = group?.userData.lampMesh, steam = group?.userData.steamMesh
  if (group?.userData.roofFade) stepRoofFade(group.userData.roofFade, time, reducedMotion)
  if (lamps) {
    const k = reducedMotion ? 1 : 0.75 + 0.25 * Math.sin(time * Math.PI * 2)
    const entries = lamps.userData.entries
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]
      if (!e.breathe) continue
      lamps.setColorAt(i, e.off ? _c.copy(LAMP_OFF) : _c.copy(e.rgb).multiplyScalar(k * (e.bright ? 2 : 1)))
    }
    if (lamps.instanceColor) lamps.instanceColor.needsUpdate = true
  }
  if (steam) {
    steam.visible = !reducedMotion
    if (reducedMotion) return
    let k = 0
    const sources = steam.userData.sources
    for (let si = 0; si < sources.length; si++) {
      const src = sources[si]
      for (let i = 0; i < STEAM_PER_SOURCE; i++) {
        const u = ((time * src.speed) + i / STEAM_PER_SOURCE + src.phase) % 1
        const sway = Math.sin(time * 1.7 + i * 2.1 + src.phase * 6) * 0.06
        _p.set(src.p[0] + sway + u * src.drift[0], src.p[1] + u * src.rise, src.p[2] + u * src.drift[2])
        const grow = src.off ? 0 : src.size * (0.45 + u * 1.25) * (u < 0.75 ? 1 : Math.max(0, (1 - u) / 0.25))
        _s.set(grow, grow * 0.85, grow)
        steam.setMatrixAt(k++, _m.compose(_p, _q, _s))
      }
    }
    steam.instanceMatrix.needsUpdate = true
  }
}
// Phase B hooks (visual only): lamp off/bright and steam off for a selling stall.
export function setMarketStallLamp(group, stallId, { off = false, bright = false } = {}) {
  const stall = group?.userData.sellingStalls?.[stallId]; const e = stall && group.userData.lampMesh.userData.entries[stall.userData.lampIndex]
  if (!e) return false
  e.off = off; e.bright = bright
  return true
}
export function setMarketStallSteam(group, stallId, on) {
  const sources = group?.userData.steamMesh?.userData.sources ?? []
  let n = 0
  for (const s of sources) if (s.stallId === stallId) { s.off = !on; n++ }
  return n > 0
}

export function marketPropTriangles(group) {
  let t = 0
  group?.traverse((o) => { if (o.isMesh) t += o.isInstancedMesh ? triCount(o.geometry) * o.count : triCount(o.geometry) })
  return t
}

export function disposeMarketProps(group) {
  group?.traverse((node) => {
    if (node.userData.schoolyardOwnedGeometry || node.isSkinnedMesh || node.isInstancedMesh) node.geometry?.dispose()
    if (node.isSkinnedMesh) node.skeleton?.dispose?.()
  })
  group?.userData.lampMesh?.material.dispose()
  marketRoofAlpha().fill(1) // the shell material is shared: no roof stays faded for the next board
  group?.userData.steamMesh?.material.dispose()
  group?.userData.marketProps?.popMachine?.userData.popDrum?.userData.popDrumMaterial?.dispose()
}
