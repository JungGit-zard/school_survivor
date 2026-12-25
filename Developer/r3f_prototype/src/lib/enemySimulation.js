import { MAX_ENEMIES, getNovelCyclePhaseOffsetMs} from './enemyEntityPool.js'
import {
  STAGE2_E04_FIRST_FIRE_DELAY_MS,
  STAGE2_E04_MAX_PROJECTILES,
  STAGE2_E04_MIN_FIRE_DISTANCE,
  getE04IntroSec,
} from './stage2ProjectileRules.js'
import { hasClearRangedSight } from './stageRangedBlockers.js'
import { E04_PROJECTILE_RADIUS } from './enemyProjectilePool.js'

export const ENEMY_SIZE_MULTIPLIER = 4 / 3
export const ENEMY_SPAWN_REVEAL_MS = 300
export const ENEMY_CONTACT_COOLDOWN_MS = 500
// E04 이동·쿨다운 정본. 다음 통합에서 Enemy.jsx도 이 값을 import한다.
// E04 원거리 기동은 ENEMY_RUNTIME_SPEED[4]가 아니라 이 상수를 읽는다 — 이동속도 ×1.1 때 반드시 함께 올린다.
export const E04_RUNTIME_SPEED = 0.495
export const E04_FIRE_COOLDOWN_MS = 2200
export const E04_PREFER_DISTANCE = 5.5
export const E04_FIRST_FIRE_DELAY_MS = STAGE2_E04_FIRST_FIRE_DELAY_MS
export const E04_MAX_PROJECTILES = STAGE2_E04_MAX_PROJECTILES
export const E04_MIN_FIRE_DISTANCE = STAGE2_E04_MIN_FIRE_DISTANCE
export const E05_WARN_DISTANCE = 4.5
export const E05_WARN_MS = 700
export const E05_CHARGE_MS = 1200
export const E05_STUN_MS = 1000

export const ENEMY_PHASE_REVEAL = 1
export const ENEMY_PHASE_ACTIVE = 2
export const ENEMY_STATE_CHASE = 1
export const ENEMY_STATE_WARN = 2
export const ENEMY_STATE_CHARGE = 3
export const ENEMY_STATE_STUN = 4
export const ENEMY_STATE_COIN_LURE = 5
export const ENEMY_STATE_COIN_FLEE = 6

export const E08_COIN_DETECT_DISTANCE = 4.5
export const E08_COIN_LOSE_DISTANCE = 6.25
export const E08_COIN_WANDER_RADIUS = 1.2
export const E08_COIN_HOME_RETURN_RADIUS = 1.85
export const E08_COIN_WANDER_SPEED = 0.34
export const E08_COIN_FLEE_SPEED_MULTIPLIER = 1.35

export const ENEMY_EVENT_CONTACT = 1
export const ENEMY_EVENT_RANGED_FIRE = 2
export const ENEMY_EVENT_DESPAWN = 3
export const ENEMY_EVENT_DEATH = 4
export const ENEMY_EVENT_ERROR = 5
// 투사체 좀비 15종(E46~E60). x/y/z = 사수 위치, value/aux = 확정 방향. 착탄점은 pool.homeX/homeZ.
// 소비자는 projectileZombieBehavior.js의 spawnProjectileZombieTelegraphDecal / spawnProjectileZombieVolley를 부른다.
export const ENEMY_EVENT_PROJECTILE_ZOMBIE_TELEGRAPH = 6
export const ENEMY_EVENT_PROJECTILE_ZOMBIE_FIRE = 7

export const ENEMY_GRID_CELL_SIZE = 2
export const ENEMY_GRID_MAX_AXIS = 64
export const ENEMY_EVENT_CAPACITY = 512
export const ENEMY_OBSTACLE_EPSILON = 0.002
export const ENEMY_OBSTACLE_RESOLVE_STEPS = 4
export const ENEMY_STUCK_DETOUR_MS = 500
export const ENEMY_STUCK_RECOVERY_MS = 1200
// 원거리 시야 규칙의 사선 여유(u, 0.02블록). 로사리 무기 시야(stageObjectColliders SIGHT_BLOCK_PADDING)와 같은 값.
export const RANGED_NEEDS_SIGHT_PADDING = 0.08
// 원거리 퇴근은 화면 사각형에서 이만큼 더 밖(u, 0.25블록)에 있을 때만 — 보이는 자리에서 사라지지 않는다.
export const RANGED_RETIRE_OFFSCREEN_MARGIN = 1
export const ENEMY_STUCK_MOVE_EPSILON_SQ = 1e-6

// JSX ENEMY_STATS와 수치를 맞춘 순수 런타임 lookup. 다음 통합 단계에서 Enemy.jsx가 이 정본을 import한다.
// 인덱스 = ENEMY_TYPE_CODES. 15 = E07(웃는얼굴 좀비) = E01의 2배 hp/damage/speed.
// RZT(코드 13) hp 28→140 (2026-08-16): ENEMY_STATS는 커밋 10240ef "Double Stage 2 trench zombie
// size and raise HP"에서 이미 140/1.76으로 올랐는데 이 복사본만 옛 28/0.88로 남아 있었다.
// 프로브가 경비추격 탱커 리더를 1/5 체력으로 계산해 "고쳤는데 프로브는 옛 값으로 합격"이 나던 자리다.
import { EXPANSION_ENEMIES, getExpansionStage } from './expansionContent.js'
import { getSaleCrowdShops } from './expansionSpawns.js'
import { stepExpansionPooledAttack, cleanupExpansionPoolAttacks, resetExpansionPoolAttacks } from './expansionAttackRuntime.js'
import {
  ENEMY_STATE_NOVEL_RECOVER,
  ENEMY_STATE_NOVEL_RECOVER_ALT,
  NOVEL_TYPE_MIN,
  NOVEL_TYPE_MAX,
  isNovelZombieType,
  isNovelAttackState,
  isNovelTelegraphState,
  ENEMY_STATE_NOVEL_APPROACH,
  createNovelBehaviorResult,
  stepNovelZombieBehavior,
} from './novelZombieBehavior.js'
import {
  PROJECTILE_ZOMBIE_STATS,
  PZ_SHOT_CAP,
  PZ_SHOT_CAP_BOSS,
  PZ_STATE,
  PZ_TYPE_MAX,
  createProjectileZombieResult,
  isProjectileZombieType,
  projectileZombieBehavior,
  projectileZombieShotCost,
  stepProjectileZombieBehavior,
} from './projectileZombieBehavior.js'
import { PROJECTILE_ZOMBIE_TYPES, PROJECTILE_ZOMBIE_TYPE_CODES } from './projectileZombieVisuals.js'
import { BLOCKY_ZOMBIE_TYPES, BLOCKY_ZOMBIE_TYPE_CODES } from './blockyZombieRoster.js'
// 112 = RDZ 도로 좀비(Sltera 레이서 좀비 이식). E01과 같은 일반 추격 경로·같은 수치(lib/roadZombieRoster.js).
import { ROAD_ZOMBIE_STATS, ROAD_ZOMBIE_TYPE_CODE } from './roadZombieRoster.js'
// 113 = XSG 산타 좀비(선물보따리): E08 코인 몬스터 경로(배회 → 감지 시 도주 → 집 복귀). 114 = XSL 썰매 산타: 화면 종단 러너(크루 경로).
// 크리스마스 한정(2026-11-24, ~12-25 로컬). 수치 정본 lib/santaEvent.js — 여기서는 배선만 한다.
import { SANTA_GIFT_STATS, SANTA_GIFT_TYPE_CODE, SANTA_SLEIGH_STATS, SANTA_SLEIGH_TYPE_CODE } from './santaEvent.js'
// 2차 신규 좀비 18종(E89~E106, typeCode 94~111). 데이터·행동 정본은 각 모듈이고 여기서는 배선만 한다.
import {
  NOVEL2_LAST_TYPE_CODE,
  NOVEL2_TYPE_IDS,
  NOVEL2_ZOMBIE_STATS,
  NOVEL2_TYPE_CODES,
  isNovel2ExpansionTypeCode,
  isNovel2ImplementedTypeCode,
} from './novelZombie2Content.js'
// 115~120 = Stage 7 마을 좀비 E107~E112(2026-11-29). E107·E108·E109는 투사체 좀비 공용 경로(isProjectileZombieType),
// E110·E111·E112는 2차 신규 좀비 런타임을 탄다. 수치 정본 lib/villageZombieContent.js — 여기서는 배선만 한다.
import { VILLAGE_LAST_TYPE_CODE, VILLAGE_TYPE_CODES, VILLAGE_TYPE_IDS, VILLAGE_ZOMBIE_STATS, isVillageNovel2TypeCode } from './villageZombieContent.js'
// 122~128 = Stage 8 시장 좀비 E113~E119(2026-12-05). E113 밥줄은 E01 기본 추격 경로(스7 도로 좀비와 같음), E114·E115·E116은 투사체 좀비
// 공용 경로(isProjectileZombieType), E117·E118·E119는 2차 신규 좀비 런타임. 수치 정본 lib/marketZombieContent.js — 여기서는 배선만 한다.
import { MARKET_LAST_TYPE_CODE, MARKET_TYPE_CODES, MARKET_TYPE_IDS, MARKET_ZOMBIE_STATS, isMarketChaseTypeCode, isMarketNovel2TypeCode } from './marketZombieContent.js'
import { E90_CODE, E91_CODE, E98_CODE, E99_CODE, E101_CODE, E104_CODE, E112_CODE, N2_STATE_ATTACK, N2_STATE_STUN, N2_STATE_TELEGRAPH, createNovel2Result, createNovel2Runtime } from './novelZombie2Behavior.js'
// 행동 신호음(2026-11-14). 시뮬레이션은 "무슨 일이 일어났다"만 알리고 소리 선택·간격·거리 감쇠는
// enemyAbilitySfx.js가 소유한다. 그 모듈은 throw하지 않고 Math.random을 쓰지 않는다(결정성 유지).
import {
  advanceAmbientGroan,
  cueAmbientGroanSfx,
  cueEnemyAttackSfx,
  cueEnemyDeathSfx,
  cueEnemySpawnSfx,
  cueEnemyTelegraphSfx,
  deferAmbientGroan,
} from './enemyAbilitySfx.js'
const expansionRows = Object.values(EXPANSION_ENEMIES)

// Track B 신규 12종(E34~E45 = typeCode 37~48)의 런타임 수치. Enemy.jsx의 NOVEL_ZOMBIE_STATS와
// 같은 수치의 복사본 두 벌이며 enemySimulation.parity.test.js가 일치를 강제한다.
// 순서 = typeCode 37,38,…,48. 배열 순서를 바꾸면 전부 어긋난다.
const NOVEL_RUNTIME_ROWS = [
  /* 37 E34 */ { hp: 8,  speed: 0.55, damage: 9,  scale: 0.95, xp: 4,  contactDist: 0.26 },
  /* 38 E35 */ { hp: 10, speed: 0.72, damage: 7,  scale: 0.92, xp: 5,  contactDist: 0.24 },
  /* 39 E36 */ { hp: 8,  speed: 0.50, damage: 10, scale: 1.00, xp: 4,  contactDist: 0.26 },
  /* 40 E37 */ { hp: 8,  speed: 0.62, damage: 9,  scale: 0.98, xp: 4,  contactDist: 0.24 },
  /* 41 E38 */ { hp: 10, speed: 0.70, damage: 8,  scale: 0.90, xp: 5,  contactDist: 0.24 },
  /* 42 E39 */ { hp: 16, speed: 0.52, damage: 12, scale: 1.10, xp: 8,  contactDist: 0.30 },
  /* 43 E40 */ { hp: 70, speed: 0.46, damage: 15, scale: 1.30, xp: 15, contactDist: 0.34 },
  /* 44 E41 */ { hp: 10, speed: 0.66, damage: 9,  scale: 1.02, xp: 5,  contactDist: 0.26 },
  /* 45 E42 */ { hp: 70, speed: 0.58, damage: 14, scale: 1.25, xp: 15, contactDist: 0.32 },
  /* 46 E43 */ { hp: 70, speed: 0.44, damage: 16, scale: 1.35, xp: 15, contactDist: 0.36 },
  /* 47 E44 */ { hp: 16, speed: 0.64, damage: 11, scale: 1.05, xp: 8,  contactDist: 0.26 },
  /* 48 E45 */ { hp: 10, speed: 0.60, damage: 10, scale: 1.00, xp: 5,  contactDist: 0.26 },
]

