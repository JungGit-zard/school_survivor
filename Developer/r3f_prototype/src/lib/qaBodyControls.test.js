// @vitest-environment jsdom
// 테스트 페이지 P2: 보스·로자리·노점 손잡이(lib/qaBodyControls.js).
// - 샌드박스 판이 아니면 전부 false/빈 값이고 몸·상태를 하나도 건드리지 않는다(T7 랭킹 치트 차단).
// - 「보스 처치」는 _isMatilda 몸을 절대 치지 않는다. 체력 깎기는 목표 비율의 1% 안에 떨어진다.
// - 순간이동 요청은 스테이지 이동 경계 안으로 당겨지고 한 번만 꺼내진다.
// - 노점 창 훅은 일반 주소(/)의 배포 빌드(DEV false, 테스트 세션 아님)에서 설치되지 않는다.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'

vi.mock('./analytics.js', () => ({ trackEvent: vi.fn() }))

import { _resetFirebaseProgressForTests } from './firebaseProgress.js'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { enemyBodies, playerPos } from './refs.js'
import { _setTestSessionForTests } from './testSession.js'
import { resetQaTestBridge } from './qaTestBridge.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { getBossSummonQueueCount, resetBossSummonQueue } from './bossSummonQueue.js'
import { createExpansionAttackState } from './expansionAttackRuntime.js'
import { createB02CorridorBlockadeState } from './b02CorridorBlockade.js'
import { CHEF_PHASE1, CHEF_PHASE2 } from './chefBossPhase.js'
import {
  CLASSIC_BOSS_PATTERNS, applyShopItemEffect, cutBossHpTo, cutBossHpToEnrage, findLiveBosses, forceBossPattern, forceBossSummon,
  forceQaBossPattern, forceQaBossSummon, killBosses, listBossPatterns, listBossSummons, matildaPajamaBlockNow, runWhenReady,
  setQaQuestStatus, shutterStallsNow, smashStall, stallQaHooksEnabled, takeClampedQaTeleport, teleportNearBoss, teleportPlayerTo,
} from './qaBodyControls.js'

// 가짜 Rapier 몸: Enemy.jsx가 붙이는 태그·메서드만 흉내 낸다.
function fakeBody(type, { hp = 1000, maxHp = 1000, matilda = false, x = 4, z = 4 } = {}) {
  const body = {
    _enemyType: type, _isMatilda: matilda, _enemyMaxHp: maxHp, hp, hits: [],
    _enemyHpRatio: () => body.hp / maxHp,
    _enemyHit: vi.fn((damage, impact) => {
      body.hits.push({ damage, impact })
      body.hp -= damage
      if (body.hp <= 0) { body._enemyDead = true; body._enemyHit = null }
    }),
    _qaForceBossPattern: vi.fn(() => true),
    _qaForceSummon: vi.fn(() => true),
    translation: () => ({ x, y: 0, z }),
  }
  return body
}

let originalState
beforeEach(() => {
  originalState = useGameStore.getState()
  _resetFirebaseProgressForTests()
  useAuthStore.setState({ user: null, status: 'signedOut' })
  enemyBodies.clear()
  resetQaTestBridge()
  resetBossSummonQueue()
  _setTestSessionForTests(false)
  expect(useGameStore.getState().resetGame('stage1')).toBe(true)
  expect(useGameStore.getState().qaSandboxRun).toBe(false)
})
afterEach(() => {
  enemyBodies.clear()
  delete window.__marketStallQa
  delete window.__classicCartQa
  delete window.__bungeoppangStallQa
  _setTestSessionForTests(false)
  useGameStore.setState(originalState, true)
  vi.useRealTimers()
})

function startSandbox(stageId = 'stage1') {
  _setTestSessionForTests(true)
  expect(useGameStore.getState().resetGame(stageId, { qaSandbox: true })).toBe(true)
  expect(useGameStore.getState().qaSandboxRun).toBe(true)
}

