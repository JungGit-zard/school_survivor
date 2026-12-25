import { describe, expect, it } from 'vitest'
import { createEnemyEntityPool, ENEMY_TYPE_CODES, MAX_ENEMIES } from './enemyEntityPool.js'
import { PROJECTILE_ZOMBIE_BEHAVIORS, PZ_STATE } from './projectileZombieBehavior.js'
import { E103_COFFEE, N2_STATE_ATTACK } from './novelZombie2Behavior.js'
import { createGameplayFixedStepClock, runGameplayFixedSteps } from './gameplayFrameTime.js'
import {
  E04_FIRE_COOLDOWN_MS,
  ENEMY_CONTACT_COOLDOWN_MS,
  ENEMY_EVENT_CAPACITY,
  ENEMY_EVENT_CONTACT,
  ENEMY_EVENT_DEATH,
  ENEMY_EVENT_DESPAWN,
  ENEMY_EVENT_ERROR,
  ENEMY_EVENT_RANGED_FIRE,
  ENEMY_PHASE_ACTIVE,
  ENEMY_PHASE_REVEAL,
  ENEMY_RUNTIME_SPEED,
  ENEMY_STUCK_DETOUR_MS,
  ENEMY_STUCK_RECOVERY_MS,
  ENEMY_STATE_CHARGE,
  ENEMY_STATE_CHASE,
  ENEMY_STATE_COIN_FLEE,
  ENEMY_STATE_COIN_LURE,
  ENEMY_STATE_STUN,
  ENEMY_STATE_WARN,
  EnemyEventQueue,
  collidesEnemyObstacle,
  createEnemySimulationRuntime,
  enemyCollisionRadius,
  moveEnemyWithObstacleSlideInto,
  resetDefaultEnemySimulationRuntime,
  resolveRangedEnemyVelocityRaw,
  stepEnemySimulation,
  ignoresObstacles,
} from './enemySimulation.js'

function spawn(pool, type, x = 0, z = 0, overrides = {}) {
  return pool.spawn({ type, x, y: 0, z, hp: 100, maxHp: 100, visualScale: 1, ...overrides })
}

describe('EnemySimulation spatial revision', () => {
  it('never treats an exhausted spatial revision as current, including after rebuild', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    spawn(pool, 'E01', 5, 0, { spawnTimer: 300 })
    pool.spatialRevision = 0
    runtime.grid.rebuild(pool, 18, 18)
    expect(runtime.grid.isCurrentFor(pool)).toBe(true)

    pool.spatialRevision = Number.MAX_SAFE_INTEGER
    pool.markSpatialChanged()
    expect(pool.spatialRevision).toBe(-1)
    expect(runtime.grid.isCurrentFor(pool)).toBe(false)
    runtime.grid.rebuild(pool, 18, 18)
    expect(runtime.grid.isCurrentFor(pool)).toBe(false)
    pool.markSpatialChanged()
    expect(pool.spatialRevision).toBe(-1)
  })

  it('captures one post-movement spatial revision in the final grid rebuild', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    spawn(pool, 'E01', 5, 0, { spawnTimer: 300 })
    const beforeStepRevision = pool.spatialRevision

    expect(runtime.step(pool, context())).toBe(true)
    expect(pool.spatialRevision).toBe(beforeStepRevision + 1)
    expect(runtime.grid.isCurrentFor(pool)).toBe(true)
  })

  // 무기 검열 2026-12-25: 학생용 랜턴은 0.15초마다 때린다 — 쉼이 없으면 좀비가 내내 하얗다.
  it('rests between white hit flashes, and a weapon slow halves the walk until it runs out', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const lit = spawn(pool, 'E01', 8, 8, { spawnTimer: 300, hp: 1e6, maxHp: 1e6 })
    let white = 0
    for (let frame = 0; frame < 180; frame += 1) {
      if (frame % 9 === 0) runtime.applyHitIndex(pool, lit.index, lit.generation, 0.1)
      runtime.step(pool, context({ elapsedSec: 100 + frame / 60 }))
      if (pool.hitFlashTimer[lit.index] > 0) white += 1
    }
    expect(white).toBeGreaterThan(0)
    expect(white / 180).toBeLessThan(0.4)

    const walk = (slowMs) => {
      const onePool = createEnemyEntityPool()
      const oneRuntime = createEnemySimulationRuntime()
      const one = spawn(onePool, 'E01', 8, 0, { spawnTimer: 300 })
      onePool.slowTimer[one.index] = slowMs
      for (let frame = 0; frame < 60; frame += 1) oneRuntime.step(onePool, context({ elapsedSec: 100 + frame / 60 }))
      return 8 - onePool.posX[one.index]
    }
    expect(walk(2000) / walk(0)).toBeCloseTo(0.5, 1)
    expect(walk(500) / walk(0)).toBeCloseTo(0.75, 1)
  })

  it('rebuilds when the grid belongs to another pool or another bounds size', () => {
    const firstPool = createEnemyEntityPool()
    const secondPool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    spawn(firstPool, 'E01', 5, 0, { spawnTimer: 300 })
    spawn(secondPool, 'E01', 5, 0, { spawnTimer: 300 })

    runtime.grid.rebuild(firstPool, 18, 18)
    expect(runtime.grid.isCurrentFor(firstPool, 18, 18)).toBe(true)
    expect(runtime.grid.isCurrentFor(firstPool, 20, 18)).toBe(false)
    expect(runtime.grid.isCurrentFor(secondPool, 18, 18)).toBe(false)
  })
})

function context(overrides = {}) {
  return { delta: 1 / 60, playerX: 0, playerZ: 0, halfX: 12, halfZ: 12, elapsedSec: 100, ...overrides }
}

const POOL_TYPED_ARRAY_KEYS = [
  'active', 'generation', 'type', 'posX', 'posY', 'posZ', 'velX', 'velZ', 'hp', 'maxHp', 'yaw', 'visualScale',
  'phase', 'state', 'spawnTimer', 'stateTimer', 'attackCooldown', 'hitCooldown', 'lifetime', 'knockbackX',
  'knockbackY', 'knockbackZ', 'knockbackTimer', 'hitFlashTimer', 'runDirX', 'runDirZ', 'lastContactX',
  'lastContactY', 'lastContactZ', 'lastContactTime', 'stuckMs', 'detourMs', 'detourSign', 'lastSafeX', 'lastSafeZ', 'homeX', 'homeZ',
]

function snapshotPoolTypedArrays(pool) {
  return Object.fromEntries(POOL_TYPED_ARRAY_KEYS.map((key) => [key, Array.from(pool[key])]))
}

