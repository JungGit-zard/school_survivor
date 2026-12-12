// B11 학원 원장(S7) 공격 소품 — plan_v2 W4(W:/ezs-work/wf1212/out/bossprops/plan_v2.md). threemini.
//
// 전단지 폭풍(b11_p1, 부채꼴 6u · 60°): 예고 끝 300ms 전(= windupMs − 300 = 700ms)에 흰 종이 + 색 줄무늬 전단지 24장이 가방 쪽에서 튀어나와
//   타격 순간(windupMs = 1000ms)에 바닥에 닿는다. 가장 먼 장은 반경 5.8u, 모든 장은 ±28° 안(종이 모서리까지 판정 부채꼴 30° · 6u 안).
//   바깥 2u(반경 3.8u 이상)에서는 높이 0.6u 이하로만 난다. 실행(active) 동안 바닥에 누워 있다가 회복(recovery) 첫 200ms에 줄어 사라진다.
//   불투명 · 외곽선 없음(종이는 이펙트). 가방 뚜껑 열림 포즈는 MINI_BOSS_POSE_PROPS.B11(lib/villageBossProps.js).
// 레벨테스트(b11_p2, 3×3 시험지 · 칸 1.6u): 바닥 시험지·칸 줄·빨간 X 칸 채움은 bossSpecialTelegraphs가 그대로 그린다(여기서 덮지 않는다).
//   거대한 빨간 펜(외곽선 1.08)이 예고 동안 X 칸(snapshot.cellOffsetsUnits — 피해와 같은 칸)을 하나씩 두 획으로 긋는다.
//   마지막 획은 타격 150ms 전에 끝나고, 펜은 그 150ms 동안 위로 빠져 타격 순간 사라진다. 안전 칸에는 연필 O가 하나씩 그려진다.
//   잉크 X(진한 빨강)·연필 O(흑연)는 얇은 이펙트(외곽선 없음) — X 획 폭 0.1u라 빨간 채움을 15% 남짓만 가린다(70% 이상 보임).
// ExpansionBossPropLayer(GameCanvas, 스테이지 내내 살아 있음)가 patternId로 이 모듈에 스냅샷을 넘긴다. 스냅샷은 읽기만 한다
// (elapsedMs·windupMs·activeMs·phase·originXZ·yaw·hits·cellOffsetsUnits·gridXCells·gridCellUnits·safetyPolygons — 별도 타이머 없음,
// 일시정지·레벨업이면 elapsedMs가 멈춰 소품도 멈춘다). disposeExpansionTelegraphVisual 경로를 타지 않는다.
// 규칙(plan_v2): 마운트(create) 때 InstancedMesh 풀을 만든다(상한 고정 — 스테이지 진입 셰이더 예열이 숨은 메시까지 컴파일한다) ·
//   update/endFrame 할당 0 · Math.random 없음(흩뿌림 = attackId 해시) · 움직이는 인스턴스 frustumCulled=false · 반투명 없음 ·
//   userData studioNonTunable/studioNonFocusable · 충돌체·투사체 풀 없음.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { getToonGradient } from '../../../lib/toon.js'
import { acquireAttackSlot, createAttackSlots, releaseStaleAttackSlots, resetAttackSlots } from './attackSlots.js'

export const B11_PROP_PATTERN_IDS = Object.freeze(['b11_p1', 'b11_p2'])
// 동시에 그릴 공격 수 상한(격노 거울 스냅샷 포함).
const ATTACK_CAPACITY = 2
const DEG = Math.PI / 180

// ── 전단지 폭풍 수치(그림만 — 판정은 expansionContent b11_p1: 6u · 60°) ───────────────────────────────────────
export const B11_LEAFLETS = Object.freeze({
  count: 24,
  columns: 8,
  launchLeadMs: 300, // 타격(windupMs) 300ms 전에 튀어나온다 → b11_p1 1000ms 예고면 700ms.
  maxRadiusUnits: 5.8,
  halfAngleDeg: 28,
  sectorHalfAngleDeg: 30, // 판정 부채꼴 60°의 절반(종이 모서리까지 이 안)
  sectorRangeUnits: 6,
  radiiUnits: Object.freeze([5.8, 4.5, 3.2]),
  radiusJitterUnits: 0.35,
  launchForwardUnits: 0.4,
  launchSideUnits: 0.15,
  launchHeightUnits: 0.95,
  landHeightUnits: 0.07,
  outerBandUnits: 2,
  outerBandMaxHeightUnits: 0.6,
  vanishMs: 200,
  paperUnits: Object.freeze([0.3, 0.012, 0.21]), // 가로 · 두께 · 세로
  stripeDepthUnits: 0.05,
  stripeColors: Object.freeze([0xe8c34a, 0xd62828, 0x2d5fd0, 0x2f7d3a]),
  paperColor: 0xf6f3ea,
})
export const B11_LEAFLET_HALF_DIAGONAL = Math.hypot(B11_LEAFLETS.paperUnits[0] / 2, B11_LEAFLETS.paperUnits[2] / 2)

