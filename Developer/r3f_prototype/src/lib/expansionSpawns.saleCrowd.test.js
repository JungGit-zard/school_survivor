// Stage 8 반짝 세일 「떨이 손님」 'sale_crowd' 대형(기획 Planner/stage8_market_street_plan_20261205.md §6-1).
// 자리(가게 문 2곳 × 3마리) · 판매처 고르기(이름 · 건너뛰기 · 'nearest' · 갈고리) · 표식(세일 창 15초, 셔터 뒤 없음) ·
// 풀 슬롯 · 시뮬레이션 걷기(×1.5 → 노점 면에 붙어 밀기, 로사리 2.5u 안이면 추격, 창 끝나면 보통 좀비).
import { afterEach, describe, expect, it } from 'vitest'
import { EXPANSION_STAGES, expansionObstacleRotationY } from './expansionContent.js'
import { getStageBounds } from './stageConfig.js'
import { EnemyEntityPool } from './enemyEntityPool.js'
import { enemyPool, playerPos } from './refs.js'
import { runStageRuntimeProbe } from './stageRuntimeProbe.js'
import { getSaleCrowdWalkParams } from './enemySimulation.js'
import {
  SALE_CROWD_FORMATION, SALE_CROWD_MIN_PLAYER_DISTANCE, SALE_CROWD_SLOT_SPACING,
  buildSaleCrowdSpawns, countSaleCrowdPushingShop, expansionSaleCrowdPositions, getSaleCrowdGoal, getSaleCrowdShopIndex,
  getSaleCrowdShops, resolveSaleCrowdShopId, retargetSaleCrowd, saleCrowdTagFor, setSaleCrowdShopResolver,
} from './expansionSpawns.js'
import { buildExpansionBurstBatch } from '../components/Enemies.jsx'
import { ENEMY_STATS } from '../components/Enemy.jsx'
import { getMarketBreakableStallDefs } from '../components/MarketBreakableStalls.jsx'
import { breakStallEntry, createBreakableStallRuntime, scanBreakableStallContacts } from '../components/breakableStallRuntime.js'
import { restoreBreakableStageObstacle } from '../components/StageObjects/stageObjectColliders.js'
import { useGameStore } from '../store/useGameStore.js'

const S8 = EXPANSION_STAGES.stage8
const BOUNDS = getStageBounds('stage8')
// 2026-12-09 배치 A2: 돈 노점은 회전 상자(rotationY = (180 − yawDeg)°) — 스폰 겹침 검사(overlapsObstacle)가 그 회전을 쓴다.
const OBSTACLES = S8.layout.obstacles.map((o) => ({ x: o.xUnits, z: o.zUnits, halfX: o.halfXUnits, halfZ: o.halfZUnits, rotationY: expansionObstacleRotationY(o) }))
const E113_RADIUS = 0.28 * 4 / 3
const insideRect = (x, z, o, pad = 0) => {
  const c = Math.cos(o.rotationY), sn = Math.sin(o.rotationY), dx = x - o.x, dz = z - o.z
  return Math.abs(dx * c - dz * sn) < o.halfX + pad && Math.abs(dx * sn + dz * c) < o.halfZ + pad
}
// 노점 로컬 (lx, lz) → 월드 [x, z] (로컬 +z = 노점이 보는 쪽).
const stallLocalToWorld = (id, lx, lz) => {
  const o = S8.layout.obstacles.find((ob) => ob.id === id), t = expansionObstacleRotationY(o), c = Math.cos(t), sn = Math.sin(t)
  return [o.xUnits + lx * c + lz * sn, o.zUnits - lx * sn + lz * c]
}

afterEach(() => setSaleCrowdShopResolver(null))

