import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import { MAX_OWNED_WEAPONS, UPGRADE_EFFECTS, applyChibikoAllWeaponBoost, applyUpgradeWithChibikoBoost, canDiscardForUpgrade, isUpgradeAvailable, removeChibikoAllWeaponBoost } from '../lib/upgrades.js'
import { resetRuntimeRefs, playerPos } from '../lib/refs.js'
import { getPlayerStartPosition } from '../lib/playerStartPosition.js'
import { t } from '../lib/i18n.js'
import { getAllLevels, purchase as purchasePassiveStorage, resetAllLevels as resetPassiveStorage } from '../lib/passiveUpgrades.js'
import { getPassiveEffect } from '../lib/passiveCatalog.js'
import {
  applyWeaponPermanentUpgradesToBaseWeapon,
  getChibikoAllWeaponBoost,
  purchaseWeaponPermanentUpgrade as purchaseWeaponPermanentUpgradeStorage,
} from '../lib/weaponPermanentUpgrades.js'
import {
  applyBossPassiveDamageToBaseWeapon,
  getBossPassiveItemIdForBoss,
  normalizeBossPassiveUnlocks,
  unlockBossPassiveItem,
} from '../lib/bossPassiveItems.js'
import { setMagnetMultiplier } from '../lib/pickup.js'
import { setCriticalDamageBonus } from '../lib/criticalHits.js'
import { getHanakoCritDamageBonus } from '../lib/hanako.js'
import {
  incrementRecord as incrementPlayerRecord,
  setBestIfHigher as setBestPlayerRecord,
  load as loadPlayerRecords,
} from '../lib/playerRecords.js'
import { evaluateUnlocks, isStarter, WEAPON_CATALOG } from '../lib/weaponCatalog.js'
import { getAllUnlocked, setUnlocked as setWeaponUnlocked } from '../lib/weaponUnlocks.js'
import { DEFAULT_OUTFIT_ID, ENEMY_PROJECTILE_DAMAGE_MULTIPLIER, ENEMY_PROJECTILE_DAMAGE_SOURCE, ZOMBIE_CONTACT_DAMAGE_MULTIPLIER, ZOMBIE_CONTACT_DAMAGE_SOURCE, applyOutfitDamageTaken, applyOutfitXpCarry, getOutfitStats } from '../lib/outfitCatalog.js'
import { grantOutfitUnlocksFromRecords, resolveRunOutfitId, syncOutfitUnlocksFromRecords } from '../lib/outfitUnlocks.js'
import { DEFAULT_STAGE_ID, getClearContinuationStageId, getNextStageId, getStageConfig, isStageUnlocked, isStageVisible } from '../lib/stageConfig.js'
import { getBossSpawnSec } from '../lib/burstEvents.js'
import { accrueXp } from '../lib/stageXpBonus.js'
import { vibrateFeedback } from '../lib/titleSettings.js'
import {
  claimFirebaseMissionReward,
  consumeFirebaseProgressSaveWarning,
  getFirebaseProgressRuntimeSnapshot,
  isFirebaseProgressConfigured,
  isFirebaseProgressHydrated,
  readFirebaseMissionProgress,
  recordPlayActivity,
  requestCloudProgressSave,
  commitFirebaseStageResult,
  recordFirebaseProgressPurchase,
  flushCloudProgressBeforeSignOut,
  hydrateCloudProgress,
  saveFirebaseMissionProgress,
  updateFirebaseMissionProgress,
  readFirebasePlayerProgress,
  updateFirebasePlayerProgress,
} from '../lib/firebaseProgress.js'
import {
  createMissionProgressState,
  reconcileMissionProgress,
  reduceMissionEvent,
  getCounterChanges,
} from '../lib/missionProgress.js'
import { getApprovedMissionRewardAllowlist, MISSION_BY_ID } from '../lib/missionCatalog.js'
import {
  addStageSlotGoldSpent,
  addStageSlotMissionChanges,
  closeLiveStageSlot,
  getLiveStageSlot,
  noteStageSlotBossPassive,
  openStageSlot,
  setStageSlotTotals,
  toStageRunKey,
} from '../lib/stageSlot.js'
import { submitRun, describeSubmission, prepareRankingSubmission, retryPendingRankings } from '../lib/firebaseRanking.js'
import { getRankingUser } from '../lib/guestRankingIdentity.js'
import { isProjectMaster } from '../lib/projectAdmin.js'
import { useAuthStore } from './useAuthStore.js'
import { trackEvent } from '../lib/analytics.js'
import { DEFAULT_PLAYER_OUTFIT, isPlayerOutfitId } from '../lib/playerOutfitIds.js'
import { getStageVendingItem, getStageVendingPlacement, getStageVendingRemainingPurchases, isWithinStageVendingRange } from '../lib/stageVending.js'
import {
  SHOP_CARD_INPUT_GUARD_MS,
  SHOP_EFFECT_KINDS,
  SHOP_PURCHASE_DOUBLE_TAP_MS,
  emitShopTextbookDrops,
  evaluateShopOpen,
  evaluateShopPurchase,
  findSellerInRange,
  findShopSellerByStallId,
  getFlashSaleAt,
  getSellerShopItem,
  getStageShopItem,
  getStageShopSeller,
  hasShopTextbookDropListener,
  hasStageShops,
  isSellerClosed,
  isShopShutterDown,
} from '../lib/stageShops.js'
import { setSaleCrowdShopResolver } from '../lib/expansionSpawns.js'
import { BUFF_STATS, EMPTY_BUFFS, applyBuffPurchase, getActiveBuffSummary, getBuffValue, setRuntimePlayerBuffs } from '../lib/playerBuffs.js'
import { cueBuffEndingWarnings } from '../lib/stageShopSfx.js'
// 마을 해변 바이크 구간: 컷 뒤 결과창으로 돌아오는 구간인가(finalizeDeferredStageResult). 위 줄과 따로 둔 import.
import { racerLegReturnsToResult } from '../lib/slteraRacerBonus.js'
import { getBossKillBonusFromStageScore, getEscapeBonus, getRankingBaseScore, getRankingScorePolicy } from '../lib/rankingScorePolicy.js'
import { getSlteraRacerBonus, isRacerLegStage } from '../lib/slteraRacerBonus.js'
import { BUS_RAMPAGE, BUS_RAMPAGE_STAGE_ID, clampRampageKillCount } from '../lib/busRampage.js'
import { logDamageTaken } from '../lib/playtestLogger.js'
import { emitSfx } from '../lib/sfxEvents.js'
import { emitDamageNumber, DAMAGE_NUMBER_COLORS } from '../lib/damageNumbers.js'
import { INUCON_RESPAWN_MS, resolveInucon } from '../lib/inucon.js'
import { triggerInuconGuard } from '../lib/inuconGuard.js'
import { PAJAMA_GUARD_KILL_SOURCE, PAJAMA_GUARD_MS, PAJAMA_HITSTOP_MS, PAJAMA_HITSTOP_PAUSE_SOURCE, triggerPajamaGuard } from '../lib/pajamaGuard.js'
import {
  advanceRuntimeTime,
  getRuntimeElapsedMs,
  isRuntimeTimePublishDue,
  markRuntimeTimePublished,
  setRuntimeElapsedMs,
} from '../lib/gameRuntimeTime.js'
import { createStageQuestProgress, getQuestDefinition } from '../lib/quests.js'
import { XP_TO_NEXT_START, nextXpThreshold } from '../lib/xpCurve.js'
import { addGuestSessionButtons, clampRunButtons } from '../lib/buttonCurrency.js'
import { getStageObjectPlacements } from '../components/StageObjects/stageObjectPlacements.js'
import { isQaSandboxAllowed, isQaSandboxStageId, setQaSandboxRunActive } from '../lib/qaSandbox.js'
import { isTestSession } from '../lib/testSession.js'

const FOLLOWUP_GUARANTEED_UPGRADE_BY_PREREQUISITE = Object.freeze({
  chibiko: 'acquireHanako',
  boxCutter: 'acquireBikittyCutter',
})

const MAX_MISSION_KILL_KEYS = 512
// Ranking policy (Terry 2026-10-28): the score accumulates locally while the run is played and the
// ranking is written ONCE per run, when the run ends (death, final clear, quit/leave to lobby, or a
// new run replacing an unfinished one). Continuing to the next stage is the same run; every stage it
// passed through keeps its own stage-board entry, but all of them go out in one batched update.
// The only other write is a real page unload (pagehide) before the run ended.

// GA4 run lifecycle (lib/analytics.js). Same run boundary as the ranking write: run_start when a
// new run starts (not on a stage continuation), run_end exactly once when that run ends.
// No PII — never uid/email/displayName.
let analyticsRun = null
const ANALYTICS_RESULT_BY_PHASE = { gameover: 'dead', cleared: 'escaped', quit: 'quit' }

// outfit_id: the outfit whose abilities this run actually uses (state.runOutfitId, fixed at run start).
// Anything else reads as 'default' — that is what a run without an outfit ability plays as.
const readAnalyticsOutfitId = (state) => (isPlayerOutfitId(state?.runOutfitId) ? state.runOutfitId : DEFAULT_PLAYER_OUTFIT)

function trackRunStart(stageId, state) {
  analyticsRun = { ended: false }
  trackEvent('run_start', { stage_id: stageId, mode: useAuthStore.getState().user?.uid ? 'google' : 'guest', outfit_id: readAnalyticsOutfitId(state) })
}

function trackRunEnd(state, runs, endPhase) {
  if (!analyticsRun || analyticsRun.ended || runs.length === 0) return
  analyticsRun.ended = true
  const last = runs[runs.length - 1]
  trackEvent('run_end', {
    stage_id: last.stageId,
    result: ANALYTICS_RESULT_BY_PHASE[endPhase ?? state.phase] ?? 'quit',
    score: Math.max(...runs.map(stage => stage.score)),
    duration_sec: Math.floor(floorNonNegativeMs(last.globalTimeMs ?? last.timeMs) / 1000),
    level: state.player?.level ?? 1,
    outfit_id: readAnalyticsOutfitId(state),
  })
}

// 판 도중 기록(Terry 2026-11-19): 처치·골드·레벨업·생존·보스·미션 카운터는 메모리의 숫자로만 쌓이고,
// 로그인 계정이면 지금 스테이지 하나 분량만 기기 칸(lib/stageSlot.js)에 비춰 둔다. 클라우드 쓰기는
// 스테이지가 끝날 때(클리어·사망·포기·로비 복귀·재시작) 한 번뿐이다. 게스트는 칸을 열지 않는다.
function isLiveStageSlotFor(state) {
  const slot = getLiveStageSlot()
  return !!slot && slot.runKey === toStageRunKey(state.progressRunId) && slot.uid === useAuthStore.getState().user?.uid
}

// ── 스8 상점(lib/stageShops.js) 판 메모리 ─────────────────────────────────────────────────────────────
// 저장 규칙(Terry "저장 바꾸기 전에 묻기"): 상점은 새 저장 키도 새 저장 시점도 만들지 않는다. 사는 순간은 자판기와 똑같이
// goldTotal(메모리)에서 빼고 addStageSlotGoldSpent(값)만 부른다 — 판 끝 결과 쓰기 한 번에 netGold = gold − goldSpent로 접힌다.
// 구매 기록·버프·부서진 노점 목록은 판 메모리에만 있고, 판 끝·새 판·스테이지 이동에서 비운다.
const EMPTY_SHOP_LIST = Object.freeze([])
const EMPTY_SHOP_MAP = Object.freeze({})
const SHOP_RUN_STATE_CLEARED = Object.freeze({
  openShopId: null,
  shopPurchases: EMPTY_SHOP_LIST,
  stallIdsBoughtFrom: EMPTY_SHOP_LIST,
  brokenStallIds: EMPTY_SHOP_LIST,
  brokenStallAtMs: EMPTY_SHOP_MAP,
  ragingVendorStallIds: EMPTY_SHOP_LIST,
})
// 실시간(ms) — 게임이 멈춘 상점 카드 안의 누름 판정용(게임 시계는 카드 동안 멈춰 있다).
let shopOpenedAtRealMs = -Infinity
let lastShopPurchaseRealMs = -Infinity
// 재생 버프의 소수 HP 이월(0.5 HP 단위로 회복한다).
let buffRegenCarryHp = 0
const BUFF_REGEN_APPLY_STEP_HP = 0.5

function realNowMs() {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
}

function resetShopRuntimeTimers() {
  shopOpenedAtRealMs = -Infinity
  lastShopPurchaseRealMs = -Infinity
  buffRegenCarryHp = 0
}

// 자판기(purchaseStageVendingItem)와 같은 로그인 판정: 진행도 수화 + 같은 계정 + 이번 판의 기기 칸.
// QA 샌드박스 판은 자판기처럼 로그인·지출 기록 없이 화면 속에서만 산다.
function canSpendAccountGoldInRun(state) {
  if (state.qaSandboxRun === true) return true
  if (!isFirebaseProgressHydrated()) return false
  const progressUid = getFirebaseProgressRuntimeSnapshot().uid
  const authUid = useAuthStore.getState().user?.uid
  return !!authUid && authUid === progressUid && isLiveStageSlotFor(state)
}

function shopContextFor(state) {
  return {
    elapsedSec: getRuntimeElapsedMs(state.elapsedMs) / 1000,
    playerPosition: playerPos,
    signedIn: canSpendAccountGoldInRun(state),
  }
}

function computeStageTotals(state, stageId, phaseName) {
  const stage = getStageConfig(stageId)
  const survivalSeconds = Math.floor(getRuntimeElapsedMs(state.elapsedMs) / 1000)
  return {
    records: {
      totalRuns: 1,
      totalKills: state.runKills,
      totalGold: state.goldSession,
      totalLevelUps: state.runLevelUps,
      bossKills: state.runBossKills ?? 0,
      totalSurvivalSeconds: survivalSeconds,
      [stage.clearRecordKey]: phaseName === 'cleared' ? 1 : 0,
      [`${stageId}BossDefeats`]: state.bossDefeated ? 1 : 0,
      stage1Survival180Runs: stageId === 'stage1' && getRuntimeElapsedMs(state.elapsedMs) >= 180000 ? 1 : 0,
    },
    best: { bestSurvivalSeconds: survivalSeconds, [stage.bestRecordKey]: survivalSeconds },
    gold: state.goldSession,
    // 의상 화폐 단추: 판 끝 결과 쓰기에 한 번 실린다(buttonCurrency.js).
    buttons: state.runButtons ?? 0,
  }
}

// Gold earned minus gold spent in the stage still being played (not yet in the account total).
function liveStageGoldNet(state) {
  const slot = getLiveStageSlot()
  return isLiveStageSlotFor(state) ? (state.goldSession ?? 0) - slot.goldSpent : 0
}

// The stage's single result write. The record is folded into progress in memory right away; the
// device copy is deleted once the cloud write is acknowledged (or recovered at the next sign-in).
function endStage(state, phaseName) {
  // QA 샌드박스 런은 스테이지 결과 칸을 열지 않으므로 접어 쓸 결과도 없다(lib/qaSandbox.js).
  if (state.qaSandboxRun) return false
  if (!isLiveStageSlotFor(state)) return false
  const slot = getLiveStageSlot()
  setStageSlotTotals(computeStageTotals(state, slot.stageId, phaseName))
  const closed = closeLiveStageSlot(slot.runKey)
  if (!closed || !isFirebaseProgressHydrated({ uid: closed.uid })) {
    useGameStore.setState({ progressSaveWarning: 'save-failed' })
    return false
  }
  void commitFirebaseStageResult(closed, { uid: closed.uid })
  const missions = readFirebaseMissionProgress()
  if (missions.ok) {
    useGameStore.setState({ missionProgress: reconcileMissionProgress(missions.missions) })
  }
  return true
}

function floorNonNegativeMs(value) {
  const ms = Number(value)
  return Number.isFinite(ms) && ms > 0 ? Math.floor(ms) : 0
}

function readNonNegativeScore(value) {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0
}

function buildRankingRunSnapshot(state, elapsedMs, phaseName = 'playing') {
  const survivalSeconds = Math.floor(floorNonNegativeMs(elapsedMs) / 1000)
  const cleared = phaseName === 'cleared'
  const policy = getRankingScorePolicy()
  // 점수는 런 전체의 누적 점수 하나다(Terry 2026-11-21). 끝난 스테이지 점수는 continuousScoreBase로
  // 고정돼 이월되고, 보너스는 이번 스테이지 점수에만 붙는다. 보스 보너스는 처치 순간 recordBossDefeat가
  // 이번 스테이지 점수의 20%로 고정해 둔 값을 그대로 쓴다 — 사망·로비 이탈·pagehide에도 유지되고,
  // 처치 뒤에 쌓인 생존 점수에는 곱해지지 않는다.
  const bossBonus = readNonNegativeScore(state.bossBonus)
  // Marketing-critical rule: a player who actually achieved anything in a run must be visible.
  // Stage 1 can still have 0 survival score during the first second, so one kill promotes the
  // ranking checkpoint to score 1 instead of disappearing on back/force-close.
  const stageRunning = Math.max(
    getRankingBaseScore({ stageId: state.currentStageId, survivalSeconds }, policy) + bossBonus,
    state.runKills > 0 ? 1 : 0,
  )
  const carried = readNonNegativeScore(state.continuousScoreBase)
  // 탈출 보너스는 탈출 순간 이번 스테이지 점수(보스 보너스 포함)의 15%다. 이월 점수에는 붙지 않는다.
  const stageScore = stageRunning + (cleared ? getEscapeBonus(stageRunning) : 0)
  const score = carried + stageScore
  return {
    run: { stageId: state.currentStageId, score, stageScore, timeMs: floorNonNegativeMs(elapsedMs), globalTimeMs: state.continuousTimeBase + floorNonNegativeMs(elapsedMs), cleared, ...(isPlayerOutfitId(state.runOutfitId) ? { outfitId: state.runOutfitId } : {}) },
    survivalSeconds,
    bossBonus,
  }
}

const BASE_PLAYER = {
  hp: 100, maxHp: 100,
  speed: 3, baseSpeed: 3,
  level: 1, xp: 0, xpToNext: XP_TO_NEXT_START,
  invulnerable: false,
  hitFlashToken: 0,
  healFlashToken: 0,
}

