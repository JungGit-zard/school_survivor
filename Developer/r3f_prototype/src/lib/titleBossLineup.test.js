// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest'
import {
  TITLE_BOSS_LINEUP_MAX,
  _resetTitleBossLineupForTests,
  getTitleStageBossIds,
  isTitleStageBoss,
  loadTitleBossLineup,
  noteTitleBossMet,
  resolveTitleBossLineup,
  subscribeTitleBossLineup,
} from './titleBossLineup.js'
import { _resetFirebaseProgressForTests } from './firebaseProgress.js'
import { getStageBossType } from './stageConfig.js'

beforeEach(() => {
  _resetFirebaseProgressForTests()
  _resetTitleBossLineupForTests()
})

describe('title stage bosses', () => {
  it('are the savable stage bosses in stage order (stage 1 → 6 today), without draft-stage bosses', () => {
    expect(TITLE_BOSS_LINEUP_MAX).toBe(5)
    expect(getTitleStageBossIds()).toEqual(['B01', 'B02', 'B03', 'B04', 'B10', 'B05'])
    for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6']) expect(isTitleStageBoss(getStageBossType(stageId))).toBe(true)
    for (const id of ['B06', 'B11', 'B12', 'E01', '', null, undefined]) expect(isTitleStageBoss(id)).toBe(false)
  })
})

describe('resolveTitleBossLineup', () => {
  it('no record at all → empty and default', () => {
    expect(resolveTitleBossLineup()).toEqual({ bosses: [], isDefault: true })
    expect(resolveTitleBossLineup({ bossLastMetAt: {}, encounteredZombieTypes: { E01: 1, B06: 1 } })).toEqual({ bosses: [], isDefault: true })
  })

  it('orders by time, newest first; a tie goes to the later stage', () => {
    expect(resolveTitleBossLineup({ bossLastMetAt: { B01: 300, B02: 100, B03: 200 } }).bosses).toEqual(['B01', 'B03', 'B02'])
    expect(resolveTitleBossLineup({ bossLastMetAt: { B01: 100, B05: 100, B02: 100 } }).bosses).toEqual(['B05', 'B02', 'B01'])
  })

  it('caps at 5, keeping the 5 most recent', () => {
    const bossLastMetAt = { B01: 6, B02: 5, B03: 4, B04: 3, B10: 2, B05: 1 }
    expect(resolveTitleBossLineup({ bossLastMetAt })).toEqual({ bosses: ['B01', 'B02', 'B03', 'B04', 'B10'], isDefault: false })
  })

  it('timed bosses come before map-only bosses; map-only ones go by stage order, later stage first', () => {
    const lineup = resolveTitleBossLineup({ bossLastMetAt: { B02: 50 }, encounteredZombieTypes: { B01: 1, B03: 1, B05: 1, B02: 1, E01: 1 } })
    expect(lineup.bosses).toEqual(['B02', 'B05', 'B03', 'B01'])
    // An existing account with every boss but no times yet: the five latest stages.
    const all = Object.fromEntries(['B01', 'B02', 'B03', 'B04', 'B10', 'B05'].map(id => [id, 1]))
    expect(resolveTitleBossLineup({ encounteredZombieTypes: all }).bosses).toEqual(['B05', 'B10', 'B04', 'B03', 'B02'])
  })

  it('ignores invalid times (they fall back to the map) and non-stage ids', () => {
    const lineup = resolveTitleBossLineup({ bossLastMetAt: { B01: 0, B02: -5, B03: 'x', B06: 999, B11: 999 }, encounteredZombieTypes: { B01: true } })
    expect(lineup).toEqual({ bosses: ['B01'], isDefault: false })
  })

  it('filters by displayable before the cut to 5 (array or Set); nothing drawable → default', () => {
    const bossLastMetAt = { B01: 6, B02: 5, B03: 4, B04: 3, B10: 2, B05: 1 }
    expect(resolveTitleBossLineup({ bossLastMetAt, displayable: ['B05', 'B02', 'B04'] }).bosses).toEqual(['B02', 'B04', 'B05'])
    expect(resolveTitleBossLineup({ bossLastMetAt, displayable: new Set(['B01', 'B02', 'B03', 'B04', 'B05']) }).bosses).toEqual(['B01', 'B02', 'B03', 'B04', 'B05'])
    expect(resolveTitleBossLineup({ bossLastMetAt: { B10: 1 }, displayable: ['B01'] })).toEqual({ bosses: [], isDefault: true })
  })
})

describe('guest session record', () => {
  it('records title bosses in this tab, moves a re-met boss to the front, skips Matilda and non-bosses', () => {
    expect(loadTitleBossLineup()).toEqual({ bosses: [], isDefault: true })
    expect(noteTitleBossMet('E01')).toBe(false)
    expect(noteTitleBossMet('B06')).toBe(false)
    expect(noteTitleBossMet('B01', { matilda: true })).toBe(false)
    expect(loadTitleBossLineup().isDefault).toBe(true)
    expect(noteTitleBossMet('B01')).toBe(true)
    expect(noteTitleBossMet('B02')).toBe(true)
    expect(noteTitleBossMet('B02')).toBe(false)
    expect(noteTitleBossMet('B01')).toBe(true)
    expect(loadTitleBossLineup()).toEqual({ bosses: ['B01', 'B02'], isDefault: false })
    expect(loadTitleBossLineup({ displayable: ['B02'] })).toEqual({ bosses: ['B02'], isDefault: false })
  })

  it('notifies subscribers on a change only, and stops after unsubscribe', () => {
    let calls = 0
    const unsubscribe = subscribeTitleBossLineup(() => { calls++ })
    noteTitleBossMet('B03')
    noteTitleBossMet('B03')
    expect(calls).toBe(1)
    unsubscribe()
    noteTitleBossMet('B04')
    expect(calls).toBe(1)
  })
})
