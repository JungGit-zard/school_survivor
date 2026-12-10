// 타이틀 "업데이트 노트" 버튼의 NEW 표시용 — 가장 최근 묶음 날짜만 둔다.
// 노트 본문(updateNotes.js)은 무거워서 모달을 열 때만 불러오므로, 타이틀은 이 날짜 하나만 정적으로 읽는다.
// updateNotes.test.js가 UPDATE_NOTES[0].date와 같은지 확인한다 — 새 묶음을 맨 위에 넣으면 이 값도 함께 바꾼다.
export const LATEST_UPDATE_NOTE_DATE = '2026-12-11'

// 최신 묶음이 이 일수 안이면 버튼에 NEW를 단다(저장소 없이 날짜만으로 판단, 한 번 열면 이번 접속 동안 숨김).
export const UPDATE_NOTE_NEW_WINDOW_DAYS = 21

export function isLatestUpdateNoteFresh(now = new Date()) {
  const latest = Date.parse(`${LATEST_UPDATE_NOTE_DATE}T00:00:00`)
  if (!Number.isFinite(latest)) return false
  const ageDays = (now.getTime() - latest) / 86400000
  return ageDays >= 0 && ageDays <= UPDATE_NOTE_NEW_WINDOW_DAYS
}
