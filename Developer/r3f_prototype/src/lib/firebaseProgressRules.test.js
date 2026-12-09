// @vitest-environment node
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PLAYER_APPEARANCE_VALUES } from './playerAppearance.js'
import { SAVABLE_PLAYER_OUTFIT_IDS as PLAYER_OUTFIT_IDS } from './playerOutfitIds.js'
import { ZOMBIE_ENCYCLOPEDIA_TYPES } from './zombieEncyclopedia.js'

const rules = JSON.parse(readFileSync(new URL('../../database.rules.json', import.meta.url), 'utf8'))
const encounterRule = rules.rules.users.$uid.progress.encounteredZombieTypes.$zombieType['.validate']
// This one rule uses only JavaScript-compatible equality/boolean expressions.
// Evaluate it against an in-memory snapshot; this is not a Firebase emulator.
const validateEncounter = new Function('$zombieType', 'newData', `return (${encounterRule})`)

describe('Firebase encounter save contract', () => {
  it('allows exactly the canonical player appearance values and nothing else', () => {
    const rule = rules.rules.users.$uid.progress.titleSettings.playerAppearance['.validate']
    // Rules are JSON and cannot import the JS constant, so pin the rule to it here.
    // Match against this one `.validate` string, never the whole rules file: the file has 37
    // other `newData.val() === '...'` comparisons (purchaseReceipts status, language, stageN)
    // that would pollute the set.
    const ruleValues = [...rule.matchAll(/newData\.val\(\) === '([^']*)'/g)].map((match) => match[1])
    expect(ruleValues.sort()).toEqual([...PLAYER_APPEARANCE_VALUES].sort())
    expect(PLAYER_APPEARANCE_VALUES).toContain('rosari')
    const validate = new Function('newData', `return (${rule})`)
    // The loop reads the constant so a fourth value needs no edit here; the set equality and
    // the `toContain('rosari')` above are what keep that from being a tautology.
    for (const value of [...PLAYER_APPEARANCE_VALUES, 'old', 'v8', '', 1, 0, true, false, null]) {
      expect(validate({ val: () => value, isString: () => typeof value === 'string' }), String(value))
        .toBe(PLAYER_APPEARANCE_VALUES.includes(value))
    }
  })
  it('allows exactly the canonical wardrobe outfit ids for playerOutfit', () => {
    const rule = rules.rules.users.$uid.progress.titleSettings.playerOutfit['.validate']
    const ruleValues = rule.split("newData.val() === '").slice(1).map((part) => part.slice(0, part.indexOf("'")))
    expect(ruleValues.sort()).toEqual([...PLAYER_OUTFIT_IDS].sort())
    expect(PLAYER_OUTFIT_IDS).toHaveLength(14)
    const validate = new Function('newData', `return (${rule})`)
    for (const value of [...PLAYER_OUTFIT_IDS, 'summer', 'v9', '', 1, true, null]) {
      expect(validate({ val: () => value, isString: () => typeof value === 'string' }), String(value))
        .toBe(PLAYER_OUTFIT_IDS.includes(value))
    }
  })
  // 2026-10-26: a full-file `firebase deploy --only database` from a stale tree
  // dropped these branches and broke the homepage board, admin visitors and every
  // checkpoint save. Any rules file that lacks them must not be deployable.
  it('keeps the board, admin visitor and checkpoint ledger branches', () => {
    const r = rules.rules
    for (const key of ['posts', 'comments', 'privatePosts', 'privateComments']) {
      expect(r.zombieBoard?.v1?.[key], `zombieBoard/v1/${key}`).toBeTruthy()
    }
    expect(r.zombieBoard.v1.posts['.read']).toContain("query.orderByChild === 'createdAt'")
    expect(r.adminVisitors?.$uid?.['.write']).toBeTruthy()
    expect(r.users.$uid.runLedger).toBeTruthy()
    expect(r.users.$uid.checkpointLedger).toBeTruthy()
    expect(r.users.$uid.progress.checkpointRevision).toBeTruthy()
    expect(r.rankingService.v1.guestProfiles).toBeTruthy()
  })

  it('accepts every encyclopedia type, including the coin monster', () => {
    expect(ZOMBIE_ENCYCLOPEDIA_TYPES).toContain('E08')
    const ruleTypes = [...encounterRule.matchAll(/\$zombieType === '([^']+)'/g)].map((match) => match[1])
    expect(ruleTypes.sort()).toEqual([...ZOMBIE_ENCYCLOPEDIA_TYPES].sort())
    for (const type of ZOMBIE_ENCYCLOPEDIA_TYPES) {
      expect(validateEncounter(type, { val: () => 1 }), type).toBe(true)
    }
  })

  it('still rejects unknown types and invalid encounter values', () => {
    expect(validateEncounter('E107', { val: () => 1 })).toBe(false)
    for (const value of [0, 2, true, '1', null]) {
      expect(validateEncounter('E08', { val: () => value })).toBe(false)
    }
  })
})