// outfitId는 필수다 (R-2): 호출 경로 하나라도 옷을 빠뜨리면 그 경로에서 의상 능력이 몰래 사라진다.
// 의상은 최대 체력 증감·이동속도 배율만 여기서 바꾼다. speed와 baseSpeed 둘 다 곱하므로
// 이속 카드 상한(baseSpeed × 1.8)과 마틸다 돌진 기본 속도(player.speed × 1.4)도 같은 비율로 따라간다.
export function buildInitialPlayer(levels, outfitId) {
  if (typeof outfitId !== 'string') throw new Error('buildInitialPlayer requires the run outfit id')
  const outfit = getOutfitStats(outfitId)
  const maxHp = Math.max(1, BASE_PLAYER.maxHp + getPassiveEffect(levels, 'maxHp') + outfit.maxHpDelta)
  const moveSpeedPassiveMult = 1 + getPassiveEffect(levels, 'moveSpeed') / 100
  const speed = BASE_PLAYER.speed * moveSpeedPassiveMult * outfit.speedMult
  return {
    ...BASE_PLAYER,
    hp: maxHp,
    maxHp,
    speed,
    baseSpeed: speed,
    // 2026-11-07 Terry: 이동속도 패시브는 마틸다 돌진과 별개다. Enemies.jsx가 player.speed에서 이 배율을 나눠 쓴다.
    moveSpeedPassiveMult,
    // 영구 패시브 방어력(피격당 고정 감산)·저금통(런 골드 배율). damagePlayer / grantRunGold가 읽는다.
    armor: getPassiveEffect(levels, 'armor'),
    goldMultiplier: 1 + getPassiveEffect(levels, 'greed') / 100,
  }
}

// WEAPON_CATALOG가 무기 base 스탯의 단일 진실이다. starter 무기는 startsActive:true로 시작,
// 나머지는 unlock 카드가 fire될 때 비로소 weapons[key].active = true로 활성화.
// might passive multiplier는 모든 무기에 동일 적용.
function buildInitialWeapons(levels, { applyPermanent = true, bossPassiveUnlocks = {}, permanentLevels = null } = {}) {
  const mightMult = 1 + getPassiveEffect(levels, 'might') / 100
  // 손놀림 패시브: 모든 무기 쿨타임에 같은 배율. 무기 컴포넌트는 전부 store의 w.cooldown을 읽는다.
  const cooldownMult = 1 - getPassiveEffect(levels, 'cooldown') / 100
  const out = {}
  for (const [key, entry] of Object.entries(WEAPON_CATALOG)) {
    const permanentBase = applyPermanent ? applyWeaponPermanentUpgradesToBaseWeapon(key, entry.base, permanentLevels?.[key]) : entry.base
    const passiveBase = applyBossPassiveDamageToBaseWeapon(key, permanentBase, bossPassiveUnlocks)
    const baseDamage = passiveBase?.damage ?? 0
    out[key] = {
      ...passiveBase,
      label: entry.label,
      level: entry.startsActive ? 1 : 0,
      active: !!entry.startsActive,
      // 소수 1자리 반올림을 걷어냈다(2026-08-15). 저데미지 무기에서 양자화 오차가 치명적이었다:
      // studentLantern 0.15는 0.2로 올라붙어 공격력 패시브를 3레벨 다 찍어도(×1.12 → 0.168 → 0.2)
      // 위력이 0% 오르지 않았고, chibiko 1.25는 1.3이 돼 +12%가 +7.7%로 깎였다.
      damage: baseDamage * mightMult,
      ...(typeof passiveBase?.cooldown === 'number' ? { cooldown: passiveBase.cooldown * cooldownMult } : {}),
    }
  }
  return out
}

function applyBossPassiveDamageToRuntimeWeapons(weapons, bossPassiveUnlocks) {
  const nextWeapons = { ...weapons }
  for (const key of Object.keys(nextWeapons)) {
    nextWeapons[key] = applyBossPassiveDamageToBaseWeapon(key, nextWeapons[key], bossPassiveUnlocks)
  }
  return nextWeapons
}

function buildGrowthMultiplier(levels) {
  return 1 + getPassiveEffect(levels, 'growth') / 100
}

function applyMagnetPassive(levels) {
  const effect = getPassiveEffect(levels, 'magnet')
  setMagnetMultiplier(effect === 0 ? 0 : 1 + effect / 100)
}

// 방어력(armor = 피해 감소 %): 모든 피해를 같은 비율로 줄인다 — Terry 12-06 "방어를 조금만 올려도 급격하게
// 약해지는 공식을 바꿔라". 예전 고정 감산(−armor, 50% 하한)은 작은 발사체만 반토막 냈다. 1 미만으로는 안 내린다.
export function applyArmorReduction(amount, armor) {
  if (!(armor > 0) || !(amount > 0)) return amount
  return Math.max(amount * (1 - Math.min(armor, 90) / 100), Math.min(amount, 1))
}

// 저금통: 런 중 골드 4경로(코인·생존 마일스톤·퀘스트·조사 보상) 공통. 소수는 goldCarry로 이월해
// 코인 1개 단위에서도 배율이 정확히 누적되게 한다.
function grantRunGold(s, amount) {
  const raw = amount * (s.player.goldMultiplier ?? 1) + (s.goldCarry ?? 0)
  const gold = Math.floor(raw + 1e-9)
  return { gold, goldCarry: Math.max(0, raw - gold) }
}

const GOLD_STORAGE_KEY = 'school_survivor:goldTotal'

export const SURVIVAL_MILESTONES = [
  { atMs: 48_000, gold: 1, label: '초반 생존 보너스' },
  { atMs: 144_000, gold: 3, label: '중반 돌파 보너스' },
  { atMs: 192_000, gold: 4, label: '보스 조우 보너스' },
  { atMs: 240_000, gold: 8, label: '학교 탈출 보너스' },
]

function loadGoldTotal() {
  if (!isFirebaseProgressHydrated()) return 0
  return readFirebasePlayerProgress().goldTotal ?? 0
}

function saveGoldTotal(value) {
  if (!isFirebaseProgressHydrated()) return false
  updateFirebasePlayerProgress((progress) => {
    progress.goldTotal = Math.max(0, Math.floor(Number(value) || 0))
    return progress
  })
  return true
}

// 불사를 계속 쥘 수 있는가: 검증된 신 계정, 또는 QA 샌드박스 판(테스트 페이지 — QA 앱은 로그인 없이 쓴다).
function canHoldGodMode(state) {
  return state.qaSandboxRun === true || isProjectMaster(useAuthStore.getState().user)
}

// QA 샌드박스 런이 끝나거나 바뀔 때 화면 골드 총액을 샌드박스 이전 값으로 되돌린다. 샌드박스에서 번 골드가
// 메모리 goldTotal에 남아 있으면 로비 구매(purchasePassive 등)나 다음 일반 판의 저장이 그 값을 써 버린다.
// 로그인 진행도가 준비돼 있으면 저장된 총액(샌드박스가 건드리지 않음)이 정본이고, 아니면 시작 때 떠 둔 값이다.
function settleQaSandboxGold() {
  const s = useGameStore.getState()
  if (s.qaSandboxGoldBase === null || s.qaSandboxGoldBase === undefined) return
  useGameStore.setState({ goldTotal: isFirebaseProgressHydrated() ? loadGoldTotal() : s.qaSandboxGoldBase, qaSandboxGoldBase: null })
}

// 의상 소급 지급 + 동복 보호. 무기 소급 지급과 같은 시점(진행도 불러오기·판 시작)에 부른다.
function syncStoredOutfitUnlocksFromRecords() {
  if (!isFirebaseProgressHydrated()) return
  syncOutfitUnlocksFromRecords(loadPlayerRecords())
}

function syncStoredWeaponUnlocksFromRecords() {
  if (!isFirebaseProgressHydrated()) return
  const nextUnlocked = evaluateUnlocks(loadPlayerRecords())
  const prevUnlocked = getAllUnlocked()
  for (const id of nextUnlocked) {
    if (isStarter(id)) continue
    if (prevUnlocked.has(id)) continue
    setWeaponUnlocked(id)
  }
}

function loadRuntimePassiveLevels() {
  return isFirebaseProgressHydrated() ? getAllLevels() : EMPTY_PASSIVE_LEVELS
}

function loadBossPassiveUnlocks() {
  if (!isFirebaseProgressHydrated()) return {}
  return normalizeBossPassiveUnlocks(readFirebasePlayerProgress().bossPassiveUnlocks)
}

function saveRuntimeProgress() {
  const uidAtRequest = getFirebaseProgressRuntimeSnapshot().uid
  if (!uidAtRequest || !isFirebaseProgressConfigured() || !isFirebaseProgressHydrated({ uid: uidAtRequest })) return
  useGameStore.setState({ progressSaveState: 'pending' })
  const markCurrentAccountWarning = () => {
    if (isFirebaseProgressHydrated({ uid: uidAtRequest })) {
      useGameStore.setState(s => ({ progressSaveWarning: 'save-failed', goldTotal: loadGoldTotal() + liveStageGoldNet(s), passiveVersion: s.passiveVersion + 1 }))
    }
  }
  void requestCloudProgressSave().then((saved) => {
    if (saved) {
      if (isFirebaseProgressHydrated({uid:uidAtRequest})) useGameStore.setState({progressSaveState:'saved'})
      return
    }
    if (isFirebaseProgressHydrated({uid:uidAtRequest})) useGameStore.setState({progressSaveState:'failed'})
    if (consumeFirebaseProgressSaveWarning() === 'save-failed') markCurrentAccountWarning()
  }).catch(markCurrentAccountWarning)
}

function recordRuntimePlayActivity(stageId) {
  if (isFirebaseProgressHydrated()) recordPlayActivity(stageId)
}

function vibrateRuntimeFeedback(pattern) {
  if (isFirebaseProgressHydrated()) vibrateFeedback(pattern)
}

function finishLevelupState(s) {
  const pendingLevelUps = Math.max(0, (s.pendingLevelUps ?? 0) - 1)
  return {
    pendingLevelUps,
    levelUpChoiceSerial: (s.levelUpChoiceSerial ?? 0) + 1,
    phase: pendingLevelUps > 0 ? 'levelup' : 'playing',
  }
}

function matchesQuestItemSource(quest, sourceId) {
  const target = quest.itemTarget
  const placements = getStageObjectPlacements(quest.stageId)
  const allowedTypes = [target.type, ...(target.fallbackTypes ?? [])]
  if (sourceId === `${quest.id}:fallback`) {
    return !placements.some(({ id, type }) => id === target.placementId || allowedTypes.includes(type))
  }
  if (target.placementId === sourceId) return true
  const placement = placements.find(({ id }) => id === sourceId)
  return allowedTypes.includes(placement?.type)
}

function matchesQuestCompletionSource(quest, sourceId) {
  const placementId = quest.completion.placementId
  return sourceId === placementId
    || (quest.stageId === 'stage2' && sourceId.startsWith(`${placementId}-copy-`))
}

// 인트로 종료 상태 전이 — advanceIntro 마지막 탭과 skipIntro가 공유한다.
// 인트로를 닫으면 자기가 건 정지(pauseSource 'intro')만 푼다. 그 사이 판이 끝났으면(뒤로가기로 나가는 중) 끝난 판을 되살리지 않는다.
const finishIntroState = (s) => (s.phase === 'paused' && s.pauseSource === 'intro'
  ? { phase: 'playing', pauseSource: null, introDialogue: null }
  : { introDialogue: null })

// 스테이지별 스토리 인트로 내레이션 3줄(Stage 1~8). 화면 탭마다 다음 줄, 마지막 탭에 플레이 시작.
// 대사 문구는 dialogues/{ko,en,ja}/quests.txt의 intro.stageN.00x.
const introIdsFor = (stageId) => Object.freeze([1, 2, 3].map((n) => `intro.${stageId}.00${n}`))
export const STAGE_INTRO_IDS = Object.freeze({
  stage1: introIdsFor('stage1'),
  stage2: introIdsFor('stage2'),
  stage3: introIdsFor('stage3'),
  stage4: introIdsFor('stage4'),
  stage5: introIdsFor('stage5'),
  stage6: introIdsFor('stage6'),
  // 2부 첫 판(2026-12-01). 1부 엔딩 첫 줄 "정문을 지나자… 아스팔트로" 바로 다음 장면에서 시작한다.
  stage7: introIdsFor('stage7'),
  // 「새싹 상점가」(2026-12-06, 기획 Planner/stage8_market_street_plan_20261205.md §10). 2026-12-09 공개(스7 보스 처치로 열림) —
  // 정식 입장에서 다른 스테이지처럼 뜬다.
  stage8: introIdsFor('stage8'),
})
export const STAGE1_INTRO_IDS = STAGE_INTRO_IDS.stage1

// 인트로가 있는 스테이지면 대사 ID 배열, 없으면(초안 스테이지 9~10 등) null.
export function getStageIntroIds(stageId) {
  return STAGE_INTRO_IDS[stageId] ?? null
}

const EMPTY_PASSIVE_LEVELS = Object.freeze({})
applyMagnetPassive(EMPTY_PASSIVE_LEVELS)

