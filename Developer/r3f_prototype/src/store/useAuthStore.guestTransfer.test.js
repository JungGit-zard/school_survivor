// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const calls = []
const authUser = Object.freeze({ uid: 'acct', displayName: 'G' })
const authClient = {
  configured: true,
  redirectSignInUser: null,
  subscribe: vi.fn(() => vi.fn()),
  signInWithGoogle: vi.fn(async () => authUser),
  signOut: vi.fn(async () => {}),
}
const guest = { user: { uid: 'guest-uid', isAnonymous: true }, nickname: '생존학생-uid123' }
const transfer = vi.hoisted(() => ({ captured: false }))

vi.mock('../lib/firebaseAuth.js', () => ({
  isFirebaseAuthConfigured: vi.fn(() => true),
  createFirebaseAuthClient: vi.fn(async () => authClient),
  peekPersistedGuest: vi.fn(async () => guest),
  captureGuestSession: vi.fn(async () => { transfer.captured = true }),
}))
vi.mock('../lib/firebaseProgress.js', () => ({
  setCloudProgressUser: vi.fn(() => calls.push('setCloudProgressUser')),
  hydrateCloudProgress: vi.fn(async () => true),
  isFirebaseProgressHydrated: vi.fn(() => calls.includes('hydrated')),
  flushCloudProgressBeforeSignOut: vi.fn(async () => true),
}))
vi.mock('../lib/guestAccountTransfer.js', () => ({
  hasCapturedGuest: vi.fn(() => transfer.captured),
  noteSignedInAccount: vi.fn(() => calls.push('noteSignedInAccount')),
  completeGuestAccountTransfer: vi.fn(async () => ({ status: 'merged' })),
  applyPendingProfileNickname: vi.fn(() => calls.push('applyPendingProfileNickname')),
}))
vi.mock('./useGameStore.js', () => ({ useGameStore: { getState: () => ({ reloadPersistentProgress: vi.fn() }) } }))

const { useAuthStore, _resetAuthStoreForTests } = await import('./useAuthStore.js')
const transferModule = await import('../lib/guestAccountTransfer.js')
const authModule = await import('../lib/firebaseAuth.js')
const progress = await import('../lib/firebaseProgress.js')

describe('useAuthStore guest → Google transfer wiring', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    calls.length = 0
    transfer.captured = false
    authClient.redirectSignInUser = null
    _resetAuthStoreForTests()
  })

  it('notes the account before progress loading starts and moves the guest records in the background', async () => {
    transfer.captured = true
    await useAuthStore.getState().signInWithGoogle()
    expect(calls.indexOf('noteSignedInAccount')).toBeLessThan(calls.indexOf('setCloudProgressUser'))
    expect(transferModule.completeGuestAccountTransfer).toHaveBeenCalledWith(authUser)
  })

  it('fills the carried nickname after the account progress is loaded, before it reports ready', async () => {
    progress.hydrateCloudProgress.mockImplementationOnce(async () => { calls.push('hydrated'); return true })
    useAuthStore.setState({ user: authUser })
    await useAuthStore.getState().signInWithGoogle()
    await vi.waitFor(() => expect(useAuthStore.getState().progressStatus).toBe('ready'))
    expect(transferModule.applyPendingProfileNickname).toHaveBeenCalledWith(authUser)
  })

  it('does not start a transfer when no guest was captured', async () => {
    await useAuthStore.getState().signInWithGoogle()
    expect(transferModule.noteSignedInAccount).not.toHaveBeenCalled()
    expect(transferModule.completeGuestAccountTransfer).not.toHaveBeenCalled()
  })

  it('after a finished redirect sign-in, captures this device guest and moves its records', async () => {
    authClient.redirectSignInUser = authUser
    await useAuthStore.getState().initializeAuth()
    expect(authModule.peekPersistedGuest).toHaveBeenCalledOnce()
    expect(authModule.captureGuestSession).toHaveBeenCalledWith(guest)
    expect(transferModule.completeGuestAccountTransfer).toHaveBeenCalledWith(authUser)
  })
})
