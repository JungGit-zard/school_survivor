// 스테이지 8 「새싹 상점가」 상점 규칙(기획 정본 Planner/stage8_market_street_plan_20261205.md §5·§6-1).
// 화면은 여기 없다(uimini). 여기는 판매처·품목·값·판당 한도·반짝 세일·205초 셔터의 규칙과, 스토어 상태를 읽는 순수 판정만 둔다.
//
// 판매처 자리·카운터 반경·품목 목록은 EXPANSION_STAGES.stage8.layout(marketStalls·marketShops)이 정본이다 — 좌표를 여기 다시 쓰지 않는다.
// 세일 시각·순서·창 길이·값 배율·+1·셔터 초는 EXPANSION_STAGES.stage8.flashSale이 정본이다.
//
// 거리: 1블록 = 4u(Bang_Rules.md). 스8 노점 카운터 반경 1.0u(0.25블록), 건물 매대 1.6u(0.4블록).
// 모든 값은 기획 §5-3의 1차 제안값(balanceqa 확인 전).
import { EXPANSION_STAGES } from './expansionContent.js'
import { isWithinStageVendingRange } from './stageVending.js'
import { BUFF_STATS } from './playerBuffs.js'
import { CLASSIC_CART_SHOP_ID, CLASSIC_CART_SHOP_NAME_KO, getClassicCartStall } from './classicCartStalls.js'
import { getStallStageRules } from './bungeoppangStall.js'

export const SHOP_EFFECT_KINDS = Object.freeze({
  HEAL: 'heal',           // 즉시 HP 회복(최대 HP를 넘지 않음, 꽉 차면 못 삼)
  BUFF: 'buff',           // 시간 버프(playerBuffs.js)
  MAX_HP: 'maxHp',        // 이번 판 끝까지 최대 HP +n, 지금 HP도 +n
  TEXTBOOKS: 'textbooks', // 발밑에 교과서 n권
})

// 품목 14종(기획 §5-3 표). limitPerRun = 판당 한도(재고 = 한도, 다시 채움 = 반짝 세일 +1뿐).
// saleExtraAllowed = 반짝 세일 +1을 받는가. 회복·재생 4종(붕어빵·빨간 물약·어묵 국물·보라 물약)은 받지 않는다 —
// 세일 반값은 그대로(2026-12-05 balanceqa 필수 수정: 판 안 회복 상한).
const NO_SALE_EXTRA_ITEM_IDS = new Set(['bungeoppang', 'redPotion', 'fishcakeBroth', 'purplePotion'])
const item = (id, nameKo, priceGold, limitPerRun, effect) => Object.freeze({
  id, nameKo, priceGold, limitPerRun, effect: Object.freeze(effect), saleExtraAllowed: !NO_SALE_EXTRA_ITEM_IDS.has(id),
  balanceStatus: 'provisional-not-owner-approved',
})
// 이 품목이 세일 창에서 받는 +n(받지 않는 품목은 0). 구매 기록의 saleExtra도 이 규칙으로 읽는다.
function saleExtraFor(shopItem, extra) {
  return shopItem?.saleExtraAllowed === false ? 0 : Math.max(0, Math.floor(extra ?? 0) || 0)
}
const buff = (stat, value, durationSec) => ({ kind: SHOP_EFFECT_KINDS.BUFF, stat, value, durationMs: durationSec * 1000 })