export const useGameStore = create(
  subscribeWithSelector((set, get) => ({
    player:      buildInitialPlayer(EMPTY_PASSIVE_LEVELS, DEFAULT_OUTFIT_ID),
    weapons:     buildInitialWeapons(EMPTY_PASSIVE_LEVELS, { applyPermanent: false }),
    // 이번 판에 입은 옷(외형 + 능력). resetGame이 판 시작 때 한 번 정하고 판 끝까지 고정한다.
    // "다음 스테이지 계속"은 같은 판이라 유지한다. 판 도중에는 바꿀 수 없다(규칙 6-f).
    runOutfitId: DEFAULT_OUTFIT_ID,
    // gainXp 의상 경험치 배율의 소수 이월값. 판 시작 때 0.
    xpCarry: 0,
    goldCarry: 0,
    // 곰돌이 잠옷: 이번 판에 남은 마틸다 즉사 막기 횟수(판 시작 때 옷 능력값으로 채운다, "다음 스테이지 계속"은 이어 간다)
    // + 막은 뒤 무적이 끝나는 게임 시간(ms, 스테이지 시계 기준 — 스테이지마다 초기화).
    matildaDeathBlocksLeft: 0,
    pajamaGuardUntilMs: -1,
    // 잠옷 발동 상태(PajamaGuardEffect·Enemy.jsx·Player.jsx가 읽는다).
    //   pajamaGuardPhase: null | 'hitstop'(막은 순간 정지 중) | 'shield'(정지가 풀린 뒤 무적 1.5초, 게임 시간 < pajamaGuardUntilMs)
    //   pajamaGuardAtMs: 막은 순간의 실시간 performance.now() (정지 중에도 연출이 이 값으로 돈다), 없으면 -1
    //   pajamaGuardToken: 막을 때마다 +1
    //   pajamaShove: { token, matildaId, matildaX, matildaZ, playerX, playerZ, hitFlashToken } | null — 정지가 풀리면
    //     마틸다는 옆으로 밀리고(token으로 한 번만), 로사리는 hitFlashToken 넉백을 마틸다 반대쪽으로 받는다.
    pajamaGuardPhase: null,
    pajamaGuardAtMs: -1,
    pajamaGuardToken: 0,
    pajamaShove: null,
    // 이번 판 종료로 처음 얻은 옷 (탈출 결과 화면 카드). 'cleared'에서만 채운다.
    newlyUnlockedOutfitIds: [],
    bossPassiveUnlocks: {},
    // 이누콘 경호견 체력(Terry 2026-10-31). null이면 resolveInucon이 활성 시 만피로 계산한다.
    inucon: null,
    growthMultiplier: buildGrowthMultiplier(EMPTY_PASSIVE_LEVELS),
    passiveVersion: 0,
    phase:       'playing',   // 'playing' | 'paused' | 'levelup' | 'gameover' | 'cleared'
    pauseSource: null,        // 'manual' | 'auto' | 'dialogue' | 'vending' | 'shop'(스8 상점 카드) | null
    studentDialogue: null,    // null | { dialogueId, reward?, subjectType, subjectName } — 조사 결과
    introDialogue: null,      // null | { index } — 스테이지1 스토리 인트로 대화창 상태
    introStageId: 'stage1',   // 진행 중인 인트로가 어느 스테이지 대사인지(STAGE_INTRO_IDS 키)
    elapsedMs:   0,
    currentStageId: DEFAULT_STAGE_ID,
    bossSpawnSec: getBossSpawnSec(DEFAULT_STAGE_ID),
    bossSpawned: false,
    // 현재 생존 중인 보스 수. 스폰마다 증가하고 처치마다 감소한다.
    // 마지막 보스 처치는 보너스 성취일 뿐, 스테이지 클리어와 런 종료는 포탈 진입만 담당한다.
    bossAliveCount: 0,
    // 마지막 보스 처치 사실. 점수 보너스는 포탈 클리어 시에만 확정한다.
    bossDefeated: false,
    escapePortalActive: false,
    matildaSpawned: false,
    deathCause: null,
    bossBonus: 0,
    continuousScoreBase: 0,
    continuousTimeBase: 0,
    escapeResult: null,
    godMode: false,
    gameKey:     0,
    stageVendingPurchasedItemIds: [],
    // ── 스8 상점(lib/stageShops.js) — 전부 판 메모리, 저장하지 않는다. 판 끝·새 판·스테이지 이동에서 비운다.
    // openShopId: 열려 있는 상점 카드의 판매처(pauseSource 'shop'과 함께), 없으면 null.
    openShopId: null,
    // shopPurchases: 이번 판 구매 기록 [{ itemId, shopId, saleKey, saleExtra }] — 판당 한도·세일 +1 계산.
    shopPurchases: EMPTY_SHOP_LIST,
    // stallIdsBoughtFrom: 이번 판에 한 번이라도 산 노점의 stallId(장애물 id). 노점 담당이 읽는다(단골 → 난타 1번).
    stallIdsBoughtFrom: EMPTY_SHOP_LIST,
    // brokenStallIds / brokenStallAtMs: 노점 담당(breakableStallRuntime.recordBrokenStall)이 쓴다. 부서진 노점의 가게는 그 판 동안 닫힌다.
    brokenStallIds: EMPTY_SHOP_LIST,
    brokenStallAtMs: EMPTY_SHOP_MAP,
    // ragingVendorStallIds: 추격·예고·난타 중인 주인의 stallId(제안 — 노점 담당이 채우면 그동안 상점 카드를 열 수 없다).
    ragingVendorStallIds: EMPTY_SHOP_LIST,
    goldSession: 0,
    goldTotal:   0,
    // 이번 스테이지에서 주운 단추(의상 화폐). 판 끝 결과 쓰기에만 저장된다.
    runButtons:  0,
    runKills:    0,
    runLevelUps: 0,
    newlyUnlockedWeaponIds: [],
    progressSaveWarning: null,
    // 최근 런의 랭킹 제출 상태. null = 이번 세션에 제출을 시도한 적 없음.
    // { status, reason?, stageId, score, timeMs, cleared } — 랭킹 화면이 이걸 읽어
    // "보드가 비었다"와 "내 기록이 안 올라갔다"를 갈라 보여준다.
    // resetGame에서 지우지 않는다: advanceStage가 _onRunEnd 직후 resetGame을 부르므로
    // 지우면 클리어 런의 제출 결과가 화면에 뜨기도 전에 증발한다.
    rankingSubmission: null,
    // The run being played, for the one ranking write at its end.
    // { id, stages: [cleared stage runs], written: null | 'pagehide' | 'ended', writtenScore }
    rankingRun: null,
    // Stage 3 escape: the run's ranking write waits for the Nikuo choice (finalizeDeferredStageResult).
    // Stage 8 clear: the same, waiting for the bus driver choice (탑니다 → bus round, lib/busRampage.js).
    // { stageId, runId } — pending when runId === progressRunId.
    deferredStageResult: null,
    // 버스 판(Stage 8 클리어 뒤, Terry 2026-12-12). null = 아직 없음, 그 뒤 { active, kills, remainingSec, done, arrivalSeen }.
    // 판 내내 phase는 'cleared'다(따로 도는 장면 — lib/busRampage.js). 끝나도 done: true로 남는다(장면·음악이 읽는다):
    // 다음 resetGame(새 판·다음 스테이지)에서만 null로 돌아온다.
    busRampage: null,
    // Runs started in this page session (a stage continuation is the same run). Guests have no
    // persisted records, so the ranking header's run count reads this instead of a fixed 0.
    sessionRunCount: 0,
    survivalMilestonesHit: [],
    recentMilestone: null,
    pendingLevelUps: 0,
    levelUpChoiceSerial: 0,
    levelUpAcquireExposureKeys: [],
    levelUpAcquireExposureSerial: -1,
    levelUpWeaponCycleIds: [],
    levelUpWeaponCycleSerial: -1,
    levelUpOwnedWeaponCycleIds: [],
    levelUpOwnedWeaponCycleSerial: -1,
    pendingGuaranteedUpgradeChoiceKeys: [],
    pendingWeaponReplacement: null,
    questProgress: createStageQuestProgress(DEFAULT_STAGE_ID),
    questJourneyCompletedIds: [],
    questToast: null,
    newQuestItemIds: [],
    questCollectedSourceIds: [],
    // 미션은 로그인 여부와 무관하게 런타임 메모리에서만 집계한다. 영구 저장은 Firebase hydrate 뒤
    // run-end batch에서만 시도하며, 실패해도 이 메모리 상태와 게임 플레이는 유지한다.
    missionProgress: createMissionProgressState(),
    missionSyncState: 'memory',
    missionEventKeys: [],
    missionKillKeys: [],
    missionSpecialEnemySpawns: [],
    // QA 샌드박스 런(DEV 전용, lib/qaSandbox.js). true인 판은 저장·기록·랭킹·GA4에 아무것도 쓰지 않는다.
    qaSandboxRun: false,
    // 샌드박스 판 시작 때의 goldTotal. 판이 끝나면(settleQaSandboxGold) null로 돌아온다.
    qaSandboxGoldBase: null,

    // Public/test compatibility only. Game's frame loop advances the mutable runtime
    // clock directly and the UI snapshot is published at 10Hz from Game's effect.
    tickTime: (deltaMs) => {
      const currentElapsedMs = getRuntimeElapsedMs(get().elapsedMs)
      setRuntimeElapsedMs(currentElapsedMs)
      const elapsedMs = advanceRuntimeTime(deltaMs)
      markRuntimeTimePublished(elapsedMs)
      set({ elapsedMs })
    },

    // This is intentionally called from Game's useEffect interval, never useFrame.
    publishRuntimeElapsedMs: () => {
      const storeElapsedMs = get().elapsedMs
      if (!isRuntimeTimePublishDue(storeElapsedMs)) return false
      const elapsedMs = getRuntimeElapsedMs(storeElapsedMs)
      markRuntimeTimePublished(elapsedMs)
      set({ elapsedMs })
      return true
    },

    // 플레이어 피해. 피해가 실제로 들어갔으면 true(이누콘이 대신 맞은 것 포함), 무적·게임 중 아님·마스터
    // 갓모드로 막혔으면 false. 탄 풀은 true일 때만 E63 마이크줄 끌림을 건다(무적 중 명중은 끌리지 않는다).
    damagePlayer: (amount, { ignoreInvulnerability = false, source = null } = {}) => {
      const { player, phase, godMode } = get()
      if (phase !== 'playing') return false
      // 피해 0·음수·NaN은 피격이 아니다(stageRuntimeProbe의 같은 규칙과 맞춘다). 예: E90 숙제 당번(피해 0)이 넉백 중
      // 몸에 닿으면 접촉 이벤트 값 0이 온다 — 예전엔 피격음·진동·넉백·무적이 켜졌고, NaN은 HP를 NaN으로 만들어 죽지 않게 했다.
      if (!(amount > 0)) return false
      if (godMode) {
        if (canHoldGodMode(get())) return false
        set({ godMode: false })
      }
      if (player.invulnerable && !ignoreInvulnerability) return false
      // 곰돌이 잠옷이 마틸다 즉사를 막은 직후 1.5초는 일반 피해도 받지 않는다.
      if (getRuntimeElapsedMs(get().elapsedMs) < (get().pajamaGuardUntilMs ?? -1)) return false
      // 의상 받는 피해 배율 (무적 검사 다음, 이누콘 흡수 전). 적 투사체(source 'enemyProjectile')면
      // 비옷 배율을 추가로 곱한다. 소수는 그대로 두고 표시만 반올림한다. default는 amount 그대로.
      // 마틸다 접촉 즉사는 killPlayer 경로라 이 배율을 거치지 않는다.
      // Terry 2026-11-22: 적 투사체 피해 ×2, 좀비·보스 직접 접촉 피해 ×1.5(의상·방어력보다 먼저 곱한다). 그 밖은 ×1.
      if (source === ENEMY_PROJECTILE_DAMAGE_SOURCE) amount *= ENEMY_PROJECTILE_DAMAGE_MULTIPLIER
      else if (source === ZOMBIE_CONTACT_DAMAGE_SOURCE) amount *= ZOMBIE_CONTACT_DAMAGE_MULTIPLIER
      amount = applyOutfitDamageTaken(amount, get().runOutfitId, source)
      amount = applyArmorReduction(amount, player.armor ?? 0)
      // 스8 상점 「받는 피해」 버프(군고구마·초록 물약): 방어력 뒤에 곱한다. 버프가 없으면 배율 1이라 곱하지 않는다.
      // 마틸다는 killPlayer 경로라 원래 여기를 지나지 않고, 혹시 오더라도 source로 한 번 더 막는다.
      // 노점 주인 백열난타(applyUnmitigatedPlayerDamage)도 이 함수를 지나지 않는다.
      if (source !== PAJAMA_GUARD_KILL_SOURCE) {
        const damageTakenMul = getBuffValue(player.buffs, BUFF_STATS.DAMAGE_TAKEN, getRuntimeElapsedMs(get().elapsedMs))
        if (damageTakenMul !== 1) amount *= damageTakenMul
      }
      // Terry 2026-10-31: 이누콘이 깨어 있으면 자기 체력만큼 대신 맞고 크게 짖는다.
      // 남은 피해만 주인공에게 간다. 흡수만 했어도 주인공 피격 무적(INV_DURATION)은 켠다(피격 상한 유지).
      const inucon = resolveInucon(get(), getRuntimeElapsedMs(get().elapsedMs))
      if (inucon && !inucon.fainted && inucon.hp > 0) {
        const absorbed = Math.min(amount, inucon.hp)
        const inuconHp = inucon.hp - absorbed
        const fainted = inuconHp <= 0
        set({ inucon: { ...inucon, hp: Math.max(0, inuconHp), fainted, respawnAtMs: fainted ? getRuntimeElapsedMs(get().elapsedMs) + INUCON_RESPAWN_MS : null } })
        emitDamageNumber({ x: playerPos.x, y: 1.0, z: playerPos.z, amount: absorbed, colorHex: DAMAGE_NUMBER_COLORS.player })
        emitSfx({ id: 'inuconBark' })
        // 가드 이펙트(링 + "멍!멍!")는 짖음과 같은 순간에 띄운다(Inucon.jsx가 구독).
        triggerInuconGuard()
        logDamageTaken(absorbed, player.hp)
        amount -= absorbed
        if (amount <= 0) {
          set({ player: { ...player, invulnerable: true } })
          return true
        }
      }
      const hp = Math.max(0, player.hp - amount)
      logDamageTaken(amount, hp)
      // 플레이어 머리 위에 빨간 데미지 숫자(실제 피해 적용 시에만 — 무적 리턴은 위에서 이미 처리됨).
      emitDamageNumber({
        x: playerPos.x,
        y: 1.4,
        z: playerPos.z,
        amount,
        colorHex: DAMAGE_NUMBER_COLORS.player,
      })
      if (hp <= 0) {
        set({ player: { ...player, hp }, phase: 'gameover', pauseSource: null, deathCause: source })
        emitSfx({ id: 'playerDeath' })
        vibrateRuntimeFeedback([40, 60, 40])
        get()._onRunEnd('gameover')
        return true
      }
      emitSfx({ id: 'playerHit' })
      vibrateRuntimeFeedback(18)
      set({ player: { ...player, hp, invulnerable: true, hitFlashToken: player.hitFlashToken + 1 } })
      // 무적 해제는 Player.jsx의 useFrame에서 처리한다. setTimeout을 쓰지 않는다.
      return true
    },

    // 마틸다 즉사 전용. 신 지정 사양 S1: 마틸다 몸에 닿으면 플레이어 능력(최대 체력·
    // 체력 강화·피해 감소)과 무관하게 즉시 사망하며, 무적프레임(invulnerable)도 관통한다.
    // damagePlayer를 큰 수로 호출하지 않고 별도 경로를 쓰는 이유:
    //  - damagePlayer는 invulnerable에서 early return 한다(과거 이 때문에 무적 520ms가
    //    마틸다 접촉 쿨다운 500ms를 덮어 즉사가 무효화되는 버그가 있었다).
    //  - 데미지 숫자 연출에 Infinity 같은 값이 뜨는 것도 막는다.
    // contact: 마틸다 접촉 위치 { matildaId, matildaX, matildaZ } (잠옷 밀어내기용, 없어도 된다).
    killPlayer: (source = null, contact = null) => {
      const { player, phase, godMode } = get()
      if (phase !== 'playing') return false
      if (godMode) {
        if (canHoldGodMode(get())) return false
        set({ godMode: false })
      }
      // ── 마틸다 즉사 판정 지점(단일). 곰돌이 잠옷(matildaDeathBlocks)은 여기서 phase를 바꾸기 전에 막는다.
      //    이 아래부터는 사망 확정이다: 점수·기록·저장(_onRunEnd)이 이 프레임에 끝나고,
      //    손키스 하트 연출(HUD + MatildaKissDeathFx, lib/matildaKissDeath.js)은 그 뒤에 보여 주기만 한다.
      // 반환값: 실제로 죽었으면 true, 막혔으면 false (Enemy.jsx가 false면 접촉 카운트다운을 다시 건다).
      if (source === PAJAMA_GUARD_KILL_SOURCE) {
        const nowMs = getRuntimeElapsedMs(get().elapsedMs)
        if (nowMs < (get().pajamaGuardUntilMs ?? -1)) return false
        const blocksLeft = get().matildaDeathBlocksLeft ?? 0
        if (blocksLeft > 0) {
          // HP는 그대로(최소 1). 막는 순간 히트스톱(phase 'paused' + pauseSource 'hitstop', BGM은 phase를 보지 않아 계속)
          // 동안 잠옷 효과가 뜨고, 정지가 풀리면 hitFlashToken 넉백(마틸다 반대쪽) + 마틸다 옆 밀어내기가 이어진다.
          // 게임 시간은 정지 중 흐르지 않으므로 무적 1.5초는 사실상 정지가 풀린 뒤부터 센다.
          const hitFlashToken = player.hitFlashToken + 1
          const token = (get().pajamaGuardToken ?? 0) + 1
          const mx = Number(contact?.matildaX)
          const mz = Number(contact?.matildaZ)
          set({
            matildaDeathBlocksLeft: blocksLeft - 1,
            pajamaGuardUntilMs: nowMs + PAJAMA_GUARD_MS,
            pajamaGuardPhase: 'hitstop',
            pajamaGuardAtMs: typeof performance !== 'undefined' ? performance.now() : Date.now(),
            pajamaGuardToken: token,
            pajamaShove: {
              token,
              matildaId: contact?.matildaId ?? null,
              matildaX: Number.isFinite(mx) ? mx : playerPos.x,
              matildaZ: Number.isFinite(mz) ? mz : playerPos.z + 1,
              playerX: playerPos.x,
              playerZ: playerPos.z,
              hitFlashToken,
            },
            phase: 'paused',
            pauseSource: PAJAMA_HITSTOP_PAUSE_SOURCE,
            player: { ...player, hp: Math.max(1, player.hp), invulnerable: true, hitFlashToken },
          })
          emitSfx({ id: 'playerHit' })
          vibrateRuntimeFeedback(18)
          triggerPajamaGuard()
          setTimeout(() => get().endPajamaHitStop(token), PAJAMA_HITSTOP_MS)
          return false
        }
      }
      set({ player: { ...player, hp: 0 }, phase: 'gameover', pauseSource: null, deathCause: source })
      emitSfx({ id: 'playerDeath' })
      vibrateRuntimeFeedback([40, 60, 40])
      get()._onRunEnd('gameover')
      return true
    },

    // 감산 없는 피해 전용(2026-12-05 Terry 「무조건」): S7 붕어빵 아저씨 「붕어빵 백열난타」(lib/bungeoppangStall.js)가 쓴다.
    // damagePlayer를 쓰지 않는 이유 — 그 경로는 무적 프레임·잠옷 가드에서 막히고, 의상 배율·방어력·이누콘 흡수로 피해를 줄인다.
    // 난타는 그 모든 감산을 명시적으로 건너뛴다(무적 상태도 바꾸지 않는다 — 다른 피해의 무적 판정에 끼어들지 않게).
    // 같은 이유로 소스 배율(투사체 ×2·접촉 ×1.5)도 곱하지 않는다. 마스터 갓모드만 killPlayer와 같은 규칙으로 막는다.
    // showNumber=false: 틱마다 숫자를 띄우지 않는다(난타는 첫 접촉 때 1/3 전체를 큰 숫자 하나로 띄운다 — VillageBungeoppangStall.jsx).
    // flash=true: 빨간 피격 번쩍임(hitFlashToken)만 — noKnockbackHitToken으로 Player.jsx의 피격 넉백을 건너뛰고, 무적도 켜지 않는다.
    // 반환: 실제로 깎았으면 true.
    // hitSfx: flash 때 낼 소리(기본 playerHit). 노점 난타는 자기 접촉음(lib/stallSfx.js)을 따로 내서 null을 넘긴다.
    applyUnmitigatedPlayerDamage: (amount, { source = null, flash = false, showNumber = true, hitSfx = 'playerHit' } = {}) => {
      const { player, phase, godMode } = get()
      if (phase !== 'playing') return false
      if (!(amount > 0)) return false
      if (godMode) {
        if (canHoldGodMode(get())) return false
        set({ godMode: false })
      }
      const hp = Math.max(0, player.hp - amount)
      logDamageTaken(amount, hp)
      if (showNumber) emitDamageNumber({ x: playerPos.x, y: 1.4, z: playerPos.z, amount, colorHex: DAMAGE_NUMBER_COLORS.player })
      if (hp <= 0) {
        set({ player: { ...player, hp }, phase: 'gameover', pauseSource: null, deathCause: source })
        emitSfx({ id: 'playerDeath' })
        vibrateRuntimeFeedback([40, 60, 40])
        get()._onRunEnd('gameover')
        return true
      }
      if (flash) {
        if (hitSfx) emitSfx({ id: hitSfx })
        vibrateRuntimeFeedback(18)
        const hitFlashToken = player.hitFlashToken + 1
        set({ player: { ...player, hp, hitFlashToken, noKnockbackHitToken: hitFlashToken } })
        return true
      }
      set({ player: { ...player, hp } })
      return true
    },

    // Inucon.jsx가 기절 중에만 매 프레임 부른다. 게임 시간 35초가 지나면 만피로 깨운다.
    updateInucon: () => {
      const s = get()
      if (!s.inucon?.fainted) return
      const next = resolveInucon(s, getRuntimeElapsedMs(s.elapsedMs))
      if (next && !next.fainted) set({ inucon: next })
    },

    endInvulnerable: () => set((s) => ({ player: { ...s.player, invulnerable: false } })),

    // 잠옷 히트스톱 끝(실시간 PAJAMA_HITSTOP_MS 뒤). 아직 히트스톱 정지 중이면 게임을 다시 돌린다.
    // 그 사이 일시정지 메뉴·자리 비움으로 바뀌었으면(pauseSource가 다르면) 멈춘 채 두고 'shield'만 표시한다.
    endPajamaHitStop: (token = null) => set((s) => {
      if (s.pajamaGuardPhase !== 'hitstop') return {}
      if (token !== null && token !== s.pajamaGuardToken) return {}
      const resume = s.phase === 'paused' && s.pauseSource === PAJAMA_HITSTOP_PAUSE_SOURCE
      return resume
        ? { pajamaGuardPhase: 'shield', phase: 'playing', pauseSource: null }
        : { pajamaGuardPhase: 'shield' }
    }),

    setGodMode: (enabled) => {
      if (enabled !== true) {
        set({ godMode: false })
        return true
      }
      // 랭킹 판에서는 켜지 않는다: QA 샌드박스 판(테스트 페이지)이거나 DEV 빌드의 신 계정만.
      if (get().qaSandboxRun !== true && (!import.meta.env.DEV || !isProjectMaster(useAuthStore.getState().user))) {
        set({ godMode: false })
        return false
      }
      set({ godMode: true })
      return true
    },

    healPlayer: (amount, options = {}) => set((s) => {
      if (!Number.isFinite(amount) || amount <= 0) return s
      const hp = Math.min(s.player.maxHp, s.player.hp + amount)
      const healed = hp > s.player.hp
      if (healed && options.silent !== true) emitSfx({ id: 'playerHeal', volume: 0.34 })
      // flash:false — HP만 올리고 회복 이펙트는 켜지 않는다(근접 흡혈 스로틀, lib/weaponLifesteal.js).
      const flash = healed && options.flash !== false
      return {
        player: {
          ...s.player,
          hp,
          healFlashToken: flash ? (s.player.healFlashToken ?? 0) + 1 : (s.player.healFlashToken ?? 0),
        },
      }
    }),

    // 경험치와 레벨업
    gainXp: (amount) => {
      const { player, pendingLevelUps, growthMultiplier, runLevelUps, runOutfitId, xpCarry } = get()
      let { xp, xpToNext, level } = player
      // 학습 패시브(growthMultiplier) × 스8 「응원 스티커」 버프 × 의상 xpMult를 한 배율로 묶어 xpCarry에 쌓는다.
      // 2026-12-12: 예전의 Math.floor(amount × growthMultiplier) 내림은 없앴다 — 4XP 교과서에서 학습 Lv1~6(+4~24%)이
      // 0이 되던 버그(P4). 소수 교과서(스4~8 보너스 7.5 등)도 carry로 정확히 들어간다(lib/stageXpBonus.js accrueXp).
      // 학습 0·기본 의상·정수 amount면 지금과 1도 다르지 않다.
      const xpBuffMul = getBuffValue(player.buffs, BUFF_STATS.XP_GAIN, getRuntimeElapsedMs(get().elapsedMs))
      const xpMul = growthMultiplier * xpBuffMul * getOutfitStats(runOutfitId).xpMult
      const accrued = accrueXp(amount, xpCarry ?? 0, xpMul)
      xp += accrued.gained
      if (accrued.carry !== xpCarry) set({ xpCarry: accrued.carry })
      let gainedLevelUps = 0
      while (xp >= xpToNext) {
        xp -= xpToNext
        level += 1
        gainedLevelUps += 1
        xpToNext = nextXpThreshold(xpToNext)
      }
      if (gainedLevelUps > 0) {
        emitSfx({ id: 'levelUp' })
        set({
          player: { ...player, xp, xpToNext, level },
          pendingLevelUps: pendingLevelUps + gainedLevelUps,
          runLevelUps: runLevelUps + gainedLevelUps,
          phase: 'levelup',
        })
        return
      }
      set({ player: { ...player, xp } })
    },

    // 본 런 처치 카운터 +1. 인자 없는 단순 signature — per-type 카운터가 필요해지면 그때 분기 추가.
    recordKill: () => {
      set((s) => ({ runKills: s.runKills + 1 }))
    },

    // 보스 처치는 mid-run에 즉시 cumulative에 누적한다. B01~B04 패시브는 Firebase 준비 전에도
    // 현재 메모리 런에서 즉시 해금·적용되며, 저장 실패가 플레이를 막지 않는다.
    recordBossKill: (bossId) => {
      const state = get()
      // QA 샌드박스: 처치 수만 센다. 보스 패시브 해금·장부(메모리 포함)는 건드리지 않는다.
      if (state.qaSandboxRun) {
        set(s => ({ runBossKills: (s.runBossKills ?? 0) + 1 }))
        return
      }
      // B01~B04, B10(교감 결재 도장), B05(교장 훈화 마이크). 매핑 정본은 bossPassiveItems.js.
      const bossPassiveItemId = getBossPassiveItemIdForBoss(bossId)
      const nextBossPassiveUnlocks = bossPassiveItemId
        ? unlockBossPassiveItem(state.bossPassiveUnlocks, bossPassiveItemId)
        : state.bossPassiveUnlocks
      const unlockedNow = bossPassiveItemId != null
        && nextBossPassiveUnlocks[bossPassiveItemId] !== state.bossPassiveUnlocks[bossPassiveItemId]

      if (unlockedNow) {
        set({
          bossPassiveUnlocks: nextBossPassiveUnlocks,
          weapons: applyBossPassiveDamageToRuntimeWeapons(state.weapons, nextBossPassiveUnlocks),
        })
      }
      set(s => ({ runBossKills: (s.runBossKills ?? 0) + 1 }))
      if (!isFirebaseProgressHydrated()) return
      if (unlockedNow) {
        // Memory now, device slot for a closed tab, cloud with the stage-end save.
        updateFirebasePlayerProgress((progress) => {
          progress.bossPassiveUnlocks = nextBossPassiveUnlocks
          return progress
        })
        noteStageSlotBossPassive(nextBossPassiveUnlocks)
      }
    },

    hydrateMissionProgress: () => {
      const result = readFirebaseMissionProgress()
      if (!result.ok) {
        set({ missionSyncState: result.reason })
        return result
      }
      const missionProgress = reconcileMissionProgress(result.missions)
      set({ missionProgress, missionSyncState: 'hydrated' })
      return { ok: true, missions: missionProgress }
    },

    // Per-event path: counters only (store + one-stage device slot). Toasts read the store's
    // incrementally updated missions; the account copy is folded once when the stage ends.
    recordMissionEvent: (event) => {
      // QA 샌드박스: 미션 카운터를 메모리에서도 올리지 않는다 — 다음 일반 판의 미션 저장이 통째로 쓰기 때문.
      if (get().qaSandboxRun) return get().missionProgress
      if (isLiveStageSlotFor(get())) addStageSlotMissionChanges(getCounterChanges(event))
      const missionProgress = reduceMissionEvent(get().missionProgress, event)
      if (missionProgress !== get().missionProgress) set({ missionProgress })
      return missionProgress
    },

    // 같은 런에서 프레임 경로가 겹쳐도 조사 상호작용은 한 번만 미션에 반영한다.
    recordMissionEventOnce: (eventKey, event) => {
      if (typeof eventKey !== 'string' || !eventKey || get().missionEventKeys.includes(eventKey)) return false
      set((s) => ({ missionEventKeys: [...s.missionEventKeys, eventKey] }))
      get().recordMissionEvent(event)
      return true
    },

    // 풀 재사용/특수 적 제거 경로가 겹쳐도 같은 적의 처치는 런마다 한 번만 집계한다.
    recordMissionEnemyKill: ({ enemyType, stageId, weaponKey, bossId, gameKey, killKey } = {}) => {
      const state = get()
      if (gameKey !== state.gameKey || stageId !== state.currentStageId || typeof killKey !== 'string' || !killKey) return false
      if (state.missionKillKeys.includes(killKey)) return false
      set((s) => ({ missionKillKeys: [...s.missionKillKeys, killKey].slice(-MAX_MISSION_KILL_KEYS) }))
      get().recordMissionEvent({ type: 'enemy_killed', stageId, enemyType, weaponKey })
      if (bossId) get().recordMissionEvent({ type: 'boss_killed', bossId })
      return true
    },

    // 특수 적 생존 미션은 실제 버스트 생성 시각을 런 메모리에만 보관하고, 종료 시 최대 생존시간으로 합산한다.
    recordMissionSpecialEnemySpawn: ({ enemyType, stageId, gameKey, spawnSec }) => {
      if (!['E03', 'RZT', 'RZG', 'RZL', 'RZC'].includes(enemyType) || stageId !== get().currentStageId || gameKey !== get().gameKey) return false
      const second = Math.floor(Number(spawnSec))
      if (!Number.isFinite(second) || second < 0) return false
      const spawnKey = `${gameKey}:${stageId}:${enemyType}:${second}`
      if (get().missionSpecialEnemySpawns.some((spawn) => spawn.key === spawnKey)) return false
      set((s) => ({
        missionSpecialEnemySpawns: [...s.missionSpecialEnemySpawns, { key: spawnKey, enemyType, stageId, gameKey, spawnSec: second }],
      }))
      return true
    },

    saveMissionProgress: async () => {
      const user = useAuthStore.getState().user
      if (!user?.uid) return { ok: false, saved: false, reason: 'unauthenticated' }
      const missionProgress = get().missionProgress
      const updated = updateFirebaseMissionProgress(() => missionProgress)
      if (!updated.ok) {
        set({ missionSyncState: updated.reason })
        return { ok: false, saved: false, reason: updated.reason }
      }
      const result = await saveFirebaseMissionProgress(user)
      set({ missionSyncState: result.ok ? 'saved' : result.reason })
      return result
    },

    claimMissionReward: async (missionId) => {
      const user = useAuthStore.getState().user
      const rewardAllowlist = getApprovedMissionRewardAllowlist()
      if (Object.keys(rewardAllowlist).length === 0) {
        return { ok: false, committed: false, reason: 'reward-not-approved' }
      }
      const result = await claimFirebaseMissionReward({ user, missionId, rewardAllowlist, completion: MISSION_BY_ID[missionId]?.completion })
      if (result.missions) set({ missionProgress: reconcileMissionProgress(result.missions) })
      set({ missionSyncState: result.ok ? 'claimed' : result.reason })
      return result
    },

    // 결과창 진입 1회: 본 런 카운터를 평가 → diff → unlock 저장 → store 알림 → cumulative snapshot.
    // 호출 사이트: damagePlayer HP≤0 분기, clearStage.
    // 순서가 정확성을 결정: 평가는 snapshot 전, 합본에 본 런 카운터 포함, snapshot은 평가 후.
    _onRunEnd: (phaseName) => {
      // 결과 화면은 스토어 elapsedMs(10Hz 스냅숏)를 읽고, 기록·랭킹은 런타임 시계를 읽는다. 런이 끝나는
      // 이 순간 스냅숏을 런타임 값에 맞춰 둬야 결과 화면의 시간·점수가 제출값과 같다(2026-12-05 폰 실측:
      // 화면 238점/00:58, 랭킹 239점/0:59). 제출값은 원래도 max(런타임, 스토어)라 바뀌지 않는다.
      const runEndElapsedMs = getRuntimeElapsedMs(get().elapsedMs)
      markRuntimeTimePublished(runEndElapsedMs)
      set({ elapsedMs: runEndElapsedMs, stageVendingPurchasedItemIds: [] })
      // 스8 상점: 구매 기록·버프는 판이 끝나면 사라진다(저장하지 않음). 부서진 노점 목록은 결과 화면 동안 보드가
      // 그대로 보이도록 두고, 새 판·스테이지 이동(resetGame)에서 비운다.
      {
        const ended = get()
        const clearBuffs = Array.isArray(ended.player?.buffs) && ended.player.buffs.length > 0
        if (clearBuffs || (ended.openShopId ?? null) !== null || ended.shopPurchases?.length > 0 || ended.stallIdsBoughtFrom?.length > 0 || ended.ragingVendorStallIds?.length > 0) {
          set({
            openShopId: null,
            shopPurchases: EMPTY_SHOP_LIST,
            stallIdsBoughtFrom: EMPTY_SHOP_LIST,
            ragingVendorStallIds: EMPTY_SHOP_LIST,
            ...(clearBuffs ? { player: { ...ended.player, buffs: EMPTY_BUFFS } } : {}),
          })
        }
        buffRegenCarryHp = 0
      }
      const s = get()
      // QA 샌드박스: 결과 화면만 띄운다. 미션·해금·기록·진행도 저장·랭킹·GA4 어느 것도 하지 않는다.
      if (s.qaSandboxRun) {
        set({ newlyUnlockedWeaponIds: Object.freeze([]), newlyUnlockedOutfitIds: Object.freeze([]) })
        if (phaseName === 'gameover') emitSfx({ id: 'gameOver' })
        settleQaSandboxGold()
        return
      }
      const elapsedMs = getRuntimeElapsedMs(s.elapsedMs)
      const runSurvivalSeconds = Math.floor(elapsedMs / 1000)
      const stage = getStageConfig(s.currentStageId)
      // bossBonus는 처치 순간 recordBossDefeat가 고정한 값 그대로다 — 여기서 다시 계산하지 않는다.
      const { run } = buildRankingRunSnapshot(s, elapsedMs, phaseName)

      // 미션 종료 이벤트를 먼저 칸에 담고, 그다음 스테이지 결과를 한 번 접어 쓴다.
      get().recordMissionEvent({ type: 'survival_updated', stageId: s.currentStageId, value: runSurvivalSeconds })
      if (phaseName === 'cleared') get().recordMissionEvent({ type: 'stage_cleared', stageId: s.currentStageId })
      for (const spawn of s.missionSpecialEnemySpawns) {
        if (spawn.stageId !== s.currentStageId) continue
        const survivedAfterSpawnSec = runSurvivalSeconds - spawn.spawnSec
        if (survivedAfterSpawnSec > 0) {
          get().recordMissionEvent({
            type: 'special_enemy_survival',
            enemyType: spawn.enemyType,
            value: survivedAfterSpawnSec,
          })
        }
      }
      endStage(get(), phaseName)

      // 1. 합본 (snapshot 전). bossKills는 mid-run에 이미 cumulative에 들어 있음.
      const progressReady = isFirebaseProgressHydrated()
      const evalInput = {
        ...(progressReady ? loadPlayerRecords() : {}),
        runKills: s.runKills,
        runGold: s.goldSession,
        runLevelUps: s.runLevelUps,
        runSurvivalSeconds,
      }
      if (!progressReady) {
        Object.assign(evalInput, { totalRuns: 1, totalKills: s.runKills, totalGold: s.goldSession, totalLevelUps: s.runLevelUps, totalSurvivalSeconds: runSurvivalSeconds })
        if (phaseName === 'cleared') evalInput[stage.clearRecordKey] = 1
      }


      // 2. 평가 → diff (starter 제외, 이미 unlock된 것 제외)
      const nextUnlocked = evaluateUnlocks(evalInput)
      const prevUnlocked = progressReady ? getAllUnlocked() : new Set()
      const diff = []
      for (const id of nextUnlocked) {
        if (isStarter(id)) continue
        if (prevUnlocked.has(id)) continue
        diff.push(id)
      }
      if (progressReady) diff.forEach((id) => setWeaponUnlocked(id))

      // 의상 해금: 무기 해금과 같은 evalInput(누적 기록 + 이번 판). 로그인 계정은 progress.outfitUnlocks,
      // 게스트는 세션 메모리 합집합. 결과 화면 카드는 탈출('cleared')에서만 띄운다 — 다른 종료에서
      // 지급되는 옷은 소급 지급과 같아 알림 없이 옷장에 풀려 있다.
      const grantedOutfitIds = grantOutfitUnlocksFromRecords(evalInput)
      const newlyUnlockedOutfitIds = Object.freeze(phaseName === 'cleared' ? grantedOutfitIds : [])

      if (!progressReady) {
        if (phaseName === 'gameover') emitSfx({ id: 'gameOver' })
        // 계정 진행도 저장 준비와 랭킹 제출은 별개다.
        set({
          newlyUnlockedWeaponIds: Object.freeze(diff),
          newlyUnlockedOutfitIds,
        })
        get()._recordRankingRunEnd(phaseName, run)
        void get().saveMissionProgress()
        return
      }

      // 3. 평가 후 누적 snapshot
      // stage1.bestRecordKey === 'bestSurvivalSeconds' 이므로 stage별 키만 기록하면 충분하다.
      // 글로벌 bestSurvivalSeconds는 stage2 종료 시에도 함께 갱신해야 하므로 두 줄 유지하되
      // stage1에서 동일 키 이중 기록되던 버그를 키 비교로 방지.
      if (stage.bestRecordKey !== 'bestSurvivalSeconds') {
        setBestPlayerRecord('bestSurvivalSeconds', runSurvivalSeconds)
      }
      setBestPlayerRecord(stage.bestRecordKey, runSurvivalSeconds)
      if (phaseName === 'gameover') emitSfx({ id: 'gameOver' })

      set({ newlyUnlockedWeaponIds: Object.freeze(diff), newlyUnlockedOutfitIds })
      saveRuntimeProgress()
      void get().saveMissionProgress()

      // 게스트도 랭킹을 제출한다. 실패해도 게임 진행에는 영향이 없다.
      get()._recordRankingRunEnd(phaseName, run)
    },

    // 스테이지 종료를 런 기록에 반영한다. 클리어 후 다음 스테이지가 있으면 이어 갈 수 있으므로
    // 아직 쓰지 않는다(그 스테이지 기록만 쌓아 둔다). 죽음·포기·마지막 스테이지 클리어는 런 끝이다.
    // 같은 런의 종료가 두 번 발화해도 한 번만 쓴다(rankingRun.written === 'ended').
    _recordRankingRunEnd: (phaseName, run) => {
      if (phaseName !== 'cleared') return get().finishRankingRun('end', run, phaseName)
      const s = get()
      const rankingRun = s.rankingRun ?? { id: s.progressRunId, stages: [], written: null, writtenScore: 0 }
      set({ rankingRun: { ...rankingRun, stages: [...rankingRun.stages.filter(stage => stage.stageId !== run.stageId), run] } })
      // Stage 3 escape (Terry 2026-11-22): the run's one ranking write waits for the Nikuo choice so the
      // racer kills can join the score. The stage result row (save) was already written by endStage — it
      // holds no score, so it does not wait. Any other run end (lobby, back button, new run) writes the
      // run without the bonus; a hidden/closed page writes it through the usual pagehide flush.
      // 레이서 구간 스테이지(Stage 3 항상, Stage 6은 6→7 바이크 구간이 켜졌을 때만 — lib/slteraRacerBonus.js).
      if (isRacerLegStage(run.stageId)) {
        set({ deferredStageResult: { stageId: run.stageId, runId: s.progressRunId } })
        return false
      }
      // 이어 갈 수 없는 클리어(마지막 스테이지, 또는 보스 미처치 탈출구 탈출)는 여기서 런이 끝난다.
      // finishRankingRun은 written==='ended' 가드로 로비 복귀 시 재호출돼도 한 번만 쓴다.
      if (!getClearContinuationStageId(run.stageId, { bossDefeated: s.bossDefeated })) return get().finishRankingRun('end', null, 'cleared')
      return false
    },

    // 런의 단 한 번의 랭킹 쓰기. 지나온 스테이지 기록(+ 진행 중이던 스테이지)을 한 배치로 보낸다.
    // reason 'pagehide': 런이 끝나기 전에 페이지가 실제로 내려간다 — 그 순간을 런의 쓰기로 쓴다.
    // pagehide 뒤에도 런이 이어지면(bfcache 복원) 이후 쓰기는 점수가 오른 경우에만 허용한다.
    // 0점 런도 등록한다 — 점수 하한 필터를 두지 않는다.
    // endPhase(optional): 'gameover' | 'cleared' | 'quit' — only for the GA4 run_end result.
    finishRankingRun: (reason = 'end', endRun = null, endPhase = null) => {
      // A real run end settles a deferred Stage 3 result without the racer bonus. pagehide is not an end:
      // the bonus can still follow (written again only because the score went up).
      // QA 샌드박스 런은 랭킹 쓰기가 없다(pagehide 포함). 샌드박스는 rankingRun도 null로 시작한다.
      // 버스 판 도중 런이 끝나면(로비·뒤로가기·새 판) 판은 어느 길이든 끝난다(active false). 실제 런은 지금까지 친 수로 마감한다
      // — 보너스를 버리지 않는다. 샌드박스는 아무것도 쓰지 않는다.
      const bus = get().busRampage
      if (reason !== 'pagehide' && bus?.active) {
        set({ busRampage: { ...bus, active: false, done: true } })
        if (!get().qaSandboxRun && get().deferStage3Result()) return get().finalizeDeferredStageResult({ racerKills: bus.kills }).written
      }
      if (get().qaSandboxRun) return false
      if (reason !== 'pagehide' && get().deferredStageResult) set({ deferredStageResult: null })
      const s = get()
      const rankingRun = s.rankingRun
      if (!rankingRun || rankingRun.written === 'ended') return false
      const live = endRun ?? (['playing', 'paused', 'levelup'].includes(s.phase)
        ? buildRankingRunSnapshot(s, getRuntimeElapsedMs(s.elapsedMs), s.phase).run
        : null)
      let runs = live ? [...rankingRun.stages.filter(stage => stage.stageId !== live.stageId), live] : rankingRun.stages
      // 버스 판 도중 페이지가 내려가면 지금까지 친 수를 얹어 쓴다(rankingRun은 그대로 — 판이 이어지면 마감 때 다시 더한다).
      if (reason === 'pagehide' && bus?.active && s.deferredStageResult?.runId === s.progressRunId) {
        const pagehideBonus = getSlteraRacerBonus(bus.kills, s.deferredStageResult.stageId)
        runs = runs.map(stage => (stage.stageId === s.deferredStageResult.stageId ? { ...stage, score: stage.score + pagehideBonus, stageScore: (stage.stageScore ?? 0) + pagehideBonus, racerBonus: pagehideBonus } : stage))
      }
      if (runs.length === 0) return false
      // GA4 records only complete runs (Terry 2026-10-29): a visibility/pagehide flush is not an end,
      // so it neither sends run_end nor closes analyticsRun. The run's real end sends the one run_end;
      // a page closed for good after pagehide sends none.
      if (reason !== 'pagehide') trackRunEnd(s, runs, endPhase)
      const score = Math.max(...runs.map(stage => stage.score))
      const written = reason === 'pagehide' ? 'pagehide' : 'ended'
      if (rankingRun.written === 'pagehide' && score <= rankingRun.writtenScore) {
        set({ rankingRun: { ...rankingRun, written } })
        return false
      }
      set({ rankingRun: { ...rankingRun, written, writtenScore: score } })
      void get().submitRunToRanking(useAuthStore.getState().user, runs.length === 1 ? runs[0] : runs)
      return true
    },

    // UI API (Nikuo cut, Terry 2026-11-22). The deferral itself happens inside clearStage on a Stage 3
    // escape; this only reports it (true while the Stage 3 ranking write is waiting for the choice).
    deferStage3Result: () => {
      const s = get()
      return !!s.deferredStageResult && s.deferredStageResult.runId === s.progressRunId
    },

    // 「타지 않습니다」 → finalizeDeferredStageResult({ racerKills: 0 }); racer exit → its kills (counted even
    // when the cafeteria was not reached). Adds clamp(racerKills) × 1 to the Stage 3 score and sends the
    // run's ranking write (queued, fire-and-forget). Synchronous; never throws. Safe to call twice.
    finalizeDeferredStageResult: ({ racerKills = 0 } = {}) => {
      const s = get()
      const deferred = s.deferredStageResult
      if (!deferred || deferred.runId !== s.progressRunId || !s.rankingRun) return { ok: false, reason: 'not-deferred', bonus: 0, written: false }
      const bonus = getSlteraRacerBonus(racerKills, deferred.stageId)
      const addBonus = stage => ({ ...stage, score: stage.score + bonus, stageScore: (stage.stageScore ?? 0) + bonus, racerBonus: bonus })
      const stages = s.rankingRun.stages.map(stage => (stage.stageId === deferred.stageId ? addBonus(stage) : stage))
      set({
        deferredStageResult: null,
        rankingRun: { ...s.rankingRun, stages },
        ...(s.escapeResult?.stageId === deferred.stageId ? { escapeResult: { ...s.escapeResult, stageScore: s.escapeResult.stageScore + bonus, totalScore: s.escapeResult.totalScore + bonus, racerBonus: bonus } } : {}),
      })
      // 결과창으로 돌아오는 구간(마을 해변 바이크, lib/slteraRacerBonus.js)은 보류 없는 클리어와 같은 판정으로
      // 이어 갈 수 없을 때만 런을 끝낸다 — 이어 가면 보너스가 escapeResult.totalScore → continuousScoreBase로 넘어간다.
      // 로비로 가는 구간(Stage 3·Stage 6)과 다음 스테이지가 없는 구간은 여기서 런이 끝난다.
      const continues = racerLegReturnsToResult(deferred.stageId) && !!getClearContinuationStageId(deferred.stageId, { bossDefeated: s.bossDefeated })
      const written = continues ? false : get().finishRankingRun('end', null, 'cleared')
      return { ok: true, bonus, written }
    },

    // ── 버스 판(Stage 8 클리어 뒤 기사 컷 → 45초, lib/busRampage.js) ─────────────────────────────
    // 판 내내 phase 'cleared'. gameKey는 올리지 않는다(BGM이 다시 마운트돼 음악이 끊긴다). _onRunEnd·endStage도 다시 부르지 않는다.
    // 점수만: 처치 × 1점(상한 BUS_RAMPAGE.killCap)을 finalizeDeferredStageResult가 Stage 8 점수에 더한다. 골드·XP·드롭·미션 없음.
    // 탑니다: phase 'cleared' + stage8 + 보류된 결과 + 이번 런 첫 판일 때만 시작한다. 시작하면 true.
    startBusRampage: () => {
      const s = get()
      if (s.phase !== 'cleared' || s.currentStageId !== BUS_RAMPAGE_STAGE_ID || s.busRampage != null) return false
      if (s.deferredStageResult?.stageId !== BUS_RAMPAGE_STAGE_ID || !s.deferStage3Result()) return false
      set({ busRampage: { active: true, kills: 0, remainingSec: BUS_RAMPAGE.durationSec, done: false, arrivalSeen: false } })
      return true
    },

    // 장면이 HUD 숫자를 알린다(값이 바뀔 때만 부른다). 진행 중인 판에서만 받는다. 처치 수는 실제 수(스폰 예산으로만 자름)이고 줄지 않는다.
    // 점수 보너스는 마감(finalizeDeferredStageResult)에서 300으로 잘린다.
    reportBusRampage: ({ kills, remainingSec } = {}) => {
      const bus = get().busRampage
      if (!bus?.active) return false
      const nextKills = Math.max(bus.kills, clampRampageKillCount(kills))
      const sec = Number(remainingSec)
      const nextRemaining = Number.isFinite(sec) ? Math.max(0, Math.min(BUS_RAMPAGE.durationSec, sec)) : bus.remainingSec
      if (nextKills === bus.kills && nextRemaining === bus.remainingSec) return false
      set({ busRampage: { ...bus, kills: nextKills, remainingSec: nextRemaining } })
      return true
    },

    // 판 끝(타이머 0): 한 번만 마감한다 → 처치 수로 finalizeDeferredStageResult(랭킹 쓰기 한 번). 두 번째부터는 no-op.
    finishBusRampage: () => {
      const bus = get().busRampage
      if (!bus?.active) return { ok: false, reason: 'not-active', bonus: 0, written: false }
      set({ busRampage: { ...bus, active: false, done: true, remainingSec: 0 } })
      // QA 샌드박스 판은 보류된 결과가 없어 아무것도 쓰지 않는다.
      if (get().qaSandboxRun) return { ok: true, bonus: 0, written: false }
      return get().finalizeDeferredStageResult({ racerKills: bus.kills })
    },

    // 종점 카드(판이 끝난 뒤 기사 한 줄)를 본 것으로 표시한다 — 화면이 다시 마운트돼도 다시 뜨지 않게. 끝난 판에서만.
    markBusRampageArrivalSeen: () => {
      const bus = get().busRampage
      if (!bus?.done || bus.arrivalSeen) return false
      set({ busRampage: { ...bus, arrivalSeen: true } })
      return true
    },

    // 타지 않습니다: 버스 판 없이 보너스 0으로 마감한다(busRampage는 null 그대로).
    declineBusRampage: () => {
      const s = get()
      if (s.busRampage != null || s.deferredStageResult?.stageId !== BUS_RAMPAGE_STAGE_ID) return { ok: false, reason: 'not-offered', bonus: 0, written: false }
      return get().finalizeDeferredStageResult({ racerKills: 0 })
    },

    // DEV 전용 ?qaBusRampage=1: 로비에서 바로 버스 판(샌드박스 — 저장·기록·랭킹·GA4 없음, 더할 Stage 8 점수도 없다).
    startQaBusRampage: () => {
      if (!isQaSandboxAllowed()) return false
      // 진행 중이던 런은 평소처럼 마감한 뒤 샌드박스로 바꾼다(resetGame과 같은 순서).
      get().finishRankingRun('end')
      endStage(get(), 'quit')
      setQaSandboxRunActive(true)
      set((s) => ({
        qaSandboxRun: true,
        qaSandboxGoldBase: s.qaSandboxGoldBase ?? s.goldTotal,
        rankingRun: null,
        deferredStageResult: null,
        gameKey: s.gameKey + 1, // 새 판: 같은 키면 장면이 지난번에 끝난 판을 이어받아 시간이 멈춘다(BusRampageScene runnerForMount)
        currentStageId: BUS_RAMPAGE_STAGE_ID,
        phase: 'cleared',
        pauseSource: null,
        escapeResult: { stageId: BUS_RAMPAGE_STAGE_ID, stageScore: 0, totalScore: 0, timeMs: 0, totalTimeMs: 0 },
        busRampage: { active: true, kills: 0, remainingSec: BUS_RAMPAGE.durationSec, done: false, arrivalSeen: false },
      }))
      return true
    },

    // 제출을 상태로 만든다. 결과를 버리면 실패가 console.warn에서 끝나 플레이어에게 안 보인다.
    // 게임 흐름은 절대 막지 않는다 — 이 함수는 await되지 않고 던지지도 않는다.
    // run은 한 스테이지 기록, 또는 이어 간 런의 스테이지 기록 배열이다(한 번의 배치 쓰기).
    // 화면에는 마지막(최종) 스테이지 기록을 보인다. 결과 반영은 "이 제출이 아직 최신인가"와 계정
    // 일치로만 거른다 — 새 런을 시작해도 끝난 런의 제출 결과가 pending에 묶이지 않게 gameKey로는
    // 거르지 않는다.
    submitRunToRanking: async (user, run) => {
      if (get().qaSandboxRun) return
      const eventAt = Date.now()
      run = Array.isArray(run) ? run.map(stageRun => prepareRankingSubmission(stageRun, eventAt)) : prepareRankingSubmission(run, eventAt)
      const shown = Array.isArray(run) ? run.at(-1) : run
      const pending = { ...shown, uid: user?.uid ?? null, status: 'pending' }
      set({ rankingSubmission: pending })
      const isCurrent = () => get().rankingSubmission === pending && (user?.uid ? useAuthStore.getState().user?.uid === user.uid : !useAuthStore.getState().user?.uid)
      try {
        const rankingUser = user ?? await getRankingUser(user)
        pending.uid = rankingUser?.uid
        pending.anonymous = rankingUser?.isAnonymous === true
        const outcome = await submitRun(rankingUser, run)
        if (isCurrent()) set({ rankingSubmission: { ...shown, uid: rankingUser.uid, anonymous: rankingUser.isAnonymous === true, ...describeSubmission(outcome) } })
      } catch {
        if (isCurrent()) set({ rankingSubmission: { ...pending, status: 'failed', reason: 'network' } })
      }
    },

    // 실패한 제출만 다시 시도한다. 성공/스킵을 다시 쏘면 서버 왕복만 늘고 얻는 게 없다.
    retryRankingSubmission: async () => {
      const captured = get().rankingSubmission
      const currentUser = useAuthStore.getState().user
      const gameKey = get().gameKey
      const visible = captured?.status === 'failed' && (currentUser?.uid ? captured.uid === currentUser.uid : captured.anonymous)
      const retrying = visible ? { ...captured, status: 'pending' } : captured
      if (visible) set({ rankingSubmission: retrying })
      try {
        const outcome = await retryPendingRankings(currentUser)
        if (useAuthStore.getState().user?.uid !== currentUser?.uid) return false
        if (visible && get().gameKey === gameKey && get().rankingSubmission === retrying && (!outcome.uid || captured.uid === outcome.uid)) set({ rankingSubmission: { ...captured, ...describeSubmission(outcome) } })
        return outcome.failed.length === 0 && (outcome.written.length + outcome.skipped.length) > 0
      } catch {
        if (visible && get().rankingSubmission === retrying) set({ rankingSubmission: captured })
        return false
      }
    },

    acknowledgeNewWeaponUnlocks: () => {
      set({ newlyUnlockedWeaponIds: Object.freeze([]) })
    },

    acknowledgeNewOutfitUnlocks: () => {
      set({ newlyUnlockedOutfitIds: Object.freeze([]) })
    },

    dismissProgressSaveWarning: () => set({ progressSaveWarning: null }),

    reconcileCloudProgress: async () => {
      const user = useAuthStore.getState().user
      if (!user?.uid) return false
      try {
        if (!isFirebaseProgressHydrated(user)) await hydrateCloudProgress(user)
        if (useAuthStore.getState().user?.uid !== user.uid) return false
        const saved = await requestCloudProgressSave(user)
        set({ progressSaveWarning: saved ? null : 'save-failed' })
        return saved
      } catch {
        if (useAuthStore.getState().user?.uid === user.uid) set({ progressSaveWarning: 'save-failed' })
        return false
      }
    },

    flushProgressBeforeTransition: async () => {
      // QA 샌드박스 판을 떠날 때는 쓸 것이 없다. 화면 골드만 샌드박스 이전 값으로 되돌린다.
      if (get().qaSandboxRun) {
        settleQaSandboxGold()
        return true
      }
      // Leaving gameplay ends a stage that is still open (back button, pause → lobby).
      endStage(get(), 'quit')
      const user = useAuthStore.getState().user
      if (!user?.uid) return true
      const saved = await flushCloudProgressBeforeSignOut(user)
      if (!saved) set({ progressSaveWarning: 'save-failed' })
      return saved
    },

    gainGold: (amount) => {
      if (!amount) return
      const { goldSession, goldTotal } = get()
      const { gold, goldCarry } = grantRunGold(get(), amount)
      const nextTotal = goldTotal + gold
      set({ goldSession: goldSession + gold, goldTotal: nextTotal, goldCarry })
    },

    // 좀비가 떨어뜨린 단추를 주웠을 때(드롭 1/300은 게임플레이 쪽). 로그인 계정은 판 끝 결과 쓰기에 실리고,
    // 게스트는 골드처럼 세션 메모리에 바로 더한다. 저장은 여기서 하지 않는다.
    addRunButtons: (n = 1) => {
      const before = get().runButtons ?? 0
      const next = clampRunButtons(before, n)
      if (next === before) return 0
      set({ runButtons: next })
      addGuestSessionButtons(next - before)
      return next - before
    },

    spendGold: (amount) => {
      if (!amount || amount < 0) return false
      const { goldTotal } = get()
      if (goldTotal < amount) return false
      const nextTotal = goldTotal - amount
      set({ goldTotal: nextTotal })
      // QA 샌드박스: 화면 숫자만 줄인다(판이 끝나면 settleQaSandboxGold가 되돌린다).
      if (get().qaSandboxRun) return true
      // Mid-stage spending is folded with the stage result; the account total excludes unfolded run gold.
      if (isLiveStageSlotFor(get())) {
        addStageSlotGoldSpent(amount)
        return true
      }
      saveGoldTotal(nextTotal)
      saveRuntimeProgress()
      return true
    },

    purchaseStageVendingItem: (itemId, { machineId = null, stageId = null, gameKey = null } = {}) => {
      const item = getStageVendingItem(itemId)
      if (!item) return { ok: false, reason: 'invalid-item', itemId }
      // QA 샌드박스: 자판기는 화면 속에서만 동작한다(로그인·결과 칸 없이, 지출 기록 없이).
      const qaSandbox = get().qaSandboxRun === true
      if (!qaSandbox) {
        if (!isFirebaseProgressHydrated()) return { ok: false, reason: 'progressUnavailable', itemId }
        const progressUid = getFirebaseProgressRuntimeSnapshot().uid
        const authUid = useAuthStore.getState().user?.uid
        if (!authUid || authUid !== progressUid || !isLiveStageSlotFor(get())) return { ok: false, reason: 'progressUnavailable', itemId }
      }
      let result = { ok: false, reason: 'not-applied', itemId }
      set((s) => {
        const reject = (reason) => { result = { ok: false, reason, itemId }; return s }
        // 자판기 팝업은 NPC 대화처럼 게임을 멈춘(pauseSource='vending') 상태에서 열린다.
        const vendingPaused = s.phase === 'paused' && s.pauseSource === 'vending'
        if (s.phase !== 'playing' && !vendingPaused) return reject('not-playing')
        if (stageId !== null && stageId !== s.currentStageId) return reject('stale-stage')
        if (gameKey !== null && gameKey !== s.gameKey) return reject('stale-run')
        if (!Number.isFinite(s.player.hp) || s.player.hp <= 0) return reject('not-alive')
        const placement = getStageVendingPlacement(s.currentStageId)
        if (!placement) return reject('no-placement')
        if (machineId !== null && machineId !== placement.id) return reject('stale-machine')
        if (!isWithinStageVendingRange(playerPos, placement)) return reject('out-of-range')
        if (getStageVendingRemainingPurchases(item, s.stageVendingPurchasedItemIds) <= 0) return reject('already-purchased')
        if (item.effectType !== 'heal') return reject('unsupported-effect')
        const maxHp = s.player.maxHp
        if (!Number.isFinite(maxHp) || maxHp <= s.player.hp) return reject('full-health')
        if (!Number.isFinite(s.goldTotal) || s.goldTotal < item.priceGold) return reject('insufficient-gold')
        const nextHp = Math.min(maxHp, s.player.hp + item.healHp)
        const nextGold = s.goldTotal - item.priceGold
        // Recorded before synchronous subscribers; a reentrant pickup/click must not
        // spend the entitlement twice. The spend is folded with the stage result.
        if (!qaSandbox) addStageSlotGoldSpent(item.priceGold)
        result = { ok: true, itemId: item.id, machineId: placement.id,
          goldSpent: item.priceGold, hpRestored: nextHp - s.player.hp, nextGold }
        // healFlashToken: the vending heal plays the same picked heal effect as every other recovery (2026-11-15).
        return { player: { ...s.player, hp: nextHp, healFlashToken: (s.player.healFlashToken ?? 0) + 1 }, goldTotal: nextGold,
          stageVendingPurchasedItemIds: [...s.stageVendingPurchasedItemIds, item.id],
          // 구매 직후 팝업을 즉시 닫고 진행을 재개한다(Terry 2026-10-28).
          ...(vendingPaused ? { phase: 'playing', pauseSource: null } : {}) }
      })
      return result
    },

    purchasePassive: (id) => {
      if (!isFirebaseProgressHydrated()) return { ok: false, reason: 'progressUnavailable' }
      // QA 샌드박스 판 도중(골드가 아직 되돌려지지 않음)에는 영구 구매를 막는다 — 샌드박스 골드가 새면 안 된다.
      if (get().qaSandboxGoldBase != null) return { ok: false, reason: 'qaSandbox' }
      const { goldTotal } = get()
      const result = purchasePassiveStorage(id, goldTotal)
      if (!result.ok) return result
      saveGoldTotal(result.nextGold)
      recordFirebaseProgressPurchase({category:'passiveUpgrades',id,price:result.price,nextLevel:result.nextLevel})
      set((s) => ({ goldTotal: result.nextGold, passiveVersion: s.passiveVersion + 1 }))
      saveRuntimeProgress()
      return result
    },

    purchaseWeaponPermanentUpgrade: (id) => {
      if (!isFirebaseProgressHydrated()) return { ok: false, reason: 'progressUnavailable' }
      if (get().qaSandboxGoldBase != null) return { ok: false, reason: 'qaSandbox' }
      const { goldTotal } = get()
      const result = purchaseWeaponPermanentUpgradeStorage(id, goldTotal)
      if (!result.ok) return result
      saveGoldTotal(result.nextGold)
      recordFirebaseProgressPurchase({category:'weaponPermanentUpgrades',id,price:result.price,nextLevel:result.nextLevel})
      const levels = getAllLevels()
      set((s) => ({
        goldTotal: result.nextGold,
        weapons: buildInitialWeapons(levels, { bossPassiveUnlocks: s.bossPassiveUnlocks }),
        passiveVersion: s.passiveVersion + 1,
        levelUpChoiceSerial: s.levelUpChoiceSerial + 1,
      }))
      saveRuntimeProgress()
      return result
    },

    resetPassiveUpgrades: () => {
      if (!isFirebaseProgressHydrated()) return false
      resetPassiveStorage()
      const levels = getAllLevels()
      applyMagnetPassive(levels)
      set((s) => ({
        player: buildInitialPlayer(levels, s.runOutfitId),
        weapons: buildInitialWeapons(levels, { bossPassiveUnlocks: s.bossPassiveUnlocks }),
        growthMultiplier: buildGrowthMultiplier(levels),
        passiveVersion: s.passiveVersion + 1,
        levelUpChoiceSerial: s.levelUpChoiceSerial + 1,
      }))
      saveRuntimeProgress()
      return true
    },

    reloadPersistentProgress: () => {
      if (!isFirebaseProgressHydrated()) return false
      const levels = getAllLevels()
      const bossPassiveUnlocks = loadBossPassiveUnlocks()
      applyMagnetPassive(levels)
      syncStoredWeaponUnlocksFromRecords()
      syncStoredOutfitUnlocksFromRecords()
      set((s) => ({
        goldTotal: loadGoldTotal() + liveStageGoldNet(s),
        // 진행된 판의 옷을 유지한다(판 도중 교체 금지). 다음 resetGame이 새 보유 목록으로 다시 정한다.
        player: buildInitialPlayer(levels, s.runOutfitId),
        weapons: buildInitialWeapons(levels, { bossPassiveUnlocks }),
        bossPassiveUnlocks,
        growthMultiplier: buildGrowthMultiplier(levels),
        passiveVersion: s.passiveVersion + 1,
        progressSaveWarning: consumeFirebaseProgressSaveWarning(),
      }))
      get().hydrateMissionProgress()
      return true
    },

    checkSurvivalMilestone: (elapsedOverrideMs) => {
      const s = get()
      const elapsedMs = Number.isFinite(elapsedOverrideMs)
        ? elapsedOverrideMs
        : getRuntimeElapsedMs(s.elapsedMs)
      const milestones = getStageConfig(s.currentStageId).survivalMilestones ?? SURVIVAL_MILESTONES
      const earned = milestones.filter(
        (milestone) => elapsedMs >= milestone.atMs && !s.survivalMilestonesHit.includes(milestone.atMs),
      )
      if (earned.length === 0) return
      emitSfx({ id: 'milestoneGold' })
      const { gold, goldCarry } = grantRunGold(s, earned.reduce((sum, milestone) => sum + milestone.gold, 0))
      const nextTotal = s.goldTotal + gold
      set({
        goldSession: s.goldSession + gold,
        goldTotal: nextTotal,
        goldCarry,
        survivalMilestonesHit: [
          ...s.survivalMilestonesHit,
          ...earned.map((milestone) => milestone.atMs),
        ],
        recentMilestone: earned[earned.length - 1],
      })
    },

    clearMilestone: () => set({ recentMilestone: null }),

    resumeFromLevelup: () => set((s) => finishLevelupState(s)),

    pauseGame: (source = 'manual') => set((s) => {
      // 잠옷 히트스톱 중에 들어온 일시정지는 그 일시정지로 바꿔 둔다(히트스톱 끝이 멋대로 재개하지 않게).
      if (s.phase === 'paused' && s.pauseSource === PAJAMA_HITSTOP_PAUSE_SOURCE) return { pauseSource: source }
      if (s.phase !== 'playing') return {}
      return { phase: 'paused', pauseSource: source }
    }),

    startQuest: (questId) => {
      const s = get()
      const quest = getQuestDefinition(questId)
      const progress = s.questProgress?.[questId]
      if (s.phase !== 'playing' || !quest || quest.stageId !== s.currentStageId
        || progress?.status !== 'undiscovered') return false
      set({
        questProgress: {
          ...s.questProgress,
          [questId]: { ...progress, status: 'active' },
        },
        questToast: { type: 'started', questId },
      })
      return true
    },

    collectQuestItem: (questId, sourceId) => {
      const s = get()
      const quest = getQuestDefinition(questId)
      const progress = s.questProgress?.[questId]
      const sourceKey = `${questId}:${sourceId}`
      if (s.phase !== 'playing' || !quest || quest.stageId !== s.currentStageId || progress?.status !== 'active'
        || s.questCollectedSourceIds.includes(sourceKey)
        || !matchesQuestItemSource(quest, sourceId)) return false
      set({
        questProgress: {
          ...s.questProgress,
          [questId]: { ...progress, status: 'item-acquired', itemHeld: true },
        },
        questCollectedSourceIds: [...s.questCollectedSourceIds, sourceKey],
        newQuestItemIds: [...s.newQuestItemIds, quest.item.id],
        questToast: { type: 'item', questId },
      })
      return true
    },

    completeQuest: (questId, sourceId) => {
      const s = get()
      const quest = getQuestDefinition(questId)
      const progress = s.questProgress?.[questId]
      if (s.phase !== 'playing' || !quest || quest.stageId !== s.currentStageId || progress?.status !== 'item-acquired'
        || !matchesQuestCompletionSource(quest, sourceId)) return false
      const { gold, goldCarry } = grantRunGold(s, quest.rewardGold)
      const goldTotal = s.goldTotal + gold
      set({
        goldCarry,
        questProgress: {
          ...s.questProgress,
          [questId]: { ...progress, status: 'completed', itemHeld: false },
        },
        questJourneyCompletedIds: [...s.questJourneyCompletedIds, questId],
        newQuestItemIds: s.newQuestItemIds.filter((itemId) => itemId !== quest.item.id),
        goldSession: s.goldSession + gold,
        goldTotal,
        questToast: { type: 'completed', questId },
      })
      get().recordMissionEvent({ type: 'quest_completed' })
      return true
    },

    clearQuestToast: () => set({ questToast: null }),

    markQuestInventorySeen: () => set({ newQuestItemIds: [] }),

    toggleQuestInventory: () => set((s) => {
      if (s.phase === 'playing') return { phase: 'paused', pauseSource: 'quest' }
      if (s.phase === 'paused' && s.pauseSource === 'quest') return { phase: 'playing', pauseSource: null }
      return {}
    }),

    closeQuestInventory: () => set((s) => (
      s.phase === 'paused' && s.pauseSource === 'quest'
        ? { phase: 'playing', pauseSource: null }
        : {}
    )),

    resumeGame: () => set((s) => {
      if (s.phase !== 'paused') return {}
      return { phase: 'playing', pauseSource: null }
    }),

    // 자판기 팝업: NPC 대화와 같은 방식으로 playing일 때만 일시정지(pauseSource='vending')한다.
    // BGM은 phase와 무관하게 계속 재생된다(streamingBgm/Stage1Bgm은 phase를 보지 않는다).
    openStageVending: () => set((s) => (
      s.phase === 'playing' ? { phase: 'paused', pauseSource: 'vending' } : {}
    )),

    closeStageVending: () => set((s) => (
      s.phase === 'paused' && s.pauseSource === 'vending' ? { phase: 'playing', pauseSource: null } : {}
    )),

    // ── 스8 상점 카드(lib/stageShops.js) ─────────────────────────────────────────────────────────────
    // 「가게 열기」 버튼 → 게임 멈춤(pauseSource 'shop'), 자판기·NPC 대화와 같은 방식. BGM은 계속.
    // 반환 { ok, reason } — reason은 evaluateShopOpen 참고(셔터·부서짐·화난 주인·반경 밖이면 열리지 않음).
    openShop: (shopId) => {
      const s = get()
      const check = evaluateShopOpen(s, shopId, shopContextFor(s))
      if (!check.ok) return check
      shopOpenedAtRealMs = realNowMs()
      set({ phase: 'paused', pauseSource: 'shop', openShopId: shopId })
      return { ok: true, reason: null }
    },

    closeShop: () => set((s) => {
      if (s.phase === 'paused' && s.pauseSource === 'shop') return { phase: 'playing', pauseSource: null, openShopId: null }
      return s.openShopId !== null ? { openShopId: null } : {}
    }),

    // 상점에서 하나 산다. 자판기 구매(purchaseStageVendingItem)와 같은 길: 사는 순간 거리 다시 확인, 로그인 판정 같음,
    // goldTotal(메모리)에서 빼고(음수 불가) addStageSlotGoldSpent(값) 한 번 — 새 저장 키·새 저장 시점 없음, 판 끝 결과 쓰기에 접힌다.
    // 카드가 열린 상태(pauseSource 'shop', openShopId === shopId)에서만 산다. 카드가 열리고 300ms 안의 누름과,
    // 직전 구매 뒤 300ms 안의 누름(두 번 누름)은 무시한다(실시간 — 카드 동안 게임 시계는 멈춰 있다).
    // 반환 { ok, reason, itemId, shopId, goldSpent?, nextGold?, onSale?, effect? }.
    // reason = evaluateShopPurchase의 까닭 + 여기서만 내는 것: 'unknown-item' · 'card-just-opened' · 'double-tap'(조용히 무시) ·
    //   'stale-stage' · 'stale-run' · 'not-applied' · 'unavailable'(「문제집 묶음」을 받을 교과서 필드 구독이 없음 — 카드에는 일반
    //   「지금은 살 수 없어요」(shop.reason.blocked)로 보인다, lib/stageShopUi.js REASON_KEYS).
    purchaseShopItem: (shopId, itemId, { stageId = null, gameKey = null } = {}) => {
      const shopItem = getStageShopItem(itemId)
      if (!shopItem) return { ok: false, reason: 'unknown-item', itemId, shopId }
      const nowReal = realNowMs()
      if (nowReal - shopOpenedAtRealMs < SHOP_CARD_INPUT_GUARD_MS) return { ok: false, reason: 'card-just-opened', itemId, shopId }
      if (nowReal - lastShopPurchaseRealMs < SHOP_PURCHASE_DOUBLE_TAP_MS) return { ok: false, reason: 'double-tap', itemId, shopId }
      if (shopItem.effect.kind === SHOP_EFFECT_KINDS.TEXTBOOKS && !hasShopTextbookDropListener()) return { ok: false, reason: 'unavailable', itemId, shopId }
      const qaSandbox = get().qaSandboxRun === true
      let result = { ok: false, reason: 'not-applied', itemId, shopId }
      let textbookDrops = null
      set((s) => {
        const reject = (reason) => { result = { ok: false, reason, itemId, shopId }; return s }
        if (stageId !== null && stageId !== s.currentStageId) return reject('stale-stage')
        if (gameKey !== null && gameKey !== s.gameKey) return reject('stale-run')
        const nowMs = getRuntimeElapsedMs(s.elapsedMs)
        const check = evaluateShopPurchase(s, shopId, itemId, { elapsedSec: nowMs / 1000, playerPosition: playerPos, signedIn: canSpendAccountGoldInRun(s) })
        if (!check.ok) return reject(check.reason)
        const price = check.price
        const nextGold = s.goldTotal - price
        if (!(nextGold >= 0)) return reject('insufficient-gold')
        // 자판기와 같은 자리: 동기 구독자가 다시 들어와도 지출이 두 번 쓰이지 않게 set 안에서 한 번 기록한다.
        if (!qaSandbox) addStageSlotGoldSpent(price)
        lastShopPurchaseRealMs = nowReal
        const seller = getStageShopSeller(s.currentStageId, shopId)
        // 판매처 값(스6 리어카는 같은 itemId를 리어카 효과로 판다 — 스8은 STAGE_SHOP_ITEMS 그대로).
        const effect = (getSellerShopItem(seller, itemId) ?? shopItem).effect
        let player = s.player
        if (effect.kind === SHOP_EFFECT_KINDS.HEAL) {
          player = { ...player, hp: Math.min(player.maxHp, player.hp + effect.hp), healFlashToken: (player.healFlashToken ?? 0) + 1 }
        } else if (effect.kind === SHOP_EFFECT_KINDS.MAX_HP) {
          player = { ...player, maxHp: player.maxHp + effect.hp, hp: player.hp + effect.hp, healFlashToken: (player.healFlashToken ?? 0) + 1 }
        } else if (effect.kind === SHOP_EFFECT_KINDS.BUFF) {
          player = { ...player, buffs: applyBuffPurchase(player.buffs, { itemId, stat: effect.stat, value: effect.value, durationMs: effect.durationMs }, nowMs) }
        } else if (effect.kind === SHOP_EFFECT_KINDS.TEXTBOOKS) {
          textbookDrops = Array.from({ length: effect.count }, (_, i) => {
            const angle = (i / effect.count) * Math.PI * 2
            return { x: playerPos.x + Math.cos(angle) * 0.35, z: playerPos.z + Math.sin(angle) * 0.35, value: effect.xpEach }
          })
        }
        const purchase = Object.freeze({ itemId, shopId, saleKey: check.sale?.saleKey ?? null, saleExtra: check.sale ? check.sale.extraPurchasesPerItem : 0 })
        const stallId = seller?.stallId ?? null
        result = { ok: true, reason: null, itemId, shopId, goldSpent: price, nextGold, onSale: check.onSale, effect: effect.kind }
        return {
          player,
          goldTotal: nextGold,
          shopPurchases: Object.freeze([...s.shopPurchases, purchase]),
          ...(stallId && !s.stallIdsBoughtFrom.includes(stallId) ? { stallIdsBoughtFrom: Object.freeze([...s.stallIdsBoughtFrom, stallId]) } : {}),
        }
      })
      if (textbookDrops) emitShopTextbookDrops(textbookDrops)
      return result
    },

    // 제안: 노점 담당이 추격·예고·난타 중인 주인의 stallId 목록을 넣으면 그동안 상점 카드가 열리지 않는다(기획 §5-5 7).
    setRagingVendorStallIds: (ids) => set((s) => {
      const next = Array.isArray(ids) ? ids.filter((id) => typeof id === 'string' && id) : []
      const same = next.length === s.ragingVendorStallIds.length && next.every((id, i) => id === s.ragingVendorStallIds[i])
      return same ? {} : { ragingVendorStallIds: next.length ? Object.freeze(next) : EMPTY_SHOP_LIST }
    }),

    // 버프 재생(어묵 국물·보라 물약). Game.jsx 고정 스텝이 게임 시계를 밀 때마다 부른다 — 버프가 없으면 바로 돌아간다.
    // 게임 시계 기준이라 일시정지·카드 동안 흐르지 않는다. 0.5 HP씩 조용히 회복한다(회복 이펙트·소리 없음).
    tickPlayerBuffs: (deltaMs) => {
      const s = get()
      const buffs = s.player.buffs
      if (!Array.isArray(buffs) || buffs.length === 0) return
      if (s.phase !== 'playing' || !(deltaMs > 0)) return
      const nowBuffMs = getRuntimeElapsedMs(s.elapsedMs)
      cueBuffEndingWarnings(buffs, nowBuffMs - deltaMs, nowBuffMs) // 남은 3초 '띡-띡'(버프마다 한 번)
      const regenPerSec = getBuffValue(buffs, BUFF_STATS.REGEN, getRuntimeElapsedMs(s.elapsedMs))
      if (!(regenPerSec > 0)) { buffRegenCarryHp = 0; return }
      buffRegenCarryHp += regenPerSec * deltaMs / 1000
      if (buffRegenCarryHp + 1e-9 < BUFF_REGEN_APPLY_STEP_HP) return
      const amount = buffRegenCarryHp
      buffRegenCarryHp = 0
      if (s.player.hp > 0 && s.player.hp < s.player.maxHp) get().healPlayer(amount, { silent: true, flash: false })
    },

    // 쓰러진 학생 대화: playing일 때만 대화용으로 일시정지(pauseSource='dialogue')한다.
    // 일반 일시정지 메뉴와 구분하기 위해 pauseSource로 분기 — HUD가 이 값으로 오버레이를 나눈다.
    openStudentDialogue: (dialogueId, reward = null, subject = {}) => set((s) => {
      if (s.phase !== 'playing') return {}
      return {
        phase: 'paused',
        pauseSource: 'dialogue',
        studentDialogue: {
          dialogueId: typeof dialogueId === 'string' && dialogueId ? dialogueId : 'dialogue.unavailable',
          reward,
          subjectType: subject.subjectType ?? 'student',
          subjectName: subject.subjectName ?? t('hud.tiredStudent', null, '지친 학생'),
        },
      }
    }),

    // 대화용 일시정지일 때만 재개한다. 조사 보상은 이 시점에 한 번만 지급한다.
    closeStudentDialogue: () => set((s) => {
      if (s.pauseSource !== 'dialogue') return {}
      const reward = s.studentDialogue?.reward

      if (reward?.type === 'gold') {
        const { gold, goldCarry } = grantRunGold(s, reward.amount)
        const goldTotal = s.goldTotal + gold
        emitSfx({ id: 'coinCollect' })
        return {
          phase: 'playing',
          pauseSource: null,
          studentDialogue: null,
          goldSession: s.goldSession + gold,
          goldTotal,
          goldCarry,
        }
      }

      if (reward?.type === 'upgrade') {
        emitSfx({ id: 'levelUp' })
        return {
          phase: 'levelup',
          pauseSource: null,
          studentDialogue: null,
          pendingLevelUps: s.pendingLevelUps + 1,
          levelUpChoiceSerial: s.levelUpChoiceSerial + 1,
        }
      }

      return { phase: 'playing', pauseSource: null, studentDialogue: null }
    }),

    // 스테이지1 스토리 인트로 시작: 게임을 멈추고(pauseSource='intro') 첫 대사를 띄운다.
    // pauseSource는 'dialogue'와 구분해 'intro'로 두어 HUD가 일반 일시정지 UI를 숨긴다.
    // 스테이지 인트로 공통 경로 — 대사 목록이 없는 스테이지는 아무 것도 하지 않는다.
    startStageIntro: (stageId) => {
      if (!getStageIntroIds(stageId)) return
      set({ phase: 'paused', pauseSource: 'intro', introDialogue: { index: 0 }, introStageId: stageId })
    },
    startStage1Intro: () => get().startStageIntro('stage1'),

    // 인트로 탭 진행: 다음 대사로. 마지막 대사에서 탭하면 대화창을 닫고 플레이를 시작한다.
    advanceIntro: () => set((s) => {
      if (!s.introDialogue) return {}
      const next = s.introDialogue.index + 1
      const ids = getStageIntroIds(s.introStageId) ?? STAGE1_INTRO_IDS
      if (next >= ids.length) return finishIntroState(s)
      return { introDialogue: { index: next } }
    }),

    // 인트로 건너뛰기: 마지막 대사에서 탭한 것과 똑같이 끝낸다(같은 상태 전이 finishIntroState).
    skipIntro: () => set((s) => (s.introDialogue ? finishIntroState(s) : {})),

    quitPausedRun: () => {
      const s = get()
      if (s.phase !== 'paused') return false
      set({ phase: 'gameover', pauseSource: null })
      get()._onRunEnd('quit')
      return true
    },

    togglePause: () => set((s) => {
      if (s.phase === 'playing') return { phase: 'paused', pauseSource: 'manual' }
      if (s.phase === 'paused' && s.pauseSource === PAJAMA_HITSTOP_PAUSE_SOURCE) return { pauseSource: 'manual' }
      // 대사 상자·스테이지 인트로의 정지는 그 상자만 푼다(보상·상자 정리가 거기 있다). 여기서 풀면 상자가 닫히지 않은 채 싸움이 돈다.
      if (s.phase === 'paused' && (s.pauseSource === 'dialogue' || s.pauseSource === 'intro')) return {}
      if (s.phase === 'paused') return { phase: 'playing', pauseSource: null }
      return {}
    }),

    consumeGuaranteedUpgradeChoices: (keys, choiceSerial) => set((s) => {
      if (s.phase !== 'levelup' || s.levelUpChoiceSerial !== choiceSerial || !Array.isArray(keys)) return {}
      const displayed = new Set(keys)
      const remaining = s.pendingGuaranteedUpgradeChoiceKeys.filter((key) => !displayed.has(key))
      return remaining.length === s.pendingGuaranteedUpgradeChoiceKeys.length
        ? {}
        : { pendingGuaranteedUpgradeChoiceKeys: remaining }
    }),

    discardUnavailableGuaranteedUpgradeChoices: (keys, choiceSerial) => set((s) => {
      if (s.phase !== 'levelup' || s.levelUpChoiceSerial !== choiceSerial || !Array.isArray(keys)) return {}
      const unavailable = new Set(keys)
      const remaining = s.pendingGuaranteedUpgradeChoiceKeys.filter((key) => !unavailable.has(key))
      return remaining.length === s.pendingGuaranteedUpgradeChoiceKeys.length
        ? {}
        : { pendingGuaranteedUpgradeChoiceKeys: remaining }
    }),

    // HUD가 helper가 계산한 노출 ledger를 화면당 한 번만 기록한다.
    // 같은 levelUpChoiceSerial에서는 이미 고정된 choices를 다시 계산하지 않는다.
    recordLevelupAcquireExposure: (keys, choiceSerial) => set((s) => {
      if (s.phase !== 'levelup' || s.levelUpChoiceSerial !== choiceSerial || s.levelUpAcquireExposureSerial === choiceSerial || !Array.isArray(keys)) return {}
      return {
        levelUpAcquireExposureKeys: [...new Set(keys.filter((key) => typeof key === 'string'))],
        levelUpAcquireExposureSerial: choiceSerial,
      }
    }),

    recordLevelupWeaponCycle: (ids, choiceSerial) => set((s) => {
      if (s.phase !== 'levelup' || s.levelUpChoiceSerial !== choiceSerial || s.levelUpWeaponCycleSerial === choiceSerial || !Array.isArray(ids)) return {}
      return {
        levelUpWeaponCycleIds: [...new Set(ids.filter((id) => typeof id === 'string'))],
        levelUpWeaponCycleSerial: choiceSerial,
      }
    }),

    recordLevelupOwnedWeaponCycle: (ids, choiceSerial) => set((s) => {
      if (s.phase !== 'levelup' || s.levelUpChoiceSerial !== choiceSerial || s.levelUpOwnedWeaponCycleSerial === choiceSerial || !Array.isArray(ids)) return {}
      return {
        levelUpOwnedWeaponCycleIds: [...new Set(ids.filter((id) => typeof id === 'string'))],
        levelUpOwnedWeaponCycleSerial: choiceSerial,
      }
    }),

    applyUpgrade: (key) => {
      const effect = UPGRADE_EFFECTS[key]
      const pendingWeaponReplacement = get().pendingWeaponReplacement

      if (pendingWeaponReplacement) {
        const pendingState = get()
        const isOwnedWeaponUpgrade = effect?.kind !== 'acquire'
          && effect?.weapon
          && pendingState.weapons[effect.weapon]?.active === true
        if (!isOwnedWeaponUpgrade) return
        set({ pendingWeaponReplacement: null })
      }

      const recordUpgradeMissionState = () => {
        const state = get()
        get().recordMissionEvent({ type: 'upgrade_selected' })
        get().recordMissionEvent({
          type: 'weapon_state',
          weaponLevel: effect?.weapon ? state.weapons[effect.weapon]?.level : 0,
          activeWeaponCount: Object.values(state.weapons).filter((weapon) => weapon.active).length,
        })
      }

      if (effect?.kind === 'player') {
        if (key === 'moveSpeed') {
          set((s) => ({
            player: { ...s.player, speed: Math.min(s.player.baseSpeed * 1.8, s.player.speed * (1 + 0.10 / 3)) },
            ...finishLevelupState(s),
          }))
        } else if (key === 'maxHealth') {
          set((s) => ({
            player: {
              ...s.player,
              maxHp: s.player.maxHp + 7,
              hp: s.player.hp + 7,
              // +7 HP is a recovery moment too: play the picked heal effect (2026-11-15).
              healFlashToken: (s.player.healFlashToken ?? 0) + 1,
            },
            ...finishLevelupState(s),
          }))
        } else {
          set((s) => finishLevelupState(s))
        }
        recordUpgradeMissionState()
        return
      }

      if (!effect) { set((s) => finishLevelupState(s)); return }

      const { player, weapons } = get()
      if (!isUpgradeAvailable(effect, player.level, weapons, player)) {
        set((s) => finishLevelupState(s))
        return
      }
      if (effect.kind === 'acquire' && Object.values(weapons).filter((weapon) => weapon.active).length === MAX_OWNED_WEAPONS) {
        set({ pendingWeaponReplacement: { upgradeKey: key, weaponId: effect.weapon } })
        return
      }
      const wpn = weapons[effect.weapon]
      set((s) => {
        const chibikoWasActive = s.weapons.chibiko?.active === true
        const acquiringChibiko = effect.kind === 'acquire' && effect.weapon === 'chibiko'
        const guaranteedFollowupKey = effect.kind === 'acquire' && !s.weapons[effect.weapon]?.active
          ? FOLLOWUP_GUARANTEED_UPGRADE_BY_PREREQUISITE[effect.weapon]
          : null
        const pendingGuaranteedUpgradeChoiceKeys = guaranteedFollowupKey
          && !s.pendingGuaranteedUpgradeChoiceKeys.includes(guaranteedFollowupKey)
          ? [...s.pendingGuaranteedUpgradeChoiceKeys, guaranteedFollowupKey]
          : s.pendingGuaranteedUpgradeChoiceKeys
        const boost = getChibikoAllWeaponBoost(s.weapons.chibiko?.permanentUpgradeLevel ?? 0)
        const passiveMultiplier = effect.kind === 'damage' ? (wpn.bossPassiveDamageMultiplier ?? 1) : 1
        const upgraded = applyUpgradeWithChibikoBoost(
          wpn,
          passiveMultiplier === 1 || Number.isFinite(effect.damageMultiplier) ? effect : { ...effect, dmg: effect.dmg * passiveMultiplier },
          boost,
        )

        if (acquiringChibiko) {
          return {
            weapons: Object.fromEntries(Object.entries({ ...s.weapons, chibiko: upgraded }).map(([id, weapon]) => [
              id,
              id === 'chibiko' || !weapon.active ? weapon : applyChibikoAllWeaponBoost(weapon, boost),
            ])),
            pendingGuaranteedUpgradeChoiceKeys,
            ...finishLevelupState(s),
          }
        }

        return {
          weapons: {
            ...s.weapons,
            [effect.weapon]: chibikoWasActive && effect.kind === 'acquire'
              ? applyChibikoAllWeaponBoost(upgraded, boost)
              : upgraded,
          },
          pendingGuaranteedUpgradeChoiceKeys,
          ...finishLevelupState(s),
        }
      })
      recordUpgradeMissionState()
    },

    cancelWeaponReplacement: () => {
      if (!get().pendingWeaponReplacement) return false
      set({ pendingWeaponReplacement: null })
      return true
    },

    confirmWeaponReplacement: (discardWeaponId) => {
      const { pendingWeaponReplacement, player, weapons, bossPassiveUnlocks } = get()
      const effect = UPGRADE_EFFECTS[pendingWeaponReplacement?.upgradeKey]
      const activeCount = Object.values(weapons).filter((weapon) => weapon.active).length
      if (effect?.kind !== 'acquire'
        || activeCount !== MAX_OWNED_WEAPONS
        || !canDiscardForUpgrade(effect, discardWeaponId, player.level, weapons, player)) return false

      const levels = loadRuntimePassiveLevels()
      const resetWeapon = buildInitialWeapons(levels, {
        applyPermanent: isFirebaseProgressHydrated(),
        bossPassiveUnlocks,
      })[discardWeaponId]
      set((s) => ({
        weapons: {
          // 치비코를 버리면 다른 무기에 얹어 둔 응원(+10~13%)도 같이 끝난다.
          ...(discardWeaponId === 'chibiko'
            ? Object.fromEntries(Object.entries(s.weapons).map(([id, weapon]) => [id, removeChibikoAllWeaponBoost(weapon)]))
            : s.weapons),
          [discardWeaponId]: { ...resetWeapon, active: false, level: 0 },
        },
        pendingWeaponReplacement: null,
      }))
      get().applyUpgrade(pendingWeaponReplacement.upgradeKey)
      return true
    },

    discardPendingWeapon: () => {
      if (!get().pendingWeaponReplacement) return false
      set((s) => ({ pendingWeaponReplacement: null, ...finishLevelupState(s) }))
      return true
    },

    cheatAcquireWeapon: (id) => {
      if (!WEAPON_CATALOG[id]) return false
      // 랭킹 판 치트 경로 차단: QA 샌드박스 판(테스트 페이지) 또는 DEV 빌드만.
      if (get().qaSandboxRun !== true && !import.meta.env.DEV) return false
      set((s) => {
        const wpn = s.weapons[id]
        if (!wpn) return {}
        const acquired = { ...wpn, active: true, level: Math.max(1, wpn.level ?? 0) }
        const acquiringChibiko = id === 'chibiko' && !s.weapons.chibiko?.active
        const chibikoActive = s.weapons.chibiko?.active || acquiringChibiko
        const boost = getChibikoAllWeaponBoost(s.weapons.chibiko?.permanentUpgradeLevel ?? 0)
        if (acquiringChibiko) {
          return {
            weapons: Object.fromEntries(Object.entries({ ...s.weapons, [id]: acquired }).map(([weaponId, weapon]) => [
              weaponId,
              weaponId === 'chibiko' || !weapon.active ? weapon : applyChibikoAllWeaponBoost(weapon, boost),
            ])),
          }
        }
        return {
          weapons: {
            ...s.weapons,
            [id]: chibikoActive && id !== 'chibiko' ? applyChibikoAllWeaponBoost(acquired, boost) : acquired,
          },
        }
      })
      return true
    },

    // 보스 — 스폰마다 생존 보스 수 +1(더블 보스는 두 번 호출). bossSpawned는 최초 등장 표식(HUD 경고 해제 등).
    spawnBoss: () => set((s) => ({ bossSpawned: true, bossAliveCount: s.bossAliveCount + 1 })),

    activateEscapePortal: () => set({ escapePortalActive: true }),
    spawnMatilda: () => set({ matildaSpawned: true }),

    // 보스 처치 시 호출(Enemy.jsx). 마지막 생존 보스를 잡은 그 순간 이번 스테이지 점수의 20%를
    // bossBonus로 고정한다(Terry 2026-11-21). 스테이지 클리어/런 종료는 하지 않는다.
    // bossAliveCount=0 가드가 중복 기록·중복 보너스·징글 반복을 막는다.
    recordBossDefeat: (bossType) => {
      const s = get()
      if (bossType != null && bossType !== getStageConfig(s.currentStageId).bossType) return false
      if (s.phase !== 'playing' || s.bossAliveCount <= 0) return false
      const remaining = Math.max(0, s.bossAliveCount - 1)
      if (remaining > 0) {
        set({ bossAliveCount: remaining })
        return true
      }
      // 처치 순간의 이번 스테이지 점수(랭킹 체크포인트와 같은 값, 런타임 시계 기준)에서 보너스를 뗀다.
      const atKill = buildRankingRunSnapshot(s, getRuntimeElapsedMs(s.elapsedMs), 'playing').run.stageScore
      set({ bossAliveCount: 0, bossDefeated: true, bossBonus: getBossKillBonusFromStageScore(atKill) })
      emitSfx({ id: 'bossClearJingle' })
      return true
    },

    clearStage: () => {
      const s = get()
      if (s.phase !== 'playing') return false
      const { run } = buildRankingRunSnapshot(s, getRuntimeElapsedMs(s.elapsedMs), 'cleared')
      set({ phase: 'cleared', pauseSource: null, escapeResult: {
        stageId: run.stageId, stageScore: run.stageScore, totalScore: run.score,
        timeMs: run.timeMs, totalTimeMs: run.globalTimeMs,
      } })
      emitSfx({ id: 'stageClear' })
      if (!s.qaSandboxRun) trackEvent('stage_clear', { stage_id: run.stageId, boss_defeated: s.bossDefeated === true })
      get()._onRunEnd('cleared')
      return true
    },

    continueToNextStage: async () => {
      const s = get()
      if (s.phase !== 'cleared' || !s.escapeResult) return false
      // QA 샌드박스 판은 다음 스테이지로 이어 가지 않는다(결과 화면 → 로비 또는 다시 하기만).
      if (s.qaSandboxRun) return false
      // 보스 미처치(탈출구 탈출)면 다음 스테이지 조건 미달 — 결과창도 버튼을 숨긴다.
      const nextStageId = getClearContinuationStageId(s.currentStageId, { bossDefeated: s.bossDefeated })
      if (!nextStageId) return false
      if (!await get().flushProgressBeforeTransition()) return false
      if (get().progressRunId !== s.progressRunId || get().phase !== 'cleared') return false
      // 저장을 기다리는 동안 로비로 나갔으면 런은 이미 마감됐다 — 로비 뒤에서 다음 스테이지를 열지 않는다.
      if (get().rankingRun?.written === 'ended') return false
      return get().resetGame(nextStageId, { preserveQuestJourney: true, preserveContinuousScore: true, unlockedByRunBossDefeat: true })
    },

    clearStageAndStartNext: () => get().continueToNextStage(),

    // 결과창·빠른 재시작의 「다시시작」: 방금 하던 스테이지를 새 판으로 다시 연다.
    // currentStageId는 resetGame의 해금 관문(로비 해금 또는 보스 처치 이어 가기)을 통과해야만 바뀌므로,
    // 그 스테이지를 다시 여는 것은 새 해금이 아니다. 게스트는 저장 기록이 {}라 이어 가기로 들어간
    // Stage 2+를 저장 기록으로 다시 확인하면 거절됐다(「다시시작」 무반응). 로비 진입은 이 옵션을 쓰지 않는다.
    restartCurrentStage: () => get().resetGame(get().currentStageId, { restartCurrentStage: true }),

    // 게임 리셋. gameKey를 올려 Physics 트리를 새로 마운트한다.
    resetGame: (stageId = DEFAULT_STAGE_ID, { preserveQuestJourney = false, preserveContinuousScore = false, unlockedByRunBossDefeat = false, qaSandbox = false, restartCurrentStage = false } = {}) => {
      // QA 샌드박스(lib/qaSandbox.js): DEV 빌드에서만, 비공개 스테이지만, 새 판으로만 연다.
      // 샌드박스 판에서 같은 스테이지를 다시 하기(결과창·빠른 재시작 버튼은 resetGame(currentStageId)만 부른다)는
      // 샌드박스 그대로 다시 연다. 프로덕션에서는 isQaSandboxAllowed()가 상수 false라 이 분기가 열리지 않는다.
      const restartingQaSandbox = qaSandbox !== true && get().qaSandboxRun === true && stageId === get().currentStageId
      const sandbox = (qaSandbox === true || restartingQaSandbox) && isQaSandboxAllowed()
      if (qaSandbox === true && !sandbox) return false
      // 테스트 페이지 로드(lib/testSession.js)는 샌드박스 판만 연다 — 새 판·일반 판 재시작·이어 가기 전부 거절.
      if (isTestSession() && !sandbox) return false
      if (sandbox) {
        if (!isQaSandboxStageId(stageId) || preserveContinuousScore) return false
      } else if (!isStageVisible(stageId)) {
        // Reject before resolving fallback config, resetting refs, or creating/checkpointing a run.
        return false
      }
      const nextStageId = getStageConfig(stageId).id
      // 이어 가기(continueToNextStage)는 이번 런의 보스 처치가 해금 증거다. 저장 기록만 보면
      // 게스트·진행도 미수화 계정은 records가 {}라 보스를 잡고도 다음 스테이지가 막혔다.
      const unlockedThisRun = unlockedByRunBossDefeat === true && preserveContinuousScore === true
        && get().phase === 'cleared' && get().bossDefeated === true
        && getClearContinuationStageId(get().currentStageId, { bossDefeated: true }) === nextStageId
      // 「다시시작」(restartCurrentStage): 이번 세션에 이미 관문을 통과해 들어온 그 스테이지만 새 판으로 다시 연다.
      // 비공개(샌드박스) 스테이지는 위 isStageVisible에서 이미 걸러지고, 샌드박스 재시작은 위 sandbox 분기가 맡는다.
      const restartingEnteredStage = restartCurrentStage === true && !preserveContinuousScore
        && stageId === get().currentStageId && nextStageId === get().currentStageId
      if (!sandbox && !unlockedThisRun && !restartingEnteredStage && !isStageUnlocked(nextStageId, isFirebaseProgressHydrated() ? loadPlayerRecords() : {})) return false
      // A new run replaces the current one: an unfinished run (restart mid-play, or a clear the player
      // did not continue) still gets its one ranking write now. A stage continuation is the same run.
      if (!preserveContinuousScore) get().finishRankingRun('end')
      // A stage still open (restart mid-play) gets its one result write before the slot is replaced.
      endStage(get(), 'quit')
      // 샌드박스 → 일반 판으로 바뀌면 샌드박스 골드를 먼저 걷어 낸다. 샌드박스 재시작은 처음 떠 둔 값을 유지한다.
      if (!sandbox) settleQaSandboxGold()
      setQaSandboxRunActive(sandbox)
      resetRuntimeRefs(getPlayerStartPosition(nextStageId))
      const progressReady = isFirebaseProgressHydrated()
      const progressRunId = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
      const uid = useAuthStore.getState().user?.uid
      // 샌드박스는 스테이지 결과 칸(기기 사본·클라우드 결과)을 열지 않는다.
      if (uid && !sandbox) openStageSlot({ uid, runId: progressRunId, stageId: nextStageId })
      const levels = loadRuntimePassiveLevels()
      const bossPassiveUnlocks = progressReady ? loadBossPassiveUnlocks() : get().bossPassiveUnlocks
      applyMagnetPassive(levels)
      // 소급 해금 지급도 쓰기다 — 샌드박스 판 시작에서는 하지 않는다.
      if (!sandbox) {
        syncStoredWeaponUnlocksFromRecords()
        syncStoredOutfitUnlocksFromRecords()
      }
      // 판 시작 옷 고정: 저장된 옷이 보유 목록에 있으면 그 옷, 아니면 default (저장값은 그대로 둔다).
      // "다음 스테이지 계속"은 같은 판이라 이전 스테이지의 옷을 그대로 입는다.
      const runOutfitId = preserveContinuousScore ? get().runOutfitId : resolveRunOutfitId()
      resetShopRuntimeTimers()
      set((s) => ({
        runOutfitId,
        xpCarry:     0,
        goldCarry:   0,
        matildaDeathBlocksLeft: preserveContinuousScore ? (s.matildaDeathBlocksLeft ?? 0) : getOutfitStats(runOutfitId).matildaDeathBlocks,
        pajamaGuardUntilMs: -1,
        pajamaGuardPhase: null,
        pajamaGuardAtMs: -1,
        pajamaShove: null,
        newlyUnlockedOutfitIds: [],
        player:      buildInitialPlayer(levels, runOutfitId),
        weapons:     buildInitialWeapons(levels, { applyPermanent: progressReady, bossPassiveUnlocks }),
        bossPassiveUnlocks,
        inucon: null,
        growthMultiplier: buildGrowthMultiplier(levels),
        phase:       'playing',
        pauseSource: null,
        studentDialogue: null,
        introDialogue: null,
        introStageId: 'stage1',
        elapsedMs:   0,
        currentStageId: nextStageId,
        progressRunId,
        bossSpawnSec: getBossSpawnSec(nextStageId),
        bossSpawned: false,
        bossAliveCount: 0,
        bossDefeated: false,
        escapePortalActive: false,
        matildaSpawned: false,
        deathCause: null,
        bossBonus: 0,
        continuousScoreBase: preserveContinuousScore ? (s.escapeResult?.totalScore ?? s.continuousScoreBase) : 0,
        continuousTimeBase: preserveContinuousScore ? (s.escapeResult?.totalTimeMs ?? s.continuousTimeBase) : 0,
        escapeResult: null,
        godMode: false,
        gameKey:     s.gameKey + 1,
        stageVendingPurchasedItemIds: [],
        // 스8 상점·부서진 노점: 새 판·다음 스테이지는 빈 상태로 시작한다(버프는 위 buildInitialPlayer가 비운다).
        ...SHOP_RUN_STATE_CLEARED,
        goldSession: 0,
        runButtons:  0,
        runKills:    0,
        runBossKills: 0,
        runLevelUps: 0,
        newlyUnlockedWeaponIds: [],
        rankingRun: sandbox ? null : preserveContinuousScore && s.rankingRun ? s.rankingRun : { id: progressRunId, stages: [], written: null, writtenScore: 0 },
        deferredStageResult: null,
        busRampage: null,
        sessionRunCount: preserveContinuousScore || sandbox ? s.sessionRunCount : s.sessionRunCount + 1,
        qaSandboxRun: sandbox,
        qaSandboxGoldBase: sandbox ? (s.qaSandboxGoldBase ?? s.goldTotal) : null,
        survivalMilestonesHit: [],
        recentMilestone: null,
        pendingLevelUps: 0,
        levelUpChoiceSerial: s.levelUpChoiceSerial + 1,
        levelUpAcquireExposureKeys: [],
        levelUpAcquireExposureSerial: -1,
        levelUpWeaponCycleIds: [],
        levelUpWeaponCycleSerial: -1,
        levelUpOwnedWeaponCycleIds: [],
        levelUpOwnedWeaponCycleSerial: -1,
        pendingGuaranteedUpgradeChoiceKeys: [],
        pendingWeaponReplacement: null,
        questProgress: createStageQuestProgress(nextStageId),
        questJourneyCompletedIds: preserveQuestJourney ? s.questJourneyCompletedIds : [],
        questToast: null,
        newQuestItemIds: [],
        questCollectedSourceIds: [],
        missionEventKeys: [],
        missionKillKeys: [],
        missionSpecialEnemySpawns: [],
      }))
      // 2026-11-10 Terry: "0점이라도 스테이지에 진입했으면 누적랭킹에 남겨 — 그 순간에 무조건 기록해."
      // 스테이지가 시작되는 바로 이 순간 0점 엔트리를 무조건 쓴다(점수·로그인·중복 조건 없음).
      // 런 끝/pagehide 쓰기만 믿으면 탭을 닫은 게스트가 익명 로그인 중에 페이지가 내려가 끝내 등록되지
      // 않았다(11-09 실게임 로드 5, 랭킹 0). 게스트 익명 유저는 이 fire-and-forget 안에서 기다려 만들고,
      // 그래서 뒤의 pagehide 쓰기는 비동기 로그인 없이 바로 나간다. 버킷별 최고점 병합(submitRun)이
      // 기존 더 높은 기록을 지키고, rankingRun.written을 건드리지 않아 런 끝 쓰기는 그대로 나간다.
      // 런 종료가 아니므로 GA4 run_end도 보내지 않는다.
      // QA 샌드박스 판은 여기서 끝난다: 입장 랭킹 쓰기·미션·GA4 run_start·플레이 활동 기록을 모두 건너뛴다.
      if (sandbox) return true
      try {
        const entered = get()
        const { run: entryRun } = buildRankingRunSnapshot(entered, 0, 'playing')
        const priorStages = (entered.rankingRun?.stages ?? []).filter(stage => stage.stageId !== entryRun.stageId)
        void get().submitRunToRanking(useAuthStore.getState().user, priorStages.length > 0 ? [...priorStages, entryRun] : entryRun)
      } catch (error) {
        if (typeof console !== 'undefined') console.warn('[ranking] stage entry write failed to start', error)
      }
      get().recordMissionEvent({ type: 'stage_started', stageId: nextStageId })
      if (!preserveContinuousScore) trackRunStart(nextStageId, get())
      // Nothing is uploaded at run start (Terry 2026-11-21): the play activity stays in memory and goes
      // out with the stage result, the run's single write.
      recordRuntimePlayActivity(nextStageId)
      return true
    },
  }))
)

