import { describe, expect, it } from 'vitest'
import { STAGE_CONFIGS, VISIBLE_STAGE_IDS, getNextStageId, isStageVisible, isStageUnlocked } from './stageConfig.js'

describe('six-stage release policy (2026-11-08: Stage 5·6 public, 7+ hidden) preserves historical content', () => {
  it('has a fixed frozen whitelist, independent of every content definition', () => {
    expect(Object.isFrozen(VISIBLE_STAGE_IDS)).toBe(true)
    expect(VISIBLE_STAGE_IDS).toEqual(['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8'])
    expect(Object.keys(STAGE_CONFIGS)).toHaveLength(10)
    for (const id of ['stage5','stage6','stage7','stage8']) expect(isStageVisible(id)).toBe(true)
    for (const value of ['stage9','stage10','stage11','Stage1','stage01',null,undefined,'']) expect(isStageVisible(value)).toBe(false)
    expect(getNextStageId()).toBe('stage2')
    expect(getNextStageId('unknown')).toBeNull()
  })

  it('preserves every boss-evidence unlock relation, including hidden historical stages', () => {
    const records = {}
    for (let i = 1; i <= 10; i++) {
      records[`stage${i}BossDefeats`] = 1
      records[`stage${i}Clears`] = 7
      records[`stage${i}BestSurvivalSec`] = 400 + i
    }
    const before = structuredClone(records)
    const definitions = JSON.stringify(STAGE_CONFIGS)
    for (let i = 1; i <= 10; i++) {
      expect(isStageUnlocked(`stage${i}`, records)).toBe(true)
      // stage4 also opens from stage3Clears (Terry 2026-11-22).
      if (i > 1) expect(isStageUnlocked(`stage${i}`, { ...records, [`stage${i - 1}BossDefeats`]: 0 })).toBe(i === 4)
      if (i === 4) expect(isStageUnlocked('stage4', { ...records, stage3BossDefeats: 0, stage3Clears: 0 })).toBe(false)
      // Stage 6 = PART1_FINAL: no next stage even though stage7 evidence exists.
      // 2026-12-09: Stage 7 -> 8 continues (both public); Stage 8 -> hidden 9 does not.
      expect(getNextStageId(`stage${i}`)).toBe(i < 6 || i === 7 ? `stage${i + 1}` : null)
    }
    expect(records).toEqual(before)
    expect(JSON.stringify(STAGE_CONFIGS)).toBe(definitions)
  })
})
