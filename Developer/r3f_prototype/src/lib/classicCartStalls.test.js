// 스6 운동장 붕어빵 리어카(기획 §12) — 자리·카운터·탈출구·품목 값·205초 덮개 데이터. 스3 체육관 리어카는 2026-12-06 뺐다(카메라 밖).
import { describe, expect, it } from 'vitest'
import { CLASSIC_CART_SHOP_ID, CLASSIC_CART_STALLS, getClassicCartPlacements, getClassicCartStall } from './classicCartStalls.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { getStageConfig } from './stageConfig.js'
import { EXPANSION_STAGES } from './expansionContent.js'
import { pickPortalPosition } from './portalPlacement.js'
import { BUNGEOPPANG_STALL_RULES, BUNGEOPPANG_VENDOR_RAGE, STALL_DAMAGERS, STALL_STAGE_RULES } from './bungeoppangStall.js'
import { CLASSIC_CART_STAGE_SETUP, classicCartLocalToWorld } from '../components/expansion/bungeoppangClassicCartModel.js'
import {
  STAGE_SHOP_ITEMS, findSellerInRange, getSellerShopItem, getStageShopSeller, getStageShopSellers, hasStageShops, isShopShutterDown,
} from './stageShops.js'
import { getStageObjectPlacements } from '../components/StageObjects/stageObjectPlacements.js'
import { getStageObjectColliders, getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'

const rectOf = (c) => ({ minX: c.xUnits - c.halfXUnits, maxX: c.xUnits + c.halfXUnits, minZ: c.zUnits - c.halfZUnits, maxZ: c.zUnits + c.halfZUnits })
const close = (a, b) => expect(a).toBeCloseTo(b, 6)

describe('리어카 자리(기획 §12-3)', () => {
  it('스6 한 곳만, 자리·콜라이더·카운터·아저씨 자리(x 7.6, 2026-12-06)', () => {
    expect(Object.keys(CLASSIC_CART_STALLS)).toEqual(['stage6'])
    for (const id of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage7', 'stage8']) expect(getClassicCartStall(id), id).toBeNull()
    const s6 = rectOf(CLASSIC_CART_STALLS.stage6)
    close(s6.minX, 6.8); close(s6.maxX, 8.4); close(s6.minZ, 0.75); close(s6.maxZ, 3.25)
    // 뒷면과 벽(8.5) 사이 0.1u — 좀비(충돌 반경 0.28)가 리어카 뒤로 들어가지 못한다.
    close(getStageConfig('stage6').mapHalfX - s6.maxX, 0.1)
    expect(CLASSIC_CART_STALLS.stage6).toMatchObject({ counterUnits: [6.5, 2.0], counterRadiusUnits: 1.6, counterRadiusBlocks: 0.4, vendorUnits: [7.8, 3.9], seatUnits: [7.95, 3.75] })
    // 모델(createClassicCartScene)이 놓는 아저씨 자리·앉는 자리 = 데이터 값 — 콜라이더 가운데 기준 로컬 값이라 리어카와 같이 움직인다.
    const c = CLASSIC_CART_STALLS.stage6
    const setup = CLASSIC_CART_STAGE_SETUP.stage6
    const rect = { x: c.xUnits, z: c.zUnits }
    const home = classicCartLocalToWorld(rect, setup.yaw, setup.vendorLocal[0], setup.vendorLocal[1])
    const seat = classicCartLocalToWorld(rect, setup.yaw, setup.seatLocal[0], setup.seatLocal[1])
    close(home.x, c.vendorUnits[0]); close(home.z, c.vendorUnits[1]); close(seat.x, c.seatUnits[0]); close(seat.z, c.seatUnits[1])
    // 아저씨(어깨 반폭 0.35)는 로사리 이동 한계선(6.5) 안으로 들어오지 않는다.
    expect(home.x - 0.35).toBeGreaterThan(getPlayerMovementBounds('stage6').maxX)
    // 블록 값 = 단위 / 4
    for (const c of Object.values(CLASSIC_CART_STALLS)) {
      close(c.xBlocks * 4, c.xUnits); close(c.zBlocks * 4, c.zUnits); close(c.halfXBlocks * 4, c.halfXUnits); close(c.halfZBlocks * 4, c.halfZUnits)
    }
  })

  it('콜라이더 전체가 로사리 이동 한계 밖이고, 카운터 지점은 로사리가 닿는 거리(반경 1.6u) 안이다', () => {
    for (const [stageId, c] of Object.entries(CLASSIC_CART_STALLS)) {
      const m = getPlayerMovementBounds(stageId)
      const r = rectOf(c)
      const outside = r.maxX <= m.minX || r.minX >= m.maxX || r.maxZ <= m.minZ || r.minZ >= m.maxZ
      expect(outside, stageId).toBe(true)
      // 로사리가 갈 수 있는 가장 가까운 점(이동 한계 안으로 자른 카운터 지점)
      const px = Math.min(m.maxX, Math.max(m.minX, c.counterUnits[0])); const pz = Math.min(m.maxZ, Math.max(m.minZ, c.counterUnits[1]))
      expect(Math.hypot(px - c.counterUnits[0], pz - c.counterUnits[1]), stageId).toBeLessThanOrEqual(1e-9)
      // 그 자리에서 상점 판정이 이 리어카를 찾는다(스8과 같은 반경 판정)
      expect(findSellerInRange(stageId, { x: px, y: 0, z: pz })?.shopId, stageId).toBe(CLASSIC_CART_SHOP_ID)
      // 코트·운동장 가운데에서는 안 뜬다
      expect(findSellerInRange(stageId, { x: 0, y: 0, z: c.counterUnits[1] }), stageId).toBeNull()
    }
  })

  it('로사리는 닿지 않는 자리: 앞면과 이동 한계선 간격 0.3u > 로사리 닿음 여유 0.272u (그래서 좀비만 깎는다)', () => {
    const gap = rectOf(CLASSIC_CART_STALLS.stage6).minX - getPlayerMovementBounds('stage6').maxX
    close(gap, 0.3)
    expect(gap).toBeGreaterThan(BUNGEOPPANG_STALL_RULES.playerContactPadUnits)
  })
})

describe('배치(장애물)', () => {
  it('스6에만 리어카 장애물 하나(breakable), Rapier 층은 건너뛰고(컴포넌트가 가짐) 좀비·스폰·사선 장애물에는 들어간다', () => {
    for (const stageId of ['stage6']) {
      const c = CLASSIC_CART_STALLS[stageId]
      const p = getStageObjectPlacements(stageId)
      expect(p.filter((x) => x.breakable).map((x) => x.id), stageId).toEqual([c.id])
      expect(getStageObjectColliders(stageId).some((x) => x.id === `${c.id}-collider`), stageId).toBe(false)
      const o = getStageObjectSightObstacles(stageId).find((x) => x.id === c.id)
      expect([o.x, o.z, o.halfX, o.halfZ]).toEqual([c.xUnits, c.zUnits, c.halfXUnits, c.halfZUnits])
    }
    for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5']) expect(getStageObjectPlacements(stageId).some((x) => x.breakable), stageId).toBe(false)
    expect(getClassicCartPlacements('stage7')).toEqual([])
  })

  it('스6 탈출구(정문 앵커)·결승 테이프 자리는 그대로(0, 10.5)', () => {
    const anchor = getStageConfig('stage6').portalAnchor
    expect([anchor.x, anchor.z]).toEqual([0, 10.5])
    for (const player of [{ x: 0, z: 0 }, { x: 6, z: 2 }, { x: -6, z: -9 }, { x: 5.5, z: 12 }]) {
      const [x, , z] = pickPortalPosition('stage6', player, () => 0.5)
      expect([x, z]).toEqual([0, 10.5])
    }
  })
})

describe('파는 것(기획 §12-4)', () => {
  it('스6: 붕어빵 HP +24 · 4골드 · 2, 어묵 국물 초당 +0.5 × 30초 · 3골드 · 1', () => {
    const s6 = getStageShopSeller('stage6', CLASSIC_CART_SHOP_ID)
    expect(s6).toMatchObject({ kind: 'stall', stallId: 'exp_s6_bungeoppang_cart', hasVendor: true, interactionRadiusUnits: 1.6, position: { x: 6.5, z: 2.0 } })
    expect(s6.itemIds).toEqual(['bungeoppang', 'fishcakeBroth'])
    expect(getSellerShopItem(s6, 'bungeoppang')).toMatchObject({ priceGold: 4, limitPerRun: 1, effect: { kind: 'heal', hp: 24 } })
    expect(getSellerShopItem(s6, 'fishcakeBroth')).toMatchObject({ priceGold: 3, limitPerRun: 1, effect: { kind: 'buff', stat: 'regen', value: 0.5, durationMs: 30_000 }, saleExtraAllowed: false })
    // 판매처는 스테이지마다 리어카 하나뿐, 다른 스1~7은 상점 없음
    expect(getStageShopSellers('stage6')).toHaveLength(1)
    for (const id of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage7']) expect(hasStageShops(id), id).toBe(false)
  })

  it('스8 품목 값은 한 글자도 바뀌지 않는다(같은 itemId의 리어카 값과 별개)', () => {
    expect(STAGE_SHOP_ITEMS.bungeoppang).toMatchObject({ priceGold: 3, limitPerRun: 2, effect: { kind: 'heal', hp: 20 } })
    expect(STAGE_SHOP_ITEMS.fishcakeBroth).toMatchObject({ priceGold: 4, limitPerRun: 2, effect: { kind: 'buff', stat: 'regen', value: 1, durationMs: 30_000 } })
    const king = getStageShopSeller('stage8', 'kingBungeoppang')
    expect(king.items).toBeUndefined()
    expect(getSellerShopItem(king, 'bungeoppang')).toBe(STAGE_SHOP_ITEMS.bungeoppang)
    expect(getSellerShopItem(getStageShopSeller('stage8', 'redPocha'), 'fishcakeBroth')).toBe(STAGE_SHOP_ITEMS.fishcakeBroth)
    expect(getStageShopSellers('stage8')).toHaveLength(6)
  })
})

describe('부서짐·격노·덮개 규칙(스7 값 공유)', () => {
  it('stage6 = 스7 객체 그대로 + 205초 덮개, 205초 = 그 판 마틸다 예고. 스3에는 규칙 줄이 없다', () => {
    expect(STALL_STAGE_RULES.stage3).toBeUndefined()
    for (const stageId of ['stage6']) {
      const r = STALL_STAGE_RULES[stageId]
      expect(r.stall).toBe(BUNGEOPPANG_STALL_RULES)
      expect(r.rage).toBe(BUNGEOPPANG_VENDOR_RAGE)
      expect(r.stall).toBe(STALL_STAGE_RULES.stage7.stall)
      expect(r).toMatchObject({ shutterSec: 205, regularMaxBarrages: null, stallDamagers: STALL_DAMAGERS.ALL })
    }
    expect(BUNGEOPPANG_STALL_RULES).toMatchObject({ maxHp: 30, contactDamage: 1, contactCooldownMs: 1000 })
    expect(BUNGEOPPANG_VENDOR_RAGE).toMatchObject({ enrageSec: 0.6, chaseSpeedMultiplier: 1.6, telegraphSec: 0.2, areaRadiusUnits: 1.2, maxBarrages: 2, rageMaxSec: 12 })
    expect(STALL_STAGE_RULES.stage6.shutterSec).toBe(EXPANSION_STAGES.stage6.matildaWarningSec)
  })

  it('상점도 205초에 닫힌다(스8 셔터와 같은 판정), 스8 셔터는 그대로', () => {
    for (const stageId of ['stage6', 'stage8']) {
      expect(isShopShutterDown(stageId, 204.99), stageId).toBe(false)
      expect(isShopShutterDown(stageId, 205), stageId).toBe(true)
    }
    for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage7']) expect(isShopShutterDown(stageId, 230), stageId).toBe(false)
  })
})
