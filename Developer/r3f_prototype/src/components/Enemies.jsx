import { useRef, useCallback, useState, useEffect } from 'react'
import { useGameStore } from '../store/useGameStore.js'
import { emitSfx } from '../lib/sfxEvents.js'
import { usePlayingFrame } from '../lib/usePlayingFrame.js'
import { playerPos, playerFacing, screenBounds, enemyBodies, enemyPool, enemySimulationRuntime, enemyProjectilePool, enemySightBlocked, enemyHandleScratch, projectileZombieShotPool, playerSlow, playerImpulse } from '../lib/refs.js'
import Enemy, { ENEMY_SIZE_MULTIPLIER, ENEMY_STATS } from './Enemy.jsx'
import { EXPANSION_STAGES, EXPANSION_ENEMIES, EXPANSION_BOSSES, isExpansionStage, isExpansionEnemy, isExpansionBoss, getStageContactDamageMultiplier } from '../lib/expansionContent.js'
import { QUEUED_SPAWN_MIN_PLAYER_DISTANCE, SALE_CROWD_DOOR_MARKER_RADIUS, SALE_CROWD_DOOR_WARNING_MS, SALE_CROWD_FORMATION, bossSummonSaleTag, buildSaleCrowdSpawns, scheduleSaleCrowdDoorWarning, expansionEdgeSpawnPosition, isInsideExpandedScreenRect, leftBehindMovePosition, expansionSpawnPosition, expansionRowPositions, expansionShopDoorPositions, expansionTrackLanePositions, refreshQueuedExpansionSpawn, shouldStaggerExpansionBurst, scheduleStaggeredBurst, takeDueStaggered } from '../lib/expansionSpawns.js'
import EnemyDeathCollapse from './EnemyDeathCollapse.jsx'
import EnemyDeathCollapseLayer, { spawnPooledDeathCollapse } from './EnemyDeathCollapseLayer.jsx'
import { ZOMBIE_PALETTE } from './ZombieMesh.jsx'
import { crowdPalette } from '../lib/crowdPalette.js'
import { purifiedStudentPool, spawnPurifiedStudent } from '../lib/purifiedStudentPool.js'
import { GoldCoinLayer, spawnPooledGoldCoin } from './GoldCoin.jsx'
import { XpTextbookLayer } from './XpTextbook.jsx'
import DancingDogeEvent from './DancingDogeEvent.jsx'
import TreasureChest from './TreasureChest.jsx'
import { emitRztLunchFoodDrop } from './LunchItems.jsx'
import { ENEMY_PROJECTILE_DAMAGE_SOURCE, ZOMBIE_CONTACT_DAMAGE_SOURCE } from '../lib/outfitCatalog.js'
const POOLED_CONTACT_DAMAGE_OPTIONS = Object.freeze({ source: ZOMBIE_CONTACT_DAMAGE_SOURCE })
import { PLAYER_MESH_WORLD_HEIGHT } from '../lib/characterVisualScale.js'
import { getE04IntroSec } from '../lib/stage2ProjectileRules.js'
import { getStageBounds, getStageConfig } from '../lib/stageConfig.js'
import { STAGE5_CALL_STAGE_ID, addStage5CallLanePulse, clearStage5CallLanePulseBuffer, createStage5CallLanePulseBuffer, createStage5CallLanePulses, getStage5CallLaneVisual, laneIndexForX, stage5CallLanePulseOffset } from '../lib/stage5CallLane.js'
import { getStage5CallLaneState, publishStage5CallLaneState, resetStage5CallLaneState } from '../lib/stage5CallLaneRuntime.js'
import { drainBossSummonInto, pushBossSummon, resetBossSummonQueue } from '../lib/bossSummonQueue.js'
import { b10SummonRingPositions } from '../lib/stage5ViceBoss.js'
import { setExpansionPlayerHpReader } from '../lib/bossSpecials.js'
import { marketShutterObstacles } from '../lib/marketShutter.js'
import { STAGE6_SFX } from '../lib/stage6AssemblySpeech.js'
import { isRangedPropBlockStage } from '../lib/stageRangedBlockers.js'
import { subscribeShopTextbookDrops } from '../lib/stageShops.js'
import { GAME_CAMERA_EDGE_INSET_FRACTION, getGameplayGroundReach } from '../lib/gameCameraFraming.js'
import { dogeEscapeDirection } from '../lib/dogeEscape.js'
import { stageHasDancingDoge } from '../lib/stageRunProfile.js'
import { getDefaultWavePhases } from '../lib/waveTimelines.js'
import { RUN_ZOMBIE_CREW_FORMATION, STAGE2_GUARD_CHASE_FORMATION, STAGE5_CALL_LANE_FORMATION, shouldRetryRewardBurst, getBurstEventsForStage, getRuntimeBurstEventsForStage, getRuntimeSpawnEventsForStage, isBossType, isRepeatingBurstEvent, postExitRepeatWaveIndex, postExitWaveCount, repeatingBurstSecAtTick, repeatingBurstTickAt } from '../lib/burstEvents.js'
import { deathSfxId } from '../lib/enemyDeathSfx.js'
import { enemyTypeToCode, enemyTypeFromCode, createEnemyEntityPool, MAX_ENEMIES } from '../lib/enemyEntityPool.js'
import { ENEMY_EVENT_CONTACT, ENEMY_EVENT_RANGED_FIRE, ENEMY_EVENT_DEATH, ENEMY_EVENT_DESPAWN, ENEMY_EVENT_ERROR, ENEMY_EVENT_PROJECTILE_ZOMBIE_FIRE, ENEMY_EVENT_PROJECTILE_ZOMBIE_TELEGRAPH, collidesEnemyObstacle, createEnemySimulationRuntime } from '../lib/enemySimulation.js'
import { createEnemyProjectilePool, MAX_ENEMY_PROJECTILES } from '../lib/enemyProjectilePool.js'
import { isNovelZombieType } from '../lib/novelZombieBehavior.js'
import { NOVEL2_DROP_BONUS, isNovel2AbsoluteHp, isNovel2ImplementedTypeCode } from '../lib/novelZombie2Content.js'
// Stage 7 마을 좀비 E107~E112(2026-11-29, 절대 HP · E110 드롭 보너스). E107~E109는 isProjectileZombieType, E110~E112는 아래 풀 판정.
import { VILLAGE_DROP_BONUS, isVillageAbsoluteHp, isVillageNovel2TypeCode } from '../lib/villageZombieContent.js'
import { MARKET_DROP_BONUS, isMarketAbsoluteHp, isMarketTypeCode } from '../lib/marketZombieContent.js'
import { cueNovel2Transitions } from '../lib/novelZombie2Sfx.js'
import { cueStage6Programme } from '../lib/stage6ProgrammeSfx.js'
import { CHIEF_ELITE_BONUS, admitChiefSpawn, createChiefDebutLedger } from '../lib/stageChiefContent.js'
import { scaleKillTextbookXp } from '../lib/stageXpBonus.js'
import { hasProjectileZombieSplit, isProjectileZombieType, spawnProjectileZombieTelegraphDecal, spawnProjectileZombieVolley } from '../lib/projectileZombieBehavior.js'
import { SHOT_KIND, applyPlayerSlow } from '../lib/projectileZombieShotPool.js'
import { VFX_BURST, resolveWeaponHitBurst, spawnVfxBurst } from '../lib/vfxBursts.js'
import { emitDamageNumber, DAMAGE_NUMBER_COLORS } from '../lib/damageNumbers.js'
import { resolveCriticalHitInto } from '../lib/criticalHits.js'
import { emitCriticalHitScreenShake, emitEnemyHitScreenShake } from '../lib/criticalScreenShake.js'
import { createEnemyCriticalHitBurstEvent, createEnemyHitSparkEvent, spawnEnemyHitVfx, COMMON_ENEMY_HIT_KNOCKBACK } from '../lib/enemyHitVfx.js'
import { resolveCollapseIntensity } from '../lib/enemyDeathCollapse.js'
import { isPlayerWeaponSightBlocked } from '../lib/weaponTargeting.js'
import { logKill } from '../lib/playtestLogger.js'
import { getStageObjectSightObstacles, isStageObjectEnemyTrackingBlocked } from './StageObjects/stageObjectColliders.js'
import { createEnemyHitEventQueue } from '../lib/enemyHitEventQueue.js'
import { getRuntimeElapsedMs, setRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { createRosterRotation, noteRosterRotationSpawn, pickRosterRotationType, pickRosterTankType } from '../lib/stageRosterRotation.js'
import { createWaveComposer, hasWaveStandard, noteWaveSpawn, pickWaveFillType, pickWaveType } from '../lib/waveComposition.js'
import { advanceMatildaEntryGrace, canSpawnMatildaEntry, cancelMatildaEntryGrace, createMatildaEntryGrace } from '../lib/matildaEntryGrace.js'
import { matildaHpFromWeapons } from '../lib/playerDpsEstimate.js'
import { getPooledEnemyRenderTier, shouldRefreshEnemySight } from './PooledEnemyVisuals.js'
import {
  createPooledEnemySpawnDrainQueue,
  drainPooledEnemySpawnQueue,
  enqueuePooledEnemySpawn,
  resetPooledEnemySpawnDrainQueue,
} from '../lib/pooledEnemySpawnDrain.js'
import { recordZombieEncounter } from '../lib/zombieEncyclopedia.js'
import { announceWaveSpecialSpawn } from '../lib/waveDebutNotice.js'
import { ROAD_ZOMBIE_TYPE_CODE } from '../lib/roadZombieRoster.js'
// 크리스마스 한정 산타 좀비 XSG·XSL(2026-11-24, ~12-25 로컬). 기간·무대·스폰 초·수치 정본은 lib/santaEvent.js.
import { SANTA_GIFT_TYPE, SANTA_GIFT_TYPE_CODE, SANTA_KILL_BONUS, SANTA_SLEIGH_TYPE, SANTA_SLEIGH_TYPE_CODE, getSantaRuntimeEvents, isSantaEvent, isSantaType, rollKillButtonDrop, santaKillBonus } from '../lib/santaEvent.js'
import { KNOCK_FLIGHT_DEATH_STYLE, knockFlightDeathPool, spawnKnockFlightDeath } from '../lib/knockFlightDeath.js'
import { LOW_DENSITY_ENEMY_THRESHOLD } from '../lib/spawnCatchUp.js'
import { SCREEN_FILL, advanceScreenFill, createScreenFillState, isExtraSpawnPaused, firstRowSec, resetScreenFillState, screenFillConfig, takeLeftBehindMoves } from '../lib/screenFill.js'
import { announceExtraPack, resetExtraPackNotice } from '../lib/extraPackNotice.js'
import { createDominanceSwarmSpawnPlan, createDominanceSwarmState, evaluateDominanceSwarm, hasRecentKills, recordDominanceSwarmSpawn, recordEmptyField, recordEnemyKill, recordPlayerDamage, resetDominanceSwarmState } from '../lib/dominanceSwarmRespawn.js'
// 테스트 페이지(샌드박스 판 전용, 2026-12-12 P1): N초부터 시작·건너뛰기·빈 경기장·소환 요청. 일반 판은 isQaSandboxRunActive() 한 번만 본다.
import { isQaSandboxRunActive } from '../lib/qaSandbox.js'
import { drainQaSpawns, isQaArenaEmpty, takeQaSkipSec, takeQaStartSec } from '../lib/qaTestBridge.js'
import { QA_ARENA_EMPTY_SEC, dispatchQaSpawn, seedQaStartAt } from '../lib/qaStartAtSeed.js'
import { spawnProjectileZombieLineup } from '../lib/projectileZombieLineup.js'

// S5~S7 보스 특수기 피해 = 지금 HP의 %(lib/bossSpecials.js). 확장 공격 런타임은 스토어를 import하지 못해(순환) 여기서 HP 읽기를 등록한다.
setExpansionPlayerHpReader(() => useGameStore.getState().player?.hp)

// 황금 코인 시계 드랍: 4분에 약 10개 → 20–28s 무작위 간격 (5분 기준 ×0.8)
const GOLD_INTERVAL_MIN_MS = 20_000
const GOLD_INTERVAL_MAX_MS = 28_000
const GOLD_VISIBLE_RADIUS = 10  // 플레이어 기준 이 거리 내 적에서 드랍 시도
export const TEXTBOOK_DROP_RATE = 0.30  // 일반 적 사망 시 교과서 드랍 확률
// 초반 2분은 교과서 드랍 확률이 2배다(2026-08-24 사용자 지시). 첫 레벨업까지의 공백을
// 좁히는 것이 목적이라, 부스트가 끝나는 시각은 XP 곡선이 아니라 이 상수 하나가 정한다.
export const TEXTBOOK_EARLY_BOOST_UNTIL_SEC = 120
export const TEXTBOOK_EARLY_BOOST_MULTIPLIER = 2

// 경과 시간에 따른 실효 드랍 확률. 부스트 구간이라도 1.0을 넘지 않게 잘라낸다.
export function getTextbookDropRate(elapsedSec = Infinity) {
  const boosted = Number.isFinite(elapsedSec) && elapsedSec < TEXTBOOK_EARLY_BOOST_UNTIL_SEC
  return Math.min(1, TEXTBOOK_DROP_RATE * (boosted ? TEXTBOOK_EARLY_BOOST_MULTIPLIER : 1))
}
const MISSION_SPECIAL_SURVIVAL_TYPES = new Set(['E03', 'RZT', 'RZG', 'RZL', 'RZC'])

function recordMissionBurstSpawns(store, entries, stageId, spawnSec) {
  const seenTypes = new Set()
  for (const entry of entries) {
    if (!MISSION_SPECIAL_SURVIVAL_TYPES.has(entry.type) || seenTypes.has(entry.type)) continue
    seenTypes.add(entry.type)
    store.recordMissionSpecialEnemySpawn?.({
      enemyType: entry.type,
      stageId,
      gameKey: store.gameKey,
      spawnSec,
    })
  }
}

// 보스/엘리트 사망 시 추가 보너스 (기획서 §3-3)
export const ELITE_BONUS = {
  ...Object.fromEntries(Object.values(EXPANSION_BOSSES).map(b => [b.id, {textbook:b.textbooks,textbookXp:b.textbookXp,gold:b.gold}])),
  E06: { textbook: 1, gold: 1 },
  // E08 코인 몬스터는 일반 확률 드롭 대신 코인 10개를 확정 산포한다.
  E08: { textbook: 0, gold: 10 },
  // 크리스마스 한정 산타 좀비(XSG 선물보따리·XSL 썰매): 코인이 나왔을 때의 행(골드 1). 처치마다 코인 1 또는 단추 1
  // 중 하나만 — 실제 분기는 아래 두 처치 경로의 rollKillButtonDrop/santaKillBonus(Terry 2026-11-29).
  [SANTA_GIFT_TYPE]: SANTA_KILL_BONUS,
  [SANTA_SLEIGH_TYPE]: SANTA_KILL_BONUS,
  B01: { textbook: 3, textbookXp: 40, gold: 5 },
  B02: { textbook: 3, textbookXp: 40, gold: 5 },
  B03: { textbook: 3, textbookXp: 40, gold: 5 },
  // B04는 최종 보스인데도 이 표에서 빠져 있어 처치 보상이 0이었다.
  // 정본: Planner/permanent_upgrade_expansion_design_2026-07-26.md §5-1 — B01~B03과 동일 수치.
  B04: { textbook: 3, textbookXp: 40, gold: 5 },
  // B10 교감 좀비(Stage 5, 2026-11-08). 확장 DATA.bosses 밖이라 위 확장 행에서 빠진다 — B01~B04와 같은 보스 공통 보상.
  B10: { textbook: 3, textbookXp: 40, gold: 5 },
  // 치프(정예) 계층 — E89 반장 등. 교과서 2권 × 45XP + 골드 2(lib/stageChiefContent.js). 두 몸 치프(E95)는 몸마다 절반.
  ...CHIEF_ELITE_BONUS,
  // 2차 신규 일반 종의 확정 드롭 — E91 교과서 미믹: 진짜 교과서 2권(값 = 자기 xp, 골드 없음).
  ...NOVEL2_DROP_BONUS,
  // Stage 7 E110 택배 상자: 교과서 1권 더(값 = 자기 xp, 골드 없음).
  ...VILLAGE_DROP_BONUS,
  // Stage 8 E117 쌀가마: 교과서 1권 더(값 = 자기 xp, 골드 없음).
  ...MARKET_DROP_BONUS,
}

export function getEliteBonusTextbookXp(type, fallbackXp) {
  const bonus = ELITE_BONUS[type]
  if (!bonus) return fallbackXp
  return bonus.textbookXp ?? fallbackXp
}

// 처치 교과서 한 권의 값(2026-12-12 스4~8 재조정). 스4~8·레벨 10 미만이면 종별 기본값에 스테이지 보너스를 곱한다
// (lib/stageXpBonus.js). 보스·치프처럼 textbookXp가 고정된 책은 그 값 그대로 — 보너스는 기본값(fallback)에만 붙는다.
export function getKillTextbookXp(type, xp, stageId, level) {
  return getEliteBonusTextbookXp(type, scaleKillTextbookXp(xp, stageId, level))
}

// 투사체 좀비 분열(E66) 본체의 처치 경험치: 절반을 내림한다. gainXp가 소수를 carry로 넘기게 된 뒤에도
// 스1~3 학습 0 플레이어의 경험치가 예전(gainXp가 2.5를 2로 내림)과 똑같도록 여기서 내린다.
export function projectileSplitHostXp(slotXp) {
  return Math.floor(slotXp * 0.5)
}

// 확장 적(E19~)의 textbookChance는 기본 드랍률(0.30)을 대신하는 값이다. 초반 2분 ×2 부스트(2026-08-24 사용자 지시,
// 전 스테이지 공통)는 그 위에 똑같이 얹는다 — 예전에는 확장 적만 부스트를 건너뛰어 Stage 6 오프닝 XP가 절반이었다.
export function shouldDropTextbook(dropData, roll = Math.random(), elapsedSec = Infinity) {
  const expansionChance = EXPANSION_ENEMIES[dropData?.type]?.textbookChance
  const rate = Number.isFinite(expansionChance)
    ? Math.min(1, expansionChance * (getTextbookDropRate(elapsedSec) / TEXTBOOK_DROP_RATE))
    : getTextbookDropRate(elapsedSec)
  return (dropData?.xp ?? 0) > 0 && roll < rate
}

// 부서짐 뒤 '정화된 학생' 연출(순수 시각). 일반 좀비 전원(신규 15종 포함)이 이 한 함수를 거친다.
// 보스(B01~B09)와 마틸다는 자체 사망 연출을 유지한다. 풀이 포화이거나 프레임이 느리면 건너뛴다.
export function emitPurifiedStudentForDeath(dropData, pool = purifiedStudentPool) {
  if (!dropData?.pos || dropData.isMatilda || !dropData.type || isBossType(dropData.type)) return -1
  return spawnPurifiedStudent(pool, dropData.pos[0], dropData.pos[1], dropData.pos[2], dropData.visualScale, crowdPalette(dropData.type, ZOMBIE_PALETTE[dropData.type] ?? ZOMBIE_PALETTE.E01))
}

export function createDeathCollapseEntry(id, dropData) {
  return {
    id,
    type: dropData.type,
    position: dropData.pos,
    visualScale: dropData.visualScale,
    intensity: dropData.intensity,
    styleOverride: dropData.styleOverride,
  }
}

const nextGoldInterval = () =>
  GOLD_INTERVAL_MIN_MS + Math.random() * (GOLD_INTERVAL_MAX_MS - GOLD_INTERVAL_MIN_MS)

function pickGoldDropPos(bounds) {
  const live = []
  const rSq = GOLD_VISIBLE_RADIUS * GOLD_VISIBLE_RADIUS
  for (const rb of enemyBodies.values()) {
    if (!rb || rb._enemyDead) continue
    // Deliberately NOT isEnemyHitLive: that also demands _enemyHit, which would
    // narrow the gold-drop candidate set and change reward pacing. Only the
    // freed-handle case needs blocking here — touching one panics wasm and
    // poisons the physics world for the rest of the run.
    if (typeof rb.isValid === 'function' && !rb.isValid()) continue
    const t = rb.translation()
    const dx = t.x - playerPos.x
    const dz = t.z - playerPos.z
    if (dx * dx + dz * dz <= rSq) {
      live.push(t)
      if (live.length >= 8) break
    }
  }
  if (live.length > 0) {
    const t = live[Math.floor(Math.random() * live.length)]
    return [t.x, t.y, t.z]
  }
  // 폴백: 플레이어 주변 3.0–6.0 링 (맵 경계 안으로 클램프)
  const ang = Math.random() * Math.PI * 2
  const r = 3.0 + Math.random() * 3.0
  const [x, z] = clampToBounds(playerPos.x + Math.sin(ang) * r, playerPos.z + Math.cos(ang) * r, bounds)
  return [x, 0.13, z]
}

// 스폰 위치
const BASE_COL_Y = 0.24
// 좀비는 카메라 가시 범위(가까운쪽 +z reach ≈ 7.2가 가장 빡빡) 안에서 스폰해
// 플레이어가 화면 안에서 '펑' 리빌 연출을 보게 한다. 근접 스폰 데미지는 기존
// reveal delay(리지드바디 등록 지연)로 완화되므로 추가 무적 로직은 두지 않는다.
const SPAWN_MIN_RADIUS = 4.0
const SPAWN_MAX_RADIUS = 6.5
const RANGED_SPAWN_MIN_RADIUS = 5.5
const RANGED_SPAWN_MAX_RADIUS = 7.5
const SPAWN_CANDIDATE_TRIES = 24
const SPAWN_BATCH_MIN_GAP = 1.2
const SPAWN_LINE_TOLERANCE = 0.45
const SPAWN_FALLBACK_OFFSETS = [
  [1.2, 0],
  [-1.2, 0],
  [0, 1.2],
  [0, -1.2],
  [1.2, 1.2],
  [-1.2, 1.2],
  [1.2, -1.2],
  [-1.2, -1.2],
]
// 스폰은 플레이어 기준 링이라 좁은 맵에서 벽 밖으로 나갈 수 있다 → 맵 경계 안쪽으로 클램프해 적이 벽에 끼지 않게 한다.
const SPAWN_INSET = 1.5

function clampToBounds(x, z, bounds) {
  const limX = bounds.halfX - SPAWN_INSET
  const limZ = bounds.halfZ - SPAWN_INSET
  return [
    Math.min(limX, Math.max(-limX, x)),
    Math.min(limZ, Math.max(-limZ, z)),
  ]
}

function isInsideSpawnBounds(x, z, bounds) {
  const limX = bounds.halfX - SPAWN_INSET
  const limZ = bounds.halfZ - SPAWN_INSET
  return x >= -limX && x <= limX && z >= -limZ && z <= limZ
}

export function enemySpawnRadius(type, scaleOverride) {
  return 0.28 * (Number.isFinite(scaleOverride) ? scaleOverride : (ENEMY_STATS[type]?.scale ?? 1)) * ENEMY_SIZE_MULTIPLIER
}

export function spawnOverlapsObstacle(x, z, type, obstacles = [], scaleOverride) {
  return collidesEnemyObstacle(x, z, enemySpawnRadius(type, scaleOverride), obstacles, obstacles.length)
}

function hasSpawnGap(pos, taken) {
  const minGapSq = SPAWN_BATCH_MIN_GAP * SPAWN_BATCH_MIN_GAP
  return taken.every((other) => {
    const dx = pos[0] - other[0]
    const dz = pos[2] - other[2]
    return dx * dx + dz * dz >= minGapSq
  }) && !formsSpawnLine(pos, taken)
}

function isValidSpawnPosition(pos, type, bounds, taken, obstacles, scaleOverride) {
  return Boolean(pos) && isInsideSpawnBounds(pos[0], pos[2], bounds)
    && !spawnOverlapsObstacle(pos[0], pos[2], type, obstacles, scaleOverride)
    && hasSpawnGap(pos, taken)
}

function formsSpawnLine(pos, taken) {
  // taken 전체(C(n,2)쌍)를 검사하면 직선 밴드가 스폰 링을 전부 덮어 배치 크기와 무관하게 ~15마리에서
  // 산출이 포화했다(실측 stage2 size 36→14.4 / size 45→14.7). 최근 6개만 비교하면 "인접 스폰이 일렬로
  // 서는 것" 방지는 그대로 유지되면서 상한만 사라진다(실측 36→35.8 / 45→44.3). 창 8은 34.2/41.3로
  // 상한이 되살아나기 시작하고, 창 4 미만은 일렬 방지가 사실상 무의미해진다 — 6이 그 사이 최대값이다.
  for (let i = Math.max(0, taken.length - 6); i < taken.length; i++) {
    for (let j = i + 1; j < taken.length; j++) {
      const a = taken[i]
      const b = taken[j]
      const abx = b[0] - a[0]
      const abz = b[2] - a[2]
      const len = Math.hypot(abx, abz)
      if (len < SPAWN_BATCH_MIN_GAP) continue
      const distance = Math.abs(abx * (pos[2] - a[2]) - abz * (pos[0] - a[0])) / len
      if (distance <= SPAWN_LINE_TOLERANCE) return true
    }
  }
  return false
}

// 맵 안으로 당기거나 소품을 피해 옮긴 자리도 로사리 3u(0.75블록) 밖이어야 한다 — 확장 스테이지와 같은 거리(lib/expansionSpawns.js).
// 이 검사가 없어서 로사리가 맵 가장자리에 서 있으면 링·협공·일반 좀비가 로사리 바로 위에서 나왔다(2026-12-25 실측 한 판 2마리, 가장 가까운 것 0.08u).
function isClearOfPlayer(pos, player) {
  return Math.hypot(pos[0] - player.x, pos[2] - player.z) >= QUEUED_SPAWN_MIN_PLAYER_DISTANCE
}

// pos에서 시작해 1.2u 8방향 × 4링으로 옮겨 가며 valid한 첫 자리. 3u 밖을 먼저 찾고, 없을 때만 가까운 자리를 쓴다(마릿수는 줄지 않는다).
function findNearestSpotAwayFromPlayer(pos, player, valid) {
  let close = null
  for (let ring = 0; ring <= 4; ring += 1) {
    for (const [dx, dz] of ring === 0 ? [[0, 0]] : SPAWN_FALLBACK_OFFSETS) {
      const candidate = [pos[0] + dx * ring, pos[1], pos[2] + dz * ring]
      if (!valid(candidate)) continue
      if (isClearOfPlayer(candidate, player)) return candidate
      close ??= candidate
    }
  }
  return close
}

function findNearestFreeSpawnPosition(pos, type, bounds, taken, obstacles, scaleOverride) {
  const spot = findNearestSpotAwayFromPlayer(pos, playerPos, (candidate) => isValidSpawnPosition(candidate, type, bounds, taken, obstacles, scaleOverride))
  if (!spot || isClearOfPlayer(spot, playerPos)) return spot
  // 셋이 한 줄로 서지 않기·서로 간격 두기보다 로사리 발밑에서 나오지 않기가 먼저다.
  return findNearestSpotAwayFromPlayer(pos, playerPos, (candidate) => isFreeFormationCandidate(candidate, type, bounds, obstacles, taken, scaleOverride)) ?? spot
}

function isFreeFormationCandidate(pos, type, bounds, obstacles, taken, scaleOverride) {
  if (!isInsideSpawnBounds(pos[0], pos[2], bounds) || spawnOverlapsObstacle(pos[0], pos[2], type, obstacles, scaleOverride)) return false
  for (let index = 0; index < taken.length; index += 1) {
    const dx = pos[0] - taken[index][0]
    const dz = pos[2] - taken[index][2]
    if (dx * dx + dz * dz < 0.01) return false
  }
  return true
}

function findNearestFreeFormationPosition(pos, type, bounds, obstacles, taken, player) {
  const near = findNearestSpotAwayFromPlayer(pos, player, (candidate) => isFreeFormationCandidate(candidate, type, bounds, obstacles, taken))
  if (near) return near
  const limX = bounds.halfX - SPAWN_INSET
  const limZ = bounds.halfZ - SPAWN_INSET
  for (let row = 0; row < 33; row += 1) {
    for (let column = 0; column < 33; column += 1) {
      const candidate = [-limX + limX * 2 * (column / 32), pos[1], -limZ + limZ * 2 * (row / 32)]
      if (isFreeFormationCandidate(candidate, type, bounds, obstacles, taken)) return candidate
    }
  }
  return null
}

// 지정 좌표 스폰(Stage 5 호출 레인 양끝, B10 소집 링). 경계 밖이면 스폰 경계로 당기고,
// 장애물(책상 섬 등) 위면 formation과 같은 규칙으로 가장 가까운 빈칸으로 옮긴다. 자리가 없으면 null.
function fixedSpawnPos(type, x, z, bounds, obstacles, taken) {
  let px = x
  let pz = z
  if (!isInsideSpawnBounds(px, pz, bounds)) {
    const clamped = clampToBounds(px, pz, bounds)
    px = clamped[0]
    pz = clamped[1]
  }
  return findNearestFreeFormationPosition([px, FORMATION_Y, pz], type, bounds, obstacles, taken, playerPos)
}

function randomPointOnSpawnRing(minRadius, maxRadius, random = Math.random) {
  const angle = random() * Math.PI * 2
  const radius = minRadius + random() * (maxRadius - minRadius)
  return {
    x: Math.sin(angle) * radius,
    z: Math.cos(angle) * radius,
  }
}

function spawnPosOnValidRing(type, bounds, minRadius, maxRadius, taken = [], random = Math.random, obstacles = [], scaleOverride) {
  const stats = ENEMY_STATS[type]
  const y     = BASE_COL_Y * (Number.isFinite(scaleOverride) ? scaleOverride : (stats?.scale ?? 1)) * ENEMY_SIZE_MULTIPLIER
  let fallback = null
  for (let i = 0; i < SPAWN_CANDIDATE_TRIES; i++) {
    const offset = randomPointOnSpawnRing(minRadius, maxRadius, random)
    const pos = [playerPos.x + offset.x, y, playerPos.z + offset.z]
    if (!isInsideSpawnBounds(pos[0], pos[2], bounds)) continue
    fallback ??= pos
    if (isValidSpawnPosition(pos, type, bounds, taken, obstacles, scaleOverride)) return pos
  }
  if (fallback) return findNearestFreeSpawnPosition(fallback, type, bounds, taken, obstacles, scaleOverride)
  const offset = randomPointOnSpawnRing(minRadius, maxRadius, random)
  const [x, z] = clampToBounds(playerPos.x + offset.x, playerPos.z + offset.z, bounds)
  return findNearestFreeSpawnPosition([x, y, z], type, bounds, taken, obstacles, scaleOverride)
}

export function randomSpawnPos(type, bounds, taken = [], random = Math.random, obstacles = [], scaleOverride) {
  const stageId=useGameStore.getState().currentStageId
  if(isExpansionStage(stageId)) return expansionSpawnPosition(type,stageId,playerPos,bounds,taken,obstacles,random,scaleOverride??ENEMY_STATS[type]?.scale,screenBounds)
  return spawnPosOnValidRing(type, bounds, SPAWN_MIN_RADIUS, SPAWN_MAX_RADIUS, taken, random, obstacles, scaleOverride)
}

// E04는 화면 가장자리 원거리 위치에서 등장한다. 1스테이지에서는 현재 사용하지 않는다.
function rangedSpawnPos(bounds, taken = [], random = Math.random, obstacles = []) {
  return spawnPosOnValidRing('E04', bounds, RANGED_SPAWN_MIN_RADIUS, RANGED_SPAWN_MAX_RADIUS, taken, random, obstacles)
}

// E08 코인 몬스터는 다가오지 않고 스폰 지점 1.2u 안을 맴돈다. 세로 폰(390x844)은 가로 시야 반폭이
// 2.4~4.2u라 일반 링(4.0~6.5u, 균등 각도)에서는 절반 넘게 화면 밖 좌우에 태어나 끝까지 안 보였다.
// 그래서 E08만 현재 카메라 바닥 시야(사다리꼴, 가장자리 8% inset) 안의 링 점만 채택한다.
// 거리는 도주 감지 4.5u 이상을 우선하고, 안 되면 거리보다 '화면 안'을 우선한다. 축별 1.2u 밀어내기 폴백은 쓰지 않는다.
const E08_SPAWN_MIN_RADIUS = 4.5
const E08_SPAWN_TRIES = 48
const GROUND_VIEW_NEAR_RATIO = (() => {
  const reach = getGameplayGroundReach(30, 1)
  return reach.reachSideNear / reach.reachSideFar
})()

// view는 Game.jsx가 매 프레임 쓰는 screenBounds(가로 = 먼쪽 반폭) 형태다. 가까운쪽(+z)으로 갈수록 반폭이 줄어든다.
export function isInsideGroundView(x, z, view, inset = GAME_CAMERA_EDGE_INSET_FRACTION) {
  const t = (z - view.minZ) / (view.maxZ - view.minZ)
  if (!(t >= inset && t <= 1 - inset)) return false
  const half = (view.maxX - view.minX) / 2 * (1 - t * (1 - GROUND_VIEW_NEAR_RATIO)) * (1 - inset * 2)
  return Math.abs(x - (view.minX + view.maxX) / 2) <= half
}

// type: 같은 '화면 안 배회 → 감지 시 도주' 몸을 쓰는 XSG 산타 좀비(선물보따리)도 이 자리 찾기를 그대로 쓴다.
export function coinMonsterSpawnPos(bounds, taken = [], random = Math.random, obstacles = [], view = screenBounds, type = 'E08') {
  const y = BASE_COL_Y * (ENEMY_STATS[type]?.scale ?? 1) * ENEMY_SIZE_MULTIPLIER
  const ok = (pos) => isInsideGroundView(pos[0], pos[2], view) && isValidSpawnPosition(pos, type, bounds, taken, obstacles)
  for (let i = 0; i < E08_SPAWN_TRIES; i++) {
    const offset = randomPointOnSpawnRing(E08_SPAWN_MIN_RADIUS, SPAWN_MAX_RADIUS, random)
    const pos = [playerPos.x + offset.x, y, playerPos.z + offset.z]
    if (ok(pos)) return pos
  }
  for (let i = 0; i < E08_SPAWN_TRIES; i++) {
    const pos = [view.minX + random() * (view.maxX - view.minX), y, view.minZ + random() * (view.maxZ - view.minZ)]
    if (ok(pos)) return pos
  }
  return null
}

export function spawnPosForBurstType(type, bounds, taken = [], random = Math.random, obstacles = []) {
  if (type === 'E08') return coinMonsterSpawnPos(bounds, taken, random, obstacles)
  if (type === SANTA_GIFT_TYPE) return coinMonsterSpawnPos(bounds, taken, random, obstacles, screenBounds, SANTA_GIFT_TYPE)
  return type === 'E04'
    ? rangedSpawnPos(bounds, taken, random, obstacles)
    : randomSpawnPos(type, bounds, taken, random, obstacles)
}

export function pickMixedReinforcementTypes(types, count, random = Math.random) {
  const pool = [...new Set((types ?? []).filter((type) => /^E0[1-6]$/.test(type)))]
  if (pool.length === 0 || count <= 0) return []

  const remaining = [...pool]
  const result = []
  while (remaining.length > 0 && result.length < count) {
    const index = Math.floor(random() * remaining.length) % remaining.length
    result.push(remaining.splice(index, 1)[0])
  }
  while (result.length < count) {
    result.push(pool[Math.floor(random() * pool.length) % pool.length])
  }
  return result
}

export const STAGE3_OVERTIME_REINFORCEMENT_START_SEC = 240

export function getOvertimeReinforcementStartSec(stageId) {
  if (EXPANSION_STAGES[stageId]) return EXPANSION_STAGES[stageId].overtime.startSec
  return OVERTIME_REINFORCEMENT_START_SEC
}

export function overtimeReinforcementTick(elapsedSec, stageId = 'stage1') {
  const startSec = getOvertimeReinforcementStartSec(stageId)
  if (!Number.isFinite(elapsedSec) || elapsedSec < startSec) return null
  return Math.floor((elapsedSec - startSec) / OVERTIME_REINFORCEMENT_INTERVAL_SEC)
}

export function shouldScheduleOvertimeReinforcement(lastFiredTick, elapsedSec, stageId = 'stage1') {
  const tick = overtimeReinforcementTick(elapsedSec, stageId)
  return { shouldSchedule: tick !== null && tick > lastFiredTick, tick }
}

// 오버타임 개체 HP 계단 — HP 강화만 이 90초 계단을 쓴다. 마릿수는 30초 회차마다 기본의 10%씩 따로 는다.
// 계단 s는 OVERTIME_ESCALATION_START_SEC(300초)부터 OVERTIME_ESCALATION_SPAWNS_PER_STEP(3틱)마다
// 하나씩 올라간다. 보강 간격이 30초이므로 s = floor((t - 300) / 90).
export function overtimeEscalationSteps(tick, stageId = 'stage1') {
  const safeTick = Math.floor(tick)
  if (!Number.isFinite(safeTick)) return 0
  const escalationStartTick = overtimeReinforcementTick(OVERTIME_ESCALATION_START_SEC, stageId)
  if (escalationStartTick === null || safeTick < escalationStartTick) return 0
  return Math.floor((safeTick - escalationStartTick) / OVERTIME_ESCALATION_SPAWNS_PER_STEP)
}

// 오버타임 보강은 탈출구 개방(210초) 이후에만 돈다 — 매 회차 기본 30마리의 10%씩 선형 증가
// (postExitWaveCount, 2026-10-31 Terry 지시). 탈출구가 열리면 웨이브가 끝없이 불어나 결국 탈출하게 만든다.
// 개체 HP는 여전히 90초 계단(overtimeEscalationSteps)을 따로 탄다.
export function overtimeReinforcementCountForTick(tick, baseCount = OVERTIME_REINFORCEMENT_COUNT) {
  return postExitWaveCount(baseCount, tick)
}

export function overtimeHpMultiplierForTick(tick, stageId = 'stage1') {
  return 1 + overtimeEscalationSteps(tick, stageId) * OVERTIME_HP_ESCALATION_RATE
}

// 오버타임 경로 전용 statOverride. 스테이지 HP 사다리(stageHpOverride)를 그대로 타고 그 위에
// 시간 배수를 곱한다. spawnPooledEnemy가 `hp: stats.hp, maxHp: stats.hp`로 쓰므로 hp와 maxHp가
// 함께 올라간다(체력바가 넘치지 않는다).
export function overtimeHpStatOverride(type, stageId, tick) {
  const stageOverride = stageHpOverride(type, stageId)
  const base = ENEMY_STATS[type]
  // 보스는 오버타임 풀에 없다(STAGE1/DEFAULT_OVERTIME_MIXED_TYPES). 나중에 섞이더라도
  // 시간 배수를 타지 않도록 구조적으로 막는다.
  if (!base || isBossType(type)) return stageOverride
  const multiplier = overtimeHpMultiplierForTick(tick, stageId)
  if (!(multiplier > 1)) return stageOverride
  return { ...stageOverride, hp: Math.max(1, Math.round((stageOverride?.hp ?? base.hp) * multiplier)) }
}

export function overtimeMixedTypesForStage(stageId) {
  if (EXPANSION_STAGES[stageId]) return [...EXPANSION_STAGES[stageId].overtime.mixedTypes]
  return [...(stageId === 'stage1' ? STAGE1_OVERTIME_MIXED_TYPES : DEFAULT_OVERTIME_MIXED_TYPES)]
}

export function buildOvertimeMixedReinforcementEntries(stageId, random = Math.random, count = OVERTIME_REINFORCEMENT_COUNT) {
  const pool = overtimeMixedTypesForStage(stageId)
  const entries = []
  const wanted = Math.max(0, Math.floor(count) || 0)
  while (entries.length < wanted) {
    const type = pool[Math.floor(random() * pool.length) % pool.length]
    entries.push({ type })
  }
  return entries
}

// 반복 버스트 한 회차의 실제 스폰 마릿수. 개방 후 성장분을 반영한 요청을 동시 천장의 남은 칸으로 자른다.
// addEnemies도 천장에서 끊지만, 그 전에 버려질 좌표까지 뽑지 않도록 좌표 계산 전에 자른다.
export function repeatingBurstSpawnCountForTick(evt, tick, portalSec, counts) {
  const requested = postExitWaveCount(evt.count ?? 1, postExitRepeatWaveIndex(evt, tick, portalSec))
  return clampZombieSpawnRequest(requested, counts)
}

export function clampZombieSpawnRequest(requested, counts, max = MAX_CONCURRENT_ZOMBIES) {
  const wanted = Math.max(0, Math.floor(requested) || 0)
  const total = Math.max(0, Math.floor(counts?.pooledActive ?? 0) || 0)
    + Math.max(0, Math.floor(counts?.specialActive ?? 0) || 0)
    + Math.max(0, Math.floor(counts?.pooledQueued ?? 0) || 0)
  return Math.min(wanted, Math.max(0, max - total))
}

// 형태(formation) 스폰 — 균일 압력(뱀서라이크 지루함)을 깨는 일회성 대형 배치.
// 좁고 긴 복도(stage2) 기준. 타입은 addEnemies 시점에 정해지므로 y는 대표값(scale=1)으로 통일한다.
//   'swarm'  : 플레이어에서 먼 Z끝에서 X 균등 일렬 → 복도를 쓸고 내려온다.
//   'ring'   : 플레이어 중심 반지름 r 원주 균등 배치 → 포위. 좁은 복도라 반지름을 폭 안으로 줄여
//              벽 클램프/겹침을 피한다(포위 체감 유지).
//   'pincer' : count 절반씩 플레이어 앞뒤 두 줄, 각 줄 X 균등 → 양쪽에서 조여온다(협공 성립).
//   'column' : 먼 Z끝에서 여러 Z-행으로 뭉친 밀집 블록(팔랑크스)이 행군해 내려온다.
//              X는 블록 폭(±limX*0.6) 안에만 채워 swarm의 느슨한 한 줄과 뚜렷이 구분한다.
//   'gauntlet': 양쪽 벽을 따라 Z축 두 줄(x≈±(limX-0.8)). 플레이어~먼 끝 구간에 Z 균등 →
//              플레이어가 가운데를 달려 통과하는 건틀릿. pincer(X방향 두 줄)와 축이 반대다.
// 최종 위치는 항상 isInsideSpawnBounds 보장(밖이면 clampToBounds). random은 결정론 테스트용 주입 가능.
const FORMATION_Y = BASE_COL_Y * ENEMY_SIZE_MULTIPLIER
// 좁은 복도(halfX 7.5→limX 6)에서 벽에 박히지 않는 최대치. 넓은 맵이면 이 상한이 적용된다.
const RING_MAX_RADIUS = 5
// pincer 두 줄을 플레이어 기준 앞뒤로 이 거리에 둔다(끝에 붙어 있으면 place가 경계로 clamp).
const PINCER_Z_OFFSET = 10
// column 밀집 블록: 한 Z-행에 최대 이 인원, 행 간 Z 간격(안쪽으로 계단), X는 폭의 이 비율만 사용.
const COLUMN_ROW_WIDTH = 4
const COLUMN_ROW_GAP = 1.2
const COLUMN_WIDTH_RATIO = 0.6
// gauntlet 두 줄을 벽에서 이만큼 안쪽에 둔다(벽에 완전히 붙으면 place가 경계로 clamp).
const GAUNTLET_WALL_INSET = 0.8

export const RUN_ZOMBIE_CREW_SIZE = 13
// 화면 위(-z) → 아래(+z) 종단. 이전(~2026-11-21)은 { x: 1, z: 1 } 대각 횡단이었다.
export const RUN_ZOMBIE_CREW_DIR = Object.freeze({ x: 0, z: 1 })
export const STAGE2_GUARD_CHASE_SIZE = 7

export function formationSpawnPositions(formation, count, bounds, player, random = Math.random, obstacles = [], type = 'E01') {
  const limX = bounds.halfX - SPAWN_INSET
  const limZ = bounds.halfZ - SPAWN_INSET
  const positions = []

  const place = (x, z) => {
    let px = x
    let pz = z
    if (!isInsideSpawnBounds(px, pz, bounds)) {
      const clamped = clampToBounds(px, pz, bounds)
      px = clamped[0]
      pz = clamped[1]
    }
    const safe = findNearestFreeFormationPosition([px, FORMATION_Y, pz], type, bounds, obstacles, positions, player)
    if (safe) positions.push(safe)
  }

  // 한 줄에서 X를 균등 분포 (count 1이면 중앙).
  const evenX = (i, n) => (n <= 1 ? 0 : -limX + (2 * limX) * (i / (n - 1)))

  if (formation === 'ring') {
    const r = Math.min(limX, RING_MAX_RADIUS)
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2
      place(player.x + Math.sin(ang) * r, player.z + Math.cos(ang) * r)
    }
    return positions
  }

  if (formation === 'pincer') {
    const topCount = Math.ceil(count / 2)
    const botCount = count - topCount
    const off = Math.min(limZ, PINCER_Z_OFFSET)  // 플레이어 기준 앞뒤. 밖이면 place가 clamp.
    for (let i = 0; i < topCount; i++) place(evenX(i, topCount), player.z + off)
    for (let i = 0; i < botCount; i++) place(evenX(i, botCount), player.z - off)
    return positions
  }

  // 플레이어에서 먼 Z끝 + 안쪽 방향(swarm/column 공통).
  const farZ = Math.abs(player.z - limZ) >= Math.abs(player.z - (-limZ)) ? limZ : -limZ
  const inwardSign = farZ > 0 ? -1 : 1

  if (formation === 'column') {
    // count>COLUMN_ROW_WIDTH면 자동으로 2행 이상 쌓여 블록감이 난다.
    const blockHalfX = limX * COLUMN_WIDTH_RATIO
    for (let i = 0; i < count; i++) {
      const row = Math.floor(i / COLUMN_ROW_WIDTH)
      const col = i % COLUMN_ROW_WIDTH
      // 이 행의 실제 인원(마지막 행은 적을 수 있음)으로 블록 폭 안에서 균등 분포.
      const inRow = Math.min(COLUMN_ROW_WIDTH, count - row * COLUMN_ROW_WIDTH)
      const bx = inRow <= 1 ? 0 : -blockHalfX + (2 * blockHalfX) * (col / (inRow - 1))
      const jitter = (random() - 0.5) * 0.4  // 열이 자로 잰 듯 정렬되지 않게 살짝 흔든다.
      place(bx + jitter, farZ + inwardSign * (row * COLUMN_ROW_GAP))
    }
    return positions
  }

  if (formation === 'gauntlet') {
    const wallX = limX - GAUNTLET_WALL_INSET
    const leftCount = Math.ceil(count / 2)
    const rightCount = count - leftCount
    // 플레이어 Z에서 먼 끝까지 한 줄 안에서 균등(플레이어가 지나갈 통로를 따라 늘어선다).
    const zAt = (i, n) => (n <= 1 ? player.z : player.z + (farZ - player.z) * (i / (n - 1)))
    const jitter = () => (random() - 0.5) * 0.3
    for (let i = 0; i < leftCount; i++) place(-wallX + jitter(), zAt(i, leftCount))
    for (let i = 0; i < rightCount; i++) place(wallX + jitter(), zAt(i, rightCount))
    return positions
  }

  // 기본 'swarm' — 먼 Z끝에서 X 균등 일렬, 끝에서 안쪽으로 0~2 스태거(느슨).
  for (let i = 0; i < count; i++) {
    place(evenX(i, count), farZ + inwardSign * (random() * 2))
  }
  return positions
}

