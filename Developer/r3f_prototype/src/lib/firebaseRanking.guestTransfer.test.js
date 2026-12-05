import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 게스트 → 이미 있던 Google 계정(merge): 보드마다 더 좋은 기록 하나만 계정 uid로, 그 뒤에만 게스트 엔트리 삭제.
vi.mock('./adminConfig.js', () => ({ getAdminRankingSeasonConfig: () => ({}) }))
vi.mock('./guestRankingIdentity.js', () => ({ getGuestRankingClient: vi.fn(), getGuestRankingNicknameForUid: () => '' }))

import {
  _setFirebaseRankingClientForTests,
  deleteRankingEntriesForUser,
  rememberAccountRankingNickname,
  saveAccountRankingNickname,
  submitRun,
  transferGuestRankingEntries,
} from './firebaseRanking.js'

const GUEST = { uid: 'guest-uid', isAnonymous: true, displayName: '생존학생-uid123' }
const ACCOUNT = { uid: 'acct-uid', displayName: 'Real Google Name' }
const STAGE1_ALL = 'rankingService/v1/public/all-time/stage/stage1/allTime/all-time/entries'
const GLOBAL_ALL = 'rankingService/v1/public/all-time/global/allTime/all-time/entries'

function entry(uid, score, extra = {}) {
  return { uid, displayName: 'x', score, timeMs: 1000, cleared: false, stageId: 'stage1', submittedAt: 1, ...extra }
}

function fakeDb(initial = {}) {
  const rows = { ...initial }
  const mod = {
    ref: (_db, path) => ({ path: path ?? '' }),
    get: vi.fn(async (ref) => ({ exists: () => rows[ref.path] != null, val: () => structuredClone(rows[ref.path]) })),
    set: vi.fn(async (ref, value) => { rows[ref.path] = value }),
    remove: vi.fn(async (ref) => {
      for (const key of Object.keys(rows)) if (key === ref.path || key.startsWith(`${ref.path}/`)) delete rows[key]
    }),
    update: vi.fn(async (ref, patch) => {
      if (ref.path) { rows[ref.path] = { ...rows[ref.path], ...patch }; return }
      for (const [path, value] of Object.entries(patch)) rows[path] = value
    }),
  }
  _setFirebaseRankingClientForTests({ db: {}, mod })
  return { rows, mod }
}

beforeEach(() => vi.stubEnv('VITE_FIREBASE_DATABASE_URL', 'https://qa.invalid'))
afterEach(() => { vi.unstubAllEnvs(); _setFirebaseRankingClientForTests(null) })

describe('transferGuestRankingEntries', () => {
  it('keeps the higher best per board under the account uid, renames it, then removes the guest entries', async () => {
    const { rows } = fakeDb({
      [`${STAGE1_ALL}/guest-uid`]: entry('guest-uid', 500, { lastPlayedAt: 9 }),
      [`${STAGE1_ALL}/acct-uid`]: entry('acct-uid', 200, { lastPlayedAt: 20 }),
      [`${GLOBAL_ALL}/guest-uid`]: entry('guest-uid', 100),
      [`${GLOBAL_ALL}/acct-uid`]: entry('acct-uid', 900),
    })

    const result = await transferGuestRankingEntries(GUEST, ACCOUNT, '생존학생-uid123')

    // stage1: the guest best (500) wins; the later play time is kept so the rule's lastPlayedAt check passes.
    expect(rows[`${STAGE1_ALL}/acct-uid`]).toMatchObject({ uid: 'acct-uid', score: 500, displayName: '생존학생-uid123', lastPlayedAt: 20 })
    // global: the account best (900) stays; only the display name follows the kept nickname.
    expect(rows[`${GLOBAL_ALL}/acct-uid`]).toMatchObject({ uid: 'acct-uid', score: 900, displayName: '생존학생-uid123' })
    expect(rows[`${STAGE1_ALL}/guest-uid`]).toBeUndefined()
    expect(rows[`${GLOBAL_ALL}/guest-uid`]).toBeUndefined()
    expect(result.moved).toContain(`${STAGE1_ALL}/acct-uid`)
    expect(result.kept).toContain(`${GLOBAL_ALL}/acct-uid`)
    expect(result.failed).toEqual([])
  })

  it('never lowers an account best (every write keeps score >= the existing one)', async () => {
    const { rows } = fakeDb({
      [`${STAGE1_ALL}/guest-uid`]: entry('guest-uid', 10),
      [`${STAGE1_ALL}/acct-uid`]: entry('acct-uid', 10, { timeMs: 500 }),
    })
    await transferGuestRankingEntries(GUEST, ACCOUNT, 'Name')
    expect(rows[`${STAGE1_ALL}/acct-uid`]).toMatchObject({ score: 10, timeMs: 500 })
  })

  it('leaves the guest entries in place when the account write fails', async () => {
    const { rows, mod } = fakeDb({ [`${STAGE1_ALL}/guest-uid`]: entry('guest-uid', 500) })
    mod.update.mockRejectedValueOnce(Object.assign(new Error('denied'), { code: 'PERMISSION_DENIED' }))
    const result = await transferGuestRankingEntries(GUEST, ACCOUNT, 'Name')
    expect(result.reason).toBe('transferFailed')
    expect(rows[`${STAGE1_ALL}/guest-uid`]).toMatchObject({ score: 500 })
    expect(mod.remove).not.toHaveBeenCalled()
  })

  it('does nothing for the same uid (a linked account already owns the entries)', async () => {
    const { mod } = fakeDb()
    expect(await transferGuestRankingEntries(GUEST, { ...ACCOUNT, uid: 'guest-uid' })).toMatchObject({ reason: 'sameUser' })
    expect(mod.get).not.toHaveBeenCalled()
  })
})

describe('account ranking nickname (carried over from the guest)', () => {
  it('is used for a signed-in submission when the account has no saved profile nickname', async () => {
    const { rows } = fakeDb({ 'rankingService/v1/guestProfiles/acct-uid/nickname': '생존학생-uid123' })
    await submitRun(ACCOUNT, { stageId: 'stage1', score: 5, timeMs: 5000 })
    expect(rows[`${STAGE1_ALL}/acct-uid`].displayName).toBe('생존학생-uid123')
  })

  it('falls back to the Google name when there is none', async () => {
    const { rows } = fakeDb()
    await submitRun(ACCOUNT, { stageId: 'stage1', score: 5, timeMs: 5000 })
    expect(rows[`${STAGE1_ALL}/acct-uid`].displayName).toBe('Real Google Name')
  })

  it('remembers a carried nickname without another read, and saves it under the account uid', async () => {
    const { rows, mod } = fakeDb()
    rememberAccountRankingNickname('acct-uid', '내닉네임')
    await submitRun(ACCOUNT, { stageId: 'stage1', score: 5, timeMs: 5000 })
    expect(rows[`${STAGE1_ALL}/acct-uid`].displayName).toBe('내닉네임')
    expect(mod.get.mock.calls.some(([ref]) => ref.path.includes('guestProfiles'))).toBe(false)
    expect(await saveAccountRankingNickname(ACCOUNT, '새닉네임')).toBe(true)
    expect(rows['rankingService/v1/guestProfiles/acct-uid/nickname']).toBe('새닉네임')
  })

  it('is removed with the account ranking data on account deletion', async () => {
    const { rows } = fakeDb({ 'rankingService/v1/guestProfiles/acct-uid/nickname': '생존학생-uid123' })
    await deleteRankingEntriesForUser(ACCOUNT)
    expect(rows['rankingService/v1/guestProfiles/acct-uid/nickname']).toBeUndefined()
  })
})
