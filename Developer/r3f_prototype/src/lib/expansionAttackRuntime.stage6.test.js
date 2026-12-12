// Stage 6 확장 런타임 변경 R1~R4 + 비보스 해저드 발신(스펙 Part C C-6-3·C-7). 단위 u.
import { afterEach, describe, expect, it } from 'vitest'
import {
  clearExpansionAttacks,
  createExpansionAttackState,
  emitExpansionHazardSnapshot,
  expansionAttackContains,
  expansionAttackSnapshots,
  snapshotRangeUnits,
  stepExpansionAttack,
  stepExpansionHazardSnapshots,
} from './expansionAttackRuntime.js'
import { expansionAuthoredPolygons } from './expansionAttackSafety.js'
import { EXPANSION_BOSSES, EXPANSION_HAZARDS } from './expansionContent.js'

afterEach(() => clearExpansionAttacks())

const H06 = EXPANSION_HAZARDS.H06
const B05 = EXPANSION_BOSSES.B05
// 2026-11-18 축소(17 × 28u): 보스 앵커 (0, −11), 플레이어는 북쪽 골대(z −7.7) 앞쪽 1.25u — 골대에 바짝 붙으면 탈출 인증이 발신을 미룬다.
const bossArgs = { x: 0, z: -11, playerX: 0, playerZ: -6, playing: true, alive: true, gameKey: 0, hpRatio: 1, deltaMs: 0 }

describe('B05 교장 데이터', () => {
  // 2026-12-05 보스 특수기 업그레이드: 훈화 고리(annulus, 9) → 끝나지 않는 훈화(퍼지는 고리 3개, 14%),
  // 교가 제창(cross 1회, 9) → 교가 제창 3절(십자 3번, 12%). 새 패턴 수치는 bossSpecials.test.js가 본다.
  it('typeCode 32 유지, HP 2,150(2026-12-12 보스 사다리 재조정, 옛 4,050), 패턴 끝나지 않는 훈화(wave_rings) → 교가 제창 3절(cross 3번)', () => {
    expect(B05).toMatchObject({ typeCode: 32, nameKo: '교장 선생님 좀비', hp: 2150, contactDamage: 22, scale: 2.2, textbooks: 4, textbookXp: 45, gold: 10 })
    expect(B05.patterns.map((p) => [p.id, p.nameKo, p.special])).toEqual([['b05_p1', '끝나지 않는 훈화', 'wave_rings'], ['b05_p2', '교가 제창 3절', 'cross_seq']])
    expect(B05.patterns.some((p) => p.nameKo.includes('애국가'))).toBe(false)
  })
})

// R1~R3은 이제 훈화 말씀 해저드(H06)와 런타임 규칙 자체를 본다(보스 B05는 2026-12-05부터 퍼지는 고리를 쓴다).
describe('R1 플레이어 거리 반지름', () => {
  it('해저드 H06 고리: 외반경 = 원점–플레이어 거리 + 0.6u, 범위는 2~40u로 자른다', () => {
    const p = H06.pattern
    expect(snapshotRangeUnits(p, [0, 0], 0, 5)).toBeCloseTo(5.6, 9)
    expect(snapshotRangeUnits(p, [0, 0], 0, 0.5)).toBe(2)
    expect(snapshotRangeUnits(p, [0, 0], 0, 100)).toBe(40)
    expect(snapshotRangeUnits(B05.patterns[1], [0, 0], 0, 3)).toBe(7)
  })
})

describe('R2·R3 2중 고리 기하', () => {
  it('extraRingOffsetsUnits [2.4]를 실은 고리는 폴리곤 수가 1중의 2배, 두 고리 사이는 안전', () => {
    const ring = { shape: 'annulus', originXZ: [0, -11], rangeUnits: 5.6, widthUnits: 1.2 }
    const single = expansionAuthoredPolygons(ring).length
    const double = { ...ring, extraRingOffsetsUnits: [2.4] }
    expect(expansionAuthoredPolygons(double)).toHaveLength(single * 2)
    expect(expansionAttackContains(double, 0, -11 + 7.4)).toBe(true)
    expect(expansionAttackContains(double, 0, -11 + 6.2)).toBe(false)
  })
})

