import * as THREE from 'three'
import { getToonGradient } from '../../lib/toon.js'
import { createPropBuilder } from './schoolyardProps.js'
import { createSignQuadBuilder } from './villageSigns.js'

// Stage 7 「학교 앞 마을」 hand-built props (2026-11-29, phase A). Same recipe as Stage 6 (schoolyardProps.js):
// each prop is ONE merged vertex-coloured toon mesh + ONE merged inverted-hull outline, so a prop costs two draw
// calls however many parts it has; all shop/school/sign lettering is one extra mesh (villageSigns.js atlas) and
// the traffic lamps three tiny meshes (one per colour, so a lamp can be lit). Visual only: colliders come from
// the stage data (layout.obstacles → stageObjectPlacements 'expansionObstacle'); nothing here adds one.
//
// Every prop is a named child group (swap-friendly) with a kind:
//   'obstacle' — drawn inside its layout.obstacles collider rectangle (userData.obstacleId)
//   'outside'  — stands entirely beyond the arena (|x| > halfX or |z| > halfZ): school wall/gate, shop buildings
//   'edge'     — inside the arena only in the edge strip |x| ≥ halfX − EDGE_STRIP (beyond the player's reach,
//                 |x| ≤ halfX − 2) or overhead (y ≥ OVERHEAD_Y): traffic lights, utility pole, awnings, stools
//   'passable' — small decor without a collider inside its declared footprint, or overhead roofs/canopies
export const VILLAGE_EDGE_STRIP = 0.8
export const VILLAGE_OVERHEAD_Y = 2.0
// Child order = Studio part order (append only).
export const VILLAGE_PROP_IDS = Object.freeze([
  'schoolGate', 'trafficLights', 'stationeryShop', 'snackBar', 'convenienceStore', 'fillerShops', 'utilityPole',
  'busStopBench', 'busStopRoof', 'planterWest', 'planterEast', 'gachaNorth', 'gachaSouth', 'slide',
  'parasolTable', 'parasolCanopy', 'jungleGym', 'sandwichBoards', 'snackStools', 'storeDisplay',
])
export const VILLAGE_PROP_KINDS = Object.freeze({
  schoolGate: 'outside', trafficLights: 'edge', stationeryShop: 'edge', snackBar: 'edge', convenienceStore: 'edge',
  fillerShops: 'outside', utilityPole: 'edge', busStopBench: 'obstacle', busStopRoof: 'passable',
  planterWest: 'obstacle', planterEast: 'obstacle', gachaNorth: 'obstacle', gachaSouth: 'obstacle', slide: 'obstacle',
  parasolTable: 'obstacle', parasolCanopy: 'passable', jungleGym: 'passable', sandwichBoards: 'passable',
  snackStools: 'edge', storeDisplay: 'edge',
})
// Obstacle prop → layout.obstacles id.
export const VILLAGE_OBSTACLE_PROPS = Object.freeze({
  planterWest: 'exp_s7_planter_west', planterEast: 'exp_s7_planter_east', gachaNorth: 'exp_s7_gacha_north',
  gachaSouth: 'exp_s7_gacha_south', busStopBench: 'exp_s7_bus_stop_bench', slide: 'exp_s7_playground_slide',
  parasolTable: 'exp_s7_parasol_table',
})
// Landmark (layout.landmarksUnits key) → the prop that draws it. exitBike is the parked Nikuo bike
// (villageExitBike.jsx, a React sibling of the floor group); its anchor is published here.
export const VILLAGE_LANDMARK_PROPS = Object.freeze({
  schoolGate: 'schoolGate', schoolZoneCrosswalk: 'ground:paint-white', trafficLightWest: 'trafficLights',
  trafficLightEast: 'trafficLights', stationeryShop: 'stationeryShop', snackBar: 'snackBar',
  villageCrosswalk: 'ground:paint-white', utilityPole: 'utilityPole', playground: 'slide',
  convenienceStore: 'convenienceStore', busStopShelter: 'busStopRoof', exitBike: 'bike',
})

