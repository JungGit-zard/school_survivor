// @vitest-environment jsdom
// 테스트 페이지 P2 — 상점 · 자판기 · 노점 · 퀘스트 · 쓰러진 학생 버튼.
// 커버리지: 판매처·품목·자판기·노점(스8은 노점마다 + 모두)·반짝 세일 시각·셔터·퀘스트(3단계)·쓰러진 학생마다 버튼.
// T7: 샌드박스 판이 아니면 판 안 버튼은 false, 판 시작 뒤 처리(then)도 상태·순간이동 요청을 바꾸지 않는다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../lib/analytics.js', () => ({ trackEvent: vi.fn() }))

import places, { STALL_STAGE_IDS, breakableStallIds } from './places.js'
import { validateButtons } from './index.js'
import { STAGE_CONFIGS } from '../../../lib/stageConfig.js'
import { STAGE_SHOP_ITEMS, getStageFlashSaleConfig, getStageShopSellers, getStageShopShutterSec } from '../../../lib/stageShops.js'
import { STAGE_VENDING_PLACEMENTS } from '../../../lib/stageVending.js'
import { STALL_STAGE_RULES } from '../../../lib/bungeoppangStall.js'
import { EXPANSION_STAGES } from '../../../lib/expansionContent.js'
import { QUEST_DEFINITIONS } from '../../../lib/quests.js'
import { qaTestActions } from '../../../lib/qaTestActions.js'
import { resetQaTestBridge, takeQaTeleport } from '../../../lib/qaTestBridge.js'
import { _resetFirebaseProgressForTests } from '../../../lib/firebaseProgress.js'
import { useGameStore } from '../../../store/useGameStore.js'
import { useAuthStore } from '../../../store/useAuthStore.js'

const ids = new Set(places.map((b) => b.id))
const stageIds = Object.keys(STAGE_CONFIGS)

let originalState
beforeEach(() => {
  originalState = useGameStore.getState()
  _resetFirebaseProgressForTests()
  useAuthStore.setState({ user: null, status: 'signedOut' })
  resetQaTestBridge()
  expect(useGameStore.getState().resetGame('stage1')).toBe(true)
})
afterEach(() => {
  delete window.__marketStallQa
  useGameStore.setState(originalState, true)
})

describe('places section coverage', () => {
  it('every button is valid', () => {
    expect(validateButtons(places)).toEqual([])
  })

  it('every seller (cart sellers via sh-cart) and every shop item', () => {
    let sellers = 0
    for (const stageId of stageIds) {
      for (const seller of getStageShopSellers(stageId)) {
        sellers += 1
        expect(ids.has(`sh-open:${stageId}:${seller.shopId}`) || ids.has(`sh-cart:${stageId}`), `${stageId} ${seller.shopId}`).toBe(true)
      }
    }
    expect(sellers).toBeGreaterThan(0)
    for (const itemId of Object.keys(STAGE_SHOP_ITEMS)) expect(ids.has(`sh-item:${itemId}`), itemId).toBe(true)
  })

  it('every vending placement, every stall stage (S8: each vendor stall + all), every flash sale time, every shutter', () => {
    for (const stageId of stageIds) if (STAGE_VENDING_PLACEMENTS[stageId]) expect(ids.has(`sh-vending:${stageId}`), stageId).toBe(true)
    expect([...STALL_STAGE_IDS].sort()).toEqual(Object.keys(STALL_STAGE_RULES).filter((s) => STAGE_CONFIGS[s]).sort())
    for (const stageId of STALL_STAGE_IDS) {
      expect(breakableStallIds(stageId).length, stageId).toBeGreaterThan(0)
      for (const stallId of breakableStallIds(stageId)) expect(ids.has(`sh-smash:${stageId}:${stallId}`), stallId).toBe(true)
    }
    for (const stall of EXPANSION_STAGES.stage8.layout.marketStalls.filter((s) => s.hasVendor)) {
      expect(ids.has(`sh-smash:stage8:${stall.obstacleId}`), stall.obstacleId).toBe(true)
    }
    expect(ids.has('sh-smash:stage8:all')).toBe(true)
    for (const stageId of stageIds) {
      for (const sec of getStageFlashSaleConfig(stageId)?.times ?? []) expect(ids.has(`sh-sale:${stageId}:${sec}`), `${stageId} ${sec}`).toBe(true)
      if (Number.isFinite(getStageShopShutterSec(stageId))) expect(ids.has(`sh-shutter:${stageId}`), stageId).toBe(true)
    }
    expect(ids.has('sh-smash:now')).toBe(true)
    expect(ids.has('sh-shutter:now')).toBe(true)
  })

  it('every quest has start / item / done buttons; stages with students have an investigate button', () => {
    for (const quest of QUEST_DEFINITIONS) {
      for (const step of ['start', 'item', 'done']) expect(ids.has(`st-quest:${quest.id}:${step}`), `${quest.id} ${step}`).toBe(true)
    }
    for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8']) {
      expect(ids.has(`st-investigate:${stageId}`), stageId).toBe(true)
    }
  })
})

describe('places section: nothing works outside a sandbox run (T7)', () => {
  it('in-run buttons return false; run follow-ups change no state and queue no teleport', () => {
    const market = { smash: vi.fn(), smashAll: vi.fn(), shutter: vi.fn() }
    window.__marketStallQa = market
    const before = useGameStore.getState()
    const ctx = { actions: qaTestActions, toast: vi.fn(), info: vi.fn(), quitToList: vi.fn(), openView: vi.fn() }
    for (const button of places.filter((b) => b.inRun)) expect(button.action(ctx), button.id).toBe(false)
    for (const button of places.filter((b) => typeof b.then === 'function')) button.then(qaTestActions)
    expect(takeQaTeleport()).toBeNull()
    expect(market.smash).not.toHaveBeenCalled()
    expect(market.smashAll).not.toHaveBeenCalled()
    expect(market.shutter).not.toHaveBeenCalled()
    const after = useGameStore.getState()
    for (const key of ['phase', 'player', 'goldTotal', 'questProgress', 'openShopId', 'gameKey', 'qaSandboxRun']) {
      expect(after[key], key).toBe(before[key])
    }
  })
})
