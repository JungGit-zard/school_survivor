// @vitest-environment jsdom
// Stage 7 스쿨존 신호등 HUD + "학원 버스 온다!" 배너(Stage7BusSignal) — 실제 버스 시계(lib/villageBus.js stepVillageBus)로 검증.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import { getStage7BusSignal, STAGE7_BUS_YELLOW_LEAD_MS } from './Stage7BusSignal.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { getLocale, setLocale } from '../lib/i18n.js'
import { resetRuntimeTime, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { EXPANSION_STAGES } from '../lib/expansionContent.js'
import { getStageBounds } from '../lib/stageConfig.js'
import {
  createVillageBusState, publishVillageBusLive, resetVillageBusLive, stepVillageBus, villageBusLive,
} from '../lib/villageBus.js'
import en from '../lib/locales/en.js'
import ja from '../lib/locales/ja.js'
import ko from '../lib/locales/ko.js'

const cfg = EXPANSION_STAGES.stage7.busHazard
const bounds = getStageBounds('stage7')

// 실제 버스 상태 기계를 16ms 스텝으로 untilMs까지 돌리고 villageBusLive로 발행한다(VillageBus.jsx와 같은 순서).
function makeBusClock(gameKey) {
  const bus = createVillageBusState()
  let t = 0
  return (untilMs) => {
    for (; t <= untilMs; t += 16) {
      stepVillageBus(bus, cfg, { nowMs: t, bounds, playerX: 0, bossAlive: false })
      publishVillageBusLive(bus, cfg, gameKey)
    }
    return bus
  }
}

describe('getStage7BusSignal against the real bus timer', () => {
  afterEach(() => resetVillageBusLive())

  it('goes green → yellow → yellow+banner → red → green and names the road', () => {
    const run = makeBusClock(7)
    const at = (ms) => { run(ms); return getStage7BusSignal({ live: villageBusLive, cfg, gameKey: 7, nowMs: ms }) }
    const firstMs = cfg.firstSec * 1000

    expect(at(10_000)).toMatchObject({ light: 'green', laneId: 'A', banner: false })
    expect(at(10_000).secondsToBus).toBeCloseTo(10, 1)
    // 노란불: 버스 STAGE7_BUS_YELLOW_LEAD_MS 전부터(예고 전 idle 구간).
    expect(at(firstMs - STAGE7_BUS_YELLOW_LEAD_MS - 100).light).toBe('green')
    expect(at(firstMs - STAGE7_BUS_YELLOW_LEAD_MS + 200)).toMatchObject({ light: 'yellow', laneId: 'A', banner: false })
    // 예고(warningMs = 2.0초) 동안 배너.
    expect(villageBusLive.phase).toBe('idle')
    const warn = at(firstMs - cfg.warningMs + 100)
    expect(villageBusLive.phase).toBe('warning')
    expect(warn).toMatchObject({ light: 'yellow', laneId: 'A', banner: true })
    // 지나가는 동안 빨강.
    const red = at(firstMs + 500)
    expect(villageBusLive.phase).toBe('driving')
    expect(red).toMatchObject({ light: 'red', laneId: 'A', banner: false })
    // 지나간 뒤 다음 버스(도로 B, 50초)를 초록으로 센다.
    const after = at(firstMs + 8_000)
    expect(villageBusLive.phase).toBe('idle')
    expect(after).toMatchObject({ light: 'green', laneId: 'B' })
    expect(after.secondsToBus).toBeCloseTo((firstMs + cfg.intervalSec * 1000 - (firstMs + 8_000)) / 1000, 1)
    // 두 번째 버스(도로 B)도 예고 배너 → 빨강.
    expect(at(firstMs + cfg.intervalSec * 1000 - 1_000)).toMatchObject({ light: 'yellow', laneId: 'B', banner: true })
    expect(at(firstMs + cfg.intervalSec * 1000 + 500)).toMatchObject({ light: 'red', laneId: 'B' })
  })

  it('falls back to the configured first bus when the live state belongs to another run', () => {
    resetVillageBusLive()
    expect(getStage7BusSignal({ live: villageBusLive, cfg, gameKey: 3, nowMs: 1_000 })).toMatchObject({ light: 'green', laneId: 'A', banner: false })
    expect(getStage7BusSignal({ live: villageBusLive, cfg, gameKey: 3, nowMs: 17_000 }).light).toBe('yellow')
  })
})

describe('Stage 7 bus HUD', () => {
  let root, container, originalState, originalLocale
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
    originalState = useGameStore.getState()
    originalLocale = getLocale()
    setLocale('ko')
    _resetFirebaseProgressForTests()
    useAuthStore.setState({ user: null, status: 'signedOut' })
    useGameStore.getState().resetGame('stage1')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })
  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    useGameStore.setState(originalState, true)
    _seedHydratedFirebaseProgressForTests()
    setLocale(originalLocale)
    resetRuntimeTime()
    resetVillageBusLive()
    vi.unstubAllGlobals()
  })

  function renderAt(stageId, elapsedMs, run) {
    if (run) run(elapsedMs)
    setRuntimeElapsedMs(elapsedMs)
    act(() => {
      useGameStore.setState({ currentStageId: stageId, phase: 'playing', elapsedMs, bossSpawned: false, matildaSpawned: false })
      root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} />)
    })
  }
  const q = (id) => container.querySelector(`[data-testid="${id}"]`)

  it('shows the light changing with the bus and the banner just before each crossing', () => {
    act(() => useGameStore.setState({ currentStageId: 'stage7', phase: 'playing' }))
    const clock = makeBusClock(useGameStore.getState().gameKey)

    renderAt('stage7', 8_000, clock)
    expect(q('stage7-bus-signal').dataset.light).toBe('green')
    expect(q('stage7-bus-signal').dataset.lane).toBe('A')
    expect(q('stage7-bus-status').textContent).toBe('버스 12초')
    expect(q('stage7-bus-lane').textContent).toBe('▲ 위 도로')
    expect(q('stage7-bus-banner')).toBeNull()

    renderAt('stage7', 16_000, clock)
    expect(q('stage7-bus-signal').dataset.light).toBe('yellow')
    expect(q('stage7-bus-status').textContent).toBe('곧 온다 4초')
    expect(q('stage7-bus-banner')).toBeNull()

    renderAt('stage7', 18_500, clock)
    expect(q('stage7-bus-signal')).toBeNull()
    expect(q('stage7-bus-banner').textContent).toContain('학원 버스 온다!')
    expect(q('stage7-bus-banner').dataset.lane).toBe('A')
    expect(q('stage7-bus-light').dataset.light).toBe('yellow')

    renderAt('stage7', 21_000, clock)
    expect(q('stage7-bus-banner')).toBeNull()
    expect(q('stage7-bus-signal').dataset.light).toBe('red')
    expect(q('stage7-bus-status').textContent).toBe('통과 중!')

    renderAt('stage7', 30_000, clock)
    expect(q('stage7-bus-signal').dataset.light).toBe('green')
    expect(q('stage7-bus-signal').dataset.lane).toBe('B')
    expect(q('stage7-bus-lane').textContent).toBe('▼ 아래 도로')

    act(() => setLocale('en'))
    renderAt('stage7', 48_600, clock)
    expect(q('stage7-bus-banner').textContent).toContain('Cram school bus coming!')
    expect(q('stage7-bus-banner').dataset.lane).toBe('B')
  })

  it('hides the whole light strip and banner while a milestone toast shows, then comes back', () => {
    act(() => useGameStore.setState({ currentStageId: 'stage7', phase: 'playing' }))
    const clock = makeBusClock(useGameStore.getState().gameKey)
    const toast = { atMs: 47_000, gold: 7, label: '마일스톤' }
    // 녹색 구간: 토스트가 떠 있으면 신호 줄도 숨긴다(토스트 top 58을 가리지 않게).
    renderAt('stage7', 40_000, clock)
    expect(q('stage7-bus-signal')).not.toBeNull()
    act(() => useGameStore.setState({ recentMilestone: toast }))
    expect(q('stage7-bus-signal')).toBeNull()
    expect(q('stage7-bus-banner')).toBeNull()
    // 예고(48~50초) 중에도 토스트가 있으면 아무것도 그리지 않는다.
    renderAt('stage7', 48_300, clock)
    act(() => useGameStore.setState({ recentMilestone: toast }))
    expect(q('stage7-bus-signal')).toBeNull()
    expect(q('stage7-bus-banner')).toBeNull()
    // 토스트가 끝나면 남은 예고 동안 배너가 바로 돌아온다.
    renderAt('stage7', 49_000, clock)
    act(() => useGameStore.setState({ recentMilestone: null }))
    expect(q('stage7-bus-banner')).not.toBeNull()
    expect(q('stage7-bus-light').dataset.light).toBe('yellow')
    // 지나가는 중이면 빨간 신호 줄로 돌아온다.
    renderAt('stage7', 51_000, clock)
    expect(q('stage7-bus-signal').dataset.light).toBe('red')
  })

  it('renders nothing outside Stage 7 or when not playing', () => {
    renderAt('stage6', 18_500)
    expect(q('stage7-bus-signal')).toBeNull()
    expect(q('stage7-bus-banner')).toBeNull()
    act(() => useGameStore.setState({ currentStageId: 'stage7', phase: 'paused' }))
    expect(q('stage7-bus-signal')).toBeNull()
  })

  it('has every bus HUD key in ko, en and ja', () => {
    const keys = Object.keys(ko).filter((key) => key.startsWith('hud.stage7.bus.'))
    expect(keys.length).toBeGreaterThanOrEqual(9)
    for (const key of keys) {
      expect(en[key], `en ${key}`).toBeTruthy()
      expect(ja[key], `ja ${key}`).toBeTruthy()
    }
  })
})
