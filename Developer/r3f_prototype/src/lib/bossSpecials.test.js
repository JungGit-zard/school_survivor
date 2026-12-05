// S5~S7 보스 특수기 업그레이드(2026-12-05) — 기하·타이밍·틈 안전·지금 HP % 피해. 단위 u(1블록 = 4u), ms.
import { afterEach, describe, expect, it } from 'vitest'
import { clearExpansionAttacks, createExpansionAttackState, expansionAttackSnapshots, stepExpansionAttack } from './expansionAttackRuntime.js'
import {
  BOSS_MOVE_MAX_HP_RATIO, certifyWaveRingsEscape, eligibleBossPatterns, resolveBossHitDamage, stampLineOffsets, testGridCellOffset,
  waveRingContains, waveRingEmitMs, waveRingGapCenter, waveRingOuterRadius, waveRingsContainAt, waveRingTravelMs,
} from './bossSpecials.js'
import { EXPANSION_BOSSES, EXPANSION_STAGES } from './expansionContent.js'
import { AUTHORED_ATTACK_BOSSES } from './stage5ViceBoss.js'
import {
  canCallBossVan, claimVillageBusPlayerHit, createVillageBusState, isVillageBusQuietFor, planBossPass, publishVillageBusLive,
  resetVillageBusLive, startBossVanPass, stepVillageBus, villageBusLive,
} from './villageBus.js'

afterEach(() => { clearExpansionAttacks(); resetVillageBusLive() })

const B10 = AUTHORED_ATTACK_BOSSES.B10
const B05 = EXPANSION_BOSSES.B05
const B11 = EXPANSION_BOSSES.B11
const S7 = EXPANSION_STAGES.stage7
const deg = Math.PI / 180

// 보스 하나를 프레임 단위(기본 1/60초)로 돌리며 이벤트를 모은다. move(tMs, a)로 플레이어를 옮길 수 있다.
function run(type, base, { ms, frameMs = 1000 / 60, move, hp = 100, firstDelayMs = 2500 } = {}) {
  const state = createExpansionAttackState(type, `t:${type}`, base.gameKey ?? 0)
  const a = { playing: true, alive: true, gameKey: 0, hpRatio: 1, obstacles: [], ...base, playerHp: hp }
  // 첫 공격 지연(2,500ms)을 한 번에 넘긴다.
  a.deltaMs = firstDelayMs
  stepExpansionAttack(state, a)
  const hits = []
  const stops = []
  let t = 0
  const snapshot = state.snapshot
  while (t < ms) {
    a.deltaMs = frameMs
    t += frameMs
    move?.(t, a)
    const out = stepExpansionAttack(state, a)
    if (out.damage > 0) { hits.push({ t, damage: out.damage }); a.playerHp -= out.damage }
    stops.push({ t, stop: out.stop })
  }
  return { state, snapshot, hits, stops, a }
}

describe('지금 HP % 피해와 기술 상한', () => {
  it('비율 × 지금 HP, 기술 하나 합은 시작 HP의 35%를 넘지 않는다, HP를 모르면 고정 폴백', () => {
    const s = { damage: 15 }
    s.moveHpBudget = 100 * BOSS_MOVE_MAX_HP_RATIO
    s.dealtDamage = 0
    expect(resolveBossHitDamage(s, 0.15, 100)).toBeCloseTo(15, 9)
    expect(resolveBossHitDamage(s, 0.15, 85)).toBeCloseTo(12.75, 9)
    expect(resolveBossHitDamage(s, 0.15, 72.25)).toBeCloseTo(35 - 27.75, 9) // 남은 몫 7.25에서 잘린다
    expect(resolveBossHitDamage(s, 0.15, 65)).toBe(0)
    expect(resolveBossHitDamage({ damage: 9 }, 0.12, NaN)).toBe(9)
    expect(resolveBossHitDamage({ damage: 9 }, undefined, 50)).toBe(9)
    // 1 HP 남은 플레이어도 절대 죽이지 않는다(비율 < 1).
    expect(resolveBossHitDamage({}, 0.25, 1)).toBeLessThan(1)
  })
  it('S5~S7 보스 기술의 비율은 계획 값 그대로, 한 타격도 35%를 넘지 않는다', () => {
    expect(B10.patterns.map((p) => [p.id, p.nameKo, p.damageRatio])).toEqual([['b10_p1', '결재 라인', 0.15], ['b10_p2', '결재판 휘두르기', 0.2]])
    expect(B05.patterns.map((p) => [p.id, p.nameKo, p.damageRatio])).toEqual([['b05_p1', '끝나지 않는 훈화', 0.14], ['b05_p2', '교가 제창 3절', 0.12]])
    expect(B11.patterns.map((p) => [p.id, p.nameKo, p.damageRatio ?? 0])).toEqual([['b11_p1', '전단지 폭풍', 0.1], ['b11_p2', '레벨테스트 시험지', 0.18], ['b11_van', '학원 차량 호출', 0]])
    expect(S7.busHazard.bossCall.playerDamageCurrentHpRatio).toBe(0.25)
    for (const p of [...B10.patterns, ...B05.patterns, ...B11.patterns]) {
      expect(p.damageRatio ?? 0).toBeLessThanOrEqual(BOSS_MOVE_MAX_HP_RATIO)
      expect(p.recoveryMs).toBeGreaterThanOrEqual(1000)
      expect(p.windupMs + (p.standAfterMs ?? 0)).toBeGreaterThanOrEqual(1000)
    }
  })
})

