import { Suspense, memo, useRef, useState, useEffect, useCallback, useMemo } from 'react'
import { createHitFlashSignal, setHitFlashSignal } from '../lib/hitFlashSignal.js'
import { useFrame, useLoader } from '@react-three/fiber'
import { Billboard } from '@react-three/drei'
import StudioTunedGroup from './StudioTunedGroup.jsx'
import { RigidBody, CuboidCollider } from '@react-three/rapier'
import * as THREE from 'three'
import spawnSmokeUrl from '../assets/effects/spawn_smoke_puff.webp'
import { enemyBodies, playerPos, enemyProjectilePool, enemyHandleScratch, playerSlow } from '../lib/refs.js'
import { applyPlayerSlow } from '../lib/projectileZombieShotPool.js'
import { PROJECTILE_ZOMBIE_STATS } from '../lib/projectileZombieBehavior.js'
import { getCachedBoxGeo, getCachedToonMat, getSharedOutlineMat, getFlashMat, inflateScale, outlineMat, toonMat } from '../lib/toon.js'
import { useGameStore } from '../store/useGameStore.js'
import { logKill, logPlaytestEvent } from '../lib/playtestLogger.js'
import { emitSfx } from '../lib/sfxEvents.js'
import { resolveWeaponHitBurst, spawnVfxBurst } from '../lib/vfxBursts.js'
import { emitDamageNumber, DAMAGE_NUMBER_COLORS } from '../lib/damageNumbers.js'
import { resolveCriticalHit } from '../lib/criticalHits.js'
import { emitCriticalHitScreenShake, emitEnemyHitScreenShake } from '../lib/criticalScreenShake.js'
import { createEnemyCriticalHitBurstEvent, createEnemyHitSparkEvent, resolveEnemyHitKnockback, spawnEnemyHitVfx } from '../lib/enemyHitVfx.js'
import { resolveCollapseIntensity } from '../lib/enemyDeathCollapse.js'
import { canE04FireProjectile, getE04IntroSec } from '../lib/stage2ProjectileRules.js'
import { ZOMBIE_CONTACT_DAMAGE_SOURCE } from '../lib/outfitCatalog.js'
import { E04_PROJECTILE_RADIUS, ENEMY_PROJECTILE_KIND_SPHERE, chefIngredientKindAt } from '../lib/enemyProjectilePool.js'
import {
  CHEF_PHASE1,
  CHEF_TELEGRAPH,
  CHEF_PHASE2,
  CHEF_ENRAGE_HP_RATIO,
  advanceChefBossPhase,
  resolveChefBossActiveStats,
} from '../lib/chefBossPhase.js'
import { getStageBounds, getStageConfig, isSolidPropStage } from '../lib/stageConfig.js'
import { getRuntimeElapsedMs } from '../lib/gameRuntimeTime.js'
import { getMatildaDashSpeed } from '../lib/matildaDashSpeed.js'
import { isBossType } from '../lib/burstEvents.js'
import { deathSfxId } from '../lib/enemyDeathSfx.js'
import {
  B02_BLOCKADE_LINE_WIDTH,
  advanceB02CorridorBlockade,
  consumeB02CorridorBlockadeHit,
  createB02CorridorBlockadeState,
  getB02CorridorBlockadeLineZs,
  getB02CorridorBlockadeTrigger,
  startB02CorridorBlockade,
} from '../lib/b02CorridorBlockade.js'
import {
  B03_SHUTTLE_LANE_WIDTH,
  B03_SHUTTLE_RETELEGRAPH_MS,
  B03_SHUTTLE_TELEGRAPH_MS,
  advanceB03ShuttleRun,
  consumeB03ShuttleRunPassHit,
  createB03ShuttleRunState,
  getB03ShuttleBodyMaxStep,
  getB03ShuttleRunTrigger,
  getB03ShuttleRunFacingX,
  getB03ShuttleRunHopHeight,
  getB03ShuttleRunLaneFromBoss,
  getB03ShuttleRunLaneGeometry,
  getB03ShuttleRunPlayerDamage,
  getB03ShuttleRunX,
  getB03ShuttleStompRing,
  getB03ShuttleTelegraphBlinkFactor,
  isB03ShuttleNewLanding,
  startB03ShuttleRun,
  stepB03ShuttleBodyToward,
} from '../lib/b03ShuttleRun.js'
import {
  B04_SOUP_BLAST_TELEGRAPH_MS,
  advanceB04SoupBlast,
  consumeB04SoupBlastHit,
  createB04SoupBlastState,
  getB04SoupBlastCircles,
  getB04SoupBlastTrigger,
  startB04SoupBlast,
} from '../lib/b04SoupBlast.js'
import { getGameplayFrameDeltaMs } from '../lib/pausableStateTimer.js'
import { getStageObjectSightObstacles, isStageObjectEnemyTrackingBlocked, isStageObjectSightBlocked } from './StageObjects/stageObjectColliders.js'
import { MATILDA_SHOVE_DISTANCE, MATILDA_SHOVE_MS, resolveMatildaShoveTarget } from '../lib/pajamaGuard.js'
import { isPlayerWeaponSightBlocked } from '../lib/weaponTargeting.js'
import ZombieMesh from './ZombieMesh.jsx'
import { registerPlanarShadowCaster } from '../lib/planarShadow.js'
import { BossPropRefsContext, createBossPropRefs } from './bossProps/bossPropRefs.js'
import { B01WorldProps } from './bossProps/B01Props.jsx'
import { B02WorldProps } from './bossProps/B02Props.jsx'
import { B03WorldProps } from './bossProps/B03Props.jsx'
import { B04WorldProps } from './bossProps/B04Props.jsx'
import { EXPANSION_BOSSES, EXPANSION_STATS, isExpansionBoss, isExpansionStage } from '../lib/expansionContent.js'
import { createBossSummonState, publishBossSummonWarning, stepBossSummon } from '../lib/expansionBossSummons.js'
import { STAGE6_SFX } from '../lib/stage6AssemblySpeech.js'
import { hasClearRangedSight, isRangedPropBlockStage } from '../lib/stageRangedBlockers.js'
import { createExpansionAttackState, stepExpansionAttack, cancelExpansionAttack } from '../lib/expansionAttackRuntime.js'
import { queueB10StampDeathMark } from './B10StampDeathMark.jsx'
import { createB10StampImpactTracker, stepB10StampImpact } from '../lib/b10StampImpact.js'
import { NOVEL2_ZOMBIE_STATS } from '../lib/novelZombie2Content.js'
import { VILLAGE_ZOMBIE_STATS } from '../lib/villageZombieContent.js'
import { MARKET_ZOMBIE_STATS } from '../lib/marketZombieContent.js'
import { ROAD_ZOMBIE_STATS, ROAD_ZOMBIE_TYPE } from '../lib/roadZombieRoster.js'
import { SANTA_GIFT_STATS, SANTA_GIFT_TYPE, SANTA_SLEIGH_STATS, SANTA_SLEIGH_TYPE } from '../lib/santaEvent.js'
import { B10_SFX, STAGE5_BOSS_STATS, createB10SummonState, isAuthoredAttackBoss, isB10EnrageTransitionDone, stepB10SummonTriggers, AUTHORED_ATTACK_BOSSES } from '../lib/stage5ViceBoss.js'
import { pushBossSummon } from '../lib/bossSummonQueue.js'
import MiniHealthBar from './MiniHealthBar.jsx'
import { CHARGE_CUE_PULSE_RAD_PER_SEC } from '../lib/warningPulse.js'
import { registerPrewarm } from '../lib/runtimePrewarm.js'
import { TELEGRAPH_PALETTE, circleLoop, createBossMark, setBossMark, telegraphOpacity } from '../lib/telegraphStyle.js'
import TelegraphFeather from './TelegraphFeather.jsx'
import {
  MATH_TEACHER_SWING_ARC_HALF_RAD,
  MATH_TEACHER_SWING_RADIUS,
  MATH_TEACHER_SWING_RECOVERY_MS,
  MATH_TEACHER_SWING_WINDUP_MS,
  applyMathTeacherSwing,
  getMathTeacherPlayerDamage,
  isInMathTeacherSwingArc,
} from '../lib/mathTeacherSpecial.js'
import {
  ATTENDANCE_SLAM_COUNT,
  ATTENDANCE_SLAM_IMPACT_FLASH_MS,
  ATTENDANCE_SLAM_RADIUS,
  ATTENDANCE_SLAM_TOTAL_MS,
  getAttendanceSlamCenter,
  getAttendanceSlamImpactMs,
  getAttendanceSlamPhase,
  getAttendanceSlamPlayerDamage,
  isInAttendanceSlamZone,
} from '../lib/attendanceBookSlam.js'
import {
  getB01CompassPhase, getB01CompassPlayerDamage, didB01CompassSweepHit, isB01CompassReady,
} from '../lib/b01CompassCircle.js'
import {
  B02_ROLL_CALL_MARK_COUNT, B02_ROLL_CALL_TOTAL_MS, getB02RollCallDetonateMs, getB02RollCallMarkMs,
  getB02RollCallPlayerDamage, isB02RollCallReady, isInB02RollCallMark,
} from '../lib/b02RollCall.js'
import {
  B03_DODGEBALL_COUNT, B03_DODGEBALL_START_DISTANCE, B03_DODGEBALL_TELEGRAPH_MS, B03_DODGEBALL_TOTAL_MS,
  didB03DodgeballHit, getB03DodgeballDistance, getB03DodgeballLaneDir, getB03DodgeballPlayerDamage,
} from '../lib/b03WhistleDodgeball.js'
import {
  B04_PAN_EGG_FLIGHT_MS, B04_PAN_FAN_HALF_RAD, B04_PAN_PUDDLE_MS, B04_PAN_RADIUS, B04_PAN_RECOVERY_MS, B04_PAN_SLOW_MUL,
  B04_PAN_SLOW_REFRESH_MS, B04_PAN_WINDUP_MS, getB04PanEggTargets, getB04PanPlayerDamage, isInAnyB04PanPuddle, isInB04PanFan,
} from '../lib/b04PanFlip.js'
import {
  advanceB04SoupChain, consumeB04SoupChainHits, countB04SoupChainNewExplosions, createB04SoupChainState,
  getB04SoupChainPlayerDamage, startB04SoupChain, tickB04SoupChainCooldown,
} from '../lib/b04SoupChain.js'
import {
  B01CompassVisual, B02RollCallVisual, B03DodgeballVisual, B04PanEggsVisual, B04SoupChainVisual, BossFanTelegraph,
} from './BossSpecialVisuals.jsx'
// 테스트 페이지(P2): 샌드박스 판에서만 도는 보스 패턴·소환 강제(lib/qaBodyControls.js).
import { isQaSandboxRunActive } from '../lib/qaSandbox.js'
import { forceQaBossPattern, forceQaBossSummon } from '../lib/qaBodyControls.js'

// "효과 없이는 스폰 없음" — 첫 스폰에서 텍스처 로딩 지연으로 연기가 스킵되지 않도록
// 모듈 로드 시점에 스폰 연기 텍스처를 미리 로드해 캐시에 올려둔다.
// 비브라우저(테스트) 환경에서는 로더가 실패할 수 있어 방어적으로 감싼다.
// 프리로드가 실패하더라도 스폰 리빌 딜레이는 그대로 유지되므로 연기 없는 스폰은 발생하지 않는다.
if (typeof document !== 'undefined' && import.meta.env?.MODE !== 'test') {
  try {
    useLoader.preload(THREE.TextureLoader, spawnSmokeUrl)
  } catch {
    /* ignore preload failure */
  }
}

const _dir = new THREE.Vector3()
const _pos = new THREE.Vector3()
const _chargeTarget = new THREE.Vector3()
const _fireDir = new THREE.Vector3()
// setLinvel???꾨떖?섎뒗 ?ъ궗??媛앹껜 ??留??꾨젅???몃씪??媛앹껜 ?앹꽦 諛⑹?
const _vel = { x: 0, y: 0, z: 0 }
const _sightBlockedVelocity = { x: 0, z: 0 }
const MATILDA_DASH_SFX = Object.freeze({ id: 'matildaDash', volume: 0.76 })
// 2026-11-14 Terry "마틸다 여자아이 목소리 엄수": 반사 돌진도 원래 높이로 낸다(rate 0.88 = 2반음 낮춤이 아이 목소리를 둔하게 만들었다).
const MATILDA_DASH_REVERSE_SFX = Object.freeze({ id: 'matildaDash', volume: 0.52 })
const MATILDA_LAUGH_SFX = Object.freeze({ id: 'matildaLaugh', volume: 0.82 })
// 0 = 몸통에 닿는 그 프레임에 즉사. 유예 없음(2026-08-13 사용자 지시).
// 예전 1000ms 유지 조건은 스쳐 지나가면 안 죽는 구멍이었다.
export const MATILDA_CONTACT_KILL_DELAY_MS = 0
// Terry 2026-11-22: 좀비·보스 직접 접촉(몸통·돌진·근접 휘두르기) 피해 ×1.5 태그(useGameStore.damagePlayer가 곱한다).
const ZOMBIE_CONTACT_DAMAGE = Object.freeze({ source: ZOMBIE_CONTACT_DAMAGE_SOURCE })
const ZOMBIE_CONTACT_DAMAGE_IGNORE_INVULNERABILITY = Object.freeze({ source: ZOMBIE_CONTACT_DAMAGE_SOURCE, ignoreInvulnerability: true })
// 2026-12-05 보스 필살기 업그레이드(컴퍼스·호명·피구공·프라이팬·국물 연쇄): 사양의 "현재 HP N%"가 그대로 들어가도록
// 접촉 ×1.5 태그를 쓰지 않는 별도 source. 무적시간은 존중한다(ignoreInvulnerability 없음).
export const BOSS_SPECIAL_DAMAGE_SOURCE = 'bossSpecial'
const BOSS_SPECIAL_DAMAGE = Object.freeze({ source: BOSS_SPECIAL_DAMAGE_SOURCE })
// emitSfx 묶음(아이디는 soundmini 정본 sfxRegistry). 모르는 id면 레지스트리가 조용히 버린다.
const B01_CHALK_SCREECH_SFX = Object.freeze({ id: 'b01ChalkScreech', volume: 0.8 })
const B01_RULER_WHACK_SFX = Object.freeze({ id: 'b01RulerWhack', volume: 0.9 })
const B01_COMPASS_SWEEP_SFX = Object.freeze({ id: 'b01CompassSweep', volume: 0.85 })
const B01_COMPASS_THUNK_SFX = Object.freeze({ id: 'b01CompassThunk', volume: 0.85 })
const B02_PAGE_FLIP_SFX = Object.freeze({ id: 'b02PageFlip', volume: 0.75 })
const B02_BOOK_SLAM_SFX = Object.freeze({ id: 'b02BookSlam', volume: 0.8 })
// 3타는 더 무겁게: 음량 ↑ + 재생 속도 ↓(낮은 음).
const B02_BOOK_SLAM_HEAVY_SFX = Object.freeze({ id: 'b02BookSlam', volume: 1, rate: 0.82 })
const B02_ROLL_CALL_BEEP_SFX = Object.freeze({ id: 'b02RollCallBeep', volume: 0.8 })
const B03_WHISTLE_SFX = Object.freeze({ id: 'b03Whistle', volume: 0.85 })
const B03_DODGEBALL_THROW_SFX = Object.freeze({ id: 'b03DodgeballThrow', volume: 0.85 })
const B04_PAN_SIZZLE_SFX = Object.freeze({ id: 'b04PanSizzle', volume: 0.8 })
const B04_PAN_BANG_SFX = Object.freeze({ id: 'b04PanBang', volume: 0.95 })