// ── 레벨테스트 펜·잉크 수치 ───────────────────────────────────────────────────────────────────────────
export const B11_PEN = Object.freeze({
  startFrac: 0.08, // 예고의 8% 지점에서 첫 획을 시작한다.
  appearMs: 120, // 첫 획 전 120ms 동안 커지며 나타난다.
  finishLeadMs: 150, // 마지막 획은 타격 150ms 전에 끝난다.
  lengthUnits: 1.2,
  radiusUnits: 0.075,
  tiltRad: 22 * DEG,
  liftUnits: 0.18,
  exitLiftUnits: 0.9,
  outlineScale: 1.08,
  inkHalfUnits: 0.351, // X 획 끝 = 칸 가운데 ±0.351u(텔레그래프 X 무늬 28→100px / 128px × 칸 0.78과 같은 자리)
  inkWidthUnits: 0.1,
  inkThicknessUnits: 0.008,
  inkHeightUnits: 0.055, // 바닥 채움(0.035u)·X 무늬(0.045u) 바로 위
  inkColor: 0x8e1020,
  ringRadiusUnits: 0.37,
  ringWidthUnits: 0.06,
  ringPopMs: 120,
  ringColor: 0x3d4150,
  maxXCells: 5,
  maxSafeCells: 9,
})
export const B11_PEN_STROKE_LENGTH = Math.SQRT2 * 2 * B11_PEN.inkHalfUnits

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)

/** attackId 문자열 → 32비트 씨앗(FNV-1a). 할당 없음. */
export function b11Seed(id) {
  const s = String(id ?? '')
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i += 1) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return h >>> 0
}
/** (씨앗, 번호, 성분) → [0, 1). Math.random 대신. */
export function b11Hash01(seed, i, k) {
  let h = (seed ^ Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(k + 1, 0x85ebca6b)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

/** 전단지 i의 목표(부채꼴 로컬): out = { angleOffsetRad(가운데 기준), radiusUnits }. 할당 없음(out을 채운다). */
export function b11LeafletTarget(seed, i, out) {
  const L = B11_LEAFLETS
  const col = i % L.columns
  const tier = Math.floor(i / L.columns) % L.radiiUnits.length
  const jitter = b11Hash01(seed, i, 1) * L.radiusJitterUnits * (tier === 0 ? col % 2 : 1)
  const radius = Math.min(L.maxRadiusUnits, L.radiiUnits[tier] - jitter)
  // 종이 반대각선만큼 각을 줄인다 → 종이 모서리도 판정 부채꼴(±30°) 안.
  const edgeRoom = L.sectorHalfAngleDeg - Math.asin(Math.min(1, B11_LEAFLET_HALF_DIAGONAL / radius)) / DEG - 0.5
  const half = Math.min(L.halfAngleDeg, edgeRoom) * DEG
  const f = (col + 0.5 + (b11Hash01(seed, i, 2) - 0.5) * 0.6) / L.columns
  out.angleOffsetRad = (f * 2 - 1) * half
  out.radiusUnits = radius
  return out
}

/** 전단지 시각: 튀어나오는 시각·닿는 시각·사라지기 시작·끝. 전부 스냅샷 값에서 나온다. */
export function b11LeafletTimes(windupMs, activeMs, out = { launchMs: 0, landMs: 0, vanishStartMs: 0, vanishEndMs: 0 }) {
  out.launchMs = windupMs - B11_LEAFLETS.launchLeadMs
  out.landMs = windupMs
  out.vanishStartMs = windupMs + activeMs
  out.vanishEndMs = out.vanishStartMs + B11_LEAFLETS.vanishMs
  return out
}

/** 비행 진행 u(0~1)의 높이 — 발사 높이에서 바닥 높이까지 곧게. 거리도 u에 비례하므로 높이는 반경에 대해 곧게 줄어든다. */
export function b11LeafletHeight(u) {
  const L = B11_LEAFLETS
  return L.launchHeightUnits + (L.landHeightUnits - L.launchHeightUnits) * clamp01(u)
}

/** 레벨테스트 펜 일정: 첫 획 시작·마지막 획 끝(타격 150ms 전). */
export function b11PenPlan(windupMs, out = { startMs: 0, endMs: 0 }) {
  out.startMs = windupMs * B11_PEN.startFrac
  out.endMs = windupMs - B11_PEN.finishLeadMs
  return out
}

/**
 * 펜 상태(칸 n개를 순서대로 X 두 획). out = { cell, stroke(0|1|2 = 다 그음), drawn1, drawn2, travel(0~1, 다음 획 시작점으로 가는 중이면), lift }.
 * 칸 안 한 칸 시간 D = (end − start)/n: [0, 0.15D) 이동 · [0.15D, 0.55D) 1획 · [0.55D, 0.65D) 이동 · [0.65D, D) 2획.
 */
export function b11PenState(t, plan, n, out) {
  out.cell = -1; out.drawn1 = 0; out.drawn2 = 0; out.travel = 0; out.lift = 0; out.segment = 'none'
  if (n <= 0) return out
  if (t < plan.startMs) { out.cell = 0; out.segment = 'before'; out.lift = B11_PEN.liftUnits; return out }
  if (t >= plan.endMs) { out.cell = n; out.segment = 'done'; return out }
  const D = (plan.endMs - plan.startMs) / n
  const x = (t - plan.startMs) / D
  const k = Math.min(n - 1, Math.floor(x))
  const v = x - k
  out.cell = k
  if (v < 0.15) { out.segment = 'move1'; out.travel = v / 0.15; out.lift = B11_PEN.liftUnits * Math.sin(Math.PI * out.travel) }
  else if (v < 0.55) { out.segment = 'stroke1'; out.drawn1 = (v - 0.15) / 0.4 }
  else if (v < 0.65) { out.segment = 'move2'; out.drawn1 = 1; out.travel = (v - 0.55) / 0.1; out.lift = B11_PEN.liftUnits * 0.7 * Math.sin(Math.PI * out.travel) }
  else { out.segment = 'stroke2'; out.drawn1 = 1; out.drawn2 = (v - 0.65) / 0.35 }
  return out
}

// 칸 로컬 획 끝점(x, z): 1획 (−h,−h)→(h,h), 2획 (h,−h)→(−h,h) — 텔레그래프 X 무늬와 같은 방향.
const STROKE_FROM = [[-1, -1], [1, -1]]
const STROKE_TO = [[1, 1], [-1, 1]]

// 점 하나가 다각형 안인가(짝홀, 할당 없음). poly = [[x, z], …].
function pointInPolygon(poly, x, z) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
    const xi = poly[i][0]; const zi = poly[i][1]; const xj = poly[j][0]; const zj = poly[j][1]
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi || 1e-12) + xi) inside = !inside
  }
  return inside
}
/** 스냅샷 판정 다각형(장애물·맵 끝으로 잘린 것) 안인가. 다각형이 없으면 막지 않는다. */
export function b11InsideSafety(snapshot, x, z) {
  const polys = snapshot.safetyPolygons
  if (!polys || polys.length === 0) return true
  for (let i = 0; i < polys.length; i += 1) if (polys[i].length >= 3 && pointInPolygon(polys[i], x, z)) return true
  return false
}