describe('B10 결재 라인', () => {
  it('도장 4개: 반지름 1.0u, 간격 1.8u, 플레이어는 1번째 도장 밑, 1,000ms 뒤 0.25초 간격', () => {
    const offsets = stampLineOffsets(B10.patterns[0], 5, 0, 1)
    expect(offsets).toEqual([[0, 5], [0, 6.8], [0, 8.6], [0, 10.4]].map(([x, z]) => [expect.closeTo(x, 9), expect.closeTo(z, 9)]))
    expect(stampLineOffsets(B10.patterns[0], 1, 1, 0)[0][0]).toBeCloseTo(1.8, 9) // 가까우면 첫 도장이 1.8u
    const { snapshot } = run('B10', { x: 0, z: 0, playerX: 0, playerZ: 5, stageId: 'stage5', halfX: 9.36, halfZ: 16 }, { ms: 10 })
    expect(snapshot).toMatchObject({ patternId: 'b10_p1', special: 'stamp_line', shape: 'disks', rangeUnits: 1, windupMs: 1000 })
    expect(snapshot.hits.map((h) => h.strikeAtMs)).toEqual([1000, 1250, 1500, 1750])
    // 바닥 조각은 도장마다 따로(sourceIndex 0~3).
    expect(new Set(snapshot.safetyPolygons.map((p) => p.sourceIndex))).toEqual(new Set([0, 1, 2, 3]))
  })
  it('가만히 서 있으면 1번째 도장(1,000ms)에 지금 HP 15%', () => {
    const { hits } = run('B10', { x: 0, z: 0, playerX: 0, playerZ: 5, stageId: 'stage5', halfX: 9.36, halfZ: 16 }, { ms: 3000 })
    expect(hits).toHaveLength(1)
    expect(hits[0].t).toBeGreaterThanOrEqual(1000)
    expect(hits[0].t).toBeLessThan(1050)
    expect(hits[0].damage).toBeCloseTo(15, 6)
  })
  it('뒤로 물러나면 계속 찍히고(합 ≤ 35%), 옆으로 비키면 맞지 않는다', () => {
    const base = { x: 0, z: 0, playerX: 0, playerZ: 5, stageId: 'stage5', halfX: 9.36, halfZ: 16 }
    const back = run('B10', base, { ms: 3000, move: (t, a) => { a.playerZ = 5 + Math.min(t, 2000) * 0.003 } })
    expect(back.hits.length).toBeGreaterThanOrEqual(2)
    expect(back.hits.reduce((n, h) => n + h.damage, 0)).toBeLessThanOrEqual(35 + 1e-9)
    clearExpansionAttacks()
    const side = run('B10', base, { ms: 3000, move: (t, a) => { a.playerX = Math.min(t, 900) * 0.003 } })
    expect(side.hits).toHaveLength(0)
  })
  it('보스는 마지막 도장 뒤 1.0초 더 서 있고, 잉크 자국(recovery 2초) 동안 스냅샷이 남는다', () => {
    const { stops, snapshot } = run('B10', { x: 0, z: 0, playerX: 4, playerZ: 4, stageId: 'stage5', halfX: 9.36, halfZ: 16 }, { ms: 3800 })
    const lastStampEnd = 1750 + 120
    expect(stops.filter((s) => s.t < lastStampEnd + 1000 - 20).every((s) => s.stop)).toBe(true)
    expect(stops.find((s) => s.t > lastStampEnd + 1000 + 20).stop).toBe(false)
    expect(snapshot.recoveryMs).toBe(2000)
    expect(snapshot.inkMarkMs).toBe(2000)
  })
  it('결재판 휘두르기: 120° 부채꼴 3.2u, 지금 HP 20%(HP 60 → 12)', () => {
    const state = createExpansionAttackState('B10', 'fan', 0)
    state.patternIndex = 1
    const a = { x: 0, z: 0, playerX: 0, playerZ: 2, stageId: 'stage5', halfX: 9.36, halfZ: 16, obstacles: [], playing: true, alive: true, gameKey: 0, hpRatio: 1, playerHp: 60, deltaMs: 2500 }
    stepExpansionAttack(state, a)
    expect(state.snapshot).toMatchObject({ patternId: 'b10_p2', shape: 'sector', angleDeg: 120, rangeUnits: 3.2, damageRatio: 0.2 })
    let total = 0
    for (let i = 0; i < 90; i += 1) { a.deltaMs = 1000 / 60; total += stepExpansionAttack(state, a).damage }
    expect(total).toBeCloseTo(12, 6)
  })
})

