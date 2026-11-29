// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const firebaseSdk = vi.hoisted(() => ({
  getApps: vi.fn(() => {
    throw new Error('Firebase SDK must not be constructed by Vitest.')
  }),
  getApp: vi.fn(),
  initializeApp: vi.fn(),
}))

const databaseSdk = vi.hoisted(() => ({
  getDatabase: vi.fn(),
  ref: vi.fn(),
  get: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  runTransaction: vi.fn(),
}))

vi.mock('firebase/app', () => firebaseSdk)
vi.mock('firebase/database', () => databaseSdk)
import {
  _resetFirebaseProgressForTests,
  _setFirebaseProgressClientForTests as injectProgressClient,
  applyCloudProgressSnapshot,
  buildCloudProgressSnapshot,
  buildCloudUserProfile,
  consumeFirebaseProgressSaveWarning,
  createFirebaseProgressClient,
  getFirebaseProgressRuntimeSnapshot,
  getUserProgressPath,
  hydrateCloudProgress,
  installPlayerStorageFatalGuard,
  isFirebaseProgressConfigured,
  isFirebaseProgressHydrated,
  readFirebasePlayerProgress,
  readFirebasePlayerProgressOrDefault,
  recordPlayActivity,
  requestCloudProgressSave,
  setCloudProgressUser,
  updateFirebasePlayerProgress,
} from './firebaseProgress.js'
import { PLAYER_APPEARANCE_VALUES } from './playerAppearance.js'
import { SAVABLE_PLAYER_OUTFIT_IDS as PLAYER_OUTFIT_IDS } from './playerOutfitIds.js'
import { RECORD_KEYS } from './playerRecords.js'
import { setUnlocked } from './weaponUnlocks.js'
import { purchase as purchasePassive } from './passiveUpgrades.js'
import { saveNicknameForUser } from './userNickname.js'

const COMPLETE_ENV = {
  VITE_FIREBASE_API_KEY: 'api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'school-survivor.firebaseapp.com',
  VITE_FIREBASE_DATABASE_URL: 'https://school-survivor-default-rtdb.asia-southeast1.firebasedatabase.app',
  VITE_FIREBASE_PROJECT_ID: 'school-survivor',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
}

const USER = { uid: 'uid-1', displayName: 'Tester', email: 'tester@example.com', photoURL: 'https://example.com/me.png' }

// Adapter for tests written against a `save(path, payload)` transport. 2026-11-19: it is path-aware
// like RTDB. A progress save is a transaction on users/{uid}/progress (payload = the progress node);
// top-level leaves and stage results are a multi-path update on users/{uid} (payload = the values).
// `save` is called once per write, after the write is applied to the in-memory node.
const PROGRESS_WRITE = /\/progress$/
const isProgressSave = ([path]) => PROGRESS_WRITE.test(path)
function _setFirebaseProgressClientForTests(client) {
  if (client.transaction || client.update || !client.save) return injectProgressClient(client)
  let remote = null
  const node = () => remote ?? (isFirebaseProgressHydrated(USER) ? buildCloudProgressSnapshot() : remoteSnapshot())
  injectProgressClient({ ...client,
    ...(client.load ? {
      load: async (...args) => { remote = await client.load(...args); return structuredClone(remote) },
      // One logical read of the named children of the user node.
      loadFields: async (path, fields) => {
        remote = await client.load(path)
        return remote && typeof remote === 'object' ? Object.fromEntries(fields.map(field => [field, structuredClone(remote[field] ?? null)])) : null
      },
    } : {}),
    increment: delta => ({ '.sv': { increment: delta } }),
    transaction: async (path, mutate) => {
      const current = node()
      const sub = PROGRESS_WRITE.test(path)
      const next = mutate(structuredClone(sub ? current.progress : current))
      if (next === undefined) return { committed: false, snapshot: { val: () => structuredClone(sub ? current.progress : current) } }
      await client.save(path, next)
      remote = sub ? { ...structuredClone(current), progress: structuredClone(next) } : structuredClone(next)
      return { committed: true, snapshot: { val: () => structuredClone(sub ? remote.progress : remote) } }
    },
    update: async (path, values) => {
      const current = structuredClone(node())
      for (const [key, value] of Object.entries(values)) {
        const keys = key.split('/')
        let target = current
        for (const part of keys.slice(0, -1)) target = target[part] = target[part] && typeof target[part] === 'object' ? target[part] : {}
        const leaf = keys.at(-1)
        target[leaf] = value && typeof value === 'object' && value['.sv'] ? (target[leaf] ?? 0) + value['.sv'].increment : structuredClone(value)
      }
      await client.save(path, values)
      remote = current
    },
  })
}