// ── 지오메트리 ─────────────────────────────────────────────────────────────────────────────────
function colorize(geometry, hex) {
  const c = new THREE.Color(hex)
  const n = geometry.getAttribute('position').count
  const colors = new Float32Array(n * 3)
  for (let i = 0; i < n; i += 1) { colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))
  return geometry
}
/** 거대한 빨간 펜(+y = 뒤꽁무니, 원점 = 몸 가운데). 촉(아래) · 빨간 몸 · 흰 띠 · 짙은 뚜껑 끝. */
export function createB11PenGeometry() {
  const P = B11_PEN
  const r = P.radiusUnits
  const L = P.lengthUnits
  const tipLen = 0.2
  const tip = colorize(new THREE.ConeGeometry(r, tipLen, 10).rotateX(Math.PI).translate(0, tipLen / 2, 0), 0x2b1416)
  const body = colorize(new THREE.CylinderGeometry(r, r, L - tipLen - 0.05, 10).translate(0, tipLen + (L - tipLen - 0.05) / 2, 0), 0xd8262f)
  const band = colorize(new THREE.CylinderGeometry(r * 1.06, r * 1.06, 0.1, 10).translate(0, L * 0.7, 0), 0xf4f1e8)
  const cap = colorize(new THREE.CylinderGeometry(r * 0.9, r, 0.05, 10).translate(0, L - 0.025, 0), 0x8a1219)
  const merged = mergeGeometries([tip, body, band, cap], false)
  for (const g of [tip, body, band, cap]) g.dispose()
  merged.translate(0, -L / 2, 0)
  merged.computeBoundingSphere()
  return merged
}

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _e = new THREE.Euler(0, 0, 0, 'YXZ')
const _axis = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0)
const _target = { angleOffsetRad: 0, radiusUnits: 0 }
const _times = { launchMs: 0, landMs: 0, vanishStartMs: 0, vanishEndMs: 0 }
const _plan = { startMs: 0, endMs: 0 }
const _pen = { cell: -1, drawn1: 0, drawn2: 0, travel: 0, lift: 0, segment: 'none' }
const _cell = [0, 0]
const NONE = Object.freeze([])

