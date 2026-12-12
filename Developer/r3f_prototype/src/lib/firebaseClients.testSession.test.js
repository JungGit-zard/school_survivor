// @vitest-environment jsdom
// T4 (테스트 페이지 P0): 테스트 세션 판정 고정(/test, /test/만), 진행도 클라이언트 거절,
// 랭킹 클라이언트 쓰기 거절·읽기 통과, 스테이지 결과 칸 열지 않음.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { _setTestSessionForTests, isQaAppBuild, isTestSession, isTestSessionPathname } from './testSession.js'
import { _resetFirebaseProgressForTests, _setFirebaseProgressClientForTests, hydrateCloudProgress } from './firebaseProgress.js'
import { _setFirebaseRankingClientForTests, fetchStageRanking, saveAccountRankingNickname } from './firebaseRanking.js'
import { _resetStageSlotForTests, openStageSlot, readStoredStageSlot } from './stageSlot.js'

const ENV = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'school-survivor.firebaseapp.com',
  VITE_FIREBASE_DATABASE_URL: 'https://example-rtdb.firebaseio.com',
  VITE_FIREBASE_PROJECT_ID: 'school-survivor',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
}
const USER = Object.freeze({ uid: 'master-uid', email: 'zard5388@gmail.com', emailVerified: true, providerIds: ['google.com'] })

beforeEach(() => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value)
})
afterEach(() => {
  _setTestSessionForTests(false)
  _resetFirebaseProgressForTests()
  _setFirebaseRankingClientForTests(null)
  _resetStageSlotForTests()
  vi.unstubAllEnvs()
})

describe('test session latch', () => {
  it('only /test and /test/ are test pages; the QA app build flag is VITE_QA_APP=1', () => {
    expect(isTestSessionPathname('/test')).toBe(true)
    expect(isTestSessionPathname('/test/')).toBe(true)
    for (const path of ['/testing', '/', '/admin', '/test/x', '/Test', '', undefined]) expect(isTestSessionPathname(path)).toBe(false)
    expect(isQaAppBuild({ VITE_QA_APP: '1' })).toBe(true)
    expect(isQaAppBuild({ VITE_QA_APP: '0' })).toBe(false)
    expect(isQaAppBuild({})).toBe(false)
    // jsdom은 / 에서 시작한다: 일반 테스트 실행은 테스트 세션이 아니다.
    expect(isTestSession()).toBe(false)
  })
})

describe('firebase clients in the test session', () => {
  it('the progress client is refused, so hydration cannot reach Firebase', async () => {
    _setTestSessionForTests(true)
    _setFirebaseProgressClientForTests(null)
    const outcome = await hydrateCloudProgress(USER).then((value) => ({ value }), (error) => ({ error }))
    expect(outcome.value).not.toBe(true)
    if (outcome.error) expect(String(outcome.error?.message ?? outcome.error)).toMatch(/test session|Progress/i)
  })

  it('ranking writes reject, ranking reads still work', async () => {
    _setTestSessionForTests(true)
    const mod = {
      ref: vi.fn((_db, path) => path ?? '/'),
      query: vi.fn((ref) => ref),
      orderByChild: vi.fn(() => null),
      limitToLast: vi.fn(() => null),
      get: vi.fn(async () => ({ exists: () => false, val: () => null, forEach: () => false })),
      set: vi.fn(async () => {}),
      update: vi.fn(async () => {}),
      remove: vi.fn(async () => {}),
      push: vi.fn(async () => {}),
      runTransaction: vi.fn(async () => ({ committed: true })),
    }
    _setFirebaseRankingClientForTests({ db: {}, mod })
    await expect(saveAccountRankingNickname(USER, '테스트맨')).rejects.toThrow(/test session/)
    expect(mod.set).not.toHaveBeenCalled()
    await expect(fetchStageRanking('stage1', 'allTime')).resolves.toEqual([])
    expect(mod.get).toHaveBeenCalled()
    for (const name of ['set', 'update', 'remove', 'push', 'runTransaction']) expect(mod[name]).not.toHaveBeenCalled()
  })

  it('the stage result slot is never opened', () => {
    _setTestSessionForTests(true)
    expect(openStageSlot({ uid: USER.uid, runId: 'run-1', stageId: 'stage1' })).toBeNull()
    expect(readStoredStageSlot(USER.uid)).toBeNull()
    _setTestSessionForTests(false)
    expect(openStageSlot({ uid: USER.uid, runId: 'run-2', stageId: 'stage1' })).toBeTruthy()
  })
})
