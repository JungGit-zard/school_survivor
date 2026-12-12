// 상점 · 자판기 · 노점 / 퀘스트 · 쓰러진 학생 버튼(P2). 전부 카탈로그에서 만든다:
// 판매처(getStageShopSellers)·품목(STAGE_SHOP_ITEMS)·자판기(STAGE_VENDING_PLACEMENTS)·노점(STALL_STAGE_RULES + 부서지는 배치)·
// 반짝 세일 시각(stage8.flashSale)·퀘스트(QUEST_DEFINITIONS)·쓰러진 학생(배치).
// 「(가게) 앞에서 열기」류 버튼은 판을 시작하고 로자리를 그 자리로 순간이동시킨다(카메라는 그대로 — 줌 고정).
// 노점 부수기는 노점 QA 훅의 부수기만 쓴다(그 훅의 heroCam은 쓰지 않는다).
import { STAGE_CONFIGS, isStageVisible } from '../../../lib/stageConfig.js'
import { STAGE_SHOP_ITEMS, getStageFlashSaleConfig, getStageShopSeller, getStageShopSellers, getStageShopShutterSec } from '../../../lib/stageShops.js'
import { CLASSIC_CART_SHOP_ID } from '../../../lib/classicCartStalls.js'
import { STAGE_VENDING_PLACEMENTS } from '../../../lib/stageVending.js'
import { STALL_STAGE_RULES } from '../../../lib/bungeoppangStall.js'
import { EXPANSION_STAGES } from '../../../lib/expansionContent.js'
import { QUEST_DEFINITIONS } from '../../../lib/quests.js'
import { getStageObjectPlacements } from '../../StageObjects/stageObjectPlacements.js'
import { getQuestTargetPosition } from '../../QuestWorldLayer.jsx'
import { useGameStore } from '../../../store/useGameStore.js'
import {
  applyShopItemEffect, hasStallHook, isPlayerNear, isPlaying, runWhenReady, setQaQuestStatus, shutterStallsNow, smashStall,
  teleportPlayerTo,
} from '../../../lib/qaBodyControls.js'

const SHOPS = 'shops'
const STAGES = 'stages'
const stageNo = (stageId) => stageId.slice(5)
const draftBadge = (stageId) => (isStageVisible(stageId) ? {} : { badge: '초안' })
const STUDENT_TYPES = new Set(['unconsciousStudent', 'classPresidentStudent'])
const SHOP_GOLD = 60

function runButton(id, section, group, ko, stageId, then, opts = {}) {
  return { id, section, group, ko, kind: 'run', ...draftBadge(stageId), run: { stageId, ...opts }, then }
}

// 판이 열리면 판매처 카운터로 순간이동하고, 닿으면 상점 카드를 연다(사기용 골드도 판 안에서만 준다).
function openSellerThen(stageId, shopId) {
  return (actions) => {
    const seller = getStageShopSeller(stageId, shopId)
    if (!seller) return
    actions.addGold(SHOP_GOLD)
    const { x, z } = seller.position
    teleportPlayerTo(x, z)
    runWhenReady(
      () => isPlaying() && isPlayerNear(x, z, (seller.interactionRadiusUnits ?? 1) + 0.2),
      () => useGameStore.getState().openShop(shopId),
    )
  }
}

// 노점·리어카 앞(경기장 가운데 쪽으로 2u = 0.5블록)으로.
function stallStandPoint(stageId, stallId) {
  const placement = getStageObjectPlacements(stageId).find((p) => p.id === stallId)
  if (!placement) return null
  const [x, , z] = placement.position
  const len = Math.hypot(x, z)
  return len < 0.01 ? { x, z: z + 2 } : { x: x - (x / len) * 2, z: z - (z / len) * 2 }
}

function smashThen(stageId, stallId, smashId) {
  return () => {
    const stand = stallStandPoint(stageId, stallId)
    if (stand) teleportPlayerTo(stand.x, stand.z)
    runWhenReady(() => isPlaying() && hasStallHook(), () => smashStall(smashId))
  }
}

