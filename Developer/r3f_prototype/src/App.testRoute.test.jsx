// @vitest-environment jsdom
// T5 (테스트 페이지 P0): /test 관문. 로그아웃 → 로그인 안내, 일반 계정 → 거절(TestPage 청크를 받지도 않는다),
// 프로젝트 마스터 → TestPage. /test에서는 ReadyGameApp(타이틀·로비·저장 흐름)이 절대 마운트되지 않는다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  authState: {
    status: 'signedOut', user: null, error: null, signingIn: false,
    progressStatus: 'idle', progressError: null, initializeAuth: vi.fn(),
  },
  readyGameModuleLoaded: vi.fn(),
  testPageModuleLoaded: vi.fn(),
}))

vi.mock('./store/useAuthStore.js', () => {
  const useAuthStore = (selector) => selector(mocks.authState)
  useAuthStore.getState = () => mocks.authState
  return { useAuthStore }
})
vi.mock('./lib/firebaseProgress.js', () => ({ installPlayerStorageFatalGuard: vi.fn(), isFirebaseProgressHydrated: vi.fn(() => false) }))
vi.mock('./lib/firebaseStudio.js', () => ({
  hydrateFirebaseStudio: vi.fn(async () => ({ status: 'remote-applied', revision: 1 })),
  initializeFirebaseStudioIfMissing: vi.fn(async () => ({ status: 'already-exists' })),
  hydrateCanonicalTitlePlayer: vi.fn(async () => ({ status: 'missing-remote' })),
  publishCanonicalTitlePlayer: vi.fn(async () => ({ status: 'forbidden' })),
  setFirebaseStudioUser: vi.fn(),
  subscribeFirebaseStudio: vi.fn(async () => ({ status: 'subscribed', unsubscribe: vi.fn() })),
}))
vi.mock('./lib/studioRuntimeState.js', () => ({ isFirebaseStudioRuntimeReady: vi.fn(() => false) }))
vi.mock('./lib/firebaseInspectionMode.js', () => ({ subscribeInspectionMode: vi.fn(() => vi.fn()), getInspectionPhase: () => 'inactive' }))
vi.mock('./components/GraphicsStudio.jsx', () => ({ default: () => <main data-testid="graphics-studio" /> }))
vi.mock('./components/GoogleAccountPanel.jsx', () => ({ default: () => <button type="button" data-testid="google-panel">Google login</button> }))
vi.mock('./components/WebLandingPage.jsx', () => ({ default: () => <main data-testid="web-landing-page" /> }))
vi.mock('./components/AdminPage.jsx', () => ({ default: () => <main data-testid="admin-page" /> }))
vi.mock('./components/InspectionModeScreen.jsx', () => ({ default: () => <main data-testid="inspection-mode-screen" /> }))
vi.mock('./components/ReadyGameApp.jsx', () => {
  mocks.readyGameModuleLoaded()
  return { default: () => <main data-testid="ready-game-app" /> }
})
vi.mock('./components/TestPage.jsx', () => {
  mocks.testPageModuleLoaded()
  return { default: () => <main data-testid="test-page" /> }
})

const { default: App } = await import('./App.jsx')

const MASTER = Object.freeze({ uid: 'master', email: 'zard5388@gmail.com', emailVerified: true, providerIds: ['google.com'] })
const PLAYER = Object.freeze({ uid: 'player', email: 'player@example.com', emailVerified: true, providerIds: ['google.com'] })

async function renderApp() {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  await act(async () => {
    root.render(<App />)
    await Promise.resolve()
  })
  return { container, unmount: () => { act(() => root.unmount()); container.remove() } }
}

describe('/test route gate', () => {
  beforeEach(() => {
    mocks.authState.status = 'signedOut'
    mocks.authState.user = null
    window.history.replaceState({}, '', '/test')
  })
  afterEach(() => {
    document.body.innerHTML = ''
    window.history.replaceState({}, '', '/')
  })

  it('signed out: a hint to sign in on the main game, no sign-in control, no TestPage, no ReadyGameApp', async () => {
    const view = await renderApp()
    const gate = view.container.querySelector('[data-testid="test-gate"]')
    expect(gate?.textContent).toContain('메인 게임에서 로그인한 뒤 다시 열어 주세요')
    expect(view.container.querySelector('[data-testid="google-panel"]')).toBeNull()
    expect(view.container.querySelector('[data-testid="ready-game-app"]')).toBeNull()
    expect(mocks.testPageModuleLoaded).not.toHaveBeenCalled()
    expect(mocks.readyGameModuleLoaded).not.toHaveBeenCalled()
    view.unmount()
  })

  it('checking: waits without loading anything', async () => {
    mocks.authState.status = 'checking'
    const view = await renderApp()
    expect(view.container.querySelector('[data-testid="test-gate"]')).not.toBeNull()
    expect(mocks.testPageModuleLoaded).not.toHaveBeenCalled()
    view.unmount()
  })

  it('a signed-in non-master is denied and the TestPage chunk is never imported', async () => {
    mocks.authState.status = 'signedIn'
    mocks.authState.user = PLAYER
    const view = await renderApp()
    expect(view.container.querySelector('[role="alertdialog"]')?.textContent).toContain('프로젝트 마스터만')
    expect(mocks.testPageModuleLoaded).not.toHaveBeenCalled()
    expect(mocks.readyGameModuleLoaded).not.toHaveBeenCalled()
    view.unmount()
  })

  it('the verified master gets TestPage and never ReadyGameApp; /testing is the normal game', async () => {
    mocks.authState.status = 'signedIn'
    mocks.authState.user = MASTER
    const view = await renderApp()
    await vi.waitFor(() => expect(view.container.querySelector('[data-testid="test-page"]')).not.toBeNull())
    expect(view.container.querySelector('[data-testid="ready-game-app"]')).toBeNull()
    expect(mocks.readyGameModuleLoaded).not.toHaveBeenCalled()
    view.unmount()

    window.history.replaceState({}, '', '/testing')
    const game = await renderApp()
    await vi.waitFor(() => expect(game.container.querySelector('[data-testid="ready-game-app"]')).not.toBeNull())
    expect(game.container.querySelector('[data-testid="test-page"]')).toBeNull()
    game.unmount()
  })

  it('QA app build (VITE_QA_APP=1): TestPage at any path without sign-in, never ReadyGameApp', async () => {
    vi.stubEnv('VITE_QA_APP', '1')
    try {
      window.history.replaceState({}, '', '/')
      const view = await renderApp()
      await vi.waitFor(() => expect(view.container.querySelector('[data-testid="test-page"]')).not.toBeNull())
      // (ReadyGameApp 모듈은 앞 테스트의 /testing에서 이미 읽혔으므로 여기서는 화면으로 본다.)
      expect(view.container.querySelector('[data-testid="ready-game-app"]')).toBeNull()
      view.unmount()
    } finally {
      vi.unstubAllEnvs()
    }
  })
})
