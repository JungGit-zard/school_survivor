// 스8 「새싹 상점가」 상점·반짝 세일·셔터·뻥튀기 소리 배정 정본 (2026-12-05 soundmini). 기획 Planner/stage8_market_street_plan_20261205.md §10.
// 음원은 전부 scripts/generate_sfx.mjs 자체 합성(할아버지 「뻥이요~」만 scripts/generate_voice_sfx.mjs 의사 음성).
//
// 누가 무엇을 내나(같은 소리가 두 번 나지 않게 한 곳만 낸다):
//  - 상점 UI(StageShopButton/StageShopCard — 결과를 아는 곳): 버튼 등장 '뽀롱'(cueShopButtonAppear), 카드 열기 '드르륵' /
//    못 엶(cueShopOpenResult), 사기 성공 동전 + 기쁨 4음과 먹는 것·물약이면 조금 뒤 '꿀꺽-위이잉'(cueShopPurchaseResult),
//    못 삼 '뿌-응'(cueShopRefuse 또는 cueShopPurchaseResult). 스토어 상점 동작은 소리를 내지 않는다(이중 재생 방지).
//  - 스토어(tickPlayerBuffs): 버프 남은 3초 '띡-띡'(버프마다 한 번) — 버프 시계를 미는 곳이라 여기서만 정확하다.
//  - 노점 컴포넌트(MarketBreakableStalls.jsx 프레임): 205초 셔터 「드르르륵 쾅」, 반짝 세일 예고 종 「딸랑딸랑」과 세일 끝 '딩-동'.
//    세일 배너 UI는 종을 따로 울리지 않는다.
//  - 뻥튀기(단계 C, components/MarketPopCannon.jsx): 예고 시작에 cuePopCannonWarning(), 터질 때 cuePopCannonBlast().
// 게임 시계는 카드 동안 멈춰 있으므로 상점 소리는 전부 ui: true(로그인 오버레이 판정·전투 상한과 무관한 UI 재생 경로).
// BGM은 건드리지 않는다(효과음은 BGM 위에 얹힐 뿐). emitSfx는 throw하지 않는다.
import { emitSfx } from './sfxEvents.js'

export const SHOP_SFX = Object.freeze({
  appear: 'shopAppear',
  cardOpen: 'shopCardOpen',
  buy: 'shopBuy',
  refuse: 'shopRefuse',
  buffStart: 'buffStart',
  buffEnding: 'buffEnding',
})

export const MARKET_EVENT_SFX = Object.freeze({
  saleBell: 'stage8SaleBell',
  saleEnd: 'stage8SaleEnd',
  shutter: 'stage8Shutter',
  popWhistle: 'stage8PopWhistle',
  popBlast: 'stage8PopBlast',
  popCall: 'stage8PopCall',
})

// 버프가 이만큼 남았을 때 '띡-띡' 한 번(게임 시계 ms).
export const BUFF_ENDING_WARN_MS = 3000
// 사기 성공음(동전 + 4음 0.53s)과 버프 시작음이 겹치지 않게 버프 시작을 조금 늦춘다(실시간 — 카드 동안 게임 시계는 멈춰 있다).
export const BUFF_START_DELAY_MS = 380

// 소리 없이 넘기는 구매 실패 — 플레이어가 누른 게 아니거나(카드 열리자마자·두 번 누름) 판이 바뀐 경우.
const SILENT_PURCHASE_REASONS = new Set(['card-just-opened', 'double-tap', 'stale-stage', 'stale-run', 'unknown-item', 'not-applied'])
const CONSUMABLE_EFFECTS = new Set(['buff', 'heal', 'maxHp'])

/** 스8 판 시작에 미리 받을 id(지금 배선된 것만 — 뻥튀기는 단계 C MarketPopCannon.jsx가 부른다). */
export function stage8ShopPreloadSfxIds() {
  return [
    SHOP_SFX.appear, SHOP_SFX.cardOpen, SHOP_SFX.buy, SHOP_SFX.refuse, SHOP_SFX.buffStart, SHOP_SFX.buffEnding,
    MARKET_EVENT_SFX.saleBell, MARKET_EVENT_SFX.saleEnd, MARKET_EVENT_SFX.shutter,
    MARKET_EVENT_SFX.popWhistle, MARKET_EVENT_SFX.popCall, MARKET_EVENT_SFX.popBlast,
  ]
}

