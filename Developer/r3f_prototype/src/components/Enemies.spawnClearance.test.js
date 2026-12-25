// 로사리 바로 위에서 나오는 좀비는 없다(2026-12-25).
// 고친 버그: 로사리가 맵 가장자리에 서 있으면 링·협공 자리가 안쪽으로 당겨지고, 소품에 걸린 일반 자리도 옮겨지면서 로사리 0~2u에서 좀비가 솟았다.
// 스6~8이 쓰던 거리(3u = 0.75블록, lib/expansionSpawns.js)를 스1~5의 자리 고르기에도 똑같이 지킨다. 마릿수는 그대로다.
import { afterEach, describe, expect, it } from 'vitest'
import { createStage2GuardChaseEntries, formationSpawnPositions, spawnPosForBurstType, STAGE2_GUARD_CHASE_SIZE } from './Enemies.jsx'
import { getStageObjectSightObstacles } from './StageObjects/stageObjectColliders.js'
import { collidesEnemyObstacle } from '../lib/enemySimulation.js'
import { isExpansionStage } from '../lib/expansionContent.js'
import { QUEUED_SPAWN_MIN_PLAYER_DISTANCE } from '../lib/expansionSpawns.js'
import { getGameplayGroundReach } from '../lib/gameCameraFraming.js'
import { getPlayerMovementBounds } from '../lib/playerMovementBounds.js'
import { playerPos } from '../lib/refs.js'
import { mulberry32 } from '../lib/stageBalanceProbe.js'
import { getStageBounds, STAGE_CONFIGS } from '../lib/stageConfig.js'
import { useGameStore } from '../store/useGameStore.js'

const STAGES = Object.keys(STAGE_CONFIGS).filter((id) => !isExpansionStage(id))
const distanceTo = (pos, at) => Math.hypot(pos[0] - at.x, pos[2] - at.z)

// 로사리가 설 수 있는 자리 81곳: 네 모서리와 가장자리 끝까지 들어 있는 9 × 9 격자(소품 안은 뺀다).
function standingSpots(stageId) {
  const { minX, maxX, minZ, maxZ } = getPlayerMovementBounds(stageId)
  const obstacles = getStageObjectSightObstacles(stageId)
  const spots = []
  for (let i = 0; i <= 8; i += 1) for (let j = 0; j <= 8; j += 1) {
    const spot = { x: minX + (maxX - minX) * i / 8, z: minZ + (maxZ - minZ) * j / 8 }
    if (!collidesEnemyObstacle(spot.x, spot.z, 0.2, obstacles, obstacles.length)) spots.push(spot)
  }
  return spots
}

afterEach(() => { playerPos.set(0, 0, 0); useGameStore.setState({ currentStageId: 'stage1' }) })

describe('좀비는 로사리 3u 밖에서 나온다', () => {
  it.each(STAGES)('%s: 링·협공·건틀릿·줄 — 맵 어디에 서 있어도 여덟 마리 모두', (stageId) => {
    const bounds = getStageBounds(stageId)
    const obstacles = getStageObjectSightObstacles(stageId)
    const close = []
    for (const spot of standingSpots(stageId)) for (const formation of ['ring', 'pincer', 'gauntlet', 'column', 'swarm']) {
      const positions = formationSpawnPositions(formation, 8, bounds, spot, mulberry32(7), obstacles, 'E01')
      expect(positions, `${formation} ${spot.x},${spot.z}`).toHaveLength(8)
      for (const pos of positions) if (distanceTo(pos, spot) < QUEUED_SPAWN_MIN_PLAYER_DISTANCE) close.push([formation, spot, pos])
    }
    expect(close).toEqual([])
  })

  it.each(STAGES)('%s: 형태 없는 보통 좀비와 투척 좀비도', (stageId) => {
    useGameStore.setState({ currentStageId: stageId })
    const bounds = getStageBounds(stageId)
    const obstacles = getStageObjectSightObstacles(stageId)
    const close = []
    let born = 0
    for (const spot of standingSpots(stageId)) {
      playerPos.set(spot.x, 0, spot.z)
      const random = mulberry32(31)
      const taken = []
      for (let k = 0; k < 14; k += 1) {
        const pos = spawnPosForBurstType(k % 5 === 4 ? 'E04' : 'E01', bounds, taken, random, obstacles)
        if (!pos) continue
        born += 1
        taken.push(pos)
        if (distanceTo(pos, spot) < QUEUED_SPAWN_MIN_PLAYER_DISTANCE) close.push([spot, pos])
      }
    }
    expect(born).toBeGreaterThan(500)
    expect(close).toEqual([])
  })

  it('스2 도시락 도둑과 선도부 여섯: 폰 화면에서도', () => {
    const bounds = getStageBounds('stage2')
    const reach = getGameplayGroundReach(30, 360 / 800)
    const random = mulberry32(5)
    const close = []
    for (const spot of standingSpots('stage2')) for (let k = 0; k < 6; k += 1) {
      const view = { minX: spot.x - reach.reachSideFar, maxX: spot.x + reach.reachSideFar, minZ: spot.z - reach.reachUp, maxZ: spot.z + reach.reachDown }
      const crew = createStage2GuardChaseEntries(bounds, random, view, spot)
      expect(crew).toHaveLength(STAGE2_GUARD_CHASE_SIZE)
      for (const { type, pos } of crew) if (distanceTo(pos, spot) < QUEUED_SPAWN_MIN_PLAYER_DISTANCE) close.push([type, spot, pos])
    }
    expect(close).toEqual([])
  })
})