// 2026-11-22 Terry: "3스테이지 좀비런닝크루가 화면체류시간 길게, 위에서 아래로 내려보내."
// 맵 모서리 대각 횡단(+x,+z) → 화면 위 가장자리 바로 바깥에서 등장해 화면을 위→아래(+z)로 곧게 종단.
// 리더는 플레이어 X 기준 ±RUN_ZOMBIE_CREW_LANE_SPREAD 안의 레인(맵 안으로 클램프)에 선다.
// 시뮬레이션은 |z| > halfZ+6에서 러너를 despawn하므로 맨 뒤 행이 그 선 안에 들도록 시작 Z를 클램프한다
// (플레이어가 맵 최상단 근처라 화면 위끝이 맵 위끝에 붙으면 리더가 화면 위끝 살짝 안쪽에서 나타난다).
export const RUN_ZOMBIE_CREW_LANE_SPREAD = 2
const RUN_ZOMBIE_CREW_TOP_MARGIN = 1.2
const RUN_ZOMBIE_CREW_LEADER_GAP = 1.28
const RUN_ZOMBIE_CREW_ROW_GAP = 0.92
const RUN_ZOMBIE_CREW_MAX_TRAIL = RUN_ZOMBIE_CREW_LEADER_GAP + Math.floor((RUN_ZOMBIE_CREW_SIZE - 2) / 2) * RUN_ZOMBIE_CREW_ROW_GAP

// 크루 리더(와 XSL 썰매 산타)의 시작점: 화면 위 가장자리 바로 바깥, 플레이어 X ± 레인 폭. random()을 정확히 1번 쓴다.
// maxTrail = 리더 뒤로 늘어서는 길이(despawn 선 |z| > halfZ+6 안에 맨 뒤가 들도록 시작 Z를 클램프한다).
export function runZombieCrewLeaderStart(bounds, random = Math.random, player = null, visibleBounds = null, maxTrail = RUN_ZOMBIE_CREW_MAX_TRAIL) {
  const limX = bounds.halfX - SPAWN_INSET
  const hasView = visibleBounds && Number.isFinite(visibleBounds.minZ) && Number.isFinite(visibleBounds.minX) && Number.isFinite(visibleBounds.maxX)
  const playerX = Number.isFinite(player?.x) ? player.x : (hasView ? (visibleBounds.minX + visibleBounds.maxX) * 0.5 : 0)
  // 화면 위 가장자리(-z). 화면 정보가 없으면 플레이어 기준 기본 카메라 시야로, 플레이어도 없으면 맵 위끝으로 둔다.
  const viewTopZ = hasView
    ? visibleBounds.minZ
    : (Number.isFinite(player?.z) ? player.z - getGameplayGroundReach(30, 1).reachUp : -bounds.halfZ)
  const laneOffset = (random() * 2 - 1) * RUN_ZOMBIE_CREW_LANE_SPREAD
  const startX = Math.max(-limX, Math.min(limX, playerX + laneOffset))
  const minLeaderZ = -bounds.halfZ - 6 + 0.5 + maxTrail
  const startZ = Math.max(minLeaderZ, viewTopZ - RUN_ZOMBIE_CREW_TOP_MARGIN)
  return { x: startX, z: startZ }
}

export function createRunZombieCrewEntries(bounds, random = Math.random, obstacles = [], player = null, visibleBounds = null) {
  const dirLen = Math.hypot(RUN_ZOMBIE_CREW_DIR.x, RUN_ZOMBIE_CREW_DIR.z) || 1
  const nx = RUN_ZOMBIE_CREW_DIR.x / dirLen
  const nz = RUN_ZOMBIE_CREW_DIR.z / dirLen
  const px = -nz
  const pz = nx
  const { x: startX, z: startZ } = runZombieCrewLeaderStart(bounds, random, player, visibleBounds)

  const entries = []
  for (let i = 0; i < RUN_ZOMBIE_CREW_SIZE; i += 1) {
    const isLeader = i === 0
    const followerIndex = Math.max(0, i - 1)
    const row = Math.floor(followerIndex / 2)
    const col = followerIndex % 2
    // 기존 난수 소비량은 유지하되, 크루 행렬 자체는 리더 뒤 2열 종대로 고정한다.
    // 넓은 4열 횡대는 리더 옆으로 붙어 보였으므로, 좌우 폭은 한 몸통 안쪽으로 줄이고
    // 행 간격을 벌려 '리더 1명 + 뒤따르는 러닝크루' 실루엣을 만든다.
    if (!isLeader) random()
    const sideOffset = isLeader ? 0 : (col === 0 ? -0.42 : 0.42)
    const trail = isLeader ? 0 : RUN_ZOMBIE_CREW_LEADER_GAP + row * RUN_ZOMBIE_CREW_ROW_GAP
    const x = startX - nx * trail + px * sideOffset
    const z = startZ - nz * trail + pz * sideOffset
    const type = isLeader ? 'RZL' : 'RZC'
    const radius = enemySpawnRadius(type)
    let safe = null
    for (let ring = 0; ring <= 4 && !safe; ring += 1) {
      const candidates = ring === 0 ? 1 : 8
      for (let candidate = 0; candidate < candidates; candidate += 1) {
        const angle = ring === 0 ? 0 : candidate * Math.PI * 0.25
        const candidateX = x + Math.cos(angle) * ring * (radius * 2 + 0.18)
        const candidateZ = z + Math.sin(angle) * ring * (radius * 2 + 0.18)
        if (candidateX < -bounds.halfX - 6 || candidateX > bounds.halfX + 6 || candidateZ < -bounds.halfZ - 6 || candidateZ > bounds.halfZ + 6) continue
        if (!spawnOverlapsObstacle(candidateX, candidateZ, type, obstacles)) safe = [candidateX, FORMATION_Y, candidateZ]
      }
    }
    for (let row = 0; row < 33 && !safe; row += 1) {
      for (let column = 0; column < 33 && !safe; column += 1) {
        const candidateX = -bounds.halfX - 6 + (bounds.halfX * 2 + 12) * (column / 32)
        const candidateZ = -bounds.halfZ - 6 + (bounds.halfZ * 2 + 12) * (row / 32)
        if (spawnOverlapsObstacle(candidateX, candidateZ, type, obstacles)) continue
        let duplicate = false
        for (let entryIndex = 0; entryIndex < entries.length; entryIndex += 1) {
          const dx = candidateX - entries[entryIndex].pos[0]
          const dz = candidateZ - entries[entryIndex].pos[2]
          if (dx * dx + dz * dz < 0.01) { duplicate = true; break }
        }
        if (!duplicate) safe = [candidateX, FORMATION_Y, candidateZ]
      }
    }
    if (!safe) continue
    entries.push({
      type,
      pos: safe,
      runCrewDir: RUN_ZOMBIE_CREW_DIR,
      runCrewRole: isLeader ? 'leader' : 'crew',
    })
  }
  return entries
}

