// 「한 무리 더!」 알림 다리: 스폰 경로(Enemies, 프레임 루프) → HUD의 ExtraPackToast.
// 프레임 루프에서 불리므로 할당도 React 갱신도 없이 끝난다. 실제로 띄울 때만 듣는 쪽을 깨운다.
import { getRuntimeElapsedMs } from './gameRuntimeTime.js'

// 추가 무리는 8초마다 올 수 있다. 알림은 게임 시계(일시정지 중에는 멈춤) 30초에 한 번까지만.
export const EXTRA_PACK_NOTICE_GAP_MS = 30_000
export const EXTRA_PACK_NOTICE_SHOW_MS = 1500

let listener = null
let lastShownMs = -Infinity

// fn은 알림을 실제로 띄웠으면 true를 돌려준다. 경고에 밀려 건너뛴 알림은 30초 간격을 쓰지 않는다.
export function setExtraPackListener(fn) {
  listener = fn
  return () => { if (listener === fn) listener = null }
}

export function announceExtraPack() {
  if (!listener) return
  const nowMs = getRuntimeElapsedMs()
  if (nowMs - lastShownMs < EXTRA_PACK_NOTICE_GAP_MS) return
  if (listener()) lastShownMs = nowMs
}

// 새 판이 시작될 때 부른다.
export function resetExtraPackNotice() {
  lastShownMs = -Infinity
}