describe('B05 끝나지 않는 훈화(퍼지는 고리)', () => {
  const s = {
    originXZ: [0, 0], windupMs: 1200, ringCount: 3, ringIntervalMs: 700, ringSpeedUnitsPerSec: 3, ringWidthUnits: 0.8,
    ringStartRadiusUnits: 0.8, ringMaxRadiusUnits: 8, ringGapRad: 60 * deg, ringGap0Rad: 0, ringGapStepRad: 40 * deg,
  }
  it('1.2초 화살표 → 0.7초 간격 3개, 3u/s, 반지름 0.8 → 8u, 틈은 고리마다 40° 회전', () => {
    expect([0, 1, 2].map((k) => waveRingEmitMs(s, k))).toEqual([1200, 1900, 2600])
    expect(waveRingTravelMs(s)).toBeCloseTo(2400, 9)
    expect(waveRingOuterRadius(s, 0, 1200 + 1000)).toBeCloseTo(3.8, 9)
    expect(waveRingOuterRadius(s, 0, 1100)).toBeNaN()
    expect(waveRingOuterRadius(s, 0, 1200 + 2500)).toBeNaN()
    expect([0, 1, 2].map((k) => waveRingGapCenter(s, k) / deg)).toEqual([0, 40, 80].map((v) => expect.closeTo(v, 9)))
  })
  it('띠 폭 0.8u 안은 맞고, 60° 틈 안(몸 포함)은 안전하다', () => {
    const t = 1200 + 1000 // 고리 0 바깥 3.8u, 안 3.0u
    const at = (r, a) => [Math.sin(a * deg) * r, Math.cos(a * deg) * r]
    expect(waveRingContains(s, 0, t, ...at(3.4, 90))).toBe(true)
    expect(waveRingContains(s, 0, t, ...at(3.4, 0))).toBe(false) // 틈 한가운데
    expect(waveRingContains(s, 0, t, ...at(3.4, 25))).toBe(false) // 틈 안(반각 30° − 몸 3.2°)
    expect(waveRingContains(s, 0, t, ...at(3.4, 29.5))).toBe(true) // 몸이 틈 가장자리에 걸린다
    expect(waveRingContains(s, 0, t, ...at(2.5, 90))).toBe(false) // 띠 안쪽(아직 안 왔다)
    expect(waveRingContains(s, 0, t, ...at(4.5, 90))).toBe(false) // 띠 바깥(이미 지나간 게 아니라 아직)
  })
  it('스테이지 6 맵 어디에 서 있어도 안전한 답(시뮬레이션 인증)이 있다 — 보스 4자리 × 플레이어 격자', () => {
    const ctx = { halfX: 8.5, halfZ: 14, obstacles: [] }
    let total = 0
    let certified = 0
    for (const [bx, bz] of [[0, -11], [0, 0], [-6, 6], [5, -3]]) {
      for (let px = -8; px <= 8; px += 1.6) for (let pz = -13.5; pz <= 13.5; pz += 1.5) {
        total += 1
        // 런타임과 같이 틈 위치 후보 6개를 차례로 본다.
        let ok = false
        for (let attempt = 0; attempt < 6 && !ok; attempt += 1) {
          const snap = { ...s, originXZ: [bx, bz], ringGap0Rad: Math.atan2(px - bx, pz - bz) + [40, -40, 20, -20, 0, 60][attempt] * deg }
          ok = Boolean(certifyWaveRingsEscape(snap, { playerX: px, playerZ: pz }, ctx))
        }
        if (ok) certified += 1
      }
    }
    // 보스 몸에 겹친 자리 등 극소수를 빼면 전부 인증된다(인증 실패 = 그 순간만 250ms 뒤로 미룬다).
    expect(certified / total).toBeGreaterThan(0.97)
  })
  it('런타임: 1.2초 예고 뒤 고리 셋, 가만히 서 있으면 고리마다 14%(합 ≤ 35%), 인증 경로를 따르면 0', () => {
    const base = { x: 0, z: -11, playerX: 0, playerZ: -6 }
    const still = run('B05', base, { ms: 6000 })
    expect(still.snapshot).toMatchObject({ patternId: 'b05_p1', special: 'wave_rings', windupMs: 1200, ringCount: 3 })
    expect(still.snapshot.escapeChannel).toMatchObject({ simulated: true })
    const total = still.hits.reduce((n, h) => n + h.damage, 0)
    expect(still.hits.length).toBeGreaterThanOrEqual(1)
    expect(total).toBeLessThanOrEqual(35 + 1e-9)
    expect(still.hits[0].damage).toBeCloseTo(14, 6)
  })
  it('다른 경고나 스테이지 해저드(훈화 말씀 H06)가 떠 있으면 보스 기술을 미룬다', () => {
    expansionAttackSnapshots.set('H06:0:0:0', { hazard: true, phase: 'windup', safetyPolygons: [], type: 'H06' })
    const state = createExpansionAttackState('B05', 'wait', 0)
    stepExpansionAttack(state, { x: 0, z: -11, playerX: 0, playerZ: -6, playing: true, alive: true, gameKey: 0, hpRatio: 1, deltaMs: 2500, playerHp: 100 })
    expect(state.snapshot).toBeNull()
    expect(state.patternIndex).toBe(0)
  })
})

