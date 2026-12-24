// 장애물 가장자리 돌기(2026-12-05, Stage 8 「새싹 상점가」 — layout.obstacleSteer).
// 1) 플래그가 없는 스테이지(스1~7)는 이동이 바이트 단위로 그대로다: 아래 해시는 이 기능을 넣기 전 코드에서 같은 시나리오로 잰 값이다.
// 2) 스8에서는 노점 줄 뒤에 막힌 좀비가 가까운 골목 틈으로 돌아 로사리에게 온다(이어 붙은 노점은 한 줄로 본다).
import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createEnemyEntityPool } from './enemyEntityPool.js'
import { createEnemySimulationRuntime, enemyCollisionRadius, isObstacleSteerStage, OBSTACLE_STEER_COMMIT_MS } from './enemySimulation.js'
import { getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'

const S8 = getStageObjectSightObstacles('stage8')

// 기능 도입 때(2026-12-05) 스8 장애물 21개 — 해시 시나리오 전용 고정 자료. 스8 배치가 바뀌어도(2026-12-09 A2 회전 상자)
// '플래그 없는 스테이지는 옛 이동 그대로' 검사가 같은 장애물 위에서 이어지게 옛 사각형을 그대로 둔다(게임은 쓰지 않는다).
const LEGACY_S8 = Object.freeze([
  ['exp_s8_stall_wa1', -2.6, -12.6, 0.8, 1.25], ['exp_s8_stall_wa2', -2.6, -10.15, 0.75, 1.2], ['exp_s8_stall_wa3', -2.6, -5.2, 0.7, 1.2],
  ['exp_s8_stall_ea1', 2.6, -12.95, 0.75, 1.2], ['exp_s8_stall_ea2', 2.6, -8.1, 0.8, 1.25], ['exp_s8_stall_ea3', 2.6, -5.65, 0.75, 1.2],
  ['exp_s8_clock_tower', 0, 0, 0.9, 0.9], ['exp_s8_stall_wb1', -2.6, 5.35, 0.75, 1.2], ['exp_s8_stall_wb2', -2.6, 7.8, 0.8, 1.25],
  ['exp_s8_pop_machine', -2.6, 12.15, 0.7, 0.7], ['exp_s8_stall_eb1', 2.6, 5.35, 0.75, 1.2], ['exp_s8_stall_eb2', 2.6, 10.55, 1.15, 1.6],
  ['exp_s8_stall_eb3', 2.6, 13.35, 0.75, 1.2], ['exp_s8_rack_w1', -7.1, -13, 0.3, 0.8], ['exp_s8_rack_w2', -7.1, -5.3, 0.3, 0.8],
  ['exp_s8_rack_w3', -7.1, 10.3, 0.3, 0.8], ['exp_s8_rack_w4', -7.1, 16.4, 0.3, 0.8], ['exp_s8_rack_e1', 7.1, -13, 0.3, 0.8],
  ['exp_s8_rack_e2', 7.1, -8.2, 0.3, 0.8], ['exp_s8_rack_e3', 7.1, 10.3, 0.3, 0.8], ['exp_s8_rack_e4', 7.1, 16.4, 0.3, 0.8],
].map(([id, x, z, halfX, halfZ]) => Object.freeze({ id, type: 'expansionObstacle', x, z, halfX, halfZ, rotationY: 0, cosY: 1, sinY: 0 })))

function context(stageId, frame, playerX, playerZ, extra = {}, obstacles = S8) {
  return { delta: 1 / 60, playerX, playerZ, halfX: 9.36, halfZ: 18, elapsedSec: 100 + frame / 60, stageId, obstacles, obstacleCount: obstacles.length, ...extra }
}

// 노점 줄 뒤 보도·가게 앞·광장에 좀비 10마리, 로사리는 먹자골목 가운데를 천천히 흔들리며 내려간다(15초).
function scenarioHash(stageId, extra) {
  const pool = createEnemyEntityPool()
  const runtime = createEnemySimulationRuntime()
  const spots = [[-4.2, -12.6], [-4.5, -11.4], [4.2, -12.9], [4.1, -8.1], [-4.0, -10.2], [5.0, -5.6], [-4.3, 5.4], [4.4, 10.5], [-5.5, -12.0], [0.5, -16]]
  spots.forEach(([x, z], i) => pool.spawn({ type: i % 3 === 0 ? 'E113' : 'E01', x, y: 0, z, hp: 100, maxHp: 100, visualScale: 1, spawnTimer: 0 }))
  const hash = createHash('sha1')
  for (let frame = 0; frame < 900; frame += 1) {
    runtime.step(pool, context(stageId, frame, Math.sin(frame / 120) * 1.2, -12 + frame * 0.01, extra, LEGACY_S8))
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
  // 2026-12-09 배치 A2: 노점 줄이 가로(동서)로 눕고 조금씩 돈다(회전 상자). 줄 ② = 리어카 ea2(−3.55, −7.23, 172°) + 왕붕어빵 wa3(−1.22, −7.5)가
  // 맞닿아 x −4.90 ~ −0.02, 뒤(북) 면 z −7.85 ~ −8.2. 좀비는 줄 뒤(북쪽), 로사리는 줄 앞(남쪽).
  const contact = 1.2

  it('a zombie pressed behind row ② with Rosari straight across stays stuck without the flag and reaches her with it', () => {
    const stuck = runOne('stage7', -2.2, -9.0, -2.2, -5.2, 1200)
    expect(stuck.z).toBeLessThan(-8.2)
    let reachedAt = -1
    runOne('stage8', -2.2, -9.0, -2.2, -5.2, 1200, (x, z, frame) => {
      if (reachedAt < 0 && Math.hypot(x + 2.2, z + 5.2) < contact) reachedAt = frame
    })
    expect(reachedAt).toBeGreaterThan(0)
    expect(reachedAt).toBeLessThan(1200)
  })

  it('treats touching rotated stalls as one row and picks the nearer real gap (ea2 + wa3 run from x −4.90 to −0.02)', () => {
    // (−2.9, −8.9): ea2 자기 동쪽 끝(−2.42)은 0.5u지만 wa3가 붙어 있어 실제 틈은 −4.90(서) / −0.02(동). 서쪽이 가깝다.
    const west = runOne('stage8', -2.9, -8.9, -2.9, -5.2, 180)
    expect(west.x).toBeLessThan(-3.2)
    // (−0.8, −8.9): 동쪽 틈(−0.02)이 가깝다.
    const east = runOne('stage8', -0.8, -8.9, -0.8, -5.2, 180)
    expect(east.x).toBeGreaterThan(-0.3)
  })

  it('commits to one side along the row (no back-and-forth jitter)', () => {
    // 로사리가 줄 바로 건너편에 서 있을 때: 고른 쪽이 바뀌지 않고, 줄 뒤에서 왔다 갔다 하지 않는다.
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const handle = pool.spawn({ type: 'E01', x: -2.0, y: 0, z: -8.9, hp: 100, maxHp: 100, visualScale: 1, spawnTimer: 0 })
    let sideFlips = 0
    let lastSide = 0
    const behind = []
    for (let frame = 0; frame < 1200; frame += 1) {
      runtime.step(pool, context('stage8', frame, -2.1, -5.4))
      const side = pool.steerSign[handle.index]
      if (side !== 0 && lastSide !== 0 && side !== lastSide) sideFlips += 1
      if (side !== 0) lastSide = side
      if (pool.posZ[handle.index] < -7.85 - enemyCollisionRadius(1) + 0.05) behind.push(pool.posX[handle.index])
    }
    expect(sideFlips).toBe(0)
    expect(behind.length).toBeGreaterThan(10)
    const dir = Math.sign(behind[behind.length - 1] - behind[0])
    expect(dir).not.toBe(0)
    let best = behind[0]
    let maxBacktrack = 0
    for (const x of behind) { best = dir > 0 ? Math.max(best, x) : Math.min(best, x); maxBacktrack = Math.max(maxBacktrack, (best - x) * dir) }
    expect(maxBacktrack).toBeLessThan(0.02)
    expect(Math.hypot(pool.posX[handle.index] + 2.1, pool.posZ[handle.index] + 5.4)).toBeLessThan(contact)
  })

  // 2026-12-22: 돌아간 노점과 맞닿은 옆 노점 사이 오목한 모서리에서 한 걸음 나갔다 되돌아오기를 끝없이 반복해 26초 넘게 서 있었다.
  it('gets out of the notch where two touching stalls meet', () => {
    const cases = [
      [-2.79, -8.53, 0, -1.8], // ea2(회전) · wa3
      [1, -10.2, -6, -15], // ea1 앞면
      [-1, -17, -2, 9], // eb2 · ea1 뒤
    ]
    for (const [x, z, playerX, playerZ] of cases) {
      let reached = false
      runOne('stage8', x, z, playerX, playerZ, 4800, (ex, ez) => { if (Math.hypot(ex - playerX, ez - playerZ) < contact) reached = true })
      expect(reached, `${x},${z} -> ${playerX},${playerZ}`).toBe(true)
    }
  })

  // 2026-12-23: 꿀단지 호떡(eb1)을 서로 반대쪽으로 돌던 둘이 모서리에서 마주치면 무리 밀어내기가 서로의 걸음을 지워 둘 다 40초 넘게 서 있었다.
  it('two zombies going round the same stall in opposite directions pass each other at the corner', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const [playerX, playerZ] = [3.24, -0.4]
    const bodies = [[0.05, 7.71, -1], [-0.33, 7.21, 1]].map(([x, z, side]) => {
      const { index } = pool.spawn({ type: 'E113', x, y: 0, z, hp: 100, maxHp: 100, visualScale: 1, spawnTimer: 0 })
      pool.steerSign[index] = side
      pool.steerMs[index] = OBSTACLE_STEER_COMMIT_MS
      return index
    })
    const reached = new Set()
    for (let frame = 0; frame < 30 * 60; frame += 1) {
      runtime.step(pool, context('stage8', frame, playerX, playerZ))
      for (const index of bodies) if (Math.hypot(pool.posX[index] - playerX, pool.posZ[index] - playerZ) < contact) reached.add(index)
    }
    expect(reached.size).toBe(2)
  })
})
