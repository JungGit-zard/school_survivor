// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import ReadyGameAppSource from './ReadyGameApp.jsx?raw'
import { WEB_BACKGROUND_URLS, selectedWebBackgroundUrl } from '../lib/webBackgroundAssets.js'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  visitor: vi.fn(async () => ({ recorded: true })),
  hydrated: false,
  titleCheat: false,
  shopThrows: false,
  gameStore: {
    gameKey: 0,
    phase: 'idle',
    resetGame: vi.fn(),
    submitRunToRanking: vi.fn(async () => {}),
    reconcileCloudProgress: vi.fn(async () => true),
    retryRankingSubmission: vi.fn(async () => true),
    startStage1Intro: vi.fn(),
  },
}))

vi.mock('./TitleScreen.jsx', () => ({
  default: ({ onEnterLobby }) => <button data-testid="title-screen" onClick={onEnterLobby}>enter</button>,
}))
vi.mock('./Lobby.jsx', () => ({
  default: ({ devAllStagesUnlocked, onStartStage, weaponEncyclopediaRequest }) => (
    <>
      <output data-testid="stage-bypass">{String(devAllStagesUnlocked)}</output>
      <output data-testid="weapon-encyclopedia-request">{weaponEncyclopediaRequest?.weaponId ?? ''}</output>
      <button type="button" data-testid="start-stage" onClick={() => onStartStage('stage1')}>start</button>
    </>
  ),
}))
vi.mock('./GameplayScreen.jsx', () => ({
  default: (props) => (
    <section data-testid="gameplay-screen">
      <GameLifetime />
      <output data-testid="instant-result-prop">{String(props.showGameoverResultImmediately)}</output>
      <button type="button" data-testid="open-result-shop" onClick={props.onOpenCoinShop}>shop</button>
      <button type="button" data-testid="open-result-ranking" onClick={props.onGoToRanking}>ranking</button>
      <button type="button" data-testid="open-result-mission" onClick={props.onOpenMissionCenter}>mission</button>
      <button type="button" data-testid="open-weapon-encyclopedia" onClick={() => props.onOpenWeaponEncyclopedia('guidedMissile')}>weapons</button>
    </section>
  ),
}))
vi.mock('./CoinShop.jsx', () => ({
  default: ({ onBack }) => {
    if (mocks.shopThrows) throw new Error('shop exploded')
    return <button type="button" data-testid="coin-shop-back" onClick={onBack}>back</button>
  },
}))
vi.mock('./UserRanking.jsx', () => ({
  default: ({ onBack }) => <button type="button" data-testid="ranking-back" onClick={onBack}>back</button>,
}))
vi.mock('./MissionCenter.jsx', () => ({
  default: ({ onBack }) => <button type="button" data-testid="mission-center-back" onClick={onBack}>back</button>,
}))
vi.mock('./SfxLayer.jsx', () => ({ default: () => null }))
// The deferred screen prefetch (5s after start) would otherwise pull these real, heavy modules into jsdom.
vi.mock('./RosariRoom.jsx', () => ({ default: () => null }))
vi.mock('./StageRanking.jsx', () => ({ default: () => null }))
vi.mock('./HUD.jsx', () => ({ default: () => null }))
vi.mock('./VirtualJoystick.jsx', () => ({ default: () => null }))
vi.mock('./gameCanvasLoader.js', () => ({ loadGameCanvas: async () => ({ default: () => null }) }))
vi.mock('./E2ERuntimePerformanceDiagnostics.jsx', () => ({ default: () => null }))
vi.mock('../lib/firebaseAdminVisitors.js', () => ({ recordAdminVisitor: (...args) => mocks.visitor(...args) }))
vi.mock('../lib/playtestLogger.js', () => ({ initPlaytestLogger: vi.fn() }))
vi.mock('../lib/keyboardInput.js', () => ({ initKeyboardInput: vi.fn() }))
vi.mock('../lib/mobileInput.js', () => ({ isMobileJoystickEnvironment: () => false }))
vi.mock('../lib/firebaseProgress.js', () => ({ isFirebaseProgressHydrated: () => mocks.hydrated }))
vi.mock('../lib/titleSettings.js', () => ({
  loadTitleSettings: () => ({ unlockAllStagesCheat: mocks.titleCheat, language: null }),
  applyLanguage: vi.fn(),
}))
vi.mock('../store/useGameStore.js', () => ({
  useGameStore: Object.assign(
    (selector) => selector(mocks.gameStore),
    { getState: () => mocks.gameStore },
  ),
}))

