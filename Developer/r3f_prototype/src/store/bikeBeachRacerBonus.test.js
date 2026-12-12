// @vitest-environment jsdom
// 마을 해변 바이크 구간(Terry 2026-12-12 「바이크레이싱은 5에서 6스테이지」, lib/slteraRacerBonus.js BIKE_BEACH_LEG_*).
// stage3/stage6RacerBonus.test.js와 같은 보류 길(clearStage → deferredStageResult → finalizeDeferredStageResult)이지만
// 컷 뒤 결과창으로 돌아온다: 이어 갈 수 있는 런은 확정에서 끝내지 않고, 보너스는 이어 간 런 점수로 넘어간다.
// 스위치가 꺼져 있으면(플레이어 기본값) 그 스테이지의 클리어·저장·랭킹은 지금과 똑같다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ranking = vi.hoisted(() => ({ submit: vi.fn(), identity: vi.fn() }))
vi.mock('../lib/firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: ranking.submit }))
vi.mock('../lib/guestRankingIdentity.js', () => ({ getRankingUser: ranking.identity }))

import { installProgressTransactionTestClient } from '../../test/progressTransactionClient.js'
import { updateFirebasePlayerProgress } from '../lib/firebaseProgress.js'
import { _resetStageSlotForTests } from '../lib/stageSlot.js'
import { getNextStageId } from '../lib/stageConfig.js'
import {
  BIKE_BEACH_LEG_RELEASED,
  BIKE_BEACH_LEG_STAGE_ID,
  BIKE_BEACH_RACER_MAX_KILLS,
  SLTERA_RACER_MAX_KILLS,
  clampSlteraRacerKills,
  isBikeBeachLegEnabled,
  isRacerLegStage,
  racerLegReturnsToResult,
  setBikeBeachLegDevOverride,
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

const LEG = BIKE_BEACH_LEG_STAGE_ID
const NEXT = getNextStageId(LEG)
const PREV = { stage4: 'stage3', stage5: 'stage4' }[LEG]

const rowWrites = db => db.writes.filter(write => write.kind === 'update' && Object.keys(write.values).some(key => key.startsWith('runLedger/')))
const allSubmits = () => ranking.submit.mock.calls.map(([, run]) => (Array.isArray(run) ? run : [run]))
// 클리어된 스테이지가 실린 쓰기(런 끝·pagehide·이어 간 스테이지 입장 쓰기).
const clearedSubmits = () => allSubmits().filter(runs => runs.some(stage => stage.cleared === true))
const legOf = runs => runs.find(stage => stage.stageId === LEG)

let db
function enterLegStage() {
  db = installProgressTransactionTestClient()
  updateFirebasePlayerProgress(progress => { progress.records[`${PREV}BossDefeats`] = 1 })
  expect(useGameStore.getState().resetGame(LEG)).toBe(true)
}
function escapeLegStage({ boss = false } = {}) {
  useGameStore.setState({ runKills: 12, elapsedMs: 215_000, ...(boss ? { bossAliveCount: 1 } : {}) })
  if (boss) expect(useGameStore.getState().recordBossDefeat()).toBe(true)
  expect(useGameStore.getState().clearStage()).toBe(true)
  return useGameStore.getState().escapeResult.totalScore
}

beforeEach(() => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value)
  _resetStageSlotForTests()
  setBikeBeachLegDevOverride(false)
  setStage6RacerLegDevOverride(false)
  useGameStore.setState({ rankingRun: null, deferredStageResult: null })
  ranking.submit.mockReset().mockResolvedValue({ written: ['allTime'], skipped: [], failed: [] })
  ranking.identity.mockReset().mockResolvedValue({ uid: 'guest', displayName: 'Guest' })
})
afterEach(() => {
  setBikeBeachLegDevOverride(false)
  setStage6RacerLegDevOverride(false)
  vi.unstubAllEnvs()
})