describe('outside a sandbox run (ranked play): every handle refuses and touches nothing', () => {
  it('bosses, patterns, summons, teleport, quests, shop effects, stalls', () => {
    const boss = fakeBody('B01')
    enemyBodies.set(1, boss)
    const market = { smash: vi.fn(), smashAll: vi.fn(), shutter: vi.fn() }
    window.__marketStallQa = market
    const before = useGameStore.getState()
    expect(findLiveBosses()).toEqual([])
    expect(cutBossHpTo(0.5)).toBe(false)
    expect(cutBossHpToEnrage()).toBe(false)
    expect(killBosses()).toBe(0)
    expect(forceBossPattern('b01_compass')).toBe(false)
    expect(forceBossSummon()).toBe(false)
    expect(teleportPlayerTo(1, 2)).toBe(false)
    expect(teleportNearBoss()).toBe(false)
    expect(takeClampedQaTeleport('stage1')).toBeNull()
    expect(setQaQuestStatus('stage1-attendance', 'active')).toBe(false)
    expect(applyShopItemEffect('redPotion')).toBe(false)
    expect(smashStall('all')).toBe(false)
    expect(shutterStallsNow()).toBe(false)
    expect(matildaPajamaBlockNow()).toBe(false)
    expect(runWhenReady(() => true, () => {})).toBe(false)
    expect(boss._enemyHit).not.toHaveBeenCalled()
    expect(boss._qaForceBossPattern).not.toHaveBeenCalled()
    expect(boss._qaForceSummon).not.toHaveBeenCalled()
    expect(market.smash).not.toHaveBeenCalled()
    expect(market.smashAll).not.toHaveBeenCalled()
    expect(market.shutter).not.toHaveBeenCalled()
    const after = useGameStore.getState()
    expect(after.player).toBe(before.player)
    expect(after.questProgress).toBe(before.questProgress)
    expect(after.godMode).toBe(before.godMode)
    expect(after.phase).toBe(before.phase)
    expect(after.matildaDeathBlocksLeft).toBe(before.matildaDeathBlocksLeft)
  })

  it('stall window hooks are not installed on / in a production build', () => {
    expect(stallQaHooksEnabled({ DEV: false, PROD: true })).toBe(false)
    expect(stallQaHooksEnabled({ DEV: true })).toBe(true)
    _setTestSessionForTests(true)
    expect(stallQaHooksEnabled({ DEV: false, PROD: true })).toBe(true)
  })

  it('the three stall components gate their hook on stallQaHooksEnabled and keep the hero camera DEV-only', () => {
    for (const name of ['ClassicCartStall', 'MarketBreakableStalls', 'VillageBungeoppangStall']) {
      const code = fs.readFileSync(path.join(process.cwd(), 'src', 'components', `${name}.jsx`), 'utf8')
      expect(code, name).toMatch(/!stallQaHooksEnabled\(\) \|\| typeof window === 'undefined'\) return undefined/)
      expect(code, name).not.toMatch(/!import\.meta\.env\?\.DEV \|\| typeof window/)
      expect(code, name).toMatch(/\{import\.meta\.env\?\.DEV && heroCam && <QaHeroCamera/)
    }
  })
})

