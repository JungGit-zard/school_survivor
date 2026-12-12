// 테스트 세션 문구(2026-12-13 폰 QA): 판에서 나가기 확인창이 「점수는 랭킹에 기록돼요」라고 했지만 테스트 판은
// 아무것도 저장하지 않는다. 문구 사전(locales)과 HUD는 다른 세션 소유라 손대지 않고, 테스트 페이지가 열린
// 페이지 로드에서만 해당 키의 값을 이번 메모리에서 바꿔 둔다. 테스트 페이지를 떠나는 길은 새로고침뿐이라
// 일반 게임에는 닿지 않는다(isTestSession()이 아니면 아무것도 하지 않는다).
import ko from '../../lib/locales/ko.js'
import en from '../../lib/locales/en.js'
import ja from '../../lib/locales/ja.js'
import { isTestSession } from '../../lib/testSession.js'

export const TEST_SESSION_COPY = Object.freeze({
  ko: Object.freeze({
    'hud.confirmLobbyBody': '테스트 판 — 점수는 기록되지 않아요.',
    'hud.confirmResultExitBody': '결과 화면을 닫고 나가요. 테스트 판 — 점수는 기록되지 않아요.',
  }),
  en: Object.freeze({
    'hud.confirmLobbyBody': 'Test run — your score is not recorded.',
    'hud.confirmResultExitBody': 'This closes the result screen. Test run — the score is not recorded.',
  }),
  ja: Object.freeze({
    'hud.confirmLobbyBody': 'テストプレイ — スコアは記録されません。',
    'hud.confirmResultExitBody': '結果画面を閉じて戻ります。テストプレイ — スコアは記録されません。',
  }),
})

const DICTS = { ko, en, ja }

export function applyTestSessionCopy() {
  if (!isTestSession()) return false
  for (const [locale, entries] of Object.entries(TEST_SESSION_COPY)) Object.assign(DICTS[locale], entries)
  return true
}