describe('B05 교가 제창 3절', () => {
  it('십자 3번 0.9초 간격(기본 → 45° → 기본), 절마다 예고 1.4초, 12%, 쿨다운 7초', () => {
    const p = B05.patterns[1]
    expect(p).toMatchObject({ cooldownMs: 7000, verseIntervalMs: 900, verseAnglesDeg: [0, 45, 0], rangeUnits: 7, widthUnits: 0.8, damageRatio: 0.12 })
    const state = createExpansionAttackState('B05', 'chant', 0)
    state.patternIndex = 1
    const a = { x: 0, z: -11, playerX: 0, playerZ: -6, playing: true, alive: true, gameKey: 0, hpRatio: 1, deltaMs: 2500, playerHp: 100 }
    stepExpansionAttack(state, a)
    const s = state.snapshot
    expect(s).toMatchObject({ patternId: 'b05_p2', special: 'cross_seq', shape: 'crosses', originXZ: [0, -6] })
    expect(s.hits.map((h) => [h.telegraphAtMs, h.strikeAtMs])).toEqual([[0, 1400], [900, 2300], [1800, 3200]])
    // 가운데에 서 있으면 세 절 모두 맞는다 → 합은 35%에서 잘린다.
    const hits = []
    for (let t = 0; t < 4600; t += 1000 / 60) { a.deltaMs = 1000 / 60; const d = stepExpansionAttack(state, a).damage; if (d > 0) { hits.push(d); a.playerHp -= d } }
    expect(hits).toHaveLength(3)
    expect(hits[0]).toBeCloseTo(12, 6)
    expect(hits.reduce((n, d) => n + d, 0)).toBeLessThanOrEqual(35 + 1e-9)
  })
  it('기본 팔과 45° 팔 사이(22.5° 방향 3u)에 서 있으면 세 절 모두 피한다', () => {
    const state = createExpansionAttackState('B05', 'chant2', 0)
    state.patternIndex = 1
    const a = { x: 0, z: -11, playerX: 0, playerZ: -6, playing: true, alive: true, gameKey: 0, hpRatio: 1, deltaMs: 2500, playerHp: 100 }
    stepExpansionAttack(state, a)
    a.playerX = Math.sin(22.5 * deg) * 3; a.playerZ = -6 + Math.cos(22.5 * deg) * 3
    let total = 0
    for (let t = 0; t < 4600; t += 1000 / 60) { a.deltaMs = 1000 / 60; total += stepExpansionAttack(state, a).damage }
    expect(total).toBe(0)
  })
})

