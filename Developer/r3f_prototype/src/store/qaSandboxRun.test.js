// @vitest-environment jsdom
// QA 샌드박스 런(2026-11-29, Terry: Stage 7은 일반 플레이어에게 닫혀 있고 새 저장·기록·랭킹을 쓰지 않는다).
// DEV 전용 resetGame(stageId, { qaSandbox: true })는 비공개 스테이지를 열지만, 판 안의 어떤 일도
// 진행도·결과 칸·보스 장부·조우·미션·해금·골드·랭킹·GA4로 새지 않아야 한다. 1~6 스테이지 흐름은 그대로다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ track: vi.fn(), submit: vi.fn(), identity: vi.fn() }))
vi.mock('../lib/analytics.js', () => ({ trackEvent: mocks.track }))
vi.mock('../lib/firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: mocks.submit }))
vi.mock('../lib/guestRankingIdentity.js', () => ({ getRankingUser: mocks.identity }))

import { installProgressTransactionTestClient } from '../../test/progressTransactionClient.js'
import {
  _resetFirebaseProgressForTests,
  _seedHydratedFirebaseProgressForTests,
  getFirebaseProgressRuntimeSnapshot,
  readFirebasePlayerProgress,
  requestCloudProgressSave,
} from '../lib/firebaseProgress.js'
import { _resetStageSlotForTests, readStoredStageSlot } from '../lib/stageSlot.js'
import { recordZombieEncounter } from '../lib/zombieEncyclopedia.js'
import { isQaSandboxAllowed, isQaSandboxRunActive, readQaStageRequest } from '../lib/qaSandbox.js'
import { useGameStore } from './useGameStore.js'
import { useAuthStore } from './useAuthStore.js'

const ENV = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'school-survivor.firebaseapp.com',
  VITE_FIREBASE_DATABASE_URL: 'https://example-rtdb.firebaseio.com',
  VITE_FIREBASE_PROJECT_ID: 'school-survivor',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
}

let originalState
beforeEach(() => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value)
  _resetStageSlotForTests()
  originalState = useGameStore.getState()
  mocks.track.mockReset()
  mocks.submit.mockReset().mockResolvedValue({ written: ['allTime'], skipped: [], failed: [] })
  mocks.identity.mockReset().mockResolvedValue({ uid: 'guest', isAnonymous: true })
})
afterEach(() => {
  useGameStore.setState(originalState, true)
  vi.unstubAllEnvs()
  _seedHydratedFirebaseProgressForTests()
})

// 판 안에서 일어날 수 있는 쓰기 유발 이벤트를 한 번씩 다 일으킨다.
function playSandboxStage7() {
  const store = useGameStore.getState()
  store.gainGold(9)
  useGameStore.setState({ runKills: 14, elapsedMs: 250_000 })
  store.checkSurvivalMilestone(250_000)
  store.recordMissionEvent({ type: 'enemy_killed', stageId: 'stage8', enemyType: 'E01', weaponKey: 'pencilThrow' })
  store.recordMissionEnemyKill({ enemyType: 'E01', stageId: 'stage8', weaponKey: 'pencilThrow', gameKey: useGameStore.getState().gameKey, killKey: 'k1' })
  store.recordMissionEventOnce('investigate:1', { type: 'quest_completed' })
  expect(recordZombieEncounter('E01')).toBe(false)
  store.recordBossKill('B01')
  store.spawnBoss()
  store.recordBossDefeat()
  store.spendGold(1)
}

