import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  hydrated: true,
  profile: { nickname: '' },
  save: vi.fn(async () => true),
  readGuestNickname: vi.fn(async () => ''),
  endGuestSession: vi.fn(async () => {}),
  readAccountProfileNickname: vi.fn(async () => ''),
  saveAccountRankingNickname: vi.fn(async () => true),
  rememberAccountRankingNickname: vi.fn(),
  transferGuestRankingEntries: vi.fn(async () => ({ moved: [], kept: [], removed: [], failed: [] })),
}))

vi.mock('./firebaseProgress.js', () => ({
  isFirebaseProgressHydrated: () => m.hydrated,
  getFirebaseProgressRuntimeSnapshot: () => ({ profile: { ...m.profile } }),
  updateFirebasePlayerProfile: (mutator) => { m.profile = mutator({ ...m.profile }) },
  requestCloudProgressSave: (...args) => m.save(...args),
}))
vi.mock('./guestRankingIdentity.js', () => ({
  readGuestNickname: (...args) => m.readGuestNickname(...args),
  endGuestSession: (...args) => m.endGuestSession(...args),
}))
vi.mock('./firebaseRanking.js', () => ({
  readAccountProfileNickname: (...args) => m.readAccountProfileNickname(...args),
  saveAccountRankingNickname: (...args) => m.saveAccountRankingNickname(...args),
  rememberAccountRankingNickname: (...args) => m.rememberAccountRankingNickname(...args),
  transferGuestRankingEntries: (...args) => m.transferGuestRankingEntries(...args),
}))

import {
  _resetGuestAccountTransferForTests,
  applyPendingProfileNickname,
  captureGuestForSignIn,
  completeGuestAccountTransfer,
  hasCapturedGuest,
  noteSignedInAccount,
} from './guestAccountTransfer.js'

const GUEST = { user: { uid: 'guest-uid', isAnonymous: true }, nickname: '생존학생-uid123' }

beforeEach(() => {
  _resetGuestAccountTransferForTests()
  vi.clearAllMocks()
  m.hydrated = true
  m.profile = { nickname: '' }
})

describe('guest → Google account transfer', () => {
  it('does nothing when no guest was captured for this sign-in', async () => {
    expect(hasCapturedGuest()).toBe(false)
    expect(await completeGuestAccountTransfer({ uid: 'acct' })).toEqual({ status: 'none' })
    expect(m.transferGuestRankingEntries).not.toHaveBeenCalled()
  })

  it('linked (same uid): moves nothing, fills an empty profile nickname with the guest one and ends the guest session', async () => {
    captureGuestForSignIn(GUEST)
    const account = { uid: 'guest-uid' }
    noteSignedInAccount(account)
    const result = await completeGuestAccountTransfer(account)
    expect(result).toMatchObject({ status: 'linked', nickname: '생존학생-uid123' })
    expect(m.transferGuestRankingEntries).not.toHaveBeenCalled()
    expect(m.profile.nickname).toBe('생존학생-uid123')
    expect(m.save).toHaveBeenCalledOnce()
    expect(m.rememberAccountRankingNickname).toHaveBeenCalledWith('guest-uid', '생존학생-uid123')
    expect(m.endGuestSession).toHaveBeenCalledWith()
  })

  it('merge into an account without its own nickname: keeps the guest nickname and moves the records', async () => {
    captureGuestForSignIn(GUEST)
    const account = { uid: 'acct' }
    noteSignedInAccount(account)
    const result = await completeGuestAccountTransfer(account)
    expect(result.status).toBe('merged')
    expect(m.saveAccountRankingNickname).toHaveBeenCalledWith(account, '생존학생-uid123')
    expect(m.transferGuestRankingEntries).toHaveBeenCalledWith(
      expect.objectContaining({ uid: 'guest-uid', isAnonymous: true }), account, '생존학생-uid123')
    expect(m.profile.nickname).toBe('생존학생-uid123')
    expect(m.endGuestSession).toHaveBeenCalledWith({ removeProfile: true })
  })

  it('merge into an account that already has its own nickname: keeps that nickname and never touches the save', async () => {
    m.readAccountProfileNickname.mockResolvedValueOnce('내 계정 닉')
    m.profile = { nickname: '내 계정 닉' }
    captureGuestForSignIn(GUEST)
    const account = { uid: 'acct' }
    noteSignedInAccount(account)
    await completeGuestAccountTransfer(account)
    expect(m.saveAccountRankingNickname).not.toHaveBeenCalled()
    expect(m.transferGuestRankingEntries).toHaveBeenCalledWith(expect.anything(), account, '내 계정 닉')
    expect(m.profile.nickname).toBe('내 계정 닉')
    expect(m.save).not.toHaveBeenCalled()
  })

  it('keeps the guest session (and its records) when the move fails, so a later sign-in can retry', async () => {
    m.transferGuestRankingEntries.mockResolvedValueOnce({ moved: [], kept: [], removed: [], failed: ['x'], reason: 'transferFailed' })
    captureGuestForSignIn(GUEST)
    const result = await completeGuestAccountTransfer({ uid: 'acct' })
    expect(result).toMatchObject({ status: 'failed', reason: 'transferFailed' })
    expect(m.endGuestSession).not.toHaveBeenCalled()
  })

  it('does not move anything when the account nickname cannot be read', async () => {
    m.readAccountProfileNickname.mockRejectedValueOnce(new Error('offline'))
    captureGuestForSignIn(GUEST)
    expect(await completeGuestAccountTransfer({ uid: 'acct' })).toMatchObject({ status: 'failed', reason: 'profileUnreadable' })
    expect(m.transferGuestRankingEntries).not.toHaveBeenCalled()
    expect(m.endGuestSession).not.toHaveBeenCalled()
  })

  it('reads the guest nickname when it was not known at sign-in time', async () => {
    m.readGuestNickname.mockResolvedValueOnce('내닉네임')
    captureGuestForSignIn({ user: GUEST.user, nickname: '' })
    await completeGuestAccountTransfer({ uid: 'acct' })
    expect(m.transferGuestRankingEntries).toHaveBeenCalledWith(expect.anything(), { uid: 'acct' }, '내닉네임')
  })

  it('applies the pending nickname only after the progress is hydrated, and only into an empty profile nickname', () => {
    captureGuestForSignIn(GUEST)
    noteSignedInAccount({ uid: 'acct' })
    m.hydrated = false
    expect(applyPendingProfileNickname({ uid: 'acct' })).toBe(false)
    m.hydrated = true
    m.profile = { nickname: '이미있음' }
    expect(applyPendingProfileNickname({ uid: 'acct' })).toBe(false)
    expect(m.profile.nickname).toBe('이미있음')
    expect(m.save).not.toHaveBeenCalled()
  })
})