export const STAGE_SHOP_ITEMS = Object.freeze({
  bungeoppang:        item('bungeoppang', '따끈 붕어빵', 3, 2, { kind: SHOP_EFFECT_KINDS.HEAL, hp: 20 }),
  fishcakeBroth:      item('fishcakeBroth', '어묵 국물', 4, 2, buff(BUFF_STATS.REGEN, 1, 30)),
  spicyTteokbokki:    item('spicyTteokbokki', '매운 떡볶이', 6, 2, buff(BUFF_STATS.ATTACK, 1.15, 60)),
  honeyHotteok:       item('honeyHotteok', '꿀호떡', 5, 2, buff(BUFF_STATS.MOVE_SPEED, 1.10, 60)),
  eggBread:           item('eggBread', '계란빵', 8, 1, { kind: SHOP_EFFECT_KINDS.MAX_HP, hp: 10 }),
  roastedSweetPotato: item('roastedSweetPotato', '군고구마', 5, 2, buff(BUFF_STATS.DAMAGE_TAKEN, 0.90, 60)),
  redPotion:          item('redPotion', '빨간 물약(회복)', 10, 1, { kind: SHOP_EFFECT_KINDS.HEAL, hp: 50 }),
  orangePotion:       item('orangePotion', '주황 물약(힘)', 12, 1, buff(BUFF_STATS.ATTACK, 1.20, 120)),
  bluePotion:         item('bluePotion', '파란 물약(바람)', 12, 1, buff(BUFF_STATS.MOVE_SPEED, 1.12, 120)),
  greenPotion:        item('greenPotion', '초록 물약(튼튼)', 12, 1, buff(BUFF_STATS.DAMAGE_TAKEN, 0.85, 120)),
  purplePotion:       item('purplePotion', '보라 물약(새살)', 12, 1, buff(BUFF_STATS.REGEN, 0.5, 60)), // 2026-12-05 120 → 60초(회복 상한). 다른 물약은 120초 그대로(Terry "몇 분")
  yellowPotion:       item('yellowPotion', '노란 물약(자석)', 8, 1, buff(BUFF_STATS.PICKUP_RANGE, 2, 120)),
  workbookBundle:     item('workbookBundle', '문제집 묶음', 6, 1, { kind: SHOP_EFFECT_KINDS.TEXTBOOKS, count: 3, xpEach: 45 }),
  cheerSticker:       item('cheerSticker', '응원 스티커', 6, 1, buff(BUFF_STATS.XP_GAIN, 1.20, 60)),
})

export function getStageShopItem(itemId) {
  return Object.hasOwn(STAGE_SHOP_ITEMS, itemId) ? STAGE_SHOP_ITEMS[itemId] : null
}

// 판매처에서 파는 그 품목(값·한도·효과). 붕어빵 리어카(스6, lib/classicCartStalls.js)는 같은 itemId를 리어카 값으로 판다
// (seller.items) — 스8 판매처에는 seller.items가 없어 STAGE_SHOP_ITEMS 그대로다.
export function getSellerShopItem(seller, itemId) {
  if (seller?.items && Object.hasOwn(seller.items, itemId)) return seller.items[itemId]
  return getStageShopItem(itemId)
}

// 「붕어빵 백열난타」 등이 쓰는 stallId 규칙: 노점 장애물 id(예 'exp_s8_stall_wa3', 스7은 'exp_s7_bungeoppang_stall')와 같다.
// 붕어빵 리어카 판매처(스6, 기획 §12). 주인 있는 노점(부서지면 닫힘), 품목은 리어카 값(seller.items).
function toClassicCartSeller(cart) {
  const items = {}
  for (const row of cart.items) {
    const base = getStageShopItem(row.itemId)
    items[row.itemId] = item(row.itemId, base?.nameKo ?? row.itemId, row.priceGold, row.limitPerRun, row.effect)
  }
  return Object.freeze({
    shopId: CLASSIC_CART_SHOP_ID,
    nameKo: CLASSIC_CART_SHOP_NAME_KO,
    kind: 'stall',
    stallId: cart.id,
    hasVendor: true,
    position: Object.freeze({ x: cart.counterUnits[0], y: 0, z: cart.counterUnits[1] }),
    interactionRadiusUnits: cart.counterRadiusUnits,
    interactionRadiusBlocks: cart.counterRadiusBlocks,
    itemIds: Object.freeze(cart.items.map((row) => row.itemId)),
    items: Object.freeze(items),
  })
}

function buildSellers(stageId) {
  const cart = getClassicCartStall(stageId)
  const cartSellers = cart ? [toClassicCartSeller(cart)] : []
  const layout = EXPANSION_STAGES[stageId]?.layout
  if (!layout) return Object.freeze(cartSellers)
  const toSeller = (entry, kind) => Object.freeze({
    shopId: entry.shopId,
    nameKo: entry.nameKo,
    kind,                                                   // 'stall' | 'building'
    stallId: kind === 'stall' ? (entry.obstacleId ?? null) : null,
    hasVendor: entry.hasVendor === true,
    position: Object.freeze({ x: entry.counterUnits[0], y: 0, z: entry.counterUnits[1] }),
    interactionRadiusUnits: entry.counterRadiusUnits,
    interactionRadiusBlocks: entry.counterRadiusBlocks,
    itemIds: Object.freeze([...(entry.itemIds ?? [])]),
  })
  return Object.freeze([
    ...(layout.marketStalls ?? []).map((entry) => toSeller(entry, 'stall')),
    ...(layout.marketShops ?? []).map((entry) => toSeller(entry, 'building')),
    ...cartSellers,
  ])
}