function snapshotGrid(grid) {
  return {
    head: Array.from(grid.head),
    next: Array.from(grid.next),
    overflowNext: Array.from(grid.overflowNext),
    cellX: Array.from(grid.cellX),
    cellZ: Array.from(grid.cellZ),
    overflow: Array.from(grid.overflow),
    cellsX: grid.cellsX,
    cellsZ: grid.cellsZ,
    halfX: grid.halfX,
    halfZ: grid.halfZ,
    activeCount: grid.activeCount,
    highestActive: grid.highestActive,
    poolSpatialRevision: grid.poolSpatialRevision,
    comparisonCount: grid.comparisonCount,
    targetComparisonCount: grid.targetComparisonCount,
    targetOrderingComparisonCount: grid.targetOrderingComparisonCount,
  }
}

function drainEventSnapshots(runtime) {
  const event = {}
  const events = []
  while (runtime.events.drainInto(event)) events.push({ ...event })
  return events
}

function countGridRebuilds(runtime) {
  const rebuild = runtime.grid.rebuild.bind(runtime.grid)
  let count = 0
  runtime.grid.rebuild = (...args) => {
    count += 1
    return rebuild(...args)
  }
  return () => count
}

describe('EnemySimulation cached start grid rebuild', () => {
  it('keeps the former twice-per-step simulation state across external spatial changes', () => {
    const optimizedPool = createEnemyEntityPool()
    const referencePool = createEnemyEntityPool()
    const optimized = createEnemySimulationRuntime()
    const reference = createEnemySimulationRuntime()
    const optimizedRebuilds = countGridRebuilds(optimized)
    const referenceRebuilds = countGridRebuilds(reference)
    const types = ['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'RZL', 'RZC', 'RZT', 'RZG', 'E07']
    const optimizedHandles = []
    const referenceHandles = []
    for (let index = 0; index < 150; index += 1) {
      const type = types[index % types.length]
      const x = -10 + (index % 25) * 0.8
      const z = -6 + Math.floor(index / 25) * 2
      const overrides = { spawnTimer: type === 'E04' ? 900 : 300, runDirX: 1, runDirZ: index & 1 ? 0.5 : -0.5 }
      optimizedHandles.push(spawn(optimizedPool, type, x, z, overrides))
      referenceHandles.push(spawn(referencePool, type, x, z, overrides))
    }

    for (let frame = 0; frame < 8; frame += 1) {
      const stepContext = context({
        elapsedSec: 100 + frame / 60,
        halfX: frame < 6 ? 12 : 9,
        halfZ: frame < 6 ? 12 : 10,
        activeProjectileCount: frame === 0 ? 0 : 2,
      })
      // Clearing only the cached owner makes the reference execute the pre-change
      // unconditional start rebuild, while preserving the same pool input.
      reference.grid.pool = null
      expect(optimized.step(optimizedPool, stepContext)).toBe(true)
      expect(reference.step(referencePool, stepContext)).toBe(true)
      expect(snapshotPoolTypedArrays(optimizedPool)).toEqual(snapshotPoolTypedArrays(referencePool))
      expect(snapshotGrid(optimized.grid)).toEqual(snapshotGrid(reference.grid))
      expect(drainEventSnapshots(optimized)).toEqual(drainEventSnapshots(reference))

      if (frame === 1) {
        expect(optimizedPool.setPosition(optimizedHandles[0], 4.5, 0, -0.5)).toBe(true)
        expect(referencePool.setPosition(referenceHandles[0], 4.5, 0, -0.5)).toBe(true)
      }
      if (frame === 3) {
        expect(optimizedPool.despawn(optimizedHandles[0])).toBe(true)
        expect(referencePool.despawn(referenceHandles[0])).toBe(true)
      }
      if (frame === 4) {
        expect(spawn(optimizedPool, 'E06', 4, -2, { spawnTimer: 300 })).not.toBeNull()
        expect(spawn(referencePool, 'E06', 4, -2, { spawnTimer: 300 })).not.toBeNull()
      }
    }

    // Initial build, three external spatial revisions, and one bounds change
    // require four extra start rebuilds; every other step reuses its final grid.
    expect(optimizedRebuilds()).toBe(13)
    expect(referenceRebuilds()).toBe(16)
  })

  it('uses N + 1 rebuilds for N unchanged fixed steps instead of 2N', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const rebuilds = countGridRebuilds(runtime)
    spawn(pool, 'E01', 5, 0, { spawnTimer: 300 })

    for (let frame = 0; frame < 8; frame += 1) runtime.step(pool, context({ elapsedSec: 100 + frame / 60 }))

    expect(rebuilds()).toBe(9)
  })

  it('resets query counters at the same step boundary without rebuilding a current grid', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const rebuilds = countGridRebuilds(runtime)
    spawn(pool, 'E01', 5, 0, { spawnTimer: 300 })
    runtime.step(pool, context())
    runtime.grid.comparisonCount = 17
    runtime.grid.targetComparisonCount = 19
    runtime.grid.targetOrderingComparisonCount = 23

    runtime.step(pool, context())

    expect(rebuilds()).toBe(3)
    expect(runtime.grid.targetComparisonCount).toBe(0)
    expect(runtime.grid.targetOrderingComparisonCount).toBe(0)
  })

  it('rebuilds at the next step when the runtime receives a replacement pool', () => {
    const firstPool = createEnemyEntityPool()
    const replacementPool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const rebuilds = countGridRebuilds(runtime)
    spawn(firstPool, 'E01', 5, 0, { spawnTimer: 300 })
    spawn(replacementPool, 'E01', 5, 0, { spawnTimer: 300 })

    runtime.step(firstPool, context())
    runtime.step(replacementPool, context())

    expect(rebuilds()).toBe(4)
    expect(runtime.grid.isCurrentFor(replacementPool, 18, 18)).toBe(true)
  })
})

