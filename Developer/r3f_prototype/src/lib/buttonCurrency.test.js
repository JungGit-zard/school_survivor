// @vitest-environment jsdom
// 의상 화폐 단추(Terry 2026-11-29 승인): 판 끝 한 번 저장 + 옷 구매 때 한 번 저장.
// 쓰기는 전부 database.rules.json을 그대로 평가하는 가짜 DB(test/fakeProgressDatabase.js)를 거친다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  _resetFirebaseProgressForTests,
  _setFirebaseProgressClientForTests,
  commitFirebaseStageResult,
  hydrateCloudProgress,
  readFirebasePlayerProgress,
  requestCloudProgressSave,
  updateFirebasePlayerProgress,
} from './firebaseProgress.js'
import { _resetStageSlotForTests, closeLiveStageSlot, openStageSlot, setStageSlotTotals } from './stageSlot.js'
import {
  MAX_RUN_BUTTONS,
  OUTFIT_BUTTON_PRICES,
  _resetButtonCurrencyForTests,
  addGuestSessionButtons,
  clampRunButtons,
  getButtonBalance,
  purchaseOutfitWithButtons,
} from './buttonCurrency.js'
import { isPlayerOutfitId } from './playerOutfitIds.js'
import { createFakeProgressDatabase } from '../../test/fakeProgressDatabase.js'
import { TEST_FIREBASE_ENV } from '../../test/controllableProgressDatabase.js'
import RULES from '../../database.rules.json'

const UID = 'button-owner'
const user = { uid: UID, displayName: 'Owner' }

function userNode(progressExtra = {}) {
  return {
    schemaVersion: 1,
    updatedAt: '2026-11-29T00:00:00.000Z',
    profile: { uid: UID, displayName: 'Owner', nickname: 'Terry' },
    progress: {
      checkpointRevision: 3,
      goldTotal: 100,
      weaponUnlockSchemaVersion: 2,
      records: { totalRuns: 5, totalKills: 50, totalGold: 100 },
      titleSettings: { vibration: true, reducedEffects: false, unlockAllWeaponsCheat: false, unlockAllStagesCheat: false },
      ...progressExtra,
    },
    ledgerSummary: { compactedBefore: 1, runs: 5, bossDefeats: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`stage${i + 1}BossDefeats`, 0])) },
  }
}

const row = (extra = {}) => ({ stageId: 'stage1', records: { totalRuns: 1 }, best: { bestSurvivalSeconds: 60 }, gold: 0, at: 1_700_000_000_000, ...extra })

async function signIn(db) {
  _setFirebaseProgressClientForTests(db)
  await hydrateCloudProgress(user)
}

function endStageWithButtons(runId, buttons) {
  openStageSlot({ uid: UID, runId, stageId: 'stage1', at: 1_700_000_000_000 })
  setStageSlotTotals({ records: { totalRuns: 1, totalKills: 300 }, best: { bestSurvivalSeconds: 60 }, gold: 0, buttons })
  return commitFirebaseStageResult(closeLiveStageSlot(runId), user)
}

beforeEach(() => {
  for (const [key, value] of Object.entries(TEST_FIREBASE_ENV)) vi.stubEnv(key, value)
  _resetFirebaseProgressForTests()
  _resetStageSlotForTests()
  _resetButtonCurrencyForTests()
  localStorage.clear()
})
afterEach(() => vi.unstubAllEnvs())

