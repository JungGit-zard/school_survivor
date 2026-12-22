// @vitest-environment jsdom
// 2026-12-22 전체 UI 디버깅(uimini)에서 브라우저로 재현한 버그의 회귀 테스트.
// 동작(Escape·구매 잠금·번역 이름)은 실제 화면을 그려 확인한다. jsdom은 배치를 계산하지 않으므로
// 「layout」 묶음은 그려진 요소의 스타일 값까지만 본다 — 실제 폭·줄바꿈은 브라우저에서 재야 한다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocale } from '../lib/i18n.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { useGameStore } from '../store/useGameStore.js'
import CoinShop from './CoinShop.jsx'
import HUD from './HUD.jsx'
import Lobby from './Lobby.jsx'
import LobbySettingsModal from './LobbySettingsModal.jsx'
import MissionCenter from './MissionCenter.jsx'
import StageRanking from './StageRanking.jsx'
import UserRanking from './UserRanking.jsx'
import WeaponModal from './WeaponModal.jsx'

vi.mock('../lib/sfxRegistry.js', () => ({ playSfx: vi.fn() }))
vi.mock('./LobbyBgm.jsx', () => ({ default: () => null }))
vi.mock('./LobbyBoss.jsx', () => ({ default: () => <div /> }))
vi.mock('./StageLock.jsx', () => ({ default: () => null, StageLockPreview: () => null }))
vi.mock('./gameCanvasLoader.js', () => ({ preloadGameCanvasChunk: vi.fn(async () => {}) }))
vi.mock('../lib/stageEntryPreload.js', () => ({ preloadStageEntryAssets: vi.fn() }))
vi.mock('../lib/guestRankingIdentity.js', () => ({
  getGuestRankingNickname: () => '',
  getGuestRankingNicknameForUid: () => '',
  getRankingUser: vi.fn(async (user) => user ?? { uid: 'ui-guest', isAnonymous: true }),
  getGuestRankingClient: vi.fn(async () => { throw new Error('no network in UI test') }),
  saveGuestRankingNickname: vi.fn(async (nickname) => ({ ok: true, nickname })),
}))
vi.mock('../lib/firebaseRanking.js', async (importOriginal) => ({
  ...(await importOriginal()),
  isFirebaseRankingConfigured: vi.fn(() => false),
  subscribeGlobalRanking: vi.fn(() => vi.fn()),
  subscribeStageRanking: vi.fn(() => vi.fn()),
  fetchStageRanking: vi.fn(async () => []),
  fetchMyRankingEntry: vi.fn(async () => null),
  fetchMyStageBests: vi.fn(async () => ({})),
}))

let root
let host
let gameState

async function render(element) {
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
  await act(async () => root.render(element))
}
const $$ = (selector) => [...host.querySelectorAll(selector)]
const buttonNamed = (text) => $$('button').find((button) => button.textContent.includes(text))
const press = (init = {}) => act(async () => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true, ...init }))
})

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  gameState = useGameStore.getState()
  _resetFirebaseProgressForTests()
  useAuthStore.setState({ user: null, status: 'signedOut' })
})

afterEach(() => {
  if (root) act(() => root.unmount())
  host?.remove()
  root = null
  host = null
  useGameStore.setState(gameState, true)
  _seedHydratedFirebaseProgressForTests()
  setLocale('ko')
  vi.unstubAllGlobals()
})

describe('Escape closes the lobby-side screens', () => {
  it.each([
    ['weapon list', (close) => <WeaponModal onClose={close} />],
    ['coin shop', (close) => <CoinShop onBack={close} />],
    ['mission center', (close) => <MissionCenter onBack={close} />],
    ['global ranking', (close) => <UserRanking onBack={close} />],
    ['stage ranking', (close) => <StageRanking onBack={close} />],
  ])('%s: one press closes once, a held key does not repeat', async (_name, element) => {
    const close = vi.fn()
    await render(element(close))
    await press({ repeat: true })
    expect(close).not.toHaveBeenCalled()
    await press()
    expect(close).toHaveBeenCalledTimes(1)
  })
})

