// B03 체육 선생(S3) 공격 소품 — plan_v2 W2. W0 뼈대: 마운트 자리만 있고 아직 아무것도 그리지 않는다.
//
// 읽는 ref(props.refs, bossPropRefs.js): b03ShuttleRef { phase, passIndex, laneZ, startX, endX, ... } · dodgeRef { active, x, z, yaw, elapsedMs, thrown, hit } ·
//   chargeStateRef · chargeStateElapsedRef · groupRef.
// 월드 소품 props: refs, shuttle(Enemy의 b03ShuttleVisual), bounds({ halfX, halfZ }), stageId.
// 공통 규칙(plan_v2): 그림만 · useFrame 할당 0 · Math.random 금지 · 라바콘은 어떤 collider/sight 목록에도 넣지 않는다.
// 피구공: 손 공이 숨는 프레임 = 월드 공이 나오는 프레임(dodgeRef.thrown).

/** 월드 소품(셔틀런 라바콘). Enemy.jsx의 보스 특수기 바닥 표시 옆에 마운트된다. */
export function B03WorldProps() {
  return null
}

/**
 * 손 소품(피구공 안기). ZombieMesh B03의 두 팔(b01PeTeacherArmRRig · b01PeTeacherArmLRig) 각각의 마지막 자식.
 * props: reg, animPhase, refs, hitFlash, side('R' | 'L').
 */
export function B03HeldProps() {
  return null
}