export const VILLAGE_PROP_COLORS = Object.freeze({
  wall: '#DCD2C0', wallCap: '#B3A898', brick: '#B5644E', brickCap: '#8E4A3A', gate: '#3E5B4A', board: '#EDE6D2',
  pole: '#A3A8AD', poleDark: '#6E747A', signal: '#F2C230', visor: '#2F3338', triangle: '#F2C230', triangleRim: '#D2302A', plate: '#FFFFFF',
  stationeryWall: '#F3E6C6', stationeryTrim: '#2F6DB5', awningA: '#F28C28', awningB: '#FFF6E6',
  snackWall: '#EBD3BF', snackTrim: '#D2452F', academyWall: '#D9DFE6', redAwning: '#D2452F',
  storeWall: '#F4F6F8', storeBand: '#1E9C8A', glass: '#9FD3E6', warmGlass: '#F7D08A', door: '#6B4F3A', roof: '#8A7D72', parapet: '#B5A99C',
  houseA: '#E6D8B8', houseB: '#CFE0C8', houseRoof: '#9C5A48',
  concrete: '#BDB7AD', soil: '#5A4636', trunk: '#7A5A3C', leaf: '#5DAA4F', leafDark: '#4A8E40',
  gachaRed: '#E04B4B', gachaBlue: '#3D7BD9', dome: '#E4F2F6', coin: '#C9CDD1',
  slideFrame: '#3D7BD9', slideChute: '#F2C94C', slideDeck: '#E04B4B',
  gymPost: '#E04B4B', gymX: '#F2C94C', gymZ: '#4C7FB8',
  bench: '#A57A4F', shelterPost: '#8C9399', shelterGlass: '#BFE3EE', shelterRoof: '#2F6DB5',
  parasolA: '#E05A4B', table: '#F4F6F8', stoolRed: '#E04B4B', stoolBlue: '#3D7BD9',
  insulator: '#EDEDED', transformer: '#8C9399', wire: '#2B2B2B', goods: ['#F2C94C', '#E04B4B', '#3D7BD9', '#5DAA4F', '#FFFFFF'],
})
export const VILLAGE_TRAFFIC_LAMP_COLORS = Object.freeze({ red: '#FF3B30', yellow: '#FFC21A', green: '#2FD36B' })

// ── helpers ──
function trackedBuilder() {
  const b = createPropBuilder()
  let parts = 0
  const wrap = (fn) => (...args) => { parts++; return fn(...args) }
  return { box: wrap(b.box), cyl: wrap(b.cyl), ball: wrap(b.ball), bar: wrap(b.bar), build: (name) => { const g = b.build(name); g.userData.villageParts = parts; return g } }
}

// ── ① School wall, closed iron gate, name board (beyond the top edge) ──
function buildSchoolGate(halfZ, signs, C) {
  const b = trackedBuilder(), wz = -halfZ - 0.6, H = 1.7, gateHalf = 2.4
  for (const side of [-1, 1]) {
    // wall from the gate pillar out past the screen edge, with piers every 3u
    const x0 = gateHalf + 0.35, x1 = 21
    b.box([x1 - x0, H, 0.3], [side * (x0 + x1) / 2, H / 2, wz], C.wall)
    b.box([x1 - x0, 0.1, 0.42], [side * (x0 + x1) / 2, H + 0.05, wz], C.wallCap)
    for (let x = x0 + 3; x < x1; x += 3) b.box([0.42, H + 0.25, 0.42], [side * x, (H + 0.25) / 2, wz], C.wallCap)
    // brick gate pillars + caps
    b.box([0.7, 2.5, 0.7], [side * gateHalf, 1.25, wz], C.brick)
    b.box([0.84, 0.16, 0.84], [side * gateHalf, 2.58, wz], C.brickCap)
    b.ball(0.2, [side * gateHalf, 2.8, wz], C.brickCap)
    // closed iron gate leaf (bars + rails)
    for (let i = 0; i < 8; i++) b.box([0.06, 1.8, 0.06], [side * (0.14 + i * 0.27), 0.95, wz], C.gate, { t: 0.02 })
    for (const y of [0.25, 1.0, 1.75]) b.box([gateHalf - 0.35, 0.07, 0.07], [side * (gateHalf - 0.35) / 2, y, wz], C.gate, { t: 0.02 })
  }
  // name board on the wall right of the gate (+ emblem disc on the left)
  b.box([4.6, 1.25, 0.1], [5.2, 1.05, wz + 0.2], C.brickCap)
  b.box([4.4, 1.1, 0.06], [5.2, 1.05, wz + 0.26], C.board, { outline: false })
  signs.facingCamera('school', 5.2, 1.05, wz + 0.3, 4.3)
  b.cyl(0.55, 0.55, 0.08, [-5.2, 1.05, wz + 0.22], C.board, { axis: [0, 0, 1], seg: 12 })
  b.cyl(0.32, 0.32, 0.1, [-5.2, 1.05, wz + 0.24], '#2F6DB5', { axis: [0, 0, 1], seg: 12, outline: false })
  return b.build('village-prop-schoolGate')
}