// 諛⑺뼢 ?뚯쟾 ?ы띁 ??useFrame ???⑥닔 ?ъ깮??諛⑹?瑜??꾪빐 紐⑤뱢 ?덈꺼
function _applyRotation(groupRef, dx, dz, turnRate = 0.12) {
  if (!groupRef.current) return
  if (Math.hypot(dx, dz) <= 0.0001) return
  const targetY = Math.atan2(dx, dz)
  let diff = targetY - groupRef.current.rotation.y
  while (diff >  Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  groupRef.current.rotation.y += diff * turnRate
}

export const ENEMY_SIZE_MULTIPLIER = 4 / 3
const BASE_COL = [0.14, 0.26, 0.10]
// 특수 적(보스 B01~B12 — 이 컴포넌트로 그리는 몸은 보스와 마틸다뿐, 마틸다는 센서라 마찰이 없다) 콜라이더 마찰(2026-12-06 balanceqa B12 측정).
// 기본 0.5에서는 보스(로사리보다 약 15배 무거움)가 로사리를 이동 경계에 밀어붙이면 옆으로 빠지는 입력이 16%만 먹었다 → 0 + 'Min'이면 96%.
// 'Min'은 상대 콜라이더(로사리 0.5·노점/셔터 1)와 섞을 때 0을 고르게 한다(기본 'Average'면 0.25로 섞여 91%). 되돌리기 = 이 두 값을 지운다.
export const SPECIAL_ENEMY_COLLIDER_FRICTION = 0
// Rapier CoefficientCombineRule.Min = 1(숫자로 둔다 — rapier를 가짜로 바꾸는 테스트들이 이 enum을 내보내지 않는다. 같은 값인지는 Enemy.bossFriction.test.js가 본다).
export const SPECIAL_ENEMY_FRICTION_COMBINE_RULE = 1
export const PLAYER_CONTACT_HALF_EXTENT = 0.136
// 마틸다는 표면이 스치는 순간이 아니라 플레이어 반폭의 약 절반만큼 실제로 겹친 뒤 즉사한다.
// "닿자마자" 판정처럼 보였던 가장자리 접촉 억제값이다.
export const MATILDA_CONTACT_PLAYER_OVERLAP_THRESHOLD = PLAYER_CONTACT_HALF_EXTENT * 0.5
// 최우선 연출 스펙(정본): 좀비 스폰 요청 시 "펑 연기가 먼저" 300ms 동안 완벽하게
// 보인 뒤 좀비가 등장한다. 연기는 앞 300ms 불투명(opacity 1.0) 유지 후 페이드아웃.
export const ENEMY_SPAWN_REVEAL_DELAY_MS = 300
export const SPAWN_SMOKE_DURATION_MS = 800
// 앞 구간 불투명 유지 시간 = 리빌 딜레이. 이 시점까지 연기가 100% 보인 뒤 좀비가 뜬다.
export const SPAWN_SMOKE_OPAQUE_MS = ENEMY_SPAWN_REVEAL_DELAY_MS
// 줌아웃 45° 카메라에서 좀비보다 큼직하게 — 기존(0.62→1.12) 대비 2배 이상 확대.
export const SPAWN_SMOKE_START_SCALE = 1.7
export const SPAWN_SMOKE_END_SCALE = 3.1

// 경과 시간(ms) → 연기 불투명도. 앞 SPAWN_SMOKE_OPAQUE_MS 동안 1.0 유지 후 선형 페이드아웃.
export function getSpawnSmokeOpacity(elapsedMs) {
  if (elapsedMs <= SPAWN_SMOKE_OPAQUE_MS) return 1
  const fadeSpan = SPAWN_SMOKE_DURATION_MS - SPAWN_SMOKE_OPAQUE_MS
  if (fadeSpan <= 0) return 0
  return Math.max(0, 1 - (elapsedMs - SPAWN_SMOKE_OPAQUE_MS) / fadeSpan)
}
export const ENEMY_SPAWN_SFX_COOLDOWN_MS = 110
// Wall half-thickness (0.5) + Matilda's widest collider half-extent (0.3733,
// i.e. BASE_COL[0] * B01 scale(2.00) * ENEMY_SIZE_MULTIPLIER -- recomputed after
// B01's scale was rolled back from 3.0 to 2.00), with a generous physics
// tolerance left in place so a wall collision cannot stall the loop.
export const MATILDA_EDGE_INSET = 1.2
export const MATILDA_LAUGH_DURATION_MS = 900
export const MATILDA_CHARGE_STALL_REVERSE_MS = 70
export const MATILDA_CHARGE_STALL_MOVE_RATIO = 0.18

export function hasMatildaReachedStageEdge(position, bounds, inset = MATILDA_EDGE_INSET) {
  return Math.abs(position.x) >= bounds.halfX - inset
    || Math.abs(position.z) >= bounds.halfZ - inset
}

// 가장자리 도달 허용 오차(2026-12-21 "마틸다 화면내 정지버그"). clampMatildaDashSpeedToBounds는 한 프레임에
// 정확히 경계선까지만 가는 속도를 주지만, 물리 몸체의 linearDamping(8)이 그 이동의 ~88%만 내주고 위치는 f32라
// 남은 거리가 매 프레임 줄어들 뿐 경계선(`>= limit`)에 끝내 닿지 않는다 → 'charge' 상태로 속도 0인 채 영원히 멈췄다
// (expectedMove가 0.0001 아래라 정체 반전 판정도 꺼진다). 경계선 바로 앞(이 거리 안)이면 도달로 본다.
// 1.2u 인셋에 비해 무시할 만한 거리라 웃음 위치·돌진 거리는 사실상 그대로다.
export const MATILDA_EDGE_REACH_EPSILON = 0.02

export function isMatildaChargingOutward(position, direction, bounds, inset = MATILDA_EDGE_INSET) {
  const edgeX = bounds.halfX - inset - MATILDA_EDGE_REACH_EPSILON
  const edgeZ = bounds.halfZ - inset - MATILDA_EDGE_REACH_EPSILON
  return (position.x >= edgeX && direction.x > 0)
    || (position.x <= -edgeX && direction.x < 0)
    || (position.z >= edgeZ && direction.z > 0)
    || (position.z <= -edgeZ && direction.z < 0)
}

// 돌진 방향 정하기(2026-12-22 "마틸다 맨날 중간에 정지했었어"). 플레이어는 아래쪽 벽(스테이지 2는 좌우 벽도)에서 마틸다의
// 가장자리선(1.2u)보다 바깥까지 갈 수 있다. 그때 선 위의 마틸다가 로사리를 그대로 겨누면 방향이 바깥쪽이라 돌진 첫 프레임에
// 도달로 판정돼 다시 웃고, 로사리가 벽을 떠날 때까지 제자리에서 웃음만 반복했다. 이미 닿은 가장자리 쪽 성분은 버리고
// 벽을 따라 돌진한다. 남는 방향이 없으면(정확히 겹침) 맵 중앙으로 간다. out에 단위 벡터를 쓴다(할당 없음).
export function writeMatildaDashDirection(out, position, toPlayerX, toPlayerZ, bounds, inset = MATILDA_EDGE_INSET) {
  const edgeX = bounds.halfX - inset - MATILDA_EDGE_REACH_EPSILON
  const edgeZ = bounds.halfZ - inset - MATILDA_EDGE_REACH_EPSILON
  let x = Math.abs(position.x) >= edgeX && toPlayerX * position.x > 0 ? 0 : toPlayerX
  let z = Math.abs(position.z) >= edgeZ && toPlayerZ * position.z > 0 ? 0 : toPlayerZ
  let length = Math.hypot(x, z)
  if (length <= 0.0001) {
    x = -position.x
    z = -position.z
    length = Math.hypot(x, z)
  }
  out.x = length > 0 ? x / length : 0
  out.z = length > 0 ? z / length : 1
  return out
}

export function isMatildaChargeBlockedFrame({
  movedAlong,
  expectedMove,
  distanceToPlayer,
  hitDistance,
  moveRatio = MATILDA_CHARGE_STALL_MOVE_RATIO,
}) {
  return isMatildaChargeBlockedValues(movedAlong, expectedMove, distanceToPlayer, hitDistance, moveRatio)
}

export function isMatildaChargeBlockedValues(movedAlong, expectedMove, distanceToPlayer, hitDistance, moveRatio = MATILDA_CHARGE_STALL_MOVE_RATIO) {
  if (expectedMove <= 0.0001) return false
  if (distanceToPlayer <= hitDistance + 0.08) return false
  return movedAlong < expectedMove * moveRatio
}

export function shouldReverseMatildaChargeOnObstacle({
  movedAlong,
  expectedMove,
  distanceToPlayer,
  hitDistance,
  stalledMs,
}) {
  return shouldReverseMatildaChargeOnObstacleValues(movedAlong, expectedMove, distanceToPlayer, hitDistance, stalledMs)
}

export function shouldReverseMatildaChargeOnObstacleValues(movedAlong, expectedMove, distanceToPlayer, hitDistance, stalledMs) {
  return isMatildaChargeBlockedValues(movedAlong, expectedMove, distanceToPlayer, hitDistance)
    && stalledMs >= MATILDA_CHARGE_STALL_REVERSE_MS
}

export function advanceEnemySpawnTimer(elapsedMs, deltaSec, phase) {
  return phase === 'playing' ? elapsedMs + deltaSec * 1000 : elapsedMs
}

export function createMatildaContactKillCountdown(delayMs = MATILDA_CONTACT_KILL_DELAY_MS) {
  return { delayMs, started: false, fired: false, remainingMs: delayMs }
}

export function advanceMatildaContactKillCountdown(countdown, contact, deltaMs) {
  if (!countdown || countdown.fired) return false
  if (!contact) {
    countdown.started = false
    countdown.remainingMs = countdown.delayMs
    return false
  }
  if (!countdown.started) {
    countdown.started = true
  }
  countdown.remainingMs = Math.max(0, countdown.remainingMs - Math.max(0, deltaMs))
  if (countdown.remainingMs <= 0 && !countdown.fired) {
    countdown.fired = true
    return true
  }
  return false
}

// 즉사가 막혔을 때(곰돌이 잠옷) 카운트다운을 처음 상태로 되돌린다.
export function resetMatildaContactKillCountdown(countdown) {
  if (!countdown) return
  countdown.started = false
  countdown.fired = false
  countdown.remainingMs = countdown.delayMs
}

function stableEnemyHash(enemyId) {
  let hash = 0
  for (const char of String(enemyId)) hash = ((hash * 31) + char.charCodeAt(0)) | 0
  return hash >>> 0
}

function stableEnemySide(enemyId) {
  return (stableEnemyHash(enemyId) & 1) === 0 ? 1 : -1
}

export function resolveSightBlockedEnemyVelocity({ blocked, enemyId, dirX, dirZ, speed }) {
  if (!blocked) return null
  const out = { x: 0, z: 0 }
  writeSightBlockedEnemyVelocity(out, blocked, enemyId, dirX, dirZ, speed)
  return out
}

// 보스 프레임 경로는 caller-owned out만 갱신해 방향 객체를 만들지 않는다.
export function writeSightBlockedEnemyVelocity(out, blocked, enemyId, dirX, dirZ, speed) {
  if (!blocked || !out) return false
  const length = Math.hypot(dirX, dirZ)
  if (length <= 1e-8) { out.x = 0; out.z = 0; return true }
  const wanderSpeed = speed * 0.55 * stableEnemySide(enemyId)
  out.x = (-dirZ / length) * wanderSpeed
  out.z = (dirX / length) * wanderSpeed
  return true
}

let _lastEnemySpawnSfxAt = Number.NEGATIVE_INFINITY

export function resetEnemySpawnSfxGateForTest() {
  _lastEnemySpawnSfxAt = Number.NEGATIVE_INFINITY
}

// 넉백(타격으로 몸이 밀려나는 것) 면역 판정. 2026-11-22 Terry: 마틸다는 로자리의 어떤 공격에도 밀리지 않는다.
export function isEnemyKnockbackImmune(isMatilda = false) {
  return isMatilda === true
}

export function getEnemySpawnSfx(type, isMatilda = false) {
  if (isMatilda) return { id: 'matildaSpawn', volume: 0.72 }
  if (isBossType(type)) return { id: 'bossSpawn', volume: 0.78 }
  return { id: 'zombieSpawn', volume: 0.42 }
}

function emitEnemySpawnSfx(type, isMatilda = false) {
  const now = performance.now()
  const sfx = getEnemySpawnSfx(type, isMatilda)
  const isBossLike = isMatilda || isBossType(type)
  if (!isBossLike && now - _lastEnemySpawnSfxAt < ENEMY_SPAWN_SFX_COOLDOWN_MS) return
  _lastEnemySpawnSfxAt = now
  emitSfx({ id: sfx.id, volume: sfx.volume })
}

// 콜라이더(colArgs)와 접촉 판정이 항상 같은 스케일에서 파생되도록 하는 단일 출처.
// stats.scale이 없을 때만 1로 폴백 — 기존 getBodyContactDistance 동작과 동일.
export function getEnemyColliderScale(stats) {
  return (stats.scale ?? 1) * ENEMY_SIZE_MULTIPLIER
}

// CuboidCollider(colArgs)와 정확히 같은 값을 반환한다 — Enemy 컴포넌트의 colArgs도
// 이 함수로 계산해 두 값이 절대 어긋나지 않게 한다.
export function getEnemyColliderHalfExtents(stats) {
  const cs = getEnemyColliderScale(stats)
  return [BASE_COL[0] * cs, BASE_COL[1] * cs, BASE_COL[2] * cs]
}

// Stage 4의 보스/마틸다는 React/Rapier 경로를 사용한다. 풀 적의 enemySimulation
// clamp와 같은 map bound를 실제 콜라이더 반폭까지 포함해 적용한다.
export function writeSpecialEnemyVelocityWithinStageBounds(out, position, velocity, bounds, halfExtents, delta) {
  if (!out || !position || !velocity || !bounds || !halfExtents || !Number.isFinite(delta) || delta <= 0) return false
  out.x = velocity.x
  out.z = velocity.z
  const minX = -bounds.halfX + halfExtents[0]
  const maxX = bounds.halfX - halfExtents[0]
  const minZ = -bounds.halfZ + halfExtents[2]
  const maxZ = bounds.halfZ - halfExtents[2]
  if (out.x > 0 && position.x + out.x * delta > maxX) out.x = Math.max(0, (maxX - position.x) / delta)
  else if (out.x < 0 && position.x + out.x * delta < minX) out.x = Math.min(0, (minX - position.x) / delta)
  if (out.z > 0 && position.z + out.z * delta > maxZ) out.z = Math.max(0, (maxZ - position.z) / delta)
  else if (out.z < 0 && position.z + out.z * delta < minZ) out.z = Math.min(0, (minZ - position.z) / delta)
  return out
}

export function getBodyContactDistance(stats) {
  const enemyHalfExtent = Math.max(BASE_COL[0], BASE_COL[2]) * getEnemyColliderScale(stats)
  return enemyHalfExtent + PLAYER_CONTACT_HALF_EXTENT
}

export function getChargeHitDistance(stats, isMatilda = false) {
  return isMatilda
    ? getBodyContactDistance(stats)
    : stats.contactDist * ENEMY_SIZE_MULTIPLIER * 1.5
}

// 마틸다 몸은 좌우로 넓고 앞뒤로 얇은 직사각형이라, getBodyContactDistance의 스칼라
// 반경(가장 넓은 축 기준)으로 판정하면 정면·배면 접근에서 실제보다 일찍 죽는다.
// 이 함수는 콜라이더와 같은 출처(getEnemyColliderScale)에서 x/z 반extent를 가져온다.
export function getMatildaBodyHalfExtents(stats) {
  const [halfX, , halfZ] = getEnemyColliderHalfExtents(stats)
  return { halfX, halfZ }
}

// 회전 인식 박스 접촉 판정. 마틸다는 돌진 방향으로 회전하므로(groupRef.rotation.y)
// 월드축 기준 스칼라 거리로는 몸통 모양을 맞출 수 없다 — 플레이어 위치를 마틸다의
// 로컬 프레임으로 역회전시켜 축별 반extent와 비교한다.
export function isMatildaBodyContact({ enemyX, enemyZ, yaw = 0, playerX, playerZ, halfX, halfZ }) {
  const wx = playerX - enemyX
  const wz = playerZ - enemyZ
  const cosY = Math.cos(yaw)
  const sinY = Math.sin(yaw)
  // _applyRotation의 world = R(yaw) * local 관계의 역변환.
  const localX = wx * cosY - wz * sinY
  const localZ = wx * sinY + wz * cosY
  const lethalHalfX = Math.max(0, halfX + MATILDA_CONTACT_PLAYER_OVERLAP_THRESHOLD)
  const lethalHalfZ = Math.max(0, halfZ + MATILDA_CONTACT_PLAYER_OVERLAP_THRESHOLD)
  return Math.abs(localX) <= lethalHalfX
    && Math.abs(localZ) <= lethalHalfZ
}

// 돌진 중 스윕 접촉 판정(2026-10-30). 돌진 속도가 상한 없이 오르므로(lib/matildaDashSpeed.js)
// 한 프레임 이동량이 치사 박스 폭(~0.67u)을 넘으면 점 판정은 플레이어를 뚫고 지나간다.
// 지난 프레임 위치(fromX/Z) → 현재 위치(enemyX/Z) 선분을 마틸다 로컬 프레임으로 옮겨
// isMatildaBodyContact와 같은 치사 박스(반extent + 겹침 임계)와 slab 교차한다.
export function isMatildaSweptBodyContact({ fromX, fromZ, enemyX, enemyZ, yaw = 0, playerX, playerZ, halfX, halfZ }) {
  const cosY = Math.cos(yaw)
  const sinY = Math.sin(yaw)
  const ax = playerX - fromX
  const az = playerZ - fromZ
  const bx = playerX - enemyX
  const bz = playerZ - enemyZ
  const x0 = ax * cosY - az * sinY
  const z0 = ax * sinY + az * cosY
  const x1 = bx * cosY - bz * sinY
  const z1 = bx * sinY + bz * cosY
  const hx = Math.max(0, halfX + MATILDA_CONTACT_PLAYER_OVERLAP_THRESHOLD)
  const hz = Math.max(0, halfZ + MATILDA_CONTACT_PLAYER_OVERLAP_THRESHOLD)
  let tMin = 0
  let tMax = 1
  const dx = x1 - x0
  if (Math.abs(dx) < 1e-9) {
    if (Math.abs(x0) > hx) return false
  } else {
    let ta = (-hx - x0) / dx
    let tb = (hx - x0) / dx
    if (ta > tb) { const swap = ta; ta = tb; tb = swap }
    tMin = Math.max(tMin, ta)
    tMax = Math.min(tMax, tb)
    if (tMin > tMax) return false
  }
  const dz = z1 - z0
  if (Math.abs(dz) < 1e-9) return Math.abs(z0) <= hz
  let ta = (-hz - z0) / dz
  let tb = (hz - z0) / dz
  if (ta > tb) { const swap = ta; ta = tb; tb = swap }
  return Math.max(tMin, ta) <= Math.min(tMax, tb)
}

// 돌진 1프레임 이동이 스테이지 가장자리(bounds - inset)를 넘지 않게 속도를 깎는다.
// 가장자리에 닿으면 기존 isMatildaChargingOutward가 웃음 상태로 넘긴다. 이미 넘어 있거나
// 가장자리 쪽으로 가지 않는 축은 제한하지 않는다.
export function clampMatildaDashSpeedToBounds(position, direction, speed, delta, bounds, inset = MATILDA_EDGE_INSET) {
  if (!bounds || !(delta > 0) || !(speed > 0)) return speed
  let maxMove = Infinity
  const limitX = bounds.halfX - inset
  const limitZ = bounds.halfZ - inset
  if (direction.x > 0 && position.x < limitX) maxMove = Math.min(maxMove, (limitX - position.x) / direction.x)
  if (direction.x < 0 && position.x > -limitX) maxMove = Math.min(maxMove, (-limitX - position.x) / direction.x)
  if (direction.z > 0 && position.z < limitZ) maxMove = Math.min(maxMove, (limitZ - position.z) / direction.z)
  if (direction.z < 0 && position.z > -limitZ) maxMove = Math.min(maxMove, (-limitZ - position.z) / direction.z)
  return Math.min(speed, maxMove / delta)
}

// XP 媛믪? 援먭낵??30% ?쒕엻瑜좎쓣 蹂댁젙????3.3諛곕줈 梨낆젙 (Planner/B.寃뚯엫湲고쉷,諛몃윴??援ы쁽/B-1 罹먮┃???깆옣,?λ젰移??낃렇?덉씠??援ъ“ 援ы쁽/Rewards_Drops/dual_drop_system_2026-05-08.md 짠7-2).
// 이동속도 전 타입 ×1.1 (2026-08-13 사용자 지시 "폰에서 템포가 느리다 / 기본 좀비 이속이 너무 느리다"):
// 잡몹·러너·원거리·차저·런크루·보스까지 예외 없이 chase speed만 정확히 1.1배로 올린다.
// 반올림 규칙: 곱한 뒤 반올림하지 않는다 — 기존 값이 전부 소수 3자리 이하라 ×1.1이 소수 4자리에서
// 딱 떨어진다(예: 0.475→0.5225, 2.18→2.398). 임의 반올림은 E07=E01×2 불변식을 깨므로 금지.
// 돌진(chargeSpeed)·투사체(rangedSpeed)는 이동속도가 아니라 별도 스킬 파라미터라 대상이 아니다.
// Track B 신규 12종(E34~E45, typeCode 37~48). 2026-10-25 승인.
// 행동 루프는 lib/novelZombieBehavior.js가 소유하고, 여기에는 수치만 둔다.
//
// hp는 임의값이 아니라 "대체 대상(host)과 같은 값"으로 못박았다. 12종은 기존 스폰 요청을
// 대체하므로(총량 불변), 밀도 정규화(STAGE_DENSITY_MULTIPLIER)와 구간 부하 곡선이 비트 단위로
// 그대로 유지되려면 버스트 이벤트의 count×hp 합이 변하지 않아야 한다. hp를 host와 다르게 두면
// 그 합이 바뀌어 전 스테이지 밀도 파생값이 움직인다.
//   E34/E36/E37 ← E01(8) · E35/E38/E41/E45 ← E03(10) · E39/E44 ← E07(16) · E40/E42/E43 ← E02·E05(70)
// xp도 같은 host 값을 쓴다(보상 페이싱 불변).
//
// damage는 host보다 높게 잡아도 체감 DPS는 낮다 — 이 12종은 접촉만으로 지속 피해를 주지 않고
// ATTACK 단계의 짧은 창에서만 1회 판정하기 때문이다(예: E34는 2.4초 주기 중 220ms).
//
// 2026-10-25 정정: "DPS가 낮으니 Stage 1이 더 어려워지지 않는다"는 근거는 틀렸다 — 플레이어
// 피격 무적프레임 520ms를 빼먹었다(useGameStore.js:393,413). 무적 때문에 밀집 구간의 중복 접촉은
// 대부분 버려지므로 실효 지표는 DPS가 아니라 1타 피해량이고, 그 기준으로는 E34 9 / E36 10이
// 대체 대상 E01 8보다 1~2 높다. Stage 1이 더 어려워지지 않는 진짜 이유는 "닿는 빈도"다:
// 무적 520ms는 초당 유효 타수를 약 1.92타로 묶고, E01은 접촉만으로 그 상한을 거의 포화시키는
// 반면 12종은 한 주기당 1회(E34는 2.4초 주기 중 220ms)만 판정해 포화를 만들지 못한다.
// 무적을 적용한 실측(적 ring 배치 / 플레이어 정지 / 60초 / 초당 실 HP 손실):
//   24초 E01×9 13.20 → E01×5+E34×4 12.80 · 60초 E01×6 12.53 → E01×3+E36×3 12.50
//   · 72초 E03×2 7.60 → E35×2 6.07 — 세 구간 모두 대체 후가 더 낮다.
//
// ⚠ 이 표를 바꾸면 enemySimulation.js의 NOVEL_RUNTIME_ROWS도 같이 바꿔야 한다
//   (enemySimulation.parity.test.js가 강제한다).
const NOVEL_ZOMBIE_STATS = {
  E34: { hp: 8,  speed: 0.55, damage: 9,  scale: 0.95, xp: 4,  contactDist: 0.26, novel: true },
  E35: { hp: 10, speed: 0.72, damage: 7,  scale: 0.92, xp: 5,  contactDist: 0.24, novel: true },
  E36: { hp: 8,  speed: 0.50, damage: 10, scale: 1.00, xp: 4,  contactDist: 0.26, novel: true },
  E37: { hp: 8,  speed: 0.62, damage: 9,  scale: 0.98, xp: 4,  contactDist: 0.24, novel: true },
  E38: { hp: 10, speed: 0.70, damage: 8,  scale: 0.90, xp: 5,  contactDist: 0.24, novel: true },
  E39: { hp: 16, speed: 0.52, damage: 12, scale: 1.10, xp: 8,  contactDist: 0.30, novel: true },
  E40: { hp: 70, speed: 0.46, damage: 15, scale: 1.30, xp: 15, contactDist: 0.34, novel: true },
  E41: { hp: 10, speed: 0.66, damage: 9,  scale: 1.02, xp: 5,  contactDist: 0.26, novel: true },
  E42: { hp: 70, speed: 0.58, damage: 14, scale: 1.25, xp: 15, contactDist: 0.32, novel: true },
  E43: { hp: 70, speed: 0.44, damage: 16, scale: 1.35, xp: 15, contactDist: 0.36, novel: true },
  E44: { hp: 16, speed: 0.64, damage: 11, scale: 1.05, xp: 8,  contactDist: 0.26, novel: true },
  E45: { hp: 10, speed: 0.60, damage: 10, scale: 1.00, xp: 5,  contactDist: 0.26, novel: true },
}

// 확장 보스 패턴 windup 시작 SFX(Stage 6 B05, 스펙 Part C C-6-2·C-11-2).
const EXPANSION_PATTERN_WINDUP_SFX = Object.freeze({ b05_p1: STAGE6_SFX.micFeedback, b05_p2: STAGE6_SFX.anthemSting })

export const ENEMY_STATS = {
  // E01 xp 6 → 4 (2026-08-08): E01(hp 8)이 더 강한 E03(hp 14, speed 1.1, xp 5)보다
  // 보상이 높은 역전 상태였다. 최약체가 최고 효율이면 강적을 잡을 이유가 없다.
  // 이 값을 바꾸면 enemySimulation.js의 ENEMY_RUNTIME_XP도 같이 바꿔야 한다
  // (enemySimulation.parity.test.js가 강제한다).
  E01: { hp: 8,    speed: 0.5225, damage: 8,  scale: 1.00, xp: 4,  contactDist: 0.28 },
  E02: { hp: 70,   speed: 0.4235, damage: 14, scale: 1.40, xp: 15, contactDist: 0.36 },
  // E03 hp 14 → 10 (2026-08-09): 빠른 러너를 −30% 체력으로 완화. E01(8)보다는 여전히 높다.
  E03: { hp: 10,   speed: 1.21, damage: 6,  scale: 0.75, xp: 5,  contactDist: 0.22 },
  E04: { hp: 32,   speed: 0.495, damage: 8,  scale: 0.90, xp: 10, contactDist: 0.26,
         ranged: true, rangedCooldown: 2200, rangedDmg: 8, rangedSpeed: 1.9,
         preferDist: 5.5, minDist: 3.5 },
  E05: { hp: 70,   speed: 0.55, damage: 16, scale: 1.15, xp: 15, contactDist: 0.32,
         charger: true, chargeSpeed: 1.7, warnDist: 4.5, warnDuration: 700, stunDuration: 1000, chargeDuration: 1200 },
  E06: { hp: 320,  speed: 0.66, damage: 20, scale: 1.60, xp: 56, contactDist: 0.42 },
  // Stage 3 Run Zombie crew: screen-crossing melee swarm, not a boss.
  // 2026-11-22 Terry "화면체류시간 길게": 위→아래 종단 + 속도 ×0.55(2.695→1.48225, 2.398→1.3189).
  // 여전히 일반 좀비(최고 E03 1.21)보다 빠르고 플레이어보다는 느리다. enemySimulation.js 7·8번 슬롯과 같이 바꾼다.
  RZL: { hp: 90,   speed: 1.48225, damage: 14, scale: 1.08, xp: 12, contactDist: 0.28, runCrew: true },
  RZC: { hp: 28,   speed: 1.3189, damage: 7,  scale: 0.78, xp: 5,  contactDist: 0.22, runCrew: true },
  // Stage 2 guard chase: a faster fleeing trench-coat zombie and six guards.
  RZT: { hp: 140,  speed: 1.4025, damage: 6,  scale: 1.76, xp: 5, contactDist: 0.22, runCrew: true },
  RZG: { hp: 48,   speed: 1.3475, damage: 9,  scale: 0.92, xp: 6, contactDist: 0.24, runCrew: true },
  // E07 웃는얼굴 좀비 (2026-08-09): E01(녹색좀비)의 정확히 2배 hp/damage/speed.
  // scale/contactDist는 E01과 동일하게 두어 히트박스 체감은 녹색좀비와 같게 유지한다.
  // xp 8: hp 16이라 E03(hp 10, xp 5)보다 높고 E04(hp 32, xp 10)보다 낮은 자리.
  // 이 값을 바꾸면 enemySimulation.js의 ENEMY_RUNTIME_* 15번 슬롯도 같이 바꿔야 한다.
  E07: { hp: 16,   speed: 1.045, damage: 16, scale: 1.00, xp: 8,  contactDist: 0.28 },
  // E08 코인 몬스터: 자기 영역을 배회하다가 감지되면 지그재그로 도망치는 보상형 반응 몬스터.
  E08: { hp: 12,   speed: 0.88,  damage: 0,  scale: 0.92, xp: 6,  contactDist: 0.26 },
  // B01 1?ㅽ뀒?댁?: 遺梨꾧섦 ?ъ궗泥??⑦꽩 ?쒓굅. 異붽꺽/?뚯쭊留??ъ슜 (Bang_Rules 2026-05-09 遺濡?.
  // contactDist 0.36: regular charge keeps the 1.5x grace distance; Matilda charge uses exact body contact only.
  // ?댁쟾 0.80? ?묒큺 諛섍꼍??~1.6?대씪 蹂몄껜 ?명삎蹂대떎 ?⑥뵮 而ㅼ꽌 "???우븘???쇨꺽"?섎뒗 臾몄젣媛 ?덉뿀??
  B01: { hp: 1150, speed: 0.5225, damage: 22, scale: 2.00, xp: 0,  contactDist: 0.36,
         charger: true, mathTeacherSpecial: true, compassCircle: true, chargeSpeed: 1.4, warnDist: 6.0, warnDuration: 800, stunDuration: 1200, chargeDuration: 2200 },
  // B02: 돌진 속도 2배(1.4 → 2.8, Terry 12-05). 돌진 시간을 2200 → 1100ms로 줄여 한 번 돌진 거리(3.08 units ≈ 0.77 블록)는 예전과 같다.
  // 돌진이 끝나면 B01 삼각자처럼 「출석부 내려찍기」(lib/attendanceBookSlam.js)로 넘어간다.
  B02: { hp: 1150, speed: 0.5225, damage: 22, scale: 2.00, xp: 0,  contactDist: 0.36,
         charger: true, attendanceBookSlam: true, rollCall: true, chargeSpeed: 2.8, warnDist: 6.0, warnDuration: 800, stunDuration: 1200, chargeDuration: 1100 },
  // B03 체육교사 base 1246은 임의값이 아니라 역산값이다(2026-08-24 사용자 지시:
  // "스테이지 3 보스 hp를 2스테이지 보스보다 1.3배로 맞춰").
  //   목표 stage3 실효 HP = 스2 보스 실효 1,380(= round(1150 × 1.2)) × 1.3 = 1,794.
  //   실효 HP는 sameTypeZombieHpForStage(Enemies.jsx)가 round(base × STAGE_HP_MULTIPLIER)로 내므로
  //   stage3 배수 1.44로 역산 → base 1246, round(1246 × 1.44) = round(1794.24) = 1,794.
  // STAGE_HP_MULTIPLIER.stage3가 바뀌면 이 base도 같은 목표값에서 다시 역산해야 한다.
  // whistleDodgeball: 일반 돌진 뒤 stun 대신 「호루라기 피구공」(lib/b03WhistleDodgeball.js, 2026-12-05).
  B03: { hp: 1246, speed: 0.5225, damage: 22, scale: 2.00, xp: 0,  contactDist: 0.36,
         charger: true, whistleDodgeball: true, chargeSpeed: 1.4, warnDist: 6.0, warnDuration: 800, stunDuration: 1200, chargeDuration: 2200 },
  // B04 주방장: 단일 2페이즈 보스. Phase1(HP100~50%)=원거리 포격, Phase2(HP<=50%)=격노 돌진.
  // hp 1500: 더블보스 합(B02+B03=2300)의 절반보다 두툼하게. 페이즈 전환/텔레그래프는 lib/chefBossPhase.js.
  // chefPhase1: E04(cooldown2200/dmg8/speed1.9)보다 느리고 굵은 포격. 맵 halfX 12라 preferDist 5.0.
  // chefPhase2: B02/B03과 동일 차저 계열. mathTeacherSpecial 없음(→ 돌진 후 stun).
  // 2026-12-12 스4~8 난이도 재조정(Terry 승인): hp 1500 → 1100 — 실효 round(1100 × 1.728) = 1,901(옛 2,592).
  //   첫 도전 플레이어가 마틸다(210초) 전후에 잡을 수 있게. 보스 사다리 1,150 → 1,380 → 1,794 → 1,901 → 2,001 → 2,150 → 2,300 → 2,450.
  B04: { hp: 1100, speed: 0.5225, damage: 22, scale: 2.00, xp: 0,  contactDist: 0.36,
         chefBoss: true,
         // 2026-12-05: 2페이즈 돌진 뒤 「프라이팬 뒤집기」(lib/b04PanFlip.js) + 20초마다 「국물 연쇄 폭발」(lib/b04SoupChain.js).
         panFlip: true, soupChain: true,
         chefPhase1: { ranged: true, rangedCooldown: 2600, rangedDmg: 14, rangedSpeed: 1.6, preferDist: 5.0, minDist: 3.0 },
         chefPhase2: { charger: true, chargeSpeed: 1.4, warnDist: 6.0, warnDuration: 800, stunDuration: 1200, chargeDuration: 2200 } },
  ...EXPANSION_STATS,
  ...NOVEL_ZOMBIE_STATS,
  // 투사체 좀비 15종(E46~E60). 수치 정본은 lib/projectileZombieBehavior.js(시뮬레이션과 같은 표를 쓴다).
  ...PROJECTILE_ZOMBIE_STATS,
  // Stage 5 보스 B10 교감 좀비(base 965 → 실효 2,001, 2026-12-12 재조정 — 옛 1,563 → 3,241). 수치 정본은 lib/stage5ViceBoss.js.
  ...STAGE5_BOSS_STATS,
  // 2차 신규 좀비 1차 구현분(E89 반장 치프 · E93 · E94 · E96 · E97 · E99 · E103 · E105). 수치 정본은 lib/novelZombie2Content.js.
  ...NOVEL2_ZOMBIE_STATS,
  // RDZ 도로 좀비(Sltera 레이서 좀비 이식, 2026-11-22) = E01 수치 그대로. 정본 lib/roadZombieRoster.js. 웨이브 미배치.
  [ROAD_ZOMBIE_TYPE]: ROAD_ZOMBIE_STATS,
  // 크리스마스 한정 산타 좀비(2026-11-24, ~12-25 로컬). 수치 정본 lib/santaEvent.js.
  // XSG 선물보따리 = E08 결(배회 → 감지 시 도주, 접촉 피해 0). XSL 썰매 = 런좀비 크루 결(화면 종단 러너, runCrew).
  [SANTA_GIFT_TYPE]: SANTA_GIFT_STATS,
  [SANTA_SLEIGH_TYPE]: SANTA_SLEIGH_STATS,
  // Stage 7 마을 좀비 E107~E112(2026-11-29, 절대 HP). 수치 정본 lib/villageZombieContent.js. B11 보스는 위 EXPANSION_STATS가 넣는다.
  ...VILLAGE_ZOMBIE_STATS,
  // Stage 8 시장 좀비 E113~E119(2026-12-05, 절대 HP). 수치 정본 lib/marketZombieContent.js. B12 보스는 위 EXPANSION_STATS가 넣는다.
  ...MARKET_ZOMBIE_STATS,
}

// 肄쒕씪?대뜑 湲곕낯 諛섑겕湲?(scale=1 湲곗?)
export function resolveRangedEnemyVelocity({ dirX, dirZ, dist, minDist, preferDist, speed, strafeSign = 1 }) {
  const len = Math.hypot(dirX, dirZ) || 1
  const nx = dirX / len
  const nz = dirZ / len
  if (dist < minDist) return { x: -nx * speed, z: -nz * speed }
  if (dist > preferDist) return { x: nx * speed, z: nz * speed }
  const side = strafeSign >= 0 ? 1 : -1
  return { x: -nz * speed * 0.75 * side, z: nx * speed * 0.75 * side }
}

export const CHARGE_CUE_LABEL = 'GO!'

export const CHARGE_CUE_LAYOUT = {
  y: 1.75,
  pulseScale: 0.08,
  billboard: true,
  parts: {
    bubble: { size: [1.05, 0.46, 0.08], position: [0, 0.07, 0], outlineScale: 1.08 },
    tail: { size: [0.22, 0.18, 0.08], position: [-0.28, -0.25, 0], rotation: [0, 0, 0.72], outlineScale: 1.08 },
    gVertical: { size: [0.08, 0.27, 0.06], position: [-0.36, 0.08, 0.08], outlineScale: 1.04 },
    gTop: { size: [0.22, 0.07, 0.06], position: [-0.26, 0.20, 0.08], outlineScale: 1.04 },
    gBottom: { size: [0.22, 0.07, 0.06], position: [-0.26, -0.04, 0.08], outlineScale: 1.04 },
    gMiddle: { size: [0.15, 0.07, 0.06], position: [-0.20, 0.06, 0.08], outlineScale: 1.04 },
    oLeft: { size: [0.08, 0.27, 0.06], position: [0.02, 0.08, 0.08], outlineScale: 1.04 },
    oRight: { size: [0.08, 0.27, 0.06], position: [0.22, 0.08, 0.08], outlineScale: 1.04 },
    oTop: { size: [0.20, 0.07, 0.06], position: [0.12, 0.20, 0.08], outlineScale: 1.04 },
    oBottom: { size: [0.20, 0.07, 0.06], position: [0.12, -0.04, 0.08], outlineScale: 1.04 },
    bang: { size: [0.07, 0.25, 0.06], position: [0.42, 0.10, 0.08], outlineScale: 1.04 },
    bangDot: { radius: 0.045, position: [0.42, -0.08, 0.08], outlineScale: 1.05 },
  },
}

// outlineMat(0.92) for charge cue ??zombie outline is 0.96, charge cue uses slightly lighter
let _chargeCueOutlineMat = null
const getChargeCueOutlineMat = () => {
  if (!_chargeCueOutlineMat) _chargeCueOutlineMat = outlineMat(0.92)
  return _chargeCueOutlineMat
}

function ChargeCueBlock({ size, position, rotation = [0, 0, 0], color, emissive = 0.22, outlineScale = 1.12 }) {
  const geo    = getCachedBoxGeo(...size)
  const outMat = getChargeCueOutlineMat()
  const mat    = getCachedToonMat(color, emissive)
  const os     = inflateScale(outlineScale)

  return (
    <group position={position} rotation={rotation}>
      <mesh renderOrder={3} geometry={geo} material={outMat} scale={[os, os, os]} />
      <mesh renderOrder={4} geometry={geo} material={mat} />
    </group>
  )
}

// 돌진 예고 점은 돌진마다 마운트된다. 반경별로 한 번만 만든 구 지오메트리를 공유한다.
const _chargeCueDotGeoCache = new Map()
function getChargeCueDotGeo(radius) {
  let geo = _chargeCueDotGeoCache.get(radius)
  if (!geo) { geo = new THREE.SphereGeometry(radius, 12, 8); _chargeCueDotGeoCache.set(radius, geo) }
  return geo
}

function ChargeCueDot({ radius, position, color, emissive = 0.26, outlineScale = 1.18 }) {
  const mat    = getCachedToonMat(color, emissive)
  const outMat = getChargeCueOutlineMat()
  const geo    = getChargeCueDotGeo(radius)
  const os = inflateScale(outlineScale)

  return (
    <group position={position}>
      <mesh renderOrder={3} geometry={geo} material={outMat} scale={[os, os, os]} />
      <mesh renderOrder={4} geometry={geo} material={mat} />
    </group>
  )
}

function ChargeToonCue({ y }) {
  const ref = useRef()

  // STUDIO_OUTER_MOTION_ONLY — 이 useFrame은 StudioTunedGroup의 바깥 그룹만 움직인다.
  // 스튜디오 파츠는 건드리지 않으므로 튜닝을 덮어쓰지 않고 부모 변형으로 곱해질 뿐이다.
  useFrame((state) => {
    if (!ref.current) return
    const t = performance.now() * 0.001
    // 2026-11-14 Terry: 경고 맥동 속도 절반(12 → 6 rad/s). 진폭(pulseScale)은 그대로다.
    const pulse = 1 + Math.sin(t * CHARGE_CUE_PULSE_RAD_PER_SEC) * CHARGE_CUE_LAYOUT.pulseScale
    ref.current.scale.set(pulse, pulse, pulse)
    ref.current.lookAt(state.camera.position)
  })

  const { parts } = CHARGE_CUE_LAYOUT
  return (
    <group ref={ref} position={[0, y, 0]}>
      <ChargeCueBlock {...parts.bubble} color={0xfff4d8} emissive={0.10} />
      <ChargeCueBlock {...parts.tail} color={0xfff4d8} emissive={0.10} />
      <ChargeCueBlock {...parts.gVertical} color={0x241426} emissive={0.08} />
      <ChargeCueBlock {...parts.gTop} color={0x241426} emissive={0.08} />
      <ChargeCueBlock {...parts.gBottom} color={0x241426} emissive={0.08} />
      <ChargeCueBlock {...parts.gMiddle} color={0x241426} emissive={0.08} />
      <ChargeCueBlock {...parts.oLeft} color={0x241426} emissive={0.08} />
      <ChargeCueBlock {...parts.oRight} color={0x241426} emissive={0.08} />
      <ChargeCueBlock {...parts.oTop} color={0x241426} emissive={0.08} />
      <ChargeCueBlock {...parts.oBottom} color={0x241426} emissive={0.08} />
      <ChargeCueBlock {...parts.bang} color={0xff392e} emissive={0.28} />
      <ChargeCueDot {...parts.bangDot} color={0xff392e} emissive={0.32} />
    </group>
  )
}

// ?? ???ъ궗泥?(E04 ?먭굅由??꾩슜. B01 遺梨꾧섦 ?⑦꽩? 2026-05-09 ?먭린) ??????????????
// B02 「지각생 호명」 말풍선 — 돌진 "GO!" 말풍선(ChargeCueBlock 말풍선·꼬리)을 그대로 쓰고 글자만 "○○!"로 바꾼다.
// 글자는 언어와 무관한 기호라 번역이 필요 없다. 캔버스 텍스처 1장을 모듈에서 한 번만 만든다(테스트 환경에선 생략).
export const ROLL_CALL_CUE_LABEL = '○○!'
let _rollCallLabelTexture = null
function getRollCallLabelTexture() {
  if (_rollCallLabelTexture || typeof document === 'undefined') return _rollCallLabelTexture
  try {
    const canvas = document.createElement('canvas')
    canvas.width = 256
    canvas.height = 112
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.font = '900 84px "Arial Black", "Malgun Gothic", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineWidth = 10
    ctx.strokeStyle = '#fff4d8'
    ctx.strokeText(ROLL_CALL_CUE_LABEL, 128, 60)
    ctx.fillStyle = '#c8102e'
    ctx.fillText(ROLL_CALL_CUE_LABEL, 128, 60)
    _rollCallLabelTexture = new THREE.CanvasTexture(canvas)
    _rollCallLabelTexture.colorSpace = THREE.SRGBColorSpace
  } catch {
    _rollCallLabelTexture = null
  }
  return _rollCallLabelTexture
}

function RollCallLabel() {
  const texture = getRollCallLabelTexture()
  return texture && (
    <mesh position={[0, 0.07, 0.05]} renderOrder={5} name="b02-roll-call-label">
      <planeGeometry args={[0.96, 0.42]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}
// 글자 텍스처는 첫 호명 때 만들어져 판 도중 GPU에 올라갔다(2026-12-22 실측) — 진입 예열에서 미리 만든다.
registerPrewarm({ key: 'b02-roll-call-label', when: { bosses: ['B02'] }, Component: RollCallLabel, source: 'components/Enemy.jsx' })

function RollCallToonCue({ y }) {
  const ref = useRef()
  useFrame((state) => {
    if (!ref.current) return
    const t = performance.now() * 0.001
    const pulse = 1 + Math.sin(t * CHARGE_CUE_PULSE_RAD_PER_SEC) * CHARGE_CUE_LAYOUT.pulseScale
    ref.current.scale.set(pulse, pulse, pulse)
    ref.current.lookAt(state.camera.position)
  })
  const { parts } = CHARGE_CUE_LAYOUT
  return (
    <group ref={ref} position={[0, y, 0]} name="b02-roll-call-cue">
      <ChargeCueBlock {...parts.bubble} color={0xfff4d8} emissive={0.10} />
      <ChargeCueBlock {...parts.tail} color={0xfff4d8} emissive={0.10} />
      <RollCallLabel />
    </group>
  )
}

export function getActiveE04ProjectileCount() {
  return enemyProjectilePool.activeCount
}

// special boss frame path uses this out-param form so it does not allocate a velocity object.
function writeRangedEnemyVelocity(out, dirX, dirZ, dist, minDist, preferDist, speed, strafeSign = 1) {
  const len = Math.hypot(dirX, dirZ) || 1
  const nx = dirX / len
  const nz = dirZ / len
  if (dist < minDist) { out.x = -nx * speed; out.z = -nz * speed }
  else if (dist > preferDist) { out.x = nx * speed; out.z = nz * speed }
  else {
    const side = strafeSign >= 0 ? 1 : -1
    out.x = -nz * speed * 0.75 * side
    out.z = nx * speed * 0.75 * side
  }
  return out
}

export function resetActiveE04ProjectileCountForTest() {
  enemyProjectilePool.reset()
}

// ?? HP 諛?????????????????????????????????????????????????????????????????????
// ?? 硫붿씤 Enemy 而댄룷?뚰듃 ???????????????????????????????????????????????????????
// E01-E06 standard zombies render via ZombieInstanceLayer (instanced). B01 + Matilda use React mesh.
const INSTANCED_TYPES = new Set(['E01', 'E02', 'E03', 'E04', 'E05', 'E06'])

export function EnemyVisual({ type = 'E01', animPhase = 'normal', hitFlash = false, hp, hpRef = null, showHealthBar = true, groupRef = null, isMatilda = false, forceMesh = false, staticPose = false, scale, bossFaceRecipe, isChefPhase2 = false, maxHp, attackStateRef = null }) {
  const stats = ENEMY_STATS[type] ?? ENEMY_STATS.E01
  // scale prop lets a caller (Enemy) pass the merged statOverride scale (Matilda keeps B01's base scale)
  // so the rendered body matches the physics collider exactly. Falls back to the base
  // ENEMY_STATS scale when omitted -- every other caller (GraphicsStudio preview, StageBossPreview)
  // is unaffected.
  const cs = (scale ?? stats.scale) * ENEMY_SIZE_MULTIPLIER
  const useInstanced = !forceMesh && !isMatilda && INSTANCED_TYPES.has(type)
  const currentHp = hp ?? stats.hp
  const canShowChargeCue = stats.charger || (isChefPhase2 && stats.chefPhase2?.charger)

  return (
    <>
      <group ref={groupRef} scale={[cs * 0.333, cs * 0.333, cs * 0.333]}>
        {/* E01-E06: rendered imperatively by ZombieInstanceLayer ??no mesh here */}
        {!useInstanced && <ZombieMesh type={type} animPhase={animPhase} hitFlash={hitFlash} isMatilda={isMatilda} staticPose={staticPose} bossFaceRecipe={bossFaceRecipe} attackStateRef={attackStateRef} />}
        {!staticPose && canShowChargeCue && animPhase === 'warn' && <ChargeToonCue y={CHARGE_CUE_LAYOUT.y} />}
        {!staticPose && animPhase === 'rollCall' && <RollCallToonCue y={CHARGE_CUE_LAYOUT.y} />}
      </group>
      {showHealthBar && <MiniHealthBar current={currentHp} currentRef={hpRef} max={maxHp ?? stats.hp} width={0.32 * cs} height={0.045} y={0.72 * cs} />}
    </>
  )
}

// ── 스테이지 보스 본체 예열(2026-12-20 A24 실측 → 일반성 규칙으로 등록) ─────────────────────────────
// 보스 얼굴은 절차적 셰이더(BossProceduralFace·MiniBossMesh 얼굴)라 보스가 처음 그려지는 순간 프로그램이 새로 컴파일됐다 —
// KHR_parallel_shader_compile이 없는 A24에서 보스 등장 프레임이 96~232 ms 멈췄다. 게임과 똑같은 보스 비주얼(EnemyVisual)을
// 그 스테이지 데이터의 보스 전부(stageRunProfile.bossTypes = 스테이지 보스 + 스폰 표의 보스 + 소환 보스)만큼 숨긴 채 붙여,
// 진입 예열(gl.compile)이 얼굴·몸·외곽선·체력바 프로그램을 같은 키로 미리 만든다. staticPose라 애니메이션 계산도 하지 않는다.
export function getStageBossPrewarmTypes(profile) {
  return Array.isArray(profile?.bossTypes) ? [...profile.bossTypes] : []
}
function StageBossVisualPrewarm({ profile }) {
  return getStageBossPrewarmTypes(profile).map((type) => (
    <group key={type} name={`boss-visual-prewarm-${type}`}>
      <Suspense fallback={null}>
        <EnemyVisual type={type} staticPose />
      </Suspense>
    </group>
  ))
}
registerPrewarm({ key: 'stage-boss-visuals', when: { bosses: 'any' }, Component: StageBossVisualPrewarm, source: 'components/Enemy.jsx' })

// 이 값 이상이면 빌보드 대신 3D 메시 연기를 쓴다(2026-08-17 사용자 지시).
// visualScale은 호출부에서 stats.scale × ENEMY_SIZE_MULTIPLIER(4/3) × 0.333 = scale × 0.4444로 들어온다.
//   E03 0.333 · E01 0.444 · E05 0.511 · E02 0.622 │ E06 0.711 · RZT 0.782 · B01~B04 0.889
// 0.70은 E02(0.622)와 E06(0.711) 사이의 빈 구간이라 경계에서 흔들리는 몬스터가 없다.
// 타입 목록 대신 크기로 가르는 이유: 새 몬스터가 추가돼도 알아서 맞는 쪽에 붙는다.
export const BIG_SPAWN_SMOKE_MIN_VISUAL_SCALE = 0.70

export function isBigSpawnSmoke(visualScale) {
  return (visualScale ?? 0) >= BIG_SPAWN_SMOKE_MIN_VISUAL_SCALE
}

// 퍼프 좌표·반지름 전체에 걸리는 배율. 스튜디오에서 빌보드와 나란히 띄워 보고 잡은 값이다
// (2026-08-20). 이게 없을 때(=1.0) 구름의 최대 반경이 visualScale의 3.06배까지 부풀어
// 빌보드(1.55배)의 2배가 됐다 — 보스가 자기 등장 연기에 완전히 파묻혔다.
//   최대 반경 = 최대 오프셋(0.78) × spread(1.9) + 최대 반지름(0.62) × (1 + grow 1.55)
// 0.55를 곱하면 1.68배로, 빌보드보다 아주 조금 크다. 부피감은 남고 몬스터는 가려지지 않는다.
export const BIG_SPAWN_SMOKE_SIZE = 0.55

// 보스·특수 적 피격 번쩍임(그림 전용): 켜 두는 시간, 꺼진 뒤 다음 번쩍임까지의 쉼.
const HIT_FLASH_MS = 70
const HIT_FLASH_GAP_MS = 140

// 2026-11-14 Terry: 바닥 경고는 굵은 테두리 없이 색 채움만. 어두운 외곽선·그림자 띠를 없애고 띠 폭은
// 실제 봉쇄선 폭(B02_BLOCKADE_LINE_WIDTH) 그대로다.
// 2026-11-22 Terry "공격궤도 표시자는 채도를 낮추고 끝에 블러": 색은 공용 팔레트(채도 낮춤), 불투명도 ×1.3(대비 보정),
// 띠 바깥쪽에 부드러운 번짐(TelegraphFeather) — 채움 폭은 그대로 B02_BLOCKADE_LINE_WIDTH.
export const B02_CORRIDOR_BLOCKADE_VISUALS = Object.freeze({
  telegraph: Object.freeze({ surface: TELEGRAPH_PALETTE.blockade, surfaceOpacity: telegraphOpacity(0.48) }),
  active: Object.freeze({ surface: TELEGRAPH_PALETTE.blockadeActive, surfaceOpacity: telegraphOpacity(0.9) }),
  completed: Object.freeze({ surface: TELEGRAPH_PALETTE.blockadeDone, surfaceOpacity: telegraphOpacity(0.22) }),
})

// 선은 이제 보스를 두르는 고정 경계라 순차 점등이 없다 — 활성 중에는 전부 같은 상태다.
export function getB02CorridorBlockadeLineVisualState({ phase }) {
  if (phase === 'telegraph') return 'telegraph'
  return phase === 'active' ? 'active' : 'completed'
}

export function shouldRenderB02CorridorBlockadeVisual({ phase, lineZs }) {
  return (phase === 'telegraph' || phase === 'active') && lineZs.length > 0
}

export function B02CorridorBlockadeVisual({ phase, lineZs, halfX }) {
  if (!shouldRenderB02CorridorBlockadeVisual({ phase, lineZs })) return null
  return (
    <group name="B02 복도 봉쇄선">
      {lineZs.map((z, index) => {
        const visualState = getB02CorridorBlockadeLineVisualState({ phase })
        const visual = B02_CORRIDOR_BLOCKADE_VISUALS[visualState]
        return (
          <group key={`${index}:${z}`} userData={{ blockadeLineState: visualState }}>
            <mesh position={[0, 0.047, z]}>
              <boxGeometry args={[halfX * 2, 0.024, B02_BLOCKADE_LINE_WIDTH]} />
              <meshBasicMaterial color={visual.surface} transparent opacity={visual.surfaceOpacity} depthWrite={false} toneMapped={false} />
              <TelegraphFeather rect={[halfX * 2, B02_BLOCKADE_LINE_WIDTH]} plane="xz" y={0.012} />
            </mesh>
          </group>
        )
      })}
    </group>
  )
}

// 2026-11-14 Terry: 레인은 테두리 없이 색 채움만(폭 = 실제 레인 폭 B03_SHUTTLE_LANE_WIDTH).
// 2026-11-22: 공용 팔레트(채도 낮춤) + 불투명도 ×1.3(상한 0.92) + 레인 바깥쪽·양 끝의 부드러운 번짐.
export const B03_SHUTTLE_RUN_VISUALS = Object.freeze({
  telegraph: Object.freeze({ surface: TELEGRAPH_PALETTE.shuttle, surfaceOpacity: telegraphOpacity(0.5) }),
  outbound: Object.freeze({ surface: TELEGRAPH_PALETTE.shuttleOutbound, surfaceOpacity: telegraphOpacity(0.82) }),
  returning: Object.freeze({ surface: TELEGRAPH_PALETTE.shuttleReturn, surfaceOpacity: telegraphOpacity(0.86) }),
  stun: Object.freeze({ surface: TELEGRAPH_PALETTE.shuttleStun, surfaceOpacity: telegraphOpacity(0.2) }),
})

// 2026-11-14 Terry: 경고는 굵은 테두리 없이 원형 색상만. 실제 피해 반경 그대로의 옅은 원(area)과,
// 텔레그래프 1200ms 동안 0 → 피해 반경까지 자라는 진한 원(fill) 두 장의 채움뿐이다(테두리 호·그릇 아이콘 없음).
// 2026-11-22: 공용 팔레트(채도 낮춤) + 불투명도 ×1.3 + 원 바깥쪽 부드러운 번짐(원 반경 = 피해 반경 그대로).
export const B04_SOUP_BLAST_VISUALS = Object.freeze({
  telegraph: Object.freeze({ surface: TELEGRAPH_PALETTE.soup, surfaceOpacity: telegraphOpacity(0.5), areaOpacity: telegraphOpacity(0.32) }),
  explode: Object.freeze({ surface: TELEGRAPH_PALETTE.soupBlast, surfaceOpacity: telegraphOpacity(0.85) }),
})

export function getB04SoupBlastVisualState(phase) {
  return phase === 'explode' ? 'explode' : 'telegraph'
}

// Direct transition-only cues: no timer, playback dependency or duplicate death/clear.
// Existing per-enemy soup/chef/charge refs own deduplication and reset on spawn.
function emitStage4B04Cue(type, id) {
  const state = useGameStore.getState()
  if (type !== 'B04' || state.currentStageId !== 'stage4' || state.phase !== 'playing') return
  try { emitSfx({ id }) } catch { /* Audio listeners must not interrupt combat. */ }
}

// P6: inner soup fill grows 0 -> full during the 1200ms telegraph, read from the
// game-time soup state ref (frozen on pause). Fill radius never exceeds radius - 0.22.
export function getB04SoupFillProgress(elapsedMs) {
  return Math.min(1, Math.max(0, (elapsedMs || 0) / B04_SOUP_BLAST_TELEGRAPH_MS))
}

// Without a live soup state (standalone preview) the fill stays full, as before.
function getB04SoupFillScale(stateRef) {
  return stateRef?.current ? Math.max(0.001, getB04SoupFillProgress(stateRef.current.elapsedMs)) : 1
}

function B04SoupFillDriver({ fill, stateRef }) {
  useFrame(() => {
    const scale = getB04SoupFillScale(stateRef)
    fill.mesh?.scale.set(scale, scale, 1)
  })
  return null
}

export function B04SoupBlastVisual({ phase, circles, stateRef }) {
  if ((phase !== 'telegraph' && phase !== 'explode') || circles.length === 0) return null
  const visualState = getB04SoupBlastVisualState(phase)
  const visual = B04_SOUP_BLAST_VISUALS[visualState]
  const telegraph = visualState === 'telegraph'
  const fillScale = telegraph ? getB04SoupFillScale(stateRef) : 1
  return (
    <group name="B04 국물 대폭발 원형 표식" userData={{ soupBlastState: visualState }}>
      {circles.map((circle, index) => {
        const fill = {}
        return (
        <group key={`${index}:${circle.x}:${circle.z}`} position={[circle.x, 0, circle.z]}>
          {telegraph && (
            <mesh name="b04-soup-area" position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]} renderOrder={8}>
              <circleGeometry args={[circle.radius, 48]} />
              <meshBasicMaterial color={visual.surface} transparent opacity={visual.areaOpacity} depthWrite={false} toneMapped={false} />
              <TelegraphFeather disc={circle.radius} renderOrder={8} />
            </mesh>
          )}
          <mesh name="b04-soup-fill" ref={(mesh) => { fill.mesh = mesh }} position={[0, 0.047, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[fillScale, fillScale, 1]} renderOrder={9}>
            <circleGeometry args={[circle.radius, 48]} />
            <meshBasicMaterial color={visual.surface} transparent opacity={visual.surfaceOpacity} depthWrite={false} toneMapped={false} />
            <TelegraphFeather disc={circle.radius} renderOrder={9} />
          </mesh>
          {telegraph && <B04SoupFillDriver fill={fill} stateRef={stateRef} />}
        </group>
        )
      })}
    </group>
  )
}

// B02 출석부 내려찍기 바닥 경고. 판정 원(반경 ATTENDANCE_SLAM_RADIUS)을 옅게 깔고, 그 안에서 진한 원이
// 사이클마다 0 → 가득 자라 "가득 찬 순간 = 찍힘"을 읽게 한다. 착지 직후 잠깐 진한 색으로 번쩍인다.
// React 상태 없이 slamRef(게임시간 경과)를 매 프레임 읽어 visible·위치·크기만 바꾼다.
// 2026-12-18: 옅은 원·채움·번쩍임·번짐을 메시 하나(createBossMark)로 합쳤다.
export function B02AttendanceSlamTelegraph({ slamRef }) {
  const meshRef = useRef(null)
  const mark = useMemo(() => createBossMark(circleLoop(ATTENDANCE_SLAM_RADIUS), [0, 0, ATTENDANCE_SLAM_RADIUS]), [])
  useEffect(() => () => mark.dispose(), [mark])
  useFrame(() => {
    const mesh = meshRef.current
    const slam = slamRef.current
    if (!mesh) return
    mesh.visible = !!slam?.active
    if (!mesh.visible) return
    mesh.position.set(slam.x, 0.045, slam.z)
    const phase = getAttendanceSlamPhase(slam.elapsedMs)
    setBossMark(mark.material, phase.slamIndex >= ATTENDANCE_SLAM_COUNT ? 0 : phase.progress, phase.impactAgeMs < ATTENDANCE_SLAM_IMPACT_FLASH_MS)
  })
  return <mesh ref={meshRef} name="B02 출석부 내려찍기 표식" geometry={mark.geometry} material={mark.material} renderOrder={8} visible={false} />
}

export function getB03ShuttleRunVisualState({ phase, passIndex }) {
  // retelegraph = HP 30% 시전의 세 번째 레인(플레이어 쪽으로 1.6 옮김)이 800ms 다시 깜빡이는 중.
  if (phase === 'telegraph' || phase === 'retelegraph') return 'telegraph'
  if (phase === 'active') return passIndex === 1 ? 'returning' : 'outbound'
  return 'stun'
}

// startX/endX 비교가 빠지면 두 번째 시전(HP 30%)에서 첫 시전 때 그린 선이 그대로 남는다.
export function hasB03ShuttleRunVisualChanged(previous, state) {
  return previous.phase !== state.phase || previous.laneZ !== state.laneZ || previous.passIndex !== state.passIndex
    || previous.startX !== state.startX || previous.endX !== state.endX
}

// 착지 충격 링 1개. 반지름은 world units(보스 발밑 0.35 → 1.25로 퍼짐).
export const B03_SHUTTLE_STOMP_RING_VISUAL = Object.freeze({
  color: '#fff2c4', opacity: 0.85, innerRadius: 0.82, outerRadius: 1, startScale: 0.35, endScale: 1.25,
})

function B03ShuttleRunVisual({ phase, passIndex, laneZ, startX, endX, stateRef }) {
  const surfaceMatRef = useRef()
  const stompRingRef = useRef()
  const telegraphMsRef = useRef(0)
  const visualState = getB03ShuttleRunVisualState({ phase, passIndex })
  const visual = B03_SHUTTLE_RUN_VISUALS[visualState]
  useEffect(() => { telegraphMsRef.current = 0 }, [phase])
  // 깜빡임을 리액트 state로 돌리면 텔레그래프 내내 프레임마다 리렌더가 난다.
  // 머티리얼 opacity만 useFrame에서 직접 흔들고, 리렌더는 phase 전환에서만 일어나게 둔다.
  useFrame((_, delta) => {
    // 착지 링은 게임 상태(stateRef)에서 매 프레임 바로 유도한다 — 메시 1개를 재배치할 뿐이라
    // 잔상이 쌓이지 않고, 공격이 끝나면(ring === null) 즉시 숨는다.
    const ringMesh = stompRingRef.current
    if (ringMesh) {
      const ring = getB03ShuttleStompRing(stateRef?.current)
      ringMesh.visible = Boolean(ring)
      if (ring) {
        const { startScale, endScale, opacity } = B03_SHUTTLE_STOMP_RING_VISUAL
        const scale = startScale + (endScale - startScale) * ring.progress
        ringMesh.position.set(ring.x, 0.07, ring.z)
        ringMesh.scale.set(scale, scale, 1)
        ringMesh.material.opacity = opacity * (1 - ring.progress)
      }
    }
    const surfaceMaterial = surfaceMatRef.current
    if (!surfaceMaterial) return
    if (phase !== 'telegraph' && phase !== 'retelegraph') {
      telegraphMsRef.current = 0
      surfaceMaterial.opacity = visual.surfaceOpacity
      return
    }
    telegraphMsRef.current += delta * 1000
    const blink = getB03ShuttleTelegraphBlinkFactor(telegraphMsRef.current, phase === 'retelegraph' ? B03_SHUTTLE_RETELEGRAPH_MS : B03_SHUTTLE_TELEGRAPH_MS)
    surfaceMaterial.opacity = visual.surfaceOpacity * blink
  })
  if (phase === 'idle') return null
  // 아레나 전폭이 아니라 실제 왕복 코스 [startX, endX]만 덮는다.
  const { centerX, length } = getB03ShuttleRunLaneGeometry(startX, endX)
  return (
    <group name="B03 왕복 오래달리기 레인" userData={{ shuttleRunState: visualState }}>
      <mesh position={[centerX, 0.047, laneZ]}>
        <boxGeometry args={[length, 0.024, B03_SHUTTLE_LANE_WIDTH]} />
        <meshBasicMaterial ref={surfaceMatRef} color={visual.surface} transparent opacity={visual.surfaceOpacity} depthWrite={false} toneMapped={false} />
        <TelegraphFeather rect={[length, B03_SHUTTLE_LANE_WIDTH]} plane="xz" y={0.012} />
      </mesh>
      <mesh name="b03-shuttle-stomp-ring" ref={stompRingRef} visible={false} rotation={[-Math.PI / 2, 0, 0]} renderOrder={9}>
        <ringGeometry args={[B03_SHUTTLE_STOMP_RING_VISUAL.innerRadius, B03_SHUTTLE_STOMP_RING_VISUAL.outerRadius, 32]} />
        <meshBasicMaterial color={B03_SHUTTLE_STOMP_RING_VISUAL.color} transparent opacity={0} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  )
}

// 큰 몬스터용 연기 뭉치. 빌보드 한 장을 크게 늘리면 텍스처가 그대로 확대돼 허접해 보이므로
// 반투명 흰 구 몇 개를 서로 다른 위치·크기로 부풀려 부피감을 낸다.
// 좌표·반지름은 전부 visualScale 배수라 몬스터 크기에 그대로 따라간다.
const BIG_SPAWN_PUFFS = Object.freeze([
  { x: 0.00, y: 0.10, z: 0.00, r: 0.62, grow: 1.55 },
  { x: 0.78, y: -0.10, z: 0.20, r: 0.46, grow: 1.40 },
  { x: -0.70, y: -0.04, z: -0.30, r: 0.50, grow: 1.45 },
  { x: 0.22, y: 0.34, z: -0.74, r: 0.42, grow: 1.35 },
  { x: -0.26, y: 0.30, z: 0.72, r: 0.44, grow: 1.38 },
  { x: 0.04, y: 0.66, z: 0.06, r: 0.38, grow: 1.30 },
])

// 스폰은 자주 일어난다 — 지오메트리는 전 인스턴스가 공유한다(머티리얼만 인스턴스별로 만든다.
// 불투명도가 시간에 따라 움직이므로 공유하면 동시 스폰끼리 서로의 페이드를 덮어쓴다).
const BIG_SPAWN_PUFF_GEOMETRY = new THREE.SphereGeometry(1, 10, 8)

export function BigSpawnSmokeEffect({ position, visualScale, frozen = false }) {
  const groupRef = useRef()
  const puffRefs = useRef([])
  const elapsedMsRef = useRef(0)
  const [done, setDone] = useState(false)
  const doneRef = useRef(false)
  const phase = useGameStore((s) => s.phase)
  const material = useMemo(() => new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    toneMapped: false,
  }), [])
  useEffect(() => () => { material.dispose() }, [material])

  useFrame((_, delta) => {
    const group = groupRef.current
    if (!group) return
    if (!frozen) elapsedMsRef.current = advanceEnemySpawnTimer(elapsedMsRef.current, delta, phase)
    const elapsed = elapsedMsRef.current
    const t = Math.min(1, elapsed / SPAWN_SMOKE_DURATION_MS)
    const ease = 1 - (1 - t) * (1 - t)
    // 퍼프 크기·간격·띄움을 한 배율로 묶는다. 따로 놀면 구름만 작아지고 띄움은 그대로라
    // 몬스터 머리 위에 붕 뜬다.
    const size = visualScale * BIG_SPAWN_SMOKE_SIZE

    // 빌보드와 같은 시간축을 탄다 — 앞 300ms 불투명 유지 후 페이드아웃.
    const opacity = getSpawnSmokeOpacity(elapsed)
    material.opacity = opacity
    group.position.y = position[1] + size * (0.9 + t * 0.5)
    group.rotation.y = ease * 0.9

    for (let i = 0; i < BIG_SPAWN_PUFFS.length; i += 1) {
      const puff = puffRefs.current[i]
      if (!puff) continue
      const spread = 1 + ease * 0.9
      puff.position.set(
        BIG_SPAWN_PUFFS[i].x * size * spread,
        BIG_SPAWN_PUFFS[i].y * size * spread,
        BIG_SPAWN_PUFFS[i].z * size * spread,
      )
      puff.scale.setScalar(BIG_SPAWN_PUFFS[i].r * size * (1 + ease * BIG_SPAWN_PUFFS[i].grow))
    }

    if (t >= 1 && !doneRef.current) {
      doneRef.current = true
      requestAnimationFrame(() => setDone(true))
    }
  })

  if (done) return null

  return (
    <StudioTunedGroup itemId="vfx-zombie-spawn-puff">
      <group ref={groupRef} position={[position[0], position[1] + visualScale, position[2]]}>
        {BIG_SPAWN_PUFFS.map((puff, index) => (
          <group
            key={index}
            ref={(node) => { puffRefs.current[index] = node }}
            position={[puff.x * visualScale, puff.y * visualScale, puff.z * visualScale]}
            scale={puff.r * visualScale}
          >
            <mesh geometry={BIG_SPAWN_PUFF_GEOMETRY} material={material} renderOrder={100} />
          </group>
        ))}
      </group>
    </StudioTunedGroup>
  )
}

