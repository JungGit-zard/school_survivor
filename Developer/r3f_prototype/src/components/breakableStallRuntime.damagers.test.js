// 누가 노점을 깎나(2026-12-05 balanceqa 필수 수정, levelmini): STALL_STAGE_RULES[stage].stallDamagers 한 값.
// 스8 = 그 노점 세일의 떨이 손님만 1/초(보통 좀비·로사리 0), 스7 = 좀비·로사리 모두 1씩(Terry 규칙, 그대로).
// 실제 런타임(breakableStallRuntime.js)과 실제 풀(refs.enemyPool)로 1초마다 닿음 검사를 돌린다.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { enemyPool, playerPos } from '../lib/refs.js'
import { EXPANSION_STAGES, expansionObstacleRotationY } from '../lib/expansionContent.js'
import { retargetSaleCrowd, saleCrowdTagFor } from '../lib/expansionSpawns.js'
import { BUNGEOPPANG_STALL_RULES, MARKET_STALL_RULES, STALL_DAMAGERS, STALL_STAGE_RULES } from '../lib/bungeoppangStall.js'
import { getMarketBreakableStallDefs } from './MarketBreakableStalls.jsx'
import { createBreakableStallRuntime, scanBreakableStallContacts } from './breakableStallRuntime.js'
import { restoreBreakableStageObstacle } from './StageObjects/stageObjectColliders.js'

const E113_RADIUS = 0.28 * 4 / 3
const FAR = [0, 40]

function spawnBody(x, z, saleCrowd = undefined) {
  const handle = { index: -1, generation: 0 }
  enemyPool.spawnInto(handle, { type: 'E113', x, y: 0.37, z, hp: 28, maxHp: 28, visualScale: 4 / 3, saleCrowd })
  return handle.index
}
// 1초마다 한 번 닿음 검사(몸마다 1초 쿨다운 → 몸마다 초당 1).
function rub(rt, seconds) {
  for (let k = 1; k <= seconds; k += 1) scanBreakableStallContacts(rt, k * 1000)
}

beforeEach(() => {
  enemyPool.reset()
  playerPos.set(FAR[0], 0, FAR[1])
})
afterEach(() => {
  enemyPool.reset()
  for (const d of getMarketBreakableStallDefs('stage8')) restoreBreakableStageObstacle(d.id)
})

describe('노점 깎는 몸 — 규칙 데이터', () => {
  it('stallDamagers 한 값: 스7 모두, 스8 떨이 손님만. 스8 노점 HP 28(2026-12-09, 예전 46)은 MARKET_STALL_RULES 하나뿐(layout에 HP 없음)', () => {
    expect(STALL_STAGE_RULES.stage7.stallDamagers).toBe(STALL_DAMAGERS.ALL)
    expect(STALL_STAGE_RULES.stage8.stallDamagers).toBe(STALL_DAMAGERS.SALE_CROWD)
    expect(STALL_STAGE_RULES.stage7.stall).toBe(BUNGEOPPANG_STALL_RULES)
    expect(BUNGEOPPANG_STALL_RULES).toMatchObject({ maxHp: 30, contactDamage: 1, contactCooldownMs: 1000 })
    expect(MARKET_STALL_RULES).toMatchObject({ maxHp: 28, contactDamage: 1, contactCooldownMs: 1000 }) // 2026-12-09 46 → 28(A2, 판당 격노 1.34)
    for (const s of EXPANSION_STAGES.stage8.layout.marketStalls) expect(s, s.shopId).not.toHaveProperty('maxHp')
    // 런타임은 이 값만 읽는다.
    expect(createBreakableStallRuntime('stage8', getMarketBreakableStallDefs('stage8')).crowdOnly).toBe(true)
  })
})

