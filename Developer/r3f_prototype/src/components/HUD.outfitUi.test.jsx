// @vitest-environment jsdom
// Outfit UI inside the HUD: escape result "new outfit" card, pause-menu outfit line, and the
// HP number rounding up (outfit damage multipliers leave fractional HP, R-9).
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
  useGameStore.setState({ phase: 'playing', elapsedMs: 240_000 })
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

describe('escape result outfit unlock card', () => {
  it('shows a "new outfit" card once a guest Stage 1 escape unlocks the winter uniform', () => {
    act(() => useGameStore.getState().clearStage())
    render()
    expect(useGameStore.getState().newlyUnlockedOutfitIds).toEqual(['winter'])
    const card = container.querySelector('[data-testid="outfit-unlock-card"]')
    expect(card).not.toBeNull()
    expect(card.textContent).toContain('새 옷을 얻었다!')
    expect(card.querySelector('[data-outfit-unlocked="winter"]').textContent).toContain('동복')
    expect(card.querySelector('[data-outfit-icon="winter"]')).not.toBeNull()
    expect(card.textContent).toContain('받는 피해 -8%')
    expect(card.textContent).toContain('이동속도 -4%')
    expect(card.textContent).toContain('로자리의 방 옷장에서 갈아입을 수 있어요')
  })

  it('renders in English and Japanese too', () => {
    act(() => useGameStore.getState().clearStage())
    setLocale('en')
    render()
    expect(container.querySelector('[data-testid="outfit-unlock-card"]').textContent).toContain('You got a new outfit!Winter Uniform')
    act(() => setLocale('ja'))
    expect(container.querySelector('[data-testid="outfit-unlock-card"]').textContent).toContain('新しい服を手に入れた！冬服')
  })

  it('shows no card when nothing new was unlocked', () => {
    act(() => useGameStore.getState().clearStage())
    act(() => useGameStore.setState({ newlyUnlockedOutfitIds: Object.freeze([]) }))
    render()
    expect(container.querySelector('[data-testid="escape-success-screen"]')).not.toBeNull()
    expect(container.querySelector('[data-testid="outfit-unlock-card"]')).toBeNull()
  })
})

describe('escape result "방에서 입어보기" button', () => {
  it('a signed-in player goes straight to the room', () => {
    act(() => useGameStore.getState().clearStage())
    useAuthStore.setState({ user: { uid: 'u1' }, status: 'signedIn' })
    const onOpenRosariRoom = vi.fn()
    act(() => root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} onOpenRosariRoom={onOpenRosariRoom} />))
    const button = container.querySelector('[data-testid="outfit-unlock-try-on"]')
    expect(button.textContent).toBe('방에서 입어 보기')
    expect(parseInt(button.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    act(() => button.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(onOpenRosariRoom).toHaveBeenCalledTimes(1)
    expect(container.querySelector('[data-testid="rosari-room-signin-popup"]')).toBeNull()
  })

  it('a guest gets the same sign-in popup as the lobby room button, and the run is not left', () => {
    act(() => useGameStore.getState().clearStage())
    const onOpenRosariRoom = vi.fn()
    const back = vi.spyOn(window.history, 'back')
    act(() => root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} onOpenRosariRoom={onOpenRosariRoom} />))
    act(() => container.querySelector('[data-testid="outfit-unlock-try-on"]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(onOpenRosariRoom).not.toHaveBeenCalled()
    expect(container.querySelector('[data-testid="rosari-room-signin-popup"]')).not.toBeNull()
    act(() => container.querySelector('[data-testid="rosari-room-signin-cancel"]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(container.querySelector('[data-testid="rosari-room-signin-popup"]')).toBeNull()
    expect(back).not.toHaveBeenCalled()
    back.mockRestore()
  })

  it('no notice (and no button) after a game over that unlocked nothing', () => {
    act(() => useGameStore.getState().killPlayer?.())
    if (useGameStore.getState().phase !== 'gameover') act(() => useGameStore.setState({ phase: 'gameover' }))
    act(() => root.render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} onOpenRosariRoom={() => {}} />))
    expect(useGameStore.getState().newlyUnlockedOutfitIds ?? []).toEqual([])
    expect(container.querySelector('[data-testid="outfit-unlock-card"]')).toBeNull()
    expect(container.querySelector('[data-testid="outfit-unlock-try-on"]')).toBeNull()
  })
})

describe('pause menu outfit line', () => {
  it('shows the outfit this run uses and its upside / downside', () => {
    useGameStore.setState({ phase: 'paused', pauseSource: 'manual', runOutfitId: 'gym' })
    render()
    expect(container.querySelector('[data-testid="pause-outfit-line"]').textContent).toBe('입은 옷: 체육복 (이동속도 +6% / 최대 체력 -12)')
  })

  it('says "no effect" for the school uniform', () => {
    useGameStore.setState({ phase: 'paused', pauseSource: 'manual', runOutfitId: 'default' })
    render()
    expect(container.querySelector('[data-testid="pause-outfit-line"]').textContent).toBe('입은 옷: 학교 교복 (능력 없음)')
  })
})

describe('HP number', () => {
  it('rounds fractional HP up so a living player never reads 0', () => {
    const player = useGameStore.getState().player
    useGameStore.setState({ player: { ...player, hp: 0.36, maxHp: 100 } })
    render()
    expect(container.textContent).toContain('1/100')
    act(() => useGameStore.setState({ player: { ...player, hp: 92.64, maxHp: 100 } }))
    expect(container.textContent).toContain('93/100')
    expect(container.textContent).not.toContain('92.64')
  })
})
