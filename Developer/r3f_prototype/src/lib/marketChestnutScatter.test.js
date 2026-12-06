// Stage 8 E115 군밤 장수 — 단계 C 세 알 흩뿌리기(기획 Planner/stage8_market_street_plan_20261205.md §7-2, §14-4 수치).
// 못박는 것: 세 알 · 착지 원 r 0.6u × 3 · 1.2u 안 · 예고 1.0초 내내 원이 보임 · 알마다 6(런타임 ×2 = 12) · 웅덩이 없음 ·
// 가만히 선 로사리는 한 알만 맞음 · 예고 표식과 탄 착지점이 같음 · 탄 상한 비용 3.
import { describe, expect, it } from 'vitest'
import { ENEMY_TYPE_CODES, createEnemyEntityPool } from './enemyEntityPool.js'
import { ENEMY_EVENT_PROJECTILE_ZOMBIE_FIRE, ENEMY_EVENT_PROJECTILE_ZOMBIE_TELEGRAPH, ENEMY_SIZE_MULTIPLIER, createEnemySimulationRuntime } from './enemySimulation.js'
import { E115_CHESTNUT, MARKET_TYPE_CODES } from './marketZombieContent.js'
import {
  MARKET_PROJECTILE_BEHAVIORS, PZ_STATE, SCATTER_DECAL_GRACE_MS, projectileZombieScatterPointInto, projectileZombieShotCost,
  spawnProjectileZombieTelegraphDecal, spawnProjectileZombieVolley,
} from './projectileZombieBehavior.js'
import { SHOT_KIND, SHOT_MOTION, createPlayerSlowState, createProjectileZombieShotPool } from './projectileZombieShotPool.js'
import { PLAYER_CONTACT_HALF_EXTENT } from './enemyProjectilePool.js'
import { ENEMY_STATS } from '../components/Enemy.jsx'

const DT = 1 / 60
const CODE = MARKET_TYPE_CODES.E115

function spawnChestnut(pool, x, z) {
  const handle = { index: -1, generation: 0 }
  const stats = ENEMY_STATS.E115
  expect(pool.spawnInto(handle, { type: 'E115', x, y: 0.3, z, hp: stats.hp, maxHp: stats.hp, visualScale: stats.scale * ENEMY_SIZE_MULTIPLIER, spawnTimer: 300 })).toBe(true)
  return { ...handle }
}

describe('E115 군밤 세 알(데이터)', () => {
  it('세 알 · 착지 원 r 0.6u · 1.2u 안 · 예고 + 비행 = 1.0초 · 알마다 6 · 웅덩이 없음 · 탄 비용 3', () => {
    const p = MARKET_PROJECTILE_BEHAVIORS[CODE]
    expect(ENEMY_TYPE_CODES.E115).toBe(CODE)
    expect(p.volley).toBe('scatter')
    expect(p.count).toBe(3)
    expect(E115_CHESTNUT.shots).toBe(3)
    expect(p.decalSize).toBe(0.6)
    expect(p.shot.p3).toBe(0.6)
    expect(p.telegraphMs + p.shot.p2).toBe(1000)
    expect(p.shot.damage).toBe(6) // 2026-12-06 탄 피해 상향 3 → 6
    expect(p.shot.endZoneMs ?? 0).toBe(0)
    expect(p.cooldownMs).toBe(9000)
    expect(E115_CHESTNUT.shotOffsetsU).toHaveLength(3)
    expect(Math.max(...E115_CHESTNUT.shotOffsetsU)).toBe(E115_CHESTNUT.spreadRadius)
    // 확정 자리를 덮는 알은 하나뿐(가만히 선 로사리는 한 알만 맞는다).
    const reach = E115_CHESTNUT.landingRadius + PLAYER_CONTACT_HALF_EXTENT
    expect(E115_CHESTNUT.shotOffsetsU.filter((r) => r <= reach)).toHaveLength(1)
    expect(projectileZombieShotCost(CODE)).toBe(3)
  })
})