// 작은 좀비용 원본 빌보드. 작을 땐 이쪽이 더 낫다 — 교체하지 않는다.
function BillboardSpawnSmokeEffect({ position, visualScale, frozen = false }) {
  const billboardRef = useRef()
  const materialRef = useRef()
  const elapsedMsRef = useRef(0)
  const [done, setDone] = useState(false)
  const doneRef = useRef(false)
  const phase = useGameStore((s) => s.phase)
  const texture = useLoader(THREE.TextureLoader, spawnSmokeUrl)
  texture.colorSpace = THREE.SRGBColorSpace

  useFrame((_, delta) => {
    const billboard = billboardRef.current
    const material = materialRef.current
    if (!billboard || !material) return
    if (!frozen) elapsedMsRef.current = advanceEnemySpawnTimer(elapsedMsRef.current, delta, phase)
    const elapsed = elapsedMsRef.current
    const t = Math.min(1, elapsed / SPAWN_SMOKE_DURATION_MS)
    const ease = 1 - (1 - t) * (1 - t)
    const size = visualScale * (
      SPAWN_SMOKE_START_SCALE + ease * (SPAWN_SMOKE_END_SCALE - SPAWN_SMOKE_START_SCALE)
    )
    billboard.scale.set(size, size, 1)
    billboard.position.y = position[1] + visualScale * (1.0 + t * 0.32)
    // 앞 300ms(리빌 딜레이) 동안 opacity 1.0 유지 후 페이드아웃
    material.opacity = getSpawnSmokeOpacity(elapsed)
    if (t >= 1 && !doneRef.current) {
      doneRef.current = true
      requestAnimationFrame(() => setDone(true))
    }
  })

  if (done) return null

  const startSize = visualScale * SPAWN_SMOKE_START_SCALE
  return (
    <StudioTunedGroup itemId="vfx-zombie-spawn-puff">
    <Billboard
      ref={billboardRef}
      follow
      position={[position[0], position[1] + visualScale, position[2]]}
      scale={[startSize, startSize, 1]}
    >
      <mesh renderOrder={100}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial
          ref={materialRef}
          map={texture}
          transparent
          opacity={1}
          alphaTest={0.01}
          depthTest={false}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </Billboard>
    </StudioTunedGroup>
  )
}

