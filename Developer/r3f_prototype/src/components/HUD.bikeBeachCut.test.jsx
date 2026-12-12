// @vitest-environment jsdom
// 마을 해변 바이크 컷(Terry 2026-12-12): 구간 스테이지 탈출 → 니쿠오 한 줄 → 탑니다(레이서 village-beach) / 타지 않습니다 →
// finalizeDeferredStageResult({ racerKills }) → 컷이 내려가고 그 스테이지의 일반 결과창(로비로 가지 않는다).
// Terry 2026-12-12 「오토바이레이스 열어」로 플레이어에게 열렸다 — DEV 오버라이드 없이도 컷이 뜬다.
// 결과창의 「오토바이 보너스」 줄(escape-bike-bonus)은 Stage 5에서 racerBonus > 0일 때만 보인다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import { NIKUO_WHITEOUT_MS } from './NikuoCut.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { getLocale, setLocale } from '../lib/i18n.js'
import { BIKE_BEACH_LEG_STAGE_ID, setBikeBeachLegDevOverride } from '../lib/slteraRacerBonus.js'

let root, container, originalState, originalLocale
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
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
  setBikeBeachLegDevOverride(false)
  useGameStore.setState(originalState, true)
  _seedHydratedFirebaseProgressForTests()
  setLocale(originalLocale)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const q = (id) => container.querySelector(`[data-testid="${id}"]`)

// 실제 스토어처럼: 확정하면 보류가 풀린다.
function makeFinalize() {
  return vi.fn(() => {
    useGameStore.setState({ deferredStageResult: null })
    return { ok: true, bonus: 0, written: false }
  })
}

function escapeLegStage(finalize, onGoToLobby) {
  act(() => {
    const runId = useGameStore.getState().progressRunId
    useGameStore.setState({
      currentStageId: BIKE_BEACH_LEG_STAGE_ID,
      phase: 'cleared',
      elapsedMs: 230_000,
      bossDefeated: true,
      escapeResult: { stageId: BIKE_BEACH_LEG_STAGE_ID, stageScore: 500, totalScore: 900, timeMs: 230_000, totalTimeMs: 700_000 },
      deferredStageResult: { stageId: BIKE_BEACH_LEG_STAGE_ID, runId },
      finalizeDeferredStageResult: finalize,
    })
    root.render(<HUD onGoToTitle={() => {}} onGoToLobby={onGoToLobby} onOpenCoinShop={() => {}} />)
  })
  act(() => vi.advanceTimersByTime(NIKUO_WHITEOUT_MS))
}

function expectResultScreenShown() {
  expect(q('nikuo-whiteout')).toBeNull()
  expect(q('nikuo-cut-catcher')).toBeNull()
  const screen = q('escape-success-screen')
  expect(screen.getAttribute('aria-hidden')).toBeNull()
  expect(screen.style.visibility).not.toBe('hidden')
  expect(q('escape-continue-next-stage')).not.toBeNull()
}