describe('R4 + 해저드 발신(훈화 말씀)', () => {
  const emit = (playerX, playerZ, key = 'H06:1:0:0') => emitExpansionHazardSnapshot({
    hazardId: 'H06', pattern: H06.pattern, originXZ: H06.originUnits, key, gameKey: 1, playerX, playerZ, stageId: 'stage6', halfX: 8.5, halfZ: 14,
  })

  it('고리 띠가 플레이어를 지나고, active에서 9 피해 1회(B05 고리와 같다), 다음 프레임 0', () => {
    const s = emit(0, 0)
    expect(s).not.toBeNull()
    expect(s).toMatchObject({ hazard: true, shape: 'annulus', damage: 9 })
    // 발신원 (0, −13)(경기장 위 끝 − 1u) → 플레이어 (0, 0) 13u + 여유 0.6u.
    expect(s.rangeUnits).toBeCloseTo(13.6, 9)
    expect(expansionAttackSnapshots.get('H06:1:0:0')).toBe(s)
    const a = { deltaMs: 1599, playing: true, playerX: 0, playerZ: 0, gameKey: 1 }
    expect(stepExpansionHazardSnapshots(a).damage).toBe(0)
    const hit = stepExpansionHazardSnapshots({ ...a, deltaMs: 10 })
    expect(hit.damage).toBe(9)
    expect(hit.activeStarts).toBe(1)
    expect(stepExpansionHazardSnapshots({ ...a, deltaMs: 10 }).damage).toBe(0)
    // recovery까지 끝나면 지운다.
    stepExpansionHazardSnapshots({ ...a, deltaMs: 1000 })
    expect(expansionAttackSnapshots.has('H06:1:0:0')).toBe(false)
  })

  it('고리 안쪽으로 1.5u 들어가면 맞지 않는다(안쪽도 안전)', () => {
    emit(0, 0)
    const a = { deltaMs: 1609, playing: true, playerX: 0, playerZ: -1.5, gameKey: 1 }
    expect(stepExpansionHazardSnapshots(a).damage).toBe(0)
  })

  it('정지 중에는 진행하지 않고, 다른 판(gameKey)의 해저드는 지운다', () => {
    const s = emit(0, 0)
    stepExpansionHazardSnapshots({ deltaMs: 5000, playing: false, playerX: 0, playerZ: 0, gameKey: 1 })
    expect(s.elapsedMs).toBe(0)
    stepExpansionHazardSnapshots({ deltaMs: 16, playing: true, playerX: 0, playerZ: 0, gameKey: 2 })
    expect(expansionAttackSnapshots.size).toBe(0)
  })

  it('골대가 발신원과 플레이어 사이에 있어도 고리 피해 기하는 골대 뒤를 덮는다(ignoresSightBlockers)', () => {
    // 북쪽 골대 (0, −7.7, 반길이 0.45) 뒤(+Z) 플레이어. 발신원 (0, −13) → 플레이어 (0, −5.9)(골대 뒷면에서 1.35u — 축소 전과 같은 간격).
    // (골대에 0.79u보다 바짝 붙으면 기존 탈출 인증이 통로를 못 찾아 발신을 미룬다 — 그건 재시도 규칙의 몫이다.)
    const s = emit(0, -5.9)
    expect(s).not.toBeNull()
    expect(expansionAttackContains(s, 0, -5.9)).toBe(true)
    // 같은 고리를 장애물 차단으로 만들었다면 골대 그림자에 가려졌을 자리다.
    expect(s.ignoresSightBlockers).toBe(true)
  })

  it('해저드가 떠 있으면 일반 적 특수행동은 열리지 않는다(보스 활성과 같은 규칙)', () => {
    emit(0, 0)
    const ring = createExpansionAttackState('E20', 'e20', 0)
    stepExpansionAttack(ring, { x: 1, z: 0, playerX: 0, playerZ: 0, playing: true, alive: true, gameKey: 0, hpRatio: 1, deltaMs: 3000, stageId: 'stage6', halfX: 8.5, halfZ: 14 })
    expect(ring.snapshot).toBeNull()
  })
})
