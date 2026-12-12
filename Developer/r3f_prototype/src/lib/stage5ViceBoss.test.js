import { describe, expect, it } from 'vitest'
import {
  AUTHORED_ATTACK_BOSSES,
  B10_TYPE_CODE,
  STAGE5_B10_SUMMON_FIXED_HP,
  STAGE5_BOSS_STATS,
  createB10SummonState,
  getAuthoredAttackBoss,
  isAuthoredAttackBoss,
  stepB10SummonTriggers,
} from './stage5ViceBoss.js'
import { ENEMY_TYPE_CODES, enemyTypeFromCode } from './enemyEntityPool.js'
import { EXPANSION_BOSSES } from './expansionContent.js'
import { getStageConfig } from './stageConfig.js'

const STAGE5_HP_MULTIPLIER = 1.2 ** 4

describe('B10 교감 좀비 데이터(스펙 Part B §6)', () => {
  it('B10 레코드는 확장 DATA.bosses 밖에 있고 Stage 5 보스로 묶인다', () => {
    expect(isAuthoredAttackBoss('B10')).toBe(true)
    expect(isAuthoredAttackBoss('B05')).toBe(false)
    expect(getAuthoredAttackBoss('B03')).toBeNull()
    expect(Object.hasOwn(EXPANSION_BOSSES, 'B10')).toBe(false)
    const boss = AUTHORED_ATTACK_BOSSES.B10
    expect(boss).toMatchObject({ id: 'B10', typeCode: B10_TYPE_CODE, stageId: 'stage5', modelKey: 'stage5-b10', studioItemId: 'zombie-b10',
      enrageHpRatio: 0.5, enrageTransitionMs: 1500, firstAttackDelayMs: 2500 })
    expect(getStageConfig('stage5').bossType).toBe('B10')
    expect(Object.isFrozen(boss.patterns[0])).toBe(true)
  })

  it('typeCode는 다음 빈 번호 75이고 풀 이름표와 왕복한다(65~74는 2차 10종)', () => {
    expect(B10_TYPE_CODE).toBe(75)
    expect(ENEMY_TYPE_CODES.B10).toBe(75)
    expect(enemyTypeFromCode(75)).toBe('B10')
    expect(ENEMY_TYPE_CODES.E70).toBe(74)
  })

  // 2026-12-12 스4~8 난이도 재조정(Terry 승인, final-spec.json G5): 보스 HP가 매 스테이지 Lv1·연필로 시작하는 플레이어보다
  //   ~5배 빨리 커져 S4부터 첫 도전으로는 마틸다(210초) 전에 보스를 잡을 수 없었다. 사다리를 S1~S8 전체로 넓혀 단조 증가로 못박는다.
  //   옛 값: B04 2,592 · B10 3,241(= B04 × 1.25) · B05 4,050 · B11 4,860 · B12 5,832.
  it('실효 HP 2,001 — 보스 사다리 S1~S8 1,150 → 1,380 → 1,794 → 1,901 → 2,001 → 2,150 → 2,300 → 2,450 단조 증가', async () => {
    expect(STAGE5_BOSS_STATS.B10).toMatchObject({ hp: 965, speed: 0.5225, damage: 22, scale: 2, xp: 0, contactDist: 0.36, authoredAttackBoss: true })
    const effective = Math.round(965 * STAGE5_HP_MULTIPLIER)
    expect(effective).toBe(2001)
    const { ENEMY_STATS } = await import('../components/Enemy.jsx')
    const legacy = [['B01', 1], ['B02', 1.2], ['B03', 1.44], ['B04', 1.728], ['B10', STAGE5_HP_MULTIPLIER]]
      .map(([type, multiplier]) => Math.round(ENEMY_STATS[type].hp * multiplier))
    // S6~S8 확장 보스는 절대 HP(expansionContent.js EXPANSION_BOSSES).
    const expansion = ['B05', 'B11', 'B12'].map((type) => EXPANSION_BOSSES[type].hp)
    const ladder = [...legacy, ...expansion]
    expect(ladder).toEqual([1150, 1380, 1794, 1901, 2001, 2150, 2300, 2450])
    for (let i = 1; i < ladder.length; i += 1) expect(ladder[i]).toBeGreaterThan(ladder[i - 1])
    expect(effective / 1901).toBeCloseTo(1.0526, 3)
  })

  // 2026-12-05 보스 특수기 업그레이드: 결재 도장(disk 1.6u, 1.3초, 18) → 결재 라인(도장 4개), 출석부 → 결재판 휘두르기(20 → 지금 HP 20%).
  it('패턴은 결재 라인(도장 4개, 보스 스냅샷) → 결재판 휘두르기(120° sector, 보스 스냅샷) 2종 교대', () => {
    const [p1, p2] = AUTHORED_ATTACK_BOSSES.B10.patterns
    expect(AUTHORED_ATTACK_BOSSES.B10.patterns).toHaveLength(2)
    expect(p1).toMatchObject({ id: 'b10_p1', nameKo: '결재 라인', special: 'stamp_line', shape: 'disks', origin: 'boss_snapshot', stampCount: 4, stampRadiusUnits: 1,
      stampSpacingUnits: 1.8, firstStrikeMs: 1000, stampIntervalMs: 250, inkMarkMs: 2000, cooldownMs: 5000, phase2CooldownMs: 4000, damageRatio: 0.15, standAfterMs: 1000 })
    expect(p2).toMatchObject({ id: 'b10_p2', nameKo: '결재판 휘두르기', shape: 'sector', angleDeg: 120, origin: 'boss_snapshot', rangeUnits: 3.2, windupMs: 1000,
      activeMs: 250, recoveryMs: 1000, cooldownMs: 5000, phase2CooldownMs: 4000, damageRatio: 0.2, maxHitsPerTarget: 1 })
    // 회피 여유: 도장 줄 옆으로 반지름+플레이어 반폭 1.19u를 1.0s에 = 1.19u/s < 플레이어 3.0u/s.
    expect((p1.stampRadiusUnits + 0.192) / (p1.firstStrikeMs / 1000)).toBeLessThan(3.0)
    // 결재판 최악(정면 0.7u)에서 3.4u까지 2.7u를 1.0s에 = 2.7u/s < 3.0u/s.
    expect((3.4 - 0.7) / (p2.windupMs / 1000)).toBeLessThan(3.0)
  })

  // 2026-12-12 재조정: E57·E51·E54(셋 다 사수, 228 HP) → E54·E86·E103(사수는 E54 하나, 149 HP). 셋 다 교무실 교사라
  //   ko/en/ja 가이드 '선생님 3명이 온다'가 그대로 맞는다.
  it('교무회의 소집은 E54·E86·E103 3기, 링 2.5u, 최대 3회 = 실효 447 HP', () => {
    const summon = AUTHORED_ATTACK_BOSSES.B10.summon
    expect(summon).toMatchObject({ id: 'b10_summon', ringRadius: 2.5, stopMs: 800 })
    expect([...summon.hpTriggers]).toEqual([0.85, 0.5, 0.25])
    expect([...summon.types]).toEqual(['E54', 'E86', 'E103'])
    const perSummon = [32, 8, 32].reduce((sum, base) => sum + Math.round(base * STAGE5_HP_MULTIPLIER), 0)
    expect(perSummon).toBe(149)
    expect(perSummon * summon.hpTriggers.length).toBe(STAGE5_B10_SUMMON_FIXED_HP)
  })
})