const SELLERS_BY_STAGE = new Map()
export function getStageShopSellers(stageId) {
  if (!SELLERS_BY_STAGE.has(stageId)) SELLERS_BY_STAGE.set(stageId, buildSellers(stageId))
  return SELLERS_BY_STAGE.get(stageId)
}

export function hasStageShops(stageId) {
  return getStageShopSellers(stageId).length > 0
}

export function getStageShopSeller(stageId, shopId) {
  return getStageShopSellers(stageId).find((seller) => seller.shopId === shopId) ?? null
}

// stallId(노점 장애물 id)나 shopId 어느 쪽으로도 판매처를 찾는다.
export function findShopSellerByStallId(stallId) {
  for (const stageId of Object.keys(EXPANSION_STAGES)) {
    const seller = getStageShopSellers(stageId).find((s) => s.stallId === stallId || s.shopId === stallId)
    if (seller) return seller
  }
  return null
}

// --- 반짝 세일·셔터 ---------------------------------------------------------------------------------

export function getStageFlashSaleConfig(stageId) {
  return EXPANSION_STAGES[stageId]?.flashSale ?? null
}

// 상점이 닫히는 시각(초). 스8 = flashSale.shutterSec(205). 스6 리어카 = STALL_STAGE_RULES 덮개 시각(205, 스8 셔터와 같은 방식).
// 둘 다 없으면 null(닫히지 않음).
export function getStageShopShutterSec(stageId) {
  const sale = getStageFlashSaleConfig(stageId)
  if (sale) return Number.isFinite(sale.shutterSec) ? sale.shutterSec : null
  if (!getClassicCartStall(stageId)) return null
  const sec = getStallStageRules(stageId)?.shutterSec
  return Number.isFinite(sec) ? sec : null
}

// 205초 셔터: 마틸다 예고와 같은 순간. 이 뒤로는 아무것도 살 수 없다.
export function isShopShutterDown(stageId, elapsedSec) {
  const shutterSec = getStageShopShutterSec(stageId)
  if (shutterSec == null) return false
  return elapsedSec >= shutterSec
}

// 세일 값 = 정가 × 0.5 올림(최소 1).
export function getShopSalePrice(listPrice, multiplier = 0.5) {
  return Math.max(1, Math.ceil(listPrice * multiplier - 1e-9))
}

// 판매처가 닫혔는가: 노점이 부서졌으면 그 판 동안 닫힌다. brokenStallIds는 노점 담당이 채운다(stallId = 노점 장애물 id).
export function isSellerClosed(seller, brokenStallIds) {
  if (!seller?.stallId || !Array.isArray(brokenStallIds) || brokenStallIds.length === 0) return false
  return brokenStallIds.includes(seller.stallId)
}

// 지금(게임 시계 초) 세일 창. 예고(warningMs, 창 앞) 또는 창(windowMs) 안이면 그 창을, 아니면 null.
// 순서표의 판매처가 그 창의 예고 시작 전에 이미 부서졌으면 순서표에서 다음 판매처로 건너뛴다(정본 §6-1).
// 창 도중 부서지면 세일은 그 판매처에 남되 가게가 닫혀 있으므로 null로 본다.
// 반환: { saleKey, index, shopId, phase: 'warning' | 'active', startSec, endSec, secondsLeft, priceMultiplier, extraPurchasesPerItem }
export function getFlashSaleAt(stageId, elapsedSec, { brokenStallIds = [], brokenStallAtMs = {} } = {}) {
  const sale = getStageFlashSaleConfig(stageId)
  if (!sale || !Number.isFinite(elapsedSec) || isShopShutterDown(stageId, elapsedSec)) return null
  const warningSec = (sale.warningMs ?? 0) / 1000
  const windowSec = (sale.windowMs ?? 0) / 1000
  for (let index = 0; index < sale.times.length; index += 1) {
    const startSec = sale.times[index]
    if (elapsedSec < startSec - warningSec || elapsedSec >= startSec + windowSec) continue
    const warningStartMs = (startSec - warningSec) * 1000
    const brokenBefore = (stallId) => {
      if (!Array.isArray(brokenStallIds) || !brokenStallIds.includes(stallId)) return false
      const at = brokenStallAtMs?.[stallId]
      return !Number.isFinite(at) || at < warningStartMs
    }
    let shopId = null
    for (let step = 0; step < sale.order.length; step += 1) {
      const candidate = getStageShopSeller(stageId, sale.order[(index + step) % sale.order.length])
      if (!candidate) continue
      if (candidate.stallId && brokenBefore(candidate.stallId)) continue
      shopId = candidate.shopId
      break
    }
    if (!shopId) return null
    if (isSellerClosed(getStageShopSeller(stageId, shopId), brokenStallIds)) return null
    const active = elapsedSec >= startSec
    const endSec = startSec + windowSec
    return Object.freeze({
      saleKey: `${stageId}:${startSec}`,
      index,
      shopId,
      phase: active ? 'active' : 'warning',
      startSec,
      endSec,
      secondsLeft: active ? endSec - elapsedSec : startSec - elapsedSec,
      priceMultiplier: sale.priceMultiplier ?? 0.5,
      extraPurchasesPerItem: sale.extraPurchasesPerItem ?? 1,
    })
  }
  return null
}

