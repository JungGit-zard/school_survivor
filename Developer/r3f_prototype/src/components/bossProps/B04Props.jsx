// B04 주방장(S4) 공격 소품 — plan_v2 W2. W0 뼈대: 마운트 자리만 있고 아직 아무것도 그리지 않는다.
//
// 읽는 ref(props.refs, bossPropRefs.js): b04NextIngredientRef { kind, fireCount } · b04SoupBlastRef · soupChainRef ·
//   panFanRef · panEggsRef · chefPhaseRef · chefTelegraphElapsedRef · chargeStateRef · chargeStateElapsedRef · groupRef.
// 월드 소품 props: refs, soupBlast(Enemy의 b04SoupBlastVisual { phase, circles }), stageId.
// 공통 규칙(plan_v2): 그림만 · useFrame 할당 0 · Math.random 금지 · enemyProjectilePool 불변(재료는 공유 ingredient 재질, 자기 InstancedMesh).
// 다음 재료: b04NextIngredientRef.kind는 Enemy.jsx 발사 지점에서 chefIngredientKindAt(카운터)를 ++ 없이 읽은 값이다.
//   fireCount가 바뀌는 프레임 = 손에서 사라지고 발사체가 나오는 프레임.

/** 월드 소품(국자·국물 튐·거품·파 조각). Enemy.jsx의 보스 특수기 바닥 표시 옆에 마운트된다. */
export function B04WorldProps() {
  return null
}

/** 손 소품(다음 재료·식칼 겨누기). ZombieMesh B04 chefArmR의 마지막 자식(chefPanRig 뒤). props: reg, animPhase, refs, hitFlash. */
export function B04HeldProps() {
  return null
}
