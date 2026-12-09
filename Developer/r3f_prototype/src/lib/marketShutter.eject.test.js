// Stage 8 B12 「셔터 내리기」 벽이 좀비 위에 내려올 때(2026-12-06 balanceqa B12 측정 「셔터 벽 끼임」 불합격 수정).
// 내려친 순간 벽 띠에 몸이 걸친 풀 좀비를 벽 밖(로사리 쪽)으로 꺼낸다 — 벽 안에 박힌 좀비 0, 벽에는 구멍을 내지 않는다.
// 단위 u(1블록 = 4u).
import { afterEach, describe, expect, it } from 'vitest'
import { EXPANSION_BOSSES } from './expansionContent.js'
import { createEnemyEntityPool, ENEMY_TYPE_CODES } from './enemyEntityPool.js'
import { collidesEnemyObstacle, createEnemySimulationRuntime, enemyCollisionRadius, ignoresObstacles } from './enemySimulation.js'
import {
  MARKET_SHUTTER_EJECT_MARGIN, bindMarketShutterZombiePool, ejectZombiesFromMarketShutter, lowerMarketShutter, marketShutterLive,
  marketShutterObstacles, planMarketShutter, raiseMarketShutter,
} from './marketShutter.js'
import { getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'

const SHUTTER = EXPANSION_BOSSES.B12.patterns.find((p) => p.id === 'b12_shutter')
const OBSTACLES = getStageObjectSightObstacles('stage8')
const E113 = ENEMY_TYPE_CODES.E113

afterEach(() => { lowerMarketShutter(); bindMarketShutterZombiePool(null) })

function plan() {
  // 로사리 (0, −9) — 셔터 줄은 로사리와 탈출구(z 14.5) 사이 +z 쪽.
  const p = planMarketShutter(SHUTTER, { stageId: 'stage8', playerX: 0, playerZ: -9, castIndex: 0, obstacles: OBSTACLES })
  expect(p).toBeTruthy()
  return p
}
const spawn = (pool, type, x, z) => pool.spawn({ type, x, y: 0, z, hp: 100, maxHp: 100, visualScale: 4 / 3 })
const wallObstacles = () => marketShutterObstacles(OBSTACLES, 0)
const inWall = (x, z, r) => {
  const half = marketShutterLive.thickness / 2
  return Math.abs(z - marketShutterLive.z) <= half + r && marketShutterLive.pieces.some(([a, b]) => x >= a - r && x <= b + r)
}

describe('셔터가 좀비 위에 내려올 때 — 벽 밖으로 꺼낸다', () => {
  it('벽 띠에 걸친 좀비만 면 밖(면 + 몸 반지름 + 0.02u)으로 — 중심이 띠 안이면 로사리 쪽, 중심이 띠 밖(가장자리만 걸침)이면 제 쪽. 다른 좀비·벽 조각은 그대로', () => {
    const p = plan()
    const pool = createEnemyEntityPool()
    bindMarketShutterZombiePool(pool, enemyCollisionRadius, ignoresObstacles)
    const [a, b] = p.pieces[0]
    // 2026-12-09: 조각이 노점에서 끊긴 끝 옆은 노점 몸이 막는 자리라 몸은 조각 안쪽 트인 곳에 둔다.
    const xs = [Math.max(a + 0.5, 0.6), (a + b) / 2, b - 0.5]
    const half = p.thicknessUnits / 2
    // 벽 띠 안(중심이 벽 안 · 로사리 반대쪽 가장자리 · 로사리 쪽 가장자리)과 띠 밖 하나.
    const inside = [spawn(pool, 'E113', xs[0], p.z), spawn(pool, 'E113', xs[1], p.z + half + 0.1), spawn(pool, 'E113', xs[2], p.z - half - 0.1)]
    const outside = spawn(pool, 'E113', xs[1], p.z + 2)
    const r = enemyCollisionRadius(E113)
    expect(raiseMarketShutter(p, { gameKey: 0, ownerKey: 'k', playerX: 0, playerZ: -9 })).toBe(true)
    // 벽에 구멍이 생기지 않았다(로사리가 줄 위에 있지 않으면 계획 조각 그대로 — 지름길 없음).
    expect(marketShutterLive.pieces).toEqual(p.pieces)
    // 중심이 띠 안(0번)·로사리 쪽 가장자리(2번) → 로사리(z −9) 쪽 = −z. 로사리 반대쪽 가장자리(1번, 중심이 띠 밖) → 제 쪽 = +z
    // (2026-12-09 — 벽 너머로 던지면 그 사이 노점을 뚫고 지나갔다, balanceqa 벽 통과).
    const expected = [-1, 1, -1]
    inside.forEach((h, i) => {
      expect(pool.posZ[h.index], String(i)).toBeCloseTo(p.z + expected[i] * (half + r + MARKET_SHUTTER_EJECT_MARGIN), 6)
      expect(collidesEnemyObstacle(pool.posX[h.index], pool.posZ[h.index], r, wallObstacles(), wallObstacles().length)).toBe(false)
    })
    expect(pool.posZ[outside.index]).toBeCloseTo(p.z + 2, 5)
    // 꺼낸 거리는 벽 두께 + 몸 지름 이하.
    expect(half * 2 + 2 * r + MARKET_SHUTTER_EJECT_MARGIN).toBeLessThan(1.2)
  })

  it('로사리가 줄 위에 서 있으면(구멍 ±0.6u 경우) 좀비마다 가까운 쪽으로', () => {
    const p = plan()
    const pool = createEnemyEntityPool()
    const [a, b] = p.pieces[p.pieces.length - 1]
    const x = b - 0.4 // 로사리 구멍에서 먼 자리
    const north = spawn(pool, 'E113', x, p.z - 0.05)
    const south = spawn(pool, 'E113', x - 0.8 > a ? x - 0.8 : x, p.z + 0.05)
    bindMarketShutterZombiePool(pool, enemyCollisionRadius, ignoresObstacles)
    const px = (p.pieces[0][0] + p.pieces[0][1]) / 2
    raiseMarketShutter(p, { gameKey: 0, ownerKey: 'k', playerX: px, playerZ: p.z })
    expect(pool.posZ[north.index]).toBeLessThan(p.z)
    expect(pool.posZ[south.index]).toBeGreaterThan(p.z)
  })

  it('장애물을 무시하는 종(달리기 좀비 등)은 건드리지 않는다, 풀이 묶이지 않았으면 아무 일도 없다', () => {
    const p = plan()
    const pool = createEnemyEntityPool()
    const [a, b] = p.pieces[0]
    const runner = spawn(pool, 'RZL', (a + b) / 2, p.z)
    expect(ignoresObstacles(pool.type[runner.index])).toBe(true)
    expect(ejectZombiesFromMarketShutter(pool, { z: p.z, thickness: p.thicknessUnits, pieces: p.pieces }, -1, enemyCollisionRadius, ignoresObstacles)).toBe(0)
    expect(pool.posZ[runner.index]).toBeCloseTo(p.z, 5)
    const plain = createEnemyEntityPool()
    const z0 = spawn(plain, 'E113', (a + b) / 2, p.z)
    raiseMarketShutter(p, { gameKey: 0, ownerKey: 'k', playerX: 0, playerZ: -9 }) // 묶인 풀 없음
    expect(plain.posZ[z0.index]).toBeCloseTo(p.z, 5)
  })

  it('벽이 선 6초 동안 로사리를 쫓는 좀비 24마리 중 벽 안에 박힌 좀비 0(실제 enemySimulation 이동)', () => {
    const p = plan()
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    bindMarketShutterZombiePool(pool, enemyCollisionRadius, ignoresObstacles)
    const half = p.thicknessUnits / 2
    const handles = []
    for (const [a, b] of p.pieces) {
      for (let k = 0; k < 8; k += 1) {
        const x = a + ((k + 0.5) / 8) * (b - a)
        handles.push(spawn(pool, 'E113', x, p.z + (k % 3 - 1) * half)) // 벽 띠 위·가운데·아래
        if (handles.length >= 24) break
      }
    }
    const playerX = 0
    const playerZ = -9
    const r = enemyCollisionRadius(E113)
    const bodyInPiece = (h) => Math.abs(pool.posZ[h.index] - p.z) <= half + r && p.pieces.some(([a, b]) => pool.posX[h.index] >= a - r && pool.posX[h.index] <= b + r)
    expect(handles.filter(bodyInPiece).length).toBe(handles.length) // 내려치기 전: 전부 벽 띠에 몸이 걸쳐 있다
    raiseMarketShutter(p, { gameKey: 0, ownerKey: 'k', playerX, playerZ })
    expect(handles.filter(bodyInPiece)).toEqual([])
    expect(handles.every((h) => pool.posZ[h.index] < p.z)).toBe(true) // 전부 로사리 쪽
    let embedded = 0
    for (let f = 0; f < 360; f += 1) {
      const obstacles = wallObstacles()
      runtime.step(pool, { delta: 1 / 60, playerX, playerZ, halfX: 9.36, halfZ: 18, elapsedSec: 160 + f / 60, stageId: 'stage8', obstacles, obstacleCount: obstacles.length })
      for (const h of handles) {
        if (pool.active[h.index] !== 1 || pool.generation[h.index] !== h.generation) continue
        if (inWall(pool.posX[h.index], pool.posZ[h.index], 0)) embedded += 1
      }
    }
    expect(embedded).toBe(0)
    // 모두 로사리 쪽에서 시작했다(벽 뒤에 갇혀 벽을 미는 좀비 없음).
    expect(r).toBeGreaterThan(0)
  })
})
