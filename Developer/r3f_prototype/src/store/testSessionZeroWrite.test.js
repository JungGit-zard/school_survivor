// @vitest-environment jsdom
// T1 (테스트 페이지 P0): 테스트 세션 + 프로덕션 빌드(DEV false). 모든 스테이지가 샌드박스로 열리고, 일반 판·일반 재시작·
// 이어 가기는 거절된다. 판 안 테스트 동작을 모두 눌러도 진행도 클라이언트·랭킹 쓰기·GA4·브라우저 저장소·결과 칸에
// 아무것도 닿지 않고, 목록으로 나간 뒤 골드·미션은 그대로다. 마스터로 로그인해 있어도(진행도는 불러오지 않은 상태) 같다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ track: vi.fn(), submit: vi.fn(), identity: vi.fn() }))
vi.mock('../lib/testSession.js', () => ({
  isTestSession: () => true,
  isTestSessionPathname: (p) => p === '/test' || p === '/test/',
  isQaAppBuild: () => false,
  _setTestSessionForTests: () => {},
}))
vi.mock('../lib/analytics.js', () => ({ trackEvent: mocks.track }))
vi.mock('../lib/firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: mocks.submit }))
vi.mock('../lib/guestRankingIdentity.js', () => ({ getRankingUser: mocks.identity }))

import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests, _setFirebaseProgressClientForTests } from '../lib/firebaseProgress.js'
import { _setFirebaseRankingClientForTests } from '../lib/firebaseRanking.js'
import { _resetStageSlotForTests, readStoredStageSlot } from '../lib/stageSlot.js'
import { STAGE_CONFIGS } from '../lib/stageConfig.js'
import { markStage6StorySeen } from '../lib/stage6StoryScene.js'
import { qaTestActions as a } from '../lib/qaTestActions.js'
import { useGameStore } from './useGameStore.js'
import { useAuthStore } from './useAuthStore.js'

const MASTER = { uid: 'master-uid', email: 'zard5388@gmail.com', emailVerified: true, providerData: [{ providerId: 'google.com' }] }
const ENV = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'school-survivor.firebaseapp.com',
  VITE_FIREBASE_DATABASE_URL: 'https://example-rtdb.firebaseio.com',
  VITE_FIREBASE_PROJECT_ID: 'school-survivor',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
}

// 어떤 메서드든 부르면 이름을 적는 가짜 클라이언트.
function recordingClient(calls) {
  return new Proxy({}, { get: (_t, name) => (name === 'then' ? undefined : (...args) => { calls.push(String(name)); void args; return Promise.resolve(null) }) })
}

let originalState
let progressCalls
let rankingCalls
let setItem
beforeEach(() => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value)
  vi.stubEnv('DEV', false)
  vi.stubEnv('PROD', true)
  originalState = useGameStore.getState()
  _resetFirebaseProgressForTests()
  _resetStageSlotForTests()
  progressCalls = []
  rankingCalls = []
  _setFirebaseProgressClientForTests(recordingClient(progressCalls))
  _setFirebaseRankingClientForTests({ db: {}, mod: recordingClient(rankingCalls) })
  useAuthStore.setState({ user: MASTER, status: 'signedIn', progressStatus: 'idle' })
  mocks.track.mockReset()
  mocks.submit.mockReset().mockResolvedValue({ written: [], skipped: [], failed: [] })
  mocks.identity.mockReset().mockResolvedValue({ uid: 'guest', isAnonymous: true })
  setItem = vi.spyOn(Storage.prototype, 'setItem')
})
afterEach(() => {
  setItem.mockRestore()
  useGameStore.setState(originalState, true)
  _setFirebaseRankingClientForTests(null)
  vi.unstubAllEnvs()
  _seedHydratedFirebaseProgressForTests()
})

