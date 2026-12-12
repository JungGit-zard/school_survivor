// 테스트 페이지 P1 — 좀비 섹션 커버리지: 보스가 아닌 모든 좀비·치프·산타·이름 있는 대형에 버튼이 있고,
// 소환 요청은 샌드박스 판에서만 큐에 들어간다(T7).
import { afterEach, describe, expect, it, vi } from 'vitest'
import enemies, { NON_BOSS_TYPES, homeStageOf, namedFormationRows, zombieName } from './enemies.js'
import { validateButtons } from './index.js'
import { STAGE_CONFIGS } from '../../../lib/stageConfig.js'
import { ENEMY_TYPE_NAMES } from '../../../lib/enemyEntityPool.js'
import { isBossType } from '../../../lib/burstEvents.js'
import { CHIEF_IDS } from '../../../lib/stageChiefContent.js'
import { SANTA_TYPES } from '../../../lib/santaEvent.js'
import { setQaSandboxRunActive } from '../../../lib/qaSandbox.js'
import { drainQaSpawns, resetQaTestBridge } from '../../../lib/qaTestBridge.js'

const byId = (id) => enemies.find((b) => b.id === id)
const drained = () => { const out = []; drainQaSpawns((req) => out.push(req)); return out }

afterEach(() => { resetQaTestBridge(); setQaSandboxRunActive(false) })

describe('enemies section coverage (P1)', () => {
  it('buttons are valid', () => {
    expect(validateButtons(enemies)).toEqual([])
  })

  it('every non-boss ENEMY_TYPE_NAMES entry has a x1 and a x5 spawn button with a Korean name', () => {
    const nonBoss = ENEMY_TYPE_NAMES.filter((t) => t && !isBossType(t))
    expect(NON_BOSS_TYPES).toEqual(nonBoss)
    expect(nonBoss.length).toBeGreaterThan(100)
    for (const type of nonBoss) {
      const one = byId(`z-spawn:${type}`)
      expect(one, type).toBeDefined()
      expect(byId(`z-spawn:${type}:x5`), type).toBeDefined()
      expect(one.run.arenaEmpty).toBe(true)
      expect(Object.hasOwn(STAGE_CONFIGS, one.run.stageId)).toBe(true)
      expect(zombieName(type), type).toMatch(/[가-힣]/)
    }
    // 홈 스테이지: 표에 없는 셋은 직접 정한다.
    expect([homeStageOf('RZC'), homeStageOf('RZG'), homeStageOf('XSL'), homeStageOf('E01')]).toEqual(['stage3', 'stage2', 'stage1', 'stage1'])
  })

  it('every CHIEF_IDS entry, SANTA type, stage arena and named formation row has a button', () => {
    for (const type of CHIEF_IDS) {
      expect(byId(`z-chief:${type}`), type).toBeDefined()
      expect(byId(`z-chief:${type}:now`).inRun).toBe(true)
    }
    for (const type of SANTA_TYPES) expect(byId(`z-santa:${type}`), type).toBeDefined()
    for (const stageId of Object.keys(STAGE_CONFIGS)) expect(byId(`z-arena:${stageId}`)?.run).toEqual({ stageId, arenaEmpty: true })
    const rows = namedFormationRows()
    expect(rows.map((r) => r.evt.formation)).toEqual(expect.arrayContaining(['stage5CallLane', 'assembly_row', 'track_lanes', 'shop_doors', 'sale_crowd']))
    for (const { stageId, index } of rows) expect(byId(`z-row:${stageId}:${index}`), `${stageId}:${index}`).toBeDefined()
    for (const id of ['z-crew:runZombieCrew', 'z-crew:stage2GuardChase', 'z-crew:santaSleigh', 'z-lineup', 'z-debut', 'z-thief']) expect(byId(id), id).toBeDefined()
  })

  it('spawn requests reach the queue only inside a sandbox run (T7)', () => {
    const ctx = { toast: vi.fn() }
    const withThen = enemies.filter((b) => typeof b.then === 'function')
    const inRun = enemies.filter((b) => b.inRun)
    setQaSandboxRunActive(false)
    for (const b of withThen) b.then({})
    for (const b of inRun) b.action(ctx)
    expect(drained()).toEqual([])

    setQaSandboxRunActive(true)
    byId('z-spawn:E01:x5').then({})
    byId('z-thief').then({})
    byId('z-row:stage8:8').then?.({})
    byId('z-chief:E95:now').action(ctx)
    const reqs = drained()
    expect(reqs[0]).toMatchObject({ kind: 'enemy', type: 'E01', count: 5, placement: 'ring' })
    expect(reqs[1]).toMatchObject({ kind: 'enemy', type: 'E90', textbooks: 6 })
    expect(reqs.some((r) => r.kind === 'enemy' && r.type === 'E95' && r.count === 2)).toBe(true)
  })
})