describe('EnemySimulation obstacle slide reuse', () => {
  it('reduces clear-path obstacle x reads from 7 to 6', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    let obstacleXReads = 0
    const obstacle = { z: -5, halfX: 0.5, halfZ: 0.5 }
    Object.defineProperty(obstacle, 'x', {
      enumerable: true,
      get: () => {
        obstacleXReads += 1
        return -5
      },
    })
    spawn(pool, 'E01', 5, 0, { spawnTimer: 300 })

    expect(runtime.step(pool, context({ obstacles: [obstacle], obstacleCount: 1 }))).toBe(true)

    // Four bounded placement-local checks, one placement-final check, and one
    // successful movement check remain. The old caller made a seventh read.
    expect(obstacleXReads).toBe(6)
    expect(collidesEnemyObstacle(pool.posX[0], pool.posZ[0], enemyCollisionRadius(1), [obstacle], 1)).toBe(false)
  })

  it('retains clear, blocked, slide, and initially-embedded movement outcomes', () => {
    const clear = { x: 0, z: 0, blocked: 0 }
    expect(moveEnemyWithObstacleSlideInto(clear, -2, 0, 1, 0, 1 / 60, 0.2, [{ x: 4, z: 4, halfX: 0.5, halfZ: 0.5 }], 1, 6, 6)).toBe(true)
    expect(clear.blocked).toBe(0)

    const blocked = { x: 0, z: 0, blocked: 0 }
    const enclosure = [{ x: 0, z: 0, halfX: 10, halfZ: 10 }]
    expect(moveEnemyWithObstacleSlideInto(blocked, 0, 0, 1, 0, 1 / 60, 0.2, enclosure, 1, 20, 20)).toBe(false)
    expect(blocked).toEqual({ x: 0, z: 0, blocked: 1 })

    const slide = { x: 0, z: 0, blocked: 0 }
    const wall = [{ x: 0, z: 0, halfX: 0.2, halfZ: 2 }]
    expect(moveEnemyWithObstacleSlideInto(slide, -0.6, -1, 1, 1, 1, 0.2, wall, 1, 2, 2)).toBe(true)
    expect(slide.blocked).toBe(1)
    expect(collidesEnemyObstacle(slide.x, slide.z, 0.2, wall, 1)).toBe(false)

    const embeddedPool = createEnemyEntityPool()
    const embeddedRuntime = createEnemySimulationRuntime()
    const embeddedObstacle = [{ x: 0, z: 0, halfX: 0.5, halfZ: 0.5 }]
    const embedded = spawn(embeddedPool, 'E01', 0, 0, { spawnTimer: 300 })
    expect(embeddedRuntime.step(embeddedPool, context({ obstacles: embeddedObstacle, obstacleCount: 1 }))).toBe(true)
    expect(collidesEnemyObstacle(embeddedPool.posX[embedded.index], embeddedPool.posZ[embedded.index], enemyCollisionRadius(1), embeddedObstacle, 1)).toBe(false)
  })
})

function simulateChaseAtHz(hz, seconds = 6) {
  const pool = createEnemyEntityPool()
  const runtime = createEnemySimulationRuntime()
  const handle = spawn(pool, 'E01', 6, 0, { spawnTimer: 300 })
  const clock = createGameplayFixedStepClock()
  let elapsedSec = 0
  for (let frame = 0; frame < hz * seconds; frame += 1) {
    runGameplayFixedSteps(clock, 1 / hz, (delta) => {
      elapsedSec += delta
      runtime.step(pool, context({ delta, elapsedSec }))
    })
  }
  return { elapsedSec, x: pool.posX[handle.index], z: pool.posZ[handle.index], attackCooldown: pool.attackCooldown[handle.index] }
}

describe('EnemySimulation fixed gameplay clock', () => {
  it('consumes the same movement and timer steps at 15/30/60/120 Hz', () => {
    const baseline = simulateChaseAtHz(60)
    for (const hz of [15, 30, 60, 120]) {
      const result = simulateChaseAtHz(hz)
      expect(result.elapsedSec).toBeCloseTo(baseline.elapsedSec, 6)
      expect(result.x).toBeCloseTo(baseline.x, 5)
      expect(result.z).toBeCloseTo(baseline.z, 5)
      expect(result.attackCooldown).toBeCloseTo(baseline.attackCooldown, 5)
    }
  })
})

describe('EnemySimulation knockback facing', () => {
  it('preserves pre-hit facing and knockback movement through the final sight-blocked frame, then resumes chase facing', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const target = spawn(pool, 'E01', 5, 0, { spawnTimer: 300 })
    const sightBlocked = new Uint8Array(MAX_ENEMIES)

    runtime.step(pool, context())
    const preHitYaw = pool.yaw[target.index]
    const preHitX = pool.posX[target.index]
    expect(runtime.applyHit(pool, target, 1, 3.5, 0, 1)).toBe(true)
    sightBlocked[target.index] = 1

    runtime.step(pool, context({ sightBlocked }))

    expect(pool.hitFlashTimer[target.index]).toBeGreaterThan(0)
    expect(pool.knockbackTimer[target.index]).toBe(0)
    expect(pool.velX[target.index]).toBeCloseTo(3.5, 6)
    expect(pool.posX[target.index]).toBeGreaterThan(preHitX)
    expect(pool.yaw[target.index]).toBeCloseTo(preHitYaw, 6)

    runtime.step(pool, context({ playerX: pool.posX[target.index], playerZ: 10 }))
    expect(pool.velZ[target.index]).toBeGreaterThan(0)
    expect(pool.yaw[target.index]).toBeCloseTo(Math.atan2(pool.velX[target.index], pool.velZ[target.index]), 6)
    expect(pool.yaw[target.index]).not.toBeCloseTo(preHitYaw, 6)
  })

  it('preserves facing and knockback movement while a detour is pending', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const target = spawn(pool, 'E01', 5, 0, { spawnTimer: 300 })

    runtime.step(pool, context())
    const preHitYaw = pool.yaw[target.index]
    const preHitX = pool.posX[target.index]
    pool.detourMs[target.index] = 420
    pool.detourSign[target.index] = 1
    expect(runtime.applyHit(pool, target, 1, 3.5, 0, 100)).toBe(true)

    runtime.step(pool, context())

    expect(pool.velX[target.index]).toBeCloseTo(3.5, 6)
    expect(pool.velZ[target.index]).toBeCloseTo(0, 6)
    expect(pool.posX[target.index]).toBeGreaterThan(preHitX)
    expect(pool.yaw[target.index]).toBeCloseTo(preHitYaw, 6)
  })
})

// E103 커피 버프(×1.35)는 일반 걸음에만 곱한다. 예고된 공격 이동(돌진·왕복 대시·런지)에 곱하면
// 그려진 예고선 너머까지 닿는다(불변식: 공격은 예고 밖으로 나가지 않는다). 2026-11-15 balanceqa 지적:
// E75 2.52u → 3.40u(예고 2.6u), E05 2.04u → 2.75u.
describe('E103 버프는 예고된 공격 이동을 늘리지 않는다', () => {
  // 공격 상태에 들어간 순간의 자리·확정 방향 기준으로, 공격 상태 동안 방향축으로 나아간 최대 거리.
  function attackReach(id, startX, isAttack, buffed) {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const handle = spawn(pool, id, startX, 0, { hp: 1e9, maxHp: 1e9, spawnTimer: 300 })
    const i = handle.index
    let start = null
    let reach = 0
    for (let frame = 0; frame < 60 * 30; frame += 1) {
      if (buffed) {
        runtime.novel2._claimSlot(pool, i)
        runtime.novel2.buffMs[i] = 5000
      }
      const wasAttack = isAttack(pool.state[i])
      runtime.step(pool, context())
      const nowAttack = isAttack(pool.state[i])
      if (nowAttack && !wasAttack && !start) start = { x: pool.posX[i] - pool.velX[i] / 60, z: pool.posZ[i] - pool.velZ[i] / 60, dx: pool.runDirX[i], dz: pool.runDirZ[i] }
      if (start && nowAttack) reach = Math.max(reach, (pool.posX[i] - start.x) * start.dx + (pool.posZ[i] - start.z) * start.dz)
      if (start && !nowAttack) break
    }
    expect(start, `${id} attack started`).not.toBeNull()
    if (buffed) expect(runtime.novel2.speedMultiplier(i)).toBe(E103_COFFEE.buffSpeedMul)
    return reach
  }

  const CASES = [
    // [id, 시작 x, 공격 상태 판정, 그려진 예고 길이(u) — 없으면 null]
    ['E05', 4.4, (s) => s === ENEMY_STATE_CHARGE, null],
    ['E75', -2.8, (s) => s === PZ_STATE.FIRE, PROJECTILE_ZOMBIE_BEHAVIORS[ENEMY_TYPE_CODES.E75].decalSize],
    ['E76', -3.5, (s) => s === PZ_STATE.FIRE, null],
    ['E96', -4, (s) => s === N2_STATE_ATTACK, null],
  ]

  it.each(CASES)('%s: 버프 받은 공격 거리 ≤ 버프 없는 공격 거리(그리고 예고 길이)', (id, startX, isAttack, telegraph) => {
    const plain = attackReach(id, startX, isAttack, false)
    const buffed = attackReach(id, startX, isAttack, true)
    expect(plain).toBeGreaterThan(0.5)
    expect(buffed).toBeLessThanOrEqual(plain + 1e-4)
    if (telegraph != null) expect(buffed).toBeLessThanOrEqual(telegraph + 1e-4)
  })

  it('일반 걸음에는 여전히 ×1.35가 붙는다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const handle = spawn(pool, 'E01', 6, 0, { spawnTimer: 300 })
    runtime.novel2._claimSlot(pool, handle.index)
    runtime.novel2.buffMs[handle.index] = 5000
    runtime.step(pool, context())
    expect(Math.hypot(pool.velX[handle.index], pool.velZ[handle.index]))
      .toBeCloseTo(ENEMY_RUNTIME_SPEED[ENEMY_TYPE_CODES.E01] * E103_COFFEE.buffSpeedMul, 5)
  })
})

