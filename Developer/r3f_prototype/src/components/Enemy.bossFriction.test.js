// 보스 몸이 로사리를 이동 경계에 밀어붙일 때 조이스틱이 먹지 않던 문제(2026-12-06 balanceqa B12 측정, 스7 B11에도 있던 성질).
// 특수 적(보스) 콜라이더 마찰 0 + 섞기 규칙 Min — Rapier 재현에서 옆으로 빠지는 입력 16% → 96%.
import { describe, expect, it } from 'vitest'
import { CoefficientCombineRule } from '@dimforge/rapier3d-compat'
import enemySource from './Enemy.jsx?raw'

const SPECIAL_ENEMY_COLLIDER_FRICTION = Number(/export const SPECIAL_ENEMY_COLLIDER_FRICTION = ([\d.]+)/.exec(enemySource)?.[1])
const SPECIAL_ENEMY_FRICTION_COMBINE_RULE = Number(/export const SPECIAL_ENEMY_FRICTION_COMBINE_RULE = (\d+)/.exec(enemySource)?.[1])

describe('보스 콜라이더 마찰', () => {
  it('값은 이름 있는 상수 한 곳: 마찰 0, 섞기 규칙 = Rapier CoefficientCombineRule.Min', () => {
    expect(SPECIAL_ENEMY_COLLIDER_FRICTION).toBe(0)
    expect(SPECIAL_ENEMY_FRICTION_COMBINE_RULE).toBe(CoefficientCombineRule.Min)
  })

  it('Enemy.jsx(보스·마틸다 몸)의 유일한 CuboidCollider에 두 속성이 붙었다', () => {
    const colliders = enemySource.match(/<CuboidCollider[^>]*\/>/g) ?? []
    expect(colliders).toHaveLength(1)
    expect(colliders[0]).toContain('friction={SPECIAL_ENEMY_COLLIDER_FRICTION}')
    expect(colliders[0]).toContain('frictionCombineRule={SPECIAL_ENEMY_FRICTION_COMBINE_RULE}')
    expect(colliders[0]).toContain('sensor={isMatilda}')
  })
})