describe('E115 군밤 세 알(행동)', () => {
  it('예고 표식 셋이 탄 착지점과 같고, 원은 착지 프레임까지 보이며, 가만히 선 로사리는 3(×2 전) 한 번만 맞는다', () => {
    const pool = createEnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const shots = createProjectileZombieShotPool()
    const slow = createPlayerSlowState()
    const nut = spawnChestnut(pool, 0, 0)
    const player = { x: 0.3, z: 4.2 }
    const event = {}
    let telegraphAt = -1
    let fireAt = -1
    let landedAt = -1
    let damage = 0
    let hits = 0
    const decalPoints = []
    let shotPoints = []
    let minLiveMarkers = Infinity
    for (let frame = 0; frame < 12 / DT && landedAt < 0; frame += 1) {
      const t = frame * DT * 1000
      runtime.step(pool, {
        delta: DT, playerX: player.x, playerZ: player.z, halfX: 9.36, halfZ: 18, elapsedSec: 60 + t / 1000,
        activeProjectileCount: 0, stageId: 'stage8', bossPressure: false, projectileZombieShotCount: shots.hostileCount,
      })
      while (runtime.events.drainInto(event)) {
        if (event.type === ENEMY_EVENT_PROJECTILE_ZOMBIE_TELEGRAPH && telegraphAt < 0) {
          telegraphAt = t
          spawnProjectileZombieTelegraphDecal({
            spawnDecal: (...args) => { decalPoints.push(args); return shots.spawnDecal(...args) },
          }, pool, event.index, event.generation)
        } else if (event.type === ENEMY_EVENT_PROJECTILE_ZOMBIE_FIRE && fireAt < 0) {
          fireAt = t
          const before = new Set()
          for (let i = 0; i < shots.capacity; i += 1) if (shots.active[i]) before.add(i)
          expect(spawnProjectileZombieVolley(shots, pool, event.index, event.generation)).toBe(3)
          for (let i = 0; i < shots.capacity; i += 1) {
            if (shots.active[i] && !before.has(i)) shotPoints.push([shots.p0[i], shots.p1[i], shots.motion[i]])
          }
        }
      }
      const lobsBefore = countLobs(shots)
      shots.step(DT, player.x, player.z, (_i, _g, dmg) => { damage += dmg; hits += 1 }, null, slow)
      if (telegraphAt >= 0) {
        let markers = 0
        for (let i = 0; i < shots.capacity; i += 1) if (shots.active[i] && shots.kind[i] === SHOT_KIND.DECAL_MARKER) markers += 1
        if (fireAt >= 0 && lobsBefore > 0 && countLobs(shots) === 0) landedAt = t
        // 확정부터 착지 직전 프레임까지 원 셋이 모두 떠 있어야 한다.
        if (landedAt < 0) minLiveMarkers = Math.min(minLiveMarkers, markers)
      }
    }
    expect(telegraphAt).toBeGreaterThanOrEqual(0)
    expect(fireAt - telegraphAt).toBeGreaterThanOrEqual(500 - DT * 1000)
    expect(landedAt).toBeGreaterThan(0)
    expect(minLiveMarkers).toBe(3)
    // 표식 셋: DECAL_MARKER, r 0.6u, 확정 → 착지 1000ms + 프레임 여유.
    expect(decalPoints).toHaveLength(3)
    for (const args of decalPoints) {
      expect(args[2]).toBe(SHOT_KIND.DECAL_MARKER)
      expect(args[3]).toBe(0.6)
      expect(args[4]).toBe(1000 + SCATTER_DECAL_GRACE_MS)
    }
    // 확정 자리(예고 시작 순간 로사리 자리) 둘레 1.2u 안, 서로 다른 세 점, 하나만 확정 자리를 덮는다.
    const hx = pool.homeX[nut.index]
    const hz = pool.homeZ[nut.index]
    expect(hx).toBeCloseTo(player.x, 5)
    expect(hz).toBeCloseTo(player.z, 5)
    const dists = decalPoints.map((a) => Math.hypot(a[0] - hx, a[1] - hz))
    dists.forEach((d) => expect(d).toBeLessThanOrEqual(E115_CHESTNUT.spreadRadius + 1e-6))
    expect(dists.filter((d) => d <= 0.6 + PLAYER_CONTACT_HALF_EXTENT)).toHaveLength(1)
    // 탄 셋은 LOB이고 착지점이 표식과 같다.
    expect(shotPoints).toHaveLength(3)
    shotPoints.forEach(([x, z, motion], k) => {
      expect(motion).toBe(SHOT_MOTION.LOB)
      expect(x).toBeCloseTo(decalPoints[k][0], 5)
      expect(z).toBeCloseTo(decalPoints[k][1], 5)
    })
    // 가만히 선 로사리: 한 알, 6(런타임에서 ×2 = 12).
    expect(hits).toBe(1)
    expect(damage).toBe(6)
    expect(pool.state[nut.index]).not.toBe(PZ_STATE.TELEGRAPH)
  })

  it('착지점은 결정적이다 — 같은 슬롯·세대·확정 자리면 같은 세 점', () => {
    const pool = createEnemyEntityPool()
    const nut = spawnChestnut(pool, 1, 1)
    pool.homeX[nut.index] = 2.5; pool.homeZ[nut.index] = -3.25
    pool.runDirX[nut.index] = 0.6; pool.runDirZ[nut.index] = -0.8
    const a = [0, 1, 2].map((k) => ({ ...projectileZombieScatterPointInto(pool, nut.index, k, {}) }))
    const b = [0, 1, 2].map((k) => ({ ...projectileZombieScatterPointInto(pool, nut.index, k, {}) }))
    expect(a).toEqual(b)
    // 120°씩 벌어진다.
    const ang = a.map((pt) => Math.atan2(pt.x - 2.5, pt.z + 3.25))
    const gap = (x, y) => Math.abs(((x - y + 3 * Math.PI) % (2 * Math.PI)) - Math.PI)
    expect(gap(ang[0], ang[1])).toBeCloseTo((2 * Math.PI) / 3, 5)
    expect(gap(ang[1], ang[2])).toBeCloseTo((2 * Math.PI) / 3, 5)
  })
})

function countLobs(shots) {
  let n = 0
  for (let i = 0; i < shots.capacity; i += 1) if (shots.active[i] && shots.motion[i] === SHOT_MOTION.LOB) n += 1
  return n
}
