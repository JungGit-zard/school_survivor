// @vitest-environment jsdom
// Stage 8 클리어 → 버스기사 컷 → 버스 판(Terry 2026-12-12, lib/busRampage.js).
// stage3/6 레이서와 같은 길: clearStage 보류(deferredStageResult) → 선택 → finalizeDeferredStageResult(처치 × 1점, 상한 300) → 랭킹 쓰기 한 번.
// 판 내내 phase는 'cleared'. busRampage는 판이 끝나도 done: true로 남고, 다음 resetGame에서만 null이 된다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const ranking = vi.hoisted(() => ({ submit: vi.fn(), identity: vi.fn() }))
vi.mock('../lib/firebaseRanking.js', async (original) => ({ ...(await original()), submitRun: ranking.submit }))
vi.mock('../lib/guestRankingIdentity.js', () => ({ getRankingUser: ranking.identity }))

import { installProgressTransactionTestClient } from '../../test/progressTransactionClient.js'
import { updateFirebasePlayerProgress } from '../lib/firebaseProgress.js'
import { _resetStageSlotForTests } from '../lib/stageSlot.js'
import { BUS_RAMPAGE } from '../lib/busRampage.js'
import { BUS_RAMPAGE_RACER_MAX_KILLS, clampSlteraRacerKills, isRacerLegStage } from '../lib/slteraRacerBonus.js'
import { readQaBusRampageRequest } from '../lib/qaSandbox.js'
import { selectBusRampageOfferPending, useGameStore } from './useGameStore.js'

const ENV = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'school-survivor.firebaseapp.com',
  VITE_FIREBASE_DATABASE_URL: 'https://example-rtdb.firebaseio.com',
  VITE_FIREBASE_PROJECT_ID: 'school-survivor',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
}

const rowWrites = db => db.writes.filter(write => write.kind === 'update' && Object.keys(write.values).some(key => key.startsWith('runLedger/')))
const runEndSubmits = () => ranking.submit.mock.calls.filter(([, run]) => (Array.isArray(run) ? run : [run]).some(stage => stage.cleared === true))
const stage8Of = run => (Array.isArray(run) ? run : [run]).find(stage => stage.stageId === 'stage8')
const st = () => useGameStore.getState()

let db
function clearStage8() {
  db = installProgressTransactionTestClient()
  updateFirebasePlayerProgress(progress => { progress.records.stage7BossDefeats = 1 })
  expect(st().resetGame('stage8')).toBe(true)
  useGameStore.setState({ runKills: 20, elapsedMs: 215_000 })
  expect(st().clearStage()).toBe(true)
  return st().escapeResult.totalScore
}

beforeEach(() => {
  for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value)
  _resetStageSlotForTests()
  useGameStore.setState({ rankingRun: null, deferredStageResult: null, busRampage: null, qaSandboxRun: false })
  ranking.submit.mockReset().mockResolvedValue({ written: ['allTime'], skipped: [], failed: [] })
  ranking.identity.mockReset().mockResolvedValue({ uid: 'guest', displayName: 'Guest' })
})
afterEach(() => {
  vi.unstubAllEnvs()
})

describe('racer-bonus table', () => {
  it('Stage 8 is a deferred-result stage capped at the bus round budget', () => {
    expect(isRacerLegStage('stage8')).toBe(true)
    expect(isRacerLegStage('stage7')).toBe(false)
    expect(BUS_RAMPAGE_RACER_MAX_KILLS).toBe(BUS_RAMPAGE.killCap)
    expect(clampSlteraRacerKills(9999, 'stage8')).toBe(300)
    expect(clampSlteraRacerKills(9999, 'stage3')).toBe(924)
  })
})

