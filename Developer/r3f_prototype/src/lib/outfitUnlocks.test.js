import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  _resetFirebaseProgressForTests,
  _seedHydratedFirebaseProgressForTests,
  buildCloudProgressSnapshot,
  readFirebasePlayerProgressOrDefault,
  setCloudProgressUser,
  updateFirebasePlayerProgress,
} from './firebaseProgress.js'
import { _resetGuestSessionSettingsForTests, saveGuestSessionSettings, saveTitleSettings } from './titleSettings.js'
import {
  _resetGuestOutfitUnlocksForTests,
  getAllUnlockedOutfits,
  getOwnedOutfitIds,
  grantOutfitUnlocksFromRecords,
  isOutfitUnlocked,
  resolveRunOutfitId,
  setOutfitUnlocked,
  syncOutfitUnlocksFromRecords,
} from './outfitUnlocks.js'

// 산타 코트(기간 한정, 12-25까지 누구나 보유)가 끼지 않는 날짜로 고정한다. 산타 동작은 lib/santaOutfit.test.js.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 26, 12, 0, 0))
})
afterEach(() => vi.useRealTimers())

beforeEach(() => {
  _resetFirebaseProgressForTests()
  _resetGuestSessionSettingsForTests()
  _resetGuestOutfitUnlocksForTests()
})

describe('account outfit ownership (progress.outfitUnlocks)', () => {
  beforeEach(() => _seedHydratedFirebaseProgressForTests({ uid: 'outfit-user' }))

  it('new account owns only default', () => {
    expect([...getOwnedOutfitIds()]).toEqual(['default'])
    expect(isOutfitUnlocked('default')).toBe(true)
    expect(isOutfitUnlocked('winter')).toBe(false)
  })

  it('stores the same shape as weaponUnlocks and never stores default', () => {
    expect(setOutfitUnlocked('default')).toBe(false)
    expect(setOutfitUnlocked('labcoat')).toBe(false)
    expect(setOutfitUnlocked('gym')).toBe(true)
    expect(setOutfitUnlocked('gym')).toBe(false)
    expect(readFirebasePlayerProgressOrDefault().outfitUnlocks).toEqual({ gym: 1 })
    expect(buildCloudProgressSnapshot().progress.outfitUnlocks).toEqual({ gym: 1 })
  })

  it('normalizes unknown ids and default out of a remote snapshot', () => {
    _seedHydratedFirebaseProgressForTests({ uid: 'remote-user' }, {
      schemaVersion: 1,
      profile: { uid: 'remote-user', displayName: '', nickname: '' },
      progress: { outfitUnlocks: { winter: 1, default: 1, lab: 1, santa: 1, gym: 0, grad: true } },
    })
    expect(readFirebasePlayerProgressOrDefault().outfitUnlocks).toEqual({ winter: 1, grad: 1 })
  })

  it('retroactive grant reads records and returns only new ids', () => {
    updateFirebasePlayerProgress((p) => { p.records.stage1Clears = 2; p.records.stage3Clears = 1 })
    const records = readFirebasePlayerProgressOrDefault().records
    expect(syncOutfitUnlocksFromRecords(records).sort()).toEqual(['gym', 'winter'])
    expect(syncOutfitUnlocksFromRecords(records)).toEqual([])
    expect(readFirebasePlayerProgressOrDefault().records.stage1Clears).toBe(2)
  })

  it('T-03 winter protection: saved playerOutfit winter + 0 clears => owns winter', () => {
    saveTitleSettings({ playerOutfit: 'winter' })
    expect(syncOutfitUnlocksFromRecords({})).toEqual(['winter'])
    expect(isOutfitUnlocked('winter')).toBe(true)
    expect(resolveRunOutfitId()).toBe('winter')
  })

  it('T-04 saved but not owned outfit => run outfit default, saved value untouched', () => {
    saveTitleSettings({ playerOutfit: 'gym' })
    expect(resolveRunOutfitId()).toBe('default')
    expect(readFirebasePlayerProgressOrDefault().titleSettings.playerOutfit).toBe('gym')
    setOutfitUnlocked('gym')
    expect(resolveRunOutfitId()).toBe('gym')
  })

  it('Stage 5·6 outfits (looks added 2026-11-08): granted by their clears and worn once owned', () => {
    expect(grantOutfitUnlocksFromRecords({ stage5Clears: 1 })).toEqual(['prefect'])
    expect(isOutfitUnlocked('prefect')).toBe(true)
    expect(isOutfitUnlocked('sportsDay')).toBe(false)
    expect(syncOutfitUnlocksFromRecords({ stage5Clears: 1, stage6Clears: 1 })).toEqual(['sportsDay'])
    expect(readFirebasePlayerProgressOrDefault().outfitUnlocks).toEqual({ prefect: 1, sportsDay: 1 })
    expect(buildCloudProgressSnapshot().progress.outfitUnlocks).toEqual({ prefect: 1, sportsDay: 1 })
    saveTitleSettings({ playerOutfit: 'prefect' })
    expect(readFirebasePlayerProgressOrDefault().titleSettings.playerOutfit).toBe('prefect')
    expect(resolveRunOutfitId()).toBe('prefect')
  })

  it('grant from run evalInput returns first-time unlocks only', () => {
    expect(grantOutfitUnlocksFromRecords({ stage2Clears: 1 })).toEqual(['raincoat'])
    expect(grantOutfitUnlocksFromRecords({ stage2Clears: 2 })).toEqual([])
  })
})