// XSL 썰매 산타(루돌프가 끄는 썰매, 한 몸): 런좀비 크루 리더와 같은 시작점·같은 방향(화면 위 → 아래 종단)·같은 러너 경로.
// 크루와 달리 뒤따르는 몸이 없어 maxTrail 0. 소품은 시뮬레이션이 통과시키므로(ignoresObstacles) 자리 검사도 필요 없다.
export function createSantaSleighEntry(bounds, random = Math.random, player = null, visibleBounds = null) {
  const start = runZombieCrewLeaderStart(bounds, random, player, visibleBounds, 0)
  return { type: SANTA_SLEIGH_TYPE, pos: [start.x, FORMATION_Y, start.z], runCrewDir: RUN_ZOMBIE_CREW_DIR, runCrewRole: 'sleigh' }
}

// 웨이브 타임라인 기본값 정본은 lib/waveTimelines.js로 이동(2026-07-04) —
// 어드민 '스테이지별 웨이브 컨트롤'이 3D 체인 없이 읽는다. 기존 경로 호환 재수출.
export { WAVE_PHASES, STAGE2_WAVE_PHASES, STAGE2_SPAWN_TELEGRAPHS } from '../lib/waveTimelines.js'

// 버스트(일회성) 스폰 정본은 lib/burstEvents.js로 이동(2026-07-10) — 순수 데이터.
// 보스 등장 시각 = 보스 버스트(B01/B02) sec 단일 소스, 보스 구간은 여기서 파생.
// 기존 경로 호환 재수출(getBurstEventsForStage는 위 import의 로컬 바인딩을 재수출).
export { BURST_EVENTS, STAGE2_BURST_EVENTS } from '../lib/burstEvents.js'
export { getBurstEventsForStage }

export function getWavePhasesForStage(stageId) {
  return getDefaultWavePhases(stageId)
}

// 랜덤 간격 이산 웨이브 스케줄러(2026-07-11) — 좀비는 오직 이 스케줄에서만,
// 발화 시 웨이브 구성을 확정한 뒤 일반 풀 적은 RAF당 3마리씩 drain한다.
// 첫 웨이브는 t=0, 이후 각 웨이브는 직전 발화 + 20~40초 균등분포 랜덤 간격(평균 30초).
export const WAVE_INTERVAL_SEC = 30        // 평균(중심) 간격 — 참고용
export const WAVE_INTERVAL_MIN_SEC = 20
export const WAVE_INTERVAL_MAX_SEC = 40
const WAVE_SIZE_FACTOR = 0.5
// stage1 밀도 하향(2026-07-22): 기존 스폰 밀도 파생의 앵커를 유지하기 위해 1.3→1.15로 낮춘다.
export const STAGE1_SPAWN_MULTIPLIER = 1.15
// Stage 2 spawn-count tuning (2026-08-08): increase delivered zombie count
// without changing HP normalization or the wave timeline/composition.
export const STAGE2_SPAWN_MULTIPLIER = 1.5
export const STAGE2_OPENING_GREEN_WAVE_MULTIPLIER = 0.6

// 웨이브당 마릿수 = 활성 phase target × 0.5 (반올림, 최소 1 보장).
export function waveSizeForPhase(phase) {
  return Math.max(1, Math.round((phase?.target ?? 0) * WAVE_SIZE_FACTOR))
}

// 프론트로드 정본 — "그 시각의 웨이브 1회에만" 곱하는 오프닝 밀도 배수(반복되지 않는다).
// 기대 총량 추정기가 이 표를 그대로 읽어 "프론트로드 1회분"을 더하므로, 배수를 여기서만 고치면
// 정규화도 자동으로 따라온다. (2026-08-07: 스테이지별 if문을 표로 통일 — 추정기와 단일 소스 공유.)
// 스테이지별 첫 웨이브 발화 시각. 미등록 스테이지는 0(즉시).
// stage2는 2026-08-09 사용자 지시로 첫 웨이브를 5초로 미뤘다 — 입장 직후 무방비 스폰을 없앤다.
export const STAGE_FIRST_WAVE_SEC = { stage1: 5, stage2: 5 }

export function firstWaveTimeForStage(stageId) {
  return STAGE_FIRST_WAVE_SEC[stageId] ?? 0
}

export const STAGE_FRONTLOAD_WAVES = {
  stage2: { 5: 3, 30: 3 },   // 오프닝(t=5)·30초 웨이브 ×3
  stage3: { 0: 2 },          // 오프닝(t=0) ×2
}

// 웨이브의 "구조적" 크기(밀도배율 적용 전) = target 절반 + 스테이지별 프론트로드/오프닝 규칙만.
// 기대 총량 추정기(stageExpectedBaseJarmobHp)가 이 함수만 사용해 밀도배율과의 순환의존을 피한다.
//   - stage1: ×STAGE1_SPAWN_MULTIPLIER(반올림)
//   - 그 외: STAGE_FRONTLOAD_WAVES에 등록된 시각만 배수 적용
export function rawWaveSizeForStage(phase, stageId, waveTime) {
  const size = waveSizeForPhase(phase)
  if (stageId === 'stage1') return Math.max(1, Math.round(size * STAGE1_SPAWN_MULTIPLIER))
  return size * (STAGE_FRONTLOAD_WAVES[stageId]?.[waveTime] ?? 1)
}

// 실제 웨이브 크기 = 구조적 크기 × 기존 스테이지 밀도배율.
// stage1은 밀도배율 없음(앵커) → raw 그대로. stage2~4는 기존 파생 밀도값을 유지한다.
export function waveSizeForStageAtTime(phase, stageId, waveTime) {
  const raw = rawWaveSizeForStage(phase, stageId, waveTime)
  const densitySize = Math.max(1, Math.round(raw * (STAGE_DENSITY_MULTIPLIER[stageId] ?? 1)))
  if (stageId !== 'stage2') return densitySize
  const stage2Size = Math.max(1, Math.round(densitySize * STAGE2_SPAWN_MULTIPLIER))
  return waveTime === 5 || waveTime === 30
    ? Math.max(1, Math.round(stage2Size * STAGE2_OPENING_GREEN_WAVE_MULTIPLIER))
    : stage2Size
}

// 다음 웨이브까지 간격 = 20~40초 균등분포 랜덤. random 주입으로 테스트 결정성 확보.
export function nextWaveInterval(random = Math.random) {
  return WAVE_INTERVAL_MIN_SEC + random() * (WAVE_INTERVAL_MAX_SEC - WAVE_INTERVAL_MIN_SEC)
}

export function nextWaveTimeForStage(waveTime, stageId, random = Math.random) {
  if (stageId === 'stage2' && waveTime === firstWaveTimeForStage(stageId)) return 30
  return waveTime + nextWaveInterval(random)
}

// 웨이브 발화 시각 목록 = 스테이지별 첫 웨이브 시각에서 시작, 각 웨이브 후 20~40초 랜덤 간격 누적, 마지막 phase.end 미만까지.
// 과거 웨이브 타임라인을 읽는 테스트/미리보기용 순수 함수. 런타임 스폰에는 사용하지 않는다.
export function getWaveSpawnSeconds(phases, random = Math.random, stageId = 'stage1') {
  const lastEnd = phases?.[phases.length - 1]?.end ?? 0
  const secs = []
  let t = firstWaveTimeForStage(stageId)
  while (t < lastEnd) {
    secs.push(t)
    t = nextWaveTimeForStage(t, stageId, random)
  }
  return secs
}

// ── 중간 보강 스폰(2026-07-13 stage1 도입 / 2026-08-07 stage2 확대) ──────────────
// 20~40초 랜덤 웨이브만으로는 웨이브 사이가 비어 부하가 뚝뚝 끊긴다. 웨이브 사이 '정중앙'에
// 본 웨이브의 절반 크기 보조 물량을 1회 더 흘려 빈 구간을 채운다. 첫 보강은 t=0 웨이브와
// 두 번째 웨이브 사이(≈10~20초)라 "스테이지의 처음" 구간도 함께 덮는다.
//
// 2026-08-07 stage2 확대: 총량이 비슷해도 보강이 있는 stage1이 훨씬 촘촘해, 20초 구간 12개 중
// 7개에서 stage2 부하가 stage1보다 낮았다("스2가 스1보다 쉽다"의 체감 주범). 보강을 켜도 총량은
// 늘지 않는다 — base가 커지는 만큼 √c가 내려가 자기정규화되므로 "같은 총량을 더 촘촘히"가 된다.
// 대상 스테이지는 이 상수 하나가 정본이다(스케줄러·기대총량 추정기가 같은 값을 읽는다).
export const MID_WAVE_STAGES = new Set(['stage1', 'stage2'])
const MID_WAVE_SIZE_FACTOR = 0.5  // 본 웨이브 대비 보조 물량 비율

// 중간 보강 스폰 시각 = 이번 웨이브와 다음 웨이브의 정중앙. 대상 외 스테이지는 Infinity(=없음).
export function midWaveTimeForStage(waveTime, nextTime, stageId) {
  if (!MID_WAVE_STAGES.has(stageId)) return Infinity
  return (waveTime + nextTime) / 2
}

// 보강 물량의 "구조적" 크기(밀도배율 적용 전) = 본 웨이브 크기 × 0.5.
// STAGE1_SPAWN_MULTIPLIER는 stage1 전용 밀도 상수라 stage1에만 곱한다 — stage2는
// STAGE_DENSITY_MULTIPLIER를 별도로 받으므로 여기서 곱하면 밀도가 이중 적용된다.
// 기대 총량 추정기는 이 raw 함수만 써서 밀도배율 순환의존을 피한다(rawWaveSizeForStage와 같은 규약).
export function rawMidWaveSize(phase, stageId = 'stage1') {
  const baseSize = Math.max(1, Math.round(waveSizeForPhase(phase) * MID_WAVE_SIZE_FACTOR))
  if (stageId !== 'stage1') return baseSize
  return Math.max(1, Math.round(baseSize * STAGE1_SPAWN_MULTIPLIER))
}

// 실제 보강 물량 = 구조적 크기 × 스테이지 밀도배율(waveSizeForStageAtTime과 동일 규약).
export function midWaveSizeForStage(phase, stageId = 'stage1') {
  const densitySize = Math.max(1, Math.round(rawMidWaveSize(phase, stageId) * (STAGE_DENSITY_MULTIPLIER[stageId] ?? 1)))
  return stageId === 'stage2'
    ? Math.max(1, Math.round(densitySize * STAGE2_SPAWN_MULTIPLIER))
    : densitySize
}

// Stage 2 chase crew deliberately does not use obstacle-safe placement: both
// roles are screen-crossing runners and the simulation lets these two types
// pass through classroom props. Injected random keeps every edge case testable.
// player를 주면 한 몸이라도 로사리 3u 안에서 나오는 자리는 버리고 다른 가장자리를 다시 고른다(폰 화면은 좁아서 일곱이 화면 안에
// 들어오도록 밀면 15 %는 로사리 2u 안이었다, 2026-12-25).
export function createStage2GuardChaseEntries(bounds, random = Math.random, visibleBounds = null, player = null) {
  let entries = rollStage2GuardChaseEntries(bounds, random, visibleBounds)
  for (let retry = 0; player && retry < 12 && !entries.every((entry) => isClearOfPlayer(entry.pos, player)); retry += 1) {
    entries = rollStage2GuardChaseEntries(bounds, random, visibleBounds)
  }
  return entries
}

function rollStage2GuardChaseEntries(bounds, random, visibleBounds) {
  const edge = Math.floor(random() * 4) % 4
  const startAlong = (random() * 2 - 1) * 0.72
  const endAlong = (random() * 2 - 1) * 0.72
  const hasVisibleBounds = visibleBounds
    && Number.isFinite(visibleBounds.minX)
    && Number.isFinite(visibleBounds.maxX)
    && Number.isFinite(visibleBounds.minZ)
    && Number.isFinite(visibleBounds.maxZ)
  const spawnBounds = hasVisibleBounds
    ? {
      minX: visibleBounds.minX, maxX: visibleBounds.maxX,
      minZ: visibleBounds.minZ, maxZ: visibleBounds.maxZ,
      halfX: (visibleBounds.maxX - visibleBounds.minX) * 0.5,
      halfZ: (visibleBounds.maxZ - visibleBounds.minZ) * 0.5,
      centerX: (visibleBounds.minX + visibleBounds.maxX) * 0.5,
      centerZ: (visibleBounds.minZ + visibleBounds.maxZ) * 0.5,
      outer: 0,
    }
    : {
      minX: -bounds.halfX, maxX: bounds.halfX,
      minZ: -bounds.halfZ, maxZ: bounds.halfZ,
      halfX: bounds.halfX,
      halfZ: bounds.halfZ,
      centerX: 0,
      centerZ: 0,
      outer: 1.2,
    }
  let startX = 0; let startZ = 0; let endX = 0; let endZ = 0
  if (edge === 0) {
    startX = spawnBounds.minX - spawnBounds.outer; startZ = spawnBounds.centerZ + startAlong * spawnBounds.halfZ
    endX = spawnBounds.maxX + spawnBounds.outer; endZ = spawnBounds.centerZ + endAlong * spawnBounds.halfZ
  } else if (edge === 1) {
    startX = spawnBounds.maxX + spawnBounds.outer; startZ = spawnBounds.centerZ + startAlong * spawnBounds.halfZ
    endX = spawnBounds.minX - spawnBounds.outer; endZ = spawnBounds.centerZ + endAlong * spawnBounds.halfZ
  } else if (edge === 2) {
    startX = spawnBounds.centerX + startAlong * spawnBounds.halfX; startZ = spawnBounds.minZ - spawnBounds.outer
    endX = spawnBounds.centerX + endAlong * spawnBounds.halfX; endZ = spawnBounds.maxZ + spawnBounds.outer
  } else {
    startX = spawnBounds.centerX + startAlong * spawnBounds.halfX; startZ = spawnBounds.maxZ + spawnBounds.outer
    endX = spawnBounds.centerX + endAlong * spawnBounds.halfX; endZ = spawnBounds.minZ - spawnBounds.outer
  }
  const length = Math.hypot(endX - startX, endZ - startZ) || 1
  const runCrewDir = { x: (endX - startX) / length, z: (endZ - startZ) / length }
  const perpendicular = { x: -runCrewDir.z, z: runCrewDir.x }
  const entries = [{
    type: 'RZT', pos: [startX, 0, startZ], runCrewDir, runCrewRole: 'fugitive',
  }]
  for (let index = 0; index < STAGE2_GUARD_CHASE_SIZE - 1; index += 1) {
    const row = Math.floor(index / 2)
    const side = index % 2 === 0 ? -0.46 : 0.46
    const trail = 1.08 + row * 0.96
    entries.push({
      type: 'RZG',
      pos: [startX - runCrewDir.x * trail + perpendicular.x * side, 0, startZ - runCrewDir.z * trail + perpendicular.z * side],
      runCrewDir,
      runCrewRole: 'guard',
    })
  }
  if (hasVisibleBounds) {
    const inset = 0.8
    const offsets = entries.map((entry) => ({ x: entry.pos[0] - startX, z: entry.pos[2] - startZ }))
    const minOffsetX = Math.min(...offsets.map((offset) => offset.x))
    const maxOffsetX = Math.max(...offsets.map((offset) => offset.x))
    const minOffsetZ = Math.min(...offsets.map((offset) => offset.z))
    const maxOffsetZ = Math.max(...offsets.map((offset) => offset.z))
    const minAnchorX = visibleBounds.minX + inset - minOffsetX
    const maxAnchorX = visibleBounds.maxX - inset - maxOffsetX
    const minAnchorZ = visibleBounds.minZ + inset - minOffsetZ
    const maxAnchorZ = visibleBounds.maxZ - inset - maxOffsetZ
    const nextStartX = minAnchorX <= maxAnchorX ? Math.max(minAnchorX, Math.min(maxAnchorX, startX)) : (visibleBounds.minX + visibleBounds.maxX) * 0.5
    const nextStartZ = minAnchorZ <= maxAnchorZ ? Math.max(minAnchorZ, Math.min(maxAnchorZ, startZ)) : (visibleBounds.minZ + visibleBounds.maxZ) * 0.5
    const deltaX = nextStartX - startX
    const deltaZ = nextStartZ - startZ
    for (const entry of entries) {
      entry.pos[0] += deltaX
      entry.pos[2] += deltaZ
    }
  }
  return entries
}

// 중간 보강 스폰 시각 목록 — 웨이브 스케줄과 동일 random으로 파생하는 순수 함수(테스트/미리보기용).
// 대상 스테이지가 아니면 빈 목록(보강 스폰 없음).
export function getMidpointSpawnSeconds(phases, stageId = 'stage1', random = Math.random) {
  if (!MID_WAVE_STAGES.has(stageId)) return []
  const lastEnd = phases?.[phases.length - 1]?.end ?? 0
  const secs = []
  let t = firstWaveTimeForStage(stageId)
  while (t < lastEnd) {
    const next = nextWaveTimeForStage(t, stageId, random)
    const mid = midWaveTimeForStage(t, next, stageId)
    if (mid < lastEnd) secs.push(mid)
    t = next
  }
  return secs
}

// 명시 버스트 전환 이후 런타임 보스 호위 자동 웨이브는 사용하지 않는다.
// 보스 주변 추가 적이 필요하면 BURST_EVENTS 계열에 별도 이벤트로 고정 기록한다.
export function bossEscortSize() {
  return 0
}

// ── 일반 풀 분류 및 기존 스폰 밀도 파생 ───────────────────────────────────────
// 이 집합은 웨이브·버스트의 밀도 추정에만 쓰인다. 개별 HP는 아래 모든-좀비 누적 곡선이 단일 정본이다.
// E07은 E01의 정확히 2배(hp/damage/speed)로 고정된 잡몹이다(Enemy.jsx:303). 여기서 빠져 있으면
// E07만 보스·런크루용 STAGE_HP_MULTIPLIER를 타서 E01과 반대 방향으로 움직이고 2배 불변식이 깨진다
// — 실제로 stage2에서 E01 5 / E07 18(2배가 아니라 3.6배)이 됐다.
// Track B 신규 12종(E34~E45)도 잡몹이다. 빠져 있으면 이 12종만 보스·런크루용 STAGE_HP_MULTIPLIER를
// 타게 되고(E07이 겪은 것과 같은 함정), 버스트에서 대체한 host와 총 HP가 갈라져 밀도 파생값이 움직인다.
// hp가 host와 같게 못박혀 있으므로(Enemy.jsx NOVEL_ZOMBIE_STATS) 이 집합에 넣기만 하면
// stageExpectedBaseJarmobHp / stageBurstJarmobBaseHp / stageJarmobLoadWindows가 비트 단위로 보존된다.
export const JARMOB_HP_TYPES = new Set([
  'E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07',
  'E34', 'E35', 'E36', 'E37', 'E38', 'E39', 'E40', 'E41', 'E42', 'E43', 'E44', 'E45',
  // 투사체 좀비 15종(E46~E60)도 잡몹이다. hp가 burstEvents의 host와 같게 못박혀 있다(projectileZombieBehavior.js).
  'E46', 'E47', 'E48', 'E49', 'E50', 'E51', 'E52', 'E53', 'E54', 'E55', 'E56', 'E57', 'E58', 'E59', 'E60',
  // 2차 10종(2026-11-07)도 버스트 표 맞교환으로 들어가는 잡몹이다.
  'E61', 'E62', 'E63', 'E64', 'E65', 'E66', 'E67', 'E68', 'E69', 'E70',
  // 블록 좀비 18종(2026-11-14)도 같은 hp 맞교환으로 버스트 표에 들어가는 잡몹이다(lib/blockyZombieRoster.js).
  'E71', 'E72', 'E73', 'E74', 'E75', 'E76', 'E77', 'E78', 'E79', 'E80', 'E81', 'E82', 'E83', 'E84', 'E85', 'E86', 'E87', 'E88',
  // 2차 신규 일반 좀비(2026-11-14). host와 같은 HP로 버스트 행을 맞교환한다. 치프(E89)는 순증이라 넣지 않고,
  // E105(Stage 6 절대 HP)은 기존 종 배수를 타지 않으므로 넣지 않는다.
  // E96(드리블)은 스3에 같은 hp 자리가 없어 40초 순증으로 들어간다 — 치프처럼 밀도 파생(잡몹 맞교환 예산) 밖에 둔다.
  'E93', 'E94', 'E97', 'E99', 'E103',
  // 2차 신규 2차분(wave 2, 2026-11-15): 스1 150초 E07 → E90, 184초 혼합 E01 → E91(같은 hp 맞교환). 치프 E92·E95는 순증이라 넣지 않는다.
  'E90', 'E91',
  // 3차 둘째 묶음(2026-11-17): 스4 168초 E44 → E100, 스5 144초 E07 1기 → E102(같은 hp 16 맞교환). E106(스6 절대 HP)은 E105처럼 넣지 않는다.
  'E100', 'E102',
])

// 사용자 정본(2026-08-16): 모든 정적 좀비 타입은 Stage 1 기준 누적 1.2배 HP 곡선을 쓴다.
// 정수 HP 런타임은 기존과 같은 Math.round를 사용하므로, 예를 들어 E07 16 × 1.2 = 19.2는 19 HP다.
export const STAGE2_SAME_TYPE_HP_MULTIPLIER = 1.2

export function sameTypeZombieHpForStage(baseHp, stageId) {
  const multiplier = EXPANSION_STAGES[stageId]?.existingEnemyHpMultiplier ?? STAGE_HP_MULTIPLIER[stageId]
  return multiplier ? Math.round(baseHp * multiplier) : baseHp
}

// 한 phase에서 1스폰당 잡몹 기대 HP = Σ weights[잡몹]×base.hp. 방어적으로 E01~E06만 합산한다.
function jarmobHpPerSpawn(phase) {
  let sum = 0
  for (const [type, weight] of Object.entries(phase?.weights ?? {})) {
    if (JARMOB_HP_TYPES.has(type)) sum += weight * (ENEMY_STATS[type]?.hp ?? 0)
  }
  return sum
}

// 스테이지 상승 HP 정본: Stage 1 ×1.0 / Stage 2 ×1.2 / Stage 3 ×1.44 / Stage 4 ×1.728.
// 모든 ENEMY_STATS 좀비와 동적 HP를 쓰는 마틸다가 이 표를 공유한다. 도지는 좀비가 아닌 이벤트 몬스터라
// 기존 전용 경로를 유지한다. 이 값은 스폰 밀도·총 HP 예산으로 역산하거나 낮추지 않는다.
const STAGE_HP_MULTIPLIER = { stage2: 1.2, stage3: 1.44, stage4: 1.728, stage5: 1.2 ** 4 }
// 스폰 밀도는 사용자 요청 범위 밖이므로, 기존 밀도 파생식이 사용하던 특수 크루 HP 곡선을 별도로
// 고정한다. 이 값은 실제 크루 HP에는 절대 쓰지 않고, 기존 density 결과만 보존한다.
const DENSITY_DERIVATION_CREW_HP_MULTIPLIER = { stage2: 1.10, stage3: 1.21, stage4: 1.331 }

// 프론트로드가 아닌 평시 웨이브를 뽑기 위한 대표 시각(어느 스테이지의 프론트로드 표에도 없는 값).
const NON_FRONTLOAD_WAVE_TIME = 1

// 배율 적용 전 "웨이브계" 잡몹 기대 총 HP = 지속시간 가중 웨이브 + 프론트로드 1회분 + 중간보강.
// rawWaveSizeForStage/rawMidWaveSize만 사용해 밀도배율과의 순환의존을 회피한다.
//
// 2026-08-07 개정: 30초 격자 8표본 모델을 폐기했다. 옛 격자는
//   (a) 72~90·96~120·192~208·224~240처럼 표본에 안 걸리는 구간(총 56초)을 통째로 못 봤고,
//   (b) 1회성 프론트로드(stage2 t=0/30 ×3, stage3 t=0 ×2)를 "그 30초 내내의 대표값"으로 읽어
//       base를 stage2 +8.7% / stage3 +2.6% 부풀렸다.
// 부푼 base는 c = 앵커×factor/base 를 줄여 √c를 과소산출했고, 그래서 stage2 실전달 총량이
// 목표 ×1.21이 아니라 ×1.082에 안착했다(= "스2가 스1보다 쉽다"의 총량 측 원인).
export function stageExpectedBaseJarmobHp(stageId) {
  const phases = getDefaultWavePhases(stageId)
  const activeAt = (t) => phases.findLast((p) => p.start <= t) ?? phases[0]
  const hasMidWave = MID_WAVE_STAGES.has(stageId)
  let total = 0
  for (const phase of phases) {
    const perSpawn = jarmobHpPerSpawn(phase)
    // 중간 보강은 웨이브마다 1회 = 웨이브와 같은 간격이므로 같은 식으로 가중한다.
    let perWave = rawWaveSizeForStage(phase, stageId, NON_FRONTLOAD_WAVE_TIME) * perSpawn
    if (hasMidWave) perWave += rawMidWaveSize(phase, stageId) * perSpawn
    total += (phase.end - phase.start) * (perWave / WAVE_INTERVAL_SEC)
  }
  // 프론트로드는 1회성이라 구간 평균이 아니라 "평시 웨이브 대비 초과분 × 정확히 1회"로 더한다.
  for (const waveTime of Object.keys(STAGE_FRONTLOAD_WAVES[stageId] ?? {})) {
    const phase = activeAt(Number(waveTime))
    const extra = rawWaveSizeForStage(phase, stageId, Number(waveTime))
      - rawWaveSizeForStage(phase, stageId, NON_FRONTLOAD_WAVE_TIME)
    total += extra * jarmobHpPerSpawn(phase)
  }
  return total
}

