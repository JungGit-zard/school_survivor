// B10 교감(S5) 공격 소품 — plan_v2 W3. W0 뼈대: 풀·그림 없이 공격 id 슬롯만 돈다.
//
// 결재 라인(b10_p1): 도장마다 타격 150ms 전부터 거대 도장이 내려와 쿵 · 결재판 휘두르기(b10_p2): 850~1000ms 반경 3.2 ±60° 쓸기 자국 + 서류 8장.
// ExpansionBossPropLayer(GameCanvas, 스테이지 내내 살아 있음)가 patternId로 이 모듈에 스냅샷을 넘긴다. 스냅샷은 읽기만 한다
// (elapsedMs·windupMs·activeMs·phase·originXZ·yaw·special 필드 — 별도 타이머 금지). disposeExpansionTelegraphVisual 경로를 타지 않는다.
// 규칙(plan_v2): 마운트(create) 때 자기 InstancedMesh 풀을 만든다(상한 고정) · update/endFrame 할당 0 · Math.random 금지 ·
//   움직이는 인스턴스 frustumCulled=false · 큰 반투명 겹침 금지 · userData studioNonTunable/studioNonFocusable.
import * as THREE from 'three'
import { acquireAttackSlot, createAttackSlots, releaseStaleAttackSlots, resetAttackSlots } from './attackSlots.js'

export const B10_PROP_PATTERN_IDS = Object.freeze(['b10_p1', 'b10_p2'])
// 동시에 그릴 공격 수 상한(격노 거울 스냅샷 포함).
const ATTACK_CAPACITY = 2

function hideSlot() {
  // W3: 이 슬롯의 인스턴스를 숨긴다(count/visible). 지오메트리·재질은 그대로 둔다.
}

/** 스테이지 진입(레이어 마운트) 때 한 번. parent = 레이어 그룹. */
export function createB10Props(parent) {
  const group = new THREE.Group()
  group.name = 'b10-boss-props'
  group.userData.studioNonTunable = true
  group.userData.studioNonFocusable = true
  parent.add(group)
  return { group, slots: createAttackSlots(ATTACK_CAPACITY) }
}

/** 살아 있는 스냅샷 하나(patternId가 위 목록). 같은 attackId면 windup→active→recovery 내내 같은 슬롯이다. */
export function updateB10Props(state, snapshot, frame) {
  const slot = acquireAttackSlot(state.slots, snapshot.attackId ?? snapshot.key, frame)
  if (!slot) return
}

/** 프레임 끝: 이번 프레임에 안 보인 공격(스냅샷이 맵에서 빠짐)을 숨긴다. */
export function endB10PropsFrame(state, frame) {
  releaseStaleAttackSlots(state.slots, frame, hideSlot)
}

/** 판 재시작(resetKey): 전부 숨긴다. GPU 버퍼는 그대로. */
export function resetB10Props(state) {
  resetAttackSlots(state.slots, hideSlot)
}

/** 레이어 언마운트(스테이지 끝) 때만. */
export function disposeB10Props(state) {
  state.group.removeFromParent()
}

export const B10_BOSS_PROPS = Object.freeze({
  bossType: 'B10',
  stageId: 'stage5',
  patternIds: B10_PROP_PATTERN_IDS,
  create: createB10Props,
  update: updateB10Props,
  endFrame: endB10PropsFrame,
  reset: resetB10Props,
  dispose: disposeB10Props,
})
