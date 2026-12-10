// Stage 8 「JY상점가」 stalls and their vendors (2026-12-05 threemini, phase A; plan §4-1·§4-2·§4-4·§5-7·§11).
// 2026-12-09 layout A2 (Planner/stage8_market_layout_replan_20261206.md, Terry "스테이지 8 적용해"): every stall faces the camera
// from its zigzag spot, each turned by its own small angle (stage data yawDeg 170–190); vendors stand 0.4 u off a side end
// facing the same way; the unattended stalls' 「잠깐 자리 비움」 cloth is rolled up on the roof; roofs fade when Rosari is behind.
//
// Same recipe as the Stage 7 붕어빵 stall (bungeoppangStallModel.js): vertex-colour toon body (merged) + inverted-hull outline
// (merged). Every stall here is built in ONE local frame: origin = floor centre of its collider rectangle, local x = the long
// side, local +z = the counter / customer side (the way the stall faces: the camera, give or take its yaw).
//
// Two kinds (plan §4-4 "a vendor standing at a stall = it breaks and he rages"):
//   selling stalls (4: 왕붕어빵 = design 3, 빨간포차 · 따순손 · 꿀단지 호떡 = kit) — SkinnedMesh body + outline on the SAME bone
//     layout as the S7 stall (MASCOT_STALL_BONES: 0 root · 1 base · 2 awning · 3 sign · 4 signPost), so phase B can reuse the
//     S7 wear/break pose (VillageBungeoppangStall.jsx poseStall) unchanged; their lettering is a SkinnedMesh on the same skeleton
//     (name board on the sign bone, menu + price tag on the base bone). A vendor (S7 rig, new clothes) stands beside each.
//   unattended stalls (7 = 3 × design 1, 1 × design 2, 3 kit, + their 「잠깐 자리 비움」 boards) — static, no vendor, never break:
//     merged into one board-wide body + outline by marketProps.js. The cloth is rolled up and tied on the roof.
// Steam, lamps and glass are not part of the stalls: steam is one board-wide instanced mesh, lamps one instanced emissive mesh
// (no outline), and the warmer-case glass is left out (the steel frame reads at gameplay zoom).
import * as THREE from 'three'
import {
  STALL_PALETTE, MASCOT_STALL_BONES, MASCOT_AWNING_PIVOT, MASCOT_SIGN_PIVOT,
  createStallBuilder, buildMascotStallParts, buildVendorParts, wheels, lpgTank, stool, fishGrill, warmerCase, paperBags,
  stripedAwning, triCount,
} from './bungeoppangStallModel.js'
import { createMarketSignQuadBuilder } from './marketSigns.js'
import { getSchoolyardPropMaterial, getSchoolyardOutlineMaterial, reseatClonedMaterialColors } from './schoolyardProps.js'
import { expansionObstacleRotationY } from '../../lib/expansionContent.js'

const P = STALL_PALETTE
export const MARKET_STALL_BONES = MASCOT_STALL_BONES

export const MARKET_STALL_COLORS = Object.freeze({
  tarp: '#5E7FA8', tarpDark: '#4A6890', boardWhite: '#F4F6F8', boardRim: '#2B2A30',
  pochaRed: '#C8312A', pochaRedDark: '#9E2620', eggGreen: '#3C8E3A', eggGreenDark: '#2E6E2C',
  hotteokYellow: '#F2C230', gimbapBlue: '#8CCBE8', skewerBlack: '#2B2A30', cottonPink: '#F29CC2',
  chassisRed: '#B8463A', chassisGreen: '#5E8A4A', chassisBlue: '#4A6E9A', chassisCream: '#E9DCC0',
  broth: '#C9A06A', fishcake: '#E8C48A', sauce: '#D2402A', riceCake: '#F4E6D0', hotteok: '#C98A3A', honey: '#E8B83A',
  eggBread: '#E8B85A', yolk: '#F7D04A', drum: '#5A5A60', potato: '#7A3A4A', board: '#D9B88F', seaweed: '#2B3A2A', rice: '#F4F1EA',
  coal: '#E2583A', meat: '#A8512E', cotton: '#F7B6D2', cottonBlue: '#B6D8F7',
})
const K = MARKET_STALL_COLORS

// Vendors (plan §5-7 positions; looks vary so the four don't read as clones). Keys = stall model ids below.
export const MARKET_VENDOR_LOOKS = Object.freeze({
  bungeo: { hat: 'cap', tool: 'tongs', mustache: true, palette: { jacket: '#2F4A6A', jacketDark: '#22384F', cap: '#2F6DB5', capFold: '#1F4E8A', scarf: '#E8B83A', pants: '#3A3630' } },
  pocha: { hat: 'scarf', tool: 'ladle', mustache: false, palette: { jacket: '#6A3E7A', jacketDark: '#52305E', apron: '#F6C9D2', apronTie: '#D99AA8', cap: '#D2452F', capFold: '#A8322A', scarf: '#F2C94C', hair: '#2A2420', pants: '#2E2A3A' } },
  egg: { hat: 'headband', tool: 'tongs', mustache: true, palette: { jacket: '#3E6A3A', jacketDark: '#2E5230', apron: '#B8743E', apronTie: '#8A5A2E', cap: '#F4F1EA', hair: '#5A5650', mustache: '#5A5650', scarf: '#C0392B' } },
  hotteok: { hat: 'beanie', tool: 'spatula', mustache: false, palette: { jacket: '#8A4E2A', jacketDark: '#6E3C20', apron: '#FFF1D6', cap: '#E8B83A', capFold: '#C9902A', pom: '#FFFFFF', scarf: '#2F6DB5', pants: '#4A4038' } },
})