// 런타임에 실제 발화하는 버스트의 잡몹 HP(배율 적용 전).
// 반드시 getRuntimeBurstEventsForStage를 쓴다 — Enemies 런타임은 stageRuntime.burstEvents를
// 순회해 SCHEDULE_BURST로 실제 소비하므로 정적/런타임 스케줄이 갈라지면 base와 실스폰이 틀어진다.
// 버스트 count는 리터럴이라 밀도배율을 받지 않는다 → 실전달에서 √c가 1제곱으로만 곱해진다.
export function stageBurstJarmobBaseHp(stageId) {
  let total = 0
  for (const evt of getRuntimeBurstEventsForStage(stageId)) {
    // User-directed repeating reinforcement is additional runtime pressure, not a
    // replacement for the established density curve.
    if (isRepeatingBurstEvent(evt)) continue
    if (!JARMOB_HP_TYPES.has(evt.type)) continue
    total += (evt.count ?? 1) * (ENEMY_STATS[evt.type]?.hp ?? 0)
  }
  return total
}

// 런좀비 크루(RZL 리더 1 + RZC 나머지)의 확정 HP 합. 크루는 잡몹이 아니라 STAGE_HP_MULTIPLIER를
// 쓰므로 √c 정규화 대상이 아니다 — 목표 총량에서 먼저 빼고 나머지를 웨이브·버스트로 채운다.
// 실제 생성 인원은 evt.count가 아니라 RUN_ZOMBIE_CREW_SIZE다(createRunZombieCrewEntries).
export function stageRunCrewFixedHp(stageId) {
  const mult = STAGE_HP_MULTIPLIER[stageId] ?? 1
  const crewHp = Math.round(ENEMY_STATS.RZL.hp * mult)
    + Math.round(ENEMY_STATS.RZC.hp * mult) * (RUN_ZOMBIE_CREW_SIZE - 1)
  let total = 0
  for (const evt of getRuntimeBurstEventsForStage(stageId)) {
    if (evt.formation === RUN_ZOMBIE_CREW_FORMATION) total += crewHp
  }
  return total
}

function stageRunCrewFixedHpForDensity(stageId) {
  const mult = DENSITY_DERIVATION_CREW_HP_MULTIPLIER[stageId] ?? 1
  const crewHp = Math.round(ENEMY_STATS.RZL.hp * mult)
    + Math.round(ENEMY_STATS.RZC.hp * mult) * (RUN_ZOMBIE_CREW_SIZE - 1)
  let total = 0
  for (const evt of getRuntimeBurstEventsForStage(stageId)) {
    if (evt.formation === RUN_ZOMBIE_CREW_FORMATION) total += crewHp
  }
  return total
}

export function stage2GuardChaseFixedHp(stageId) {
  if (stageId !== 'stage2') return 0
  const mult = STAGE_HP_MULTIPLIER[stageId] ?? 1
  const crewHp = Math.round(ENEMY_STATS.RZT.hp * mult)
    + Math.round(ENEMY_STATS.RZG.hp * mult) * (STAGE2_GUARD_CHASE_SIZE - 1)
  return getRuntimeBurstEventsForStage(stageId)
    .filter((evt) => evt.formation === STAGE2_GUARD_CHASE_FORMATION)
    .length * crewHp
}

function stage2GuardChaseFixedHpForDensity(stageId) {
  if (stageId !== 'stage2') return 0
  const mult = DENSITY_DERIVATION_CREW_HP_MULTIPLIER[stageId] ?? 1
  const crewHp = Math.round(ENEMY_STATS.RZT.hp * mult)
    + Math.round(ENEMY_STATS.RZG.hp * mult) * (STAGE2_GUARD_CHASE_SIZE - 1)
  return getRuntimeBurstEventsForStage(stageId)
    .filter((evt) => evt.formation === STAGE2_GUARD_CHASE_FORMATION)
    .length * crewHp
}

// 기존 스폰 밀도 파생에만 남겨 둔 목표 계수다. 절대로 개별 좀비 HP를 결정하거나 낮추지 않는다.
const STAGE_DENSITY_TARGET_FACTOR = {
  stage1: 1,                  // 앵커
  stage2: Math.pow(1.10, 2),  // 1.21 — 2026-08-06 난이도 +10% 조정 유지
  stage3: Math.pow(1.10, 3),  // 1.331
  stage4: Math.pow(1.10, 4),  // 1.4641
  stage5: Math.pow(1.10, 5),  // 1.61051 — 분석 함수(soak·probe)용. 런타임 스폰은 버스트 표만 쓴다
}

// 밀도 배율(모듈 로드시 1회 파생). 이전 스폰 동작을 보존하는 계산값이며 HP 정본과 분리한다.
// 기존 계산은 waveBase×m² + burstJarmobBase×m + crewFixed = 앵커×factor를 풀어 m을 얻는다.
// 여기서 m은 오직 스폰량에만 사용한다. stage1은 앵커라 밀도배율이 없다.
const _STAGE_BLEND_IDS = ['stage1', 'stage2', 'stage3', 'stage4', 'stage5']
// 앵커는 위 주석이 선언한 대로 "stage1 실전달 총량"이어야 한다. stageExpectedBaseJarmobHp는 웨이브
// base만 돌려주므로 버스트(stage1 기준 2336, 총량의 34.8%)를 더해야 정의와 코드가 일치한다.
// 누락 상태에서는 앵커가 작아 m이 과도하게 깎였고, "stage1을 강화할수록 stage2가 상대적으로 쉬워지는"
// 역구조까지 생겼다(stage1 버스트를 늘리면 앵커는 그대로인데 상위 스테이지 목표만 낮게 잡힘).
const _jarmobHpAnchor = stageExpectedBaseJarmobHp('stage1') + stageBurstJarmobBaseHp('stage1')
export const STAGE_JARMOB_HP_MULTIPLIER = {}
export const STAGE_DENSITY_MULTIPLIER = {}
_STAGE_BLEND_IDS.forEach((stageId) => {
  if (stageId === 'stage1') return  // 앵커: 배율 없음
  // 표에 없는 stageId는 NaN이 조용히 전파되므로 앵커 배수 1로 막는다(구 인덱스 방식은 항상 수치를 냈다).
  const factor = STAGE_DENSITY_TARGET_FACTOR[stageId] ?? 1
  const a = stageExpectedBaseJarmobHp(stageId)
  const b = stageBurstJarmobBaseHp(stageId)
  // 호위 추격조는 런크루와 같이 STAGE_HP_MULTIPLIER를 쓰는 확정 HP다 — √c 대상이 아니므로
  // 목표 총량에서 먼저 뺀다. 빼지 않으면 그만큼 웨이브·버스트가 과다 계상돼 m이 더 깎인다.
  const remaining = _jarmobHpAnchor * factor - stageRunCrewFixedHpForDensity(stageId) - stage2GuardChaseFixedHpForDensity(stageId)
  // ⚠ remaining ≤ 0 = 런크루 확정 HP만으로 목표 총량을 넘겨 웨이브를 0으로 깎아도 factor를 못 맞추는
  //   상태다. 그때는 배율을 0으로 붕괴시키는 대신 하한 0.5로 막고 factor 표/크루 횟수를 고쳐야 한다.
  const density = remaining > 0 ? (-b + Math.sqrt(b * b + 4 * a * remaining)) / (2 * a) : 0.5
  STAGE_JARMOB_HP_MULTIPLIER[stageId] = STAGE_HP_MULTIPLIER[stageId]
  STAGE_DENSITY_MULTIPLIER[stageId] = density
})

// 현재 잡몹계 기대 총 HP = 웨이브 base×밀도×HP + 버스트 잡몹 base×HP + 특수 크루 HP.
// HP는 사용자의 누적 정본, 밀도는 기존 파생값을 각각 적용한다.
export function stageExpectedJarmobHp(stageId) {
  const hpMultiplier = STAGE_JARMOB_HP_MULTIPLIER[stageId] ?? 1
  const densityMultiplier = STAGE_DENSITY_MULTIPLIER[stageId] ?? 1
  return stageExpectedBaseJarmobHp(stageId) * densityMultiplier * hpMultiplier
    + stageBurstJarmobBaseHp(stageId) * hpMultiplier
    + stageRunCrewFixedHp(stageId)
    + stage2GuardChaseFixedHp(stageId)
}

// 구간별 잡몹계 부하 곡선(HP/s). 총량이 같아도 배분이 다르면 체감 난이도가 뒤집히므로,
// "스2의 어떤 구간도 같은 시각 스1보다 크게 낮지 않다"를 회귀로 지킬 수 있게 하는 분석 함수다.
// 웨이브·중간보강은 phase가 구간과 겹치는 길이만큼 분배하고, 프론트로드/버스트는 발생 시각 구간에 얹는다.
export function stageJarmobLoadWindows(stageId, windowSec = 20, totalSec = 240) {
  const phases = getDefaultWavePhases(stageId)
  const activeAt = (t) => phases.findLast((p) => p.start <= t) ?? phases[0]
  const hasMidWave = MID_WAVE_STAGES.has(stageId)
  const hpMultiplier = STAGE_JARMOB_HP_MULTIPLIER[stageId] ?? 1
  const densityMultiplier = STAGE_DENSITY_MULTIPLIER[stageId] ?? 1
  const count = Math.ceil(totalSec / windowSec)
  const buckets = new Array(count).fill(0)
  const bucketAt = (sec) => Math.min(count - 1, Math.max(0, Math.floor(sec / windowSec)))

  for (const phase of phases) {
    const perSpawn = jarmobHpPerSpawn(phase)
    let perWave = rawWaveSizeForStage(phase, stageId, NON_FRONTLOAD_WAVE_TIME) * perSpawn
    if (hasMidWave) perWave += rawMidWaveSize(phase, stageId) * perSpawn
    const hpPerSec = (perWave / WAVE_INTERVAL_SEC) * densityMultiplier * hpMultiplier
    for (let i = 0; i < count; i += 1) {
      const overlap = Math.min((i + 1) * windowSec, phase.end) - Math.max(i * windowSec, phase.start)
      if (overlap > 0) buckets[i] += overlap * hpPerSec
    }
  }
  for (const waveTime of Object.keys(STAGE_FRONTLOAD_WAVES[stageId] ?? {})) {
    const sec = Number(waveTime)
    const phase = activeAt(sec)
    const extra = rawWaveSizeForStage(phase, stageId, sec)
      - rawWaveSizeForStage(phase, stageId, NON_FRONTLOAD_WAVE_TIME)
    buckets[bucketAt(sec)] += extra * jarmobHpPerSpawn(phase) * densityMultiplier * hpMultiplier
  }
  for (const evt of getRuntimeBurstEventsForStage(stageId)) {
    if (evt.formation === RUN_ZOMBIE_CREW_FORMATION) {
      const mult = STAGE_HP_MULTIPLIER[stageId] ?? 1
      buckets[bucketAt(evt.sec)] += Math.round(ENEMY_STATS.RZL.hp * mult)
        + Math.round(ENEMY_STATS.RZC.hp * mult) * (RUN_ZOMBIE_CREW_SIZE - 1)
    } else if (evt.formation === STAGE2_GUARD_CHASE_FORMATION) {
      const mult = STAGE_HP_MULTIPLIER[stageId] ?? 1
      buckets[bucketAt(evt.sec)] += Math.round(ENEMY_STATS.RZT.hp * mult)
        + Math.round(ENEMY_STATS.RZG.hp * mult) * (STAGE2_GUARD_CHASE_SIZE - 1)
    } else if (JARMOB_HP_TYPES.has(evt.type)) {
      buckets[bucketAt(evt.sec)] += (evt.count ?? 1) * (ENEMY_STATS[evt.type]?.hp ?? 0) * hpMultiplier
    }
  }
  return buckets.map((hp) => hp / windowSec)
}

export function stageHpOverride(type, stageId) {
  // 스테이지 절대 HP 표(stage.absoluteHpOverrides — 2026-11-29 Stage 7 밥줄 RDZ 36): 표에 있는 종만 기존 종 배율 대신 이 값.
  // 보스 소환·오버타임·웨이브 구성 HP도 모두 이 함수를 지나므로 한 곳에서 같다. 표가 없는 스테이지(1~6)는 아래 그대로.
  const absolute = EXPANSION_STAGES[stageId]?.absoluteHpOverrides?.[type]
  if (Number.isFinite(absolute) && absolute > 0) return absolute === ENEMY_STATS[type]?.hp ? undefined : { hp: absolute }
  // 산타(XSG·XSL)는 스테이지와 무관한 고정 HP다 — 어느 스테이지든 초반 무기로 잡히는 보너스 몸(lib/santaEvent.js).
  // 마을 좀비(E107~E112)는 표의 절대 HP 그대로(스7 기존 종 배율 2.986을 타지 않는다).
  // 시장 좀비(E113~E119)도 표의 절대 HP 그대로(스8 기존 종 배율 3.5832를 타지 않는다).
  if (isExpansionEnemy(type) || isExpansionBoss(type) || isNovel2AbsoluteHp(type) || isVillageAbsoluteHp(type) || isMarketAbsoluteHp(type) || isSantaType(type)) return undefined
  const base = ENEMY_STATS[type]
  if (!base) return undefined
  const hp = sameTypeZombieHpForStage(base.hp, stageId)
  return hp === base.hp ? undefined : { hp }
}

// ── 이벤트 몬스터 "춤추는 도지" (2026-07-14) ─────────────────────────────────
// 모든 스테이지(1·2·3)의 60초 시점에 스테이지 중앙(0,0)에서 주인공 2배 크기로 1회 등장한다.
// 무해(정지·비추격) 개체로 플레이어 무기로만 처치 — 처치 시 보물상자를 드랍하고, 상자는
// 1.5초 뒤 "퍽" 열리며 주변에 평소보다 많은 황금코인을 산포한다(연출 배선은 DancingDogeEvent/
// TreasureChest, 코인 산포는 아래 dogeTreasureCoinPositions).
export const DOGE_SPAWN_SEC = 60
export const DOGE_SPAWN_POS = [0, 0, 0]   // 스테이지 가운데
// DancingDoge rest-pose raw height(발바닥→귀끝) ≈ 1.5 units(scale 1, DogeMesh 지오메트리 기준).
// 주인공 월드 키의 2배가 되도록 스케일을 이 raw 높이로부터 역산한다(2배 스펙을 구조적으로 보장).
const DOGE_RAW_HEIGHT = 1.5
export const DOGE_SCALE = Number(((2 * PLAYER_MESH_WORLD_HEIGHT) / DOGE_RAW_HEIGHT).toFixed(3))
// 이벤트 보너스 몬스터 HP — 60초 시점 DPS로 "몇 초 안에" 잡히는 수준(E06 320보다 낮게 200 기준).
// 스테이지 상승 곡선(+10%/스테이지)을 잡몹·보스와 동일 철학으로 적용(1.0 / 1.10 / 1.21 / 1.331).
export const DOGE_BASE_HP = 200
const DOGE_STAGE_HP_MULTIPLIER = { stage2: 1.10, stage3: 1.21, stage4: 1.331, stage5: 1.4641 }
// 보물상자 코인 잭팟: 일반 처치(코인 1)·보스(코인 5)보다 확실히 많은 12개를 원형 산포한다.
export const DOGE_COIN_COUNT = 12
const DOGE_COIN_RING_MIN = 0.3
const DOGE_COIN_RING_MAX = 1.4

export function dogeHpForStage(stageId) {
  return Math.round(DOGE_BASE_HP * (DOGE_STAGE_HP_MULTIPLIER[stageId] ?? 1))
}

// 도지 도주(황금고블린) 파라미터/순수 로직은 lib/dogeEscape.js 참조 —
// DancingDogeEvent(프레임 이동)와 공유하므로 순환 의존을 피해 lib로 분리했다.

// 60초 도달 시 1회만 스폰. alreadySpawned 가드로 중복 스폰을 막는다(모든 스테이지 공통).
export function shouldSpawnDoge(sec, alreadySpawned) {
  return !alreadySpawned && sec >= DOGE_SPAWN_SEC
}

// 상자 오픈 시 중심 주변 링에 코인 count개 산포할 위치. 각기 다른 좌표라야 GoldCoin이
// 좌표 시드로 서로 다른 방향으로 튀어 뭉치지 않는다(뿌리는 연출 성립).
export function dogeTreasureCoinPositions(center, count = DOGE_COIN_COUNT, random = Math.random) {
  const [cx, , cz] = center
  const positions = []
  for (let i = 0; i < count; i++) {
    const ang = (i / count) * Math.PI * 2 + random() * 0.6
    const r = DOGE_COIN_RING_MIN + random() * (DOGE_COIN_RING_MAX - DOGE_COIN_RING_MIN)
    positions.push([cx + Math.sin(ang) * r, 0.13, cz + Math.cos(ang) * r])
  }
  return positions
}

export function pickTypeByWeightExcluding(weights, excludedType) {
  const entries = Object.entries(weights).filter(([type, weight]) => type !== excludedType && weight > 0)
  if (entries.length === 0) return null
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0)
  const r = Math.random() * total
  let acc = 0
  for (const [type, weight] of entries) {
    acc += weight
    if (r <= acc) return type
  }
  return entries[0][0]
}

let _uid   = 0
let _textbookId = 0
let _coinId = 0
// Terry 2026-11-15 pick: REEBOO puff x5 flung out on every kill, ADDED on top of the untouched
// death collapse / shatter (createDeathCollapseEntry above is unchanged). Size follows the body scale.
function spawnKillPuff(dropData) {
  const pos = dropData.pos
  const scale = Math.min(2.5, Math.max(0.8, (dropData.visualScale ?? 0.333) * 3))
  spawnVfxBurst(VFX_BURST.KILL_PUFF, pos[0], 0, pos[2], scale)
}

let _collapseId = 0
let _chestId = 0

// Per-kill death visual (impact.deathStyleOverride → the death queue's Uint8 code). 0 = normal death pool,
// 1 = shatter5 (eraser bomb), 2 = knock-flight (lib/knockFlightDeath.js — Sltera hits today).
export const DEATH_STYLE_CODE = Object.freeze({ DEFAULT: 0, SHATTER5: 1, KNOCK_FLIGHT: 2 })
export function encodeDeathStyleOverride(style) {
  return style === 'shatter5' ? DEATH_STYLE_CODE.SHATTER5 : style === KNOCK_FLIGHT_DEATH_STYLE ? DEATH_STYLE_CODE.KNOCK_FLIGHT : DEATH_STYLE_CODE.DEFAULT
}
export function decodeDeathStyleOverride(code) {
  return code === DEATH_STYLE_CODE.SHATTER5 ? 'shatter5' : code === DEATH_STYLE_CODE.KNOCK_FLIGHT ? KNOCK_FLIGHT_DEATH_STYLE : undefined
}

// One death visual per kill. styleOverride = knock-flight (non-boss, non-Matilda) → the body tumbles away and pops
// into puffs (KnockFlightDeathLayer; the purified student appears after the pop) INSTEAD of the collapse + kill puff
// + purified student below. Every other kill is exactly as before. dropData.dirX/dirZ = fling direction (optional).
export function emitEnemyDeathVisual(dropData, collapses, flightPool = knockFlightDeathPool) {
  if (dropData?.styleOverride === KNOCK_FLIGHT_DEATH_STYLE && dropData.pos && !dropData.isMatilda && dropData.type && !isBossType(dropData.type)) {
    const pos = dropData.pos
    const slot = spawnKnockFlightDeath(flightPool, pos[0], pos[1], pos[2], dropData.dirX ?? 0, dropData.dirZ ?? 0, dropData.visualScale, crowdPalette(dropData.type, ZOMBIE_PALETTE[dropData.type] ?? ZOMBIE_PALETTE.E01))
    if (slot >= 0) return KNOCK_FLIGHT_DEATH_STYLE
  }
  // opt #4 (2026-12-20): drawn by the pooled EnemyDeathCollapseLayer; the per-kill React mount is only the fallback
  // (no layer mounted, or a Studio part tuning on the collapse items).
  const entry = createDeathCollapseEntry(++_collapseId, dropData)
  if (!spawnPooledDeathCollapse(entry)) pushBounded(collapses, entry, 12)
  spawnKillPuff(dropData)
  emitPurifiedStudentForDeath(dropData)
  return 'collapse'
}

// 15 = E07(웃는얼굴 좀비). 시뮬레이션은 다른 잡몹과 같은 풀을 쓰고, 몸통만
// ProceduralFaceZombieLayer가 그린다(ZombieInstanceLayer는 그림자/체력바/스폰연기만 담당).
const STANDARD_POOL_TYPE_MAX = 16
export const MAX_CONCURRENT_ZOMBIES = MAX_ENEMIES
export const OVERTIME_REINFORCEMENT_START_SEC = 240
export const OVERTIME_REINFORCEMENT_INTERVAL_SEC = 30
export const OVERTIME_REINFORCEMENT_COUNT = 30
export const OVERTIME_ESCALATION_START_SEC = 300
export const OVERTIME_ESCALATION_SPAWNS_PER_STEP = 3
// 런타임에서는 더 이상 쓰지 않는다(마릿수는 POST_EXIT_WAVE_GROWTH_RATE로 이전) — 테스트 참조용으로만 남는다.
export const OVERTIME_ESCALATION_RATE = 0.1
// 마릿수 램프는 MAX_ENEMIES(150) 천장에서 멈춘다 — clampZombieSpawnRequest가 `150 - alive`로
// 잘라내므로 요청을 아무리 키워도 필드는 150에서 포화한다. 그런데 플레이어 레벨업에는 상한이
// 없어서(xpCurve 무한 기하급수) 포화 이후로는 플레이어만 계속 강해지고, "고득점 vs 탈출"의
// 손익분기가 사라진다. 그래서 개체 HP를 90초 계단으로 따로 올려 천장 위에서도 압박이 자라게 한다.
//
// HP만 올리고 damage/speed는 건드리지 않는다:
//  - 구조: ENEMY_RUNTIME_DAMAGE/SPEED는 타입 인덱스 lookup(enemySimulation.js)이고 풀에는
//    개체별 damage/speed 칼럼이 없다. hp/maxHp만이 개체별로 저장되는 스탯이다.
//  - 설계: 접촉 피해는 개체마다 ENEMY_CONTACT_COOLDOWN_MS(500ms) 쿨다운을 따로 갖는다.
//    즉 "동시에 몸에 닿아 있는 마릿수"가 곧 피격 DPS다. HP를 올리면 플레이어가 군중을 깎아
//    숨 쉴 틈을 만들지 못하게 되고, 그 결과 접촉 개체 수가 늘어 피격 DPS가 따라 오른다.
//    damage를 직접 올리면 어느 시점부터 한 번 스치면 즉사하는 절벽이 생겨 "조금만 더 버틴다"는
//    저울질 자체가 사라지고, speed를 올리면 카이팅이 불가능해져 곡선이 아니라 벽이 된다.
export const OVERTIME_HP_ESCALATION_RATE = 0.1
const STAGE1_OVERTIME_MIXED_TYPES = Object.freeze(['E01', 'E02', 'E03', 'E05', 'E06', 'E07'])
const DEFAULT_OVERTIME_MIXED_TYPES = Object.freeze(['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07'])
const MAX_SPECIAL_ENEMIES = 3
const MAX_RUNTIME_QUEUE = 256
const EMPTY_IMPACT = Object.freeze({})
const SCHEDULE_GOLD = 1
const SCHEDULE_DOGE = 2
const SCHEDULE_BURST = 5
const SCHEDULE_MATILDA = 6
const SCHEDULE_OVERTIME = 7
const SCHEDULE_DOMINANCE_SWARM = 8
const SCHEDULE_SCREEN_FILL = 9
// Stage 5 전교 호출 펄스(a = 펄스 버퍼 슬롯). 펄스 시각 도달 시 레인 양끝에 1기씩.
const SCHEDULE_STAGE5_CALL_LANE = 10
// 보스 소환(a = 보스 x, b = 보스 z). B10 교무회의 소집 E54·E86·E103 3기 링(2026-12-12 재조정, 옛 E57·E51·E54).
const SCHEDULE_BOSS_SUMMON = 11
// 확장 보스 소환(a = 보스 typeCode, b = 미사용). Stage 6 B05 '운동장 10바퀴' E21×6 트랙 6지점.
const SCHEDULE_EXPANSION_SUMMON = 12
// 트랙 계주 대열(track_lanes, Stage 6 124초) 직전 호루라기 리드. 보스 소환 경고(B05 summon.warningMs 1,200ms)와 같은 길이.
export const TRACK_LANE_CUE_LEAD_SEC = 1.2
// A8 ②(stage6) 나눠 내기 방출: 프레임 루프는 시각이 된 몸이 있다는 신호만 올리고, 몸은 스케줄러(RAF)에서 드레인 큐에 넣는다.
const SCHEDULE_STAGGER_RELEASE = 13

export function isPooledEnemyType(type) {
  const code = enemyTypeToCode(type)
  // Boss meshes (including the current stage2-boss-v2 B02) are rendered by
  // Enemy/ZombieMesh. ZombieInstanceLayer intentionally has no boss body mesh.
  // Track B 신규 12종(37~48)도 풀 경로다 — 특수 적 경로는 동시 3마리가 상한이라
  // 여기서 빠지면 네 번째부터 조용히 스폰이 버려진다.
  return (code >= 1 && code <= STANDARD_POOL_TYPE_MAX || isExpansionEnemy(type) || isNovelZombieType(code) || isProjectileZombieType(code)
    || isNovel2ImplementedTypeCode(code) || isVillageNovel2TypeCode(code) || isMarketTypeCode(code) || code === ROAD_ZOMBIE_TYPE_CODE
    || code === SANTA_GIFT_TYPE_CODE || code === SANTA_SLEIGH_TYPE_CODE)
    && !isBossType(type)
}

export function shouldScheduleBurst(fired, elapsedSec, eventSec) {
  return !fired && elapsedSec >= eventSec
}

