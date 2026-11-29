// Stage 7 노란 학원 버스(H07) 규칙 — lib/villageBus.js · expansionContent.js stage7.busHazard.
import { describe, expect, it } from 'vitest'
import { EXPANSION_STAGES } from './expansionContent.js'
import { getStageBounds } from './stageConfig.js'
import {
  VILLAGE_BUS_PHASE, claimVillageBusPlayerHit, claimVillageBusZombieHit, createVillageBusState, getPassDurationMs,
  getRoadPassStartMs, getVillageBusShoveDir, getVillageBusSweepBox, isInsideVillageBusWarning, listRoadPasses,
  planBossPass, planRoadPass, stepVillageBus,
} from './villageBus.js'

const CFG = EXPANSION_STAGES.stage7.busHazard
const BOUNDS = getStageBounds('stage7')

function run(state, fromMs, toMs, ctx = {}, stepMs = 1000 / 60) {
  const log = []
  const out = {}
  for (let t = fromMs; t <= toMs; t += stepMs) {
    stepVillageBus(state, CFG, { nowMs: t, bounds: BOUNDS, playerX: 0, bossAlive: false, ...ctx }, out)
    if (out.warningStarted) log.push({ ev: 'warn', t, kind: state.plan.kind, lane: state.plan.laneId, driveAt: state.driveStartMs })
    if (out.driveStarted) log.push({ ev: 'drive', t })
    if (out.passEnded) log.push({ ev: 'end', t })
  }
  return log
}

describe('노란 학원 버스 데이터(기획 §4)', () => {
  it('도로 A z −11 · 도로 B z +5, 폭 4u, 20초부터 30초마다 A·B 번갈아, 예고 2.0초, 8u/s, 길이 4u', () => {
    expect(CFG).toMatchObject({ id: 'H07', firstSec: 20, intervalSec: 30, laneOrder: ['A', 'B'], warningMs: 2000, speedUnitsPerSec: 8, busLengthUnits: 4 })
    expect(CFG.lanes.A).toMatchObject({ zUnits: -11, roadHalfWidthUnits: 2 })
    expect(CFG.lanes.B).toMatchObject({ zUnits: 5, roadHalfWidthUnits: 2 })
    expect(CFG).toMatchObject({ playerDamageMaxHpRatio: 0.12, zombieDamage: 60, bossDamage: 20, killCapPerPass: 8, affectsMatilda: false })
    // 예고는 최소 예고 규칙 0.85초보다 넉넉하다.
    expect(CFG.warningMs).toBeGreaterThanOrEqual(2000)
    expect(CFG.bossCall).toMatchObject({ bossId: 'B11', warningMs: 1500, cooldownMs: 20000, laneHalfWidthUnits: 1.5 })
  })

  it('탈출 전(240초 안) 도로 버스는 20·50·…·230초 8번, A·B 번갈아', () => {
    const passes = listRoadPasses(CFG, 239_000)
    expect(passes.map((p) => p.startMs / 1000)).toEqual([20, 50, 80, 110, 140, 170, 200, 230])
    expect(passes.map((p) => p.laneId)).toEqual(['A', 'B', 'A', 'B', 'A', 'B', 'A', 'B'])
  })

  it('도로 버스는 맵 밖에서 들어와 맵 밖으로 나간다(화면 가로 약 3.1초)', () => {
    const a = planRoadPass(CFG, 'A', BOUNDS)
    const b = planRoadPass(CFG, 'B', BOUNDS)
    expect(Math.abs(a.fromX)).toBeGreaterThan(BOUNDS.halfX + CFG.busLengthUnits / 2)
    expect(Math.sign(a.toX)).toBe(-Math.sign(a.fromX))
    expect(Math.sign(b.toX)).toBe(-Math.sign(a.toX)) // A·B는 반대 방향
    expect(getPassDurationMs(CFG, a) / 1000).toBeCloseTo(3.09, 1)
    // 예고 사각형 = 도로 전체
    expect(isInsideVillageBusWarning(a, -9, -9.1)).toBe(true)
    expect(isInsideVillageBusWarning(a, 0, -8.9)).toBe(false)
  })
})