describe('Stage 8 clear waits for the bus driver choice', () => {
  it('defers the ranking write and offers the round', async () => {
    clearStage8()
    await Promise.resolve()
    expect(runEndSubmits()).toHaveLength(0)
    expect(st().deferredStageResult).toMatchObject({ stageId: 'stage8', runId: st().progressRunId })
    expect(selectBusRampageOfferPending(st())).toBe(true)
    expect(st().busRampage).toBeNull()
  })

  it('「타지 않습니다」: bonus 0, one write, no round, offer gone', async () => {
    const score = clearStage8()
    expect(st().declineBusRampage()).toMatchObject({ ok: true, bonus: 0, written: true })
    expect(st().busRampage).toBeNull()
    expect(selectBusRampageOfferPending(st())).toBe(false)
    expect(st().startBusRampage()).toBe(false)
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage8Of(runEndSubmits()[0][1])).toMatchObject({ score, cleared: true })
    expect(await st().flushProgressBeforeTransition()).toBe(true)
    expect(runEndSubmits()).toHaveLength(1)
    expect(rowWrites(db)).toHaveLength(1)
  })

  it('「탑니다」: round runs while phase stays cleared; kills × 1 join the Stage 8 score once', async () => {
    const score = clearStage8()
    const gameKey = st().gameKey
    expect(st().startBusRampage()).toBe(true)
    expect(st().startBusRampage()).toBe(false)
    expect(st().phase).toBe('cleared')
    expect(st().gameKey).toBe(gameKey)
    expect(st().busRampage).toEqual({ active: true, kills: 0, remainingSec: 45, done: false, arrivalSeen: false })
    expect(selectBusRampageOfferPending(st())).toBe(false)
    expect(st().reportBusRampage({ kills: 10, remainingSec: 30 })).toBe(true)
    expect(st().reportBusRampage({ kills: 10, remainingSec: 30 })).toBe(false) // unchanged → no set
    expect(st().reportBusRampage({ kills: 4, remainingSec: 29 })).toBe(true) // kills never go down
    expect(st().busRampage).toMatchObject({ kills: 10, remainingSec: 29 })
    st().reportBusRampage({ kills: 172, remainingSec: 0.5 })
    expect(runEndSubmits()).toHaveLength(0)
    expect(st().finishBusRampage()).toMatchObject({ ok: true, bonus: 172, written: true })
    expect(st().finishBusRampage()).toMatchObject({ ok: false, reason: 'not-active' })
    expect(st().busRampage).toEqual({ active: false, kills: 172, remainingSec: 0, done: true, arrivalSeen: false })
    // 종점 카드: 본 뒤로는 화면이 다시 마운트돼도 다시 뜨지 않는다(스토어에 남는다).
    expect(st().markBusRampageArrivalSeen()).toBe(true)
    expect(st().markBusRampageArrivalSeen()).toBe(false)
    expect(st().busRampage).toMatchObject({ done: true, arrivalSeen: true, kills: 172 })
    expect(st().escapeResult).toMatchObject({ totalScore: score + 172, racerBonus: 172 })
    expect(st().reportBusRampage({ kills: 200 })).toBe(false)
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage8Of(runEndSubmits()[0][1]).score).toBe(score + 172)
    // Leaving afterwards writes nothing more; busRampage stays done until the next run.
    st().finishRankingRun('end')
    expect(await st().flushProgressBeforeTransition()).toBe(true)
    await Promise.resolve()
    expect(runEndSubmits()).toHaveLength(1)
    expect(rowWrites(db)).toHaveLength(1)
    expect(st().busRampage).toMatchObject({ done: true })
    expect(st().resetGame('stage1')).toBe(true)
    expect(st().busRampage).toBeNull()
  })

  it('the HUD shows the real kill count; only the score bonus is capped at 300', async () => {
    const score = clearStage8()
    st().startBusRampage()
    st().reportBusRampage({ kills: 342, remainingSec: 1 })
    expect(st().busRampage.kills).toBe(342)
    expect(st().finishBusRampage()).toMatchObject({ ok: true, bonus: 300 })
    expect(st().busRampage.kills).toBe(342)
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage8Of(runEndSubmits()[0][1]).score).toBe(score + 300)
  })

  it('a forged kill count is bounded by the spawn budget on screen and by 300 in the score', async () => {
    const score = clearStage8()
    st().startBusRampage()
    st().reportBusRampage({ kills: 9_999_999, remainingSec: 1 })
    expect(st().busRampage.kills).toBe(BUS_RAMPAGE.spawnBudget)
    expect(st().finishBusRampage().bonus).toBe(300)
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage8Of(runEndSubmits()[0][1]).score).toBe(score + 300)
  })

  it('leaving mid-round settles with the kills so far (not dropped)', async () => {
    const score = clearStage8()
    st().startBusRampage()
    st().reportBusRampage({ kills: 57, remainingSec: 20 })
    // ReadyGameApp.leaveGameplay → finishRankingRun('end') → flushProgressBeforeTransition
    expect(st().finishRankingRun('end')).toBe(true)
    expect(st().busRampage).toEqual({ active: false, kills: 57, remainingSec: 20, done: true, arrivalSeen: false })
    expect(st().finishBusRampage()).toMatchObject({ ok: false })
    expect(await st().flushProgressBeforeTransition()).toBe(true)
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage8Of(runEndSubmits()[0][1]).score).toBe(score + 57)
    expect(rowWrites(db)).toHaveLength(1)
  })

  it('a new run started mid-round settles the round first, then clears busRampage', async () => {
    const score = clearStage8()
    st().startBusRampage()
    st().reportBusRampage({ kills: 33, remainingSec: 10 })
    expect(st().resetGame('stage1')).toBe(true)
    expect(st().busRampage).toBeNull()
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage8Of(runEndSubmits()[0][1]).score).toBe(score + 33)
  })

  it('pagehide mid-round writes the kills so far; the real finish can still raise it', async () => {
    const score = clearStage8()
    st().startBusRampage()
    st().reportBusRampage({ kills: 40, remainingSec: 20 })
    expect(st().finishRankingRun('pagehide')).toBe(true)
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(1))
    expect(stage8Of(runEndSubmits()[0][1]).score).toBe(score + 40)
    expect(st().busRampage.active).toBe(true) // the round goes on (bfcache restore)
    st().reportBusRampage({ kills: 90, remainingSec: 0 })
    expect(st().finishBusRampage()).toMatchObject({ ok: true, bonus: 90, written: true })
    await vi.waitFor(() => expect(runEndSubmits()).toHaveLength(2))
    expect(stage8Of(runEndSubmits()[1][1]).score).toBe(score + 90)
  })

  it('the arrival card flag only sets on a finished round', () => {
    expect(st().markBusRampageArrivalSeen()).toBe(false) // no round
    clearStage8()
    st().startBusRampage()
    expect(st().markBusRampageArrivalSeen()).toBe(false) // still running
    expect(st().busRampage.arrivalSeen).toBe(false)
    st().finishBusRampage()
    expect(st().markBusRampageArrivalSeen()).toBe(true)
    expect(st().busRampage.arrivalSeen).toBe(true)
  })

  it('cannot start outside a pending Stage 8 clear', () => {
    expect(st().startBusRampage()).toBe(false)
    clearStage8()
    useGameStore.setState({ deferredStageResult: null })
    expect(st().startBusRampage()).toBe(false)
    expect(st().declineBusRampage()).toMatchObject({ ok: false })
  })
})

