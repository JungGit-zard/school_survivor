// Stage 8 치프 E119 떡메 장사 — 단계 C 원형 내려치기 'slam'(기획 Planner/stage8_market_street_plan_20261205.md §7-2).
// 못박는 것: 8초 주기 · 1.25초 빨간 원(2026-12-06 1.0 → 1.25초) r 2.5u(인증 스냅샷 disk) · 로사리 12(1회) · 원 안 좀비 60 최대 3기(가까운 순, 치프 제외) ·
// 비키면 0 · 예고·내려침 동안 제자리·접촉 0 · 노점 피해는 아직 없음(§5-7 결정 대기).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ENEMY_TYPE_CODES, EnemyEntityPool } from './enemyEntityPool.js'
import { ENEMY_RUNTIME_HP, ENEMY_SIZE_MULTIPLIER, ENEMY_SPAWN_REVEAL_MS, createEnemySimulationRuntime } from './enemySimulation.js'
import { clearExpansionAttacks, expansionAttackSnapshots } from './expansionAttackRuntime.js'
import { E119_MALLET, MARKET_TYPE_CODES } from './marketZombieContent.js'
import { E119_CODE, N2_STATE_APPROACH, N2_STATE_ATTACK, N2_STATE_TELEGRAPH, isMalletTargetTypeCode } from './novelZombie2Behavior.js'
import { isChiefType } from './stageChiefContent.js'
import { STALL_STAGE_RULES } from './bungeoppangStall.js'
import { ENEMY_STATS } from '../components/Enemy.jsx'

const DT = 1 / 60
const S8 = { halfX: 9.36, halfZ: 18 }

beforeEach(() => { clearExpansionAttacks() })
afterEach(() => { clearExpansionAttacks() })

function spawn(pool, id, x, z, { spawnTimer = ENEMY_SPAWN_REVEAL_MS + 1 } = {}) {
  const code = ENEMY_TYPE_CODES[id]
  const life = ENEMY_RUNTIME_HP[code] || 10
  const handle = pool.spawn({ type: id, x, y: 0, z, hp: life, maxHp: life, visualScale: (ENEMY_STATS[id]?.scale ?? 1) * ENEMY_SIZE_MULTIPLIER, spawnTimer })
  expect(handle, `${id} spawn`).not.toBeNull()
  return handle
}

function makeStep(runtime, pool, hitsOut = null) {
  return (player) => {
    let damage = 0
    runtime.step(pool, {
      delta: DT, playerX: player.x, playerZ: player.z, ...S8, elapsedSec: 80, activeProjectileCount: 0, stageId: 'stage8',
      onContact: (_i, _g, _x, _y, _z, value) => { damage += value },
    })
    if (hitsOut) runtime.novel2.drainBallHits((index, generation, dmg) => hitsOut.push({ index, generation, dmg }))
    return damage
  }
}

describe('E119 떡메 장사(데이터)', () => {
  it('치프 · 8초 · 6u · 1.25초 · r 2.5u · 로사리 12 · 좀비 60 × 3 · 노점 15는 아직 적용 안 함', () => {
    expect(E119_CODE).toBe(MARKET_TYPE_CODES.E119)
    expect(isChiefType('E119')).toBe(true)
    expect(E119_MALLET).toMatchObject({
      firstDelayMs: 2500, cooldownMs: 8000, triggerDistance: 6, telegraphMs: 1250, radius: 2.5,
      damage: 12, zombieDamage: 60, maxZombieHitsPerSlam: 3, stallDamage: 15,
    })
    // 맞는 좀비: 시장 일반 종(떨이 손님 E113 포함)·리어카 대상. 치프 자신·E08 코인은 아니다.
    expect(isMalletTargetTypeCode(MARKET_TYPE_CODES.E113)).toBe(true)
    expect(isMalletTargetTypeCode(MARKET_TYPE_CODES.E117)).toBe(true)
    expect(isMalletTargetTypeCode(ENEMY_TYPE_CODES.E79)).toBe(true)
    expect(isMalletTargetTypeCode(E119_CODE)).toBe(false)
    expect(isMalletTargetTypeCode(16)).toBe(false)
    // 노점 규칙은 그대로(떨이 손님만 깎는다) — 떡메 노점 피해는 결정 대기.
    expect(STALL_STAGE_RULES.stage8.stallDamagers).toBe('saleCrowd')
  })
})

