// 스테이지 8 「새싹 상점가」 상점 화면(uimini) 공용 — 아이콘·문구·「가게 열기」 버튼 머무름 판정·이번 판 상점 지출.
// 규칙(값·한도·세일·셔터)은 lib/stageShops.js와 스토어가 정본이다. 여기는 화면에 보이는 것만 다룬다.
// 기획 Planner/stage8_market_street_plan_20261205.md §5-5(폰에서 사는 흐름)·§5-6·§10.
import { t } from './i18n.js'
import { BUFF_STATS } from './playerBuffs.js'
import { SHOP_EFFECT_KINDS } from './stageShops.js'

// 「가게 열기」 버튼: 반경 안에 이만큼 머물러야 뜬다(기획 §5-5 1). 지나가기만 하면 안 뜬다.
export const SHOP_BUTTON_DWELL_MS = 300
// 이미 뜬 버튼은 반경 경계에서 한두 번(100ms 폴링) 벗어나도 바로 꺼지지 않는다 — 좀비에 밀리거나 조이스틱이 흔들릴 때 깜빡임 방지.
export const SHOP_BUTTON_EXIT_GRACE_MS = 200
// 같은 가게로 이만큼 안에 다시 들어오면 0.3초를 다시 기다리지 않는다(경계 흔들림).
export const SHOP_BUTTON_REARM_MS = 800
export const SHOP_PROXIMITY_POLL_MS = 100
// 카드가 열리고 이 시간 동안의 누름은 조용히 무시한다(스토어 SHOP_CARD_INPUT_GUARD_MS와 같은 값).
export const SHOP_CARD_UI_GUARD_MS = 300
export const SHOP_FEEDBACK_MS = 1600
// 버프 아이콘은 남은 시간이 이 아래면 깜빡인다.
export const BUFF_BLINK_MS = 5000
export const BUFF_ROW_MAX = 4
export const SHOP_SHUTTER_NOTICE_MS = 2600

// 품목 아이콘(그림 문자 + 바탕색). 물약은 같은 병 그림을 색으로 가른다.
const ITEM_ICONS = Object.freeze({
  bungeoppang:        Object.freeze({ glyph: '🐟', bg: '#f6c26b' }),
  fishcakeBroth:      Object.freeze({ glyph: '🍢', bg: '#f3d9a4' }),
  spicyTteokbokki:    Object.freeze({ glyph: '🌶️', bg: '#ff8f7a' }),
  honeyHotteok:       Object.freeze({ glyph: '🥞', bg: '#ffd56b' }),
  eggBread:           Object.freeze({ glyph: '🥚', bg: '#fff1b8' }),
  roastedSweetPotato: Object.freeze({ glyph: '🍠', bg: '#d7a3e0' }),
  redPotion:          Object.freeze({ glyph: '🧪', bg: '#ff6b6b' }),
  orangePotion:       Object.freeze({ glyph: '🧪', bg: '#ffa94d' }),
  bluePotion:         Object.freeze({ glyph: '🧪', bg: '#74c0fc' }),
  greenPotion:        Object.freeze({ glyph: '🧪', bg: '#69db7c' }),
  purplePotion:       Object.freeze({ glyph: '🧪', bg: '#c78bf2' }),
  yellowPotion:       Object.freeze({ glyph: '🧪', bg: '#ffe066' }),
  workbookBundle:     Object.freeze({ glyph: '📚', bg: '#a5d8ff' }),
  cheerSticker:       Object.freeze({ glyph: '⭐', bg: '#ffe8a3' }),
})
const FALLBACK_ICON = Object.freeze({ glyph: '🛍️', bg: '#e9ecef' })

export function getShopItemIcon(itemId) {
  return ITEM_ICONS[itemId] ?? FALLBACK_ICON
}

export function shopItemName(itemId, nameKo) {
  return t(`shop.item.${itemId}`, null, nameKo ?? itemId)
}

export function shopSellerName(shopId, nameKo) {
  return t(`shop.seller.${shopId}`, null, nameKo ?? shopId)
}

function trimNumber(value) {
  return String(Math.round(value * 100) / 100)
}

// 효과 한 줄(카드). 예: 「공격력 ×1.15 · 60초」, 「HP +20」.
export function formatShopEffect(effect) {
  if (!effect) return ''
  if (effect.kind === SHOP_EFFECT_KINDS.HEAL) return t('shop.effect.heal', { hp: effect.hp })
  if (effect.kind === SHOP_EFFECT_KINDS.MAX_HP) return t('shop.effect.maxHp', { hp: effect.hp })
  if (effect.kind === SHOP_EFFECT_KINDS.TEXTBOOKS) return t('shop.effect.textbooks', { count: effect.count, xp: effect.count * effect.xpEach })
  if (effect.kind === SHOP_EFFECT_KINDS.BUFF) {
    const sec = Math.round(effect.durationMs / 1000)
    if (effect.stat === BUFF_STATS.DAMAGE_TAKEN) return t('shop.effect.damageTaken', { pct: Math.round((1 - effect.value) * 100), sec })
    return t(`shop.effect.${effect.stat}`, { value: trimNumber(effect.value), sec })
  }
  return ''
}

