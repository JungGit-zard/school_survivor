// 스테이지 한 판에 무엇이 나오는가 — 스테이지 데이터에서만 만든다(2026-12-20 Terry 일반성 규칙).
//
// 진입 예열(lib/runtimePrewarm.js 등록의 when)과 진입 미리 받기(lib/stageEntryRunAssets.js 곡 목록)가 이 프로필 하나를 읽는다.
// 손으로 쓴 스테이지 목록이 없다: 새 스테이지·보스·이벤트는 스테이지 데이터(아래 정본)에 들어가는 순간 여기에 나타난다.
//
// 정본(데이터가 사는 곳):
//  - lib/stageConfig.js STAGE_CONFIGS — 스1~5 직접 + 스6~10 lib/expansionContent.js DATA.stages(getExpansionStageConfig).
//    bossType, matildaSec, escapePortalSec, clearBonusRound(보너스 판), busHazard/flashSale/popCannon(위험 요소)
//  - lib/burstEvents.js getRuntimeSpawnEventsForStage — 실제 런타임 스폰 표(보스 등장 이벤트 포함, 확장은 DATA.stages[].events/bonusEvents)
//  - lib/waveTimelines.js getDefaultWavePhases — 웨이브 가중치 표
//  - lib/stageRosterRotation.js getStageRotationRoster — 로스터 순환 종
//  - lib/santaEvent.js getSantaRuntimeEvents — 계절 좀비(날짜에 따라)
//  - lib/expansionContent.js EXPANSION_BOSSES / lib/stage5ViceBoss.js AUTHORED_ATTACK_BOSSES — 보스 패턴(special)·소환
//  - lib/expansionContent.js getExpansionStageHazards — 비보스 위험 요소(스6 훈화 H06)
//  - lib/weaponCatalog.js — 무기 풀(스테이지별 제한 데이터가 없어 모든 스테이지가 같은 풀이다)
//  - lib/stageConfig.js getStageStoryCuts — 판 위 클리어 컷 장면(스테이지 데이터 storyCuts, 스6 구출 컷)
//  - lib/quests.js getStageQuestDefinitions — 스테이지 퀘스트(있으면 기능 'quests': 퀘스트 물건 표식이 판 도중 나타난다)
//  - stageHasDancingDoge(아래) — 60초 춤추는 도지 이벤트(기능 'dancingDoge': 처치하면 보물상자가 판 도중 떨어진다).
//    고전 스테이지(lib/expansionContent.js EXPANSION_STAGES에 없는 판)만 — Enemies.jsx 스폰 게이트도 이 함수를 쓴다.
import { STAGE_CONFIGS, getStageStoryCuts } from './stageConfig.js'
import { EXPANSION_BOSSES, getExpansionStageHazards, isExpansionStage } from './expansionContent.js'
import { AUTHORED_ATTACK_BOSSES } from './stage5ViceBoss.js'
import { getRuntimeSpawnEventsForStage, isBossType } from './burstEvents.js'
import { getDefaultWavePhases } from './waveTimelines.js'
import { getStageRotationRoster } from './stageRosterRotation.js'
import { getSantaRuntimeEvents } from './santaEvent.js'
import { isChiefType } from './stageChiefContent.js'
import { getAllWeaponIds } from './weaponCatalog.js'
import { getStageQuestDefinitions } from './quests.js'

/** 60초 춤추는 도지 이벤트(→ 보물상자)가 도는 스테이지인가: 확장 스테이지(자기 이벤트 표를 쓴다)가 아닌 판. */
export function stageHasDancingDoge(stageId) {
  return !isExpansionStage(stageId)
}

const uniq = (list) => [...new Set(list.filter((x) => typeof x === 'string' && x))]

/** 보스 정의(패턴·소환). 확장 보스와 스5 작성 공격 보스. 스1~4 고전 보스는 패턴 데이터가 없다(null). */
export function getBossDefinition(type) {
  return EXPANSION_BOSSES[type] ?? AUTHORED_ATTACK_BOSSES[type] ?? null
}

function summonTypes(boss) {
  const s = boss?.summon
  if (!s) return []
  return uniq([s.type, ...(Array.isArray(s.types) ? s.types : [])])
}

