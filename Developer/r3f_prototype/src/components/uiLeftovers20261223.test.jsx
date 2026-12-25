// @vitest-environment jsdom
// 2026-12-23 남은 UI 문제(LEFTOVERS U1~U8) 회귀 테스트. 화면을 실제로 그려 동작을 본다.
// jsdom은 배치를 계산하지 않는다: 폭·줄바꿈(U1·U6)·높이(U7)는 스타일 값까지만 보고 실제 크기는 브라우저에서 쟀다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLocale, t } from '../lib/i18n.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests, setCloudProgressUser } from '../lib/firebaseProgress.js'
import { useAuthStore } from '../store/useAuthStore.js'
import { useGameStore } from '../store/useGameStore.js'
import CoinShop from './CoinShop.jsx'
import HUD from './HUD.jsx'
import Lobby from './Lobby.jsx'
import LobbySettingsModal from './LobbySettingsModal.jsx'
import RosariRoomSignInPopup from './RosariRoomSignInPopup.jsx'
import RosariWardrobeBody from './RosariWardrobePanel.jsx'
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
}))

const USER = { uid: 'left-u' }
let root, host, gameState, authState
const $ = (selector) => host.querySelector(selector)
const $$ = (selector) => [...host.querySelectorAll(selector)]
const buttonNamed = (text) => $$('button').find((button) => button.textContent.includes(text))
async function render(element) {
  await act(async () => root.render(element))
}

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  gameState = useGameStore.getState()
  authState = useAuthStore.getState()
  setLocale('ko')
  _resetFirebaseProgressForTests()
  useAuthStore.setState({ user: null, status: 'signedOut', progressStatus: 'idle' })
  host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useGameStore.setState(gameState, true)
  useAuthStore.setState(authState, true)
  _seedHydratedFirebaseProgressForTests()
  setLocale('ko')
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

// 로그인은 됐는데 계정 진행도가 아직 없는 상태('loading' | 'error').
function signInWithoutProgress(progressStatus) {
  setCloudProgressUser(USER)
  useAuthStore.setState({ user: USER, status: 'signedIn', progressStatus })
}
function finishLoadingProgress() {
  _seedHydratedFirebaseProgressForTests(USER)
  useAuthStore.setState({ progressStatus: 'ready' })
}

it('U1: a phone-width lobby gives the player name a line of its own', async () => {
  await render(<Lobby />)
  expect($('header').style.containerName).toBe('lobby-status')
  expect($('header').style.containerType).toBe('inline-size')
  const css = document.getElementById('lobby-keyframes').textContent
  const rule = css.match(/@container lobby-status \(min-width: (\d+)px\) and \(max-width: (\d+)px\)\{([\s\S]*?)\n {6}\}/)
  expect(rule).not.toBeNull()
  // 320~480px 폰은 모두 이 규칙 안, 가로로 든 폰(219px 칸)은 원래 규칙 그대로.
  expect(Number(rule[1])).toBeGreaterThan(219)
  expect(Number(rule[1])).toBeLessThanOrEqual(320)
  expect(Number(rule[2])).toBeGreaterThanOrEqual(480)
  expect(rule[3]).toMatch(/\.lobby-profile-block\{ flex: 1 0 100% !important/)
})

describe('U2: "next stage" when the save before it does not go through', () => {
  const next = () => $('[data-testid="escape-continue-next-stage"]')
  const alerts = () => $$('[role="alert"]').map((node) => node.textContent)
  async function clearStage1() {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'playing', elapsedMs: 240_000, bossDefeated: true })
    act(() => { useGameStore.getState().clearStage() })
    await render(<HUD onGoToLobby={() => {}} onGoToTitle={() => {}} onOpenCoinShop={() => {}} />)
  }

  it('says why nothing happened, keeps the button, and moves on once saving works', async () => {
    signInWithoutProgress('error')
    await clearStage1()
    expect(alerts()).toEqual([])
    await act(async () => next().click())
    expect(useGameStore.getState()).toMatchObject({ phase: 'cleared', currentStageId: 'stage1' })
    expect(alerts()).toEqual([t('persistence.saveFailed')])
    expect(next().disabled).toBe(false)

    useGameStore.setState({ flushProgressBeforeTransition: async () => true })
    await act(async () => next().click())
    expect(useGameStore.getState()).toMatchObject({ phase: 'playing', currentStageId: 'stage2' })
    // 다음 스테이지 결과창에 지난번 문구가 남아 있지 않는다.
    act(() => useGameStore.setState({ elapsedMs: 240_000, bossDefeated: true }))
    act(() => { useGameStore.getState().clearStage() })
    expect(next()).not.toBeNull()
    expect(alerts()).toEqual([])
  })

  it('offline the save never answers: the message comes after a short wait', async () => {
    await clearStage1()
    vi.useFakeTimers()
    let answer
    useGameStore.setState({ flushProgressBeforeTransition: () => new Promise((resolve) => { answer = resolve }) })
    await act(async () => next().click())
    expect(alerts()).toEqual([])
    await act(async () => { vi.advanceTimersByTime(4000) })
    expect(alerts()).toEqual([t('persistence.saveFailed')])
    expect(next().disabled).toBe(false)
    // 기다리던 저장이 뒤늦게 되면 원래대로 넘어간다.
    await act(async () => answer(true))
    expect(useGameStore.getState()).toMatchObject({ phase: 'playing', currentStageId: 'stage2' })
  })
})