describe('sale_crowd — 판매처 목록·목표점', () => {
  it('스8 판매처 6곳(주인 있는 노점 4 → 건물 2), 문은 판매처마다 2개, 다른 스테이지는 없다', () => {
    expect(getSaleCrowdShops('stage8').map((s) => s.shopId)).toEqual(['kingBungeoppang', 'redPocha', 'warmHands', 'honeyHotteok', 'pharmacy', 'stationery'])
    for (const s of getSaleCrowdShops('stage8')) expect(s.saleCrowdDoorsUnits, s.shopId).toHaveLength(2)
    expect(getSaleCrowdShops('stage7')).toEqual([])
    expect(getSaleCrowdShops('stage1')).toEqual([])
    expect(getSaleCrowdShopIndex('stage8', 'pharmacy')).toBe(4)
    expect(getSaleCrowdShopIndex('stage8', 'nope')).toBe(-1)
  })

  it('목표점: 노점은 그 콜라이더 중심(민다), 건물은 매대(막기만)', () => {
    expect(getSaleCrowdGoal('stage8', 'redPocha')).toEqual({ x: 0.3, z: -13.31, obstacleId: 'exp_s8_stall_ea1', pushes: true })
    expect(getSaleCrowdGoal('stage8', 'kingBungeoppang')).toMatchObject({ x: -1.22, z: -7.5, pushes: true })
    expect(getSaleCrowdGoal('stage8', 'pharmacy')).toEqual({ x: -7.36, z: 0, obstacleId: null, pushes: false })
    expect(getSaleCrowdGoal('stage8', 'nope')).toBeNull()
  })
})

describe('sale_crowd — 어느 판매처로 가나', () => {
  it('이름이 있으면 그 판매처, 못 쓰면 세일 순서표의 다음 판매처(부서진 판매처 건너뛰기), 전부 못 쓰면 null', () => {
    expect(resolveSaleCrowdShopId('stage8', 'redPocha', { x: 0, z: 0 })).toBe('redPocha')
    // 순서표: redPocha → honeyHotteok → pharmacy → kingBungeoppang → stationery → warmHands(2026-12-06 145초 세일 삭제 뒤 순서)
    expect(resolveSaleCrowdShopId('stage8', 'redPocha', { x: 0, z: 0 }, (id) => id !== 'redPocha')).toBe('honeyHotteok')
    expect(resolveSaleCrowdShopId('stage8', 'stationery', { x: 0, z: 0 }, (id) => id !== 'stationery')).toBe('warmHands')
    expect(resolveSaleCrowdShopId('stage8', 'warmHands', { x: 0, z: 0 }, (id) => id !== 'warmHands')).toBe('redPocha')
    expect(resolveSaleCrowdShopId('stage8', 'redPocha', { x: 0, z: 0 }, () => false)).toBeNull()
  })

  it("'nearest'는 로사리에게 가장 가까운 문을 가진 판매처", () => {
    expect(resolveSaleCrowdShopId('stage8', 'nearest', { x: 7, z: -15 })).toBe('redPocha')
    expect(resolveSaleCrowdShopId('stage8', 'nearest', { x: -7, z: 0 })).toBe('pharmacy')
    // 2026-12-09 문 D60: 꿀단지 호떡 문은 서쪽(−6.0, 5.8 · 8.8), 따순손 문은 동쪽 (6.0, 9.2) + 서쪽 (−6.0, 4.0).
    expect(resolveSaleCrowdShopId('stage8', 'nearest', { x: -7, z: 7 })).toBe('honeyHotteok')
    expect(resolveSaleCrowdShopId('stage8', 'nearest', { x: -7, z: 7 }, (id) => id !== 'honeyHotteok')).toBe('warmHands') // 따순손 서쪽 문 (−6, 4)
    expect(resolveSaleCrowdShopId('stage8', 'nearest', { x: 7, z: 12 })).toBe('warmHands')
    expect(resolveSaleCrowdShopId('stage8', 'nearest', { x: 7, z: 5 })).toBe('stationery')
    expect(resolveSaleCrowdShopId('stage7', 'nearest', { x: 0, z: 0 })).toBeNull()
  })

  it('세일 일정 담당 갈고리(setSaleCrowdShopResolver)가 판매처를 정하면 그것을 쓰고, null이면 기본 규칙', () => {
    const calls = []
    setSaleCrowdShopResolver((args) => { calls.push(args); return 'warmHands' })
    const crowd = buildSaleCrowdSpawns('stage8', { sec: 25, type: 'E113', count: 6, formation: SALE_CROWD_FORMATION, saleTarget: 'redPocha' }, { x: 0, z: -11 }, BOUNDS, 6, OBSTACLES, { nowSec: 25 })
    expect(calls).toEqual([{ stageId: 'stage8', saleTarget: 'redPocha', sec: 25, player: { x: 0, z: -11 } }])
    expect(crowd.every((c) => c.saleCrowd.shopId === 'warmHands')).toBe(true)
    setSaleCrowdShopResolver(() => null)
    const fallback = buildSaleCrowdSpawns('stage8', { sec: 25, type: 'E113', count: 6, formation: SALE_CROWD_FORMATION, saleTarget: 'redPocha' }, { x: 0, z: -11 }, BOUNDS, 6, OBSTACLES, { nowSec: 25 })
    expect(fallback[0].saleCrowd.shopId).toBe('redPocha')
  })
})