describe('coin shop purchases', () => {
  const buyLabels = () => $$('.shop-card-price > button').map((button) => [button.textContent, button.disabled])

  it('a guest with coins sees locked buttons and the reason on both tabs', async () => {
    useGameStore.setState({ goldTotal: 9999 })
    await render(<CoinShop onBack={() => {}} />)
    expect(host.textContent).toContain('로그인하면 살 수 있어요')
    expect(buyLabels().length).toBeGreaterThan(0)
    expect(buyLabels().every(([label, disabled]) => label === '로그인 필요' && disabled)).toBe(true)

    await act(async () => buttonNamed('무기 강화').click())
    expect(host.textContent).toContain('로그인 필요')
    expect($$('button').some((button) => button.textContent === '강화' && !button.disabled)).toBe(false)
  })

  it('a signed-in player still gets working buy buttons and no notice', async () => {
    _seedHydratedFirebaseProgressForTests()
    useAuthStore.setState({ user: { uid: 'shop-user' } })
    useGameStore.setState({ goldTotal: 9999 })
    await render(<CoinShop onBack={() => {}} />)
    expect(host.textContent).not.toContain('로그인')
    expect(buyLabels().some(([label, disabled]) => label === '구매' && !disabled)).toBe(true)
  })
})

describe('lobby', () => {
  it('names the menu button in the chosen language', async () => {
    setLocale('en')
    await render(<Lobby />)
    expect(host.querySelector('[data-testid="lobby-menu-button"]').getAttribute('aria-label')).toBe('Menu')
  })

  it('keeps the PLAYER label inside its column', async () => {
    await render(<Lobby />)
    const label = host.querySelector('.lobby-profile-block span')
    expect([label.style.overflow, label.style.textOverflow, label.style.whiteSpace]).toEqual(['hidden', 'ellipsis', 'nowrap'])
  })
})

describe('layout (rendered style values only)', () => {
  const minSide = (button) => Number.parseFloat(button.style.minHeight)

  it('Japanese hero title is bounded by its column', async () => {
    setLocale('ja')
    await render(<Lobby />)
    const overlay = host.querySelector('section[data-hero="true"] [data-testid="stage-card-preview-overlay"]')
    expect(overlay.style.gridTemplateColumns).toBe('minmax(0, 1fr)')
  })

  it('Japanese result buttons never wrap', async () => {
    setLocale('ja')
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'playing' })
    act(() => useGameStore.getState().killPlayer('zombie'))
    await render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} showGameoverResultImmediately />)
    const shop = buttonNamed('コインショップ')
    expect(shop.style.whiteSpace).toBe('nowrap')
    expect(shop.style.paddingLeft).toBe('6px')
  })

  it('quest bag close button is 44px', async () => {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'playing' })
    act(() => useGameStore.getState().toggleQuestInventory())
    await render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} />)
    const close = $$('button').find((button) => button.textContent === '×')
    expect(minSide(close)).toBeGreaterThanOrEqual(44)
    expect(Number.parseFloat(close.style.width)).toBeGreaterThanOrEqual(44)
  })

  it('settings choice buttons are 44px and their group may wrap', async () => {
    await render(<LobbySettingsModal onClose={() => {}} />)
    const choices = $$('[role="group"] button')
    expect(choices.length).toBeGreaterThanOrEqual(6)
    for (const button of choices) {
      expect(minSide(button)).toBeGreaterThanOrEqual(44)
      expect(button.parentElement.style.flexWrap).toBe('wrap')
    }
  })

  it.each([
    ['coin shop', <CoinShop onBack={() => {}} />],
    ['global ranking', <UserRanking onBack={() => {}} />],
    ['stage ranking', <StageRanking onBack={() => {}} />],
  ])('%s leaves room for the notch', (_name, element) => {
    expect(renderToStaticMarkup(element)).toMatch(/padding:calc\(\d+px \+ env\(safe-area-inset-top/)
  })

  it.each([
    ['global ranking', <UserRanking onBack={() => {}} />, 'h1'],
    ['stage ranking', <StageRanking onBack={() => {}} />, 'h1'],
    ['coin shop', <CoinShop onBack={() => {}} />, '.coinshop-title'],
  ])('%s: unspaced Japanese title steps down, Korean keeps its size', async (_name, element, selector) => {
    await render(element)
    const korean = Number.parseFloat(host.querySelector(selector).style.fontSize)
    await act(async () => setLocale('ja'))
    const japanese = Number.parseFloat(host.querySelector(selector).style.fontSize)
    expect(korean).toBeGreaterThanOrEqual(25)
    expect(japanese).toBeLessThanOrEqual(20)
  })

  it('ranking tabs shrink together in Japanese only', async () => {
    await render(<UserRanking onBack={() => {}} />)
    const sizes = () => $$('[role="group"] button').map((button) => button.style.fontSize)
    expect(sizes()).toEqual(['14px', '14px', '14px'])
    await act(async () => setLocale('en'))
    expect(sizes()).toEqual(['14px', '14px', '14px'])
    await act(async () => setLocale('ja'))
    expect(sizes()).toEqual(['12px', '12px', '12px'])
  })
})
