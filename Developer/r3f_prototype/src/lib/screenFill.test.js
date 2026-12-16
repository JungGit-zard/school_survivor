import { describe, expect, it } from 'vitest'
import { SCREEN_FILL, advanceScreenFill, createScreenFillState, firstRowSec, isExtraSpawnPaused, resetScreenFillState, screenFillCeiling, screenFillConfig, screenFillQuota } from './screenFill.js'
import { getBurstEventsForStage } from './burstEvents.js'

describe('빈 화면 채우기 — 최소 마릿수', () => {
  it('최소 마릿수는 시간이 갈수록 늘고 탈출구가 열린 뒤에도 멈추지 않는다', () => {
    for (let sec = 0; sec < 1200; sec += 60) expect(screenFillQuota(sec + 60)).toBeGreaterThan(screenFillQuota(sec))
  })

  it('화면 안이 4마리 이상이면 부르지 않고, 3마리 이하면 모자란 만큼만 부른다', () => {
    const quota = screenFillQuota(60)
    const ask = (visibleCount, nearCount, queuedCount) => advanceScreenFill(createScreenFillState(), { deltaSec: 1 / 60, sec: 60, visibleCount, nearCount, queuedCount })
    expect(ask(4, 4, 0)).toBe(0)
    expect(ask(3, 3, 0)).toBe(quota - 3)
    expect(ask(0, 5, 2)).toBe(quota - 7)
    expect(ask(0, quota, 0)).toBe(0)
    expect(ask(0, 0, quota + 5)).toBe(0)
  })

  it('근처에 있는데 안 들어오는 몸은 stuckSec 뒤 한 번만 없는 셈 친다', () => {
    const state = createScreenFillState()
    const quota = screenFillQuota(60)
    const step = () => advanceScreenFill(state, { deltaSec: 0.5, sec: 60, visibleCount: 1, nearCount: quota, queuedCount: 0 })
    const asked = Array.from({ length: SCREEN_FILL.stuckSec * 2 }, step)
    expect(asked.slice(0, -1).every((n) => n === 0)).toBe(true)
    expect(asked.at(-1)).toBe(quota - 1)
    expect(step()).toBe(0)
  })

  it('맵 전체(생존 + 대기)가 시간대 상한을 넘지 않게 부르고, 낌 규칙도 같다', () => {
    const quota = screenFillQuota(60)
    const ceiling = screenFillCeiling(60)
    expect(ceiling).toBe(quota * 2)
    expect(screenFillCeiling(0)).toBe(screenFillQuota(0))
    for (const deltaSec of [1 / 60, SCREEN_FILL.stuckSec]) {
      const ask = (aliveCount, queuedCount) => advanceScreenFill(createScreenFillState(), { deltaSec, sec: 60, aliveCount, queuedCount })
      expect(ask(0, 0)).toBe(quota)
      expect(ask(ceiling - 5, 2)).toBe(3)
      expect(ask(ceiling, 0)).toBe(0)
      expect(ask(150, 0)).toBe(0)
    }
  })

  it('보스 수가 늘어난 순간부터 6~8초만 쉰다', () => {
    const state = createScreenFillState()
    expect(isExtraSpawnPaused(state, 0, 149)).toBe(false)
    expect(isExtraSpawnPaused(state, 1, 150)).toBe(true)
    expect(isExtraSpawnPaused(state, 1, 155.9)).toBe(true)
    expect(isExtraSpawnPaused(state, 1, 158)).toBe(false)
    expect(isExtraSpawnPaused(state, 0, 170)).toBe(false)
    isExtraSpawnPaused(state, 1, 180)
    resetScreenFillState(state)
    expect(isExtraSpawnPaused(state, 0, 1)).toBe(false)
  })

  it('첫 행이 또 오는 첫 5초는 더 적게 시작하고, 그 뒤 식과 끊김 없이 이어진다', () => {
    expect(SCREEN_FILL.startSec).toBeLessThanOrEqual(0.5)
    expect(screenFillQuota(0)).toBe(6)
    expect(screenFillQuota(5)).toBe(10)
    for (let sec = 0; sec < 30; sec += 1) expect(screenFillQuota(sec + 1)).toBeGreaterThanOrEqual(screenFillQuota(sec))
    // 스테이지 6 이상은 2마리로 시작해 첫 행이 온 뒤부터 늘고, 15초부터는 같은 식이다.
    const expansion = screenFillConfig('stage6')
    expect([0, 6, 10, 14].map((sec) => screenFillQuota(sec, expansion))).toEqual([2, 2, 6, 10])
    for (let sec = 15; sec < 400; sec += 5) expect(screenFillQuota(sec, expansion)).toBe(screenFillQuota(sec))
    for (let n = 1; n <= 5; n += 1) expect(screenFillConfig(`stage${n}`)).toBe(SCREEN_FILL)
  })

  it('모든 스테이지의 첫 행은 5초다(그 전 빈 화면은 우세 무리 점수에 넣지 않는다)', () => {
    for (let n = 1; n <= 10; n += 1) expect(firstRowSec(getBurstEventsForStage(`stage${n}`))).toBe(5)
  })
})
