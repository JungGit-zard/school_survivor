// @vitest-environment jsdom
// 폰 QA 패스(2026-12-13): QA 앱 빌드(VITE_QA_APP=1)는 라이브 Firebase 프로젝트에 아무것도 열지 않는다.
// - 「랭킹: 전체」가 라이브 Firebase Auth에 익명 계정(identitytoolkit signUp)을 만들었다.
// - 부팅마다 Auth 설정 읽기(getProjectConfig)와 점검 스위치용 Realtime Database 연결이 열렸다.
// Firebase SDK 모듈을 전부 스파이로 바꿔 두고, 어떤 진입점도 앱·Auth·DB·Analytics를 만들지 않는지 본다.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const fb = vi.hoisted(() => {
  const spy = () => vi.fn(() => { throw new Error('live Firebase SDK must not be called in this test') })
  return {
    app: { initializeApp: spy(), getApp: spy(), getApps: vi.fn(() => []) },
    auth: {
      initializeAuth: spy(), getAuth: spy(), signInAnonymously: spy(), onAuthStateChanged: spy(),
      signInWithPopup: spy(), signInWithRedirect: spy(), signInWithCredential: spy(), getRedirectResult: spy(),
      linkWithPopup: spy(), linkWithCredential: spy(), signOut: spy(), deleteUser: spy(), setPersistence: spy(),
    },
    database: { getDatabase: spy(), ref: spy(), get: spy(), set: spy(), update: spy(), onValue: spy(), query: spy(), runTransaction: spy() },
    analytics: { getAnalytics: spy(), logEvent: spy(), isSupported: vi.fn(async () => true) },
  }
})

vi.mock('firebase/app', () => fb.app)
vi.mock('firebase/auth', () => ({
  ...fb.auth,
  GoogleAuthProvider: class { setCustomParameters() {} },
  indexedDBLocalPersistence: {}, browserLocalPersistence: {}, inMemoryPersistence: {}, browserPopupRedirectResolver: {},
}))
vi.mock('firebase/database', () => fb.database)
vi.mock('firebase/analytics', () => fb.analytics)

const {
  createFirebaseAuthClient, getFirebaseConfig, isFirebaseAuthConfigured, isFirebaseDisabledInThisBuild, resolveFirebaseAppForRoute,
} = await import('./firebaseAuth.js')
const { subscribeInspectionMode, _setFirebaseInspectionClientFactoryForTests, _resetFirebaseInspectionModeForTests } = await import('./firebaseInspectionMode.js')
const {
  _setFirebaseRankingClientForTests, fetchMyRankingEntry, isFirebaseRankingConfigured, subscribeGlobalRanking, subscribeStageRanking,
} = await import('./firebaseRanking.js')
const { createFirebaseProgressClient, isFirebaseProgressConfigured } = await import('./firebaseProgress.js')
const { isFirebaseBoardConfigured } = await import('./firebaseBoard.js')
const { hydrateCanonicalTitlePlayer } = await import('./firebaseStudio.js')
const { createAnalyticsTracker } = await import('./analytics.js')
const { getRankingUser, peekGuestSession } = await import('./guestRankingIdentity.js')
const { _setTestSessionForTests, isQaAppBuild } = await import('./testSession.js')
const { useAuthStore } = await import('../store/useAuthStore.js')
const { default: UserRanking } = await import('../components/UserRanking.jsx')
const { default: StageRanking } = await import('../components/StageRanking.jsx')

const LIVE_ENV = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'school-survivor.firebaseapp.com',
  VITE_FIREBASE_DATABASE_URL: 'https://example-rtdb.firebaseio.com',
  VITE_FIREBASE_PROJECT_ID: 'school-survivor',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
  VITE_FIREBASE_MEASUREMENT_ID: 'G-TEST',
}

function allSdkSpies() {
  return [...Object.values(fb.app), ...Object.values(fb.auth), ...Object.values(fb.database), fb.analytics.getAnalytics, fb.analytics.logEvent]
    .filter((value) => value !== fb.app.getApps)
}

function expectNoLiveFirebase() {
  for (const spy of allSdkSpies()) expect(spy).not.toHaveBeenCalled()
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  for (const [key, value] of Object.entries(LIVE_ENV)) vi.stubEnv(key, value)
  for (const spy of allSdkSpies()) spy.mockClear()
})
afterEach(() => {
  _setTestSessionForTests(false)
  _setFirebaseRankingClientForTests(null)
  _resetFirebaseInspectionModeForTests()
  vi.unstubAllEnvs()
  document.body.innerHTML = ''
})

function enterQaBuild() {
  vi.stubEnv('VITE_QA_APP', '1')
  _setTestSessionForTests(true)
  expect(isQaAppBuild()).toBe(true)
}