describe('QA sandbox gate', () => {
  it('stage8 (hidden draft) stays closed without the flag; the flag opens only hidden stages, only as a new run', () => {
    _resetFirebaseProgressForTests()
    useAuthStore.setState({ user: null, status: 'signedOut' })
    expect(useGameStore.getState().resetGame('stage8')).toBe(false)
    expect(useGameStore.getState().resetGame('stage1', { qaSandbox: true })).toBe(false)
    expect(useGameStore.getState().resetGame('stage6', { qaSandbox: true })).toBe(false)
    expect(useGameStore.getState().resetGame('nope', { qaSandbox: true })).toBe(false)
    expect(useGameStore.getState().resetGame('stage8', { qaSandbox: true, preserveContinuousScore: true })).toBe(false)
    // 일반 스테이지 1은 그대로 열리고 샌드박스가 아니다.
    expect(useGameStore.getState().resetGame('stage1')).toBe(true)
    expect(useGameStore.getState().qaSandboxRun).toBe(false)
    expect(useGameStore.getState().rankingRun).not.toBeNull()
  })

  it('is rejected outside a DEV build (store and URL entry)', () => {
    _resetFirebaseProgressForTests()
    useAuthStore.setState({ user: null, status: 'signedOut' })
    expect(isQaSandboxAllowed({ DEV: true, PROD: false })).toBe(true)
    expect(isQaSandboxAllowed({ DEV: false, PROD: true })).toBe(false)
    expect(readQaStageRequest('?qaStage=stage8', { DEV: false, PROD: true })).toBeNull()
    vi.stubEnv('DEV', false)
    vi.stubEnv('PROD', true)
    expect(isQaSandboxAllowed()).toBe(false)
    expect(useGameStore.getState().resetGame('stage8', { qaSandbox: true })).toBe(false)
    // 샌드박스 판이 남아 있는 것처럼 꾸며도 프로덕션에서는 '다시 하기' 경로가 열리지 않는다.
    useGameStore.setState({ qaSandboxRun: true, currentStageId: 'stage8' })
    expect(useGameStore.getState().resetGame('stage8')).toBe(false)
  })

  it('URL entry accepts only existing hidden stages', () => {
    expect(readQaStageRequest('?qaStage=stage8')).toEqual({ stageId: 'stage8', ride: false })
    expect(readQaStageRequest('?qaStage=stage8&qaRide=1')).toEqual({ stageId: 'stage8', ride: true })
    expect(readQaStageRequest('?qaStage=stage3')).toBeNull()
    expect(readQaStageRequest('?qaStage=stage99')).toBeNull()
    expect(readQaStageRequest('')).toBeNull()
  })
})

