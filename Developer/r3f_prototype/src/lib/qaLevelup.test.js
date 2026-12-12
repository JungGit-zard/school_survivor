// @vitest-environment jsdom
// P3: 레벨업 도구. 보장 카드 칸으로 원하는 카드가 레벨업 화면(HUD pickFour)에 나오고, levelUpTimes(n)은 정확히 n레벨,
// 무기 받기·만렙·카드 바로 적용은 레벨업 화면 상태를 건드리지 않는다. 샌드박스가 아니면 전부 false + 상태 그대로.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./testSession.js', () => ({
  isTestSession: () => true,
  isTestSessionPathname: (p) => p === '/test' || p === '/test/',
  isQaAppBuild: () => false,
  _setTestSessionForTests: () => {},
}))
vi.mock('./analytics.js', () => ({ trackEvent: vi.fn() }))

import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests, _setFirebaseProgressClientForTests } from './firebaseProgress.js'
import { useGameStore } from '../store/useGameStore.js'
import { pickFour } from '../components/HUD.jsx'
import { qaTestActions as a } from './qaTestActions.js'
import { MAX_OWNED_WEAPONS } from './upgrades.js'
import { getAllWeaponIds } from './weaponCatalog.js'
import {
  applyCardNow, canShowInLevelupScreen, dropButton, dropLunch, dropTextbooks, faintInucon, grantAllWeapons, grantWeapon, levelUpTimes,
  maxWeapon, openLevelupWith, openWeaponReplacement, setPlayerLevel,
} from './qaLevelup.js'

function recordingClient(calls) {
  return new Proxy({}, { get: (_t, name) => (name === 'then' ? undefined : (...args) => { calls.push(String(name)); void args; return Promise.resolve(null) }) })
}

let originalState
let progressCalls
beforeEach(() => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('PROD', true)
  originalState = useGameStore.getState()
  _resetFirebaseProgressForTests()
  progressCalls = []
  _setFirebaseProgressClientForTests(recordingClient(progressCalls))
  expect(a.startTestRun('stage1')).toBe(true)
})
afterEach(() => {
  expect(progressCalls).toEqual([])
  useGameStore.setState(originalState, true)
  vi.unstubAllEnvs()
  _seedHydratedFirebaseProgressForTests()
})

const S = () => useGameStore.getState()
const choiceKeys = () => {
  const s = S()
  return pickFour(s.player.level, s.weapons, s.player, s.pendingGuaranteedUpgradeChoiceKeys, s.levelUpAcquireExposureKeys,
    s.levelUpWeaponCycleIds, s.levelUpOwnedWeaponCycleIds, []).choiceKeys
}
const activeCount = () => Object.values(S().weapons).filter((w) => w.active).length

describe('qaLevelup', () => {
  it('levelUpTimes(10) reaches level + 10 with ten level-ups waiting', () => {
    const level = S().player.level
    expect(levelUpTimes(10)).toBe(true)
    expect(S().player.level).toBe(level + 10)
    expect(S().pendingLevelUps).toBe(10)
    expect(S().phase).toBe('levelup')
  })

  it('setPlayerLevel sets the level without a level-up screen', () => {
    expect(setPlayerLevel(8)).toBe(true)
    expect(S().player).toMatchObject({ level: 8, xp: 0 })
    expect(S().phase).toBe('playing')
    levelUpTimes(1)
    expect(S().player.level).toBe(9)
  })

  it.each(['acquireHanako', 'acquireBikittyCutter', 'acquireLineDraw', 'acquireBag', 'acquirePaperPlane', 'moveSpeed', 'maxHealth'])(
    'openLevelupWith(%s) shows that card on the level-up screen (prerequisites and min level prepared)', (key) => {
      expect(canShowInLevelupScreen(key)).toBe(true)
      expect(openLevelupWith(key)).toBe(true)
      expect(S().phase).toBe('levelup')
      expect(choiceKeys()).toContain(key)
    },
  )

  it('maxWeapon / grantWeapon / applyCardNow change weapons but not the level-up state', () => {
    expect(maxWeapon('boxCutter')).toBe(true)
    expect(S().weapons.boxCutter).toMatchObject({ active: true, level: 5 })
    expect(grantWeapon('bell', 3)).toBe(true)
    expect(S().weapons.bell.level).toBe(3)
    const count = S().weapons.pencilThrow.projectileCount ?? 1
    expect(applyCardNow('pencilCount')).toBe(true)
    expect(S().weapons.pencilThrow.projectileCount).toBe(count + 1)
    expect(typeof applyCardNow('flaskDamage')).toBe('string') // 플라스크를 아직 안 쥠
    expect(S().phase).toBe('playing')
    expect(S().pendingLevelUps).toBe(0)
  })

  it('grantAllWeapons gives every weapon at max level; limit 10 stops at ten', () => {
    grantAllWeapons({ limit: 10 })
    expect(activeCount()).toBe(10)
    grantAllWeapons()
    for (const id of getAllWeaponIds()) expect(S().weapons[id].active, id).toBe(true)
    expect(S().weapons.pencilThrow.level).toBe(5)
  })

  it('openWeaponReplacement holds exactly ten weapons and the Hanako card opens the replacement window', () => {
    expect(openWeaponReplacement()).toBe(true)
    expect(activeCount()).toBe(MAX_OWNED_WEAPONS)
    expect(choiceKeys()).toContain('acquireHanako')
    S().applyUpgrade('acquireHanako')
    expect(S().pendingWeaponReplacement).toMatchObject({ upgradeKey: 'acquireHanako', weaponId: 'hanako' })
  })

  it('faintInucon gives Inucon and faints it for 35 s', () => {
    expect(faintInucon()).toBe(true)
    expect(S().weapons.inucon.active).toBe(true)
    expect(S().inucon).toMatchObject({ fainted: true, hp: 0 })
    expect(S().inucon.respawnAtMs).toBeGreaterThan(30000)
  })

  it('every helper returns false and changes nothing outside a sandbox run', () => {
    useGameStore.setState({ qaSandboxRun: false })
    const before = S()
    for (const fn of [
      () => levelUpTimes(3), () => setPlayerLevel(9), () => openLevelupWith('moveSpeed'), () => grantWeapon('bell', 5),
      () => maxWeapon('bell'), () => grantAllWeapons(), () => applyCardNow('pencilCount'), () => openWeaponReplacement(),
      () => faintInucon(), () => dropTextbooks(), () => dropButton(), () => dropLunch(),
    ]) expect(fn()).toBe(false)
    const after = S()
    for (const key of ['player', 'weapons', 'phase', 'pendingLevelUps', 'pendingGuaranteedUpgradeChoiceKeys', 'inucon']) expect(after[key]).toBe(before[key])
  })
})
