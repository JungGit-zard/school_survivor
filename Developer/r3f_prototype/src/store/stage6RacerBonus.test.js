// @vitest-environment jsdom
// Stage 6 → 7 바이크 레이서 구간(Terry 2026-11-29 「레이서 킬은 3스테이지처럼 1점씩 더해」).
// stage3RacerBonus.test.js와 같은 길(clearStage 보류 → deferredStageResult → finalizeDeferredStageResult)을 쓴다.
// 구간 스위치가 꺼져 있으면(플레이어 기본값) Stage 6 탈출은 지금처럼 바로 한 번 쓰고 끝난다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ranking = vi.hoisted(() => ({ submit: vi.fn(), identity: vi.fn() }))
vi.mock('../lib/firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: ranking.submit }))
vi.mock('../lib/guestRankingIdentity.js', () => ({ getRankingUser: ranking.identity }))

import { installProgressTransactionTestClient } from '../../test/progressTransactionClient.js'
import { updateFirebasePlayerProgress } from '../lib/firebaseProgress.js'
import { _resetStageSlotForTests } from '../lib/stageSlot.js'
import {
  STAGE6_RACER_LEG_RELEASED,
  STAGE6_RACER_MAX_KILLS,
  isRacerLegStage,
  isStage6RacerLegEnabled,
  setStage6RacerLegDevOverride,
} from '../lib/slteraRacerBonus.js'
import { useGameStore } from './useGameStore.js'

const ENV = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'school-survivor.firebaseapp.com',
  VITE_FIREBASE_DATABASE_URL: 'https://example-rtdb.firebaseio.com',
  VITE_FIREBASE_PROJECT_ID: 'school-survivor',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
}

const rowWrites = db => db.writes.filter(write => write.kind === 'update' && Object.keys(write.values).some(key => key.startsWith('runLedger/')))
const runEndSubmits = () => ranking.submit.mock.calls.filter(([, run]) => (Array.isArray(run) ? run : [run]).some(stage => stage.cleared === true))
const stage6Of = run => (Array.isArray(run) ? run : [run]).find(stage => stage.stageId === 'stage6')

let db
function enterStage6() {
  db = installProgressTransactionTestClient()
  updateFirebasePlayerProgress(progress => { progress.records.stage5BossDefeats = 1 })
  expect(useGameStore.getState().resetGame('stage6')).toBe(true)
}
function escapeStage6() {
  useGameStore.setState({ runKills: 12, elapsedMs: 215_000 })
  expect(useGameStore.getState().clearStage()).toBe(true)
  return useGameStore.getState().escapeResult.totalScore
}

beforeEach(() => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value)
  _resetStageSlotForTests()
  setStage6RacerLegDevOverride(false)
  useGameStore.setState({ rankingRun: null, deferredStageResult: null })
  ranking.submit.mockReset().mockResolvedValue({ written: ['allTime'], skipped: [], failed: [] })
  ranking.identity.mockReset().mockResolvedValue({ uid: 'guest', displayName: 'Guest' })
})
afterEach(() => {
  setStage6RacerLegDevOverride(false)
  vi.unstubAllEnvs()
})

describe('Stage 6 racer leg switch', () => {
  it('is closed to players by default; Stage 3 always has its leg', () => {
    expect(STAGE6_RACER_LEG_RELEASED).toBe(false)
    expect(isStage6RacerLegEnabled()).toBe(false)
    expect(isRacerLegStage('stage6')).toBe(false)
    expect(isRacerLegStage('stage3')).toBe(true)
    // DEV 오버라이드는 프로덕션 env에서 켜지지 않는다.
    setStage6RacerLegDevOverride(true, { DEV: false, PROD: true })
    expect(isRacerLegStage('stage6')).toBe(false)
    setStage6RacerLegDevOverride(true)
    expect(isRacerLegStage('stage6')).toBe(true)
  })
})