describe('enemySimulation 순수 일반 적 런타임', () => {
  it('3분 soak에서도 200 슬롯/프록시/typed-array 불변식을 유지한다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    for (let index = 0; index < MAX_ENEMIES; index += 1) {
      expect(pool.spawn({
        type: 'E01', x: -10 + (index % 20), y: 0, z: -10 + Math.floor(index / 20),
        hp: 8, maxHp: 8, visualScale: 1,
      })).not.toBeNull()
    }
    const scratch = {}
    for (let frame = 0; frame < 10_800; frame += 1) {
      expect(runtime.step(pool, context({ playerX: 11, playerZ: 11 }))).toBe(true)
      while (runtime.events.drainInto(scratch)) {}
      if ((frame & 255) === 0) {
        expect(pool.activeCount).toBe(MAX_ENEMIES)
        expect(pool.liveProxyCount).toBe(MAX_ENEMIES)
        expect(pool.validateInvariants({ halfX: 12, halfZ: 12 })).toBe(true)
      }
    }
    expect(pool.activeCount).toBe(MAX_ENEMIES)
    expect(pool.liveProxyCount).toBe(MAX_ENEMIES)
    expect(pool.validateInvariants({ halfX: 12, halfZ: 12 })).toBe(true)
  })

  it('E01/E02/E03/E06은 기존 수치로 추격하고 contact 거리에서는 멈춘다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const cases = [['E01', 0.5225], ['E02', 0.4235], ['E03', 1.21], ['E06', 0.66]]
    for (let i = 0; i < cases.length; i += 1) {
      const handle = spawn(pool, cases[i][0], -5, i, { spawnTimer: 300 })
      runtime.step(pool, context({ playerZ: i }))
      expect(pool.velX[handle.index]).toBeCloseTo(cases[i][1], 5)
    }
    const contact = spawn(pool, 'E01', 0.1, 0, { spawnTimer: 300 })
    runtime.step(pool, context())
    expect(pool.velX[contact.index]).toBe(0)
    expect(pool.velZ[contact.index]).toBe(0)
  })

  it('spawn reveal 300ms 동안 이동·contact·발사를 모두 막는다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const handle = spawn(pool, 'E01', 0.1, 0)
    let contacts = 0
    runtime.step(pool, context({ onContact: () => { contacts += 1 } }))
    expect(pool.phase[handle.index]).toBe(ENEMY_PHASE_REVEAL)
    expect(pool.posX[handle.index]).toBeCloseTo(0.1, 6)
    expect(contacts).toBe(0)
    pool.spawnTimer[handle.index] = 300
    runtime.step(pool, context({ onContact: () => { contacts += 1 } }))
    expect(pool.phase[handle.index]).toBe(ENEMY_PHASE_ACTIVE)
    expect(contacts).toBe(1)
  })

  it('reveal 중에도 legacy/direct invalid spawn을 첫 step에 boundary-aware MTV로 탈출시킨다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const obstacles = [
      { x: 1.22, z: 0, halfX: 0.42, halfZ: 1.7 },
      { x: 0.18, z: 0, halfX: 0.42, halfZ: 0.42 },
    ]
    const handle = spawn(pool, 'E01', 1.2, 0, { spawnTimer: 0 })
    runtime.step(pool, context({ halfX: 2, halfZ: 2, obstacles, obstacleCount: obstacles.length }))
    expect(pool.phase[handle.index]).toBe(ENEMY_PHASE_REVEAL)
    expect(pool.velX[handle.index]).toBe(0)
    expect(pool.velZ[handle.index]).toBe(0)
    expect(collidesEnemyObstacle(pool.posX[handle.index], pool.posZ[handle.index], enemyCollisionRadius(1), obstacles, obstacles.length)).toBe(false)
  })

  it('contact damage는 500ms cadence이며 scalar callback과 event를 남긴다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    spawn(pool, 'E06', 0.1, 0, { spawnTimer: 300 })
    let calls = 0
    runtime.step(pool, context({ onContact: (_index, _generation, _x, _y, _z, damage) => { calls += damage } }))
    for (let i = 0; i < 20; i += 1) runtime.step(pool, context())
    expect(calls).toBe(20)
    const event = {}
    expect(runtime.events.drainInto(event)).toBe(true)
    expect(event.type).toBe(ENEMY_EVENT_CONTACT)
    expect(event.value).toBe(20)
    for (let i = 0; i < 11; i += 1) runtime.step(pool, context({ onContact: (_a, _b, _c, _d, _e, damage) => { calls += damage } }))
    expect(calls).toBe(40)
    expect(ENEMY_CONTACT_COOLDOWN_MS).toBe(500)
  })

  // E07 웃는얼굴 좀비는 몸통만 별도 레이어에서 그리고 시뮬레이션은 이 정본을 그대로 탄다.
  // isMelee()에 15를 빠뜨리면 "닿아도 아무 일이 없는 좀비"가 되므로 접촉까지 못박는다.
  it('E07은 E01의 2배 속도로 추격하고 2배 damage로 접촉한다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    expect(ENEMY_RUNTIME_SPEED[15]).toBe(Math.fround(ENEMY_RUNTIME_SPEED[1] * 2))

    const chaser = spawn(pool, 'E07', 6, 0, { spawnTimer: 300 })
    runtime.step(pool, context())
    // 플레이어(0,0)를 향해 -x로 접근한다.
    expect(pool.posX[chaser.index]).toBeLessThan(6)
    expect(pool.velX[chaser.index]).toBeCloseTo(-ENEMY_RUNTIME_SPEED[15], 6)

    const contactPool = createEnemyEntityPool()
    const contactRuntime = createEnemySimulationRuntime()
    spawn(contactPool, 'E07', 0.1, 0, { spawnTimer: 300 })
    let damage = 0
    contactRuntime.step(contactPool, context({ onContact: (_i, _g, _x, _y, _z, value) => { damage += value } }))
    expect(damage).toBe(16)
  })

  it('E08 코인 몬스터는 원거리에서 홈 영역을 배회하고 기본 추격으로 붙지 않는다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const coin = spawn(pool, 'E08', 6, 0, { spawnTimer: 300 })
    for (let frame = 0; frame < 120; frame += 1) runtime.step(pool, context({ playerX: 0, playerZ: 0, elapsedSec: 100 + frame / 60 }))
    expect(pool.state[coin.index]).toBe(ENEMY_STATE_COIN_LURE)
    expect(pool.posX[coin.index]).toBeGreaterThan(4.4)
    expect(Math.hypot(pool.posX[coin.index] - 6, pool.posZ[coin.index])).toBeLessThanOrEqual(1.9)
  })

  it('E08 코인 몬스터는 감지되면 플레이어에게서 도망치며 접촉 피해를 주지 않는다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const coin = spawn(pool, 'E08', 2, 0, { spawnTimer: 300 })
    let damage = 0
    runtime.step(pool, context({ playerX: 0, playerZ: 0, elapsedSec: 100, onContact: (_i, _g, _x, _y, _z, value) => { damage += value } }))
    expect(pool.state[coin.index]).toBe(ENEMY_STATE_COIN_FLEE)
    expect(pool.velX[coin.index]).toBeGreaterThan(0)
    expect(pool.posX[coin.index]).toBeGreaterThan(2)

    const contactPool = createEnemyEntityPool()
    const contactRuntime = createEnemySimulationRuntime()
    spawn(contactPool, 'E08', 0.1, 0, { spawnTimer: 300 })
    contactRuntime.step(contactPool, context({ onContact: (_i, _g, _x, _y, _z, value) => { damage += value } }))
    expect(damage).toBe(0)
  })

  it('E04는 동일 3구간 이동과 intro/age/cap/boss/cooldown 발사 gate를 지킨다', () => {
    const velocity = { x: 0, z: 0 }
    expect(resolveRangedEnemyVelocityRaw(velocity, 1, 0, 3).x).toBe(-0.495)
    expect(Math.abs(resolveRangedEnemyVelocityRaw(velocity, 1, 0, 3).z)).toBe(0)
    expect(resolveRangedEnemyVelocityRaw(velocity, 1, 0, 6)).toMatchObject({ x: 0.495, z: 0 })
    // 스트레이프 = speed × 0.75. 0.495 × 0.75는 배정도에서 0.37124999999999997이라 근사 비교한다.
    const strafe = resolveRangedEnemyVelocityRaw(velocity, 1, 0, 4, -1)
    expect(strafe.x).toBe(0)
    expect(strafe.z).toBeCloseTo(-0.37125, 10)

    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const handle = spawn(pool, 'E04', 5, 0, { spawnTimer: 900 })
    let fired = 0
    const fire = () => { fired += 1 }
    runtime.step(pool, context({ elapsedSec: 71, onRangedFire: fire }))
    runtime.step(pool, context({ elapsedSec: 72, activeProjectileCount: 6, onRangedFire: fire }))
    runtime.step(pool, context({ elapsedSec: 72, bossPressure: true, onRangedFire: fire }))
    runtime.step(pool, context({ elapsedSec: 72, onRangedFire: fire }))
    expect(fired).toBe(1)
    expect(pool.attackCooldown[handle.index]).toBeGreaterThan(E04_FIRE_COOLDOWN_MS - 20)
    runtime.step(pool, context({ elapsedSec: 72, onRangedFire: fire }))
    expect(fired).toBe(1)
    const event = {}
    while (runtime.events.drainInto(event) && event.type !== ENEMY_EVENT_RANGED_FIRE) {}
    expect(event.type).toBe(ENEMY_EVENT_RANGED_FIRE)
  })

  it('같은 frame E04 여러 마리도 step-local projectile cap 6을 넘지 않는다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    for (let index = 0; index < 7; index += 1) spawn(pool, 'E04', 5, index * 0.01, { spawnTimer: 900 })
    let fires = 0
    runtime.step(pool, context({ onRangedFire: () => { fires += 1 } }))
    expect(fires).toBe(6)
    expect(runtime.events.count).toBe(6)
  })

  it('E05는 chase → warn → charge → stun → chase 상태와 수치를 따른다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const handle = spawn(pool, 'E05', 4, 0, { spawnTimer: 300 })
    runtime.step(pool, context())
    expect(pool.state[handle.index]).toBe(ENEMY_STATE_WARN)
    for (let frame = 0; frame < 44; frame += 1) runtime.step(pool, context())
    expect(pool.state[handle.index]).toBe(ENEMY_STATE_CHARGE)
    expect(Math.hypot(pool.velX[handle.index], pool.velZ[handle.index])).toBeCloseTo(1.7, 4)
    runtime.step(pool, context({ playerX: pool.posX[handle.index], playerZ: pool.posZ[handle.index] }))
    expect(pool.state[handle.index]).toBe(ENEMY_STATE_STUN)
    for (let frame = 0; frame < 62; frame += 1) runtime.step(pool, context({ playerX: 10, playerZ: 0 }))
    expect(pool.state[handle.index]).toBe(ENEMY_STATE_CHASE)
  })

  it('RZL/RZC는 저장된 normalized runDir로 달리고 경계 +6 밖에서는 no-reward despawn한다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const leader = spawn(pool, 'RZL', 6.98, 0, { spawnTimer: 300, runDirX: 10, runDirZ: 0 })
    const crew = spawn(pool, 'RZC', -4, 0, { spawnTimer: 300, runDirX: 0, runDirZ: -5 })
    runtime.step(pool, context({ halfX: 1, halfZ: 1 }))
    expect(pool.get(leader)).toBeNull()
    expect(pool.velZ[crew.index]).toBeCloseTo(-1.3189, 4)
    const event = {}
    while (runtime.events.drainInto(event) && event.type !== ENEMY_EVENT_DESPAWN) {}
    expect(event.type).toBe(ENEMY_EVENT_DESPAWN)
    expect(event.value).toBe(0)
  })

  it('AABB 장애물에서 축별 slide하고 일반 적은 stage bounds 안에 clamp된다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const handle = spawn(pool, 'E01', -1, -1, { spawnTimer: 300 })
    const obstacles = [{ x: 0, z: 0, halfX: 0.2, halfZ: 2 }]
    for (let frame = 0; frame < 80; frame += 1) runtime.step(pool, context({ playerX: 2, playerZ: 2, obstacles, obstacleCount: 1, halfX: 2, halfZ: 2 }))
    expect(pool.posX[handle.index]).toBeLessThanOrEqual(-0.4)
    expect(pool.posZ[handle.index]).toBeGreaterThan(-1)
    expect(Math.abs(pool.posX[handle.index])).toBeLessThanOrEqual(2)
  })

  it('타입 반경으로 스폰 직후 obstacle 내부를 한 bounded step 안에 MTV 탈출시킨다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const obstacle = [{ x: 0, z: 0, halfX: 0.5, halfZ: 0.5 }]
    const handle = spawn(pool, 'E06', 0, 0, { spawnTimer: 300 })
    runtime.step(pool, context({ playerX: 4, playerZ: 0, halfX: 4, halfZ: 4, obstacles: obstacle, obstacleCount: 1 }))
    expect(enemyCollisionRadius(6)).toBeCloseTo(0.28 * 1.6 * (4 / 3), 6)
    expect(collidesEnemyObstacle(pool.posX[handle.index], pool.posZ[handle.index], enemyCollisionRadius(6), obstacle, 1)).toBe(false)
    expect(pool.validateInvariants({ halfX: 4, halfZ: 4 })).toBe(true)
  })

  it('모서리 full-block에서도 tangent slide로 다시 움직이고 0.5초 stuck 뒤 결정론적 우회를 쓴다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const obstacles = [{ x: 0, z: 0, halfX: 0.75, halfZ: 0.75 }]
    const handle = spawn(pool, 'E01', -1.2, -1.2, { spawnTimer: 300 })
    for (let frame = 0; frame < 90; frame += 1) runtime.step(pool, context({ playerX: 3, playerZ: 3, halfX: 4, halfZ: 4, obstacles, obstacleCount: 1 }))
    expect(collidesEnemyObstacle(pool.posX[handle.index], pool.posZ[handle.index], enemyCollisionRadius(1), obstacles, 1)).toBe(false)
    expect(Math.hypot(pool.posX[handle.index] + 1.2, pool.posZ[handle.index] + 1.2)).toBeGreaterThan(0.08)
    expect(pool.stuckMs[handle.index]).toBeLessThan(500)
  })

  it('축·양접선이 모두 막힌 enclosure는 1.2초 stuck 뒤 원점 밖 전역 안전 위치로 회복한다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    // E01 확장 반경(약 0.373) 사이에 원점만 남긴 아주 작은 cavity.
    // 1/30 이동(약 0.0158)은 X/Z 축과 양접선 어느 쪽도 통과하지 못한다.
    const obstacles = [
      { x: -0.39, z: 0, halfX: 0.01, halfZ: 1 }, { x: 0.39, z: 0, halfX: 0.01, halfZ: 1 },
      { x: 0, z: -0.39, halfX: 1, halfZ: 0.01 }, { x: 0, z: 0.39, halfX: 1, halfZ: 0.01 },
    ]
    const handle = spawn(pool, 'E01', 0, 0, { spawnTimer: 300 })
    expect(collidesEnemyObstacle(0, 0, enemyCollisionRadius(1), obstacles, obstacles.length)).toBe(false)
    let maxObservedStuck = 0
    let sawDetour = false
    let sawGlobalJump = false
    let previousX = 0
    let previousZ = 0
    for (let frame = 0; frame < 80; frame += 1) {
      runtime.step(pool, context({ delta: 1 / 30, playerX: 10, playerZ: 10, halfX: 12, halfZ: 12, obstacles, obstacleCount: obstacles.length }))
      maxObservedStuck = Math.max(maxObservedStuck, pool.stuckMs[handle.index])
      sawDetour ||= pool.detourMs[handle.index] > 0
      const jumpX = pool.posX[handle.index] - previousX
      const jumpZ = pool.posZ[handle.index] - previousZ
      if (jumpX * jumpX + jumpZ * jumpZ > 4.5 * 4.5) sawGlobalJump = true
      previousX = pool.posX[handle.index]
      previousZ = pool.posZ[handle.index]
    }
    expect(maxObservedStuck).toBeGreaterThanOrEqual(ENEMY_STUCK_RECOVERY_MS - (1000 / 30) - 1)
    expect(sawDetour).toBe(true)
    expect(sawGlobalJump).toBe(true)
    expect(Math.hypot(pool.posX[handle.index], pool.posZ[handle.index])).toBeGreaterThan(4.5)
    expect(collidesEnemyObstacle(pool.posX[handle.index], pool.posZ[handle.index], enemyCollisionRadius(1), obstacles, obstacles.length)).toBe(false)
    expect(pool.stuckMs[handle.index]).toBeLessThan(ENEMY_STUCK_DETOUR_MS)
  })

  it('13 RZ crew는 obstacle을 우회한 뒤 +6 경계에서 전부 despawn한다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const obstacles = [{ x: 0, z: 0, halfX: 1.1, halfZ: 1.1 }]
    for (let index = 0; index < 13; index += 1) {
      spawn(pool, index === 0 ? 'RZL' : 'RZC', -3.2 - index * 0.12, -3.2 - index * 0.12, { spawnTimer: 300, runDirX: 1, runDirZ: 1 })
    }
    // 2026-11-22: 크루 속도 ×0.55 → 같은 거리를 지나려면 프레임이 더 필요하다(600 → 1200).
    for (let frame = 0; frame < 1200; frame += 1) runtime.step(pool, context({ playerX: 0, playerZ: 0, halfX: 3, halfZ: 3, obstacles, obstacleCount: 1 }))
    expect(pool.activeCount).toBe(0)
    expect(pool.validateInvariants()).toBe(true)
  })

  // 2026-11-22: 스3 크루가 위→아래 직진으로 바뀌며 중앙선 골대 정면에 박혀 남았다(balanceqa) → RZL/RZC도 소품을 통과한다.
  it('RZL/RZC는 소품 앞에서 우회하지 않고 같은 normalized runDir로 곧장 통과한다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const leader = spawn(pool, 'RZL', 0, -3, { spawnTimer: 300, runDirX: 0, runDirZ: 1 })
    const crew = spawn(pool, 'RZC', 0, -3.9, { spawnTimer: 300, runDirX: 0, runDirZ: 1 })
    const obstacles = [{ x: 0, z: 0, halfX: 1.1, halfZ: 1.1 }]
    expect(ignoresObstacles(7)).toBe(true)
    expect(ignoresObstacles(8)).toBe(true)
    let sawInsideProp = false
    for (let frame = 0; frame < 220; frame += 1) {
      runtime.step(pool, context({ halfX: 8, halfZ: 8, obstacles, obstacleCount: 1 }))
      expect(pool.posX[leader.index]).toBeCloseTo(0, 6)
      expect(pool.posX[crew.index]).toBeCloseTo(0, 6)
      if (collidesEnemyObstacle(pool.posX[leader.index], pool.posZ[leader.index], enemyCollisionRadius(7), obstacles, 1)) sawInsideProp = true
    }
    expect(sawInsideProp).toBe(true)
    expect(pool.posZ[leader.index]).toBeGreaterThan(1.1)
    expect(pool.velX[leader.index]).toBeCloseTo(0, 6)
    expect(pool.velZ[leader.index]).toBeCloseTo(1.48225, 4)
  })

  it('200 mixed + props 10,800 frame soak은 obstacle overlap/NaN/drop 없이 typed-array 정체성을 유지한다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const obstacles = [
      { x: -5, z: -5, halfX: 0.9, halfZ: 2.6 }, { x: 5, z: -5, halfX: 0.9, halfZ: 2.6 },
      { x: -5, z: 5, halfX: 0.9, halfZ: 2.6 }, { x: 5, z: 5, halfX: 0.9, halfZ: 2.6 },
    ]
    let normalCount = 0
    for (let index = 0; index < MAX_ENEMIES; index += 1) {
      const type = index % 13 === 0 ? 'RZL' : (index % 13 === 1 ? 'RZC' : (index % 5 === 0 ? 'E05' : 'E01'))
      if (type !== 'RZL' && type !== 'RZC') normalCount += 1
      const x = -14 + (index % 20) * 1.45
      const z = -14 + Math.floor(index / 20) * 2.8
      spawn(pool, type, x, z, { spawnTimer: 300, runDirX: 1, runDirZ: 1 })
    }
    const identities = [pool.stuckMs, pool.detourMs, pool.lastSafeX, runtime.grid.head, runtime.events.type]
    const event = {}
    for (let frame = 0; frame < 10_800; frame += 1) {
      runtime.step(pool, context({ playerX: 0, playerZ: 0, halfX: 18, halfZ: 18, obstacles, obstacleCount: obstacles.length }))
      while (runtime.events.drainInto(event)) {}
      if ((frame & 255) === 0) {
        for (let index = 0; index <= pool.highestActive; index += 1) {
          // 소품 통과 타입(RZL/RZC/RZT/RZG)은 설계상 소품 위를 지나가므로 겹침 검사에서 뺀다(gameplaySoak과 같은 정본 플래그).
          if (!pool.active[index] || ignoresObstacles(pool.type[index])) continue
          expect(collidesEnemyObstacle(pool.posX[index], pool.posZ[index], enemyCollisionRadius(pool.type[index]), obstacles, obstacles.length)).toBe(false)
        }
        expect(pool.validateInvariants({ halfX: 18, halfZ: 18, padding: 6 })).toBe(true)
      }
    }
    expect(pool.stuckMs).toBe(identities[0])
    expect(pool.detourMs).toBe(identities[1])
    expect(pool.lastSafeX).toBe(identities[2])
    expect(runtime.grid.head).toBe(identities[3])
    expect(runtime.events.type).toBe(identities[4])
    expect(runtime.events.dropped).toBe(0)
    let activeNormals = 0
    for (let index = 0; index <= pool.highestActive; index += 1) {
      if (pool.active[index] && pool.type[index] !== 7 && pool.type[index] !== 8) activeNormals += 1
    }
    expect(activeNormals).toBe(normalCount)
  })

  it('E01/E02/E06 collider 반경은 render visualScale과 무관하게 타입 정본으로 bounds·장애물을 막는다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const types = ['E01', 'E02', 'E06']
    const radii = [0.28 * 1 * (4 / 3), 0.28 * 1.4 * (4 / 3), 0.28 * 1.6 * (4 / 3)]
    const handles = types.map((type, index) => spawn(pool, type, -2.5, -0.8 + index * 0.8, { spawnTimer: 300, visualScale: 0.01 }))
    const obstacles = [{ x: 0, z: 0, halfX: 0.1, halfZ: 3 }]
    for (let frame = 0; frame < 180; frame += 1) runtime.step(pool, context({ playerX: 3, playerZ: 0, halfX: 3, halfZ: 4, obstacles, obstacleCount: 1 }))
    for (let index = 0; index < handles.length; index += 1) {
      expect(pool.posX[handles[index].index]).toBeLessThanOrEqual(-0.1 - radii[index] + 0.001)
      expect(pool.setPosition(handles[index], 10, pool.posY[handles[index].index], pool.posZ[handles[index].index])).toBe(true)
    }
    runtime.step(pool, context({ playerX: 10, halfX: 1, halfZ: 4 }))
    for (let index = 0; index < handles.length; index += 1) expect(pool.posX[handles[index].index]).toBeLessThanOrEqual(1 - radii[index] + 0.001)
  })

  it('고정 spatial grid는 200 active에서도 N²보다 적은 비교로 separation을 유지한다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    for (let index = 0; index < MAX_ENEMIES; index += 1) {
      spawn(pool, 'E01', -18 + (index % 20) * 1.7, -18 + Math.floor(index / 20) * 1.7, { spawnTimer: 300 })
    }
    runtime.step(pool, context({ halfX: 24, halfZ: 24, playerX: 20, playerZ: 20 }))
    expect(runtime.grid.comparisonCount).toBeLessThan((MAX_ENEMIES * MAX_ENEMIES) / 4)
    expect(pool.activeCount).toBe(MAX_ENEMIES)
    expect(pool.validateInvariants()).toBe(true)
  })

  it('완전히 같은 좌표의 separation은 양의 밀어냄을 적용해 finite 상태를 유지한다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const first = spawn(pool, 'E01', 2, 2, { spawnTimer: 300 })
    const second = spawn(pool, 'E01', 2, 2, { spawnTimer: 300 })
    runtime.step(pool, context({ playerX: 10, playerZ: 2 }))
    expect(Number.isFinite(pool.velX[first.index])).toBe(true)
    expect(Number.isFinite(pool.velX[second.index])).toBe(true)
    expect(pool.posX[first.index]).not.toBe(pool.posX[second.index])
  })

  it('NaN 슬롯은 fail-closed 격리하고 stale hit은 재타격/중복 death를 만들지 않는다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const invalid = spawn(pool, 'E01', 1, 1, { spawnTimer: 300 })
    pool.posX[invalid.index] = Number.NaN
    runtime.step(pool, context())
    expect(pool.get(invalid)).toBeNull()
    const event = {}
    expect(runtime.events.drainInto(event)).toBe(true)
    expect(event.type).toBe(ENEMY_EVENT_ERROR)

    const victim = spawn(pool, 'E01', 3, 0, { spawnTimer: 300, hp: 4, maxHp: 4 })
    expect(runtime.applyHit(pool, victim, 4, 1, 0, 100)).toBe(true)
    expect(pool.get(victim)).toBeNull()
    expect(runtime.applyHit(pool, victim, 4)).toBe(false)
    while (runtime.events.drainInto(event) && event.type !== ENEMY_EVENT_DEATH) {}
    expect(event.type).toBe(ENEMY_EVENT_DEATH)
  })

  it('event ring은 overflow에서 덮어쓰지 않고 dropped을 기록하며 drainInto는 무할당이다', () => {
    const queue = new EnemyEventQueue(2)
    expect(queue.push(1, 1, 1)).toBe(true)
    expect(queue.push(2, 2, 1)).toBe(true)
    expect(queue.push(3, 3, 1)).toBe(false)
    expect(queue.dropped).toBe(1)
    const out = {}
    expect(queue.drainInto(out)).toBe(true)
    expect(out.index).toBe(1)
    expect(queue.drainInto(out)).toBe(true)
    expect(out.index).toBe(2)
    expect(queue.drainInto(out)).toBe(false)
    expect(queue.push(1, 1, 1, 3.5e38)).toBe(false)
    expect(queue.count).toBe(0)
    expect(ENEMY_EVENT_CAPACITY).toBeGreaterThan(2)
  })

  it('event queue reset은 배열 정체성을 유지한 채 cursor·drop을 초기화한다', () => {
    const queue = new EnemyEventQueue(2)
    const arrays = [queue.type, queue.index, queue.generation, queue.x, queue.aux]
    queue.push(1, 1, 1)
    queue.push(2, 2, 1)
    queue.push(3, 3, 1)
    queue.reset()
    expect(queue.count).toBe(0)
    expect(queue.dropped).toBe(0)
    expect(queue.read).toBe(0)
    expect(queue.write).toBe(0)
    expect(queue.type).toBe(arrays[0])
    expect(queue.index).toBe(arrays[1])
    expect(queue.generation).toBe(arrays[2])
    expect(queue.x).toBe(arrays[3])
    expect(queue.aux).toBe(arrays[4])
    expect(queue.type.length).toBe(2)
  })

  it('runtime reset 뒤 grid/event 잔존 상태 없이 새 이벤트 순서로 동작한다', () => {
    const runtime = createEnemySimulationRuntime()
    const gridHead = runtime.grid.head
    const eventType = runtime.events.type
    runtime.events.push(9, 9, 1)
    runtime.grid.comparisonCount = 99
    runtime.reset()
    expect(runtime.events.count).toBe(0)
    expect(runtime.grid.comparisonCount).toBe(0)
    expect(runtime.grid.head).toBe(gridHead)
    expect(runtime.events.type).toBe(eventType)
    runtime.events.push(1, 2, 3)
    const out = {}
    expect(runtime.events.drainInto(out)).toBe(true)
    expect(out).toMatchObject({ type: 1, index: 2, generation: 3 })

    resetDefaultEnemySimulationRuntime()
    const pool = createEnemyEntityPool()
    spawn(pool, 'E01', 0.1, 0, { spawnTimer: 300 })
    stepEnemySimulation(pool, context())
    resetDefaultEnemySimulationRuntime()
  })

  it('사용하지 않는 보스 코드와 모든 사용 float 오염은 ERROR 격리하며 hit overflow는 거절한다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const boss = spawn(pool, 'B01', 1, 0, { spawnTimer: 300 })
    runtime.step(pool, context())
    expect(pool.get(boss)).toBeNull()
    const invalidTimer = spawn(pool, 'E01', 1, 0, { spawnTimer: 300 })
    pool.yaw[invalidTimer.index] = Number.NaN
    runtime.step(pool, context())
    expect(pool.get(invalidTimer)).toBeNull()
    const hitTarget = spawn(pool, 'E01', 1, 0, { spawnTimer: 300 })
    const hp = pool.hp[hitTarget.index]
    expect(runtime.applyHit(pool, hitTarget, 1, 3.5e38, 0, 1)).toBe(false)
    expect(pool.hp[hitTarget.index]).toBe(hp)
  })

  it('200 active 10,800프레임 soak에서 배열 길이·finite·generation/stale 안전성을 유지한다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const old = []
    for (let index = 0; index < MAX_ENEMIES; index += 1) old.push(spawn(pool, index % 6 === 4 ? 'E05' : 'E01', -35 + (index % 20) * 3, -35 + Math.floor(index / 20) * 3, { spawnTimer: 300 }))
    const lengths = [pool.active, pool.posX, runtime.grid.head, runtime.grid.next, runtime.events.type].map((item) => item.length)
    const frameContext = context({ delta: 1 / 60, halfX: 50, halfZ: 50, playerX: 40, playerZ: 40 })
    for (let frame = 0; frame < 10_800; frame += 1) {
      runtime.step(pool, frameContext)
      expect(pool.activeCount).toBeLessThanOrEqual(MAX_ENEMIES)
      expect(pool.validateInvariants()).toBe(true)
    }
    expect([pool.active, pool.posX, runtime.grid.head, runtime.grid.next, runtime.events.type].map((item) => item.length)).toEqual(lengths)
    expect(pool.get(old[0])).not.toBeNull()
  })

  it('keeps Stage 2 guard chase runtime speeds at the required half-speed values', () => {
    expect(ENEMY_RUNTIME_SPEED[13]).toBeCloseTo(1.4025, 6)
    expect(ENEMY_RUNTIME_SPEED[14]).toBeCloseTo(1.3475, 6)
    expect(ENEMY_RUNTIME_SPEED[7]).toBeCloseTo(1.48225, 6)
    expect(ENEMY_RUNTIME_SPEED[8]).toBeCloseTo(1.3189, 6)
  })

  it('lets only Stage 2 chase runners pass straight through props and despawn beyond the opposite boundary', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const obstacles = [{ x: 0, z: 0, halfX: 1.1, halfZ: 1.1 }]
    const fugitive = spawn(pool, 'RZT', -2, 0, { spawnTimer: 300, runDirX: 1, runDirZ: 0 })
    const guard = spawn(pool, 'RZG', -2.8, 0, { spawnTimer: 300, runDirX: 1, runDirZ: 0 })
    for (let frame = 0; frame < 120; frame += 1) runtime.step(pool, context({ halfX: 3, halfZ: 3, obstacles, obstacleCount: 1 }))
    expect(pool.posX[fugitive.index]).toBeGreaterThan(0)
    expect(pool.posX[guard.index]).toBeGreaterThan(-1)
    expect(collidesEnemyObstacle(pool.posX[fugitive.index], pool.posZ[fugitive.index], enemyCollisionRadius(13), obstacles, 1)).toBe(true)
    for (let frame = 0; frame < 500; frame += 1) runtime.step(pool, context({ halfX: 3, halfZ: 3, obstacles, obstacleCount: 1 }))
    expect(pool.get(fugitive)).toBeNull()
    expect(pool.get(guard)).toBeNull()
    const event = {}
    let despawns = 0
    while (runtime.events.drainInto(event)) if (event.type === ENEMY_EVENT_DESPAWN) despawns += 1
    expect(despawns).toBeGreaterThanOrEqual(2)
  })
})