describe('QA sandbox run writes nothing', () => {
  it('signed in: no progress/slot/ledger/encounter/mission/gold/ranking/GA4 writes; retry stays sandbox; stage1 afterwards is normal', async () => {
    const db = installProgressTransactionTestClient()
    const uid = getFirebaseProgressRuntimeSnapshot().uid
    useGameStore.getState().reloadPersistentProgress()
    const remoteBefore = structuredClone(db.get(`users/${uid}`))
    const progressBefore = structuredClone(readFirebasePlayerProgress())
    const goldBefore = useGameStore.getState().goldTotal
    const missionsBefore = useGameStore.getState().missionProgress
    const bossPassivesBefore = useGameStore.getState().bossPassiveUnlocks
    const sessionRunsBefore = useGameStore.getState().sessionRunCount
    const writesBefore = db.writes.length

    expect(useGameStore.getState().resetGame('stage8', { qaSandbox: true })).toBe(true)
    let s = useGameStore.getState()
    expect(s).toMatchObject({ qaSandboxRun: true, currentStageId: 'stage8', rankingRun: null, phase: 'playing' })
    expect(isQaSandboxRunActive()).toBe(true)
    expect(readStoredStageSlot(uid)).toBeNull()

    playSandboxStage7()
    s = useGameStore.getState()
    // 화면 속 플레이는 정상이다.
    expect(s.goldSession).toBeGreaterThan(0)
    expect(s.goldTotal).toBeGreaterThan(goldBefore)
    expect(s.runBossKills).toBe(1)
    expect(s.bossDefeated).toBe(true)
    expect(s.bossBonus).toBeGreaterThanOrEqual(0)
    // 메모리 장부도 그대로(다음 일반 판 저장으로 새지 않게).
    expect(s.missionProgress).toBe(missionsBefore)
    expect(s.bossPassiveUnlocks).toEqual(bossPassivesBefore)

    expect(useGameStore.getState().clearStage()).toBe(true)
    expect(useGameStore.getState().escapeResult).toMatchObject({ stageId: 'stage8' })
    expect(await useGameStore.getState().continueToNextStage()).toBe(false)
    expect(useGameStore.getState().finishRankingRun('pagehide')).toBe(false)
    expect(useGameStore.getState().finishRankingRun('end')).toBe(false)
    expect(useGameStore.getState().goldTotal).toBe(goldBefore)
    expect(await useGameStore.getState().flushProgressBeforeTransition()).toBe(true)

    // 결과창 '다시 하기'(resetGame(currentStageId))는 샌드박스 Stage 7을 다시 연다.
    expect(useGameStore.getState().resetGame('stage8')).toBe(true)
    expect(useGameStore.getState()).toMatchObject({ qaSandboxRun: true, currentStageId: 'stage8', phase: 'playing' })
    playSandboxStage7()
    // 판 도중 영구 구매는 막는다(샌드박스 골드 유출 방지).
    expect(useGameStore.getState().purchasePassive('might')).toMatchObject({ ok: false, reason: 'qaSandbox' })
    useGameStore.getState().pauseGame('manual')
    expect(useGameStore.getState().quitPausedRun()).toBe(true)
    // 사망 경로도 확인한다.
    expect(useGameStore.getState().resetGame('stage8')).toBe(true)
    useGameStore.getState().gainGold(3)
    useGameStore.getState().killPlayer('test')
    expect(useGameStore.getState().phase).toBe('gameover')
    expect(await useGameStore.getState().flushProgressBeforeTransition()).toBe(true)
    await requestCloudProgressSave({ uid })
    await Promise.resolve()

    expect(db.writes.length).toBe(writesBefore)
    expect(db.get(`users/${uid}`)).toEqual(remoteBefore)
    expect(readFirebasePlayerProgress()).toEqual(progressBefore)
    expect(readStoredStageSlot(uid)).toBeNull()
    expect(mocks.submit).not.toHaveBeenCalled()
    expect(mocks.identity).not.toHaveBeenCalled()
    expect(mocks.track).not.toHaveBeenCalled()
    expect(useGameStore.getState().goldTotal).toBe(goldBefore)
    expect(useGameStore.getState().missionProgress).toBe(missionsBefore)
    expect(useGameStore.getState().sessionRunCount).toBe(sessionRunsBefore)
    expect(useGameStore.getState().newlyUnlockedWeaponIds).toEqual([])
    expect(useGameStore.getState().newlyUnlockedOutfitIds).toEqual([])

    // 다음 일반 판은 평소처럼 기록된다: 샌드박스 해제, 결과 칸, 입장 랭킹 쓰기, GA4 run_start.
    expect(useGameStore.getState().resetGame('stage1')).toBe(true)
    expect(useGameStore.getState().qaSandboxRun).toBe(false)
    expect(isQaSandboxRunActive()).toBe(false)
    expect(useGameStore.getState().goldTotal).toBe(goldBefore)
    expect(readStoredStageSlot(uid)).toBeTruthy()
    expect(mocks.track).toHaveBeenCalledWith('run_start', expect.objectContaining({ stage_id: 'stage1' }))
    await vi.waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(1))
    expect(mocks.submit.mock.calls[0][1]).toMatchObject({ stageId: 'stage1', score: 0 })
  })

  it('guest: no anonymous ranking, no GA4, gold and boss passives restored in memory', async () => {
    _resetFirebaseProgressForTests()
    useAuthStore.setState({ user: null, status: 'signedOut' })
    useGameStore.setState({ goldTotal: 5, bossPassiveUnlocks: {} })
    const missionsBefore = useGameStore.getState().missionProgress

    expect(useGameStore.getState().resetGame('stage8', { qaSandbox: true })).toBe(true)
    playSandboxStage7()
    expect(useGameStore.getState().goldTotal).toBeGreaterThan(5)
    useGameStore.getState().killPlayer('test')
    expect(useGameStore.getState().finishRankingRun('pagehide')).toBe(false)
    expect(await useGameStore.getState().flushProgressBeforeTransition()).toBe(true)
    await Promise.resolve()

    expect(useGameStore.getState().goldTotal).toBe(5)
    expect(useGameStore.getState().bossPassiveUnlocks).toEqual({})
    expect(useGameStore.getState().missionProgress).toBe(missionsBefore)
    expect(mocks.submit).not.toHaveBeenCalled()
    expect(mocks.identity).not.toHaveBeenCalled()
    expect(mocks.track).not.toHaveBeenCalled()
  })
})