function instanced(geometry, material, capacity, name) {
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.name = name
  mesh.frustumCulled = false
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i < capacity; i += 1) mesh.setMatrixAt(i, HIDDEN)
  mesh.visible = false
  mesh.userData.studioNonTunable = true
  mesh.userData.studioNonFocusable = true
  return mesh
}

function makeSlot(index) {
  const L = B11_LEAFLETS
  return {
    index,
    kind: null, // 'flyers' | 'grid'
    // 전단지: [발사 x, 발사 z, 목표 x, 목표 z, 기울기 x, 기울기 z, 돌기, 최종 yaw, 보임(1/0)] × 24
    flyers: new Float32Array(L.count * 9),
    // 시험지: X 칸 가운데(월드) · 안전 칸 가운데(월드) · 펜 기울기 방향(칸마다)
    xCount: 0,
    xCenters: new Float32Array(B11_PEN.maxXCells * 2),
    leanDirs: new Float32Array(B11_PEN.maxXCells * 2),
    safeCount: 0,
    safeCenters: new Float32Array(B11_PEN.maxSafeCells * 2),
    showFlyers: false,
    showPen: false,
    showInk: false,
    showRings: false,
  }
}

/** 스테이지 진입(레이어 마운트) 때 한 번. parent = 레이어 그룹. */
export function createB11Props(parent) {
  const L = B11_LEAFLETS
  const P = B11_PEN
  const group = new THREE.Group()
  group.name = 'b11-boss-props'
  group.userData.studioNonTunable = true
  group.userData.studioNonFocusable = true
  parent.add(group)
  const gradientMap = typeof document !== 'undefined' ? getToonGradient() : null
  const [pw, pt, pd] = L.paperUnits
  const geometries = {
    paper: new THREE.BoxGeometry(pw, pt, pd),
    stripe: new THREE.BoxGeometry(pw * 1.004, pt + 0.004, L.stripeDepthUnits).translate(0, 0, pd * 0.2),
    pen: createB11PenGeometry(),
    ink: new THREE.BoxGeometry(P.inkWidthUnits, P.inkThicknessUnits, 1).translate(0, 0, 0.5),
    ring: new THREE.RingGeometry(P.ringRadiusUnits - P.ringWidthUnits / 2, P.ringRadiusUnits + P.ringWidthUnits / 2, 28).rotateX(-Math.PI / 2),
  }
  const materials = {
    paper: new THREE.MeshToonMaterial({ color: L.paperColor, emissive: L.paperColor, emissiveIntensity: 0.18, gradientMap, side: THREE.DoubleSide }),
    stripe: new THREE.MeshToonMaterial({ color: 0xffffff, gradientMap, side: THREE.DoubleSide }),
    // 펜 = B04 재료와 같은 구성(정점색 툰 + 인스턴스), 외곽선 = 같은 BackSide 헐(불투명도 1, 깊이 안 씀).
    pen: new THREE.MeshToonMaterial({ vertexColors: true, gradientMap }),
    penOutline: new THREE.MeshBasicMaterial({ color: 0x050209, side: THREE.BackSide, transparent: true, opacity: 1, depthWrite: false }),
    ink: new THREE.MeshBasicMaterial({ color: P.inkColor, toneMapped: false }),
    ring: new THREE.MeshBasicMaterial({ color: P.ringColor, toneMapped: false, side: THREE.DoubleSide }),
  }
  const flyerCap = ATTACK_CAPACITY * L.count
  const meshes = {
    paper: instanced(geometries.paper, materials.paper, flyerCap, 'b11-leaflet-paper'),
    stripe: instanced(geometries.stripe, materials.stripe, flyerCap, 'b11-leaflet-stripe'),
    penOutline: instanced(geometries.pen, materials.penOutline, ATTACK_CAPACITY, 'b11-red-pen-outline'),
    pen: instanced(geometries.pen, materials.pen, ATTACK_CAPACITY, 'b11-red-pen'),
    ink: instanced(geometries.ink, materials.ink, ATTACK_CAPACITY * P.maxXCells * 2, 'b11-red-ink-x'),
    ring: instanced(geometries.ring, materials.ring, ATTACK_CAPACITY * P.maxSafeCells, 'b11-pencil-o'),
  }
  // 줄무늬 색(인스턴스 색)은 마운트 때 만들어 둔다(나중에 만들면 셰이더가 바뀐다).
  const c = new THREE.Color()
  for (let i = 0; i < flyerCap; i += 1) meshes.stripe.setColorAt(i, c.setHex(L.stripeColors[i % L.stripeColors.length]))
  meshes.penOutline.renderOrder = 1
  meshes.ink.renderOrder = 7
  meshes.ring.renderOrder = 7
  for (const key of ['paper', 'stripe', 'penOutline', 'pen', 'ink', 'ring']) group.add(meshes[key])
  const state = { group, geometries, materials, meshes, dirty: false, slots: null }
  state.slots = createAttackSlots(ATTACK_CAPACITY, makeSlot)
  for (const slot of state.slots.slots) slot.state = state
  return state
}