// --- 판당 한도 -------------------------------------------------------------------------------------
// 구매 기록 한 줄: { itemId, shopId, saleKey } (saleKey는 그 구매가 세일 창 안이었으면 그 창 키, 아니면 null).
// 세일 +1은 그 창 안에서만 쓰는 "다시 채움 1개"다: 창 안의 구매는 먼저 그 +1을 쓰고, 창이 끝나면 남은 +1은 사라진다.
// 구매 기록의 saleExtra = 그 창이 준 +n(구매 때 적어 둔다).
export function getShopItemRemaining(shopItem, purchases, activeSale = null) {
  if (!shopItem) return 0
  const limit = Math.max(0, Math.floor(shopItem.limitPerRun) || 0)
  const perWindow = new Map()
  let total = 0
  for (const purchase of Array.isArray(purchases) ? purchases : []) {
    if (purchase?.itemId !== shopItem.id) continue
    total += 1
    if (!purchase.saleKey) continue
    const windowStat = perWindow.get(purchase.saleKey) ?? { count: 0, extra: saleExtraFor(shopItem, purchase.saleExtra) }
    windowStat.count += 1
    perWindow.set(purchase.saleKey, windowStat)
  }
  let bonusUsed = 0
  for (const { count, extra } of perWindow.values()) bonusUsed += Math.min(extra, count)
  const baseLeft = Math.max(0, limit - (total - bonusUsed))
  if (!activeSale) return baseLeft
  const activeExtra = saleExtraFor(shopItem, activeSale.extraPurchasesPerItem)
  const usedInActive = perWindow.get(activeSale.saleKey)?.count ?? 0
  return baseLeft + Math.max(0, activeExtra - Math.min(activeExtra, usedInActive))
}

export function getShopItemLimit(shopItem, activeSale = null) {
  if (!shopItem) return 0
  return (Math.max(0, Math.floor(shopItem.limitPerRun) || 0)) + (activeSale ? saleExtraFor(shopItem, activeSale.extraPurchasesPerItem) : 0)
}

// --- 판정(선택자·구매가 같은 규칙을 쓴다) ------------------------------------------------------------

// 가장 가까운, 반경 안의 판매처(닫힘 여부와 무관). 없으면 null.
export function findSellerInRange(stageId, playerPosition) {
  let best = null
  let bestDistSq = Infinity
  for (const seller of getStageShopSellers(stageId)) {
    if (!isWithinStageVendingRange(playerPosition, seller, seller.interactionRadiusUnits)) continue
    const dx = Number(playerPosition.x) - seller.position.x
    const dz = Number(playerPosition.z) - seller.position.z
    const distSq = dx * dx + dz * dz
    if (distSq < bestDistSq) { best = seller; bestDistSq = distSq }
  }
  return best
}

export const SHOP_PURCHASE_DOUBLE_TAP_MS = 300
export const SHOP_CARD_INPUT_GUARD_MS = 300

// 상점 카드를 열 수 있는가. { ok, reason }.
// reason: 'no-shops' | 'unknown-shop' | 'not-playing' | 'shutter' | 'shop-closed' | 'vendor-raging' | 'out-of-range'
export function evaluateShopOpen(state, shopId, { elapsedSec, playerPosition }) {
  const stageId = state.currentStageId
  if (!hasStageShops(stageId)) return { ok: false, reason: 'no-shops' }
  const seller = getStageShopSeller(stageId, shopId)
  if (!seller) return { ok: false, reason: 'unknown-shop' }
  if (state.phase !== 'playing') return { ok: false, reason: 'not-playing' }
  if (isShopShutterDown(stageId, elapsedSec)) return { ok: false, reason: 'shutter' }
  if (isSellerClosed(seller, state.brokenStallIds)) return { ok: false, reason: 'shop-closed' }
  if (Array.isArray(state.ragingVendorStallIds) && state.ragingVendorStallIds.length > 0) return { ok: false, reason: 'vendor-raging' }
  if (!isWithinStageVendingRange(playerPosition, seller, seller.interactionRadiusUnits)) return { ok: false, reason: 'out-of-range' }
  return { ok: true, reason: null }
}

