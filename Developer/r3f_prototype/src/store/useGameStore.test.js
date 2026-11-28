import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

// 랭킹 제출만 가짜로 바꾼다. describeSubmission은 실제 구현을 그대로 써야 스토어가 결과를
// 올바르게 접는지 검증된다(둘 다 가짜면 매핑이 틀려도 테스트가 통과한다).
const ranking = vi.hoisted(() => ({ prepareRankingSubmission: run => run, retryPendingRankings: vi.fn(async () => ({written:[],skipped:[],failed:[]})), submitRun: vi.fn() }))
vi.mock('../lib/firebaseRanking.js', async (importOriginal) => ({
  ...(await importOriginal()),
  submitRun: ranking.submitRun,
  retryPendingRankings: ranking.retryPendingRankings,
}))

vi.mock('../lib/guestRankingIdentity.js', () => ({ getRankingUser: vi.fn(async (user) => user ?? { uid: 'guest', displayName: 'Guest' }) }))

import { useGameStore } from './useGameStore.js'
import { resolveInucon } from '../lib/inucon.js'
import { WEAPON_CATALOG } from '../lib/weaponCatalog.js'
import { useAuthStore } from './useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { playerPos, playerFacing, bagSwingState, enemyBodies, joystickDir } from '../lib/refs.js'
import { advanceRuntimeTime, getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { subscribeSfx } from '../lib/sfxEvents.js'
import { subscribeInuconGuard } from '../lib/inuconGuard.js'
import { getBossSpawnSec } from '../lib/burstEvents.js'
import { _resetForTests as resetWeaponUnlocksForTests, setUnlocked } from '../lib/weaponUnlocks.js'
import { applyChibikoAllWeaponBoost } from '../lib/upgrades.js'
import { resolveCriticalHit } from '../lib/criticalHits.js'
import { formatDamageAmount } from '../lib/damageNumbers.js'

describe('useGameStore XP and reset behavior', () => {
  beforeEach(() => {
    resetWeaponUnlocksForTests()
    useGameStore.getState().resetGame()
  })

  it('새 런 무기 상태는 카탈로그의 커터칼·바이키티 기본 피해를 그대로 사용한다', () => {
    const { weapons } = useGameStore.getState()

    expect(weapons.boxCutter.damage).toBe(WEAPON_CATALOG.boxCutter.base.damage)
    expect(weapons.boxCutter.damage).toBe(7.2)
    expect(weapons.bikittyCutter.damage).toBe(WEAPON_CATALOG.bikittyCutter.base.damage)
    expect(weapons.bikittyCutter.damage).toBe(5.4)
    expect(weapons.bikittyCutter.snapDamage).toBe(WEAPON_CATALOG.bikittyCutter.base.snapDamage)
    expect(weapons.bikittyCutter.snapDamage).toBe(9)
  })

  // 곡선 정본이 start 4 / growth 1.24에서 start 9 / growth 1.12로 바뀌었다(초반 XP 스노볼 제거).
  // 관문 9,13,17,22 → 40 XP면 9+13+17=39를 쓰고 xp 1이 남아 레벨4, 다음 관문은 22.
  it('큰 XP를 한 번에 얻어도 필요한 만큼 레벨업을 큐에 쌓는다', () => {
    useGameStore.getState().gainXp(40)
    const state = useGameStore.getState()

    expect(state.player.level).toBe(4)
    expect(state.player.xp).toBe(1)
    expect(state.player.xpToNext).toBe(22)
    expect(state.pendingLevelUps).toBe(3)
    expect(state.phase).toBe('levelup')
  })

  it('레벨업 선택을 할 때 pending 레벨업을 하나씩 소비한다', () => {
    useGameStore.getState().gainXp(40)
    useGameStore.getState().applyUpgrade('maxHealth')
    const state = useGameStore.getState()

    expect(state.player.maxHp).toBe(107)
    expect(state.pendingLevelUps).toBe(2)
    expect(state.phase).toBe('levelup')
  })

  it('B01과 치비코가 적용된 커터칼도 스토어에서 매 피해 카드마다 현재 피해의 40%를 올린다', () => {
    useGameStore.getState().recordBossKill('B01')
    useGameStore.setState((state) => ({
      phase: 'levelup',
      pendingLevelUps: 4,
      player: { ...state.player, level: 8 },
      weapons: {
        ...state.weapons,
        chibiko: { ...state.weapons.chibiko, active: true, permanentUpgradeLevel: 0 },
        boxCutter: applyChibikoAllWeaponBoost({ ...state.weapons.boxCutter, active: true, level: 1 }, 0.1),
      },
    }))

    for (const upgradeKey of ['boxCutterDamage', 'boxCutterPower', 'boxCutterDamage', 'boxCutterPower']) {
      const beforeDamage = useGameStore.getState().weapons.boxCutter.damage
      useGameStore.getState().applyUpgrade(upgradeKey)
      const after = useGameStore.getState().weapons.boxCutter
      expect(after.damage).toBeCloseTo(beforeDamage * 1.40, 10)
      expect(Number.isNaN(after.damage)).toBe(false)
    }

    const upgraded = useGameStore.getState().weapons.boxCutter
    const displayedCritical = resolveCriticalHit({
      baseDamage: upgraded.damage,
      critChance: 1,
      critMultiplier: upgraded.critMultiplier,
      rng: () => 0,
    }).damage
    expect(upgraded.damage).toBeCloseTo(7.2 * 1.05 * 1.1 * 1.40 ** 4, 10)
    expect(displayedCritical).toBeCloseTo(7.2 * 1.05 * 1.1 * 1.40 ** 4 * 1.5, 10)
    expect(formatDamageAmount(displayedCritical)).toBe('48')
  })

  it('resetGame은 store와 런타임 refs를 함께 초기화한다', () => {
    playerPos.set(9, 0, 9)
    playerFacing.set(1, 0, 0)
    bagSwingState.active = true
    bagSwingState.progress = 0.5
    bagSwingState.lastFired = 1234
    enemyBodies.set(1, { _enemyDead: false })
    joystickDir.x = 1
    joystickDir.z = -1
    joystickDir.active = true

    useGameStore.getState().resetGame()

    expect(playerPos.toArray()).toEqual([0, 0, 0])
    expect(playerFacing.toArray()).toEqual([0, 0, 1])
    expect(bagSwingState.active).toBe(false)
    expect(bagSwingState.progress).toBe(0)
    expect(bagSwingState.lastFired).toBe(-Infinity)
    expect(enemyBodies.size).toBe(0)
    expect(joystickDir).toEqual({ x: 0, z: 0, active: false })
    expect(getRuntimeElapsedMs()).toBe(0)
  })

  it('stores the deterministic boss spawn second from the explicit stage burst table', () => {
    expect(useGameStore.getState().bossSpawnSec).toBe(getBossSpawnSec('stage1'))

    useGameStore.getState().resetGame('stage2')
    expect(useGameStore.getState().bossSpawnSec).toBe(getBossSpawnSec('stage2'))
  })

  it('normalizes an invalid reset stage before selecting the runtime start position', () => {
    useGameStore.getState().resetGame('not-a-stage')

    expect(useGameStore.getState().currentStageId).toBe('stage1')
    expect(playerPos.toArray()).toEqual([0, 0, 0])
  })

  it('queues prerequisite follow-up cards for this run only and consumes only the displayed keys', () => {
    setUnlocked('chibiko')
    useGameStore.setState((state) => ({ player: { ...state.player, level: 8 } }))

    useGameStore.getState().applyUpgrade('acquireChibiko')
    useGameStore.getState().applyUpgrade('acquireBoxCutter')

    expect(useGameStore.getState().pendingGuaranteedUpgradeChoiceKeys)
      .toEqual(['acquireHanako', 'acquireBikittyCutter'])

    useGameStore.setState({ phase: 'levelup', levelUpChoiceSerial: 8 })
    useGameStore.getState().consumeGuaranteedUpgradeChoices(['acquireHanako'], 8)
    expect(useGameStore.getState().pendingGuaranteedUpgradeChoiceKeys)
      .toEqual(['acquireBikittyCutter'])

    useGameStore.getState().consumeGuaranteedUpgradeChoices(['acquireBikittyCutter'], 7)
    expect(useGameStore.getState().pendingGuaranteedUpgradeChoiceKeys)
      .toEqual(['acquireBikittyCutter'])

    useGameStore.getState().resetGame()
    expect(useGameStore.getState().pendingGuaranteedUpgradeChoiceKeys).toEqual([])
  })

  it('applyUpgrade는 10개 보유 상한에서 새 계정 해금 무기를 즉시 활성화하지 않고 교체 대기를 연다', () => {
    setUnlocked('starlink')
    const activeAtCap = ['pencilThrow', 'schoolBag', 'boxCutter', 'tumbler', 'scienceFlask', 'bell', 'stunGun', 'onigiri', 'guidedMissile', 'compassBlade']
    useGameStore.setState((state) => ({
      player: { ...state.player, level: 8 },
      phase: 'levelup',
      pendingLevelUps: 1,
      weapons: Object.fromEntries(Object.entries(state.weapons).map(([id, weapon]) => [
        id,
        {
          ...weapon,
          active: activeAtCap.includes(id),
          level: activeAtCap.includes(id) ? 1 : weapon.level,
        },
      ])),
    }))

    useGameStore.getState().applyUpgrade('acquireStarlink')
    expect(useGameStore.getState().weapons.starlink.active).toBe(false)
    expect(useGameStore.getState().pendingWeaponReplacement).toEqual({
      upgradeKey: 'acquireStarlink',
      weaponId: 'starlink',
    })
    expect(useGameStore.getState().phase).toBe('levelup')

    const beforeDamage = useGameStore.getState().weapons.pencilThrow.damage
    useGameStore.getState().cancelWeaponReplacement()
    useGameStore.getState().applyUpgrade('pencilDamage')
    expect(useGameStore.getState().weapons.pencilThrow.damage).toBeCloseTo(beforeDamage + 1.2, 10)
  })

  it('교체 대기 중 기존 보유 무기 업그레이드는 신규 획득 대기를 취소하고 기존 무기를 버리지 않는다', () => {
    setUnlocked('starlink')
    const activeAtCap = ['pencilThrow', 'schoolBag', 'boxCutter', 'tumbler', 'scienceFlask', 'bell', 'stunGun', 'onigiri', 'guidedMissile', 'compassBlade']
    useGameStore.setState((state) => ({
      player: { ...state.player, level: 8 },
      phase: 'levelup',
      pendingLevelUps: 1,
      weapons: Object.fromEntries(Object.entries(state.weapons).map(([id, weapon]) => [
        id,
        id === 'pencilThrow'
          ? { ...weapon, active: true, level: 1, damage: 5 }
          : { ...weapon, active: activeAtCap.includes(id), level: activeAtCap.includes(id) ? 1 : weapon.level },
      ])),
    }))
    const beforeWeaponIds = Object.entries(useGameStore.getState().weapons)
      .filter(([, weapon]) => weapon.active)
      .map(([id]) => id)

    useGameStore.getState().applyUpgrade('acquireStarlink')
    expect(useGameStore.getState().pendingWeaponReplacement).toEqual({
      upgradeKey: 'acquireStarlink',
      weaponId: 'starlink',
    })

    useGameStore.getState().applyUpgrade('pencilDamage')

    const state = useGameStore.getState()
    expect(state.pendingWeaponReplacement).toBeNull()
    expect(state.weapons.pencilThrow).toMatchObject({ active: true, level: 2, damage: 6.2 })
    expect(state.weapons.starlink.active).toBe(false)
    expect(Object.entries(state.weapons).filter(([, weapon]) => weapon.active).map(([id]) => id)).toEqual(beforeWeaponIds)
    expect(state.pendingLevelUps).toBe(0)
    expect(state.phase).toBe('playing')
  })

  it('무기 교체 확정은 선택한 기존 무기를 초기화하고 신규 무기를 Lv.1로 넣은 뒤 레벨업을 소비한다', () => {
    setUnlocked('starlink')
    const activeAtCap = ['pencilThrow', 'schoolBag', 'boxCutter', 'tumbler', 'scienceFlask', 'bell', 'stunGun', 'onigiri', 'guidedMissile', 'compassBlade']
    useGameStore.setState((state) => ({
      player: { ...state.player, level: 8 },
      phase: 'levelup',
      pendingLevelUps: 1,
      weapons: Object.fromEntries(Object.entries(state.weapons).map(([id, weapon]) => [
        id,
        id === 'schoolBag'
          ? { ...weapon, active: true, level: 4, damage: 99, range: 2 }
          : { ...weapon, active: activeAtCap.includes(id), level: activeAtCap.includes(id) ? 1 : weapon.level },
      ])),
    }))

    useGameStore.getState().applyUpgrade('acquireStarlink')
    expect(useGameStore.getState().confirmWeaponReplacement('schoolBag')).toBe(true)

    const state = useGameStore.getState()
    expect(state.weapons.schoolBag).toMatchObject({ active: false, level: 0 })
    expect(state.weapons.schoolBag.damage).not.toBe(99)
    expect(state.weapons.schoolBag.range).not.toBe(2)
    expect(state.weapons.starlink).toMatchObject({ active: true, level: 1 })
    expect(Object.values(state.weapons).filter((weapon) => weapon.active)).toHaveLength(10)
    expect(state.pendingWeaponReplacement).toBeNull()
    expect(state.pendingLevelUps).toBe(0)
    expect(state.phase).toBe('playing')
  })

  it('무기 교체 취소는 기존 10개를 유지하고 레벨업 선택 상태로 돌아간다', () => {
    setUnlocked('starlink')
    const activeAtCap = ['pencilThrow', 'schoolBag', 'boxCutter', 'tumbler', 'scienceFlask', 'bell', 'stunGun', 'onigiri', 'guidedMissile', 'compassBlade']
    useGameStore.setState((state) => ({
      player: { ...state.player, level: 8 },
      phase: 'levelup',
      pendingLevelUps: 1,
      weapons: Object.fromEntries(Object.entries(state.weapons).map(([id, weapon]) => [
        id,
        { ...weapon, active: activeAtCap.includes(id), level: activeAtCap.includes(id) ? 1 : weapon.level },
      ])),
    }))
    const beforeWeapons = useGameStore.getState().weapons

    useGameStore.getState().applyUpgrade('acquireStarlink')
    expect(useGameStore.getState().cancelWeaponReplacement()).toBe(true)

    expect(useGameStore.getState().weapons).toEqual(beforeWeapons)
    expect(useGameStore.getState().pendingWeaponReplacement).toBeNull()
    expect(useGameStore.getState().pendingLevelUps).toBe(1)
    expect(useGameStore.getState().phase).toBe('levelup')
  })

  it('신규 무기 폐기는 기존 10개를 유지하고 레벨업을 소비한다', () => {
    setUnlocked('starlink')
    const activeAtCap = ['pencilThrow', 'schoolBag', 'boxCutter', 'tumbler', 'scienceFlask', 'bell', 'stunGun', 'onigiri', 'guidedMissile', 'compassBlade']
    useGameStore.setState((state) => ({
      player: { ...state.player, level: 8 },
      phase: 'levelup',
      pendingLevelUps: 1,
      weapons: Object.fromEntries(Object.entries(state.weapons).map(([id, weapon]) => [
        id,
        { ...weapon, active: activeAtCap.includes(id), level: activeAtCap.includes(id) ? 1 : weapon.level },
      ])),
    }))
    const beforeWeapons = useGameStore.getState().weapons

    useGameStore.getState().applyUpgrade('acquireStarlink')
    expect(useGameStore.getState().discardPendingWeapon()).toBe(true)

    expect(useGameStore.getState().weapons).toEqual(beforeWeapons)
    expect(useGameStore.getState().pendingWeaponReplacement).toBeNull()
    expect(useGameStore.getState().pendingLevelUps).toBe(0)
    expect(useGameStore.getState().phase).toBe('playing')
  })

  it('applyUpgrade는 최소 레벨과 계정 해금을 재확인해 새 무기 획득 우회를 막는다', () => {
    setUnlocked('starlink')
    useGameStore.setState((state) => ({ player: { ...state.player, level: 2 } }))
    useGameStore.getState().applyUpgrade('acquireStarlink')
    expect(useGameStore.getState().weapons.starlink.active).toBe(false)

    useGameStore.setState((state) => ({ player: { ...state.player, level: 8 } }))
    useGameStore.getState().applyUpgrade('acquireCompassBlade')
    expect(useGameStore.getState().weapons.compassBlade.active).toBe(false)
  })

  it('생존 마일스톤은 한 번만 골드를 지급한다', () => {
    useGameStore.getState().tickTime(60_000)
    useGameStore.getState().checkSurvivalMilestone()
    useGameStore.getState().checkSurvivalMilestone()

    const state = useGameStore.getState()
    expect(state.goldSession).toBe(1)
    expect(state.survivalMilestonesHit).toEqual([48_000])
    expect(state.recentMilestone.label).toBe('초반 생존 보너스')
  })

  it('healPlayer는 실제 HP가 회복될 때만 힐 이펙트 토큰을 올린다', () => {
    const player = useGameStore.getState().player
    useGameStore.setState({ player: { ...player, hp: 60, maxHp: 100, healFlashToken: 0 } })

    useGameStore.getState().healPlayer(15)
    expect(useGameStore.getState().player).toMatchObject({ hp: 75, healFlashToken: 1 })

    useGameStore.getState().healPlayer(99)
    expect(useGameStore.getState().player).toMatchObject({ hp: 100, healFlashToken: 2 })

    useGameStore.getState().healPlayer(5)
    expect(useGameStore.getState().player).toMatchObject({ hp: 100, healFlashToken: 2 })
  })

  it('자동 일시정지는 출처를 기록하고 이어하기에서 해제한다', () => {
    useGameStore.getState().pauseGame('auto')

    expect(useGameStore.getState().phase).toBe('paused')
    expect(useGameStore.getState().pauseSource).toBe('auto')

    useGameStore.getState().resumeGame()

    expect(useGameStore.getState().phase).toBe('playing')
    expect(useGameStore.getState().pauseSource).toBeNull()
  })
})

describe('runtime elapsed time publication', () => {
  beforeEach(() => {
    useGameStore.getState().resetGame()
  })

  it('publishes runtime time for the HUD at most once per 100ms', () => {
    advanceRuntimeTime(99)
    expect(useGameStore.getState().publishRuntimeElapsedMs()).toBe(false)
    expect(useGameStore.getState().elapsedMs).toBe(0)

    advanceRuntimeTime(1)
    expect(useGameStore.getState().publishRuntimeElapsedMs()).toBe(true)
    expect(useGameStore.getState().elapsedMs).toBe(100)
    expect(useGameStore.getState().publishRuntimeElapsedMs()).toBe(false)
  })

  it('keeps legacy tickTime callers synchronized with runtime time', () => {
    useGameStore.getState().tickTime(60_000)

    expect(useGameStore.getState().elapsedMs).toBe(60_000)
    expect(getRuntimeElapsedMs()).toBe(60_000)
  })

  // Terry 2026-11-21: 보스 보너스는 처치 순간 누적 점수의 20%로 고정되고, 사망·이탈·pagehide에도 유지된다.
  it('captures the boss bonus at the kill from the runtime clock even when the HUD snapshot lags', () => {
    useGameStore.setState({ elapsedMs: 59_999, bossAliveCount: 1, phase: 'playing' })
    advanceRuntimeTime(60_050)
    useGameStore.getState().recordBossDefeat()

    expect(useGameStore.getState().bossDefeated).toBe(true)
    // 런타임 시계 60초 -> 누적 60, 그 20% = 12.
    expect(useGameStore.getState().bossBonus).toBe(12)
    expect(useGameStore.getState().phase).toBe('playing')
  })

  it('records final-boss defeat and plays its jingle once while duplicate reports are harmless', () => {
    const sfx = []
    const unsubscribe = subscribeSfx((event) => sfx.push(event.id))
    try {
      useGameStore.setState({ elapsedMs: 192_000, bossAliveCount: 1, phase: 'playing' })

      expect(useGameStore.getState().recordBossDefeat()).toBe(true)
      expect(useGameStore.getState()).toMatchObject({ phase: 'playing', bossAliveCount: 0, bossDefeated: true, bossBonus: 38 })

      // 중복 보고는 보너스를 다시 계산하지도 더하지도 않는다.
      useGameStore.setState({ elapsedMs: 300_000 })
      expect(useGameStore.getState().recordBossDefeat()).toBe(false)
      expect(useGameStore.getState().bossBonus).toBe(38)
      expect(sfx.filter((id) => id === 'bossClearJingle')).toHaveLength(1)
    } finally {
      unsubscribe()
    }
  })

  it('keeps the boss bonus on a boss-kill gameover', () => {
    useGameStore.setState({ elapsedMs: 192_000, bossAliveCount: 1, phase: 'playing' })
    advanceRuntimeTime(192_000)
    useGameStore.getState().recordBossDefeat()
    expect(useGameStore.getState().bossBonus).toBe(38)
    const player = useGameStore.getState().player
    useGameStore.setState({ player: { ...player, hp: 1 } })
    useGameStore.getState().damagePlayer(1, { ignoreInvulnerability: true })

    expect(useGameStore.getState()).toMatchObject({ phase: 'gameover', bossBonus: 38 })
    // 192 + 38 = 230, 탈출 보너스 없음.
    expect(useGameStore.getState().rankingSubmission).toMatchObject({ score: 230, cleared: false })
  })

  it('boss kill then escape: escape 15% applies to the running total including the boss bonus', () => {
    useGameStore.setState({ elapsedMs: 192_000, bossAliveCount: 1, phase: 'playing' })
    advanceRuntimeTime(192_000)
    useGameStore.getState().recordBossDefeat()
    advanceRuntimeTime(48_000)
    useGameStore.getState().clearStage()

    // 처치 시 192 -> 보너스 38(고정). 240초 탈출: 240 + 38 = 278 (처치 뒤 48초엔 20%가 곱해지지 않는다),
    // 탈출 15% = floor(278 * 0.15) = 41 -> 319.
    expect(useGameStore.getState()).toMatchObject({ phase: 'cleared', bossDefeated: true, bossBonus: 38 })
    expect(useGameStore.getState().escapeResult).toMatchObject({ stageScore: 319, totalScore: 319 })
  })

  it('matches Terry examples in the store: 1000 at the kill -> 1200 -> escape 1380; no boss -> 1150', () => {
    useGameStore.setState({ elapsedMs: 1_000_000, bossAliveCount: 1, phase: 'playing' })
    useGameStore.getState().recordBossDefeat()
    expect(useGameStore.getState().bossBonus).toBe(200)
    useGameStore.getState().clearStage()
    expect(useGameStore.getState().escapeResult.totalScore).toBe(1380)

    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ elapsedMs: 1_000_000, phase: 'playing' })
    useGameStore.getState().clearStage()
    expect(useGameStore.getState().escapeResult.totalScore).toBe(1150)
  })

  it('freezes score carried from earlier stages: boss 20% and escape 15% apply to this stage only', () => {
    // Terry 2026-11-21: 이월 600(고정) + 이번 스테이지(340초 + 60) = 400 -> 보스 480 -> 탈출 552 -> 총점 1152.
    useGameStore.setState({ currentStageId: 'stage2', continuousScoreBase: 600, elapsedMs: 340_000, bossAliveCount: 1, phase: 'playing' })
    useGameStore.getState().recordBossDefeat()
    expect(useGameStore.getState().bossBonus).toBe(80)
    useGameStore.getState().clearStage()
    expect(useGameStore.getState().escapeResult).toMatchObject({ totalScore: 1152, stageScore: 552 })
  })

  it('keeps the boss bonus when the page hides or the player quits to the lobby after the kill', () => {
    useGameStore.setState({ elapsedMs: 192_000, bossAliveCount: 1, phase: 'playing' })
    useGameStore.getState().recordBossDefeat()
    expect(useGameStore.getState().finishRankingRun('pagehide')).toBe(true)
    expect(useGameStore.getState().rankingSubmission).toMatchObject({ score: 230, cleared: false })

    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ elapsedMs: 192_000, bossAliveCount: 1, phase: 'playing' })
    useGameStore.getState().recordBossDefeat()
    useGameStore.getState().pauseGame()
    // 로비 이탈 = 진행 중 런을 끝내고 새로 리셋한다(finishRankingRun('end')). 리셋 직후 새 런의
    // 0점 진입 기록이 rankingSubmission을 덮으므로, 그 사이에 나간 제출을 모두 모아 본다.
    const submitted = []
    const unsubscribe = useGameStore.subscribe((state, prev) => {
      if (state.rankingSubmission && state.rankingSubmission !== prev.rankingSubmission) submitted.push(state.rankingSubmission)
    })
    try {
      useGameStore.getState().resetGame('stage1')
    } finally {
      unsubscribe()
    }
    expect(submitted[0]).toMatchObject({ score: 230, cleared: false })
    expect(useGameStore.getState().bossBonus).toBe(0)
  })
})