// Stall catalogue per obstacle id (plan §3-5). sell = has a vendor, breaks (phase B), sells (phase B).
export const MARKET_STALL_SPECS = Object.freeze({
  exp_s8_stall_wa1: { model: 'classic', sell: false },
  exp_s8_stall_wa2: { model: 'kit', sell: false, kit: { chassis: K.chassisBlue, roof: 'parasol', roofColor: K.gimbapBlue, food: 'gimbap', nameId: 'stallGimbap', menuId: 'menuGimbap' } },
  exp_s8_stall_wa3: { model: 'mascot', sell: true, look: 'bungeo', nameId: 'stallBungeo', menuId: 'menuBungeo', price: 'price2' },
  exp_s8_stall_ea1: { model: 'kit', sell: true, look: 'pocha', kit: { chassis: K.chassisRed, roof: 'vinyl', roofColor: K.pochaRed, roofDark: K.pochaRedDark, food: 'pocha', nameId: 'stallPocha', menuId: 'menuPocha', price: 'price1' } },
  exp_s8_stall_ea2: { model: 'classic', sell: false },
  exp_s8_stall_ea3: { model: 'kit', sell: false, kit: { chassis: K.chassisCream, roof: 'stripes', roofColor: K.skewerBlack, roofColor2: K.coal, food: 'skewer', nameId: 'stallSkewer', menuId: 'menuSkewer' } },
  exp_s8_stall_wb1: { model: 'kit', sell: true, look: 'egg', kit: { chassis: K.chassisGreen, roof: 'vinyl', roofColor: K.eggGreen, roofDark: K.eggGreenDark, food: 'egg', nameId: 'stallEgg', menuId: 'menuEgg', price: 'price3' } },
  exp_s8_stall_wb2: { model: 'classic', sell: false },
  exp_s8_stall_eb1: { model: 'kit', sell: true, look: 'hotteok', kit: { chassis: K.chassisCream, roof: 'stripes', roofColor: K.hotteokYellow, roofColor2: P.white, food: 'hotteok', nameId: 'stallHotteok', menuId: 'menuHotteok', price: 'price2' } },
  exp_s8_stall_eb2: { model: 'tent', sell: false },
  exp_s8_stall_eb3: { model: 'kit', sell: false, kit: { chassis: K.chassisRed, roof: 'parasol', roofColor: K.cottonPink, food: 'cotton', nameId: 'stallCotton', menuId: 'menuCotton' } },
})
// Vendor spots come from the stage data (layout.marketStalls[].vendorUnits / vendorYawDeg — 2026-12-09 layout A2: 0.4 u off the
// stall's side end, facing the stall's own heading so the face shows to the camera). Without data the vendor stands 0.4 u off
// the stall's +x end (marketVendorDefaultHome) — never a second hand-written copy of the table.
export const MARKET_VENDOR_END_GAP = 0.4
// Model offset inside the collider (local x, z of the model origin) so the model's footprint is centred on the rectangle.
const MODEL_OFFSET = Object.freeze({ classic: [0.13, 0.165], tent: [-0.01, 0.28], mascot: [-0.11, 0.11], kit: [0, 0] })
export const MARKET_KIT_TOP = 0.9
// Display shelf (camera side) of the kit stalls, local: x −1.0…1.0, z 0.30…0.62 at y 0.90 (pack food goes here on unattended kits).
export const MARKET_KIT_SHELF = Object.freeze({ x: [-1.0, 1.0], z: [0.3, 0.62], y: 0.9 })
export const MARKET_KIT_AWNING_PIVOT = Object.freeze([0, 2.02, -0.7])
export const MARKET_KIT_SIGN_PIVOT = Object.freeze([0, 2.12, 0.42])

// 2026-12-09 layout A2 (Planner/stage8_market_layout_replan_20261206.md §4): every stall reads its heading from the stage data
// (obstacle yawDeg: 180 = faces south = the camera; game rotation.y = (180 − yawDeg)°, expansionObstacleRotationY). No yawDeg →
// rotation 0. The model's local frame is the collider's: x = long side (halfXUnits), +z = counter side (the way the stall faces).
export const marketStallYaw = (o) => expansionObstacleRotationY(o)
export const marketYawFromDeg = (deg) => (Number.isFinite(deg) ? (180 - deg) * Math.PI / 180 : 0)
// Local (x, z) of a stall → world.
export function marketStallLocalToWorld(o, lx, lz, out = { x: 0, z: 0 }) {
  const yaw = marketStallYaw(o), c = Math.cos(yaw), s = Math.sin(yaw)
  out.x = o.xUnits + lx * c + lz * s; out.z = o.zUnits - lx * s + lz * c
  return out
}
// Fallback vendor spot (no stage data): 0.4 u off the stall's +x end, on the collider's centre line.
export function marketVendorDefaultHome(o) {
  const w = marketStallLocalToWorld(o, (o.halfXUnits ?? 1.2) + MARKET_VENDOR_END_GAP, 0)
  return [w.x, w.z]
}

