// Stage 8 「새싹 상점가」 단계 B — 주인 있는 노점 4개의 공용 효과 메시(2026-12-05 threemini, 기획 §5-7·§6-1·§11-2).
// 노점·주인 몸은 단계 A의 marketProps.js(노점마다 SkinnedMesh 몸·외곽선·글자 + 주인 리그)가 그린다. 여기는 그 위의 효과뿐이고
// 전부 노점 4개가 나눠 쓰는 인스턴스 메시 하나씩이다(노점마다 메시를 만들지 않는다):
//   telegraph — 격노 예고·난타 원(채움 + 번짐 병합, 인스턴스 색 = 예고/난타), 1드로콜
//   shots     — 난타 음식 탄: 음식 종류마다 1(붕어빵·어묵꼬치·계란빵·호떡), 종류마다 주인 수 × SHOT_COUNT 칸
//   debris    — 부서질 때 파편(노점마다 DEBRIS_PER_STALL칸, 인스턴스 색 = 그 노점 색), 1드로콜
//   puffs     — 머리 김(주인마다) + 부서질 때 먼지(노점마다), 소스마다 STEAM_PER_SOURCE덩이, 1드로콜
//   shutters  — 205초 셔터(강철 셔터: 앞면 + 양 끝 + 윗 레일, 골 무늬). 몸 + 외곽선 껍질 2드로콜(소품과 같은 툰 레시피)
// 효과(원·탄·파편·김)에는 외곽선이 없다. 셔터만 소품이라 외곽선 껍질이 있다. 매 프레임 할당은 부르는 쪽(MarketBreakableStalls.jsx)이 하지 않는다.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { getToonGradient } from '../../lib/toon.js'
import { TELEGRAPH_PALETTE, telegraphOpacity, buildTelegraphFeatherGeometry, circleLoop, addOpaqueVertexAlpha } from '../../lib/telegraphStyle.js'
import { BUNGEOPPANG_VENDOR_RAGE } from '../../lib/bungeoppangStall.js'
import { getSchoolyardPropMaterial, getSchoolyardOutlineMaterial } from './schoolyardProps.js'
import { STALL_PALETTE, STALL_DEBRIS_COLORS, STEAM_PER_SOURCE, fishGeometries, flatten, triCount } from './bungeoppangStallModel.js'
import { MARKET_STALL_COLORS, MARKET_STALL_SPECS } from './marketStallModel.js'

export const MARKET_SHOT_COUNT = 16
export const MARKET_DEBRIS_PER_STALL = 20
// 노점 look → 난타 음식(붕어빵 노점은 스7과 같은 붕어빵 탄)
export const MARKET_VENDOR_FOOD = Object.freeze({ bungeo: 'fish', pocha: 'skewer', egg: 'eggBread', hotteok: 'hotteok' })
export const MARKET_FOOD_KINDS = Object.freeze(['fish', 'skewer', 'eggBread', 'hotteok'])
// 셔터(노점 로컬: x = 긴 쪽, +z = 카운터·중앙통로 쪽). 위 가장자리(topY)에서 아래로 내려온다. cz = 앞뒤 가운데.
export const MARKET_SHUTTER_FRAME = Object.freeze({
  mascot: Object.freeze({ len: 2.12, depth: 1.3, cz: -0.09, topY: 1.66 }),
  kit: Object.freeze({ len: 2.4, depth: 1.48, cz: -0.01, topY: 1.72 }),
})
export const MARKET_SHUTTER_DROP_SEC = 1.0

const P = STALL_PALETTE
const K = MARKET_STALL_COLORS
const _c = new THREE.Color()

function paint(g, hex) {
  const n = g.attributes.position.count
  const colors = new Float32Array(n * 3)
  _c.set(hex)
  for (let i = 0; i < n; i += 1) { colors[i * 3] = _c.r; colors[i * 3 + 1] = _c.g; colors[i * 3 + 2] = _c.b }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return g
}
const piece = (g, hex, m = null) => { const f = paint(flatten(g), hex); if (!f.attributes.normal) f.computeVertexNormals(); if (m) f.applyMatrix4(m); return f }
const at = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))

