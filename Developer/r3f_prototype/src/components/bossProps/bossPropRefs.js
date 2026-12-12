// 2026-12-13 보스 공격 소품(plan_v2 — W:/ezs-work/wf1212/out/bossprops/plan_v2.md). W0 뼈대.
//
// 그림만이다. 소품은 아래 ref들의 기존 상태·경과시간 값만 읽는다(별도 타이머 금지 — 일시정지·레벨업 때 같이 멈춘다).
// 규칙 상태를 쓰지 않는다. ref 객체 자체를 담으므로 Enemy.jsx가 .current를 새 객체로 바꿔도 그대로 따라간다.
import { createContext } from 'react'

// Enemy.jsx가 게임 보스(B01~B04)의 EnemyVisual만 이 Provider로 감싼다. 타이틀·Graphics Studio·로비 보스 카드에는
// Provider가 없어 값이 null → ZombieMesh가 손 소품(B0xHeldProps)을 아예 마운트하지 않는다(타이틀 불변).
export const BossPropRefsContext = createContext(null)

/**
 * Enemy.jsx 마운트 때 한 번 만든다. 키 이름 = Enemy.jsx 변수 이름(chargeState만 chargeStateRef).
 *   공통: groupRef(보스 몸 그룹 — 회전 = 판정 방향), chargeStateRef, chargeStateElapsedRef(ms), enemyAgeMsRef(ms, 게임시간)
 *   B01: mathSwingFanRef, compassRef
 *   B02: attendanceSlamRef, rollCallRef, b02BlockadeRef
 *   B03: b03ShuttleRef, dodgeRef
 *   B04: b04SoupBlastRef, soupChainRef, panFanRef, panEggsRef, chefPhaseRef, chefTelegraphElapsedRef,
 *        b04NextIngredientRef({ kind: 다음 재료 kind, fireCount: 지금까지 던진 수 — 바뀌는 프레임 = 발사체가 나오는 프레임 })
 */
export function createBossPropRefs(refs) {
  return Object.freeze({ ...refs })
}