// ── Roof fade (plan §10-4): when Rosari stands behind a stall, its roof / awning (and the 왕붕어빵 fish sign) dithers out so she
// stays visible. Every stall shell vertex carries `marketRoofSlot` (the stall's slot 0…10, or MARKET_ROOF_OPAQUE for everything
// that never fades); the shared shell material reads one alpha per slot from a uniform array and discards a Bayer 4×4 share of
// the fragments below it. It stays in the opaque pass (no sorting, no extra draw call, no new mesh per stall). ──
// 2026-12-10: the cart body (counter, wheels, goods, base-bone boards) fades too, on its own slot (roof slot + MARKET_BODY_SLOT_OFFSET)
// and its own test (marketBodyBand: only while Rosari's feet are north of the body's front), so a stall standing between her
// and the camera never hides her; the roof alone still fades when only the roof covers her.
export const MARKET_ROOF_SLOTS = 32
export const MARKET_ROOF_OPAQUE = MARKET_ROOF_SLOTS - 1
export const MARKET_BODY_SLOT_OFFSET = 16
export const MARKET_ROOF_SLOT = Object.freeze(Object.fromEntries(Object.keys(MARKET_STALL_SPECS).map((id, i) => [id, i])))
export const MARKET_BODY_SLOT = Object.freeze(Object.fromEntries(Object.keys(MARKET_STALL_SPECS).map((id, i) => [id, i + MARKET_BODY_SLOT_OFFSET])))
const ROOF_ALPHA = { value: new Float32Array(MARKET_ROOF_SLOTS).fill(1) }
export const marketRoofAlpha = () => ROOF_ALPHA.value
let _shellMat = null
export function getMarketStallShellMaterial() {
  if (_shellMat) return _shellMat
  // keeps the vertex-colour emissive patch (and its clone keeps ours). The shared material may already carry an earlier
  // stage's Studio bookkeeping (studioBaseColor = a THREE.Color): clone() turns it into a number → NaN colour → black stalls
  // (Stage 7 → 8 in one page load), so the Colors are re-seated and no ownership mark is inherited.
  const src = getSchoolyardPropMaterial()
  const m = reseatClonedMaterialColors(src, src.clone())
  delete m.userData.studioMaterialOwner; delete m.userData.studioMaterialDisposed
  addMarketRoofFade(m)
  m.customProgramCacheKey = () => 'market-stall-shell-v1'
  m.name = 'market-stall-shell'
  _shellMat = m
  return m
}
// The stall goods' outline hulls fade with the body they sit on (same slot attribute, same dither), so no black rim is left
// hanging over a faded cart. Same no-stencil black hull as getSchoolyardOutlineMaterial.
let _outlineMat = null
export function getMarketStallOutlineMaterial() {
  if (_outlineMat) return _outlineMat
  const src = getSchoolyardOutlineMaterial()
  const m = reseatClonedMaterialColors(src, src.clone()) // same Studio-bookkeeping guard as the shell (5fc11197)
  delete m.userData.studioMaterialOwner; delete m.userData.studioMaterialDisposed
  addMarketRoofFade(m)
  m.customProgramCacheKey = () => 'market-stall-outline-v1'
  m.name = 'market-stall-outline'
  _outlineMat = m
  return m
}
function addMarketRoofFade(m) {
  const base = m.onBeforeCompile
  m.onBeforeCompile = (shader, renderer) => {
    base?.call(m, shader, renderer)
    shader.uniforms.uMarketRoofAlpha = ROOF_ALPHA
    shader.vertexShader = `attribute float marketRoofSlot;\nuniform float uMarketRoofAlpha[${MARKET_ROOF_SLOTS}];\nvarying float vMarketRoofAlpha;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vMarketRoofAlpha = uMarketRoofAlpha[int(marketRoofSlot + 0.5)];')
    shader.fragmentShader = `varying float vMarketRoofAlpha;\nfloat marketBayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }\n${shader.fragmentShader}`
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
  if (vMarketRoofAlpha < 0.999) {
    float marketDither = marketBayer2(0.5 * gl_FragCoord.xy) * 0.25 + marketBayer2(gl_FragCoord.xy);
    if (vMarketRoofAlpha <= marketDither) discard;
  }`)
  }
}
// Writes marketRoofSlot on a stall body geometry from its skinIndex: bone ids in `fadeBones` → slot (roof), in `bodyBones` →
// slot + MARKET_BODY_SLOT_OFFSET (cart body), the rest → opaque.
export function tagMarketRoofVertices(geometry, slot, fadeBones, bodyBones = []) {
  const n = geometry.attributes.position.count, skin = geometry.attributes.skinIndex
  const a = new Float32Array(n).fill(MARKET_ROOF_OPAQUE)
  if (skin && slot != null) for (let i = 0; i < n; i++) {
    const bone = skin.getX(i)
    if (fadeBones.includes(bone)) a[i] = slot
    else if (bodyBones.includes(bone)) a[i] = slot + MARKET_BODY_SLOT_OFFSET
  }
  geometry.setAttribute('marketRoofSlot', new THREE.BufferAttribute(a, 1))
  return geometry
}
// Screen band of the faded part, for the per-frame test: x range and s = z − y range (the 45° camera looks north: a point at
// height y covers the ground s = z − y; Rosari covers s ∈ [z − 0.95, z]). matrix = stall → world.
// Only the part above MARKET_ROOF_BAND_MIN_Y counts: the poles reach the ground at the stall's front edge, and in front of the
// stall Rosari is never hidden.
export const MARKET_ROOF_BAND_MIN_Y = 1.3
export function marketRoofBand(geometry, slot, matrix) {
  const pos = geometry.attributes.position, tag = geometry.attributes.marketRoofSlot, v = new THREE.Vector3()
  const band = { x0: Infinity, x1: -Infinity, s0: Infinity, s1: -Infinity }
  for (let i = 0; i < pos.count; i++) {
    if (tag.getX(i) !== slot || pos.getY(i) < MARKET_ROOF_BAND_MIN_Y) continue
    v.fromBufferAttribute(pos, i).applyMatrix4(matrix)
    band.x0 = Math.min(band.x0, v.x); band.x1 = Math.max(band.x1, v.x)
    band.s0 = Math.min(band.s0, v.z - v.y); band.s1 = Math.max(band.s1, v.z - v.y)
  }
  return Number.isFinite(band.x0) ? band : null
}
// Screen band of the cart body (all heights) + zMax, the world z of its front: the body hides Rosari only while her feet are
// north of that (in front of it she is drawn over it).
export function marketBodyBand(geometry, bodySlot, matrix) {
  const pos = geometry.attributes.position, tag = geometry.attributes.marketRoofSlot, v = new THREE.Vector3()
  const band = { x0: Infinity, x1: -Infinity, s0: Infinity, s1: -Infinity, zMax: -Infinity }
  for (let i = 0; i < pos.count; i++) {
    if (tag.getX(i) !== bodySlot) continue
    v.fromBufferAttribute(pos, i).applyMatrix4(matrix)
    band.x0 = Math.min(band.x0, v.x); band.x1 = Math.max(band.x1, v.x)
    band.s0 = Math.min(band.s0, v.z - v.y); band.s1 = Math.max(band.s1, v.z - v.y); band.zMax = Math.max(band.zMax, v.z)
  }
  return Number.isFinite(band.x0) ? band : null
}

