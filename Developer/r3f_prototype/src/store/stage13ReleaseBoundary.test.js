import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// In-memory record inputs only; use the real natural unlock rules, with no remote writes.
const account = vi.hoisted(() => ({ records: {} }))
vi.mock('../lib/playerRecords.js', async (original) => ({ ...(await original()), load: () => account.records }))
vi.mock('../lib/firebaseProgress.js', async (original) => ({ ...(await original()), isFirebaseProgressHydrated: () => true }))
vi.mock('../lib/firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: vi.fn(async () => ({})) }))
vi.mock('../lib/guestRankingIdentity.js', () => ({ getRankingUser: vi.fn(async () => ({ uid: 'test-only' })) }))
import { useGameStore } from './useGameStore.js'
import { useAuthStore } from './useAuthStore.js'
import { playerPos } from '../lib/refs.js'
import { buildCloudProgressSnapshot, _resetFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { STAGE_CONFIGS, getNextStageId } from '../lib/stageConfig.js'

const initial = useGameStore.getState()
beforeEach(() => {
  account.records = {}
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-23T00:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  useAuthStore.setState({ user: null })
  useGameStore.setState(initial, true)
  _resetFirebaseProgressForTests()
})

describe('Stage1–6 release entry boundary (2026-11-08)', () => {
  it.each(['stage9','stage10'])('rejects unlocked %s before any runtime/progress mutation', async (stageId) => {
    account.records = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`stage${i + 1}BossDefeats`, 1]))
    useAuthStore.setState({ user: null })
    useGameStore.setState({ phase: 'title', progressRunId: null })
    const before = useGameStore.getState()
    const position = { ...playerPos }
    const progress = buildCloudProgressSnapshot()
    expect(before.resetGame(stageId)).toBe(false)
    await Promise.resolve()
    expect(useGameStore.getState()).toBe(before)
    expect(playerPos).toEqual(position)
    expect(buildCloudProgressSnapshot()).toEqual(progress)
  })

  // 2026-12-23: 공개된 1~8은 모두 이어지고(6 -> 7 포함) 비노출 9로는 가지 않는다.
  it('retains all ten config definitions and ends the normal next path at the last public stage', () => {
    expect(Object.keys(STAGE_CONFIGS)).toEqual(Array.from({ length: 10 }, (_, i) => `stage${i + 1}`))
    expect(getNextStageId('stage1')).toBe('stage2')
    expect(getNextStageId('stage2')).toBe('stage3')
    expect(getNextStageId('stage3')).toBe('stage4')
    expect(getNextStageId('stage4')).toBe('stage5')
    expect(getNextStageId('stage5')).toBe('stage6')
    expect(getNextStageId('stage6')).toBe('stage7')
    expect(getNextStageId('stage7')).toBe('stage8')
    for (const i of [8, 9, 10]) expect(getNextStageId(`stage${i}`)).toBeNull()
  })

  it.each(['stage6','stage7','stage8','stage9','stage10'])('%s terminal next does not flush, reset, submit, or change the completed run', async (stageId) => {
    useAuthStore.setState({ user: null })
    const flush = vi.fn(async () => true)
    const reset = vi.fn()
    useGameStore.setState({ currentStageId: stageId, phase: 'cleared', progressRunId: null,
      escapeResult: { stageId, totalScore: 123 }, flushProgressBeforeTransition: flush, resetGame: reset })
    const before = useGameStore.getState()
    const progress = buildCloudProgressSnapshot()
    expect(await before.continueToNextStage()).toBe(false)
    expect(flush).not.toHaveBeenCalled()
    expect(reset).not.toHaveBeenCalled()
    expect(useGameStore.getState()).toBe(before)
    expect(buildCloudProgressSnapshot()).toEqual(progress)
  })

  it.each(['stage2', 'stage3', 'stage4', 'stage5', 'stage6'])('keeps naturally locked %s start mutation-free', (stageId) => {
    const before = useGameStore.getState()
    const position = { ...playerPos }
    const progress = buildCloudProgressSnapshot()
    expect(before.resetGame(stageId)).toBe(false)
    expect(useGameStore.getState()).toBe(before)
    expect(playerPos).toEqual(position)
    expect(buildCloudProgressSnapshot()).toEqual(progress)
  })

  // 2026-10-28 Terry: 다음 스테이지 최소 조건은 보스 처치다. 이어 가기는 이번 런의 보스 처치만
  // 증거로 쓴다 — 계정에 과거 처치 기록이 있어도 탈출구(시간 포탈)로만 나오면 로비만 허용.
  it.each([
    [false, false],
    [false, true],
    [true, false],
    [true, true],
  ])('Stage3 next reaches Stage4 only after this run boss defeat (bossDefeated=%s, historical evidence=%s)', async (bossDefeated, historical) => {
    account.records = { stage3BossDefeats: historical ? 1 : 0, stage3Clears: 7 }
    const flush = vi.fn(async () => true)
    const reset = vi.fn(() => true)
    useGameStore.setState({ currentStageId: 'stage3', phase: 'cleared', progressRunId: null, bossDefeated,
      escapeResult: { stageId: 'stage3', totalScore: 123 }, flushProgressBeforeTransition: flush, resetGame: reset })
    const before = useGameStore.getState()
    expect(await before.continueToNextStage()).toBe(bossDefeated)
    expect(flush).toHaveBeenCalledTimes(bossDefeated ? 1 : 0)
    if (bossDefeated) expect(reset).toHaveBeenCalledWith('stage4', { preserveQuestJourney: true, preserveContinuousScore: true, unlockedByRunBossDefeat: true })
    else expect(reset).not.toHaveBeenCalled()
    expect(useGameStore.getState()).toBe(before)
  })
})
