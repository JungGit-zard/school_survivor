// @vitest-environment jsdom
// Title boss "most recently met" save (Terry 2026-12-07): the stage-end result write also carries
// progress/bossLastMetAt/{boss} = that result's at. No extra write, no extra read, nothing on the device.
// Every write goes through the rules-faithful fake (test/fakeProgressDatabase.js) and database.rules.json.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  _resetFirebaseProgressForTests,
  _setFirebaseProgressClientForTests,
  applyCloudProgressSnapshot,
  buildCloudProgressSnapshot,
  commitFirebaseStageResult,
  deleteFirebaseProgressDocument,
  hydrateCloudProgress,
  readFirebasePlayerProgress,
  requestCloudProgressSave,
  setCloudProgressUser,
  updateFirebasePlayerProgress,
} from './firebaseProgress.js'
import { _resetStageSlotForTests, closeLiveStageSlot, flushStageSlot, listPendingStageResults, openStageSlot, readStoredStageSlot, removeAllStageData, setStageSlotTotals } from './stageSlot.js'
import { recordZombieEncounter } from './zombieEncyclopedia.js'
import { _resetTitleBossLineupForTests, loadTitleBossLineup, subscribeTitleBossLineup } from './titleBossLineup.js'
import { createControllableProgressDatabase, TEST_FIREBASE_ENV } from '../../test/controllableProgressDatabase.js'

const UID = 'boss-met-owner'
const user = { uid: UID, displayName: 'Owner' }
const T1 = 1_765_000_000_000
const T2 = T1 + 600_000

function userNode(progress = {}) {
  return {
    schemaVersion: 1,
    updatedAt: '2026-12-07T00:00:00.000Z',
    profile: { uid: UID, displayName: 'Owner', nickname: 'Terry' },
    progress: {
      checkpointRevision: 3,
      goldTotal: 100,
      weaponUnlockSchemaVersion: 2,
      records: { totalRuns: 5, totalKills: 50, totalGold: 100, bossKills: 0 },
      titleSettings: { vibration: true, reducedEffects: false, unlockAllWeaponsCheat: false, unlockAllStagesCheat: false },
      ...progress,
    },
    ledgerSummary: { compactedBefore: 1, runs: 5, bossDefeats: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`stage${i + 1}BossDefeats`, 0])) },
  }
}

async function settle() {
  for (let i = 0; i < 3; i++) await requestCloudProgressSave({ uid: UID })
  await new Promise(resolve => setTimeout(resolve, 0))
}

async function playStage({ runId, stageId = 'stage6', at, meet = [], matilda = false }) {
  openStageSlot({ uid: UID, runId, stageId, at })
  for (const type of meet) recordZombieEncounter(type)
  if (matilda) recordZombieEncounter('B01', true)
  setStageSlotTotals({ records: { totalRuns: 1, totalGold: 5 }, best: { bestSurvivalSeconds: 30 }, gold: 5 })
  flushStageSlot()
  return commitFirebaseStageResult(closeLiveStageSlot(runId), user)
}

function deviceText() {
  // Every device copy of this account: the live stage slot and finished results waiting to be sent.
  return JSON.stringify([readStoredStageSlot(UID), ...listPendingStageResults(UID)])
}

beforeEach(() => {
  for (const [key, value] of Object.entries(TEST_FIREBASE_ENV)) vi.stubEnv(key, value)
  _resetFirebaseProgressForTests()
  _resetStageSlotForTests()
  _resetTitleBossLineupForTests()
  removeAllStageData(UID)
})
afterEach(() => vi.unstubAllEnvs())