function remoteSnapshot(overrides = {}) {
  const progressOverrides = overrides.progress ?? {}
  const { progress: _ignoredProgress, ...topLevelOverrides } = overrides
  return {
    schemaVersion: 1,
    updatedAt: '2026-07-18T00:00:00.000Z',
    profile: { uid: USER.uid, displayName: USER.displayName, nickname: '생존왕' },
    activity: { lastStageId: 'stage1', lastStartedAt: '2026-07-18T00:00:00.000Z' },
    // 2026-11-21: an already-migrated account (boss proof in ledgerSummary), so sign-in reads no runLedger.
    ledgerSummary: { compactedBefore: 1, runs: 0, bossDefeats: {} },
    progress: {
      goldTotal: 42,
      records: Object.fromEntries(RECORD_KEYS.map((key) => [key, key === 'totalRuns' ? 3 : 0])),
      weaponUnlockSchemaVersion: 2,
      weaponUnlocks: { guidedMissile: 1 },
      weaponPermanentUpgrades: { pencilThrow: 2 },
      passiveUpgrades: { magnet: 2 },
      bossPassiveUnlocks: { b01SetSquare: true },
      titleSettings: { vibration: false, reducedEffects: true, unlockAllWeaponsCheat: false },
      ...progressOverrides,
    },
    ...topLevelOverrides,
  }
}