// 32~36은 확장 보스(B05~B09) 슬롯이다. 기존처럼 0으로 비워 두고 37부터 Track B를 채운다 —
// 단순 concat으로는 신규 12종이 32~43에 잘못 내려앉는다.
// 49~63·65~74 = 투사체 좀비 25종(E46~E70). 수치 정본은 projectileZombieBehavior.js 한 곳이다(복사본 없음).
const extendRuntime = (values, key, novelKey) => {
  // 94~111 = 2차 신규 좀비(구현분만 값이 있다. 예약 id는 0 — 스폰되면 아래 유효성 검사가 격리한다).
  const table = new Float32Array(Math.max(PZ_TYPE_MAX, NOVEL2_LAST_TYPE_CODE, ROAD_ZOMBIE_TYPE_CODE, SANTA_GIFT_TYPE_CODE, SANTA_SLEIGH_TYPE_CODE, VILLAGE_LAST_TYPE_CODE, MARKET_LAST_TYPE_CODE) + 1)
  const head = [...values, ...expansionRows.map(e => e[key])]
  table.set(head, 0)
  for (let i = 0; i < NOVEL_RUNTIME_ROWS.length; i += 1) table[NOVEL_TYPE_MIN + i] = NOVEL_RUNTIME_ROWS[i][novelKey]
  // 65~74 = 2차 10종(E61~E70). 64는 E59 미니 예약이라 0으로 남는다.
  for (let i = 0; i < PROJECTILE_ZOMBIE_TYPES.length; i += 1) table[PROJECTILE_ZOMBIE_TYPE_CODES[PROJECTILE_ZOMBIE_TYPES[i]]] = PROJECTILE_ZOMBIE_STATS[PROJECTILE_ZOMBIE_TYPES[i]][novelKey]
  // 76~93 = 블록 좀비 18종(E71~E88). 75(B10)는 보스라 0으로 남는다. 수치 정본은 같은 PROJECTILE_ZOMBIE_STATS다.
  for (let i = 0; i < BLOCKY_ZOMBIE_TYPES.length; i += 1) table[BLOCKY_ZOMBIE_TYPE_CODES[BLOCKY_ZOMBIE_TYPES[i]]] = PROJECTILE_ZOMBIE_STATS[BLOCKY_ZOMBIE_TYPES[i]][novelKey]
  for (const id of NOVEL2_TYPE_IDS) if (NOVEL2_ZOMBIE_STATS[id]) table[NOVEL2_TYPE_CODES[id]] = NOVEL2_ZOMBIE_STATS[id][novelKey]
  table[ROAD_ZOMBIE_TYPE_CODE] = ROAD_ZOMBIE_STATS[novelKey]
  table[SANTA_GIFT_TYPE_CODE] = SANTA_GIFT_STATS[novelKey]
  table[SANTA_SLEIGH_TYPE_CODE] = SANTA_SLEIGH_STATS[novelKey]
  for (const id of VILLAGE_TYPE_IDS) table[VILLAGE_TYPE_CODES[id]] = VILLAGE_ZOMBIE_STATS[id][novelKey]
  for (const id of MARKET_TYPE_IDS) table[MARKET_TYPE_CODES[id]] = MARKET_ZOMBIE_STATS[id][novelKey]
  return table
}

export const ENEMY_RUNTIME_HP = extendRuntime([0, 8, 70, 10, 32, 70, 320, 90, 28, 0, 0, 0, 0, 140, 48, 16, 12], 'hp', 'hp')
// speed 전 슬롯 ×1.1 (2026-08-13). ENEMY_STATS와 한 벌이라 한쪽만 고치면 게임과 프로브가 갈라진다.
export const ENEMY_RUNTIME_SPEED = extendRuntime([0, 0.5225, 0.4235, 1.21, 0.495, 0.55, 0.66, 1.48225, 1.3189, 0, 0, 0, 0, 1.4025, 1.3475, 1.045, 0.88], 'speedUnitsPerSec', 'speed')
export const ENEMY_RUNTIME_DAMAGE = extendRuntime([0, 8, 14, 6, 8, 16, 20, 14, 7, 0, 0, 0, 0, 6, 9, 16, 0], 'contactDamage', 'damage')
// RZT(코드 13) scale 0.88→1.76 — 위 hp와 같은 커밋에서 두 배가 됐다. 이 값은 히트박스 반경
// (enemyContactRadius)까지 좌우해서, 어긋난 채로 두면 프로브가 절반 크기 판정으로 돌아간다.
export const ENEMY_RUNTIME_SCALE = extendRuntime([0, 1, 1.4, 0.75, 0.9, 1.15, 1.6, 1.08, 0.78, 0, 0, 0, 0, 1.76, 0.92, 1, 0.92], 'scale', 'scale')
export const ENEMY_RUNTIME_XP = extendRuntime([0, 4, 15, 5, 10, 15, 56, 12, 5, 0, 0, 0, 0, 5, 6, 8, 6], 'xpPerTextbook', 'xp')
export const ENEMY_RUNTIME_CONTACT_DIST = extendRuntime([0, 0.28, 0.36, 0.22, 0.26, 0.32, 0.42, 0.28, 0.22, 0, 0, 0, 0, 0.22, 0.24, 0.28, 0.26], 'contactDistUnits', 'contactDist')

function isFiniteNumber(value) {
  return Number.isFinite(value)
}

function isStorableFloat(value) {
  return isFiniteNumber(value) && Number.isFinite(Math.fround(value))
}

function hasFiniteSlot(pool, index) {
  return isStorableFloat(pool.posX[index]) && isStorableFloat(pool.posY[index]) && isStorableFloat(pool.posZ[index])
    && isStorableFloat(pool.velX[index]) && isStorableFloat(pool.velZ[index]) && isStorableFloat(pool.hp[index])
    && isStorableFloat(pool.maxHp[index]) && isStorableFloat(pool.yaw[index]) && isStorableFloat(pool.visualScale[index])
    && isStorableFloat(pool.spawnTimer[index]) && isStorableFloat(pool.stateTimer[index]) && isStorableFloat(pool.attackCooldown[index])
    && isStorableFloat(pool.hitCooldown[index]) && isStorableFloat(pool.lifetime[index]) && isStorableFloat(pool.knockbackX[index])
    && isStorableFloat(pool.knockbackY[index]) && isStorableFloat(pool.knockbackZ[index]) && isStorableFloat(pool.knockbackTimer[index])
    && isStorableFloat(pool.hitFlashTimer[index]) && isStorableFloat(pool.runDirX[index]) && isStorableFloat(pool.runDirZ[index])
    && isStorableFloat(pool.lastContactX[index]) && isStorableFloat(pool.lastContactY[index]) && isStorableFloat(pool.lastContactZ[index])
    && isStorableFloat(pool.lastContactTime[index]) && isStorableFloat(pool.stuckMs[index])
    && isStorableFloat(pool.detourMs[index]) && isStorableFloat(pool.lastSafeX[index]) && isStorableFloat(pool.lastSafeZ[index])
    && isStorableFloat(pool.homeX[index]) && isStorableFloat(pool.homeZ[index])
}

function isRunCrew(type) {
  return type === 7 || type === 8
}

// 114 = XSL 썰매 산타도 크루처럼 runDir로 화면을 종단하고 |x|·|z| > half+6에서 보상 없이 despawn한다.
function isScreenRunner(type) {
  return isRunCrew(type) || type === 13 || type === 14 || type === SANTA_SLEIGH_TYPE_CODE
}

// 화면 안을 배회하다 감지되면 도망치는 보상 몬스터: E08(16) 코인 몬스터 + XSG(113) 산타 좀비. 접촉 피해 없음.
function isCoinFleeType(type) {
  return type === 16 || type === SANTA_GIFT_TYPE_CODE
}

// 장애물을 통과하도록 설계된 타입(RZL 7 / RZC 8 / RZT 13 / RZG 14). 시뮬레이션과 소크 하네스가 같은 정본을 쓴다.
// 2026-11-22: 스3 런좀비 크루가 화면 위→아래 직진으로 바뀌며 중앙선 농구 골대(x=0) 정면에 박혀 제자리 달리기로
// 남는 문제(balanceqa)가 생겨 크루도 소품을 통과한다. 크루는 풀 경로라 실제 게임도 이 함수 하나를 따른다.
export function ignoresObstacles(type) {
  return type === 7 || type === 8 || type === 13 || type === 14 || type === SANTA_SLEIGH_TYPE_CODE
}

// Track B 신규 12종(37~48)은 여기서 빠진다. 전부 근접이지만 접촉만으로 상시 피해를 주지 않고
// 자기 ATTACK 단계 안에서만 1회 판정하므로(novelZombieBehavior.js), 공통 접촉 피해 경로를 타면
// "예고 중 피해 없음" 불변식이 깨진다. 접근 중 접촉에서 멈추는 처리도 각 루프가 직접 한다.
// 2차 신규 좀비 구현분(94~111)은 공통 접촉 경로를 탄다. 단 자기 예고(상태 8) 중에는 noContact로 끈다(novelZombie2Behavior 불변식 1).
function isMelee(type) {
  return type >= 17 && type <= 31 || isNovel2ImplementedTypeCode(type) || isVillageNovel2TypeCode(type) || isMarketNovel2TypeCode(type) || isMarketChaseTypeCode(type) || type === ROAD_ZOMBIE_TYPE_CODE || type === SANTA_SLEIGH_TYPE_CODE || type === 1 || type === 2 || type === 3 || type === 5 || type === 6 || type === 7 || type === 8 || type === 13 || type === 14 || type === 15
}

export function enemyContactDistance(type) {
  return ENEMY_RUNTIME_CONTACT_DIST[type] * ENEMY_SIZE_MULTIPLIER
}

const contactDistance = enemyContactDistance

function clamp(value, min, max) {
  return value < min ? min : (value > max ? max : value)
}

/** 고정 typed-array 공간 해시. 매 프레임 rebuild해도 배열/객체를 만들지 않는다. */
export class EnemySpatialGrid {
  constructor(cellSize = ENEMY_GRID_CELL_SIZE) {
    this.cellSize = cellSize
    this.axisSize = ENEMY_GRID_MAX_AXIS
    this.head = new Int16Array(ENEMY_GRID_MAX_AXIS * ENEMY_GRID_MAX_AXIS)
    this.next = new Int16Array(MAX_ENEMIES)
    this.overflowNext = new Int16Array(MAX_ENEMIES)
    this.cellX = new Int16Array(MAX_ENEMIES)
    this.cellZ = new Int16Array(MAX_ENEMIES)
    this.overflow = new Uint8Array(MAX_ENEMIES)
    this.cellsX = 0
    this.cellsZ = 0
    this.halfX = 0
    this.halfZ = 0
    this.pool = null
    this.overflowHead = -1
    this.activeCount = 0
    this.highestActive = -1
    this.poolSpatialRevision = 0
    this.comparisonCount = 0
    this.targetComparisonCount = 0
    this.targetOrderingComparisonCount = 0
    this.head.fill(-1)
    this.next.fill(-1)
    this.overflowNext.fill(-1)
  }

  rebuild(pool, halfX, halfZ) {
    this.head.fill(-1)
    this.next.fill(-1)
    this.overflowNext.fill(-1)
    this.overflow.fill(0)
    this.comparisonCount = 0
    this.targetComparisonCount = 0
    this.targetOrderingComparisonCount = 0
    this.halfX = halfX
    this.halfZ = halfZ
    this.pool = pool
    this.overflowHead = -1
    this.activeCount = pool.activeCount
    this.highestActive = pool.highestActive
    this.poolSpatialRevision = pool.spatialRevision
    this.cellsX = Math.min(ENEMY_GRID_MAX_AXIS, Math.max(1, Math.ceil((halfX * 2) / this.cellSize)))
    this.cellsZ = Math.min(ENEMY_GRID_MAX_AXIS, Math.max(1, Math.ceil((halfZ * 2) / this.cellSize)))
    for (let index = 0; index <= pool.highestActive; index += 1) {
      if (!pool.active[index]) continue
      const x = Math.floor((pool.posX[index] + halfX) / this.cellSize)
      const z = Math.floor((pool.posZ[index] + halfZ) / this.cellSize)
      if (x < 0 || z < 0 || x >= this.cellsX || z >= this.cellsZ) {
        this.overflow[index] = 1
        this.overflowNext[index] = this.overflowHead
        this.overflowHead = index
        continue
      }
      this.cellX[index] = x
      this.cellZ[index] = z
      const cell = z * ENEMY_GRID_MAX_AXIS + x
      this.next[index] = this.head[cell]
      this.head[cell] = index
    }
  }

  isCurrentFor(pool, halfX = this.halfX, halfZ = this.halfZ) {
    return this.cellsX > 0 && this.cellsZ > 0
      && this.pool === pool && this.halfX === halfX && this.halfZ === halfZ
      && this.activeCount === pool.activeCount && this.highestActive === pool.highestActive
      && Number.isSafeInteger(pool.spatialRevision) && pool.spatialRevision >= 0
      && this.poolSpatialRevision === pool.spatialRevision
  }

  getCellRangeInto(out, minX, minZ, maxX, maxZ) {
    if (!out || this.cellsX <= 0 || this.cellsZ <= 0) return false
    out.minX = Math.max(0, Math.floor((minX + this.halfX) / this.cellSize))
    out.minZ = Math.max(0, Math.floor((minZ + this.halfZ) / this.cellSize))
    out.maxX = Math.min(this.cellsX - 1, Math.floor((maxX + this.halfX) / this.cellSize))
    out.maxZ = Math.min(this.cellsZ - 1, Math.floor((maxZ + this.halfZ) / this.cellSize))
    return out.minX <= out.maxX && out.minZ <= out.maxZ
  }

  reset() {
    this.head.fill(-1)
    this.next.fill(-1)
    this.overflowNext.fill(-1)
    this.cellX.fill(0)
    this.cellZ.fill(0)
    this.overflow.fill(0)
    this.cellsX = 0
    this.cellsZ = 0
    this.halfX = 0
    this.halfZ = 0
    this.pool = null
    this.overflowHead = -1
    this.activeCount = 0
    this.highestActive = -1
    this.poolSpatialRevision = 0
    this.comparisonCount = 0
    this.targetComparisonCount = 0
    this.targetOrderingComparisonCount = 0
  }
}

/** 이벤트는 drainInto(out)로 읽는다. 꽉 차면 덮어쓰지 않고 dropped만 증가한다. */
export class EnemyEventQueue {
  constructor(capacity = ENEMY_EVENT_CAPACITY) {
    this.capacity = capacity
    this.type = new Uint8Array(capacity)
    this.index = new Int16Array(capacity)
    this.generation = new Uint16Array(capacity)
    this.x = new Float32Array(capacity)
    this.y = new Float32Array(capacity)
    this.z = new Float32Array(capacity)
    this.value = new Float32Array(capacity)
    this.aux = new Float32Array(capacity)
    this.read = 0
    this.write = 0
    this.count = 0
    this.dropped = 0
  }

  push(type, index, generation, x = 0, y = 0, z = 0, value = 0, aux = 0) {
    if (this.count >= this.capacity || !isStorableFloat(x) || !isStorableFloat(y) || !isStorableFloat(z)
      || !isStorableFloat(value) || !isStorableFloat(aux)) {
      this.dropped += 1
      return false
    }
    const slot = this.write
    this.type[slot] = type
    this.index[slot] = index
    this.generation[slot] = generation
    this.x[slot] = x
    this.y[slot] = y
    this.z[slot] = z
    this.value[slot] = value
    this.aux[slot] = aux
    this.write = (slot + 1) % this.capacity
    this.count += 1
    return true
  }