let gameMounts = 0
let gameUnmounts = 0
function GameLifetime() {
  React.useEffect(() => { gameMounts++; return () => { gameUnmounts++ } }, [])
  return null
}

it('preserves the paused world across ranking close and resumes without a new game mount', async () => {
  gameMounts = 0; gameUnmounts = 0
  const view = await renderReady({ authUser: null, progressStatus: 'loading' })
  await act(async () => { view.container.querySelector('[data-testid="start-stage"]').click(); await vi.dynamicImportSettled() })
  mocks.gameStore.phase = 'paused'
  const resets = mocks.gameStore.resetGame.mock.calls.length
  await act(async () => { view.container.querySelector('[data-testid="open-result-ranking"]').click(); await vi.dynamicImportSettled() })
  expect(gameUnmounts).toBe(0)
  expect(view.container.querySelector('[data-testid="gameplay-screen"]').closest('[hidden]')).not.toBeNull()
  await act(async () => { view.container.querySelector('[data-testid="ranking-back"]').click(); await vi.dynamicImportSettled() })
  expect(mocks.gameStore.phase).toBe('paused')
  expect(gameMounts).toBe(1)
  expect(mocks.gameStore.resetGame.mock.calls.length).toBe(resets)
  mocks.gameStore.phase = 'playing'
  await view.render({ authUser: null, progressStatus: 'loading' })
  expect(gameMounts).toBe(1)
  view.unmount()
})

const { default: ReadyGameApp } = await import('./ReadyGameApp.jsx')

// Terry 2026-11-19(d18ca46d): 5초 틱은 랭킹 재시도만 한다 — 로그인 계정 진행도 재확인(클라우드 쓰기)은
// 끊김 원인이라 5초 틱에서 뺐고, 네트워크가 돌아왔을 때(online)만 한다.
it('the 5s tick retries only the ranking; cloud progress reconciles only on network return; unmount removes both',async()=>{
  vi.useFakeTimers()
  const view=await renderReadyWithoutEntering({authUser:{uid:'retry-user'},progressStatus:'ready'})
  mocks.gameStore.phase='paused'
  mocks.gameStore.reconcileCloudProgress.mockClear()
  mocks.gameStore.retryRankingSubmission.mockClear()
  await act(async()=>{await vi.advanceTimersByTimeAsync(5000);await vi.dynamicImportSettled()})
  expect(mocks.gameStore.retryRankingSubmission).toHaveBeenCalledTimes(1)
  expect(mocks.gameStore.reconcileCloudProgress).not.toHaveBeenCalled()
  mocks.gameStore.phase='cleared'
  await act(async()=>{window.dispatchEvent(new Event('online'));await vi.dynamicImportSettled()})
  expect(mocks.gameStore.reconcileCloudProgress).toHaveBeenCalledTimes(1)
  expect(mocks.gameStore.retryRankingSubmission).toHaveBeenCalledTimes(2)
  view.unmount()
  await vi.advanceTimersByTimeAsync(10000)
  window.dispatchEvent(new Event('online'))
  await vi.dynamicImportSettled()
  expect(mocks.gameStore.reconcileCloudProgress).toHaveBeenCalledTimes(1)
  expect(mocks.gameStore.retryRankingSubmission).toHaveBeenCalledTimes(2)
  vi.useRealTimers()
})

async function renderReady(props) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const render = async (nextProps) => {
    await act(async () => {
      root.render(<ReadyGameApp {...nextProps} />)
      await vi.dynamicImportSettled()
    })
  }
  await render(props)
  await act(async () => {
    container.querySelector('button').click()
    await vi.dynamicImportSettled()
  })
  return { container, render, unmount: () => act(() => { root.unmount(); container.remove() }) }
}

async function renderReadyWithoutEntering(props) {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  const render = async (nextProps) => {
    await act(async () => {
      root.render(<ReadyGameApp {...nextProps} />)
      await vi.dynamicImportSettled()
    })
  }
  await render(props)
  return { container, render, unmount: () => act(() => { root.unmount(); container.remove() }) }
}

