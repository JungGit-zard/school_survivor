// B12 상인회장(S8) 공격 소품 — plan_v2 W4(W:/ezs-work/wf1212/out/bossprops/plan_v2.md). threemini.
//
// 주판알 튕기기(b12_p1·b12_p2): 예고 동안 주판을 가슴 가운데 앞으로 든다(lib/miniBossRoster.js B12_PATTERN_POSES → abacusChest).
//   알이 튕겨 나가는 순간마다(snapshot.hits[i].strikeAtMs — 피해와 같은 시각: 1000/1050/…/1300ms, 격노 두 번째 줄 1500~1800ms)
//   그 알의 직선 시작점(보스 원점에서 직선 방향으로 0.5u, 막힌 직선은 rayLengthsUnits까지만)에서 '딱' 별 이펙트가 120ms 터진다.
//   알 경로·알·빨간 띠는 bossSpecialTelegraphs가 rayLengthsUnits 그대로 그린다(여기서 다시 그리지 않는다).
//   별은 불투명 · 외곽선 없음(이펙트) · 알 높이(0.35u)에 눕힌 납작한 별 — 지름 0.44u라 직선 띠를 가리지 않는다.
// 셔터·확성기(b12_shutter·떨이 손님 호출)는 그대로(소품 없음).
// ExpansionBossPropLayer(GameCanvas, 스테이지 내내 살아 있음)가 patternId로 이 모듈에 스냅샷을 넘긴다. 스냅샷은 읽기만 한다
// (elapsedMs·hits·rayAnglesRad·rayLengthsUnits·originXZ — 별도 타이머 없음, 일시정지면 함께 멈춘다). disposeExpansionTelegraphVisual 경로를 타지 않는다.
// 규칙(plan_v2): 마운트(create) 때 InstancedMesh 풀(상한 고정) · update/endFrame 할당 0 · Math.random 없음 · frustumCulled=false ·
//   반투명 없음 · userData studioNonTunable/studioNonFocusable · 충돌체·투사체 풀 없음.
import * as THREE from 'three'
import { registerBossPropModule } from './bossPropRegistry.js'
import { acquireAttackSlot, createAttackSlots, releaseStaleAttackSlots, resetAttackSlots } from './attackSlots.js'

export const B12_PROP_PATTERN_IDS = Object.freeze(['b12_p1', 'b12_p2'])
// 동시에 그릴 공격 수 상한(격노 거울 스냅샷 포함).
const ATTACK_CAPACITY = 2

export const B12_SNAP = Object.freeze({
  durationMs: 120,
  maxHitsPerAttack: 14, // 7발 × 격노 2줄
  alongUnits: 0.5, // 직선 방향으로 보스 원점에서 이만큼(막힌 직선은 그 길이까지만)
  minRayUnits: 0.05, // 이보다 짧게 막힌 직선은 알이 안 나간다 → 별도 없음
  heightUnits: 0.35, // 알 높이(bossSpecialTelegraphs 알 y 0.35u)
  outerRadiusUnits: 0.22,
  innerRadiusUnits: 0.09,
  points: 8,
  peakScale: 1.25,
  peakAt: 0.3,
  color: 0xfff1b0,
})

/** '딱' 크기 곡선: 0~peakAt 동안 0.5→1.25로 커지고, 끝까지 0으로 줄어든다. dt = 지금 − 그 알의 strikeAtMs. 범위 밖이면 0. */
export function b12SnapScale(dt) {
  const S = B12_SNAP
  if (!(dt >= 0) || dt >= S.durationMs) return 0
  const u = dt / S.durationMs
  if (u < S.peakAt) return 0.5 + (S.peakScale - 0.5) * (u / S.peakAt)
  return S.peakScale * (1 - (u - S.peakAt) / (1 - S.peakAt))
}
/** 별 자리(직선 위 거리): 0.5u, 막힌 직선은 그 길이까지. 알이 아예 못 나가는 직선이면 −1. */
export function b12SnapAlong(snapshot, rayIndex) {
  const length = snapshot.rayLengthsUnits?.[rayIndex] ?? snapshot.rangeUnits
  if (!(length >= B12_SNAP.minRayUnits)) return -1
  return Math.min(B12_SNAP.alongUnits, length)
}

/** 눕힌 8각 별(+y가 위). */
export function createB12SnapGeometry() {
  const S = B12_SNAP
  const shape = new THREE.Shape()
  for (let i = 0; i < S.points * 2; i += 1) {
    const r = i % 2 === 0 ? S.outerRadiusUnits : S.innerRadiusUnits
    const a = (i / (S.points * 2)) * Math.PI * 2
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r)
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
  shape.closePath()
  return new THREE.ShapeGeometry(shape).rotateX(-Math.PI / 2)
}

const _m = new THREE.Matrix4()
const _p = new THREE.Vector3()
const _q = new THREE.Quaternion()
const _s = new THREE.Vector3()
const _up = new THREE.Vector3(0, 1, 0)
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0)

function makeSlot(index) { return { index, show: false } }