  drainInto(out) {
    if (!out || typeof out !== 'object' || this.count === 0) return false
    const slot = this.read
    out.type = this.type[slot]
    out.index = this.index[slot]
    out.generation = this.generation[slot]
    out.x = this.x[slot]
    out.y = this.y[slot]
    out.z = this.z[slot]
    out.value = this.value[slot]
    out.aux = this.aux[slot]
    this.read = (slot + 1) % this.capacity
    this.count -= 1
    return true
  }

  reset() {
    this.type.fill(0)
    this.index.fill(0)
    this.generation.fill(0)
    this.x.fill(0)
    this.y.fill(0)
    this.z.fill(0)
    this.value.fill(0)
    this.aux.fill(0)
    this.read = 0
    this.write = 0
    this.count = 0
    this.dropped = 0
  }
}

export function resolveRangedEnemyVelocityRaw(out, dirX, dirZ, distance, strafeSign = 1) {
  const length = Math.hypot(dirX, dirZ) || 1
  const nx = dirX / length
  const nz = dirZ / length
  if (distance < E04_MIN_FIRE_DISTANCE) {
    out.x = -nx * E04_RUNTIME_SPEED
    out.z = -nz * E04_RUNTIME_SPEED
  } else if (distance > E04_PREFER_DISTANCE) {
    out.x = nx * E04_RUNTIME_SPEED
    out.z = nz * E04_RUNTIME_SPEED
  } else {
    const side = strafeSign >= 0 ? 1 : -1
    out.x = -nz * E04_RUNTIME_SPEED * 0.75 * side
    out.z = nx * E04_RUNTIME_SPEED * 0.75 * side
  }
  return out
}

function isE04FireAllowed(context, ageMs, cooldownMs, distance, projectileCount) {
  const stageId = context.stageId === undefined ? 'stage2' : context.stageId
  const introSec = context.e04IntroSec === undefined ? getE04IntroSec(stageId) : context.e04IntroSec
  return context.elapsedSec >= introSec
    && ageMs >= E04_FIRST_FIRE_DELAY_MS
    && projectileCount < E04_MAX_PROJECTILES
    && distance >= E04_MIN_FIRE_DISTANCE
    && !context.bossPressure
    && cooldownMs <= 0
}

export function enemyCollisionRadius(type) {
  return ENEMY_RUNTIME_SCALE[type] ? 0.28 * ENEMY_RUNTIME_SCALE[type] * ENEMY_SIZE_MULTIPLIER : 0
}

// 장애물은 회전 OBB다(getStageObjectSightObstacles). 월드 AABB로 접으면 플레이어 쪽
// Rapier 회전 콜라이더보다 커져서, 회전 프랍마다 "플레이어만 들어가는" 모서리 지대가
// 생긴다. cosY/sinY는 장애물 생성 시 얼려 둔 값이라 여기서는 읽기만 한다.
// rotationY 폴백은 손으로 만든 장애물 리터럴(테스트·프로브) 전용 — 실런타임에서는 안 탄다.

function resolveCoinMonsterVelocityInto(out, pool, index, posX, posZ, playerX, playerZ, distance, nx, nz, halfX, halfZ, elapsedSec, type = 16) {
  let state = pool.state[index]
  if (state !== ENEMY_STATE_COIN_LURE && state !== ENEMY_STATE_COIN_FLEE) {
    state = ENEMY_STATE_COIN_LURE
    pool.state[index] = state
  }
  if (state === ENEMY_STATE_COIN_LURE && distance <= E08_COIN_DETECT_DISTANCE) {
    state = ENEMY_STATE_COIN_FLEE
    pool.state[index] = state
  } else if (state === ENEMY_STATE_COIN_FLEE && distance >= E08_COIN_LOSE_DISTANCE) {
    state = ENEMY_STATE_COIN_LURE
    pool.state[index] = state
  }

  if (state === ENEMY_STATE_COIN_FLEE) {
    const awayX = distance > 1e-8 ? -nx : ((((index + pool.generation[index]) & 1) === 0) ? 1 : -1)
    const awayZ = distance > 1e-8 ? -nz : 0
    const wobble = Math.sin(elapsedSec * 6.2 + index * 1.7 + pool.generation[index] * 0.11) * 0.62
    let vx = awayX + (-nz * wobble)
    let vz = awayZ + (nx * wobble)
    const margin = 1.1
    if ((posX > halfX - margin && vx > 0) || (posX < -halfX + margin && vx < 0)) vx *= -0.65
    if ((posZ > halfZ - margin && vz > 0) || (posZ < -halfZ + margin && vz < 0)) vz *= -0.65
    const length = Math.hypot(vx, vz) || 1
    const speed = ENEMY_RUNTIME_SPEED[type] * E08_COIN_FLEE_SPEED_MULTIPLIER
    out.x = vx / length * speed
    out.z = vz / length * speed
    return out
  }

  const homeX = pool.homeX[index]
  const homeZ = pool.homeZ[index]
  const homeDx = homeX - posX
  const homeDz = homeZ - posZ
  const homeDistance = Math.hypot(homeDx, homeDz)
  if (homeDistance > E08_COIN_HOME_RETURN_RADIUS) {
    out.x = homeDx / (homeDistance || 1) * ENEMY_RUNTIME_SPEED[type] * 0.72
    out.z = homeDz / (homeDistance || 1) * ENEMY_RUNTIME_SPEED[type] * 0.72
    return out
  }
  const angle = elapsedSec * 1.35 + index * 1.618 + pool.generation[index] * 0.21
  const targetX = homeX + Math.cos(angle) * E08_COIN_WANDER_RADIUS
  const targetZ = homeZ + Math.sin(angle) * E08_COIN_WANDER_RADIUS
  const targetDx = targetX - posX
  const targetDz = targetZ - posZ
  const targetDistance = Math.hypot(targetDx, targetDz)
  if (targetDistance <= 0.08) {
    out.x = 0
    out.z = 0
    return out
  }
  out.x = targetDx / targetDistance * E08_COIN_WANDER_SPEED
  out.z = targetDz / targetDistance * E08_COIN_WANDER_SPEED
  return out
}

function obstacleSin(obstacle) {
  if (obstacle.sinY !== undefined) return obstacle.sinY
  return obstacle.rotationY ? Math.sin(obstacle.rotationY) : 0
}

function obstacleCos(obstacle) {
  if (obstacle.cosY !== undefined) return obstacle.cosY
  return obstacle.rotationY ? Math.cos(obstacle.rotationY) : 1
}

export function collidesEnemyObstacle(x, z, radius, obstacles, obstacleCount) {
  for (let obstacleIndex = 0; obstacleIndex < obstacleCount; obstacleIndex += 1) {
    const obstacle = obstacles[obstacleIndex]
    if (!obstacle || !isFiniteNumber(obstacle.x) || !isFiniteNumber(obstacle.z)
      || !isFiniteNumber(obstacle.halfX) || !isFiniteNumber(obstacle.halfZ)) continue
    const deltaX = x - obstacle.x
    const deltaZ = z - obstacle.z
    const sin = obstacleSin(obstacle)
    // 대부분의 프랍은 회전이 없다 — 축정렬 빠른 경로를 남긴다.
    if (sin === 0) {
      if (deltaX >= -obstacle.halfX - radius && deltaX <= obstacle.halfX + radius
        && deltaZ >= -obstacle.halfZ - radius && deltaZ <= obstacle.halfZ + radius) return true
      continue
    }
    const cos = obstacleCos(obstacle)
    const localX = deltaX * cos - deltaZ * sin
    const localZ = deltaX * sin + deltaZ * cos
    if (localX >= -obstacle.halfX - radius && localX <= obstacle.halfX + radius
      && localZ >= -obstacle.halfZ - radius && localZ <= obstacle.halfZ + radius) return true
  }
  return false
}

function clampEnemyPosition(x, z, radius, halfX, halfZ, allowOuterBounds, out) {
  if (allowOuterBounds) {
    // RZ는 화면 밖 +6에서 despawn해야 하므로 이동을 경계에 붙여 되돌리지 않는다.
    out.x = x
    out.z = z
    return
  }
  out.x = clamp(x, -halfX + radius, halfX - radius)
  out.z = clamp(z, -halfZ + radius, halfZ - radius)
}

// expanded AABB의 안쪽 점을 최소 침투 축으로 밀어 낸다. obstacle 목록은 스폰과
// 같은 stage cache를 공유하므로 렌더/시뮬레이션 경계가 달라지지 않는다.
export function resolveEnemyObstaclePenetrationInto(out, x, z, radius, obstacles, obstacleCount, halfX, halfZ, allowOuterBounds = false) {
  let resolvedX = x
  let resolvedZ = z
  for (let step = 0; step < ENEMY_OBSTACLE_RESOLVE_STEPS; step += 1) {
    let changed = false
    let foundExit = false
    let bestX = resolvedX
    let bestZ = resolvedZ
    let bestDistanceSq = Infinity
    for (let obstacleIndex = 0; obstacleIndex < obstacleCount; obstacleIndex += 1) {
      const obstacle = obstacles[obstacleIndex]
      if (!obstacle || !isFiniteNumber(obstacle.x) || !isFiniteNumber(obstacle.z)
        || !isFiniteNumber(obstacle.halfX) || !isFiniteNumber(obstacle.halfZ)) continue
      // 밀어내기도 장애물 로컬 공간에서 해야 회전 OBB의 실제 최근접 면으로 나간다.
      const sin = obstacleSin(obstacle)
      const cos = sin === 0 ? 1 : obstacleCos(obstacle)
      const deltaX = resolvedX - obstacle.x
      const deltaZ = resolvedZ - obstacle.z
      const localX = sin === 0 ? deltaX : deltaX * cos - deltaZ * sin
      const localZ = sin === 0 ? deltaZ : deltaX * sin + deltaZ * cos
      const minX = -obstacle.halfX - radius
      const maxX = obstacle.halfX + radius
      const minZ = -obstacle.halfZ - radius
      const maxZ = obstacle.halfZ + radius
      if (localX < minX || localX > maxX || localZ < minZ || localZ > maxZ) continue
      // 경계에 obstacle이 붙어도 clamp-back이 같은 overlap을 만들지 않게 네 exit를
      // bounds 적용 후 다시 전체 obstacle에 검증한다. tie 순서도 고정이다.
      for (let exit = 0; exit < 4; exit += 1) {
        let exitX = localX
        let exitZ = localZ
        if (exit === 0) exitX = minX - ENEMY_OBSTACLE_EPSILON
        else if (exit === 1) exitX = maxX + ENEMY_OBSTACLE_EPSILON
        else if (exit === 2) exitZ = minZ - ENEMY_OBSTACLE_EPSILON
        else exitZ = maxZ + ENEMY_OBSTACLE_EPSILON
        // 로컬 → 월드: dx = lx*cos + lz*sin, dz = -lx*sin + lz*cos
        const candidateX = sin === 0 ? obstacle.x + exitX : obstacle.x + exitX * cos + exitZ * sin
        const candidateZ = sin === 0 ? obstacle.z + exitZ : obstacle.z - exitX * sin + exitZ * cos
        clampEnemyPosition(candidateX, candidateZ, radius, halfX, halfZ, allowOuterBounds, out)
        if (collidesEnemyObstacle(out.x, out.z, radius, obstacles, obstacleCount)) continue
        const dx = out.x - resolvedX
        const dz = out.z - resolvedZ
        const distanceSq = dx * dx + dz * dz
        if (!foundExit || distanceSq < bestDistanceSq) {
          foundExit = true
          bestDistanceSq = distanceSq
          bestX = out.x
          bestZ = out.z
        }
      }
    }
    if (foundExit) {
      resolvedX = bestX
      resolvedZ = bestZ
      changed = true
    }
    if (!changed) break
  }
  out.x = resolvedX
  out.z = resolvedZ
  return !collidesEnemyObstacle(resolvedX, resolvedZ, radius, obstacles, obstacleCount)
}

// 고정 수 후보만 검사하는 결정론적 회복. 프레임 경로에서 배열/객체를 만들지 않는다.
export function findNearestFreeEnemyPositionInto(out, x, z, radius, obstacles, obstacleCount, halfX, halfZ, allowOuterBounds = false, minDisplacement = 0, startGlobal = false) {
  const minDisplacementSq = minDisplacement * minDisplacement
  if (!startGlobal) {
    for (let ring = 0; ring < 5; ring += 1) {
      const distance = ring * (radius * 2 + 0.18)
      const candidates = ring === 0 ? 1 : 8
      for (let candidate = 0; candidate < candidates; candidate += 1) {
        const angle = ring === 0 ? 0 : candidate * Math.PI * 0.25
        clampEnemyPosition(x + Math.cos(angle) * distance, z + Math.sin(angle) * distance, radius, halfX, halfZ, allowOuterBounds, out)
        const dx = out.x - x
        const dz = out.z - z
        if (dx * dx + dz * dz < minDisplacementSq) continue
        if (!collidesEnemyObstacle(out.x, out.z, radius, obstacles, obstacleCount)) return true
      }
    }
  }
  // 작은 prop 묶음과 경계 접촉에서 local ring이 전부 막혀도, arena 전역의 고정
  // 33x33 표본으로 실제 빈 곳을 찾는다. 이 경로는 오류 회복 때만 실행된다.
  const minX = allowOuterBounds ? -halfX - 6 : -halfX + radius
  const maxX = allowOuterBounds ? halfX + 6 : halfX - radius
  const minZ = allowOuterBounds ? -halfZ - 6 : -halfZ + radius
  const maxZ = allowOuterBounds ? halfZ + 6 : halfZ - radius
  for (let row = 0; row < 33; row += 1) {
    const candidateZ = minZ + (maxZ - minZ) * (row / 32)
    for (let column = 0; column < 33; column += 1) {
      const candidateX = minX + (maxX - minX) * (column / 32)
      clampEnemyPosition(candidateX, candidateZ, radius, halfX, halfZ, allowOuterBounds, out)
      const dx = out.x - x
      const dz = out.z - z
      if (dx * dx + dz * dz < minDisplacementSq) continue
      if (!collidesEnemyObstacle(out.x, out.z, radius, obstacles, obstacleCount)) return true
    }
  }
  return false
}

