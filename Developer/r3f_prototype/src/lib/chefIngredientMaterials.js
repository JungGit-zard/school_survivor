// B04 주방장 재료 재질 공유 자리(싱글턴). 재질을 만드는 정본은 PooledEnemyProjectileLayer.jsx다 — 그 모듈이 로드될 때
// provideChefIngredientMaterials(만드는 함수)를 등록하고, 처음 getChefIngredientMaterials()를 부를 때 한 번 만든다.
// 던진 재료(레이어)와 보스 공격 소품(components/bossProps/B04Props.jsx: 손 재료·격노 식칼·국자·거품·파·국물 튐)이
// "같은 재질 객체"를 쓴다 → 소품 때문에 새 셰이더 프로그램이 생기지 않는다(plan_v2 규칙 10). 레이어는 스테이지 진입 때 마운트되므로
// 진입 예열(gl.compileAsync — 숨은 메시 재질도 돈다)이 이 프로그램을 미리 만든다.
// 앱 수명 동안 하나만 둔다(getCachedToonMat 캐시와 같은 방식) — 레이어 언마운트 때 dispose하지 않는다.
// 이 모듈은 아무것도 import하지 않는다: ZombieMesh → B04Props → 여기 경로가 ZombieInstanceLayer(→ ZombieMesh) 순환을 만들지 않는다.

let factory = null
let shared = null

/** PooledEnemyProjectileLayer.jsx 모듈 로드 때 한 번: () => ({ body, outline }). */
export function provideChefIngredientMaterials(create) {
  if (typeof create === 'function' && !factory) factory = create
}

/** { body: 재료 몸통(MeshToon, vertexColors), outline: 외곽선 헐(BackSide MeshBasic) } — 아직 레이어 모듈이 없으면 null. */
export function getChefIngredientMaterials() {
  if (!shared && factory) shared = factory()
  return shared
}