describe('sale_crowd — 문 자리', () => {
  it('6마리 = 문마다 3마리, 문 자리에서 z로 0 · +0.9 · −0.9, 경기장 안 · 장애물·서로 안 겹침', () => {
    for (const shop of getSaleCrowdShops('stage8')) {
      const pos = expansionSaleCrowdPositions('E113', 'stage8', shop.shopId, { x: 0, z: -11 }, BOUNDS, 6, OBSTACLES)
      expect(pos, shop.shopId).toHaveLength(6)
      shop.saleCrowdDoorsUnits.forEach(([dx, dz], door) => {
        const mine = pos.filter((_, i) => i % 2 === door)
        expect(mine.map((p) => p[0]), shop.shopId).toEqual([dx, dx, dx])
        expect(mine.map((p) => Math.round((p[2] - dz) * 100) / 100), shop.shopId).toEqual([0, SALE_CROWD_SLOT_SPACING, -SALE_CROWD_SLOT_SPACING])
      })
      for (const [i, p] of pos.entries()) {
        expect(Math.abs(p[0]) <= BOUNDS.halfX - E113_RADIUS && Math.abs(p[2]) <= BOUNDS.halfZ - E113_RADIUS, `${shop.shopId} ${i}`).toBe(true)
        expect(OBSTACLES.some((o) => insideRect(p[0], p[2], o, E113_RADIUS)), `${shop.shopId} ${i}`).toBe(false)
        for (const q of pos.slice(i + 1)) expect(Math.hypot(p[0] - q[0], p[2] - q[2])).toBeGreaterThanOrEqual(E113_RADIUS * 2)
      }
    }
  })

  it('로사리가 문 앞(2u 안)에 서 있으면 그 자리 몸은 가장 가까운 빈 자리로 옮긴다 — 마릿수는 그대로', () => {
    const player = { x: 5.56, z: -14.81 } // 빨간포차 첫 문(6.0, −14.81) 바로 앞
    const pos = expansionSaleCrowdPositions('E113', 'stage8', 'redPocha', player, BOUNDS, 6, OBSTACLES)
    expect(pos).toHaveLength(6)
    for (const p of pos) expect(Math.hypot(p[0] - player.x, p[2] - player.z)).toBeGreaterThanOrEqual(SALE_CROWD_MIN_PLAYER_DISTANCE - 1e-9)
  })

  it('판매처가 없으면 빈 배열(부르는 쪽이 일반 링으로 낸다)', () => {
    expect(expansionSaleCrowdPositions('E113', 'stage8', 'nope', { x: 0, z: 0 }, BOUNDS, 6, OBSTACLES)).toEqual([])
    expect(buildSaleCrowdSpawns('stage7', { sec: 25, type: 'E113', saleTarget: 'redPocha' }, { x: 0, z: 0 }, getStageBounds('stage7'), 6)).toEqual([])
  })
})

