// 산타 코트(santa, 2026-11-29 Terry): 12월 25일까지 누구나 입는 기간 한정 의상.
// 받는 피해 -5% / 이동속도 -3%. 선택은 이번 탭 메모리에만 — 클라우드·계정 해금·랭킹에 절대 실리지 않는다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const cloud = vi.hoisted(() => ({ save: vi.fn() }))
vi.mock('./firebaseProgress.js', async (importOriginal) => ({
  ...(await importOriginal()),
  requestCloudProgressSave: (...args) => cloud.save(...args),
}))

import {
  _resetFirebaseProgressForTests,
  _seedHydratedFirebaseProgressForTests,
  buildCloudProgressSnapshot,
  getFirebaseProgressRuntimeSnapshot,
} from './firebaseProgress.js'
import { _resetGuestSessionSettingsForTests, loadPlayerOutfit, loadTitleSettings, savePlayerOutfit } from './titleSettings.js'
import {
  _resetGuestOutfitUnlocksForTests,
  getAllUnlockedOutfits,
  getOwnedOutfitIds,
  grantOutfitUnlocksFromRecords,
  isOutfitUnlocked,
  resolveRunOutfitId,
  setOutfitUnlocked,
} from './outfitUnlocks.js'
import {
  evaluateOutfitUnlocks,
  getOutfitAbilities,
  getOutfitStats,
  isAccountUnlockableOutfitId,
  isOutfitReleased,
  isOutfitSeasonOpen,
  listOutfits,
} from './outfitCatalog.js'
import { PLAYER_OUTFIT_IDS, SAVABLE_PLAYER_OUTFIT_IDS, isKnownPlayerOutfitId, isPlayerOutfitId } from './playerOutfitIds.js'
import { outfitUnlockText } from './outfitDisplay.js'
import { setLocale } from './i18n.js'

const IN_SEASON = new Date(2026, 11, 25, 23, 59, 0) // 로컬 12-25 끝 직전
const AFTER_SEASON = new Date(2026, 11, 26, 0, 0, 0) // 로컬 12-26 00:00

function useDate(date) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(date)
}

