// @vitest-environment jsdom
// T2 (테스트 페이지 P0): 테스트 세션에서는 마스터가 로그인해 있어도 진행도를 불러오지도 묶지도 않고,
// 리다이렉트 로그인 뒤 게스트 기록 이전도 시작하지 않는다.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const MASTER = Object.freeze({ uid: 'master', email: 'zard5388@gmail.com', emailVerified: true, providerIds: ['google.com'] })
const authClient = {
  configured: true,
  redirectSignInUser: null,
  subscribe: vi.fn((listener) => { listener(MASTER); return vi.fn() }),
  signInWithGoogle: vi.fn(async () => MASTER),
  signOut: vi.fn(async () => {}),
}

vi.mock('../lib/testSession.js', () => ({ isTestSession: () => true, isTestSessionPathname: () => true, isQaAppBuild: () => false }))
vi.mock('../lib/firebaseAuth.js', () => ({
  isFirebaseAuthConfigured: vi.fn(() => true),
  createFirebaseAuthClient: vi.fn(async () => authClient),
  peekPersistedGuest: vi.fn(async () => ({ user: { uid: 'guest', isAnonymous: true } })),
  captureGuestSession: vi.fn(async () => {}),
}))
vi.mock('../lib/firebaseProgress.js', () => ({
  setCloudProgressUser: vi.fn(),
  hydrateCloudProgress: vi.fn(async () => true),
  isFirebaseProgressHydrated: vi.fn(() => false),
  flushCloudProgressBeforeSignOut: vi.fn(async () => true),
}))
vi.mock('../lib/guestAccountTransfer.js', () => ({
  hasCapturedGuest: vi.fn(() => true),
  noteSignedInAccount: vi.fn(),
  completeGuestAccountTransfer: vi.fn(async () => ({ status: 'merged' })),
  applyPendingProfileNickname: vi.fn(),
}))
vi.mock('./useGameStore.js', () => ({ useGameStore: { getState: () => ({ reloadPersistentProgress: vi.fn() }) } }))

const { useAuthStore, _resetAuthStoreForTests, syncCloudProgressUser } = await import('./useAuthStore.js')
const progress = await import('../lib/firebaseProgress.js')
const authModule = await import('../lib/firebaseAuth.js')
const transfer = await import('../lib/guestAccountTransfer.js')

function expectNothingTouched() {
  expect(progress.hydrateCloudProgress).not.toHaveBeenCalled()
  expect(progress.setCloudProgressUser).not.toHaveBeenCalled()
  expect(authModule.captureGuestSession).not.toHaveBeenCalled()
  expect(transfer.noteSignedInAccount).not.toHaveBeenCalled()
  expect(transfer.completeGuestAccountTransfer).not.toHaveBeenCalled()
}

describe('auth store in the test session', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    authClient.redirectSignInUser = null
    _resetAuthStoreForTests()
  })

  it('a master restored by redirect is signed in, but progress is never hydrated and no guest transfer starts', async () => {
    authClient.redirectSignInUser = MASTER
    await useAuthStore.getState().initializeAuth()
    await Promise.resolve()
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', user: MASTER, progressStatus: 'idle' })
    expectNothingTouched()
  })

  it('Google sign-in inside the test session does not hydrate or transfer either', async () => {
    await useAuthStore.getState().signInWithGoogle()
    await Promise.resolve()
    expect(useAuthStore.getState()).toMatchObject({ status: 'signedIn', progressStatus: 'idle' })
    syncCloudProgressUser(MASTER)
    expectNothingTouched()
  })
})
