// 테스트 페이지 P1 — 시즌 섹션 커버리지: 산타 두 종은 날짜와 상관없이 바로 나오는 버튼이 있고,
// 자연 등장·장식 버튼은 기간이 지나면 회색 「불가」와 이유를 단다.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { validateButtons } from './index.js'
import { SANTA_RUNTIME_EVENTS, SANTA_TYPES } from '../../../lib/santaEvent.js'
import { CHRISTMAS_DECOR_STAGE_IDS } from '../../../lib/christmasSeason.js'

afterEach(() => { vi.useRealTimers(); vi.resetModules() })

async function load(date) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(date)
  vi.resetModules()
  return (await import('./seasonal.js')).default
}

describe('seasonal section coverage (P1)', () => {
  it('in season: every SANTA type spawns at once, natural rows and decor are live', async () => {
    const seasonal = await load(new Date(2026, 11, 12, 12))
    expect(validateButtons(seasonal)).toEqual([])
    for (const type of SANTA_TYPES) expect(seasonal.find((b) => b.id === `se-santa:${type}`)?.badge).toBeUndefined()
    for (const evt of SANTA_RUNTIME_EVENTS) expect(seasonal.find((b) => b.id === `se-santa:${evt.type}:${evt.sec}`)?.badge).toBeUndefined()
    for (const stageId of CHRISTMAS_DECOR_STAGE_IDS) expect(seasonal.find((b) => b.id === `se-decor:${stageId}`)?.badge).toBeUndefined()
  })

  it('after the season: direct spawns stay live, natural rows and decor are grey with a reason', async () => {
    const seasonal = await load(new Date(2026, 11, 27, 12))
    expect(validateButtons(seasonal)).toEqual([])
    for (const type of SANTA_TYPES) expect(seasonal.find((b) => b.id === `se-santa:${type}`)?.badge).toBeUndefined()
    const grey = seasonal.filter((b) => b.badge === '불가')
    expect(grey.length).toBe(SANTA_RUNTIME_EVENTS.length + CHRISTMAS_DECOR_STAGE_IDS.length)
    for (const b of grey) expect(b.reason).toMatch(/12-25/)
  })
})