describe('E119 떡메 장사(행동)', () => {
  it('가만히 선 로사리(원 안): 치프 앞 2.5u 중심 1.25초 원 → 12 한 번, 예고·내려침 동안 치프는 제자리', () => {
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const step = makeStep(runtime, pool)
    const chief = spawn(pool, 'E119', 0, -4, { spawnTimer: 3000 })
    const player = { x: 0.4, z: 0 }
    for (let f = 0; f < 3 / DT && pool.state[chief.index] !== N2_STATE_TELEGRAPH; f += 1) step(player)
    expect(pool.state[chief.index]).toBe(N2_STATE_TELEGRAPH)
    const disk = [...expansionAttackSnapshots.values()].find((s) => s.type === 'E119')
    expect(disk).toMatchObject({ shape: 'disk', patternId: 'e119_slam', rangeUnits: 2.5, windupMs: 1250, damage: 12 })
    const x0 = pool.posX[chief.index]
    const z0 = pool.posZ[chief.index]
    const len = Math.hypot(player.x - x0, player.z - z0)
    expect(disk.originXZ[0]).toBeCloseTo(x0 + (player.x - x0) / len * E119_MALLET.centerAheadUnits, 4)
    expect(disk.originXZ[1]).toBeCloseTo(z0 + (player.z - z0) / len * E119_MALLET.centerAheadUnits, 4)
    let damage = 0
    let sawAttack = false
    for (let f = 0; f < 1.5 / DT; f += 1) {
      damage += step(player)
      if (pool.state[chief.index] === N2_STATE_ATTACK) sawAttack = true
      if (pool.state[chief.index] === N2_STATE_TELEGRAPH || pool.state[chief.index] === N2_STATE_ATTACK) {
        expect(Math.hypot(pool.posX[chief.index] - x0, pool.posZ[chief.index] - z0)).toBeLessThan(1e-4)
      }
    }
    expect(sawAttack).toBe(true)
    expect(damage).toBe(12)
    // 다음 내려침은 예고 시작 8초 뒤(그 전에는 다시 예고하지 않는다).
    let again = -1
    for (let f = 0; f < 9 / DT && again < 0; f += 1) {
      step(player)
      if (pool.state[chief.index] === N2_STATE_TELEGRAPH) again = f * DT
    }
    expect(again + 1.5).toBeGreaterThanOrEqual(8 - 2 * DT) // 위 루프 1.5초 + 여기까지 = 예고 시작부터
  })

  it('예고 중 원 밖으로 비키면 0', () => {
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const step = makeStep(runtime, pool)
    const chief = spawn(pool, 'E119', 0, -4, { spawnTimer: 3000 })
    const player = { x: 0, z: 0 }
    for (let f = 0; f < 3 / DT && pool.state[chief.index] !== N2_STATE_TELEGRAPH; f += 1) step(player)
    expect(pool.state[chief.index]).toBe(N2_STATE_TELEGRAPH)
    let damage = 0
    for (let f = 0; f < 1.25 / DT; f += 1) {
      player.x = Math.min(4, player.x + 4 * DT) // 4u/s로 옆으로 — 0.7초 뒤 원(r 2.5u) 밖
      damage += step(player)
    }
    expect(damage).toBe(0)
  })

  it('원 안 일반 좀비는 가까운 순 3기만 60, 원 밖·치프는 안 맞는다', () => {
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const hits = []
    const step = makeStep(runtime, pool, hits)
    const chief = spawn(pool, 'E119', 0, -4, { spawnTimer: 3000 })
    const player = { x: 0, z: 0 }
    for (let f = 0; f < 3 / DT && pool.state[chief.index] !== N2_STATE_TELEGRAPH; f += 1) step(player)
    expect(pool.state[chief.index]).toBe(N2_STATE_TELEGRAPH)
    hits.length = 0
    // 원(중심 = 치프 앞 2.5u ≈ (0, −1.5), r 2.5u) 안 넷 + 밖 하나. 예고 1.25초 동안 로사리 쪽으로 걸어도(0.52u/s) 원 안에 남는다.
    spawn(pool, 'E113', 0.3, -1.2); spawn(pool, 'E113', -0.6, -1.4); spawn(pool, 'E113', 0.2, -0.6); spawn(pool, 'E113', 1.0, -0.4)
    const far = spawn(pool, 'E113', 0, 6)
    for (let f = 0; f < 1.4 / DT && hits.length === 0; f += 1) step(player)
    expect(hits).toHaveLength(3)
    hits.forEach((h) => expect(h.dmg).toBe(60))
    const hitIdx = new Set(hits.map((h) => h.index))
    expect(hitIdx.has(chief.index)).toBe(false)
    expect(hitIdx.has(far.index)).toBe(false)
    expect(pool.state[chief.index]).toBe(N2_STATE_ATTACK)
    // 판정은 한 번뿐.
    for (let f = 0; f < 1 / DT; f += 1) step(player)
    expect(hits).toHaveLength(3)
    expect([N2_STATE_APPROACH, 10]).toContain(pool.state[chief.index])
  })

  it('고르는 순서: 원 중심에 가까운 순, 원 밖은 빼고 3기까지', () => {
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const chief = spawn(pool, 'E119', 0, -6)
    const a = spawn(pool, 'E113', 2.0, 0)   // 2.0
    const b = spawn(pool, 'E113', 0.5, 0)   // 0.5
    const c = spawn(pool, 'E113', 0, 1.2)   // 1.2
    const d = spawn(pool, 'E113', 0, -2.4)  // 2.4
    const e = spawn(pool, 'E113', 2.6, 0)   // 2.6 — 원 밖
    const rt = runtime.novel2
    rt.ballHits.length = 0
    expect(rt._malletHitZombies(pool, chief.index, 0, 0)).toBe(3)
    const got = []
    for (let i = 0; i < rt.ballHits.length; i += 5) got.push(rt.ballHits[i])
    expect(got).toEqual([b.index, c.index, a.index])
    expect(got).not.toContain(d.index)
    expect(got).not.toContain(e.index)
  })
})
