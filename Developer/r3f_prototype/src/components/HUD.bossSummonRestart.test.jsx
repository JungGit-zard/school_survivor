// @vitest-environment jsdom
// 보스 소환 경고 줄(스5 교무회의 소집 · 스6 운동장 10바퀴)이 지난 판에서 새지 않는지 본다(2026-12-25).
// HUD는 다시 시작해도 마운트가 유지돼 지난 판의 경고 시각을 기억한다 → 새 판이 같은 시각에 닿으면 부르지도 않은 소환 줄이 떴다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { _resetStage6StoryForTests, markStage6StorySeen } from '../lib/stage6StoryScene.js'
import { getLocale, setLocale } from '../lib/i18n.js'
import { clearExpansionAttacks } from '../lib/expansionAttackRuntime.js'
import { publishBossSummonWarning } from '../lib/expansionBossSummons.js'
import { resetRuntimeTime, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'

let root, container, originalState, originalLocale
beforeEach(() => {
  _resetStage6StoryForTests()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  originalState = useGameStore.getState()
  originalLocale = getLocale()
  setLocale('ko')
  _resetFirebaseProgressForTests()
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
  clearExpansionAttacks()
  useGameStore.setState(originalState, true)
  _seedHydratedFirebaseProgressForTests()
  setLocale(originalLocale)
  resetRuntimeTime()
  vi.unstubAllGlobals()
})

describe('다시 시작한 판의 보스 소환 경고 줄', () => {
  it.each([
    ['stage5', 'B10', '[data-testid="stage5-call-guide"][data-kind="bossSummon"]'],
    ['stage6', 'B05', '[data-testid="stage6-track-summon"]'],
  ])('%s: 지난 판의 경고는 같은 시각에 다시 뜨지 않고, 새 판의 진짜 경고는 뜬다', (stageId, boss, selector) => {
    const cue = () => container.querySelector(selector)
    const gameKey = () => useGameStore.getState().gameKey
    const at = (elapsedMs) => {
      setRuntimeElapsedMs(elapsedMs)
      act(() => useGameStore.setState({ phase: 'playing', elapsedMs }))
    }
    useGameStore.setState({ currentStageId: stageId, phase: 'playing', bossSpawned: true, matildaSpawned: false })
    act(() => root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} />))
    at(160_900)
    publishBossSummonWarning(gameKey(), boss)
    at(161_000)
    expect(cue()).not.toBeNull()

    // 죽고 「다시 하기」: 새 gameKey. Game.jsx가 판이 바뀔 때 clearExpansionAttacks를 부른다(Game.jsx의 [gameKey, currentStageId] 효과).
    const firstRun = gameKey()
    act(() => useGameStore.setState({ phase: 'gameover' }))
    act(() => { expect(useGameStore.getState().restartCurrentStage()).not.toBe(false) })
    act(() => clearExpansionAttacks())
    expect(gameKey()).not.toBe(firstRun)
    expect(useGameStore.getState().currentStageId).toBe(stageId)
    at(20_000)
    expect(cue()).toBeNull()
    at(161_300)
    expect(cue()).toBeNull()

    publishBossSummonWarning(gameKey(), boss)
    at(161_400)
    expect(cue()).not.toBeNull()
  })
})