// ── design 1: red-striped wooden cart (from BungeoppangCartDesigns.jsx buildClassic, without the canvas board/glass) ──
function buildClassicBody(b, { tarp }) {
  const top = 0.9, glass = []
  b.outlines(false) // cart shell: no outline (Terry 12-06); counter goods below keep theirs
  b.box([1.7, 0.46, 0.84], [0, 0.65, 0], P.wood)
  b.box([1.78, 0.06, 0.92], [0, top - 0.03, 0], P.woodDark)
  b.box([1.74, 0.05, 0.88], [0, 0.42, 0], P.woodDark)
  for (const x of [-0.42, 0.42]) b.box([0.03, 0.4, 0.015], [x, 0.65, 0.425], P.woodDark, { outline: false })
  wheels(b, { x: 0.45, zHalf: 0.5 })
  for (const z of [-0.3, 0.3]) b.bar([-0.85, 0.74, z], [-1.32, 0.82, z], 0.05, P.woodDark)
  b.box([0.06, 0.06, 0.72], [-1.32, 0.82, 0], P.woodDark)
  for (const z of [-0.3, 0.3]) b.box([0.06, 0.42, 0.06], [-0.7, 0.21, z], P.woodDark)
  b.outlines(true)
  lpgTank(b, [-0.18, 0.02], [-0.45, top + 0.04, 0.0])
  fishGrill(b, { x0: -0.8, x1: 0.02, z0: -0.12, z1: 0.36, y: top })
  warmerCase(b, glass, { x0: 0.12, x1: 0.8, z0: -0.12, z1: 0.36, y: top, frame: P.steel })
  paperBags(b, [-0.55, top, -0.3], 0.1)
  b.outlines(false)
  b.bone(MARKET_STALL_BONES.awning) // roof = poles + awning (+ the rolled tarp): the part that fades when Rosari is behind
  for (const x of [-1.02, 1.02]) for (const z of [-0.72, 0.5]) b.cyl(0.025, 0.025, z > 0 ? 1.72 : 1.86, [x, (z > 0 ? 1.72 : 1.86) / 2, z], P.pole, { seg: 6, t: 0.02 })
  const roof = { z0: -0.86, z1: 0.6, yBack: 1.88, yFront: 1.74 }
  stripedAwning(b, { x0: -1.12, x1: 1.12, ...roof, colors: [P.red, P.cream], stripes: 7 })
  if (tarp) rolledTarp(b, { x0: -0.98, x1: 0.98, ...roof, z: -0.6 })
  b.bone(MARKET_STALL_BONES.base)
  b.outlines(true); stool(b, [-0.2, -0.78]); b.outlines(false)
  b.box([0.88, 0.36, 0.02], [-0.3, 0.64, 0.445], P.kraft, { r: [0, 0, 0.03], t: 0.015 })
  glass.forEach((g) => g.dispose())
  return { menu: { id: 'stallBungeoClassic', p: [-0.3, 0.64, 0.462], w: 0.8 }, away: [-0.56, 1.5, 0.63], steam: [[-0.58, top + 0.26, 0.16], [-0.2, top + 0.26, 0.16]] }
}

// ── design 2: orange tent booth (from buildTentBooth, without canvas boards/glass) ──
function buildTentBody(b, { tarp }) {
  const glass = []
  const X = 1.2, zF = 0.05, zB = -1.25, eave = 1.56, ridge = 2.12, top = 0.92
  b.outlines(false) // booth shell: no outline (Terry 12-06); counter goods below keep theirs
  b.box([2.44, 0.08, 1.34], [0, 0.4, (zF + zB) / 2], P.steelDark)
  for (const side of [-1, 1]) {
    const x = side * (X + 0.07)
    b.cyl(0.3, 0.3, 0.09, [x, 0.3, -0.6], P.rubber, { axis: [1, 0, 0], seg: 12 })
    b.cyl(0.08, 0.08, 0.1, [x, 0.3, -0.6], P.hub, { axis: [1, 0, 0], seg: 8, outline: false })
  }
  for (const x of [-0.9, 0.9]) b.box([0.06, 0.36, 0.06], [x, 0.18, zF - 0.1], P.steelDark)
  b.bone(MARKET_STALL_BONES.awning) // tent walls + roof fade together when Rosari is behind the booth
  const wallH = eave - 0.44
  b.box([X * 2, wallH, 0.04], [0, 0.44 + wallH / 2, zB], P.orange)
  for (const side of [-1, 1]) {
    b.box([0.04, wallH, zF - zB], [side * X, 0.44 + wallH / 2, (zF + zB) / 2], P.orange)
    b.box([0.2, wallH, 0.04], [side * (X - 0.1), 0.44 + wallH / 2, zF], P.orange)
    b.box([0.012, 0.4, 0.7], [side * (X + 0.022), 1.12, -0.6], '#F6D3A8', { outline: false })
  }
  b.cyl(0.085, 0.085, X * 2 - 0.36, [0, eave - 0.1, zF + 0.06], P.orangeDark, { axis: [1, 0, 0], seg: 8 })
  const roofW = X * 2 + 0.16
  const front = { z0: zF + 0.16, y0: eave - 0.02, z1: (zF + zB) / 2, y1: ridge }
  const back = { z0: zB - 0.16, y0: eave - 0.02, z1: (zF + zB) / 2, y1: ridge }
  for (const s of [front, back]) {
    const len = Math.hypot(s.z1 - s.z0, s.y1 - s.y0), ang = Math.atan2(s.y1 - s.y0, s.z1 - s.z0)
    b.box([roofW, 0.06, len], [0, (s.y0 + s.y1) / 2, (s.z0 + s.z1) / 2], P.orange, { r: [-ang, 0, 0] })
  }
  b.box([roofW + 0.01, 0.05, 0.06], [0, eave - 0.03, zF + 0.17], P.cream, { outline: false })
  for (const side of [-1, 1]) {
    const shape = new THREE.Shape([new THREE.Vector2(zF, eave), new THREE.Vector2((zF + zB) / 2, ridge - 0.02), new THREE.Vector2(zB, eave)])
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.04, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(side * X + 0.02, 0, 0)
    b.geo(g, null, new THREE.Matrix4(), P.orangeDark)
  }
  // unattended: the front curtain is rolled up under the eave (plan §10-5), the window stays open
  if (tarp) {
    b.cyl(0.075, 0.075, X * 2 - 0.3, [0, eave - 0.2, zF + 0.12], K.tarp, { axis: [1, 0, 0], seg: 10 })
    for (const x of [-0.7, 0, 0.7]) b.cyl(0.085, 0.085, 0.05, [x, eave - 0.2, zF + 0.12], K.tarpDark, { axis: [1, 0, 0], seg: 10 })
  }
  b.bone(MARKET_STALL_BONES.base)
  b.box([X * 2 - 0.4, top - 0.44, 0.04], [0, 0.44 + (top - 0.44) / 2, zF + 0.01], P.white)
  b.box([X * 2 - 0.36, 0.05, 0.22], [0, top - 0.025, zF + 0.08], P.steel)
  b.box([X * 2 - 0.4, 0.04, 0.6], [0, top - 0.02, -0.28], P.steel, { outline: false })
  b.outlines(true)
  fishGrill(b, { x0: -0.95, x1: -0.05, z0: -0.5, z1: -0.08, y: top })
  warmerCase(b, glass, { x0: 0.08, x1: 0.92, z0: -0.18, z1: 0.18, y: top, frame: P.steel, h: 0.36 })
  paperBags(b, [0.42, top, -0.48], -0.1)
  lpgTank(b, [X + 0.2, -0.95], [X + 0.02, 0.8, -0.9])
  glass.forEach((g) => g.dispose())
  b.outlines(false)
  const alpha = Math.atan2(front.y1 - front.y0, front.z0 - front.z1)
  return {
    menu: { id: 'stallBungeoTent', p: [0, (front.y0 + front.y1) / 2 + Math.cos(alpha) * 0.04, (front.z0 + front.z1) / 2 + Math.sin(alpha) * 0.04], w: 1.9, pitch: -(Math.PI / 2 - alpha) },
    away: [-0.62, 1.25, zF + 0.16], steam: [[-0.85, top + 0.26, -0.28]],
  }
}