function hideSlot(slot) {
  const state = slot.state
  if (slot.show) {
    const base = slot.index * B12_SNAP.maxHitsPerAttack
    for (let j = 0; j < B12_SNAP.maxHitsPerAttack; j += 1) state.snaps.setMatrixAt(base + j, HIDDEN)
    state.dirty = true
  }
  slot.show = false
}

/** 스테이지 진입(레이어 마운트) 때 한 번. parent = 레이어 그룹. */
export function createB12Props(parent) {
  const S = B12_SNAP
  const group = new THREE.Group()
  group.name = 'b12-boss-props'
  group.userData.studioNonTunable = true
  group.userData.studioNonFocusable = true
  parent.add(group)
  const geometry = createB12SnapGeometry()
  const material = new THREE.MeshBasicMaterial({ color: S.color, toneMapped: false, side: THREE.DoubleSide })
  const capacity = ATTACK_CAPACITY * S.maxHitsPerAttack
  const snaps = new THREE.InstancedMesh(geometry, material, capacity)
  snaps.name = 'b12-abacus-snap'
  snaps.frustumCulled = false
  snaps.renderOrder = 7
  snaps.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  for (let i = 0; i < capacity; i += 1) snaps.setMatrixAt(i, HIDDEN)
  snaps.visible = false
  snaps.userData.studioNonTunable = true
  snaps.userData.studioNonFocusable = true
  group.add(snaps)
  const state = { group, geometry, material, snaps, dirty: false, slots: null }
  state.slots = createAttackSlots(ATTACK_CAPACITY, makeSlot)
  for (const slot of state.slots.slots) slot.state = state
  return state
}

/** 살아 있는 스냅샷 하나(patternId가 위 목록). 같은 attackId면 windup→active→recovery 내내 같은 슬롯이다. */
export function updateB12Props(state, snapshot, frame) {
  const slot = acquireAttackSlot(state.slots, snapshot.attackId ?? snapshot.key, frame)
  if (!slot) return
  const hits = snapshot.hits
  if (snapshot.special !== 'abacus_volley' || !hits || !snapshot.rayAnglesRad || !snapshot.originXZ || !Number.isFinite(snapshot.elapsedMs)) return
  const t = snapshot.elapsedMs
  const base = slot.index * B12_SNAP.maxHitsPerAttack
  const n = Math.min(hits.length, B12_SNAP.maxHitsPerAttack)
  let any = false
  for (let i = 0; i < n; i += 1) {
    const h = hits[i]
    const scale = b12SnapScale(t - h.strikeAtMs)
    const along = scale > 0 ? b12SnapAlong(snapshot, h.index) : -1
    if (along < 0) { if (slot.show) state.snaps.setMatrixAt(base + i, HIDDEN); continue }
    const angle = snapshot.rayAnglesRad[h.index]
    _p.set(snapshot.originXZ[0] + Math.sin(angle) * along, B12_SNAP.heightUnits, snapshot.originXZ[1] + Math.cos(angle) * along)
    // 별 끝 하나가 직선 방향을 가리키고, 터지는 동안 조금 돈다(시각 = 그 알의 경과 시간).
    _q.setFromAxisAngle(_up, angle + (t - h.strikeAtMs) * 0.004)
    _s.setScalar(scale)
    _m.compose(_p, _q, _s)
    state.snaps.setMatrixAt(base + i, _m)
    any = true
  }
  if (any || slot.show) state.dirty = true
  if (!any && slot.show) for (let i = 0; i < B12_SNAP.maxHitsPerAttack; i += 1) state.snaps.setMatrixAt(base + i, HIDDEN)
  slot.show = any
}

/** 프레임 끝: 이번 프레임에 안 보인 공격(스냅샷이 맵에서 빠짐)을 숨긴다. */
export function endB12PropsFrame(state, frame) {
  releaseStaleAttackSlots(state.slots, frame, hideSlot)
  if (!state.dirty) return
  state.dirty = false
  let any = false
  const { slots } = state.slots
  for (let i = 0; i < slots.length; i += 1) any = any || slots[i].show
  state.snaps.visible = any
  state.snaps.instanceMatrix.needsUpdate = true
}

/** 판 재시작(resetKey): 전부 숨긴다. GPU 버퍼는 그대로. */
export function resetB12Props(state) {
  resetAttackSlots(state.slots, hideSlot)
  state.dirty = true
  endB12PropsFrame(state, -3)
}

/** 레이어 언마운트(스테이지 끝) 때만. */
export function disposeB12Props(state) {
  state.group.removeFromParent()
  state.snaps.dispose()
  state.geometry.dispose()
  state.material.dispose()
}

export const B12_BOSS_PROPS = Object.freeze({
  bossType: 'B12',
  patternIds: B12_PROP_PATTERN_IDS,
  create: createB12Props,
  update: updateB12Props,
  endFrame: endB12PropsFrame,
  reset: resetB12Props,
  dispose: disposeB12Props,
})
// 보스 타입으로만 붙는다(스테이지 id 없음): ExpansionBossPropLayer가 스테이지 데이터의 보스로 고른다.
registerBossPropModule(B12_BOSS_PROPS)
