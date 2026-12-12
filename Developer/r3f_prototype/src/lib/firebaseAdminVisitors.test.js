import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
const guest = vi.hoisted(() => ({ identity: vi.fn(), client: vi.fn() }))
vi.mock('./guestRankingIdentity.js', () => ({ getRankingUser: guest.identity, getGuestRankingClient: guest.client }))
import { _setFirebaseAdminVisitorsClientForTests, fetchAdminVisitors, recordAdminVisitor, deleteAdminVisitor, resumeAdminVisitorRecording, setAdminVisitorInternal, ALL_TIME_GLOBAL_RANKING_PATH, VISIT_ORIGIN_URL } from './firebaseAdminVisitors.js'

const master = { uid: 'qa-master', email: 'zard5388@gmail.com', emailVerified: true, providerIds: ['google.com'] }
const SV = { '.sv': 'timestamp' }

// (beforeEach/afterEach below are top-level and apply here too.)
describe('master-only manual internal mark', () => {
  const setChild = (path, value) => {
    const [, uid, key] = path.split('/')
    rows[uid] = { ...(rows[uid] ?? {}), [key]: value }
  }
  const prepare = () => {
    rows = { other: { uid: 'other', nickname: '손님', lastVisitedAt: 5 } }
    mod.set = vi.fn(async (path, value) => setChild(path, value))
    mod.remove = vi.fn(async (path) => { const [, uid, key] = path.split('/'); delete rows[uid][key] })
  }

  it('master sets internal:true on that child only', async () => {
    prepare()
    await setAdminVisitorInternal(master, 'other', true)
    expect(mod.set).toHaveBeenCalledWith('adminVisitors/other/internal', true)
    expect(mod.remove).not.toHaveBeenCalled()
    expect(rows.other).toEqual({ uid: 'other', nickname: '손님', lastVisitedAt: 5, internal: true })
  })

  it('master clears it by removing the child (never writes false)', async () => {
    prepare()
    rows.other.internal = true
    await setAdminVisitorInternal(master, 'other', false)
    expect(mod.remove).toHaveBeenCalledWith('adminVisitors/other/internal')
    expect(mod.set).not.toHaveBeenCalled()
    expect(rows.other).toEqual({ uid: 'other', nickname: '손님', lastVisitedAt: 5 })
    await setAdminVisitorInternal(master, 'other', 'true')
    expect(mod.set).not.toHaveBeenCalled()
  })

  it.each([null, { uid: 'qa-guest', isAnonymous: true }, { ...master, emailVerified: false }])('rejects a non-master caller: %s', async (user) => {
    prepare()
    await expect(setAdminVisitorInternal(user, 'other', true)).rejects.toThrow('최고관리자')
    expect(mod.set).not.toHaveBeenCalled()
    expect(mod.remove).not.toHaveBeenCalled()
  })

  it.each(['', 'a/b', '../x', 'a.b', null, 7])('rejects a bad uid: %s', async (uid) => {
    prepare()
    await expect(setAdminVisitorInternal(master, uid, true)).rejects.toThrow('식별자')
    expect(mod.set).not.toHaveBeenCalled()
    expect(mod.remove).not.toHaveBeenCalled()
  })
})
let rows, ranking, mod, visitOrigin
const snapshotOf = (value) => ({ exists: () => Object.keys(value).length > 0, val: () => structuredClone(value) })
beforeEach(() => {
  rows = {}
  ranking = {}
  mod = {
    ref: (_, path) => path,
    serverTimestamp: () => SV,
    get: vi.fn(async (path) => snapshotOf(path === ALL_TIME_GLOBAL_RANKING_PATH ? ranking : rows)),
    remove: vi.fn(async (path) => { delete rows[path.split('/').at(-1)] }),
    runTransaction: vi.fn(async (path, mutate) => {
      const uid = path.split('/').at(-1)
      rows[uid] = mutate(rows[uid] ?? null)
      return { committed: true }
    }),
  }
  _setFirebaseAdminVisitorsClientForTests({ db: {}, mod })
  guest.identity.mockReset().mockImplementation(async (user) => user ?? { uid: 'qa-guest', isAnonymous: true, displayName: '테스트 게스트' })
  guest.client.mockReset().mockResolvedValue({ db: {}, mod })
  // Behave like a production page outside our network unless a test says otherwise.
  vi.stubEnv('DEV', false)
  visitOrigin = vi.fn(async () => ({ ok: true, json: async () => ({ internal: false }) }))
  vi.stubGlobal('fetch', visitOrigin)
})
afterEach(() => {
  _setFirebaseAdminVisitorsClientForTests(null)
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('protected admin visitor directory', () => {
  it('deletes only the provided authenticated UID without looking up or creating an identity', async () => {
    rows = { 'qa-own': { uid: 'qa-own' }, 'qa-other': { uid: 'qa-other' } }
    await deleteAdminVisitor({ uid: 'qa-own' })
    expect(mod.remove).toHaveBeenCalledWith('adminVisitors/qa-own')
    expect(rows).toEqual({ 'qa-other': { uid: 'qa-other' } })
    expect(guest.identity).not.toHaveBeenCalled()
    expect(guest.client).not.toHaveBeenCalled()
  })

  it('rejects missing identity and never creates a guest to perform deletion', async () => {
    await expect(deleteAdminVisitor(null)).rejects.toThrow('본인 인증')
    _setFirebaseAdminVisitorsClientForTests(null)
    await expect(deleteAdminVisitor({ uid: 'qa-guest', isAnonymous: true })).rejects.toThrow('게스트 인증')
    expect(guest.identity).not.toHaveBeenCalled()
    expect(guest.client).not.toHaveBeenCalled()
    expect(mod.remove).not.toHaveBeenCalled()
  })
  it.each([null, {}, { ...master, emailVerified: false }, { ...master, email: 'other@example.com' }, { ...master, providerIds: ['password'] }])('rejects non-master reads before the database client: %s', async (user) => {
    await expect(fetchAdminVisitors(user)).rejects.toThrow('최고관리자')
    expect(mod.get).not.toHaveBeenCalled()
  })

  it('allows only the verified Google master to read private email rows, newest first', async () => {
    rows = { a: { email: 'a@example.com', lastVisitedAt: 10 }, b: { authType: 'anonymous', lastVisitedAt: 20 } }
    expect((await fetchAdminVisitors(master)).map((r) => r.uid)).toEqual(['b', 'a'])
    expect(mod.get).toHaveBeenCalledWith('adminVisitors')
  })

  it('records the existing Google identity in the protected path and uses server event time', async () => {
    await recordAdminVisitor({ uid: 'qa-google', email: 'actual@example.com', emailVerified: true, providerIds: ['google.com'], displayName: '실제 닉네임' })
    expect(rows['qa-google']).toEqual({ uid: 'qa-google', nickname: '실제 닉네임', authType: 'google.com', email: 'actual@example.com', firstVisitedAt: SV, lastVisitedAt: SV })
    expect(mod.runTransaction.mock.calls[0][0]).toBe('adminVisitors/qa-google')
    expect(guest.client).not.toHaveBeenCalled()
  })

  it('reuses the single guest identity/client without inventing a Google email', async () => {
    _setFirebaseAdminVisitorsClientForTests(null)
    await recordAdminVisitor(null)
    expect(guest.identity).toHaveBeenCalledTimes(1)
    expect(guest.client).toHaveBeenCalledTimes(1)
    expect(rows['qa-guest']).toMatchObject({ uid: 'qa-guest', authType: 'anonymous' })
    expect(rows['qa-guest']).not.toHaveProperty('email')
  })

  it('retains first actual visit while refreshing only the latest server timestamp', async () => {
    rows['qa-guest'] = { uid: 'qa-guest', firstVisitedAt: 123, lastVisitedAt: 456 }
    await recordAdminVisitor(null)
    expect(rows['qa-guest'].firstVisitedAt).toBe(123)
    expect(rows['qa-guest'].lastVisitedAt).toEqual(SV)
  })

  it('preserves historical provenance without turning import time into a visit', async () => {
    rows['qa-guest'] = { uid: 'qa-guest', provenance: 'historical-ranking-auth', importedAt: 100, historicalLastPlayedAt: 50, linkedGoogleEmail: 'linked@example.com' }
    await recordAdminVisitor(null)
    expect(rows['qa-guest']).toMatchObject({ provenance: 'historical-ranking-auth', importedAt: 100, historicalLastPlayedAt: 50, linkedGoogleEmail: 'linked@example.com', firstVisitedAt: SV, lastVisitedAt: SV })
  })

  it('keeps unknown authentication explicitly unknown and never copies arbitrary email or tokens', async () => {
    await recordAdminVisitor({ uid: 'qa-unknown', email: 'unverified@example.com', token: 'do-not-copy', createdAt: 1 })
    expect(rows['qa-unknown'].authType).toBe('unknown')
    expect(rows['qa-unknown']).not.toHaveProperty('email')
    expect(rows['qa-unknown']).not.toHaveProperty('token')
    expect(rows['qa-unknown']).not.toHaveProperty('createdAt')
  })

  it('rejects unverified claimed Google identity and reports failed commits', async () => {
    await expect(recordAdminVisitor({ uid: 'qa-invalid', email: 'a@example.com', providerIds: ['google.com'] })).rejects.toThrow('인증된 Google')
    expect(mod.runTransaction).not.toHaveBeenCalled()
    mod.runTransaction.mockResolvedValueOnce({ committed: false })
    await expect(recordAdminVisitor(null)).rejects.toThrow('저장되지')
  })
})

describe('stage entry stamp (2026-12-11: entering a stage = human)', () => {
  it('stamps lastStageEnteredAt with server time on a stage-entry visit', async () => {
    await recordAdminVisitor(null, { enteredStage: true })
    expect(rows['qa-guest'].lastStageEnteredAt).toEqual(SV)
    expect(mod.runTransaction).toHaveBeenCalledTimes(1)
  })

  it('a non-stage visit preserves the stored stamp and never invents one', async () => {
    await recordAdminVisitor(null)
    expect(rows['qa-guest']).not.toHaveProperty('lastStageEnteredAt')
    rows['qa-guest'] = { ...rows['qa-guest'], firstVisitedAt: 1, lastStageEnteredAt: 777 }
    await recordAdminVisitor(null, { enteredStage: false })
    expect(rows['qa-guest'].lastStageEnteredAt).toBe(777)
    await recordAdminVisitor(null, { enteredStage: 'yes' })
    expect(rows['qa-guest'].lastStageEnteredAt).toBe(777)
  })
})

describe('internal (our own test) marker', () => {
  it('marks a visit internal when the edge says so, without echoing anything else', async () => {
    visitOrigin.mockResolvedValue({ ok: true, json: async () => ({ internal: true, ip: 'must-not-copy' }) })
    await recordAdminVisitor(null)
    expect(visitOrigin).toHaveBeenCalledWith(VISIT_ORIGIN_URL, expect.objectContaining({ cache: 'no-store' }))
    expect(rows['qa-guest'].internal).toBe(true)
    expect(rows['qa-guest']).not.toHaveProperty('ip')
  })

  it('never writes internal:false and keeps a stored true (sticky across page loads)', async () => {
    await recordAdminVisitor(null)
    expect(rows['qa-guest']).not.toHaveProperty('internal')
    rows['qa-guest'] = { ...rows['qa-guest'], firstVisitedAt: 1, internal: true }
    _setFirebaseAdminVisitorsClientForTests({ db: {}, mod }) // new page load, edge now says not internal
    await recordAdminVisitor(null)
    expect(rows['qa-guest'].internal).toBe(true)
  })

  it('looks up the origin once per page load', async () => {
    await recordAdminVisitor(null)
    await recordAdminVisitor(null, { enteredStage: true })
    expect(visitOrigin).toHaveBeenCalledTimes(1)
  })

  it('treats a dev build or an automated browser as internal without asking the edge', async () => {
    vi.stubEnv('DEV', true)
    await recordAdminVisitor(null)
    expect(rows['qa-guest'].internal).toBe(true)
    vi.stubEnv('DEV', false)
    _setFirebaseAdminVisitorsClientForTests({ db: {}, mod })
    rows = {}
    vi.stubGlobal('navigator', { webdriver: true })
    await recordAdminVisitor(null)
    expect(rows['qa-guest'].internal).toBe(true)
    expect(visitOrigin).not.toHaveBeenCalled()
  })

  it.each([
    ['network error', () => Promise.reject(new Error('offline'))],
    ['non-JSON answer', async () => ({ ok: true, json: async () => { throw new SyntaxError('html') } })],
    ['HTTP error', async () => ({ ok: false, json: async () => ({ internal: true }) })],
    ['truthy non-boolean', async () => ({ ok: true, json: async () => ({ internal: 'true' }) })],
  ])('a failed lookup (%s) still records the visit as not internal', async (_, answer) => {
    visitOrigin.mockImplementation(answer)
    expect(await recordAdminVisitor(null, { enteredStage: true })).toMatchObject({ recorded: true })
    expect(rows['qa-guest']).not.toHaveProperty('internal')
    expect(rows['qa-guest'].lastStageEnteredAt).toEqual(SV)
    expect(mod.runTransaction).toHaveBeenCalledTimes(1)
  })

  it('a hanging lookup times out and the visit is still recorded', async () => {
    vi.useFakeTimers()
    visitOrigin.mockImplementation(() => new Promise(() => {}))
    const visit = recordAdminVisitor(null)
    await vi.advanceTimersByTimeAsync(2000)
    expect(await visit).toMatchObject({ recorded: true })
    expect(rows['qa-guest']).not.toHaveProperty('internal')
  })
})

describe('admin list ranking play time', () => {
  it('attaches rankingPlayedAt (lastPlayedAt, else submittedAt) in memory only', async () => {
    rows = { a: { lastVisitedAt: 30 }, b: { lastVisitedAt: 20 }, c: { lastVisitedAt: 10 } }
    ranking = { a: { submittedAt: 5, lastPlayedAt: 9 }, b: { submittedAt: 7 }, z: { submittedAt: 1 } }
    const list = await fetchAdminVisitors(master)
    expect(mod.get).toHaveBeenCalledWith(ALL_TIME_GLOBAL_RANKING_PATH)
    expect(list.map((r) => [r.uid, r.rankingPlayedAt])).toEqual([['a', 9], ['b', 7], ['c', undefined]])
    expect(list.find((r) => r.uid === 'c')).not.toHaveProperty('rankingPlayedAt')
    expect(rows.a).not.toHaveProperty('rankingPlayedAt')
    expect(list.map((r) => r.uid)).not.toContain('z')
  })

  it('still returns visitor rows when the ranking read fails', async () => {
    rows = { a: { lastVisitedAt: 10 } }
    mod.get.mockImplementation(async (path) => {
      if (path === ALL_TIME_GLOBAL_RANKING_PATH) throw new Error('permission_denied')
      return snapshotOf(rows)
    })
    const list = await fetchAdminVisitors(master)
    expect(list).toEqual([{ uid: 'a', lastVisitedAt: 10 }])
  })
})

it('drains an in-flight visit before removal and blocks new visits until deletion failure is explicitly resumed', async () => {
  const user = { uid: 'qa-race', isAnonymous: true }
  let release
  const original = mod.runTransaction.getMockImplementation()
  mod.runTransaction.mockImplementationOnce(async (...args) => {
    await new Promise(resolve => { release = resolve })
    return original(...args)
  })
  const visit = recordAdminVisitor(user)
  await vi.waitFor(() => expect(release).toBeTypeOf('function'))
  const deletion = deleteAdminVisitor(user)
  expect(mod.remove).not.toHaveBeenCalled()
  expect(await recordAdminVisitor(user)).toMatchObject({ recorded: false, deleting: true })
  release()
  await visit
  await deletion
  expect(rows[user.uid]).toBeUndefined()
  expect(await recordAdminVisitor(user)).toMatchObject({ recorded: false })
  resumeAdminVisitorRecording(user)
  await recordAdminVisitor(user)
  expect(rows[user.uid]).toBeDefined()
})
it('blocks an identity resolution that finishes after deletion', async () => {
  const user = { uid: 'qa-late', isAnonymous: true }
  let release
  guest.identity.mockImplementationOnce(() => new Promise(resolve => { release = resolve }))
  const late = recordAdminVisitor(user)
  await deleteAdminVisitor(user)
  release(user)
  expect(await late).toMatchObject({ recorded: false, deleting: true })
  expect(mod.runTransaction).not.toHaveBeenCalled()
  expect(rows[user.uid]).toBeUndefined()
})
it('serializes concurrent visits for one uid so a queued transaction never re-stamps firstVisitedAt', async () => {
  // Live RTDB rejects overlapping transactions here: the 2nd sees the 1st's
  // unresolved serverTimestamp placeholder and the immutable firstVisitedAt rule denies it.
  let active = 0
  let maxActive = 0
  const original = mod.runTransaction.getMockImplementation()
  mod.runTransaction.mockImplementation(async (...args) => {
    active += 1
    maxActive = Math.max(maxActive, active)
    await new Promise(resolve => setTimeout(resolve, 5))
    try { return await original(...args) } finally { active -= 1 }
  })
  const results = await Promise.all([recordAdminVisitor(null), recordAdminVisitor(null), recordAdminVisitor(null)])
  expect(results.every(result => result.recorded === true)).toBe(true)
  expect(mod.runTransaction).toHaveBeenCalledTimes(3)
  expect(maxActive).toBe(1)
})
