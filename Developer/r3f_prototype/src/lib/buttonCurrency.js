// 의상 화폐 "단추"(Terry 2026-11-29 승인) — 게임플레이·UI가 쓰는 작은 API.
//
// 저장 정본: 로그인 계정 users/{uid}/progress/buttonTotal (0 이상 정수).
//   - 판 도중에는 저장하지 않는다. 주운 단추는 스토어 runButtons에 쌓이고(useGameStore.addRunButtons),
//     스테이지가 끝날 때 결과 쓰기 한 번(runLedger 행 + progress/buttonTotal 증가)에 실린다.
//   - 단추 옷 구매는 살 때 한 번, 트랜잭션으로 차감 + progress/outfitUnlocks/{id} = 1.
// 게스트: 골드와 같다 — 이 모듈의 메모리에만 (새로고침하면 사라진다). 게스트는 살 수 없다(상점과 같은 규칙).
// localStorage·IndexedDB는 쓰지 않는다.
import {
  getFirebaseProgressRuntimeSnapshot,
  isFirebaseProgressHydrated,
  readFirebasePlayerProgressOrDefault,
  purchaseFirebaseOutfitWithButtons,
} from './firebaseProgress.js'
import { MAX_RUN_BUTTONS, OUTFIT_BUTTON_PRICES, getOutfitButtonPrice, isButtonShopOutfitId } from './outfitButtonPrices.js'

export { BUTTON_SHOP_OUTFIT_IDS, MAX_RUN_BUTTONS, OUTFIT_BUTTON_PRICES, getOutfitButtonPrice, isButtonShopOutfitId } from './outfitButtonPrices.js'

let guestSessionButtons = 0

function isGuestSession() {
  return !isFirebaseProgressHydrated() && !getFirebaseProgressRuntimeSnapshot().uid
}

// 계정(또는 게스트 세션)에 쌓인 단추. 지금 하고 있는 스테이지의 runButtons는 들어 있지 않다.
// 로그인했지만 진행도가 아직 오지 않았으면 0.
export function getButtonBalance() {
  if (isFirebaseProgressHydrated()) return readFirebasePlayerProgressOrDefault().buttonTotal ?? 0
  if (isGuestSession()) return guestSessionButtons
  return 0
}


// 한 판에서 더해 줄 수 있는 단추 수(스테이지당 상한). 스토어 addRunButtons가 쓴다.
export function clampRunButtons(current, add) {
  const now = Math.max(0, Math.floor(Number(current) || 0))
  const n = Math.max(0, Math.floor(Number(add) || 0))
  return Math.min(MAX_RUN_BUTTONS, now + n)
}

// 게스트 판 끝: 이번 판 단추를 세션 메모리에 더한다(로그인 계정은 스테이지 결과 쓰기가 맡는다).
export function addGuestSessionButtons(n) {
  if (!isGuestSession()) return false
  const add = Math.min(MAX_RUN_BUTTONS, Math.max(0, Math.floor(Number(n) || 0)))
  if (add === 0) return false
  guestSessionButtons += add
  return true
}

// 단추로 옷 사기. 로그인 + 진행도 수화 필요. 서버 트랜잭션이 끝난 뒤 결과를 돌려준다.
// { ok, reason: 'purchased'|'already-owned'|'insufficient'|'unknown-outfit'|'progressUnavailable'|..., price, buttonTotal }
export async function purchaseOutfitWithButtons(outfitId) {
  if (!isButtonShopOutfitId(outfitId)) return { ok: false, reason: 'unknown-outfit' }
  const price = getOutfitButtonPrice(outfitId)
  if (!isFirebaseProgressHydrated()) return { ok: false, reason: 'progressUnavailable', price }
  return purchaseFirebaseOutfitWithButtons({ outfitId })
}

export function _resetButtonCurrencyForTests() {
  guestSessionButtons = 0
}

// 가격표 확인용(옷장 UI).
export function listButtonShopOutfits() {
  return Object.entries(OUTFIT_BUTTON_PRICES).map(([id, price]) => ({ id, price }))
}