// ── 음식 탄(로컬: 앞 = +x, 길이 약 0.26u — 스7 붕어빵 탄과 같은 크기) ──
export function buildFoodShotGeometry(food) {
  if (food === 'skewer') {
    // 어묵꼬치: 나무 꼬치 + 주름 접힌 어묵 3장
    const parts = [piece(new THREE.BoxGeometry(0.34, 0.014, 0.014), P.kraftLight, at(-0.02, 0, 0))]
    for (let i = 0; i < 3; i += 1) parts.push(piece(new THREE.BoxGeometry(0.06, 0.1, 0.022), K.fishcake, at(0.06 - i * 0.07, 0, 0, 0, 0, i % 2 ? 0.35 : -0.35)))
    return mergeGeometries(parts, false)
  }
  if (food === 'eggBread') {
    // 계란빵: 노릇한 빵 + 위에 반숙 노른자
    return mergeGeometries([
      piece(new THREE.BoxGeometry(0.17, 0.07, 0.12), K.eggBread),
      piece(new THREE.IcosahedronGeometry(0.045, 1).scale(1, 0.5, 1), K.yolk, at(0, 0.04, 0)),
    ], false)
  }
  if (food === 'hotteok') {
    // 호떡: 납작한 원 + 꿀 흘러나온 가운데
    return mergeGeometries([
      piece(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 12), K.hotteok),
      piece(new THREE.CylinderGeometry(0.05, 0.05, 0.008, 10), K.honey, at(0.01, 0.018, 0)),
    ], false)
  }
  const { solid } = fishGeometries(0.26, 0.32, 1, 0)
  return paint(solid, P.fishGold)
}

function createFoodShotMesh(food, count) {
  const material = new THREE.MeshToonMaterial({ color: '#ffffff', vertexColors: true, gradientMap: getToonGradient(), emissive: '#2a1a08', emissiveIntensity: 0.25 })
  const mesh = new THREE.InstancedMesh(buildFoodShotGeometry(food), material, Math.max(1, count))
  mesh.name = `market-vendor-shots-${food}`; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 3
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const zero = new THREE.Matrix4().makeScale(0, 0, 0)
  for (let i = 0; i < mesh.count; i += 1) mesh.setMatrixAt(i, zero)
  return mesh
}

// ── 예고·난타 원(스7과 같은 반지름 1.2u·같은 팔레트) ──
function buildTelegraphGeometry(radius) {
  const fill = new THREE.CircleGeometry(radius, 40).rotateX(-Math.PI / 2)
  fill.deleteAttribute('normal'); fill.deleteAttribute('uv')
  const f = addOpaqueVertexAlpha(fill.toNonIndexed()); fill.dispose()
  const feather = buildTelegraphFeatherGeometry([circleLoop(radius, { segments: 40 })], { plane: 'xz' })
  const g = mergeGeometries([f, feather], false)
  f.dispose(); feather.dispose()
  return g
}
function createTelegraphMesh(count) {
  const material = new THREE.MeshBasicMaterial({ color: '#ffffff', vertexColors: true, transparent: true, opacity: telegraphOpacity(0.5), depthWrite: false, toneMapped: false })
  const mesh = new THREE.InstancedMesh(buildTelegraphGeometry(BUNGEOPPANG_VENDOR_RAGE.areaRadiusUnits), material, Math.max(1, count))
  mesh.name = 'market-vendor-telegraph'; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 2
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i < count; i += 1) mesh.setColorAt(i, _c.set(TELEGRAPH_PALETTE.danger))
  mesh.count = 0
  return mesh
}