beforeEach(() => {
  _resetFirebaseProgressForTests()
  _resetGuestSessionSettingsForTests()
  _resetGuestOutfitUnlocksForTests()
  cloud.save.mockReset()
  cloud.save.mockResolvedValue(true)
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('santa catalog entry', () => {
  it('is a known look but never a savable / server id', () => {
    expect(PLAYER_OUTFIT_IDS).toContain('santa')
    expect(SAVABLE_PLAYER_OUTFIT_IDS).not.toContain('santa')
    expect(isKnownPlayerOutfitId('santa')).toBe(true)
    expect(isPlayerOutfitId('santa')).toBe(false)
    expect(isAccountUnlockableOutfitId('santa')).toBe(false)
  })

  it('has exactly one upside (damage taken -5%) and one downside (move speed -3%)', () => {
    const stats = getOutfitStats('santa')
    expect(stats).toMatchObject({ damageTakenMult: 0.95, speedMult: 0.97, projectileDamageMult: 1, maxHpDelta: 0, xpMult: 1, lunchHealMult: 1 })
    expect(stats).not.toHaveProperty('coinMult')
    expect(getOutfitAbilities('santa').map((a) => [a.stat, a.display, a.positive])).toEqual([
      ['damageTakenMult', '-5', true],
      ['speedMult', '-3', false],
    ])
  })

  it('shows the season condition on the card in ko/en/ja', () => {
    setLocale('ko')
    expect(outfitUnlockText('santa')).toBe('12월 25일까지 누구나')
    setLocale('en')
    expect(outfitUnlockText('santa')).toBe('Free for everyone until Dec 25')
    setLocale('ja')
    expect(outfitUnlockText('santa')).toBe('12月25日まで誰でも')
    setLocale('ko')
  })
})

describe('season gating (fixed dates)', () => {
  it('open through 12-25, closed from local 12-26 00:00', () => {
    expect(isOutfitSeasonOpen('santa', IN_SEASON)).toBe(true)
    expect(isOutfitSeasonOpen('santa', AFTER_SEASON)).toBe(false)
    expect(isOutfitSeasonOpen('winter', AFTER_SEASON)).toBe(true)
    expect(isOutfitReleased('santa', IN_SEASON)).toBe(true)
    expect(isOutfitReleased('santa', AFTER_SEASON)).toBe(false)
    expect(listOutfits({ date: IN_SEASON }).map((o) => o.id)).toContain('santa')
    expect(listOutfits({ date: AFTER_SEASON }).map((o) => o.id)).not.toContain('santa')
  })

  it('in season: owned by a fresh account without any stored unlock', () => {
    useDate(IN_SEASON)
    _seedHydratedFirebaseProgressForTests({ uid: 'coat-user' })
    expect(isOutfitUnlocked('santa')).toBe(true)
    expect([...getOwnedOutfitIds()].sort()).toEqual(['default', 'santa'])
    expect(getAllUnlockedOutfits().has('santa')).toBe(false)
  })

  it('after season: not offered, not owned', () => {
    useDate(AFTER_SEASON)
    _seedHydratedFirebaseProgressForTests({ uid: 'coat-user' })
    expect(isOutfitUnlocked('santa')).toBe(false)
    expect(getOwnedOutfitIds().has('santa')).toBe(false)
    expect(listOutfits().map((o) => o.id)).not.toContain('santa')
  })

  it('is never granted or stored as an account unlock', () => {
    useDate(IN_SEASON)
    _seedHydratedFirebaseProgressForTests({ uid: 'coat-user' })
    expect(evaluateOutfitUnlocks({ stage1Clears: 9, stage2Clears: 9, stage3Clears: 9, stage4Clears: 9, stage5Clears: 9, stage6Clears: 9 }).has('santa')).toBe(false)
    expect(grantOutfitUnlocksFromRecords({ stage1Clears: 1 })).not.toContain('santa')
    expect(setOutfitUnlocked('santa')).toBe(false)
    expect(getFirebaseProgressRuntimeSnapshot().progress.outfitUnlocks ?? {}).not.toHaveProperty('santa')
  })
})

describe('selecting santa never persists', () => {
  it('signed-in account: no cloud write, saved outfit untouched, run wears santa', async () => {
    useDate(IN_SEASON)
    _seedHydratedFirebaseProgressForTests({ uid: 'coat-user' })
    await savePlayerOutfit('winter')
    cloud.save.mockClear()

    await expect(savePlayerOutfit('santa')).resolves.toBe(true)
    expect(cloud.save).not.toHaveBeenCalled()
    expect(getFirebaseProgressRuntimeSnapshot().progress.titleSettings.playerOutfit).toBe('winter')
    expect(loadTitleSettings().playerOutfit).toBe('winter')
    expect(JSON.stringify(buildCloudProgressSnapshot().progress)).not.toContain('santa')
    expect(loadPlayerOutfit()).toBe('santa')
    expect(resolveRunOutfitId()).toBe('santa')
  })

  it('season end falls back to the last saved outfit', async () => {
    useDate(IN_SEASON)
    _seedHydratedFirebaseProgressForTests({ uid: 'coat-user' })
    await updateSavedWinter()
    await savePlayerOutfit('santa')
    expect(resolveRunOutfitId()).toBe('santa')
    vi.setSystemTime(AFTER_SEASON)
    expect(loadPlayerOutfit()).toBe('winter')
    expect(resolveRunOutfitId()).toBe('winter')
    await expect(savePlayerOutfit('santa')).resolves.toBe(false)
    expect(cloud.save).not.toHaveBeenCalled()
  })

  it('picking a regular outfit after santa saves it normally and drops santa', async () => {
    useDate(IN_SEASON)
    _seedHydratedFirebaseProgressForTests({ uid: 'coat-user' })
    await savePlayerOutfit('santa')
    await expect(savePlayerOutfit('default')).resolves.toBe(true)
    expect(cloud.save).toHaveBeenCalledTimes(1)
    expect(loadPlayerOutfit()).toBe('default')
  })

  it('guest: kept in session memory only, not in guest settings', async () => {
    useDate(IN_SEASON)
    await expect(savePlayerOutfit('santa')).resolves.toBe(true)
    expect(cloud.save).not.toHaveBeenCalled()
    expect(resolveRunOutfitId()).toBe('santa')
  })
})

function updateSavedWinter() {
  // 저장된 옷 = winter (보유 포함) — 계정 진행도에 직접 심는다.
  setOutfitUnlocked('winter')
  return savePlayerOutfit('winter').then(() => cloud.save.mockClear())
}
