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

  // Terry 12-02 "결과화면에서 단추크기 3배": 결과창 아이콘만 14→42px, 한 줄(가로)로 숫자와 나란히.
  it.each([
    ['escape', () => useGameStore.getState().clearStage()],
    ['gameover', () => useGameStore.getState().killPlayer('zombie')],
  ])('draws the %s result button icon at 3x (42px) beside the count in one row', (_name, finish) => {
    act(() => finish())
    act(() => useGameStore.setState({ runButtons: 7 }))
    act(() => root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} showGameoverResultImmediately />))
    const line = container.querySelector('[data-testid="result-buttons"]')
    expect(line).not.toBeNull()
    const icon = line.querySelector('[data-button-currency-icon]')
    expect(icon.getAttribute('width')).toBe('42')
    expect(icon.getAttribute('height')).toBe('42')
    expect(line.style.display).toBe('flex')
    expect(line.style.flexDirection).toBe('row')
    expect(line.style.alignItems).toBe('center')
    expect(line.textContent).toBe('단추 +7')
  })

  it('keeps the in-run HUD button icon at its original 12px', () => {
    render()
    act(() => useGameStore.setState({ runButtons: 2 }))
    expect(counter().querySelector('[data-button-currency-icon]').getAttribute('width')).toBe('12')
  })

  it('shows no button line when none were collected', () => {
    act(() => useGameStore.getState().clearStage())
    act(() => useGameStore.setState({ runButtons: 0 }))
    render()
    expect(container.querySelector('[data-testid="escape-success-screen"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="result-buttons"]')).toBeNull()
  })
})
