// 보스가 부른 좀비는 어느 스테이지에서든 로사리에게 온다(2026-12-23).
// 고친 버그: 스8 B12 「떨이 손님 호출」 6마리는 손님 표식(최대 15초)이 붙어 있는 동안 장애물 가장자리 돌기가 통째로 꺼져 있어,
// 지그재그 노점 뒤에 걸린 몸이 표식이 끝날 때까지 서 있었다(실측 36%, 최대 16초).
// 스테이지는 이름이 아니라 데이터(보스 summon · layout.obstacleSteer)로 고른다 — 새 스테이지의 보스 소환도 그대로 검사에 들어온다.
import { beforeEach, describe, expect, it } from 'vitest'
import { buildBossSummonBatch } from '../components/Enemies.jsx'
import { getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'
import { createEnemyEntityPool, enemyTypeToCode } from './enemyEntityPool.js'
import { collidesEnemyObstacle, createEnemySimulationRuntime, enemyCollisionRadius, isObstacleSteerStage } from './enemySimulation.js'
import { EXPANSION_BOSSES, EXPANSION_STAGES } from './expansionContent.js'
import { getSaleCrowdShops } from './expansionSpawns.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { enemyPool, playerPos } from './refs.js'
import { AUTHORED_ATTACK_BOSSES, b10SummonRingPositions } from './stage5ViceBoss.js'
import { mulberry32 } from './stageBalanceProbe.js'
import { getStageBounds } from './stageConfig.js'
import { runStageRuntimeProbe, updateScreenBounds } from './stageRuntimeProbe.js'

const CALL_SEC = 162
const COUNTS = { pooledActive: 0, specialActive: 1, pooledQueued: 0 }
const EXPANSION_SUMMONS = Object.values(EXPANSION_STAGES)
  .filter((stage) => EXPANSION_BOSSES[stage.bossId]?.summon)
  .map((stage) => ({ stageId: stage.id, boss: stage.bossId, summon: EXPANSION_BOSSES[stage.bossId].summon }))
const SUMMONED_TYPES = [
  ...EXPANSION_SUMMONS.map(({ stageId, boss, summon }) => [stageId, boss, [summon.type]]),
  [AUTHORED_ATTACK_BOSSES.B10.stageId, 'B10', b10SummonRingPositions(0, 0, 1, 0).map((slot) => slot.type)],
]

// 이 몸이 설 수 있는 바닥(0.1u 격자)이 몇 덩어리인가. 2 이상이면 그중 하나는 걸어 나올 수 없는 빈터다.
function freeFloorRegions(stageId, radius) {
  const { halfX, halfZ } = getStageBounds(stageId)
  const obstacles = getStageObjectSightObstacles(stageId)
  const step = 0.1
  const nx = Math.floor((halfX - radius) * 2 / step) + 1
  const nz = Math.floor((halfZ - radius) * 2 / step) + 1
  const open = new Uint8Array(nx * nz)
  for (let j = 0; j < nz; j += 1) for (let i = 0; i < nx; i += 1) open[j * nx + i] = collidesEnemyObstacle(radius - halfX + i * step, radius - halfZ + j * step, radius, obstacles, obstacles.length) ? 0 : 1
  const sizes = []
  const stack = []
  for (let start = 0; start < open.length; start += 1) {
    if (!open[start]) continue
    let size = 0
    open[start] = 0
    stack.push(start)
    while (stack.length) {
      const k = stack.pop()
      const i = k % nx
      size += 1
      for (const next of [i > 0 ? k - 1 : -1, i < nx - 1 ? k + 1 : -1, k - nx, k + nx]) if (next >= 0 && next < open.length && open[next]) { open[next] = 0; stack.push(next) }
    }
    sizes.push(size)
  }
  return sizes
}

function rosariSpots(stageId, count, seed) {
  const { minX, maxX, minZ, maxZ } = getPlayerMovementBounds(stageId)
  const obstacles = getStageObjectSightObstacles(stageId)
  const random = mulberry32(seed)
  const spots = []
  while (spots.length < count) {
    const x = minX + random() * (maxX - minX)
    const z = minZ + random() * (maxZ - minZ)
    if (!collidesEnemyObstacle(x, z, 0.25, obstacles, obstacles.length)) spots.push([x, z])
  }
  return spots
}

// 로사리가 at에 서 있을 때 게임과 같은 함수로 한 번 부르고, 그 뒤 로사리는 then에 서 있는다. 몸마다 로사리 3u 밖에서 0.3u도 못 움직인 가장 긴 시간과 3u 안에 든 시각.
function callAndWalk(stageId, summon, at, then, seconds) {
  const bounds = getStageBounds(stageId)
  const obstacles = getStageObjectSightObstacles(stageId)
  playerPos.set(at[0], 0, at[1])
  updateScreenBounds(stageId, bounds.halfX, bounds.halfZ)
  const pool = createEnemyEntityPool()
  const runtime = createEnemySimulationRuntime()
  const batch = buildBossSummonBatch({ id: stageId, bounds, obstacles, rosterRotationClock: () => CALL_SEC }, summon, summon.count, COUNTS)
  const bodies = batch.map(({ type, pos, saleCrowd }) => ({
    index: pool.spawn({ type, x: pos[0], y: pos[1], z: pos[2], hp: 1e6, maxHp: 1e6, visualScale: 1, saleCrowd }).index,
    from: [pos[0], pos[2]], anchorX: pos[0], anchorZ: pos[2], since: 0, stood: 0, stoodAt: null, reached: null,
  }))
  playerPos.set(then[0], 0, then[1])
  for (let frame = 0; frame < seconds * 60; frame += 1) {
    const sec = frame / 60
    runtime.step(pool, { delta: 1 / 60, playerX: then[0], playerZ: then[1], halfX: bounds.halfX, halfZ: bounds.halfZ, elapsedSec: CALL_SEC + sec, stageId, obstacles, obstacleCount: obstacles.length })
    for (const b of bodies) {
      const x = pool.posX[b.index]
      const z = pool.posZ[b.index]
      const near = Math.hypot(x - then[0], z - then[1]) <= 3
      if (near) b.reached ??= sec
      if (near || Math.hypot(x - b.anchorX, z - b.anchorZ) > 0.3) { b.anchorX = x; b.anchorZ = z; b.since = sec } else if (sec - b.since > b.stood) { b.stood = sec - b.since; b.stoodAt = [x, z] }
    }
  }
  return bodies
}
const stoodTooLong = (bodies) => bodies.filter((b) => b.stood > 3).map((b) => ({ from: b.from, stood: b.stood, at: b.stoodAt }))

beforeEach(() => { playerPos.set(0, 0, 0) })

describe('보스가 부른 좀비는 로사리에게 온다', () => {
  it('데이터: 지금 있는 보스 소환 넷과 가장자리 돌기 스테이지의 소환이 이 검사에 들어 있다', () => {
    expect(SUMMONED_TYPES.map(([stageId, boss]) => `${stageId}:${boss}`)).toEqual(expect.arrayContaining(['stage5:B10', 'stage6:B05', 'stage7:B11', 'stage8:B12']))
    expect(EXPANSION_SUMMONS.some(({ stageId }) => isObstacleSteerStage(stageId))).toBe(true)
  })

  it.each(SUMMONED_TYPES)('%s %s: 부른 몸이 걸어 나올 수 없는 빈터가 맵에 없다', (stageId, boss, types) => {
    for (const type of types) expect(freeFloorRegions(stageId, enemyCollisionRadius(enemyTypeToCode(type))), type).toHaveLength(1)
  })

  const steered = EXPANSION_SUMMONS.filter(({ stageId }) => isObstacleSteerStage(stageId))
  it.each(steered)('$stageId $boss: 로사리가 어디 서 있든 소환 좀비가 소품 뒤에 3초 넘게 서 있지 않고 3u 안까지 온다', ({ stageId, summon }) => {
    const stood = []
    const late = []
    for (const at of [[-2.02, 6.31], [1.09, 1.22], ...rosariSpots(stageId, 18, 1223)]) {
      const bodies = callAndWalk(stageId, summon, at, at, 45)
      expect(bodies).toHaveLength(summon.count)
      stood.push(...stoodTooLong(bodies))
      late.push(...bodies.filter((b) => b.reached === null).map((b) => ({ at, from: b.from })))
    }
    expect(stood).toEqual([])
    expect(late).toEqual([])
  }, 60000)

  it.each(steered)('$stageId $boss: 부른 뒤 로사리가 자리를 뜨면 빈 자리에 모여 서 있지 않고 따라온다', ({ stageId, summon }) => {
    const spots = rosariSpots(stageId, 24, 77)
    const stood = []
    for (let k = 0; k < spots.length; k += 2) {
      if (Math.hypot(spots[k][0] - spots[k + 1][0], spots[k][1] - spots[k + 1][1]) < 6) continue
      stood.push(...stoodTooLong(callAndWalk(stageId, summon, spots[k], spots[k + 1], 30)))
    }
    expect(stood).toEqual([])
  }, 60000)
})

describe('소환 한 번의 몸들은 게임과 실측 프로브가 같은 함수로 낸다', () => {
  it('saleTag가 있는 소환만 손님 표식을 받는다(판매처 없는 번호, 부른 순간 로사리 자리)', () => {
    for (const { stageId, summon } of EXPANSION_SUMMONS) {
      const bounds = getStageBounds(stageId)
      playerPos.set(1, 0, 2.5)
      updateScreenBounds(stageId, bounds.halfX, bounds.halfZ)
      const batch = buildBossSummonBatch({ id: stageId, bounds, obstacles: getStageObjectSightObstacles(stageId), rosterRotationClock: () => CALL_SEC }, summon, summon.count, COUNTS)
      expect(batch, stageId).toHaveLength(summon.count)
      for (const entry of batch) {
        if (summon.saleTag) expect(entry.saleCrowd, stageId).toMatchObject({ shopIndex: getSaleCrowdShops(stageId).length, goalX: 1, goalZ: 2.5, untilSec: CALL_SEC + 15 })
        else expect(entry.saleCrowd, stageId).toBeUndefined()
      }
    }
  })

  it('실측 프로브의 B12 호출도 손님 표식을 달고 나온다', () => {
    const noShop = getSaleCrowdShops('stage8').length
    const tagged = new Set()
    runStageRuntimeProbe({
      stageId: 'stage8', seed: 30001, bot: { kind: 'KITE', radius: 4, direction: 1 }, playerCollidesProps: true, immortal: true, maxSec: 170,
      onFrame: ({ sec }) => {
        if (sec < 160) return
        for (let i = 0; i <= enemyPool.highestActive; i += 1) if (enemyPool.active[i] && enemyPool.saleShop[i] === noShop) tagged.add(`${i}:${enemyPool.generation[i]}`)
      },
    })
    expect(tagged.size).toBe(EXPANSION_BOSSES.B12.summon.count)
  }, 60000)
})
