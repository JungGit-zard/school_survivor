// Stage 7 「학교 앞 마을」 신규 마을 좀비 E107~E112(typeCode 115~120) + 보스 B11(121) — 2026-11-29 levelmini.
// 못박는 것: 번호는 끝에만 붙고 기존 번호는 그대로 · 스탯·절대 HP · RDZ 스7 36(다른 스테이지 그대로) · 치프 1회 · 리어카 3마리 상한 ·
// 킥보드 1.0초 예고·6u(도로 8u)·1회 1타 · 떡볶이 웅덩이(r 1.2u · 1.2초 · 3초 · −30%) · 편의점 알바 대기 → 덤빔 → 추격 ·
// 전단지 오라 +15%(치프 제외, 겹침 없음) · 가게 문 앞 배치 · 웨이브 급 판정 · B11 패턴 페이즈(2026-12-05 보스 특수기: 전단지는 1페이즈만).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ENEMY_TYPE_CODES, ENEMY_TYPE_NAMES, EnemyEntityPool, enemyTypeFromCode, enemyTypeToCode } from './enemyEntityPool.js'
import { ENEMY_RUNTIME_HP, ENEMY_SIZE_MULTIPLIER, ENEMY_SPAWN_REVEAL_MS, createEnemySimulationRuntime } from './enemySimulation.js'
import { EXPANSION_BOSSES, EXPANSION_STAGES, getStageContactDamageMultiplier } from './expansionContent.js'
import { clearExpansionAttacks, createExpansionAttackState, expansionAttackSnapshots, stepExpansionAttack } from './expansionAttackRuntime.js'
import {
  E107_KICKBOARD, E108_TTEOKBOKKI, E109_CLERK, E111_FLYER_AURA, E112_CART,
  VILLAGE_BOSS_TYPE_CODE, VILLAGE_LABELS_KO, VILLAGE_ROWS, VILLAGE_TYPE_CODES, VILLAGE_TYPE_IDS, VILLAGE_ZOMBIE_STATS,
  isVillageAbsoluteHp, isVillageNovel2TypeCode, isVillageProjectileTypeCode,
} from './villageZombieContent.js'
import { VILLAGE_MINI_VISUALS } from './villageZombieVisuals.js'
import { PZ_LURK_SPENT_MS, PZ_STATE, VILLAGE_PROJECTILE_BEHAVIORS, isProjectileZombieType, projectileZombieChargeLength, projectileZombieTelegraphMs, spawnProjectileZombieTelegraphDecal } from './projectileZombieBehavior.js'
import { SHOT_KIND, SHOT_KIND_INFO } from './projectileZombieShotPool.js'
import { E112_CODE, N2_STATE_TELEGRAPH, isCartTargetTypeCode, isFlyerAuraTargetTypeCode } from './novelZombie2Behavior.js'
import { CHIEF_ELITE_BONUS, admitChiefSpawn, createChiefDebutLedger, isChiefType } from './stageChiefContent.js'
import { isKnownZombieType, getZombieTypeLabel } from './zombieEncyclopedia.js'
import { waveClassOf } from './waveComposition.js'
import { isBossType } from './burstEvents.js'
import { playerPos } from './refs.js'
import { ENEMY_STATS } from '../components/Enemy.jsx'
import { ELITE_BONUS, buildExpansionBurstBatch, createStageRosterRotation, isPooledEnemyType, stageClassHpOf, stageHpOverride } from '../components/Enemies.jsx'
import { getStageBounds } from './stageConfig.js'
import { getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'

const DT = 1 / 60
const S7 = { halfX: 9.36, halfZ: 16 }

beforeEach(() => { clearExpansionAttacks() })
afterEach(() => { clearExpansionAttacks() })

function spawn(pool, id, x, z, { hp, spawnTimer = ENEMY_SPAWN_REVEAL_MS + 1 } = {}) {
  const code = ENEMY_TYPE_CODES[id]
  const life = hp ?? (ENEMY_RUNTIME_HP[code] || 10)
  const handle = pool.spawn({ type: id, x, y: 0, z, hp: life, maxHp: life, visualScale: (ENEMY_STATS[id]?.scale ?? 1) * ENEMY_SIZE_MULTIPLIER, spawnTimer })
  expect(handle, `${id} spawn`).not.toBeNull()
  return handle
}

function makeStep(runtime, pool) {
  return (player) => {
    let damage = 0
    runtime.step(pool, {
      delta: DT, playerX: player.x, playerZ: player.z, ...S7, elapsedSec: 80, activeProjectileCount: 0, stageId: 'stage7',
      onContact: (_i, _g, _x, _y, _z, value) => { damage += value },
    })
    return damage
  }
}

describe('마을 좀비 번호·스탯(데이터)', () => {
  it('E107~E112 = 115~120, B11 = 121 — ENEMY_TYPE_NAMES 끝에만 붙고 앞 번호는 그대로', () => {
    expect(VILLAGE_TYPE_IDS).toEqual(['E107', 'E108', 'E109', 'E110', 'E111', 'E112'])
    VILLAGE_TYPE_IDS.forEach((id, i) => {
      expect(VILLAGE_TYPE_CODES[id]).toBe(115 + i)
      expect(enemyTypeToCode(id)).toBe(115 + i)
      expect(enemyTypeFromCode(115 + i)).toBe(id)
    })
    expect(EXPANSION_BOSSES.B11.typeCode).toBe(121)
    expect(VILLAGE_BOSS_TYPE_CODE).toBe(121)
    expect(enemyTypeToCode('B11')).toBe(121)
    // 2026-12-05: 그 뒤에 Stage 8 시장 좀비 E113~E119(122~128)·B12(129)가 붙었다(lib/marketZombieContent.js). 115~121 자리는 그대로.
    expect(ENEMY_TYPE_NAMES).toHaveLength(130)
    expect(ENEMY_TYPE_NAMES[121]).toBe('B11')
    // 앞 번호는 그대로: 확장 17~36, RDZ 112, 산타 113·114.
    expect(ENEMY_TYPE_NAMES[32]).toBe('B05')
    expect(ENEMY_TYPE_NAMES[36]).toBe('B09')
    expect(ENEMY_TYPE_NAMES[37]).toBe('E34')
    expect(ENEMY_TYPE_NAMES[111]).toBe('E106')
    expect(ENEMY_TYPE_NAMES[112]).toBe('RDZ')
    expect(ENEMY_TYPE_NAMES[114]).toBe('XSL')
    expect(isBossType('B11')).toBe(true)
  })

  it('스탯은 기획 §3 그대로(절대 HP), 엔진 배정, 풀 경로', () => {
    const want = {
      E107: { hp: 60, speed: 0.6, damage: 10, xp: 12, scale: 1.0 },
      E108: { hp: 70, speed: 0.46, damage: 8, xp: 15, scale: 1.1 },
      E109: { hp: 50, speed: 0.7, damage: 8, xp: 10 },
      E110: { hp: 220, speed: 0.4, damage: 14, xp: 20, scale: 1.35 },
      E111: { hp: 80, speed: 0.5, damage: 6, xp: 12 },
      E112: { hp: 300, speed: 0.45, damage: 14, xp: 15, scale: 1.55 },
    }
    for (const [id, stats] of Object.entries(want)) {
      expect(ENEMY_STATS[id], id).toMatchObject(stats)
      expect(VILLAGE_ZOMBIE_STATS[id], id).toMatchObject(stats)
      expect(ENEMY_RUNTIME_HP[VILLAGE_TYPE_CODES[id]], id).toBe(stats.hp)
      expect(isVillageAbsoluteHp(id), id).toBe(true)
      expect(isPooledEnemyType(id), id).toBe(true)
      expect(VILLAGE_MINI_VISUALS[VILLAGE_ROWS[id].visualId]?.id, id).toBe(id)
    }
    for (const id of ['E107', 'E108', 'E109']) expect(isProjectileZombieType(VILLAGE_TYPE_CODES[id]) && isVillageProjectileTypeCode(VILLAGE_TYPE_CODES[id]), id).toBe(true)
    for (const id of ['E110', 'E111', 'E112']) expect(isVillageNovel2TypeCode(VILLAGE_TYPE_CODES[id]), id).toBe(true)
    expect(isPooledEnemyType('B11')).toBe(false)
    // E110 택배 상자는 교과서 1권 더.
    expect(ELITE_BONUS.E110).toEqual({ textbook: 1 })
  })

  // 2026-12-05 보스 특수기 업그레이드: 같은 전단지 두 행(p1·p2, 격노 거울 부채꼴) → 전단지(1페이즈, 지금 HP 10%) · 레벨테스트 시험지(2페이즈) ·
  // 학원 차량 호출(b11_van, 예전 버스 자체 타이머를 보스 패턴으로 옮김). 새 기술 수치는 bossSpecials.test.js가 본다.
  // 2026-12-12 보스 사다리 재조정(final-spec G5): B11 HP 4,860 → 2,300.
  it('B11 학원 원장: 기획 §5 수치 · 전단지 폭풍 60° r 6u(1페이즈) · 시험지 · 차량 호출 · 소환 RDZ×6 · 격노 30%', () => {
    const b = EXPANSION_BOSSES.B11
    expect(b).toMatchObject({ stageId: 'stage7', hp: 2300, speedUnitsPerSec: 0.5, contactDamage: 22, scale: 2.2, enrageHpRatio: 0.3, textbooks: 4, textbookXp: 50, gold: 11 })
    expect(b.patterns.map((p) => p.id)).toEqual(['b11_p1', 'b11_p2', 'b11_van'])
    expect(b.patterns[0]).toMatchObject({ shape: 'sector', angleDeg: 60, rangeUnits: 6, damage: 10, damageRatio: 0.1, windupMs: 1000, cooldownMs: 7000, phase2CooldownMs: 6000, hpRatioMin: 0.6 })
    expect(b.patterns[1]).toMatchObject({ special: 'test_grid', hpRatioMax: 0.6 })
    expect(b.patterns[2]).toMatchObject({ special: 'van_lane', gate: 'bossVan' })
    expect(b.summon).toMatchObject({ type: 'RDZ', count: 6, warningMs: 1000, intervalMs: 30000, phase2IntervalMs: 25000, summonOnEnrage: true })
    expect(ELITE_BONUS.B11).toEqual({ textbook: 4, textbookXp: 50, gold: 11 })
    expect(stageHpOverride('B11', 'stage7')).toBeUndefined()
  })

  it('이름은 표시만 — 도감·조우 저장 목록에는 없다', () => {
    for (const id of [...VILLAGE_TYPE_IDS, 'B11']) {
      expect(isKnownZombieType(id), id).toBe(false)
      expect(getZombieTypeLabel(id), id).not.toBe(id)
      expect(VILLAGE_LABELS_KO[id], id).toBeTruthy()
    }
  })
})

describe('스테이지 HP — absoluteHpOverrides(스7 RDZ 23), 나머지 스테이지 그대로', () => {
  it('RDZ: 스7 23(보스 소환 포함), 스1 8, 스6 기존 배율 그대로', () => {
    expect(EXPANSION_STAGES.stage7.absoluteHpOverrides).toEqual({ RDZ: 23 })
    expect(stageHpOverride('RDZ', 'stage7')).toEqual({ hp: 23 })
    expect(stageHpOverride('RDZ', 'stage1')?.hp ?? ENEMY_STATS.RDZ.hp).toBe(8)
    expect(stageHpOverride('RDZ', 'stage6')).toEqual({ hp: Math.round(8 * EXPANSION_STAGES.stage6.existingEnemyHpMultiplier) })
    // 마을 좀비는 절대 HP(배율 없음), 기존 종은 스7 배율 2.986.
    for (const id of VILLAGE_TYPE_IDS) expect(stageHpOverride(id, 'stage7'), id).toBeUndefined()
    expect(stageHpOverride('E02', 'stage7')).toEqual({ hp: Math.round(70 * EXPANSION_STAGES.stage7.existingEnemyHpMultiplier) })
    // 접촉 피해 배율 0.8(2026-12-01, 초안 0.7)은 데이터(Enemies.jsx가 풀 접촉 이벤트에 곱한다 — 스6과 같은 경로).
    expect(getStageContactDamageMultiplier('stage7')).toBe(0.8)
    expect(getStageContactDamageMultiplier('stage1')).toBe(1)
  })

  it('B11 보충수업 소환(assembly_row) RDZ 6마리는 HP 23으로 나온다', () => {
    const saved = playerPos.clone(); playerPos.set(0, 0, 0)
    try {
      const cache = { id: 'stage7', bounds: getStageBounds('stage7'), obstacles: getStageObjectSightObstacles('stage7') }
      const summon = EXPANSION_BOSSES.B11.summon
      const batch = buildExpansionBurstBatch(cache, { type: summon.type, count: summon.count, formation: summon.formation }, { pooledActive: 0, specialActive: 0, pooledQueued: 0 })
      expect(batch.length).toBeGreaterThan(0)
      for (const row of batch) expect(row.statOverride).toEqual({ hp: 23 })
    } finally { playerPos.copy(saved) }
  })

  it('웨이브 급 판정: 스7은 실효 HP ÷ 기존 종 배율(기본 단위)로 잰다, 다른 스테이지는 그대로', () => {
    expect(stageClassHpOf('stage6')).toBeUndefined()
    expect(stageClassHpOf('stage1')).toBeUndefined()
    const composer = createStageRosterRotation('stage7')
    expect(composer.kind).toBe('wave')
    expect(waveClassOf(composer, 'RDZ')).toBe('light') // 23 / 2.986 ≈ 8
    expect(waveClassOf(composer, 'E01')).toBe('light')
    expect(waveClassOf(composer, 'E107')).toBe('mid') // 60 / 2.986 ≈ 20
    expect(waveClassOf(composer, 'E109')).toBe('mid')
    expect(waveClassOf(composer, 'E110')).toBe('heavy') // 220 / 2.986 ≈ 74
    expect(waveClassOf(composer, 'E02')).toBe('heavy')
    expect(waveClassOf(composer, 'E06')).toBe('giant')
    expect(createStageRosterRotation('stage6').classHpOf).toBe(null)
  })
})

describe('치프 E112 붕어빵 리어카', () => {
  it('치프 계층·보상, 판당 1번', () => {
    expect(isChiefType('E112')).toBe(true)
    expect(isChiefType(E112_CODE)).toBe(true)
    expect(CHIEF_ELITE_BONUS.E112).toEqual({ textbook: 2, textbookXp: 45, gold: 2 })
    const ledger = createChiefDebutLedger()
    expect(admitChiefSpawn(ledger, 'E112')).toBe(true)
    expect(admitChiefSpawn(ledger, 'E112')).toBe(false)
    expect(EXPANSION_STAGES.stage7.events.filter((e) => e.type === 'E112')).toEqual([{ sec: 72, type: 'E112', count: 1 }])
  })

  it('리어카: 8초 주기 · 1.0초 빨간 선 · 플레이어 1회 10 · 좀비 60', () => {
    expect(E112_CART).toMatchObject({ cooldownMs: 8000, telegraphMs: 1000, damage: 10, zombieDamage: 60, maxZombieHitsPerRoll: 3 })
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const step = makeStep(runtime, pool)
    const cart = spawn(pool, 'E112', 0, -8, { spawnTimer: 3000 })
    const player = { x: 0, z: 0 }
    let telegraphed = false
    for (let f = 0; f < 6 / DT && !telegraphed; f += 1) { step(player); telegraphed = pool.state[cart.index] === N2_STATE_TELEGRAPH }
    expect(telegraphed).toBe(true)
    const line = [...expansionAttackSnapshots.values()].find((s) => s.type === 'E112')
    expect(line).toMatchObject({ shape: 'line', windupMs: 1000, damage: 10, patternId: 'e112_cart', widthUnits: 2 * E112_CART.ballRadius })
    let damage = 0
    for (let f = 0; f < 4 / DT; f += 1) damage += step(player)
    expect(damage).toBe(10)
  })

  it('한 번 밀 때 지나가는 좀비는 최대 3마리(RDZ·마을 종 포함, 치프 제외)', () => {
    expect(isCartTargetTypeCode(112)).toBe(true)
    expect(isCartTargetTypeCode(VILLAGE_TYPE_CODES.E110)).toBe(true)
    expect(isCartTargetTypeCode(E112_CODE)).toBe(false)
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const step = makeStep(runtime, pool)
    const cart = spawn(pool, 'E112', 0, 0, { spawnTimer: 0 })
    for (let k = 0; k < 6; k += 1) spawn(pool, 'RDZ', (k % 3) * 0.3 - 0.3, 3 + Math.floor(k / 3) * 0.3, { hp: 36 })
    step({ x: 0, z: 12 })
    const rt = runtime.novel2
    rt.ballHits.length = 0
    rt._ballHitZombies(pool, cart.index, { rollId: 99, zombieHits: 0 }, 0, 3.15)
    expect(rt.ballHits.length / 5).toBe(3)
    rt._ballHitZombies(pool, cart.index, { rollId: 100, zombieHits: 3 }, 0, 3.15)
    expect(rt.ballHits.length / 5).toBe(3)
  })
})

describe('E107 전동킥보드(돌진)', () => {
  it('1.0초 빨간 조준선 6u → 5u/s 직진 6u, 닿으면 1회 10', () => {
    const p = VILLAGE_PROJECTILE_BEHAVIORS[VILLAGE_TYPE_CODES.E107]
    expect(projectileZombieTelegraphMs(VILLAGE_TYPE_CODES.E107)).toBe(1000)
    expect(p.chargeSpeed * p.chargeMs / 1000).toBeCloseTo(6, 6)
    expect(p.fireRange).toBe(E107_KICKBOARD.triggerDistance)
    expect(p.cooldownMs).toBe(5500)
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const step = makeStep(runtime, pool)
    const kick = spawn(pool, 'E107', 0, 0)
    const player = { x: 0, z: 4 }
    let f = 0
    for (; f < 5 / DT && pool.state[kick.index] !== PZ_STATE.TELEGRAPH; f += 1) step(player)
    expect(pool.state[kick.index]).toBe(PZ_STATE.TELEGRAPH)
    expect(projectileZombieChargeLength(pool, kick.index)).toBeCloseTo(6, 6)
    // 조준선 표식: 길이 6u, 예고 동안 보인다.
    const decals = []
    spawnProjectileZombieTelegraphDecal({ spawnDecal: (...args) => { decals.push(args); return 0 } }, pool, kick.index, kick.generation)
    expect(decals[0][2]).toBe(SHOT_KIND.DECAL_AIM_LINE)
    expect(decals[0][5]).toBeCloseTo(6, 6)
    const x0 = pool.posX[kick.index]; const z0 = pool.posZ[kick.index]
    // 예고 1.0초 동안 제자리, 플레이어는 4u 떨어져 피해 0.
    let damage = 0
    for (let k = 0; k < 0.95 / DT; k += 1) damage += step(player)
    expect(damage).toBe(0)
    expect(Math.hypot(pool.posX[kick.index] - x0, pool.posZ[kick.index] - z0)).toBeLessThan(0.05)
    for (let k = 0; k < 0.1 / DT && pool.state[kick.index] !== PZ_STATE.FIRE; k += 1) damage += step(player)
    expect(pool.state[kick.index]).toBe(PZ_STATE.FIRE)
    let charge = 0
    while (pool.state[kick.index] === PZ_STATE.FIRE && charge < 3 / DT) { damage += step(player); charge += 1 }
    expect(damage).toBe(10) // 돌진 한 번에 1타
    const moved = Math.hypot(pool.posX[kick.index] - x0, pool.posZ[kick.index] - z0)
    expect(moved).toBeGreaterThan(5.5)
    expect(moved).toBeLessThan(6.3)
  })

  it('도로 위(z = −11 ± 2, z = 5 ± 2)에서 출발하면 8u', () => {
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const step = makeStep(runtime, pool)
    const kick = spawn(pool, 'E107', 0, -11)
    const player = { x: 0, z: -6 }
    for (let f = 0; f < 5 / DT && pool.state[kick.index] !== PZ_STATE.TELEGRAPH; f += 1) step(player)
    expect(pool.state[kick.index]).toBe(PZ_STATE.TELEGRAPH)
    expect(projectileZombieChargeLength(pool, kick.index)).toBeCloseTo(E107_KICKBOARD.roadDashLength, 6)
  })
})

describe('E108 떡볶이(장판·포격)', () => {
  it('플레이어 자리로 던진다 — 착지 원 r 1.2u가 확정부터 1.2초, 빨간 웅덩이 3초 동안 이동 −30%, 피해 0', () => {
    const code = VILLAGE_TYPE_CODES.E108
    const p = VILLAGE_PROJECTILE_BEHAVIORS[code]
    expect(p.target).toBe('player')
    expect(p.telegraphDecal).toBe('ring')
    expect(p.decalSize).toBe(1.2)
    expect(p.shot.damage).toBe(0)
    expect(p.shot.endZoneRadius).toBe(E108_TTEOKBOKKI.landingRadius)
    expect(p.shot.endZoneMs).toBe(3000)
    expect(p.shot.endZoneSlow).toBe(0.7)
    expect(p.shot.endZoneKind).toBe(SHOT_KIND.ZONE_TTEOKBOKKI)
    expect(SHOT_KIND_INFO[SHOT_KIND.ZONE_TTEOKBOKKI].color).toBe(0xd8402a) // 빨강
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const step = makeStep(runtime, pool)
    const cook = spawn(pool, 'E108', 0, 0)
    const player = { x: 0, z: 4 }
    for (let f = 0; f < 6 / DT && pool.state[cook.index] !== PZ_STATE.TELEGRAPH; f += 1) step(player)
    expect(pool.state[cook.index]).toBe(PZ_STATE.TELEGRAPH)
    expect([pool.homeX[cook.index], pool.homeZ[cook.index]]).toEqual([0, 4])
    const decals = []
    spawnProjectileZombieTelegraphDecal({ spawnDecal: (...args) => { decals.push(args); return 0 } }, pool, cook.index, cook.generation)
    expect(decals[0][3]).toBe(1.2)
    expect(decals[0][4]).toBe(1200)
  })
})

describe('E109 편의점 알바(기습)', () => {
  it('3u 밖이면 제자리(예고 없음), 3u 안이면 0.85초 예고 → 2.4u 덤빔 1회 8 → 그 뒤 추격만', () => {
    const p = VILLAGE_PROJECTILE_BEHAVIORS[VILLAGE_TYPE_CODES.E109]
    expect(p.telegraphMs).toBe(850)
    expect(p.chargeSpeed * p.chargeMs / 1000).toBeCloseTo(2.4, 6)
    expect(p.fireRange).toBe(E109_CLERK.triggerDistance)
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const step = makeStep(runtime, pool)
    const clerk = spawn(pool, 'E109', 5, 0)
    const far = { x: 0, z: 0 }
    for (let f = 0; f < 3 / DT; f += 1) step(far)
    expect(pool.posX[clerk.index]).toBeCloseTo(5, 3)
    expect(pool.state[clerk.index]).toBe(PZ_STATE.APPROACH)
    const near = { x: 2.5, z: 0 }
    let damage = 0
    for (let f = 0; f < 0.2 / DT && pool.state[clerk.index] !== PZ_STATE.TELEGRAPH; f += 1) damage += step(near)
    expect(pool.state[clerk.index]).toBe(PZ_STATE.TELEGRAPH)
    for (let f = 0; f < 2 / DT && pool.attackCooldown[clerk.index] < PZ_LURK_SPENT_MS; f += 1) damage += step(near)
    expect(damage).toBe(8)
    // 덤빈 뒤로는 다시 예고하지 않고 추격만 한다.
    const chaseFrom = pool.posX[clerk.index]
    const runAway = { x: -6, z: 0 }
    for (let f = 0; f < 2 / DT; f += 1) { step(runAway); expect(pool.state[clerk.index]).not.toBe(PZ_STATE.TELEGRAPH) }
    expect(pool.posX[clerk.index]).toBeLessThan(chaseFrom - 0.5)
  })

  it("가게 문 앞(shop_doors): 앵커에 서고, 플레이어 3u 안·이미 선 문은 건너뛰며, 모자라면 일반 링으로", () => {
    const saved = playerPos.clone()
    try {
      const anchors = EXPANSION_STAGES.stage7.layout.ambushAnchorsUnits
      const cache = { id: 'stage7', bounds: getStageBounds('stage7'), obstacles: getStageObjectSightObstacles('stage7') }
      const counts = { pooledActive: 0, specialActive: 0, pooledQueued: 0 }
      playerPos.set(0, 0, 0)
      const two = buildExpansionBurstBatch(cache, { type: 'E109', count: 2, formation: 'shop_doors' }, counts)
      expect(two.map((r) => [r.pos[0], r.pos[2]])).toEqual([anchors[0], anchors[1]])
      expect(two.every((r) => r.shopDoor === true)).toBe(true)
      playerPos.set(-6.5, 0, -5) // 문방구 앞 0.3u — 그 문은 건너뛴다
      const skip = buildExpansionBurstBatch(cache, { type: 'E109', count: 2, formation: 'shop_doors' }, counts)
      expect(skip.map((r) => [r.pos[0], r.pos[2]])).toEqual([anchors[1], anchors[2]])
      playerPos.set(0, 0, 0)
      const four = buildExpansionBurstBatch(cache, { type: 'E109', count: 4, formation: 'shop_doors' }, counts, () => 0.37)
      expect(four).toHaveLength(4)
      expect(four.filter((r) => r.shopDoor)).toHaveLength(3)
      const ring = four.find((r) => !r.shopDoor)
      expect(Math.hypot(ring.pos[0], ring.pos[2])).toBeGreaterThanOrEqual(3)
    } finally { playerPos.copy(saved) }
  })
})

describe('E111 전단지 알바(지원 오라)', () => {
  it('반경 3u 안 다른 풀 좀비 이동 +15%(겹쳐도 한 번), 치프·자기 자신·밖은 그대로', () => {
    expect(E111_FLYER_AURA).toEqual({ radius: 3, speedMul: 1.15 })
    expect(isFlyerAuraTargetTypeCode(112)).toBe(true)
    expect(isFlyerAuraTargetTypeCode(E112_CODE)).toBe(false)
    expect(isFlyerAuraTargetTypeCode(16)).toBe(false)
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const step = makeStep(runtime, pool)
    const flyerA = spawn(pool, 'E111', 0, 0)
    spawn(pool, 'E111', 0.5, 0) // 둘째 전단지 — 겹쳐도 +15% 한 번
    const near = spawn(pool, 'RDZ', 1.5, 0, { hp: 36 })
    const far = spawn(pool, 'RDZ', 7, 0, { hp: 36 })
    const chief = spawn(pool, 'E112', 0, 1.5, { spawnTimer: 0 })
    step({ x: 0, z: 14 })
    const rt = runtime.novel2
    expect(rt.speedMultiplier(near.index)).toBe(1.15)
    expect(rt.speedMultiplier(far.index)).toBe(1)
    expect(rt.speedMultiplier(chief.index)).toBe(1)
    // 두 전단지는 서로의 오라 안 — 각자 +15%(자기 오라는 받지 않는다). 혼자면 1.
    expect(rt.speedMultiplier(flyerA.index)).toBe(1.15)
  })
})

describe('B11 학원 원장 — 페이즈별 패턴(2026-12-05)', () => {
  const args = (deltaMs, hpRatio = 1) => ({ deltaMs, playing: true, alive: true, gameKey: 1, x: 0, z: 0, playerX: 0, playerZ: 2, hpRatio, obstacles: [] })
  it('1페이즈 전단지는 부채꼴 1개(거울 없음), HP 60% 이하에서는 같은 자리에 시험지가 나오고 격노(30% 이하)에도 두 방향 전단지는 없다', () => {
    const s = createExpansionAttackState('B11', 'b11-test', 1)
    stepExpansionAttack(s, args(2500))
    expect(s.snapshot?.patternId).toBe('b11_p1')
    expect(expansionAttackSnapshots.size).toBe(1)
    stepExpansionAttack(s, args(10000))
    expect(expansionAttackSnapshots.size).toBe(0)
    // 다음 차례는 차량 호출 — 이 테스트엔 버스가 없어 건너뛰고(다음 패턴), HP 50%라 시험지가 나온다.
    stepExpansionAttack(s, args(0, 0.5))
    stepExpansionAttack(s, args(300, 0.5))
    expect(s.snapshot?.patternId).toBe('b11_p2')
    stepExpansionAttack(s, args(10000, 0.5))
    stepExpansionAttack(s, args(0, 0.2)) // 격노 전환 시작
    stepExpansionAttack(s, args(1500, 0.2))
    for (let i = 0; i < 40 && !s.snapshot; i += 1) stepExpansionAttack(s, args(300, 0.2))
    expect(s.snapshot?.patternId).toBe('b11_p2')
    expect(s.snapshot.gridXCells).toHaveLength(5)
    expect(expansionAttackSnapshots.get('b11-test:mirror')).toBeUndefined()
  })
})