describe('switch off (players today): Stage 6 escape is unchanged', () => {
  it('writes the run once right away, no deferral, no bonus path', async () => {
    enterStage6()
    const score = escapeStage6()
    expect(useGameStore.getState().deferredStageResult).toBeNull()
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage6Of(runEndSubmits()[0][1])).toMatchObject({ score, cleared: true })
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 30 })).toMatchObject({ ok: false, reason: 'not-deferred' })
    expect(await useGameStore.getState().flushProgressBeforeTransition()).toBe(true)
    expect(runEndSubmits()).toHaveLength(1)
    expect(rowWrites(db)).toHaveLength(1)
  })

  // 2026-12-23: a boss-kill escape can now go on to Stage 7, so it follows the rule Stages 1, 2, 4, 5 and 7 always had:
  // the run is written when it really ends (lobby) or goes on. The result row (save) is still written at the escape.
  it('boss kill, then the lobby: one ranking write with the same score, one result row', async () => {
    enterStage6()
    useGameStore.setState({ bossAliveCount: 1 })
    expect(useGameStore.getState().recordBossDefeat()).toBe(true)
    const score = escapeStage6()
    await vi.waitFor(() => expect(rowWrites(db)).toHaveLength(1))
    expect(runEndSubmits()).toHaveLength(0)
    useGameStore.getState().finishRankingRun('end')
    expect(await useGameStore.getState().flushProgressBeforeTransition()).toBe(true)
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage6Of(runEndSubmits()[0][1])).toMatchObject({ score, cleared: true })
    expect(rowWrites(db)).toHaveLength(1)
  })

  it('boss kill, then 「다음 스테이지 계속」: Stage 7 starts with the score, and the final write keeps the Stage 6 result', async () => {
    enterStage6()
    useGameStore.setState({ bossAliveCount: 1 })
    expect(useGameStore.getState().recordBossDefeat()).toBe(true)
    const score = escapeStage6()
    expect(await useGameStore.getState().continueToNextStage()).toBe(true)
    expect(useGameStore.getState()).toMatchObject({ phase: 'playing', currentStageId: 'stage7', continuousScoreBase: score })
    useGameStore.getState().finishRankingRun('end')
    await vi.waitFor(() => expect(runEndSubmits().at(-1)?.[1].map(stage => stage.stageId)).toEqual(['stage6', 'stage7']))
    expect(stage6Of(runEndSubmits().at(-1)[1])).toMatchObject({ score, cleared: true })
    expect(Math.max(...runEndSubmits().at(-1)[1].map(stage => stage.score))).toBeGreaterThanOrEqual(score)
  })
})

describe('switch on: Stage 6 escape defers the ranking write until the Nikuo choice', () => {
  it('「타지 않습니다」: no bonus, one ranking write, one result row', async () => {
    setStage6RacerLegDevOverride(true)
    enterStage6()
    const score = escapeStage6()
    await Promise.resolve()
    expect(useGameStore.getState().deferStage3Result()).toBe(true)
    expect(runEndSubmits()).toHaveLength(0)
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 0 })).toMatchObject({ ok: true, bonus: 0, written: true })
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage6Of(runEndSubmits()[0][1])).toMatchObject({ score, cleared: true })
    useGameStore.getState().finishRankingRun('end')
    expect(await useGameStore.getState().flushProgressBeforeTransition()).toBe(true)
    await Promise.resolve()
    expect(runEndSubmits()).toHaveLength(1)
    expect(rowWrites(db)).toHaveLength(1)
  })

  it('「탑니다」: racer kills × 1 join the Stage 6 score (even without arriving), capped', async () => {
    setStage6RacerLegDevOverride(true)
    enterStage6()
    const score = escapeStage6()
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 41 })).toMatchObject({ ok: true, bonus: 41, written: true })
    expect(useGameStore.getState().escapeResult).toMatchObject({ totalScore: score + 41, racerBonus: 41 })
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage6Of(runEndSubmits()[0][1]).score).toBe(score + 41)
    expect(await useGameStore.getState().flushProgressBeforeTransition()).toBe(true)
    expect(rowWrites(db)).toHaveLength(1)
  })

  it('a forged kill count is capped at the course maximum', async () => {
    setStage6RacerLegDevOverride(true)
    enterStage6()
    const score = escapeStage6()
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 9_999_999 }).bonus).toBe(STAGE6_RACER_MAX_KILLS)
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage6Of(runEndSubmits()[0][1]).score).toBe(score + STAGE6_RACER_MAX_KILLS)
  })

  it('leaving without a choice writes the run once without the bonus', async () => {
    setStage6RacerLegDevOverride(true)
    enterStage6()
    const score = escapeStage6()
    useGameStore.getState().finishRankingRun('end')
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage6Of(runEndSubmits()[0][1]).score).toBe(score)
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 10 })).toMatchObject({ ok: false })
  })
})