function hideFlyers(state, slot) {
  const base = slot.index * B11_LEAFLETS.count
  for (let j = 0; j < B11_LEAFLETS.count; j += 1) { state.meshes.paper.setMatrixAt(base + j, HIDDEN); state.meshes.stripe.setMatrixAt(base + j, HIDDEN) }
}
function hidePen(state, slot) {
  state.meshes.pen.setMatrixAt(slot.index, HIDDEN)
  state.meshes.penOutline.setMatrixAt(slot.index, HIDDEN)
}
function hideInk(state, slot) {
  const base = slot.index * B11_PEN.maxXCells * 2
  for (let j = 0; j < B11_PEN.maxXCells * 2; j += 1) state.meshes.ink.setMatrixAt(base + j, HIDDEN)
}
function hideRings(state, slot) {
  const base = slot.index * B11_PEN.maxSafeCells
  for (let j = 0; j < B11_PEN.maxSafeCells; j += 1) state.meshes.ring.setMatrixAt(base + j, HIDDEN)
}
function hideSlot(slot) {
  const state = slot.state
  if (slot.showFlyers) hideFlyers(state, slot)
  if (slot.showPen) hidePen(state, slot)
  if (slot.showInk) hideInk(state, slot)
  if (slot.showRings) hideRings(state, slot)
  slot.showFlyers = slot.showPen = slot.showInk = slot.showRings = false
  slot.kind = null
  state.dirty = true
}

// ── 전단지 폭풍 ────────────────────────────────────────────────────────────────────────────────
function layoutFlyers(slot, snapshot) {
  const L = B11_LEAFLETS
  const seed = b11Seed(snapshot.attackId ?? snapshot.key)
  const ox = snapshot.originXZ[0]; const oz = snapshot.originXZ[1]
  const yaw = snapshot.directionXZ ? Math.atan2(snapshot.directionXZ[0], snapshot.directionXZ[1]) : snapshot.yaw ?? 0
  const fx = Math.sin(yaw); const fz = Math.cos(yaw)
  // 보스 왼쪽(모델 +x를 yaw만큼 돌린 쪽) = (cos yaw, −sin yaw).
  const lx = ox + fx * L.launchForwardUnits + Math.cos(yaw) * L.launchSideUnits
  const lz = oz + fz * L.launchForwardUnits - Math.sin(yaw) * L.launchSideUnits
  const f = slot.flyers
  for (let i = 0; i < L.count; i += 1) {
    b11LeafletTarget(seed, i, _target)
    const a = yaw + _target.angleOffsetRad
    const sa = Math.sin(a); const ca = Math.cos(a)
    // 장애물·맵 끝으로 잘린 판정 자리 밖이면 종이 반대각선만큼 여유를 두고 안쪽으로 줄인다(못 찾으면 이 장은 안 보인다).
    let r = _target.radiusUnits
    let ok = b11InsideSafety(snapshot, ox + sa * (r + B11_LEAFLET_HALF_DIAGONAL), oz + ca * (r + B11_LEAFLET_HALF_DIAGONAL))
    if (!ok) {
      let lo = 0; let hi = r
      for (let it = 0; it < 12; it += 1) {
        const mid = (lo + hi) / 2
        if (b11InsideSafety(snapshot, ox + sa * (mid + B11_LEAFLET_HALF_DIAGONAL), oz + ca * (mid + B11_LEAFLET_HALF_DIAGONAL))) lo = mid
        else hi = mid
      }
      r = lo
      ok = r > 0.6
    }
    const o = i * 9
    f[o] = lx; f[o + 1] = lz
    f[o + 2] = ox + sa * r; f[o + 3] = oz + ca * r
    f[o + 4] = (b11Hash01(seed, i, 3) - 0.5) * 5
    f[o + 5] = (b11Hash01(seed, i, 4) - 0.5) * 5
    f[o + 6] = (b11Hash01(seed, i, 5) - 0.5) * 9
    f[o + 7] = a + (b11Hash01(seed, i, 6) - 0.5) * 1.2
    f[o + 8] = ok ? 1 : 0
  }
}