function teleportThen(getPoint, before = null) {
  return (actions) => {
    before?.(actions)
    const point = getPoint()
    if (point) teleportPlayerTo(point.x, point.z)
  }
}

// ── 상점 ────────────────────────────────────────────────────────────────────────────────────────
const stageIds = Object.keys(STAGE_CONFIGS)

const shopOpen = stageIds.flatMap((stageId) => getStageShopSellers(stageId)
  .filter((seller) => seller.shopId !== CLASSIC_CART_SHOP_ID)
  .map((seller) => runButton(
    `sh-open:${stageId}:${seller.shopId}`, SHOPS, '가게 앞에서 열기',
    `스${stageNo(stageId)} ${seller.nameKo} 앞에서 열기`, stageId, openSellerThen(stageId, seller.shopId),
  )))

const shopCart = stageIds.flatMap((stageId) => getStageShopSellers(stageId)
  .filter((seller) => seller.shopId === CLASSIC_CART_SHOP_ID)
  .map((seller) => runButton(
    `sh-cart:${stageId}`, SHOPS, '붕어빵 리어카', `스${stageNo(stageId)} ${seller.nameKo} 사기`, stageId, openSellerThen(stageId, seller.shopId),
  )))

const shopItems = Object.values(STAGE_SHOP_ITEMS).map((item) => ({
  id: `sh-item:${item.id}`, section: SHOPS, group: '품목 효과', ko: `${item.nameKo} 효과 받기`, kind: 'action', inRun: true,
  action: (ctx) => {
    const ok = applyShopItemEffect(item.id)
    if (!useGameStore.getState().qaSandboxRun) return false
    ctx.toast(ok ? `${item.nameKo} 효과` : `${item.nameKo}: 지금은 받을 수 없습니다`)
    return undefined
  },
}))

const vending = stageIds.filter((stageId) => STAGE_VENDING_PLACEMENTS[stageId]).map((stageId) => runButton(
  `sh-vending:${stageId}`, SHOPS, '자판기 (HP 50%·골드 지급)', `스${stageNo(stageId)} 자판기`, stageId,
  teleportThen(() => STAGE_VENDING_PLACEMENTS[stageId].position, (actions) => { actions.setHpRatio(0.5); actions.addGold(10) }),
))

// ── 노점 부수기 → 주인 격노 ───────────────────────────────────────────────────────────────────────
function stallName(stageId, stallId) {
  const market = (EXPANSION_STAGES[stageId]?.layout?.marketStalls ?? []).find((s) => s.obstacleId === stallId)
  if (market) return market.nameKo
  return stallId.includes('cart') ? '붕어빵 리어카' : '붕어빵 노점'
}

export const STALL_STAGE_IDS = Object.freeze(Object.keys(STALL_STAGE_RULES).filter((stageId) => STAGE_CONFIGS[stageId]))
export function breakableStallIds(stageId) {
  return getStageObjectPlacements(stageId).filter((p) => p.breakable === true).map((p) => p.id)
}

const stallSmash = STALL_STAGE_IDS.flatMap((stageId) => {
  const ids = breakableStallIds(stageId)
  const many = ids.length > 1
  return [
    ...ids.map((stallId) => runButton(
      `sh-smash:${stageId}:${stallId}`, SHOPS, '노점 부수기 → 주인 격노',
      `스${stageNo(stageId)} ${stallName(stageId, stallId)} 부수기`, stageId, smashThen(stageId, stallId, many ? stallId : null),
    )),
    ...(many ? [runButton(`sh-smash:${stageId}:all`, SHOPS, '노점 부수기 → 주인 격노', `스${stageNo(stageId)} 노점 모두 부수기`, stageId, smashThen(stageId, ids[0], 'all'))] : []),
  ]
})