describe('inside a sandbox run', () => {
  it('killBosses never hits a body tagged _isMatilda', () => {
    startSandbox()
    const matilda = fakeBody('B01', { matilda: true })
    const boss = fakeBody('B01')
    const zombie = fakeBody('E01')
    enemyBodies.set(1, matilda)
    enemyBodies.set(2, boss)
    enemyBodies.set(3, zombie)
    expect(findLiveBosses()).toEqual([boss])
    expect(killBosses()).toBe(1)
    expect(matilda._enemyHit).not.toHaveBeenCalled()
    expect(zombie._enemyHit).not.toHaveBeenCalled()
    expect(boss._enemyDead).toBe(true)
    expect(cutBossHpTo(0.5)).toBe(false)
    expect(matilda.hp).toBe(1000)
  })

  it('cutBossHpTo lands within 1% of the ratio through the normal hit path and never crits', () => {
    startSandbox()
    const boss = fakeBody('B05', { hp: 4321, maxHp: 4321 })
    enemyBodies.set(1, boss)
    for (const ratio of [0.85, 0.7, 0.5, 0.3]) {
      expect(cutBossHpTo(ratio)).toBe(true)
      expect(Math.abs(boss._enemyHpRatio() - ratio)).toBeLessThan(0.01)
    }
    expect(cutBossHpTo(0.5)).toBe(false) // 이미 아래
    for (const hit of boss.hits) expect(hit.impact).toEqual({ ignoreSightBlock: true, canCrit: false })
    expect(cutBossHpTo(0)).toBe(false)
    expect(cutBossHpTo(1)).toBe(false)
  })

  it('enrage cut uses each boss table ratio (B11 30%, B01 50%)', () => {
    startSandbox()
    const b11 = fakeBody('B11')
    const b01 = fakeBody('B01')
    enemyBodies.set(1, b11)
    enemyBodies.set(2, b01)
    expect(cutBossHpToEnrage()).toBe(true)
    expect(b11._enemyHpRatio()).toBeCloseTo(0.295, 3)
    expect(b01._enemyHpRatio()).toBeCloseTo(0.495, 3)
  })

  it('forceBossPattern cuts to the pattern HP gate first, then asks the boss body', () => {
    startSandbox()
    const b02 = fakeBody('B02')
    const b01 = fakeBody('B01')
    enemyBodies.set(1, b02)
    enemyBodies.set(2, b01)
    expect(forceBossPattern('b02_blockade')).toBe(true)
    expect(b02._enemyHpRatio()).toBeLessThanOrEqual(0.7)
    expect(b02._qaForceBossPattern).toHaveBeenCalledWith('b02_blockade')
    expect(b01._qaForceBossPattern).not.toHaveBeenCalled()
    expect(b01.hp).toBe(1000)
    expect(forceBossPattern('no_such_pattern')).toBe(false)
    expect(forceBossSummon({ type: 'B01' })).toBe(true)
    expect(b01._qaForceSummon).toHaveBeenCalled()
  })

  it('teleport: requested point is clamped to the stage bounds and consumed once', () => {
    startSandbox('stage1')
    const bounds = getPlayerMovementBounds('stage1')
    expect(teleportPlayerTo(999, -999)).toBe(true)
    expect(takeClampedQaTeleport('stage1')).toEqual({ x: bounds.maxX, z: bounds.minZ })
    expect(takeClampedQaTeleport('stage1')).toBeNull()
    expect(teleportPlayerTo(1.5, 2.5)).toBe(true)
    expect(takeClampedQaTeleport('stage1')).toEqual({ x: 1.5, z: 2.5 })
    enemyBodies.set(1, fakeBody('B01', { x: 6, z: 8 }))
    expect(teleportNearBoss()).toBe(true)
    const near = takeClampedQaTeleport('stage1')
    expect(Math.hypot(near.x - 6, near.z - 8)).toBeCloseTo(3, 5)
  })

  it('quest step, shop item effect and pajama block', () => {
    startSandbox('stage1')
    expect(setQaQuestStatus('stage1-attendance', 'active')).toBe(true)
    expect(useGameStore.getState().questProgress['stage1-attendance']).toMatchObject({ status: 'active', itemHeld: false })
    expect(setQaQuestStatus('stage1-attendance', 'item-acquired')).toBe(true)
    expect(useGameStore.getState().questProgress['stage1-attendance']).toMatchObject({ status: 'item-acquired', itemHeld: true })
    expect(setQaQuestStatus('stage1-attendance', 'completed')).toBe(false)
    expect(setQaQuestStatus('nope', 'active')).toBe(false)

    useGameStore.setState((s) => ({ player: { ...s.player, hp: 10 } }))
    expect(applyShopItemEffect('redPotion')).toBe(true)
    expect(useGameStore.getState().player.hp).toBe(60)
    expect(applyShopItemEffect('orangePotion')).toBe(true)
    expect(useGameStore.getState().player.buffs.map((b) => b.itemId)).toContain('orangePotion')
    expect(applyShopItemEffect('nope')).toBe(false)

    vi.useFakeTimers()
    expect(matildaPajamaBlockNow()).toBe(true)
    const s = useGameStore.getState()
    expect(s.matildaDeathBlocksLeft).toBe(0)
    expect(s.phase).not.toBe('gameover')
    expect(s.qaSandboxRun).toBe(true)
  })

  it('stall helpers call the window hooks; runWhenReady fires once when ready', async () => {
    startSandbox('stage8')
    expect(smashStall('all')).toBe(false)
    const market = { smash: vi.fn(), smashAll: vi.fn(), shutter: vi.fn() }
    window.__marketStallQa = market
    expect(smashStall('exp_s8_stall_wa3')).toBe(true)
    expect(market.smash).toHaveBeenCalledWith('exp_s8_stall_wa3')
    expect(smashStall('all')).toBe(true)
    expect(market.smashAll).toHaveBeenCalledTimes(1)
    expect(shutterStallsNow()).toBe(true)
    expect(market.shutter).toHaveBeenCalledTimes(1)
    delete window.__marketStallQa
    const cart = { smash: vi.fn(), cover: vi.fn() }
    window.__classicCartQa = cart
    expect(smashStall()).toBe(true)
    expect(shutterStallsNow()).toBe(true)
    expect(cart.smash).toHaveBeenCalledTimes(1)
    expect(cart.cover).toHaveBeenCalledTimes(1)

    vi.useFakeTimers()
    let ready = false
    const fn = vi.fn()
    expect(runWhenReady(() => ready, fn, { intervalMs: 50 })).toBe(true)
    vi.advanceTimersByTime(200)
    expect(fn).not.toHaveBeenCalled()
    ready = true
    vi.advanceTimersByTime(200)
    expect(fn).toHaveBeenCalledTimes(1)
  })
})

