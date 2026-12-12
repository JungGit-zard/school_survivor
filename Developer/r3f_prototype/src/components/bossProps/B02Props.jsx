// B02 복도 담임(S2) 공격 소품 — plan_v2 W1. W0 뼈대: 마운트 자리만 있고 아직 아무것도 그리지 않는다.
//
// 읽는 ref(props.refs, bossPropRefs.js): attendanceSlamRef { active, x, z, elapsedMs, slamsDone } · rollCallRef { active, elapsedMs, marks, marked, detonated } ·
//   b02BlockadeRef · chargeStateRef · chargeStateElapsedRef · groupRef.
// 월드 소품 props: refs, blockade(Enemy의 b02BlockadeVisual { phase, lineZs, ... }), bounds({ halfX, halfZ }), stageId.
// 공통 규칙(plan_v2): 그림만 · useFrame 할당 0 · Math.random 금지 · 마운트 때 생성 · 콘·표지판은 어떤 collider/sight 목록에도 넣지 않는다.

/** 월드 소품(종이 조각·떨어지는 출석부·봉쇄선 표지판 스탠드와 줄). Enemy.jsx의 보스 특수기 바닥 표시 옆에 마운트된다. */
export function B02WorldProps() {
  return null
}

/** 손 소품 자리. ZombieMesh B02 armR(b02ArmRRig)의 마지막 자식(출석부 리그 뒤). props: reg, animPhase, refs, hitFlash. */
export function B02HeldProps() {
  return null
}