// ── ② School-zone traffic lights (pole + arm over road A + yellow housing) and the 어린이 보호구역 sign ──
function buildTrafficLights(anchors, signs, C, lamps) {
  const b = trackedBuilder()
  for (const [x, z] of anchors) {
    const side = Math.sign(x), armTip = x - side * 2.4, y = 3.25
    b.cyl(0.08, 0.1, 3.5, [x, 1.75, z], C.pole, { seg: 8 })
    b.bar([x, y, z], [armTip, y, z], 0.09, C.pole)
    b.box([1.0, 0.36, 0.32], [armTip + side * 0.35, y, z], C.signal)
    for (let i = 0; i < 3; i++) {
      const lx = armTip + side * 0.35 + (i - 1) * 0.3
      b.box([0.26, 0.06, 0.16], [lx, y + 0.17, z + 0.22], C.visor, { t: 0.015 })
      lamps[['red', 'yellow', 'green'][i]].push([lx, y, z + 0.17])
    }
    // pedestrian signal box on the pole + school-zone plate + child-crossing triangle
    b.box([0.26, 0.55, 0.22], [x, 2.2, z + 0.14], C.visor)
    lamps.red.push([x, 2.33, z + 0.26]); lamps.green.push([x, 2.07, z + 0.26])
    b.box([1.7, 0.46, 0.06], [x + side * 0.8, 1.45, z + 0.12], C.triangleRim)
    signs.facingCamera('zoneSign', x + side * 0.8, 1.45, z + 0.16, 1.66)
    b.cyl(0.42, 0.42, 0.05, [x, 2.85, z + 0.13], C.triangleRim, { axis: [0, 0, 1], seg: 3 })
    b.cyl(0.33, 0.33, 0.06, [x, 2.85, z + 0.15], C.triangle, { axis: [0, 0, 1], seg: 3, outline: false })
  }
  return b.build('village-prop-trafficLights')
}
function buildTrafficLamps(lamps) {
  const group = new THREE.Group(); group.name = 'village-traffic-lamps'
  const meshes = {}
  for (const [key, list] of Object.entries(lamps)) {
    const geos = list.map(([x, y, z]) => new THREE.SphereGeometry(0.1, 10, 6).translate(x, y, z))
    if (!geos.length) continue
    const geometry = geos.length === 1 ? geos[0] : mergeList(geos)
    const color = VILLAGE_TRAFFIC_LAMP_COLORS[key]
    const material = new THREE.MeshToonMaterial({ color, gradientMap: getToonGradient(), emissive: color, emissiveIntensity: key === 'green' ? 1 : 0.08 })
    material.name = `village-traffic-lamp-${key}`; material.toneMapped = false
    const mesh = new THREE.Mesh(geometry, material); mesh.name = `village-traffic-lamp-${key}`
    mesh.userData.schoolyardOwnedGeometry = true; mesh.userData.schoolyardOwnedMaterial = true; mesh.userData.studioNonTunable = true
    group.add(mesh); meshes[key] = mesh
  }
  group.userData.lampMeshes = meshes
  return group
}
function mergeList(geos) {
  const pos = [], nor = [], idx = []
  for (const g of geos) {
    const base = pos.length / 3
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array)
    for (const i of g.index.array) idx.push(base + i)
    g.dispose()
  }
  const out = new THREE.BufferGeometry()
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setIndex(idx)
  return out
}

// Shop building on one side of the alley: body beyond the arena, facade facing the arena (side = −1 west / +1 east).
function shopBody(b, side, { z0, z1, h, wall, trim, halfX }) {
  const face = halfX + 0.54, depth = 5.2, cx = side * (face + depth / 2), cz = (z0 + z1) / 2, len = z1 - z0
  b.box([depth, h, len], [cx, h / 2, cz], wall)
  b.box([depth + 0.2, 0.2, len + 0.2], [cx, h + 0.1, cz], C_PARAPET)
  // plinth stripe: 0.01 longer than the wall at each end (its end faces were coplanar with the shop's end walls) and
  // its arena face 0.015 in front of the doors / shop glass (all three sat at face − 0.02 and flickered at the door foot)
  b.box([0.1, 0.22, len + 0.02], [side * (face + 0.015), 0.11, cz], trim, { outline: false })
  return { face, cx, cz, len }
}
const C_PARAPET = '#B5A99C'
function awning(b, side, face, z0, z1, colors, valance) {
  // striped awning sloping down towards the arena from the facade (lowest edge stays ≥ 2.0 except the valance)
  const n = Math.max(4, Math.round((z1 - z0) / 0.55)), w = (z1 - z0) / n, run = 1.25
  for (let i = 0; i < n; i++) b.box([run, 0.06, w], [side * (face - run / 2 + 0.05), 2.42, z0 + (i + 0.5) * w], colors[i % 2], { r: [0, 0, side * 0.28], t: 0.02 })
  b.box([0.05, 0.24, z1 - z0], [side * (face - run + 0.08), 2.12, (z0 + z1) / 2], valance, { t: 0.02 })
}

// Vertical banner sign (세로 간판) standing in the edge strip in front of the facade, facing the camera (+z).
// The game canvas is portrait on every device (desktop too), so the visible half-width is only 2.4–4.2u and the
// camera never frames past |x| = halfX: the shop bodies at |x| ≥ 9.9 never show — this banner, the awning,
// the goods and the coloured pavers are what identify each shop on screen.
function verticalBanner(b, signs, id, side, halfX, z, y, color, face) {
  const x = side * (halfX - 0.36), h = 2.6, w = h / 4
  b.box([w + 0.08, h + 0.08, 0.08], [x, y, z], color)
  b.box([0.06, 0.06, 0.06], [x, y + h / 2 + 0.05, z], color, { t: 0.015 })
  b.bar([x + side * (w / 2), y + h / 2 - 0.2, z], [side * (face + 0.02), y + h / 2 - 0.2, z], 0.06, '#6E747A', { t: 0.015 })
  b.bar([x + side * (w / 2), y - h / 2 + 0.25, z], [side * (face + 0.02), y - h / 2 + 0.25, z], 0.06, '#6E747A', { t: 0.015 })
  signs.verticalFacingCamera(id, x, y, z + 0.05, h)
}