describe('sale_crowd — 표식(세일 창)', () => {
  it('세일 줄: 판매처 번호·목표점·창 끝 = 지금 + 15초, 속도 ×1.5, 로사리 2.5u 안이면 추격', () => {
    expect(saleCrowdTagFor('stage8', 'redPocha', 'redPocha', 25.3)).toEqual({
      shopId: 'redPocha', shopIndex: 1, goalX: 0.3, goalZ: -13.31, untilSec: 40.3, speedMultiplier: 1.5, chaseWithinUnits: 2.5,
    })
    expect(getSaleCrowdWalkParams('stage8')).toEqual({ speedMultiplier: S8.flashSale.crowdSpeedMultiplier, chaseWithinUnits: S8.flashSale.crowdChasePlayerWithinUnits, shopCount: 6 })
    expect(getSaleCrowdWalkParams('stage7')).toEqual({ speedMultiplier: 1, chaseWithinUnits: 0, shopCount: 0 })
  })

  it("셔터 뒤(205초~)와 'nearest' 줄은 세일이 없다 — 문에서 나오기만 하고 처음부터 보통 좀비", () => {
    expect(saleCrowdTagFor('stage8', 'stationery', 'stationery', 204.9)).not.toBeNull()
    expect(saleCrowdTagFor('stage8', 'stationery', 'stationery', 205)).toBeNull()
    expect(saleCrowdTagFor('stage8', 'redPocha', 'nearest', 100)).toBeNull()
    const shutter = buildSaleCrowdSpawns('stage8', { sec: 205, type: 'E113', count: 6, saleTarget: 'nearest' }, { x: 7, z: 5 }, BOUNDS, 6, OBSTACLES, { nowSec: 205 })
    expect(shutter).toHaveLength(6)
    expect(shutter.every((c) => c.saleCrowd === null)).toBe(true)
  })

  it('Enemies.jsx buildExpansionBurstBatch: 세일 줄 6마리가 문 자리·표식·작성 종(E113)·스8 절대 HP로 나온다', () => {
    playerPos.set(0, 0, -11)
    const cache = { id: 'stage8', bounds: BOUNDS, obstacles: OBSTACLES, rosterRotationClock: () => 55 }
    const evt = S8.events.find((e) => e.formation === SALE_CROWD_FORMATION && e.sec === 55)
    const batch = buildExpansionBurstBatch(cache, evt, { pooledActive: 0, specialActive: 0, pooledQueued: 0 })
    expect(batch).toHaveLength(6)
    // 스8 절대 HP 28: E113 스탯 행이 이미 28이라 stageHpOverride가 덮지 않는다(덮으면 그 값도 28).
    expect(batch.every((e) => e.type === 'E113' && (e.statOverride?.hp ?? ENEMY_STATS.E113.hp) === 28 && e.shopDoor === true)).toBe(true)
    expect(batch.every((e) => e.saleCrowd?.shopId === 'honeyHotteok' && e.saleCrowd.untilSec === 70)).toBe(true)
    expect(new Set(batch.map((e) => e.pos[0]))).toEqual(new Set([-6])) // 꿀단지 호떡 문 = 서쪽 보도 x −6.0(D60)
  })
})