function eventTypes(events) {
  const out = []
  for (const evt of events ?? []) {
    if (!evt) continue
    out.push(evt.type)
    if (Array.isArray(evt.mixedTypes)) out.push(...evt.mixedTypes)
  }
  return out
}

function waveTypes(stageId) {
  const out = []
  for (const phase of getDefaultWavePhases(stageId) ?? []) out.push(...Object.keys(phase?.weights ?? {}))
  return out
}

/**
 * 스테이지 한 판의 프로필. 모르는 스테이지는 빈 프로필(stage1로 돌리지 않는다).
 * date = 계절 좀비 판단 날짜(런타임과 같은 기본값 — 판 시작 시각).
 */
export function getStageRunProfile(stageId, { date = new Date() } = {}) {
  const config = Object.hasOwn(STAGE_CONFIGS, stageId) ? STAGE_CONFIGS[stageId] : null
  if (!config) {
    return Object.freeze({
      stageId: stageId ?? null, known: false, bossTypes: Object.freeze([]), bossSpecials: Object.freeze([]), summonTypes: Object.freeze([]),
      enemyTypes: Object.freeze([]), chiefTypes: Object.freeze([]), seasonalEnemyTypes: Object.freeze([]),
      weaponIds: Object.freeze(getAllWeaponIds()), features: Object.freeze([]), clearBonusRounds: Object.freeze([]), storyCuts: Object.freeze([]),
    })
  }
  const spawnEvents = getRuntimeSpawnEventsForStage(stageId) ?? []
  const seasonal = uniq(eventTypes(getSantaRuntimeEvents(stageId, date)))
  // 보스: 스테이지 보스 + 스폰 표에 적힌 보스 + 보스가 소환하는 보스(지금은 없다 — 생기면 자동으로 들어온다).
  const bossTypes = uniq([config.bossType, ...eventTypes(spawnEvents).filter(isBossType)])
  const bossDefs = bossTypes.map(getBossDefinition).filter(Boolean)
  const summons = uniq(bossDefs.flatMap(summonTypes))
  for (const type of summons) if (isBossType(type) && !bossTypes.includes(type)) bossTypes.push(type)
  const bossSpecials = uniq(bossTypes.map(getBossDefinition).filter(Boolean).flatMap((boss) => (boss.patterns ?? []).map((p) => p?.special)))
  const enemyTypes = uniq([
    ...eventTypes(spawnEvents),
    ...waveTypes(stageId),
    ...getStageRotationRoster(stageId),
    ...(Array.isArray(config.enemyIds) ? config.enemyIds : []),
    config.chiefId,
    ...summons,
    ...seasonal,
  ]).filter((type) => !isBossType(type))
  const chiefTypes = uniq([config.chiefId, ...enemyTypes.filter(isChiefType)])
  const clearBonusRounds = config.clearBonusRound ? [Object.freeze({ ...config.clearBonusRound })] : []
  const features = uniq([
    Number.isFinite(config.matildaSec) ? 'matilda' : null,
    Number.isFinite(config.escapePortalSec) ? 'escapePortal' : null,
    config.busHazard?.id, config.flashSale?.id, config.popCannon?.id,
    ...getExpansionStageHazards(stageId).map((h) => h.id),
    ...clearBonusRounds.map((r) => r.id),
    getStageQuestDefinitions(stageId).length > 0 ? 'quests' : null,
    stageHasDancingDoge(stageId) ? 'dancingDoge' : null,
  ])
  return Object.freeze({
    stageId,
    known: true,
    bossTypes: Object.freeze(bossTypes),
    bossSpecials: Object.freeze(bossSpecials),
    summonTypes: Object.freeze(summons),
    enemyTypes: Object.freeze(enemyTypes),
    chiefTypes: Object.freeze(chiefTypes),
    seasonalEnemyTypes: Object.freeze(seasonal),
    weaponIds: Object.freeze(getAllWeaponIds()),
    features: Object.freeze(features),
    clearBonusRounds: Object.freeze(clearBonusRounds),
    storyCuts: Object.freeze(uniq([...getStageStoryCuts(stageId)])),
  })
}

/** 등록된(데이터에 있는) 모든 스테이지 id — 초안 스테이지 포함. 감시 테스트가 이 목록 전체를 돈다. */
export function getAllRegisteredStageIds() {
  return Object.keys(STAGE_CONFIGS)
}