// ── ③ 문방구 (west, z −8.4…−1.6): building, shop windows, awning, facade sign, end-wall sign, display rack ──
function buildStationery(halfX, signs, C) {
  const b = trackedBuilder(), side = -1, z0 = -8.4, z1 = -1.6
  const { face, cx } = shopBody(b, side, { z0, z1, h: 3.3, wall: C.stationeryWall, trim: C.stationeryTrim, halfX })
  // window head trim 0.005 in front of the glass (both faces sat at face − 0.02 where they overlap)
  for (const z of [-6.7, -3.3]) { b.box([0.08, 1.35, 2.1], [side * (face + 0.02), 1.15, z], C.glass); b.box([0.1, 0.1, 2.2], [side * (face + 0.025), 1.86, z], C.stationeryTrim) }
  b.box([0.08, 1.95, 0.95], [side * (face + 0.02), 0.98, -5], C.door)
  awning(b, side, face, z0 + 0.3, z1 - 0.3, [C.awningA, C.awningB], C.awningA)
  // facade sign above the awning (reads from the arena / desktop camera). Its letters reach the parapet band
  // (y ≥ 3.3), whose front face is at face − 0.1: board and letters sit 0.03 further out so the letters are not
  // coplanar with the parapet (they flickered there).
  b.box([0.1, 0.92, 3.7], [side * (face - 0.07), 2.98, -5], C.stationeryTrim)
  signs.facingSide('stationery', -side, side * (face - 0.13), 2.98, -5, 3.6)
  // end wall facing the camera: big sign
  b.box([4.6, 1.2, 0.1], [cx, 2.45, z1 + 0.05], '#F2C94C')
  signs.facingCamera('stationery', cx, 2.45, z1 + 0.11, 4.5)
  // display rack under the awning (toys/notebooks), inside the edge strip
  b.box([0.34, 0.95, 2.3], [side * (halfX + 0.1), 0.48, -3.1], C.stationeryTrim)
  for (let i = 0; i < 8; i++) b.box([0.22, 0.2, 0.22], [side * (halfX + 0.05), 1.05 + (i % 2) * 0.02, -4.05 + i * 0.27], C.goods[i % C.goods.length], { t: 0.015 })
  signs.facingCamera('stationerySub', cx, 3.55, z1 + 0.11, 3.0)
  b.box([3.1, 0.78, 0.08], [cx, 3.55, z1 + 0.05], '#FFE27A')
  // banners 0.03 nearer the camera than before: at z1 − 0.25 the banner's outline hull back sat 0.004 in front of the last
  // awning slat's end face and the seam where banner meets awning flickered (phone, 12-11)
  verticalBanner(b, signs, 'stationeryV', side, halfX, z1 - 0.22, 2.45, C.stationeryTrim, face)
  return b.build('village-prop-stationeryShop')
}

// ── ③ 분식집 + 2nd-floor 수학학원 (east, z −8.4…−1.6) ──
function buildSnackBar(halfX, signs, C) {
  const b = trackedBuilder(), side = 1, z0 = -8.4, z1 = -1.6
  const { face, cx } = shopBody(b, side, { z0, z1, h: 5.6, wall: C.snackWall, trim: C.snackTrim, halfX })
  // 2nd-floor box tops out 0.02 under the wall top (5.6): equal tops were coplanar under the parapet
  b.box([5.22, 2.38, 6.82], [cx, 4.39, (z0 + z1) / 2], C.academyWall)
  for (const z of [-6.9, -3.1]) b.box([0.08, 1.3, 1.9], [side * (face + 0.02), 1.15, z], C.warmGlass)
  b.box([0.08, 1.95, 1.0], [side * (face + 0.02), 0.98, -5], C.door)
  for (const z of [-7.2, -5.6, -4.0, -2.4]) b.box([0.08, 0.8, 0.9], [side * (face + 0.02), 4.3, z], C.glass)
  awning(b, side, face, z0 + 0.3, z1 - 0.3, [C.redAwning, C.awningB], C.redAwning)
  b.box([0.1, 0.92, 3.7], [side * (face - 0.04), 2.98, -5], C.snackTrim)
  signs.facingSide('snack', -side, side * (face - 0.1), 2.98, -5, 3.6)
  b.box([0.1, 0.62, 2.6], [side * (face - 0.04), 5.05, -5], '#1F3557')
  signs.facingSide('academy', -side, side * (face - 0.1), 5.05, -5, 2.4)
  b.box([4.6, 1.2, 0.1], [cx, 2.45, z1 + 0.05], C.snackTrim)
  signs.facingCamera('snackSub', cx, 2.45, z1 + 0.11, 4.5)
  b.box([4.0, 1.04, 0.1], [cx, 4.4, z1 + 0.05], '#1F3557')
  signs.facingCamera('academy', cx, 4.4, z1 + 0.11, 3.9)
  verticalBanner(b, signs, 'snackV', side, halfX, z1 - 0.22, 2.45, C.snackTrim, face)
  verticalBanner(b, signs, 'academyV', side, halfX, z0 + 0.25, 2.9, '#1F3557', face)
  return b.build('village-prop-snackBar')
}