// 사방이 막힌 틈에 갇혔나: 맞닿은 소품 어느 면을 따라서도 0.1u를 못 간다. 맵 끝도 막힌 것으로 본다(스3 기구 더미와 왼쪽 벽 사이). 순간이동 회복은 이때만 쓴다.
// 방향은 월드 축이 아니라 소품의 면에 맞춘다 — 몸 폭만 한 비스듬한 틈(스3 기구 더미, 여유 1.3mm)은 면과 나란히만 빠져나온다.
function isEnclosedByObstacles(x, z, radius, obstacles, obstacleCount, halfX, halfZ, allowOuterBounds) {
  const blocked = (px, pz) => (!allowOuterBounds && (Math.abs(px) > halfX - radius || Math.abs(pz) > halfZ - radius))
    || collidesEnemyObstacle(px, pz, radius, obstacles, obstacleCount)
  let touched = false
  for (let index = 0; index < obstacleCount; index += 1) {
    const obstacle = obstacles[index]
    if (!touchesEnemyObstacle(obstacle, x, z, radius + 0.1)) continue
    touched = true
    const alongX = obstacleCos(obstacle) * 0.1
    const alongZ = obstacleSin(obstacle) * 0.1
    if (!blocked(x + alongX, z - alongZ) || !blocked(x - alongX, z + alongZ)
      || !blocked(x + alongZ, z + alongX) || !blocked(x - alongZ, z - alongX)) return false
  }
  return touched
}

export function moveEnemyWithObstacleSlideInto(out, x, z, velocityX, velocityZ, delta, radius, obstacles, obstacleCount, halfX, halfZ, allowOuterBounds = false, tangentSign = 1) {
  const fullX = x + velocityX * delta
  const fullZ = z + velocityZ * delta
  clampEnemyPosition(fullX, fullZ, radius, halfX, halfZ, allowOuterBounds, out)
  if (!collidesEnemyObstacle(out.x, out.z, radius, obstacles, obstacleCount)) {
    out.blocked = 0
    return true
  }
  const candidateX = out.x
  const candidateZ = out.z
  clampEnemyPosition(candidateX, z, radius, halfX, halfZ, allowOuterBounds, out)
  if (!collidesEnemyObstacle(out.x, out.z, radius, obstacles, obstacleCount)) {
    out.blocked = 1
    return true
  }
  clampEnemyPosition(x, candidateZ, radius, halfX, halfZ, allowOuterBounds, out)
  if (!collidesEnemyObstacle(out.x, out.z, radius, obstacles, obstacleCount)) {
    out.blocked = 1
    return true
  }
  const speed = Math.hypot(velocityX, velocityZ)
  if (speed > 1e-8) {
    const sign = tangentSign >= 0 ? 1 : -1
    const tangentX = -velocityZ / speed * speed * delta * sign
    const tangentZ = velocityX / speed * speed * delta * sign
    clampEnemyPosition(x + tangentX, z + tangentZ, radius, halfX, halfZ, allowOuterBounds, out)
    if (!collidesEnemyObstacle(out.x, out.z, radius, obstacles, obstacleCount)) {
      out.blocked = 1
      return true
    }
    clampEnemyPosition(x - tangentX, z - tangentZ, radius, halfX, halfZ, allowOuterBounds, out)
    if (!collidesEnemyObstacle(out.x, out.z, radius, obstacles, obstacleCount)) {
      out.blocked = 1
      return true
    }
  }
  out.x = x
  out.z = z
  out.blocked = 1
  return false
}

// ── 장애물 가장자리 돌기(2026-12-05, Stage 8 「새싹 상점가」 — stage layout.obstacleSteer: true인 스테이지만) ──
// 좀비는 길 찾기 없이 로사리 쪽으로 곧게 와서 장애물에 미끄러진다. 노점 줄 뒤(보도)에서 로사리가 거의 정면이면
// 미끄러질 방향이 없어 노점 뒤에 붙어 선다(실측 스8 1분당 13.81건 vs 스7 2.97건). 플래그가 켜진 스테이지에서만,
// 곧은 이동이 장애물에 막혀 추격 방향 진척이 거의 없을 때 막은 면의 접선을 따라 로사리로 가는 가까운 끝(이어 붙은
// 노점 줄이면 줄 끝 = 골목 틈)으로 돌아가고, 틈을 지나 곧은 이동이 다시 풀리면 직선 추격으로 돌아간다.
// 고른 쪽은 OBSTACLE_STEER_COMMIT_MS 동안 유지하고(모서리 떨림 방지), 유지 중에는 풀림 기준을 더 높게 본다(히스테리시스).
// 프레임 할당 없음, 길 찾기 격자 없음: 막힌 좀비 하나당 장애물 목록 한 바퀴 + 산술 몇 개다. 스1~7은 1.2초 넘게 꼼짝 못 한 몸만 이 경로를 잠깐 탄다.
export const OBSTACLE_STEER_TRIGGER_PROGRESS = 0.3
export const OBSTACLE_STEER_RELEASE_PROGRESS = 0.85
export const OBSTACLE_STEER_COMMIT_MS = 700
const OBSTACLE_STEER_END_MARGIN = 0.15
const OBSTACLE_STEER_CHAIN_LIMIT = 6
const OBSTACLE_STEER_BOUNDS_PENALTY = 1000

export function isObstacleSteerStage(stageId) {
  return getExpansionStage(stageId)?.layout?.obstacleSteer === true
}

// Stage 8 반짝 세일 「떨이 손님」(lib/expansionSpawns.js 'sale_crowd', 기획 §6-1): 풀 슬롯 saleUntilSec이 남아 있는 몸은 세일 창 동안
// 목표 점(saleGoalX/Z)으로 ×speedMultiplier로 걷는다. 제 노점(목표 점을 품은 장애물)에 막히면 면에 붙어 밀고, 그 밖의 장애물은
// 보통 좀비와 같은 가장자리 돌기로 돌아간다. 로사리가 chaseWithinUnits 안에 오거나 창이 끝나면 표식을 지우고 그때부터 보통 추격이다
// (다시 세일로 돌아가지 않는다). 보스가 부른 손님(판매처 없음 = 번호가 shopCount 이상, lib/expansionSpawns.js bossSummonSaleTag)의 목표는
// 부른 순간 로사리 자리라, 그 자리 chaseWithinUnits 안에 닿아도 보통 추격이다(빈 자리에 서 있지 않는다).
// 값은 스테이지 flashSale 데이터(crowdSpeedMultiplier · crowdChasePlayerWithinUnits). 표식이 없는 슬롯·스테이지는 이 경로를 타지 않는다.
const HIT_FLASH_GAP_MS = 140 // 피격 번쩍임(90ms) 뒤 쉬는 시간. 보스는 Enemy.jsx에 같은 값.
// 무기 둔화(pool.slowTimer) 동안의 걸음 배율.
export const WEAPON_SLOW_MULTIPLIER = 0.5
const SALE_CROWD_DEFAULTS = Object.freeze({ speedMultiplier: 1, chaseWithinUnits: 0, shopCount: 0 })
let saleCrowdParamCacheId = null
let saleCrowdParamCache = SALE_CROWD_DEFAULTS
export function getSaleCrowdWalkParams(stageId) {
  if (stageId !== saleCrowdParamCacheId) {
    const sale = getExpansionStage(stageId)?.flashSale
    saleCrowdParamCacheId = stageId
    saleCrowdParamCache = sale ? Object.freeze({
      speedMultiplier: Number.isFinite(sale.crowdSpeedMultiplier) ? sale.crowdSpeedMultiplier : 1,
      chaseWithinUnits: Number.isFinite(sale.crowdChasePlayerWithinUnits) ? sale.crowdChasePlayerWithinUnits : 0,
      shopCount: getSaleCrowdShops(stageId).length,
    }) : SALE_CROWD_DEFAULTS
  }
  return saleCrowdParamCache
}

// (x, z) 반지름 radius 원이 이 장애물에 겹치는가(collidesEnemyObstacle과 같은 판정).
function touchesEnemyObstacle(obstacle, x, z, radius) {
  if (!obstacle || !isFiniteNumber(obstacle.x) || !isFiniteNumber(obstacle.z)
    || !isFiniteNumber(obstacle.halfX) || !isFiniteNumber(obstacle.halfZ)) return false
  const deltaX = x - obstacle.x
  const deltaZ = z - obstacle.z
  const sin = obstacleSin(obstacle)
  const cos = sin === 0 ? 1 : obstacleCos(obstacle)
  const localX = deltaX * cos - deltaZ * sin
  const localZ = deltaX * sin + deltaZ * cos
  return localX >= -obstacle.halfX - radius && localX <= obstacle.halfX + radius
    && localZ >= -obstacle.halfZ - radius && localZ <= obstacle.halfZ + radius
}

// (x, z) 반지름 radius 원이 겹치는 첫 장애물의 번호, 없으면 -1.
function findEnemyObstacleIndex(x, z, radius, obstacles, obstacleCount) {
  for (let obstacleIndex = 0; obstacleIndex < obstacleCount; obstacleIndex += 1) {
    if (touchesEnemyObstacle(obstacles[obstacleIndex], x, z, radius)) return obstacleIndex
  }
  return -1
}

// 장애물 OBB가 단위 방향 (tx, tz)로 중심에서 뻗는 최대 거리.
function obstacleSupport(obstacle, tx, tz) {
  const sin = obstacleSin(obstacle)
  const cos = sin === 0 ? 1 : obstacleCos(obstacle)
  return obstacle.halfX * Math.abs(cos * tx - sin * tz) + obstacle.halfZ * Math.abs(sin * tx + cos * tz)
}

// (x, z)에서 방향 (tx, tz)로 가면 막은 장애물(과 거기 이어 붙은 장애물들)을 벗어나기까지의 거리.
// 이어 붙음 판정은 끝 지점에서 면 안쪽(inwardX, inwardZ)으로 반지름만큼 들어간 자리로 본다 — 옆 노점이 조금 얇아도
// (wa1 반폭 0.8 / wa2 0.75) 같은 줄로 잡힌다. 그 자리가 비어 있으면 거기가 로사리 쪽으로 꺾어 들어갈 틈이다.
function obstacleSteerEndDistance(x, z, tx, tz, inwardX, inwardZ, obstacle, radius, obstacles, obstacleCount) {
  let distance = (obstacle.x - x) * tx + (obstacle.z - z) * tz + obstacleSupport(obstacle, tx, tz) + radius + OBSTACLE_STEER_END_MARGIN
  for (let link = 0; link < OBSTACLE_STEER_CHAIN_LIMIT; link += 1) {
    const nextIndex = findEnemyObstacleIndex(x + tx * distance + inwardX * radius, z + tz * distance + inwardZ * radius, radius, obstacles, obstacleCount)
    if (nextIndex < 0) break
    const next = obstacles[nextIndex]
    const extended = (next.x - x) * tx + (next.z - z) * tz + obstacleSupport(next, tx, tz) + radius + OBSTACLE_STEER_END_MARGIN
    if (extended <= distance + 1e-6) break
    distance = extended
  }
  return distance
}

// 막힌 좀비의 돌기 방향을 out.x/out.z(단위 벡터)에 쓴다. 성공하면 고른 쪽(추격 방향 기준 -1/+1)을 돌려준다.
// sideSign 0 = 아직 안 골랐다 → 두 끝 중 (좀비→끝 + 끝→로사리) 길이가 짧은 쪽을 고른다.
function resolveObstacleSteerDirectionInto(out, x, z, dirX, dirZ, playerX, playerZ, radius, obstacle, obstacles, obstacleCount,
  halfX, halfZ, allowOuterBounds, sideSign, paritySign) {
  const sin = obstacleSin(obstacle)
  const cos = sin === 0 ? 1 : obstacleCos(obstacle)
  const deltaX = x - obstacle.x
  const deltaZ = z - obstacle.z
  const localX = deltaX * cos - deltaZ * sin
  const localZ = deltaX * sin + deltaZ * cos
  const onXFace = Math.abs(localX) - obstacle.halfX >= Math.abs(localZ) - obstacle.halfZ
  // x면(로컬 x 쪽)에 붙어 있으면 접선은 로컬 z 축, 아니면 로컬 x 축. 안쪽 법선은 좀비 → 장애물 쪽 면 법선.
  let tangentX = onXFace ? sin : cos
  let tangentZ = onXFace ? cos : -sin
  const inwardSign = (onXFace ? localX : localZ) >= 0 ? -1 : 1
  const inwardX = (onXFace ? cos : sin) * inwardSign
  const inwardZ = (onXFace ? -sin : cos) * inwardSign
  // 추격 방향의 오른쪽 법선 (-dirZ, dirX) 기준으로 접선이 어느 쪽인지.
  const rightDot = tangentX * -dirZ + tangentZ * dirX
  let side = sideSign
  if (side === 0) {
    const forwardEnd = obstacleSteerEndDistance(x, z, tangentX, tangentZ, inwardX, inwardZ, obstacle, radius, obstacles, obstacleCount)
    const backwardEnd = obstacleSteerEndDistance(x, z, -tangentX, -tangentZ, inwardX, inwardZ, obstacle, radius, obstacles, obstacleCount)
    const forwardX = x + tangentX * forwardEnd
    const forwardZ = z + tangentZ * forwardEnd
    const backwardX = x - tangentX * backwardEnd
    const backwardZ = z - tangentZ * backwardEnd
    let forwardCost = forwardEnd + Math.hypot(playerX - forwardX, playerZ - forwardZ)
    let backwardCost = backwardEnd + Math.hypot(playerX - backwardX, playerZ - backwardZ)
    if (!allowOuterBounds) {
      if (Math.abs(forwardX) > halfX - radius || Math.abs(forwardZ) > halfZ - radius) forwardCost += OBSTACLE_STEER_BOUNDS_PENALTY
      if (Math.abs(backwardX) > halfX - radius || Math.abs(backwardZ) > halfZ - radius) backwardCost += OBSTACLE_STEER_BOUNDS_PENALTY
    }
    const forward = forwardCost < backwardCost || (forwardCost === backwardCost && paritySign > 0)
    const chosenDot = forward ? rightDot : -rightDot
    side = chosenDot > 0 ? 1 : chosenDot < 0 ? -1 : paritySign
  }
  if ((rightDot > 0 ? 1 : rightDot < 0 ? -1 : 1) !== side) {
    tangentX = -tangentX
    tangentZ = -tangentZ
  }
  out.x = tangentX
  out.z = tangentZ
  return side
}