describe('DEV sandbox ?qaBusRampage=1', () => {
  it('reads the flag in DEV only', () => {
    expect(readQaBusRampageRequest('?qaBusRampage=1', { DEV: true })).toBe(true)
    expect(readQaBusRampageRequest('?qaBusRampage=0', { DEV: true })).toBe(false)
    expect(readQaBusRampageRequest('?qaBusRampage=1', { DEV: false, PROD: true })).toBe(false)
  })
  it('drops straight into the round and writes nothing', async () => {
    db = installProgressTransactionTestClient()
    expect(st().startQaBusRampage()).toBe(true)
    expect(st()).toMatchObject({ qaSandboxRun: true, phase: 'cleared', currentStageId: 'stage8', rankingRun: null, deferredStageResult: null })
    expect(st().busRampage).toMatchObject({ active: true, kills: 0, done: false })
    st().reportBusRampage({ kills: 120, remainingSec: 0 })
    expect(st().finishBusRampage()).toMatchObject({ ok: true, bonus: 0, written: false })
    expect(st().busRampage).toMatchObject({ done: true, kills: 120 })
    expect(st().finishRankingRun('end')).toBe(false)
    expect(await st().flushProgressBeforeTransition()).toBe(true)
    await Promise.resolve()
    expect(ranking.submit).not.toHaveBeenCalled()
    expect(rowWrites(db)).toHaveLength(0)
    expect(st().resetGame('stage1')).toBe(true)
    expect(st()).toMatchObject({ qaSandboxRun: false, busRampage: null })
  })
  it('leaving the sandbox round mid-way ends it (active false) and still writes nothing', async () => {
    db = installProgressTransactionTestClient()
    expect(st().startQaBusRampage()).toBe(true)
    st().reportBusRampage({ kills: 31, remainingSec: 22 })
    // ReadyGameApp.leaveGameplay → finishRankingRun('end') → flushProgressBeforeTransition
    expect(st().finishRankingRun('end')).toBe(false)
    expect(st().busRampage).toEqual({ active: false, kills: 31, remainingSec: 22, done: true, arrivalSeen: false })
    expect(st().reportBusRampage({ kills: 40 })).toBe(false)
    expect(st().finishBusRampage()).toMatchObject({ ok: false, reason: 'not-active' })
    expect(await st().flushProgressBeforeTransition()).toBe(true)
    await Promise.resolve()
    expect(ranking.submit).not.toHaveBeenCalled()
    expect(rowWrites(db)).toHaveLength(0)
  })
  it('pagehide in the sandbox round does not end it', () => {
    expect(st().startQaBusRampage()).toBe(true)
    expect(st().finishRankingRun('pagehide')).toBe(false)
    expect(st().busRampage.active).toBe(true)
  })
})