// 2026-08-29: "최고기록을 갱신했는데 랭킹 보드가 비어 있다"의 절반은 스토어가 제출 결과를
// 통째로 버리고 있었기 때문이다(submitRun(...).catch(() => {})). 결과를 상태로 남기지 않으면
// 실패는 console.warn에서 끝나고 플레이어는 원인을 알 방법이 없다.
describe('랭킹 제출 결과가 스토어 상태로 남는다', () => {
  // submitRunToRanking은 제출 계정이 지금 로그인한 계정일 때만 결과를 화면 상태에 반영한다
  // (4ac100ee isCurrent). 제출자 'me'가 auth store에도 있어야 실제 앱과 같은 전제가 된다.
  beforeEach(() => {
    ranking.submitRun.mockReset()
    ranking.retryPendingRankings.mockReset()
    ranking.retryPendingRankings.mockResolvedValue({ written: [], skipped: [], failed: [] })
    useAuthStore.setState({ user: { uid: 'me' } })
    useGameStore.setState({ rankingSubmission: null })
  })
  afterEach(() => {
    useAuthStore.setState({ user: null })
  })

  const run = { stageId: 'stage2', score: 415, timeMs: 295_499, cleared: false }

  it.each(['resolve', 'reject'])('늦게 끝난 이전 제출(%s)은 다음 스테이지의 누적 제출 상태를 덮어쓰지 않는다', async (oldOutcome) => {
    let resolveOld
    let rejectOld
    ranking.submitRun.mockReturnValueOnce(new Promise((resolve, reject) => { resolveOld = resolve; rejectOld = reject }))
    ranking.submitRun.mockResolvedValueOnce({ written: ['global'], skipped: [], failed: [] })
    const oldPromise = useGameStore.getState().submitRunToRanking({ uid: 'me' }, run)
    const nextRun = { stageId: 'stage3', score: 900, stageScore: 485, timeMs: 300000, globalTimeMs: 595499, cleared: false }
    await useGameStore.getState().submitRunToRanking({ uid: 'me' }, nextRun)
    if (oldOutcome === 'resolve') resolveOld({ written: ['old'], skipped: [], failed: [] })
    else rejectOld(new Error('offline'))
    await oldPromise
    expect(useGameStore.getState().rankingSubmission).toMatchObject({ ...nextRun, status: 'recorded' })
  })

  it('제출 중에는 pending, 새 최고점이 기록되면 recorded로 바뀐다', async () => {
    let resolveSubmit
    ranking.submitRun.mockReturnValue(new Promise((resolve) => { resolveSubmit = resolve }))

    const done = useGameStore.getState().submitRunToRanking({ uid: 'me' }, run)
    // 보드가 열려 있는 동안 제출이 아직 왕복 중일 수 있다. 이때 "기록 없음"만 보이면
    // 플레이어는 기록이 유실된 줄 안다 — pending이 그 구간을 메운다.
    expect(useGameStore.getState().rankingSubmission).toMatchObject({ status: 'pending', ...run })

    resolveSubmit({ written: ['stage/stage2/daily'], skipped: [], failed: [] })
    await done

    expect(useGameStore.getState().rankingSubmission).toMatchObject({ status: 'recorded', score: 415 })
  })

  it('전부 스킵(기존 최고점이 더 높음)은 실패가 아니라 notBest로 남는다', async () => {
    ranking.submitRun.mockResolvedValue({ written: [], skipped: ['a', 'b'], failed: [] })

    await useGameStore.getState().submitRunToRanking({ uid: 'me' }, run)

    expect(useGameStore.getState().rankingSubmission.status).toBe('notBest')
  })

  it('규칙 거부는 failed/rejected로 남아 화면이 읽을 수 있다', async () => {
    ranking.submitRun.mockResolvedValue({ written: [], skipped: [], failed: ['a'], failureKind: 'rejected' })

    await useGameStore.getState().submitRunToRanking({ uid: 'me' }, run)

    expect(useGameStore.getState().rankingSubmission).toMatchObject({ status: 'failed', reason: 'rejected' })
  })

  it('시즌 밖 제출은 failed가 아니라 notSubmitted/seasonOff로 구분된다', async () => {
    ranking.submitRun.mockResolvedValue({ written: [], skipped: [], failed: [], reason: 'seasonOff' })

    await useGameStore.getState().submitRunToRanking({ uid: 'me' }, run)

    expect(useGameStore.getState().rankingSubmission).toMatchObject({ status: 'notSubmitted', reason: 'seasonOff' })
  })

  it('submitRun이 통째로 throw해도 게임은 멈추지 않고 network 실패로만 남는다', async () => {
    ranking.submitRun.mockRejectedValue(new Error('boom'))

    await expect(useGameStore.getState().submitRunToRanking({ uid: 'me' }, run)).resolves.toBeUndefined()

    expect(useGameStore.getState().rankingSubmission).toMatchObject({ status: 'failed', reason: 'network' })
  })

  // 13399c91(2026-10-18)부터 재시도는 submitRun을 다시 부르지 않고, firebaseRanking의 대기 버킷을
  // retryPendingRankings(현재 계정)로 다시 flush한다. 실패한 버킷만 남아 있으므로 성공/스킵은 다시 쏘지 않는다.
  it('재시도는 실패한 제출에만 동작하고, 성공/스킵은 다시 쏘지 않는다', async () => {
    ranking.submitRun.mockResolvedValue({ written: [], skipped: [], failed: ['a'], failureKind: 'network' })
    await useGameStore.getState().submitRunToRanking({ uid: 'me' }, run)
    expect(useGameStore.getState().rankingSubmission).toMatchObject({ status: 'failed', reason: 'network' })

    ranking.retryPendingRankings.mockResolvedValueOnce({ written: [], skipped: [], failed: ['a'], failureKind: 'network', uid: 'me' })
    expect(await useGameStore.getState().retryRankingSubmission()).toBe(false)
    expect(ranking.retryPendingRankings).toHaveBeenLastCalledWith({ uid: 'me' })
    expect(useGameStore.getState().rankingSubmission).toMatchObject({ status: 'failed', reason: 'network' })
    expect(ranking.submitRun).toHaveBeenCalledTimes(1)

    // 성공 상태에서는 화면 상태를 건드리지 않는다(대기 버킷이 없으면 아무것도 쓰지 않는다).
    useGameStore.setState({ rankingSubmission: { ...run, uid: 'me', status: 'recorded' } })
    expect(await useGameStore.getState().retryRankingSubmission()).toBe(false)
    expect(useGameStore.getState().rankingSubmission).toMatchObject({ status: 'recorded' })
    expect(ranking.submitRun).toHaveBeenCalledTimes(1)
  })

  it('재시도는 원래 런의 점수와 스테이지를 그대로 다시 보낸다', async () => {
    ranking.submitRun.mockResolvedValue({ written: [], skipped: [], failed: ['a'], failureKind: 'network' })
    await useGameStore.getState().submitRunToRanking({ uid: 'me' }, run)

    ranking.retryPendingRankings.mockResolvedValueOnce({ written: ['a'], skipped: [], failed: [], uid: 'me' })
    expect(await useGameStore.getState().retryRankingSubmission()).toBe(true)

    // 원래 런(firebaseRanking 대기 버킷이 들고 있다)을 그대로 다시 쓰고, 화면도 그 런의 점수·스테이지를 유지한다.
    expect(ranking.retryPendingRankings).toHaveBeenLastCalledWith({ uid: 'me' })
    expect(ranking.submitRun).toHaveBeenCalledTimes(1)
    expect(useGameStore.getState().rankingSubmission).toMatchObject({ ...run, status: 'recorded' })
  })

  it('플레이 중 처치·생존 점수로는 랭킹을 쓰지 않고, 런이 끝날 때 한 번만 쓴다', () => {
    ranking.submitRun.mockResolvedValue({ written: ['daily'], skipped: [], failed: [] })
    _seedHydratedFirebaseProgressForTests()
    useAuthStore.setState({ user: { uid: 'me' } })
    useGameStore.getState().resetGame('stage1')
    // resetGame may close a run an earlier test left open; only this run is counted.
    ranking.submitRun.mockClear()

    useGameStore.getState().recordKill()
    advanceRuntimeTime(1_000)
    expect(useGameStore.getState().publishRuntimeElapsedMs()).toBe(true)
    expect(ranking.submitRun).not.toHaveBeenCalled()

    useGameStore.getState().pauseGame('manual')
    expect(useGameStore.getState().quitPausedRun()).toBe(true)
    expect(ranking.submitRun).toHaveBeenCalledTimes(1)
    expect(ranking.submitRun).toHaveBeenLastCalledWith({ uid: 'me' }, expect.objectContaining({
      stageId: 'stage1',
      score: 1,
      timeMs: 1_000,
      stageScore: 1,
      globalTimeMs: 1_000,
      cleared: false,
    }))
    useAuthStore.setState({ user: null })
  })

  it('pagehide 쓰기 뒤 이어진 런은 점수가 오른 경우에만 런 끝에 다시 쓴다', () => {
    ranking.submitRun.mockResolvedValue({ written: ['daily'], skipped: [], failed: [] })
    _seedHydratedFirebaseProgressForTests()
    useAuthStore.setState({ user: { uid: 'me' } })
    useGameStore.getState().resetGame('stage1')
    ranking.submitRun.mockClear()
    advanceRuntimeTime(1_000)
    useGameStore.getState().publishRuntimeElapsedMs()
    expect(useGameStore.getState().finishRankingRun('pagehide')).toBe(true)
    expect(ranking.submitRun).toHaveBeenCalledTimes(1)
    // 같은 점수면 다시 쓸 게 없다.
    expect(useGameStore.getState().finishRankingRun('pagehide')).toBe(false)
    expect(ranking.submitRun).toHaveBeenCalledTimes(1)

    advanceRuntimeTime(5_000)
    useGameStore.getState().publishRuntimeElapsedMs()
    useGameStore.getState()._onRunEnd('gameover')
    expect(ranking.submitRun).toHaveBeenCalledTimes(2)
    expect(ranking.submitRun.mock.calls[1][1].score).toBeGreaterThan(ranking.submitRun.mock.calls[0][1].score)
    useAuthStore.setState({ user: null })
  })

  it('진행도 미하이드레이트 런도 랭킹을 제출한다', () => {
    useAuthStore.setState({ user: { uid: 'me' } })
    _resetFirebaseProgressForTests()
    useGameStore.getState().resetGame('stage1')
    ranking.submitRun.mockClear()
    useGameStore.setState({ elapsedMs: 60_000, phase: 'playing' })
    advanceRuntimeTime(60_000)

    useGameStore.getState()._onRunEnd('gameover')

    expect(ranking.submitRun).toHaveBeenCalledWith({ uid: 'me' }, expect.objectContaining({ score: 60 }))
    expect(useGameStore.getState().rankingSubmission.status).toBe('pending')
    useAuthStore.setState({ user: null })
    _seedHydratedFirebaseProgressForTests()
  })
})