describe('stepB10SummonTriggers', () => {
  it('85% 1회, 50%는 격노 전환이 끝난 프레임에, 25% 1회 — 총 3회 상한', () => {
    const state = createB10SummonState()
    expect(stepB10SummonTriggers(state, 1.0, 0.84, false)).toBe(1)
    expect(stepB10SummonTriggers(state, 0.84, 0.49, false)).toBe(0)   // 격노 정지 중 → 보류
    expect(stepB10SummonTriggers(state, 0.84, 0.49, true)).toBe(1)    // 정지 끝 프레임에 실행
    expect(stepB10SummonTriggers(state, 0.49, 0.20, true)).toBe(1)
    expect(state.firedCount).toBe(3)
    expect(stepB10SummonTriggers(state, 0.20, 0.0, true)).toBe(0)
    expect(stepB10SummonTriggers(state, 1.0, 0.0, true)).toBe(0)
  })

  it('한 프레임에 여러 선을 넘으면 넘은 개수만큼 실행한다', () => {
    const state = createB10SummonState()
    // 0.9 → 0.3: 0.85·0.5 넘음. 0.5는 격노 대기, 0.85만 즉시.
    expect(stepB10SummonTriggers(state, 0.9, 0.3, false)).toBe(1)
    // 0.3 → 0.1: 0.25 넘음. 격노 전환이 끝나면 대기 중인 0.5와 함께 2회.
    expect(stepB10SummonTriggers(state, 0.3, 0.1, true)).toBe(2)
    expect(state.firedCount).toBe(3)
  })

  it('경계는 "직전 > t ≥ 현재"다 — 같은 비율에 머물면 다시 쏘지 않는다', () => {
    const state = createB10SummonState()
    expect(stepB10SummonTriggers(state, 0.85, 0.85, false)).toBe(0)  // 직전이 t와 같으면 아직 아님
    expect(stepB10SummonTriggers(state, 0.86, 0.85, false)).toBe(1)
    expect(stepB10SummonTriggers(state, 0.85, 0.85, false)).toBe(0)
  })

  it('잘못된 입력은 소환하지 않는다', () => {
    const state = createB10SummonState()
    expect(stepB10SummonTriggers(state, Number.NaN, 0.1, true)).toBe(0)
    expect(stepB10SummonTriggers(null, 1, 0.1, true)).toBe(0)
    expect(state.firedCount).toBe(0)
  })
})

describe('b10SummonRingPositions / B10_SFX', () => {
  it('소집 3기는 보스 중심 2.5u 링에 120° 간격, 첫 자리는 플레이어 반대쪽', async () => {
    const { b10SummonRingPositions, B10_SFX } = await import('./stage5ViceBoss.js')
    const ring = b10SummonRingPositions(0, 0, 0, 5)
    expect(ring.map((r) => r.type)).toEqual(['E54', 'E86', 'E103'])
    for (const r of ring) expect(Math.hypot(r.x, r.z)).toBeCloseTo(2.5, 9)
    // 플레이어가 +Z(5)에 있으니 첫 자리는 −Z 쪽(보스 등 뒤).
    expect(ring[0].x).toBeCloseTo(0, 9)
    expect(ring[0].z).toBeCloseTo(-2.5, 9)
    // 120° 간격 = 이웃 자리 사이 현의 길이 2.5·√3.
    for (let i = 0; i < 3; i += 1) {
      const p = ring[i]
      const q = ring[(i + 1) % 3]
      expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeCloseTo(2.5 * Math.sqrt(3), 9)
    }
    expect(B10_SFX).toEqual({ b10_p1: 'b10StampSlam', b10_p2: 'b10LedgerSwing', summon: 'b10MeetingBell' })
  })
})
