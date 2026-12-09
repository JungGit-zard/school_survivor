import { describe, expect, it } from 'vitest'
import { EXPANSION_STAGES } from './expansionContent.js'
import { STALL_STAGE_RULES } from './bungeoppangStall.js'
import {
  STAGE_SHOP_ITEMS,
  evaluateShopPurchase,
  findSellerInRange,
  getFlashSaleAt,
  getShopItemLimit,
  getShopItemRemaining,
  getShopSalePrice,
  getStageShopSeller,
  getStageShopSellers,
  hasStageShops,
  isShopShutterDown,
} from './stageShops.js'

const STAGE = 'stage8'

describe('stageShops — 판매처·품목 데이터', () => {
  it('판매처 6곳(노점 4 + 약국·문방구), 자리·반경은 stage8 layout 그대로', () => {
    const sellers = getStageShopSellers(STAGE)
    expect(sellers.map((s) => s.shopId).sort()).toEqual(['honeyHotteok', 'kingBungeoppang', 'pharmacy', 'redPocha', 'stationery', 'warmHands'])
    const layout = EXPANSION_STAGES.stage8.layout
    for (const entry of [...layout.marketStalls, ...layout.marketShops]) {
      const seller = getStageShopSeller(STAGE, entry.shopId)
      expect(seller.position).toMatchObject({ x: entry.counterUnits[0], z: entry.counterUnits[1] })
      expect(seller.interactionRadiusUnits).toBe(entry.counterRadiusUnits)
      expect(seller.interactionRadiusBlocks).toBe(entry.counterRadiusUnits / 4)
    }
    expect(getStageShopSeller(STAGE, 'kingBungeoppang')).toMatchObject({ kind: 'stall', stallId: 'exp_s8_stall_wa3', interactionRadiusUnits: 1.0 })
    expect(getStageShopSeller(STAGE, 'pharmacy')).toMatchObject({ kind: 'building', stallId: null, interactionRadiusUnits: 1.6 })
    expect(hasStageShops('stage1')).toBe(false)
    expect(hasStageShops('stage7')).toBe(false)
  })

  it('품목 14종, layout의 itemIds와 정확히 같고 값·한도가 기획 §5-3 표와 같다', () => {
    const fromLayout = getStageShopSellers(STAGE).flatMap((s) => s.itemIds).sort()
    expect(fromLayout).toEqual(Object.keys(STAGE_SHOP_ITEMS).sort())
    expect(fromLayout).toHaveLength(14)
    const table = {
      bungeoppang: [3, 2], fishcakeBroth: [4, 2], spicyTteokbokki: [6, 2], honeyHotteok: [5, 2], eggBread: [8, 1],
      roastedSweetPotato: [5, 2], redPotion: [10, 1], orangePotion: [12, 1], bluePotion: [12, 1], greenPotion: [12, 1],
      purplePotion: [12, 1], yellowPotion: [8, 1], workbookBundle: [6, 1], cheerSticker: [6, 1],
    }
    for (const [id, [price, limit]] of Object.entries(table)) {
      expect(STAGE_SHOP_ITEMS[id]).toMatchObject({ priceGold: price, limitPerRun: limit })
    }
    // 세일 없이 전부 사면 132골드(+ 자판기 5 = 137). 2026-12-05 붕어빵 한도 3 → 2로 기획 §5-3의 135(140)에서 3 줄었다.
    const total = Object.values(STAGE_SHOP_ITEMS).reduce((sum, i) => sum + i.priceGold * i.limitPerRun, 0)
    expect(total).toBe(132)
  })

  it('세일 값 = 정가 × 0.5 올림(최소 1) — 표의 세일 열과 같다', () => {
    expect([3, 4, 5, 6, 8, 10, 12, 1].map((p) => getShopSalePrice(p))).toEqual([2, 2, 3, 3, 4, 5, 6, 1])
  })

  it('노점 카운터 반경 1.0u: 노점 앞 길을 지나가기만 해서는 열리지 않고, 카운터 앞에 서면 열린다', () => {
    // 2026-12-09 배치 A2: 왕붕어빵 카운터 (−1.22, −6.5) — 노점 앞면(z −6.8)에서 0.3u 앞. 1.2u 앞을 지나가면 안 열린다.
    expect(findSellerInRange(STAGE, { x: -1.22, z: -5.3 })).toBeNull()
    expect(findSellerInRange(STAGE, { x: -1.22, z: -5.7 })?.shopId).toBe('kingBungeoppang')
    // 시작점 (0, −11)에서는 빨간포차 카운터(0.25, −12.27)가 1.29u라 시작하자마자 열리지 않는다.
    expect(findSellerInRange(STAGE, { x: 0, z: -11 })).toBeNull()
    expect(findSellerInRange(STAGE, { x: -6.5, z: 0.5 })?.shopId).toBe('pharmacy')
  })
})

