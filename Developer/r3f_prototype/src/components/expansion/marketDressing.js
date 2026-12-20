import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { MARKET_DRESSING_GLB_URL } from '../../lib/expansionVisuals.js'
import { registerStageAssetLoader } from '../../lib/stageAssetLoaders.js'
import { buildDressingChunks, cullDressingSlot, disposeSchoolyardDressing } from './schoolyardDressing.js'
import { MARKET_KIT_SHELF, marketStallLocalToWorld, marketStallYaw } from './marketStallModel.js'

// Stage 8 「새싹 상점가」 free-pack dressing (2026-12-05): goods tables and shop displays on the edge strips
// (beyond the player's reach), food on the three unattended decorative kit stalls' shelves, market stalls /
// booths / hand cart / lanterns / a parasol table past the north arch, low goods stands past the south edge.
// All CC0 Kenney packs (Fantasy Town, Coaster, Food, Mini Shop, Mini Arcade, Pirate, Survival, City Kit
// Commercial); provenance: src/assets/models/market/PROVENANCE.json, build: scripts/build_market_dressing.mjs.
// They stand beside the hand-built board (ground, stalls, vendors, shop fronts, arches, clock tower), never
// replace it. Same runtime as Stage 6/7 (schoolyardDressing.js): one GLB, colours baked into vertex colours,
// merged per chunk into one solid + one outline mesh sharing the hand-built props' toon material, frustum-culled.
// File address = stage visual data (lib/expansionVisuals.js; stages list it in entryAssets.models).
export const MARKET_DRESSING_URL = MARKET_DRESSING_GLB_URL

// Node -> model size [w, h, d] in GLB units (centred on x/z, standing on y = 0). Must match the GLB.
export const MARKET_DRESSING_NODES = Object.freeze({
  goods_table: [0.65, 0.366, 1], stall_red: [1, 1.237, 1], stall_green: [1, 1.237, 1], hand_cart: [0.893, 0.536, 1.34],
  pole_lantern: [0.216, 1.556, 0.224], booth_snack: [1.042, 1.545, 1.2], booth_drinks: [1, 1.88, 1.2], flower_bed: [0.773, 0.137, 0.786],
  parasol_table: [0.346, 0.45, 0.4], produce_crate: [1.078, 0.77, 1.309], bottle_crate: [1.078, 1.057, 1.309], barrel: [1.336, 1.229, 1.336],
  bread_display: [0.7, 0.5, 0.6], fruit_display: [0.6, 0.516, 0.6], accessory_stand: [0.391, 0.833, 0.283], clothes_table: [0.88, 0.595, 0.58],
  ice_freezer: [0.8, 0.338, 0.6], claw_machine: [0.624, 0.935, 0.693],
  bucket: [0.144, 0.192, 0.144], shovel: [0.071, 0.29, 0.031], hoe: [0.085, 0.24, 0.071],
  snack_pot: [0.657, 0.361, 0.822], hot_dog: [0.586, 0.153, 0.203], corn_dog: [0.604, 0.094, 0.109], skewer: [0.597, 0.094, 0.109],
  skewer_veg: [0.597, 0.108, 0.109], loaf_round: [0.772, 0.293, 0.515], croissant: [0.346, 0.194, 0.478], cupcake: [0.355, 0.424, 0.308],
  pineapple: [0.241, 0.472, 0.245], banana: [0.138, 0.196, 0.63], cabbage: [0.38, 0.307, 0.404], pumpkin: [0.419, 0.229, 0.419],
  grain_sack: [0.22, 0.6, 0.412], oil_bottle: [0.14, 0.622, 0.14],
  maki_salmon: [0.12, 0.07, 0.104], maki_veg: [0.12, 0.07, 0.104], sushi_egg: [0.118, 0.079, 0.174], rice_ball: [0.081, 0.131, 0.115],
  lollipop: [0.039, 0.38, 0.188], ice_cream: [0.235, 0.463, 0.272], popsicle: [0.075, 0.49, 0.18],
})