function play(id, volume, extra) {
  try { emitSfx(extra ? { id, volume, ...extra } : { id, volume }) } catch { /* 소리는 선택 사항 */ }
}

/** 「가게 열기」 버튼이 화면에 나타난 순간(UI 담당이 부른다). */
export function cueShopButtonAppear() { play(SHOP_SFX.appear, 0.4, { ui: true }) }

/** openShop 결과. 열렸으면 미닫이 '드르륵', 못 열면 '뿌-응'. */
export function cueShopOpenResult(result) {
  if (!result) return
  if (result.ok) play(SHOP_SFX.cardOpen, 0.5, { ui: true })
  else if (result.reason !== 'not-playing') play(SHOP_SFX.refuse, 0.4, { ui: true })
}

/** 사기 전에 UI가 막은 경우(골드 부족·품절·로그인 필요 등 canBuy false) — '뿌-응'. */
export function cueShopRefuse() { play(SHOP_SFX.refuse, 0.4, { ui: true }) }

/** purchaseShopItem 결과. 성공 = 동전 + 기쁨 4음(먹는 것·물약이면 조금 뒤 '꿀꺽-위이잉'), 실패 = '뿌-응'. */
export function cueShopPurchaseResult(result, schedule = defaultSchedule) {
  if (!result) return
  if (result.ok) {
    play(SHOP_SFX.buy, 0.55, { ui: true })
    if (CONSUMABLE_EFFECTS.has(result.effect)) {
      try { schedule(() => play(SHOP_SFX.buffStart, 0.5, { ui: true }), BUFF_START_DELAY_MS) } catch { /* noop */ }
    }
    return
  }
  if (SILENT_PURCHASE_REASONS.has(result.reason)) return
  play(SHOP_SFX.refuse, 0.4, { ui: true })
}

function defaultSchedule(fn, ms) {
  if (typeof setTimeout === 'function') setTimeout(fn, ms)
  else fn()
}

/**
 * 버프 남은 시간이 prevMs → nowMs 사이에 BUFF_ENDING_WARN_MS를 지났으면 '띡-띡'(한 스텝에 하나만). 할당 없음.
 * buffs = player.buffs({ expiresAtMs }), 게임 시계 ms. 낸 경우 true.
 */
export function cueBuffEndingWarnings(buffs, prevMs, nowMs) {
  if (!Array.isArray(buffs) || buffs.length === 0 || !(nowMs > prevMs)) return false
  for (let i = 0; i < buffs.length; i += 1) {
    const end = buffs[i]?.expiresAtMs
    if (!Number.isFinite(end) || end <= nowMs) continue
    if (end - prevMs > BUFF_ENDING_WARN_MS && end - nowMs <= BUFF_ENDING_WARN_MS) {
      play(SHOP_SFX.buffEnding, 0.45)
      return true
    }
  }
  return false
}

/** 205초 셔터(노점·가게 셔터가 한꺼번에 내려가는 순간 한 번). */
export function cueShutterDown() { play(MARKET_EVENT_SFX.shutter, 0.7) }

/**
 * 반짝 세일 소리 추적. sale = stageShops.getFlashSaleAt(...) 결과(없으면 null). 프레임마다 불러도 된다(할당 없음).
 * 새 세일(saleKey가 바뀜)이 나타나면 종 「딸랑딸랑」, 진행 중이던 세일 창이 끝나면 '딩-동'.
 */
export function createFlashSaleSfxTracker() { return { saleKey: null, active: false, nextT: 0 } }
export function stepFlashSaleSfx(tracker, sale) {
  if (!tracker) return
  const key = sale?.saleKey ?? null
  if (key !== tracker.saleKey) {
    if (tracker.active) play(MARKET_EVENT_SFX.saleEnd, 0.5)
    tracker.saleKey = key
    tracker.active = false
    if (key) play(MARKET_EVENT_SFX.saleBell, 0.65)
  }
  if (key && sale.phase === 'active') tracker.active = true
}

/** 뻥튀기 예고 시작(1.5초 예고): 압력 휘슬 + 할아버지 「뻥이요~」. 단계 C 이벤트 코드가 부른다. */
export function cuePopCannonWarning() {
  play(MARKET_EVENT_SFX.popWhistle, 0.5)
  play(MARKET_EVENT_SFX.popCall, 0.75)
}

/** 뻥튀기 터짐 「뻥!」. 단계 C 이벤트 코드가 부른다. */
export function cuePopCannonBlast() { play(MARKET_EVENT_SFX.popBlast, 0.85) }
