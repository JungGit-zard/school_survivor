// B01 수학 선생(S1) 공격 소품 — plan_v2 W1. W0 뼈대: 마운트 자리만 있고 아직 아무것도 그리지 않는다.
//
// 읽는 ref(props.refs, bossPropRefs.js): mathSwingFanRef { active, x, z, yaw, progress, impactAgeMs } · compassRef ·
//   chargeStateRef · chargeStateElapsedRef · groupRef.
// 공통 규칙(plan_v2): 그림만 · useFrame 할당 0 · Math.random 금지 · 마운트 때 생성 · 단단한 물체만 외곽선 1.08 ·
//   userData studioNonTunable/studioNonFocusable · 판정 방향은 몸통 회전 그대로(자식만 회전).

/** 월드 소품(분필 쓸기 자국·분필 먼지). Enemy.jsx의 보스 특수기 바닥 표시 옆에 마운트된다(마틸다 제외). */
export function B01WorldProps() {
  return null
}

/**
 * 손 소품(삼각자 꺼내기·돌진 때 창처럼 겨누기). ZombieMesh B01 armR의 마지막 자식 자리 — 앞 파츠의 Studio 숫자 경로가 밀리지 않는다.
 * props: reg(ZombieMesh 파트 등록 함수), animPhase, refs, hitFlash. 타이틀·Studio·로비 카드에는 마운트되지 않는다.
 */
export function B01HeldProps() {
  return null
}