// ── ⑤ 편의점 (east, z 8.2…15.2): white box, teal band, glass front, signs. Vending machine (8.55, 10) stays clear ──
function buildConvenienceStore(halfX, signs, C) {
  const b = trackedBuilder(), side = 1, z0 = 8.2, z1 = 15.2
  const { face, cx } = shopBody(b, side, { z0, z1, h: 3.3, wall: C.storeWall, trim: C.storeBand, halfX })
  b.box([0.1, 0.5, z1 - z0 + 0.02], [side * (face - 0.02), 2.75, (z0 + z1) / 2], C.storeBand) // ends 0.01 past the end walls
  for (const z of [9.6, 11.4, 13.2]) b.box([0.08, 1.7, 1.6], [side * (face + 0.02), 1.1, z], C.glass)
  b.box([0.08, 1.95, 0.95], [side * (face + 0.02), 0.98, 14.5], C.door)
  b.box([0.1, 0.92, 3.7], [side * (face - 0.08), 2.75, 12.1], C.storeBand)
  signs.facingSide('store', -side, side * (face - 0.14), 2.75, 12.1, 3.6)
  b.box([4.6, 1.2, 0.1], [cx, 2.4, z1 + 0.05], C.storeBand)
  signs.facingCamera('store', cx, 2.4, z1 + 0.11, 4.5)
  verticalBanner(b, signs, 'storeV', side, halfX, z0 + 0.35, 2.3, C.storeBand, face)
  return b.build('village-prop-convenienceStore')
}

// Plain neighbour buildings so the side streets are not empty (beyond the arena).
function buildFillerShops(halfX, C) {
  const b = trackedBuilder(), face = halfX + 0.54
  for (const [side, z0, z1, h, wall] of [[-1, -0.9, 2.3, 2.8, C.houseA], [1, -0.9, 2.3, 3.4, C.houseB]]) {
    const cx = side * (face + 2.6), cz = (z0 + z1) / 2
    b.box([5.2, h, z1 - z0], [cx, h / 2, cz], wall)
    b.box([5.4, 0.22, z1 - z0 + 0.2], [cx, h + 0.11, cz], C.houseRoof)
    b.box([0.08, 1.1, 1.4], [side * (face + 0.02), 1.3, cz], C.glass)
  }
  return b.build('village-prop-fillerShops')
}

// ── ④ Utility pole by road B (edge strip) ──
function buildUtilityPole([x, z], C) {
  const b = trackedBuilder(), out = Math.sign(x)
  // 4.8u tall: near the camera a taller pole leans far into the screen (perspective) and hides the 문방구 corner.
  b.cyl(0.11, 0.15, 4.8, [x, 2.4, z], C.concrete, { seg: 8 })
  b.box([0.1, 0.1, 1.3], [x, 4.45, z], C.poleDark)
  for (const dz of [-0.5, -0.17, 0.17, 0.5]) b.cyl(0.04, 0.05, 0.14, [x, 4.57, z + dz], C.insulator, { seg: 6, t: 0.015 })
  b.cyl(0.2, 0.2, 0.55, [x + out * 0.27, 3.7, z], C.transformer, { seg: 8 })
  for (const dz of [-0.5, 0.5]) b.bar([x, 4.6, z + dz], [x + out * 7, 4.4, z + dz], 0.025, C.wire, { t: 0.01 })
  b.box([0.04, 0.5, 0.3], [x - out * 0.13, 1.6, z], '#F2C94C', { t: 0.015 }) // pole number plate
  return b.build('village-prop-utilityPole')
}

// ── ⑤ Bus stop: bench + back posts/glass inside the bench collider; roof above (passable) ──
function buildBusStopBench(o, C) {
  const b = trackedBuilder(), { xUnits: x, zUnits: z, halfXUnits: hx, halfZUnits: hz } = o
  const back = z + hz - 0.05
  b.box([hx * 2 - 0.2, 0.08, 0.42], [x, 0.45, z - 0.05], C.bench)
  b.box([hx * 2 - 0.2, 0.34, 0.06], [x, 0.74, back - 0.1], C.bench)
  for (const dx of [-hx + 0.3, hx - 0.3]) b.box([0.08, 0.45, 0.36], [x + dx, 0.22, z - 0.05], C.shelterPost)
  for (const dx of [-hx + 0.06, hx - 0.06]) b.box([0.1, 2.4, 0.1], [x + dx, 1.2, back], C.shelterPost)
  b.box([hx * 2 - 0.24, 1.5, 0.04], [x, 1.2, back], C.shelterGlass, { t: 0.015 })
  return b.build('village-prop-busStopBench')
}
function buildBusStopRoof(o, signs, C) {
  const b = trackedBuilder(), { xUnits: x, zUnits: z, halfXUnits: hx, halfZUnits: hz } = o
  // Shallow roof (1.1u): near the bottom of the screen an overhead roof hides what is under it.
  b.box([hx * 2 + 0.4, 0.1, 1.1], [x, 2.45, z + 0.1], C.shelterRoof)
  b.box([hx * 2 + 0.46, 0.06, 0.08], [x, 2.38, z - 0.44], '#F4F6F8', { t: 0.015 })
  b.box([1.7, 0.46, 0.06], [x, 2.78, z + hz + 0.25], C.shelterRoof)
  signs.facingCamera('busStop', x, 2.78, z + hz + 0.29, 1.62)
  return b.build('village-prop-busStopRoof')
}