// "아레나가 비었나" 판정용 대기열 집계. 스케줄 링버퍼에는 좀비와 무관한 SCHEDULE_GOLD도 섞여 있어서,
// 통짜 scheduleCount를 쓰면 골드가 예약된 20~28초마다 "안 비었다"로 오판해 채우기가 늦어진다. 좀비를 만들어내는 종류만 센다.
export function countPendingZombieSchedules(queue) {
  if (!queue?.scheduleKind) return 0
  const capacity = queue.scheduleKind.length
  const pending = Math.min(queue.scheduleCount ?? 0, capacity)
  let count = 0
  for (let offset = 0; offset < pending; offset += 1) {
    const kind = queue.scheduleKind[(queue.scheduleRead + offset) % capacity]
    if (kind === SCHEDULE_BURST || kind === SCHEDULE_OVERTIME || kind === SCHEDULE_MATILDA || kind === SCHEDULE_DOGE || kind === SCHEDULE_DOMINANCE_SWARM || kind === SCHEDULE_SCREEN_FILL
      || kind === SCHEDULE_STAGE5_CALL_LANE || kind === SCHEDULE_BOSS_SUMMON || kind === SCHEDULE_EXPANSION_SUMMON) count += 1
  }
  return count
}

// The empty-screen check uses the actual camera rectangle. The renderer's
// culling margin is intentionally excluded because it can be offscreen.
export function isInsideScreenBounds(bounds, x, z) {
  return Number.isFinite(x) && Number.isFinite(z)
    && Number.isFinite(bounds?.minX) && Number.isFinite(bounds?.maxX)
    && Number.isFinite(bounds?.minZ) && Number.isFinite(bounds?.maxZ)
    && x >= bounds.minX && x <= bounds.maxX && z >= bounds.minZ && z <= bounds.maxZ
}

export function countVisiblePooledEnemies(pool, bounds, playerX, playerZ) {
  if (!pool || !bounds) return 0
  const highest = Number.isInteger(pool.highestActive) ? pool.highestActive : -1
  let count = 0
  for (let index = 0; index <= highest; index += 1) {
    if (pool.active[index] !== 1) continue
    if (isInsideScreenBounds(bounds, pool.posX[index], pool.posZ[index])) count += 1
  }
  return count
}

export function countVisibleEnemyBodies(bodies, bounds, playerX, playerZ) {
  if (!bodies || !bounds) return 0
  let count = 0
  for (const body of bodies.values()) {
    if (body?._enemyDead) continue
    if (typeof body?.isValid === 'function' && !body.isValid()) continue
    const position = body?.translation?.()
    if (isInsideScreenBounds(bounds, position?.x, position?.z)) count += 1
  }
  return count
}

// 화면 사각형을 margin(u)만큼 넓힌 안쪽의 살아 있는 풀 좀비 수 — 화면 안 + 걸어 들어오는 중.
const nearBoundsScratch = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }
export function countNearPooledEnemies(pool, bounds, margin = SCREEN_FILL.nearMarginUnits) {
  nearBoundsScratch.minX = bounds.minX - margin
  nearBoundsScratch.maxX = bounds.maxX + margin
  nearBoundsScratch.minZ = bounds.minZ - margin
  nearBoundsScratch.maxZ = bounds.maxZ + margin
  return countVisiblePooledEnemies(pool, nearBoundsScratch)
}

// React special은 reveal 중 아직 body가 없더라도 살아 있다. 사망/삭제 대기는 즉시 제외한다.
export function countAliveSpecialZombies(entries, pendingRemovals = [], bodies = enemyBodies) {
  let count = 0
  for (const entry of entries ?? []) {
    if (!ENEMY_STATS[entry.type] || pendingRemovals.includes(entry.id)) continue
    const body = bodies?.get(entry.id)
    if (body?._enemyDead || (typeof body?.isValid === 'function' && !body.isValid())) continue
    count += 1
  }
  return count
}

// 스테이지 로스터 순환(lib/stageRosterRotation.js) — 정규 경로의 host 1마리를 기한 지난 신규 종으로 1:1로 맞바꾼다.
// cache.rosterRotation이 없으면(테스트가 만든 맨 캐시) 그대로 돌려준다. 시계는 실제 경과 시간이고,
// 헤드리스 프로브처럼 스토어 시계를 쓰지 않는 곳은 cache.rosterRotationClock()으로 자기 시계를 넘긴다.
const rosterRotationHpOf = (type) => ENEMY_STATS[type]?.hp ?? 0
// 2026-11-21 웨이브 표준(lib/waveComposition.js): 스테이지 1~6은 '밥줄 1종 70% + 특수 2~3종 30%' 웨이브 구성 규칙,
// 표가 없는 스테이지(7~10)는 옛 순환 그대로. 같은 cache.rosterRotation 자리에 들어가고 아래 세 함수가 종류로 갈라 부른다.
export function createStageRosterRotation(stageId) {
  if (hasWaveStandard(stageId)) {
    return createWaveComposer(stageId, {
      hpOf: (type) => stageHpOverride(type, stageId)?.hp ?? ENEMY_STATS[type]?.hp ?? 0,
      statsOf: (type) => ENEMY_STATS[type] ?? null,
      // 급(light/mid/heavy/giant) 판정 HP: 절대 HP 종이 섞인 스테이지(absoluteHpOverrides가 있는 Stage 7)는 실효 HP를 기존 종 배율로 나눈
      // '기본 단위' HP로 잰다 — 기존 종(base × 배율)과 절대 HP 종(RDZ 36·마을 좀비)이 같은 잣대에 선다. 다른 스테이지는 넘기지 않는다(기본 HP 그대로).
      classHpOf: stageClassHpOf(stageId),
      aliveOf: countPooledType,
      // v2(2026-11-22): 트렁크 순환이 낼 종을 먼저 정하고 그 급을 지켜 웨이브 종으로 바꾼다.
      rotation: createRosterRotation(stageId, { hpOf: rosterRotationHpOf }),
    })
  }
  return createRosterRotation(stageId, { hpOf: rosterRotationHpOf })
}
// 실제로 스폰된 몸 하나를 순환/웨이브 규칙에 확정한다. 웨이브 규칙은 entry.statOverride에 밥줄 HP 맞춤·특수 강화(HP·크기)를 쓴다.
// 웨이브 규칙 v3: 밥줄로 못 바꾸는 몸(원거리·거대) 옆에 더 낼 보충 밥줄 몸을 돌려준다(부르는 쪽이 같은 묶음 끝에 붙인다).
export function noteStageRosterSpawn(state, entry, sec) {
  if (state?.kind === 'wave') {
    const extras = noteWaveSpawn(state, entry, sec)
    return extras.length ? extras.map((extra) => ({ id: ++_uid, ...extra })) : extras
  }
  noteRosterRotationSpawn(state, entry?.type, sec)
  return null
}
function rosterRotationNowSec() {
  return getRuntimeElapsedMs(useGameStore.getState().elapsedMs) / 1000
}
export function rotateRegularSpawnType(cache, type, sec = cache?.rosterRotationClock ? cache.rosterRotationClock() : rosterRotationNowSec()) {
  const state = cache?.rosterRotation
  return state?.kind === 'wave' ? pickWaveType(state, type, sec) : pickRosterRotationType(state, type, sec)
}
// 우세 무리: 웨이브 구성은 같고, 채우기처럼 그 스테이지 표에 아직 안 나온 종은 내지 않는다(그 몸은 밥줄이 된다).
export function composeDominanceSpawnType(cache, type, sec = cache?.rosterRotationClock ? cache.rosterRotationClock() : rosterRotationNowSec()) {
  const state = cache?.rosterRotation
  return state?.kind === 'wave' ? pickWaveType(state, type, sec, false, false, true) : pickRosterRotationType(state, type, sec)
}
// 형태 버스트(ring/pincer…): 위치·타입은 작성 그대로, E05 탱커 감축 계수(5번째마다 신규 종)만 탄다.
// 웨이브 표준 v3: 트렁크에서 순환을 타지 않던 고정 행(스5 호출 레인)을 웨이브 구성에만 맞춘다. 웨이브 표가 없으면 그대로.
export function composeFixedSpawnType(cache, type, sec = cache?.rosterRotationClock ? cache.rosterRotationClock() : rosterRotationNowSec()) {
  const state = cache?.rosterRotation
  return state?.kind === 'wave' ? pickWaveType(state, type, sec, false, true) : type
}
export function rotateFormationSpawnType(cache, type, sec = cache?.rosterRotationClock ? cache.rosterRotationClock() : rosterRotationNowSec()) {
  const state = cache?.rosterRotation
  return state?.kind === 'wave' ? pickWaveType(state, type, sec, true) : pickRosterTankType(state, type, sec)
}

// 빈 화면 채우기 묶음(lib/screenFill.js): 지금 시각·이 스테이지 웨이브 구성으로 count마리. 자리를 못 받은 몸은 건너뛴다(다음 프레임에 모자란 만큼 다시 부른다).
export function buildScreenFillBatch(cache, count, random = Math.random) {
  const state = cache.rosterRotation
  const sec = cache.rosterRotationClock ? cache.rosterRotationClock() : rosterRotationNowSec()
  const batch = []
  const taken = []
  for (let index = 0; index < count; index += 1) {
    // 웨이브 표가 없는 스테이지(9·10 초안)는 그 스테이지 우세 무리 종으로.
    const type = state?.kind === 'wave'
      ? pickWaveFillType(state, sec)
      : rotateRegularSpawnType(cache, createDominanceSwarmSpawnPlan({ spawnCount: 1 }, { stageId: cache.id }, random)[0].type)
    const pos = isExpansionStage(cache.id)
      ? expansionEdgeSpawnPosition(type, cache.id, playerPos, cache.bounds, taken, cache.obstacles, random, ENEMY_STATS[type]?.scale, screenBounds)
      : spawnPosForBurstType(type, cache.bounds, taken, random, cache.obstacles)
    if (!pos) continue
    taken.push(pos)
    batch.push({ id: ++_uid, type, pos, statOverride: stageHpOverride(type, cache.id), screenFill: true })
  }
  return batch
}

// 뒤처진 좀비 옮기기(lib/screenFill.js): 화면 끝에서 moveMarginUnits보다 먼 단순 추격 좀비를 먼 순서로 count마리까지 플레이어가 가는 쪽 화면 바로 밖으로 옮긴다.
// 새 몸은 만들지 않는다. 보스·마틸다는 풀 밖이고, 자리·동작 상태를 들고 있는 특수종과 치프에 묶인 몸·지휘받는 몸·세일 손님은 건드리지 않는다.
const LEFT_BEHIND_MOVE_CODES = new Set(['E01', 'E02', 'E03', 'E07', 'E19', 'RDZ', 'E113'].map(enemyTypeToCode))
export function moveLeftBehindZombies(pool, novel2, cache, count, facing = playerFacing, random = Math.random) {
  const margin = SCREEN_FILL.moveMarginUnits
  const taken = []
  while (taken.length < count) {
    let far = -1
    let farDistSq = 0
    for (let index = 0; index <= pool.highestActive; index += 1) {
      if (!pool.active[index] || !LEFT_BEHIND_MOVE_CODES.has(pool.type[index]) || pool.saleShop[index] >= 0) continue
      const x = pool.posX[index]
      const z = pool.posZ[index]
      const distSq = (x - playerPos.x) ** 2 + (z - playerPos.z) ** 2
      if (distSq <= farDistSq || isInsideExpandedScreenRect(x, z, screenBounds, margin) || novel2.isChiefMinion(pool, index) || novel2.isCommanded(index)) continue
      far = index
      farDistSq = distSq
    }
    if (far < 0) break
    const type = enemyTypeFromCode(pool.type[far])
    const pos = leftBehindMovePosition(type, playerPos, facing, cache.bounds, taken, cache.obstacles, random, ENEMY_STATS[type]?.scale, screenBounds)
    // 화면 밖에 설 자리가 없거나(화면이 맵을 다 덮음) 옮겨도 더 가까워지지 않으면 그만둔다.
    if (!pos || (pos[0] - playerPos.x) ** 2 + (pos[1] - playerPos.z) ** 2 >= farDistSq) break
    pool.relocateIndex(far, pos[0], pos[1])
    taken.push([pos[0], 0, pos[1]])
  }
  return taken.length
}

// The scheduler and clock harness consume this same safe/capped authoring path.
// formation: 'assembly_row'(조회 줄, side top/bottom/gate/auto) · 'track_lanes'(트랙 6지점) · 없음/'ring_safe_candidates'(기본 링).
// 줄·트랙은 좌표를 한꺼번에 받고, 자리를 못 받은 개체는 건너뛴다(skip_individual). 상한은 먼저 clampZombieSpawnRequest로 자른다.
// 'shop_doors'(Stage 7 가게 문 앞 기습): 빈 앵커(플레이어 3u 밖, 이미 선 같은 종이 없는 문)부터 채우고, 못 받은 몫은 아래 일반 링 규칙으로 낸다.
function livePooledPositionsOf(type) {
  const code = enemyTypeToCode(type)
  const out = []
  if (!enemyPool?.active) return out
  for (let index = 0; index <= enemyPool.highestActive; index += 1) {
    if (enemyPool.active[index] === 1 && enemyPool.type[index] === code) out.push([enemyPool.posX[index], 0, enemyPool.posZ[index]])
  }
  return out
}
export function stageClassHpOf(stageId) {
  const stage = EXPANSION_STAGES[stageId]
  const mult = stage?.existingEnemyHpMultiplier
  if (!stage?.absoluteHpOverrides || !(mult > 0)) return undefined
  return (type) => (stageHpOverride(type, stageId)?.hp ?? ENEMY_STATS[type]?.hp ?? 0) / mult
}
export function buildExpansionBurstBatch(cache,evt,counts,random=Math.random) {
  const count=clampZombieSpawnRequest(evt.count??1,counts)
  const batch=[],taken=[]
  if(evt.formation==='shop_doors'){
    const doors=expansionShopDoorPositions(evt.type,cache.id,playerPos,cache.bounds,count,cache.obstacles??[],[],livePooledPositionsOf(evt.type),ENEMY_STATS[evt.type]?.scale??1)
    for(const pos of doors){taken.push(pos);batch.push({id:++_uid,type:evt.type,pos,statOverride:stageHpOverride(evt.type,cache.id),shopDoor:true})}
    for(let index=doors.length;index<count;index++){
      const pos=expansionSpawnPosition(evt.type,cache.id,playerPos,cache.bounds,taken,cache.obstacles,random,ENEMY_STATS[evt.type]?.scale,screenBounds)
      if(!pos)continue
      taken.push(pos)
      batch.push({id:++_uid,type:evt.type,pos,statOverride:stageHpOverride(evt.type,cache.id)})
    }
    return batch
  }
  // 'sale_crowd'(Stage 8 반짝 세일 「떨이 손님」, lib/expansionSpawns.js): 세일 판매처의 가게 문 2곳에 3마리씩, 세일 창 동안 판매처로 걷는다.
  // 종은 작성 그대로(밥줄 E113 — 웨이브 구성은 실제 스폰 확정 때 센다). 판매처가 하나도 없으면 아래 일반 링 규칙으로 낸다.
  if(evt.formation===SALE_CROWD_FORMATION){
    const nowSec=cache?.rosterRotationClock?cache.rosterRotationClock():rosterRotationNowSec()
    const crowd=buildSaleCrowdSpawns(cache.id,evt,playerPos,cache.bounds,count,cache.obstacles??[],{nowSec,scale:ENEMY_STATS[evt.type]?.scale??1})
    if(crowd.length>0){
      for(const c of crowd) batch.push({id:++_uid,type:c.type,pos:c.pos,statOverride:stageHpOverride(c.type,cache.id),shopDoor:true,saleCrowd:c.saleCrowd??undefined})
      return batch
    }
  }
  const fixed=evt.formation==='assembly_row'
    ? expansionRowPositions(evt.type,cache.id,playerPos,cache.bounds,screenBounds,count,evt.side??'top',cache.obstacles)
    : evt.formation==='track_lanes'
      ? expansionTrackLanePositions(evt.type,cache.id,playerPos,cache.bounds,count,cache.obstacles,[],screenBounds)
      : null
  if(fixed){
    for(const pos of fixed) batch.push({id:++_uid,type:evt.type,pos,statOverride:stageHpOverride(evt.type,cache.id)})
    return batch
  }
  for(let index=0;index<count;index++) {
    const authoredType=evt.mixedTypes?evt.mixedTypes[index%evt.mixedTypes.length]:evt.type
    // 형태 없는 정규 행만 로스터 순환을 탄다. 보스·코인은 host가 아니라 그대로다.
    const type=evt.formation?rotateFormationSpawnType(cache,authoredType):rotateRegularSpawnType(cache,authoredType)
    const pos=expansionSpawnPosition(type,cache.id,playerPos,cache.bounds,taken,cache.obstacles,random,ENEMY_STATS[type]?.scale,screenBounds)
    if(!pos)continue
    taken.push(pos)
    batch.push({id:++_uid,type,pos,statOverride:stageHpOverride(type,cache.id)})
  }
  return batch
}
// 확장 보스 소환 한 번의 몸들(summon = EXPANSION_BOSSES[보스].summon). 게임과 실측 프로브(lib/stageRuntimeProbe.js)가 함께 쓴다 —
// 따로 두었을 때 프로브만 손님 표식을 빠뜨려, 노점 뒤에 선 소환 좀비를 실측이 보지 못했다(2026-12-23).
// 좌표는 소환 전체 크기(트랙 6지점)에서 고른 뒤 이번에 낼 수만큼 자른다 — 재시도가 앞 N지점만 쓰면
// 플레이어 근처 지점에 걸려 몫이 빠진다. 천장(150)은 build 안의 clamp와 이 slice가 함께 지킨다.
// summon.saleTag(Stage 8 B12 '떨이 손님 호출'): 떨이 표시 + 호출 순간 로사리 자리로 몰려가기(lib/expansionSpawns.js bossSummonSaleTag).
export function buildBossSummonBatch(cache, summon, requested, counts) {
  const batch = buildExpansionBurstBatch(cache, { type: summon.type, count: summon.count, formation: summon.formation }, counts)
    .slice(0, clampZombieSpawnRequest(requested, counts))
  const tag = summon.saleTag
    ? bossSummonSaleTag(cache.id, playerPos.x, playerPos.z, cache.rosterRotationClock ? cache.rosterRotationClock() : rosterRotationNowSec())
    : null
  if (tag) for (const entry of batch) entry.saleCrowd = tag
  return batch
}
function countPooledType(type) {
  const code = enemyTypeToCode(type)
  let count = 0
  for (let index = 0; index <= enemyPool.highestActive; index += 1) {
    if (enemyPool.active[index] && enemyPool.type[index] === code) count += 1
  }
  return count
}

function pushBounded(queue, value, cap = MAX_RUNTIME_QUEUE) {
  if (queue.length < cap) queue.push(value)
}


// 브라우저 없이도 풀 churn의 상한·이벤트 drop·투사체 상한을 검증하는 QA harness다.
export function runPooledEnemyRuntimeSoak(frames = 10_800) {
  const pool = createEnemyEntityPool()
  const runtime = createEnemySimulationRuntime()
  const projectiles = createEnemyProjectilePool()
  const hitQueue = createEnemyHitEventQueue()
  const handle = { index: -1, generation: 0 }
  const event = {}
  const hit = {}
  let spawnFailures = 0
  for (let frame = 0; frame < frames; frame += 1) {
    if (frame % 3 === 0) {
      if (!pool.spawnInto(handle, { type: frame % 24 === 0 ? 'E04' : 'E01', x: -8 + (frame % 16), y: 0, z: 8, hp: 8, maxHp: 8, visualScale: ENEMY_SIZE_MULTIPLIER, spawnTimer: 300 })) spawnFailures += 1
    }
    runtime.step(pool, { delta: 1 / 60, playerX: 0, playerZ: 0, halfX: 12, halfZ: 12, elapsedSec: 100, activeProjectileCount: projectiles.activeCount, stageId: 'stage2', e04IntroSec: 72, bossPressure: false })
    while (runtime.events.drainInto(event)) {
      if (event.type === ENEMY_EVENT_RANGED_FIRE) projectiles.spawnInto(handle, event.x, event.y, event.z, event.value, event.aux)
    }
    // 실제 런타임과 동일한 bounded hit queue 경로를 반복한다. 화면 효과는 여기서 소비만 한다.
    if (frame % 2 === 0) hitQueue.push(pool.posX[Math.max(0, pool.nextActiveIndex())] || 0, 0.42, 0.95, 0, 8, false)
    while (hitQueue.drainInto(hit)) {}
    projectiles.step(1 / 60, -100, -100)
    let index = pool.nextActiveIndex()
    if (index >= 0 && frame % 2 === 0 && pool.getHandleInto(handle, index)) pool.despawn(handle)
    if (!pool.validateInvariants({ halfX: 12, halfZ: 12 })) return { ok: false, spawnFailures, active: pool.activeCount, liveProxy: pool.liveProxyCount, projectiles: projectiles.activeCount, eventDropped: runtime.events.dropped, hitDropped: hitQueue.dropped, enemyBodies: 0, dynamicSpecial: 0 }
  }
  return {
    ok: pool.activeCount <= MAX_ENEMIES && pool.liveProxyCount === pool.activeCount && projectiles.activeCount <= MAX_ENEMY_PROJECTILES && runtime.events.dropped === 0 && hitQueue.dropped === 0,
    spawnFailures, active: pool.activeCount, liveProxy: pool.liveProxyCount, projectiles: projectiles.activeCount,
    eventDropped: runtime.events.dropped, hitDropped: hitQueue.dropped, enemyBodies: 0, dynamicSpecial: 0,
  }
}