// Merge regions; the order is the Studio child order under the dressing slot (append only). Counter food
// rides in the side chunk of its stall, so no chunk spans the whole board and culling stays effective.
// Stall / booth-sized pack pieces (2 u wide, 2–3 u tall once scaled): big shells, no outline (Terry 12-06). Goods, crates,
// barrels, carts and lanterns keep theirs.
export const MARKET_DRESSING_NO_OUTLINE = new Set(['stall_red', 'stall_green', 'booth_snack', 'booth_drinks'])

export const MARKET_DRESSING_CHUNKS = Object.freeze(['top', 'westNorth', 'westSouth', 'eastNorth', 'eastSouth', 'bottom'])

// Placement rules shared with the test (world units; −Z = north gate / top of screen).
export const MARKET_EDGE_SPOTS = Object.freeze({
  west: Object.freeze([-12.5, -10.5, -7.5, -5.5, 5.5, 9.5, 13.5, 15.5]),
  east: Object.freeze([-12.5, -10, -4, 6.5, 9, 11, 14, 16]),
})
export const MARKET_EDGE_INSET = 0.66 // spot centre |x| = halfX − 0.66 (8.7 on the 9.36 board)
export const MARKET_EDGE_SPOT_HALF = 0.5 // each spot is a 1.0 × 1.0 u footprint
export const MARKET_EDGE_MAX_HEIGHT = 1.6
// Counter food on the three unattended kit stalls (2026-12-09 layout A2: the stalls are turned, so the food is placed on the
// shelf in the stall's own frame — MARKET_KIT_SHELF: local x −1…1 along the counter, z 0.30…0.62 on the camera side, y 0.90 —
// and turned with the stall; centre / angle come from the stage data, never a copy). [node, local x, z offset from the shelf
// middle, scale].
export const MARKET_COUNTER_SHELF = MARKET_KIT_SHELF
export const MARKET_COUNTER_FOOD = Object.freeze({
  exp_s8_stall_wa2: Object.freeze([['maki_salmon', 0.6, 0, 2.2], ['maki_veg', 0.2, 0, 2.2], ['sushi_egg', -0.2, 0, 1.6], ['rice_ball', -0.6, 0, 2.2]]), // 김밥
  exp_s8_stall_ea3: Object.freeze([['skewer', -0.6, 0.07, 1], ['skewer', -0.6, -0.07, 1], ['skewer_veg', 0.1, 0, 1], ['corn_dog', 0.68, 0, 1]]), // 닭꼬치
  exp_s8_stall_eb3: Object.freeze([['lollipop', -0.75, 0, 0.9], ['lollipop', -0.5, 0, 0.9], ['ice_cream', 0.1, 0, 0.75], ['popsicle', 0.65, 0, 0.7]]), // 솜사탕·sweets
})
// Display racks in front of the shop fronts (layout.obstacles exp_s8_rack_*, 0.6 × 1.6 u colliders): the frame is hand-built
// (marketProps.js, merged into the static stall mesh) and these pack goods sit on it. top = frame top height. Everything on a
// rack stays ≤ 0.95 u tall so it never hides Rosari (0.89 u) or a zombie behind it from the 45° camera for long.
export const MARKET_RACK_KINDS = Object.freeze({
  exp_s8_rack_w1: Object.freeze({ kind: 'veg', frame: 'pallet', top: 0.14 }),        // 새싹분식: vegetable crates
  exp_s8_rack_w2: Object.freeze({ kind: 'bread', frame: 'shelf', top: 0.62 }),       // 달콤제과: two-tier bread shelf
  exp_s8_rack_w3: Object.freeze({ kind: 'clothes', frame: 'clothesRack', top: 0 }),  // 꼬까옷 sale rail (hand-built only)
  exp_s8_rack_w4: Object.freeze({ kind: 'fruit', frame: 'pallet', top: 0.14 }),      // 싱싱청과: fruit display + crate
  exp_s8_rack_e1: Object.freeze({ kind: 'oil', frame: 'pallet', top: 0.14 }),        // 고소당: grain sacks + oil bottles
  exp_s8_rack_e2: Object.freeze({ kind: 'drinks', frame: 'pallet', top: 0.14 }),     // 새싹마트: drink crates
  exp_s8_rack_e3: Object.freeze({ kind: 'flowers', frame: 'steps', top: 0.14 }),     // 봄날꽃집: flower boxes on crates
  exp_s8_rack_e4: Object.freeze({ kind: 'pots', frame: 'potStand', top: 0.3 }),      // 뚝딱철물: pot-and-pan stand + buckets
})
export const MARKET_RACK_MAX_HEIGHT = 0.95
export const MARKET_COUNTER_MAX_ITEMS = 4
export const MARKET_COUNTER_MAX_HEIGHT = 0.35

