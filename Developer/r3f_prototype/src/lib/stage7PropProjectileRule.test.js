// Stage 7 장애물과 투사체(2026-12-01 Terry "다 만들어" — 다른 스테이지와 같은 규칙).
// 스테이지 1~6의 규칙(측정):
//   1) 로사리 무기: 모든 스테이지에서 solid 프롭(BLOCKING_STAGE_OBJECT_TYPES)이 조준·명중을 막는다
//      (weaponTargeting isPlayerWeaponSightBlocked → getStageObjectSightObstacles). 스6 축구 골대도 막는다.
//   2) 좀비 원거리 탄: 프롭이 막는 스테이지는 스5 교무실과 (2026-12-05부터) 스8 상점가뿐(stageRangedBlockers RANGED_PROP_BLOCK_STAGE_IDS,
//      stage8PropProjectileRule.test.js). 스6은 막지 않는다.
// 스테이지 7은 스6과 같은 공용 장애물 경로(expansionObstacle)라 이미 두 규칙 모두 스6과 같다. 이 테스트가 그걸 못 박는다.
import { describe, expect, it } from 'vitest'
import { playerPos } from './refs.js'
import { isPlayerWeaponSightBlocked } from './weaponTargeting.js'
import { isRangedPropBlockStage } from './stageRangedBlockers.js'
import { BLOCKING_STAGE_OBJECT_TYPES, getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'
import { getStageObjectPlacements } from '../components/StageObjects/stageObjectPlacements.js'

describe('Stage 7 props vs projectiles follow the Stage 6 rule', () => {
  it('every solid village prop blocks player weapons exactly like the Stage 6 goals', () => {
    expect(BLOCKING_STAGE_OBJECT_TYPES.has('expansionObstacle')).toBe(true)
    for (const stageId of ['stage6', 'stage7']) {
      const solid = getStageObjectPlacements(stageId).filter(({ type }) => type === 'expansionObstacle').map(({ id }) => id)
      expect(getStageObjectSightObstacles(stageId).map(({ id }) => id), stageId).toEqual(solid)
    }
    // 고정 장애물 7 + 부서지는 붕어빵 노점 1(2026-12-05, layout.breakables — 서 있는 동안은 다른 장애물과 똑같이 막는다).
    expect(getStageObjectSightObstacles('stage7')).toHaveLength(8)
    // 쓰러진 의뢰 학생은 시야를 막지 않는다(스6과 같다).
    expect(getStageObjectSightObstacles('stage7').some(({ type }) => type === 'unconsciousStudent')).toBe(false)
  })

  it('a shot through the west planter is blocked, an open-lane shot is not', () => {
    const saved = playerPos.clone()
    try {
      // 화단(−3.5, −3) 반폭 0.6u: 로사리 (−3.5, 0) → 좀비 (−3.5, −6)은 화단을 지난다.
      playerPos.set(-3.5, 0, 0)
      expect(isPlayerWeaponSightBlocked({ x: -3.5, z: -6 }, 'stage7')).toBe(true)
      // 골목 가운데 (0, 0) → (0, −6)은 장애물이 없다.
      playerPos.set(0, 0, 0)
      expect(isPlayerWeaponSightBlocked({ x: 0, z: -6 }, 'stage7')).toBe(false)
      // 스6 북쪽 골대(0, −7.7) 뒤도 같은 판정.
      expect(isPlayerWeaponSightBlocked({ x: 0, z: -9 }, 'stage6')).toBe(true)
    } finally {
      playerPos.copy(saved)
    }
  })

  it('zombie ranged shots pass props in Stage 7, as in Stage 6 (only Stages 5 and 8 block them)', () => {
    expect(isRangedPropBlockStage('stage6')).toBe(false)
    expect(isRangedPropBlockStage('stage7')).toBe(false)
    expect(isRangedPropBlockStage('stage5')).toBe(true)
  })
})
