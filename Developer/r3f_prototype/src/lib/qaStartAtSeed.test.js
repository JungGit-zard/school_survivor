// 테스트 페이지 P1: 「N초부터 시작」 장부 맞추기(lib/qaStartAtSeed.js).
// 회귀 기준(inv-run-control): 표시 없이 147초에서 시작하면 스7·스8은 첫 프레임에 몸 172개가 한꺼번에 나온다.
// 여기서는 Enemies.jsx 프레임 루프의 발화 규칙을 그대로 흉내 내, 시작 시각 T 전 행이 첫 프레임에 하나도 예약되지 않는지 본다.
import { describe, expect, it } from 'vitest'
import { DOGE_SPAWN_SEC, TRACK_LANE_CUE_LEAD_SEC, nextPendingSpawnSec, overtimeReinforcementTick, shouldScheduleBurst, shouldScheduleOvertimeReinforcement, shouldSpawnDoge } from '../components/Enemies.jsx'
import { getRuntimeSpawnEventsForStage, isRepeatingBurstEvent, repeatingBurstSecAtTick, repeatingBurstTickAt } from './burstEvents.js'
import { SANTA_RUNTIME_EVENTS } from './santaEvent.js'
import { EXPANSION_STAGES } from './expansionContent.js'
import { QA_ARENA_EMPTY_SEC, firstRoadPassAtOrAfter, lastRepeatTickBefore, seedQaStartAt } from './qaStartAtSeed.js'

const STAGES = ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8']

function freshRefs() {
  return {
    fired: new Uint8Array(2048),
    scheduledRepeatTicks: new Int16Array(2048).fill(-1),
    consumedRepeatTicks: new Int16Array(2048).fill(-1),
    trackLaneCueFired: new Uint8Array(2048),
  }
}

// 산타 행(스1~6, 기간 중)도 붙여 본다 — 날짜와 상관없이 같은 규칙이어야 한다.
const eventsFor = (stageId) => getRuntimeSpawnEventsForStage(stageId).concat(Number(stageId.slice(5)) <= 6 ? SANTA_RUNTIME_EVENTS : [])

function seed(stageId, sec, refs = freshRefs()) {
  const events = eventsFor(stageId)
  const out = seedQaStartAt(events, sec, refs, { overtimeTickAt: (s) => overtimeReinforcementTick(s, stageId), dogeSec: DOGE_SPAWN_SEC })
  return { events, refs, ...out }
}

// Enemies.jsx 버스트 루프 한 프레임(시계 sec)에 새로 예약될 몸 목록.
function firstFrameSchedule(events, refs, sec) {
  const due = []
  events.forEach((evt, index) => {
    if (isRepeatingBurstEvent(evt)) {
      const tick = repeatingBurstTickAt(evt, sec)
      if (tick === null || tick <= refs.scheduledRepeatTicks[index]) return
      for (let t = refs.consumedRepeatTicks[index] + 1; t <= tick; t += 1) due.push({ index, sec: repeatingBurstSecAtTick(evt, t) })
      return
    }
    if (shouldScheduleBurst(refs.fired[index], sec, evt.sec)) due.push({ index, sec: evt.sec })
  })
  return due
}