describe('bike beach leg switch', () => {
  it('is one stage constant, closed to players; the DEV override never opens it in production', () => {
    expect(['stage4', 'stage5']).toContain(LEG)
    expect(NEXT).toBeTruthy()
    expect(BIKE_BEACH_LEG_RELEASED).toBe(false)
    expect(isBikeBeachLegEnabled()).toBe(false)
    expect(isRacerLegStage(LEG)).toBe(false)
    expect(racerLegReturnsToResult(LEG)).toBe(false)
    setBikeBeachLegDevOverride(true, { DEV: false, PROD: true })
    expect(isRacerLegStage(LEG)).toBe(false)
    setBikeBeachLegDevOverride(true)
    expect(isRacerLegStage(LEG)).toBe(true)
    expect(racerLegReturnsToResult(LEG)).toBe(true)
  })

  it('Stage 3 and the Stage 6 leg stay lobby legs (they end the run on finalize)', () => {
    setBikeBeachLegDevOverride(true)
    setStage6RacerLegDevOverride(true)
    expect(isRacerLegStage('stage3')).toBe(true)
    expect(isRacerLegStage('stage6')).toBe(true)
    expect(racerLegReturnsToResult('stage3')).toBe(false)
    expect(racerLegReturnsToResult('stage6')).toBe(false)
  })

  it('kill cap: the village-beach course maximum, junk → 0; other legs keep their caps', () => {
    expect(BIKE_BEACH_RACER_MAX_KILLS).toBe(924)
    expect(clampSlteraRacerKills(37.9, LEG)).toBe(37)
    expect(clampSlteraRacerKills(9_999_999, LEG)).toBe(BIKE_BEACH_RACER_MAX_KILLS)
    for (const junk of [-3, NaN, Infinity, '1e9x', null, undefined, {}]) expect(clampSlteraRacerKills(junk, LEG)).toBe(0)
    expect(clampSlteraRacerKills(9_999_999, 'stage3')).toBe(SLTERA_RACER_MAX_KILLS)
  })
})

describe('switch off (players today): the leg stage clear is unchanged', () => {
  it('boss kill + escape: no deferral, no write at the clear, the continued run carries the plain score', async () => {
    enterLegStage()
    const score = escapeLegStage({ boss: true })
    const s = useGameStore.getState()
    expect(s.deferredStageResult).toBeNull()
    // escapeResult keeps exactly the trunk shape (no racerBonus key).
    expect(Object.keys(s.escapeResult).sort()).toEqual(['stageId', 'stageScore', 'timeMs', 'totalScore', 'totalTimeMs'])
    expect(s.rankingRun.written).toBeNull()
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 30 })).toMatchObject({ ok: false, reason: 'not-deferred' })
    await Promise.resolve()
    expect(clearedSubmits()).toHaveLength(0)
    expect(await useGameStore.getState().continueToNextStage()).toBe(true)
    expect(useGameStore.getState()).toMatchObject({ currentStageId: NEXT, continuousScoreBase: score })
    useGameStore.getState().finishRankingRun('end')
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(2)) // next-stage entry write + run end
    const end = clearedSubmits().at(-1)
    expect(legOf(end)).toMatchObject({ score, cleared: true })
    expect(JSON.stringify(allSubmits())).not.toMatch(/racer/i)
    expect(JSON.stringify(rowWrites(db))).not.toMatch(/racer/i)
  })

  it('escape without the boss: the run is written once right away', async () => {
    enterLegStage()
    const score = escapeLegStage()
    expect(useGameStore.getState().deferredStageResult).toBeNull()
    expect(useGameStore.getState().rankingRun.written).toBe('ended')
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(1))
    expect(legOf(clearedSubmits()[0])).toMatchObject({ score, cleared: true })
    expect(await useGameStore.getState().flushProgressBeforeTransition()).toBe(true)
    expect(clearedSubmits()).toHaveLength(1)
    expect(rowWrites(db)).toHaveLength(1)
  })
})

