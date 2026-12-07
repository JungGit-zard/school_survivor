// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App, { handleStudioGameSyncMessage } from './App.jsx'
import ReadyGameAppSource from './components/ReadyGameApp.jsx?raw'
import { loadStageBossPreview, loadStudioTunings, loadTextureDecals, saveStudioTunings } from './lib/graphicsStudioConfig.js'
import { loadSfxTunings } from './lib/sfxRegistry.js'
import { loadStagePropPlacements, resetStagePropPlacementsCache, saveStagePropPlacements } from './lib/stagePropPlacements.js'
import { commitFirebaseStudioRuntime, getFirebaseStudioRuntimeState } from './lib/studioRuntimeState.js'
import {
  _resetFirebaseProgressForTests,
  _seedHydratedFirebaseProgressForTests,
} from './lib/firebaseProgress.js'

const firebaseStudioMocks = vi.hoisted(() => ({
  hydrate: vi.fn(),
  setUser: vi.fn(),
  subscribe: vi.fn(),
  canonicalHydrate: vi.fn(),
}))

vi.mock('./store/useAuthStore.js', () => {
  const state = {
    status: 'signedIn',
    user: { uid: 'test-user' },
    error: null,
    signingIn: false,
    progressStatus: 'ready',
    progressError: null,
    initializeAuth: vi.fn(),
    signInWithGoogle: vi.fn(),
  }
  const useAuthStore = (selector) => selector(state)
  useAuthStore.getState = () => state
  return { useAuthStore }
})

vi.mock('./lib/firebaseStudio.js', async (importOriginal) => ({
  ...(await importOriginal()),
  hydrateFirebaseStudio: firebaseStudioMocks.hydrate,
  setFirebaseStudioUser: firebaseStudioMocks.setUser,
  subscribeFirebaseStudio: firebaseStudioMocks.subscribe,
  hydrateCanonicalTitlePlayer: firebaseStudioMocks.canonicalHydrate,
}))

vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children }) => <canvas data-testid="mock-canvas">{children}</canvas>,
}))

vi.mock('@react-three/rapier', () => ({
  Physics: ({ children }) => <>{children}</>,
}))

// useGLTF: src/lib/kaykitFurniture.js (reached through StageObjects/KaykitProps.jsx) calls
// useGLTF.preload() at module load, so the App import graph needs it even with Game mocked.
vi.mock('@react-three/drei', () => {
  const useGLTF = () => ({ scene: null, nodes: {}, materials: {} })
  useGLTF.preload = () => {}
  useGLTF.clear = () => {}
  return {
    KeyboardControls: ({ children }) => <>{children}</>,
    useGLTF,
  }
})

vi.mock('./components/Game.jsx', () => ({
  default: () => <div data-testid="mock-game" />,
}))

vi.mock('./components/HUD.jsx', () => ({
  default: () => <div data-testid="mock-hud" />,
}))

vi.mock('./components/TitleScreen.jsx', () => ({
  default: ({ onEnterLobby }) => <button type="button" onClick={onEnterLobby}>start</button>,
}))

vi.mock('./components/Lobby.jsx', () => ({
  default: ({ onStartStage }) => <button type="button" onClick={() => onStartStage('stage1')}>enter stage</button>,
}))

vi.mock('./components/VirtualJoystick.jsx', () => ({
  default: () => <div data-testid="virtual-joystick-mounted" />,
}))

vi.mock('./components/GameplayScreen.jsx', () => ({
  default: ({ mobileJoystickEnabled }) => (
    mobileJoystickEnabled ? <div data-testid="virtual-joystick-mounted" /> : null
  ),
}))

