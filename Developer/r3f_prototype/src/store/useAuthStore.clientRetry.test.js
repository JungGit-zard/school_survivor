// @vitest-environment jsdom
// 2026-12-23: 로그인 코드를 한 번 못 불러오면(네트워크) 실패한 약속을 계속 돌려줘서, 새로고침 전까지 로그인을 눌러도 늘 실패했다.
import { beforeEach, expect, it, vi } from 'vitest'

const USER = Object.freeze({ uid: 'retry-user' })
const client = {
  configured: true,
  subscribe: vi.fn(() => vi.fn()),
  signInWithGoogle: vi.fn(async () => USER),
  signOut: vi.fn(async () => {}),
}

vi.mock('../lib/firebaseAuth.js', () => ({
  isFirebaseAuthConfigured: vi.fn(() => true),
  createFirebaseAuthClient: vi.fn(),
}))
vi.mock('../lib/firebaseProgress.js', () => ({
  setCloudProgressUser: vi.fn(),
  hydrateCloudProgress: vi.fn(async () => true),
  isFirebaseProgressHydrated: vi.fn(() => false),
}))
vi.mock('./useGameStore.js', () => ({ useGameStore: { getState: () => ({}) } }))

const { useAuthStore, _resetAuthStoreForTests } = await import('./useAuthStore.js')
const { createFirebaseAuthClient } = await import('../lib/firebaseAuth.js')
const store = () => useAuthStore.getState()
const loadError = () => new TypeError('Failed to fetch dynamically imported module')

beforeEach(() => {
  vi.clearAllMocks()
  _resetAuthStoreForTests()
})

it('tries to load the sign-in code again on every later tap, and only until it is loaded', async () => {
  createFirebaseAuthClient.mockRejectedValueOnce(loadError()).mockRejectedValueOnce(loadError()).mockResolvedValue(client)
  await store().initializeAuth() // 게임을 켤 때 실패
  expect(store()).toMatchObject({ status: 'error', user: null })

  await expect(store().signInWithGoogle()).resolves.toBeNull() // 아직 끊김
  expect(store()).toMatchObject({ status: 'error', user: null, signingIn: false })

  await expect(store().signInWithGoogle()).resolves.toEqual(USER) // 연결됨: 새로고침 없이 된다
  expect(store()).toMatchObject({ status: 'signedIn', user: USER, error: null, signingIn: false })

  await store().signInWithGoogle()
  expect(createFirebaseAuthClient).toHaveBeenCalledTimes(3) // 한 번 불러온 뒤에는 그대로 쓴다
})
