// @vitest-environment jsdom
// Stage 6 탈출 뒤 스토리 컷(Terry 2026-12-07): 결승 테이프 → ??? 「위험해! 어서 피해!」 → 학생이 떠남 →
// 로자리 생각 (저 학생은 누구지?) → 원래 흐름(1부 엔딩 컷 → 결과창). 플레이어마다 한 번만.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests, readFirebasePlayerProgress } from '../lib/firebaseProgress.js'
import { getLocale, setLocale } from '../lib/i18n.js'
import { resetRuntimeTime, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { STAGE6_CLEAR_PANEL_HOLD_MS, resetStage6ClearPanelHoldLedger } from './useStage6ClearPanelHold.js'
import { STAGE6_STORY_LEAVE_MS, _resetStage6StoryForTests, stage6StoryState } from '../lib/stage6StoryScene.js'

let root, container, originalState, originalLocale
beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  originalState = useGameStore.getState()
  originalLocale = getLocale()
  setLocale('ko')
  _resetFirebaseProgressForTests()
  _resetStage6StoryForTests()
  useAuthStore.setState({ user: null, status: 'signedOut' })
  useGameStore.getState().resetGame('stage1')
  resetStage6ClearPanelHoldLedger()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  if (root) act(() => root.unmount())
  container.remove()
  useGameStore.setState(originalState, true)
  _resetStage6StoryForTests()
  _seedHydratedFirebaseProgressForTests()
  setLocale(originalLocale)
  resetRuntimeTime()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.useRealTimers()
})

const q = (id) => container.querySelector(`[data-testid="${id}"]`)
const tap = () => act(() => q('stage6-story-catcher').dispatchEvent(new Event('pointerdown', { bubbles: true })))
const advance = (ms) => act(() => { vi.advanceTimersByTime(ms) })

function clearStage(stageId, gameKey) {
  setRuntimeElapsedMs(230_000)
  act(() => {
    useGameStore.setState({ currentStageId: stageId, phase: 'playing', pauseSource: null, elapsedMs: 230_000, bossDefeated: false, escapePortalActive: true, gameKey })
    root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} />)
  })
  act(() => useGameStore.setState({ phase: 'cleared', pauseSource: null }))
}

describe('Stage 6 story cut', () => {
  it('plays after the Stage 6 exit presentation, then the previous flow continues', () => {
    clearStage('stage6', 801)
    // 결승 테이프 동안은 아직 아무 컷도 없다.
    expect(q('escape-finish-hold')).not.toBeNull()
    expect(q('stage6-story-catcher')).toBeNull()
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)

    // 1) ??? 가 외치며 싸운다. 결과창·1부 엔딩은 아직이다.
    expect(q('stage6-story-catcher').dataset.beat).toBe('fight')
    expect(q('stage6-story-speaker').textContent).toBe('???')
    expect(q('stage6-story-line').textContent).toBe('위험해! 어서 피해!')
    expect(q('stage6-story-portrait').dataset.speaker).toBe('stranger')
    expect(q('escape-success-screen')).toBeNull()
    expect(q('part1-ending-catcher')).toBeNull()
    expect(stage6StoryState.active).toBe(true)
    expect(stage6StoryState.beat).toBe('fight')

    // 2) 탭 → 학생이 뛰어 나간다(대사 상자 없음).
    tap()
    expect(q('stage6-story-catcher').dataset.beat).toBe('leave')
    expect(q('stage6-story-line')).toBeNull()
    expect(stage6StoryState.beat).toBe('leave')

    // 3) 떠난 뒤 로자리가 속으로 생각한다.
    advance(STAGE6_STORY_LEAVE_MS)
    expect(q('stage6-story-catcher').dataset.beat).toBe('thought')
    expect(q('stage6-story-speaker').textContent).toBe('로자리')
    expect(q('stage6-story-portrait').dataset.speaker).toBe('rosari')
    expect(q('stage6-story-line').textContent).toBe('(저 학생은 누구지?)')
    expect(q('stage6-story-line').dataset.thought).toBe('true')
    expect(q('stage6-story-line').style.fontStyle).toBe('italic')

    // 4) 탭 → 컷 끝, 원래 흐름(1부 엔딩 컷 → 결과창)이 그대로 이어진다.
    tap()
    expect(q('stage6-story-catcher')).toBeNull()
    expect(stage6StoryState.active).toBe(false)
    expect(q('part1-ending-catcher')).not.toBeNull()
    expect(q('escape-success-screen')).not.toBeNull()
  })

  it('skip ends the whole scene and goes straight on to the part-1 ending', () => {
    clearStage('stage6', 802)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    act(() => q('stage6-story-skip').click())
    expect(q('stage6-story-catcher')).toBeNull()
    expect(q('part1-ending-catcher')).not.toBeNull()
  })

  it('shows only once: the next Stage 6 clear goes straight to the part-1 ending', () => {
    clearStage('stage6', 803)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    act(() => q('stage6-story-skip').click())
    act(() => root.unmount())
    root = createRoot(container)
    resetStage6ClearPanelHoldLedger()
    clearStage('stage6', 804)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    expect(q('stage6-story-catcher')).toBeNull()
    expect(q('part1-ending-catcher')).not.toBeNull()
  })

  it('signed in: the scene sets progress.storyFlags.stage6Stranger (no save call of its own)', () => {
    _seedHydratedFirebaseProgressForTests({ uid: 'story-hud-user' })
    expect(readFirebasePlayerProgress().storyFlags).toEqual({})
    clearStage('stage6', 805)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    expect(q('stage6-story-catcher')).not.toBeNull()
    tap()
    advance(STAGE6_STORY_LEAVE_MS)
    tap()
    expect(readFirebasePlayerProgress().storyFlags).toEqual({ stage6Stranger: 1 })
  })

  it.each(['stage3', 'stage5'])('never plays on %s', (stageId) => {
    clearStage(stageId, 806)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    expect(q('stage6-story-catcher')).toBeNull()
  })

  it('never plays on a Stage 6 game over', () => {
    setRuntimeElapsedMs(100_000)
    act(() => {
      useGameStore.setState({ currentStageId: 'stage6', phase: 'playing', elapsedMs: 100_000, gameKey: 807 })
      root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} />)
    })
    act(() => useGameStore.setState({ phase: 'gameover' }))
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    expect(q('stage6-story-catcher')).toBeNull()
  })
})
