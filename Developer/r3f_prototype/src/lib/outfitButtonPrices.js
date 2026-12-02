// 의상 화폐 "단추"(Terry 2026-11-29 승인) — 가격표와 한도의 단일 정본. import가 없는 잎 모듈이라
// firebaseProgress.js와 buttonCurrency.js가 순환 없이 같이 읽는다.
//
// database.rules.json이 같은 숫자를 하드코딩한다(progress/buttonTotal, progress/outfitUnlocks/<단추 옷 id>,
// runLedger/$run/buttons). 여기 값을 바꾸면 규칙도 같이 바꾸고 규칙을 먼저 배포한다
// (outfitButtonShop.rules.test.js가 두 쪽이 같은지 확인한다).
//
// 'santa'는 기간 한정 무료 의상이라 여기에 없다 — 절대 저장하지 않는다.
// 2차(Terry 2026-12-02): 검도부 30, 야구부 30, 밴드부 35, 도서부 25.
export const OUTFIT_BUTTON_PRICES = Object.freeze({ labcoat: 20, pajama: 25, kendo: 30, baseball: 30, marchingBand: 35, library: 25 })

export const BUTTON_SHOP_OUTFIT_IDS = Object.freeze(Object.keys(OUTFIT_BUTTON_PRICES))

// 스테이지 결과 하나가 실을 수 있는 단추 상한(드롭 1/300 — 30개면 9000킬, 넉넉한 여유).
// 서버 규칙도 쓰기 한 번에 buttonTotal이 이만큼만 늘 수 있게 막는다.
export const MAX_RUN_BUTTONS = 30

export const MAX_BUTTON_TOTAL = 1000000

export function isButtonShopOutfitId(value) {
  return typeof value === 'string' && Object.hasOwn(OUTFIT_BUTTON_PRICES, value)
}

export function getOutfitButtonPrice(outfitId) {
  return isButtonShopOutfitId(outfitId) ? OUTFIT_BUTTON_PRICES[outfitId] : null
}