// 판 도중에는 클라우드에 쓰지 않는다(Terry 2026-11-19). 바뀐 숫자만 기기 칸에 비춘다(칸이 초당 1회로 묶는다).
useGameStore.subscribe(
  state => `${state.progressRunId}|${state.runKills}|${state.goldSession}|${state.runButtons}|${state.runLevelUps}|${state.runBossKills}|${state.bossDefeated}|${Math.floor(state.elapsedMs / 1000)}`,
  () => {
    const state = useGameStore.getState()
    if (!['playing','paused','levelup'].includes(state.phase) || !isLiveStageSlotFor(state)) return
    setStageSlotTotals(computeStageTotals(state, getLiveStageSlot().stageId, state.phase))
  },
)

// 스8 상점 버프 거울: 프레임 경로(무기 명중·이동·줍기)가 스토어를 읽지 않고 버프 배율을 얻는다(lib/playerBuffs.js).
useGameStore.subscribe(
  state => state.player.buffs,
  setRuntimePlayerBuffs,
  { fireImmediately: true },
)

// ── 스8 상점 UI·노점 담당용 API (화면은 uimini) ──────────────────────────────────────────────────────
// 선택자는 스토어 상태 + 게임 시계(gameRuntimeTime) + 로사리 위치(refs.playerPos)를 읽고 매번 새 객체를 돌려준다.
// React에서는 자판기 프롬프트처럼 짧은 주기(100ms)로 getState()에 불러 쓰거나 useShallow로 감싼다.