// ── Obstacles inside the arena: planters, gacha machines, slide, parasol table ──
function buildPlanter(o, C) {
  const b = trackedBuilder(), { xUnits: x, zUnits: z, halfXUnits: hx, halfZUnits: hz } = o
  b.box([hx * 2, 0.5, hz * 2], [x, 0.25, z], C.concrete)
  b.box([hx * 2 - 0.16, 0.05, hz * 2 - 0.16], [x, 0.52, z], C.soil, { outline: false })
  b.cyl(0.07, 0.09, 1.3, [x, 1.15, z], C.trunk, { seg: 6 })
  b.ball(Math.min(hx, hz) - 0.06, [x, 1.85, z], C.leaf, { scale: [1, 0.85, 1] })
  b.ball(Math.min(hx, hz) - 0.22, [x + 0.12, 2.3, z - 0.08], C.leafDark)
  return b.build(`village-prop-planter-${x < 0 ? 'west' : 'east'}`)
}
function buildGacha(o, color, C) {
  const b = trackedBuilder(), { xUnits: x, zUnits: z, halfXUnits: hx, halfZUnits: hz } = o, face = Math.sign(-x) // faces the alley
  b.box([hx * 2 - 0.04, 0.66, hz * 2 - 0.04], [x, 0.33, z], color)
  b.box([hx * 2 - 0.1, 0.08, hz * 2 - 0.1], [x, 0.7, z], C.coin)
  b.ball(hx - 0.07, [x, 1.03, z], C.dome, { scale: [1, 0.92, 1] })
  for (let i = 0; i < 5; i++) b.ball(0.07, [x + Math.cos(i * 1.3) * 0.12, 0.86 + (i % 2) * 0.08, z + Math.sin(i * 1.3) * 0.12 + 0.02], C.goods[i], { t: 0.012 })
  b.cyl(0.13, 0.13, 0.08, [x, 1.36, z], color, { seg: 8 })
  // coin plate and knob stand 0.01 proud of the body side (hx − 0.02); flush, they flickered against it
  b.box([0.04, 0.22, 0.3], [x + face * (hx - 0.03), 0.48, z], C.coin, { t: 0.015 })
  b.cyl(0.07, 0.07, 0.06, [x + face * (hx - 0.04), 0.3, z], '#2B2B2B', { axis: [face, 0, 0], seg: 8, t: 0.015 })
  return b.build(`village-prop-gacha-${z < -5 ? 'north' : 'south'}`)
}
function buildSlide(o, C) {
  const b = trackedBuilder(), { xUnits: x, zUnits: z, halfXUnits: hx, halfZUnits: hz } = o
  const zN = z - hz, deck0 = zN + 0.45, deck1 = deck0 + 0.8, H = 1.3, px = hx - 0.1
  for (const dx of [-px, px]) for (const dz of [deck0, deck1]) b.box([0.12, H + 0.6, 0.12], [x + dx, (H + 0.6) / 2, dz], C.slideFrame)
  // deck 0.01 proud of the posts' outer faces on every side (same size, the blue deck and red posts flickered)
  b.box([px * 2 + 0.14, 0.1, deck1 - deck0 + 0.14], [x, H, (deck0 + deck1) / 2], C.slideDeck)
  for (const dx of [-px, px]) b.box([0.06, 0.06, deck1 - deck0], [x + dx, H + 0.55, (deck0 + deck1) / 2], C.slideFrame, { t: 0.02 })
  b.box([px * 2 + 0.1, 0.12, deck1 - deck0 + 0.3], [x, H + 0.66, (deck0 + deck1) / 2], C.slideDeck) // little roof
  // ladder on the north side
  for (const dx of [-0.25, 0.25]) b.bar([x + dx, 0, zN + 0.06], [x + dx, H, deck0], 0.06, C.slideFrame, { t: 0.02 })
  for (let i = 1; i < 4; i++) { const t = i / 4; b.box([0.5, 0.05, 0.05], [x, H * t, zN + 0.06 + (deck0 - zN - 0.06) * t], C.slideFrame, { t: 0.015 }) }
  // chute down to the south end, with side rails
  const a = [x, H, deck1], e = [x, 0.18, z + hz - 0.12]
  const len = Math.hypot(e[2] - a[2], e[1] - a[1]), ang = Math.atan2(a[1] - e[1], e[2] - a[2])
  b.box([0.62, 0.05, len], [x, (a[1] + e[1]) / 2, (a[2] + e[2]) / 2], C.slideChute, { r: [ang, 0, 0] })
  for (const dx of [-0.31, 0.31]) b.box([0.05, 0.14, len], [x + dx, (a[1] + e[1]) / 2 + 0.07, (a[2] + e[2]) / 2], C.slideFrame, { r: [ang, 0, 0], t: 0.02 })
  return b.build('village-prop-slide')
}
function buildParasolTable(o, C) {
  const b = trackedBuilder(), { xUnits: x, zUnits: z, halfXUnits: hx } = o
  b.cyl(hx - 0.06, hx - 0.06, 0.05, [x, 0.74, z], C.table, { seg: 12 })
  b.cyl(0.04, 0.06, 0.72, [x, 0.36, z], C.poleDark, { seg: 6 })
  b.cyl(0.025, 0.025, 1.3, [x, 1.4, z], C.poleDark, { seg: 6, t: 0.015 })
  for (const [dx, dz, c] of [[-0.3, 0.28, C.stoolRed], [0.3, -0.28, C.stoolBlue]]) b.cyl(0.13, 0.15, 0.42, [x + dx, 0.21, z + dz], c, { seg: 8 })
  return b.build('village-prop-parasolTable')
}
function buildParasolCanopy(o, C) {
  const b = trackedBuilder(), { xUnits: x, zUnits: z } = o
  b.cyl(0, 1.05, 0.42, [x, 2.32, z], C.parasolA, { seg: 8 })
  b.ball(0.07, [x, 2.58, z], C.table)
  return b.build('village-prop-parasolCanopy')
}

