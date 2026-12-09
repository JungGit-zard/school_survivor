// Stage 8 「새싹 상점가」 장애물과 투사체(2026-12-05).
// 측정(stageRuntimeProbe): 노점 줄이 로사리 무기는 막는데 좀비 탄은 통과해서, 노점 뒤 보도의 사수가 일방적으로 쐈다
// (사망 원인 E04 탄 47%·투사체 좀비 탄 26% vs 스7 탄 17%). 그래서 스8은 스5 교무실 규칙을 그대로 쓴다:
//   1) 로사리 무기: 모든 스테이지처럼 solid 소품(노점·시계탑·뻥튀기 기계·진열대)이 조준·명중을 막는다.
//   2) 좀비 원거리 탄: 스5처럼 소품이 막는다(stageRangedBlockers RANGED_PROP_BLOCK_STAGE_IDS) — E04는 사선이 막히면
//      쏘기 시작하지 않고, 날아가는 탄은 소품에 닿는 자리에서 사라진다. 포물선(LOB)은 위로 넘어간다(스5와 같다).
// 스6·스7은 여전히 좀비 탄이 소품을 통과한다(stage7PropProjectileRule.test.js).
import { describe, expect, it } from 'vitest'
import { playerPos } from './refs.js'
import { isPlayerWeaponSightBlocked } from './weaponTargeting.js'
import { hasClearRangedSight, isRangedPropBlockStage } from './stageRangedBlockers.js'
import { E04_PROJECTILE_RADIUS, createEnemyProjectilePool } from './enemyProjectilePool.js'
import { SHOT_KIND, SHOT_MOTION, createProjectileZombieShotPool } from './projectileZombieShotPool.js'
import { createEnemyEntityPool } from './enemyEntityPool.js'
import { createEnemySimulationRuntime, ENEMY_EVENT_RANGED_FIRE } from './enemySimulation.js'
import { BLOCKING_STAGE_OBJECT_TYPES, getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'
import { getStageObjectPlacements } from '../components/StageObjects/stageObjectPlacements.js'

const S8 = getStageObjectSightObstacles('stage8')
// 2026-12-09 배치 A2: 노점 줄이 가로(동서)로 눕는다. 왕붕어빵 wa3 (−1.22, −7.5) 180°, 가로 2.4 × 깊이 1.4(z −8.2 ~ −6.8).
// 그 뒤(북쪽) (−1.2, −9.4)의 사수 ↔ 줄 앞(남쪽) (−1.2, −5.4)의 로사리. 탄은 남쪽(+z)으로 쏜다.
const SHOOTER = { x: -1.2, z: -9.4 }
const ROSARI = { x: -1.2, z: -5.4 }

describe('Stage 8 props vs projectiles follow the Stage 5 rule', () => {
  it('every solid market prop is a sight obstacle (12 stalls + clock tower + pop machine + 8 racks)', () => {
    expect(BLOCKING_STAGE_OBJECT_TYPES.has('expansionObstacle')).toBe(true)
    const solid = getStageObjectPlacements('stage8').filter(({ type }) => type === 'expansionObstacle').map(({ id }) => id)
    expect(S8.map(({ id }) => id)).toEqual(solid)
    expect(S8).toHaveLength(21)
  })

  it('zombie ranged shots are blocked by props in Stage 8 (as in Stage 5), still not in Stages 6 and 7', () => {
    expect(isRangedPropBlockStage('stage8')).toBe(true)
    expect(isRangedPropBlockStage('stage5')).toBe(true)
    expect(isRangedPropBlockStage('stage6')).toBe(false)
    expect(isRangedPropBlockStage('stage7')).toBe(false)
  })

  it('a stall blocks both directions: Rosari cannot hit the shooter and the shooter has no clear sight', () => {
    const saved = playerPos.clone()
    try {
      playerPos.set(ROSARI.x, 0, ROSARI.z)
      expect(isPlayerWeaponSightBlocked(SHOOTER, 'stage8')).toBe(true)
      // 줄 앞(남쪽) 같은 길 위는 트여 있다.
      expect(isPlayerWeaponSightBlocked({ x: 1.5, z: -5.4 }, 'stage8')).toBe(false)
    } finally {
      playerPos.copy(saved)
    }
    expect(hasClearRangedSight(SHOOTER.x, SHOOTER.z, ROSARI.x, ROSARI.z, S8, E04_PROJECTILE_RADIUS)).toBe(false)
    // 노점 줄 동쪽 끝 밖(x 3)을 따라 남북으로는 트여 있다.
    expect(hasClearRangedSight(3, -12, 3, -5, S8, E04_PROJECTILE_RADIUS)).toBe(true)
  })

  it('an E04 shot fired into a stall disappears there; without blockers it flies through', () => {
    const blocked = createEnemyProjectilePool()
    blocked.setPropBlockers(S8)
    const open = createEnemyProjectilePool()
    for (const pool of [blocked, open]) pool.spawnInto({ index: -1, generation: 0 }, SHOOTER.x, 0.45, SHOOTER.z, 0, 1, 8, 1.9)
    for (let i = 0; i < 90; i += 1) { blocked.step(1 / 60, 50, 50, null); open.step(1 / 60, 50, 50, null) }
    expect(blocked.activeCount).toBe(0)
    expect(open.activeCount).toBe(1)
  })

  it('a straight projectile-zombie shot stops at a stall, a lob passes over it', () => {
    const spec = (motion) => ({
      kind: SHOT_KIND.ERASER, motion, speed: 3, damage: 6, lifeMs: 3000, hitRadius: 0.12,
      p0: motion === SHOT_MOTION.LOB ? ROSARI.x : 0, p1: motion === SHOT_MOTION.LOB ? ROSARI.z : 0, p2: motion === SHOT_MOTION.LOB ? 900 : 0, p3: 0.6, p4: 0, bounces: 0,
      hitSlowMul: 1, hitSlowMs: 0, endZoneKind: 0, endZoneRadius: 0, endZoneMs: 0, endZoneSlow: 1, endZoneDamage: 0, endZoneTickMs: 0, impulseU: 0, impulseMs: 0,
    })
    const straight = createProjectileZombieShotPool()
    straight.setPropBlockers(S8)
    straight.spawn(SHOOTER.x, SHOOTER.z, 0, 1, spec(SHOT_MOTION.STRAIGHT))
    for (let i = 0; i < 60; i += 1) straight.step(1 / 60, 50, 50, null)
    expect(straight.active.reduce((a, b) => a + b, 0)).toBe(0)

    const lob = createProjectileZombieShotPool()
    lob.setPropBlockers(S8)
    lob.spawn(SHOOTER.x, SHOOTER.z, 0, 1, spec(SHOT_MOTION.LOB))
    lob.step(1 / 60, 50, 50, null)
    expect(lob.active.reduce((a, b) => a + b, 0)).toBeGreaterThan(0)
  })

  it('an E04 behind a stall does not start firing at Rosari across it, but fires down an open lane', () => {
    function fires(rangedSightObstacles, playerX, playerZ) {
      const pool = createEnemyEntityPool()
      const runtime = createEnemySimulationRuntime()
      pool.spawn({ type: 'E04', x: SHOOTER.x, z: SHOOTER.z, hp: 66, maxHp: 66, spawnTimer: 0 })
      const context = { delta: 1 / 60, playerX, playerZ, halfX: 9.36, halfZ: 18, elapsedSec: 30, spawnSec: 30, activeProjectileCount: 0,
        stageId: 'stage8', e04IntroSec: 5, bossPressure: false, obstacles: [], obstacleCount: 0, rangedSightObstacles }
      let fired = 0
      const event = {}
      for (let i = 0; i < 120; i += 1) {
        runtime.step(pool, context)
        while (runtime.events.drainInto(event)) if (event.type === ENEMY_EVENT_RANGED_FIRE) fired += 1
      }
      return fired
    }
    expect(fires(S8, ROSARI.x, ROSARI.z)).toBe(0)
    expect(fires(null, ROSARI.x, ROSARI.z)).toBeGreaterThan(0)
    // 같은 줄 뒤(북쪽) 길을 따라서는 사선이 트여 있다.
    expect(fires(S8, SHOOTER.x + 3, SHOOTER.z)).toBeGreaterThan(0)
  })
})