describe.each([
  ['unchanged children skipped', false],
  ['unchanged children validated', true],
])('bossLastMetAt rides in the one stage-end write (%s)', (_label, validateUnchanged) => {
  it('writes the met boss with the result in exactly one update and never touches the device storage with it', async () => {
    const db = createControllableProgressDatabase({ users: { [UID]: userNode() } }, { validateUnchanged })
    _setFirebaseProgressClientForTests(db)
    await hydrateCloudProgress(user)
    db.writes.length = 0
    db.reads.length = 0

    openStageSlot({ uid: UID, runId: 'run-a', stageId: 'stage6', at: T1 })
    recordZombieEncounter('B05')
    recordZombieEncounter('B05') // spawn retries / second body: still one entry
    recordZombieEncounter('B01', true) // Matilda (B01 body) is not a title boss meeting
    recordZombieEncounter('E01')
    setStageSlotTotals({ records: { totalRuns: 1, totalGold: 5 }, best: { bestSurvivalSeconds: 30 }, gold: 5 })
    flushStageSlot()
    // Mid-run: no cloud traffic, and the met boss is nowhere on the device.
    expect(db.writes).toEqual([])
    expect(deviceText()).not.toMatch(/bossesMet|bossLastMetAt/)

    expect(await commitFirebaseStageResult(closeLiveStageSlot('run-a'), user)).toBe(true)
    await settle()
    expect(db.writes).toHaveLength(1)
    const [write] = db.writes
    expect(write.kind).toBe('update')
    expect(Object.keys(write.values).filter(key => key.startsWith('runLedger/'))).toEqual(['runLedger/run-a'])
    expect(write.values['progress/bossLastMetAt/B05']).toBe(T1)
    expect(write.values['progress/bossLastMetAt/B01']).toBeUndefined()
    expect(db.reads).toEqual([])
    expect(db.get(`users/${UID}/progress/bossLastMetAt`)).toEqual({ B05: T1 })
    expect(db.get(`users/${UID}/runLedger/run-a/at`)).toBe(T1)
    expect(deviceText()).not.toMatch(/bossesMet|bossLastMetAt/)
    // The encyclopedia still records Matilda's B01 body as an encounter (unchanged existing behaviour), so
    // B01 follows as a map-only boss after the timed one.
    expect(loadTitleBossLineup()).toEqual({ bosses: ['B05', 'B01'], isDefault: false })
  })

  it('a later meeting moves a boss to the front; an older result never lowers a newer time', async () => {
    const db = createControllableProgressDatabase({ users: { [UID]: userNode({ encounteredZombieTypes: { B01: 1, B02: 1 } }) } }, { validateUnchanged })
    _setFirebaseProgressClientForTests(db)
    await hydrateCloudProgress(user)
    // Existing account before any new run: stage order, later stage first.
    expect(loadTitleBossLineup()).toEqual({ bosses: ['B02', 'B01'], isDefault: false })

    expect(await playStage({ runId: 'run-b', stageId: 'stage1', at: T2, meet: ['B01'] })).toBe(true)
    await settle()
    expect(loadTitleBossLineup().bosses).toEqual(['B01', 'B02'])

    db.writes.length = 0
    // A result that started earlier (e.g. finished offline in another tab) arrives late.
    expect(await playStage({ runId: 'run-c', stageId: 'stage1', at: T1, meet: ['B01'] })).toBe(true)
    await settle()
    expect(db.writes).toHaveLength(1)
    expect(db.writes[0].values['progress/bossLastMetAt/B01']).toBeUndefined()
    expect(db.get(`users/${UID}/progress/bossLastMetAt/B01`)).toBe(T2)
  })

  it('a progress transaction that carries stored times unchanged is accepted', async () => {
    const db = createControllableProgressDatabase({ users: { [UID]: userNode({ bossLastMetAt: { B05: T1, B10: T2 } }) } }, { validateUnchanged })
    await db.transaction(`users/${UID}/progress`, current => ({ ...current, checkpointRevision: current.checkpointRevision + 1, goldTotal: current.goldTotal + 1 }))
    expect(db.get(`users/${UID}/progress/bossLastMetAt`)).toEqual({ B05: T1, B10: T2 })
  })
})

describe('bossLastMetAt and the whole-progress save', () => {
  // Client flow in the fake's default mode: the settings save's separate top-level profile update does not
  // bump checkpointRevision, which the "validate unchanged children" reading rejects for any settings-only
  // save (unrelated to this field), so that reading is covered by the direct transaction check above.
  it('a settings save after a stage keeps the stored times and does not send them itself', async () => {
    const db = createControllableProgressDatabase({ users: { [UID]: userNode() } })
    _setFirebaseProgressClientForTests(db)
    await hydrateCloudProgress(user)
    expect(await playStage({ runId: 'run-d', at: T1, meet: ['B05'] })).toBe(true)
    await settle()
    db.writes.length = 0
    updateFirebasePlayerProgress(progress => { progress.titleSettings = { ...progress.titleSettings, vibration: false } })
    expect(await requestCloudProgressSave({ uid: UID })).toBe(true)
    const transactions = db.writes.filter(write => write.kind === 'transaction')
    expect(transactions).toHaveLength(1)
    // The transaction copies the server's node; the time it holds is the one the stage write stored.
    expect(transactions[0].value.bossLastMetAt).toEqual({ B05: T1 })
    expect(db.get(`users/${UID}/progress/bossLastMetAt`)).toEqual({ B05: T1 })
    expect(db.get(`users/${UID}/progress/titleSettings/vibration`)).toBe(false)
  })
})