describe('signed in but progress not hydrated yet', () => {
  it('owns only default and writes nowhere', () => {
    setCloudProgressUser({ uid: 'waiting' })
    expect(setOutfitUnlocked('winter')).toBe(false)
    expect(grantOutfitUnlocksFromRecords({ stage1Clears: 1 })).toEqual([])
    expect(syncOutfitUnlocksFromRecords({ stage1Clears: 1 })).toEqual([])
    expect([...getOwnedOutfitIds()]).toEqual(['default'])
    expect(resolveRunOutfitId()).toBe('default')
  })
})

describe('T-12 guest session memory', () => {
  it('unions unlocks across runs in the session and never touches account progress', () => {
    expect(grantOutfitUnlocksFromRecords({ stage1Clears: 1 })).toEqual(['winter'])
    // next run's evalInput is that run alone; winter must stay
    expect(grantOutfitUnlocksFromRecords({})).toEqual([])
    expect(grantOutfitUnlocksFromRecords({ stage2Clears: 1 })).toEqual(['raincoat'])
    expect([...getAllUnlockedOutfits()].sort()).toEqual(['raincoat', 'winter'])
    saveGuestSessionSettings({ playerOutfit: 'winter' })
    expect(resolveRunOutfitId()).toBe('winter')
    // guest has no runtime progress at all
    expect(() => readFirebasePlayerProgressOrDefault()).not.toThrow()
    expect(readFirebasePlayerProgressOrDefault().outfitUnlocks ?? {}).toEqual({})
  })

  it('a reload (fresh module memory) forgets guest outfits', () => {
    grantOutfitUnlocksFromRecords({ stage1Clears: 1 })
    _resetGuestOutfitUnlocksForTests() // what a page reload does to module memory
    expect([...getOwnedOutfitIds()]).toEqual(['default'])
  })

  it('grad can be collected over several guest runs', () => {
    for (const n of [1, 2, 3]) grantOutfitUnlocksFromRecords({ [`stage${n}Clears`]: 1 })
    expect(isOutfitUnlocked('grad')).toBe(false)
    // each guest run carries only its own stage; the session accumulates them so grad still arrives
    expect(grantOutfitUnlocksFromRecords({ stage4Clears: 1 }).sort()).toEqual(['apron', 'grad'])
  })
})