describe('stageShops — 반짝 세일·205초 셔터', () => {
  it('25·55·85·115·175초(2026-12-06 145초 세일 삭제), 순서표대로, 창 15초, 예고 2초', () => {
    const order = ['redPocha', 'honeyHotteok', 'pharmacy', 'kingBungeoppang', 'stationery']
    ;[25, 55, 85, 115, 175].forEach((t, i) => {
      expect(getFlashSaleAt(STAGE, t)).toMatchObject({ shopId: order[i], phase: 'active', startSec: t, endSec: t + 15, secondsLeft: 15 })
      expect(getFlashSaleAt(STAGE, t - 1)).toMatchObject({ shopId: order[i], phase: 'warning', secondsLeft: 1 })
      expect(getFlashSaleAt(STAGE, t + 14.9)?.phase).toBe('active')
      expect(getFlashSaleAt(STAGE, t + 15)).toBeNull()
    })
    expect(getFlashSaleAt(STAGE, 10)).toBeNull()
    expect(getFlashSaleAt(STAGE, 145)).toBeNull()
    expect(getFlashSaleAt('stage7', 25)).toBeNull()
  })

  it('예고 전에 부서진 노점은 건너뛰고 순서표의 다음 판매처로, 창 도중 부서지면 세일이 닫힌다', () => {
    const before = { brokenStallIds: ['exp_s8_stall_ea1'], brokenStallAtMs: { exp_s8_stall_ea1: 10_000 } }
    expect(getFlashSaleAt(STAGE, 30, before)?.shopId).toBe('honeyHotteok')
    const during = { brokenStallIds: ['exp_s8_stall_ea1'], brokenStallAtMs: { exp_s8_stall_ea1: 30_000 } }
    expect(getFlashSaleAt(STAGE, 31, during)).toBeNull()
  })

  it('205초부터 셔터: 세일 없음, 셔터 초는 노점 규칙(bungeoppangStall)과 같은 데이터 값', () => {
    expect(EXPANSION_STAGES.stage8.flashSale.shutterSec).toBe(205)
    expect(STALL_STAGE_RULES.stage8.shutterSec).toBe(EXPANSION_STAGES.stage8.flashSale.shutterSec)
    expect(isShopShutterDown(STAGE, 204.99)).toBe(false)
    expect(isShopShutterDown(STAGE, 205)).toBe(true)
    expect(isShopShutterDown('stage1', 999)).toBe(false)
  })
})

describe('stageShops — 판당 한도와 세일 +1 (B2)', () => {
  const tteok = STAGE_SHOP_ITEMS.spicyTteokbokki // 한도 2
  const sale = { saleKey: 'stage8:25', extraPurchasesPerItem: 1 }
  const bought = (saleKey = null) => ({ itemId: 'spicyTteokbokki', shopId: 'redPocha', saleKey, saleExtra: saleKey ? 1 : 0 })

  it('세일 없으면 한도 2, 다 사면 0', () => {
    expect(getShopItemRemaining(tteok, [])).toBe(2)
    expect(getShopItemRemaining(tteok, [bought(), bought()])).toBe(0)
  })

  it('세일 창 안에서는 +1(다 산 뒤에도 하나 더), 창이 끝나면 쓰지 않은 +1은 사라진다', () => {
    expect(getShopItemRemaining(tteok, [bought(), bought()], sale)).toBe(1)
    expect(getShopItemRemaining(tteok, [], sale)).toBe(3)
    // 창 안에서 하나 사면 +1을 먼저 쓴다 → 창이 끝나도 기본 2개가 남는다.
    expect(getShopItemRemaining(tteok, [bought('stage8:25')], null)).toBe(2)
    // 창 안에서 셋을 사면 끝.
    const three = [bought('stage8:25'), bought('stage8:25'), bought('stage8:25')]
    expect(getShopItemRemaining(tteok, three, sale)).toBe(0)
    expect(getShopItemRemaining(tteok, three, null)).toBe(0)
  })
})

