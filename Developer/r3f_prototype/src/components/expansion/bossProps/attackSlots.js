// 보스 공격 소품(S5~S8) 공용: 공격 id(snapshot.attackId)별 고정 슬롯 표. 할당 0(슬롯은 만들 때 한 번만 만든다).
//
// 텔레그래프 오브젝트가 아니라 attackId로 묶는다 — 같은 공격이 windup → active → recovery로 넘어가도 같은 슬롯이 이어진다
// (기존 ExpansionHazardLayer는 페이즈가 바뀌면 텔레그래프를 다시 만든다. 소품은 그 경로를 타지 않는다).
// 슬롯 수는 고정 상한이다. 넘치면 그 공격은 소품 없이 지나간다(바닥 경고는 그대로 보인다).

/** makeSlot(index) → 슬롯 객체(모듈이 자기 인스턴스 인덱스 등을 담는다). 표는 { slots, capacity }. */
export function createAttackSlots(capacity, makeSlot = () => ({})) {
  const slots = new Array(capacity)
  for (let i = 0; i < capacity; i += 1) {
    const slot = makeSlot(i)
    slot.attackId = null
    slot.seenFrame = -1
    slots[i] = slot
  }
  return { slots, capacity }
}

/** 이 attackId의 슬롯(없으면 빈 슬롯을 잡는다, 가득이면 null). 이번 프레임에 봤다고 표시한다. 새로 잡았으면 slot.fresh = true. */
export function acquireAttackSlot(table, attackId, frame) {
  let free = null
  const { slots } = table
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]
    if (slot.attackId === attackId) { slot.seenFrame = frame; slot.fresh = false; return slot }
    if (free === null && slot.attackId === null) free = slot
  }
  if (free === null) return null
  free.attackId = attackId
  free.seenFrame = frame
  free.fresh = true
  return free
}

/** 이번 프레임에 안 보인 공격(스냅샷이 맵에서 빠짐)의 슬롯을 비운다. onRelease(slot)로 모듈이 인스턴스를 숨긴다. */
export function releaseStaleAttackSlots(table, frame, onRelease) {
  const { slots } = table
  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i]
    if (slot.attackId === null || slot.seenFrame === frame) continue
    if (onRelease) onRelease(slot)
    slot.attackId = null
    slot.seenFrame = -1
  }
}

/** 판 재시작(resetKey) 때: 전부 비운다. GPU 버퍼·지오메트리는 그대로 둔다. */
export function resetAttackSlots(table, onRelease) {
  releaseStaleAttackSlots(table, -2, onRelease)
}
