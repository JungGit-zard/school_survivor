// @vitest-environment jsdom
// Stage 6 탈출 → 1부 엔딩 → (6→7 바이크 레이서 구간이 켜졌을 때만) 니쿠오 「타려면 타라」 컷 → 선택 →
// finalizeDeferredStageResult({ racerKills }) → 로비. 구간 스위치가 꺼져 있으면(플레이어) 컷은 없다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import { NIKUO_WHITEOUT_MS } from './NikuoCut.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { _resetStage6StoryForTests, markStage6StorySeen } from '../lib/stage6StoryScene.js'
import { getLocale, setLocale } from '../lib/i18n.js'
import { PART1_FINAL_STAGE_ID } from '../lib/stageConfig.js'
import { setStage6RacerLegDevOverride } from '../lib/slteraRacerBonus.js'

let root, container, originalState, originalLocale
beforeEach(() => {
  // 이 파일은 Stage 6 스토리 컷(한 번만)을 이미 본 플레이어의 흐름이다 — 컷 자체는 HUD.stage6StoryCut.test.jsx.
  _resetStage6StoryForTests()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.useFakeTimers()
  originalState = useGameStore.getState()
  originalLocale = getLocale()
  setLocale('ko')
  _resetFirebaseProgressForTests()
  // '봤음'은 플레이어(게스트/uid)마다 따로다 — 이 파일의 플레이어(게스트)로 바꾼 뒤에 표시한다.
  markStage6StorySeen()
  useAuthStore.setState({ user: null, status: 'signedOut' })
  useGameStore.getState().resetGame('stage1')
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  setStage6RacerLegDevOverride(false)
  useGameStore.setState(originalState, true)
  _seedHydratedFirebaseProgressForTests()
  setLocale(originalLocale)
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

const q = (id) => container.querySelector(`[data-testid="${id}"]`)

function clearStage6AndSkipEnding(finalize, onGoToLobby) {
  act(() => {
    useGameStore.setState({ currentStageId: PART1_FINAL_STAGE_ID, phase: 'cleared', elapsedMs: 230_000, bossDefeated: true, finalizeDeferredStageResult: finalize })
    root.render(<HUD onGoToTitle={() => {}} onGoToLobby={onGoToLobby} onOpenCoinShop={() => {}} />)
  })
  expect(q('part1-ending-catcher')).not.toBeNull()
  act(() => q('part1-ending-skip').click())
  act(() => vi.advanceTimersByTime(NIKUO_WHITEOUT_MS))
}

describe('Stage 6 → 7 bike ride cut', () => {
  it('switch off (players): the Part 1 ending ends on the result panel, no Nikuo cut', () => {
    const finalize = vi.fn()
    const onGoToLobby = vi.fn()
    clearStage6AndSkipEnding(finalize, onGoToLobby)
    expect(q('nikuo-whiteout')).toBeNull()
    expect(q('nikuo-cut-catcher')).toBeNull()
    expect(q('escape-success-screen').getAttribute('aria-hidden')).toBeNull()
    expect(finalize).not.toHaveBeenCalled()
  })

  it('switch on: after the ending, Nikuo says only 「타려면 타라」; 타지 않습니다 finalizes with 0 kills, then lobby', () => {
    setStage6RacerLegDevOverride(true)
    const finalize = vi.fn()
    const onGoToLobby = vi.fn()
    clearStage6AndSkipEnding(finalize, onGoToLobby)
    expect(q('nikuo-cut-line').textContent).toBe('타려면 타라.')
    act(() => q('nikuo-cut-catcher').dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(q('nikuo-cut-line').textContent).toBe('바이크에 타시겠습니까?')
    act(() => q('nikuo-cut-no').click())
    expect(finalize).toHaveBeenCalledWith({ racerKills: 0 })
    expect(onGoToLobby).toHaveBeenCalledTimes(1)
  })

  it('switch on: 탑니다 opens the village course; racer kills go to finalize even without arriving', () => {
    setStage6RacerLegDevOverride(true)
    const finalize = vi.fn()
    const onGoToLobby = vi.fn()
    clearStage6AndSkipEnding(finalize, onGoToLobby)
    act(() => q('nikuo-cut-catcher').dispatchEvent(new Event('pointerdown', { bubbles: true })))
    act(() => q('nikuo-cut-yes').click())
    const frame = q('sltera-run-frame')
    expect(frame.getAttribute('src')).toContain('course=schoolyard-to-village')
    act(() => window.dispatchEvent(new MessageEvent('message', {
      data: { type: 'sltera-run:exit', kills: 17, arrived: false },
      origin: window.location.origin,
      source: frame.contentWindow,
    })))
    expect(finalize).toHaveBeenCalledWith({ racerKills: 17 })
    expect(onGoToLobby).toHaveBeenCalledTimes(1)
  })
})