describe('ReadyGameApp stage bypass hydration', () => {
  // The 0-point registration belongs to an actual stage entry (useGameStore.resetGame). Merely
  // opening the title or Rosari's room must not write all six ranking boards (QA 2026-10-27).
  it('does not write a ranking entry for a title-only visit, for guests or signed-in players', async () => {
    mocks.gameStore.submitRunToRanking.mockClear()
    const props = { authStatus: 'checking', authUser: null, progressStatus: 'loading' }
    const view = await renderReadyWithoutEntering(props)
    await view.render({ ...props, authStatus: 'signedOut' })
    await view.render({ ...props, authUser: { uid: 'google' }, authStatus: 'signedIn' })
    expect(mocks.gameStore.submitRunToRanking).not.toHaveBeenCalled()
    view.unmount()
  })
  it('applies one build-internal side-gutter background from the /game title screen onward and preserves the phoneFrame contract', async () => {
    const view = await renderReadyWithoutEntering(
      { authUser: { uid: 'first' }, progressStatus: 'ready' },
    )
    const viewport = view.container.firstElementChild

    // 외부 assets.web.app(509) 대신 게임 빌드 내부 WebP 거터를 쓴다(2026-10-25).
    expect(WEB_BACKGROUND_URLS.length).toBeGreaterThan(0)
    WEB_BACKGROUND_URLS.forEach((url) => {
      expect(url).toMatch(/\.webp$/)
      expect(url).not.toMatch(/^https?:/)
    })
    expect(viewport.dataset.viewportMode).toBe('framed')
    expect(WEB_BACKGROUND_URLS).toContain(selectedWebBackgroundUrl)
    expect(ReadyGameAppSource).not.toContain('../assets/backgrounds/web_game_side_gutters_16x9.png')
    expect(ReadyGameAppSource).not.toContain('localStorage')
    expect(ReadyGameAppSource).not.toContain('sessionStorage')
    expect(viewport.style.backgroundColor).toBe('rgb(251, 241, 218)')  // 타이틀: 크림 여백
    expect(viewport.style.backgroundImage).toBe('')
    expect(ReadyGameAppSource).toContain("width: 'min(100vw, 720px, 56.25dvh)'")
    expect(ReadyGameAppSource).toContain("aspectRatio: '9 / 16'")
    expect(ReadyGameAppSource).toContain("maxHeight: 'min(100vh, 100dvh, 1280px)'")

    await act(async () => {
      view.container.querySelector('button').click()
      await vi.dynamicImportSettled()
    })

    await act(async () => {
      view.container.querySelector('[data-testid="start-stage"]').click()
      await vi.dynamicImportSettled()
    })

    expect(viewport.style.backgroundImage).toBe('')
    expect(viewport.style.backgroundColor).toBe('rgb(10, 8, 16)')  // 게임 플레이: 어두운 여백 유지
    expect(ReadyGameAppSource).toContain("width: 'min(100vw, 720px, 56.25dvh)'")
    expect(ReadyGameAppSource).toContain("aspectRatio: '9 / 16'")
    expect(ReadyGameAppSource).toContain("maxHeight: 'min(100vh, 100dvh, 1280px)'")
    view.unmount()
  })

  afterEach(() => {
    window.sessionStorage.removeItem('eszs:pending-start-after-google-login')
    mocks.hydrated = false
    mocks.titleCheat = false
    mocks.gameStore.phase = 'idle'
    mocks.gameStore.resetGame.mockClear()
    mocks.gameStore.startStage1Intro.mockClear()
  })

  it('does not render the login title for even one frame while a redirect account is restored', async () => {
    window.sessionStorage.setItem('eszs:pending-start-after-google-login', '1')
    const view = await renderReadyWithoutEntering({
      authStatus: 'checking',
      authUser: null,
      progressStatus: 'idle',
    })

    expect(view.container.querySelector('[data-testid="title-screen"]')).toBeNull()
    expect(view.container.querySelector('[data-testid="stage-bypass"]')).toBeNull()

    await view.render({
      authStatus: 'signedIn',
      authUser: { uid: 'redirect-account' },
      progressStatus: 'loading',
    })

    expect(view.container.querySelector('[data-testid="title-screen"]')).toBeNull()
    expect(view.container.querySelector('[data-testid="stage-bypass"]')).not.toBeNull()
    expect(window.sessionStorage.getItem('eszs:pending-start-after-google-login')).toBeNull()
    view.unmount()
  })

  it('restores the saved bypass only after the signed-in user progress becomes ready', async () => {
    const view = await renderReady({ authUser: { uid: 'first' }, progressStatus: 'loading' })
    expect(view.container.querySelector('[data-testid="stage-bypass"]').textContent).toBe('false')

    mocks.hydrated = true
    mocks.titleCheat = true
    await view.render({ authUser: { uid: 'first' }, progressStatus: 'ready' })
    expect(view.container.querySelector('[data-testid="stage-bypass"]').textContent).toBe('true')
    view.unmount()
  })

  it('clears the bypass immediately while switching users or loading their progress', async () => {
    mocks.hydrated = true
    mocks.titleCheat = true
    const view = await renderReady({ authUser: { uid: 'first' }, progressStatus: 'ready' })
    expect(view.container.querySelector('[data-testid="stage-bypass"]').textContent).toBe('true')

    await view.render({ authUser: { uid: 'second' }, progressStatus: 'loading' })
    expect(view.container.querySelector('[data-testid="stage-bypass"]').textContent).toBe('false')

    mocks.titleCheat = false
    await view.render({ authUser: { uid: 'second' }, progressStatus: 'ready' })
    expect(view.container.querySelector('[data-testid="stage-bypass"]').textContent).toBe('false')
    view.unmount()
  })

  it('marks the next game render for immediate result popup after returning from the game result coin shop', async () => {
    const view = await renderReady({ authUser: { uid: 'first' }, progressStatus: 'ready' })

    await act(async () => {
      view.container.querySelector('[data-testid="start-stage"]').click()
      await vi.dynamicImportSettled()
    })
    expect(view.container.querySelector('[data-testid="instant-result-prop"]').textContent).toBe('false')

    mocks.gameStore.phase = 'gameover'
    await act(async () => {
      view.container.querySelector('[data-testid="open-result-shop"]').click()
      await vi.dynamicImportSettled()
    })
    await act(async () => {
      view.container.querySelector('[data-testid="coin-shop-back"]').click()
      await vi.dynamicImportSettled()
    })

    expect(view.container.querySelector('[data-testid="instant-result-prop"]').textContent).toBe('true')
    view.unmount()
  })

  it('contains a crashing result coin shop in its own screen and returns to the game result', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.shopThrows = true
    try {
      const view = await renderReady({ authUser: { uid: 'first' }, progressStatus: 'ready' })
      await act(async () => {
        view.container.querySelector('[data-testid="start-stage"]').click()
        await vi.dynamicImportSettled()
      })
      mocks.gameStore.phase = 'gameover'
      await act(async () => {
        view.container.querySelector('[data-testid="open-result-shop"]').click()
        await vi.dynamicImportSettled()
      })
      const failure = view.container.querySelector('[data-testid="deferred-screen-failure"]')
      expect(failure).not.toBeNull()
      expect(failure.textContent).toContain('shop exploded')
      const back = Array.from(failure.querySelectorAll('button')).find((button) => button.textContent === '이전 화면')
      expect(back).toBeTruthy()
      await act(async () => {
        back.click()
        await vi.dynamicImportSettled()
      })
      expect(view.container.querySelector('[data-testid="instant-result-prop"]').textContent).toBe('true')
      view.unmount()
    } finally {
      mocks.shopThrows = false
      consoleError.mockRestore()
    }
  })

  it('marks the next game render for immediate result popup after returning from game-over ranking', async () => {
    const view = await renderReady({ authUser: { uid: 'first' }, progressStatus: 'ready' })

    await act(async () => {
      view.container.querySelector('[data-testid="start-stage"]').click()
      await vi.dynamicImportSettled()
    })
    mocks.gameStore.phase = 'gameover'

    await act(async () => {
      view.container.querySelector('[data-testid="open-result-ranking"]').click()
      await vi.dynamicImportSettled()
    })
    await act(async () => {
      view.container.querySelector('[data-testid="ranking-back"]').click()
      await vi.dynamicImportSettled()
    })

    expect(view.container.querySelector('[data-testid="instant-result-prop"]').textContent).toBe('true')
    view.unmount()
  })

  it('marks the next game render for immediate result popup after returning from game-over mission center', async () => {
    const view = await renderReady({ authUser: { uid: 'first' }, progressStatus: 'ready' })

    await act(async () => {
      view.container.querySelector('[data-testid="start-stage"]').click()
      await vi.dynamicImportSettled()
    })
    mocks.gameStore.phase = 'gameover'

    await act(async () => {
      view.container.querySelector('[data-testid="open-result-mission"]').click()
      await vi.dynamicImportSettled()
    })
    await act(async () => {
      view.container.querySelector('[data-testid="mission-center-back"]').click()
      await vi.dynamicImportSettled()
    })

    expect(view.container.querySelector('[data-testid="instant-result-prop"]').textContent).toBe('true')
    view.unmount()
  })

  it('does not mark a normal game return as an already-confirmed game over result', async () => {
    const view = await renderReady({ authUser: { uid: 'first' }, progressStatus: 'ready' })

    await act(async () => {
      view.container.querySelector('[data-testid="start-stage"]').click()
      await vi.dynamicImportSettled()
    })
    mocks.gameStore.phase = 'playing'

    await act(async () => {
      view.container.querySelector('[data-testid="open-result-shop"]').click()
      await vi.dynamicImportSettled()
    })
    await act(async () => {
      view.container.querySelector('[data-testid="coin-shop-back"]').click()
      await vi.dynamicImportSettled()
    })

    expect(view.container.querySelector('[data-testid="instant-result-prop"]').textContent).toBe('false')
    view.unmount()
  })

  it('routes a result weapon encyclopedia request to the lobby with its selected weapon', async () => {
    const view = await renderReady({ authUser: { uid: 'first' }, progressStatus: 'ready' })

    await act(async () => {
      view.container.querySelector('[data-testid="start-stage"]').click()
      await vi.dynamicImportSettled()
    })
    await act(async () => {
      view.container.querySelector('[data-testid="open-weapon-encyclopedia"]').click()
      await vi.dynamicImportSettled()
    })

    expect(view.container.querySelector('[data-testid="weapon-encyclopedia-request"]').textContent).toBe('guidedMissile')
    view.unmount()
  })

})