describe('스8 노점(빨간포차 ea1): 떨이 손님만 깎는다', () => {
  // ea1(2026-12-09 배치 A2): (0.3, −13.31) 183°, 노점 로컬 반가로 1.2 × 반깊이 0.75 — 돈 상자 그대로 잰다.
  // 손님 문이 있는 동쪽 옆 끝 면(로컬 x 1.2)에 몸 가장자리가 닿게 붙인다. at(lx, lz) = 노점 로컬 → 월드 [x, z].
  const EA1 = EXPANSION_STAGES.stage8.layout.obstacles.find((o) => o.id === 'exp_s8_stall_ea1')
  const at = (lx, lz) => {
    const t = expansionObstacleRotationY(EA1), c = Math.cos(t), sn = Math.sin(t)
    return [EA1.xUnits + lx * c + lz * sn, EA1.zUnits - lx * sn + lz * c]
  }
  const FACE = 1.2
  const setup = () => {
    const rt = createBreakableStallRuntime('stage8', getMarketBreakableStallDefs('stage8'))
    return { rt, stall: rt.set.byId.get('exp_s8_stall_ea1').stall }
  }

  it('보통 좀비가 10초 붙어 있어도 0', () => {
    const { rt, stall } = setup()
    spawnBody(...at(FACE + E113_RADIUS, 0.4))
    spawnBody(...at(FACE + E113_RADIUS, -0.4))
    rub(rt, 10)
    expect(stall.hp).toBe(28)
    expect(stall.hits).toBe(0)
  })

  it('로사리가 노점에 10초 비벼도 0', () => {
    const { rt, stall } = setup()
    const [px, pz] = at(FACE + 0.1, 0)
    playerPos.set(px, 0, pz)
    rub(rt, 10)
    expect(stall.hp).toBe(28)
  })

  it('이 노점 세일 손님 2마리 × 10초 = 20 깎인다(몸마다 1/초, HP 28 → 8)', () => {
    const { rt, stall } = setup()
    const tag = saleCrowdTagFor('stage8', 'redPocha', 'redPocha', 25)
    spawnBody(...at(FACE + E113_RADIUS, 0.4), tag)
    spawnBody(...at(FACE + E113_RADIUS, -0.4), tag)
    spawnBody(...at(0, 0.75 + E113_RADIUS)) // 보통 좀비 하나(앞면)는 섞여도 0
    const [px, pz] = at(FACE + 0.1, -0.7) // 로사리도 붙어 있지만 0
    playerPos.set(px, 0, pz)
    rub(rt, 10)
    expect(stall.hp).toBe(8)
  })

  it('다른 판매처 세일 손님, 놓여난 손님(세일 창 끝·추격 전환)은 0', () => {
    const { rt, stall } = setup()
    spawnBody(...at(FACE + E113_RADIUS, 0.4), saleCrowdTagFor('stage8', 'honeyHotteok', 'honeyHotteok', 55))
    spawnBody(...at(FACE + E113_RADIUS, -0.4), saleCrowdTagFor('stage8', 'redPocha', 'redPocha', 25))
    retargetSaleCrowd(enemyPool, 'stage8', null, { fromShopId: 'redPocha' })
    rub(rt, 10)
    expect(stall.hp).toBe(28)
  })
})

describe('스7 노점: 좀비·로사리 모두 1씩(바뀌지 않음)', () => {
  it('보통 좀비 1 + 로사리 = 초당 2', () => {
    const id = 'qa_damagers_s7_stall'
    const rt = createBreakableStallRuntime('stage7', [{ id, rect: { x: 0, z: 0, halfX: 1, halfZ: 0.5 }, home: { x: 0, z: 1.2, yaw: 0 }, seat: null }])
    try {
      expect(rt.crowdOnly).toBe(false)
      spawnBody(0, 0.5 + 0.3)
      playerPos.set(0, 0, -0.6)
      rub(rt, 5)
      expect(rt.set.entries[0].stall.hp).toBe(20)
    } finally {
      restoreBreakableStageObstacle(id)
    }
  })
})
