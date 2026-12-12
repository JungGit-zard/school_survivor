// 보스 공격 소품 셰이더 예열(plan_v2 공통 규칙 10). W0 뼈대: 지금은 빈 그룹이다.
//
// 보스는 약 192초에 나온다 — 스테이지 진입 예열(StageEntryRuntimeDiagnostics, gl.compileAsync) 뒤다. 소품이 새 재질 키를 쓰면
// 그 재질과 같은 생성 함수(= 같은 프로그램 키)의 스텁 메시를 여기 숨긴 채(visible=false, 드로콜 0) 붙여 둔다.
// 패턴은 EscapePortal.jsx의 EscapePortalShaderPrewarm과 같다: 마운트 때 만들고 스테이지 도중 떼지 않는다(dispose하면 프로그램이 지워진다).
// 기존 재질(getCachedToonMat, getSharedOutlineMat, 텔레그래프 MeshBasic 플래그, B04 ingredient 재질)을 재사용하는 소품은 여기 넣지 않아도 된다.
// 통과 조건: 보스 등장 전과 모든 공격 1회 후 gl.info.programs.length 동일.
// props.stageId(Game.jsx가 넘긴다): 그 스테이지 보스의 스텁만 붙인다(W1~W4가 각자 자기 스테이지 줄만 채운다).
export default function BossPropShaderPrewarm() {
  return <group name="boss-prop-shader-prewarm" visible={false} />
}