describe('bossLastMetAt in the progress shape', () => {
  it('hydration keeps only rule-valid ids and positive whole-ms times, and a snapshot round-trips it', () => {
    applyCloudProgressSnapshot({
      schemaVersion: 1,
      profile: { uid: UID, displayName: 'Owner', nickname: '' },
      progress: { goldTotal: 1, weaponUnlockSchemaVersion: 2, bossLastMetAt: { B05: T1, B10: T2, B99: T1, B11: T1, B01: -1, B02: 1.5, B03: '5', E01: T1 } },
    }, user)
    expect(readFirebasePlayerProgress().bossLastMetAt).toEqual({ B05: T1, B10: T2 })
    const saved = buildCloudProgressSnapshot()
    expect(saved.progress.bossLastMetAt).toEqual({ B05: T1, B10: T2 })
    applyCloudProgressSnapshot(saved, user)
    expect(readFirebasePlayerProgress().bossLastMetAt).toEqual({ B05: T1, B10: T2 })
    expect(loadTitleBossLineup().bosses).toEqual(['B10', 'B05'])
  })

  it('a failed first write keeps the time with its row: the retry of that row carries it', async () => {
    const db = createControllableProgressDatabase({ users: { [UID]: userNode() } })
    _setFirebaseProgressClientForTests(db)
    await hydrateCloudProgress(user)
    db.control.offline = true
    expect(await playStage({ runId: 'run-e', at: T1, meet: ['B05'] })).toBe(false)
    db.control.offline = false
    db.writes.length = 0
    expect(await requestCloudProgressSave({ uid: UID })).toBe(true)
    const rowWrites = db.writes.filter(write => Object.keys(write.values ?? {}).some(key => key === 'runLedger/run-e'))
    expect(rowWrites).toHaveLength(1)
    expect(rowWrites[0].values['progress/bossLastMetAt/B05']).toBe(T1)
    expect(db.get(`users/${UID}/progress/bossLastMetAt`)).toEqual({ B05: T1 })
  })
})

describe('title lineup sources and notifications', () => {
  it('guest: this tab only, newest first, nothing saved anywhere; signed in before hydration shows the default', async () => {
    const db = createControllableProgressDatabase({ users: { [UID]: userNode({ bossLastMetAt: { B02: T1 } }) } })
    _setFirebaseProgressClientForTests(db)
    expect(loadTitleBossLineup()).toEqual({ bosses: [], isDefault: true })
    recordZombieEncounter('B01')
    recordZombieEncounter('B02')
    recordZombieEncounter('B01', true) // Matilda
    recordZombieEncounter('B01')
    expect(loadTitleBossLineup()).toEqual({ bosses: ['B01', 'B02'], isDefault: false })
    expect(db.writes).toEqual([])
    expect(readStoredStageSlot(UID)).toBeNull()
    expect(listPendingStageResults(UID)).toEqual([])

    const seen = []
    const unsubscribe = subscribeTitleBossLineup(() => seen.push(loadTitleBossLineup()))
    setCloudProgressUser(user)
    expect(seen.at(-1)).toEqual({ bosses: [], isDefault: true })
    await hydrateCloudProgress(user)
    expect(seen.at(-1)).toEqual({ bosses: ['B02'], isDefault: false })
    setCloudProgressUser(null)
    expect(seen.at(-1)).toEqual({ bosses: ['B01', 'B02'], isDefault: false })
    unsubscribe()
  })

  it('notifies when a stage result is folded in and when the account is deleted', async () => {
    const db = createControllableProgressDatabase({ users: { [UID]: userNode() } })
    _setFirebaseProgressClientForTests(db)
    await hydrateCloudProgress(user)
    const listener = vi.fn()
    const unsubscribe = subscribeTitleBossLineup(listener)
    await playStage({ runId: 'run-f', at: T1, meet: ['B05'] })
    expect(listener).toHaveBeenCalled()
    expect(loadTitleBossLineup().bosses).toEqual(['B05'])
    listener.mockClear()
    await deleteFirebaseProgressDocument(user)
    expect(listener).toHaveBeenCalled()
    expect(loadTitleBossLineup()).toEqual({ bosses: [], isDefault: true })
    unsubscribe()
  })
})