// 반짝 세일 「떨이 손님」(lib/expansionSpawns.js 'sale_crowd')이 이 세일 일정과 같은 판매처로 가게 한다:
// 지금 창의 판매처(부서진 노점 건너뛰기 포함)를 돌려주고, 세일이 없으면(셔터 뒤 'nearest' 줄, 스8 밖) null → 그쪽 기본 규칙.
setSaleCrowdShopResolver(({ stageId, sec }) => {
  if (!hasStageShops(stageId)) return null
  return getFlashSaleAt(stageId, sec, useGameStore.getState())?.shopId ?? null
})

// 노점이 부서져 가게가 닫혔는가. stallId = 노점 장애물 id(예 'exp_s8_stall_wa3'); shopId('kingBungeoppang')도 받는다.
export function isStallShopClosed(stallId, state = useGameStore.getState()) {
  const broken = state.brokenStallIds
  if (!Array.isArray(broken) || broken.length === 0 || typeof stallId !== 'string') return false
  if (broken.includes(stallId)) return true
  const seller = findShopSellerByStallId(stallId)
  return !!seller?.stallId && broken.includes(seller.stallId)
}

// 반경 안에서 가장 가까운 판매처. { shopId, nameKo, kind, stallId, canOpen, reason } | null.
// canOpen=false면 버튼을 띄우지 않는다(reason: 'shutter' | 'shop-closed' | 'vendor-raging' | 'not-playing').
export function selectShopInRange(state) {
  const ctx = shopContextFor(state)
  const seller = findSellerInRange(state.currentStageId, ctx.playerPosition)
  if (!seller) return null
  const check = evaluateShopOpen(state, seller.shopId, ctx)
  return { shopId: seller.shopId, nameKo: seller.nameKo, kind: seller.kind, stallId: seller.stallId, canOpen: check.ok, reason: check.reason }
}

