// @vitest-environment jsdom
// Stage 6 탈출 뒤 스토리 컷(Terry 2026-12-07, 구출 장면 12-09): 결승 테이프 → 좀비가 로자리를 둘러쌈 →
// 덮침 + 로자리 「아아악!!!」 → RC카 펑 → 카메라가 학생에게 → ??? 「위험해! 어서 피해!」 돌진·소탕 → 「괜찮아?」 →
// 학생이 떠남 → 로자리 생각 (저 학생은 누구지?) → 원래 흐름(1부 엔딩 컷 → 결과창). 플레이어마다 한 번만.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests, readFirebasePlayerProgress, setCloudProgressUser } from '../lib/firebaseProgress.js'
import { getLocale, setLocale } from '../lib/i18n.js'
import { PROJECT_MASTER_EMAIL } from '../lib/projectAdmin.js'
import { resetRuntimeTime, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { STAGE6_CLEAR_PANEL_HOLD_MS, resetStage6ClearPanelHoldLedger } from './useStage6ClearPanelHold.js'
import { STAGE6_STORY_BEAT_START_MS as B, STAGE6_STORY_LEAVE_MS, _resetStage6StoryForTests, stage6StoryCamera, stage6StoryState } from '../lib/stage6StoryScene.js'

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

    // 1) 좀비가 로자리를 둘러싸고 조여 온다(대사 없음). 결과창·1부 엔딩은 아직이다.
    expect(q('stage6-story-catcher').dataset.beat).toBe('threat')
    expect(q('stage6-story-line')).toBeNull()
    expect(q('escape-success-screen')).toBeNull()
    expect(q('part1-ending-catcher')).toBeNull()
    expect(stage6StoryState.active).toBe(true)
    expect(stage6StoryState.beat).toBe('threat')

    // 2) 한 마리가 덮친다 — 로자리 「아아악!!!」(말, 속생각 아님).
    advance(B.scream - B.threat)
    expect(q('stage6-story-catcher').dataset.beat).toBe('scream')
    expect(q('stage6-story-speaker').textContent).toBe('로자리')
    expect(q('stage6-story-portrait').dataset.speaker).toBe('rosari')
    expect(q('stage6-story-line').textContent).toBe('아아악!!!')
    expect(q('stage6-story-line').dataset.thought).toBeUndefined()

    // 3) 펑 뒤 카메라가 학생에게 미끄러진다(대사 없음).
    advance(B.reveal - B.scream)
    expect(q('stage6-story-catcher').dataset.beat).toBe('reveal')
    expect(q('stage6-story-line')).toBeNull()

    // 4) ??? 가 외치며 달려 들어온다.
    advance(B.rush - B.reveal)
    expect(q('stage6-story-catcher').dataset.beat).toBe('rush')
    expect(q('stage6-story-speaker').textContent).toBe('???')
    expect(q('stage6-story-line').textContent).toBe('위험해! 어서 피해!')
    expect(q('stage6-story-portrait').dataset.speaker).toBe('stranger')

    // 5) 다 쓰러뜨리고 로자리를 돌아본다 — 「괜찮아?」(탭 대기).
    advance(B.ask - B.rush)
    expect(q('stage6-story-catcher').dataset.beat).toBe('ask')
    expect(q('stage6-story-speaker').textContent).toBe('???')
    expect(q('stage6-story-line').textContent).toBe('괜찮아?')
    advance(10_000)
    expect(q('stage6-story-catcher').dataset.beat).toBe('ask')

    // 6) 탭 → 학생이 뛰어 나간다(대사 상자 없음).
    tap()
    expect(q('stage6-story-catcher').dataset.beat).toBe('leave')
    expect(q('stage6-story-line')).toBeNull()
    expect(stage6StoryState.beat).toBe('leave')

    // 7) 떠난 뒤 로자리가 속으로 생각한다.
    advance(STAGE6_STORY_LEAVE_MS)
    expect(q('stage6-story-catcher').dataset.beat).toBe('thought')
    expect(q('stage6-story-speaker').textContent).toBe('로자리')
    expect(q('stage6-story-portrait').dataset.speaker).toBe('rosari')
    expect(q('stage6-story-line').textContent).toBe('(저 학생은 누구지?)')
    expect(q('stage6-story-line').dataset.thought).toBe('true')
    expect(q('stage6-story-line').style.fontStyle).toBe('italic')

    // 8) 탭 → 컷 끝, 카메라는 일반 추적 그대로, 원래 흐름(1부 엔딩 컷 → 결과창)이 이어진다.
    tap()
    expect(q('stage6-story-catcher')).toBeNull()
    expect(stage6StoryState.active).toBe(false)
    expect(stage6StoryCamera).toEqual({ x: 0, z: 0 })
    expect(q('part1-ending-catcher')).not.toBeNull()
    expect(q('escape-success-screen')).not.toBeNull()
  })

  it('a tap during the fight jumps straight to 「괜찮아?」', () => {
    clearStage('stage6', 809)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    expect(q('stage6-story-catcher').dataset.beat).toBe('threat')
    tap()
    expect(q('stage6-story-catcher').dataset.beat).toBe('ask')
    expect(q('stage6-story-line').textContent).toBe('괜찮아?')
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

  it('signed in: the scene sets progress.storyFlags.stage6Rescue (no save call of its own)', () => {
    _seedHydratedFirebaseProgressForTests({ uid: 'story-hud-user' })
    expect(readFirebasePlayerProgress().storyFlags).toEqual({})
    clearStage('stage6', 805)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    expect(q('stage6-story-catcher')).not.toBeNull()
    tap()
    tap()
    advance(STAGE6_STORY_LEAVE_MS)
    tap()
    expect(readFirebasePlayerProgress().storyFlags).toEqual({ stage6Rescue: 1 })
  })

  // Terry 12-09 "무조건 나는 계속 봐야돼": 최고관리자는 클리어마다 보고, 건너뛰기로 언제든 끝낼 수 있다.
  it('project master: plays on every Stage 6 clear even with the flag set, and skip still ends it', () => {
    const master = { uid: 'story-hud-master', email: PROJECT_MASTER_EMAIL, emailVerified: true, providerIds: ['google.com'] }
    _seedHydratedFirebaseProgressForTests({ uid: master.uid })
    useAuthStore.setState({ user: master, status: 'signedIn' })
    for (const gameKey of [811, 812]) {
      resetStage6ClearPanelHoldLedger()
      clearStage('stage6', gameKey)
      advance(STAGE6_CLEAR_PANEL_HOLD_MS)
      expect(q('stage6-story-catcher'), `clear ${gameKey}`).not.toBeNull()
      act(() => q('stage6-story-skip').click())
      expect(q('stage6-story-catcher')).toBeNull()
      expect(q('part1-ending-catcher')).not.toBeNull()
      act(() => root.unmount())
      root = createRoot(container)
    }
    expect(readFirebasePlayerProgress().storyFlags).toEqual({ stage6Rescue: 1 })
  })

  it('a non-master signed-in player with the flag set does not see it again', () => {
    _seedHydratedFirebaseProgressForTests({ uid: 'story-hud-plain' })
    useAuthStore.setState({ user: { uid: 'story-hud-plain', email: 'someone@example.com', emailVerified: true, providerIds: ['google.com'] }, status: 'signedIn' })
    clearStage('stage6', 821)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    act(() => q('stage6-story-skip').click())
    act(() => root.unmount())
    root = createRoot(container)
    resetStage6ClearPanelHoldLedger()
    clearStage('stage6', 822)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    expect(q('stage6-story-catcher')).toBeNull()
    expect(q('part1-ending-catcher')).not.toBeNull()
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

  // 2026-12-09 "어떤식으로든 화면에 나타나야돼": 클리어 경로마다 처음 한 번은 반드시 나온다.
  it('clear without the finish-tape hold (no portal flag / reduced motion): the scene opens at once', () => {
    setRuntimeElapsedMs(230_000)
    act(() => {
      useGameStore.setState({ currentStageId: 'stage6', phase: 'playing', pauseSource: null, elapsedMs: 230_000, escapePortalActive: false, gameKey: 810 })
      root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} />)
    })
    act(() => useGameStore.setState({ phase: 'cleared', pauseSource: null }))
    expect(q('stage6-story-catcher')).not.toBeNull()
    expect(q('part1-ending-catcher')).toBeNull()
  })

  it('signed in, progress still loading at the clear moment: the scene plays', () => {
    setCloudProgressUser({ uid: 'story-late-user' })
    useAuthStore.setState({ user: { uid: 'story-late-user' }, status: 'signedIn' })
    clearStage('stage6', 811)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    expect(q('stage6-story-catcher')).not.toBeNull()
  })

  it('a guest who watched it, then signs in to an account that never saw it: plays again for that account', () => {
    clearStage('stage6', 812)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    act(() => q('stage6-story-skip').click())
    act(() => root.unmount())
    root = createRoot(container)
    resetStage6ClearPanelHoldLedger()
    _seedHydratedFirebaseProgressForTests({ uid: 'story-new-account' })
    clearStage('stage6', 813)
    advance(STAGE6_CLEAR_PANEL_HOLD_MS)
    expect(q('stage6-story-catcher')).not.toBeNull()
  })
})
