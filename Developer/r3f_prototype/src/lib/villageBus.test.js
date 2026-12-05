// Stage 7 노란 학원 버스(H07) 규칙 — lib/villageBus.js · expansionContent.js stage7.busHazard.
import { describe, expect, it } from 'vitest'
import { EXPANSION_STAGES } from './expansionContent.js'
import { getStageBounds } from './stageConfig.js'
import {
  VILLAGE_BUS_BODY_PAD, VILLAGE_BUS_PHASE, claimVillageBusPlayerHit, claimVillageBusZombieHit, createVillageBusState, getPassDurationMs,
  getRoadPassStartMs, getVillageBusShoveDir, getVillageBusSweepBox, getVillageBusWarnRect, isInsideVillageBusWarning, listRoadPasses,
  canCallBossVan, planBossPass, planRoadPass, publishVillageBusLive, startBossVanPass, stepVillageBus, villageBusLive,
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
    // 2026-12-05 보스 특수기 업그레이드: 보스 호출은 자체 타이머(6초 뒤·20초마다 세로 버스, 최대 HP 12%) → 보스 패턴 b11_van이 부르는
    // 가로 길(폭 2u) 1.4초 예고 + 작은 승합차 3.2 × 1.6u, 지금 HP 25%.
    expect(CFG.bossCall).toMatchObject({ bossId: 'B11', trigger: 'bossPattern', warningMs: 1400, laneHalfWidthUnits: 1, vanLengthUnits: 3.2, vanWidthUnits: 1.6, playerDamageCurrentHpRatio: 0.25, minGapFromRoadPassMs: 3000 })
    expect(CFG.bossCall.cooldownMs).toBeUndefined()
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

  it('보스 승합차는 보스 패턴 요청으로만 온다 — 가로 길, 쉬는 중에만, 같은 요청은 한 번, 도로 버스와 ±3초 안이면 부르지 못한다', () => {
    const st = createVillageBusState()
    // 보스가 살아 있어도 스스로 부르지 않는다(자체 타이머 없음).
    const quiet = run(st, 0, 60_000, { bossAlive: true, playerX: 3 })
    expect(quiet.filter((e) => e.ev === 'warn').every((w) => w.kind === 'road')).toBe(true)
    // 60초: 도로 B가 막 끝났다(50초 + 약 3.1초) → 다음 도로 예고는 78초. 65초에 부르면 1.4 + 3.0 + 3초가 들어간다.
    run(st, 60_000, 65_000)
    publishVillageBusLive(st, CFG, 4)
    expect(canCallBossVan(villageBusLive, 4, CFG, BOUNDS)).toBe(true)
    expect(startBossVanPass(st, CFG, { attackId: 'B11:3', laneZ: -1.5, direction: -1, driveStartMs: 66_400 }, 65_000, BOUNDS)).toBe(true)
    expect(startBossVanPass(st, CFG, { attackId: 'B11:3', laneZ: -1.5, direction: -1, driveStartMs: 66_400 }, 65_000, BOUNDS)).toBe(false)
    expect(st.plan).toMatchObject({ kind: 'boss', fromZ: -1.5, toZ: -1.5, heading: -Math.PI / 2, lengthUnits: 3.2, widthUnits: 1.6 })
    expect(st.plan.warn).toMatchObject({ centerX: 0, centerZ: -1.5, halfX: BOUNDS.halfX, halfZ: 1 })
    const log = run(st, 65_000 + 1000 / 60, 70_000)
    expect(log.find((e) => e.ev === 'drive').t).toBeGreaterThanOrEqual(66_400)
    const durationMs = getPassDurationMs(CFG, st.plan)
    expect(durationMs).toBeCloseTo(((BOUNDS.halfX + 1.6 + 1) * 2 / 8) * 1000, 6)
    // 75초: 도로 A 예고(78초)까지 1.4 + 3.0 + 3초가 안 들어간다 → 못 부른다. 다른 판(gameKey)이면 버스가 없는 것과 같다(못 부른다).
    run(st, 70_000, 75_000)
    publishVillageBusLive(st, CFG, 4)
    expect(canCallBossVan(villageBusLive, 4, CFG, BOUNDS)).toBe(false)
    expect(canCallBossVan(villageBusLive, 5, CFG, BOUNDS)).toBe(false)
    // 승합차는 지금 HP 25%(한 번), 도로 버스는 최대 HP 12% 그대로.
    const van = createVillageBusState()
    startBossVanPass(van, CFG, { attackId: 'x', laneZ: 0, direction: 1, driveStartMs: 0 }, 0, BOUNDS)
    expect(claimVillageBusPlayerHit(van, CFG, 100, 40)).toBeCloseTo(10, 9)
    expect(claimVillageBusPlayerHit(van, CFG, 100, 30)).toBe(0)
  })

  it('보스 요청이 없으면 도로 버스만, 도로 버스는 탈출 뒤에도 계속된다', () => {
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

// balanceqa 2026-12-01: 빗금이 주행 내내 길 전체에 남아, 빗금을 지키면 30초마다 약 5초씩 좀비 떼로 밀려났다.
// 고친 규칙: 예고 중엔 길 전체, 주행 중엔 버스가 아직 지나가지 않은 앞쪽만(지나간 구간은 바로 비운다). 판정·시간은 그대로.
describe('예고 빗금은 버스가 아직 지나가지 않은 길만 덮는다', () => {
  // 한 번 지나가는 동안 매 스텝 빗금 사각형과 버스 위치를 비교한다. axis = 진행 축('x' 도로, 'z' 보스).
  function checkPass(st, ctx, axis) {
    const rect = {}
    const ahead = axis === 'x' ? 'centerX' : 'centerZ'
    const halfKey = axis === 'x' ? 'halfX' : 'halfZ'
    const side = axis === 'x' ? 'centerZ' : 'centerX'
    const sideHalf = axis === 'x' ? 'halfZ' : 'halfX'
    // 예고 중: 길 전체.
    expect(st.phase).toBe(VILLAGE_BUS_PHASE.WARNING)
    expect(getVillageBusWarnRect(st, CFG, rect)).toMatchObject({ visible: true, ...st.plan.warn })
    const full = { ...st.plan.warn }
    const dir = Math.sign(axis === 'x' ? st.plan.toX - st.plan.fromX : st.plan.toZ - st.plan.fromZ)
    const farEdge = full[ahead] + dir * full[halfKey]
    let prevLen = full[halfKey] * 2
    let sawPartial = false
    let sawHidden = false
    for (let t = ctx.nowMs; ; t += 1000 / 60) {
      const before = JSON.stringify({ ...st, hitPool: [...st.hitPool], hitSpecial: [...st.hitSpecial] })
      stepVillageBus(st, CFG, { ...ctx, nowMs: t, bounds: BOUNDS })
      if (st.phase === VILLAGE_BUS_PHASE.WARNING) continue
      if (st.phase === VILLAGE_BUS_PHASE.IDLE) break
      const snap = JSON.stringify({ ...st, hitPool: [...st.hitPool], hitSpecial: [...st.hitSpecial] })
      getVillageBusWarnRect(st, CFG, rect)
      // 읽기 전용: 상태(판정·시간)를 건드리지 않는다.
      expect(JSON.stringify({ ...st, hitPool: [...st.hitPool], hitSpecial: [...st.hitSpecial] })).toBe(snap)
      expect(before).not.toBe(snap)
      const busPos = axis === 'x' ? st.x : st.z
      const bodyLength = st.plan.lengthUnits ?? CFG.busLengthUnits
      const rear = busPos - dir * (bodyLength / 2 + VILLAGE_BUS_BODY_PAD)
      if (!rect.visible) {
        // 버스 뒤끝이 길 끝을 넘었다 = 길 전체를 지나갔다.
        expect((rear - farEdge) * dir).toBeGreaterThanOrEqual(0)
        sawHidden = true
        continue
      }
      // 옆 폭은 그대로.
      expect(rect[side]).toBe(full[side])
      expect(rect[sideHalf]).toBe(full[sideHalf])
      const len = rect[halfKey] * 2
      const nearEdge = rect[ahead] - dir * rect[halfKey]
      // 먼 쪽 끝은 길 끝 그대로, 가까운 쪽 끝 = 버스 뒤끝(아직 길에 안 들어왔으면 길 시작).
      expect(rect[ahead] + dir * rect[halfKey]).toBeCloseTo(farEdge, 6)
      const fullNear = full[ahead] - dir * full[halfKey]
      expect(nearEdge).toBeCloseTo((rear - fullNear) * dir > 0 ? rear : fullNear, 6)
      // 지나간 구간만 비우므로 사각형은 줄어들기만 한다.
      expect(len).toBeLessThanOrEqual(prevLen + 1e-9)
      prevLen = len
      if (len < full[halfKey] * 2 - 1e-6) {
        sawPartial = true
        // 버스 몸(앞끝~뒤끝)은 빗금 안에 있다 — 빗금이 버스를 앞지르거나 뒤처지지 않는다.
        expect((busPos + dir * bodyLength / 2 - nearEdge) * dir).toBeGreaterThan(0)
        expect((busPos - dir * bodyLength / 2 - nearEdge) * dir).toBeGreaterThanOrEqual(-1e-9)
        // 비워진 구간은 다음 스텝 쓸기 박스(+ 몸 여유) 밖이다: 비워진 쪽 가장자리 바로 뒤 점은 다시 맞지 않는다.
        const box = getVillageBusSweepBox({ ...st, prevX: st.x, prevZ: st.z }, CFG)
        const behind = nearEdge - dir * 0.01
        const along = axis === 'x' ? behind - box.centerX : behind - box.centerZ
        expect(Math.abs(along)).toBeGreaterThan(box.halfDepth + VILLAGE_BUS_BODY_PAD)
      }
    }
    expect(sawPartial).toBe(true)
    expect(sawHidden).toBe(true)
  }

  it('도로 A(왼→오)·B(오→왼): 예고 중 길 전체, 주행 중 버스 뒤로는 바로 비운다', () => {
    const st = createVillageBusState()
    run(st, 0, 18_500)
    expect(st.plan.laneId).toBe('A')
    checkPass(st, { nowMs: 18_500, playerX: 0, bossAlive: false }, 'x')
    run(st, 30_000, 48_500)
    expect(st.plan.laneId).toBe('B')
    checkPass(st, { nowMs: 48_500, playerX: 0, bossAlive: false }, 'x')
  })

  it('보스 B11 승합차 가로 길(오→왼)도 같다', () => {
    const st = createVillageBusState()
    run(st, 0, 60_000)
    expect(startBossVanPass(st, CFG, { attackId: 'v', laneZ: 2, direction: -1, driveStartMs: 61_400 }, 60_000, BOUNDS)).toBe(true)
    expect(st.plan.kind).toBe('boss')
    checkPass(st, { nowMs: 60_000 + 1000 / 60, playerX: 0, bossAlive: true }, 'x')
  })

  it('쉬는 중엔 빗금이 없다', () => {
    expect(getVillageBusWarnRect(createVillageBusState(), CFG).visible).toBe(false)
  })
})
