import { seedStageEntryForTests, installProgressTransactionTestClient } from '../../test/progressTransactionClient.js'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ranking = vi.hoisted(() => ({ submitRun: vi.fn() }))
vi.mock('../lib/firebaseRanking.js', async (importOriginal) => ({
  ...(await importOriginal()),
  submitRun: ranking.submitRun,
}))

import {
  applyArmorReduction,
  isStallShopClosed,
  selectActivePlayerBuffs,
  selectCanBuyShopItem,
  selectFlashSale,
  selectPlayerMoveSpeed,
  selectShopInRange,
  selectShopItems,
  selectShopShutterDown,
  useGameStore,
} from './useGameStore.js'
import { useAuthStore } from './useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests, readFirebasePlayerProgress } from '../lib/firebaseProgress.js'
import { getLiveStageSlot } from '../lib/stageSlot.js'
import { getStageShopSeller, subscribeShopTextbookDrops } from '../lib/stageShops.js'
import { BUFF_STATS, getPlayerBuffValue } from '../lib/playerBuffs.js'
import { getRuntimeElapsedMs, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { playerPos } from '../lib/refs.js'
import { getSaleCrowdShopResolver } from '../lib/expansionSpawns.js'
import { EXPANSION_STAGES } from '../lib/expansionContent.js'
import { VENDOR_PHASE } from '../lib/bungeoppangStall.js'
import { getMarketBreakableStallDefs } from '../components/MarketBreakableStalls.jsx'
import { breakStallEntry, clearRagingVendors, createBreakableStallRuntime, publishRagingVendors, stallPhaseChangeAction, stepBreakableStallVendors } from '../components/breakableStallRuntime.js'
import { restoreBreakableStageObstacle } from '../components/StageObjects/stageObjectColliders.js'

let realMs = 10_000
let fixtureId = 0

function signedInRun(goldTotal = 100) {
  const uid = `stage-shop-test-${++fixtureId}`
  _seedHydratedFirebaseProgressForTests({ uid }, { schemaVersion: 1, profile: { uid, displayName: '', nickname: '' }, progress: { goldTotal } })
  installProgressTransactionTestClient()
  seedStageEntryForTests('stage1')
  expect(useGameStore.getState().resetGame('stage1')).toBe(true)
  // 스8은 개발 전용 초안이라 공개 resetGame이 받지 않는다 — 같은 판(기기 칸·로그인 그대로)에서 스테이지만 스8로 둔다.
  useGameStore.setState({ currentStageId: 'stage8', goldTotal })
}

function standAt(shopId) {
  const seller = getStageShopSeller('stage8', shopId)
  playerPos.set(seller.position.x, 0, seller.position.z)
}

function advanceReal(ms) { realMs += ms }

function openAndWait(shopId) {
  standAt(shopId)
  const opened = useGameStore.getState().openShop(shopId)
  advanceReal(400) // 카드가 열리고 300ms 입력 무시 뒤
  return opened
}

function buy(shopId, itemId) {
  const result = useGameStore.getState().purchaseShopItem(shopId, itemId)
  advanceReal(400) // 두 번 누름 판정 밖
  return result
}

describe('useGameStore 스8 상점', () => {
  beforeEach(() => {
    vi.spyOn(performance, 'now').mockImplementation(() => realMs)
    ranking.submitRun.mockResolvedValue({ written: [], skipped: [], failed: [] })
    _resetFirebaseProgressForTests()
    signedInRun(100)
    setRuntimeElapsedMs(10_000)
  })
  afterEach(() => vi.restoreAllMocks())

  it('B3: 로그인 판 구매는 goldTotal에서 빼고 goldSpent에 한 번만 더하며, 사는 순간 계정 저장은 바뀌지 않는다', () => {
    expect(openAndWait('redPocha')).toMatchObject({ ok: true })
    expect(useGameStore.getState()).toMatchObject({ phase: 'paused', pauseSource: 'shop', openShopId: 'redPocha' })
    const result = buy('redPocha', 'spicyTteokbokki')
    expect(result).toMatchObject({ ok: true, goldSpent: 6, nextGold: 94, onSale: false })
    expect(useGameStore.getState().goldTotal).toBe(94)
    expect(getLiveStageSlot().goldSpent).toBe(6)
    expect(readFirebasePlayerProgress().goldTotal).toBe(100)
    expect(useGameStore.getState().stallIdsBoughtFrom).toEqual(['exp_s8_stall_ea1'])
    expect(useGameStore.getState().shopPurchases).toEqual([{ itemId: 'spicyTteokbokki', shopId: 'redPocha', saleKey: null, saleExtra: 0 }])
    // 카드는 열린 채로 남는다.
    expect(useGameStore.getState().pauseSource).toBe('shop')
    useGameStore.getState().closeShop()
    expect(useGameStore.getState()).toMatchObject({ phase: 'playing', pauseSource: null, openShopId: null })
  })

  it('B3: 게스트(로그아웃)는 살 수 없고 아무것도 바뀌지 않는다', () => {
    useAuthStore.setState({ user: null, status: 'signedOut' })
    openAndWait('pharmacy')
    expect(selectCanBuyShopItem(useGameStore.getState(), 'pharmacy', 'orangePotion').reason).toBe('login-required')
    expect(buy('pharmacy', 'orangePotion')).toMatchObject({ ok: false, reason: 'login-required' })
    expect(useGameStore.getState().goldTotal).toBe(100)
    expect(getLiveStageSlot()?.goldSpent ?? 0).toBe(0)
    expect(useGameStore.getState().player.buffs ?? []).toEqual([])
  })

  it('B5: 카드가 열리고 300ms 안, 직전 구매 뒤 300ms 안(두 번 누름)은 한 번만 산다', () => {
    standAt('kingBungeoppang')
    useGameStore.setState((s) => ({ player: { ...s.player, hp: 10 } }))
    useGameStore.getState().openShop('kingBungeoppang')
    advanceReal(100)
    expect(useGameStore.getState().purchaseShopItem('kingBungeoppang', 'bungeoppang')).toMatchObject({ ok: false, reason: 'card-just-opened' })
    advanceReal(250)
    expect(useGameStore.getState().purchaseShopItem('kingBungeoppang', 'bungeoppang').ok).toBe(true)
    advanceReal(120)
    expect(useGameStore.getState().purchaseShopItem('kingBungeoppang', 'bungeoppang')).toMatchObject({ ok: false, reason: 'double-tap' })
    expect(useGameStore.getState().goldTotal).toBe(97)
    expect(getLiveStageSlot().goldSpent).toBe(3)
    expect(useGameStore.getState().player.hp).toBe(30)
  })

  it('B2: 판당 한도, 세일 창의 반값(올림)과 +1, 골드는 0 아래로 가지 않는다', () => {
    // 세일 없음: 떡볶이 2개까지.
    openAndWait('redPocha')
    expect(buy('redPocha', 'spicyTteokbokki').ok).toBe(true)
    expect(buy('redPocha', 'spicyTteokbokki').ok).toBe(true)
    expect(buy('redPocha', 'spicyTteokbokki')).toMatchObject({ ok: false, reason: 'sold-out' })
    useGameStore.getState().closeShop()
    // 25초 빨간포차 세일: 값 6 → 3, 한도 +1.
    setRuntimeElapsedMs(26_000)
    expect(selectFlashSale(useGameStore.getState())).toMatchObject({ shopId: 'redPocha', phase: 'active' })
    openAndWait('redPocha')
    const rows = selectShopItems(useGameStore.getState(), 'redPocha')
    expect(rows.find((r) => r.itemId === 'spicyTteokbokki')).toMatchObject({ listPrice: 6, price: 3, onSale: true, remaining: 1, limit: 3, canBuy: true })
    // 회복·재생 품목(어묵 국물)은 반값만, +1은 없다(2026-12-05 balanceqa).
    expect(rows.find((r) => r.itemId === 'fishcakeBroth')).toMatchObject({ listPrice: 4, price: 2, remaining: 2, limit: 2 })
    expect(buy('redPocha', 'spicyTteokbokki')).toMatchObject({ ok: true, goldSpent: 3, onSale: true })
    expect(buy('redPocha', 'spicyTteokbokki')).toMatchObject({ ok: false, reason: 'sold-out' })
    expect(getLiveStageSlot().goldSpent).toBe(15)
    // 골드 부족.
    useGameStore.setState({ goldTotal: 1 })
    expect(buy('redPocha', 'fishcakeBroth')).toMatchObject({ ok: false, reason: 'insufficient-gold' })
    expect(useGameStore.getState().goldTotal).toBe(1)
  })

  it('B4: 205초 셔터 뒤에는 열지도 사지도 못한다', () => {
    openAndWait('pharmacy')
    setRuntimeElapsedMs(205_000)
    expect(selectShopShutterDown(useGameStore.getState())).toBe(true)
    expect(buy('pharmacy', 'bluePotion')).toMatchObject({ ok: false, reason: 'shutter' })
    useGameStore.getState().closeShop()
    expect(useGameStore.getState().openShop('pharmacy')).toMatchObject({ ok: false, reason: 'shutter' })
    expect(selectShopInRange(useGameStore.getState())).toMatchObject({ shopId: 'pharmacy', canOpen: false, reason: 'shutter' })
    expect(useGameStore.getState().goldTotal).toBe(100)
  })

  it('B4: 노점이 부서지면 그 판 동안 가게가 닫힌다(isStallShopClosed·brokenStallIds), 건물 가게는 그대로', () => {
    useGameStore.setState({ brokenStallIds: ['exp_s8_stall_wa3'], brokenStallAtMs: { exp_s8_stall_wa3: 9000 } })
    expect(isStallShopClosed('exp_s8_stall_wa3')).toBe(true)
    expect(isStallShopClosed('kingBungeoppang')).toBe(true)
    expect(isStallShopClosed('exp_s8_stall_ea1')).toBe(false)
    standAt('kingBungeoppang')
    expect(useGameStore.getState().openShop('kingBungeoppang')).toMatchObject({ ok: false, reason: 'shop-closed' })
    expect(selectShopInRange(useGameStore.getState())).toMatchObject({ canOpen: false, reason: 'shop-closed' })
    expect(openAndWait('pharmacy').ok).toBe(true)
  })

  it('화난 주인이 있으면(ragingVendorStallIds) 카드가 열리지 않는다', () => {
    useGameStore.getState().setRagingVendorStallIds(['exp_s8_stall_ea1'])
    standAt('pharmacy')
    expect(useGameStore.getState().openShop('pharmacy')).toMatchObject({ ok: false, reason: 'vendor-raging' })
  })

  it('노점 런타임이 주인 격노(분노·추격·예고·난타) 동안 ragingVendorStallIds를 채워 가게를 막고, 주저앉으면 비운다', () => {
    const defs = getMarketBreakableStallDefs('stage8')
    const rt = createBreakableStallRuntime('stage8', defs)
    const entry = rt.set.byId.get('exp_s8_stall_wb1') // 따순손
    standAt('pharmacy')
    useGameStore.setState((s) => ({ player: { ...s.player, hp: 100, maxHp: 100 } }))
    expect(selectShopInRange(useGameStore.getState())).toMatchObject({ shopId: 'pharmacy', canOpen: true })
    let nowMs = getRuntimeElapsedMs()
    const step = 1000 / 60
    const seen = new Set()
    try {
      breakStallEntry(rt, entry, nowMs)
      for (let i = 0; i < 60 * 30 && entry.vendor.phase !== VENDOR_PHASE.SEATED; i += 1) {
        nowMs += step
        stepBreakableStallVendors(rt, nowMs, step / 1000, useGameStore.getState())
        const phase = entry.vendor.phase
        const raging = phase !== VENDOR_PHASE.CALM && phase !== VENDOR_PHASE.RETURN && phase !== VENDOR_PHASE.SEATED
        const s = useGameStore.getState()
        expect(s.ragingVendorStallIds, phase).toEqual(raging ? ['exp_s8_stall_wb1'] : [])
        if (raging) {
          seen.add(phase)
          expect(selectShopInRange(s), phase).toMatchObject({ shopId: 'pharmacy', canOpen: false, reason: 'vendor-raging' })
          expect(selectCanBuyShopItem(s, 'pharmacy', 'orangePotion').reason, phase).toBe('vendor-raging')
        }
      }
      expect([...seen]).toEqual(expect.arrayContaining([VENDOR_PHASE.ENRAGED, VENDOR_PHASE.CHASE, VENDOR_PHASE.TELEGRAPH, VENDOR_PHASE.BARRAGE]))
      expect(entry.vendor.phase).toBe(VENDOR_PHASE.SEATED)
      expect(useGameStore.getState().ragingVendorStallIds).toEqual([])
      expect(selectShopInRange(useGameStore.getState())).toMatchObject({ shopId: 'pharmacy', canOpen: true, reason: null })
      expect(openAndWait('pharmacy').ok).toBe(true)
      // 판 끝·스테이지 전환: 격노 중에 비우면 스토어도 빈다.
      useGameStore.getState().closeShop()
      rt.set.entries[0].vendor.phase = VENDOR_PHASE.CHASE
      publishRagingVendors(rt)
      expect(useGameStore.getState().ragingVendorStallIds).toEqual(['exp_s8_stall_wa3'])
      clearRagingVendors(rt)
      expect(useGameStore.getState().ragingVendorStallIds).toEqual([])
    } finally {
      for (const d of defs) restoreBreakableStageObstacle(d.id)
    }
  })

  it('스7 노점 런타임(상점 없음)은 격노해도 ragingVendorStallIds를 건드리지 않는다', () => {
    const b = EXPANSION_STAGES.stage7.layout.breakables[0]
    const rt = createBreakableStallRuntime('stage7', [{ id: b.id, rect: { x: b.xUnits, z: b.zUnits, halfX: b.halfXUnits, halfZ: b.halfZUnits }, home: { x: b.xUnits, z: b.zUnits, yaw: 0 }, seat: null }])
    const before = useGameStore.getState().ragingVendorStallIds
    try {
      breakStallEntry(rt, rt.set.entries[0], 0)
      for (let i = 1; i <= 120; i += 1) stepBreakableStallVendors(rt, i * 1000 / 60, 1 / 60, useGameStore.getState())
      expect(rt.set.entries[0].vendor.phase).toBe(VENDOR_PHASE.CHASE)
      clearRagingVendors(rt)
      expect(useGameStore.getState().ragingVendorStallIds).toBe(before)
    } finally {
      restoreBreakableStageObstacle(b.id)
    }
  })

  // balanceqa 12-05 빈틈: 일반 정지·레벨업 복귀만 덮여 있었다. 상점 카드(pauseSource 'shop')를 닫아 playing으로 돌아올 때도
  // 예고 중인 주인의 예고가 처음부터(0.2초) 다시 시작하고 영역이 지금 로사리 자리로 다시 잡혀야 한다(MarketBreakableStalls 구독과 같은 길).
  it('상점 카드를 닫고 playing으로 돌아오면 예고 중인 주인의 예고가 처음부터 다시 시작한다', () => {
    const defs = getMarketBreakableStallDefs('stage8')
    const rt = createBreakableStallRuntime('stage8', defs)
    const v = rt.set.byId.get('exp_s8_stall_wb1').vendor
    const actions = []
    const unsubscribe = useGameStore.subscribe((state, prev) => {
      const a = stallPhaseChangeAction(rt, state, prev, getRuntimeElapsedMs())
      if (a) actions.push(a)
    })
    try {
      expect(openAndWait('pharmacy').ok).toBe(true)
      expect(useGameStore.getState()).toMatchObject({ phase: 'paused', pauseSource: 'shop' })
      expect(actions).toEqual([]) // 멈출 때는 아무것도 하지 않는다
      // 카드를 열기 직전 프레임에 예고가 0.15초 지나 있던 주인(남은 예고 0.05초).
      const t0 = getRuntimeElapsedMs()
      Object.assign(v, { phase: VENDOR_PHASE.TELEGRAPH, phaseStartMs: t0 - 150, rageStartMs: t0 - 2000, areaX: -9, areaZ: -9, x: -3, z: 4 })
      useGameStore.getState().closeShop()
      expect(useGameStore.getState()).toMatchObject({ phase: 'playing', pauseSource: null })
      expect(actions).toEqual(['restart'])
      expect(v.phase).toBe(VENDOR_PHASE.TELEGRAPH)
      expect(v.phaseStartMs).toBe(t0)
      expect([v.areaX, v.areaZ]).toEqual([playerPos.x, playerPos.z])
      // 다시 시작한 예고는 0.2초를 다 채운 뒤에야 난타로 넘어간다(이어 갔다면 0.05초 뒤 난타).
      stepBreakableStallVendors(rt, t0 + 150, 0.15, useGameStore.getState())
      expect(v.phase).toBe(VENDOR_PHASE.TELEGRAPH)
      stepBreakableStallVendors(rt, t0 + 210, 0.06, useGameStore.getState())
      expect(v.phase).toBe(VENDOR_PHASE.BARRAGE)
    } finally {
      unsubscribe()
      clearRagingVendors(rt)
      for (const d of defs) restoreBreakableStageObstacle(d.id)
    }
  })

  it('B1: 버프 시간은 게임 시계로 흐른다 — 카드·일시정지 동안(실시간이 흘러도) 남은 시간이 그대로', () => {
    openAndWait('pharmacy')
    expect(buy('pharmacy', 'orangePotion').ok).toBe(true)
    const left = selectActivePlayerBuffs(useGameStore.getState())
    expect(left).toEqual([expect.objectContaining({ stat: BUFF_STATS.ATTACK, itemId: 'orangePotion', remainingMs: 120_000 })])
    advanceReal(60_000) // 카드가 1분 열려 있어도
    expect(selectActivePlayerBuffs(useGameStore.getState())[0].remainingMs).toBe(120_000)
    useGameStore.getState().tickPlayerBuffs(1000) // 멈춤 중 고정 스텝은 없지만 불러도 아무것도 안 한다
    expect(getPlayerBuffValue(BUFF_STATS.ATTACK)).toBe(1.20) // 런타임 거울
    useGameStore.getState().closeShop()
    setRuntimeElapsedMs(10_000 + 120_000)
    expect(selectActivePlayerBuffs(useGameStore.getState())).toEqual([])
    expect(getPlayerBuffValue(BUFF_STATS.ATTACK)).toBe(1)
  })

  it('재생 버프(어묵 국물 초당 1, 30초)는 playing 동안만 오르고 합이 30', () => {
    useGameStore.setState((s) => ({ player: { ...s.player, hp: 40, maxHp: 100 } }))
    openAndWait('redPocha')
    expect(buy('redPocha', 'fishcakeBroth').ok).toBe(true)
    useGameStore.getState().tickPlayerBuffs(1000)
    expect(useGameStore.getState().player.hp).toBe(40) // 카드 열림 = 멈춤
    useGameStore.getState().closeShop()
    const step = 1000 / 60
    for (let i = 0; i < 60 * 35; i += 1) {
      setRuntimeElapsedMs(getRuntimeElapsedMs() + step)
      useGameStore.getState().tickPlayerBuffs(step)
    }
    expect(useGameStore.getState().player.hp).toBeGreaterThanOrEqual(69.5)
    expect(useGameStore.getState().player.hp).toBeLessThanOrEqual(70.01)
  })

  it('계란빵 최대 HP +10·지금 HP +10, 붕어빵은 HP가 꽉 차면 못 산다', () => {
    useGameStore.setState((s) => ({ player: { ...s.player, hp: 100, maxHp: 100 } }))
    openAndWait('kingBungeoppang')
    expect(buy('kingBungeoppang', 'bungeoppang')).toMatchObject({ ok: false, reason: 'full-health' })
    useGameStore.getState().closeShop()
    openAndWait('warmHands')
    expect(buy('warmHands', 'eggBread').ok).toBe(true)
    expect(useGameStore.getState().player).toMatchObject({ hp: 110, maxHp: 110 })
  })

  it('문제집 묶음은 발밑에 교과서 3권(45XP)을 떨군다', () => {
    const drops = []
    const off = subscribeShopTextbookDrops((d) => drops.push(...d))
    try {
      openAndWait('stationery')
      expect(buy('stationery', 'workbookBundle').ok).toBe(true)
      expect(drops).toHaveLength(3)
      expect(drops.every((d) => d.value === 45 && Math.hypot(d.x - playerPos.x, d.z - playerPos.z) < 0.5)).toBe(true)
    } finally { off() }
  })

  it('B7: 받는 피해 버프는 방어력 뒤에 곱하고, 감산 없는 난타 경로와 마틸다에는 적용되지 않는다', () => {
    useGameStore.setState((s) => ({ player: { ...s.player, hp: 100, maxHp: 100, armor: 2 } }))
    openAndWait('pharmacy')
    expect(buy('pharmacy', 'greenPotion').ok).toBe(true)
    useGameStore.getState().closeShop()
    useGameStore.getState().damagePlayer(10)
    expect(useGameStore.getState().player.hp).toBeCloseTo(100 - applyArmorReduction(10, 2) * 0.85, 10)
    const before = useGameStore.getState().player.hp
    useGameStore.getState().applyUnmitigatedPlayerDamage(30)
    expect(useGameStore.getState().player.hp).toBeCloseTo(before - 30, 10)
    useGameStore.setState((s) => ({ player: { ...s.player, invulnerable: false } }))
    expect(useGameStore.getState().killPlayer('matilda')).toBe(true)
    expect(useGameStore.getState().player.hp).toBe(0)
  })

  it('판 끝(죽음)에서 구매 기록·버프가 사라지고, 새 판은 부서진 노점·단골 기록까지 빈 상태로 시작한다', () => {
    openAndWait('redPocha')
    expect(buy('redPocha', 'spicyTteokbokki').ok).toBe(true)
    useGameStore.getState().closeShop()
    useGameStore.setState({ brokenStallIds: ['exp_s8_stall_wb1'], brokenStallAtMs: { exp_s8_stall_wb1: 5000 }, ragingVendorStallIds: ['exp_s8_stall_wb1'] })
    useGameStore.getState().killPlayer('matilda')
    let s = useGameStore.getState()
    expect(s.shopPurchases).toEqual([])
    expect(s.stallIdsBoughtFrom).toEqual([])
    expect(s.player.buffs).toEqual([])
    expect(getPlayerBuffValue(BUFF_STATS.ATTACK)).toBe(1)

    seedStageEntryForTests('stage1')
    expect(useGameStore.getState().resetGame('stage1')).toBe(true)
    s = useGameStore.getState()
    expect(s).toMatchObject({ openShopId: null, shopPurchases: [], stallIdsBoughtFrom: [], brokenStallIds: [], brokenStallAtMs: {}, ragingVendorStallIds: [] })
    expect(s.player.buffs).toBeUndefined()
  })

  it('반짝 세일 손님(sale_crowd)이 이 세일 일정과 같은 판매처로 간다 — 부서진 노점 건너뛰기 포함', () => {
    const resolver = getSaleCrowdShopResolver()
    expect(resolver({ stageId: 'stage8', sec: 25 })).toBe('redPocha')
    useGameStore.setState({ brokenStallIds: ['exp_s8_stall_ea1'], brokenStallAtMs: { exp_s8_stall_ea1: 1000 } })
    expect(resolver({ stageId: 'stage8', sec: 25 })).toBe('honeyHotteok')
    expect(resolver({ stageId: 'stage8', sec: 205 })).toBeNull()
    expect(resolver({ stageId: 'stage7', sec: 25 })).toBeNull()
  })
})

describe('버프가 없으면 피해·속도·XP가 오늘과 같다 (스테이지 1~7 같은 길)', () => {
  beforeEach(() => {
    ranking.submitRun.mockResolvedValue({ written: [], skipped: [], failed: [] })
    _resetFirebaseProgressForTests()
    signedInRun(0)
    useGameStore.setState({ currentStageId: 'stage1' })
  })

  it('damagePlayer: 접촉 ×1.5 → 의상 → 방어력, 버프 배율은 곱하지 않는다', () => {
    useGameStore.setState((s) => ({ player: { ...s.player, hp: 100, armor: 3 } }))
    useGameStore.getState().damagePlayer(7, { source: 'zombieContact' })
    const s = useGameStore.getState()
    expect(s.player.buffs).toBeUndefined()
    expect(s.player.hp).toBe(100 - applyArmorReduction(7 * 1.5, 3))
  })

  it('gainXp: Math.floor(amount × growthMultiplier) 그대로', () => {
    useGameStore.setState((s) => ({ growthMultiplier: 1.1, player: { ...s.player, xp: 0, xpToNext: 1000 } }))
    useGameStore.getState().gainXp(45)
    expect(useGameStore.getState().player.xp).toBe(Math.floor(45 * 1.1))
  })

  it('응원 스티커가 켜지면 경험치 ×1.20', () => {
    useGameStore.setState((s) => ({ growthMultiplier: 1, player: { ...s.player, xp: 0, xpToNext: 1000, buffs: [{ itemId: 'cheerSticker', stat: BUFF_STATS.XP_GAIN, value: 1.2, durationMs: 60_000, startedAtMs: 0, expiresAtMs: 1e9 }] } }))
    useGameStore.getState().gainXp(45)
    expect(useGameStore.getState().player.xp).toBe(54)
  })

  it('이동 속도 선택자: 버프 없으면 player.speed 그대로', () => {
    const s = useGameStore.getState()
    expect(selectPlayerMoveSpeed(s)).toBe(s.player.speed)
  })
})