describe('버스 스케줄 상태기계', () => {
  it('예고가 매번 2.0초 이상 보이고, 예고가 끝나는 예정 시각에 주행을 시작한다', () => {
    const st = createVillageBusState()
    const log = run(st, 0, 115_000)
    const warns = log.filter((e) => e.ev === 'warn')
    const drives = log.filter((e) => e.ev === 'drive')
    expect(warns.map((w) => w.lane)).toEqual(['A', 'B', 'A', 'B'])
    for (let i = 0; i < warns.length; i += 1) {
      expect(drives[i].t - warns[i].t).toBeGreaterThanOrEqual(2000 - 1e-6)
      expect(Math.abs(drives[i].t - [20, 50, 80, 110][i] * 1000)).toBeLessThan(50)
    }
  })

  it('한 번에 버스 한 대, 지나간 뒤에는 쉬는 상태로 돌아간다', () => {
    const st = createVillageBusState()
    run(st, 0, 30_000)
    expect(st.phase).toBe(VILLAGE_BUS_PHASE.IDLE)
    expect(st.passCount).toBe(1)
  })

  it('보스가 살아 있으면 등장 6초 뒤부터 20초마다 로사리 x에 세로 버스, 도로 버스와 겹치지 않는다', () => {
    const st = createVillageBusState()
    run(st, 0, 149_000)
    const log = run(st, 150_000, 215_000, { bossAlive: true, playerX: 3 })
    const warns = log.filter((e) => e.ev === 'warn')
    const boss = warns.filter((w) => w.kind === 'boss')
    expect(boss.length).toBeGreaterThanOrEqual(2)
    expect(boss[0].t).toBeGreaterThanOrEqual(156_000)
    // 보스 버스 예고·주행 구간이 어떤 도로 버스 예고·주행 구간과도 겹치지 않는다.
    const spans = []
    for (const w of warns) {
      const plan = w.kind === 'boss' ? planBossPass(CFG, 3, BOUNDS) : planRoadPass(CFG, w.lane, BOUNDS)
      spans.push({ kind: w.kind, from: w.t, to: w.driveAt + getPassDurationMs(CFG, plan) })
    }
    for (const b of spans.filter((x) => x.kind === 'boss')) {
      for (const r of spans.filter((x) => x.kind === 'road')) expect(b.to <= r.from || r.to <= b.from).toBe(true)
    }
    const plan = planBossPass(CFG, 3, BOUNDS)
    expect(plan.fromX).toBe(3)
    expect(plan.warn.halfX).toBe(1.5)
    expect(plan.warn.halfZ).toBe(BOUNDS.halfZ)
  })

  it('보스가 죽으면 세로 버스는 멈추고 도로 버스는 탈출 뒤에도 계속된다', () => {
    const st = createVillageBusState()
    run(st, 0, 160_000, { bossAlive: true })
    const log = run(st, 160_000 + 1000 / 60, 300_000, { bossAlive: false })
    const warns = log.filter((e) => e.ev === 'warn')
    expect(warns.every((w) => w.kind === 'road')).toBe(true)
    expect(warns.map((w) => w.lane)).toContain('A')
    expect(warns.some((w) => w.t > 240_000)).toBe(true)
  })
})

describe('버스 판정 규칙', () => {
  it('좀비는 지나갈 때마다 한 번만, 피해는 8마리까지 — 그 뒤는 밀기만(0)', () => {
    const st = createVillageBusState()
    const damages = []
    for (let k = 0; k < 12; k += 1) damages.push(claimVillageBusZombieHit(st, CFG, k))
    expect(damages.filter((d) => d === 60)).toHaveLength(8)
    expect(damages.slice(8)).toEqual([0, 0, 0, 0])
    expect(claimVillageBusZombieHit(st, CFG, 3)).toBe(-1)
    // 보스는 상한과 무관하게 20.
    expect(claimVillageBusZombieHit(st, CFG, {}, { special: true, boss: true })).toBe(20)
  })

  it('로사리는 지나갈 때마다 1회 최대 HP 12%', () => {
    const st = createVillageBusState()
    expect(claimVillageBusPlayerHit(st, CFG, 100)).toBe(12)
    expect(claimVillageBusPlayerHit(st, CFG, 100)).toBe(0)
  })

  it('새 버스가 오면 맞은 기록이 비워진다', () => {
    const st = createVillageBusState()
    run(st, 0, 19_000)
    expect(st.phase).toBe(VILLAGE_BUS_PHASE.WARNING)
    claimVillageBusPlayerHit(st, CFG, 100)
    run(st, 19_000, 49_000)
    expect(st.playerHit).toBe(false)
  })

  it('쓸고 간 박스는 진행 방향으로 몸 길이 + 이동량, 옆으로 몸 폭', () => {
    const st = createVillageBusState()
    run(st, 0, 21_000)
    expect(st.phase).toBe(VILLAGE_BUS_PHASE.DRIVING)
    const box = getVillageBusSweepBox(st, CFG)
    expect(box.halfWidth).toBe(1)
    expect(box.halfDepth).toBeGreaterThanOrEqual(2)
    expect(box.centerZ).toBe(-11)
    // 밀려나는 방향은 버스 중심선에서 먼 옆쪽
    const up = getVillageBusShoveDir(st, st.x, -12)
    const down = getVillageBusShoveDir(st, st.x, -10)
    expect(up.z).toBeLessThan(0)
    expect(down.z).toBeGreaterThan(0)
  })

  it('도로 위에는 장애물이 없다(버스 길에 갇히지 않게)', () => {
    for (const o of EXPANSION_STAGES.stage7.layout.obstacles) {
      for (const lane of Object.values(CFG.lanes)) {
        const gap = Math.abs(o.zUnits - lane.zUnits) - o.halfZUnits - lane.roadHalfWidthUnits
        expect(gap, o.id).toBeGreaterThan(0)
      }
    }
  })
})