export class EnemySimulationRuntime {
  constructor() {
    this.grid = new EnemySpatialGrid()
    this.events = new EnemyEventQueue()
    this._velocityScratch = { x: 0, z: 0 }
    this._positionScratch = { x: 0, z: 0, blocked: 0 }
    // 장애물 가장자리 돌기(layout.obstacleSteer 스테이지) 전용 스크래치 — 프레임 경로에서 객체를 만들지 않는다.
    this._steerScratch = { x: 0, z: 0 }
    this._steerMoveScratch = { x: 0, z: 0, blocked: 0 }
    // Track B 신규 12종 중 E38 빈칸반응형이 "플레이어의 직전 이동 방향"을 읽는다.
    // 풀에는 플레이어 입력이 없으므로 런타임이 직전 프레임 좌표만 기억해 단위벡터로 환산한다.
    // reset()에서 지워야 일시정지·재시작·사망 뒤 옛 방향이 남지 않는다.
    this._prevPlayerX = NaN
    this._prevPlayerZ = NaN
    this._playerMoveX = 0
    this._playerMoveZ = 0
    // 2차 신규 좀비(E89~E106) 보조 상태: 지휘·커피·짝·메트로놈·플레이어 경로·사망 폭발.
    this._novel2 = createNovel2Runtime()
    this._novel2.enemyGrid = this.grid // 바닥의 공(looseBallPhysics)이 주변 좀비를 찾을 때 쓴다(읽기 전용)
    this._novel2Result = createNovel2Result()
    this._novel2Context = null
    // 3차 치프 연결: E98에게 먹힌 개체·소멸하는 E101 복사본은 보상 없이 퇴장(DESPAWN 이벤트), 먹힌 개체 XP는 이 표에서 읽는다.
    this._novel2.despawnHook = (pool, index) => this._despawn(pool, index, ENEMY_EVENT_DESPAWN, 0, null)
    this._novel2.xpTable = ENEMY_RUNTIME_XP
  }

  get novel2() {
    return this._novel2
  }

  _emit(type, pool, index, x, y, z, value, callback) {
    const generation = pool.generation[index]
    this.events.push(type, index, generation, x, y, z, value)
    if (callback) callback(index, generation, x, y, z, value)
  }

  reset() {
    this.grid.reset()
    this.events.reset()
    this._prevPlayerX = NaN
    this._prevPlayerZ = NaN
    this._playerMoveX = 0
    this._playerMoveZ = 0
    this._novel2.reset()
    // 원거리 퇴근 나이는 판마다 새로 센다(슬롯 세대가 1로 돌아가는 측정기에서 앞 판 나이를 물려받지 않게).
    if (this._rangedAge) { this._rangedAge.ms.fill(0); this._rangedAge.gen.fill(0) }
    if(this._pool) resetExpansionPoolAttacks(this._pool)
  }

  _despawn(pool, index, eventType, value = 0, callback) {
    const generation = pool.generation[index]
    const x = isStorableFloat(pool.posX[index]) ? pool.posX[index] : 0
    const y = isStorableFloat(pool.posY[index]) ? pool.posY[index] : 0
    const z = isStorableFloat(pool.posZ[index]) ? pool.posZ[index] : 0
    this.events.push(eventType, index, generation, x, y, z, value)
    if (callback) callback(index, generation, x, y, z, value)
    pool.despawnIndex(index, generation)
    cleanupExpansionPoolAttacks(pool)
  }

  _isolateAll(pool) {
    for (let index = 0; index <= pool.highestActive; index += 1) {
      if (pool.active[index]) this._despawn(pool, index, ENEMY_EVENT_ERROR, 0, null)
    }
    return false
  }