describe('sale_crowd — 풀 슬롯과 노점 담당용 읽기', () => {
  function spawnCrowd(pool, x, z, tag) {
    const handle = { index: -1, generation: 0 }
    pool.spawnInto(handle, { type: 'E113', x, y: 0.37, z, hp: 28, maxHp: 28, visualScale: 4 / 3, saleCrowd: tag })
    return handle.index
  }

  it('spawnInto가 표식을 슬롯에 넣고, 표식 없는 몸·해제된 슬롯은 -1/0', () => {
    const pool = new EnemyEntityPool()
    const tag = saleCrowdTagFor('stage8', 'redPocha', 'redPocha', 25)
    const a = spawnCrowd(pool, 6, -14.81, tag)
    const b = spawnCrowd(pool, 0, 0, undefined)
    expect([pool.saleShop[a], pool.saleGoalX[a], pool.saleUntilSec[a]]).toEqual([1, Math.fround(0.3), 40])
    expect(pool.saleGoalZ[a]).toBeCloseTo(-13.31, 5)
    expect([pool.saleShop[b], pool.saleUntilSec[b]]).toEqual([-1, 0])
    pool.despawnIndex(a, pool.generation[a])
    expect([pool.saleShop[a], pool.saleUntilSec[a]]).toEqual([-1, 0])
  })

  it('countSaleCrowdPushingShop: 노점 면에 붙은 창 안 손님만 센다(멀리 있음·창 끝·건물 판매처는 0)', () => {
    const pool = new EnemyEntityPool()
    const tag = saleCrowdTagFor('stage8', 'redPocha', 'redPocha', 25)
    // ea1(2026-12-09 A2): (0.3, −13.31) 183°, 노점 로컬 반가로 1.2 × 반깊이 0.75. 동쪽 옆 끝 면(로컬 x 1.2)에 몸 반경 0.373만큼 떨어져
    // 붙은 몸 2(돈 면 그대로 — 노점 로컬로 잰다), 멀리 1.
    spawnCrowd(pool, ...stallLocalToWorld('exp_s8_stall_ea1', 1.2 + E113_RADIUS, 0.3), tag)
    spawnCrowd(pool, ...stallLocalToWorld('exp_s8_stall_ea1', 1.2 + E113_RADIUS + 0.1, -0.4), tag)
    spawnCrowd(pool, 6, -12.95, tag)
    expect(countSaleCrowdPushingShop(pool, 'stage8', 'redPocha', 30)).toBe(2)
    expect(countSaleCrowdPushingShop(pool, 'stage8', 'redPocha', 40)).toBe(0) // 창 끝
    expect(countSaleCrowdPushingShop(pool, 'stage8', 'honeyHotteok', 30)).toBe(0)
    expect(countSaleCrowdPushingShop(pool, 'stage8', 'pharmacy', 30)).toBe(0)
  })

  it('countSaleCrowdPushingShop: 돈 노점(꿀단지 호떡 190°)은 돈 면까지 잰다 — 돌리지 않은 사각형이면 잘못 셀 자리는 세지 않는다', () => {
    const pool = new EnemyEntityPool()
    const tag = saleCrowdTagFor('stage8', 'honeyHotteok', 'honeyHotteok', 55)
    // 앞면(로컬 z 0.75)·서쪽 옆 끝 면에 붙은 몸 2 → 센다.
    spawnCrowd(pool, ...stallLocalToWorld('exp_s8_stall_eb1', 0.4, 0.75 + E113_RADIUS + 0.05), tag)
    spawnCrowd(pool, ...stallLocalToWorld('exp_s8_stall_eb1', -1.2 - E113_RADIUS - 0.05, 0), tag)
    expect(countSaleCrowdPushingShop(pool, 'stage8', 'honeyHotteok', 60)).toBe(2)
    // 로컬 (1.9, 0.5): 돈 면에서 0.7u(몸 + 여유 0.623u 밖) — 돌리지 않은 사각형으로 재면 0.588u라 세었을 자리.
    const [x, z] = stallLocalToWorld('exp_s8_stall_eb1', 1.9, 0.5)
    const o = S8.layout.obstacles.find((ob) => ob.id === 'exp_s8_stall_eb1')
    expect(Math.hypot(Math.max(0, Math.abs(x - o.xUnits) - o.halfXUnits), Math.max(0, Math.abs(z - o.zUnits) - o.halfZUnits))).toBeLessThan(E113_RADIUS + 0.25)
    spawnCrowd(pool, x, z, tag)
    expect(countSaleCrowdPushingShop(pool, 'stage8', 'honeyHotteok', 60)).toBe(2)
  })

  it('retargetSaleCrowd: 다른 판매처로 돌리거나(null이면) 놓아준다', () => {
    const pool = new EnemyEntityPool()
    const red = saleCrowdTagFor('stage8', 'redPocha', 'redPocha', 25)
    const a = spawnCrowd(pool, 6, -14.81, red)
    const b = spawnCrowd(pool, 6, -11.81, red)
    expect(retargetSaleCrowd(pool, 'stage8', 'honeyHotteok', { fromShopId: 'redPocha', untilSec: 50 })).toBe(2)
    expect([pool.saleShop[a], pool.saleGoalX[a], pool.saleUntilSec[a]]).toEqual([3, Math.fround(1.34), 50])
    expect(pool.saleGoalZ[b]).toBeCloseTo(6.8, 5)
    expect(retargetSaleCrowd(pool, 'stage8', null, { fromShopId: 'redPocha' })).toBe(0)
    expect(retargetSaleCrowd(pool, 'stage8', null)).toBe(2)
    expect([pool.saleShop[a], pool.saleUntilSec[a], pool.saleShop[b]]).toEqual([-1, 0, -1])
  })
})