describe('Enemy-side forcing (fake refs)', () => {
  const vec = () => new THREE.Vector3()
  function refs(type, stats, extra = {}) {
    return {
      type, stats, isMatilda: false,
      rb: { current: { translation: () => ({ x: 0, y: 0, z: 0 }) } },
      hpRef: { current: stats.hp }, chargeState: { current: 'chase' }, chargeStateElapsedRef: { current: 123 }, chargeDir: { current: vec() },
      chefPhaseRef: { current: CHEF_PHASE1 }, compassRef: { current: { lastStartAgeMs: 5000 } }, rollCallRef: { current: { lastStartAgeMs: 5000 } },
      b02BlockadeRef: { current: createB02CorridorBlockadeState({ triggeredSeventy: true }) }, b03ShuttleRef: { current: { phase: 'idle' } },
      soupChainRef: { current: { phase: 'idle', cooldownMs: 0 } }, expansionAttackRef: { current: null }, expansionSummonRef: { current: null },
      queueVisualState: vi.fn(),
      ...extra,
    }
  }

  it('table bosses: the next pick becomes the forced pattern with no cooldown wait', () => {
    const r = refs('B12', { hp: 1000 })
    expect(forceQaBossPattern(r, 'b12_shutter')).toBe(false) // 상태가 아직 없다
    const state = createExpansionAttackState('B12', 'k', 0)
    state.ageMs = 9000
    state.nextMs = 20000
    r.expansionAttackRef.current = state
    expect(forceQaBossPattern(r, 'b12_shutter')).toBe(true)
    expect(state.nextMs).toBe(9000)
    expect(state.patternIndex).toBe(2)
    expect(forceQaBossPattern(r, 'b01_compass')).toBe(false)
  })

  it('classic bosses: cooldowns and one-shot flags reset, charge aims at Rosari', () => {
    const b01 = refs('B01', { hp: 100, charger: true, compassCircle: true })
    expect(forceQaBossPattern(b01, 'b01_compass')).toBe(true)
    expect(b01.compassRef.current.lastStartAgeMs).toBe(-Infinity)
    playerPos.set(3, 0, 4)
    expect(forceQaBossPattern(b01, 'b01_charge')).toBe(true)
    expect(b01.chargeState.current).toBe('warn')
    expect(b01.chargeStateElapsedRef.current).toBe(0)
    expect([b01.chargeDir.current.x, b01.chargeDir.current.z]).toEqual([3, 4])
    expect(forceQaBossPattern(b01, 'b01_charge')).toBe(false) // 추격 중이 아님
    expect(forceQaBossPattern(b01, 'b02_rollCall')).toBe(false) // 다른 보스의 기술

    const b02 = refs('B02', { hp: 100, charger: true, rollCall: true })
    expect(forceQaBossPattern(b02, 'b02_blockade')).toBe(true)
    expect(b02.b02BlockadeRef.current.triggeredSeventy).toBe(false)
    expect(forceQaBossPattern(b02, 'b02_rollCall')).toBe(true)
    expect(b02.rollCallRef.current.lastStartAgeMs).toBe(-Infinity)

    const b04 = refs('B04', { hp: 100, chefBoss: true, soupChain: true })
    expect(forceQaBossPattern(b04, 'b04_soupChain')).toBe(false) // 1페이즈
    expect(forceQaBossPattern(b04, 'b04_charge')).toBe(false)
    b04.chefPhaseRef.current = CHEF_PHASE2
    expect(forceQaBossPattern(b04, 'b04_soupChain')).toBe(true)
    expect(b04.soupChainRef.current.cooldownMs).toBeGreaterThan(1e9)
    expect(forceQaBossPattern(b04, 'b04_charge')).toBe(true)
  })

  it('summons: timer bosses warn then fire, capped bosses stop, B10 pushes into the summon queue', () => {
    const b12 = refs('B12', { hp: 1000 })
    expect(forceQaBossSummon(b12)).toBe(true)
    const st = b12.expansionSummonRef.current
    expect(st.nextFireMs).toBe(st.ageMs + 1000)
    st.fired = 4
    expect(forceQaBossSummon(b12)).toBe(false)
    const b10 = refs('B10', { hp: 1000 })
    expect(forceQaBossSummon(b10)).toBe(true)
    expect(getBossSummonQueueCount()).toBe(1)
    expect(forceQaBossSummon(refs('B01', { hp: 100 }))).toBe(false)
  })

  it('catalog: classic patterns + every named table pattern, deduped; summons for B05/B11/B12/B10', () => {
    const ids = listBossPatterns().map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const p of CLASSIC_BOSS_PATTERNS) expect(ids).toContain(p.id)
    expect(ids).toContain('b12_p1')
    expect(ids).not.toContain('b12_p2') // 같은 이름(주판알 튕기기)
    expect(ids).toEqual(expect.arrayContaining(['b05_p1', 'b05_p2', 'b10_p1', 'b10_p2', 'b11_van', 'b12_shutter']))
    expect(listBossSummons().map((s) => s.bossType).sort()).toEqual(['B05', 'B10', 'B11', 'B12'])
  })
})