// 타이틀 배경 보스 최근 만남(Terry 2026-12-07): progress.bossLastMetAt/{보스 id} = 판 끝 결과의 at(ms).
describe('Firebase title boss last-met save contract', () => {
  const rule = rules.rules.users.$uid.progress.bossLastMetAt?.$bossId?.['.validate']
  const NOW = 1_765_000_000_000
  const validate = (bossId, value) => {
    if (!String.prototype.matches) {
      // RTDB string.matches(regex) — same meaning as RegExp.test for these anchored patterns.
      Object.defineProperty(String.prototype, 'matches', { value(regex) { return regex.test(this) }, configurable: true })
    }
    return new Function('$bossId', 'newData', 'now', `return (${rule})`)(bossId, { val: () => value, isNumber: () => typeof value === 'number' }, NOW)
  }

  it('exists as a progress child (progress $other would otherwise reject the whole result write)', () => {
    expect(rule).toBeTruthy()
    expect(rules.rules.users.$uid.progress.$other['.validate']).toBe(false)
  })

  it('accepts every title stage boss with a whole positive ms time up to a year ahead', () => {
    for (const id of ['B01', 'B02', 'B03', 'B04', 'B05', 'B10', 'B11', 'B12', 'B19']) {
      expect(validate(id, NOW - 1000), id).toBe(true)
    }
    expect(validate('B05', 1)).toBe(true)
    expect(validate('B05', NOW + 31536000000)).toBe(true)
  })

  it('rejects other keys and invalid values', () => {
    for (const id of ['B00', 'B20', 'B1', 'E01', 'b05', 'B05x', '']) expect(validate(id, NOW), id).toBe(false)
    for (const value of [0, -1, 1.5, '1765000000000', true, null, NOW + 31536000001]) expect(validate('B05', value), String(value)).toBe(false)
  })
})

// 한 번만 보는 스토리 장면(Terry 2026-12-07, 12-09 장면 교체 "보여줘"): progress.storyFlags/{id} = 1.
// stage6Rescue = 새 구출 장면, stage6Stranger = 12-07 옛 장면 표시(옛 저장이 다시 저장될 때 거부되지 않게 남긴다).
describe('Firebase story flag save contract', () => {
  const rule = rules.rules.users.$uid.progress.storyFlags?.$storyId?.['.validate']
  const validate = (storyId, value) => new Function('$storyId', 'newData', `return (${rule})`)(storyId, { val: () => value })

  it('accepts 1 for the new and the legacy Stage 6 flag', () => {
    expect(validate('stage6Rescue', 1)).toBe(true)
    expect(validate('stage6Stranger', 1)).toBe(true)
  })

  it('rejects other ids and other values', () => {
    for (const id of ['stage6', 'stage6rescue', 'stage7Rescue', 'somethingElse', '']) expect(validate(id, 1), id).toBe(false)
    for (const value of [0, 2, true, '1', null]) {
      expect(validate('stage6Rescue', value), String(value)).toBe(false)
      expect(validate('stage6Stranger', value), String(value)).toBe(false)
    }
  })
})
