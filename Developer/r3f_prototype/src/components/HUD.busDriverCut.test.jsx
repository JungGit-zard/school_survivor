// @vitest-environment jsdom
// Stage 8 탈출 → 마을버스 기사 컷 → (버스 판) → 「종점」 카드 → 일반 결과창(Terry 2026-12-12, 최종 흐름 계약).
// phase는 내내 'cleared'. 스토어(levelmini): busRampage, startBusRampage, declineBusRampage, finishBusRampage,
// reportBusRampage, selectBusRampageOfferPending. HUD는 이 이름만 읽고 부른다. 실제 스토어 액션으로 흐름을 돈다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { prepareBusRampageAudio } = vi.hoisted(() => ({ prepareBusRampageAudio: vi.fn() }))
vi.mock('../lib/busRampageAudio.js', async (importOriginal) => ({ ...(await importOriginal()), prepareBusRampageAudio }))

import HUD from './HUD.jsx'
import { BUS_DRIVER_TAP_GUARD_MS, _setBusDriverCutClockForTests } from './BusDriverCut.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { getLocale, setLocale } from '../lib/i18n.js'

let root, container, originalState, originalLocale, nowMs
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  prepareBusRampageAudio.mockClear()
  nowMs = 50_000
  _setBusDriverCutClockForTests(() => nowMs)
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
  _setBusDriverCutClockForTests(null)
  vi.unstubAllGlobals()
})

const q = (id) => container.querySelector(`[data-testid="${id}"]`)
const wait = () => { nowMs += BUS_DRIVER_TAP_GUARD_MS }
const set = (patch) => act(() => useGameStore.setState(patch))
const hidden = (id) => q(id).style.visibility === 'hidden'

// Stage 8 클리어 직후 상태: 이번 런의 Stage 8 결과가 기사 선택을 기다리고, 버스 판은 아직 없다. 랭킹 제출은 막는다.
function renderStage8Clear(extra = {}) {
  const onGoToLobby = vi.fn()
  const submitRunToRanking = vi.fn()
  act(() => {
    const runId = useGameStore.getState().progressRunId
    useGameStore.setState({
      currentStageId: 'stage8', phase: 'cleared', elapsedMs: 200_000, bossDefeated: true,
      deferredStageResult: { stageId: 'stage8', runId },
      rankingRun: { id: runId, stages: [{ stageId: 'stage8', score: 900, stageScore: 300 }], written: null, writtenScore: 0 },
      busRampage: null,
      escapeResult: { stageId: 'stage8', stageScore: 300, totalScore: 900, timeMs: 200_000, totalTimeMs: 600_000 },
      submitRunToRanking,
      ...extra,
    })
    root.render(<HUD onGoToTitle={() => {}} onGoToLobby={onGoToLobby} onOpenCoinShop={() => {}} />)
  })
  return { onGoToLobby, submitRunToRanking }
}

function toChoice() {
  wait()
  act(() => q('bus-driver-cut-skip').click())
  wait()
}

