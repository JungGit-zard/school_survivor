// 테스트 페이지의 샌드박스 빌드 프리셋(패시브·영구 강화·보스 패시브·옷) — P3 패키지가 이 파일을 채운다.
// 지금은 자리만 있다: 아무것도 바꾸지 않고 false를 돌려준다(버튼은 「준비중」으로 보인다).
// 채울 때도 지킬 것: useGameStore.getState().qaSandboxRun !== true면 아무것도 하지 않고 false.
export const QA_RUN_BUILD_READY = false

export function applyQaRunBuild(_build) {
  return false
}