describe('test session writes nothing', () => {
  it('every stage opens as a sandbox; normal runs, normal restarts and continuations are refused', async () => {
    for (const stageId of Object.keys(STAGE_CONFIGS)) {
      expect(a.startTestRun(stageId), stageId).toBe(true)
      expect(useGameStore.getState()).toMatchObject({ qaSandboxRun: true, currentStageId: stageId, rankingRun: null })
    }
    // 다른 스테이지로 가는 일반 판은 거절.
    expect(useGameStore.getState().resetGame('stage1')).toBe(false)
    // 일반 판처럼 꾸민 상태의 재시작·이어 가기도 거절.
    useGameStore.setState({ qaSandboxRun: false, currentStageId: 'stage1', phase: 'playing' })
    expect(useGameStore.getState().restartCurrentStage()).toBe(false)
    useGameStore.setState({ phase: 'cleared', bossDefeated: true, escapeResult: { stageId: 'stage1', stageScore: 1, totalScore: 1, timeMs: 1, totalTimeMs: 1 } })
    expect(await useGameStore.getState().continueToNextStage()).toBe(false)
    expect(useGameStore.getState().qaSandboxRun).toBe(false)
  })

  it('all in-run test actions, clear, death, restart and quit leave saves, ranking, GA4 and storage untouched', async () => {
    const goldBefore = useGameStore.getState().goldTotal
    const missionsBefore = useGameStore.getState().missionProgress

    expect(a.startTestRun('stage1', { startSec: 60 })).toBe(true)
    expect(a.setGod(true)).toBe(true)
    useGameStore.getState().damagePlayer(9999, { ignoreInvulnerability: true })
    expect(useGameStore.getState().phase).toBe('playing')
    expect(a.setHpRatio(0.5)).toBe(true)
    expect(a.addGold(100)).toBe(true)
    expect(a.showRunButtons()).toBe(true)
    expect(a.skipForward(30)).toBe(true)
    expect(a.spawnMatildaNow()).toBe(true)
    expect(a.openPortal()).toBe(true)
    useGameStore.getState().recordMissionEvent({ type: 'enemy_killed', stageId: 'stage1', enemyType: 'E01', weaponKey: 'pencilThrow' })
    expect(a.clearNow()).toBe(true)
    expect(useGameStore.getState().phase).toBe('cleared')
    expect(useGameStore.getState().finishRankingRun('end')).toBe(false)

    expect(a.restartRun()).toBe(true)
    expect(useGameStore.getState()).toMatchObject({ qaSandboxRun: true, phase: 'playing', godMode: true })
    expect(a.dieNow('test')).toBe(true)
    expect(useGameStore.getState().phase).toBe('gameover')

    expect(a.startTestRun('stage6')).toBe(true)
    expect(markStage6StorySeen()).toBe(false)
    expect(a.matildaKiss()).toBe(true)
    expect(useGameStore.getState()).toMatchObject({ phase: 'gameover', deathCause: 'matilda' })

    expect(a.startTestRun('stage3')).toBe(true)
    a.addGold(7)
    expect(a.pause()).toBe(true)
    expect(a.quitToList()).toBe(true)
    expect(await useGameStore.getState().flushProgressBeforeTransition()).toBe(true)
    for (let i = 0; i < 5; i += 1) await Promise.resolve()

    expect(progressCalls).toEqual([])
    expect(rankingCalls.filter((name) => ['set', 'update', 'remove', 'push', 'runTransaction'].includes(name))).toEqual([])
    expect(mocks.submit).not.toHaveBeenCalled()
    expect(mocks.identity).not.toHaveBeenCalled()
    expect(mocks.track).not.toHaveBeenCalled()
    expect(setItem).not.toHaveBeenCalled()
    expect(readStoredStageSlot(MASTER.uid)).toBeNull()
    expect(useGameStore.getState().goldTotal).toBe(goldBefore)
    expect(useGameStore.getState().missionProgress).toBe(missionsBefore)
  })

  it('the bus round opens as a sandbox in the test session without touching anything', () => {
    expect(a.startBusRampageRun()).toBe(true)
    expect(useGameStore.getState()).toMatchObject({ qaSandboxRun: true, rankingRun: null, currentStageId: 'stage8' })
    expect(useGameStore.getState().busRampage).toMatchObject({ active: true })
    expect(mocks.submit).not.toHaveBeenCalled()
    expect(mocks.track).not.toHaveBeenCalled()
    expect(progressCalls).toEqual([])
  })
})