// Terry 2026-10-31: 이누콘 경호견 — 주인공 maxHp 20% 체력으로 대신 맞고, 0이면 35초 기절.
describe('이누콘 대신 맞기', () => {
  const inuconOf = (s) => resolveInucon(s, getRuntimeElapsedMs(s.elapsedMs))
  let sfx
  let unsubscribe
  beforeEach(() => {
    resetWeaponUnlocksForTests()
    useGameStore.getState().resetGame()
    useGameStore.setState({ phase: 'playing' })
    useGameStore.getState().cheatAcquireWeapon('inucon')
    sfx = []
    unsubscribe = subscribeSfx((event) => sfx.push(event.id))
  })
  afterEach(() => unsubscribe())

  it('활성 시 hp = maxHp = 주인공 maxHp × 0.2', () => {
    const s = useGameStore.getState()
    expect(inuconOf(s)).toMatchObject({ hp: s.player.maxHp * 0.2, maxHp: s.player.maxHp * 0.2, fainted: false })
  })

  it('maxHealth 카드로 주인공 maxHp가 오르면 현재 체력 비율을 유지한 채 재계산한다', () => {
    const before = useGameStore.getState().player.maxHp
    useGameStore.setState({ inucon: { hp: before * 0.1, maxHp: before * 0.2, fainted: false, respawnAtMs: null } })
    useGameStore.setState((s) => ({ player: { ...s.player, maxHp: before + 7 } }))
    expect(inuconOf(useGameStore.getState())).toMatchObject({ maxHp: (before + 7) * 0.2, hp: (before + 7) * 0.1 })
  })

  it('피해를 대신 받고 짖으며, 주인공 hp는 그대로지만 무적은 켜진다', () => {
    const playerHp = useGameStore.getState().player.hp
    const max = inuconOf(useGameStore.getState()).maxHp
    useGameStore.getState().damagePlayer(8)
    const s = useGameStore.getState()
    expect(s.inucon.hp).toBeCloseTo(max - 8)
    expect(s.player.hp).toBe(playerHp)
    expect(s.player.invulnerable).toBe(true)
    expect(sfx.filter((id) => id === 'inuconBark')).toHaveLength(1)
    expect(sfx).not.toContain('playerHit')
  })

  it('가드 이펙트는 짖음(inuconBark)과 같은 가드마다 정확히 한 번 뜬다', () => {
    const order = []
    const offSfx = subscribeSfx((event) => { if (event.id === 'inuconBark') order.push('bark') })
    const offGuard = subscribeInuconGuard(() => order.push('vfx'))
    useGameStore.getState().damagePlayer(1)
    useGameStore.getState().endInvulnerable()
    useGameStore.getState().damagePlayer(1)
    offSfx()
    offGuard()
    expect(order).toEqual(['bark', 'vfx', 'bark', 'vfx'])
  })

  it('남은 체력보다 큰 피해는 이누콘을 기절시키고 초과분만 주인공에게 간다', () => {
    useGameStore.setState((s) => ({ inucon: { ...inuconOf(s), hp: 5 } }))
    const playerHp = useGameStore.getState().player.hp
    useGameStore.getState().damagePlayer(8)
    const s = useGameStore.getState()
    expect(s.inucon).toMatchObject({ hp: 0, fainted: true })
    expect(s.inucon.respawnAtMs).toBe(getRuntimeElapsedMs(s.elapsedMs) + 35000)
    expect(s.player.hp).toBe(playerHp - 3)
  })

  it('기절 중 피해는 전부 주인공에게, 35초(게임 시간) 뒤 만피로 리스폰', () => {
    useGameStore.setState((s) => ({ inucon: { ...inuconOf(s), hp: 1 } }))
    useGameStore.getState().damagePlayer(1)
    useGameStore.getState().endInvulnerable()
    const playerHp = useGameStore.getState().player.hp
    useGameStore.getState().damagePlayer(4)
    expect(useGameStore.getState().player.hp).toBe(playerHp - 4)
    expect(useGameStore.getState().inucon.fainted).toBe(true)

    useGameStore.getState().tickTime(34_999)
    useGameStore.getState().updateInucon()
    expect(useGameStore.getState().inucon.fainted).toBe(true)
    useGameStore.getState().tickTime(1)
    useGameStore.getState().updateInucon()
    const s = useGameStore.getState()
    expect(s.inucon).toMatchObject({ fainted: false, hp: s.player.maxHp * 0.2 })
  })

  it('이누콘이 없으면 기존 피해 동작 그대로', () => {
    useGameStore.getState().resetGame()
    useGameStore.setState({ phase: 'playing' })
    const playerHp = useGameStore.getState().player.hp
    useGameStore.getState().damagePlayer(8)
    expect(useGameStore.getState().player.hp).toBe(playerHp - 8)
    expect(useGameStore.getState().inucon).toBeNull()
    expect(sfx).not.toContain('inuconBark')
  })

  it('마틸다 즉사(killPlayer)는 이누콘과 무관하게 주인공을 죽인다', () => {
    useGameStore.getState().killPlayer('matilda')
    const s = useGameStore.getState()
    expect(s.player.hp).toBe(0)
    expect(s.phase).toBe('gameover')
    expect(s.inucon).toBeNull()
  })

  it('마틸다 즉사 판정은 접촉 즉시 확정되고, 손키스 연출 동안 들어오는 피해·재판정은 아무것도 바꾸지 않는다', () => {
    const originalOnRunEnd = useGameStore.getState()._onRunEnd
    const onRunEnd = vi.fn((...args) => originalOnRunEnd(...args))
    useGameStore.setState({ _onRunEnd: onRunEnd })
    useGameStore.getState().killPlayer('matilda')
    // 판정 프레임에 결과 처리(점수·기록·저장)가 한 번 끝난다 — 연출을 기다리지 않는다.
    expect(onRunEnd).toHaveBeenCalledTimes(1)
    expect(onRunEnd).toHaveBeenCalledWith('gameover')
    const before = useGameStore.getState()
    const snapshot = { runKills: before.runKills, goldSession: before.goldSession, deathCause: before.deathCause, hp: before.player.hp }
    expect(snapshot.deathCause).toBe('matilda')

    // 연출 중(phase 'gameover')에 다른 사망 경로가 와도 결과가 두 번 처리되거나 사인이 바뀌지 않는다.
    expect(useGameStore.getState().damagePlayer(999, { source: 'zombie' })).toBe(false)
    useGameStore.getState().killPlayer('matilda')
    const after = useGameStore.getState()
    expect(onRunEnd).toHaveBeenCalledTimes(1)
    expect({ runKills: after.runKills, goldSession: after.goldSession, deathCause: after.deathCause, hp: after.player.hp }).toEqual(snapshot)
    useGameStore.setState({ _onRunEnd: originalOnRunEnd })
  })

  it('일반 사망은 마틸다 사인을 쓰지 않는다(손키스 연출은 마틸다 접촉에만)', () => {
    useGameStore.getState().damagePlayer(useGameStore.getState().player.hp + 50, { source: 'zombie' })
    const s = useGameStore.getState()
    expect(s.phase).toBe('gameover')
    expect(s.deathCause).not.toBe('matilda')
  })
})