// ── Passable decor ──
export function getVillagePassableFootprints() {
  return {
    jungleGym: [{ x: -4.4, z: 14.2, hx: 0.85, hz: 0.85 }],
    sandwichBoards: [{ x: -2.5, z: -6.6, hx: 0.5, hz: 0.42 }, { x: 2.5, z: -6.6, hx: 0.5, hz: 0.42 }],
  }
}
function buildJungleGym({ x, z, hx }, C) {
  const b = trackedBuilder(), s = hx - 0.1, H = 1.5
  for (const dx of [-s, s]) for (const dz of [-s, s]) b.box([0.09, H, 0.09], [x + dx, H / 2, z + dz], C.gymPost)
  for (const y of [0.55, 1.05, H]) {
    for (const dz of [-s, s]) b.box([s * 2, 0.06, 0.06], [x, y, z + dz], C.gymX, { t: 0.02 })
    // z bars 0.066 tall: at each corner they cross the x bars, and equal 0.06 bars shared their top/bottom faces
    for (const dx of [-s, s]) b.box([0.06, 0.066, s * 2], [x + dx, y, z], C.gymZ, { t: 0.02 })
  }
  for (let i = -1; i <= 1; i++) b.box([0.05, 0.05, s * 2], [x + i * s * 0.5, H, z], C.gymZ, { t: 0.02 })
  return b.build('village-prop-jungleGym')
}
function buildSandwichBoards(list, signs, C) {
  const b = trackedBuilder()
  list.forEach(({ x, z }, i) => {
    const [id, rim] = i === 0 ? ['aboardStationery', C.stationeryTrim] : ['aboardSnack', C.snackTrim]
    for (const s of [-1, 1]) b.box([0.92, 0.82, 0.04], [x, 0.42, z + s * 0.12], rim, { r: [-s * 0.28, 0, 0], t: 0.02 })
    // white face 0.009 proud of the rim board along its tilted normal (at z + 0.133 it sat 0.0003 off and flickered)
    b.box([0.84, 0.72, 0.01], [x, 0.43, z + 0.142], '#FFFFFF', { r: [-0.28, 0, 0], outline: false })
    // text on the camera-facing (+z) panel, along its tilt
    signs.add(id, [x, 0.46, z + 0.155], [1, 0, 0], [0, Math.cos(0.28), -Math.sin(0.28)], 0.82)
  })
  return b.build('village-prop-sandwichBoards')
}
function buildSnackStools(halfX, C) {
  const b = trackedBuilder(), x0 = halfX - 0.45
  b.box([0.5, 0.05, 0.7], [x0, 0.56, -5.2], '#F4F6F8')
  for (const dz of [-0.28, 0.28]) b.box([0.04, 0.54, 0.04], [x0, 0.27, -5.2 + dz], C.poleDark, { t: 0.015 })
  for (const [z, c] of [[-6.2, C.stoolRed], [-4.3, C.stoolBlue], [-3.4, C.stoolRed]]) b.cyl(0.15, 0.17, 0.42, [x0, 0.21, z], c, { seg: 8 })
  return b.build('village-prop-snackStools')
}
function buildStoreDisplay(halfX, C) {
  // ice-cream freezer + drinks crate beside the store door (edge strip, clear of the vending machine at z 10)
  const b = trackedBuilder(), x = halfX - 0.38
  b.box([0.6, 0.8, 1.1], [x, 0.4, 13.6], '#F4F6F8')
  b.box([0.5, 0.05, 1.0], [x, 0.82, 13.6], C.glass, { outline: false })
  b.box([0.5, 0.36, 0.5], [x, 0.18, 12.6], '#3D7BD9')
  for (let i = 0; i < 4; i++) b.cyl(0.06, 0.06, 0.24, [x - 0.12 + (i % 2) * 0.24, 0.48, 12.48 + Math.floor(i / 2) * 0.24], C.goods[i], { seg: 6, t: 0.015 })
  return b.build('village-prop-storeDisplay')
}