const HALF_PI = Math.PI / 2
// Edge goods table (Fantasy Town "stall" table, long side along z): 0.85 × 0.69 × 0.92 u.
const TABLE_S = [1.3, 1.9, 0.92]
const TABLE_TOP = MARKET_DRESSING_NODES.goods_table[1] * TABLE_S[1]

// Placements in game units: p = [x, y, z] of the model's base centre, s = [sx, sy, sz], r = yaw.
// glTF +Z (the model's front) faces the game camera with r = 0; +π/2 turns it to face +X.
// stalls = the stage data obstacles of the counter-food stalls ({ id, xUnits, zUnits, yawDeg }); none → no counter food.
// edgeInset = spot centre distance from the arena edge (layout.marketEdgeInset; default MARKET_EDGE_INSET).
// racks = [{ id, x, z }] of the display-rack obstacles (from layout.obstacles); none → no rack goods.
export function getMarketDressingLayout({ halfX, halfZ, stalls = [], edgeInset = MARKET_EDGE_INSET, racks = [] }) {
  const X = halfX, Z = halfZ, items = []
  const put = (zone, chunk, node, x, z, { s = 1, r = 0, y = 0, stallId } = {}) => items.push({ chunk, node, p: [x, y, z], s: Array.isArray(s) ? s : [s, s, s], r, zone, ...(stallId ? { stallId } : {}), ...(MARKET_DRESSING_NO_OUTLINE.has(node) ? { outline: false } : {}) })

  // ── Edge strips: one 1 × 1 u goods stand per spot, dressed for the shop front behind it. West stands face
  // the aisle (+X), east ones −X. ──
  const ex = X - edgeInset
  const west = (chunk, z, recipe) => recipe((node, dx, dz, o = {}) => put('edge', chunk, node, -ex + dx, z + dz, o), HALF_PI)
  const east = (chunk, z, recipe) => recipe((node, dx, dz, o = {}) => put('edge', chunk, node, ex + dx, z + dz, o), -HALF_PI)
  const T = TABLE_TOP
  const [w, e] = [MARKET_EDGE_SPOTS.west, MARKET_EDGE_SPOTS.east]

  // West −14…−9 새싹분식 (snack bar): 떡볶이 pot + skewer; hot dog + corn dogs.
  west('westNorth', w[0], (at, r) => { at('goods_table', 0, 0, { s: TABLE_S }); at('snack_pot', 0, -0.15, { s: 0.75, y: T, r }); at('skewer', 0, 0.32, { y: T }) })
  west('westNorth', w[1], (at) => { at('goods_table', 0, 0, { s: TABLE_S }); at('hot_dog', 0, -0.25, { s: 1.2, y: T }); at('corn_dog', 0, 0.05, { s: 1.1, y: T }); at('corn_dog', 0, 0.3, { s: 1.1, y: T }) })
  // West −9…−3 달콤제과 (bakery): bread display; table with loaf, cupcake, croissant.
  west('westNorth', w[2], (at, r) => at('bread_display', 0, 0, { s: 1.35, r }))
  west('westNorth', w[3], (at) => { at('goods_table', 0, 0, { s: TABLE_S }); at('loaf_round', 0, -0.22, { s: 0.8, y: T }); at('cupcake', -0.15, 0.25, { s: 0.9, y: T }); at('croissant', 0.2, 0.22, { s: 0.9, y: T }) })
  // West +3…+8 꼬까옷 (clothes): folded-clothes table.
  west('westSouth', w[4], (at, r) => at('clothes_table', 0, 0, { s: 1.1, r }))
  // West +8…+12 별빛오락실 (arcade): claw machine.
  west('westSouth', w[5], (at, r) => at('claw_machine', 0, 0, { s: 1.4, r }))
  // West +12…+17 싱싱청과 (fruit): fruit display; table with a produce crate of pineapple and bananas.
  west('westSouth', w[6], (at, r) => at('fruit_display', 0, 0, { s: 1.55, r }))
  west('westSouth', w[7], (at) => { at('goods_table', 0, 0, { s: TABLE_S }); at('produce_crate', 0, 0, { s: 0.5, y: T }); at('pineapple', -0.1, -0.12, { y: T + 0.08 }); at('banana', 0.12, 0.05, { y: T + 0.22 }) })

  // East −14…−9 고소당 (sesame-oil mill): crate of oil bottles; grain sacks + oil bottles.
  east('eastNorth', e[0], (at) => { at('goods_table', 0, 0, { s: TABLE_S }); at('bottle_crate', 0, 0, { s: 0.6, y: T }) })
  east('eastNorth', e[1], (at, r) => { at('goods_table', 0, 0, { s: TABLE_S }); at('grain_sack', 0, -0.22, { y: T, r }); at('grain_sack', 0, 0.02, { y: T, r: r + 0.3 }); at('oil_bottle', -0.1, 0.27, { s: 0.8, y: T }); at('oil_bottle', 0.1, 0.36, { s: 0.8, y: T }) })
  // East −9…−3 새싹마트 (mini mart): ice-cream chest freezer with an ice cream and a popsicle on the lid.
  east('eastNorth', e[2], (at, r) => { at('ice_freezer', 0, 0, { s: 1.2, r }); const lid = MARKET_DRESSING_NODES.ice_freezer[1] * 1.2; at('ice_cream', 0, -0.2, { y: lid, r }); at('popsicle', 0, 0.2, { y: lid, r }) })
  // East +3…+8 반짝액세서리 (accessories): table with two small display stands.
  east('eastSouth', e[3], (at, r) => { at('goods_table', 0, 0, { s: TABLE_S }); at('accessory_stand', 0, -0.22, { y: T, r }); at('accessory_stand', 0, 0.22, { y: T, r }) })
  // East +8…+12 봄날꽃집 (flowers): flower box on a table; low flower box on the ground.
  east('eastSouth', e[4], (at) => { at('goods_table', 0, 0, { s: TABLE_S }); at('produce_crate', 0, 0, { s: 0.5, y: T }); at('flower_bed', 0, 0, { s: 0.65, y: T + 0.3 }) })
  east('eastSouth', e[5], (at) => { at('produce_crate', 0, 0, { s: 0.68 }); at('flower_bed', 0, 0, { s: 0.9, y: 0.4, r: 0.6 }) })
  // East +12…+17 뚝딱철물 (hardware): rubber basin + bucket on a table; bucket of tools + basin on the ground.
  east('eastSouth', e[6], (at) => { at('goods_table', 0, 0, { s: TABLE_S }); at('bucket', 0, -0.2, { s: [3.4, 1, 3.4], y: T }); at('bucket', 0, 0.25, { s: 2.2, y: T }) })
  east('eastSouth', e[7], (at, r) => { at('bucket', 0, -0.2, { s: 3 }); at('shovel', -0.06, -0.2, { s: 3.2, y: 0.12, r }); at('hoe', 0.08, -0.17, { s: 3.2, y: 0.12, r }); at('bucket', 0, 0.25, { s: [3.2, 0.9, 3.2] }) })

  // ── Counters: food on the three unattended decorative kit stalls' shelves (≤ 4 items, ≤ 0.35 u tall), turned with the stall. ──
  const shelfZ = (MARKET_COUNTER_SHELF.z[0] + MARKET_COUNTER_SHELF.z[1]) / 2
  for (const o of stalls) {
    const list = MARKET_COUNTER_FOOD[o.id]; if (!list) continue
    const yaw = marketStallYaw(o)
    for (const [node, lx, dz, s] of list) {
      const w = marketStallLocalToWorld(o, lx, shelfZ + dz)
      const chunk = (w.x < 0 ? 'west' : 'east') + (w.z < 0 ? 'North' : 'South')
      put('counter', chunk, node, w.x, w.z, { s, r: yaw, y: MARKET_COUNTER_SHELF.y, stallId: o.id })
    }
  }

  // ── Display racks: pack goods on the hand-built frames (each item fully inside its 0.6 × 1.6 rectangle) ──
  const RACK_GOODS = {
    veg: (at, T) => { at('produce_crate', 0, -0.38, { s: 0.5, y: T }); at('produce_crate', 0, 0.38, { s: 0.5, y: T }); at('cabbage', -0.06, -0.48, { s: 0.7, y: T + 0.28 }); at('cabbage', 0.07, -0.25, { s: 0.65, y: T + 0.28 }); at('pumpkin', 0, 0.3, { s: 0.7, y: T + 0.28 }); at('pumpkin', 0.05, 0.52, { s: 0.6, y: T + 0.28 }) },
    bread: (at, T) => { at('loaf_round', 0, -0.48, { s: 0.55, y: T }); at('croissant', 0, 0.0, { s: 0.85, y: T }); at('cupcake', -0.05, 0.42, { s: 0.65, y: T }); at('loaf_round', 0, -0.1, { s: 0.5, y: 0.3 }) },
    clothes: () => {},
    fruit: (at, T) => { at('fruit_display', 0, -0.42, { s: 0.88, y: T }); at('produce_crate', 0, 0.38, { s: 0.5, y: T }); at('pineapple', -0.08, 0.28, { s: 0.9, y: T + 0.08 }); at('banana', 0.1, 0.4, { s: 0.85, y: T + 0.24 }) },
    oil: (at, T) => { at('grain_sack', -0.06, -0.48, { y: T }); at('grain_sack', 0.06, -0.08, { s: [1, 0.9, 1], y: T, r: 0.25 }); for (const [dx, dz] of [[-0.12, 0.38], [0.1, 0.42], [-0.02, 0.62]]) at('oil_bottle', dx, dz, { s: 0.8, y: T }) },
    drinks: (at, T) => { at('bottle_crate', 0, -0.38, { s: 0.5, y: T }); at('bottle_crate', 0, 0.38, { s: 0.5, y: T }) },
    flowers: (at, T) => { for (const dz of [-0.4, 0.4]) { at('produce_crate', 0, dz, { s: 0.45, y: T }); at('flower_bed', 0, dz, { s: 0.6, y: T + 0.32, r: dz }) } },
    pots: (at, T) => { at('bucket', 0, -0.48, { s: [3.2, 1, 3.2], y: T }); at('bucket', 0, -0.05, { s: [2.6, 1.3, 2.6], y: T }); at('shovel', -0.12, 0.62, { s: 3 }); at('hoe', 0.12, 0.6, { s: 3 }) },
  }
  for (const rack of racks) {
    const k = MARKET_RACK_KINDS[rack.id]; if (!k) continue
    const chunk = (rack.x < 0 ? 'west' : 'east') + (rack.z < 0 ? 'North' : 'South')
    RACK_GOODS[k.kind]((node, dx, dz, o = {}) => put('rack', chunk, node, rack.x + dx, rack.z + dz, { ...o, stallId: rack.id }), k.top)
  }

  // ── North, past the red arch (z −18.6): a street of 4 awning stalls/booths, hand cart, parasol table,
  // lanterns on poles, crates and barrels. Seen at the top of the screen; any height. ──
  const nz = -Z // −18
  put('outside', 'top', 'stall_red', -3.1, nz - 2.45, { s: 2 })
  put('outside', 'top', 'stall_green', 3.1, nz - 2.45, { s: 2 })
  put('outside', 'top', 'booth_drinks', -3.1, nz - 4.5, { s: 1.6 })
  put('outside', 'top', 'booth_snack', 3.1, nz - 4.5, { s: 1.6 })
  put('outside', 'top', 'hand_cart', -1.0, nz - 3.3, { s: 1.3, r: 0.3 })
  put('outside', 'top', 'parasol_table', 1.0, nz - 3.4, { s: 3.4 })
  for (const sx of [-1, 1]) for (const dz of [1.6, 4.9]) put('outside', 'top', 'pole_lantern', sx * 1.75, nz - dz, { s: 1.6 })
  put('outside', 'top', 'barrel', -4.55, nz - 1.75, { s: 0.42 })
  put('outside', 'top', 'barrel', 4.6, nz - 3.5, { s: 0.42, r: 0.5 })
  put('outside', 'top', 'produce_crate', 4.55, nz - 1.85, { s: 0.55 })
  put('outside', 'top', 'produce_crate', 4.55, nz - 1.85, { s: 0.55, y: MARKET_DRESSING_NODES.produce_crate[1] * 0.55, r: 0.15 })
  put('outside', 'top', 'produce_crate', -4.6, nz - 3.5, { s: 0.55, r: HALF_PI })

  // ── South, past the bottom edge (z 18…20): LOW goods stands only (the 45° camera: height < z − 17.4),
  // |x| ≤ 7, exit path |x| < 1.8 kept clear. ──
  const sz = Z + 1.2 // 19.2
  put('outside', 'bottom', 'goods_table', -5.4, sz, { s: TABLE_S, r: HALF_PI })
  put('outside', 'bottom', 'cabbage', -5.6, sz, { s: 0.9, y: T, r: 0.4 })
  put('outside', 'bottom', 'cabbage', -5.15, sz + 0.05, { s: 0.9, y: T, r: 1.7 })
  put('outside', 'bottom', 'produce_crate', -3.0, sz + 0.1, { s: 0.68, r: HALF_PI })
  put('outside', 'bottom', 'flower_bed', -3.0, sz + 0.1, { s: 0.9, y: 0.4 })
  put('outside', 'bottom', 'produce_crate', 3.0, sz + 0.1, { s: 0.68, r: HALF_PI })
  put('outside', 'bottom', 'pumpkin', 2.8, sz + 0.1, { y: 0.3 })
  put('outside', 'bottom', 'pumpkin', 3.22, sz + 0.12, { y: 0.3, r: 0.8 })
  put('outside', 'bottom', 'goods_table', 5.4, sz, { s: TABLE_S, r: HALF_PI })
  put('outside', 'bottom', 'grain_sack', 5.2, sz, { s: 0.9, y: T })
  put('outside', 'bottom', 'grain_sack', 5.62, sz + 0.02, { s: 0.9, y: T, r: 0.3 })
  return items
}

