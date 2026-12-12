// 테스트 페이지 P1 — 스테이지 섹션 커버리지: 스테이지 표에서 나오는 모든 항목(스테이지·시작 대사·이름 있는 행·스6 순서)에 버튼이 있고,
// 판 안 시간 이동 버튼은 샌드박스 판이 아니면 아무 일도 하지 않는다(T7).
import { afterEach, describe, expect, it, vi } from 'vitest'
import stages, { namedTimelineRows } from './stages.js'
import { validateButtons } from './index.js'
import { STAGE_CONFIGS } from '../../../lib/stageConfig.js'
import { STAGE_INTRO_IDS } from '../../../store/useGameStore.js'
import { STAGE6_PROGRAMME } from '../../../lib/stage6Programme.js'
import { getRuntimeSpawnEventsForStage, isBossType, isRepeatingBurstEvent } from '../../../lib/burstEvents.js'
import { CHIEF_IDS } from '../../../lib/stageChiefContent.js'
import { setQaSandboxRunActive } from '../../../lib/qaSandbox.js'
import { resetQaTestBridge, takeQaSkipSec, takeQaTeleport } from '../../../lib/qaTestBridge.js'

const ids = new Set(stages.map((b) => b.id))
const byId = (id) => stages.find((b) => b.id === id)

afterEach(() => { resetQaTestBridge(); setQaSandboxRunActive(false) })

describe('stages section coverage (P1)', () => {
  it('buttons are valid and every run targets a real stage with a sane start time', () => {
    expect(validateButtons(stages)).toEqual([])
    for (const b of stages.filter((x) => x.kind === 'run')) {
      expect(Object.hasOwn(STAGE_CONFIGS, b.run.stageId), b.id).toBe(true)
      if (b.run.startSec !== undefined) expect(b.run.startSec >= 0 && b.run.startSec < 300, b.id).toBe(true)
    }
  })

  it('every STAGE_CONFIGS id has its start button (P0 kept) and every STAGE_INTRO_IDS key a dialogue button', () => {
    for (const stageId of Object.keys(STAGE_CONFIGS)) expect(ids.has(`st-run:${stageId}`), stageId).toBe(true)
    for (const stageId of Object.keys(STAGE_INTRO_IDS)) expect(byId(`st-intro:${stageId}`)?.run, stageId).toMatchObject({ stageId, intro: true })
  })

  it('every named burst row (formation, chief, repeating) has a timeline button starting 3 s before it', () => {
    let count = 0
    for (const stageId of Object.keys(STAGE_CONFIGS)) {
      getRuntimeSpawnEventsForStage(stageId).forEach((evt) => {
        if (isBossType(evt.type) || evt.rewardEvent) return
        if (!evt.formation && !CHIEF_IDS.includes(evt.type) && !isRepeatingBurstEvent(evt)) return
        const b = byId(`st-row:${stageId}:${evt.sec}`)
        expect(b, `${stageId}@${evt.sec}`).toBeDefined()
        expect(b.run).toMatchObject({ stageId, startSec: Math.max(0, evt.sec - 3) })
        count += 1
      })
      expect(namedTimelineRows(stageId).every((row) => row.indexes.length > 0)).toBe(true)
    }
    expect(count).toBeGreaterThan(40)
  })

  it('every STAGE6_PROGRAMME entry has a button 2 s before it; milestones start before the payout', () => {
    for (const entry of STAGE6_PROGRAMME) expect(byId(`st-s6-prog:${entry.id}`)?.run, entry.id).toMatchObject({ stageId: 'stage6', startSec: Math.max(0, entry.startSec - 2) })
    for (const [stageId, cfg] of Object.entries(STAGE_CONFIGS)) {
      for (const m of cfg.survivalMilestones ?? []) expect(byId(`st-milestone:${stageId}:${m.atMs}`).run.startSec * 1000).toBeLessThan(m.atMs)
      expect(ids.has(`st-overtime:${stageId}`) && ids.has(`st-post-exit:${stageId}`)).toBe(true)
    }
  })

  it('hand-picked moments and notes are present', () => {
    for (const id of ['st-first-run', 'st-doge:stage1', 'st-coin:stage1:90', 'st-s2-guard', 'st-s3-crew', 'st-s3-reinforce', 'st-s4-cauldron', 'st-s4-ring',
      'st-e04:stage2', 'st-s5-call', 'st-s6-speech', 'st-s6-relay', 'st-s7-bus', 'st-s7-ambush', 'st-s8-pop', 'st-guides', 'st-draft']) {
      expect(ids.has(id), id).toBe(true)
    }
    // 도지는 확장 스테이지(6~)에 없다.
    expect(ids.has('st-doge:stage6')).toBe(false)
  })

  it('in-run time buttons do nothing outside a sandbox run, and request a forward skip inside one', () => {
    const ctx = { toast: vi.fn(), info: vi.fn() }
    const skipButtons = stages.filter((b) => b.inRun && b.id.startsWith('st-skip:'))
    expect(skipButtons.length).toBeGreaterThanOrEqual(6)
    setQaSandboxRunActive(false)
    for (const b of [...skipButtons, byId('st-s4-cauldron:go')]) b.action(ctx)
    expect(takeQaSkipSec()).toBe(0)
    expect(takeQaTeleport()).toBe(null)
    setQaSandboxRunActive(true)
    byId('st-skip:boss').action(ctx)
    expect(takeQaSkipSec()).toBeGreaterThan(100)
  })
})