// ── 파편(노점마다 자기 색) ──
export function marketStallDebrisColors(stallId) {
  const spec = MARKET_STALL_SPECS[stallId]
  if (!spec || spec.model === 'mascot') return STALL_DEBRIS_COLORS
  const k = spec.kit
  return [k.chassis, k.roofColor, P.steel, k.roofDark ?? k.roofColor2 ?? P.white, P.white, k.chassis, P.rubber, P.steelDark, k.roofColor, P.kraft]
}
function createDebrisMesh(stallIds) {
  const material = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: getToonGradient() })
  const count = Math.max(1, stallIds.length * MARKET_DEBRIS_PER_STALL)
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, count)
  mesh.name = 'market-stall-debris'; mesh.frustumCulled = false; mesh.visible = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const zero = new THREE.Matrix4().makeScale(0, 0, 0)
  stallIds.forEach((id, s) => {
    const colors = marketStallDebrisColors(id)
    for (let i = 0; i < MARKET_DEBRIS_PER_STALL; i += 1) {
      const k = s * MARKET_DEBRIS_PER_STALL + i
      mesh.setColorAt(k, _c.set(colors[i % colors.length]))
      mesh.setMatrixAt(k, zero)
    }
  })
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  return mesh
}

// ── 김·먼지 덩이(소스마다 STEAM_PER_SOURCE, 인스턴스 색) ──
function createPuffMesh(sourceCount) {
  const material = new THREE.MeshToonMaterial({ color: '#ffffff', gradientMap: getToonGradient(), emissive: '#ffffff', emissiveIntensity: 0.45, transparent: true, opacity: 0.85, depthWrite: false })
  const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), material, Math.max(1, sourceCount * STEAM_PER_SOURCE))
  mesh.name = 'market-vendor-puffs'; mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 3
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  const zero = new THREE.Matrix4().makeScale(0, 0, 0)
  for (let i = 0; i < mesh.count; i += 1) { mesh.setMatrixAt(i, zero); mesh.setColorAt(i, _c.set('#ffffff')) }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
  return mesh
}

// ── 셔터(단위 틀: x −0.5…0.5, z −0.5…0.5, 위 y 0에서 아래로 1u). 인스턴스 행렬이 노점 크기·높이·내려온 정도(y 배율)를 준다. ──
const SHUTTER_STEEL = '#B9BEC4'; const SHUTTER_RIB = '#8C9399'; const SHUTTER_RAIL = '#6E747A'
export function buildShutterGeometries() {
  const solids = []; const hulls = []; const T = 0.02
  const panel = (w, d, x, z) => {
    solids.push(piece(new THREE.BoxGeometry(w, 1, d), SHUTTER_STEEL, at(x, -0.5, z)))
    const h = flatten(new THREE.BoxGeometry(w + T * 2, 1 + T, d + T * 2)); h.applyMatrix4(at(x, -0.5, z)); h.deleteAttribute('normal'); hulls.push(h)
  }
  panel(1, 0.02, 0, 0.5) // 앞(카운터 쪽)
  panel(0.02, 1, -0.5, 0); panel(0.02, 1, 0.5, 0) // 양 끝
  // 골 무늬(앞·양 끝, 외곽선 없음)
  for (let k = 1; k < 9; k += 1) {
    const y = -k / 9
    solids.push(piece(new THREE.BoxGeometry(1.002, 0.012, 0.026), SHUTTER_RIB, at(0, y, 0.5)))
    for (const x of [-0.5, 0.5]) solids.push(piece(new THREE.BoxGeometry(0.026, 0.012, 1.0), SHUTTER_RIB, at(x, y, 0)))
  }
  // 아래 손잡이 막대 + 윗 레일
  solids.push(piece(new THREE.BoxGeometry(1.004, 0.05, 0.035), SHUTTER_RAIL, at(0, -0.985, 0.5)))
  solids.push(piece(new THREE.BoxGeometry(1.02, 0.05, 1.02), SHUTTER_RAIL, at(0, -0.02, 0)))
  const solid = mergeGeometries(solids, false); const hull = mergeGeometries(hulls, false)
  solids.forEach((g) => g.dispose()); hulls.forEach((g) => g.dispose())
  return { solid, hull }
}
function createShutterMeshes(count) {
  const { solid, hull } = buildShutterGeometries()
  const body = new THREE.InstancedMesh(solid, getSchoolyardPropMaterial(), Math.max(1, count))
  const outline = new THREE.InstancedMesh(hull, getSchoolyardOutlineMaterial(), Math.max(1, count))
  body.name = 'market-stall-shutters-solid'; outline.name = 'market-stall-shutters-outline'; outline.renderOrder = 1
  for (const m of [body, outline]) { m.frustumCulled = false; m.visible = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0 }
  return { body, outline }
}

