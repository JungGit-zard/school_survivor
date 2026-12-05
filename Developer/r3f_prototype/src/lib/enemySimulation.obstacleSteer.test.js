// 장애물 가장자리 돌기(2026-12-05, Stage 8 「새싹 상점가」 — layout.obstacleSteer).
// 1) 플래그가 없는 스테이지(스1~7)는 이동이 바이트 단위로 그대로다: 아래 해시는 이 기능을 넣기 전 코드에서 같은 시나리오로 잰 값이다.
// 2) 스8에서는 노점 줄 뒤에 막힌 좀비가 가까운 골목 틈으로 돌아 로사리에게 온다(이어 붙은 노점은 한 줄로 본다).
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createEnemyEntityPool } from './enemyEntityPool.js'
import { createEnemySimulationRuntime, enemyCollisionRadius, isObstacleSteerStage } from './enemySimulation.js'
import { getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'

const S8 = getStageObjectSightObstacles('stage8')

function context(stageId, frame, playerX, playerZ, extra = {}) {
  return { delta: 1 / 60, playerX, playerZ, halfX: 9.36, halfZ: 18, elapsedSec: 100 + frame / 60, stageId, obstacles: S8, obstacleCount: S8.length, ...extra }
}

// 노점 줄 뒤 보도·가게 앞·광장에 좀비 10마리, 로사리는 먹자골목 가운데를 천천히 흔들리며 내려간다(15초).
function scenarioHash(stageId, extra) {
  const pool = createEnemyEntityPool()
  const runtime = createEnemySimulationRuntime()
  const spots = [[-4.2, -12.6], [-4.5, -11.4], [4.2, -12.9], [4.1, -8.1], [-4.0, -10.2], [5.0, -5.6], [-4.3, 5.4], [4.4, 10.5], [-5.5, -12.0], [0.5, -16]]
  spots.forEach(([x, z], i) => pool.spawn({ type: i % 3 === 0 ? 'E113' : 'E01', x, y: 0, z, hp: 100, maxHp: 100, visualScale: 1, spawnTimer: 0 }))
  const hash = createHash('sha1')
  for (let frame = 0; frame < 900; frame += 1) {
    runtime.step(pool, context(stageId, frame, Math.sin(frame / 120) * 1.2, -12 + frame * 0.01, extra))
    for (let i = 0; i <= pool.highestActive; i += 1) if (pool.active[i]) hash.update(`${i}:${pool.posX[i]},${pool.posZ[i]},${pool.yaw[i]},${pool.velX[i]},${pool.velZ[i]};`)
  }
  return hash.digest('hex')
}

// 기능 도입 전 코드(같은 시나리오, 모든 stageId에서 같았다)의 해시.
const LEGACY_HASH = '19c2198a2d4d27b571094db5c1d204ee7b2a6d21'

function runOne(stageId, x, z, playerX, playerZ, frames, onFrame) {
  const pool = createEnemyEntityPool()
  const runtime = createEnemySimulationRuntime()
  const handle = pool.spawn({ type: 'E01', x, y: 0, z, hp: 100, maxHp: 100, visualScale: 1, spawnTimer: 0 })
  for (let frame = 0; frame < frames; frame += 1) {
    runtime.step(pool, context(stageId, frame, playerX, playerZ))
    if (onFrame) onFrame(pool.posX[handle.index], pool.posZ[handle.index], frame)
  }
  return { x: pool.posX[handle.index], z: pool.posZ[handle.index] }
}

describe('obstacle steer flag', () => {
  it('only Stage 8 turns it on', () => {
    expect(isObstacleSteerStage('stage8')).toBe(true)
    for (const id of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage9', undefined]) expect(isObstacleSteerStage(id), id).toBe(false)
  })

  it('stages without the flag move byte-identically to the code before the feature', () => {
    for (const stageId of ['stage1', 'stage4', 'stage5', 'stage6', 'stage7', undefined]) expect(scenarioHash(stageId), String(stageId)).toBe(LEGACY_HASH)
    // 스8이라도 context.obstacleSteer: false면 옛 이동 그대로다.
    expect(scenarioHash('stage8', { obstacleSteer: false })).toBe(LEGACY_HASH)
    expect(scenarioHash('stage8')).not.toBe(LEGACY_HASH)
  })
})

describe('Stage 8 zombies steer around the stall rows', () => {
  const contact = 1.2

  it('a zombie pressed behind stall wa1 with Rosari level across it stays stuck without the flag and reaches her with it', () => {
    // wa1 (−2.6, −12.6) 반폭 0.8 × 1.25: 보도 (−4.2, −12.6) → 중앙통로 (0, −12.6).
    // E01 걸음 0.52u/s: 노점 끝(북 −13.85)을 돌아 로사리까지 약 6u ≈ 12초.
    const stuck = runOne('stage7', -4.2, -12.6, 0, -12.6, 900)
    expect(stuck.x).toBeLessThan(-3.4)
    let reachedAt = -1
    runOne('stage8', -4.2, -12.6, 0, -12.6, 900, (x, z, frame) => {
      if (reachedAt < 0 && Math.hypot(x, z + 12.6) < contact) reachedAt = frame
    })
    expect(reachedAt).toBeGreaterThan(0)
    expect(reachedAt).toBeLessThan(900)
  })

  it('treats touching stalls as one row and picks the nearer real gap (wa1+wa2 run from z −13.85 to −8.95)', () => {
    // (−4.2, −11.6): wa1 자기 남쪽 끝(−11.35)은 0.25u지만 wa2가 붙어 있어 실제 틈은 −8.95(남) / −13.85(북). 북쪽이 가깝다.
    const north = runOne('stage8', -4.2, -11.6, 0, -11.6, 180)
    expect(north.z).toBeLessThan(-11.9)
    // (−4.2, −9.6): 남쪽 틈(−8.95)이 가깝다.
    const south = runOne('stage8', -4.2, -9.6, 0, -9.6, 180)
    expect(south.z).toBeGreaterThan(-9.3)
  })

  it('commits to one side along the row (no back-and-forth jitter)', () => {
    // 로사리가 노점 바로 건너편(조금 북쪽)에 서 있을 때: 고른 쪽이 바뀌지 않고, 줄 뒤에서 왔다 갔다 하지 않는다.
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const handle = pool.spawn({ type: 'E01', x: -4.2, y: 0, z: -12.4, hp: 100, maxHp: 100, visualScale: 1, spawnTimer: 0 })
    let sideFlips = 0
    let lastSide = 0
    let minZ = Infinity
    let maxBacktrack = 0
    for (let frame = 0; frame < 900; frame += 1) {
      runtime.step(pool, context('stage8', frame, 0, -12.6))
      const side = pool.steerSign[handle.index]
      if (side !== 0 && lastSide !== 0 && side !== lastSide) sideFlips += 1
      if (side !== 0) lastSide = side
      const x = pool.posX[handle.index]
      const z = pool.posZ[handle.index]
      if (x < -3.4 - enemyCollisionRadius(1) + 0.05) {
        minZ = Math.min(minZ, z)
        maxBacktrack = Math.max(maxBacktrack, z - minZ)
      }
    }
    expect(sideFlips).toBe(0)
    expect(maxBacktrack).toBeLessThan(0.02)
    expect(Math.hypot(pool.posX[handle.index], pool.posZ[handle.index] + 12.6)).toBeLessThan(1.2)
  })
})