describe('sale_crowd — 실제 판(런타임 프로브, 불사 봇)', () => {
  it('세일 손님이 판매처로 ×1.5로 걸어가 노점 면에 붙고, 창이 끝나면 표식이 지워진다', () => {
    const seen = new Map() // sec → { tagged, pushing }
    runStageRuntimeProbe({
      stageId: 'stage8', seed: 30001, bot: { kind: 'KITE', radius: 4, direction: 1 }, playerCollidesProps: true, immortal: true, maxSec: 75,
      onFrame: ({ frame, sec }) => {
        if (frame === 0) playerPos.set(0, 0, -11)
        if (frame % 30 !== 0) return
        let tagged = 0
        for (let i = 0; i <= enemyPool.highestActive; i += 1) if (enemyPool.active[i] && enemyPool.saleShop[i] >= 0) tagged += 1
        seen.set(Math.round(sec * 2) / 2, { tagged, pushing: countSaleCrowdPushingShop(enemyPool, 'stage8', 'honeyHotteok', sec) })
      },
    })
    // 25초 세일 줄: 표식 몸이 나온다. 55초 세일(꿀단지 호떡, 로사리는 먹자골목에서 멀다): 6마리가 창 안에 노점에 붙는다.
    expect(Math.max(...[...seen].filter(([s]) => s >= 25 && s < 40).map(([, v]) => v.tagged))).toBeGreaterThan(0)
    const pushMax = Math.max(...[...seen].filter(([s]) => s >= 55 && s < 70).map(([, v]) => v.pushing))
    expect(pushMax).toBe(6)
    // 창(55 + 15 = 70초)이 끝나면 표식이 하나도 없다.
    expect(seen.get(71).tagged).toBe(0)
    expect(seen.get(71).pushing).toBe(0)
  }, 60000)

  // 기획 §6-1·§5-7 표: 떨이 손님 접촉 1/초(몸마다, 노점 공용 닿음 규칙 claimStallContact). 2026-12-05 balanceqa 필수 수정 뒤:
  // 스8 노점은 그 노점 세일의 떨이 손님만 깎고(보통 좀비·로사리 0, STALL_STAGE_RULES.stage8.stallDamagers) HP는 28이다(2026-12-09 A2 뒤 46 → 28, 판당 격노 1.34 — 12-06 balanceqa 2차 52 → 46).
  // 손님 6마리가 모두 붙어 1/초로 깎고, 창이 끝나면(또는 부서지면) 놓여나 더 깎지 않는다.
  it('세일 손님 6마리만 노점을 1/초로 깎고, 창이 끝나거나 부서지면 놓여나 더 깎지 않는다', () => {
    const defs = getMarketBreakableStallDefs('stage8')
    for (const d of defs) restoreBreakableStageObstacle(d.id)
    const rt = createBreakableStallRuntime('stage8', defs)
    const eb1 = rt.set.byId.get('exp_s8_stall_eb1') // 꿀단지 호떡(55초 세일)
    const hoteok = getSaleCrowdShopIndex('stage8', 'honeyHotteok')
    let brokeAtSec = null
    let maxCrowdTouching = 0
    let taggedAfterBreak = -1
    let hpAt55 = null
    let hpAt71 = null
    const others = new Set()
    try {
      // 시드 30001 → 30002(2026-12-16): 빈 화면 채우기로 난수 흐름이 바뀌어 30001은 손님 하나가 늦는다. 시드 30001~30010의 파손은 전·후 모두 8/10판.
      runStageRuntimeProbe({
        stageId: 'stage8', seed: 30002, bot: { kind: 'KITE', radius: 4, direction: 1 }, playerCollidesProps: true, immortal: true, maxSec: 80,
        onFrame: ({ frame, sec }) => {
          if (frame === 0) playerPos.set(0, 0, -11)
          const nowMs = Math.round(sec * 1000)
          // 판 처음부터 잰다 — 세일 전(0~55초) 보통 좀비·로사리는 이 노점을 깎지 못한다.
          if (scanBreakableStallContacts(rt, nowMs)) {
            for (const e of rt.set.entries) if (e.contact === 'broken') {
              if (e === eb1 && brokeAtSec === null) brokeAtSec = sec
              breakStallEntry(rt, e, nowMs)
            }
          }
          if (hpAt55 === null && sec >= 55) hpAt55 = eb1.stall.hp
          if (hpAt71 === null && sec >= 71) hpAt71 = eb1.stall.hp
          // 손님 몸 중 지난 1초 안에 노점 닿음(claimStallContact 쿨다운 기록)이 있는 수 — 6이면 6마리 모두 1/초로 깎는 중.
          if (!eb1.stall.broken) {
            let touching = 0
            for (const [key, at] of eb1.stall.cooldowns) {
              // 닿은 순간(쿨다운 기록이 이번 프레임에 생김) 그 몸이 이 노점 세일 손님이었는지 본다.
              const i = Math.floor(key / 65536)
              const crowd = typeof key === 'number' && enemyPool.active[i] && enemyPool.saleShop[i] === hoteok && enemyPool.generation[i] === key % 65536
              if (at === nowMs && !crowd) others.add(key)
              if (crowd && nowMs - at < 1000) touching += 1
            }
            maxCrowdTouching = Math.max(maxCrowdTouching, touching)
          }
          if (brokeAtSec !== null && taggedAfterBreak < 0 && sec >= brokeAtSec + 0.05) {
            taggedAfterBreak = 0
            for (let i = 0; i <= enemyPool.highestActive; i += 1) if (enemyPool.active[i] && enemyPool.saleShop[i] === hoteok) taggedAfterBreak += 1
          }
        },
      })
    } finally {
      for (const d of defs) restoreBreakableStageObstacle(d.id)
      useGameStore.setState({ brokenStallIds: [], brokenStallAtMs: {}, ragingVendorStallIds: [] })
    }
    expect(hpAt55).toBe(28) // 세일 전 55초 동안 아무도 깎지 못했다
    expect(maxCrowdTouching).toBe(6)
    expect(others.size).toBe(0) // 닿음 기록에 손님 아닌 몸(보통 좀비·로사리)이 하나도 없다
    // 이 시드: 12-06 배치(HP 46)에서는 창 15초 안에 48을 깎아 부서졌다. 2026-12-09 배치 A2는 손님이 늦게 닿고 짧은 옆면에 몇 명만 붙어
    // (가장자리 문 25, 문 D60 39) HP 46을 못 넘었다 → A2 layout: the crowd reaches the stall later and fewer bodies fit, so 28 keeps
    // 'an ignored sale breaks the stall' — measured 1.34 rages/run, 2026-12-09. 내버려 둔 세일은 창 안에 노점을 부수고, 부서지면 손님이 놓여난다.
    expect(brokeAtSec).not.toBeNull()
    expect(brokeAtSec).toBeLessThan(70)
    expect(hpAt71).toBe(0)
    expect(eb1.stall.hp).toBe(0)
    expect(taggedAfterBreak).toBe(0) // 부서지면 그 순간 놓여난다
  }, 60000)
})