/**
 * stalls: [{ id, look }] (순서 = 런타임 노점 순서). 반환 { root, telegraph, shots: { food → { mesh, base: Map(slot → 첫 칸) } }, debris, puffs, shutters }.
 * 모든 메시는 처음에 숨어 있다.
 */
export function createMarketStallEffects(stalls) {
  const root = new THREE.Group(); root.name = 'market-stall-effects'
  const telegraph = createTelegraphMesh(stalls.length)
  const shots = {}
  const byFood = new Map()
  stalls.forEach((s, slot) => { const f = MARKET_VENDOR_FOOD[s.look] ?? 'fish'; if (!byFood.has(f)) byFood.set(f, []); byFood.get(f).push(slot) })
  const shotOf = new Array(stalls.length)
  for (const [food, slots] of byFood) {
    const mesh = createFoodShotMesh(food, slots.length * MARKET_SHOT_COUNT)
    shots[food] = mesh
    slots.forEach((slot, k) => { shotOf[slot] = { mesh, base: k * MARKET_SHOT_COUNT } })
    root.add(mesh)
  }
  const debris = createDebrisMesh(stalls.map((s) => s.id))
  const puffs = createPuffMesh(stalls.length * 2) // 소스 0..N−1 = 주인 머리 김, N..2N−1 = 노점 먼지
  for (let s = 0; s < stalls.length; s += 1) for (let i = 0; i < STEAM_PER_SOURCE; i += 1) puffs.setColorAt((stalls.length + s) * STEAM_PER_SOURCE + i, _c.set('#B9B2A6'))
  if (puffs.instanceColor) puffs.instanceColor.needsUpdate = true
  const shutters = createShutterMeshes(stalls.length)
  root.add(telegraph, debris, puffs, shutters.body, shutters.outline)
  return { root, telegraph, shots, shotOf, debris, puffs, shutters, count: stalls.length }
}

export function disposeMarketStallEffects(fx) {
  const shared = new Set([getSchoolyardPropMaterial(), getSchoolyardOutlineMaterial()])
  fx?.root.traverse((o) => {
    o.geometry?.dispose?.()
    if (o.material && !shared.has(o.material)) o.material.dispose()
  })
}

// 지금 보이는 효과 메시의 드로콜·삼각형(인스턴스는 보이는 개수 × 삼각형).
export function marketStallEffectsStats(fx) {
  let drawCalls = 0; let triangles = 0
  fx?.root.traverse((o) => {
    if (!o.isMesh || !o.visible || o.count === 0) return
    drawCalls += 1
    triangles += triCount(o.geometry) * (o.isInstancedMesh ? o.count : 1)
  })
  return { drawCalls, triangles: Math.round(triangles) }
}

// 최악의 경우(모든 효과 메시가 한꺼번에 꽉 찬 채 보임 — 실제로는 부서진 노점에 셔터가 없어 이보다 적다)의 드로콜·삼각형. 예산 검사용.
export function marketStallEffectsWorstCase(fx) {
  let drawCalls = 0; let triangles = 0
  fx?.root.traverse((o) => {
    if (!o.isMesh) return
    drawCalls += 1
    triangles += triCount(o.geometry) * (o.isInstancedMesh ? o.instanceMatrix.count : 1)
  })
  return { drawCalls, triangles: Math.round(triangles) }
}
