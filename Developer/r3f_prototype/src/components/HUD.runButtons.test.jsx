// @vitest-environment jsdom
// 단추(의상 화폐) HUD 카운터 + 결과창 한 줄. 0이면 아무것도 보이지 않는다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import HUD from './HUD.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { _resetGuestOutfitUnlocksForTests } from '../lib/outfitUnlocks.js'
import { getLocale, setLocale } from '../lib/i18n.js'

let root, container, originalState, originalLocale
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  originalState = useGameStore.getState()
  originalLocale = getLocale()
  setLocale('ko')
  _resetFirebaseProgressForTests()
  _resetGuestOutfitUnlocksForTests()
  useAuthStore.setState({ user: null, status: 'signedOut' })
  useGameStore.getState().resetGame('stage1')
  useGameStore.setState({ phase: 'playing', elapsedMs: 60_000 })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
  useGameStore.setState(originalState, true)
  _resetGuestOutfitUnlocksForTests()
  _seedHydratedFirebaseProgressForTests()
  setLocale(originalLocale)
  vi.unstubAllGlobals()
})

const render = () => act(() => root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} />))
const counter = () => container.querySelector('[data-testid="run-buttons"]')

describe('in-run button counter', () => {
  it('is hidden while no button was picked up', () => {
    expect(useGameStore.getState().runButtons).toBe(0)
    render()
    expect(container.querySelector('[data-testid="gold-chip"]')).not.toBeNull()
    expect(counter()).toBeNull()
  })

  it('appears inside the gold chip after a pickup and re-pulses on each pickup', () => {
    render()
    act(() => useGameStore.setState({ runButtons: 1 }))
    const first = counter()
    expect(first).not.toBeNull()
    expect(container.querySelector('[data-testid="gold-chip"]').contains(first)).toBe(true)
    expect(first.textContent).toBe('1')
    expect(first.getAttribute('aria-label')).toBe('이번 판 단추 1개')
    expect(first.style.animation).toContain('hudButtonPulse')
    expect(first.style.pointerEvents === '' || first.style.pointerEvents === 'none').toBe(true)
    act(() => useGameStore.setState({ runButtons: 2 }))
    // 새 key → 새 노드 → CSS 펄스가 다시 돈다.
    expect(counter()).not.toBe(first)
    expect(counter().textContent).toBe('2')
  })
})

describe('result screen button line', () => {
  it('shows "단추 +n" on the escape result when buttons were collected', () => {
    act(() => useGameStore.getState().clearStage())
    act(() => useGameStore.setState({ runButtons: 3 }))
    render()
    expect(container.querySelector('[data-testid="result-buttons"]').textContent).toBe('단추 +3')
  })

  it('shows no button line when none were collected', () => {
    act(() => useGameStore.getState().clearStage())
    act(() => useGameStore.setState({ runButtons: 0 }))
    render()
    expect(container.querySelector('[data-testid="escape-success-screen"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="result-buttons"]')).toBeNull()
  })
})