export default function Enemies() {
  // React/Rapier 는 보스와 마틸다(최대 3체)만 사용한다. E01~E06/RZ는 아래 pool 정본이다.
  const [specialEnemies, setSpecialEnemies] = useState([])
  const [textbooks, setTextbooks]   = useState([])
  const [collapses, setCollapses]   = useState([])
  const [doges, setDoges]           = useState([])
  const [chests, setChests]         = useState([])
  const enemiesRef                = useRef([])
  const runtimeQueueRef           = useRef({ specialRemovals: [], textbooks: [], gold: [], collapses: [], doges: [], chests: [], flushScheduled: false, raf: 0, scheduleKind: new Uint8Array(64), scheduleA: new Float32Array(64), scheduleB: new Float32Array(64), scheduleRead: 0, scheduleWrite: 0, scheduleCount: 0, processScheduled: null, matildaEntry: null, spawnDrain: createPooledEnemySpawnDrainQueue(), drainPooled: null, deathType: new Uint8Array(MAX_RUNTIME_QUEUE), deathX: new Float32Array(MAX_RUNTIME_QUEUE), deathY: new Float32Array(MAX_RUNTIME_QUEUE), deathZ: new Float32Array(MAX_RUNTIME_QUEUE), deathXp: new Float32Array(MAX_RUNTIME_QUEUE), deathScale: new Float32Array(MAX_RUNTIME_QUEUE), deathDamage: new Float32Array(MAX_RUNTIME_QUEUE), deathMaxHp: new Float32Array(MAX_RUNTIME_QUEUE), deathKnockback: new Float32Array(MAX_RUNTIME_QUEUE), deathStyle: new Uint8Array(MAX_RUNTIME_QUEUE), deathDirX: new Float32Array(MAX_RUNTIME_QUEUE), deathDirZ: new Float32Array(MAX_RUNTIME_QUEUE), deathRead: 0, deathWrite: 0, deathCount: 0, hitQueue: createEnemyHitEventQueue(), hitScratch: {} })
  const runtimeEventScratchRef    = useRef({})
  const runtimeContextRef         = useRef({ delta: 0, playerX: 0, playerZ: 0, halfX: 1, halfZ: 1, elapsedSec: 0, activeProjectileCount: 0, stageId: 'stage1', e04IntroSec: 72, bossPressure: false, obstacles: null, obstacleCount: 0, sightBlocked: enemySightBlocked, screenBounds: null, projectileZombieShotCount: 0 })
  const stageRuntimeCacheRef      = useRef(null)
  const projectileHitRef          = useRef(null)
  const firedBurstsRef            = useRef(new Uint8Array(2048))
  const scheduledRepeatBurstTicksRef = useRef(new Int16Array(2048))
  const consumedRepeatBurstTicksRef = useRef(new Int16Array(2048))
  // Stage 5 전교 호출 / B10 소집 프레임 경로용 스크래치(프레임마다 객체를 만들지 않는다).
  const callLaneVisualScratchRef = useRef({ chiming: false, calling: false, cycle: -1 })
  const bossSummonScratchRef = useRef({ gameKey: 0, x: 0, z: 0 })
  const trackLaneCueFiredRef = useRef(new Uint8Array(2048))
  const goldTimerRef              = useRef(nextGoldInterval())
  const dogeSpawnedRef           = useRef(false)     // 60초 도지 이벤트 1회 스폰 가드
  const overtimeTickRef          = useRef(-1)
  const screenFillRef            = useRef(createScreenFillState())
  const dominanceSwarmRef        = useRef(createDominanceSwarmState())
  const liveDogeCountRef         = useRef(0)   // 빈 화면 판정용 — 도지도 HP를 가진 적이다
  const stageSpawnTokenRef       = useRef(0)
  const sightGenerationRef       = useRef(new Uint16Array(MAX_ENEMIES))
  const sightTierRef             = useRef(new Uint8Array(MAX_ENEMIES))
  const sightFrameRef            = useRef(0)
  const matildaEntryRef          = useRef(null)

  const spawnBoss      = useGameStore((s) => s.spawnBoss)
  const matildaSpawned = useGameStore((s) => s.matildaSpawned)
  const currentStageId = useGameStore((s) => s.currentStageId)
  const bossSpawnSec = useGameStore((s) => s.bossSpawnSec)
  const gameKey = useGameStore((s) => s.gameKey)
  const gamePhase = useGameStore((s) => s.phase)
  projectileHitRef.current = (_index, _generation, damage) => {
    const store = useGameStore.getState()
    // S1~5의 적 투사체(E04 탄, B04 1페이즈 탄)는 전부 여기로 들어온다. 비옷 배율은 이 태그 하나로 판정한다.
    const landed = store.damagePlayer(damage, { source: ENEMY_PROJECTILE_DAMAGE_SOURCE })
    recordPlayerDamage(dominanceSwarmRef.current, damage, getRuntimeElapsedMs(store.elapsedMs))
    // 피해가 실제로 들어갔는지. 탄 풀(projectileZombieShotPool)은 true일 때만 E63 끌림을 건다.
    return landed
  }

  // 스테이지 정적 데이터는 stage 전환시에만 해석한다. 프레임 경로는 이 캐시만 읽는다.
  useEffect(() => {
    const queue = runtimeQueueRef.current
    stageSpawnTokenRef.current = (stageSpawnTokenRef.current + 1) >>> 0 || 1
    resetPooledEnemySpawnDrainQueue(queue.spawnDrain)
    queue.staggered = [] // A8 ② 나눠 내기 대기 몸(이전 판 토큰은 드레인이 어차피 버린다)
    queue.staggerReleaseQueued = false
    // resetGame이 같은 stageId로 다시 시작되는 경우에도 이전 RAF 요청을 폐기한다.
    queue.scheduleRead = 0
    queue.scheduleWrite = 0
    queue.scheduleCount = 0
    queue.matildaEntry = null
    const bounds = getStageBounds(currentStageId)
    // Stage 5 전교 호출 펄스·상태와 보스 소환 요청은 런/스테이지가 바뀌면 전부 버린다(gameKey 태그도 함께 검사).
    queue.callPulses ??= createStage5CallLanePulseBuffer()
    clearStage5CallLanePulseBuffer(queue.callPulses)
    queue.lastSpawnMs = 0
    resetStage5CallLaneState()
    resetBossSummonQueue()
    queue.summonDeferredCount = 0
    const stageObstacles = getStageObjectSightObstacles(currentStageId)
    // Stage 5 교무실만: solid 프롭(책상 섬·교감 책상·복사기·사물함)이 E04 사선과 원거리 탄을 막는다.
    // 그 외 스테이지는 null → 기존 동작(S4 기준선 보존). 런/스테이지가 바뀔 때마다 다시 건다.
    const rangedBlockers = isRangedPropBlockStage(currentStageId) && stageObstacles.length > 0 ? stageObstacles : null
    enemyProjectilePool.setPropBlockers(rangedBlockers)
    projectileZombieShotPool.setPropBlockers(rangedBlockers)
    stageRuntimeCacheRef.current = {
      id: currentStageId,
      gameKey,
      spawnToken: stageSpawnTokenRef.current,
      bounds,
      // 크리스마스 한정 산타 행(lib/santaEvent.js)은 기간(로컬 ~12-25) + 스테이지 1~6일 때만 끝에 붙는다. 기간 밖이면 빈 배열.
      burstEvents: getRuntimeSpawnEventsForStage(currentStageId).concat(getSantaRuntimeEvents(currentStageId)),
      obstacles: stageObstacles,
      rangedBlockers,
      stageConfig: getStageConfig(currentStageId),
      // 런마다 새로 만든다 — 스테이지 로스터 순환 기한(lib/stageRosterRotation.js).
      rosterRotation: createStageRosterRotation(currentStageId),
      // 치프는 런마다 한 번만 데뷔한다(중복 행에도).
      chiefDebuts: createChiefDebutLedger(),
    }
    stageRuntimeCacheRef.current.firstRowSec = firstRowSec(stageRuntimeCacheRef.current.burstEvents)
    firedBurstsRef.current.fill(0)
    scheduledRepeatBurstTicksRef.current.fill(-1)
    consumedRepeatBurstTicksRef.current.fill(-1)
    trackLaneCueFiredRef.current.fill(0)
    overtimeTickRef.current = -1
    liveDogeCountRef.current = 0
    resetScreenFillState(screenFillRef.current)
    resetDominanceSwarmState(dominanceSwarmRef.current)
    resetExtraPackNotice()
    sightGenerationRef.current.fill(0)
    sightTierRef.current.fill(0)
    enemySightBlocked.fill(0)
    sightFrameRef.current = 0
    // 테스트 페이지 샌드박스 판: 「N초부터 시작」이면 그 전 행을 이미 터진 것으로, 「빈 경기장」이면 전부 지난 것으로 표시한다.
    if (isQaSandboxRunActive()) {
      const qaStartSec = takeQaStartSec()
      stageRuntimeCacheRef.current.qaArenaEmpty = isQaArenaEmpty()
      seedQaClock(stageRuntimeCacheRef.current.qaArenaEmpty ? QA_ARENA_EMPTY_SEC : qaStartSec)
    }
  }, [currentStageId, gameKey])

  // 프레임 루프는 typed-array와 이 bounded queue만 바꾼다. React state는 다음 RAF에서 한 번만 flush한다.
  const scheduleRuntimeFlush = useCallback(() => {
    const queue = runtimeQueueRef.current
    if (queue.flushScheduled) return
    queue.flushScheduled = true
    queue.raf = requestAnimationFrame(() => {
      queue.flushScheduled = false
      // pause/gameover/clear에서는 예약된 버스트 및 pending drain을 소비하지 않는다.
      // 재개 시 프레임 루프가 남은 큐를 다시 소비한다.
      if (useGameStore.getState().phase !== 'playing') return
      while (queue.scheduleCount > 0) {
        const slot = queue.scheduleRead
        const kind = queue.scheduleKind[slot]
        const a = queue.scheduleA[slot]
        const b = queue.scheduleB[slot]
        queue.scheduleRead = (slot + 1) % queue.scheduleKind.length
        queue.scheduleCount -= 1
        queue.processScheduled?.(kind, a, b)
      }
      // 일반 풀 적만 1 RAF당 최대 3마리로 분산한다. 보스 React special은 즉시 경로를 유지한다.
      queue.drainPooled?.()
      while (queue.hitQueue.drainInto(queue.hitScratch)) {
        const hit = queue.hitScratch
        // Terry 2026-11-15 picks: weapons with a picked hit effect draw it on every hit (pooled burst);
        // the rest keep the old HitSpark. Critical hits keep the existing critical star. Both are pooled (BurstVfxLayer
        // spark / critStar, opt #7 2026-12-20) — no React mount per hit.
        if (hit.critical) spawnEnemyHitVfx(createEnemyCriticalHitBurstEvent({ x: hit.x, y: Math.max(0.46, hit.sparkY + 0.1), z: hit.z }))
        else if (!hit.burst) spawnEnemyHitVfx(createEnemyHitSparkEvent({ x: hit.x, y: Math.max(0.34, hit.sparkY), z: hit.z }))
        if (hit.burst) spawnVfxBurst(hit.burst, hit.x, Math.max(0.34, hit.sparkY), hit.z, 1)
        emitDamageNumber({ x: hit.x, y: Math.max(0.8, hit.numberY), z: hit.z, amount: hit.amount, colorHex: hit.critical ? DAMAGE_NUMBER_COLORS.critical : DAMAGE_NUMBER_COLORS.enemy, isCritical: hit.critical })
      }
      // 교과서 부스트 판정용 경과 초. 시체 하나마다 스토어를 읽지 않도록 루프 밖에서 한 번만 읽는다.
      const dropElapsedSec = queue.deathCount > 0
        ? getRuntimeElapsedMs(useGameStore.getState().elapsedMs) / 1000
        : Infinity
      // 스4~8 교과서 경험치 보너스(lib/stageXpBonus.js)도 루프 밖에서 스테이지·레벨을 한 번만 읽는다.
      const dropStore = queue.deathCount > 0 ? useGameStore.getState() : null
      const dropStageId = dropStore?.currentStageId
      const dropLevel = dropStore?.player?.level ?? 1
      while (queue.deathCount > 0) {
        const slot = queue.deathRead
        const type = enemyTypeFromCode(queue.deathType[slot])
        const pos = [queue.deathX[slot], queue.deathY[slot], queue.deathZ[slot]]
        const dropData = {
          pos, xp: queue.deathXp[slot], type, visualScale: queue.deathScale[slot],
          intensity: resolveCollapseIntensity({ killingDamage: queue.deathDamage[slot], maxHp: queue.deathMaxHp[slot], knockback: queue.deathKnockback[slot] }),
          styleOverride: decodeDeathStyleOverride(queue.deathStyle[slot]),
          dirX: queue.deathDirX[slot], dirZ: queue.deathDirZ[slot],
        }
        emitEnemyDeathVisual(dropData, queue.collapses)
        if (type === 'RZT') emitRztLunchFoodDrop(pos)
        // 단추(의상 화폐) 1/300 — 모든 처치. 스테이지 상한은 buttonDrop.js가 본다.
        // 산타 좀비는 예외: 코인 1 또는 단추 1 중 정확히 하나(1/300 굴림 없음).
        const santaItem = rollKillButtonDrop(type, pos, useGameStore.getState().runButtons ?? 0)
        const bonus = santaItem ? santaKillBonus(santaItem) : ELITE_BONUS[type]
        if (bonus) {
          const textbookXp = getKillTextbookXp(type, dropData.xp, dropStageId, dropLevel)
          for (let rewardIndex = 0; rewardIndex < bonus.textbook; rewardIndex += 1) pushBounded(queue.textbooks, { id: ++_textbookId, pos, value: textbookXp })
          for (let rewardIndex = 0; rewardIndex < bonus.gold; rewardIndex += 1) pushBounded(queue.gold, { id: ++_coinId, pos, value: 1 })
        } else if (shouldDropTextbook(dropData, Math.random(), dropElapsedSec)) pushBounded(queue.textbooks, { id: ++_textbookId, pos, value: scaleKillTextbookXp(dropData.xp, dropStageId, dropLevel) })
        queue.deathRead = (slot + 1) % MAX_RUNTIME_QUEUE
        queue.deathCount -= 1
      }
      // E90 숙제 걷기 당번이 죽은 자리: 주운 책 전부 + 보너스 1권(lib/novelZombie2Behavior.js queueThiefLoot).
      enemySimulationRuntime.novel2.drainThiefLoot((x, z, value) => pushBounded(queue.textbooks, { id: ++_textbookId, pos: [x, 0, z], value }))
      if (queue.specialRemovals.length) {
        const removed = new Set(queue.specialRemovals.splice(0, queue.specialRemovals.length))
        enemiesRef.current = enemiesRef.current.filter((enemy) => !removed.has(enemy.id))
        setSpecialEnemies([...enemiesRef.current])
      }
      if (queue.textbooks.length) setTextbooks((prev) => [...prev, ...queue.textbooks.splice(0, queue.textbooks.length)])
      // 코인은 GoldCoinLayer 풀에 바로 넣는다(2026-12-21: 코인마다 마운트·Enemies 다시 렌더 없음, 들어온 순서 그대로).
      if (queue.gold.length) {
        for (let coinIndex = 0; coinIndex < queue.gold.length; coinIndex += 1) spawnPooledGoldCoin(queue.gold[coinIndex])
        queue.gold.length = 0
      }
      if (queue.collapses.length) {
        setCollapses((prev) => [...prev, ...queue.collapses.splice(0, queue.collapses.length)].slice(-12))
      }
      if (queue.doges.length) {
        liveDogeCountRef.current += queue.doges.length
        setDoges((prev) => [...prev, ...queue.doges.splice(0, queue.doges.length)])
      }
      if (queue.chests.length) setChests((prev) => [...prev, ...queue.chests.splice(0, queue.chests.length)])
      if (queue.scheduleCount > 0 || queue.spawnDrain.count > 0) scheduleRuntimeFlush()
    })
  }, [])

  // 정지 중의 RAF는 스폰을 소비하지 않는다. 재개 프레임부터 남은 항목을 다시 3마리씩 처리한다.
  // 스8 상점 「문제집 묶음」: 산 순간 로사리 발밑에 교과서를 떨군다(lib/stageShops.js emitShopTextbookDrops).
  useEffect(() => subscribeShopTextbookDrops((drops) => {
    setTextbooks((prev) => [...prev, ...drops.map((drop) => ({ id: ++_textbookId, pos: [drop.x, 0, drop.z], value: drop.value }))])
  }), [])

  // 스폰만이 아니라 무엇이든 남았을 수 있다: 레벨업이 열리는 바로 그 프레임에 잡은 좀비의 시체·코인·교과서, 보스 제거(2026-12-25).
  useEffect(() => {
    if (gamePhase === 'playing') scheduleRuntimeFlush()
  }, [gamePhase, scheduleRuntimeFlush])

  const enqueueScheduled = useCallback((kind, a = 0, b = 0) => {
    const queue = runtimeQueueRef.current
    if (queue.scheduleCount >= queue.scheduleKind.length) return false
    const slot = queue.scheduleWrite
    queue.scheduleKind[slot] = kind
    queue.scheduleA[slot] = a
    queue.scheduleB[slot] = b
    queue.scheduleWrite = (slot + 1) % queue.scheduleKind.length
    queue.scheduleCount += 1
    scheduleRuntimeFlush()
    return true
  }, [scheduleRuntimeFlush])

  const enqueuePooledDeath = useCallback((typeCode, x, y, z, xp, scale, damage, maxHp, knockback, styleOverride, dirX = 0, dirZ = 0) => {
    const queue = runtimeQueueRef.current
    if (queue.deathCount >= MAX_RUNTIME_QUEUE) return false
    const slot = queue.deathWrite
    queue.deathType[slot] = typeCode
    queue.deathX[slot] = x; queue.deathY[slot] = y; queue.deathZ[slot] = z
    queue.deathXp[slot] = xp; queue.deathScale[slot] = scale
    queue.deathDamage[slot] = damage; queue.deathMaxHp[slot] = maxHp; queue.deathKnockback[slot] = knockback
    queue.deathStyle[slot] = encodeDeathStyleOverride(styleOverride)
    queue.deathDirX[slot] = Number.isFinite(dirX) ? dirX : 0; queue.deathDirZ[slot] = Number.isFinite(dirZ) ? dirZ : 0
    queue.deathWrite = (slot + 1) % MAX_RUNTIME_QUEUE
    queue.deathCount += 1
    scheduleRuntimeFlush()
    return true
  }, [scheduleRuntimeFlush])

  const enqueuePooledHit = useCallback((x, sparkY, numberY, z, amount, critical, burst = 0) => {
    const queue = runtimeQueueRef.current
    if (!queue.hitQueue.push(x, sparkY, numberY, z, amount, critical, burst)) return false
    scheduleRuntimeFlush()
    return true
  }, [scheduleRuntimeFlush])

  const pooledHitBridgeRef = useRef(null)
  // E104 공 피해 임팩트(프레임마다 새로 만들지 않는다 — source만 갈아 끼운다).
  const ballHitImpactRef = useRef({ ignoreSightBlock: true, canCrit: false, knockback: 3, knockbackMs: 220, source: { x: 0, z: 0 } })
  const ballHitDrainRef = useRef((hitIndex, hitGeneration, hitDamage, ballX, ballZ) => {
    const impact = ballHitImpactRef.current
    impact.source.x = ballX
    impact.source.z = ballZ
    pooledHitBridgeRef.current?.(hitIndex, hitGeneration, hitDamage, impact)
  })
  const pooledCriticalScratchRef = useRef({ damage: 0, isCritical: false })
  pooledHitBridgeRef.current = (index, generation, damage, impact) => {
    if (!enemyPool.isIndexGenerationAlive(index, generation)) return false
    const safeImpact = impact || EMPTY_IMPACT
    const x = enemyPool.posX[index]; const y = enemyPool.posY[index]; const z = enemyPool.posZ[index]
    if (!safeImpact.ignoreSightBlock && isPlayerWeaponSightBlocked(enemyPool.proxies[index].translation(), useGameStore.getState().currentStageId)) return false
    const type = enemyTypeFromCode(enemyPool.type[index])
    const stats = ENEMY_STATS[type] ?? ENEMY_STATS.E01
    const critical = resolveCriticalHitInto(pooledCriticalScratchRef.current, damage, safeImpact.canCrit, safeImpact.damageType, safeImpact.attackTags, safeImpact.critChance, safeImpact.critMultiplier)
    const maxHp = enemyPool.maxHp[index]
    const killed = enemyPool.hp[index] <= critical.damage
    const strongCritical = critical.isCritical && ((killed && isBossType(type)) || (Number.isFinite(maxHp) && maxHp > 0 && critical.damage >= maxHp * 0.25))
    if (critical.isCritical) emitSfx({ id: 'criticalHit', volume: strongCritical ? 1.8 : 1.52 })
    const screenShake = critical.isCritical ? emitCriticalHitScreenShake : emitEnemyHitScreenShake
    screenShake(
      x - playerPos.x,
      z - playerPos.z,
      critical.isCritical ? { strong: strongCritical } : undefined,
    )
    enqueuePooledHit(x, 0.42 * enemyPool.visualScale[index], 0.95 * enemyPool.visualScale[index], z, critical.damage, critical.isCritical, resolveWeaponHitBurst(safeImpact))
    if (safeImpact.sfxId) emitSfx({ id: safeImpact.sfxId, volume: 0.6 })
    const knockbackSpeed = Number.isFinite(safeImpact.knockback) ? safeImpact.knockback : COMMON_ENEMY_HIT_KNOCKBACK.speed
    const knockbackMs = Number.isFinite(safeImpact.knockbackMs) ? safeImpact.knockbackMs : COMMON_ENEMY_HIT_KNOCKBACK.durationMs
    const sx = safeImpact.source?.x ?? playerPos.x; const sz = safeImpact.source?.z ?? playerPos.z
    const dx = x - sx; const dz = z - sz; const length = Math.hypot(dx, dz) || 1
    if (killed) {
      const store = useGameStore.getState()
      store.recordMissionEnemyKill({
        enemyType: type,
        stageId: store.currentStageId,
        weaponKey: safeImpact.weaponKey,
        bossId: isBossType(type) ? type : undefined,
        gameKey: store.gameKey,
        killKey: `${store.gameKey}:pool:${index}:${generation}`,
      })
      store.recordKill(); logKill(type); recordEnemyKill(dominanceSwarmRef.current, getRuntimeElapsedMs(store.elapsedMs)); emitSfx({ id: deathSfxId(type) })
      // E101 복사기의 복사본은 XP·드롭 0(lib/novelZombie2Behavior.js isCopy). xp 0이면 교과서도 떨어지지 않는다(shouldDropTextbook).
      // 웨이브 표준 v3: 웨이브 규칙이 바꾼 몸은 원래 몸의 경험치(enemyPool.xpOverride).
      const slotXp = enemyPool.xpOverride[index] >= 0 ? enemyPool.xpOverride[index] : stats.xp
      const deathXp = enemySimulationRuntime.novel2.isCopy(enemyPool, index) ? 0 : (hasProjectileZombieSplit(enemyPool, index) ? projectileSplitHostXp(slotXp) : slotXp)
      // dx/dz/length = hit source → zombie (the knock-flight death flies that way; 0,0 when the source is the zombie itself).
      enqueuePooledDeath(enemyPool.type[index], x, y, z, deathXp, enemyPool.visualScale[index] * 0.333, critical.damage, enemyPool.maxHp[index], safeImpact.knockback ?? 0, safeImpact.deathStyleOverride, dx / length, dz / length)
    }
    enemySimulationRuntime.applyHitIndex(enemyPool, index, generation, critical.damage, dx / length * knockbackSpeed, dz / length * knockbackSpeed, knockbackMs)
    if (!killed && safeImpact.slowMs > 0 && Math.random() < (safeImpact.slowChance ?? 1)) enemyPool.slowTimer[index] = Math.max(enemyPool.slowTimer[index], safeImpact.slowMs)
  }

  useEffect(() => {
    const dispatch = (index, generation, damage, impact) => pooledHitBridgeRef.current?.(index, generation, damage, impact)
    enemyPool.setGlobalHitDispatcher(dispatch)
    return () => enemyPool.setGlobalHitDispatcher(null)
  }, [])

  useEffect(() => () => {
    const queue = runtimeQueueRef.current
    if (queue.raf) cancelAnimationFrame(queue.raf)
    resetPooledEnemySpawnDrainQueue(queue.spawnDrain)
    queue.scheduleRead = 0
    queue.scheduleWrite = 0
    queue.scheduleCount = 0
    queue.matildaEntry = null
  }, [])

  const enqueueTextbook = useCallback((pos, value) => {
    pushBounded(runtimeQueueRef.current.textbooks, { id: ++_textbookId, pos, value })
    scheduleRuntimeFlush()
  }, [scheduleRuntimeFlush])

  const enqueueGoldCoin = useCallback((pos, value = 1) => {
    pushBounded(runtimeQueueRef.current.gold, { id: ++_coinId, pos, value })
    scheduleRuntimeFlush()
  }, [scheduleRuntimeFlush])

  const spawnPooledEnemy = useCallback((entry) => {
    const stats = { ...(ENEMY_STATS[entry.type] ?? ENEMY_STATS.E01), ...(entry.statOverride ?? {}) }
    // Stage 6: 큐에서 나오는 순간 화면 안이 된 좌표는 화면 밖으로 다시 옮긴다(lib/expansionSpawns.js, 다른 스테이지는 그대로).
    // 산타(XSG·XSL)는 제외: XSG는 화면 안에서 배회해야 보이고, XSL은 이미 화면 위 가장자리 밖에서 출발한다.
    const pos = (isSantaType(entry.type) ? entry : refreshQueuedExpansionSpawn(entry, stageRuntimeCacheRef.current, playerPos, screenBounds)).pos ?? [0, 0, 0]
    const spawned = enemyPool.spawnInto(enemyHandleScratch, {
      type: entry.type,
      x: pos[0], y: pos[1], z: pos[2], hp: stats.hp, maxHp: stats.hp, xp: entry.waveXp,
      visualScale: stats.scale * ENEMY_SIZE_MULTIPLIER, runDirX: entry.runCrewDir?.x ?? 1, runDirZ: entry.runCrewDir?.z ?? 0,
      // 웨이브 특수 역할(발밑 고리 색, lib/waveRoleMarker.js). 그림 전용 — 밥줄·스테이지 7~10은 없다.
      waveRole: entry.waveRole,
      // Stage 8 반짝 세일 「떨이 손님」 표식(lib/expansionSpawns.js saleCrowdTagFor) — 세일 창 동안 판매처로 걷는다(enemySimulation).
      saleCrowd: entry.saleCrowd,
    })
    if (spawned) {
      recordZombieEncounter(entry.type)
      // 웨이브 특수 첫 등장 자막(lib/waveDebutNotice.js → HUD WaveDebutToast). 역할 없는 몸(밥줄·스테이지 7~10)은 그냥 지나간다.
      if (entry.waveRole) announceWaveSpecialSpawn(entry.type, entry.waveRole)
    }
    return spawned
  }, [])

  // stage/runtime token이 현재 store와 다르면 drain하지 않는다. stage effect가 큐를 비우기 전의
  // 한 RAF 사이에도 이전 스테이지 적이 새 run에 섞이지 않게 하는 2중 보호다.
  runtimeQueueRef.current.drainPooled = () => {
    const cache = stageRuntimeCacheRef.current
    const state = useGameStore.getState()
    if (!cache || cache.id !== state.currentStageId || cache.gameKey !== state.gameKey) return { consumed: 0, spawned: 0, remaining: runtimeQueueRef.current.spawnDrain.count }
    return drainPooledEnemySpawnQueue(runtimeQueueRef.current.spawnDrain, cache.spawnToken, spawnPooledEnemy)
  }

  const totalZombieCounts = useCallback(() => ({
    pooledActive: enemyPool.activeCount,
    specialActive: countAliveSpecialZombies(enemiesRef.current, runtimeQueueRef.current.specialRemovals, enemyBodies),
    // A8 ② 나눠 내기로 아직 안 나온 몸도 대기열로 센다(동시 150 상한이 그 몫까지 지킨다).
    pooledQueued: runtimeQueueRef.current.spawnDrain.count + (runtimeQueueRef.current.staggered?.length ?? 0),
  }), [])

  const addEnemies = useCallback((newList, deferPooled = false, stageToken = stageSpawnTokenRef.current) => {
    let specialAdded = false
    const rosterRotation = stageRuntimeCacheRef.current?.rosterRotation
    const rosterSec = rosterRotation ? rosterRotationNowSec() : 0
    for (let entryIndex = 0; entryIndex < newList.length; entryIndex += 1) {
      const entry = newList[entryIndex]
      // 마틸다는 무조건 등장한다(Terry 2026-12-15): 동시 150 상한도 아래 특수 적 3기 상한도 막지 못한다.
      if (!entry.isMatilda && clampZombieSpawnRequest(1, totalZombieCounts()) <= 0) break
      if (!admitChiefSpawn(stageRuntimeCacheRef.current?.chiefDebuts, entry.type)) continue
      // 작성된 행·형태·소환으로 나온 로스터 종도 순환 기한을 다시 잡는다(최근에 나온 종을 더 끼워 넣지 않게).
      const waveExtras = noteStageRosterSpawn(rosterRotation, entry, rosterSec)
      if (waveExtras?.length) newList.push(...waveExtras)
      if (!isPooledEnemyType(entry.type)) {
        // pooled numeric generation-id와 legacy special body key가 충돌하지 않도록 namespace를 분리한다.
        if (entry.isMatilda || enemiesRef.current.length < MAX_SPECIAL_ENEMIES) {
          enemiesRef.current.push({ ...entry, id: `special-${entry.id}` })
          recordZombieEncounter(entry.type, entry.isMatilda === true)
          if (entry.waveRole) announceWaveSpecialSpawn(entry.type, entry.waveRole)
          specialAdded = true
        }
        continue
      }

      if (deferPooled) {
        enqueuePooledEnemySpawn(runtimeQueueRef.current.spawnDrain, entry, stageToken)
        continue
      }
      spawnPooledEnemy(entry)
    }
    if (specialAdded) setSpecialEnemies([...enemiesRef.current])
  }, [spawnPooledEnemy, totalZombieCounts])


  // 마틸다 등장 대사를 읽는 동안에는 실체/AI를 만들지 않는다. 같은 run/stage가
  // 유지된 경우에만 5초 뒤(정확히 210초) 한 번 스폰하며 cleanup은 reset/stage/unmount stale 스폰을 막는다.
  useEffect(() => {
    if (!matildaSpawned) return
    const { matildaSec, matildaWarningSec } = getStageConfig(currentStageId)
    const entry = createMatildaEntryGrace({
      stageId: currentStageId,
      gameKey,
      delayMs: (matildaSec - matildaWarningSec) * 1000,
    })
    matildaEntryRef.current = entry
    return () => {
      cancelMatildaEntryGrace(entry)
      if (matildaEntryRef.current === entry) matildaEntryRef.current = null
    }
  }, [matildaSpawned, currentStageId, gameKey])

  const dropTextbook = useCallback((pos, value) => {
    enqueueTextbook(pos, value)
  }, [enqueueTextbook])

  const dropGoldCoin = useCallback((pos, value = 1) => {
    enqueueGoldCoin(pos, value)
  }, [enqueueGoldCoin])

  // ── 춤추는 도지 이벤트 ─────────────────────────────────────────────────────
  const spawnDoge = useCallback(() => {
    const stageId = useGameStore.getState().currentStageId
    const hp = dogeHpForStage(stageId)
    const bounds = getStageBounds(stageId)
    const dir = dogeEscapeDirection(DOGE_SPAWN_POS, bounds)
    pushBounded(runtimeQueueRef.current.doges, { id: ++_uid, pos: [...DOGE_SPAWN_POS], scale: DOGE_SCALE, hp, dir, bounds })
    scheduleRuntimeFlush()
  }, [scheduleRuntimeFlush])

  // Stage 5 전교 호출 펄스 1회(레인 북쪽 끝 + 남쪽 끝 각 1기). RAF에서만 호출된다.
  const spawnStage5CallLanePulse = (cache, slot) => {
    const buffer = runtimeQueueRef.current.callPulses
    const pulse = buffer?.pulses[slot]
    if (!pulse || buffer.state[slot] === 0) return
    const pulseGameKey = buffer.gameKey[slot]
    buffer.state[slot] = 0
    buffer.pulses[slot] = null
    if (pulseGameKey !== cache.gameKey) return
    // 동시 천장 150 초과분은 버린다(재시도 없음, 스펙 §7-1).
    const count = clampZombieSpawnRequest(pulse.spawns.length, totalZombieCounts())
    const batch = []
    for (let index = 0; index < count; index += 1) {
      const spawn = pulse.spawns[index]
      // 웨이브 표준 v3: 호출 레인 몸도 그 웨이브 구성으로(E07 → 밥줄 등). 위치 규칙은 그대로.
      const type = composeFixedSpawnType(cache, pulse.type)
      const pos = fixedSpawnPos(type, spawn.x, spawn.z, cache.bounds, cache.obstacles, batch.map((enemy) => enemy.pos))
      if (pos) batch.push({ id: ++_uid, type, pos, statOverride: stageHpOverride(type, cache.id) })
    }
    if (batch.length === 0) return
    const store = useGameStore.getState()
    recordMissionBurstSpawns(store, batch, cache.id, getRuntimeElapsedMs(store.elapsedMs) / 1000)
    addEnemies(batch, true, cache.spawnToken)
  }

  // 호출 회차의 레인: 차임 프레임에 스냅샷한 값. 차임을 건너뛰었으면 지금 플레이어 x로 스냅샷한다.
  const resolveStage5CallLane = (gameKey, cycle) => {
    const callState = getStage5CallLaneState()
    if (callState.gameKey === gameKey && callState.cycle === cycle && callState.laneIndex >= 0) return callState.laneIndex
    const laneIndex = laneIndexForX(playerPos.x)
    publishStage5CallLaneState(gameKey, cycle, laneIndex, 'calling')
    return laneIndex
  }

  // scheduler는 RAF에서만 객체/배치를 만든다. usePlayingFrame은 scalar 요청만 기록한다.
  runtimeQueueRef.current.processScheduled = (kind, a, b) => {
    const queue = runtimeQueueRef.current
    const cache = stageRuntimeCacheRef.current
    const store = useGameStore.getState()
    if (!cache || cache.id !== store.currentStageId || cache.gameKey !== store.gameKey) return
    if (kind === SCHEDULE_GOLD) {
      dropGoldCoin(pickGoldDropPos(cache.bounds))
    } else if (kind === SCHEDULE_DOGE) {
      spawnDoge()
    } else if (kind === SCHEDULE_SCREEN_FILL) {
      const count = clampZombieSpawnRequest(a, totalZombieCounts())
      if (count > 0) addEnemies(buildScreenFillBatch(cache, count), true, cache.spawnToken)
      if (b > 0) moveLeftBehindZombies(enemyPool, enemySimulationRuntime.novel2, cache, b)
    } else if (kind === SCHEDULE_DOMINANCE_SWARM) {
      const requested = Math.max(0, Math.floor(a) || 0)
      const count = clampZombieSpawnRequest(requested, totalZombieCounts())
      if (count <= 0) return
      const entries = createDominanceSwarmSpawnPlan({ spawnCount: count }, { stageId: cache.id }, Math.random)
      const batch = []
      for (let spawnIndex = 0; spawnIndex < entries.length; spawnIndex += 1) {
        const type = composeDominanceSpawnType(cache, entries[spawnIndex].type)
        const taken = batch.map((enemy) => enemy.pos)
        const pos = spawnPosForBurstType(type, cache.bounds, taken, Math.random, cache.obstacles)
        if (!pos) continue
        batch.push({ id: ++_uid, type, pos, statOverride: stageHpOverride(type, cache.id) })
      }
      addEnemies(batch, true, cache.spawnToken)
      if (batch.length > 0) announceExtraPack()
    } else if (kind === SCHEDULE_OVERTIME) {
      // tick을 한 번만 읽는다. 마릿수는 매 회차 +10%, 개체 HP는 같은 tick에서 파생한 90초 계단을 탄다.
      const overtimeTick = overtimeTickRef.current
      const requested = overtimeReinforcementCountForTick(overtimeTick)
      const count = clampZombieSpawnRequest(requested, totalZombieCounts())
      if (count <= 0) return
      const entries = buildOvertimeMixedReinforcementEntries(cache.id, Math.random, count)
      const batch = []
      for (let spawnIndex = 0; spawnIndex < entries.length; spawnIndex += 1) {
        // 탈출 뒤 오버타임도 로스터를 섞는다 — 1:1 교체라 +10%/회차 마릿수 성장은 그대로다.
        const type = rotateRegularSpawnType(cache, entries[spawnIndex].type)
        const taken = batch.map((enemy) => enemy.pos)
        const pos = spawnPosForBurstType(type, cache.bounds, taken, Math.random, cache.obstacles)
        if (!pos) continue
        batch.push({ id: ++_uid, type, pos, statOverride: overtimeHpStatOverride(type, cache.id, overtimeTick) })
      }
      addEnemies(batch, true, cache.spawnToken)
    } else if (kind === SCHEDULE_MATILDA) {
      const entry = queue.matildaEntry
      queue.matildaEntry = null
      if (!canSpawnMatildaEntry(entry, store)) return
      const player = store.player
      // 신 지정 사양(2026-08-09). 값을 clamp/보정하지 않는다.
      //  S1 즉사 — 몸에 닿으면 플레이어 능력과 무관하게 즉사. damage 스탯이 아니라
      //            Enemy.jsx가 useGameStore.killPlayer('matilda')를 직접 호출하는 경로라
      //            무적프레임도 관통한다. 그래서 여기에는 damage를 두지 않는다
      //            (두면 실제로는 아무도 읽지 않는 유령 값이 된다).
      //  S2 체력 — 쉬지 않고 30분을 때려야 하는 체력 = 스폰 시점 플레이어 DPS × 1800초.
      //  S3 기준 — 등장 순간에 1회 산출해 고정. 이후 플레이어가 더 강해져도 재계산하지 않는다.
      //
      // 남긴 필드는 전부 마틸다 경로에서 실제로 읽힌다:
      //  - scale: 아래 randomSpawnPos 인자 + 콜라이더/몸통 접촉 반extent(Enemy.jsx).
      //  - charger: Enemy.jsx의 돌진 AI 진입 게이트.
      //  - xp: 사망 처리에서 읽는다(B01도 0이지만 보상 없음을 명시적으로 고정).
      // 삭제한 speed/warnDist/warnDuration/stunDuration/chargeDuration/contactDist는
      // 마틸다 AI 분기가 한 번도 읽지 않는다(2026-08-09 감사에서 grep 재확인).
      const matildaStats = {
        // Stage 1/2 모두 B01 타입으로 등장하는 마틸다는 스폰 시점의 동종 최종 HP 규칙을 따른다.
        hp:          sameTypeZombieHpForStage(matildaHpFromWeapons(store.weapons), cache.id),
        scale:       ENEMY_STATS.B01.scale,
        charger:     true,
        // 2026-08-24 사용자 지시로 돌진 속도를 절반(2.8 → 1.4배)으로 낮췄다.
        // 여전히 플레이어보다 빠르므로 직선으로 도망치는 것으로는 못 뿌리치고,
        // 마틸다가 벽에서 반전하는 사이 옆으로 빠지는 회피는 성립한다.
        // 2026-11-07 Terry: 이동속도 패시브는 마틸다와 별개 — 패시브 배율만 빼고 의상·이속 카드 비율은 그대로 따른다.
        chargeSpeed: (player.speed / (player.moveSpeedPassiveMult ?? 1)) * 1.4,
        xp: 0,
      }
      const spawnPos = randomSpawnPos('B01', cache.bounds, [], Math.random, cache.obstacles, matildaStats.scale)
      if (!spawnPos) { entry.pending = true; return } // 자리를 못 찾으면 다음 프레임에 다시 시도한다
      addEnemies([{ id: ++_uid, type: 'B01', pos: spawnPos, statOverride: matildaStats, isMatilda: true }])
    } else if (kind === SCHEDULE_STAGE5_CALL_LANE) {
      spawnStage5CallLanePulse(cache, Math.trunc(a))
    } else if (kind === SCHEDULE_EXPANSION_SUMMON) {
      // 확장 보스 소환(B05 '운동장 10바퀴'): 보스 데이터의 summon(type·count·formation)을 확장 배치 경로로 낸다.
      // b = 0이면 새 소환(summon.count), b > 0이면 동시 천장(150)에 잘려 미뤄 둔 몫의 재시도 마릿수.
      // 이번에 못 낸 몫은 버리지 않고 미뤄 뒀다가 자리가 나면 프레임 루프가 다시 올린다(보스전 B01/B05 등장 재시도와 같은 방식).
      // 천장 자체는 그대로 지킨다 — 한 번에 내는 수는 늘 clampZombieSpawnRequest로 잘린다.
      const typeCode = Math.trunc(a)
      const summon = EXPANSION_BOSSES[enemyTypeFromCode(typeCode)]?.summon
      if (!summon || !isExpansionStage(cache.id)) return
      const retry = b > 0
      // 보스가 이미 죽었으면 미룬 몫은 폐기한다(처치 뒤에는 아무것도 나오지 않는다).
      if (retry && !(store.bossAliveCount > 0)) { queue.summonDeferredCount = 0; return }
      const requested = retry ? Math.trunc(b) : summon.count
      const batch = buildBossSummonBatch(cache, summon, requested, totalZombieCounts())
      // 이번에 못 낸 몫(천장 또는 좌표 실패)은 미룬다. 합계 도착 수 = 요청 수.
      const shortfall = requested - batch.length
      if (shortfall > 0) {
        if (queue.summonDeferredCount > 0 && queue.summonDeferredTypeCode !== typeCode) queue.summonDeferredCount = 0
        queue.summonDeferredTypeCode = typeCode
        queue.summonDeferredChunk = summon.count
        queue.summonDeferredGameKey = cache.gameKey
        queue.summonDeferredStageId = cache.id
        queue.summonDeferredCount = (queue.summonDeferredCount ?? 0) + shortfall
      }
      if (batch.length > 0) {
        recordMissionBurstSpawns(store, batch, cache.id, getRuntimeElapsedMs(store.elapsedMs) / 1000)
        addEnemies(batch, true, cache.spawnToken)
      }
    } else if (kind === SCHEDULE_STAGGER_RELEASE) {
      queue.staggerReleaseQueued = false
      const due = takeDueStaggered(queue.staggered ?? [], getRuntimeElapsedMs(store.elapsedMs) / 1000)
      for (const item of due) addEnemies([item.entry], true, item.token)
    } else if (kind === SCHEDULE_BOSS_SUMMON) {
      // B10 교무회의 소집: 보스 중심 2.5u 링에 E54·E86·E103. 첫 자리는 플레이어 반대쪽.
      if (store.bossAliveCount === 0) return // 처치 뒤에는 아무것도 나오지 않는다
      const ring = b10SummonRingPositions(a, b, playerPos.x, playerPos.z)
      // 동시 천장(150)에 셋이 설 자리가 없으면 버리지 않고 요청을 되돌려 다음 프레임에 다시 본다(스6~8 summonDeferred와 같은 약속).
      if (clampZombieSpawnRequest(ring.length, totalZombieCounts()) < ring.length) { pushBossSummon(cache.gameKey, a, b); return }
      const batch = []
      for (const slot of ring) {
        const pos = fixedSpawnPos(slot.type, slot.x, slot.z, cache.bounds, cache.obstacles, batch.map((enemy) => enemy.pos))
        if (pos) batch.push({ id: ++_uid, type: slot.type, pos, statOverride: stageHpOverride(slot.type, cache.id) })
      }
      if (batch.length > 0) {
        recordMissionBurstSpawns(store, batch, cache.id, getRuntimeElapsedMs(store.elapsedMs) / 1000)
        addEnemies(batch, true, cache.spawnToken)
      }
    } else if (kind === SCHEDULE_BURST) {
      const evt = cache.burstEvents[Math.trunc(a)]
      if (!evt) return
      // 크리스마스 산타(XSG·XSL): 웨이브 예산·로스터 순환 밖의 보너스 1기. 같은 종이 이미 살아 있으면 이 회차는 건너뛴다
      // (동시 최대 1). 자리를 못 받거나 동시 천장(150)이 차 있으면 코인 몬스터처럼 30초 창 안에서 다음 틱에 재시도한다.
      if (isSantaEvent(evt)) {
        if (countPooledType(evt.type) > 0) return
        const santa = evt.type === SANTA_SLEIGH_TYPE
          ? createSantaSleighEntry(cache.bounds, Math.random, { x: playerPos.x, z: playerPos.z }, screenBounds)
          : { type: evt.type, pos: spawnPosForBurstType(evt.type, cache.bounds, [], Math.random, cache.obstacles) }
        const placed = Boolean(santa.pos) && clampZombieSpawnRequest(1, totalZombieCounts()) > 0
        if (shouldRetryRewardBurst(evt, placed, b)) { firedBurstsRef.current[Math.trunc(a)] = 0; return }
        if (placed) {
          // 썰매 등장 방울 1회. 연달아 스폰돼도 sfxRegistry 쿨다운(2초)이 겹침을 막는다. BGM은 건드리지 않는다.
          if (santa.type === SANTA_SLEIGH_TYPE) emitSfx({ id: 'santaSleighBells', volume: 0.55 })
          addEnemies([{ id: ++_uid, ...santa }], true, cache.spawnToken)
        }
        return
      }
      if(isExpansionStage(cache.id)) {
        const batch=buildExpansionBurstBatch(cache,evt,totalZombieCounts())
        if(isExpansionBoss(evt.type)) {
          if(!batch.length){firedBurstsRef.current[Math.trunc(a)]=0;return}
          spawnBoss()
        }
        // 보상 이벤트(코인 몬스터)는 확장 스테이지에서도 자리를 못 받으면 창(30초) 안에서 다음 틱에 재시도한다.
        // 예전에는 한 번 실패하면 fired로 남아 그 판에 다시 나오지 않았다.
        if(shouldRetryRewardBurst(evt,batch.length>0,b)){firedBurstsRef.current[Math.trunc(a)]=0;return}
        recordMissionBurstSpawns(store,batch,cache.id,b)
        // Stage 8 세일 손님 문 열림 예고(lib/expansionSpawns.js scheduleSaleCrowdDoorWarning): 화면 안 문에서 나오는 몸은 0.85초 예고 원 뒤에 나온다.
        if(evt.formation===SALE_CROWD_FORMATION){
          const warned=scheduleSaleCrowdDoorWarning(queue.staggered??=[],cache.id,evt,batch,getRuntimeElapsedMs(store.elapsedMs)/1000,cache.spawnToken,screenBounds)
          if(warned){
            for(const [x,z] of warned) projectileZombieShotPool.spawnDecal(x,z,SHOT_KIND.DECAL_MARKER,SALE_CROWD_DOOR_MARKER_RADIUS,SALE_CROWD_DOOR_WARNING_MS)
            return
          }
        }
        // A8 ②(stage6): 90초 전 행은 몸을 spreadSec 동안 고르게 낸다 — 같은 몸·순서·좌표, 프레임 루프가 시각이 되면 드레인 큐에 넣는다.
        if(shouldStaggerExpansionBurst(cache.id,evt,batch.length)){
          scheduleStaggeredBurst(queue.staggered??=[],cache.id,batch,getRuntimeElapsedMs(store.elapsedMs)/1000,cache.spawnToken)
          return
        }
        addEnemies(batch,true,cache.spawnToken)
        return
      }
      if (isRepeatingBurstEvent(evt)) {
        const eventIndex = Math.trunc(a)
        const firstTick = consumedRepeatBurstTicksRef.current[eventIndex] + 1
        const lastTick = Math.trunc(b)
        if (lastTick < firstTick) return
        // 미션 생존 집계는 runSurvivalSeconds와 뺄셈하므로 실시간이 정본이다.
        // 표 시각(repeatingBurstSecAtTick)은 tick 존재 확인에만 쓰고 기록에는 넘기지 않는다 —
        // 단발 버스트도 같은 규약으로 실시간을 넘긴다.
        const missionSpawnSec = getRuntimeElapsedMs(useGameStore.getState().elapsedMs) / 1000
        if (evt.formation === STAGE5_CALL_LANE_FORMATION) {
          // 전교 호출: 즉시 스폰하지 않고 레인 양끝 펄스(2초 간격)로 펼쳐 펄스 버퍼에 예약한다.
          // 펄스 시각이 이미 지났으면(RAF 지연) 바로 스폰한다 — 나머지는 프레임 루프가 시각에 맞춰 큐에 올린다.
          const portalSec = getStageConfig(cache.id).escapePortalSec
          const firstPulse = stage5CallLanePulseOffset(cache.burstEvents, eventIndex, STAGE5_CALL_LANE_FORMATION)
          for (let tick = firstTick; tick <= lastTick; tick += 1) {
            const tickSec = repeatingBurstSecAtTick(evt, tick)
            if (tickSec === null) continue
            const count = postExitWaveCount(evt.count ?? 1, postExitRepeatWaveIndex(evt, tick, portalSec))
            const laneIndex = resolveStage5CallLane(cache.gameKey, tick)
            for (const pulse of createStage5CallLanePulses({ type: evt.type, count }, laneIndex, tickSec, firstPulse)) {
              const slot = addStage5CallLanePulse(queue.callPulses, pulse, cache.gameKey)
              if (slot >= 0 && pulse.atMs <= queue.lastSpawnMs) spawnStage5CallLanePulse(cache, slot)
            }
          }
          consumedRepeatBurstTicksRef.current[eventIndex] = lastTick
          return
        }
        for (let tick = firstTick; tick <= lastTick; tick += 1) {
          const tickTableSec = repeatingBurstSecAtTick(evt, tick)
          if (tickTableSec === null) continue
          const batch = []
          // 탈출구 개방 후 회차마다 기본 마릿수의 10%씩 선형 증가 — 버티는 압박이 끝없이 자라 탈출을 강요한다.
          // 동시 천장(150)의 남은 칸으로 먼저 자른 뒤 좌표를 뽑는다(오버타임과 같은 순서).
          const count = repeatingBurstSpawnCountForTick(evt, tick, getStageConfig(cache.id).escapePortalSec, totalZombieCounts())
          for (let spawnIndex = 0; spawnIndex < count; spawnIndex += 1) {
            const taken = batch.map((enemy) => enemy.pos)
            // 반복 증원(스3 25초·보스 구간, 스5 보스 구간)도 정규 웨이브다 — 로스터 순환을 탄다.
            const type = rotateRegularSpawnType(cache, evt.type)
            const pos = spawnPosForBurstType(type, cache.bounds, taken, Math.random, cache.obstacles)
            if (!pos) continue
            batch.push({ id: ++_uid, type, pos, statOverride: stageHpOverride(type, cache.id) })
          }
          recordMissionBurstSpawns(store, batch, cache.id, missionSpawnSec)
          addEnemies(batch, true, cache.spawnToken)
        }
        consumedRepeatBurstTicksRef.current[eventIndex] = lastTick
        return
      }
      if (isBossType(evt.type)) {
        const bossBatch = []
        const bossPos = randomSpawnPos(evt.type, cache.bounds, [], Math.random, cache.obstacles)
        if (bossPos) bossBatch.push({ id: ++_uid, type: evt.type, pos: bossPos, statOverride: stageHpOverride(evt.type, cache.id) })
        // 자리를 못 받거나 동시 천장(150)이 차 있으면 다음 틱에 다시 시도한다 — spawnBoss()를 먼저 부르면 store는 보스가
        // 살아 있다고 세는데 addEnemies는 천장에서 끊겨 보스가 조용히 사라진다(잡을 수 없어 다음 스테이지가 안 열린다).
        // 2026-12-16: 모든 보스(B01~B12)가 같다.
        if (!bossBatch.length || clampZombieSpawnRequest(1,totalZombieCounts())<=0) {
          firedBurstsRef.current[Math.trunc(a)]=0
          return
        }
        spawnBoss()
        if (evt.type === 'B02' && bossBatch.length > 0) {
          store.recordMissionEvent({ type: 'boss_spawned', bossId: 'B02' })
        }
        addEnemies(bossBatch, true, cache.spawnToken)
        return
      }
      if (evt.formation === RUN_ZOMBIE_CREW_FORMATION) {
        emitSfx({ id: 'rzlWhistle', volume: 0.5 })
        const batch = createRunZombieCrewEntries(cache.bounds, Math.random, cache.obstacles, { x: playerPos.x, z: playerPos.z }, screenBounds)
          .map((entry) => ({ id: ++_uid, ...entry, statOverride: stageHpOverride(entry.type, cache.id) }))
        recordMissionBurstSpawns(store, batch, cache.id, b)
        addEnemies(batch, true, cache.spawnToken)
        return
      }
      if (evt.formation === STAGE2_GUARD_CHASE_FORMATION) {
        emitSfx({ id: 'stage2GuardWhistle', volume: 0.62 })
        const batch = createStage2GuardChaseEntries(cache.bounds, Math.random, screenBounds, playerPos)
          .map((entry) => ({ id: ++_uid, ...entry, statOverride: stageHpOverride(entry.type, cache.id) }))
        recordMissionBurstSpawns(store, batch, cache.id, b)
        addEnemies(batch, true, cache.spawnToken)
        return
      }
      const count = evt.count ?? 1
      const mixedTypes = evt.mixedTypes ? pickMixedReinforcementTypes(evt.mixedTypes, count, Math.random) : null
      const positions = evt.formation ? formationSpawnPositions(evt.formation, count, cache.bounds, { x: playerPos.x, z: playerPos.z }, Math.random, cache.obstacles, evt.type) : null
      const batch = []
      for (let spawnIndex = 0; spawnIndex < count; spawnIndex += 1) {
        const taken = batch.map((enemy) => enemy.pos)
        const authoredType = mixedTypes ? mixedTypes[spawnIndex] : evt.type
        // 형태 버스트(ring/pincer/swarm…)는 작성 그대로, 정규 행만 로스터 순환을 탄다.
        const type = positions ? rotateFormationSpawnType(cache, authoredType) : rotateRegularSpawnType(cache, authoredType)
        const pos = positions ? positions[spawnIndex] : spawnPosForBurstType(type, cache.bounds, taken, Math.random, cache.obstacles)
        if (!pos) continue
        batch.push({ id: ++_uid, type, pos, statOverride: stageHpOverride(type, cache.id) })
      }
      // 코인 몬스터는 천장 150이 차 있거나 좌표를 못 뽑으면 다음 틱에 다시 시도한다(제한 시간 안에서만).
      if (shouldRetryRewardBurst(evt, batch.length > 0 && clampZombieSpawnRequest(1, totalZombieCounts()) > 0, b)) {
        firedBurstsRef.current[Math.trunc(a)] = 0
        return
      }
      recordMissionBurstSpawns(store, batch, cache.id, b)
      addEnemies(batch, true, cache.spawnToken)
    }
  }

  // 도지 처치 → 그 자리에 보물상자 드랍.
  const onDogeDeath = useCallback((dogeId, pos) => {
    liveDogeCountRef.current = Math.max(0, liveDogeCountRef.current - 1)
    setDoges((prev) => prev.filter((d) => d.id !== dogeId))
    emitSfx({ id: 'chestDrop', volume: 0.66, rate: 0.94 + Math.random() * 0.1 })
    setChests((prev) => [...prev, { id: ++_chestId, pos }])
  }, [])

  // 도지 도주 성공(경계 이탈) → 보상 없이 제거.
  const onDogeEscape = useCallback((dogeId) => {
    liveDogeCountRef.current = Math.max(0, liveDogeCountRef.current - 1)
    setDoges((prev) => prev.filter((d) => d.id !== dogeId))
  }, [])

  // 상자 오픈(드랍+1.5초) → 주변에 코인 잭팟 산포.
  // 여기서 상자를 목록에서 빼면 같은 프레임에 언마운트돼 "퍽" 버스트(뚜껑·플래시)가 한 프레임도
  // 그려지지 않았다. 상자는 버스트가 끝나면 스스로 null을 렌더하고(openedRef로 재오픈 없음),
  // 항목은 런마다 도지 수만큼만 생기며 gameKey 리마운트 때 비워진다.
  const onChestOpen = useCallback((chestId, pos) => {
    for (const coinPos of dogeTreasureCoinPositions(pos)) dropGoldCoin(coinPos)
  }, [dropGoldCoin])

  const onDeath = useCallback((id, dropData) => {
    pushBounded(runtimeQueueRef.current.specialRemovals, id)
    if (!dropData?.pos) return

    const store = useGameStore.getState()
    recordEnemyKill(dominanceSwarmRef.current, getRuntimeElapsedMs(store.elapsedMs))
    store.recordMissionEnemyKill({
      enemyType: dropData.type,
      stageId: store.currentStageId,
      weaponKey: dropData.weaponKey,
      bossId: isBossType(dropData.type) && !dropData.isMatilda ? dropData.type : undefined,
      gameKey: store.gameKey,
      killKey: `${store.gameKey}:special:${id}`,
    })

    emitEnemyDeathVisual(dropData, runtimeQueueRef.current.collapses)
    if (dropData.type === 'RZT') emitRztLunchFoodDrop(dropData.pos)
    // 단추(의상 화폐) 1/300 — 보스·미니보스·마틸다 포함 모든 특수 처치. 산타 좀비는 코인 1 또는 단추 1 중 하나.
    const santaItem = rollKillButtonDrop(dropData.type, dropData.pos, store.runButtons ?? 0)

    const bonus = santaItem ? santaKillBonus(santaItem) : ELITE_BONUS[dropData.type]
    const dropLevel = store.player?.level ?? 1
    if (bonus) {
      const textbookXp = getKillTextbookXp(dropData.type, dropData.xp, store.currentStageId, dropLevel)
      for (let i = 0; i < bonus.textbook; i++) dropTextbook(dropData.pos, textbookXp)
      for (let i = 0; i < bonus.gold; i++)     dropGoldCoin(dropData.pos)
      return
    }

    if (shouldDropTextbook(dropData)) {
      dropTextbook(dropData.pos, scaleKillTextbookXp(dropData.xp, store.currentStageId, dropLevel))
    }
    scheduleRuntimeFlush()
  }, [dropTextbook, dropGoldCoin, scheduleRuntimeFlush])

  const onCollapseDone   = useCallback((id) => {
    setCollapses((prev) => prev.filter((c) => c.id !== id))
  }, [])

  const onTextbookCollect = useCallback((id) => {
    setTextbooks((prev) => prev.filter((o) => o.id !== id))
  }, [])

  // ── 테스트 페이지(샌드박스 판 전용, 2026-12-12 P1) ─────────────────────────────────────────────
  // 아래 함수들은 isQaSandboxRunActive()가 참일 때만 불린다(초기화 효과·프레임 루프의 한 줄 확인). 몸은 전부 기존
  // addEnemies·spawnBoss·enqueueScheduled 경로로 만든다 — 치프 배너·스테이지 HP·동시 150 상한이 그대로 적용된다.
  const seedQaClock = (qaSec) => {
    const cache = stageRuntimeCacheRef.current
    if (!cache || !(qaSec > 0)) return
    const seeded = seedQaStartAt(cache.burstEvents, qaSec, {
      fired: firedBurstsRef.current,
      scheduledRepeatTicks: scheduledRepeatBurstTicksRef.current,
      consumedRepeatTicks: consumedRepeatBurstTicksRef.current,
      trackLaneCueFired: trackLaneCueFiredRef.current,
    }, {
      overtimeTickAt: (s) => overtimeReinforcementTick(s, cache.id),
      dogeSec: DOGE_SPAWN_SEC,
      overtimeTick: overtimeTickRef.current,
      dogeSpawned: dogeSpawnedRef.current,
    })
    overtimeTickRef.current = seeded.overtimeTick
    dogeSpawnedRef.current = seeded.dogeSpawned
  }

  // 시험 몸은 웨이브 구성(70% 밥줄 보충)·로스터 순환 장부를 건드리지 않는다 — 요청한 종·마릿수 그대로 나온다.
  const addQaEnemies = (cache, batch) => {
    const rotation = cache.rosterRotation
    cache.rosterRotation = null
    try { addEnemies(batch, true, cache.spawnToken) } finally { cache.rosterRotation = rotation }
    scheduleRuntimeFlush()
  }

  const spawnQaRequest = (cache, req) => dispatchQaSpawn(req, {
    enemy: ({ type, count, placement, waveRole, textbooks }) => {
      // 치프는 런마다 한 번만 데뷔한다 — 테스트 소환은 매번 배너까지 다시 보이게 장부를 새로 연다.
      cache.chiefDebuts = createChiefDebutLedger()
      const player = { x: playerPos.x, z: playerPos.z }
      const positions = placement === 'ring' && type !== SANTA_SLEIGH_TYPE
        ? formationSpawnPositions('ring', count, cache.bounds, player, Math.random, cache.obstacles, type) : null
      const batch = []
      for (let index = 0; index < count; index += 1) {
        if (type === SANTA_SLEIGH_TYPE) {
          batch.push({ id: ++_uid, ...createSantaSleighEntry(cache.bounds, Math.random, player, screenBounds) })
          continue
        }
        const pos = positions ? positions[index] : spawnPosForBurstType(type, cache.bounds, batch.map((enemy) => enemy.pos), Math.random, cache.obstacles)
        if (pos) batch.push({ id: ++_uid, type, pos, statOverride: stageHpOverride(type, cache.id), waveRole })
      }
      addQaEnemies(cache, batch)
      // E90 숙제 걷기 당번 시험용: 로사리 발밑 둘레에 교과서를 떨군다(XP 책 — 샌드박스 판이라 기록 없음).
      for (let index = 0; index < textbooks; index += 1) {
        const angle = (index / Math.max(1, textbooks)) * Math.PI * 2
        enqueueTextbook([playerPos.x + Math.cos(angle) * 1.6, 0, playerPos.z + Math.sin(angle) * 1.6], 5)
      }
    },
    boss: ({ type }) => {
      const pos = randomSpawnPos(type, cache.bounds, [], Math.random, cache.obstacles)
      // 특수 적 칸(3)이나 동시 150이 차 있으면 보스 수만 올라가지 않게 아무것도 하지 않는다.
      if (!pos || enemiesRef.current.length >= MAX_SPECIAL_ENEMIES || clampZombieSpawnRequest(1, totalZombieCounts()) <= 0) return
      spawnBoss()
      addQaEnemies(cache, [{ id: ++_uid, type, pos, statOverride: stageHpOverride(type, cache.id) }])
    },
    formation: ({ name }) => {
      const player = { x: playerPos.x, z: playerPos.z }
      let entries
      if (name === RUN_ZOMBIE_CREW_FORMATION) {
        emitSfx({ id: 'rzlWhistle', volume: 0.5 })
        entries = createRunZombieCrewEntries(cache.bounds, Math.random, cache.obstacles, player, screenBounds)
      } else if (name === STAGE2_GUARD_CHASE_FORMATION) {
        emitSfx({ id: 'stage2GuardWhistle', volume: 0.62 })
        entries = createStage2GuardChaseEntries(cache.bounds, Math.random, screenBounds, playerPos)
      } else {
        // 썰매 방울 소리는 자연 등장 행 한 곳에서만 낸다(방울 소리 경로 1개 규칙) — 시험 썰매는 소리 없이 나온다.
        entries = [createSantaSleighEntry(cache.bounds, Math.random, player, screenBounds)]
      }
      addQaEnemies(cache, entries.map((entry) => ({ id: ++_uid, ...entry, statOverride: stageHpOverride(entry.type, cache.id) })))
    },
    // 이 판 스테이지 표의 단발 행 하나를 지금 낸다(형태·예고·소리 그대로). 반복 행은 받지 않는다 — 그 버튼은 「N초부터 시작」을 쓴다.
    burstRow: ({ index }) => {
      const evt = cache.burstEvents[index]
      if (!evt || isRepeatingBurstEvent(evt)) return
      enqueueScheduled(SCHEDULE_BURST, index, getRuntimeElapsedMs(useGameStore.getState().elapsedMs) / 1000)
    },
    doge: () => spawnDoge(),
    // 투사체 좀비 25종 한 줄(예고 자세). 빈 경기장에서 쓰는 검수용 — 로사리 3칸 위, 무대 안으로 당겨 세운다.
    lineup: () => {
      const halfRow = 5.2
      const x = Math.max(-cache.bounds.halfX + halfRow, Math.min(cache.bounds.halfX - halfRow, playerPos.x))
      spawnProjectileZombieLineup(enemyPool, { x, z: playerPos.z - 3, telegraph: true })
    },
  })

  const runQaFrame = (cache) => {
    // 앞으로 건너뛰기: [지금, 목표) 사이 행을 지난 것으로 표시한 뒤 시계를 옮긴다(생존 보너스도 지난 것은 이미 받은 것으로).
    const toSec = takeQaSkipSec()
    if (toSec > 0) {
      const state = useGameStore.getState()
      if (toSec > getRuntimeElapsedMs(state.elapsedMs) / 1000) {
        seedQaClock(toSec)
        const ms = Math.round(toSec * 1000)
        const passed = (cache.stageConfig.survivalMilestones ?? []).filter((m) => m.atMs < ms && !state.survivalMilestonesHit.includes(m.atMs))
        setRuntimeElapsedMs(ms)
        useGameStore.setState({ elapsedMs: ms, survivalMilestonesHit: [...state.survivalMilestonesHit, ...passed.map((m) => m.atMs)] })
      }
    }
    // 몸 만들기는 프레임 콜백 밖(다음 RAF)에서 한다 — 프레임 루프는 요청만 꺼낸다(일반 스폰과 같은 규칙).
    const requests = []
    drainQaSpawns((req) => { requests.push(req) })
    if (requests.length) {
      requestAnimationFrame(() => {
        if (stageRuntimeCacheRef.current !== cache) return // 그 사이 판·스테이지가 바뀌었으면 버린다
        for (const req of requests) spawnQaRequest(cache, req)
      })
    }
  }

  usePlayingFrame((_, delta) => {
    const matildaEntry = matildaEntryRef.current
    if (advanceMatildaEntryGrace(matildaEntry, delta)) {
      runtimeQueueRef.current.matildaEntry = matildaEntry
      if (!enqueueScheduled(SCHEDULE_MATILDA)) matildaEntry.pending = true // 예약 줄이 꽉 찼으면 다음 프레임에 다시
    }

    const sec = getRuntimeElapsedMs(useGameStore.getState().elapsedMs) / 1000
    const stageRuntime = stageRuntimeCacheRef.current
    if (!stageRuntime || stageRuntime.id !== currentStageId) return
    if (isQaSandboxRunActive()) runQaFrame(stageRuntime)

    // 화면이 비었는지는 실제 화면 사각형으로 본다(특수 적 몸도 센다). 채우기는 이 프레임 끝에서 예정된 웨이브가 큐에 오른 뒤 판단한다.
    const runtimeQueue = runtimeQueueRef.current
    const visibleEnemyCount = countVisiblePooledEnemies(enemyPool, screenBounds, playerPos.x, playerPos.z)
      + countVisibleEnemyBodies(enemyBodies, screenBounds, playerPos.x, playerPos.z)
    if (visibleEnemyCount === 0 && sec >= stageRuntime.firstRowSec) recordEmptyField(dominanceSwarmRef.current, sec * 1000)
    // 보스 등장 직후 잠깐은 추가 스폰(채우기·우세 무리)을 쉰다 — 보스를 읽을 시간.
    const extraSpawnPaused = isExtraSpawnPaused(screenFillRef.current, useGameStore.getState().bossAliveCount, sec)

    const bounds = stageRuntime.bounds
    // 표준 적은 React/Rapier가 아닌 하나의 풀 step만 수행한다. 시야/장애물 배열은 stage 캐시를 그대로 쓴다.
    const obstacles = stageRuntime.obstacles
    const sightGeneration = sightGenerationRef.current
    const sightTiers = sightTierRef.current
    const sightFrame = sightFrameRef.current = (sightFrameRef.current + 1) % 12
    for (let index = 0; index <= enemyPool.highestActive; index += 1) {
      if (!enemyPool.active[index]) { sightGeneration[index] = 0; sightTiers[index] = 0; enemySightBlocked[index] = 0; continue }
      const tier = getPooledEnemyRenderTier(screenBounds, enemyPool.posX[index], enemyPool.posZ[index], playerPos.x, playerPos.z, sightTiers[index])
      sightTiers[index] = tier
      const generation = enemyPool.generation[index]
      if (!shouldRefreshEnemySight(tier, index, sightFrame, sightGeneration[index], generation)) continue
      const proxy = enemyPool.proxies[index]
      enemySightBlocked[index] = isStageObjectEnemyTrackingBlocked(proxy.translation(), playerPos, obstacles) ? 1 : 0
      sightGeneration[index] = generation
    }
    const stageConfig = stageRuntime.stageConfig
    const context = runtimeContextRef.current
    context.delta = delta
    context.playerX = playerPos.x
    context.playerZ = playerPos.z
    context.halfX = bounds.halfX
    context.halfZ = bounds.halfZ
    context.elapsedSec = sec
    context.activeProjectileCount = enemyProjectilePool.activeCount
    context.stageId = currentStageId
    context.e04IntroSec = getE04IntroSec(currentStageId)
    context.rangedSightObstacles = stageRuntime.rangedBlockers
    context.bossPressure = currentStageId !== 'stage4' && sec >= bossSpawnSec && sec < (stageConfig.escapePortalSec ?? 210)
    // 투사체 좀비 15종: 화면 게이트와 탄 상한(평시 14 / 보스 구간 6). E04의 activeProjectileCount와 섞지 않는다.
    context.screenBounds = screenBounds
    context.projectileZombieShotCount = projectileZombieShotPool.hostileCount
    const player = useGameStore.getState().player
    const dominance = evaluateDominanceSwarm(dominanceSwarmRef.current, {
      nowMs: sec * 1000,
      currentHp: player.hp,
      maxHp: player.maxHp,
      activeEnemyCount: enemyPool.activeCount + enemiesRef.current.length + liveDogeCountRef.current,
      queuedEnemyCount: runtimeQueue.spawnDrain.count + countPendingZombieSchedules(runtimeQueue),
      stageId: currentStageId,
      isBossActive: context.bossPressure || extraSpawnPaused,
      isSpecialPatternActive: matildaSpawned || liveDogeCountRef.current > 0,
    })
    if (dominance.shouldSpawn && !stageRuntime.qaArenaEmpty && enqueueScheduled(SCHEDULE_DOMINANCE_SWARM, dominance.spawnCount, dominance.dominanceScore)) {
      recordDominanceSwarmSpawn(dominanceSwarmRef.current, sec * 1000)
    }
    // Stage 8 B12 셔터 벽(lib/marketShutter.js)이 서 있는 6초 동안만 벽 조각을 장애물 끝에 붙인다. 없으면 같은 배열 그대로.
    context.obstacles = marketShutterObstacles(obstacles, stageRuntime.gameKey)
    context.obstacleCount = context.obstacles.length
    // E100 찹쌀떡이 매달리는 등 뒤 자리(왼등·오른등)는 로사리 몸 방향 기준이다(lib/novelZombie2Behavior.js _clingTargetYaw).
    context.playerFacingX = playerFacing.x
    context.playerFacingZ = playerFacing.z
    enemySimulationRuntime.step(enemyPool, context)
    const runtimeEvent = runtimeEventScratchRef.current
    while (enemySimulationRuntime.events.drainInto(runtimeEvent)) {
      if (runtimeEvent.type === ENEMY_EVENT_CONTACT) {
        const store = useGameStore.getState()
        // A8 ①(stage6 contactDamageMultiplier 0.6): 풀 좀비가 낸 접촉 이벤트(index ≥ 0)만. 폭발·공(index −1)은 그대로.
        const contactDamage = runtimeEvent.index >= 0 ? runtimeEvent.value * getStageContactDamageMultiplier(stageRuntime.id) : runtimeEvent.value
        // Terry 2026-11-22: 풀 좀비 자신의 접촉·근접 특수공격(index ≥ 0)만 접촉 ×1.5. index −1(E99 사망 폭발·E104 공 등)은 그 밖(×1).
        store.damagePlayer(contactDamage, runtimeEvent.index >= 0 ? POOLED_CONTACT_DAMAGE_OPTIONS : undefined)
        recordPlayerDamage(dominanceSwarmRef.current, contactDamage, getRuntimeElapsedMs(store.elapsedMs))
      } else if (runtimeEvent.type === ENEMY_EVENT_RANGED_FIRE) {
        enemyProjectilePool.spawnInto(enemyHandleScratch, runtimeEvent.x, runtimeEvent.y, runtimeEvent.z, runtimeEvent.value, runtimeEvent.aux)
      } else if (runtimeEvent.type === ENEMY_EVENT_PROJECTILE_ZOMBIE_TELEGRAPH) {
        spawnProjectileZombieTelegraphDecal(projectileZombieShotPool, enemyPool, runtimeEvent.index, runtimeEvent.generation)
      } else if (runtimeEvent.type === ENEMY_EVENT_PROJECTILE_ZOMBIE_FIRE) {
        spawnProjectileZombieVolley(projectileZombieShotPool, enemyPool, runtimeEvent.index, runtimeEvent.generation)
      } else if (runtimeEvent.type === ENEMY_EVENT_DEATH || runtimeEvent.type === ENEMY_EVENT_DESPAWN || runtimeEvent.type === ENEMY_EVENT_ERROR) {
        // death 보상은 generation-보호 hit handler에서 despawn 전에 확정한다. 탈주/오류는 보상 없음.
      }
    }
    // 신규 좀비 2차 행동 신호음(예고·판정 엣지만, 공 타격은 drainBallHits가 비우기 전에 읽는다). 풀·런타임은 읽기만 한다.
    cueNovel2Transitions(enemyPool, enemySimulationRuntime.novel2, playerPos.x, playerPos.z)
    cueStage6Programme(stageRuntime.id, stageRuntime.gameKey, sec, enemyPool, useGameStore.getState())
    // E104 공굴리기 대장의 공에 맞은 일반 좀비(60): 무기 히트 브리지로 넘겨 처치·XP를 플레이어 처치로 계산한다(설계 E86).
    // 공은 투사체가 아니라 시야 차단을 보지 않는다(공 경로는 이미 골대 앞에서 멈춘다). 치명타 없음.
    enemySimulationRuntime.novel2.drainBallHits(ballHitDrainRef.current)
    // E100 찹쌀떡이 매달려 있으면 플레이어 이동 ×0.75(2기 ×0.6). 매 스텝 0.12초씩 다시 걸어, 떨어지면 0.12초 안에 풀린다.
    const clingSlowMul = enemySimulationRuntime.novel2.playerSlowMul()
    if (clingSlowMul < 1) applyPlayerSlow(playerSlow, clingSlowMul, 120)
    enemyProjectilePool.step(delta, playerPos.x, playerPos.z, projectileHitRef.current, screenBounds)
    projectileZombieShotPool.step(delta, playerPos.x, playerPos.z, projectileHitRef.current, screenBounds, playerSlow, bounds, playerImpulse)

    goldTimerRef.current -= delta * 1000
    if (goldTimerRef.current <= 0) {
      enqueueScheduled(SCHEDULE_GOLD)
      goldTimerRef.current = nextGoldInterval()
    }

    // 춤추는 도지 이벤트 — 모든 스테이지 60초 시점에 중앙에서 1회 스폰(스폰 펑 연출 경유).
    if (stageHasDancingDoge(stageRuntime.id) && shouldSpawnDoge(sec, dogeSpawnedRef.current)) {
      dogeSpawnedRef.current = true
      enqueueScheduled(SCHEDULE_DOGE)
    }

    const overtime = shouldScheduleOvertimeReinforcement(overtimeTickRef.current, sec, stageRuntime.id)
    if (overtime.shouldSchedule) {
      overtimeTickRef.current = overtime.tick
      enqueueScheduled(SCHEDULE_OVERTIME)
    }

    // Stage 5 전교 호출 방송: 차임/호출 단계를 판정해 발행하고(차임 진입 프레임에 레인 스냅샷),
    // 시각이 된 펄스를 스케줄 큐에 올린다. 스칼라 쓰기만 한다(객체 생성은 RAF).
    if (stageRuntime.id === STAGE5_CALL_STAGE_ID) {
      const spawnMs = sec * 1000
      runtimeQueue.lastSpawnMs = spawnMs
      const visual = getStage5CallLaneVisual(spawnMs, stageRuntime.id, 'playing', callLaneVisualScratchRef.current)
      const callState = getStage5CallLaneState()
      if (visual.cycle >= 0) {
        const sameCycle = callState.gameKey === stageRuntime.gameKey && callState.cycle === visual.cycle && callState.laneIndex >= 0
        publishStage5CallLaneState(stageRuntime.gameKey, visual.cycle, sameCycle ? callState.laneIndex : laneIndexForX(playerPos.x), visual.chiming ? 'chiming' : 'calling')
      } else if (callState.phase !== 'idle') {
        publishStage5CallLaneState(callState.gameKey, callState.cycle, callState.laneIndex, 'idle')
      }
      const pulses = runtimeQueue.callPulses
      if (pulses) {
        for (let slot = 0; slot < pulses.state.length; slot += 1) {
          if (pulses.state[slot] !== 1 || pulses.gameKey[slot] !== stageRuntime.gameKey || pulses.atMs[slot] > spawnMs) continue
          if (enqueueScheduled(SCHEDULE_STAGE5_CALL_LANE, slot, 0)) pulses.state[slot] = 2
        }
      }
    }
    // 보스 소환 요청(Enemy.jsx B10 → bossSummonQueue). 큐에 자리가 있을 때만 꺼내고, 이전 런 요청은 버린다.
    const summonScratch = bossSummonScratchRef.current
    while (runtimeQueue.scheduleCount < runtimeQueue.scheduleKind.length && drainBossSummonInto(summonScratch)) {
      if (summonScratch.gameKey !== stageRuntime.gameKey) continue
      const summonBossType = enemyTypeFromCode(summonScratch.bossTypeCode)
      if (summonBossType && EXPANSION_BOSSES[summonBossType]?.summon) enqueueScheduled(SCHEDULE_EXPANSION_SUMMON, summonScratch.bossTypeCode, 0)
      else enqueueScheduled(SCHEDULE_BOSS_SUMMON, summonScratch.x, summonScratch.z)
    }
    // A8 ② 나눠 내기: 시각이 된 몸을 넣은 순서대로 드레인 큐에 넣는다(나오는 순간 화면 밖 재확인은 spawnPooledEnemy가 한다).
    if (runtimeQueue.staggered?.length && !runtimeQueue.staggerReleaseQueued && runtimeQueue.staggered.some((item) => item.atSec <= sec)) {
      runtimeQueue.staggerReleaseQueued = enqueueScheduled(SCHEDULE_STAGGER_RELEASE)
    }
    // 천장(150)이나 좌표 실패로 미뤄 둔 B05 시간 소환 몫: 보스가 살아 있고 자리가 나면 한 소환 크기씩 다시 올린다.
    // 판·스테이지가 바뀌었거나 보스가 죽었으면 조용히 버린다. 경고·호루라기는 원래 소환 시각에 이미 울렸으니 다시 내지 않는다.
    if (runtimeQueue.summonDeferredCount > 0) {
      if (runtimeQueue.summonDeferredGameKey !== stageRuntime.gameKey || runtimeQueue.summonDeferredStageId !== stageRuntime.id
        || !(useGameStore.getState().bossAliveCount > 0)) {
        runtimeQueue.summonDeferredCount = 0
      } else if (clampZombieSpawnRequest(1, totalZombieCounts()) > 0) {
        const chunk = Math.min(runtimeQueue.summonDeferredCount, runtimeQueue.summonDeferredChunk)
        if (enqueueScheduled(SCHEDULE_EXPANSION_SUMMON, runtimeQueue.summonDeferredTypeCode, chunk)) runtimeQueue.summonDeferredCount -= chunk
      }
    }

    // 버스트 스케줄 발화.
    // 모든 일반 좀비와 보스는 명시 BURST_EVENTS/STAGE2/3/4_BURST_EVENTS에서만 발화한다.
    // 20~40초 랜덤 웨이브, 중간 보강, 보스 호위 자동 웨이브는 런타임에서 발화하지 않는다.
    const burstEvents = stageRuntime.burstEvents
    for (let burstIndex = 0; burstIndex < burstEvents.length; burstIndex += 1) {
      const evt = burstEvents[burstIndex]
      if (isRepeatingBurstEvent(evt)) {
        const tick = repeatingBurstTickAt(evt, sec)
        if (tick === null || tick <= scheduledRepeatBurstTicksRef.current[burstIndex]) continue
        if (enqueueScheduled(SCHEDULE_BURST, burstIndex, tick)) scheduledRepeatBurstTicksRef.current[burstIndex] = tick
        continue
      }
      // 트랙 계주 대열 직전 호루라기(1회). 1.2초 앞에서 울린다.
      if (evt.formation === 'track_lanes' && !trackLaneCueFiredRef.current[burstIndex] && sec >= evt.sec - TRACK_LANE_CUE_LEAD_SEC) {
        trackLaneCueFiredRef.current[burstIndex] = 1
        try { emitSfx({ id: STAGE6_SFX.relayWhistle, volume: 0.65 }) } catch { /* 오디오는 선택 사항 */ }
      }
      if (!shouldScheduleBurst(firedBurstsRef.current[burstIndex], sec, evt.sec)) continue
      if (isExpansionStage(stageRuntime.id)) {
        if(enqueueScheduled(SCHEDULE_BURST,burstIndex,sec)) firedBurstsRef.current[burstIndex]=1
        continue
      }
      firedBurstsRef.current[burstIndex] = 1
      // 세 번째 인자는 미션 생존 집계용 스폰 실시각이다(runSurvivalSeconds와 뺄셈한다).
      enqueueScheduled(SCHEDULE_BURST, burstIndex, sec)
    }

    // 빈 화면 채우기: 화면 안이 3마리 이하면 최소 마릿수에 모자란 만큼만 부른다. 막 예약된 무리가 있으면 그 몸이 큐에 들어간 다음 프레임에 센다.
    if (sec >= SCREEN_FILL.startSec && !extraSpawnPaused && !stageRuntime.qaArenaEmpty && countPendingZombieSchedules(runtimeQueue) === 0) {
      const counts = totalZombieCounts()
      const fillCount = clampZombieSpawnRequest(advanceScreenFill(screenFillRef.current, {
        deltaSec: delta,
        sec,
        visibleCount: visibleEnemyCount,
        nearCount: visibleEnemyCount > LOW_DENSITY_ENEMY_THRESHOLD ? visibleEnemyCount : countNearPooledEnemies(enemyPool, screenBounds),
        aliveCount: counts.pooledActive + counts.specialActive,
        queuedCount: counts.pooledQueued,
      }, screenFillConfig(stageRuntime.id)), counts)
      const moveCount = hasRecentKills(dominanceSwarmRef.current, SCREEN_FILL.moveMinKills, sec * 1000)
        ? takeLeftBehindMoves(screenFillRef.current, sec, visibleEnemyCount, counts.pooledQueued + fillCount, screenFillConfig(stageRuntime.id))
        : 0
      if (fillCount > 0 || moveCount > 0) enqueueScheduled(SCHEDULE_SCREEN_FILL, fillCount, moveCount)
    }

  })

  return (
    <>
      {specialEnemies.map((e) => (
        <Enemy key={e.id} id={e.id} type={e.type} spawnPos={e.pos} onDeath={onDeath} statOverride={e.statOverride} isMatilda={e.isMatilda} runCrewDir={e.runCrewDir} />
      ))}
      {/* 교과서 전부를 Studio 튜닝 템플릿 1벌 + InstancedMesh로 그린다(2026-11-13, 동작 변화 없음). */}
      <XpTextbookLayer textbooks={textbooks} onCollect={onTextbookCollect} />
      {/* 황금 코인 전부를 Studio 튜닝 템플릿 1벌 + InstancedMesh 풀로 그린다(2026-12-21, 동작 변화 없음). */}
      <GoldCoinLayer />
      <EnemyDeathCollapseLayer />
      {collapses.map((c) => (
        <EnemyDeathCollapse key={c.id} {...c} onDone={onCollapseDone} />
      ))}
      {doges.map((d) => (
        <DancingDogeEvent key={d.id} id={d.id} position={d.pos} scale={d.scale} hp={d.hp}
          escapeDir={d.dir} bounds={d.bounds} onDeath={onDogeDeath} onEscape={onDogeEscape} />
      ))}
      {chests.map((c) => (
        <TreasureChest key={c.id} id={c.id} position={c.pos} onOpen={onChestOpen} />
      ))}
    </>
  )
}
