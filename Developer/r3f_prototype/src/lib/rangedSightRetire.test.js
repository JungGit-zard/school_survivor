// Stage 8 원거리 규칙 두 가지(2026-12-06, balanceqa B12 측정 뒤 — 노점이 로사리 탄만 막아 원거리 좀비가 오래 살며 쏘던 문제).
//   ① 시야 규칙 rangedNeedsSight: 투사체 좀비(탄이 있는 종)는 로사리까지 직선이 프롭에 막힌 동안 쏘기 시작하지 않고 로사리 쪽으로 걸어 나온다.
//   ② 퇴근 rangedRetireAfterSec: 그만큼 산 투사체 좀비가 화면 밖에서 다가오는 중이면 보상 없이 빠진다.
// 두 값 모두 stage8 데이터에만 있다 — 다른 스테이지는 이동·발사·수명이 예전과 같다.
import { describe, expect, it } from 'vitest'
import { EXPANSION_STAGES } from './expansionContent.js'
import { createEnemyEntityPool, ENEMY_TYPE_CODES } from './enemyEntityPool.js'
import {
  ENEMY_EVENT_DESPAWN, ENEMY_EVENT_PROJECTILE_ZOMBIE_TELEGRAPH, RANGED_NEEDS_SIGHT_PADDING, RANGED_RETIRE_OFFSCREEN_MARGIN, createEnemySimulationRuntime,
} from './enemySimulation.js'
import { PZ_STATE, createProjectileZombieResult, stepProjectileZombieBehavior } from './projectileZombieBehavior.js'
import { hasClearRangedSight } from './stageRangedBlockers.js'

const S8 = EXPANSION_STAGES.stage8
const spawn = (pool, type, x, z) => pool.spawn({ type, x, y: 0, z, hp: 100, maxHp: 100, visualScale: 4 / 3 })
// 로사리(0, 3)와 좀비(0, −3) 사이를 막는 가로 판(4 × 1u).
const WALL = Object.freeze({ id: 'wall', x: 0, z: 0, halfX: 2, halfZ: 0.5, rotationY: 0, cosY: 1, sinY: 0 })

describe('데이터 — stage8에만', () => {
  it('stage8: 시야 규칙 켬, 퇴근 초(양수). 다른 스테이지에는 두 키가 없다', () => {
    expect(S8.rangedNeedsSight).toBe(true)
    expect(S8.rangedRetireAfterSec).toBeGreaterThan(0)
    expect(RANGED_NEEDS_SIGHT_PADDING).toBe(0.08)
    expect(RANGED_RETIRE_OFFSCREEN_MARGIN).toBe(1)
    for (const [id, s] of Object.entries(EXPANSION_STAGES)) {
      if (id === 'stage8') continue
      expect(s.rangedNeedsSight, id).toBeUndefined()
      expect(s.rangedRetireAfterSec, id).toBeUndefined()
    }
  })
})

describe('① 시야 규칙 — 행동표(projectileZombieBehavior)', () => {
  function readyE79() {
    const pool = createEnemyEntityPool()
    const h = spawn(pool, 'E79', 0, 0)
    const out = createProjectileZombieResult()
    const a = { playerX: 0, playerZ: 4, posX: 0, posZ: 0, distance: 4, nx: 0, nz: 1, speed: 0.6, contactDist: 0.4, damage: 4, hitReady: false, screenBounds: null, shotBudget: 99, deltaMs: 16 }
    stepProjectileZombieBehavior(pool, h.index, a, out) // 상태 초기화(첫 공격 지연)
    pool.attackCooldown[h.index] = 0
    return { pool, h, out, a }
  }
  it('막혔으면 쏘기 시작하지 않고 로사리 쪽으로 걷는다', () => {
    const { pool, h, out, a } = readyE79()
    stepProjectileZombieBehavior(pool, h.index, { ...a, needSight: true, sightBlocked: true }, out)
    expect(out.state).toBe(PZ_STATE.APPROACH)
    expect(out.telegraph).toBe(0)
    expect(out.velocityZ).toBeGreaterThan(0)
    expect(out.velocityX).toBe(0)
  })
  it('시야가 트였거나 규칙이 꺼져 있으면 예전처럼 예고를 시작한다', () => {
    for (const extra of [{ needSight: true, sightBlocked: false }, { needSight: false, sightBlocked: true }, {}]) {
      const { pool, h, out, a } = readyE79()
      stepProjectileZombieBehavior(pool, h.index, { ...a, ...extra }, out)
      expect(out.state, JSON.stringify(extra)).toBe(PZ_STATE.TELEGRAPH)
    }
  })
})

