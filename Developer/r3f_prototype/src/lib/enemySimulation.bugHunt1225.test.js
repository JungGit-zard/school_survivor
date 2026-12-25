// 2026-12-25 좀비 버그 찾기(h1)에서 재현해 고친 것들. 실제 시뮬레이션 런타임만 돌린다(복사한 식 없음).
import { describe, expect, it } from 'vitest'
import { getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'
import { createEnemyEntityPool, enemyTypeFromCode } from './enemyEntityPool.js'
import {
  collidesEnemyObstacle, createEnemySimulationRuntime, ENEMY_EVENT_CONTACT, ENEMY_EVENT_PROJECTILE_ZOMBIE_FIRE, ENEMY_EVENT_PROJECTILE_ZOMBIE_TELEGRAPH,
  ENEMY_STATE_CHARGE,
} from './enemySimulation.js'
import { isNovelAttackState, isNovelTelegraphState, NOVEL_BEHAVIORS } from './novelZombieBehavior.js'
import { PROJECTILE_ZOMBIE_BEHAVIORS, PZ_STATE } from './projectileZombieBehavior.js'
import { getStageBounds, STAGE_CONFIGS } from './stageConfig.js'

const DT = 1 / 60

function world(stageId = 'stage1', { props = false } = {}) {
  const pool = createEnemyEntityPool()
  const runtime = createEnemySimulationRuntime()
  const obstacles = props ? getStageObjectSightObstacles(stageId) : []
  const { halfX, halfZ } = getStageBounds(stageId)
  const player = { x: 0, z: 0 }
  const event = {}
  let elapsedSec = 100
  return {
    pool, runtime, player,
    spawn: (type, x, z) => pool.spawn({ type, x, y: 0, z, hp: 1e6, maxHp: 1e6, visualScale: 1, spawnTimer: 300 }),
    step(onEvent = () => {}) {
      elapsedSec += DT
      runtime.step(pool, { delta: DT, playerX: player.x, playerZ: player.z, halfX, halfZ, elapsedSec, stageId, obstacles, obstacleCount: obstacles.length,
        activeProjectileCount: 0, projectileZombieShotCount: 0, screenBounds: { minX: player.x - 5, maxX: player.x + 5, minZ: player.z - 9, maxZ: player.z + 9 } })
      while (runtime.events.drainInto(event)) onEvent(event)
    },
  }
}

describe('돌진 방향: 로사리가 정확히 위·아래에 있어도 곧장 간다', () => {
  // nx = 0(정확히 위·아래)일 때 옛 `nx || 1`은 방향을 (1, ±1)로 만들어 45° 옆으로, √2배 빠르게 보냈다.
  // 링 편대의 첫 몸은 로사리와 x가 같은 자리에서 나온다(player.x + sin(0) × r).
  it('E05 돌진은 가만히 선 로사리에게 닿는다', () => {
    for (const z of [3, -3]) {
      const w = world()
      const { index } = w.spawn('E05', 0, z)
      let hits = 0
      let charging = false
      for (let frame = 0; frame < 60 * 4; frame += 1) {
        w.step((e) => { if (e.type === ENEMY_EVENT_CONTACT) hits += 1 })
        if (w.pool.state[index] === ENEMY_STATE_CHARGE) {
          charging = true
          expect(Math.abs(w.pool.posX[index]), `z ${z}`).toBeLessThan(0.01)
          expect(Math.hypot(w.pool.runDirX[index], w.pool.runDirZ[index]), `z ${z}`).toBeCloseTo(1, 5)
        }
      }
      expect(charging).toBe(true)
      expect(hits, `z ${z}`).toBeGreaterThan(0)
    }
  })

  it.each(Object.keys(NOVEL_BEHAVIORS).map((code) => [enemyTypeFromCode(Number(code))]))('%s 공격 방향은 늘 길이 1이고, 위·아래 어느 쪽에서도 좌우로 치우치지 않는다', (type) => {
    // 로사리와 x가 같은 자리에서 예고를 시작한 몸: 확정 방향이 (0, ±1)이어야 한다.
    for (const sign of [1, -1]) {
      const w = world()
      const { index } = w.spawn(type, 0, sign * 0.8)
      for (let frame = 0; frame < 60 * 3; frame += 1) {
        w.pool.posX[index] = w.player.x
        w.step()
        const state = w.pool.state[index]
        if (!isNovelTelegraphState(state) && !isNovelAttackState(state)) continue
        if (isNovelAttackState(state)) {
          expect([Math.abs(w.pool.runDirX[index]), Math.abs(w.pool.runDirZ[index])], `${type} ${sign}`).toEqual([0, 1])
          break
        }
      }
      expect(isNovelAttackState(w.pool.state[index]), `${type} ${sign} 공격까지 왔다`).toBe(true)
    }
  })
})

describe('E55 강속구 야구부: 예고선 없이 던지지 않는다', () => {
  it('조준을 확정하는 순간에 맞아 밀려도 던지기 전에 예고선이 0.45초 넘게 먼저 나온다', () => {
    const { lockLeftMs } = PROJECTILE_ZOMBIE_BEHAVIORS[58]
    const w = world('stage6')
    const { index, generation } = w.spawn('E55', 0, -5)
    let nowMs = 0
    let lineAt = -Infinity
    let throws = 0
    for (let frame = 0; frame < 60 * 40; frame += 1) {
      nowMs += DT * 1000
      const left = w.pool.stateTimer[index]
      // 확정 직전(남은 시간 500~540ms)에 무기 한 방: 넉백 120ms가 확정 프레임을 덮는다.
      if (w.pool.state[index] === PZ_STATE.TELEGRAPH && left > lockLeftMs && left <= lockLeftMs + 40 && w.pool.knockbackTimer[index] <= 0) {
        w.runtime.applyHitIndex(w.pool, index, generation, 1, 0, -0.5, 120)
      }
      w.step((e) => {
        if (e.type === ENEMY_EVENT_PROJECTILE_ZOMBIE_TELEGRAPH) lineAt = nowMs
        if (e.type === ENEMY_EVENT_PROJECTILE_ZOMBIE_FIRE) {
          throws += 1
          expect(nowMs - lineAt, `${throws}번째 공`).toBeGreaterThan(450)
          expect(nowMs - lineAt, `${throws}번째 공`).toBeLessThan(lockLeftMs + 200)
        }
      })
    }
    expect(throws).toBeGreaterThan(3)
  })
})

describe('E89 「차렷!」을 받는 동안 맞은 좀비', () => {
  it('지휘가 끝난 뒤 맞지도 않았는데 뒤로 튕기지 않는다', () => {
    const w = world('stage1')
    w.pool.spawn({ type: 'E89', x: -3.5, y: 0, z: 0, hp: 1e6, maxHp: 1e6, visualScale: 1, spawnTimer: 1e5 })
    const minion = w.spawn('E01', -1.9, 0)
    for (let frame = 0; frame < 600 && !w.runtime.novel2.isCommanded(minion.index); frame += 1) w.step()
    expect(w.runtime.novel2.isCommanded(minion.index)).toBe(true)
    // 동결 시작 직후 뒤쪽(−x)으로 미는 무기 한 방.
    w.runtime.applyHitIndex(w.pool, minion.index, minion.generation, 1, -4, 0, 200)
    // 로사리는 멀리 비켜서 돌진 뒤에도 앞(+x)으로 따라와야 하는 자리다.
    w.player.x = 6
    while (w.runtime.novel2.isCommanded(minion.index)) w.step()
    for (let frame = 0; frame < 20; frame += 1) {
      const before = w.pool.posX[minion.index]
      w.step()
      expect(w.pool.posX[minion.index], `지휘가 끝난 뒤 ${frame}프레임`).toBeGreaterThanOrEqual(before - 1e-6)
    }
  })
})

describe('소품 모서리에 몰린 좀비가 눈앞에서 사라지지 않는다', () => {
  // 고친 버그: 무리에 밀려 1.2초 동안 못 움직인 좀비를 맵 왼쪽 위 구석으로 순간이동시켰다(연기 없이 사라지고 연기 없이 나타남).
  // 실측(같은 판 프로브 6번 평균): 스4 한 판에 14.8마리(그중 11.3마리가 화면 안), 스3 5.3마리, 스7 1.2마리, 스1 0.5마리.
  // 스테이지마다 소품 하나하나에 대해: 로사리가 한쪽에 서 있고 걷는 좀비 여섯이 맞은편에서 온다.
  it.each(Object.keys(STAGE_CONFIGS))('%s: 어느 소품에 몰려도 한 프레임에 딴 자리로 옮겨지지 않는다', (stageId) => {
    const { halfX, halfZ } = getStageBounds(stageId)
    const obstacles = getStageObjectSightObstacles(stageId)
    const inside = (x, z, margin) => Math.abs(x) < halfX - margin && Math.abs(z) < halfZ - margin
    const vanished = []
    let crowds = 0
    for (const o of obstacles) {
      for (const [dirX, dirZ] of [[0, 1], [1, 0], [0, -1], [-1, 0]]) {
        const w = world(stageId, { props: true })
        w.player.x = o.x + dirX * (o.halfX + 0.6)
        w.player.z = o.z + dirZ * (o.halfZ + 0.6)
        if (!inside(w.player.x, w.player.z, 0.3)) continue
        for (let k = 0; k < 24 && w.pool.activeCount < 6; k += 1) {
          const along = ((k % 6) - 2.5) * 0.5
          const back = 1 + Math.floor(k / 6) * 0.5
          const x = o.x - dirX * (o.halfX + back) + dirZ * along
          const z = o.z - dirZ * (o.halfZ + back) + dirX * along
          if (inside(x, z, 0.4) && !collidesEnemyObstacle(x, z, 0.38, obstacles, obstacles.length)) w.spawn('E01', x, z)
        }
        if (w.pool.activeCount === 0) continue
        crowds += 1
        for (let frame = 0; frame < 60 * 9; frame += 1) {
          const fromX = w.pool.posX.slice(0, 6)
          const fromZ = w.pool.posZ.slice(0, 6)
          w.step()
          for (let i = 0; i < w.pool.activeCount; i += 1) {
            if (Math.hypot(w.pool.posX[i] - fromX[i], w.pool.posZ[i] - fromZ[i]) > 0.5) vanished.push(`${o.id} ${(frame / 60).toFixed(1)}초 (${fromX[i].toFixed(1)}, ${fromZ[i].toFixed(1)}) → (${w.pool.posX[i].toFixed(1)}, ${w.pool.posZ[i].toFixed(1)})`)
          }
        }
      }
    }
    expect(crowds).toBeGreaterThan(obstacles.length)
    expect(vanished).toEqual([])
  }, 60000)
})
