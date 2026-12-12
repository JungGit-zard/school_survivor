// 테스트 세션(2026-12-12, Terry: "모든 구현항목이 버튼으로 되어 있고 들어가서 바로바로 해볼 수 있어야 돼").
// 테스트 페이지가 열린 페이지 로드는 처음부터 끝까지 "쓰기 없는" 세션이다: 진행도·클라우드 저장·랭킹·
// 스테이지 결과 칸·GA4·게스트 이전이 모두 이 판정 하나를 읽고 멈춘다.
// - 웹: 주소가 정확히 /test 또는 /test/ 일 때(/testing 아님). 모듈을 처음 읽을 때 한 번 고정한다.
// - QA 앱 빌드(VITE_QA_APP=1): Terry 폰에만 설치하는 별도 앱이라 어느 주소든 테스트 세션이다.
// 테스트 페이지를 떠나는 길은 전체 새로고침(location.assign)뿐이라 판정이 한 로드 안에서 바뀌지 않는다.
// import 없음 — 저장·인증 모듈이 순환 없이 읽을 수 있어야 한다.

const TEST_PATHNAMES = new Set(['/test', '/test/'])

export function isTestSessionPathname(pathname) {
  return typeof pathname === 'string' && TEST_PATHNAMES.has(pathname)
}

// env 인자는 테스트 주입용. 프로덕션 빌드에서 import.meta.env.VITE_QA_APP은 빌드 상수로 치환된다.
export function isQaAppBuild(env = import.meta.env) {
  return env?.VITE_QA_APP === '1'
}

// QA 앱 빌드는 라이브 Firebase를 열지 않는다(lib/firebaseAuth.js isFirebaseDisabledInThisBuild).
// 랭킹 화면은 빈 목록에 이 안내를 붙인다.
export const TEST_RANKING_NOTE = '테스트 — 실제 랭킹 아님'

let latched = isQaAppBuild() || isTestSessionPathname(globalThis.location?.pathname)

export function isTestSession() {
  return latched
}

export function _setTestSessionForTests(value) {
  latched = value === true
}
