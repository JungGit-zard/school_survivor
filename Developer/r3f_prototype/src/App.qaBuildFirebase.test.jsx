// @vitest-environment jsdom
// 폰 QA 패스(2026-12-13): QA 앱 빌드의 부팅은 라이브 Firebase에 닿지 않는다.
// 예전에는 부팅마다 Auth가 설정을 읽고(getProjectConfig), 점검 스위치를 읽으려고 Realtime Database 연결을 열었다.
// 여기서는 App을 실제 store·Firebase 모듈 그대로 띄우고 Firebase SDK만 스파이로 바꿔, 부팅이 SDK를 한 번도 부르지 않는지 본다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fb = vi.hoisted(() => {
  const spy = () => vi.fn(() => { throw new Error('live Firebase SDK must not be called at QA boot') })
  return {
    app: { initializeApp: spy(), getApp: spy(), getApps: vi.fn(() => []) },
    auth: { initializeAuth: spy(), getAuth: spy(), onAuthStateChanged: spy(), signInAnonymously: spy(), getRedirectResult: spy(), setPersistence: spy() },
    database: { getDatabase: spy(), ref: spy(), get: spy(), onValue: spy(), set: spy() },
    analytics: { getAnalytics: spy(), logEvent: spy(), isSupported: vi.fn(async () => true) },
    inspectionFactory: vi.fn(async () => { throw new Error('maintenance read must not start in the QA build') }),
    testPageLoaded: vi.fn(),
  }
})

vi.mock('firebase/app', () => fb.app)
vi.mock('firebase/auth', () => ({
  ...fb.auth,
  GoogleAuthProvider: class { setCustomParameters() {} },
  indexedDBLocalPersistence: {}, inMemoryPersistence: {}, browserLocalPersistence: {}, browserPopupRedirectResolver: {},
}))
vi.mock('firebase/database', () => fb.database)
vi.mock('firebase/analytics', () => fb.analytics)
vi.mock('./components/GraphicsStudio.jsx', () => ({ default: () => <main data-testid="graphics-studio" /> }))
vi.mock('./components/GoogleAccountPanel.jsx', () => ({ default: () => <button type="button">Google login</button> }))
vi.mock('./components/WebLandingPage.jsx', () => ({ default: () => <main data-testid="web-landing-page" /> }))
vi.mock('./components/AdminPage.jsx', () => ({ default: () => <main data-testid="admin-page" /> }))
vi.mock('./components/InspectionModeScreen.jsx', () => ({ default: () => <main data-testid="inspection-mode-screen" /> }))
vi.mock('./components/ReadyGameApp.jsx', () => ({ default: () => <main data-testid="ready-game-app" /> }))
vi.mock('./components/TestPage.jsx', () => {
  fb.testPageLoaded()
  return { default: () => <main data-testid="test-page" /> }
})

const { _setFirebaseInspectionClientFactoryForTests, _resetFirebaseInspectionModeForTests } = await import('./lib/firebaseInspectionMode.js')
const { useAuthStore } = await import('./store/useAuthStore.js')
const { default: App } = await import('./App.jsx')

const LIVE_ENV = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'school-survivor.firebaseapp.com',
  VITE_FIREBASE_DATABASE_URL: 'https://example-rtdb.firebaseio.com',
  VITE_FIREBASE_PROJECT_ID: 'school-survivor',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
  VITE_FIREBASE_MEASUREMENT_ID: 'G-TEST',
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  for (const [key, value] of Object.entries(LIVE_ENV)) vi.stubEnv(key, value)
  vi.stubEnv('VITE_QA_APP', '1')
  _setFirebaseInspectionClientFactoryForTests(fb.inspectionFactory)
  useAuthStore.setState({ initialized: false, status: 'checking', user: null })
  window.history.replaceState({}, '', '/')
})
afterEach(() => {
  _resetFirebaseInspectionModeForTests()
  vi.unstubAllEnvs()
  document.body.innerHTML = ''
})

describe('QA app build boot', () => {
  it('shows the test page and never initialises Firebase, Auth or the maintenance read', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => { root.render(<App />) })
    await vi.waitFor(() => expect(host.querySelector('[data-testid="test-page"]')).not.toBeNull())
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)) })

    expect(host.querySelector('[data-testid="inspection-mode-screen"]')).toBeNull()
    expect(useAuthStore.getState().status).toBe('unconfigured')
    expect(fb.inspectionFactory).not.toHaveBeenCalled()
    for (const group of [fb.app, fb.auth, fb.database]) {
      for (const [name, fn] of Object.entries(group)) {
        if (name !== 'getApps') expect(fn, name).not.toHaveBeenCalled()
      }
    }
    expect(fb.analytics.getAnalytics).not.toHaveBeenCalled()
    act(() => root.unmount())
  })
})