describe('village beach bike cut', () => {
  it('released (players, no DEV override): the Nikuo cut shows over a hidden result screen', () => {
    const finalize = makeFinalize()
    const onGoToLobby = vi.fn()
    escapeLegStage(finalize, onGoToLobby)
    expect(q('escape-success-screen').style.visibility).toBe('hidden')
    expect(q('nikuo-cut-line').textContent).toBe('지금. 마을 해변 쪽을 정리할 생각이다. 타려면 타라.')
    act(() => q('nikuo-cut-catcher').dispatchEvent(new Event('pointerdown', { bubbles: true })))
    act(() => q('nikuo-cut-no').click())
    expect(finalize).toHaveBeenCalledWith({ racerKills: 0 })
    expectResultScreenShown()
  })

  it('switch on: Nikuo says one line over a hidden result screen; 타지 않습니다 → finalize 0 → back to the result screen', () => {
    setBikeBeachLegDevOverride(true)
    const finalize = makeFinalize()
    const onGoToLobby = vi.fn()
    escapeLegStage(finalize, onGoToLobby)
    expect(q('escape-success-screen').style.visibility).toBe('hidden')
    expect(q('escape-success-screen').getAttribute('aria-hidden')).toBe('true')
    expect(q('nikuo-cut-line').textContent).toBe('지금. 마을 해변 쪽을 정리할 생각이다. 타려면 타라.')
    expect(q('nikuo-cut-portrait').getAttribute('data-speaker')).toBe('nikuo')
    act(() => q('nikuo-cut-catcher').dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(q('nikuo-cut-line').textContent).toBe('바이크에 타시겠습니까?')
    act(() => q('nikuo-cut-no').click())
    expect(finalize).toHaveBeenCalledTimes(1)
    expect(finalize).toHaveBeenCalledWith({ racerKills: 0 })
    expect(onGoToLobby).not.toHaveBeenCalled()
    expectResultScreenShown()
  })

  it('switch on: 탑니다 opens the village-beach course; kills go to finalize even without arriving, no epilogue', () => {
    setBikeBeachLegDevOverride(true)
    const finalize = makeFinalize()
    const onGoToLobby = vi.fn()
    escapeLegStage(finalize, onGoToLobby)
    act(() => q('nikuo-cut-catcher').dispatchEvent(new Event('pointerdown', { bubbles: true })))
    act(() => q('nikuo-cut-yes').click())
    const frame = q('sltera-run-frame')
    expect(frame.getAttribute('src')).toBe('/minigame/sltera-run/?course=village-beach&embed=1')
    act(() => window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'sltera-run:exit', kills: 17, arrived: false },
      origin: window.location.origin,
      source: frame.contentWindow,
    })))
    expect(finalize).toHaveBeenCalledTimes(1)
    expect(finalize).toHaveBeenCalledWith({ racerKills: 17 })
    expect(onGoToLobby).not.toHaveBeenCalled()
    expect(q('sltera-run-frame')).toBeNull()
    expectResultScreenShown()
  })

  it('switch on: the run ending another way (lobby, new run) clears the deferral and the cut goes away', () => {
    setBikeBeachLegDevOverride(true)
    const finalize = makeFinalize()
    escapeLegStage(finalize, vi.fn())
    expect(q('nikuo-cut-catcher')).not.toBeNull()
    act(() => useGameStore.setState({ deferredStageResult: null }))
    expect(q('nikuo-cut-catcher')).toBeNull()
    expect(finalize).not.toHaveBeenCalled()
  })

  it('switch on: other stages show no beach cut', () => {
    setBikeBeachLegDevOverride(true)
    act(() => {
      const runId = useGameStore.getState().progressRunId
      useGameStore.setState({ currentStageId: 'stage2', phase: 'cleared', bossDefeated: true, deferredStageResult: { stageId: 'stage2', runId } })
      root.render(<HUD onGoToTitle={() => {}} onGoToLobby={() => {}} onOpenCoinShop={() => {}} />)
    })
    act(() => vi.advanceTimersByTime(NIKUO_WHITEOUT_MS))
    expect(q('nikuo-cut-catcher')).toBeNull()
  })
})

describe('result screen bike bonus line', () => {
  function showResult(stageId, racerBonus) {
    act(() => {
      useGameStore.setState({
        currentStageId: stageId,
        phase: 'cleared',
        elapsedMs: 230_000,
        bossDefeated: true,
        escapeResult: { stageId, stageScore: 541, totalScore: 941, timeMs: 230_000, totalTimeMs: 700_000, racerBonus },
        deferredStageResult: null,
      })
      root.render(<HUD onGoToTitle={() => {}} onGoToLobby={() => {}} onOpenCoinShop={() => {}} />)
    })
    act(() => vi.advanceTimersByTime(NIKUO_WHITEOUT_MS))
  }

  it('Stage 5 with racerBonus > 0: shows 「오토바이 보너스 +N」 on the visible result screen', () => {
    showResult(BIKE_BEACH_LEG_STAGE_ID, 41)
    expect(q('escape-success-screen').style.visibility).not.toBe('hidden')
    expect(q('escape-bike-bonus').textContent).toBe('오토바이 보너스 +41')
    expect(q('escape-bus-bonus')).toBeNull()
  })

  it('Stage 5 with racerBonus 0: no bike bonus line', () => {
    showResult(BIKE_BEACH_LEG_STAGE_ID, 0)
    expect(q('escape-success-screen')).not.toBeNull()
    expect(q('escape-bike-bonus')).toBeNull()
  })

  it('other stages with racerBonus > 0: no bike bonus line', () => {
    showResult('stage4', 41)
    expect(q('escape-success-screen')).not.toBeNull()
    expect(q('escape-bike-bonus')).toBeNull()
  })
})