// 살 수 없는 까닭(쉬운 말, 카드 품목 아래 한 줄).
const REASON_KEYS = Object.freeze({
  'insufficient-gold': 'shop.reason.insufficientGold',
  'sold-out': 'shop.reason.soldOut',
  'full-health': 'shop.reason.fullHealth',
  'login-required': 'shop.reason.loginRequired',
  'out-of-range': 'shop.reason.outOfRange',
  shutter: 'shop.reason.shutter',
  'shop-closed': 'shop.reason.shopClosed',
  'vendor-raging': 'shop.reason.vendorRaging',
  // 스토어 purchaseShopItem만 내는 거절(evaluateShopPurchase에는 없음): 「문제집 묶음」을 받을 교과서 필드(Enemies.jsx 구독)가 없을 때.
  // 플레이어가 고칠 수 없는 배선 문제라 따로 문장을 만들지 않고 일반 「지금은 살 수 없어요」로 보인다(2026-12-05 UI 리뷰 빈칸 정리).
  unavailable: 'shop.reason.blocked',
})
// 사기 버튼에 들어갈 짧은 말.
const SHORT_KEYS = Object.freeze({
  'insufficient-gold': 'shop.short.insufficientGold',
  'sold-out': 'shop.short.soldOut',
  'full-health': 'shop.short.fullHealth',
  'login-required': 'shop.short.loginRequired',
})
// 스토어가 조용히 거절하는 것(카드 직후 300ms·두 번 누름) — 오류를 띄우지 않는다.
export const SILENT_SHOP_REASONS = Object.freeze(new Set(['card-just-opened', 'double-tap']))

export function shopReasonText(reason) {
  return t(REASON_KEYS[reason] ?? 'shop.reason.blocked')
}

export function shopReasonShort(reason) {
  return t(SHORT_KEYS[reason] ?? 'shop.short.blocked')
}

export function buffStatName(stat) {
  return t(`shop.buff.stat.${stat}`)
}

// --- 「가게 열기」 버튼 머무름 판정(순수) --------------------------------------------------------------
// step(nowMs, hit) — hit는 selectShopInRange의 결과({ shopId, canOpen, ... } | null). 띄울 shopId | null을 돌려준다.
//  - 같은 판매처 반경 안에 SHOP_BUTTON_DWELL_MS 이상 머물러야 뜬다(지나가기만 하면 안 뜸).
//  - 열 수 없는 상태(셔터·부서짐·화난 주인)면 즉시 숨기고, 다시 띄우려면 처음부터 머물러야 한다.
//  - 이미 뜬 버튼은 반경 밖으로 EXIT_GRACE 안에 돌아오면 그대로, 꺼진 뒤 REARM 안에 같은 가게로 돌아오면 바로 다시 뜬다.
export function createShopButtonTracker({
  dwellMs = SHOP_BUTTON_DWELL_MS,
  graceMs = SHOP_BUTTON_EXIT_GRACE_MS,
  rearmMs = SHOP_BUTTON_REARM_MS,
} = {}) {
  let candidateId = null
  let candidateSinceMs = 0
  let shownId = null
  let lastSeenId = null
  let lastSeenMs = -Infinity

  function hide() {
    shownId = null
    return null
  }

  return {
    step(nowMs, hit) {
      if (hit && hit.canOpen === false) {
        // 화난 주인·셔터·닫힌 가게: 버튼을 아예 띄우지 않고, 머무름도 처음부터.
        candidateId = null
        lastSeenId = null
        return hide()
      }
      if (!hit) {
        candidateId = null
        if (shownId && nowMs - lastSeenMs <= graceMs) return shownId
        return hide()
      }
      const id = hit.shopId
      if (shownId === id) {
        lastSeenMs = nowMs
        return shownId
      }
      if (lastSeenId === id && nowMs - lastSeenMs <= rearmMs) {
        shownId = id
        lastSeenMs = nowMs
        return shownId
      }
      if (candidateId !== id) {
        candidateId = id
        candidateSinceMs = nowMs
        shownId = null
      }
      if (nowMs - candidateSinceMs >= dwellMs) {
        shownId = id
        lastSeenId = id
        lastSeenMs = nowMs
        return shownId
      }
      return null
    },
    // 탭이 거절됐을 때(반경 밖 등) 곧바로 숨기고 처음부터 머물게 한다.
    forget() {
      candidateId = null
      lastSeenId = null
      lastSeenMs = -Infinity
      shownId = null
    },
    get shownId() { return shownId },
  }
}

// --- 이번 판 상점 지출(결과창 한 줄, 화면 전용) -------------------------------------------------------
// 스토어는 판이 끝나면 구매 기록을 비운다(저장하지 않음). 결과창이 「상점에서 쓴 골드」를 보이도록 카드가 성공한 구매만
// 판(gameKey)별로 여기 더해 둔다. 저장·지출 기록과는 무관하다(지출 정본은 스토어의 addStageSlotGoldSpent).
let runSpend = { gameKey: null, gold: 0 }

export function recordShopRunSpend(gameKey, gold) {
  if (!(gold > 0)) return
  if (runSpend.gameKey !== gameKey) runSpend = { gameKey, gold: 0 }
  runSpend = { gameKey, gold: runSpend.gold + gold }
}

export function getShopRunSpend(gameKey) {
  return runSpend.gameKey === gameKey ? runSpend.gold : 0
}

export function _resetShopRunSpendForTests() {
  runSpend = { gameKey: null, gold: 0 }
}
