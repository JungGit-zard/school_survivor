// @vitest-environment jsdom
// 테스트 페이지 P2 — 보스 · 마틸다 버튼.
// 커버리지: 스테이지마다 「보스전 바로」·「마틸다 경고」, BOSS_BURST_TYPES마다 소환, 패턴 표(이름 같은 패턴은 하나)·소환마다 버튼.
// T7(랭킹 치트 차단): 샌드박스 판이 아니면 판 안 버튼은 false로 끝나고 상태·다리 큐를 바꾸지 않는다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../../lib/analytics.js', () => ({ trackEvent: vi.fn() }))

import bosses, { BOSS_NOW_START_SEC, MATILDA_WARN_START_SEC } from './bosses.js'
import { validateButtons } from './index.js'
import { STAGE_CONFIGS } from '../../../lib/stageConfig.js'
import { BOSS_BURST_TYPES } from '../../../lib/burstEvents.js'
import { EXPANSION_BOSSES } from '../../../lib/expansionContent.js'
import { AUTHORED_ATTACK_BOSSES } from '../../../lib/stage5ViceBoss.js'
import { CLASSIC_BOSS_PATTERNS, listBossSummons } from '../../../lib/qaBodyControls.js'
import { qaTestActions } from '../../../lib/qaTestActions.js'
import { drainQaSpawns, resetQaTestBridge } from '../../../lib/qaTestBridge.js'
import { enemyBodies } from '../../../lib/refs.js'
import { _resetFirebaseProgressForTests } from '../../../lib/firebaseProgress.js'
import { useGameStore } from '../../../store/useGameStore.js'
import { useAuthStore } from '../../../store/useAuthStore.js'

const byId = new Map(bosses.map((b) => [b.id, b]))
const endsWith = (suffix) => bosses.some((b) => b.id.endsWith(`:${suffix}`))

let originalState
beforeEach(() => {
  originalState = useGameStore.getState()
  _resetFirebaseProgressForTests()
  useAuthStore.setState({ user: null, status: 'signedOut' })
  resetQaTestBridge()
  enemyBodies.clear()
  expect(useGameStore.getState().resetGame('stage1')).toBe(true)
})
afterEach(() => {
  enemyBodies.clear()
  useGameStore.setState(originalState, true)
})

describe('bosses section coverage', () => {
  it('every button is valid', () => {
    expect(validateButtons(bosses)).toEqual([])
  })

  it('each stage: boss fight now (147 s) and Matilda warning (202 s)', () => {
    for (const stageId of Object.keys(STAGE_CONFIGS)) {
      expect(byId.get(`b-now:${stageId}`)?.run, stageId).toEqual({ stageId, startSec: BOSS_NOW_START_SEC })
      expect(byId.get(`m-warn:${stageId}`)?.run, stageId).toEqual({ stageId, startSec: MATILDA_WARN_START_SEC })
    }
  })

  it('every BOSS_BURST_TYPES entry (B06/B07 included) can be spawned from the run panel', () => {
    expect(BOSS_BURST_TYPES).toEqual(expect.arrayContaining(['B06', 'B07']))
    for (const type of BOSS_BURST_TYPES) expect(byId.get(`b-spawn:${type}`), type).toMatchObject({ inRun: true, kind: 'action' })
  })

  it('every classic special and every distinct named table pattern has a button; every summon too', () => {
    for (const p of CLASSIC_BOSS_PATTERNS) expect(endsWith(p.id), p.id).toBe(true)
    for (const boss of [...Object.values(EXPANSION_BOSSES), ...Object.values(AUTHORED_ATTACK_BOSSES)]) {
      const names = new Map()
      for (const p of boss.patterns ?? []) if (!names.has(p.nameKo)) names.set(p.nameKo, p.id)
      for (const [name, id] of names) expect(endsWith(id), `${boss.nameKo} ${name}`).toBe(true)
    }
    for (const s of listBossSummons()) expect(endsWith(s.id), s.id).toBe(true)
  })

  it('hand items are present', () => {
    for (const id of ['b-hp:85', 'b-hp:70', 'b-hp:50', 'b-hp:30', 'b-enrage', 'b-kill', 'b10:hp-85', 'b10:hp-50', 'b10:hp-25',
      'b04:barrage', 'm-now', 'm-dash', 'm-kiss', 'm-pajama', 'v-kiss-fx', 'u-escape-boss']) expect(byId.has(id), id).toBe(true)
    expect(byId.get('u-escape-boss').section).toBe('run-ui')
    expect(byId.get('v-kiss-fx').section).toBe('visuals')
  })
})

describe('bosses section: nothing works outside a sandbox run (T7)', () => {
  it('every in-run button returns false (or only shows text) and changes nothing', () => {
    const fakeBoss = { _enemyType: 'B01', _enemyMaxHp: 100, _enemyHpRatio: () => 1, _enemyHit: vi.fn(), _qaForceBossPattern: vi.fn(), _qaForceSummon: vi.fn() }
    enemyBodies.set(1, fakeBoss)
    const before = useGameStore.getState()
    const ctx = { actions: qaTestActions, toast: vi.fn(), info: vi.fn(), quitToList: vi.fn(), openView: vi.fn() }
    for (const button of bosses.filter((b) => b.inRun)) {
      const result = button.action(ctx)
      if (button.id !== 'b04:barrage') expect(result, button.id).toBe(false)
    }
    expect(fakeBoss._enemyHit).not.toHaveBeenCalled()
    expect(fakeBoss._qaForceBossPattern).not.toHaveBeenCalled()
    expect(fakeBoss._qaForceSummon).not.toHaveBeenCalled()
    expect(drainQaSpawns(() => {})).toBe(0)
    const after = useGameStore.getState()
    for (const key of ['phase', 'player', 'godMode', 'matildaSpawned', 'matildaDeathBlocksLeft', 'gameKey', 'qaSandboxRun', 'escapePortalActive']) {
      expect(after[key], key).toBe(before[key])
    }
  })
})