// 「잠깐 자리 비움」 cloth of an unattended stall, rolled up and tied on top of its sloped roof near the back edge (2026-12-09,
// plan §10-5: the stall front stays open; the hanging notice board still says the stall is closed). Shell part: no outline.
// Roof surface: z0 (back, yBack) → z1 (front, yFront); the roll lies along x at depth z.
function rolledTarp(b, { x0, x1, z0, z1, yBack, yFront, z, r = 0.075, thick = 0.05 }) {
  const y = yBack + (yFront - yBack) * (z - z0) / (z1 - z0) + thick / 2 + r
  b.cyl(r, r, x1 - x0, [(x0 + x1) / 2, y, z], K.tarp, { axis: [1, 0, 0], seg: 10 })
  for (const k of [0.2, 0.8]) b.cyl(r + 0.012, r + 0.012, 0.045, [x0 + (x1 - x0) * k, y, z], K.tarpDark, { axis: [1, 0, 0], seg: 10 })
}

// ── kit stall (plan §4-2): shared chassis + roof module + food module ──
// Bones (skinned): base = chassis + food + menu/price boards, awning = roof module + poles, signPost = posts, sign = name board.
function buildKitBody(b, spec, { tarp }) {
  const top = MARKET_KIT_TOP, bone = (i) => b.bone(i) // bone ids also mark the roof for the fade on the static (unattended) build
  bone(MARKET_STALL_BONES.base)
  b.outlines(false) // stall shell (chassis, roof, tarp, name board): no outline (Terry 12-06); the food keeps its own
  // chassis 2.2 × 1.2 (+ slab 2.3 × 1.34), wheels on both long sides, legs at the handle end
  b.box([2.1, 0.48, 1.1], [0, 0.6, -0.05], spec.chassis)
  b.box([2.28, 0.06, 1.34], [0, top - 0.03, 0], P.steel)
  b.box([2.14, 0.05, 1.14], [0, 0.37, -0.05], P.steelDark)
  b.box([2.12, 0.07, 0.02], [0, 0.66, 0.505], P.white, { outline: false })
  wheels(b, { x: 0.55, zHalf: 0.6, r: 0.24 })
  for (const z of [-0.45, 0.35]) b.box([0.06, 0.35, 0.06], [-0.95, 0.175, z], P.steelDark)
  // menu board on the front face (lettering from the atlas)
  b.box([1.0, 0.3, 0.025], [-0.45, 0.6, 0.53], P.kraft, { t: 0.015 })
  b.outlines(true)
  const steam = buildKitFood(b, spec.food, top)
  b.outlines(false)
  // roof module
  bone(MARKET_STALL_BONES.awning)
  let roofTop = 2.05
  if (spec.roof === 'parasol') {
    b.cyl(0.03, 0.03, 1.32, [0, top + 0.66, -0.12], P.pole, { seg: 6, t: 0.02 })
    // rim at y 2.01: the parasol may overhang the collider only overhead (plan §3-5 rule, y ≥ 2.0)
    b.cyl(0, 1.1, 0.42, [0, 2.22, -0.12], spec.roofColor, { seg: 10 })
    b.ball(0.06, [0, 2.46, -0.12], P.white, { t: 0.015 })
    roofTop = 2.43
    // cone surface 0.45 u behind the pole: y = 2.43 − 0.42·0.45/1.1 (short roll so its ends stay on the slope)
    if (tarp) rolledTarp(b, { x0: -0.42, x1: 0.42, z0: -0.57, z1: -0.56, yBack: 2.26, yFront: 2.26, z: -0.57, thick: 0, r: 0.065 })
  } else {
    for (const x of [-1.1, 1.1]) for (const z of [-0.62, 0.6]) b.cyl(0.025, 0.025, z > 0 ? 1.9 : 2.02, [x, (z > 0 ? 1.9 : 2.02) / 2, z], P.pole, { seg: 6, t: 0.02 })
    if (spec.roof === 'stripes') {
      const roof = { z0: -0.74, z1: 0.72, yBack: 2.04, yFront: 1.9 }
      stripedAwning(b, { x0: -1.2, x1: 1.2, ...roof, colors: [spec.roofColor, spec.roofColor2 ?? P.white], stripes: 8 })
      if (tarp) rolledTarp(b, { x0: -1.05, x1: 1.05, ...roof, z: -0.5 })
      roofTop = 2.05
    } else {
      // vinyl tent: flat sloped roof + front/side valances + rolled side curtains
      const tilt = Math.atan2(0.14, 1.46)
      b.box([2.36, 0.06, 1.46], [0, 2.02, -0.01], spec.roofColor, { r: [tilt, 0, 0] })
      b.box([2.36, 0.26, 0.03], [0, 1.83, 0.71], spec.roofColor)
      for (const s of [-1, 1]) b.box([0.03, 0.26, 1.44], [s * 1.165, 1.88, -0.01], spec.roofColor)
      for (const s of [-1, 1]) b.cyl(0.07, 0.07, 1.36, [s * 1.1, 1.68, -0.02], spec.roofDark, { axis: [0, 0, 1], seg: 8 })
      b.box([2.38, 0.04, 0.035], [0, 1.71, 0.725], P.white, { outline: false })
      if (tarp) rolledTarp(b, { x0: -1.0, x1: 1.0, z0: -0.74, z1: 0.72, yBack: 2.09, yFront: 1.95, z: -0.5, thick: 0.06 })
      roofTop = 2.1
    }
  }
  // name board on two posts, tilted back towards the camera
  bone(MARKET_STALL_BONES.signPost)
  const signY = roofTop + 0.28, signZ = 0.42
  for (const x of [-0.5, 0.5]) b.bar([x, roofTop - 0.1, signZ - 0.05], [x, signY - 0.12, signZ], 0.04, P.steelDark)
  bone(MARKET_STALL_BONES.sign)
  b.box([1.5, 0.42, 0.05], [0, signY, signZ], K.boardRim, { r: [-0.3, 0, 0] })
  return {
    name: { id: spec.nameId, p: [0, signY + 0.01, signZ + 0.035], w: 1.42, pitch: -0.3 },
    menu: { id: spec.menuId, p: [-0.45, 0.6, 0.545], w: 0.96 },
    price: spec.price ? { id: spec.price, p: [0.55, 0.6, 0.545], w: 0.6 } : null,
    away: [0.62, 1.55, 0.78], steam, lamp: [0.0, roofTop - 0.42, 0.55], signPivot: [0, roofTop, signZ], awningPivot: [0, roofTop - 0.02, -0.7],
  }
}