// 이 판매처를 지금 열 수 있는가. { ok, reason }.
export function selectCanOpenShop(state, shopId) {
  return evaluateShopOpen(state, shopId, shopContextFor(state))
}

// 이 품목을 지금 살 수 있는가(카드가 열린 상태 기준). { ok, reason, price, listPrice, onSale, remaining, limit }.
export function selectCanBuyShopItem(state, shopId, itemId) {
  const out = { ...evaluateShopPurchase(state, shopId, itemId, shopContextFor(state)) }
  delete out.sale
  return out
}

// 판매처의 품목 줄(세일 값 적용). [{ itemId, nameKo, effect, listPrice, price, onSale, remaining, limit, canBuy, reason }].
export function selectShopItems(state, shopId) {
  const seller = getStageShopSeller(state.currentStageId, shopId)
  if (!seller) return []
  const ctx = shopContextFor(state)
  return seller.itemIds.map((itemId) => {
    const shopItem = getSellerShopItem(seller, itemId)
    const check = evaluateShopPurchase(state, shopId, itemId, ctx)
    return {
      itemId, nameKo: shopItem?.nameKo ?? itemId, effect: shopItem?.effect ?? null,
      listPrice: check.listPrice, price: check.price, onSale: check.onSale, remaining: check.remaining, limit: check.limit,
      canBuy: check.ok, reason: check.reason,
    }
  })
}