describe('firebase-only player progress runtime', () => {
  it.each([...PLAYER_APPEARANCE_VALUES])('preserves %s appearance through cloud snapshot normalization', (playerAppearance) => {
    applyCloudProgressSnapshot(remoteSnapshot({ progress: { titleSettings: { playerAppearance } } }), USER)
    expect(buildCloudProgressSnapshot().progress.titleSettings.playerAppearance).toBe(playerAppearance)
  })

  it.each([...PLAYER_OUTFIT_IDS])('preserves %s wardrobe outfit through cloud snapshot normalization', (playerOutfit) => {
    applyCloudProgressSnapshot(remoteSnapshot({ progress: { titleSettings: { playerOutfit } } }), USER)
    expect(buildCloudProgressSnapshot().progress.titleSettings.playerOutfit).toBe(playerOutfit)
  })

  it('drops missing or unknown wardrobe outfits instead of persisting them', () => {
    for (const playerOutfit of [undefined, 'summer', 'v9', 1]) {
      applyCloudProgressSnapshot(remoteSnapshot({ progress: { titleSettings: { playerOutfit } } }), USER)
      expect(buildCloudProgressSnapshot().progress.titleSettings).not.toHaveProperty('playerOutfit')
    }
  })

  it('does not introduce an appearance key for old accounts or invalid input', () => {
    for (const playerAppearance of [undefined, 'invalid']) {
      applyCloudProgressSnapshot(remoteSnapshot({ progress: { titleSettings: { playerAppearance } } }), USER)
      expect(buildCloudProgressSnapshot().progress.titleSettings).not.toHaveProperty('playerAppearance')
    }
  })
  beforeEach(() => {
    vi.clearAllMocks()
    for (const [key, value] of Object.entries(COMPLETE_ENV)) vi.stubEnv(key, value)
    _resetFirebaseProgressForTests()
  })

  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('requires a Realtime Database URL in addition to auth config', () => {
    expect(isFirebaseProgressConfigured(COMPLETE_ENV)).toBe(true)
    expect(isFirebaseProgressConfigured({ ...COMPLETE_ENV, VITE_FIREBASE_DATABASE_URL: '' })).toBe(false)
  })

  it('keeps a reset Vitest runtime on the injected test client even when Firebase is configured', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', COMPLETE_ENV.VITE_FIREBASE_API_KEY)
    vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', COMPLETE_ENV.VITE_FIREBASE_AUTH_DOMAIN)
    vi.stubEnv('VITE_FIREBASE_DATABASE_URL', COMPLETE_ENV.VITE_FIREBASE_DATABASE_URL)
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', COMPLETE_ENV.VITE_FIREBASE_PROJECT_ID)
    vi.stubEnv('VITE_FIREBASE_APP_ID', COMPLETE_ENV.VITE_FIREBASE_APP_ID)
    _resetFirebaseProgressForTests()
    applyCloudProgressSnapshot(remoteSnapshot(), USER)
    // 2026-11-19: a save with nothing changed sends nothing and is trivially true, so make a change.
    updateFirebasePlayerProgress(progress => { progress.goldTotal += 1 })

    // The reset client has no server transaction ACK; it must not invent one.
    await expect(requestCloudProgressSave(USER)).resolves.toBe(false)

    expect(firebaseSdk.getApps).not.toHaveBeenCalled()
  })

  it('builds a private per-user database path', () => {
    expect(getUserProgressPath({ uid: ' user-123 ' })).toBe('users/user-123')
    expect(getUserProgressPath(null)).toBe('')
  })

  it('hydrates an existing remote account without overwriting it', async () => {
    const saved = remoteSnapshot()
    const savedBeforeHydrate = structuredClone(saved)
    const save = vi.fn(async () => {})
    const load = vi.fn(async () => saved)
    _setFirebaseProgressClientForTests({ load, save })

    await expect(hydrateCloudProgress(USER)).resolves.toBe(true)

    expect(load).toHaveBeenCalledTimes(1)
    expect(load).toHaveBeenCalledWith('users/uid-1')
    expect(saved).toEqual(savedBeforeHydrate)
    expect(save).not.toHaveBeenCalled()
    expect(isFirebaseProgressHydrated(USER)).toBe(true)
    expect(getFirebaseProgressRuntimeSnapshot().progress.goldTotal).toBe(42)
    expect(getFirebaseProgressRuntimeSnapshot().progress.bossPassiveUnlocks).toEqual({ b01SetSquare: true })
    expect(buildCloudUserProfile(USER)).toEqual({ uid: 'uid-1', displayName: 'Tester', nickname: '생존왕' })
  })

  it('migrates a legacy account weapon entitlement once and persists unlock schema v2', async () => {
    const legacy = remoteSnapshot({
      progress: { weaponUnlockSchemaVersion: 1, weaponUnlocks: { guidedMissile: 1 } },
    })
    let stored = structuredClone(legacy)
    const save = vi.fn(async (path, payload) => {
      if (PROGRESS_WRITE.test(path)) stored = { ...stored, progress: structuredClone(payload) }
    })
    _setFirebaseProgressClientForTests({ load: vi.fn(async () => structuredClone(stored)), save })

    await expect(hydrateCloudProgress(USER)).resolves.toBe(true)

    const progress = getFirebaseProgressRuntimeSnapshot().progress
    expect(progress.weaponUnlockSchemaVersion).toBe(2)
    expect(progress.weaponUnlocks).toMatchObject({
      guidedMissile: 1,
      scienceFlask: 1,
      bell: 1,
      stunGun: 1,
      onigiri: 1,
      chibiko: 1,
      inucon: 1,
    })
    // One progress transaction for the migration (plus its small top-level updatedAt/profile update).
    expect(save.mock.calls.filter(isProgressSave)).toHaveLength(1)
    expect(stored.progress.weaponUnlockSchemaVersion).toBe(2)
    const writesAfterMigration = save.mock.calls.length

    await expect(hydrateCloudProgress(USER)).resolves.toBe(true)
    expect(save).toHaveBeenCalledTimes(writesAfterMigration)
  })

  it('does not grant legacy entitlements to an already-v2 account', async () => {
    const current = remoteSnapshot({
      progress: { weaponUnlockSchemaVersion: 2, weaponUnlocks: { guidedMissile: 1 } },
    })
    const save = vi.fn(async () => {})
    _setFirebaseProgressClientForTests({ load: vi.fn(async () => current), save })

    await expect(hydrateCloudProgress(USER)).resolves.toBe(true)

    const progress = getFirebaseProgressRuntimeSnapshot().progress
    expect(progress.weaponUnlockSchemaVersion).toBe(2)
    expect(progress.weaponUnlocks).toEqual({ guidedMissile: 1 })
    expect(save).not.toHaveBeenCalled()
  })

  it('keeps an in-memory legacy migration usable when its schema save fails', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', COMPLETE_ENV.VITE_FIREBASE_API_KEY)
    vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', COMPLETE_ENV.VITE_FIREBASE_AUTH_DOMAIN)
    vi.stubEnv('VITE_FIREBASE_DATABASE_URL', COMPLETE_ENV.VITE_FIREBASE_DATABASE_URL)
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', COMPLETE_ENV.VITE_FIREBASE_PROJECT_ID)
    vi.stubEnv('VITE_FIREBASE_APP_ID', COMPLETE_ENV.VITE_FIREBASE_APP_ID)
    const legacy = remoteSnapshot({ progress: { weaponUnlockSchemaVersion: 1 } })
    const save = vi.fn(async () => { throw new Error('offline') })
    _setFirebaseProgressClientForTests({ load: vi.fn(async () => legacy), save })

    await expect(hydrateCloudProgress(USER)).resolves.toBe(true)

    const progress = getFirebaseProgressRuntimeSnapshot().progress
    expect(progress.weaponUnlockSchemaVersion).toBe(2)
    expect(progress.weaponUnlocks.scienceFlask).toBe(1)
    expect(save).toHaveBeenCalledTimes(1)
    expect(consumeFirebaseProgressSaveWarning()).toBe('save-failed')
    expect(consumeFirebaseProgressSaveWarning()).toBeNull()
  })

  it('warns when an authenticated unhydrated save request cannot start', async () => {
    setCloudProgressUser(USER)
    await expect(requestCloudProgressSave(USER)).resolves.toBe(false)

    expect(consumeFirebaseProgressSaveWarning()).toBe('save-failed')
  })

  it('warns when Firebase is not configured', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', '')
    vi.stubEnv('VITE_FIREBASE_DATABASE_URL', '')
    applyCloudProgressSnapshot(remoteSnapshot(), USER)
    await expect(requestCloudProgressSave(USER)).resolves.toBe(false)

    expect(consumeFirebaseProgressSaveWarning()).toBe('save-failed')
  })

  it('preserves implemented B01 and B02 boss passive flags through Firebase progress snapshots', () => {
    applyCloudProgressSnapshot(remoteSnapshot({
      progress: { bossPassiveUnlocks: { b01SetSquare: true, b02CorridorPass: true, b03GymWhistle: true, b04ServingLadle: true, b02Unimplemented: true } },
    }), USER)

    const runtime = getFirebaseProgressRuntimeSnapshot()
    const snapshot = buildCloudProgressSnapshot()

    expect(runtime.progress.bossPassiveUnlocks).toEqual({ b01SetSquare: true, b02CorridorPass: true, b03GymWhistle: true, b04ServingLadle: true })
    expect(snapshot.progress.bossPassiveUnlocks).toEqual({ b01SetSquare: true, b02CorridorPass: true, b03GymWhistle: true, b04ServingLadle: true })
  })

  it('fails closed when the authenticated account has no remote snapshot and never uploads defaults', async () => {
    const save = vi.fn(async () => {})
    _setFirebaseProgressClientForTests({ load: vi.fn(async () => null), save })

    await expect(hydrateCloudProgress(USER)).rejects.toThrow(/missing/i)
    await expect(requestCloudProgressSave()).resolves.toBe(false)

    expect(isFirebaseProgressHydrated(USER)).toBe(false)
    expect(save).not.toHaveBeenCalled()
  })

  it('fails closed on remote read failure and never keeps stale account data for the next account', async () => {
    applyCloudProgressSnapshot(remoteSnapshot(), USER)
    const failingUser = { uid: 'uid-2', displayName: 'Other' }
    const save = vi.fn(async () => {})
    _setFirebaseProgressClientForTests({
      load: vi.fn(async () => { throw new Error('permission denied') }),
      save,
    })

    await expect(hydrateCloudProgress(failingUser)).rejects.toThrow(/permission denied/)
    await expect(requestCloudProgressSave(failingUser)).resolves.toBe(false)

    expect(isFirebaseProgressHydrated(failingUser)).toBe(false)
    expect(getFirebaseProgressRuntimeSnapshot().uid).toBe('')
    expect(save).not.toHaveBeenCalled()
  })

  it('fails closed when the final transaction snapshot is malformed', async () => {
    const save = vi.fn(async () => {})
    _setFirebaseProgressClientForTests({
      load: vi.fn(async () => ({ schemaVersion: 1, profile: { uid: USER.uid } })),
      save,
    })

    // 2026-11-19: hydration reads named children; a node without a progress child is "missing".
    await expect(hydrateCloudProgress(USER)).rejects.toMatchObject({ code: 'missing-remote' })
    await expect(requestCloudProgressSave(USER)).resolves.toBe(false)

    expect(isFirebaseProgressHydrated(USER)).toBe(false)
    expect(save).not.toHaveBeenCalled()
  })

  it('keeps account runtime data isolated when switching accounts', () => {
    applyCloudProgressSnapshot(remoteSnapshot({ progress: { goldTotal: 7 } }), USER)
    expect(getFirebaseProgressRuntimeSnapshot().progress.goldTotal).toBe(7)

    setCloudProgressUser({ uid: 'uid-2' })

    expect(isFirebaseProgressHydrated({ uid: 'uid-2' })).toBe(false)
    expect(getFirebaseProgressRuntimeSnapshot().progress).toBeNull()
  })

  it('reads an existing remote account before any create transaction so canonical records cannot become zero', async () => {
    const canonical = remoteSnapshot({
      progress: {
        goldTotal: 205,
        records: {
          stage1Clears: 23,
          bestSurvivalSeconds: 766,
          stage2Clears: 9,
          stage2BestSurvivalSec: 366,
          stage3Clears: 2,
          stage3BestSurvivalSec: 321,
          stage4Clears: 1,
          stage4BestSurvivalSec: 481,
        },
      },
    })
    firebaseSdk.getApps.mockReturnValue([])
    firebaseSdk.initializeApp.mockReturnValue({ name: 'app' })
    databaseSdk.getDatabase.mockReturnValue({ name: 'database' })
    databaseSdk.ref.mockReturnValue({ path: 'users/uid-1' })
    databaseSdk.get.mockResolvedValue({ exists: () => true, val: () => canonical })

    const client = await createFirebaseProgressClient(COMPLETE_ENV)
    const snapshot = await client.load('users/uid-1')

    expect(snapshot).toEqual(canonical)
    expect(databaseSdk.get).toHaveBeenCalledTimes(1)
    expect(databaseSdk.runTransaction).not.toHaveBeenCalled()
  })

  it('never materializes temporary zero progress before the remote snapshot is verified', async () => {
    setCloudProgressUser(USER)

    expect(isFirebaseProgressHydrated(USER)).toBe(false)
    expect(getFirebaseProgressRuntimeSnapshot()).toMatchObject({
      uid: USER.uid,
      hydrated: false,
      remoteHydrated: false,
      progress: null,
    })
    expect(() => readFirebasePlayerProgress()).toThrow(/unavailable until the authenticated remote snapshot/i)
    expect(readFirebasePlayerProgressOrDefault()).toMatchObject({ goldTotal: 0, passiveUpgrades: {}, weaponUnlocks: {} })
    expect(getFirebaseProgressRuntimeSnapshot().progress).toBeNull()
    expect(() => updateFirebasePlayerProgress((progress) => progress)).toThrow(/unavailable until the authenticated remote snapshot/i)
    await expect(requestCloudProgressSave(USER)).resolves.toBe(false)
  })

  it('keeps the newest account runtime when an older hydrate resolves last', async () => {
    let resolveA
    let resolveB
    const a = { uid: 'uid-a', displayName: 'A' }
    const b = { uid: 'uid-b', displayName: 'B' }
    _setFirebaseProgressClientForTests({
      load: vi.fn((path) => new Promise((resolve) => {
        if (path.includes(a.uid)) resolveA = resolve
        else resolveB = resolve
      })),
      save: vi.fn(async () => {}),
    })

    const pendingA = hydrateCloudProgress(a)
    const pendingB = hydrateCloudProgress(b)
    await Promise.resolve()
    resolveB(remoteSnapshot({ profile: { uid: b.uid, displayName: 'B' }, progress: { goldTotal: 22 } }))
    await expect(pendingB).resolves.toBe(true)
    resolveA(remoteSnapshot({ profile: { uid: a.uid, displayName: 'A' }, progress: { goldTotal: 11 } }))
    await expect(pendingA).resolves.toBe(false)

    expect(getFirebaseProgressRuntimeSnapshot()).toMatchObject({ uid: b.uid, hydrated: true, progress: { goldTotal: 22 } })
  })

  it('does not expose account A save failure after switching the current Firebase user to B', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', COMPLETE_ENV.VITE_FIREBASE_API_KEY)
    vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', COMPLETE_ENV.VITE_FIREBASE_AUTH_DOMAIN)
    vi.stubEnv('VITE_FIREBASE_DATABASE_URL', COMPLETE_ENV.VITE_FIREBASE_DATABASE_URL)
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', COMPLETE_ENV.VITE_FIREBASE_PROJECT_ID)
    vi.stubEnv('VITE_FIREBASE_APP_ID', COMPLETE_ENV.VITE_FIREBASE_APP_ID)
    const a = { uid: 'uid-a', displayName: 'A' }
    const b = { uid: 'uid-b', displayName: 'B' }
    let rejectSave
    _setFirebaseProgressClientForTests({
      save: vi.fn(() => new Promise((_, reject) => { rejectSave = reject })),
    })
    applyCloudProgressSnapshot(remoteSnapshot({ profile: { uid: a.uid, displayName: 'A' } }), a)
    updateFirebasePlayerProgress(progress => { progress.goldTotal += 1 }) // something to save

    const pendingSave = requestCloudProgressSave(a)
    await vi.waitFor(() => expect(rejectSave).toBeTypeOf('function'))
    setCloudProgressUser(b)
    rejectSave(new Error('offline'))

    await expect(pendingSave).resolves.toBe(false)
    expect(consumeFirebaseProgressSaveWarning()).toBeNull()
  })

  it('does not expose a warning when a queued same-uid save becomes an unhydrated no-op before flush', async () => {
    vi.stubEnv('VITE_FIREBASE_API_KEY', COMPLETE_ENV.VITE_FIREBASE_API_KEY)
    vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', COMPLETE_ENV.VITE_FIREBASE_AUTH_DOMAIN)
    vi.stubEnv('VITE_FIREBASE_DATABASE_URL', COMPLETE_ENV.VITE_FIREBASE_DATABASE_URL)
    vi.stubEnv('VITE_FIREBASE_PROJECT_ID', COMPLETE_ENV.VITE_FIREBASE_PROJECT_ID)
    vi.stubEnv('VITE_FIREBASE_APP_ID', COMPLETE_ENV.VITE_FIREBASE_APP_ID)
    let releaseFirstSave
    const save = vi.fn(() => (save.mock.calls.length === 1 ? new Promise((resolve) => { releaseFirstSave = resolve }) : Promise.resolve()))
    _setFirebaseProgressClientForTests({ save })
    applyCloudProgressSnapshot(remoteSnapshot(), USER)
    updateFirebasePlayerProgress(progress => { progress.goldTotal += 1 }) // something to save

    const firstSave = requestCloudProgressSave(USER)
    await vi.waitFor(() => expect(releaseFirstSave).toBeTypeOf('function'))
    const queuedSave = requestCloudProgressSave(USER)
    _resetFirebaseProgressForTests()
    setCloudProgressUser(USER)
    releaseFirstSave()

    await expect(firstSave).resolves.toBe(true)
    expect(queuedSave).toBe(firstSave)
    await expect(queuedSave).resolves.toBe(true)
    expect(consumeFirebaseProgressSaveWarning()).toBeNull()
    expect(save.mock.calls.filter(isProgressSave)).toHaveLength(1)
  })

  it('keeps the E2E memory runtime hydrated without registering a Firebase write user', async () => {
    const e2eUser = { uid: 'e2e-local-test', displayName: 'E2E테스트' }
    const save = vi.fn(async () => {})
    _setFirebaseProgressClientForTests({ save, load: vi.fn() })

    expect(applyCloudProgressSnapshot({
      ...remoteSnapshot(),
      profile: { uid: e2eUser.uid, displayName: e2eUser.displayName, nickname: 'E2E 생존자' },
    }, e2eUser, { keepCloudUserNull: true })).toBe(true)

    expect(isFirebaseProgressHydrated(e2eUser)).toBe(true)
    expect(getUserProgressPath()).toBe('')
    await expect(requestCloudProgressSave()).resolves.toBe(false)
    expect(save).not.toHaveBeenCalled()
  })

  it('covers every player account data key in the cloud snapshot without localStorage reads', () => {
    applyCloudProgressSnapshot(remoteSnapshot({ progress: { goldTotal: 500 } }), USER)
    setUnlocked('sharkMissile')
    purchasePassive('maxHp', 500)
    saveNicknameForUser(USER, 'Firebase왕')
    recordPlayActivity('stage2', Date.UTC(2026, 6, 18, 1, 2, 3))

    const snapshot = buildCloudProgressSnapshot()

    expect(snapshot.progress).toEqual(expect.objectContaining({
      goldTotal: 500,
      records: expect.objectContaining({ totalRuns: 3, bestSurvivalSeconds: 0 }),
      weaponUnlocks: expect.objectContaining({ guidedMissile: 1, sharkMissile: 1 }),
      weaponPermanentUpgrades: expect.objectContaining({ pencilThrow: 2 }),
      passiveUpgrades: expect.objectContaining({ magnet: 2, maxHp: 1 }),
      bossPassiveUnlocks: { b01SetSquare: true },
      titleSettings: expect.objectContaining({ vibration: false, reducedEffects: true }),
    }))
    expect(snapshot.profile.nickname).toBe('Firebase왕')
    expect(snapshot.activity).toEqual({ lastStageId: 'stage2', lastStartedAt: '2026-07-18T01:02:03.000Z' })
  })

  // requestCloudProgressSave는 요청 시점이 아니라 writeQueue에서 실제로 flush될 때 payload를
  // 만든다. claimFirebaseMissionReward가 서버 트랜잭션으로 goldTotal과 claimLedger를 바꾼 뒤
  // runtime.progress를 갱신하므로, 요청 시점에 굳어버린 payload가 나중에 날아가면 청구 결과를
  // 통째로 덮어써 보상 골드가 사라지고 중복 청구가 열린다. 그래서 flush 시점 최신값이 정답이다.
  it('serializes writes and builds each payload at flush time so no stale snapshot overwrites', async () => {
    const saved = []
    let inFlight = 0
    let maxInFlight = 0
    let releaseFirst
    const firstSave = new Promise((resolve) => { releaseFirst = resolve })
    _setFirebaseProgressClientForTests({
      load: vi.fn(async () => remoteSnapshot()),
      save: vi.fn(async (path, value) => {
        inFlight += 1
        maxInFlight = Math.max(maxInFlight, inFlight)
        if (PROGRESS_WRITE.test(path)) {
          saved.push(value.goldTotal)
          if (saved.length === 1) await firstSave
        }
        inFlight -= 1
      }),
    })
    await hydrateCloudProgress(USER)

    const p1 = requestCloudProgressSave()
    updateFirebasePlayerProgress(progress => { progress.goldTotal = 99 })
    const p2 = requestCloudProgressSave()
    releaseFirst()
    await Promise.all([p1, p2])

    expect(maxInFlight).toBe(1)
    expect(saved).toEqual([99])
  })

  // 회귀: 저장 큐가 rejected 상태로 남으면 이후 .then 핸들러가 실행되지 않아 그 세션의
  // 코인·업그레이드 저장이 전부 조용히 사라진다. 순간 오프라인 한 번으로 진행도가 날아갔다.
  it('keeps saving coins and upgrades after one transient save failure', async () => {
    const saved = []
    let failNextSave = true
    _setFirebaseProgressClientForTests({
      load: vi.fn(async () => remoteSnapshot()),
      save: vi.fn(async (path, value) => {
        if (failNextSave) {
          failNextSave = false
          throw new Error('transient network failure')
        }
        if (PROGRESS_WRITE.test(path)) saved.push(value.goldTotal)
      }),
    })
    await hydrateCloudProgress(USER)

    updateFirebasePlayerProgress(progress => { progress.goldTotal = 100 })
    await expect(requestCloudProgressSave()).resolves.toBe(false)

    updateFirebasePlayerProgress(progress => { progress.goldTotal = 120 })
    await expect(requestCloudProgressSave()).resolves.toBe(true)
    updateFirebasePlayerProgress(progress => { progress.goldTotal = 340 })
    await expect(requestCloudProgressSave()).resolves.toBe(true)

    expect(saved).toEqual([120, 340])
  })

  it('throws a fatal error for browser durable storage attempts using player-data keys', () => {
    installPlayerStorageFatalGuard()

    expect(() => localStorage.setItem('school_survivor:goldTotal', '1')).toThrow(/Firebase-only player data/)
    expect(() => sessionStorage.setItem('school_survivor:playerRecords', '{}')).toThrow(/Firebase-only player data/)
    expect(() => localStorage.getItem('school_survivor:passiveUpgrades')).toThrow(/Firebase-only player data/)
    expect(() => localStorage.setItem('school_survivor:bossPassiveUnlocks', '{}')).toThrow(/Firebase-only player data/)
    expect(() => localStorage.setItem('school_survivor:adminConfig', '{}')).not.toThrow()
  })

  it('retries a transient Firebase SDK initialization failure instead of caching its rejected promise',async()=>{
    const original=firebaseSdk.getApps.getMockImplementation()
    injectProgressClient(null)
    firebaseSdk.getApps.mockImplementationOnce(()=>{throw new Error('one-time-sdk-init')}).mockReturnValue([])
    firebaseSdk.initializeApp.mockReturnValue({name:'qa'})
    databaseSdk.getDatabase.mockReturnValue({})
    // 2026-11-19: the real client reads named children (users/{uid}/progress ...), never the whole node.
    databaseSdk.ref.mockImplementation((_db,path)=>path)
    databaseSdk.get.mockImplementation(async path=>{
      const value=String(path).split('/').slice(2).reduce((node,key)=>node?.[key],remoteSnapshot())
      return {exists:()=>value!==undefined,val:()=>value??null}
    })
    try {
      await expect(hydrateCloudProgress(USER)).rejects.toThrow('one-time-sdk-init')
      await expect(hydrateCloudProgress(USER)).resolves.toBe(true)
      expect(firebaseSdk.getApps).toHaveBeenCalledTimes(2)
      const readPaths=databaseSdk.get.mock.calls.map(([path])=>path)
      expect(readPaths).not.toContain('users/uid-1')
      expect(readPaths.some(path=>/checkpointLedger/.test(path))).toBe(false)
    } finally { firebaseSdk.getApps.mockImplementation(original); databaseSdk.ref.mockReset(); databaseSdk.get.mockReset() }
  })
})