function buildKitFood(b, food, top) {
  const y = top
  if (food === 'pocha') {
    // 어묵 tray with zig-zag fishcake skewers + 떡볶이 pan
    b.box([0.9, 0.14, 0.46], [-0.5, y + 0.07, -0.16], P.steel)
    b.box([0.84, 0.02, 0.4], [-0.5, y + 0.13, -0.16], K.broth, { outline: false })
    for (let i = 0; i < 6; i++) {
      const x = -0.85 + i * 0.14
      b.bar([x, y + 0.12, -0.2], [x, y + 0.42, -0.08], 0.012, P.kraftLight, { outline: false })
      b.box([0.1, 0.14, 0.03], [x, y + 0.28, -0.14], K.fishcake, { r: [0.4, 0, 0.25 * (i % 2 ? 1 : -1)], t: 0.012 })
    }
    b.cyl(0.36, 0.32, 0.09, [0.5, y + 0.05, -0.14], P.iron, { seg: 14 })
    b.cyl(0.32, 0.32, 0.02, [0.5, y + 0.095, -0.14], K.sauce, { seg: 14, outline: false })
    for (let i = 0; i < 9; i++) b.box([0.16, 0.035, 0.04], [0.5 + Math.cos(i * 2.1) * 0.18, y + 0.115, -0.14 + Math.sin(i * 2.1) * 0.16], K.riceCake, { r: [0, i * 0.7, 0], t: 0.01 })
    return [[0.45, y + 0.2, -0.1], [-0.5, y + 0.2, -0.16]]
  }
  if (food === 'hotteok') {
    b.cyl(0.44, 0.44, 0.07, [-0.35, y + 0.035, -0.12], P.iron, { seg: 16 })
    for (let i = 0; i < 6; i++) b.cyl(0.085, 0.085, 0.03, [-0.35 + Math.cos(i * 1.05) * 0.24, y + 0.085, -0.12 + Math.sin(i * 1.05) * 0.24], K.hotteok, { seg: 10, t: 0.012 })
    b.ball(0.15, [0.55, y + 0.15, -0.28], K.honey, { scale: [1, 1.1, 1], detail: 1 })
    b.cyl(0.08, 0.08, 0.05, [0.55, y + 0.31, -0.28], P.woodDark, { seg: 8, t: 0.012 })
    b.box([0.5, 0.08, 0.34], [0.5, y + 0.04, 0.08], P.white)
    return [[-0.35, y + 0.15, -0.12]]
  }
  if (food === 'egg') {
    b.box([0.84, 0.12, 0.42], [-0.45, y + 0.06, -0.14], P.iron)
    for (let i = 0; i < 6; i++) {
      const x = -0.75 + (i % 3) * 0.3, z = -0.24 + Math.floor(i / 3) * 0.2
      b.box([0.17, 0.08, 0.13], [x, y + 0.16, z], K.eggBread, { t: 0.012 })
      b.ball(0.05, [x, y + 0.22, z], K.yolk, { scale: [1, 0.5, 1], t: 0.01 })
    }
    b.cyl(0.27, 0.27, 0.56, [0.58, y + 0.28, -0.2], K.drum, { seg: 12 })
    b.cyl(0.29, 0.29, 0.05, [0.58, y + 0.58, -0.2], P.ironLid, { seg: 12, t: 0.015 })
    for (let i = 0; i < 4; i++) b.ball(0.07, [0.5 + (i % 2) * 0.16, y + 0.65, -0.28 + Math.floor(i / 2) * 0.16], K.potato, { scale: [1.5, 0.8, 0.9], t: 0.012 })
    b.cyl(0.05, 0.05, 0.7, [0.76, y + 0.9, -0.34], P.steelDark, { seg: 6, t: 0.015 })
    return [[0.58, y + 0.7, -0.2], [-0.45, y + 0.2, -0.14]]
  }
  if (food === 'gimbap') {
    b.box([0.8, 0.04, 0.42], [-0.4, y + 0.02, -0.15], K.board)
    for (let i = 0; i < 4; i++) b.cyl(0.055, 0.055, 0.6, [-0.4, y + 0.09, -0.3 + i * 0.1], K.seaweed, { axis: [1, 0, 0], seg: 8, t: 0.012 })
    for (let i = 0; i < 3; i++) b.cyl(0.1, 0.07, 0.07, [0.3 + i * 0.25, y + 0.035, -0.2], P.white, { seg: 8, t: 0.012 })
    return []
  }
  if (food === 'skewer') {
    b.box([1.1, 0.12, 0.36], [-0.35, y + 0.06, -0.15], P.iron)
    b.box([1.04, 0.02, 0.3], [-0.35, y + 0.125, -0.15], K.coal, { outline: false })
    for (let i = 0; i < 6; i++) {
      const x = -0.8 + i * 0.18
      b.bar([x, y + 0.15, -0.35], [x, y + 0.15, 0.08], 0.012, P.kraftLight, { outline: false })
      for (const z of [-0.24, -0.12, 0.0]) b.box([0.06, 0.05, 0.08], [x, y + 0.165, z], K.meat, { t: 0.01 })
    }
    return [[-0.5, y + 0.2, -0.15], [-0.1, y + 0.2, -0.15]]
  }
  // cotton candy: machine bowl + sticks in a holder
  b.cyl(0.3, 0.22, 0.24, [-0.45, y + 0.12, -0.15], P.white, { seg: 12 })
  b.ball(0.2, [-0.45, y + 0.3, -0.15], K.cotton, { scale: [1, 0.6, 1], detail: 1, outline: false })
  b.box([0.3, 0.26, 0.2], [0.45, y + 0.13, -0.25], P.woodDark)
  for (let i = 0; i < 4; i++) {
    const x = 0.36 + (i % 2) * 0.18, z = -0.3 + Math.floor(i / 2) * 0.1
    b.bar([x, y + 0.26, z], [x, y + 0.62, z], 0.015, P.white, { outline: false })
    b.ball(0.11, [x, y + 0.7, z], i % 2 ? K.cottonBlue : K.cotton, { detail: 1, t: 0.015 })
  }
  return []
}

