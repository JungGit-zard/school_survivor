// @vitest-environment jsdom
// P3: 샌드박스 빌드(패시브·영구 강화·보스 패시브·옷)는 그 샌드박스 판에만 걸리고, 다음 판은 기본으로 돌아가며,
// 샌드박스가 아니면 아무것도 바꾸지 않는다. 진행도 클라이언트·브라우저 저장소에는 한 번도 닿지 않는다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./testSession.js', () => ({
  isTestSession: () => true,
  isTestSessionPathname: (p) => p === '/test' || p === '/test/',
  isQaAppBuild: () => false,
  _setTestSessionForTests: () => {},
}))
vi.mock('./analytics.js', () => ({ trackEvent: vi.fn() }))

import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests, _setFirebaseProgressClientForTests } from './firebaseProgress.js'
import { _qaBuildHelpers, buildInitialPlayer, useGameStore } from '../store/useGameStore.js'
import { qaTestActions as a } from './qaTestActions.js'
import { applyQaRunBuild, normalizeQaBossPassives, normalizeQaPassiveLevels, normalizeQaPermanentLevels } from './qaRunBuild.js'
import { PASSIVE_CATALOG } from './passiveCatalog.js'

function recordingClient(calls) {
  return new Proxy({}, { get: (_t, name) => (name === 'then' ? undefined : (...args) => { calls.push(String(name)); void args; return Promise.resolve(null) }) })
}

let originalState
let progressCalls
let setItem
beforeEach(() => {
  vi.stubEnv('DEV', false)
  vi.stubEnv('PROD', true)
  originalState = useGameStore.getState()
  _resetFirebaseProgressForTests()
  progressCalls = []
  _setFirebaseProgressClientForTests(recordingClient(progressCalls))
  setItem = vi.spyOn(Storage.prototype, 'setItem')
})
afterEach(() => {
  expect(progressCalls).toEqual([])
  expect(setItem).not.toHaveBeenCalled()
  setItem.mockRestore()
  useGameStore.setState(originalState, true)
  vi.unstubAllEnvs()
  _seedHydratedFirebaseProgressForTests()
})

const { buildInitialWeapons } = _qaBuildHelpers

describe('applyQaRunBuild', () => {
  it('rebuilds player and weapons exactly like run start would for the given levels, outfit and boss passives', () => {
    const build = { passiveLevels: { might: 5, maxHp: 3, moveSpeed: 'max' }, permanentLevels: { pencilThrow: 10, tumbler: 4 }, bossPassives: ['b01SetSquare'] }
    expect(a.startTestRun('stage1', { outfitId: 'gym', build })).toBe(true)
    const s = useGameStore.getState()
    const levels = normalizeQaPassiveLevels(build.passiveLevels)
    expect(levels).toEqual({ might: 5, maxHp: 3, moveSpeed: PASSIVE_CATALOG.moveSpeed.maxLevel })
    expect(s.runOutfitId).toBe('gym')
    expect(s.player).toEqual(buildInitialPlayer(levels, 'gym'))
    expect(s.weapons).toEqual(buildInitialWeapons(levels, {
      applyPermanent: true,
      bossPassiveUnlocks: { b01SetSquare: true },
      permanentLevels: normalizeQaPermanentLevels(build.permanentLevels),
    }))
    expect(s.weapons.pencilThrow.permanentUpgradeLevel).toBe(10)
    expect(s.weapons.boxCutter.bossPassiveDamageMultiplier).toBe(1.05)
    expect(s.bossPassiveUnlocks).toEqual({ b01SetSquare: true })
    expect(s.growthMultiplier).toBe(1)
    expect(s.qaSandboxRun).toBe(true)
  })

  it('pajama gives one Matilda block; the next start without options is back to the default build', () => {
    expect(a.startTestRun('stage1', { outfitId: 'pajama', build: { passiveLevels: 'max', permanentLevels: 10, bossPassives: 'all' } })).toBe(true)
    expect(useGameStore.getState()).toMatchObject({ runOutfitId: 'pajama', matildaDeathBlocksLeft: 1 })
    expect(Object.keys(useGameStore.getState().bossPassiveUnlocks)).toHaveLength(6)

    expect(a.startTestRun('stage1')).toBe(true)
    const s = useGameStore.getState()
    expect(s.runOutfitId).toBe('default')
    expect(s.matildaDeathBlocksLeft).toBe(0)
    expect(s.player).toEqual(buildInitialPlayer({}, 'default'))
    expect(s.weapons).toEqual(buildInitialWeapons({}, { applyPermanent: false, bossPassiveUnlocks: {} }))
    expect(s.bossPassiveUnlocks).toEqual({})
    expect(s.growthMultiplier).toBe(1)
  })

  it('a sandbox restart also drops the build (restart = defaults)', () => {
    a.startTestRun('stage2', { build: { bossPassives: 'all', passiveLevels: { growth: 10 } } })
    expect(useGameStore.getState().growthMultiplier).toBeGreaterThan(1)
    expect(a.restartRun()).toBe(true)
    expect(useGameStore.getState().bossPassiveUnlocks).toEqual({})
    expect(useGameStore.getState().growthMultiplier).toBe(1)
  })

  it('returns false and changes nothing outside a sandbox run', () => {
    useGameStore.setState({ qaSandboxRun: false })
    const before = useGameStore.getState()
    expect(applyQaRunBuild({ outfitId: 'pajama', passiveLevels: 'max', bossPassives: 'all', permanentLevels: 10 })).toBe(false)
    const after = useGameStore.getState()
    expect(after.player).toBe(before.player)
    expect(after.weapons).toBe(before.weapons)
    expect(after.runOutfitId).toBe(before.runOutfitId)
    expect(after.bossPassiveUnlocks).toBe(before.bossPassiveUnlocks)
  })

  it('normalizers clamp and drop unknown ids', () => {
    expect(normalizeQaPassiveLevels({ might: 99, nope: 3, armor: -2 })).toEqual({ might: PASSIVE_CATALOG.might.maxLevel })
    expect(normalizeQaPermanentLevels(42).pencilThrow).toBe(10)
    expect(normalizeQaPermanentLevels({ bell: 3 })).toMatchObject({ bell: 3, pencilThrow: 0 })
    expect(normalizeQaBossPassives(['b02CorridorPass', 'zzz'])).toEqual({ b02CorridorPass: true })
    expect(normalizeQaBossPassives({ b03GymWhistle: true, b04ServingLadle: false })).toEqual({ b03GymWhistle: true })
  })
})
