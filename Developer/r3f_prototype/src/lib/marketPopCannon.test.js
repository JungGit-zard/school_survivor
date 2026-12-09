// Stage 8 뻥튀기 기계 「뻥이요!」(H08) — 단계 C 규칙(기획 Planner/stage8_market_street_plan_20261205.md §6-2).
// 못박는 것: 자리 (4.0, 12.0)(2026-12-09 배치 A2 — 예전 (−2.6, 12.15), Planner/stage8_market_layout_replan_20261206.md §4-3) · 40·100·160·220초 · 예고 1.5초 · 반경 2.5u · 좀비 40 + 1.5u(피해 6마리까지, 그 뒤 밀기만) ·
// 치프·보스 10, 밀지 않음, 셈 밖 · 로사리 피해 0 + 1.0u · 마틸다 영향 없음 · 스8에만 있음 · 기계 콜라이더가 보드에 있음.
import { describe, expect, it } from 'vitest'
import { EXPANSION_STAGES } from './expansionContent.js'
import {
  POP_CANNON_PHASE, claimPopCannonPlayerHit, claimPopCannonZombieHit, createPopCannonState, getPopCannonConfig,
  getPopCannonPushDir, isInsidePopCannonBlast, isPopCannonStage, stepPopCannon,
} from './marketPopCannon.js'

const cfg = getPopCannonConfig('stage8')
const STEP_MS = 1000 / 60

function runUntil(state, fromMs, toMs) {
  const log = []
  const ev = {}
  for (let t = fromMs; t <= toMs; t += STEP_MS) {
    stepPopCannon(state, cfg, { nowMs: t }, ev)
    if (ev.warningStarted) log.push(['warn', t])
    if (ev.popped) log.push(['pop', t])
  }
  return log
}

describe('뻥튀기 H08(데이터)', () => {
  it('스8에만 있고 기획 §6-2 값 그대로', () => {
    expect(isPopCannonStage('stage8')).toBe(true)
    for (const id of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7']) expect(isPopCannonStage(id)).toBe(false)
    expect(cfg).toMatchObject({
      id: 'H08', originUnits: [4, 12], originBlocks: [1, 3], times: [40, 100, 160, 220], warningMs: 1500, radiusUnits: 2.5, radiusBlocks: 0.625,
      zombieDamage: 40, zombiePushUnits: 1.5, killCapPerPop: 6, bossChiefDamage: 10, playerDamage: 0, playerPushUnits: 1.0, affectsMatilda: false,
    })
    // 기계는 보드 콜라이더(부서지지 않는 쇠통)로 이미 있다.
    const machine = EXPANSION_STAGES.stage8.layout.obstacles.find((o) => o.id === 'exp_s8_pop_machine')
    expect(machine).toBeTruthy()
    expect([machine.xUnits, machine.zUnits]).toEqual(cfg.originUnits)
  })
})

describe('뻥튀기 H08(박자)', () => {
  it('예고는 터짐 1.5초 전, 네 번만 터진다', () => {
    const state = createPopCannonState()
    const log = runUntil(state, 0, 240_000)
    const warns = log.filter((e) => e[0] === 'warn').map((e) => e[1])
    const pops = log.filter((e) => e[0] === 'pop').map((e) => e[1])
    expect(pops).toHaveLength(4)
    expect(warns).toHaveLength(4)
    cfg.times.forEach((sec, k) => {
      expect(pops[k]).toBeGreaterThanOrEqual(sec * 1000)
      expect(pops[k] - sec * 1000).toBeLessThanOrEqual(2 * STEP_MS)
      expect(pops[k] - warns[k]).toBeGreaterThanOrEqual(1500 - STEP_MS)
      expect(pops[k] - warns[k]).toBeLessThanOrEqual(1500 + 2 * STEP_MS)
    })
    expect(state.phase).toBe(POP_CANNON_PHASE.IDLE)
  })

  it('늦게 들어온 스텝도 예고를 온전히 1.5초 준다, 한참 지난 회차는 몰아서 터지지 않는다', () => {
    const late = createPopCannonState()
    const ev = {}
    stepPopCannon(late, cfg, { nowMs: 39_800 }, ev) // 예고 시작(38.5초)을 놓친 스텝
    expect(ev.warningStarted).toBe(true)
    expect(late.popAtMs).toBe(39_800 + 1500)
    const mid = createPopCannonState()
    const log = runUntil(mid, 130_000, 170_000) // 40·100초 회차는 이미 지났다
    expect(log.filter((e) => e[0] === 'pop')).toHaveLength(1)
    expect(log.find((e) => e[0] === 'pop')[1]).toBeGreaterThanOrEqual(160_000)
  })
})

describe('뻥튀기 H08(판정)', () => {
  it('좀비 40 + 1.5u는 6마리까지, 7번째부터 밀기만 · 같은 몸은 한 번', () => {
    const state = createPopCannonState()
    runUntil(state, 38_000, 40_100)
    const got = []
    for (let k = 0; k < 9; k += 1) got.push({ ...claimPopCannonZombieHit(state, cfg, k, {}, {}) })
    expect(got.slice(0, 6).every((h) => h.damage === 40 && h.push === 1.5)).toBe(true)
    expect(got.slice(6).every((h) => h.damage === 0 && h.push === 1.5)).toBe(true)
    expect(claimPopCannonZombieHit(state, cfg, 0, {}, {})).toBeNull()
  })

  it('치프·보스 10, 밀지 않음, 6마리 셈에 넣지 않음', () => {
    const state = createPopCannonState()
    const boss = claimPopCannonZombieHit(state, cfg, 'boss', { special: true, heavy: true }, {})
    expect(boss).toEqual({ damage: 10, push: 0 })
    const chief = claimPopCannonZombieHit(state, cfg, 77, { heavy: true }, {})
    expect(chief).toEqual({ damage: 10, push: 0 })
    expect(state.damagedCount).toBe(0)
  })

  it('로사리 피해 0, 1.0u 밀려남(터질 때마다 한 번), 방향은 기계 → 몸', () => {
    const state = createPopCannonState()
    expect(claimPopCannonPlayerHit(state, cfg, {})).toEqual({ damage: 0, push: 1.0 })
    expect(claimPopCannonPlayerHit(state, cfg, {})).toBeNull()
    const dir = getPopCannonPushDir(cfg, 4 + 3, 12 + 4, {})
    expect(dir.x).toBeCloseTo(0.6, 6)
    expect(dir.z).toBeCloseTo(0.8, 6)
    // 다음 회차에는 다시 밀린다.
    runUntil(state, 98_000, 100_100)
    expect(claimPopCannonPlayerHit(state, cfg, {})).toEqual({ damage: 0, push: 1.0 })
  })

  it('원 판정: 반경 2.5u + 몸 여유', () => {
    expect(isInsidePopCannonBlast(cfg, 4 - 2.7, 12, 0.3)).toBe(true)
    expect(isInsidePopCannonBlast(cfg, 4 - 2.9, 12, 0.3)).toBe(false)
  })
})