// 이 품목을 지금 살 수 있는가(카드가 열린 상태 기준). { ok, reason, price, listPrice, onSale, remaining, limit }.
// reason(먼저 걸리는 것 하나): 'unknown-shop' | 'unknown-item' | 'not-sold-here' | 'shutter' | 'shop-closed' | 'vendor-raging' | 'card-not-open'
//   | 'not-alive' | 'out-of-range' | 'login-required' | 'sold-out' | 'full-health' | 'insufficient-gold'
// signedIn: 자판기와 같은 로그인 판정 결과(스토어가 넘긴다). QA 샌드박스 판은 스토어가 true로 넘긴다(자판기와 같음).
export function evaluateShopPurchase(state, shopId, itemId, { elapsedSec, playerPosition, signedIn }) {
  const stageId = state.currentStageId
  const seller = getStageShopSeller(stageId, shopId)
  const shopItem = seller ? getSellerShopItem(seller, itemId) : getStageShopItem(itemId)
  const base = { ok: false, price: shopItem?.priceGold ?? 0, listPrice: shopItem?.priceGold ?? 0, onSale: false, remaining: 0, limit: 0 }
  if (!seller) return { ...base, reason: 'unknown-shop' }
  if (!shopItem) return { ...base, reason: 'unknown-item' }
  if (!seller.itemIds.includes(itemId)) return { ...base, reason: 'not-sold-here' }
  const sale = getFlashSaleAt(stageId, elapsedSec, state)
  const activeSale = sale && sale.phase === 'active' && sale.shopId === shopId ? sale : null
  const price = activeSale ? getShopSalePrice(shopItem.priceGold, activeSale.priceMultiplier) : shopItem.priceGold
  const remaining = getShopItemRemaining(shopItem, state.shopPurchases, activeSale)
  const info = { ...base, price, onSale: !!activeSale, remaining, limit: getShopItemLimit(shopItem, activeSale) }
  if (isShopShutterDown(stageId, elapsedSec)) return { ...info, reason: 'shutter' }
  if (isSellerClosed(seller, state.brokenStallIds)) return { ...info, reason: 'shop-closed' }
  if (Array.isArray(state.ragingVendorStallIds) && state.ragingVendorStallIds.length > 0) return { ...info, reason: 'vendor-raging' }
  if (!(state.phase === 'paused' && state.pauseSource === 'shop' && state.openShopId === shopId)) return { ...info, reason: 'card-not-open' }
  const hp = state.player?.hp
  if (!Number.isFinite(hp) || hp <= 0) return { ...info, reason: 'not-alive' }
  if (!isWithinStageVendingRange(playerPosition, seller, seller.interactionRadiusUnits)) return { ...info, reason: 'out-of-range' }
  if (!signedIn) return { ...info, reason: 'login-required' }
  if (remaining <= 0) return { ...info, reason: 'sold-out' }
  if (shopItem.effect.kind === SHOP_EFFECT_KINDS.HEAL && !(state.player.maxHp > hp)) return { ...info, reason: 'full-health' }
  if (!Number.isFinite(state.goldTotal) || state.goldTotal < price) return { ...info, reason: 'insufficient-gold' }
  return { ...info, ok: true, reason: null, sale: activeSale }
}

// --- 문제집 묶음: 발밑 교과서 다리 ----------------------------------------------------------------
// 교과서 필드는 Enemies.jsx 안의 상태다. 상점은 여기로 내보내고, Enemies.jsx가 받아 필드에 올린다.
const textbookDropListeners = new Set()

export function subscribeShopTextbookDrops(listener) {
  textbookDropListeners.add(listener)
  return () => textbookDropListeners.delete(listener)
}

export function hasShopTextbookDropListener() {
  return textbookDropListeners.size > 0
}

// drops: [{ x, z, value }]. 받는 쪽이 하나도 없으면 false.
export function emitShopTextbookDrops(drops) {
  if (textbookDropListeners.size === 0) return false
  for (const listener of textbookDropListeners) listener(drops)
  return true
}