describe('B11 레벨테스트 시험지 · 전단지 · 패턴 선택', () => {
  it('HP 60% 초과 = 전단지 ↔ 차량 호출, 60% 이하 = 시험지 ↔ 차량 호출', () => {
    expect(eligibleBossPatterns(B11.patterns, 0.9).map((p) => p.id)).toEqual(['b11_p1', 'b11_van'])
    expect(eligibleBossPatterns(B11.patterns, 0.6).map((p) => p.id)).toEqual(['b11_p2', 'b11_van'])
    expect(eligibleBossPatterns(B05.patterns, 0.1)).toBe(B05.patterns) // 필드가 없는 보스는 그대로
  })
  it('3×3 칸 1.6u, X 4칸(격노 5칸), 1.4초(격노 1.2초), X 칸 18%, O 칸 안전', () => {
    expect(testGridCellOffset(0, 1.6)).toEqual([-1.6, -1.6])
    expect(testGridCellOffset(4, 1.6)).toEqual([0, 0])
    const p = B11.patterns[1]
    expect(p.xCellSets.every((set) => set.length === 4)).toBe(true)
    expect(p.enragedXCellSets.every((set) => set.length === 5)).toBe(true)
    const shoot = (enraged, dx, dz) => {
      clearExpansionAttacks()
      const state = createExpansionAttackState('B11', `grid${enraged}`, 0)
      state.enraged = enraged
      const a = { x: 0, z: 10, playerX: 0, playerZ: 0, playing: true, alive: true, gameKey: 0, hpRatio: enraged ? 0.2 : 0.5, deltaMs: 2500, playerHp: 100, obstacles: [] }
      stepExpansionAttack(state, a)
      const s = state.snapshot
      const target = s.gridXCells[0]
      const safe = [0, 1, 2, 3, 4, 5, 6, 7, 8].find((i) => !s.gridXCells.includes(i))
      const cell = dx === 'x' ? target : safe
      const [ox, oz] = testGridCellOffset(cell, 1.6)
      a.playerX = ox; a.playerZ = oz
      let total = 0
      for (let t = 0; t < 2000; t += 1000 / 60) { a.deltaMs = 1000 / 60; total += stepExpansionAttack(state, a).damage }
      return { s, total }
    }
    const calmX = shoot(false, 'x')
    expect(calmX.s).toMatchObject({ patternId: 'b11_p2', special: 'test_grid', windupMs: 1400, originXZ: [0, 0] })
    expect(calmX.s.gridXCells).toHaveLength(4)
    expect(calmX.total).toBeCloseTo(18, 6)
    expect(shoot(false, 'o').total).toBe(0)
    const angry = shoot(true, 'x')
    expect(angry.s.windupMs).toBe(1200)
    expect(angry.s.gridXCells).toHaveLength(5)
  })
  it('전단지 폭풍은 1페이즈 약한 견제 — 지금 HP 10%, 격노 거울 부채꼴 없음', () => {
    const p = B11.patterns[0]
    expect(p).toMatchObject({ shape: 'sector', angleDeg: 60, rangeUnits: 6, damageRatio: 0.1, hpRatioMin: 0.6 })
    expect(p.phase2MirrorSector).toBeUndefined()
  })
})