describe('U3: buying while signed in but before the account progress is here', () => {
  const buyButtons = () => $$('.shop-card-price > button')

  it.each(['passive', 'weapon'])('coin shop %s tab: locked with the reason, usable once loaded', async (tab) => {
    signInWithoutProgress('loading')
    await render(<CoinShop onBack={() => {}} />)
    if (tab === 'weapon') await act(async () => buttonNamed('무기 강화').click())
    expect($('[data-testid="progress-missing"]').textContent).toBe('불러오는 중')
    // 무기 탭의 잠긴 무기는 「해금 조건 보기」라 사는 버튼이 아니다.
    const buys = () => buyButtons().filter((button) => !button.dataset.weaponUnlockDetails)
    expect(buys().length).toBeGreaterThan(0)
    expect(buys().every((button) => button.disabled && button.textContent === '살 수 없음')).toBe(true)

    await act(async () => { finishLoadingProgress(); useGameStore.setState({ goldTotal: 9999 }) })
    expect($('[data-testid="progress-missing"]')).toBeNull()
    expect(buys().some((button) => !button.disabled)).toBe(true)
  })

  it('coin shop: a failed load says so and can be retried', async () => {
    const retryCloudProgress = vi.fn()
    useAuthStore.setState({ retryCloudProgress })
    signInWithoutProgress('error')
    await render(<CoinShop onBack={() => {}} />)
    const notice = $('[data-testid="progress-missing"]')
    expect(notice.textContent).toContain('기록 불러오기 실패')
    const retry = notice.querySelector('button')
    expect(retry.textContent).toBe('다시 시도')
    expect(Number.parseFloat(retry.style.minHeight)).toBeGreaterThanOrEqual(44)
    await act(async () => retry.click())
    expect(retryCloudProgress).toHaveBeenCalledTimes(1)
  })

  it('wardrobe: outfits for buttons are locked with the reason, usable once loaded', async () => {
    signInWithoutProgress('loading')
    await render(<RosariWardrobeBody currentOutfitId="default" onSelect={() => {}} saveFailed={false} />)
    expect($('[data-testid="progress-missing"]').textContent).toBe('불러오는 중')
    expect($$('[data-outfit-buy]').length).toBeGreaterThan(0)
    expect($$('[data-outfit-buy]').every((button) => button.disabled)).toBe(true)

    await act(async () => finishLoadingProgress())
    expect($('[data-testid="progress-missing"]')).toBeNull()
    expect($$('[data-outfit-buy]').every((button) => !button.disabled)).toBe(true)
  })

  it('guests keep their own sign-in message', async () => {
    await render(<CoinShop onBack={() => {}} />)
    expect($('[data-testid="progress-missing"]')).toBeNull()
    expect($('[data-testid="coinshop-login-required"]')).not.toBeNull()
  })
})

describe('U5: missions on the result screen', () => {
  async function dieWithFinishedMission() {
    useGameStore.getState().resetGame('stage1')
    useGameStore.setState({ phase: 'playing' })
    act(() => { useGameStore.getState().recordMissionEvent({ type: 'survival_updated', stageId: 'stage1', value: 30 }) }) // 첫 30초 버티기
    act(() => useGameStore.getState().killPlayer('zombie'))
    await render(<HUD onGoToTitle={() => {}} onOpenCoinShop={() => {}} onOpenMissionCenter={() => {}} showGameoverResultImmediately />)
    return $(`section[aria-label="${t('missions.summaryAria')}"]`).textContent
  }

  it('a guest is told what the mission center says: sign in to take on missions', async () => {
    const text = await dieWithFinishedMission()
    expect(text).toContain('미션을 수행하려면 로그인하세요')
    expect(text).not.toMatch(/완료 \d|\d+\/\d+/)
  })

  it('a signed-in player still sees the finished mission', async () => {
    _seedHydratedFirebaseProgressForTests(USER)
    useAuthStore.setState({ user: USER, status: 'signedIn', progressStatus: 'ready' })
    expect(await dieWithFinishedMission()).toContain('완료 1개')
  })
})

describe('U6: nothing is cut off with "…"', () => {
  const cut = () => $$('*').filter((node) => node.style?.textOverflow === 'ellipsis' || node.style?.whiteSpace === 'nowrap' && node.style?.overflow === 'hidden')

  it('weapon book', async () => {
    await render(<WeaponModal onClose={() => {}} />)
    expect($$('[data-testid^="weapon-row-"]').length).toBeGreaterThan(10)
    expect(cut()).toEqual([])
  })

  it('coin shop cards on both tabs', async () => {
    await render(<CoinShop onBack={() => {}} />)
    expect(cut()).toEqual([])
    await act(async () => buttonNamed('무기 강화').click())
    expect($$('.shop-card').length).toBeGreaterThan(10)
    expect(cut()).toEqual([])
  })
})

it('U7: volume sliders are at least 44px tall to touch', async () => {
  await render(<LobbySettingsModal onClose={() => {}} />)
  const sliders = $$('input[type="range"]')
  expect(sliders.length).toBeGreaterThanOrEqual(2)
  for (const slider of sliders) expect(Number.parseFloat(slider.style.height)).toBeGreaterThanOrEqual(44)
})

it('U8: the room sign-in popup backdrop has a name and still closes', async () => {
  const onClose = vi.fn()
  await render(<RosariRoomSignInPopup onClose={onClose} manageHistory={false} />)
  const backdrop = $('button')
  expect(backdrop.hasAttribute('aria-hidden')).toBe(false)
  expect(backdrop.getAttribute('aria-label')).toBe('닫기')
  await act(async () => backdrop.click())
  expect(onClose).toHaveBeenCalledTimes(1)
})