// Bones that fade with the roof (plan §10-4): the awning everywhere; on the 왕붕어빵 cart also the big fish sign (it stands on
// the roof and is the tallest thing there). The kit name boards stay: their lettering quad (atlas, opaque cell) is as big as
// the board, so fading the board alone would leave the text hanging.
const ROOF_FADE_BONES = Object.freeze({ mascot: [MARKET_STALL_BONES.awning, MARKET_STALL_BONES.sign, MARKET_STALL_BONES.signPost], other: [MARKET_STALL_BONES.awning] })
// Bones of the cart body (counter, wheels, goods, hanging boards) that fade with their own body test. The kit name board
// (sign bone) and the string-light masts (sign-post bone) stay opaque, as above.
const BODY_FADE_BONES = Object.freeze([MARKET_STALL_BONES.root, MARKET_STALL_BONES.base])

// ── selling stall: skinned body + skinned lettering + vendor ──
// home = [x, z] vendor spot from the stage data (layout.marketStalls[].vendorUnits), vendorYaw = rotation.y of the vendor
// (from vendorYawDeg); without data: 0.4 u off the stall's +x end, facing the stall's own heading.
export function createMarketSellingStall(o, { home = null, vendorYaw = null } = {}) {
  const spec = MARKET_STALL_SPECS[o.id]
  const root = new THREE.Group(); root.name = `market-stall-${o.id}`
  let body, info
  const signs = createMarketSignQuadBuilder()
  if (spec.model === 'mascot') {
    const parts = buildMascotStallParts({ skinned: true, withStool: false, shellOutline: false }) // the vendor stands where the S7 stool was
    parts.glass?.geometry.dispose(); parts.glass?.material.dispose()
    parts.sign.geometry.dispose(); parts.sign.material.map?.dispose(); parts.sign.material.dispose()
    body = parts.body
    info = { lamp: [0, 1.43, 0.4], steam: parts.steam.map((s) => s.p), signPivot: [...MASCOT_SIGN_PIVOT], awningPivot: [...MASCOT_AWNING_PIVOT] }
    // menu letters 0.0085 in front of the mascot board face (0.4375); at 0.44 they flickered against it (12-11)
    signs.bone(MARKET_STALL_BONES.base).add(spec.menuId, [0.25, 0.68, 0.446], [1, 0, 0], [0, 1, 0], 0.86)
    signs.add(spec.price, [-0.5, 0.62, 0.43], [1, 0, 0], [0, 1, 0], 0.5)
    signs.bone(MARKET_STALL_BONES.awning).add(spec.nameId, [-0.5, 1.53, 0.58], [1, 0, 0], [0, 1, 0], 0.9)
  } else {
    const b = createStallBuilder()
    const kit = spec.kit
    info = buildKitBody(b, kit, { tarp: false })
    const bones = makeStallBones(info.awningPivot, info.signPivot)
    body = b.build(`market-stall-${o.id}-body`, { bones })
    signs.bone(MARKET_STALL_BONES.base).add(info.menu.id, info.menu.p, [1, 0, 0], [0, 1, 0], info.menu.w)
    if (info.price) signs.add(info.price.id, info.price.p, [1, 0, 0], [0, 1, 0], info.price.w)
    signs.bone(MARKET_STALL_BONES.sign).yawed(info.name.id, ...info.name.p, info.name.w, 0, info.name.pitch)
  }
  const [ox, oz] = MODEL_OFFSET[spec.model]
  const skeleton = body.userData.skeleton
  // shell material with the per-stall roof fade (same program for all stalls; the hit flash clones it, keeping the patch)
  const solid = body.userData.solidMesh, slot = MARKET_ROOF_SLOT[o.id]
  tagMarketRoofVertices(solid.geometry, slot, spec.model === 'mascot' ? ROOF_FADE_BONES.mascot : ROOF_FADE_BONES.other, BODY_FADE_BONES)
  solid.material = getMarketStallShellMaterial()
  const hull = body.children.find((c) => c.isMesh && /-outline$/.test(c.name))
  if (hull) { tagMarketRoofVertices(hull.geometry, slot, spec.model === 'mascot' ? ROOF_FADE_BONES.mascot : ROOF_FADE_BONES.other, BODY_FADE_BONES); hull.material = getMarketStallOutlineMaterial() }
  // lettering on the same skeleton (bound while the body is still at the origin)
  body.updateMatrixWorld(true)
  const lettering = signs.build(`market-stall-${o.id}-lettering`, { skeleton })
  if (lettering) { body.add(lettering); lettering.bind(skeleton, lettering.matrixWorld); lettering.frustumCulled = false }
  // The S7 body meshes are not frustum-culled (skinned); keep it so here too (4 stalls, 2 draw calls each).
  const stall = new THREE.Group(); stall.name = `market-stall-${o.id}-model`
  stall.add(body)
  const yaw = marketStallYaw(o)
  const origin = marketStallLocalToWorld(o, ox, oz)
  stall.position.set(origin.x, 0, origin.z); stall.rotation.y = yaw
  root.add(stall)
  stall.updateMatrix()
  const roofBand = marketRoofBand(solid.geometry, slot, stall.matrix)
  const bodySlot = slot + MARKET_BODY_SLOT_OFFSET, bodyBand = marketBodyBand(solid.geometry, bodySlot, stall.matrix)
  // vendor: beside the stall's end, facing the way the stall faces (face to the camera)
  const look = MARKET_VENDOR_LOOKS[spec.look]
  const vendor = buildVendorParts(look)
  vendor.name = `market-vendor-${o.id}`
  const [hx, hz] = home ?? marketVendorDefaultHome(o)
  const vYaw = Number.isFinite(vendorYaw) ? vendorYaw : yaw
  vendor.position.set(hx, 0, hz); vendor.rotation.y = vYaw
  root.add(vendor)
  // world spots for the shared lamp / steam meshes
  const w = (p) => { const v = marketStallLocalToWorld(o, ox + p[0], oz + p[2]); return [v.x, p[1], v.z] }
  Object.assign(root.userData, {
    obstacleId: o.id, sell: true, model: spec.model, yaw, origin, stall, body, lettering, vendor, look: spec.look,
    bones: skeleton.bones, home: { x: hx, z: hz }, vendorYaw: vYaw, awningPivot: info.awningPivot, signPivot: info.signPivot,
    lampWorld: w(info.lamp), steamWorld: (info.steam ?? []).map(w), roofSlot: slot, roofBand, bodySlot, bodyBand,
    triangles: { body: body.userData.stallTriangles, vendor: vendor.userData.stallTriangles, lettering: lettering ? triCount(lettering.geometry) : 0 },
  })
  return root
}