// 2026-12-05 balanceqa 필수 수정(판 안 회복 상한): 회복·재생 4종은 세일 +1을 받지 않는다(반값은 그대로).
// 붕어빵 한도 3 → 2, 보라 물약 120 → 60초, 다른 물약은 120초 그대로(Terry "몇 분").
describe('stageShops — 회복 상한 (세일 +1 없음·한도·지속)', () => {
  const HEAL_IDS = ['bungeoppang', 'redPotion', 'fishcakeBroth', 'purplePotion']
  const sale = { saleKey: 'stage8:115', extraPurchasesPerItem: 1 }

  it('회복·재생 4종은 세일 창에서도 한도가 그대로, 다른 품목은 +1', () => {
    for (const id of HEAL_IDS) {
      const item = STAGE_SHOP_ITEMS[id]
      expect(item.saleExtraAllowed, id).toBe(false)
      expect(getShopItemLimit(item, sale), id).toBe(item.limitPerRun)
      expect(getShopItemRemaining(item, [], sale), id).toBe(item.limitPerRun)
    }
    for (const id of Object.keys(STAGE_SHOP_ITEMS).filter((k) => !HEAL_IDS.includes(k))) {
      const item = STAGE_SHOP_ITEMS[id]
      expect(item.saleExtraAllowed, id).toBe(true)
      expect(getShopItemLimit(item, sale), id).toBe(item.limitPerRun + 1)
    }
  })

  it('구매 기록에 saleExtra 1이 적혀 있어도(스토어는 세일 창이면 1을 적는다) 회복 품목은 더 사지 못한다', () => {
    const bung = STAGE_SHOP_ITEMS.bungeoppang
    const inSale = { itemId: 'bungeoppang', shopId: 'kingBungeoppang', saleKey: 'stage8:115', saleExtra: 1 }
    expect(getShopItemRemaining(bung, [inSale], sale)).toBe(1)
    expect(getShopItemRemaining(bung, [inSale, inSale], sale)).toBe(0)
    expect(getShopItemRemaining(bung, [inSale, inSale], null)).toBe(0)
    expect(getShopItemRemaining(bung, [inSale], null)).toBe(1)
  })

  it('세일 반값은 회복 품목에도 그대로 — 115초 왕붕어빵 세일: 붕어빵 3 → 2골드, 한도 2', () => {
    const seller = getStageShopSeller(STAGE, 'kingBungeoppang')
    const state = {
      currentStageId: STAGE, phase: 'paused', pauseSource: 'shop', openShopId: 'kingBungeoppang', player: { hp: 40, maxHp: 100 },
      goldTotal: 100, shopPurchases: [], brokenStallIds: [], brokenStallAtMs: {}, ragingVendorStallIds: [],
    }
    const check = evaluateShopPurchase(state, 'kingBungeoppang', 'bungeoppang', { elapsedSec: 116, playerPosition: seller.position, signedIn: true })
    expect(check).toMatchObject({ ok: true, onSale: true, listPrice: 3, price: 2, limit: 2, remaining: 2 })
  })

  it('붕어빵 한도 2, 보라 물약 60초, 다른 물약 120초', () => {
    expect(STAGE_SHOP_ITEMS.bungeoppang.limitPerRun).toBe(2)
    expect(STAGE_SHOP_ITEMS.purplePotion.effect.durationMs).toBe(60_000)
    for (const id of ['orangePotion', 'bluePotion', 'greenPotion', 'yellowPotion']) expect(STAGE_SHOP_ITEMS[id].effect.durationMs, id).toBe(120_000)
  })
})