  step(pool, context) {
    if (!pool || !context || typeof context !== 'object') return false
    this._pool=pool
    const rawDelta = context.delta
    const playerX = context.playerX
    const playerZ = context.playerZ
    const halfX = context.halfX
    const halfZ = context.halfZ
    const elapsedSec = context.elapsedSec
    const initialProjectileCount = context.activeProjectileCount === undefined ? 0 : context.activeProjectileCount
    if (!isFiniteNumber(rawDelta) || !isFiniteNumber(playerX) || !isFiniteNumber(playerZ)
      || !isFiniteNumber(halfX) || !isFiniteNumber(halfZ) || halfX <= 0 || halfZ <= 0
      || !isFiniteNumber(elapsedSec) || elapsedSec < 0 || !Number.isInteger(initialProjectileCount) || initialProjectileCount < 0) return this._isolateAll(pool)
    const delta = Math.min(rawDelta, 1 / 30)
    if (delta < 0) return this._isolateAll(pool)
    cleanupExpansionPoolAttacks(pool)
    const deltaMs = delta * 1000
    // 앰비언트 신음: 만기 프레임이면 이번 step에서 가장 가까운 일반 좀비 하나가 신음한다.
    const groanDue = advanceAmbientGroan(deltaMs)
    let groanBestDistance = Infinity
    let groanX = 0
    let groanZ = 0
    // 플레이어 이동 단위벡터(E38 전용). 정지 프레임은 0으로 두어 "방향을 못 읽었다"가 되게 한다.
    if (Number.isFinite(this._prevPlayerX) && Number.isFinite(this._prevPlayerZ)) {
      const moveX = playerX - this._prevPlayerX
      const moveZ = playerZ - this._prevPlayerZ
      const moveLen = Math.hypot(moveX, moveZ)
      if (moveLen > 1e-4) {
        this._playerMoveX = moveX / moveLen
        this._playerMoveZ = moveZ / moveLen
      }
    }
    this._prevPlayerX = playerX
    this._prevPlayerZ = playerZ
    const obstacles = context.obstacles
    const obstacleCount = obstacles && Number.isInteger(context.obstacleCount) ? Math.max(0, context.obstacleCount) : 0
    // 장애물 가장자리 돌기: 스테이지 layout.obstacleSteer(스8)에서만. context.obstacleSteer(boolean)가 있으면 그 값이 우선(테스트용).
    const obstacleSteer = obstacleCount > 0 && (typeof context.obstacleSteer === 'boolean' ? context.obstacleSteer : isObstacleSteerStage(context.stageId))
    const sightBlocked = context.sightBlocked
    // 원거리 시야 규칙(2026-12-06): 스테이지 데이터 rangedNeedsSight(스8)이고 탄이 프롭에 막히는 스테이지일 때만.
    // 투사체 좀비(탄이 있는 종)는 로사리까지 직선이 막힌 동안 쏘지 않고 로사리 쪽으로 걸어 나온다(projectileZombieBehavior). 다른 스테이지는 그대로.
    const rangedNeedsSight = Boolean(context.rangedSightObstacles) && getExpansionStage(context.stageId)?.rangedNeedsSight === true
    // 원거리 퇴근(2026-12-06): 스테이지 데이터 rangedRetireAfterSec(스8)만큼 산 투사체 좀비(탄이 있는 종)가 화면 밖에서 다가오는 중이면 보상 없이 빠진다.
    const retireSec = getExpansionStage(context.stageId)?.rangedRetireAfterSec
    const rangedRetireMs = Number.isFinite(retireSec) && retireSec > 0 && context.screenBounds ? retireSec * 1000 : 0
    let stepProjectileCount = initialProjectileCount
    let spatialChanged = false
    const gridHalfX = halfX + 6
    const gridHalfZ = halfZ + 6
    if (!this.grid.isCurrentFor(pool, gridHalfX, gridHalfZ)) {
      this.grid.rebuild(pool, gridHalfX, gridHalfZ)
    } else {
      // The final rebuild from the previous step already represents this pool and bounds.
      // Keep the old per-step counter boundary without repeating that rebuild.
      this.grid.comparisonCount = 0
      this.grid.targetComparisonCount = 0
      this.grid.targetOrderingComparisonCount = 0
    }

    // 투사체 좀비 탄 상한. 비행 중(맞을 수 있는 탄) + 이미 예고·일제사격 중인 사수가 예약한 탄을 뺀 나머지만
    // 새 예고가 가져갈 수 있다. 예고가 시작되면 반드시 쏘므로(커밋) 예약분을 미리 빼 두어야 상한이 지켜진다.
    let projectileZombieBudget = (context.bossPressure ? PZ_SHOT_CAP_BOSS : PZ_SHOT_CAP)
      - (Number.isInteger(context.projectileZombieShotCount) ? context.projectileZombieShotCount : 0)
    for (let index = 0; index <= pool.highestActive; index += 1) {
      if (!pool.active[index] || !isProjectileZombieType(pool.type[index])) continue
      const state = pool.state[index]
      if (state === PZ_STATE.TELEGRAPH) projectileZombieBudget -= projectileZombieShotCost(pool.type[index])
      else if (state === PZ_STATE.FIRE) {
        const p = projectileZombieBehavior(pool.type[index])
        if (p.volley === 'salvo') projectileZombieBudget -= Math.max(0, p.count - pool.knockbackY[index])
      }
    }

    // 2차 신규 좀비 머리말: 메트로놈·플레이어 경로·버프 타이머·짝 연결·사망 폭발(E99) 진행.
    // 폭발 피해는 접촉 이벤트로 낸다(index -1: 이미 죽은 개체의 폭발이다). 무적·사망 판정은 소비측 그대로.
    this._novel2.beginStep(pool, context, deltaMs, (damage, bx, bz) => {
      this.events.push(ENEMY_EVENT_CONTACT, -1, 0, bx, 0, bz, damage)
      if (context.onContact) context.onContact(-1, 0, bx, 0, bz, damage)
    })
    const novel2 = this._novel2
    let novel2NoContact = false

    for (let index = 0; index <= pool.highestActive; index += 1) {
      if (!pool.active[index]) continue
      // 유효 타입 = 1~8(E01~E06/RZL/RZC), 13~16(RZT/RZG/E07/E08), 17~31(확장 E19~E33),
      // 37~48(Track B E34~E45), 49~63·65~74(투사체 E46~E70). 9~12와 32~36은 보스라 이 런타임을 타지 않는다.
      // 76~93 = 블록 좀비 18종(투사체 좀비 공용 경로). 94~111 = 2차 신규 좀비 중 구현분(예약 id는 격리). 112 = RDZ(E01 경로).
      // 113 = XSG 산타(E08 경로), 114 = XSL 썰매 산타(화면 종단 러너 경로). 115~120 = 마을 좀비(위 import 주석). 121 = B11 보스(풀 밖).
      if (pool.type[index] < 1 || pool.type[index] > 8 && pool.type[index] < 13
        || pool.type[index] > 31 && pool.type[index] < NOVEL_TYPE_MIN
        || pool.type[index] > NOVEL_TYPE_MAX && !isProjectileZombieType(pool.type[index]) && !isNovel2ImplementedTypeCode(pool.type[index]) && !isVillageNovel2TypeCode(pool.type[index]) && pool.type[index] !== ROAD_ZOMBIE_TYPE_CODE
          && !isMarketNovel2TypeCode(pool.type[index]) && !isMarketChaseTypeCode(pool.type[index])
          && pool.type[index] !== SANTA_GIFT_TYPE_CODE && pool.type[index] !== SANTA_SLEIGH_TYPE_CODE
        || !hasFiniteSlot(pool, index)) {
        this._despawn(pool, index, ENEMY_EVENT_ERROR, 0, null)
        continue
      }

      const type = pool.type[index]
      const generation = pool.generation[index]
      // 풀 스폰 직후 첫 step(spawnTimer 0)에서 등장음. 타입별 등장음이 없으면 작은 공용 '펑'.
      if (pool.spawnTimer[index] === 0) cueEnemySpawnSfx(type, pool.posX[index], pool.posZ[index], playerX, playerZ)
      pool.spawnTimer[index] += deltaMs
      // >0 번쩍이는 중, <0 쉬는 중, 0 = 다시 번쩍일 수 있음. 쉼이 없으면 0.15초마다 맞는 좀비(학생용 랜턴)가 내내 하얗다 — 보스(Enemy.jsx)와 같은 규칙.
      if (pool.hitFlashTimer[index] !== 0) {
        const flashLeft = pool.hitFlashTimer[index] - deltaMs
        pool.hitFlashTimer[index] = flashLeft > -HIT_FLASH_GAP_MS ? flashLeft : 0
      }
      pool.hitCooldown[index] = Math.max(0, pool.hitCooldown[index] - deltaMs)
      pool.attackCooldown[index] = Math.max(0, pool.attackCooldown[index] - deltaMs)
      if (pool.stateTimer[index] > 0) pool.stateTimer[index] = Math.max(0, pool.stateTimer[index] - deltaMs)

      // reveal은 공격/이동만 막는다. legacy/direct invalid spawn도 첫 step부터 obstacle
      // 밖에 있어야 하므로 위치 정리는 phase 판정보다 앞에서 수행한다.
      const radius = enemyCollisionRadius(type)
      const allowOuterBounds = isScreenRunner(type)
      const ignoreObstacles = ignoresObstacles(type)
      let placementSafe = true
      if (ignoreObstacles) {
        clampEnemyPosition(pool.posX[index], pool.posZ[index], radius, halfX, halfZ, allowOuterBounds, this._positionScratch)
      } else if (obstacleCount > 0 && obstacles) {
        placementSafe = resolveEnemyObstaclePenetrationInto(this._positionScratch, pool.posX[index], pool.posZ[index], radius,
          obstacles, obstacleCount, halfX, halfZ, allowOuterBounds)
        if (!placementSafe) {
          placementSafe = findNearestFreeEnemyPositionInto(this._positionScratch, pool.posX[index], pool.posZ[index], radius,
            obstacles, obstacleCount, halfX, halfZ, allowOuterBounds)
        }
        if (!placementSafe) {
          placementSafe = findNearestFreeEnemyPositionInto(this._positionScratch, pool.lastSafeX[index], pool.lastSafeZ[index], radius,
            obstacles, obstacleCount, halfX, halfZ, allowOuterBounds)
        }
      } else {
        clampEnemyPosition(pool.posX[index], pool.posZ[index], radius, halfX, halfZ, allowOuterBounds, this._positionScratch)
      }
      if (!placementSafe) {
        this._despawn(pool, index, ENEMY_EVENT_ERROR, 0, null)
        continue
      }
      if (pool.posX[index] !== this._positionScratch.x || pool.posZ[index] !== this._positionScratch.z) spatialChanged = true
      pool.posX[index] = this._positionScratch.x
      pool.posZ[index] = this._positionScratch.z
      pool.lastSafeX[index] = pool.posX[index]
      pool.lastSafeZ[index] = pool.posZ[index]

      if (pool.spawnTimer[index] < ENEMY_SPAWN_REVEAL_MS) {
        pool.phase[index] = ENEMY_PHASE_REVEAL
        pool.velX[index] = 0
        pool.velZ[index] = 0
        continue
      }
      pool.phase[index] = ENEMY_PHASE_ACTIVE

      const posX = pool.posX[index]
      const posZ = pool.posZ[index]
      const dirX = playerX - posX
      const dirZ = playerZ - posZ
      const distance = Math.hypot(dirX, dirZ)
      const nx = distance > 1e-8 ? dirX / distance : 0
      const nz = distance > 1e-8 ? dirZ / distance : 0
      let velocityX = 0
      let velocityZ = 0
      let moving = false
      let preserveFacing = false
      // 예고된 공격 이동(돌진·런지 등) 중 preserveFacing으로 표시되지 않는 경로. 지금은 E05 돌진뿐이다.
      let scriptedMove = false
      // Stage 8 세일 손님이 목표 점으로 걷는 중(위 getSaleCrowdWalkParams 주석). saleHasShop = 제 노점이 있다(보스가 부른 손님은 없다).
      // aimX/Z = 지금 가는 점(보통은 로사리).
      let saleCrowdWalk = false
      let saleHasShop = false
      let aimX = playerX
      let aimZ = playerZ
      let expansionAttack = null
      novel2NoContact = false
      if (groanDue && distance < groanBestDistance && !isCoinFleeType(type) && !isScreenRunner(type)) {
        groanBestDistance = distance
        groanX = posX
        groanZ = posZ
      }

      // 잠든 E91 미믹(바닥 책)과 예고·돌진 중인 E92 머리는 넉백으로 날아가지 않는다 — 자리가 고정이다.
      // 미믹은 맞으면 이번 걸음에서 깨어난다(그 뒤로는 넉백을 다시 받는다). 머리의 예고선은 시작 순간 자리·방향으로 그려져 있다.
      // 2026-11-17: E102 의자(예고·활주·표류)와 E100 떡(웅크림·도약·매달림)도 같은 이유로 넉백을 받지 않는다(isLineLocked).
      // 2026-12-25: E89 지휘(동결·돌진)와 E98 흡입 중에는 이동을 그쪽이 정한다 — 넉백을 남겨 두면 끝난 뒤 맞지도 않았는데 뒤로 튕긴다.
      if (pool.knockbackTimer[index] > 0 && (type === E91_CODE && novel2.isDormant(index) || novel2.isLineLocked(pool, index)
        || novel2.isCommanded(index) || novel2.isBeingEaten(pool, index))) {
        pool.knockbackTimer[index] = 0
      }
      if (isScreenRunner(type)) {
        velocityX = pool.runDirX[index] * ENEMY_RUNTIME_SPEED[type]
        velocityZ = pool.runDirZ[index] * ENEMY_RUNTIME_SPEED[type]
        moving = true
      } else if (novel2.isBeingEaten(pool, index) && novel2.stepEaten(pool, index, deltaMs, this._novel2Result)) {
        // E98 대식가에게 먹히는 중: 0.4초 동안 입(예고 때 고정한 부채꼴 원점 앞)으로 끌려간다. 접촉 피해 0, 넉백·버프 없음.
        const n2 = this._novel2Result
        velocityX = n2.velocityX
        velocityZ = n2.velocityZ
        moving = n2.moving
        preserveFacing = true
        novel2NoContact = true
        if (n2.hasYaw) pool.yaw[index] = n2.yaw
      } else if (novel2.isCommanded(index) && novel2.stepCommanded(pool, index, deltaMs, this._novel2Result)) {
        // E89 반장의 "차렷! 경례!": 동결(0.8초) → 확정 방향 동시 돌진(1.6u). 이동만 대신 정하고 피해는 각자의 접촉 경로.
        const n2 = this._novel2Result
        velocityX = n2.velocityX
        velocityZ = n2.velocityZ
        moving = n2.moving
        preserveFacing = true
        if (n2.hasYaw) pool.yaw[index] = n2.yaw
      } else if (pool.knockbackTimer[index] > 0) {
        pool.knockbackTimer[index] = Math.max(0, pool.knockbackTimer[index] - deltaMs)
        velocityX = pool.knockbackX[index]
        velocityZ = pool.knockbackZ[index]
        moving = true
        preserveFacing = true
      } else if (novel2.isTrainCar(pool, index) && novel2.stepTrainCar(pool, index, deltaMs, this._novel2Result)) {
        // E92 기관사 객차(E01): 머리 경로를 0.7u 간격으로 밟는다(최대 1.6u/s). 머리가 죽으면 1.2초 탈선 기절 뒤 일반 E01.
        // 이동만 대신 정하고 피해는 E01 접촉 그대로. preserveFacing — 버프·디투어가 경로 추종을 늘리거나 꺾지 못한다.
        const n2 = this._novel2Result
        velocityX = n2.velocityX
        velocityZ = n2.velocityZ
        moving = n2.moving
        preserveFacing = true
        if (n2.hasYaw) pool.yaw[index] = n2.yaw
      } else if (type === 4) {
        resolveRangedEnemyVelocityRaw(this._velocityScratch, dirX, dirZ, distance, (index & 1) === 0 ? 1 : -1)
        velocityX = this._velocityScratch.x
        velocityZ = this._velocityScratch.z
        moving = true
        // context.rangedSightObstacles: solid 프롭이 사선을 끊는 스테이지(Stage 5)에서만 호출측이 넣는다. 그 외 null → 기존 동작.
        if (isE04FireAllowed(context, pool.spawnTimer[index], pool.attackCooldown[index], distance, stepProjectileCount)
          && (!context.rangedSightObstacles || hasClearRangedSight(posX, posZ, playerX, playerZ, context.rangedSightObstacles, E04_PROJECTILE_RADIUS))) {
          if (this.events.push(ENEMY_EVENT_RANGED_FIRE, index, generation, posX, pool.posY[index], posZ, nx, nz)) {
            stepProjectileCount += 1
            pool.attackCooldown[index] = E04_FIRE_COOLDOWN_MS
            cueEnemyAttackSfx(type, posX, posZ, playerX, playerZ)
            if (context.onRangedFire) context.onRangedFire(index, generation, posX, pool.posY[index], posZ, nx, nz)
          }
        }
      } else if (isProjectileZombieType(type)) {
        if (rangedRetireMs > 0 && projectileZombieBehavior(type)?.shot) {
          const age = this._rangedAge ??= { ms: new Float32Array(MAX_ENEMIES), gen: new Uint32Array(MAX_ENEMIES) }
          if (age.gen[index] !== generation) { age.gen[index] = generation; age.ms[index] = 0 }
          age.ms[index] += deltaMs
          const b = context.screenBounds
          if (age.ms[index] >= rangedRetireMs && pool.state[index] === PZ_STATE.APPROACH
            && (posX < b.minX - RANGED_RETIRE_OFFSCREEN_MARGIN || posX > b.maxX + RANGED_RETIRE_OFFSCREEN_MARGIN
              || posZ < b.minZ - RANGED_RETIRE_OFFSCREEN_MARGIN || posZ > b.maxZ + RANGED_RETIRE_OFFSCREEN_MARGIN)) {
            this._despawn(pool, index, ENEMY_EVENT_DESPAWN, 0, context.onDespawn)
            continue
          }
        }
        // 투사체 좀비 15종. 접근 → 예고 → 발사 → 회복 상태기계는 projectileZombieBehavior.js가 소유한다.
        const args = this._pzArgs ??= {
          playerX: 0, playerZ: 0, posX: 0, posZ: 0, distance: 0, nx: 0, nz: 0, speed: 0, contactDist: 0, damage: 0,
          hitReady: false, screenBounds: null, shotBudget: 0, deltaMs: 0, needSight: false, sightBlocked: false,
        }
        args.playerX = playerX; args.playerZ = playerZ; args.posX = posX; args.posZ = posZ
        args.distance = distance; args.nx = nx; args.nz = nz
        args.speed = ENEMY_RUNTIME_SPEED[type]
        args.contactDist = contactDistance(type)
        args.damage = ENEMY_RUNTIME_DAMAGE[type]
        args.hitReady = pool.hitCooldown[index] <= 0
        args.screenBounds = context.screenBounds ?? null
        args.shotBudget = projectileZombieBudget
        args.deltaMs = deltaMs
        args.needSight = rangedNeedsSight
        // 로사리 무기 시야와 같은 판정(stageObjectColliders.isStageObjectSightBlocked의 여유 0.08u) — 좀비가 쏠 수 있으면 로사리도 맞힐 수 있다.
        args.sightBlocked = rangedNeedsSight && !hasClearRangedSight(posX, posZ, playerX, playerZ, context.rangedSightObstacles, RANGED_NEEDS_SIGHT_PADDING)
        const pz = stepProjectileZombieBehavior(pool, index, args, this._pzResult ??= createProjectileZombieResult())
        projectileZombieBudget -= pz.cost
        velocityX = pz.velocityX
        velocityZ = pz.velocityZ
        moving = pz.moving
        preserveFacing = pz.state !== PZ_STATE.APPROACH
        if (pz.hasYaw) pool.yaw[index] = pz.yaw
        if (pz.telegraph) {
          this.events.push(ENEMY_EVENT_PROJECTILE_ZOMBIE_TELEGRAPH, index, generation, posX, pool.posY[index], posZ, pool.runDirX[index], pool.runDirZ[index])
          cueEnemyTelegraphSfx(type, posX, posZ, playerX, playerZ)
        }
        if (pz.fire) {
          this.events.push(ENEMY_EVENT_PROJECTILE_ZOMBIE_FIRE, index, generation, posX, pool.posY[index], posZ, pool.runDirX[index], pool.runDirZ[index])
          // salvo는 탄마다 fire가 온다. knockbackY = 이번까지 쏜 탄 수(1부터) — E51 합창 음정 사다리.
          cueEnemyAttackSfx(type, posX, posZ, playerX, playerZ, pool.knockbackY[index])
        }
        if (pz.damage > 0) {
          pool.hitCooldown[index] = ENEMY_CONTACT_COOLDOWN_MS
          pool.lastContactX[index] = playerX
          pool.lastContactZ[index] = playerZ
          this._emit(ENEMY_EVENT_CONTACT, pool, index, playerX, 0, playerZ, pz.damage, context.onContact)
        }
      } else if (isNovelZombieType(type)) {
        // Track B 신규 12종. 예고 → 공격 → 회복 상태기계는 novelZombieBehavior.js가 소유한다.
        const args = this._novelArgs ??= {
          playerX: 0, playerZ: 0, posX: 0, posZ: 0, distance: 0, nx: 0, nz: 0,
          speed: 0, contactDist: 0, damage: 0, playerMoveX: 0, playerMoveZ: 0, hitReady: false,
        }
        args.playerX = playerX; args.playerZ = playerZ; args.posX = posX; args.posZ = posZ
        args.distance = distance; args.nx = nx; args.nz = nz
        args.speed = ENEMY_RUNTIME_SPEED[type]
        args.contactDist = contactDistance(type)
        args.damage = ENEMY_RUNTIME_DAMAGE[type]
        args.playerMoveX = this._playerMoveX
        args.playerMoveZ = this._playerMoveZ
        args.hitReady = pool.hitCooldown[index] <= 0
        // 주기마다 슬롯별 위상 오프셋을 다시 얹는다. novelZombieBehavior는 공격->회복
        // 전이에서 attackCooldown을 p.cooldownMs로 **덮어쓰므로**, 스폰 때 심은 위상이
        // 한 주기 만에 지워져 링 편대가 다시 완전 동기화됐다(측정: 12종 중 7종이 복귀).
        // 다음 주기의 시작 시각만 늦춘다 - 예고 길이(telegraphMs)·trigger·각도는 불변이라
        // '예고 >= 18프레임' 가독성 계약과 불변식 5가 그대로 유지된다.
        const novelPrevState = pool.state[index]
        const novel = stepNovelZombieBehavior(pool, index, args, this._novelResult ??= createNovelBehaviorResult())
        if (novelPrevState !== ENEMY_STATE_NOVEL_RECOVER && novelPrevState !== ENEMY_STATE_NOVEL_RECOVER_ALT
          && (pool.state[index] === ENEMY_STATE_NOVEL_RECOVER || pool.state[index] === ENEMY_STATE_NOVEL_RECOVER_ALT)) {
          pool.attackCooldown[index] += getNovelCyclePhaseOffsetMs(index)
        }
        const novelNextState = pool.state[index]
        if (isNovelTelegraphState(novelNextState) && !isNovelTelegraphState(novelPrevState)) cueEnemyTelegraphSfx(type, posX, posZ, playerX, playerZ)
        else if (isNovelAttackState(novelNextState) && !isNovelAttackState(novelPrevState)) cueEnemyAttackSfx(type, posX, posZ, playerX, playerZ)
        velocityX = novel.velocityX
        velocityZ = novel.velocityZ
        moving = novel.moving
        // 예고·공격·회복 중에는 시야차단 우회와 장애물 디투어가 확정 방향을 덮어쓰지 못하게 한다.
        // 접근 중(APPROACH)에는 기존 잡몹과 똑같이 우회·디투어를 받는다.
        preserveFacing = novel.state !== ENEMY_STATE_NOVEL_APPROACH
        if (novel.hasYaw) pool.yaw[index] = novel.yaw
        if (novel.damage > 0) {
          pool.hitCooldown[index] = ENEMY_CONTACT_COOLDOWN_MS
          pool.lastContactX[index] = playerX
          pool.lastContactZ[index] = playerZ
          this._emit(ENEMY_EVENT_CONTACT, pool, index, playerX, 0, playerZ, novel.damage, context.onContact)
        }
      } else if (isNovel2ImplementedTypeCode(type) || isVillageNovel2TypeCode(type) || isMarketNovel2TypeCode(type)) {
        const args = this._novel2Args ??= { playerX: 0, playerZ: 0, posX: 0, posZ: 0, distance: 0, nx: 0, nz: 0, speed: 0, deltaMs: 0 }
        args.playerX = playerX; args.playerZ = playerZ; args.posX = posX; args.posZ = posZ
        args.distance = distance; args.nx = nx; args.nz = nz
        args.speed = ENEMY_RUNTIME_SPEED[type]
        args.deltaMs = deltaMs
        const prevState = pool.state[index]
        const n2 = novel2.step(pool, index, args, this._novel2Result)
        if (pool.state[index] === N2_STATE_TELEGRAPH && prevState !== N2_STATE_TELEGRAPH) cueEnemyTelegraphSfx(type, posX, posZ, playerX, playerZ)
        velocityX = n2.velocityX
        velocityZ = n2.velocityZ
        moving = n2.moving
        preserveFacing = n2.preserveFacing
        novel2NoContact = n2.noContact
        if (n2.hasYaw) pool.yaw[index] = n2.yaw
      } else if (isCoinFleeType(type)) {
        resolveCoinMonsterVelocityInto(this._velocityScratch, pool, index, posX, posZ, playerX, playerZ, distance, nx, nz, halfX, halfZ, elapsedSec, type)
        velocityX = this._velocityScratch.x
        velocityZ = this._velocityScratch.z
        moving = velocityX !== 0 || velocityZ !== 0
      } else if (type === 5) {
        let state = pool.state[index] || ENEMY_STATE_CHASE
        if (state === ENEMY_STATE_CHASE && distance < E05_WARN_DISTANCE) {
          state = ENEMY_STATE_WARN
          pool.state[index] = state
          pool.stateTimer[index] = E05_WARN_MS
          cueEnemyTelegraphSfx(type, posX, posZ, playerX, playerZ)
        }
        if (state === ENEMY_STATE_WARN && pool.stateTimer[index] <= 0) {
          state = ENEMY_STATE_CHARGE
          pool.state[index] = state
          pool.stateTimer[index] = E05_CHARGE_MS
          pool.runDirX[index] = nx || nz ? nx : 1 // 기본 방향은 완전히 겹쳤을 때만(nx만 0 = 정확히 위·아래)
          pool.runDirZ[index] = nz
        }
        if (state === ENEMY_STATE_CHARGE && (distance <= contactDistance(type) || pool.stateTimer[index] <= 0)) {
          state = ENEMY_STATE_STUN
          pool.state[index] = state
          pool.stateTimer[index] = E05_STUN_MS
        }
        if (state === ENEMY_STATE_STUN && pool.stateTimer[index] <= 0) {
          state = ENEMY_STATE_CHASE
          pool.state[index] = state
        }
        if (state === ENEMY_STATE_CHASE) {
          velocityX = nx * ENEMY_RUNTIME_SPEED[type]
          velocityZ = nz * ENEMY_RUNTIME_SPEED[type]
          moving = true
        } else if (state === ENEMY_STATE_CHARGE) {
          velocityX = pool.runDirX[index] * 1.7
          velocityZ = pool.runDirZ[index] * 1.7
          moving = true
          scriptedMove = true
        }
      } else {
        if (pool.saleUntilSec[index] > 0) {
          const saleParams = getSaleCrowdWalkParams(context.stageId)
          const gx = pool.saleGoalX[index] - posX
          const gz = pool.saleGoalZ[index] - posZ
          const goalDistance = Math.hypot(gx, gz)
          saleHasShop = pool.saleShop[index] < saleParams.shopCount
          if (elapsedSec >= pool.saleUntilSec[index] || distance <= saleParams.chaseWithinUnits
            || !saleHasShop && goalDistance <= saleParams.chaseWithinUnits) {
            pool.saleShop[index] = -1
            pool.saleUntilSec[index] = 0
          } else {
            aimX = pool.saleGoalX[index]
            aimZ = pool.saleGoalZ[index]
            if (goalDistance > 1e-6) {
              const walk = ENEMY_RUNTIME_SPEED[type] * saleParams.speedMultiplier / goalDistance
              velocityX = gx * walk
              velocityZ = gz * walk
              moving = true
            }
            saleCrowdWalk = true
          }
        }
        if (saleCrowdWalk) {
          // 위에서 정했다(세일 판매처로 걷기).
        } else if (distance < contactDistance(type) && isMelee(type)) {
          velocityX = 0
          velocityZ = 0
        } else {
          velocityX = nx * ENEMY_RUNTIME_SPEED[type]
          velocityZ = nz * ENEMY_RUNTIME_SPEED[type]
          moving = true
        }
      }

      if ((type >= 17 && type <= 31 || isNovel2ExpansionTypeCode(type)) && pool.knockbackTimer[index] <= 0) {
        const a = this._expansionArgs ??= { deltaMs:0, playing:true, alive:true,gameKey:0,x:0,z:0,playerX:0,playerZ:0,hpRatio:1,blocked:false }
        a.deltaMs=deltaMs; a.playerX=playerX; a.playerZ=playerZ; a.blocked=!!sightBlocked?.[index]
        expansionAttack = stepExpansionPooledAttack(pool,index,a)
        if(expansionAttack.stop) { velocityX=expansionAttack.velocityX;velocityZ=expansionAttack.velocityZ;moving=velocityX!==0||velocityZ!==0;preserveFacing=true }
        if(expansionAttack.damage>0) this._emit(ENEMY_EVENT_CONTACT,pool,index,playerX,0,playerZ,expansionAttack.damage,context.onContact)
        // 2차 신규 좀비(E94/E97): 예고·판정 중에는 몸 접촉 피해도 끈다(예고 중 피해 0 불변식). 기존 확장 적은 그대로다.
        if(expansionAttack.stop && isNovel2ExpansionTypeCode(type)) novel2NoContact = true
      }
      // E103 커피 셔틀의 "카페인": 받은 일반 좀비의 이동만 ×1.35(5초). 마틸다·보스는 풀 밖, 치프·E08은 대상 선정에서 빠진다.
      // 일반 걸음에만 곱한다. 예고된 공격 이동(돌진·대시·런지·지휘·넉백)에 곱하면 그려진 예고선 너머까지 닿는다
      // (불변식: 공격은 예고 밖으로 나가지 않는다). 그런 경로는 전부 preserveFacing을 켜고, 예외인 E05 돌진은 scriptedMove다.
      const novel2SpeedMul = novel2.speedMultiplier(index)
      if (novel2SpeedMul !== 1 && !preserveFacing && !scriptedMove) {
        velocityX *= novel2SpeedMul
        velocityZ *= novel2SpeedMul
      }
      // 무기 둔화(학생용 랜턴·지우개 폭탄 영구 Lv10). 위와 같은 이유로 일반 걸음에만 곱한다. 보스·마틸다는 풀 밖이라 느려지지 않는다.
      if (pool.slowTimer[index] > 0) {
        pool.slowTimer[index] = Math.max(0, pool.slowTimer[index] - deltaMs)
        if (!preserveFacing && !scriptedMove) {
          velocityX *= WEAPON_SLOW_MULTIPLIER
          velocityZ *= WEAPON_SLOW_MULTIPLIER
        }
      }
      if (sightBlocked && sightBlocked[index] && !isScreenRunner(type) && !preserveFacing) {
        const side = ((index + generation) & 1) === 0 ? 1 : -1
        velocityX = -nz * side * ENEMY_RUNTIME_SPEED[type] * 0.55
        velocityZ = nx * side * ENEMY_RUNTIME_SPEED[type] * 0.55
        moving = true
      }

      if (!preserveFacing && pool.detourMs[index] > 0 && moving && (velocityX !== 0 || velocityZ !== 0)) {
        pool.detourMs[index] = Math.max(0, pool.detourMs[index] - deltaMs)
        const length = Math.hypot(velocityX, velocityZ) || 1
        const sign = pool.detourSign[index] || (((index + generation) & 1) === 0 ? 1 : -1)
        const speed = ENEMY_RUNTIME_SPEED[type]
        const originalX = velocityX
        const originalZ = velocityZ
        velocityX = -originalZ / length * speed * sign
        velocityZ = originalX / length * speed * sign
      }

      // 자리 고정(무리 밀어내기·이동·끼임 순간이동을 받지 않는다): 잠든 E91 미믹, 예고 중인 E92 머리.
      // 예고·돌진 중인 E92 머리(trainCharge)는 밀어내기만 받지 않고, 이동 뒤 도착점이 예고선 밖이면 돌진을 취소한다(아래).
      // 2026-11-17: E102 의자 회전 예고·E100 떡 웅크림도 자리 고정, E102 활주·표류도 선 안 이동(isLinePinned / isLineCharging).
      const pinned = type === E91_CODE && novel2.isDormant(index)
        || novel2.isLinePinned(pool, index)
      const trainCharge = !pinned && novel2.isLineCharging(pool, index)
      if (pinned) {
        velocityX = 0
        velocityZ = 0
        moving = false
      }
      // 인접 3x3 셀에서 최대 24명만 조사해 밀집 상태도 O(N²)로 악화되지 않게 한다.
      // E100 떡의 도약·매달림도 밀어내기를 받지 않는다(도약은 그려진 선 위, 매달림은 로사리 등의 정해진 자리).
      if (!pinned && !trainCharge && !novel2.ignoresCrowd(pool, index) && !this.grid.overflow[index]) {
        let neighbors = 0
        for (let cellZ = this.grid.cellZ[index] - 1; cellZ <= this.grid.cellZ[index] + 1 && neighbors < 24; cellZ += 1) {
          if (cellZ < 0 || cellZ >= this.grid.cellsZ) continue
          for (let cellX = this.grid.cellX[index] - 1; cellX <= this.grid.cellX[index] + 1 && neighbors < 24; cellX += 1) {
            if (cellX < 0 || cellX >= this.grid.cellsX) continue
            let other = this.grid.head[cellZ * ENEMY_GRID_MAX_AXIS + cellX]
            while (other >= 0 && neighbors < 24) {
              if (other !== index && pool.active[other]) {
                const dx = posX - pool.posX[other]
                const dz = posZ - pool.posZ[other]
                const distSq = dx * dx + dz * dz
                this.grid.comparisonCount += 1
                neighbors += 1
                // 장애물을 서로 반대쪽으로 돌던 둘은 밀지 않는다 — 모서리에서 마주치면 서로의 걸음을 지워 둘 다 1분 가까이 서 있었다(2026-12-23).
                // 가장자리 돌기가 없는 스테이지는 steerSign이 늘 0이라 예전 그대로다.
                if (distSq < 0.64 && pool.steerSign[index] * pool.steerSign[other] >= 0) {
                  if (distSq <= 1e-8) {
                    const side = index < other ? -1 : 1
                    velocityX += side * 0.68
                  } else {
                    const length = Math.sqrt(distSq)
                    const separation = (0.8 - length) * 0.85
                    velocityX += dx / length * separation
                    velocityZ += dz / length * separation
                  }
                }
              }
              other = this.grid.next[other]
            }
          }
        }
      }

      if (!preserveFacing && moving && (velocityX !== 0 || velocityZ !== 0)) pool.yaw[index] = Math.atan2(velocityX, velocityZ)
      pool.velX[index] = velocityX
      pool.velZ[index] = velocityZ
      let nextX = posX
      let nextZ = posZ
      let moveClear = false
      if (pinned) {
        // 자리 고정: 움직이지 않는다(아래 끼임 판정도 moving false라 건너뛴다).
        moveClear = true
      } else if (!ignoreObstacles && obstacleCount > 0 && obstacles) {
        const tangentSign = pool.detourSign[index] || (((index + generation) & 1) === 0 ? 1 : -1)
        moveClear = moveEnemyWithObstacleSlideInto(this._positionScratch, posX, posZ, velocityX, velocityZ, delta, radius,
          obstacles, obstacleCount, halfX, halfZ, allowOuterBounds, tangentSign)
        nextX = this._positionScratch.x
        nextZ = this._positionScratch.z
        if (obstacleSteer || pool.steerMs[index] > 0) {
          if (pool.steerMs[index] > 0) {
            pool.steerMs[index] = Math.max(0, pool.steerMs[index] - deltaMs)
            if (pool.steerMs[index] === 0) pool.steerSign[index] = 0
          }
          const speedSq = velocityX * velocityX + velocityZ * velocityZ
          if (this._positionScratch.blocked === 1 && moving && !preserveFacing && !scriptedMove && !trainCharge && speedSq > 1e-8) {
            // 곧은 이동(미끄러짐 포함)이 추격 방향으로 얼마나 나아갔나(1 = 막힘 없음).
            const progress = ((nextX - posX) * velocityX + (nextZ - posZ) * velocityZ) / (speedSq * delta)
            const committed = pool.steerSign[index] !== 0
            // 맞닿은 두 노점의 오목한 모서리: 한쪽 면을 따라 빠져나온 걸음을 미끄러짐이 바로 되돌리면(직전 돌기 걸음과 반대 방향) 진척이
            // 커 보여도 풀지 않는다 — 풀면 한 걸음 나갔다 되돌아오기를 끝없이 반복한다(2026-12-22, ea2·wa3 사이에서 실측).
            const undoesSteer = committed && (nextX - posX) * pool.steerStepX[index] + (nextZ - posZ) * pool.steerStepZ[index] < 0
            pool.steerStepX[index] = pool.steerStepZ[index] = 0
            if (undoesSteer || progress < (committed ? OBSTACLE_STEER_RELEASE_PROGRESS : OBSTACLE_STEER_TRIGGER_PROGRESS)) {
              const speed = Math.sqrt(speedSq)
              const blockerIndex = findEnemyObstacleIndex(posX + velocityX * delta, posZ + velocityZ * delta, radius, obstacles, obstacleCount)
              // 제 노점(목표 점을 품은 장애물)에 닿은 세일 손님은 돌지 않고 민다.
              const stallIndex = saleCrowdWalk && saleHasShop ? findEnemyObstacleIndex(aimX, aimZ, 0, obstacles, obstacleCount) : -1
              if (blockerIndex >= 0 && !(stallIndex >= 0 && touchesEnemyObstacle(obstacles[stallIndex], posX + velocityX * delta, posZ + velocityZ * delta, radius))) {
                const steerDir = this._steerScratch
                const paritySign = ((index + generation) & 1) === 0 ? 1 : -1
                let side = resolveObstacleSteerDirectionInto(steerDir, posX, posZ, velocityX / speed, velocityZ / speed, aimX, aimZ, radius,
                  obstacles[blockerIndex], obstacles, obstacleCount, halfX, halfZ, allowOuterBounds, pool.steerSign[index], paritySign)
                const steerScratch = this._steerMoveScratch
                let steerClear = moveEnemyWithObstacleSlideInto(steerScratch, posX, posZ, steerDir.x * speed, steerDir.z * speed, delta, radius,
                  obstacles, obstacleCount, halfX, halfZ, allowOuterBounds, side)
                let steerMovedX = steerScratch.x - posX
                let steerMovedZ = steerScratch.z - posZ
                if (steerClear && steerScratch.blocked === 1
                  && steerMovedX * steerDir.x + steerMovedZ * steerDir.z < OBSTACLE_STEER_TRIGGER_PROGRESS * speed * delta) {
                  // 면을 따라가다 옆 장애물에 막혔다(살짝 돌아간 노점이 맞닿은 모서리) → 이번엔 그 장애물의 면을 같은 쪽으로 따라간다.
                  const nextBlocker = findEnemyObstacleIndex(posX + steerDir.x * speed * delta, posZ + steerDir.z * speed * delta, radius, obstacles, obstacleCount)
                  if (nextBlocker >= 0 && nextBlocker !== blockerIndex) {
                    resolveObstacleSteerDirectionInto(steerDir, posX, posZ, velocityX / speed, velocityZ / speed, aimX, aimZ, radius,
                      obstacles[nextBlocker], obstacles, obstacleCount, halfX, halfZ, allowOuterBounds, side, paritySign)
                    steerClear = moveEnemyWithObstacleSlideInto(steerScratch, posX, posZ, steerDir.x * speed, steerDir.z * speed, delta, radius,
                      obstacles, obstacleCount, halfX, halfZ, allowOuterBounds, side)
                    steerMovedX = steerScratch.x - posX
                    steerMovedZ = steerScratch.z - posZ
                  }
                }
                if (steerMovedX * steerMovedX + steerMovedZ * steerMovedZ < ENEMY_STUCK_MOVE_EPSILON_SQ) {
                  // 고른 쪽이 막혔다(맵 끝·다른 장애물) → 반대쪽으로 바꿔 한 번 더.
                  side = -side
                  steerDir.x = -steerDir.x
                  steerDir.z = -steerDir.z
                  steerClear = moveEnemyWithObstacleSlideInto(steerScratch, posX, posZ, steerDir.x * speed, steerDir.z * speed, delta, radius,
                    obstacles, obstacleCount, halfX, halfZ, allowOuterBounds, side)
                  steerMovedX = steerScratch.x - posX
                  steerMovedZ = steerScratch.z - posZ
                }
                if (steerMovedX * steerMovedX + steerMovedZ * steerMovedZ >= ENEMY_STUCK_MOVE_EPSILON_SQ) {
                  pool.steerSign[index] = side
                  pool.steerMs[index] = OBSTACLE_STEER_COMMIT_MS
                  pool.steerStepX[index] = steerMovedX
                  pool.steerStepZ[index] = steerMovedZ
                  moveClear = steerClear
                  nextX = steerScratch.x
                  nextZ = steerScratch.z
                  pool.velX[index] = steerDir.x * speed
                  pool.velZ[index] = steerDir.z * speed
                  if (!preserveFacing) pool.yaw[index] = Math.atan2(steerDir.x, steerDir.z)
                }
              }
            }
          }
        }
      } else {
        clampEnemyPosition(posX + velocityX * delta, posZ + velocityZ * delta, radius, halfX, halfZ, allowOuterBounds, this._positionScratch)
        nextX = this._positionScratch.x
        nextZ = this._positionScratch.z
      }
      if (trainCharge) {
        // E92 돌진: 장애물 미끄러짐·벽 클램프가 경로를 바꿨거나 도착점이 그려진 예고선 밖이면 이번 프레임 이동을 버리고 돌진을 취소한다.
        // 같은 프레임 안에서 판정하므로 머리 접촉 판정(0.4u)이 폭 1.1u 선 밖으로 나가지 않는다. 끼임 순간이동도 없다.
        const deviation = Math.hypot(nextX - (posX + velocityX * delta), nextZ - (posZ + velocityZ * delta))
        if (deviation > 1e-3 || !novel2.lineChargeKeepsLine(pool, index, nextX, nextZ)) {
          nextX = posX
          nextZ = posZ
          novel2.cancelLineCharge(pool, index)
        }
        pool.stuckMs[index] = 0
        pool.detourMs[index] = 0
      }
      const movedX = nextX - posX
      const movedZ = nextZ - posZ
      const overlapAfterMove = !ignoreObstacles && obstacleCount > 0 && obstacles
        && !moveClear && collidesEnemyObstacle(nextX, nextZ, radius, obstacles, obstacleCount)
      if (!trainCharge && moving && (velocityX !== 0 || velocityZ !== 0) && (movedX * movedX + movedZ * movedZ < ENEMY_STUCK_MOVE_EPSILON_SQ || overlapAfterMove)) {
        pool.stuckMs[index] += deltaMs
        if (pool.stuckMs[index] >= ENEMY_STUCK_DETOUR_MS) {
          pool.detourSign[index] = ((index + generation) & 1) === 0 ? 1 : -1
          pool.detourMs[index] = 420
        }
        if (pool.stuckMs[index] >= ENEMY_STUCK_RECOVERY_MS) {
          const enclosed = isEnclosedByObstacles(posX, posZ, radius, obstacles, obstacleCount, halfX, halfZ, allowOuterBounds)
          if (!enclosed && pool.stuckMs[index] < ENEMY_STUCK_RECOVERY_MS * 3) {
            // 소품 모서리나 무리에 몰려 선 몸: 위 가장자리 돌기를 이 몸에만 잠깐 켜서 걸어 나오게 한다(모든 스테이지).
            // 예전엔 바로 아래 순간이동이 로사리 눈앞의 좀비를 맵 왼쪽 위 구석으로 보냈다(2026-12-25, 스4 한 판에 15마리).
            pool.steerMs[index] = OBSTACLE_STEER_COMMIT_MS
            pool.detourMs[index] = 0
            // 그래도 3.6초를 못 나오면(맵 구석, 소품과 무리 사이) 바로 옆 빈 곳으로 한 걸음 옮긴다. 영영 낀 채로 두지 않는다.
          } else if (findNearestFreeEnemyPositionInto(this._positionScratch, posX, posZ, radius,
            obstacles, obstacleCount, halfX, halfZ, allowOuterBounds, radius * 2 + 0.18, enclosed)) {
            nextX = this._positionScratch.x
            nextZ = this._positionScratch.z
            pool.stuckMs[index] = 0
            pool.detourMs[index] = 0
          }
        }
      } else if (!overlapAfterMove) {
        pool.stuckMs[index] = 0
        pool.detourMs[index] = 0
        pool.detourSign[index] = 0
        pool.lastSafeX[index] = nextX
        pool.lastSafeZ[index] = nextZ
      }
      if (pool.posX[index] !== nextX || pool.posZ[index] !== nextZ) spatialChanged = true
      pool.posX[index] = nextX
      pool.posZ[index] = nextZ

      if (isScreenRunner(type) && (Math.abs(nextX) > halfX + 6 || Math.abs(nextZ) > halfZ + 6)) {
        this._despawn(pool, index, ENEMY_EVENT_DESPAWN, 0, context.onDespawn)
        continue
      }
      // 3차 치프: 넉백으로 행동 걸음을 건너뛴 프레임에도 예고(8)·E98 흡입(9)·E101 용지 걸림(4) 중에는 몸 접촉 피해 0(예고 중 피해 0 불변식).
      if ((type === E98_CODE || type === E101_CODE || type === E104_CODE || type === E112_CODE) && (pool.state[index] === N2_STATE_TELEGRAPH
        || type === E98_CODE && pool.state[index] === N2_STATE_ATTACK || type === E101_CODE && (pool.state[index] === N2_STATE_STUN || pool.state[index] === N2_STATE_ATTACK))) novel2NoContact = true
      // 3차 둘째 묶음(E100 떡·E102 의자·E106 기마전): 예고·매달림·말 위 기수·기절 중 몸 접촉 0(lib/novelZombie2Behavior.js forcesNoContact).
      if (novel2.forcesNoContact(pool, index)) novel2NoContact = true
      if (isMelee(type) && !expansionAttack?.noContact && !novel2NoContact && distance <= contactDistance(type) && pool.hitCooldown[index] <= 0) {
        pool.hitCooldown[index] = ENEMY_CONTACT_COOLDOWN_MS
        pool.lastContactX[index] = playerX
        pool.lastContactZ[index] = playerZ
        this._emit(ENEMY_EVENT_CONTACT, pool, index, playerX, 0, playerZ, ENEMY_RUNTIME_DAMAGE[type], context.onContact)
      }
    }
    if (spatialChanged) pool.markSpatialChanged()
    if (groanDue) {
      if (groanBestDistance < Infinity) cueAmbientGroanSfx(groanX, groanZ, playerX, playerZ)
      else deferAmbientGroan()
    }
    const comparisonCount = this.grid.comparisonCount
    this.grid.rebuild(pool, gridHalfX, gridHalfZ)
    this.grid.comparisonCount = comparisonCount
    return true
  }