describe('switch on: the leg stage escape waits for the Nikuo choice, then returns to the result screen', () => {
  it('「타지 않습니다」 with a boss kill: bonus 0, the run is NOT ended, it continues exactly as with the switch off', async () => {
    setBikeBeachLegDevOverride(true)
    enterLegStage()
    const score = escapeLegStage({ boss: true })
    await Promise.resolve()
    expect(useGameStore.getState().deferStage3Result()).toBe(true)
    expect(clearedSubmits()).toHaveLength(0)
    const rowsBefore = rowWrites(db).length
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 0 })).toMatchObject({ ok: true, bonus: 0, written: false })
    expect(useGameStore.getState()).toMatchObject({ phase: 'cleared', deferredStageResult: null })
    expect(useGameStore.getState().rankingRun.written).toBeNull()
    expect(useGameStore.getState().escapeResult).toMatchObject({ totalScore: score, racerBonus: 0 })
    await Promise.resolve()
    expect(clearedSubmits()).toHaveLength(0)
    expect(rowWrites(db)).toHaveLength(rowsBefore)
    expect(await useGameStore.getState().continueToNextStage()).toBe(true)
    expect(useGameStore.getState()).toMatchObject({ currentStageId: NEXT, continuousScoreBase: score })
    useGameStore.getState().finishRankingRun('end')
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(2))
    expect(legOf(clearedSubmits().at(-1)).score).toBe(score)
  })

  it('「탑니다」 + continue: racer kills join the stage score, the total, and the continued run', async () => {
    setBikeBeachLegDevOverride(true)
    enterLegStage()
    const score = escapeLegStage({ boss: true })
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 41 })).toMatchObject({ ok: true, bonus: 41, written: false })
    const { escapeResult, rankingRun } = useGameStore.getState()
    expect(escapeResult).toMatchObject({ totalScore: score + 41, racerBonus: 41 })
    expect(legOf(rankingRun.stages)).toMatchObject({ score: score + 41, racerBonus: 41 })
    expect(await useGameStore.getState().continueToNextStage()).toBe(true)
    // escapeResult.totalScore → continuousScoreBase: the bonus is part of the carried score.
    expect(useGameStore.getState()).toMatchObject({ currentStageId: NEXT, continuousScoreBase: score + 41 })
    useGameStore.setState({ elapsedMs: 30_000 })
    useGameStore.getState().finishRankingRun('end')
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(2))
    const end = clearedSubmits().at(-1)
    expect(legOf(end).score).toBe(score + 41)
    expect(end.find(stage => stage.stageId === NEXT).score).toBeGreaterThanOrEqual(score + 41)
    // Ending the run again (lobby) does not write twice.
    useGameStore.getState().finishRankingRun('end')
    await Promise.resolve()
    expect(clearedSubmits()).toHaveLength(2)
  })

  it('「탑니다」 + lobby instead of continuing: one run-end write with the bonus', async () => {
    setBikeBeachLegDevOverride(true)
    enterLegStage()
    const score = escapeLegStage({ boss: true })
    useGameStore.getState().finalizeDeferredStageResult({ racerKills: 17 })
    useGameStore.getState().finishRankingRun('end')
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(1))
    expect(legOf(clearedSubmits()[0]).score).toBe(score + 17)
    useGameStore.getState().finishRankingRun('end')
    await Promise.resolve()
    expect(clearedSubmits()).toHaveLength(1)
  })

  it('escape without the boss (cannot continue): the choice settles and ends the run once, like Stage 3', async () => {
    setBikeBeachLegDevOverride(true)
    enterLegStage()
    const score = escapeLegStage()
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 9 })).toMatchObject({ ok: true, bonus: 9, written: true })
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(1))
    expect(legOf(clearedSubmits()[0])).toMatchObject({ score: score + 9, cleared: true })
    expect(await useGameStore.getState().continueToNextStage()).toBe(false)
    useGameStore.getState().finishRankingRun('end')
    expect(await useGameStore.getState().flushProgressBeforeTransition()).toBe(true)
    await Promise.resolve()
    expect(clearedSubmits()).toHaveLength(1)
    expect(rowWrites(db)).toHaveLength(1)
  })

  it('a forged kill count is capped at the course maximum', async () => {
    setBikeBeachLegDevOverride(true)
    enterLegStage()
    const score = escapeLegStage()
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 9_999_999 }).bonus).toBe(BIKE_BEACH_RACER_MAX_KILLS)
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(1))
    expect(legOf(clearedSubmits()[0]).score).toBe(score + BIKE_BEACH_RACER_MAX_KILLS)
  })

  it('leaving during the cut writes the run once without the bonus; a late finalize is a no-op', async () => {
    setBikeBeachLegDevOverride(true)
    enterLegStage()
    const score = escapeLegStage({ boss: true })
    useGameStore.getState().finishRankingRun('end')
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(1))
    expect(legOf(clearedSubmits()[0]).score).toBe(score)
    expect(useGameStore.getState().deferredStageResult).toBeNull()
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 10 })).toMatchObject({ ok: false })
    await Promise.resolve()
    expect(clearedSubmits()).toHaveLength(1)
  })

  it('a new run started during the cut settles the old run without the bonus', async () => {
    setBikeBeachLegDevOverride(true)
    enterLegStage()
    escapeLegStage({ boss: true })
    expect(useGameStore.getState().resetGame('stage1')).toBe(true)
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(1))
    expect(useGameStore.getState().deferredStageResult).toBeNull()
  })

  it('hidden page during the cut writes without the bonus; the bonus follows later only as a higher score', async () => {
    setBikeBeachLegDevOverride(true)
    enterLegStage()
    const score = escapeLegStage({ boss: true })
    useGameStore.getState().finishRankingRun('pagehide')
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(1))
    expect(legOf(clearedSubmits()[0]).score).toBe(score)
    // Came back and rode: the run can continue, so nothing is written now.
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 5 })).toMatchObject({ ok: true, bonus: 5, written: false })
    await Promise.resolve()
    expect(clearedSubmits()).toHaveLength(1)
    // Lobby: the run ends and the higher score (with the bonus) is written once.
    useGameStore.getState().finishRankingRun('end')
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(2))
    expect(legOf(clearedSubmits()[1]).score).toBe(score + 5)
    useGameStore.getState().finishRankingRun('end')
    await Promise.resolve()
    expect(clearedSubmits()).toHaveLength(2)
  })

  it('the result row is written at the escape and holds no racer field; finalize adds no save write', async () => {
    setBikeBeachLegDevOverride(true)
    enterLegStage()
    escapeLegStage({ boss: true })
    await vi.waitFor(() => expect(rowWrites(db)).toHaveLength(1))
    useGameStore.getState().finalizeDeferredStageResult({ racerKills: 12 })
    await Promise.resolve()
    expect(rowWrites(db)).toHaveLength(1)
    expect(JSON.stringify(rowWrites(db))).not.toMatch(/racer/i)
  })
})

describe('Stage 3 is unchanged with the beach leg on', () => {
  it('Stage 3 boss kill + escape: finalize still ends the run (its cut goes to the lobby)', async () => {
    setBikeBeachLegDevOverride(true)
    db = installProgressTransactionTestClient()
    updateFirebasePlayerProgress(progress => { progress.records.stage2BossDefeats = 1 })
    expect(useGameStore.getState().resetGame('stage3')).toBe(true)
    useGameStore.setState({ runKills: 12, elapsedMs: 215_000, bossAliveCount: 1 })
    expect(useGameStore.getState().recordBossDefeat()).toBe(true)
    expect(useGameStore.getState().clearStage()).toBe(true)
    expect(useGameStore.getState().finalizeDeferredStageResult({ racerKills: 3 })).toMatchObject({ ok: true, bonus: 3, written: true })
    await vi.waitFor(() => expect(clearedSubmits()).toHaveLength(1))
  })
})