it('records actual title/game entry and a changed account without blocking entry', async () => {
  mocks.visitor.mockClear()
  const view = await renderReadyWithoutEntering({ authUser: { uid: 'visit-a' }, progressStatus: 'ready' })
  expect(mocks.visitor).toHaveBeenCalledWith({ uid: 'visit-a' }, { enteredStage: false })
  await act(async () => { view.container.querySelector('button').click(); await vi.dynamicImportSettled() })
  await act(async () => { view.container.querySelector('[data-testid="start-stage"]').click(); await vi.dynamicImportSettled() })
  expect(mocks.visitor).toHaveBeenCalledTimes(3)
  // Entering the stage is the existing per-screen visit, now flagged as a stage entry (no extra write).
  expect(mocks.visitor).toHaveBeenLastCalledWith({ uid: 'visit-a' }, { enteredStage: true })
  expect(mocks.visitor.mock.calls.filter(([, options]) => options?.enteredStage === true)).toHaveLength(1)
  await view.render({ authUser: { uid: 'visit-b' }, progressStatus: 'ready' })
  expect(mocks.visitor).toHaveBeenLastCalledWith({ uid: 'visit-b' }, { enteredStage: true })
  expect(view.container.querySelector('[data-testid="gameplay-screen"]')).not.toBeNull()
  view.unmount()
})

it('records an account change while staying in the lobby', async () => {
  const view = await renderReady({ authUser: null, progressStatus: 'idle' })
  mocks.visitor.mockClear()
  await view.render({ authUser: { uid: 'oauth-return-user' }, authStatus: 'signedIn', progressStatus: 'ready' })
  expect(mocks.visitor).toHaveBeenCalledWith({ uid: 'oauth-return-user' }, { enteredStage: false })
  expect(view.container.querySelector('[data-testid="start-stage"]')).not.toBeNull()
  view.unmount()
})
