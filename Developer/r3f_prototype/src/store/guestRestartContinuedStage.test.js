// @vitest-environment jsdom
// 2026-12-09 Terry "고쳐": 게스트가 보스를 잡고 「다음 스테이지로 이어 가기」로 들어간 Stage 2+에서 죽은 뒤
// 결과창 「다시시작」을 누르면 아무 일도 없었다. 게스트 저장 기록은 {}라 resetGame의 해금 확인이
// 방금 하던 스테이지를 거절했다. restartCurrentStage는 이번 세션에 이미 관문을 통과한 그 스테이지만
// 새 판으로 다시 연다 — 로비 진입(옵션 없는 resetGame)은 여전히 잠긴 스테이지를 막고, 저장 기록은 그대로다.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ track: vi.fn(), submit: vi.fn(), identity: vi.fn() }))
vi.mock('../lib/analytics.js', () => ({ trackEvent: mocks.track }))
vi.mock('../lib/firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: mocks.submit }))
vi.mock('../lib/guestRankingIdentity.js', () => ({ getRankingUser: mocks.identity }))

import { _resetFirebaseProgressForTests, isFirebaseProgressHydrated } from '../lib/firebaseProgress.js'
import { load as loadPlayerRecords } from '../lib/playerRecords.js'
import { isStageUnlocked } from '../lib/stageConfig.js'
import { useAuthStore } from './useAuthStore.js'
import { useGameStore } from './useGameStore.js'

beforeEach(() => {
  _resetFirebaseProgressForTests()
  useAuthStore.setState({ user: null, status: 'signedOut' })
  useGameStore.getState().finishRankingRun('end')
  mocks.track.mockReset()
  mocks.submit.mockReset().mockResolvedValue({ written: ['allTime'], skipped: [], failed: [] })
  mocks.identity.mockReset().mockResolvedValue({ uid: 'guest', isAnonymous: true })
  expect(useGameStore.getState().resetGame('stage1')).toBe(true)
})

// 이번 판 보스 처치 → 탈출 → 「다음 스테이지로 이어 가기」(실제 결과창 버튼이 부르는 길).
async function killBossAndContinue(expectedNext) {
  useGameStore.setState({ elapsedMs: 240_000, bossDefeated: true })
  expect(useGameStore.getState().clearStage()).toBe(true)
  expect(await useGameStore.getState().continueToNextStage()).toBe(true)
  expect(useGameStore.getState()).toMatchObject({ phase: 'playing', currentStageId: expectedNext })
}

describe('guest 「다시시작」 after a boss-kill continuation', () => {
  it('stage1 → boss → continue → stage2 → die → 다시시작 starts stage2 as a fresh run', async () => {
    await killBossAndContinue('stage2')
    useGameStore.getState().killPlayer('test')
    expect(useGameStore.getState().phase).toBe('gameover')
    const gameKeyBefore = useGameStore.getState().gameKey

    expect(useGameStore.getState().restartCurrentStage()).not.toBe(false)

    const s = useGameStore.getState()
    expect(s).toMatchObject({ phase: 'playing', currentStageId: 'stage2', elapsedMs: 0, bossDefeated: false, continuousScoreBase: 0, continuousTimeBase: 0 })
    expect(s.gameKey).toBe(gameKeyBefore + 1)
  })

  it('a deeper continuation chain (stage1 → 2 → 3) restarts stage3', async () => {
    await killBossAndContinue('stage2')
    await killBossAndContinue('stage3')
    useGameStore.getState().killPlayer('test')
    expect(useGameStore.getState().restartCurrentStage()).not.toBe(false)
    expect(useGameStore.getState()).toMatchObject({ phase: 'playing', currentStageId: 'stage3' })
    // 다시시작한 판에서 또 죽어도 다시 그 스테이지로 시작한다.
    useGameStore.getState().killPlayer('test')
    expect(useGameStore.getState().restartCurrentStage()).not.toBe(false)
    expect(useGameStore.getState()).toMatchObject({ phase: 'playing', currentStageId: 'stage3' })
  })

  it('the lobby path stays locked and no save/record is written by the restart', async () => {
    await killBossAndContinue('stage2')
    useGameStore.getState().killPlayer('test')
    const recordsBefore = structuredClone(loadPlayerRecords())

    // 로비 진입(옵션 없음)은 게스트 기록으로 여전히 잠겨 있다.
    expect(useGameStore.getState().resetGame('stage2')).toBe(false)
    expect(useGameStore.getState().resetGame('stage3')).toBe(false)
    // 다시시작 옵션도 지금 하던 스테이지가 아니면 열지 않는다.
    expect(useGameStore.getState().resetGame('stage3', { restartCurrentStage: true })).toBe(false)
    expect(useGameStore.getState()).toMatchObject({ phase: 'gameover', currentStageId: 'stage2' })

    expect(useGameStore.getState().restartCurrentStage()).not.toBe(false)
    expect(useGameStore.getState().currentStageId).toBe('stage2')
    expect(loadPlayerRecords()).toEqual(recordsBefore)
    expect(isStageUnlocked('stage2', loadPlayerRecords())).toBe(false)
    // 게스트는 진행도 하이드레이트가 없다 — 다시시작이 클라우드 진행도를 만들지 않는다.
    expect(isFirebaseProgressHydrated()).toBe(false)
  })

  it('a stage1 restart still works for a fresh guest', () => {
    useGameStore.getState().killPlayer('test')
    expect(useGameStore.getState().restartCurrentStage()).not.toBe(false)
    expect(useGameStore.getState()).toMatchObject({ phase: 'playing', currentStageId: 'stage1' })
  })

  it('a QA sandbox run restarts as a sandbox run (never a saved run)', () => {
    expect(useGameStore.getState().resetGame('stage9', { qaSandbox: true })).toBe(true)
    useGameStore.getState().killPlayer('test')
    expect(useGameStore.getState().restartCurrentStage()).not.toBe(false)
    expect(useGameStore.getState()).toMatchObject({ phase: 'playing', currentStageId: 'stage9', qaSandboxRun: true, rankingRun: null })
  })
})