function updateFlyers(state, slot, snapshot) {
  const L = B11_LEAFLETS
  b11LeafletTimes(snapshot.windupMs, snapshot.activeMs, _times)
  const t = snapshot.elapsedMs
  const show = t >= _times.launchMs && t < _times.vanishEndMs
  if (!show) {
    if (slot.showFlyers) { hideFlyers(state, slot); slot.showFlyers = false; state.dirty = true }
    return
  }
  const base = slot.index * L.count
  const f = slot.flyers
  const u = clamp01((t - _times.launchMs) / (_times.landMs - _times.launchMs))
  const shrink = t < _times.vanishStartMs ? 1 : 1 - clamp01((t - _times.vanishStartMs) / L.vanishMs)
  const y = b11LeafletHeight(u)
  for (let i = 0; i < L.count; i += 1) {
    const o = i * 9
    if (!f[o + 8] || shrink <= 0) { state.meshes.paper.setMatrixAt(base + i, HIDDEN); state.meshes.stripe.setMatrixAt(base + i, HIDDEN); continue }
    _p.set(f[o] + (f[o + 2] - f[o]) * u, y, f[o + 1] + (f[o + 3] - f[o + 1]) * u)
    const left = 1 - u
    _e.set(f[o + 4] * left, f[o + 7] + f[o + 6] * left, f[o + 5] * left, 'YXZ')
    _q.setFromEuler(_e)
    _s.setScalar(shrink)
    _m.compose(_p, _q, _s)
    state.meshes.paper.setMatrixAt(base + i, _m)
    state.meshes.stripe.setMatrixAt(base + i, _m)
  }
  slot.showFlyers = true
  state.dirty = true
}

// ── 레벨테스트 시험지 ──────────────────────────────────────────────────────────────────────────
function layoutGrid(slot, snapshot) {
  const P = B11_PEN
  const ox = snapshot.originXZ[0]; const oz = snapshot.originXZ[1]
  const cell = snapshot.gridCellUnits
  const xs = snapshot.gridXCells ?? NONE
  const offsets = snapshot.cellOffsetsUnits ?? NONE
  slot.xCount = 0
  for (let k = 0; k < offsets.length && slot.xCount < P.maxXCells; k += 1) {
    const cx = ox + offsets[k][0]; const cz = oz + offsets[k][1]
    // 맵 끝으로 잘려 채움이 없는 칸에는 긋지 않는다.
    if (!b11InsideSafety(snapshot, cx, cz)) continue
    const n = slot.xCount
    slot.xCenters[n * 2] = cx; slot.xCenters[n * 2 + 1] = cz
    // 펜 꽁무니는 시험지 가운데 쪽으로 기운다(가운데 칸이면 화면 오른쪽 위) → 펜이 시험지 밖으로 나가지 않는다.
    const len = Math.hypot(offsets[k][0], offsets[k][1])
    slot.leanDirs[n * 2] = len > 1e-6 ? -offsets[k][0] / len : 0.5
    slot.leanDirs[n * 2 + 1] = len > 1e-6 ? -offsets[k][1] / len : -0.866
    slot.xCount = n + 1
  }
  slot.safeCount = 0
  const bounds = snapshot.safetyBounds
  for (let i = 0; i < 9 && slot.safeCount < P.maxSafeCells; i += 1) {
    if (xs.includes(i)) continue
    // 칸 번호 → 가운데(bossSpecials.testGridCellOffset과 같은 식 — 배열을 만들지 않으려고 그대로 옮겼다, 테스트가 같음을 본다).
    const cx = ox + ((i % 3) - 1) * cell; const cz = oz + (Math.floor(i / 3) - 1) * cell
    if (bounds && (Math.abs(cx) > bounds.halfX || Math.abs(cz) > bounds.halfZ)) continue
    slot.safeCenters[slot.safeCount * 2] = cx; slot.safeCenters[slot.safeCount * 2 + 1] = cz
    slot.safeCount += 1
  }
}

function strokePoint(slot, k, stroke, end, out) {
  const h = B11_PEN.inkHalfUnits
  const pt = end ? STROKE_TO[stroke] : STROKE_FROM[stroke]
  out[0] = slot.xCenters[k * 2] + pt[0] * h
  out[1] = slot.xCenters[k * 2 + 1] + pt[1] * h
  return out
}
function setInk(state, slot, k, stroke, drawn) {
  const P = B11_PEN
  const i = slot.index * P.maxXCells * 2 + k * 2 + stroke
  if (drawn <= 0) { state.meshes.ink.setMatrixAt(i, HIDDEN); return }
  const from = STROKE_FROM[stroke]; const to = STROKE_TO[stroke]
  const yaw = Math.atan2(to[0] - from[0], to[1] - from[1])
  strokePoint(slot, k, stroke, false, _cell)
  _p.set(_cell[0], P.inkHeightUnits, _cell[1])
  _q.setFromAxisAngle(_up, yaw)
  _s.set(1, 1, B11_PEN_STROKE_LENGTH * Math.min(1, drawn))
  _m.compose(_p, _q, _s)
  state.meshes.ink.setMatrixAt(i, _m)
}