function makeStallBones(awningPivot, signPivot) {
  const root = new THREE.Bone(); root.name = 'stall-bone-root'
  const base = new THREE.Bone(); base.name = 'stall-bone-base'
  const awning = new THREE.Bone(); awning.name = 'stall-bone-awning'; awning.position.fromArray(awningPivot)
  const sign = new THREE.Bone(); sign.name = 'stall-bone-sign'; sign.position.fromArray(signPivot)
  const post = new THREE.Bone(); post.name = 'stall-bone-sign-post'
  root.add(base); root.add(awning); root.add(sign); sign.add(post)
  return [root, base, awning, sign, post]
}

// ── unattended stall: static body (local frame) + lettering/steam spots for the board-wide meshes ──
// Returns { group (static, local frame), letters: [{ id, p, w, pitch }], away: p, steam: [p] } — the caller places the group
// at stall.matrix and merges it with the others. The solid carries marketRoofSlot (roof parts = this stall's slot) and no skin:
// it is built on throw-away bones only to learn which vertices are roof, then the skin attributes are dropped.
export function buildMarketUnattendedStall(o) {
  const spec = MARKET_STALL_SPECS[o.id]
  const b = createStallBuilder()
  let info
  if (spec.model === 'classic') info = buildClassicBody(b, { tarp: true })
  else if (spec.model === 'tent') info = buildTentBody(b, { tarp: true })
  else info = buildKitBody(b, spec.kit, { tarp: true })
  // 「잠깐 자리 비움」 board (white, dark rim) hanging at the front — base bone: it never fades with the roof, so a vendor-less
  // stall always reads as closed (plan §10-5); it fades only with the whole cart body while Rosari stands behind it
  const [ax, ay, az] = info.away
  b.bone(MARKET_STALL_BONES.base)
  b.outlines(false) // the board hangs on the shell
  b.box([0.98, 0.3, 0.025], [ax, ay, az], K.boardRim, { t: 0.015 })
  b.bar([ax - 0.4, ay + 0.15, az], [ax - 0.4, ay + 0.3, az - 0.02], 0.012, P.black, { outline: false })
  b.bar([ax + 0.4, ay + 0.15, az], [ax + 0.4, ay + 0.3, az - 0.02], 0.012, P.black, { outline: false })
  // String lights along the stall's long side, over its roof (2026-12-09: the strings follow the new rows — they sit on the
  // roofs, so from the 45° camera the lamps read on the roof, never over a lane). Masts + wire: sign-post bone = never faded.
  const lights = []
  const S = MARKET_STRING_SPOTS[spec.model === 'kit' ? spec.kit.roof : spec.model]
  if (S) {
    b.bone(MARKET_STALL_BONES.signPost)
    for (const x of [-S.x, S.x]) b.cyl(0.028, 0.034, S.top - S.roof, [x, (S.top + S.roof) / 2, S.z], P.steelDark, { seg: 6 })
    const px = (t) => -S.x + 2 * S.x * t, py = (t) => S.top - 0.16 * 4 * t * (1 - t)
    for (let i = 0; i < S.n; i++) {
      const t0 = i / S.n, t1 = (i + 1) / S.n
      b.bar([px(t0), py(t0), S.z], [px(t1), py(t1), S.z], 0.016, P.black, { outline: false })
      if (i > 0) lights.push([px(t0), py(t0), S.z])
    }
  }
  const skinned = b.build(`market-stall-${o.id}-body`, { bones: makeStallBones([0, 2, -0.7], [0, 2.1, 0.4]) })
  const group = new THREE.Group(); group.name = skinned.name
  const slot = MARKET_ROOF_SLOT[o.id]
  for (const m of [...skinned.children]) {
    if (!m.isMesh) continue
    const g = m.geometry
    if (m === skinned.userData.solidMesh || /-outline$/.test(m.name)) tagMarketRoofVertices(g, slot, ROOF_FADE_BONES.other, BODY_FADE_BONES)
    g.deleteAttribute('skinIndex'); g.deleteAttribute('skinWeight')
    const plain = new THREE.Mesh(g, m.material); plain.name = m.name; plain.renderOrder = m.renderOrder
    group.add(plain)
  }
  skinned.userData.skeleton?.dispose()
  const [ox, oz] = MODEL_OFFSET[spec.model]
  const letters = [{ id: 'away', p: [ax, ay, az + 0.016], w: 0.94 }]
  if (info.name) letters.push(info.name)
  if (info.menu) letters.push(info.menu)
  return { group, offset: [ox, oz], letters, steam: info.steam ?? [], roofSlot: slot, bodySlot: slot + MARKET_BODY_SLOT_OFFSET, lights }
}
// String-light masts per roof kind (model local): mast x = ±x, depth z, roof height there, wire top, segments. Parasols carry none.
export const MARKET_STRING_SPOTS = Object.freeze({
  classic: Object.freeze({ x: 1.02, z: -0.25, roof: 1.82, top: 2.55, n: 8 }),
  tent: Object.freeze({ x: 1.22, z: -0.6, roof: 2.12, top: 2.7, n: 9 }),
  stripes: Object.freeze({ x: 1.1, z: -0.1, roof: 1.98, top: 2.7, n: 8 }),
  vinyl: Object.freeze({ x: 1.1, z: -0.1, roof: 2.06, top: 2.75, n: 8 }),
})