// Axis-aligned XZ footprint of one placement (decoration claim; never a collider). Same math as
// schoolyardDressingFootprint, read against the market GLB's node sizes.
export function marketDressingFootprint(item) {
  const [w, , d] = MARKET_DRESSING_NODES[item.node]
  const hw = w * item.s[0] / 2, hd = d * item.s[2] / 2, c = Math.abs(Math.cos(item.r)), sn = Math.abs(Math.sin(item.r))
  const hx = hw * c + hd * sn, hz = hw * sn + hd * c
  return { minX: item.p[0] - hx, maxX: item.p[0] + hx, minZ: item.p[2] - hz, maxZ: item.p[2] + hz }
}

export function marketDressingFootprints(bounds) {
  return getMarketDressingLayout(bounds).map((item) => marketDressingFootprint(item))
}

// Same loader as loadSchoolyardDressingScene, but with its own cache: that one keeps a single promise for
// whatever URL came first (the Stage 6/7 GLB), so calling it with this URL could hand back the wrong scene.
let _loading = null
let _loaded = null
export function loadMarketDressingScene() {
  if (!_loading) {
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
    _loading = loader.loadAsync(MARKET_DRESSING_URL).then((gltf) => { _loaded = gltf.scene; return gltf.scene }).catch((error) => { _loading = null; throw error })
  }
  return _loading
}
/** The parsed scene if it has already arrived, else null (see peekSchoolyardDressingScene). */
export function peekMarketDressingScene() {
  return _loaded
}
// Stage entry: the entry loading waits for this shared load before the warm-up (see schoolyardDressing.js).
registerStageAssetLoader({
  key: 'market-dressing-glb',
  urls: [MARKET_DRESSING_URL],
  load: () => loadMarketDressingScene().catch(() => undefined),
  source: 'components/expansion/marketDressing.js',
})

export function attachMarketDressing(slot, scene) {
  if (!slot || !scene) return null
  return buildDressingChunks(slot, scene, getMarketDressingLayout(slot.userData.bounds), MARKET_DRESSING_CHUNKS, { namePrefix: 'market-dressing' })
}
export const cullMarketDressing = cullDressingSlot
export const disposeMarketDressing = disposeSchoolyardDressing