function updateGrid(state, slot, snapshot) {
  const P = B11_PEN
  const t = snapshot.elapsedMs
  const h = snapshot.hits?.[0]
  const strikeMs = h ? h.strikeAtMs : snapshot.windupMs
  const activeEndMs = strikeMs + (h ? h.activeMs : snapshot.activeMs)
  const n = slot.xCount
  b11PenPlan(strikeMs, _plan)
  b11PenState(t, _plan, n, _pen)
  const live = t < activeEndMs
  // 잉크 X: 다 그은 칸은 끝까지, 긋는 칸은 진행만큼. 실행(active) 끝에 지운다(바닥 채움은 텔레그래프가 따로 흐려진다).
  if (live && n > 0) {
    for (let k = 0; k < n; k += 1) {
      const d1 = k < _pen.cell ? 1 : k === _pen.cell ? _pen.drawn1 : 0
      const d2 = k < _pen.cell ? 1 : k === _pen.cell ? _pen.drawn2 : 0
      setInk(state, slot, k, 0, d1)
      setInk(state, slot, k, 1, d2)
    }
    slot.showInk = true
  } else if (slot.showInk) { hideInk(state, slot); slot.showInk = false }
  // 연필 O: 안전 칸마다 펜 일정 안에서 차례로 톡 그려진다.
  if (live && slot.safeCount > 0) {
    const base = slot.index * P.maxSafeCells
    for (let j = 0; j < slot.safeCount; j += 1) {
      const at = _plan.startMs + ((_plan.endMs - _plan.startMs) * (j + 0.5)) / slot.safeCount
      const v = (t - at) / P.ringPopMs
      if (v < 0) { state.meshes.ring.setMatrixAt(base + j, HIDDEN); continue }
      const s = v >= 1 ? 1 : v < 0.6 ? (v / 0.6) * 1.15 : 1.15 - ((v - 0.6) / 0.4) * 0.15
      _p.set(slot.safeCenters[j * 2], P.inkHeightUnits, slot.safeCenters[j * 2 + 1])
      _q.identity()
      _s.set(s, 1, s)
      _m.compose(_p, _q, _s)
      state.meshes.ring.setMatrixAt(base + j, _m)
    }
    slot.showRings = true
  } else if (slot.showRings) { hideRings(state, slot); slot.showRings = false }
  // 펜: 첫 획 120ms 전부터 커지며 나타나 → 칸마다 두 획 → 마지막 획 뒤 150ms 동안 위로 빠지며 줄어 → 타격 순간 사라진다.
  const penVisible = n > 0 && t >= _plan.startMs - P.appearMs && t < strikeMs
  if (penVisible) {
    let k = _pen.cell
    let tipX = 0; let tipZ = 0; let lift = _pen.lift; let scale = 1
    if (_pen.segment === 'before') {
      strokePoint(slot, 0, 0, false, _cell); tipX = _cell[0]; tipZ = _cell[1]
      scale = clamp01((t - (_plan.startMs - P.appearMs)) / P.appearMs)
      k = 0
    } else if (_pen.segment === 'done') {
      k = n - 1
      strokePoint(slot, k, 1, true, _cell); tipX = _cell[0]; tipZ = _cell[1]
      const v = clamp01((t - _plan.endMs) / P.finishLeadMs)
      lift = P.exitLiftUnits * v
      scale = 1 - v
    } else if (_pen.segment === 'move1') {
      // 이전 칸 2획 끝(첫 칸이면 그 자리)에서 이번 칸 1획 시작으로.
      strokePoint(slot, k, 0, false, _cell)
      const bx = _cell[0]; const bz = _cell[1]
      if (k > 0) strokePoint(slot, k - 1, 1, true, _cell)
      tipX = _cell[0] + (bx - _cell[0]) * _pen.travel; tipZ = _cell[1] + (bz - _cell[1]) * _pen.travel
    } else if (_pen.segment === 'stroke1') {
      strokePoint(slot, k, 0, false, _cell); const ax = _cell[0]; const az = _cell[1]
      strokePoint(slot, k, 0, true, _cell)
      tipX = ax + (_cell[0] - ax) * _pen.drawn1; tipZ = az + (_cell[1] - az) * _pen.drawn1
    } else if (_pen.segment === 'move2') {
      strokePoint(slot, k, 0, true, _cell); const ax = _cell[0]; const az = _cell[1]
      strokePoint(slot, k, 1, false, _cell)
      tipX = ax + (_cell[0] - ax) * _pen.travel; tipZ = az + (_cell[1] - az) * _pen.travel
    } else {
      strokePoint(slot, k, 1, false, _cell); const ax = _cell[0]; const az = _cell[1]
      strokePoint(slot, k, 1, true, _cell)
      tipX = ax + (_cell[0] - ax) * _pen.drawn2; tipZ = az + (_cell[1] - az) * _pen.drawn2
    }
    const lean = Math.min(n - 1, Math.max(0, k))
    const s = Math.sin(P.tiltRad)
    _axis.set(slot.leanDirs[lean * 2] * s, Math.cos(P.tiltRad), slot.leanDirs[lean * 2 + 1] * s)
    _q.setFromUnitVectors(_up, _axis)
    const half = P.lengthUnits / 2
    _p.set(tipX + _axis.x * half, P.inkHeightUnits + lift + _axis.y * half, tipZ + _axis.z * half)
    _s.setScalar(scale)
    _m.compose(_p, _q, _s)
    state.meshes.pen.setMatrixAt(slot.index, _m)
    _s.setScalar(scale * P.outlineScale)
    _m.compose(_p, _q, _s)
    state.meshes.penOutline.setMatrixAt(slot.index, _m)
    slot.showPen = true
  } else if (slot.showPen) { hidePen(state, slot); slot.showPen = false }
  state.dirty = true
}