describe('price table and ids', () => {
  it('labcoat 20, pajama 25, kendo 30, baseball 30, marchingBand 35, library 25; all savable outfit ids, santa is not', () => {
    expect(OUTFIT_BUTTON_PRICES).toEqual({ labcoat: 20, pajama: 25, kendo: 30, baseball: 30, marchingBand: 35, library: 25 })
    for (const id of Object.keys(OUTFIT_BUTTON_PRICES)) expect(isPlayerOutfitId(id), id).toBe(true)
    expect(isPlayerOutfitId('santa')).toBe(false)
  })

  it('rules hardcode the same prices and per-write cap as the JS table', () => {
    const unlock = RULES.rules.users.$uid.progress.outfitUnlocks.$outfitId['.validate']
    for (const [id, price] of Object.entries(OUTFIT_BUTTON_PRICES)) {
      expect(unlock).toContain(`$outfitId === '${id}' && newData.parent().parent().child('buttonTotal').val() <= data.parent().parent().child('buttonTotal').val() - ${price})`)
    }
    expect(unlock).not.toContain('santa')
    expect(RULES.rules.users.$uid.progress.buttonTotal['.validate']).toContain(`data.val() + ${MAX_RUN_BUTTONS}`)
    expect(RULES.rules.users.$uid.runLedger.$run.buttons['.validate']).toContain(`newData.val() <= ${MAX_RUN_BUTTONS}`)
  })

  it('normalizer keeps labcoat/pajama ownership and playerOutfit, drops santa', async () => {
    const db = createFakeProgressDatabase({ users: { [UID]: userNode({
      buttonTotal: 7,
      outfitUnlocks: { labcoat: 1, pajama: 1, santa: 1 },
      titleSettings: { vibration: true, reducedEffects: false, unlockAllWeaponsCheat: false, unlockAllStagesCheat: false, playerOutfit: 'pajama' },
    }) } })
    await signIn(db)
    const progress = readFirebasePlayerProgress()
    expect(progress.buttonTotal).toBe(7)
    expect(progress.outfitUnlocks).toEqual({ labcoat: 1, pajama: 1 })
    expect(progress.titleSettings.playerOutfit).toBe('pajama')
    expect(getButtonBalance()).toBe(7)
  })
})

describe.each([
  ['unchanged children skipped', false],
  ['unchanged children validated', true],
])('rules (%s)', (_label, validateUnchanged) => {
  const fresh = (extra) => createFakeProgressDatabase({ users: { [UID]: userNode(extra) } }, { validateUnchanged })
  const stageWrite = (db, runKey, buttons) => ({
    [`runLedger/${runKey}`]: row({ buttons }),
    'progress/checkpointRevision': db.increment(1),
    'progress/resultWrites': db.increment(1),
    'progress/lastResultKey': runKey,
    'progress/buttonTotal': db.increment(buttons),
    updatedAt: 'x',
  })

  it('a stage result may add up to 30 buttons, not 31', async () => {
    const db = fresh()
    await db.update(`users/${UID}`, stageWrite(db, 'run-a', 30))
    expect(db.get(`users/${UID}/progress/buttonTotal`)).toBe(30)
    await expect(db.update(`users/${UID}`, stageWrite(db, 'run-b', 31))).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
    await expect(db.update(`users/${UID}`, { 'progress/buttonTotal': -1, 'progress/checkpointRevision': 9, updatedAt: 'x' })).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
    await expect(db.update(`users/${UID}`, { 'progress/buttonTotal': 30.5, 'progress/checkpointRevision': 9, updatedAt: 'x' })).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
  })

  it('a run row cannot change its buttons afterwards', async () => {
    const db = fresh()
    await db.update(`users/${UID}`, stageWrite(db, 'run-a', 3))
    await expect(db.update(`users/${UID}`, { 'runLedger/run-a/buttons': 9, updatedAt: 'x' })).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
  })

  it('new labcoat/pajama ownership needs the price taken off in the same write', async () => {
    const db = fresh({ buttonTotal: 40 })
    await expect(db.update(`users/${UID}`, { 'progress/outfitUnlocks/labcoat': 1, 'progress/checkpointRevision': 4, updatedAt: 'x' })).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
    await expect(db.update(`users/${UID}`, { 'progress/outfitUnlocks/pajama': 1, 'progress/buttonTotal': 20, 'progress/checkpointRevision': 4, updatedAt: 'x' })).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
    await db.update(`users/${UID}`, { 'progress/outfitUnlocks/labcoat': 1, 'progress/buttonTotal': 20, 'progress/checkpointRevision': 4, updatedAt: 'x' })
    expect(db.get(`users/${UID}/progress`)).toMatchObject({ buttonTotal: 20, outfitUnlocks: { labcoat: 1 } })
  })

  it('santa is never accepted as ownership or as playerOutfit', async () => {
    const db = fresh({ buttonTotal: 40 })
    await expect(db.update(`users/${UID}`, { 'progress/outfitUnlocks/santa': 1, 'progress/checkpointRevision': 4, updatedAt: 'x' })).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
    await expect(db.update(`users/${UID}`, { 'progress/titleSettings/playerOutfit': 'santa', 'progress/checkpointRevision': 4, updatedAt: 'x' })).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
    await db.update(`users/${UID}`, { 'progress/titleSettings/playerOutfit': 'labcoat', 'progress/checkpointRevision': 4, updatedAt: 'x' })
  })

  it('a stale client rewriting progress cannot drop bought outfits or the button balance', async () => {
    const db = fresh({ buttonTotal: 5, outfitUnlocks: { labcoat: 1 } })
    const before = db.get(`users/${UID}/progress`)
    const { outfitUnlocks: _o, ...withoutOutfits } = before
    await expect(db.transaction(`users/${UID}/progress`, () => ({ ...withoutOutfits, checkpointRevision: 4 }))).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
    const { buttonTotal: _b, ...withoutButtons } = before
    await expect(db.transaction(`users/${UID}/progress`, () => ({ ...withoutButtons, checkpointRevision: 4 }))).rejects.toMatchObject({ code: 'PERMISSION_DENIED' })
  })
})

