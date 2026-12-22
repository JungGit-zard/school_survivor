// @vitest-environment jsdom
// 2026-12-22 전체 디버그 「모드·전환」: 대사·인트로·엔딩 컷·결과창 나가기 사이에서 화면이 갇히거나 상태가 남는 버그.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import SlteraRunOverlay from './SlteraRunOverlay.jsx'
import { _resetAudioSettingsForTests, setSfxVolume } from '../lib/audioSettings.js'
import { beginBusRampageIfNeeded, runnerForMount, _resetBusRampageSceneForTests } from './BusRampageScene.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { getLocale, setLocale } from '../lib/i18n.js'
import { resetRuntimeTime, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { STAGE6_CLEAR_PANEL_HOLD_MS, resetStage6ClearPanelHoldLedger } from './useStage6ClearPanelHold.js'
import { _resetStage6StoryForTests } from '../lib/stage6StoryScene.js'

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
const mount = () => act(() => root.render(<HUD onGoToLobby={() => {}} onGoToTitle={() => {}} onOpenCoinShop={() => {}} />))
const key = (code, name) => act(() => window.dispatchEvent(new KeyboardEvent('keydown', { code, key: name })))
const tap = (id) => act(() => q(id).dispatchEvent(new Event('pointerdown', { bubbles: true })))
const state = () => useGameStore.getState()

describe('modes: dialogue and intro pauses belong to their own box', () => {
  it.each([['KeyP', 'p'], ['Escape', 'Escape']])('%s during an NPC dialogue does not run the game under a box that can never close', (code, name) => {
    mount()
    act(() => state().openStudentDialogue('dialogue.unavailable', { type: 'gold', amount: 10 }))
    key(code, name)
    expect(state().phase).toBe('paused')
    tap('student-dialogue-catcher')
    expect(q('student-dialogue-catcher')).toBeNull()
    expect(state().phase).toBe('playing')
    expect(state().goldSession).toBeGreaterThan(0)
  })

  it('P during the stage intro does not start the fight behind the intro box', () => {
    mount()
    act(() => state().startStage1Intro())
    key('KeyP', 'p')
    expect(state().phase).toBe('paused')
    expect(state().pauseSource).toBe('intro')
  })

  it('closing the intro after the run has ended does not bring the run back', () => {
    mount()
    act(() => state().startStage1Intro())
    // 휴대폰 뒤로가기: 멈춘 판을 끝내고 로비로 나가는 중(저장 대기 최대 4초)에 건너뛰기를 누른다.
    act(() => state().quitPausedRun())
    act(() => state().skipIntro())
    expect(state().introDialogue).toBeNull()
    expect(state().phase).toBe('gameover')
  })
})

describe('modes: Stage 6 ending', () => {
  it('does not replay when the player comes back to the result from the shop or ranking', () => {
    setRuntimeElapsedMs(230_000)
    act(() => useGameStore.setState({ currentStageId: 'stage6', phase: 'playing', elapsedMs: 230_000, escapePortalActive: true, gameKey: 9201 }))
    mount()
    act(() => useGameStore.setState({ phase: 'cleared', pauseSource: null }))
    act(() => { vi.advanceTimersByTime(STAGE6_CLEAR_PANEL_HOLD_MS) })
    if (q('stage6-story-skip')) act(() => q('stage6-story-skip').click())
    expect(q('part1-ending-catcher')).not.toBeNull()
    act(() => q('part1-ending-skip').click())
    expect(q('part1-ending-catcher')).toBeNull()
    // 상점·랭킹·미션 화면으로 갔다 오면 HUD가 다시 마운트된다.
    act(() => root.unmount())
    root = createRoot(container)
    mount()
    expect(q('escape-success-screen')).not.toBeNull()
    expect(q('stage6-story-catcher')).toBeNull()
    expect(q('part1-ending-catcher')).toBeNull()
  })
})

describe('modes: leaving while "next stage" is still saving', () => {
  it('a run the player already left does not start the next stage behind the lobby', async () => {
    act(() => state().resetGame('stage1'))
    act(() => useGameStore.setState({ bossDefeated: true }))
    act(() => state().clearStage())
    let release
    useGameStore.setState({ flushProgressBeforeTransition: () => new Promise((resolve) => { release = resolve }) })
    const key0 = state().gameKey
    const pending = state().continueToNextStage()
    // 저장이 느려 반응이 없자 로비로 나간다(ReadyGameApp.leaveGameplay의 첫 일).
    state().finishRankingRun('end')
    release(true)
    expect(await pending).toBe(false)
    expect(state().gameKey).toBe(key0)
    expect(state().phase).toBe('cleared')
  })
})

describe('modes: Sltera racer', () => {
  it('follows the game sound-effect volume (muted game = silent racer)', () => {
    setSfxVolume(0)
    act(() => root.render(<SlteraRunOverlay onExit={() => {}} src="about:blank" />))
    const setVolume = vi.fn()
    q('sltera-run-frame').contentWindow.SlteraAudio = { setVolume }
    act(() => q('sltera-run-frame').dispatchEvent(new Event('load')))
    expect(setVolume).toHaveBeenLastCalledWith(0)
    _resetAudioSettingsForTests()
  })
})

describe('modes: bus round opened twice from the test page', () => {
  it('the second round gets a fresh simulation', () => {
    _resetBusRampageSceneForTests()
    const hooks = { resetPool() {}, resetFlights() {}, startAudio() {} }
    expect(state().startQaBusRampage()).toBe(true)
    const first = runnerForMount(state().gameKey)
    beginBusRampageIfNeeded(first, state().busRampage, state().gameKey, hooks)
    first.sim.done = true
    first.finished = true
    state().finishBusRampage()
    expect(state().startQaBusRampage()).toBe(true)
    expect(runnerForMount(state().gameKey)).not.toBe(first)
    _resetBusRampageSceneForTests()
  })
})