describe('QA app build: no Firebase app is ever initialised', () => {
  it('every Firebase module reads as unconfigured, even when handed a full env object', () => {
    enterQaBuild()
    expect(isFirebaseDisabledInThisBuild()).toBe(true)
    expect(isFirebaseAuthConfigured()).toBe(false)
    expect(isFirebaseAuthConfigured(LIVE_ENV)).toBe(false)
    expect(isFirebaseProgressConfigured()).toBe(false)
    expect(isFirebaseRankingConfigured()).toBe(false)
    expect(isFirebaseBoardConfigured()).toBe(false)
    // Backstop: anything that skips the configured check is stopped before initializeApp.
    expect(() => getFirebaseConfig(LIVE_ENV)).toThrow(/QA app build/)
    expect(() => resolveFirebaseAppForRoute(fb.app, LIVE_ENV)).toThrow(/QA app build/)
    expectNoLiveFirebase()
  })

  it('auth, progress, studio, analytics, ranking and guest identity entry points never touch the SDK', async () => {
    enterQaBuild()
    const authClient = await createFirebaseAuthClient()
    expect(authClient.configured).toBe(false)
    await expect(authClient.signInWithGoogle()).rejects.toThrow()

    useAuthStore.setState({ initialized: false, status: 'checking', user: null })
    await useAuthStore.getState().initializeAuth()
    expect(useAuthStore.getState().status).toBe('unconfigured')

    await expect(createFirebaseProgressClient()).rejects.toThrow(/QA app build/)
    await expect(hydrateCanonicalTitlePlayer({})).resolves.toEqual({ status: 'unconfigured' })

    const tracker = createAnalyticsTracker({ globalScope: { location: new URL('https://escapezombie.com/') } })
    tracker.init()
    tracker.trackEvent('stage_start', { stage: 'stage1' })

    const rows = vi.fn()
    subscribeGlobalRanking('allTime', rows)()
    subscribeStageRanking('stage1', 'daily', rows)()
    expect(rows).toHaveBeenCalledWith([])
    await expect(fetchMyRankingEntry({ uid: 'someone' }, 'allTime')).resolves.toBeNull()

    await expect(getRankingUser(null)).rejects.toThrow(/test session/)
    await expect(peekGuestSession()).resolves.toBeNull()

    await new Promise((resolve) => setTimeout(resolve, 0))
    expectNoLiveFirebase()
  })

  it('the maintenance switch reads as off without creating a database client', async () => {
    enterQaBuild()
    const factory = vi.fn(async () => { throw new Error('inspection client must not be created') })
    _setFirebaseInspectionClientFactoryForTests(factory)
    const onState = vi.fn()
    const onError = vi.fn()
    const unsubscribe = await subscribeInspectionMode({ onState, onError })
    expect(typeof unsubscribe).toBe('function')
    expect(onState).toHaveBeenCalledWith(expect.objectContaining({ enabled: false, phase: 'inactive', status: 'inactive' }))
    expect(onError).not.toHaveBeenCalled()
    expect(factory).not.toHaveBeenCalled()
    expectNoLiveFirebase()
  })
})

async function render(element) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => root.render(element))
  await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)) })
  return { host, unmount: () => act(() => root.unmount()) }
}

describe('ranking views in a test session never call any auth or sign-in function', () => {
  it('QA build: 「랭킹: 전체」 shows an empty board with the test note and touches no Firebase', async () => {
    enterQaBuild()
    useAuthStore.setState({ user: null, status: 'unconfigured', progressStatus: 'idle' })
    const view = await render(<UserRanking onBack={() => {}} />)
    expect(view.host.querySelector('[data-testid="ranking-test-note"]')?.textContent).toBe('테스트 — 실제 랭킹 아님')
    expect(view.host.querySelector('[role="alert"]')).toBeNull()
    expect(view.host.querySelector('ol')).not.toBeNull()
    view.unmount()
    expectNoLiveFirebase()
  })

  it('QA build: stage boards show the same note and touch no Firebase', async () => {
    enterQaBuild()
    useAuthStore.setState({ user: null, status: 'unconfigured', progressStatus: 'idle' })
    const view = await render(<StageRanking stageId="stage1" onBack={() => {}} />)
    expect(view.host.querySelector('[data-testid="ranking-test-note"]')?.textContent).toBe('테스트 — 실제 랭킹 아님')
    expect(view.host.querySelector('[role="alert"]')).toBeNull()
    view.unmount()
    expectNoLiveFirebase()
  })

  it('/test web session, signed out: the live public board is read, but no guest account is created or signed in', async () => {
    _setTestSessionForTests(true)
    const mod = {
      ref: vi.fn((_db, path) => path), query: vi.fn((ref) => ref), orderByChild: vi.fn(), limitToLast: vi.fn(),
      onValue: vi.fn((_q, onSnap) => { onSnap({ forEach: () => false, exists: () => false, val: () => null }); return () => {} }),
      get: vi.fn(async () => ({ exists: () => false, val: () => null, forEach: () => false })),
    }
    _setFirebaseRankingClientForTests({ db: {}, mod })
    useAuthStore.setState({ user: null, status: 'signedOut', progressStatus: 'idle' })
    const view = await render(<UserRanking onBack={() => {}} />)
    expect(mod.onValue).toHaveBeenCalled()
    // Not the QA build: the board is the live one, so no "not real" note.
    expect(view.host.querySelector('[data-testid="ranking-test-note"]')).toBeNull()
    view.unmount()
    expectNoLiveFirebase()
  })
})