describe('Stage 8 clear: the village bus driver', () => {
  it('shows the offer over a hidden result screen and preloads the bus audio once', () => {
    renderStage8Clear()
    expect(q('bus-driver-cut-catcher').dataset.mode).toBe('offer')
    expect(q('bus-driver-cut-line').textContent).toBe('학생, 얼른 타. 종점까지 안 선다.')
    expect(hidden('escape-success-screen')).toBe(true)
    expect(q('escape-success-screen').getAttribute('aria-hidden')).toBe('true')
    expect(q('escape-continue-next-stage')).toBeNull()
    expect(prepareBusRampageAudio).toHaveBeenCalledTimes(1)
    toChoice()
    expect(q('bus-driver-cut-line').textContent).toBe('버스에 타시겠습니까?')
    expect(q('bus-driver-cut-yes').textContent).toBe('탑니다')
    expect(q('bus-driver-cut-no').textContent).toBe('타지 않습니다')
    expect(prepareBusRampageAudio).toHaveBeenCalledTimes(1)
  })

  it('never shows without a pending result for this run, or on other stages', () => {
    renderStage8Clear({ deferredStageResult: null })
    expect(q('bus-driver-cut-catcher')).toBeNull()
    expect(hidden('escape-success-screen')).toBe(false)
    set({ deferredStageResult: { stageId: 'stage8', runId: 'some-older-run' } })
    expect(q('bus-driver-cut-catcher')).toBeNull()
    set({ currentStageId: 'stage7', deferredStageResult: { stageId: 'stage7', runId: useGameStore.getState().progressRunId } })
    expect(q('bus-driver-cut-catcher')).toBeNull()
    expect(prepareBusRampageAudio).not.toHaveBeenCalled()
  })

  it('타지 않습니다 → the normal result screen with 0 bonus (no bonus line), never the lobby', () => {
    const { onGoToLobby, submitRunToRanking } = renderStage8Clear()
    toChoice()
    act(() => q('bus-driver-cut-no').click())
    expect(q('bus-driver-cut-catcher')).toBeNull()
    expect(useGameStore.getState().deferredStageResult).toBeNull()
    expect(useGameStore.getState().busRampage).toBeNull()
    expect(submitRunToRanking).toHaveBeenCalledTimes(1)
    expect(hidden('escape-success-screen')).toBe(false)
    expect(q('escape-bus-bonus')).toBeNull()
    expect(onGoToLobby).not.toHaveBeenCalled()
  })

  it('탑니다 → only the bus HUD (no pause, HP, XP, weapons, score, result screen or cut)', () => {
    const { submitRunToRanking } = renderStage8Clear()
    toChoice()
    act(() => q('bus-driver-cut-yes').click())
    expect(useGameStore.getState().busRampage).toMatchObject({ active: true, done: false })
    expect(submitRunToRanking).not.toHaveBeenCalled()
    expect(q('hud-bus-rampage')).not.toBeNull()
    expect(q('bus-rampage-time').textContent).toBe('45초')
    expect(q('bus-rampage-kills').textContent).toBe('친 좀비0')
    for (const id of ['bottom-right-pause', 'hud-hp-row', 'player-xp-bar', 'weapon-icon-bar', 'live-score', 'escape-success-screen', 'bus-driver-cut-catcher']) {
      expect(q(id)).toBeNull()
    }
    act(() => useGameStore.getState().reportBusRampage({ kills: 17, remainingSec: 9 }))
    expect(q('bus-rampage-kills').textContent).toBe('친 좀비17')
    expect(q('bus-rampage-time').dataset.urgent).toBe('true')
  })

  it('round over → the end-of-line card → tap → result screen with 「버스 보너스 +N」', () => {
    const { onGoToLobby } = renderStage8Clear()
    toChoice()
    act(() => q('bus-driver-cut-yes').click())
    act(() => useGameStore.getState().reportBusRampage({ kills: 12, remainingSec: 1 }))
    act(() => { useGameStore.getState().finishBusRampage() })
    expect(useGameStore.getState().escapeResult.racerBonus).toBe(12)
    expect(q('bus-driver-cut-catcher').dataset.mode).toBe('arrival')
    expect(q('bus-driver-cut-line').textContent).toBe('종점이다. 조심해서 가라.')
    // 카드가 닫힐 때까지 버스 전용 화면: 일반 상단 줄·점수·HP·무기·일시정지·결과창이 뒤로 비치지 않는다.
    expect(q('hud-bus-rampage')).not.toBeNull()
    expect(q('bus-rampage-kills-count').textContent).toBe('12')
    for (const id of ['bottom-right-pause', 'hud-hp-row', 'player-xp-bar', 'weapon-icon-bar', 'live-score', 'escape-success-screen']) {
      expect(q(id)).toBeNull()
    }
    // 버스를 몰던 손가락이 바로 닫지 못한다.
    act(() => q('bus-driver-cut-catcher').dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(q('bus-driver-cut-catcher')).not.toBeNull()
    wait()
    act(() => q('bus-driver-cut-catcher').dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(q('bus-driver-cut-catcher')).toBeNull()
    expect(useGameStore.getState().busRampage.arrivalSeen).toBe(true)
    expect(q('hud-bus-rampage')).toBeNull()
    expect(hidden('escape-success-screen')).toBe(false)
    expect(q('escape-bus-bonus').textContent).toBe('버스 보너스 +12')
    expect(onGoToLobby).not.toHaveBeenCalled()
    // 컷은 다시 뜨지 않는다.
    expect(prepareBusRampageAudio).toHaveBeenCalledTimes(1)
  })

  it('after the card is dismissed, a remounted HUD (coin shop / missions → back) shows the result, not the card', () => {
    renderStage8Clear()
    toChoice()
    act(() => q('bus-driver-cut-yes').click())
    act(() => useGameStore.getState().reportBusRampage({ kills: 5, remainingSec: 1 }))
    act(() => { useGameStore.getState().finishBusRampage() })
    wait()
    act(() => q('bus-driver-cut-skip').click())
    expect(q('bus-driver-cut-catcher')).toBeNull()
    act(() => root.unmount())
    root = createRoot(container)
    act(() => root.render(<HUD onGoToTitle={() => {}} onGoToLobby={() => {}} onOpenCoinShop={() => {}} />))
    expect(q('bus-driver-cut-catcher')).toBeNull()
    expect(q('hud-bus-rampage')).toBeNull()
    expect(hidden('escape-success-screen')).toBe(false)
    expect(q('escape-bus-bonus').textContent).toBe('버스 보너스 +5')
  })

  it('a remount before the card is dismissed still shows the card (and only the bus screen)', () => {
    renderStage8Clear()
    toChoice()
    act(() => q('bus-driver-cut-yes').click())
    act(() => { useGameStore.getState().finishBusRampage() })
    act(() => root.unmount())
    root = createRoot(container)
    act(() => root.render(<HUD onGoToTitle={() => {}} onGoToLobby={() => {}} onOpenCoinShop={() => {}} />))
    expect(q('bus-driver-cut-catcher').dataset.mode).toBe('arrival')
    expect(q('escape-success-screen')).toBeNull()
  })

  it('a round with 0 kills shows no bonus line', () => {
    renderStage8Clear()
    toChoice()
    act(() => q('bus-driver-cut-yes').click())
    act(() => { useGameStore.getState().finishBusRampage() })
    wait()
    act(() => q('bus-driver-cut-skip').click())
    expect(hidden('escape-success-screen')).toBe(false)
    expect(q('escape-bus-bonus')).toBeNull()
  })

  it('both choices are always real: if the store cannot start or decline, the result is settled with 0 (never stuck)', () => {
    const finalizeDeferredStageResult = vi.fn(() => {
      useGameStore.setState({ deferredStageResult: null })
      return { ok: true, bonus: 0, written: false }
    })
    renderStage8Clear({ startBusRampage: () => false, declineBusRampage: undefined, finalizeDeferredStageResult })
    toChoice()
    act(() => q('bus-driver-cut-yes').click())
    expect(finalizeDeferredStageResult).toHaveBeenCalledWith({ racerKills: 0 })
    expect(q('bus-driver-cut-catcher')).toBeNull()
    expect(hidden('escape-success-screen')).toBe(false)
  })
})