/** 살아 있는 스냅샷 하나(patternId가 위 목록). 같은 attackId면 windup→active→recovery 내내 같은 슬롯이다. */
export function updateB11Props(state, snapshot, frame) {
  const slot = acquireAttackSlot(state.slots, snapshot.attackId ?? snapshot.key, frame)
  if (!slot) return
  if (!Number.isFinite(snapshot.elapsedMs) || !snapshot.originXZ) return
  const kind = snapshot.patternId === 'b11_p1' ? 'flyers' : snapshot.patternId === 'b11_p2' && snapshot.special === 'test_grid' ? 'grid' : null
  if (!kind) return
  if (slot.fresh || slot.kind !== kind) {
    slot.kind = kind
    if (kind === 'flyers') layoutFlyers(slot, snapshot)
    else layoutGrid(slot, snapshot)
  }
  if (kind === 'flyers') updateFlyers(state, slot, snapshot)
  else updateGrid(state, slot, snapshot)
}

/** 프레임 끝: 이번 프레임에 안 보인 공격(스냅샷이 맵에서 빠짐)을 숨기고, 보이는 것만 그린다. */
export function endB11PropsFrame(state, frame) {
  releaseStaleAttackSlots(state.slots, frame, hideSlot)
  if (!state.dirty) return
  state.dirty = false
  let flyers = false; let pen = false; let ink = false; let rings = false
  const { slots } = state.slots
  for (let i = 0; i < slots.length; i += 1) {
    flyers = flyers || slots[i].showFlyers
    pen = pen || slots[i].showPen
    ink = ink || slots[i].showInk
    rings = rings || slots[i].showRings
  }
  const m = state.meshes
  m.paper.visible = flyers; m.stripe.visible = flyers
  m.pen.visible = pen; m.penOutline.visible = pen
  m.ink.visible = ink
  m.ring.visible = rings
  m.paper.instanceMatrix.needsUpdate = true
  m.stripe.instanceMatrix.needsUpdate = true
  m.pen.instanceMatrix.needsUpdate = true
  m.penOutline.instanceMatrix.needsUpdate = true
  m.ink.instanceMatrix.needsUpdate = true
  m.ring.instanceMatrix.needsUpdate = true
}

/** 판 재시작(resetKey): 전부 숨긴다. GPU 버퍼는 그대로. */
export function resetB11Props(state) {
  resetAttackSlots(state.slots, hideSlot)
  endB11PropsFrame(state, -3)
}

/** 레이어 언마운트(스테이지 끝) 때만. */
export function disposeB11Props(state) {
  state.group.removeFromParent()
  for (const key of Object.keys(state.meshes)) state.meshes[key].dispose()
  for (const key of Object.keys(state.geometries)) state.geometries[key].dispose()
  for (const key of Object.keys(state.materials)) state.materials[key].dispose()
}

export const B11_BOSS_PROPS = Object.freeze({
  bossType: 'B11',
  stageId: 'stage7',
  patternIds: B11_PROP_PATTERN_IDS,
  create: createB11Props,
  update: updateB11Props,
  endFrame: endB11PropsFrame,
  reset: resetB11Props,
  dispose: disposeB11Props,
})