const stallInRun = [
  {
    id: 'sh-smash:now', section: SHOPS, group: '노점 (지금 판)', ko: '이 판 노점 모두 부수기', kind: 'action', inRun: true,
    action: (ctx) => { const ok = smashStall('all'); if (!ok && useGameStore.getState().qaSandboxRun) { ctx.toast('이 판에는 노점이 없습니다'); return undefined } return ok },
  },
  {
    id: 'sh-shutter:now', section: SHOPS, group: '노점 (지금 판)', ko: '덮개·셔터 지금 내리기', kind: 'action', inRun: true,
    action: (ctx) => { const ok = shutterStallsNow(); if (!ok && useGameStore.getState().qaSandboxRun) { ctx.toast('이 판에는 덮개·셔터가 없습니다'); return undefined } return ok },
  },
]

// ── 반짝 세일 · 205초 셔터 ───────────────────────────────────────────────────────────────────────
const SALE_LEAD_SEC = 3
const flashSales = stageIds.flatMap((stageId) => {
  const sale = getStageFlashSaleConfig(stageId)
  if (!sale) return []
  return sale.times.map((sec, index) => {
    const shopId = sale.order[index % sale.order.length]
    const seller = getStageShopSeller(stageId, shopId)
    return runButton(
      `sh-sale:${stageId}:${sec}`, SHOPS, '반짝 세일 + 떨이 손님', `스${stageNo(stageId)} 반짝 세일 ${sec}초 (${seller?.nameKo ?? shopId})`, stageId,
      teleportThen(() => getStageShopSeller(stageId, shopId)?.position, (actions) => actions.addGold(SHOP_GOLD)),
      { startSec: Math.max(1, sec - SALE_LEAD_SEC) },
    )
  })
})

const shutters = stageIds.filter((stageId) => Number.isFinite(getStageShopShutterSec(stageId))).map((stageId) => {
  const sec = getStageShopShutterSec(stageId)
  return runButton(`sh-shutter:${stageId}`, SHOPS, '205초 덮개·셔터', `스${stageNo(stageId)} ${sec}초 덮개·셔터`, stageId, null, { startSec: sec - SALE_LEAD_SEC })
})

// ── 퀘스트 · 쓰러진 학생 ────────────────────────────────────────────────────────────────────────
// 자리는 누를 때 계산한다(스튜디오 배치가 늦게 와도 그때의 배치를 쓴다).
function questPoint(quest, target) {
  const placements = getStageObjectPlacements(quest.stageId)
  const [x, , z] = getQuestTargetPosition(quest.stageId, quest.id, target, placements).position
  return { x, z }
}

const QUEST_STEPS = Object.freeze([
  { key: 'start', ko: '시작 대화', status: null, target: (q) => ({ placementId: q.giver.placementId }) },
  { key: 'item', ko: '물건 줍기', status: 'active', target: (q) => q.itemTarget },
  { key: 'done', ko: '완료', status: 'item-acquired', target: (q) => q.completion },
])

const quests = QUEST_DEFINITIONS.filter((quest) => STAGE_CONFIGS[quest.stageId]).flatMap((quest) => QUEST_STEPS.map((step) => runButton(
  `st-quest:${quest.id}:${step.key}`, STAGES, '퀘스트', `스${stageNo(quest.stageId)} ${quest.title} — ${step.ko}`, quest.stageId,
  teleportThen(() => questPoint(quest, step.target(quest)), () => { if (step.status) setQaQuestStatus(quest.id, step.status) }),
)))

const QUEST_GIVER_IDS = new Set(QUEST_DEFINITIONS.map((quest) => quest.giver.placementId))
function investigateStudent(stageId) {
  const students = getStageObjectPlacements(stageId).filter((p) => STUDENT_TYPES.has(p.type))
  return students.find((p) => !QUEST_GIVER_IDS.has(p.id)) ?? students[0] ?? null
}

const investigate = stageIds.filter((stageId) => investigateStudent(stageId)).map((stageId) => runButton(
  `st-investigate:${stageId}`, STAGES, '쓰러진 학생 조사', `스${stageNo(stageId)} 쓰러진 학생 조사`, stageId,
  teleportThen(() => {
    const student = investigateStudent(stageId)
    return student ? { x: student.position[0], z: student.position[2] } : null
  }),
))

export default [
  ...shopOpen, ...shopCart, ...shopItems, ...vending, ...stallSmash, ...stallInRun, ...flashSales, ...shutters, ...quests, ...investigate,
]