// ── builder ──
export function createVillageProps({ halfX, halfZ, layout }) {
  const C = VILLAGE_PROP_COLORS
  const group = new THREE.Group(); group.name = 'village-hand-built-props'
  const obstacles = new Map((layout?.obstacles ?? []).map((o) => [o.id, o]))
  const ob = (id) => obstacles.get(VILLAGE_OBSTACLE_PROPS[id])
  const L = layout?.landmarksUnits ?? {}
  const signs = createSignQuadBuilder()
  const lamps = { red: [], yellow: [], green: [] }
  const passable = getVillagePassableFootprints()
  const props = {
    schoolGate: buildSchoolGate(halfZ, signs, C),
    trafficLights: buildTrafficLights([L.trafficLightWest ?? [-8.7, -13.5], L.trafficLightEast ?? [8.7, -13.5]], signs, C, lamps),
    stationeryShop: buildStationery(halfX, signs, C),
    snackBar: buildSnackBar(halfX, signs, C),
    convenienceStore: buildConvenienceStore(halfX, signs, C),
    fillerShops: buildFillerShops(halfX, C),
    utilityPole: buildUtilityPole(L.utilityPole ?? [-8.8, 3.3], C),
    busStopBench: ob('busStopBench') ? buildBusStopBench(ob('busStopBench'), C) : null,
    busStopRoof: ob('busStopBench') ? buildBusStopRoof(ob('busStopBench'), signs, C) : null,
    planterWest: ob('planterWest') ? buildPlanter(ob('planterWest'), C) : null,
    planterEast: ob('planterEast') ? buildPlanter(ob('planterEast'), C) : null,
    gachaNorth: ob('gachaNorth') ? buildGacha(ob('gachaNorth'), C.gachaRed, C) : null,
    gachaSouth: ob('gachaSouth') ? buildGacha(ob('gachaSouth'), C.gachaBlue, C) : null,
    slide: ob('slide') ? buildSlide(ob('slide'), C) : null,
    parasolTable: ob('parasolTable') ? buildParasolTable(ob('parasolTable'), C) : null,
    parasolCanopy: ob('parasolTable') ? buildParasolCanopy(ob('parasolTable'), C) : null,
    jungleGym: buildJungleGym(passable.jungleGym[0], C),
    sandwichBoards: buildSandwichBoards(passable.sandwichBoards, signs, C),
    snackStools: buildSnackStools(halfX, C),
    storeDisplay: buildStoreDisplay(halfX, C),
  }
  let parts = 0
  for (const id of VILLAGE_PROP_IDS) {
    const prop = props[id] ?? Object.assign(new THREE.Group(), { name: `village-prop-${id}-missing` })
    prop.userData.villagePropId = id
    prop.userData.villagePropKind = VILLAGE_PROP_KINDS[id]
    if (VILLAGE_OBSTACLE_PROPS[id]) prop.userData.obstacleId = VILLAGE_OBSTACLE_PROPS[id]
    parts += prop.userData.villageParts ?? 0
    group.add(prop)
  }
  // Traffic lamps (litable) and all lettering, appended after the props (Studio order).
  const lampGroup = buildTrafficLamps(lamps); group.add(lampGroup)
  const lettering = signs.build('village-prop-lettering')
  const letteringSlot = new THREE.Group(); letteringSlot.name = 'village-lettering'; if (lettering) letteringSlot.add(lettering); group.add(letteringSlot)
  // Landmark anchors (named empties at the data positions; the bike JSX reads exitBike).
  const anchors = new THREE.Group(); anchors.name = 'village-landmark-anchors'
  const landmarks = {}
  for (const [id, [x, z]] of Object.entries(L)) {
    const a = new THREE.Group(); a.name = `village-landmark-${id}`; a.position.set(x, 0, z); anchors.add(a); landmarks[id] = a
  }
  group.add(anchors)
  group.userData.villageProps = props
  group.userData.villageLandmarks = landmarks
  group.userData.trafficLampMeshes = lampGroup.userData.lampMeshes
  group.userData.passableFootprints = passable
  group.userData.parts = parts
  return group
}

// School-zone signal state for the bus warning: 'green' (default), 'yellow' (warning), 'red' (bus passing).
// Visual only; the bus code may call it (root = the environment root or the props group).
export function setVillageTrafficLight(rootOrProps, state = 'green') {
  const meshes = rootOrProps?.userData.trafficLampMeshes ?? rootOrProps?.userData.villageProps?.userData?.trafficLampMeshes
  if (!meshes) return false
  // Pedestrian heads share the red/green meshes: they simply follow the same state.
  for (const key of ['red', 'yellow', 'green']) {
    const m = meshes[key]?.material
    if (m && !Array.isArray(m)) m.emissiveIntensity = key === state ? 1 : 0.08
  }
  return true
}

export function disposeVillageProps(group) {
  group?.traverse((node) => {
    if (node.userData.schoolyardOwnedGeometry) node.geometry?.dispose()
    if (node.userData.schoolyardOwnedMaterial) node.material?.dispose()
  })
}