// 적용 중인 버프(능력치마다 가장 센 것 하나) [{ stat, itemId, value, durationMs, remainingMs, remainingSec }].
export function selectActivePlayerBuffs(state) {
  return getActiveBuffSummary(state.player?.buffs, getRuntimeElapsedMs(state.elapsedMs))
}

// 지금 반짝 세일. { saleKey, index, shopId, phase: 'warning' | 'active', startSec, endSec, secondsLeft, priceMultiplier, extraPurchasesPerItem } | null.
export function selectFlashSale(state) {
  return getFlashSaleAt(state.currentStageId, getRuntimeElapsedMs(state.elapsedMs) / 1000, state)
}

// 205초 셔터가 내려갔는가.
export function selectShopShutterDown(state) {
  return isShopShutterDown(state.currentStageId, getRuntimeElapsedMs(state.elapsedMs) / 1000)
}

// 판매처가 닫혔는가(부서진 노점).
export function selectShopClosed(state, shopId) {
  return isSellerClosed(getStageShopSeller(state.currentStageId, shopId), state.brokenStallIds)
}

// 로사리의 지금 이동 속도(이동 속도 버프 포함, 기존 1.8 상한 뒤에 곱함). 노점 주인 추격(현재 속도 × 1.6)이 읽을 값.
// 마틸다 돌진 속도는 이 값을 쓰지 않는다(player.speed 그대로).
// HUD: 기사 컷(버스 판 제안)을 띄울 때 — Stage 8 클리어 화면, 이번 런의 Stage 8 결과가 기사 선택을 기다리는 중, 버스 판은 아직.
export function selectBusRampageOfferPending(state) {
  const deferred = state.deferredStageResult
  return state.phase === 'cleared' && state.currentStageId === BUS_RAMPAGE_STAGE_ID && state.busRampage == null
    && deferred?.stageId === BUS_RAMPAGE_STAGE_ID && deferred.runId === state.progressRunId
}

export function selectPlayerMoveSpeed(state) {
  const speed = state.player?.speed ?? 0
  const mul = getBuffValue(state.player?.buffs, BUFF_STATS.MOVE_SPEED, getRuntimeElapsedMs(state.elapsedMs))
  return mul === 1 ? speed : speed * mul
}

// 하나코 치명타 피해 보너스(Terry 2026-10-31) — 전 무기 공용 치명타 헬퍼에 반영한다.
useGameStore.subscribe(
  state => getHanakoCritDamageBonus(state.weapons),
  setCriticalDamageBonus,
  { fireImmediately: true },
)

// 테스트 페이지의 샌드박스 빌드 프리셋(lib/qaRunBuild.js)이 판 시작 직후 같은 규칙으로 다시 만들 때 쓴다. 다른 곳에서 쓰지 않는다.
export const _qaBuildHelpers = Object.freeze({ buildInitialWeapons, buildGrowthMultiplier, applyMagnetPassive })
