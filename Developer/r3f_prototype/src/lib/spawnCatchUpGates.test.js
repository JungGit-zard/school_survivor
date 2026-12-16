import { describe, expect, it } from 'vitest'
import { createEnemyEntityPool } from './enemyEntityPool.js'
import { createEnemySimulationRuntime } from './enemySimulation.js'
import { countPendingZombieSchedules, countVisibleEnemyBodies, countVisiblePooledEnemies } from '../components/Enemies.jsx'

// E04 발사 시각 문과 「화면이 비었나」 판정의 회귀 테스트.

function spawnE04(pool, x = 5, z = 0) {
  return pool.spawn({ type: 'E04', x, y: 0, z, hp: 100, maxHp: 100, visualScale: 1, spawnTimer: 900 })
}

function ctx(overrides = {}) {
  return { delta: 1 / 60, playerX: 0, playerZ: 0, halfX: 12, halfZ: 12, elapsedSec: 100, ...overrides }
}

describe('E04 인트로는 실제 경과 시간을 본다', () => {
  it('introSec(72초) 전에는 쏘지 않고 그때부터 쏜다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    spawnE04(pool)
    let fired = 0
    runtime.step(pool, ctx({ elapsedSec: 71, onRangedFire: () => { fired += 1 } }))
    expect(fired).toBe(0)
    runtime.step(pool, ctx({ elapsedSec: 72, onRangedFire: () => { fired += 1 } }))
    expect(fired).toBe(1)
  })
})

describe('screen-visible ordinary enemies', () => {
  it('does not let pooled enemies outside the renderer camera bounds keep the arena non-empty', () => {
    const pool = {
      highestActive: 1,
      active: Uint8Array.from([1, 1]),
      posX: Float32Array.from([10.5, 0]),
      posZ: Float32Array.from([0, 0]),
    }
    const bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 }

    expect(countVisiblePooledEnemies(pool, bounds, 0, 0)).toBe(1)
    pool.posX[1] = 10.5
    expect(countVisiblePooledEnemies(pool, bounds, 0, 0)).toBe(0)
    pool.posX[1] = Number.NaN
    expect(countVisiblePooledEnemies(pool, bounds, 0, 0)).toBe(0)
  })

  it('does not let margin-only or invalid special-body coordinates keep the arena non-empty', () => {
    const bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 }
    const bodies = new Map([
      ['margin-only', { translation: () => ({ x: 10.5, z: 0 }) }],
      ['invalid', { translation: () => ({ x: Number.NaN, z: 0 }) }],
      ['freed', { isValid: () => false, translation: () => { throw new Error('freed body must not be read') } }],
    ])

    expect(countVisibleEnemyBodies(bodies, bounds, 0, 0)).toBe(0)
  })
})

describe('빈 화면 판정은 좀비 스폰 대기만 센다', () => {
  const SCHEDULE_GOLD = 1
  const SCHEDULE_DOGE = 2
  const SCHEDULE_BURST = 5
  const SCHEDULE_OVERTIME = 7

  function queueWith(kinds) {
    const scheduleKind = new Uint8Array(64)
    kinds.forEach((kind, index) => { scheduleKind[index] = kind })
    return { scheduleKind, scheduleRead: 0, scheduleCount: kinds.length }
  }

  it('골드만 대기 중이면 아레나는 비어 있다 — 채우기를 막지 않는다', () => {
    expect(countPendingZombieSchedules(queueWith([SCHEDULE_GOLD, SCHEDULE_GOLD]))).toBe(0)
  })

  it('버스트·오버타임·도지 대기는 "안 비었다"로 센다', () => {
    expect(countPendingZombieSchedules(queueWith([SCHEDULE_BURST]))).toBe(1)
    expect(countPendingZombieSchedules(queueWith([SCHEDULE_OVERTIME]))).toBe(1)
    expect(countPendingZombieSchedules(queueWith([SCHEDULE_DOGE]))).toBe(1)
  })

  it('섞여 있으면 좀비 종류만 골라 센다', () => {
    expect(countPendingZombieSchedules(queueWith([SCHEDULE_GOLD, SCHEDULE_BURST, SCHEDULE_GOLD, SCHEDULE_OVERTIME]))).toBe(2)
  })

  it('링버퍼가 감긴 상태(scheduleRead > 0)에서도 정확히 센다', () => {
    const queue = queueWith([])
    queue.scheduleKind[62] = SCHEDULE_GOLD
    queue.scheduleKind[63] = SCHEDULE_BURST
    queue.scheduleKind[0] = SCHEDULE_BURST
    queue.scheduleRead = 62
    queue.scheduleCount = 3
    expect(countPendingZombieSchedules(queue)).toBe(2)
  })

  it('빈 대기열과 잘못된 입력은 0이다', () => {
    expect(countPendingZombieSchedules(queueWith([]))).toBe(0)
    expect(countPendingZombieSchedules(null)).toBe(0)
    expect(countPendingZombieSchedules({})).toBe(0)
  })
})