describe('① 시야 규칙 — 실제 enemySimulation 이동·예고', () => {
  function run(stageId, seconds = 16) {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const h = spawn(pool, 'E79', 0, -3)
    let blockedTelegraphs = 0
    let telegraphs = 0
    const ev = {}
    for (let f = 0; f < seconds * 60; f += 1) {
      runtime.step(pool, { delta: 1 / 60, playerX: 0, playerZ: 3, halfX: 9, halfZ: 9, elapsedSec: 100 + f / 60, stageId, obstacles: [WALL], obstacleCount: 1, rangedSightObstacles: [WALL], screenBounds: null })
      while (runtime.events.drainInto(ev)) {
        if (ev.type !== ENEMY_EVENT_PROJECTILE_ZOMBIE_TELEGRAPH || ev.index !== h.index) continue
        telegraphs += 1
        if (!hasClearRangedSight(pool.posX[h.index], pool.posZ[h.index], 0, 3, [WALL], RANGED_NEEDS_SIGHT_PADDING)) blockedTelegraphs += 1
      }
    }
    return { blockedTelegraphs, telegraphs }
  }
  it('stage8: 판 너머에서는 한 번도 예고하지 않고, 판을 돌아 나와 쏜다', () => {
    const r = run('stage8')
    expect(r.blockedTelegraphs).toBe(0)
    expect(r.telegraphs).toBeGreaterThan(0)
  })
  it('stage7(규칙 없음): 예전처럼 판 너머에서도 예고한다', () => {
    expect(run('stage7').blockedTelegraphs).toBeGreaterThan(0)
  })
})

describe('② 퇴근 — 오래 산 원거리가 화면 밖이면 보상 없이 빠진다', () => {
  const OFF = Object.freeze({ minX: 100, maxX: 110, minZ: 100, maxZ: 110 }) // 좀비가 늘 화면 밖
  const ON = Object.freeze({ minX: -50, maxX: 50, minZ: -50, maxZ: 50 }) // 늘 화면 안
  function run(stageId, screenBounds, seconds) {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const h = spawn(pool, 'E79', 0, -6)
    const fodder = spawn(pool, 'E113', 3, -6)
    let despawnSec = null
    const ev = {}
    for (let f = 0; f < seconds * 60; f += 1) {
      runtime.step(pool, { delta: 1 / 60, playerX: 0, playerZ: 6, halfX: 9, halfZ: 18, elapsedSec: 100 + f / 60, stageId, obstacles: null, obstacleCount: 0, screenBounds })
      while (runtime.events.drainInto(ev)) if (ev.type === ENEMY_EVENT_DESPAWN && ev.index === h.index && despawnSec === null) despawnSec = (f + 1) / 60
    }
    return { despawnSec, alive: pool.active[h.index] === 1 && pool.generation[h.index] === h.generation, fodderAlive: pool.active[fodder.index] === 1 }
  }
  it('stage8: 퇴근 초가 지나면 그 프레임에 빠진다(DESPAWN 이벤트), 밥줄은 그대로', () => {
    const r = run('stage8', OFF, S8.rangedRetireAfterSec + 2)
    expect(r.alive).toBe(false)
    expect(r.despawnSec).toBeGreaterThanOrEqual(S8.rangedRetireAfterSec - 1e-6)
    expect(r.despawnSec).toBeLessThan(S8.rangedRetireAfterSec + 0.5) // 나이는 등장 연출(약 0.3초)이 끝난 뒤부터 센다
    expect(r.fodderAlive).toBe(true)
  })
  it('화면 안이면 빠지지 않는다, stage7(규칙 없음)도 빠지지 않는다', () => {
    expect(run('stage8', ON, S8.rangedRetireAfterSec + 5).alive).toBe(true)
    expect(run('stage7', OFF, S8.rangedRetireAfterSec + 5).alive).toBe(true)
  })
  it('E79 typeCode가 투사체 좀비 경로(블록 좀비 84)다', () => {
    expect(ENEMY_TYPE_CODES.E79).toBe(84)
  })
})