  applyHit(pool, handle, damage, knockbackX = 0, knockbackZ = 0, knockbackMs = 0) {
    if (!pool || !pool.isHandleAlive(handle)) return false
    return this.applyHitIndex(pool, handle.index, handle.generation, damage, knockbackX, knockbackZ, knockbackMs)
  }

  applyHitIndex(pool, index, generation, damage, knockbackX = 0, knockbackZ = 0, knockbackMs = 0) {
    if (!pool || !pool.isIndexGenerationAlive(index, generation) || !isStorableFloat(damage) || damage < 0
      || !isStorableFloat(knockbackX) || !isStorableFloat(knockbackZ) || !isStorableFloat(knockbackMs) || knockbackMs < 0) return false
    pool.hp[index] = Math.max(0, pool.hp[index] - damage)
    // E101 복사기 "용지 걸림"(4초 안 최대 HP 20% → 2.5초 경직). 피해 배율은 없다(보상 판정과 어긋나지 않게).
    if (pool.type[index] === E101_CODE) this._novel2.noteCopierDamage(pool, index, damage)
    if (pool.hitFlashTimer[index] === 0) pool.hitFlashTimer[index] = 90
    pool.knockbackX[index] = knockbackX
    pool.knockbackZ[index] = knockbackZ
    pool.knockbackTimer[index] = knockbackMs
    if (pool.hp[index] > 0) return true
    // 신규 좀비 사망 개그(소품·몸개그 한 겹). 사망 발성 랜덤 풀은 호출측(Enemies.jsx)이 그대로 낸다.
    cueEnemyDeathSfx(pool.type[index], pool.posX[index], pool.posZ[index], this._prevPlayerX, this._prevPlayerZ)
    // E99 압력밥솥: 죽은 자리에 1.2초 예고 뒤 r 1.4u 폭발(플레이어만, 피해 12). 상한·탈출 인증 실패면 무해한 김(무동작).
    if (pool.type[index] === E99_CODE) this._novel2.queueDeathBurst(pool.posX[index], pool.posZ[index])
    // E90 숙제 걷기 당번: 주운 책 전부 + 보너스 1권을 그 자리에 떨어뜨린다(필드가 drainThiefLoot로 가져간다).
    if (pool.type[index] === E90_CODE) this._novel2.queueThiefLoot(pool, index)
    // E98 대식가: 먹은 잡몹의 XP를 한 권씩 그 자리에 떨어뜨린다(같은 drainThiefLoot 경로).
    if (pool.type[index] === E98_CODE) this._novel2.queueEaterLoot(pool, index)
    this._despawn(pool, index, ENEMY_EVENT_DEATH, damage, null)
    return true
  }
}

export function createEnemySimulationRuntime() {
  return new EnemySimulationRuntime()
}

const defaultEnemySimulationRuntime = new EnemySimulationRuntime()

export function resetDefaultEnemySimulationRuntime() {
  defaultEnemySimulationRuntime.reset()
}

export function stepEnemySimulation(pool, context, runtime) {
  return (runtime || defaultEnemySimulationRuntime).step(pool, context)
}