describe('run end: buttons are saved once, with the stage result', () => {
  it('adds the run buttons in the stage result write and records them on the run row', async () => {
    const db = createFakeProgressDatabase({ users: { [UID]: userNode({ buttonTotal: 4 }) } })
    await signIn(db)
    const writesBefore = db.writes.length
    expect(await endStageWithButtons('run-a', 2)).toBe(true)
    const node = db.get(`users/${UID}`)
    expect(node.progress.buttonTotal).toBe(6)
    expect(node.runLedger['run-a'].buttons).toBe(2)
    // One write for the result; the follow-up save has nothing left to send.
    expect(db.writes.length - writesBefore).toBe(1)
    expect(db.writes.at(-1).values['progress/buttonTotal']).toEqual(db.increment(2))
    expect(getButtonBalance()).toBe(6)
    // A further save does not resend the buttons.
    await requestCloudProgressSave(user)
    expect(db.get(`users/${UID}/progress/buttonTotal`)).toBe(6)
  })

  it('clamps a tampered stage result to 30 buttons', async () => {
    const db = createFakeProgressDatabase({ users: { [UID]: userNode() } })
    await signIn(db)
    expect(await endStageWithButtons('run-a', 500)).toBe(true)
    expect(db.get(`users/${UID}/progress/buttonTotal`)).toBe(30)
    expect(db.get(`users/${UID}/runLedger/run-a/buttons`)).toBe(30)
  })

  it('a run with no buttons keeps the old row shape (no buttons field)', async () => {
    const db = createFakeProgressDatabase({ users: { [UID]: userNode() } })
    await signIn(db)
    expect(await endStageWithButtons('run-a', 0)).toBe(true)
    expect(db.get(`users/${UID}/runLedger/run-a`).buttons).toBeUndefined()
    expect(db.writes.at(-1).values['progress/buttonTotal']).toBeUndefined()
  })

  it('a normal progress save never rewrites buttonTotal from memory', async () => {
    const db = createFakeProgressDatabase({ users: { [UID]: userNode({ buttonTotal: 9 }) } })
    await signIn(db)
    // Another tab earned 5 meanwhile.
    db.root.users[UID].progress.buttonTotal = 14
    updateFirebasePlayerProgress((p) => { p.goldTotal += 1; return p })
    expect(await requestCloudProgressSave(user)).toBe(true)
    expect(db.get(`users/${UID}/progress/buttonTotal`)).toBe(14)
  })
})