describe('seedQaStartAt — start a sandbox run at T without the backlog', () => {
  for (const stageId of STAGES) {
    for (const T of [147, 202]) {
      it(`${stageId} at ${T}s: nothing before T is scheduled on the first frame`, () => {
        const { events, refs, marked } = seed(stageId, T)
        const unseeded = firstFrameSchedule(events, freshRefs(), T)
        // 표시가 없으면 실제로 쏟아진다(회귀 대조군) — 표시 뒤에는 T 전 행이 하나도 없다.
        expect(unseeded.filter((d) => d.sec < T).length).toBeGreaterThan(0)
        expect(firstFrameSchedule(events, refs, T).filter((d) => d.sec < T)).toEqual([])
        expect(marked).toBeGreaterThan(0)
      })
    }
  }

  it('S7/S8 at 147s: the measured 172-body backlog drops to zero', () => {
    for (const stageId of ['stage7', 'stage8']) {
      const { events, refs } = seed(stageId, 147)
      const bodies = (list) => list.reduce((sum, d) => sum + (events[d.index].count ?? 1), 0)
      expect(bodies(firstFrameSchedule(events, freshRefs(), 147).filter((d) => !events[d.index].type.startsWith('B')))).toBeGreaterThanOrEqual(150)
      expect(bodies(firstFrameSchedule(events, refs, 147))).toBe(0)
    }
  })

  it('repeating reinforcements resume at the next tick (S3 25 s and boss-phase rows, S5 call lane)', () => {
    for (const [stageId, T] of [['stage3', 60], ['stage3', 165], ['stage5', 100], ['stage5', 175]]) {
      const { events, refs } = seed(stageId, T)
      events.forEach((evt, index) => {
        if (!isRepeatingBurstEvent(evt)) return
        const next = repeatingBurstSecAtTick(evt, refs.scheduledRepeatTicks[index] + 1)
        if (next !== null) expect(next, `${stageId}@${T} row ${index}`).toBeGreaterThanOrEqual(T)
        // 다음 회차 시각에 정확히 한 회차만 예약된다.
        if (next !== null) expect(firstFrameSchedule(events, refs, next).filter((d) => d.index === index)).toHaveLength(1)
      })
    }
  })

  it('a tick exactly at T is left for the run (start "from" T)', () => {
    const evt = { sec: 25, type: 'E01', count: 3, repeatIntervalSec: 25, endExclusiveSec: 150 }
    expect(lastRepeatTickBefore(evt, 50)).toBe(0)
    expect(lastRepeatTickBefore(evt, 50.5)).toBe(1)
    expect(lastRepeatTickBefore(evt, 10)).toBe(-1)
    expect(lastRepeatTickBefore(evt, 999)).toBe(4)
    const refs = freshRefs()
    seedQaStartAt([{ sec: 50, type: 'E01' }, { sec: 49, type: 'E01' }], 50, refs)
    expect([refs.fired[0], refs.fired[1]]).toEqual([0, 1])
  })

  it('overtime resumes at the next tick, and the empty-field catch-up never targets a passed tick', () => {
    for (const stageId of ['stage1', 'stage6', 'stage8']) {
      const start = EXPANSION_STAGES[stageId]?.overtime?.startSec ?? 240
      for (const T of [start - 3, start, start + 45]) {
        const { overtimeTick, events, refs } = seed(stageId, T)
        expect(shouldScheduleOvertimeReinforcement(overtimeTick, T - 0.001, stageId).shouldSchedule).toBe(false)
        const next = nextPendingSpawnSec(events, refs.fired, refs.scheduledRepeatTicks, T, stageId, overtimeTick)
        if (next !== null) expect(next).toBeGreaterThan(T - 1e-9)
      }
    }
  })

  it('doge flag is set at T >= 60 and left alone before', () => {
    expect(seed('stage1', 57).dogeSpawned).toBe(false)
    expect(shouldSpawnDoge(57, seed('stage1', 57).dogeSpawned)).toBe(false)
    expect(seed('stage1', 60).dogeSpawned).toBe(true)
    expect(seed('stage2', 147).dogeSpawned).toBe(true)
  })

  it('Stage 6 relay whistle: cue marked for passed relay rows, kept for a coming one', () => {
    const late = seed('stage6', 147)
    const early = seed('stage6', 120)
    late.events.forEach((evt, index) => {
      if (evt.formation !== 'track_lanes') return
      expect(late.refs.trackLaneCueFired[index]).toBe(evt.sec < 147 ? 1 : 0)
      expect(early.refs.trackLaneCueFired[index]).toBe(0)
      expect(evt.sec - TRACK_LANE_CUE_LEAD_SEC).toBeGreaterThan(120)
    })
  })

  it('only raises the books (skip forward never un-fires or rewinds)', () => {
    const { refs, overtimeTick } = seed('stage3', 200)
    const before = { fired: [...refs.fired], ticks: [...refs.scheduledRepeatTicks] }
    const again = seedQaStartAt(eventsFor('stage3'), 30, refs, { overtimeTick, dogeSpawned: true })
    expect([...refs.fired]).toEqual(before.fired)
    expect([...refs.scheduledRepeatTicks]).toEqual(before.ticks)
    expect(again.dogeSpawned).toBe(true)
    expect(seedQaStartAt([], 0, freshRefs())).toEqual({ overtimeTick: -1, dogeSpawned: false, marked: 0 })
  })

  it('empty arena marks every row, repeat and overtime as passed (rows stay indexable for burstRow)', () => {
    for (const stageId of STAGES) {
      const { events, refs, overtimeTick, dogeSpawned } = seed(stageId, QA_ARENA_EMPTY_SEC)
      for (const sec of [0.5, 60, 150, 250, 400]) expect(firstFrameSchedule(events, refs, sec), `${stageId}@${sec}`).toEqual([])
      expect(shouldScheduleOvertimeReinforcement(overtimeTick, 9999, stageId).shouldSchedule).toBe(false)
      expect(nextPendingSpawnSec(events, refs.fired, refs.scheduledRepeatTicks, 10, stageId, overtimeTick)).toBe(null)
      expect(dogeSpawned).toBe(true)
    }
  })
})

describe('firstRoadPassAtOrAfter — Stage 7 bus after a late start', () => {
  const cfg = EXPANSION_STAGES.stage7.busHazard
  it('starts at 0 on a normal run and skips passed passes on a late one', () => {
    expect(firstRoadPassAtOrAfter(cfg, 0)).toBe(0)
    expect(firstRoadPassAtOrAfter(cfg, 16_000)).toBe(0)
    expect(firstRoadPassAtOrAfter(cfg, 20_000)).toBe(0)
    expect(firstRoadPassAtOrAfter(cfg, 21_000)).toBe(1)
    expect(firstRoadPassAtOrAfter(cfg, 147_000)).toBe(5) // 20 + 30×5 = 170 s
    expect(firstRoadPassAtOrAfter(null, 147_000)).toBe(0)
  })
})