function setInputEnvironment({ maxTouchPoints, userAgent, platform = '', coarse }) {
  Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: maxTouchPoints })
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent })
  Object.defineProperty(navigator, 'platform', { configurable: true, value: platform })
  window.matchMedia = vi.fn(() => ({
    matches: coarse,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

async function renderAppAndStart() {
  await import('./components/ReadyGameApp.jsx')
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)

  await act(async () => {
    root.render(<App />)
    await vi.dynamicImportSettled()
  })
  await vi.waitFor(() => {
    expect(container.querySelector('button')).not.toBe(null)
  })
  await act(async () => {
    container.querySelector('button').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.dynamicImportSettled()
  })
  await vi.waitFor(() => {
    expect(container.querySelector('button')).not.toBe(null)
  })
  await act(async () => {
    container.querySelector('button').dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await vi.dynamicImportSettled()
  })

  return {
    container,
    unmount() {
      act(() => root.unmount())
      container.remove()
    },
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('App virtual joystick mounting', () => {
  beforeEach(() => {
    _resetFirebaseProgressForTests()
    _seedHydratedFirebaseProgressForTests({ uid: 'test-user' })
    commitFirebaseStudioRuntime({
      tunings: {},
      sfxTunings: {},
      stageBossPreview: {},
      decals: {},
      propPlacements: {},
    }, { revision: 1 })
    firebaseStudioMocks.hydrate.mockReset().mockResolvedValue({ status: 'remote-applied', revision: 2 })
    firebaseStudioMocks.setUser.mockReset()
    firebaseStudioMocks.subscribe.mockReset().mockResolvedValue({
      status: 'subscribed',
      unsubscribe: vi.fn(),
    })
    firebaseStudioMocks.canonicalHydrate.mockReset().mockResolvedValue({ status: 'remote-applied', revision: 2 })
  })

  it('refetches Firebase on an allowed Studio sync message and ignores injected payloads', async () => {
    resetStagePropPlacementsCache()
    saveStudioTunings({ stale: { scale: 1.3 } })
    saveStagePropPlacements({
      stage1: [{ id: 'stale-desk', type: 'classroomDesk', position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 }],
    })

    const handled = await handleStudioGameSyncMessage({
      origin: 'http://localhost:5173',
      data: {
        type: 'escape-zombie-school.studioGameSync.v1',
        tunings: { player: { scale: 1.7 } },
        sfxTunings: { pencilFire: { volume: 0.4 } },
        stageBossPreview: { zoom: 133, panX: 0.35, panY: -0.25 },
        decals: {
          'zombie-e01': [
            { partId: 'sample-head', faceAxis: '+z', imageDataUrl: 'data:image/png;base64,AAAA', offset: [0.1, 0], scale: [0.4, 0.4], rotation: 0 },
          ],
        },
        propPlacements: {
          stage1: null,
          stage2: [{
            id: 'cloud-board',
            type: 'corridorLostFoundBoard',
            position: [2, 0, -4],
            rotation: [0, 0.5, 0],
            scale: 1,
          }],
          stage3: null,
        },
      },
    })

    expect(handled).toBe(true)
    expect(firebaseStudioMocks.canonicalHydrate).toHaveBeenCalledWith({})
    expect(loadStudioTunings().stale.scale).toBe(1.3)
    expect(loadSfxTunings()).toEqual({})
    expect(getFirebaseStudioRuntimeState().datasets.stageBossPreview.zoom).not.toBe(133)
    expect(loadTextureDecals()).toEqual({})
    expect(loadStagePropPlacements().stage1[0].id).toBe('stale-desk')
  })

  it('applies the Firebase snapshot and revision selected by the existing sync hydrate path', async () => {
    firebaseStudioMocks.canonicalHydrate.mockImplementation(async () => {
      commitFirebaseStudioRuntime({
        tunings: { player: { scale: 1.71 } },
        sfxTunings: { pencilFire: { volume: 0.4 } },
        stageBossPreview: { zoom: 133, panX: 0.35, panY: -0.25 },
        decals: {},
        propPlacements: { stage1: [] },
        bossFaceRecipes: {},
      }, { revision: 42 })
      return { status: 'remote-applied', revision: 42 }
    })

    const handled = await handleStudioGameSyncMessage({
      origin: 'http://localhost:5173',
      data: {
        type: 'escape-zombie-school.studioGameSync.v1',
        tunings: { player: { scale: 99 } },
      },
    })

    expect(handled).toBe(true)
    expect(firebaseStudioMocks.canonicalHydrate).toHaveBeenCalledWith({})
    expect(getFirebaseStudioRuntimeState().revision).toBe(42)
    expect(loadStudioTunings().player.scale).toBe(1.71)
  })

  it('force-applies Studio sync payload immediately without waiting for Firebase re-read', async () => {
    resetStagePropPlacementsCache()
    const handled = await handleStudioGameSyncMessage({
      origin: 'http://localhost:5173',
      data: {
        type: 'escape-zombie-school.studioGameSync.v1',
        force: true,
        revision: 77,
        datasets: {
          tunings: { player: { scale: 1.88 } },
          sfxTunings: {},
          stageBossPreview: {},
          decals: {},
          propPlacements: {
            stage1: [{ id: 'forced-desk', type: 'classroomDesk', position: [0.001, 0, -0.001], rotation: [0, 0, 0], scale: 1 }],
          },
          bossFaceRecipes: {},
        },
      },
    })

    expect(handled).toBe(true)
    expect(firebaseStudioMocks.canonicalHydrate).not.toHaveBeenCalled()
    expect(getFirebaseStudioRuntimeState().revision).toBe(77)
    expect(loadStudioTunings().player.scale).toBe(1.88)
    expect(loadStagePropPlacements().stage1[0]).toMatchObject({
      id: 'forced-desk',
      position: [0.001, 0, -0.001],
    })
  })

  it('does not consume malformed or arbitrary datasets from a Studio message', async () => {
    resetStagePropPlacementsCache()
    saveStudioTunings({ player: { scale: 1.63 } })
    saveStagePropPlacements({
      stage1: [{ id: 'safe-desk', type: 'classroomDesk', position: [0, 0, 0], rotation: [0, 0, 0], scale: 1 }],
    })
    const beforeTunings = JSON.stringify(loadStudioTunings())
    const beforeProps = JSON.stringify(loadStagePropPlacements())

    expect(await handleStudioGameSyncMessage({
      origin: 'http://localhost:5173',
      data: {
        type: 'escape-zombie-school.studioGameSync.v1',
        tunings: 7,
        sfxTunings: {},
        stageBossPreview: {},
        decals: {},
        propPlacements: {},
      },
    })).toBe(true)

    expect(JSON.stringify(loadStudioTunings())).toBe(beforeTunings)
    expect(JSON.stringify(loadStagePropPlacements())).toBe(beforeProps)
  })

  it('rejects Studio messages that do not come from the exact opener window', async () => {
    const previousOpener = window.opener
    const opener = {}
    Object.defineProperty(window, 'opener', { configurable: true, value: opener })
    try {
      expect(await handleStudioGameSyncMessage({
        origin: 'http://localhost:5173',
        source: {},
        data: {
          type: 'escape-zombie-school.studioGameSync.v1',
          tunings: {},
          sfxTunings: {},
          stageBossPreview: {},
          decals: {},
          propPlacements: {},
        },
      })).toBe(false)
    } finally {
      Object.defineProperty(window, 'opener', { configurable: true, value: previousOpener })
    }
  })

  it('uses the full viewport on portrait phone screens so narrow iPhone SE is not pillarboxed', async () => {
    setInputEnvironment({
      maxTouchPoints: 5,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148',
      coarse: true,
    })
    const previousSize = [window.innerWidth, window.innerHeight]
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 375 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 667 })
    try {
      const view = await renderAppAndStart()
      const viewport = view.container.querySelector('[data-viewport-mode]')
      const phoneFrame = Array.from(viewport.children).find((el) => el.style.position === 'relative')
      expect(viewport.dataset.viewportMode).toBe('full')
      expect(phoneFrame.style.width).toBe('100vw')
      expect(phoneFrame.style.aspectRatio).toBe('auto')
      expect(viewport.style.backgroundImage).toBe('')
      view.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: previousSize[0] })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: previousSize[1] })
    }
  })

  it('keeps the restored 9:16 portrait frame and side gutter on wide desktop web screens', async () => {
    setInputEnvironment({ maxTouchPoints: 0, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', coarse: false })
    const previousSize = [window.innerWidth, window.innerHeight]
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1440 })
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 900 })
    try {
      const view = await renderAppAndStart()
      const viewport = view.container.querySelector('[data-viewport-mode]')
      const phoneFrame = Array.from(viewport.children).find((el) => el.style.position === 'relative')
      expect(viewport.dataset.viewportMode).toBe('framed')
      // jsdom does not parse min() with dvh; the browser QA checks computed width.
      expect(ReadyGameAppSource).toContain("width: 'min(100vw, 720px, 56.25dvh)'")
      expect(phoneFrame.style.height).toBe('auto')
      expect(phoneFrame.style.aspectRatio).toBe('9 / 16')
      // 2026-10-31 거터 그림 제거, 게임 플레이 중에는 어두운 단색 여백(#0a0810) 유지 — 크림 여백은 타이틀·로비 전용(2026-11-03)
      expect(viewport.style.backgroundImage).toBe('')
      expect(viewport.style.backgroundColor).toBe('rgb(10, 8, 16)')
      view.unmount()
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: previousSize[0] })
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: previousSize[1] })
    }
  })

  it('does not mount the virtual joystick on desktop web environments', async () => {
    setInputEnvironment({
      maxTouchPoints: 0,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      coarse: false,
    })

    const view = await renderAppAndStart()

    expect(view.container.querySelector('[data-testid="virtual-joystick-mounted"]')).toBe(null)
    view.unmount()
  })

  it('mounts the virtual joystick on mobile touch environments during the game screen', async () => {
    setInputEnvironment({
      maxTouchPoints: 5,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148',
      coarse: true,
    })

    const view = await renderAppAndStart()

    expect(view.container.querySelector('[data-testid="virtual-joystick-mounted"]')).not.toBe(null)
    view.unmount()
  })
})