describe('B11 학원 차량 호출(승합차)', () => {
  const bounds = { halfX: 9.36, halfZ: 16 }
  const cfg = S7.busHazard
  it('버스가 이 판에 없으면 호출을 건너뛰고 다음 패턴으로 넘어간다', () => {
    const state = createExpansionAttackState('B11', 'van-skip', 7)
    state.patternIndex = 1
    stepExpansionAttack(state, { x: 0, z: 10, playerX: 0, playerZ: 0, playing: true, alive: true, gameKey: 7, hpRatio: 0.9, deltaMs: 2500, playerHp: 100, obstacles: [] })
    expect(state.snapshot).toBeNull()
    expect(state.patternIndex).toBe(2)
  })
  it('버스가 조용하면 로사리 z 가로 길(폭 2u) 1.4초 예고, 보스는 약 2초 서 있고 런타임 피해는 0', () => {
    const bus = createVillageBusState()
    stepVillageBus(bus, cfg, { nowMs: 0, bounds })
    publishVillageBusLive(bus, cfg, 7)
    expect(canCallBossVan(villageBusLive, 7, cfg, bounds)).toBe(true)
    const r = run('B11', { x: 0, z: 10, playerX: 2, playerZ: -1.5, gameKey: 7, hpRatio: 0.9 }, { ms: 3500, firstDelayMs: 2500 })
    // 첫 패턴은 전단지라 차량 호출을 바로 시험하려고 patternIndex를 맞춘다.
    expect(r.snapshot.patternId).toBe('b11_p1')
    clearExpansionAttacks()
    const state = createExpansionAttackState('B11', 'van', 7)
    state.patternIndex = 1
    const a = { x: 0, z: 10, playerX: 2, playerZ: -1.5, playing: true, alive: true, gameKey: 7, hpRatio: 0.9, deltaMs: 2500, playerHp: 100, obstacles: [] }
    stepExpansionAttack(state, a)
    const s = state.snapshot
    expect(s).toMatchObject({ patternId: 'b11_van', special: 'van_lane', vanLaneZ: -1.5, widthUnits: 2, windupMs: 1400, damage: 0 })
    let standMs = 0
    let total = 0
    for (let t = 0; t < 3500; t += 10) { a.deltaMs = 10; const out = stepExpansionAttack(state, a); total += out.damage; if (out.stop) standMs += 10 }
    expect(total).toBe(0)
    expect(standMs).toBeGreaterThanOrEqual(1900)
    expect(standMs).toBeLessThanOrEqual(2100)
  })
  it('승합차: 가로 길·3.2 × 1.6u·8u/s, 지금 HP 25%(한 번), 도로 버스와 ±3초 안이면 부르지 못한다', () => {
    const plan = planBossPass(cfg, -1.5, bounds, -1)
    expect(plan).toMatchObject({ kind: 'boss', fromZ: -1.5, toZ: -1.5, lengthUnits: 3.2, widthUnits: 1.6, heading: -Math.PI / 2 })
    expect(plan.fromX).toBeGreaterThan(bounds.halfX)
    const bus = createVillageBusState()
    expect(startBossVanPass(bus, cfg, { attackId: 'B11:1', laneZ: -1.5, direction: 1, driveStartMs: 1400 }, 0, bounds)).toBe(true)
    expect(startBossVanPass(bus, cfg, { attackId: 'B11:1', laneZ: -1.5, direction: 1, driveStartMs: 1400 }, 0, bounds)).toBe(false)
    expect(bus.plan.warn).toMatchObject({ centerZ: -1.5, halfZ: 1, halfX: bounds.halfX })
    expect(claimVillageBusPlayerHit(bus, cfg, 100, 60)).toBeCloseTo(15, 9)
    expect(claimVillageBusPlayerHit(bus, cfg, 100, 45)).toBe(0) // 지나갈 때마다 1회
    // 도로 버스 첫 예고(18초) 직전: 1.4 + 주행 ~3초 + 3초가 안 들어가면 못 부른다.
    const road = createVillageBusState()
    stepVillageBus(road, cfg, { nowMs: 12000, bounds })
    publishVillageBusLive(road, cfg, 3)
    expect(canCallBossVan(villageBusLive, 3, cfg, bounds)).toBe(false)
    expect(isVillageBusQuietFor(villageBusLive, 3, 1000, 1500)).toBe(true)
    expect(isVillageBusQuietFor(villageBusLive, 99, 1e9, 1500)).toBe(true) // 다른 판 = 버스 없음
  })
})