// 호출부 4곳(Enemy 본체, DancingDogeEvent 등장·도주, 그래픽 스튜디오 프리뷰)이 전부 이걸 쓴다.
// 분기를 여기 두면 호출부는 손댈 필요가 없고, "연기 없는 스폰 경로"가 생길 수도 없다.
// 두 구현 모두 SPAWN_SMOKE_DURATION_MS·getSpawnSmokeOpacity를 그대로 쓰므로
// 펑 선행 → 300ms 불투명 → 좀비 리빌 계약은 어느 쪽으로 갈라져도 동일하다.
export function SpawnSmokeEffect(props) {
  return isBigSpawnSmoke(props.visualScale)
    ? <BigSpawnSmokeEffect {...props} />
    : <BillboardSpawnSmokeEffect {...props} />
}

// 바닥 그림자 크기(모델 로컬 단위). 그림뿐이며 판정과 무관하다.
const BOSS_SHADOW_FIT = Object.freeze({ width: 1.75, height: 1.69, footY: -0.63 })
const MATILDA_SHADOW_FIT = Object.freeze({ width: 1.35, height: 1.35, footY: -0.31 })

function Enemy({ id, type = 'E01', spawnPos, onDeath, statOverride, isMatilda = false, runCrewDir = null }) {
  const rb       = useRef()
  const groupRef = useRef()
  const stats    = useMemo(() => ({ ...(ENEMY_STATS[type] ?? ENEMY_STATS.E01), ...statOverride }), [type, statOverride])
  // B04의 spread 병합은 렌더/입력 변경 때만 수행한다. 프레임에서는 state에 맞는 안정 참조만 고른다.
  const chefActiveStats = useMemo(() => ({
    phase1: resolveChefBossActiveStats(stats, CHEF_PHASE1),
    phase2: resolveChefBossActiveStats(stats, CHEF_PHASE2),
  }), [stats])
  const cs       = getEnemyColliderScale(stats)
  const colArgs  = getEnemyColliderHalfExtents(stats)
  const matildaHalfExtents = useMemo(() => getMatildaBodyHalfExtents(stats), [stats])

  // opt #5 (2026-12-20): HP and the hit flash are not React state any more. The bar reads hpRef every frame
  // (MiniHealthBar currentRef) and the flash flips a signal that swaps the body material (lib/hitFlashSignal.js), so a
  // hit no longer re-renders the enemy. Only the killing hit still re-renders (render returns null when dead).
  const flashSignal = useMemo(() => createHitFlashSignal(), [])
  const [, setDeathRendered] = useState(false)
  const [spawnRevealed, setSpawnRevealed] = useState(false)
  const [animPhase, setAnimPhase] = useState('normal') // normal|warn|charge|special|stun|retreat
  const [isChefPhase2, setIsChefPhase2] = useState(false)
  const [b02BlockadeVisual, setB02BlockadeVisual] = useState(() => createB02CorridorBlockadeState())
  const [b03ShuttleVisual, setB03ShuttleVisual] = useState(() => createB03ShuttleRunState())
  const [b04SoupBlastVisual, setB04SoupBlastVisual] = useState(() => createB04SoupBlastState())
  const visualFlushRef       = useRef({ scheduled: false, hp: stats.hp, hitFlash: false, spawnRevealed: false, animPhase: 'normal' })
  const spawnRevealedRef     = useRef(false)
  const queueVisualState = useCallback((key, value) => {
    const pending = visualFlushRef.current
    pending[key] = value
    if (key === 'spawnRevealed') spawnRevealedRef.current = value
    if (pending.scheduled) return
    pending.scheduled = true
    requestAnimationFrame(() => {
      pending.scheduled = false
      setHitFlashSignal(flashSignal, pending.hitFlash)
      if (pending.hp <= 0) setDeathRendered(true)
      setSpawnRevealed(pending.spawnRevealed)
      setAnimPhase(pending.animPhase)
    })
  }, [flashSignal])
  const hitFlashRef           = useRef(false)  // ref mirror for instanced renderer
  const hitFlashLeftMsRef     = useRef(-HIT_FLASH_GAP_MS) // >0 번쩍이는 중, 0..-HIT_FLASH_GAP_MS 쉬는 중(프레임 delta — 그림 전용)
  const hpRef                 = useRef(stats.hp)
  const stage4BoundedVelocityRef = useRef({ x: 0, z: 0 })
  const dead                  = useRef(false)
  const expansionAttackRef = useRef(null)
  const expansionArgsRef = useRef({deltaMs:0,playing:true,alive:true,gameKey:0,x:0,z:0,playerX:0,playerZ:0,hpRatio:1})
  // B10 교감 좀비(authored-attack 보스) 전용: 교무회의 소집 트리거 상태·직전 hpRatio·소집 정지 잔량(ms)·패턴 SFX 1회 판정 키.
  const b10SummonRef = useRef(null)
  const b10PrevHpRatioRef = useRef(1)
  const b10SummonStopMsRef = useRef(0)
  const b10ActiveSfxKeyRef = useRef('')
  // B10 결재 도장 타격 순간 화면 도장 자국(비주얼 전용, lib/b10StampImpact.js) — 공격마다 1회.
  const b10StampImpactRef = useRef(null)
  // 확장 보스 소환 타이머(B05 '운동장 10바퀴')·패턴 windup SFX 1회 판정 키·등장 SFX 1회.
  const expansionSummonRef = useRef(null)
  // Stage 8 B12 '떨이 손님 호출'(summon.warnStand): 예고 동안 남은 서 있기 시간(ms). 그동안 확성기 자세(b12_summon)로 선다.
  const expansionSummonStandMsRef = useRef(0)
  const expansionWindupSfxKeyRef = useRef('')
  const expansionSpawnSfxRef = useRef(false)
  useEffect(() => () => cancelExpansionAttack(expansionAttackRef.current), [])
  // 벽시계 기한(performance.now() + 기간)이 아니라 남은 ms다. pause 동안 useFrame이
  // 일찍 return하는데 벽시계는 계속 흘러, 재개 첫 프레임에 넉백 구간이 통째로 소진됐다.
  const knockbackRemainingRef = useRef(0)
  const knockbackDir          = useRef(new THREE.Vector3())
  const knockbackSpeedRef     = useRef(3.8)
  // 접촉 피해 쿨다운 **잔량** ms. 예전에는 마지막 피해의 벽시계 타임스탬프였는데,
  // pause 동안에도 벽시계가 흘러 재개 첫 프레임에 500ms가 이미 지난 것으로 계산됐고
  // 접촉 피해가 즉시 들어갔다. 500ms 값은 그대로, 측정만 게임시간 차감으로 바꾼다.
  // 확장 보스 경로(state.ageMs 기준)와 일반 경로(벽시계)가 서로 다른 시간축을
  // 같은 ref에 쓰던 문제도 이걸로 하나로 합쳐진다.
  const contactDamageCooldownRef = useRef(0)
  // 스폰 공개 이후의 **게임시간** 누적 ms. E04/B04 발사 게이트가 쓰는 시계다.
  const enemyAgeMsRef         = useRef(0)
  const spawnRevealElapsedRef = useRef(0)
  // 프레임마다 재사용하는 스크래치 객체 — 마틸다 박스 접촉 판정 입력용(RULE-0.2: 매 프레임 객체 생성 금지)
  const matildaContactArgsRef = useRef({ fromX: 0, fromZ: 0, enemyX: 0, enemyZ: 0, yaw: 0, playerX: 0, playerZ: 0, halfX: 0, halfZ: 0 })
  const matildaContactKillCountdownRef = useRef(createMatildaContactKillCountdown())

  // E05 / B01 ?뚯쭊 ?곹깭 癒몄떊
  const chargeState  = useRef(isMatilda ? 'matildaAim' : 'chase')
  // 현재 돌진 상태에 머문 **게임시간** 누적 ms. matildaLaughRemainingRef / advanceB04SoupBlast와
  // 같은 방식이다. 예전의 벽시계 타임스탬프(performance.now())는 pause 중에도 흘러서
  // 재개 첫 프레임에 warn 800ms가 전부 지난 것으로 계산됐고, 예고 없이 돌진이 터졌다.
  // 측정 방법만 바뀐다 — warn 800 / charge 2200 / stun 1200 수치는 그대로다.
  // 직전 프레임이 playing이었는지. false→true로 바뀐 프레임의 delta는 정지 길이가
  // 그대로 들어오므로 믿지 않고 고정 스텝 한 칸으로 치환한다(pause 보호).
  const wasPlayingRef = useRef(false)
  const chargeStateElapsedRef = useRef(0)
  const b02BlockadeRef = useRef(createB02CorridorBlockadeState())
  const b03ShuttleRef = useRef(createB03ShuttleRunState())
  const b03StompProgressRef = useRef(null) // 직전 프레임 착지 링 progress(착지 SFX 엣지용)
  const b04SoupBlastRef = useRef(createB04SoupBlastState())
  const matildaLaughRemainingRef = useRef(0)
  const matildaLaughCuePendingRef = useRef(false)
  const matildaChargeStallMsRef = useRef(0)
  // 곰돌이 잠옷 밀어내기(Terry 2026-11-29): 처리한 pajamaShove.token + 진행 중 미끄러짐 { remainingMs, vx, vz }.
  const matildaShoveTokenRef = useRef(0)
  const matildaShoveRef = useRef(null)
  const matildaDashCountRef = useRef(0)
  const matildaPreviousChargePosRef = useRef({ x: spawnPos[0], z: spawnPos[2] })
  const chargeDir    = useRef(new THREE.Vector3())

  // B04 주방장 2페이즈 상태
  const chefPhaseRef = useRef(CHEF_PHASE1)
  // 격노 윈드업에 머문 **게임시간** 누적 ms(벽시계 시작 타임스탬프 아님).
  const chefTelegraphElapsedRef = useRef(0)

  // E04/B04 projectile state is the shared fixed projectile pool; no React array is mounted.
  const lastFireRef = useRef(0)
  // B04만 쓰는 재료 투사체 순환 카운터. 비주얼 전용이라 데미지·속도·쿨다운과 무관하다.
  const chefProjectileKindRef = useRef(0)
  // B04 손 소품용 "다음 재료"(2026-12-13 보스 공격 소품, plan_v2). 발사 지점에서 카운터를 ++ 없이 읽기만 한다 → 발사 순서 그대로.
  // fireCount가 바뀌는 프레임 = 손에서 재료가 사라지고 발사체가 나오는 프레임.
  const b04NextIngredientRef = useRef({ kind: chefIngredientKindAt(0), fireCount: 0 })
  // 보스 프레임의 헬퍼 입력·로그 payload는 모두 재사용한다.
  const chefPhaseArgsRef = useRef({ hpRatio: 1, telegraphElapsedMs: 0 })
  const e04FireArgsRef = useRef({ elapsedSec: 0, ageMs: 0, activeProjectileCount: 0, distanceToPlayer: 0, lastFireElapsedMs: 0, nowMs: 0, cooldownMs: 2200, introSec: 72, bossPressure: false })
  const mathSwingArgsRef = useRef({ bodies: enemyBodies, bossId: '', origin: { x: 0, z: 0 }, yaw: 0 })
  const mathSwingArcArgsRef = useRef({ yaw: 0, originX: 0, originZ: 0, targetX: 0, targetZ: 0, radius: MATH_TEACHER_SWING_RADIUS })
  const mathStartLogRef = useRef({ bossId: '', trigger: '' })
  const mathImpactLogRef = useRef({ bossId: '', pushedZombies: 0, playerHit: false, playerDamage: 0, playerHpAfter: 0 })
  const mathEndLogRef = useRef({ bossId: '' })
  // B02 출석부 내려찍기: 판정 원 중심·착지 횟수·경과를 한 객체에 담아 바닥 경고(B02AttendanceSlamTelegraph)가 매 프레임 읽는다.
  const attendanceSlamRef = useRef({ active: false, x: 0, z: 0, elapsedMs: 0, slamsDone: 0 })
  const attendanceSlamZoneArgsRef = useRef({ centerX: 0, centerZ: 0, targetX: 0, targetZ: 0, radius: ATTENDANCE_SLAM_RADIUS })
  const attendanceSlamLogRef = useRef({ bossId: '', slam: 0, playerHit: false, playerDamage: 0, playerHpAfter: 0 })
  // 2026-12-05 보스 필살기 업그레이드. 전부 매 프레임 제자리 갱신하는 ref — 바닥 표시(BossSpecialVisuals.jsx)가 같은 ref를 읽는다.
  // B01 삼각자 부채꼴 예고(윈드업 동안 채움 0 → 1, 타격 순간 번쩍).
  const mathSwingFanRef = useRef({ active: false, x: 0, z: 0, yaw: 0, progress: 0, impactAgeMs: Infinity })
  // B01 컴퍼스 원 그리기. lastStartAgeMs = 마지막 시전 시작 게임시간(쿨다운).
  const compassRef = useRef({ active: false, x: 0, z: 0, startAngle: 0, elapsedMs: 0, hit: false, sweepSfx: false, lastStartAgeMs: -Infinity })
  const compassHitArgsRef = useRef({ centerX: 0, centerZ: 0, startAngle: 0, fromProgress: 0, toProgress: 0, targetX: 0, targetZ: 0 })
  const compassReadyArgsRef = useRef({ hpRatio: 1, ageMs: 0, lastStartAgeMs: -Infinity })
  // B02 지각생 호명. marks = 호명 순간 플레이어 위치(조준 고정), marked/detonated = 처리한 원 수.
  const rollCallRef = useRef({ active: false, elapsedMs: 0, marks: [{ x: 0, z: 0 }, { x: 0, z: 0 }, { x: 0, z: 0 }], marked: 0, detonated: 0, lastStartAgeMs: -Infinity })
  const rollCallZoneArgsRef = useRef({ markX: 0, markZ: 0, targetX: 0, targetZ: 0 })
  // B03 호루라기 피구공.
  const dodgeRef = useRef({ active: false, x: 0, z: 0, yaw: 0, elapsedMs: 0, thrown: false, hit: [false, false, false] })
  const dodgeHitArgsRef = useRef({ originX: 0, originZ: 0, dirX: 0, dirZ: 0, fromDist: 0, toDist: 0, targetX: 0, targetZ: 0 })
  const dodgeLaneDirRef = useRef({ x: 0, z: 0 })
  // B03 셔틀런 세 번째 레인 이동용(플레이어 Z·아레나 반폭).
  const shuttleCtxRef = useRef({ playerZ: 0, halfZ: 0 })
  // B04 프라이팬 뒤집기: 부채꼴 예고 + 달걀 4개/기름 웅덩이(웅덩이는 보스가 다시 움직여도 3초 남는다).
  const panFanRef = useRef({ active: false, x: 0, z: 0, yaw: 0, progress: 0, impactAgeMs: Infinity })
  const panEggsRef = useRef({ eggsActive: false, eggsElapsedMs: 0, eggs: [] })
  const panFanArgsRef = useRef({ yaw: 0, originX: 0, originZ: 0, targetX: 0, targetZ: 0 })
  const panEggArgsRef = useRef({ originX: 0, originZ: 0, yaw: 0, halfX: 0, halfZ: 0, out: [] })
  const panPuddleArgsRef = useRef({ eggs: null, eggsElapsedMs: 0, targetX: 0, targetZ: 0 })
  // B04 2페이즈 국물 연쇄 폭발(20초마다).
  const soupChainRef = useRef(createB04SoupChainState())
  // 2026-12-13 보스 공격 소품(components/bossProps/, plan_v2): 그림만 읽는 ref 묶음. 마운트 때 한 번 만든다.
  const bossPropRefsRef = useRef(null)
  if (bossPropRefsRef.current === null) {
    bossPropRefsRef.current = createBossPropRefs({
      groupRef, chargeStateRef: chargeState, chargeStateElapsedRef, enemyAgeMsRef,
      mathSwingFanRef, compassRef,
      attendanceSlamRef, rollCallRef, b02BlockadeRef,
      b03ShuttleRef, dodgeRef,
      b04SoupBlastRef, soupChainRef, panFanRef, panEggsRef, chefPhaseRef, chefTelegraphElapsedRef, b04NextIngredientRef,
    })
  }
  const bossPropRefs = bossPropRefsRef.current

  const damagePlayer = useGameStore((s) => s.damagePlayer)
  const killPlayer = useGameStore((s) => s.killPlayer)
  const phase        = useGameStore((s) => s.phase)
  const currentStageId = useGameStore((s) => s.currentStageId)
  const bossSpawnSec = useGameStore((s) => s.bossSpawnSec)
  const sightObstacles = useMemo(() => getStageObjectSightObstacles(currentStageId), [currentStageId])
  const stageCombatConfig = useMemo(() => {
    const config = getStageConfig(currentStageId)
    return {
      bossPressureStartSec: bossSpawnSec,
      bossPressureEndSec: config.escapePortalSec ?? 210,
      e04IntroSec: getE04IntroSec(currentStageId),
      bounds: getStageBounds(currentStageId),
    }
  }, [bossSpawnSec, currentStageId])
  const syncB02BlockadeVisual = useCallback((state) => {
    setB02BlockadeVisual((previous) => (
      previous.phase === state.phase
        && previous.lineZs.join(',') === state.lineZs.join(',')
        ? previous
        : { ...state }
    ))
  }, [])
  const syncB03ShuttleVisual = useCallback((state) => {
    setB03ShuttleVisual((previous) => (
      hasB03ShuttleRunVisualChanged(previous, state) ? { ...state } : previous
    ))
  }, [])
  const syncB04SoupBlastVisual = useCallback((state) => {
    setB04SoupBlastVisual((previous) => (
      previous.phase === state.phase
        && previous.circles.map((circle) => `${circle.x}:${circle.z}:${circle.radius}`).join(',') === state.circles.map((circle) => `${circle.x}:${circle.z}:${circle.radius}`).join(',')
        ? previous
        : { ...state }
    ))
  }, [])
  const sightBlockedRef = useRef(false)
  const nextSightCheckRef = useRef(0)

  useEffect(() => {
    spawnRevealedRef.current = false
    queueVisualState('spawnRevealed', false)
    spawnRevealElapsedRef.current = 0
    enemyAgeMsRef.current = 0
    chargeState.current = isMatilda ? 'matildaLaugh' : 'chase'
    // 슬롯 재사용 시 이전 좀비의 상태 경과/넉백 잔량이 넘어오면 안 된다.
    // 잔량형 전환에서 가장 위험한 지점이다 — 하나라도 빠지면 이전 좀비의 쿨다운이
    // 새 좀비를 묶거나(발사 봉쇄) 풀어준다(접촉 피해 즉시 발생).
    wasPlayingRef.current = false
    chargeStateElapsedRef.current = 0
    knockbackRemainingRef.current = 0
    contactDamageCooldownRef.current = 0
    lastFireRef.current = 0
    matildaLaughRemainingRef.current = isMatilda ? MATILDA_LAUGH_DURATION_MS : 0
    matildaLaughCuePendingRef.current = isMatilda
    matildaChargeStallMsRef.current = 0
    matildaDashCountRef.current = 0
    matildaContactKillCountdownRef.current = createMatildaContactKillCountdown()
    matildaPreviousChargePosRef.current.x = spawnPos[0]
    matildaPreviousChargePosRef.current.z = spawnPos[2]
    chefPhaseRef.current = CHEF_PHASE1
    setIsChefPhase2(false)
    chefTelegraphElapsedRef.current = 0
    chefProjectileKindRef.current = 0
    b04NextIngredientRef.current.kind = chefIngredientKindAt(0)
    b04NextIngredientRef.current.fireCount = 0
    sightBlockedRef.current = false
    nextSightCheckRef.current = getRuntimeElapsedMs(useGameStore.getState().elapsedMs) + (stableEnemyHash(id) % 90)
    b02BlockadeRef.current = createB02CorridorBlockadeState()
    syncB02BlockadeVisual(b02BlockadeRef.current)
    attendanceSlamRef.current.active = false
    mathSwingFanRef.current.active = false
    compassRef.current.active = false
    compassRef.current.lastStartAgeMs = -Infinity
    rollCallRef.current.active = false
    rollCallRef.current.lastStartAgeMs = -Infinity
    dodgeRef.current.active = false
    panFanRef.current.active = false
    panEggsRef.current.eggsActive = false
    soupChainRef.current = createB04SoupChainState()
    b03ShuttleRef.current = createB03ShuttleRunState()
    syncB03ShuttleVisual(b03ShuttleRef.current)
    // 셔틀런 홉 도중 슬롯이 재사용되면 시각 그룹이 공중에 뜬 채 넘어간다.
    if (groupRef.current) groupRef.current.position.y = 0
    b04SoupBlastRef.current = createB04SoupBlastState()
    syncB04SoupBlastVisual(b04SoupBlastRef.current)
    queueVisualState('animPhase', isMatilda ? 'stun' : 'normal')
    emitEnemySpawnSfx(type, isMatilda)
  }, [id, type, isMatilda, syncB02BlockadeVisual, syncB03ShuttleVisual, syncB04SoupBlastVisual])

  useEffect(() => () => {
    b04SoupBlastRef.current = createB04SoupBlastState()
  }, [])

  // 테스트 페이지(P2) 손잡이가 읽는 ref 묶음. ref는 안정 참조라 type·stats·isMatilda가 바뀔 때만 새로 묶는다.
  const qaBossRefs = useMemo(() => ({
    type, stats, isMatilda, rb, hpRef, chargeState, chargeStateElapsedRef, chargeDir, chefPhaseRef, compassRef, rollCallRef,
    b02BlockadeRef, b03ShuttleRef, soupChainRef, expansionAttackRef, expansionSummonRef, queueVisualState,
  }), [type, stats, isMatilda, queueVisualState])

  useEffect(() => {
    if (!spawnRevealed) return
    if (!rb.current) return
    enemyBodies.set(id, rb.current)
    rb.current._enemyHit = (dmg, impact = {}) => {
      if (dead.current) return
      const hitPos = rb.current.translation()
      if (!impact.ignoreSightBlock && isPlayerWeaponSightBlocked(hitPos, useGameStore.getState().currentStageId)) return
      const criticalHit = resolveCriticalHit({
        baseDamage: dmg,
        canCrit: impact.canCrit,
        damageType: impact.damageType,
        attackTags: impact.attackTags,
        critChance: impact.critChance,
        critMultiplier: impact.critMultiplier,
      })
      const finalDamage = criticalHit.damage
      const willKill = hpRef.current <= finalDamage
      const strongCritical = criticalHit.isCritical && ((willKill && isBossType(type)) || (Number.isFinite(stats.hp) && stats.hp > 0 && finalDamage >= stats.hp * 0.25))
      // Terry 2026-11-15 picks: per-weapon hit effect on every hit; unlisted weapons keep the HitSpark.
      const hitBurst = resolveWeaponHitBurst(impact)
      if (criticalHit.isCritical) spawnEnemyHitVfx(createEnemyCriticalHitBurstEvent({ x: hitPos.x, y: Math.max(0.46, 0.52 * cs), z: hitPos.z, strong: strongCritical }))
      else if (!hitBurst) spawnEnemyHitVfx(createEnemyHitSparkEvent({ x: hitPos.x, y: Math.max(0.34, 0.42 * cs), z: hitPos.z }))
      if (hitBurst) spawnVfxBurst(hitBurst, hitPos.x, Math.max(0.34, 0.42 * cs), hitPos.z, 1)
      if (criticalHit.isCritical) emitSfx({ id: 'criticalHit', volume: strongCritical ? 1.8 : 1.52 })
      const screenShake = criticalHit.isCritical ? emitCriticalHitScreenShake : emitEnemyHitScreenShake
      screenShake(
        hitPos.x - playerPos.x,
        hitPos.z - playerPos.z,
        criticalHit.isCritical ? { strong: strongCritical } : undefined,
      )
      // 모든 무기가 이 지점(_enemyHit)을 공통으로 지난다 → 여기서 데미지 숫자 1회 emit하면 무기별 누락이 없다.
      emitDamageNumber({
        x: hitPos.x,
        y: Math.max(0.8, 0.95 * cs),
        z: hitPos.z,
        amount: finalDamage,
        colorHex: criticalHit.isCritical ? DAMAGE_NUMBER_COLORS.critical : DAMAGE_NUMBER_COLORS.enemy,
        isCritical: criticalHit.isCritical,
      })
      // 흰 번쩍임: 한 프레임(16ms)은 폰에서 안 보였다 → 풀 좀비(90ms)와 비슷하게 잠깐 잡아 둔다. 연속 타격에도 계속 희지 않게 간격을 둔다.
      if (hitFlashLeftMsRef.current <= -HIT_FLASH_GAP_MS) {
        hitFlashLeftMsRef.current = HIT_FLASH_MS
        queueVisualState('hitFlash', true)
        hitFlashRef.current = true
      }
      if (impact?.sfxId) emitSfx({ id: impact.sfxId, volume: 0.6 })
      // 2026-11-22 Terry "마틸다는 로자리의 어떤 공격에도 물리적으로 밀려나지 않게": 모든 무기·패시브·폭발·미사일·
      // 스타링크·Sltera 등 로자리 쪽 타격이 전부 이 _enemyHit을 지난다 → 여기 한 곳에서 마틸다의 넉백만 뺀다.
      // 피해·치명타·연출·상태는 그대로 들어간다.
      const knockback = resolveEnemyHitKnockback(impact)
      if (knockback.speed > 0 && !isEnemyKnockbackImmune(isMatilda)) {
        const t = hitPos
        const sx = knockback.source?.x ?? playerPos.x
        const sz = knockback.source?.z ?? playerPos.z
        const dx = t.x - sx
        const dz = t.z - sz
        const len = Math.hypot(dx, dz) || 1
        knockbackDir.current.set(dx / len, 0, dz / len)
        knockbackSpeedRef.current = knockback.speed
        knockbackRemainingRef.current = knockback.durationMs
      }
      hpRef.current -= finalDamage
      queueVisualState('hp', hpRef.current)
      if (hpRef.current <= 0) {
        dead.current = true
        cancelExpansionAttack(expansionAttackRef.current)
        if (type === 'B04') {
          b04SoupBlastRef.current = createB04SoupBlastState()
          syncB04SoupBlastVisual(b04SoupBlastRef.current)
        }
        rb.current._enemyDead = true
        rb.current._enemyHit = null
        enemyBodies.delete(id)
        // 죽는 즉시 제거 — useEffect cleanup은 React 커밋 후라서 늦음
        // 蹂???泥섏튂 移댁슫??+ 蹂댁뒪 泥섏튂 利됱떆 ?꾩쟻
        const store = useGameStore.getState()
        store.recordKill()
        emitSfx({ id: deathSfxId(type, isMatilda) })
        // 留덊떥?ㅻ뒗 B01 鍮꾩＜?쇱쓣 ?곗?留??대━??泥섎━?섏? ?딅뒗??
        if (isBossType(type) && !isMatilda) {
          store.recordBossKill(type)
          store.recordBossDefeat(type)
        }
        logKill(type)
        const t = rb.current?.translation()
        // B10: 떨어진 결재 도장이 바닥에 "決" 자국을 1.5s 남긴다(비주얼 전용).
        if (type === 'B10' && t) queueB10StampDeathMark(t.x, t.z, store.gameKey)
        // 留됲? ?꾨젰?쇰줈 諛뺤궡 媛뺣룄(??以?媛? 寃곗젙. impact.knockback? 臾닿린 ?먯쿇 ?됰갚(?놁쑝硫?0).
        const intensity = resolveCollapseIntensity({
          killingDamage: finalDamage,
          maxHp: stats.hp,
          knockback: impact.knockback ?? 0,
        })
        onDeath?.(id, {
          pos: t ? [t.x, t.y, t.z] : [...spawnPos],
          xp: stats.xp,
          type,
          visualScale: cs * 0.333,
          intensity,
          styleOverride: impact.deathStyleOverride,
          weaponKey: impact?.weaponKey,
          isMatilda,
          facingY: groupRef.current?.rotation.y ?? 0,
        })
      }
    }
    rb.current._enemyId   = id
    rb.current._enemyType = type
    // 테스트 페이지(lib/qaBodyControls.js): 마틸다 표시(「보스 처치」가 마틸다를 건드리지 않게)·체력 비율,
    // 그리고 샌드박스 판에서만 도는 패턴·소환 강제. 일반 판에서는 isQaSandboxRunActive()가 false라 아무것도 하지 않는다.
    rb.current._isMatilda = isMatilda
    rb.current._enemyMaxHp = stats.hp
    rb.current._enemyHpRatio = () => hpRef.current / stats.hp
    rb.current._qaForceBossPattern = (patternId) => isQaSandboxRunActive() && forceQaBossPattern(qaBossRefs, patternId)
    rb.current._qaForceSummon = () => isQaSandboxRunActive() && forceQaBossSummon(qaBossRefs)
    return () => {
      enemyBodies.delete(id)
    }
  }, [id, onDeath, spawnPos, stats.xp, type, cs, spawnRevealed, isMatilda])

  useEffect(() => registerPlanarShadowCaster(groupRef, isMatilda ? MATILDA_SHADOW_FIT : BOSS_SHADOW_FIT), [isMatilda])

  useFrame((_, delta) => {
    if (hitFlashLeftMsRef.current > -HIT_FLASH_GAP_MS) {
      const before = hitFlashLeftMsRef.current
      hitFlashLeftMsRef.current = before - delta * 1000
      if (before > 0 && hitFlashLeftMsRef.current <= 0) { queueVisualState('hitFlash', false); hitFlashRef.current = false }
    }
    if (!spawnRevealedRef.current) {
      spawnRevealElapsedRef.current = advanceEnemySpawnTimer(spawnRevealElapsedRef.current, delta, phase)
      if (spawnRevealElapsedRef.current >= ENEMY_SPAWN_REVEAL_DELAY_MS) {
        enemyAgeMsRef.current = 0
        queueVisualState('spawnRevealed', true)
      }
      return
    }
    if (!rb.current || dead.current || phase !== 'playing') {
      // 다음에 playing으로 돌아오는 프레임을 '재개 프레임'으로 식별하기 위한 표시.
      if (phase !== 'playing') wasPlayingRef.current = false
      return
    }

    const t = rb.current.translation()
    if (isSolidPropStage(currentStageId) || isExpansionStage(currentStageId)) {
      const { halfX, halfZ } = stageCombatConfig.bounds
      const boundedX = Math.min(halfX - colArgs[0], Math.max(-halfX + colArgs[0], t.x))
      const boundedZ = Math.min(halfZ - colArgs[2], Math.max(-halfZ + colArgs[2], t.z))
      if (boundedX !== t.x || boundedZ !== t.z) {
        rb.current.setTranslation({ x: boundedX, y: t.y, z: boundedZ }, true)
        t.x = boundedX
        t.z = boundedZ
      }
    }
    const applySpecialEnemyVelocity = () => {
      if (isSolidPropStage(currentStageId) || isExpansionStage(currentStageId)) {
        writeSpecialEnemyVelocityWithinStageBounds(stage4BoundedVelocityRef.current, t, _vel, stageCombatConfig.bounds, colArgs, delta)
        _vel.x = stage4BoundedVelocityRef.current.x
        _vel.z = stage4BoundedVelocityRef.current.z
      }
      rb.current.setLinvel(_vel, true)
    }
    _pos.set(t.x, t.y, t.z)
    _dir.copy(playerPos).sub(_pos)
    _dir.y = 0
    const dist = _dir.length()

    // 이 프레임 루프에는 벽시계(performance.now())가 더 이상 없다. 모든 게이트가
    // 게임시간 기준이라 pause가 어떤 구간도 건너뛰지 않는다. 다시 들이지 마라.
    // 재개 첫 프레임만 고정 스텝 한 칸으로 치환하고, 그 외에는 레포 계약 상한(0.5s)까지
    // 실제 delta를 쓴다 — 30fps 미만에서도 공칭 지속(800/2200/1200ms)이 늘어나지 않는다.
    const resumedFrame = !wasPlayingRef.current
    wasPlayingRef.current = true
    const frameDeltaMs = getGameplayFrameDeltaMs(delta, resumedFrame)
    // 나이와 접촉 쿨다운은 어느 분기로 빠지든 똑같이 흘러야 하므로 모든 early return 앞에서 민다.
    enemyAgeMsRef.current += frameDeltaMs
    if (contactDamageCooldownRef.current > 0) contactDamageCooldownRef.current -= frameDeltaMs
    // B04 프라이팬 달걀 웅덩이: 보스 상태 머신과 별개로 3초 동안 남아 플레이어를 30% 감속한다(피해 없음).
    // 넉백·배회 등 아래 early return 앞에서 흘려야 웅덩이 시계가 멈추지 않는다.
    const panEggs = panEggsRef.current
    if (panEggs.eggsActive) {
      panEggs.eggsElapsedMs += frameDeltaMs
      if (panEggs.eggsElapsedMs >= B04_PAN_EGG_FLIGHT_MS + B04_PAN_PUDDLE_MS) {
        panEggs.eggsActive = false
      } else {
        const puddleArgs = panPuddleArgsRef.current
        puddleArgs.eggs = panEggs.eggs
        puddleArgs.eggsElapsedMs = panEggs.eggsElapsedMs
        puddleArgs.targetX = playerPos.x
        puddleArgs.targetZ = playerPos.z
        if (isInAnyB04PanPuddle(puddleArgs)) applyPlayerSlow(playerSlow, B04_PAN_SLOW_MUL, B04_PAN_SLOW_REFRESH_MS)
      }
    }

    const authoredAttackBoss = isAuthoredAttackBoss(type)
    if (isExpansionBoss(type) || authoredAttackBoss) {
      const store=useGameStore.getState()
      const state=expansionAttackRef.current ??= createExpansionAttackState(type,id,store.gameKey)
      const a=expansionArgsRef.current
      a.deltaMs=Math.min(delta,1/30)*1000;a.playing=phase==='playing';a.alive=!dead.current;a.gameKey=store.gameKey
      a.x=t.x;a.z=t.z;a.playerX=playerPos.x;a.playerZ=playerPos.z;a.hpRatio=hpRef.current/stats.hp
      if (authoredAttackBoss) {
        // 확장 스테이지 표에 없는 보스라 안전 기하의 스테이지·경계·장애물을 현재 전투 스테이지로 넘긴다.
        // 첫 공격 지연 2,500ms는 createExpansionAttackState 기본값(nextMs 2500)과 같다.
        a.stageId=currentStageId;a.halfX=stageCombatConfig.bounds.halfX;a.halfZ=stageCombatConfig.bounds.halfZ
      }
      const attack=stepExpansionAttack(state,a)
      if(attack.damage>0) damagePlayer(attack.damage)
      const expansionBoss=EXPANSION_BOSSES[type]
      if (expansionBoss) {
        // Stage 6 B05: 등장 순간 마이크 하울링 1회, windup 시작에 패턴 SFX(훈화 고리 = 하울링, 교가 제창 = 3음 스팅).
        // id는 soundmini 추가 전까지 무음(sfxRegistry가 모르는 id는 조용히 버린다).
        if (type==='B05' && !expansionSpawnSfxRef.current) { expansionSpawnSfxRef.current=true; try { emitSfx({ id: STAGE6_SFX.micFeedback, volume: 0.7 }) } catch { /* 오디오는 선택 사항 */ } }
        const snap=state.snapshot
        const windupSfx=snap && EXPANSION_PATTERN_WINDUP_SFX[snap.patternId]
        if (windupSfx && expansionWindupSfxKeyRef.current!==snap.attackId) {
          expansionWindupSfxKeyRef.current=snap.attackId
          try { emitSfx({ id: windupSfx, volume: 0.7 }) } catch { /* 오디오는 선택 사항 */ }
        }
        // 소환 타이머(패턴 슬롯과 별개): 경고 시 호루라기 + HUD 배너 발행, 발동 시 보스 소환 큐에 넣는다(Enemies.jsx가 track_lanes로 스폰).
        if (expansionBoss.summon) {
          const summonState=expansionSummonRef.current ??= createBossSummonState(expansionBoss.summon)
          const summon=stepBossSummon(summonState, expansionBoss.summon, { deltaMs: a.deltaMs, playing: a.playing, enraged: state.enraged, enrageDone: !(state.enrageRemainingMs>0) })
          if (summon.warn) {
            publishBossSummonWarning(store.gameKey, type)
            // 예고음: 보스 데이터 warnSfx(B12 확성기 「떨이요!」), 없으면 예전 호루라기(B05·B11).
            try { emitSfx({ id: expansionBoss.summon.warnSfx ?? STAGE6_SFX.relayWhistle, volume: 0.7 }) } catch { /* 오디오는 선택 사항 */ }
            if (expansionBoss.summon.warnStand) expansionSummonStandMsRef.current=expansionBoss.summon.warningMs ?? 0
          }
          if (summon.fire) { pushBossSummon(store.gameKey,t.x,t.z,expansionBoss.typeCode); expansionSummonStandMsRef.current=0 }
        }
      }
      let summonStop=false
      // B12 호출 예고: 서 있고(summonStop → animPhase 'warn') 공격 예고가 없을 때만 확성기 자세 id를 건넨다(MiniBossMesh posePatternId).
      if (expansionSummonStandMsRef.current>0 && a.playing) {
        expansionSummonStandMsRef.current-=frameDeltaMs
        summonStop=true
      }
      state.posePatternId=summonStop && state.snapshot?.phase!=='windup' ? expansionBoss?.summon?.id ?? null : null
      if (authoredAttackBoss) {
        // 패턴 SFX: active 진입 프레임에 1회(도장 내려찍기 / 출석부 휘두르기). id는 soundmini 추가 전까지 무음.
        const snap=state.snapshot
        // 화면 도장 자국: 도장(b10_p1)이 active로 넘어간 첫 프레임 = 위 피해 판정과 같은 프레임. windup에서는 안 뜬다.
        stepB10StampImpact(b10StampImpactRef.current ??= createB10StampImpactTracker(), snap, store.gameKey)
        if (snap?.phase==='active' && b10ActiveSfxKeyRef.current!==snap.attackId) {
          b10ActiveSfxKeyRef.current=snap.attackId
          const sfxId=B10_SFX[snap.patternId]
          if (sfxId) try { emitSfx({ id: sfxId, volume: 0.7 }) } catch { /* 오디오는 선택 사항 */ }
        }
        // 교무회의 소집: HP 85/50/25% 각 1회. 50%(이하)는 격노 전환 정지가 끝난 프레임에 실행.
        const ratio=a.hpRatio
        const summons=stepB10SummonTriggers(b10SummonRef.current ??= createB10SummonState(), b10PrevHpRatioRef.current, ratio, isB10EnrageTransitionDone(state))
        b10PrevHpRatioRef.current=ratio
        if (summons>0) {
          for (let i=0;i<summons;i+=1) pushBossSummon(store.gameKey,t.x,t.z,AUTHORED_ATTACK_BOSSES[type].typeCode)
          b10SummonStopMsRef.current=AUTHORED_ATTACK_BOSSES[type].summon.stopMs
          try { emitSfx({ id: B10_SFX.summon, volume: 0.75 }) } catch { /* 오디오는 선택 사항 */ }
          publishBossSummonWarning(store.gameKey, 'B10')
        }
        if (b10SummonStopMsRef.current>0) { b10SummonStopMsRef.current-=frameDeltaMs; summonStop=true }
      }
      const speed=(attack.stop||summonStop)?0:stats.speed
      _vel.x=dist>0.001?_dir.x/dist*speed:0;_vel.y=0;_vel.z=dist>0.001?_dir.z/dist*speed:0
      applySpecialEnemyVelocity()
      if(dist>0.001) _applyRotation(groupRef,_dir.x/dist,_dir.z/dist,.22)
      // B10: 도장(b10_p1) windup = 'warn', 출석부(b10_p2) windup = 'charge', 소집 정지 = 'stun'(탁상 종). 확장 보스는 그대로.
      const windup=state.snapshot?.phase==='windup'
      queueVisualState('animPhase',state.enrageRemainingMs>0||(authoredAttackBoss&&summonStop)?'stun':windup?(authoredAttackBoss&&state.snapshot.patternId==='b10_p2'?'charge':'warn'):summonStop?'warn':'normal')
      if(dist<=stats.contactDist*ENEMY_SIZE_MULTIPLIER && contactDamageCooldownRef.current<=0){damagePlayer(stats.damage,ZOMBIE_CONTACT_DAMAGE);contactDamageCooldownRef.current=500}
      return
    }
    // B03 셔틀런 중에는 넉백이 코스를 끊지 못한다. 이 분기가 셔틀 분기보다 앞이라, 예전에는
    // 무기에 맞을 때마다 셔틀 타이머가 멈추고 몸통이 레인 밖으로 밀렸다가, 끝나면 코스로
    // 한 프레임에 튀어 돌아갔다(2026-11-08 "순간이동하듯이" 보고의 원인 중 하나).
    if (type === 'B03' && b03ShuttleRef.current.phase !== 'idle') knockbackRemainingRef.current = 0
    // 마틸다는 넉백 면역(위 _enemyHit) — 어떤 경로로 남은 넉백이 있어도 돌진 AI를 끊고 몸을 밀지 못한다.
    if (isEnemyKnockbackImmune(isMatilda)) knockbackRemainingRef.current = 0
    if (knockbackRemainingRef.current > 0) {
      knockbackRemainingRef.current -= frameDeltaMs
      _vel.x = knockbackDir.current.x * knockbackSpeedRef.current
      _vel.y = 0
      _vel.z = knockbackDir.current.z * knockbackSpeedRef.current
      applySpecialEnemyVelocity()
      return
    }

    const elapsedMs = getRuntimeElapsedMs(useGameStore.getState().elapsedMs)
    if (type === 'B02' && currentStageId === 'stage2') {
      const previous = b02BlockadeRef.current
      if (previous.phase !== 'idle') {
        let next = advanceB02CorridorBlockade(previous, delta * 1000)
        const hit = consumeB02CorridorBlockadeHit(next, playerPos.z)
        next = hit.state
        if (hit.damage > 0) damagePlayer(hit.damage)
        b02BlockadeRef.current = next
        syncB02BlockadeVisual(next)
        _vel.x = 0; _vel.y = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        if (dist > 0.0001) _applyRotation(groupRef, _dir.x / dist, _dir.z / dist, 0.22)
        if (next.phase === 'idle') {
          chargeState.current = 'chase'
          queueVisualState('animPhase', 'normal')
        } else {
          queueVisualState('animPhase', next.phase === 'telegraph' ? 'warn' : 'stun')
        }
        return
      }
      const trigger = getB02CorridorBlockadeTrigger({
        hpRatio: hpRef.current / stats.hp,
        chargeState: chargeState.current,
        state: previous,
      })
      if (trigger) {
        const lineZs = getB02CorridorBlockadeLineZs({
          bossZ: t.z,
          halfZ: stageCombatConfig.bounds.halfZ,
        })
        const next = startB02CorridorBlockade(previous, trigger, lineZs)
        logPlaytestEvent('b02-blockade-start', { trigger, hpRatio: hpRef.current / stats.hp, elapsedSec: Math.round(elapsedMs / 100) / 10 })
        b02BlockadeRef.current = next
        syncB02BlockadeVisual(next)
        _vel.x = 0; _vel.y = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        queueVisualState('animPhase', 'warn')
        return
      }
    }
    // 시야 차단 배회는 이 early return보다 뒤에 있는 chefBoss 페이즈 로직과
    // 원거리 발사를 통째로 건너뛴다. B04를 여기 태우면 플레이어가 stage4 중앙
    // 조리대 뒤에 서는 순간 보스가 사격·돌진·페이즈 전환을 전부 멈추고, 플레이어
    // 무기도 같은 장애물에 막혀(weaponTargeting.js) 상호 무피해 교착이 된다.
    // 승리 조건이 240초 생존이라 그 교착은 곧 플레이어 승 — 마틸다와 같은 이유로 면제한다.
    if (type === 'B03' && currentStageId === 'stage3') {
      const previous = b03ShuttleRef.current
      if (previous.phase !== 'idle') {
        // 게임시간 delta(재개 프레임 고정·상한 적용)를 쓴다. 원시 delta는 히치 한 번에 코스를 건너뛴다.
        // 세 번째 편도(HP 30% 시전)의 레인은 "그 순간" 플레이어 쪽으로 1.6 옮긴다.
        const shuttleCtx = shuttleCtxRef.current
        shuttleCtx.playerZ = playerPos.z
        shuttleCtx.halfZ = stageCombatConfig.bounds.halfZ
        let next = advanceB03ShuttleRun(previous, frameDeltaMs, shuttleCtx)
        const shuttleX = getB03ShuttleRunX(next)
        const hit = consumeB03ShuttleRunPassHit(next, playerPos.z, playerPos.x, shuttleX)
        next = hit.state
        if (hit.hit) {
          // 비율 피해라 "그 순간" HP를 읽어야 한다. B01 삼각자와 달리 IGNORE_INVULNERABILITY를
          // 쓰지 않고 무적시간을 존중한다 — 왕복 2패스가 연속으로 꽂히면 30%×2 = 51% 손실이라
          // i-frame이 2연타를 걸러주는 쪽이 안전하다.
          const store = useGameStore.getState()
          store.damagePlayer(getB03ShuttleRunPlayerDamage(store.player.hp), ZOMBIE_CONTACT_DAMAGE)
        }
        b03ShuttleRef.current = next
        syncB03ShuttleVisual(next)
        // 쿵쿵쿵 착지음: 착지 링이 새로 시작되는 프레임에 1회(간격 제한은 sfxRegistry 쿨다운). emitSfx는 throw하지 않는다.
        const stompRing = getB03ShuttleStompRing(next)
        if (isB03ShuttleNewLanding(b03StompProgressRef.current, stompRing)) emitSfx({ id: 'b03ShuttleStomp', volume: 0.8 })
        b03StompProgressRef.current = stompRing ? stompRing.progress : null
        // 몸통은 코스 좌표에 직접 놓는다(속도 추종 금지). 예전 식 _vel.x = (shuttleX - t.x) / delta는
        // 렌더 delta로 나눈 속도를 1/60 고정 스텝·linearDamping 8 물리에 넣는 구조라, 60Hz를 넘는
        // 화면에서 매 스텝 과보정으로 좌우 진동했다(90~120Hz: 잔상처럼 겹쳐 보임, 144Hz: 발산해서
        // 보스가 화면 밖으로 사라짐). 한 프레임 이동은 코스 속도×delta×2로 상한을 둬 순간이동도 막는다.
        const body = stepB03ShuttleBodyToward(t.x, t.z, shuttleX, next.laneZ,
          getB03ShuttleBodyMaxStep(stats.speed, frameDeltaMs))
        if (body.x !== t.x || body.z !== t.z) rb.current.setTranslation({ x: body.x, y: t.y, z: body.z }, true)
        _vel.x = 0; _vel.y = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        // 쿵쿵쿵: 코스를 따라 포물선으로 뛰고 착지한다. 높이는 시각 그룹에만 준다(물리 몸통은 바닥 고정).
        if (groupRef.current) groupRef.current.position.y = getB03ShuttleRunHopHeight(next)
        // 왕복 방향을 실제로 바라보게 돌린다. 이 회전이 없으면 걷기 사이클이 돌아도
        // 보스는 정면을 유지한 채 옆으로 미끄러져 "달리는 느낌이 전혀 나지 않는"
        // 이동이 된다(2026-08-29 사용자 보고). 텔레그래프 1.25초 동안 미리 돌아선다.
        _applyRotation(groupRef, getB03ShuttleRunFacingX(next), 0, 0.25)
        if (next.phase === 'idle') {
          chargeState.current = 'chase'
          queueVisualState('animPhase', 'normal')
        } else if (next.phase === 'telegraph' || next.phase === 'retelegraph') {
          queueVisualState('animPhase', 'warn')
        } else {
          // 활성 왕복 중에는 평소 이동 애니메이션을 그대로 쓴다(2026-08-29 사용자 지시:
          // "원래 이동하는 애니메이션을 그냥 써라"). 과거의 'run'은 ZombieMesh가 모르는
          // 값이라 전용 포즈를 만들지 못했고, 신규 포즈 추가는 지시 범위 밖이다.
          queueVisualState('animPhase', next.phase === 'active' ? 'normal' : 'stun')
        }
        return
      }
      const trigger = getB03ShuttleRunTrigger({
        hpRatio: hpRef.current / stats.hp, chargeState: chargeState.current, state: previous,
      })
      if (trigger) {
        // 레인 Z는 플레이어가 아니라 "보스의 현재 Z"다. 보스는 _vel.z = 0으로 자기 Z를
        // 그대로 달리므로, 플레이어 Z에 선을 그리면 경고선과 실제 주행선이 어긋난다
        // (피격 판정도 레인 Z와 보스 X를 섞어 쓰기 때문에 같이 어긋났다).
        const { laneZ, startX, endX } = getB03ShuttleRunLaneFromBoss(
          t.x, t.z, stageCombatConfig.bounds.halfX, stageCombatConfig.bounds.halfZ,
        )
        // baseSpeed를 넘겨야 패스 소요시간이 "평소 이동속도 ×3"으로 역산된다(고정 duration 금지).
        const next = startB03ShuttleRun(previous, trigger, { laneZ, startX, endX, baseSpeed: stats.speed })
        logPlaytestEvent('b03-shuttle-start', { trigger, hpRatio: hpRef.current / stats.hp, elapsedSec: Math.round(elapsedMs / 100) / 10 })
        b03ShuttleRef.current = next
        syncB03ShuttleVisual(next)
        _vel.x = 0; _vel.y = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        queueVisualState('animPhase', 'warn')
        return
      }
    }

    if (!isMatilda && !stats.chefBoss && elapsedMs >= nextSightCheckRef.current) {
      sightBlockedRef.current = isStageObjectEnemyTrackingBlocked(t, playerPos, sightObstacles)
      nextSightCheckRef.current = elapsedMs + 90 + (stableEnemyHash(id) % 31)
    }
    if (writeSightBlockedEnemyVelocity(_sightBlockedVelocity, sightBlockedRef.current, id, _dir.x, _dir.z, stats.speed)) {
      _vel.x = _sightBlockedVelocity.x
      _vel.y = 0
      _vel.z = _sightBlockedVelocity.z
      rb.current.setLinvel(_vel, true)
      _applyRotation(groupRef, _vel.x, _vel.z)
      return
    }

    if (type === 'B04' && currentStageId === 'stage4' && stats.chefBoss) {
      const soup = b04SoupBlastRef.current
      // 2페이즈 「국물 연쇄 폭발」: HP 50% 전환 폭발이 끝난 뒤 20초(게임시간)마다. 원 배치는 전환 폭발과 같은 규칙.
      if (stats.soupChain && chefPhaseRef.current === CHEF_PHASE2 && soup.phase === 'done') {
        const chain = soupChainRef.current
        if (chain.phase !== 'idle') {
          const prevChainMs = chain.elapsedMs
          const wasActive = chain.phase === 'active'
          advanceB04SoupChain(chain, frameDeltaMs)
          if (wasActive && countB04SoupChainNewExplosions(chain, prevChainMs) > 0) emitStage4B04Cue(type, 'flaskHit')
          if (consumeB04SoupChainHits(chain, playerPos) > 0) {
            const store = useGameStore.getState()
            store.damagePlayer(getB04SoupChainPlayerDamage(store.player.hp), BOSS_SPECIAL_DAMAGE)
          }
          _vel.x = 0; _vel.y = 0; _vel.z = 0
          rb.current.setLinvel(_vel, true)
          queueVisualState('animPhase', 'stun')
          if (chain.phase === 'idle') {
            chargeState.current = 'chase'
            queueVisualState('animPhase', 'normal')
          }
          return
        }
        if (tickB04SoupChainCooldown(chain, frameDeltaMs) && chargeState.current === 'chase') {
          const circles = getB04SoupBlastCircles({ player: playerPos, halfX: stageCombatConfig.bounds.halfX, halfZ: stageCombatConfig.bounds.halfZ, obstacles: sightObstacles })
          if (circles.length > 0) {
            startB04SoupChain(chain, circles)
            logPlaytestEvent('b04-soup-chain-start', { circles: circles.length, hpRatio: hpRef.current / stats.hp, elapsedSec: Math.round(elapsedMs / 100) / 10 })
            emitStage4B04Cue(type, 'zombieChargeRoar')
            _vel.x = 0; _vel.y = 0; _vel.z = 0
            rb.current.setLinvel(_vel, true)
            queueVisualState('animPhase', 'stun')
            return
          }
        }
      }
      if (soup.phase !== 'idle' && soup.phase !== 'done') {
        let next = advanceB04SoupBlast(soup, delta * 1000)
        const hit = consumeB04SoupBlastHit(next, playerPos)
        next = hit.state
        if (hit.damage > 0) damagePlayer(hit.damage)
        b04SoupBlastRef.current = next
        syncB04SoupBlastVisual(next)
        if (soup.phase === 'telegraph' && next.phase === 'explode' && next.circles.length > 0) emitStage4B04Cue(type, 'flaskHit')
        _vel.x = 0; _vel.y = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        queueVisualState('animPhase', 'warn')
        return
      }
      if (chefPhaseRef.current === CHEF_PHASE1 && hpRef.current / stats.hp <= 0.5) {
        if (getB04SoupBlastTrigger({ hpRatio: hpRef.current / stats.hp, state: soup })) {
          const circles = getB04SoupBlastCircles({ player: playerPos, halfX: stageCombatConfig.bounds.halfX, halfZ: stageCombatConfig.bounds.halfZ, obstacles: sightObstacles })
          logPlaytestEvent('b04-soup-blast-start', { circles: circles.length, hpRatio: hpRef.current / stats.hp, elapsedSec: Math.round(elapsedMs / 100) / 10 })
          b04SoupBlastRef.current = startB04SoupBlast(soup, circles)
          syncB04SoupBlastVisual(b04SoupBlastRef.current)
          if (b04SoupBlastRef.current.phase === 'telegraph' && circles.length > 0) emitStage4B04Cue(type, 'zombieChargeRoar')
          _vel.x = 0; _vel.y = 0; _vel.z = 0
          rb.current.setLinvel(_vel, true)
          queueVisualState('animPhase', 'warn')
          return
        }
      }
      // 전환 프레임에만 상태를 쓴다. 매 프레임 'normal'을 큐잉하면 2페이즈 차저의
      // 1회성 warn/charge/stun 포즈가 다음 프레임에 덮여 사라진다.
      if (soup.phase === 'done' && chefPhaseRef.current !== CHEF_PHASE2) {
        chefPhaseRef.current = CHEF_PHASE2
        setIsChefPhase2(true)
        queueVisualState('animPhase', 'normal')
        emitStage4B04Cue(type, 'bossRoar')
      }
    }

    // B04 주방장 2페이즈: HP>50% 포격(phase1) → 텔레그래프 → HP<=50% 격노 돌진(phase2).
    // 페이즈 판정은 순수 모듈(lib/chefBossPhase.js). active = 페이즈별 실효 스탯.
    // 다른 적은 chefBoss가 아니라 active === stats (동일 참조) → 기존 거동 완전 불변.
    let active = stats
    if (stats.chefBoss) {
      const hpRatio = hpRef.current / stats.hp
      const prevState = chefPhaseRef.current
      const chefArgs = chefPhaseArgsRef.current
      chefArgs.hpRatio = hpRatio
      // 격노 윈드업 1000ms도 벽시계였다 — 윈드업 도중 멈추면 재개 즉시 격노로 넘어갔다.
      if (prevState === CHEF_TELEGRAPH) chefTelegraphElapsedRef.current += frameDeltaMs
      chefArgs.telegraphElapsedMs = chefTelegraphElapsedRef.current
      const nextState = advanceChefBossPhase(prevState, chefArgs)
      if (prevState !== CHEF_TELEGRAPH && nextState === CHEF_TELEGRAPH) {
        // 격노 전환 진입: 텔레그래프 타이머 시작 + 차저 상태 초기화 + 붉은 격노 신호 점등
        chefTelegraphElapsedRef.current = 0
        chargeState.current = 'chase'
        queueVisualState('animPhase', 'warn')
        if (!hitFlashRef.current) { queueVisualState('hitFlash', true); hitFlashRef.current = true }
      }
      if (prevState === CHEF_TELEGRAPH && nextState === CHEF_PHASE2) {
        // 텔레그래프 종료 → 돌진 개시: 격노 신호 소등 + 차저 포즈 초기화
        if (hitFlashRef.current) { queueVisualState('hitFlash', false); hitFlashRef.current = false }
        chargeState.current = 'chase'
        setIsChefPhase2(true)
        queueVisualState('animPhase', 'normal')
      }
      chefPhaseRef.current = nextState
      active = nextState === CHEF_PHASE2 ? chefActiveStats.phase2 : chefActiveStats.phase1
      if (nextState === CHEF_TELEGRAPH) {
        // 텔레그래프 동안: 이동 정지 + 플레이어 응시 + 붉은 tint 유지(발사·돌진 없음)
        _vel.x = 0; _vel.y = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        if (dist > 0.0001) _applyRotation(groupRef, _dir.x / dist, _dir.z / dist, 0.25)
        if (!hitFlashRef.current) { queueVisualState('hitFlash', true); hitFlashRef.current = true }
        return
      }
    }


    // ?? E04: ?먭굅由?媛먯뿼泥??????????????????????????????????????????????????
    if (active.ranged) {
      // 발사 게이트는 벽시계 대신 게임시간 나이(enemyAgeMsRef)를 단일 시계로 쓴다.
      // ?먰븯??嫄곕━ ?좎?: ?덈Т 媛源뚯슦硫??꾪눜, ?덈Т 硫硫??꾩쭊
      _vel.y = 0
      writeRangedEnemyVelocity(_vel, _dir.x, _dir.z, dist, active.minDist, active.preferDist, active.speed, Number(id) % 2 === 0 ? 1 : -1)
      applySpecialEnemyVelocity()
      if (_dir.length() > 0) _applyRotation(groupRef, _dir.x / _dir.length(), _dir.z / _dir.length())

      const elapsedSec = getRuntimeElapsedMs(useGameStore.getState().elapsedMs) / 1000
      // stage4는 원거리 "안전지대 소멸"이 시그니처라 보스 구간에도 E04 발사를 유지한다(bossPressure 미적용).
      // 스2/스3의 보스 구간 발사 차단은 그대로.
      const fireArgs = e04FireArgsRef.current
      fireArgs.elapsedSec = elapsedSec
      fireArgs.ageMs = enemyAgeMsRef.current
      fireArgs.activeProjectileCount = enemyProjectilePool.activeCount
      fireArgs.distanceToPlayer = dist
      fireArgs.lastFireElapsedMs = lastFireRef.current
      fireArgs.nowMs = enemyAgeMsRef.current
      fireArgs.cooldownMs = active.rangedCooldown
      fireArgs.introSec = stageCombatConfig.e04IntroSec
      fireArgs.bossPressure = currentStageId === 'stage4' ? false : (elapsedSec >= stageCombatConfig.bossPressureStartSec && elapsedSec < stageCombatConfig.bossPressureEndSec)
      const canFire = (currentStageId === 'stage2' || currentStageId === 'stage3' || currentStageId === 'stage4' || currentStageId === 'stage5') && canE04FireProjectile(fireArgs)
        // Stage 5 교무실만: 책상·사물함 등 solid 프롭이 사선을 끊으면 쏘지 않는다(lib/stageRangedBlockers.js).
        && (!isRangedPropBlockStage(currentStageId) || hasClearRangedSight(t.x, t.z, playerPos.x, playerPos.z, getStageObjectSightObstacles(currentStageId), E04_PROJECTILE_RADIUS))

      // ?ъ궗泥?諛쒖궗
      if (canFire) {
        lastFireRef.current = enemyAgeMsRef.current
        _fireDir.copy(_dir).normalize()
        // B04도 E04와 같은 fixed pool을 사용한다. 속도만 실효 스탯으로 전달한다.
        // kind는 비주얼 채널이다. B04만 당근·양파·감자·식칼을 순환시키고,
        // E04는 기본 구체(ENEMY_PROJECTILE_KIND_SPHERE)를 그대로 유지한다.
        const projectileKind = stats.chefBoss
          ? chefIngredientKindAt(chefProjectileKindRef.current++)
          : ENEMY_PROJECTILE_KIND_SPHERE
        enemyProjectilePool.spawnInto(enemyHandleScratch, _pos.x, _pos.y, _pos.z,
          _fireDir.x, _fireDir.z, active.rangedDmg, active.rangedSpeed, projectileKind)
        if (stats.chefBoss) {
          // 손 소품 미리보기(그림만): 방금 올라간 카운터를 ++ 없이 읽는다 → 다음 발사 재료와 같다.
          const nextIngredient = b04NextIngredientRef.current
          nextIngredient.kind = chefIngredientKindAt(chefProjectileKindRef.current)
          nextIngredient.fireCount = chefProjectileKindRef.current
        }
      }
      return
    }

    // ?? E05 / B01 ?뚯쭊 ?곹깭 癒몄떊 ???????????????????????????????????????????
    if (active.charger) {
      // 상태 경과는 게임시간으로만 쌓는다. pause 중에는 위 `phase !== 'playing'`에서
      // return하므로 한 ms도 누적되지 않고, 재개 뒤 남은 예고가 그대로 이어진다.
      chargeStateElapsedRef.current += frameDeltaMs

      _vel.y = 0
      if (isMatilda) {
        // 곰돌이 잠옷이 즉사를 막았으면(히트스톱이 풀린 첫 프레임) 로사리→마틸다 선의 옆으로 미끄러지듯 밀려난다.
        // 피해 없음. 미끄러지는 동안은 돌진 AI·접촉 판정을 쉬고, 끝나면 'matildaAim'으로 돌아가 평소처럼 쫓는다.
        // (2026-12-21: 예전엔 'chase'로 돌려놨는데 마틸다 분기는 'chase'를 처리하지 않아 감쇠로 멈춘 뒤 영원히 서 있었다.)
        const shove = useGameStore.getState().pajamaShove
        if (shove && shove.token !== matildaShoveTokenRef.current && (shove.matildaId == null || shove.matildaId === id)) {
          matildaShoveTokenRef.current = shove.token
          const target = resolveMatildaShoveTarget({
            matildaX: t.x, matildaZ: t.z, playerX: playerPos.x, playerZ: playerPos.z,
            bounds: stageCombatConfig.bounds, margin: Math.max(matildaHalfExtents.halfX, matildaHalfExtents.halfZ),
            distance: MATILDA_SHOVE_DISTANCE,
            isPathBlocked: (fx, fz, tx, tz) => isStageObjectSightBlocked({ x: fx, z: fz }, { x: tx, z: tz }, sightObstacles),
          })
          const seconds = MATILDA_SHOVE_MS / 1000
          matildaShoveRef.current = { remainingMs: MATILDA_SHOVE_MS, vx: (target.x - t.x) / seconds, vz: (target.z - t.z) / seconds }
          resetMatildaContactKillCountdown(matildaContactKillCountdownRef.current)
        }
        const slide = matildaShoveRef.current
        if (slide) {
          _vel.x = slide.vx
          _vel.z = slide.vz
          rb.current.setLinvel(_vel, true)
          slide.remainingMs -= frameDeltaMs
          if (slide.remainingMs <= 0) {
            matildaShoveRef.current = null
            chargeState.current = 'matildaAim'
            chargeStateElapsedRef.current = 0
            queueVisualState('animPhase', 'normal')
          }
          return
        }
        const contactArgs = matildaContactArgsRef.current
        contactArgs.enemyX = t.x
        contactArgs.enemyZ = t.z
        contactArgs.yaw = groupRef.current ? groupRef.current.rotation.y : 0
        contactArgs.playerX = playerPos.x
        contactArgs.playerZ = playerPos.z
        contactArgs.halfX = matildaHalfExtents.halfX
        contactArgs.halfZ = matildaHalfExtents.halfZ
        // 돌진 중에만 스윕 판정. 그 외 상태는 기존 점 판정 그대로다.
        let matildaBodyContact
        if (chargeState.current === 'charge') {
          contactArgs.fromX = matildaPreviousChargePosRef.current.x
          contactArgs.fromZ = matildaPreviousChargePosRef.current.z
          matildaBodyContact = isMatildaSweptBodyContact(contactArgs)
        } else {
          matildaBodyContact = isMatildaBodyContact(contactArgs)
        }
        if (advanceMatildaContactKillCountdown(matildaContactKillCountdownRef.current, matildaBodyContact, delta * 1000)) {
          // 곰돌이 잠옷이 막았으면(false) 카운트다운을 다시 걸어 다음 접촉에서 정상 즉사하게 한다.
          if (killPlayer('matilda', { matildaId: id, matildaX: t.x, matildaZ: t.z }) === false) resetMatildaContactKillCountdown(matildaContactKillCountdownRef.current)
        }

        if (chargeState.current === 'matildaAim') {
          writeMatildaDashDirection(chargeDir.current, t, _dir.x, _dir.z, stageCombatConfig.bounds)
          matildaPreviousChargePosRef.current.x = t.x
          matildaPreviousChargePosRef.current.z = t.z
          matildaChargeStallMsRef.current = 0
          matildaDashCountRef.current += 1
          chargeState.current = 'charge'
          queueVisualState('animPhase', 'charge')
          _applyRotation(groupRef, chargeDir.current.x, chargeDir.current.z, 1)
          emitSfx(MATILDA_DASH_SFX)
        } else if (chargeState.current === 'charge') {
          const cd = chargeDir.current
          const previous = matildaPreviousChargePosRef.current
          const movedAlong = (t.x - previous.x) * cd.x + (t.z - previous.z) * cd.z
          const dashSpeed = clampMatildaDashSpeedToBounds(t, cd, getMatildaDashSpeed(stats.chargeSpeed, matildaDashCountRef.current), delta, stageCombatConfig.bounds)
          const expectedMove = dashSpeed * delta
          const hitDistance = getChargeHitDistance(stats, true)
          const blockedFrame = isMatildaChargeBlockedValues(movedAlong, expectedMove, dist, hitDistance)
          matildaChargeStallMsRef.current = blockedFrame
            ? matildaChargeStallMsRef.current + delta * 1000
            : 0
          if (shouldReverseMatildaChargeOnObstacleValues(movedAlong, expectedMove, dist, hitDistance, matildaChargeStallMsRef.current)) {
            cd.multiplyScalar(-1)
            matildaChargeStallMsRef.current = 0
            emitSfx(MATILDA_DASH_REVERSE_SFX)
          }
          previous.x = t.x
          previous.z = t.z
          _vel.x = cd.x * dashSpeed
          _vel.z = cd.z * dashSpeed
          applySpecialEnemyVelocity()
          _applyRotation(groupRef, cd.x, cd.z, 1)

          if (isMatildaChargingOutward(t, cd, stageCombatConfig.bounds)) {
            chargeState.current = 'matildaLaugh'
            matildaLaughRemainingRef.current = MATILDA_LAUGH_DURATION_MS
            matildaChargeStallMsRef.current = 0
            queueVisualState('animPhase', 'stun')
            _vel.x = 0
            _vel.z = 0
            rb.current.setLinvel(_vel, true)
            emitSfx(MATILDA_LAUGH_SFX)
          }
        } else if (chargeState.current === 'matildaLaugh') {
          _vel.x = 0
          _vel.z = 0
          rb.current.setLinvel(_vel, true)
          if (dist > 0.0001) _applyRotation(groupRef, _dir.x / dist, _dir.z / dist, 0.22)
          if (matildaLaughCuePendingRef.current) {
            matildaLaughCuePendingRef.current = false
            emitSfx(MATILDA_LAUGH_SFX)
          }
          matildaLaughRemainingRef.current -= frameDeltaMs
          if (matildaLaughRemainingRef.current <= 0) {
            chargeState.current = 'matildaAim'
          }
        }
        return
      }

      if (chargeState.current === 'chase') {
        // ?쇰컲 異붽꺽
        _dir.normalize()
        _vel.x = _dir.x * stats.speed; _vel.z = _dir.z * stats.speed
        applySpecialEnemyVelocity()
        _applyRotation(groupRef, _dir.x, _dir.z)

        // 2026-12-05 필살기: 다음 돌진 대신 발동한다(HP 50% 이하 + 쿨다운). 돌진 거리 안에 들어왔을 때만.
        const specialReadyArgs = compassReadyArgsRef.current
        specialReadyArgs.hpRatio = hpRef.current / stats.hp
        specialReadyArgs.ageMs = enemyAgeMsRef.current
        specialReadyArgs.lastStartAgeMs = stats.compassCircle ? compassRef.current.lastStartAgeMs : rollCallRef.current.lastStartAgeMs
        if (dist < active.warnDist && stats.compassCircle && isB01CompassReady(specialReadyArgs)) {
          // B01 컴퍼스 원 그리기: 보스 발밑에 컴퍼스를 꽂고, 지금 플레이어 쪽 각도에서 시계 방향으로 원을 긋는다.
          const c = compassRef.current
          c.active = true
          c.x = t.x
          c.z = t.z
          c.startAngle = Math.atan2(_dir.z, _dir.x)
          c.elapsedMs = 0
          c.hit = false
          c.sweepSfx = false
          c.lastStartAgeMs = enemyAgeMsRef.current
          chargeState.current = 'compassCircle'
          chargeStateElapsedRef.current = 0
          queueVisualState('animPhase', 'compass')
          _vel.x = 0; _vel.z = 0
          rb.current.setLinvel(_vel, true)
          emitSfx(B01_COMPASS_THUNK_SFX)
          logPlaytestEvent('b01-compass-start', { bossId: id, hpRatio: specialReadyArgs.hpRatio })
        } else if (dist < active.warnDist && stats.rollCall && isB02RollCallReady(specialReadyArgs)) {
          // B02 지각생 호명: 멈춰 서서 출석부를 펼친다. 원은 호명 순간 플레이어 위치에 찍힌다.
          const r = rollCallRef.current
          r.active = true
          r.elapsedMs = 0
          r.marked = 0
          r.detonated = 0
          r.lastStartAgeMs = enemyAgeMsRef.current
          chargeState.current = 'rollCall'
          chargeStateElapsedRef.current = 0
          queueVisualState('animPhase', 'rollCall')
          _vel.x = 0; _vel.z = 0
          rb.current.setLinvel(_vel, true)
          emitSfx(B02_PAGE_FLIP_SFX)
          logPlaytestEvent('b02-roll-call-start', { bossId: id, hpRatio: specialReadyArgs.hpRatio })
        } else if (dist < active.warnDist) {
          chargeState.current = 'warn'
          chargeStateElapsedRef.current = 0
          chargeDir.current.copy(_dir)
          _applyRotation(groupRef, chargeDir.current.x, chargeDir.current.z, 0.75)
          queueVisualState('animPhase', 'warn')
          _vel.x = 0; _vel.z = 0
          rb.current.setLinvel(_vel, true)
        }

      } else if (chargeState.current === 'warn') {
        _applyRotation(groupRef, chargeDir.current.x, chargeDir.current.z, 0.45)
        if (chargeStateElapsedRef.current >= active.warnDuration) {
          chargeState.current = 'charge'
          chargeStateElapsedRef.current = 0
          queueVisualState('animPhase', 'charge')
          chargeDir.current.normalize()
          _applyRotation(groupRef, chargeDir.current.x, chargeDir.current.z, 1)
        }

      } else if (chargeState.current === 'charge') {
        const cd = chargeDir.current
        _vel.x = cd.x * active.chargeSpeed; _vel.z = cd.z * active.chargeSpeed
        applySpecialEnemyVelocity()
        _applyRotation(groupRef, cd.x, cd.z, 1)

        // isMatilda는 이 지점에 도달할 때 항상 false다(위 isMatilda 분기가 851행에서 return하므로) —
        // 그래도 브리프대로 안전하게 분기해 마틸다 경로가 재구성되어도 박스 판정을 쓰게 한다.
        let hitPlayer
        if (isMatilda) {
          const contactArgs = matildaContactArgsRef.current
          contactArgs.enemyX = t.x
          contactArgs.enemyZ = t.z
          contactArgs.yaw = groupRef.current ? groupRef.current.rotation.y : 0
          contactArgs.playerX = playerPos.x
          contactArgs.playerZ = playerPos.z
          contactArgs.halfX = matildaHalfExtents.halfX
          contactArgs.halfZ = matildaHalfExtents.halfZ
          hitPlayer = isMatildaBodyContact(contactArgs)
        } else {
          hitPlayer = dist < getChargeHitDistance(stats, false)
        }
        const chargeExpired = chargeStateElapsedRef.current > (active.chargeDuration ?? 1200)
        if (hitPlayer || chargeExpired) {
          if (hitPlayer) damagePlayer(stats.damage, ZOMBIE_CONTACT_DAMAGE)
          chargeState.current = stats.whistleDodgeball ? 'whistleDodgeball' : stats.panFlip ? 'panWindup' : stats.mathTeacherSpecial ? 'mathSwingWindup' : stats.attendanceBookSlam ? 'attendanceSlam' : 'stun'
          chargeStateElapsedRef.current = 0
          queueVisualState('animPhase', stats.whistleDodgeball ? 'whistle' : stats.panFlip ? 'panFlip' : stats.mathTeacherSpecial || stats.attendanceBookSlam ? 'special' : 'stun')
          // 필살기 조준은 전부 이 순간(돌진했던 정면)으로 고정한다 — 등 뒤 안전지대가 시전 내내 유지된다.
          const lockedYaw = Math.atan2(chargeDir.current.x, chargeDir.current.z)
          if (stats.mathTeacherSpecial) {
            const log = mathStartLogRef.current
            log.bossId = id
            log.trigger = hitPlayer ? 'charge-hit' : 'charge-timeout'
            logPlaytestEvent('b01-math-special-start', log)
            const fan = mathSwingFanRef.current
            fan.active = true
            fan.x = t.x
            fan.z = t.z
            fan.yaw = lockedYaw
            fan.progress = 0
            fan.impactAgeMs = Infinity
            emitSfx(B01_CHALK_SCREECH_SFX)
          }
          if (stats.attendanceBookSlam) {
            // 내려찍는 자리는 돌진했던 정면에 고정한다 — 3타 내내 플레이어를 다시 조준하지 않아 등 뒤가 안전지대로 남는다.
            const slam = attendanceSlamRef.current
            getAttendanceSlamCenter({ originX: t.x, originZ: t.z, yaw: lockedYaw, out: slam })
            slam.active = true
            slam.elapsedMs = 0
            slam.slamsDone = 0
            emitSfx(B02_PAGE_FLIP_SFX)
          }
          if (stats.whistleDodgeball) {
            const d = dodgeRef.current
            d.active = true
            d.x = t.x
            d.z = t.z
            d.yaw = lockedYaw
            d.elapsedMs = 0
            d.thrown = false
            d.hit[0] = false; d.hit[1] = false; d.hit[2] = false
            emitSfx(B03_WHISTLE_SFX)
          }
          if (stats.panFlip) {
            const fan = panFanRef.current
            fan.active = true
            fan.x = t.x
            fan.z = t.z
            fan.yaw = lockedYaw
            fan.progress = 0
            fan.impactAgeMs = Infinity
            emitSfx(B04_PAN_SIZZLE_SFX)
          }
          _vel.x = 0; _vel.z = 0
          rb.current.setLinvel(_vel, true)
        }

      } else if (chargeState.current === 'compassCircle') {
        // B01 컴퍼스 원 그리기: 그리기 1000ms → 쓸기 800ms(띠 안에서 다리에 닿으면 18%) → 바닥에 박혀 1200ms.
        _vel.x = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        const c = compassRef.current
        const prevSweep = getB01CompassPhase(c.elapsedMs).sweepProgress
        c.elapsedMs = chargeStateElapsedRef.current
        const phaseNow = getB01CompassPhase(c.elapsedMs)
        if (phaseNow.stage !== 'draw' && !c.sweepSfx) {
          c.sweepSfx = true
          emitSfx(B01_COMPASS_SWEEP_SFX)
        }
        if (!c.hit && phaseNow.sweepProgress > prevSweep) {
          const hitArgs = compassHitArgsRef.current
          hitArgs.centerX = c.x
          hitArgs.centerZ = c.z
          hitArgs.startAngle = c.startAngle
          hitArgs.fromProgress = prevSweep
          hitArgs.toProgress = phaseNow.sweepProgress
          hitArgs.targetX = playerPos.x
          hitArgs.targetZ = playerPos.z
          if (didB01CompassSweepHit(hitArgs)) {
            c.hit = true
            const store = useGameStore.getState()
            store.damagePlayer(getB01CompassPlayerDamage(store.player.hp), BOSS_SPECIAL_DAMAGE)
          }
        }
        if (phaseNow.stage === 'stuck' && prevSweep < 1) {
          // 쓸기가 끝난 프레임: 컴퍼스가 바닥에 박힌다(공략 구간 시작).
          emitSfx(B01_COMPASS_THUNK_SFX)
          queueVisualState('animPhase', 'stun')
        }
        if (phaseNow.stage === 'done') {
          c.active = false
          chargeState.current = 'chase'
          chargeStateElapsedRef.current = 0
          queueVisualState('animPhase', 'normal')
        }

      } else if (chargeState.current === 'rollCall') {
        // B02 지각생 호명: 0.5초 간격 3번, 그 순간 플레이어 위치에 원. 원마다 1000ms 뒤 분필이 떨어져 10%.
        _vel.x = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        if (dist > 0.0001) _applyRotation(groupRef, _dir.x / dist, _dir.z / dist, 0.22)
        const r = rollCallRef.current
        r.elapsedMs = chargeStateElapsedRef.current
        while (r.marked < B02_ROLL_CALL_MARK_COUNT && r.elapsedMs >= getB02RollCallMarkMs(r.marked)) {
          const mark = r.marks[r.marked]
          mark.x = playerPos.x
          mark.z = playerPos.z
          r.marked += 1
          emitSfx(B02_ROLL_CALL_BEEP_SFX)
        }
        while (r.detonated < r.marked && r.elapsedMs >= getB02RollCallDetonateMs(r.detonated)) {
          const zone = rollCallZoneArgsRef.current
          zone.markX = r.marks[r.detonated].x
          zone.markZ = r.marks[r.detonated].z
          zone.targetX = playerPos.x
          zone.targetZ = playerPos.z
          if (isInB02RollCallMark(zone)) {
            const store = useGameStore.getState()
            store.damagePlayer(getB02RollCallPlayerDamage(store.player.hp), BOSS_SPECIAL_DAMAGE)
          }
          r.detonated += 1
        }
        if (r.elapsedMs >= B02_ROLL_CALL_TOTAL_MS) {
          r.active = false
          chargeState.current = 'chase'
          chargeStateElapsedRef.current = 0
          queueVisualState('animPhase', 'normal')
        }

      } else if (chargeState.current === 'whistleDodgeball') {
        // B03 호루라기 피구공: 예고 900ms → 3갈래 동시 투척(공마다 12%) → 1000ms 숨 고르기 → 추격.
        _vel.x = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        _applyRotation(groupRef, chargeDir.current.x, chargeDir.current.z, 1)
        const d = dodgeRef.current
        const prevMs = d.elapsedMs
        d.elapsedMs = chargeStateElapsedRef.current
        if (!d.thrown && d.elapsedMs >= B03_DODGEBALL_TELEGRAPH_MS) {
          d.thrown = true
          emitSfx(B03_DODGEBALL_THROW_SFX)
        }
        const toDist = getB03DodgeballDistance(d.elapsedMs)
        if (toDist != null) {
          const fromDist = getB03DodgeballDistance(prevMs) ?? B03_DODGEBALL_START_DISTANCE
          const hitArgs = dodgeHitArgsRef.current
          hitArgs.originX = d.x
          hitArgs.originZ = d.z
          hitArgs.fromDist = fromDist
          hitArgs.toDist = toDist
          hitArgs.targetX = playerPos.x
          hitArgs.targetZ = playerPos.z
          for (let i = 0; i < B03_DODGEBALL_COUNT; i += 1) {
            if (d.hit[i]) continue
            const laneDir = getB03DodgeballLaneDir(d.yaw, i, dodgeLaneDirRef.current)
            hitArgs.dirX = laneDir.x
            hitArgs.dirZ = laneDir.z
            if (didB03DodgeballHit(hitArgs)) {
              d.hit[i] = true
              const store = useGameStore.getState()
              store.damagePlayer(getB03DodgeballPlayerDamage(store.player.hp), BOSS_SPECIAL_DAMAGE)
            }
          }
        }
        if (d.elapsedMs >= B03_DODGEBALL_TOTAL_MS) {
          d.active = false
          chargeState.current = 'chase'
          chargeStateElapsedRef.current = 0
          queueVisualState('animPhase', 'normal')
        }

      } else if (chargeState.current === 'panWindup') {
        // B04 프라이팬 뒤집기: 600ms 머리 위로 → 정면 90° 부채꼴(r 2.2) 22% → 달걀 4개 웅덩이.
        _vel.x = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        _applyRotation(groupRef, chargeDir.current.x, chargeDir.current.z, 1)
        const fan = panFanRef.current
        fan.progress = chargeStateElapsedRef.current / B04_PAN_WINDUP_MS
        if (chargeStateElapsedRef.current >= B04_PAN_WINDUP_MS) {
          const fanArgs = panFanArgsRef.current
          fanArgs.yaw = fan.yaw
          fanArgs.originX = fan.x
          fanArgs.originZ = fan.z
          fanArgs.targetX = playerPos.x
          fanArgs.targetZ = playerPos.z
          if (isInB04PanFan(fanArgs)) {
            const store = useGameStore.getState()
            store.damagePlayer(getB04PanPlayerDamage(store.player.hp), BOSS_SPECIAL_DAMAGE)
          }
          emitSfx(B04_PAN_BANG_SFX)
          const eggArgs = panEggArgsRef.current
          eggArgs.originX = fan.x
          eggArgs.originZ = fan.z
          eggArgs.yaw = fan.yaw
          eggArgs.halfX = stageCombatConfig.bounds.halfX
          eggArgs.halfZ = stageCombatConfig.bounds.halfZ
          eggArgs.out = panEggsRef.current.eggs
          getB04PanEggTargets(eggArgs)
          panEggsRef.current.eggsActive = true
          panEggsRef.current.eggsElapsedMs = 0
          fan.progress = 1
          fan.impactAgeMs = 0
          chargeState.current = 'panRecover'
          chargeStateElapsedRef.current = 0
        }

      } else if (chargeState.current === 'panRecover') {
        _vel.x = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        panFanRef.current.impactAgeMs = chargeStateElapsedRef.current
        if (chargeStateElapsedRef.current >= B04_PAN_RECOVERY_MS) {
          panFanRef.current.active = false
          chargeState.current = 'stun'
          chargeStateElapsedRef.current = 0
          queueVisualState('animPhase', 'stun')
        }

      } else if (chargeState.current === 'mathSwingWindup') {
        _vel.x = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        // 돌진했던 전방(chargeDir)을 그대로 바라본 채 휘두른다. 플레이어 재조준 금지 —
        // 등 뒤로 돌아 들어온 플레이어를 따라 돌면 부채꼴 안전지대가 사라진다.
        _applyRotation(groupRef, chargeDir.current.x, chargeDir.current.z, 1)
        mathSwingFanRef.current.progress = chargeStateElapsedRef.current / MATH_TEACHER_SWING_WINDUP_MS
        if (chargeStateElapsedRef.current >= MATH_TEACHER_SWING_WINDUP_MS) {
          // 히트박스는 실제 렌더 yaw를 쓴다(비주얼과 어긋나면 안 된다). 그룹이 아직 없으면 돌진 방향으로 폴백.
          const swingYaw = groupRef.current
            ? groupRef.current.rotation.y
            : Math.atan2(chargeDir.current.x, chargeDir.current.z)
          const swingArgs = mathSwingArgsRef.current
          swingArgs.bossId = id
          swingArgs.origin.x = t.x
          swingArgs.origin.z = t.z
          swingArgs.yaw = swingYaw
          const pushedZombies = applyMathTeacherSwing(swingArgs)
          let playerDamage = 0
          const arcArgs = mathSwingArcArgsRef.current
          arcArgs.yaw = swingYaw
          arcArgs.originX = t.x
          arcArgs.originZ = t.z
          arcArgs.targetX = playerPos.x
          arcArgs.targetZ = playerPos.z
          arcArgs.radius = MATH_TEACHER_SWING_RADIUS
          if (isInMathTeacherSwingArc(arcArgs)) {
            const store = useGameStore.getState()
            playerDamage = getMathTeacherPlayerDamage(store.player.hp)
            store.damagePlayer(playerDamage, ZOMBIE_CONTACT_DAMAGE_IGNORE_INVULNERABILITY)
          }
          const log = mathImpactLogRef.current
          log.bossId = id
          log.pushedZombies = pushedZombies
          log.playerHit = playerDamage > 0
          log.playerDamage = playerDamage
          log.playerHpAfter = useGameStore.getState().player.hp
          logPlaytestEvent('b01-math-special-impact', log)
          // 바닥 부채꼴을 실제 판정 yaw에 맞춰 두고 타격 번쩍임을 시작한다.
          const fan = mathSwingFanRef.current
          fan.yaw = swingYaw
          fan.progress = 1
          fan.impactAgeMs = 0
          emitSfx(B01_RULER_WHACK_SFX)
          chargeState.current = 'mathSwingRecover'
          chargeStateElapsedRef.current = 0
        }

      } else if (chargeState.current === 'mathSwingRecover') {
        _vel.x = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        mathSwingFanRef.current.impactAgeMs = chargeStateElapsedRef.current
        if (chargeStateElapsedRef.current >= MATH_TEACHER_SWING_RECOVERY_MS) {
          mathSwingFanRef.current.active = false
          chargeState.current = 'stun'
          chargeStateElapsedRef.current = 0
          queueVisualState('animPhase', 'stun')
          const log = mathEndLogRef.current
          log.bossId = id
          logPlaytestEvent('b01-math-special-end', log)
        }

      } else if (chargeState.current === 'attendanceSlam') {
        _vel.x = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        // 돌진 방향을 그대로 바라본다. 플레이어 재조준 금지(등 뒤 안전지대 유지).
        _applyRotation(groupRef, chargeDir.current.x, chargeDir.current.z, 1)
        const slam = attendanceSlamRef.current
        slam.elapsedMs = chargeStateElapsedRef.current
        while (slam.slamsDone < ATTENDANCE_SLAM_COUNT && slam.elapsedMs >= getAttendanceSlamImpactMs(slam.slamsDone)) {
          const zone = attendanceSlamZoneArgsRef.current
          zone.centerX = slam.x
          zone.centerZ = slam.z
          zone.targetX = playerPos.x
          zone.targetZ = playerPos.z
          let playerDamage = 0
          if (isInAttendanceSlamZone(zone)) {
            const store = useGameStore.getState()
            playerDamage = getAttendanceSlamPlayerDamage(store.player.hp)
            store.damagePlayer(playerDamage, ZOMBIE_CONTACT_DAMAGE_IGNORE_INVULNERABILITY)
          }
          slam.slamsDone += 1
          // 착지마다 쾅(3타는 더 무겁게), 다음 타를 위해 다시 들어 올릴 때 펄럭.
          emitSfx(slam.slamsDone >= ATTENDANCE_SLAM_COUNT ? B02_BOOK_SLAM_HEAVY_SFX : B02_BOOK_SLAM_SFX)
          if (slam.slamsDone < ATTENDANCE_SLAM_COUNT) emitSfx(B02_PAGE_FLIP_SFX)
          const log = attendanceSlamLogRef.current
          log.bossId = id
          log.slam = slam.slamsDone
          log.playerHit = playerDamage > 0
          log.playerDamage = playerDamage
          log.playerHpAfter = useGameStore.getState().player.hp
          logPlaytestEvent('b02-attendance-slam-impact', log)
        }
        if (slam.elapsedMs >= ATTENDANCE_SLAM_TOTAL_MS) {
          slam.active = false
          chargeState.current = 'stun'
          chargeStateElapsedRef.current = 0
          queueVisualState('animPhase', 'stun')
        }

      } else if (chargeState.current === 'stun') {
        _vel.x = 0; _vel.z = 0
        rb.current.setLinvel(_vel, true)
        if (dist > 0.0001) _applyRotation(groupRef, _dir.x / dist, _dir.z / dist, 0.22)
        if (chargeStateElapsedRef.current >= active.stunDuration) {
          chargeState.current = 'chase'
          queueVisualState('animPhase', 'normal')
        }
      }
      return
    }

    // ?? 湲곕낯 異붽꺽 (E01, E02, E03, E06) ????????????????????????????????????
    _vel.y = 0
    if (dist < stats.contactDist * ENEMY_SIZE_MULTIPLIER) {
      if (contactDamageCooldownRef.current <= 0) {
        contactDamageCooldownRef.current = 500
        damagePlayer(stats.damage, ZOMBIE_CONTACT_DAMAGE)
      }
      _vel.x = 0; _vel.z = 0
      rb.current.setLinvel(_vel, true)
    } else {
      _dir.normalize()
      _vel.x = _dir.x * stats.speed; _vel.z = _dir.z * stats.speed
      rb.current.setLinvel(_vel, true)
      _applyRotation(groupRef, _dir.x, _dir.z)
    }


  })

  if (dead.current) return null

  return (
    <>
      <SpawnSmokeEffect position={spawnPos} visualScale={cs * 0.333} />
      {spawnRevealed && (
        <RigidBody
          ref={rb}
          type="dynamic"
          position={spawnPos}
          lockRotations
          linearDamping={8}
          colliders={false}
        >
          <CuboidCollider args={colArgs} sensor={isMatilda} friction={SPECIAL_ENEMY_COLLIDER_FRICTION} frictionCombineRule={SPECIAL_ENEMY_FRICTION_COMBINE_RULE} />
          {/* 보스 공격 소품(손): Provider 값이 있는 게임 보스만 ZombieMesh가 B0xHeldProps를 마운트한다(마틸다·일반 좀비는 null). */}
          <BossPropRefsContext.Provider value={isMatilda ? null : bossPropRefs}>
          <EnemyVisual groupRef={groupRef} type={type} animPhase={animPhase} hitFlash={flashSignal} hpRef={hpRef} maxHp={stats.hp} isMatilda={isMatilda} scale={stats.scale} isChefPhase2={isChefPhase2} attackStateRef={expansionAttackRef} />
          </BossPropRefsContext.Provider>
        </RigidBody>
      )}
      {stats.attendanceBookSlam && <B02AttendanceSlamTelegraph slamRef={attendanceSlamRef} />}
      {stats.mathTeacherSpecial && <BossFanTelegraph fanRef={mathSwingFanRef} radius={MATH_TEACHER_SWING_RADIUS} halfAngleRad={MATH_TEACHER_SWING_ARC_HALF_RAD} name="B01 삼각자 부채꼴 경고" />}
      {stats.compassCircle && <B01CompassVisual compassRef={compassRef} />}
      {stats.rollCall && <B02RollCallVisual rollRef={rollCallRef} />}
      {stats.whistleDodgeball && <B03DodgeballVisual dodgeRef={dodgeRef} />}
      {stats.panFlip && <BossFanTelegraph fanRef={panFanRef} radius={B04_PAN_RADIUS} halfAngleRad={B04_PAN_FAN_HALF_RAD} name="B04 프라이팬 부채꼴 경고" />}
      {stats.panFlip && <B04PanEggsVisual panRef={panEggsRef} />}
      {stats.soupChain && <B04SoupChainVisual chainRef={soupChainRef} />}
      {/* 보스 기술 그림은 보스 타입으로만 붙는다(스테이지 id 없음). 기술이 안 돌면(phase idle) 아무것도 그리지 않는다. */}
      {type === 'B02' && (
        <B02CorridorBlockadeVisual
          phase={b02BlockadeVisual.phase}
          lineZs={b02BlockadeVisual.lineZs}
          halfX={stageCombatConfig.bounds.halfX}
        />
      )}
      {type === 'B03' && (
        <B03ShuttleRunVisual
          phase={b03ShuttleVisual.phase}
          passIndex={b03ShuttleVisual.passIndex}
          laneZ={b03ShuttleVisual.laneZ}
          startX={b03ShuttleVisual.startX}
          endX={b03ShuttleVisual.endX}
          stateRef={b03ShuttleRef}
        />
      )}
      {type === 'B04' && (
        <B04SoupBlastVisual
          phase={b04SoupBlastVisual.phase}
          circles={b04SoupBlastVisual.circles}
          stateRef={b04SoupBlastRef}
        />
      )}
      {/* 2026-12-13 보스 공격 소품(월드) — components/bossProps/B0xProps.jsx. 그림만, 위 바닥 표시와 같은 ref를 읽는다. */}
      {type === 'B01' && !isMatilda && <B01WorldProps refs={bossPropRefs} stageId={currentStageId} />}
      {type === 'B02' && <B02WorldProps refs={bossPropRefs} blockade={b02BlockadeVisual} bounds={stageCombatConfig.bounds} stageId={currentStageId} />}
      {type === 'B03' && <B03WorldProps refs={bossPropRefs} shuttle={b03ShuttleVisual} bounds={stageCombatConfig.bounds} stageId={currentStageId} />}
      {type === 'B04' && <B04WorldProps refs={bossPropRefs} soupBlast={b04SoupBlastVisual} stageId={currentStageId} />}

    </>
  )
}

// opt #5 (2026-12-20): Enemies re-renders (new specials, coins, collapses) skip live enemies; props are stable per enemy.
export default memo(Enemy)