describe('purchaseOutfitWithButtons', () => {
  it('buys labcoat: takes 20 buttons and records ownership in one transaction', async () => {
    const db = createFakeProgressDatabase({ users: { [UID]: userNode({ buttonTotal: 23 }) } })
    await signIn(db)
    const result = await purchaseOutfitWithButtons('labcoat')
    expect(result).toMatchObject({ ok: true, reason: 'purchased', price: 20, buttonTotal: 3 })
    expect(db.get(`users/${UID}/progress`)).toMatchObject({ buttonTotal: 3, outfitUnlocks: { labcoat: 1 } })
    expect(readFirebasePlayerProgress().outfitUnlocks.labcoat).toBe(1)
    expect(getButtonBalance()).toBe(3)
    const purchaseWrites = db.writes.filter((w) => w.kind === 'transaction')
    expect(purchaseWrites).toHaveLength(1)
    // Later saves keep it (no double charge, no lost ownership).
    await requestCloudProgressSave(user)
    expect(db.get(`users/${UID}/progress`)).toMatchObject({ buttonTotal: 3, outfitUnlocks: { labcoat: 1 } })
  })

  it('refuses when there are not enough buttons, writing nothing', async () => {
    const db = createFakeProgressDatabase({ users: { [UID]: userNode({ buttonTotal: 24 }) } })
    await signIn(db)
    expect(await purchaseOutfitWithButtons('pajama')).toMatchObject({ ok: false, reason: 'insufficient', price: 25 })
    expect(db.writes).toHaveLength(0)
    expect(db.get(`users/${UID}/progress/buttonTotal`)).toBe(24)
  })

  it('refuses an outfit already owned', async () => {
    const db = createFakeProgressDatabase({ users: { [UID]: userNode({ buttonTotal: 50, outfitUnlocks: { labcoat: 1 } }) } })
    await signIn(db)
    expect(await purchaseOutfitWithButtons('labcoat')).toMatchObject({ ok: false, reason: 'already-owned' })
    expect(db.get(`users/${UID}/progress/buttonTotal`)).toBe(50)
  })

  it('refuses unknown and seasonal ids, and guests', async () => {
    expect(await purchaseOutfitWithButtons('santa')).toMatchObject({ ok: false, reason: 'unknown-outfit' })
    expect(await purchaseOutfitWithButtons('winter')).toMatchObject({ ok: false, reason: 'unknown-outfit' })
    expect(await purchaseOutfitWithButtons('labcoat')).toMatchObject({ ok: false, reason: 'progressUnavailable' })
  })

  it('concurrent: two taps in one tab charge once', async () => {
    const db = createFakeProgressDatabase({ users: { [UID]: userNode({ buttonTotal: 45 }) } })
    await signIn(db)
    const [a, b] = await Promise.all([purchaseOutfitWithButtons('labcoat'), purchaseOutfitWithButtons('labcoat')])
    expect([a.ok, b.ok].sort()).toEqual([false, true])
    expect([a, b].find((r) => !r.ok).reason).toBe('already-owned')
    expect(db.get(`users/${UID}/progress/buttonTotal`)).toBe(25)
  })

  it('concurrent: another tab spent the buttons first — server balance decides', async () => {
    const db = createFakeProgressDatabase({ users: { [UID]: userNode({ buttonTotal: 30 }) } })
    await signIn(db)
    // Tab B bought labcoat on the server after this tab loaded 30.
    await db.update(`users/${UID}`, { 'progress/outfitUnlocks/labcoat': 1, 'progress/buttonTotal': 10, 'progress/checkpointRevision': 4, updatedAt: 'x' })
    const result = await purchaseOutfitWithButtons('pajama')
    expect(result).toMatchObject({ ok: false, reason: 'insufficient' })
    expect(db.get(`users/${UID}/progress`)).toMatchObject({ buttonTotal: 10, outfitUnlocks: { labcoat: 1 } })
    // This tab now shows the server's balance and tab B's purchase.
    expect(getButtonBalance()).toBe(10)
    expect(readFirebasePlayerProgress().outfitUnlocks.labcoat).toBe(1)
  })

  it('a purchase right after a run end includes that run\'s buttons', async () => {
    const db = createFakeProgressDatabase({ users: { [UID]: userNode({ buttonTotal: 18 }) } })
    await signIn(db)
    void endStageWithButtons('run-a', 2)
    expect(await purchaseOutfitWithButtons('labcoat')).toMatchObject({ ok: true, buttonTotal: 0 })
    expect(db.get(`users/${UID}/progress`)).toMatchObject({ buttonTotal: 0, outfitUnlocks: { labcoat: 1 } })
  })
})

describe('guests', () => {
  it('keep buttons in session memory only and cannot buy', async () => {
    expect(clampRunButtons(29, 5)).toBe(MAX_RUN_BUTTONS)
    expect(addGuestSessionButtons(3)).toBe(true)
    expect(getButtonBalance()).toBe(3)
    expect(localStorage.length).toBe(0)
    expect(await purchaseOutfitWithButtons('labcoat')).toMatchObject({ ok: false, reason: 'progressUnavailable' })
  })
})
