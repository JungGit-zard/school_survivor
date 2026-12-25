// Stage timing and progression rules live in one place so future modes can reuse them.
import { EXPANSION_STAGES, getExpansionStageConfig } from './expansionContent.js'
import stage2EndWallUrl from '../assets/background_floor/stage02_corridor_end_wall.webp'
import stage4TileUrl from '../assets/background_floor/tile_stage04_white_ceramic_mint.webp'
import indoorFloorAtlasUrl from '../assets/background_floor/indoor_floor_atlas.webp'
// 타일 도서관(lib/floorTileLibrary.js) 아틀라스: 바닥 배치에 tiles/mix/border 구역이 있는 스테이지는 entryAssets.textures에 넣는다.
import floorTileAtlasUrl from '../assets/background_floor/floor_tile_library.webp'

export const DEFAULT_STAGE_ID = 'stage1'

// Release entry boundary only; all content definitions and saved boss evidence remain intact.
export const VISIBLE_STAGE_IDS = Object.freeze(['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8'])
// Lobby-list alias. 2026-11-08 Terry: Stage 5·6 released; 2026-12-01 Terry: Stage 7 released the same way
// (locked card, opens on the Stage 6 boss kill = stage6BossDefeats). 2026-12-09 Terry "스테이지 8 적용하고 배포해":
// Stage 8 JY상점가 released the same way (locked card, opens on the Stage 7 boss kill = stage7BossDefeats;
// a Stage 7 escape alone does not open it). Stage 9-10 stay hidden.
export const LOBBY_STAGE_IDS = VISIBLE_STAGE_IDS
export function isStageVisible(stageId) {
  return VISIBLE_STAGE_IDS.includes(stageId)
}
// Rosari's room (record shelf + record panel). 2026-12-01: the shelf grew to seven slots so Stage 7 (village)
// has its own trophy; a new released stage needs a shelf slot first (rosariBedroomMesh.js asserts the slots
// fit inside the shelf). 2026-12-09: Stage 8 is public but has no shelf slot/trophy yet, so the room stays
// pinned to S1-S7 (same call as the S7 release, f8a4817c); giving S8 a trophy is a separate layout job.
export const ROOM_RECORD_STAGE_IDS = Object.freeze(['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7'].filter(isStageVisible))

export const STAGE_DURATION_SEC = 240
export const BOSS_SPAWN_CENTER_SEC = 150
export const BOSS_SPAWN_JITTER_SEC = 0
export const ESCAPE_PORTAL_OPEN_SEC = 210
export const STAGE1_BOSS_SPAWN_SEC = 150
export const MATILDA_SPAWN_SEC = 210
export const MATILDA_WARNING_SEC = MATILDA_SPAWN_SEC - 5
export const STAGE1_MATILDA_SPAWN_SEC = MATILDA_SPAWN_SEC
export const STAGE1_MATILDA_WARNING_SEC = MATILDA_WARNING_SEC

export function rollBossSpawnSec() {
  return BOSS_SPAWN_CENTER_SEC
}

// 스테이지 데이터의 보드 장치 필드(2026-12-21 Terry 일반성 규칙 — 손으로 쓴 스테이지 목록 대신 데이터, 없으면 기본값):
//  entryAssets: { textures, models } — 그 보드(components/ClassroomFloor.jsx·IndoorFloorArt.jsx)가 읽는 파일. 진입 로딩이 받아 둔다
//    (lib/stageEntryPreload.js). 스6~10은 lib/expansionVisuals.js EXPANSION_STAGE_VISUALS[id].entryAssets.
//  slteraPass: true — 슬테라(니쿠오 바이크)가 지나가는 스테이지(lib/slteraEvent.js). 없으면 false.
//  floorSurface / roomDecor — 절차적 바닥 표면 / 맵 밖 방 세트 이름(components/ClassroomFloor.jsx). 없으면 타일 이미지 / 없음.
//  sunWindow — 창으로 든 햇빛 바닥 무늬(lib/stageFloorLightBake.js STAGE_SUN_WINDOWS). 없으면 없음.
export const STAGE_CONFIGS = {
  stage1: {
    id: 'stage1',
    label: 'Stage 1',
    title: '교실 생존',
    description: '3분 30초 후 열린 탈출구로 탈출하기',
    durationSec: STAGE_DURATION_SEC,
    clearRecordKey: 'stage1Clears',
    bestRecordKey: 'bestSurvivalSeconds',
    bossWarningSec: STAGE1_BOSS_SPAWN_SEC,
    bossType: 'B01',
    escapePortalSec: ESCAPE_PORTAL_OPEN_SEC,
    matildaWarningSec: STAGE1_MATILDA_WARNING_SEC,
    matildaSec: STAGE1_MATILDA_SPAWN_SEC,
    // 맵 경계(월드 유닛, 중심 0). 교실 구도에 맞춰 세로로 긴 직사각형 — 화면 세로=Z, 가로=X.
    mapHalfX: 10,
    mapHalfZ: 14.4,
    entryAssets: Object.freeze({ textures: Object.freeze([indoorFloorAtlasUrl]), models: Object.freeze([]) }),
    slteraPass: true,
    // 실제 한국 교실(2026-12-22): 닳은 갈색 널마루 + 맵 밖 벽 세트(칠판·창·복도문·사물함). 이름은 ClassroomFloor.jsx FLOOR_SURFACES / ROOM_DECORS.
    floorSurface: 'classroomPlanks',
    floorGrade: Object.freeze({ contrast: 1.12, saturation: 0.95, pivot: 0.6 }),
    roomDecor: 'classroom',
    survivalMilestones: [
      { atMs: 48_000, gold: 1, label: '초반 생존 보너스' },
      { atMs: 144_000, gold: 3, label: '중반 돌파 보너스' },
      { atMs: 192_000, gold: 4, label: '보스 조우 보너스' },
      { atMs: 240_000, gold: 8, label: '학교 탈출 보너스' },
    ],
  },
  stage2: {
    id: 'stage2',
    label: 'Stage 2',
    title: '복도 투사체 시험',
    description: '3분 30초 후 열린 탈출구로 탈출하기',
    durationSec: STAGE_DURATION_SEC,
    clearRecordKey: 'stage2Clears',
    bestRecordKey: 'stage2BestSurvivalSec',
    bossWarningSec: BOSS_SPAWN_CENTER_SEC,
    bossType: 'B02',
    e04IntroSec: 72,
    escapePortalSec: ESCAPE_PORTAL_OPEN_SEC,
    matildaWarningSec: MATILDA_WARNING_SEC,
    matildaSec: MATILDA_SPAWN_SEC,
    // 복도형: 벽/바닥/포탈/이동경계 모두 이 값에서 파생.
    mapHalfX: 7.5,
    mapHalfZ: 19.2,
    // 바닥은 절차적 테라조 캔버스(파일 없음) + 끝벽 그림 + 실내 바닥 무늬 아틀라스.
    entryAssets: Object.freeze({ textures: Object.freeze([stage2EndWallUrl, indoorFloorAtlasUrl]), models: Object.freeze([]) }),
    slteraPass: true,
    floorSurface: 'terrazzo', // ClassroomFloor.jsx FLOOR_SURFACES
    roomWalls: 'schoolCorridor', // ClassroomFloor.jsx ROOM_WALLS
    floorGrade: Object.freeze({ contrast: 1.1, saturation: 1 }), // 회색 돌바닥: 채도를 올리지 않는다
    survivalMilestones: [
      { atMs: 48_000, gold: 2, label: '복도 적응 보너스' },
      { atMs: 144_000, gold: 4, label: '탄환 회피 보너스' },
      { atMs: 192_000, gold: 5, label: '복도 보스 조우 보너스' },
      { atMs: 240_000, gold: 10, label: '복도 탈출 보너스' },
    ],
  },
  stage3: {
    id: 'stage3',
    label: 'Stage 3',
    title: '체육관 총력전',
    description: '3분 30초 후 열린 탈출구로 탈출하기',
    durationSec: STAGE_DURATION_SEC,
    clearRecordKey: 'stage3Clears',
    bestRecordKey: 'stage3BestSurvivalSec',
    // 보스 = 체육교사 B03 단일. 명시 버스트 시각에 고정 등장한다.
    bossWarningSec: BOSS_SPAWN_CENTER_SEC,
    bossType: 'B03',
    // 원거리 조기 등장(HUD 튜토 힌트용, 스2는 72). 실제 발사 게이트는 Enemy.jsx 소관.
    e04IntroSec: 34,
    escapePortalSec: ESCAPE_PORTAL_OPEN_SEC,
    matildaWarningSec: MATILDA_WARNING_SEC,
    matildaSec: MATILDA_SPAWN_SEC,
    // 체육관 아레나. 맵 경계를 stage2와 동일하게 맞춘다(2026-07-23 사용자 지시): halfX 6→7.5, halfZ 18→19.2.
    // 잡몹 총 HP +10% 개편의 밀도 배율(×1.23)이 좁은 폭에 몰리던 R1 리스크를 폭 확장으로 근본 해소.
    mapHalfX: 7.5,
    mapHalfZ: 19.2,
    // 체육관 바닥은 절차적 나무마루(텍스처 파일 없음) + 실내 바닥 무늬 아틀라스.
    entryAssets: Object.freeze({ textures: Object.freeze([indoorFloorAtlasUrl]), models: Object.freeze([]) }),
    slteraPass: true,
    sunWindow: Object.freeze({ rowPeriod: 7.6, rowOpen: 4.2, rowOffset: 1.6, colPeriod: 9, colOpen: 7, colOffset: 3.4, soft: 0.5 }),
    // 바닥 표면(ClassroomFloor.jsx FLOOR_SURFACES): 체육관 나무마루 캔버스. 없으면 스테이지 타일 이미지.
    floorSurface: 'gymWood',
    survivalMilestones: [
      { atMs: 48_000, gold: 3, label: '아레나 적응 보너스' },
      { atMs: 144_000, gold: 5, label: '3축 돌파 보너스' },
      { atMs: 192_000, gold: 7, label: '체육교사 조우 보너스' },
      { atMs: 240_000, gold: 14, label: '총력전 탈출 보너스' },
    ],
  },
  stage4: {
    id: 'stage4',
    label: 'Stage 4',
    title: '급식실 대탈출',
    description: '3분 30초 후 열린 탈출구로 탈출하기',
    durationSec: STAGE_DURATION_SEC,
    clearRecordKey: 'stage4Clears',
    bestRecordKey: 'stage4BestSurvivalSec',
    bossType: 'B04',
    // 단일 보스 B04(주방장). 명시 버스트 시각에 고정 등장한다.
    bossWarningSec: BOSS_SPAWN_CENTER_SEC,
    // 원거리 E04 조기 도입/발사 게이트(스4 시그니처 "안전지대 소멸"). 실제 발사 게이트도 이 값(Enemy.jsx).
    e04IntroSec: 18,
    escapePortalSec: ESCAPE_PORTAL_OPEN_SEC,
    matildaWarningSec: MATILDA_WARNING_SEC,
    matildaSec: MATILDA_SPAWN_SEC,
    // 급식실 맵 경계(월드 유닛, 중심 0).
    // 프롭 정책(2026-07-25): 대형 가구 8종(조리대·쿡라인·싱크대·냉장고·배식랙·선반카트·
    // 쓰레기통·크레이트)은 콜라이더가 있는 solid 장애물이고, 중앙에는 압력 가마솟 1기만 있다.
    // 바닥 잡동사니(kitchenClutter)만 통과 가능 — E04 원거리 시야를 끊지 않도록 타입 자체를
    // BLOCKING_STAGE_OBJECT_TYPES에서 제외했다(stageObjectColliders.js).
    // 2026-08-23 사용자 지시: 가로(X)만 직전 14.4에서 정확히 30% 확장(18.72).
    mapHalfX: 9.36,
    mapHalfZ: 16,
    entryAssets: Object.freeze({ textures: Object.freeze([stage4TileUrl, indoorFloorAtlasUrl]), models: Object.freeze([]) }),
    slteraPass: true,
    survivalMilestones: [
      { atMs: 48_000, gold: 4, label: '배식 개시 보너스' },
      { atMs: 144_000, gold: 6, label: '급식실 돌파 보너스' },
      { atMs: 192_000, gold: 9, label: '주방장 조우 보너스' },
      { atMs: 240_000, gold: 18, label: '급식실 탈출 보너스' },
    ],
  },
}

// Stage 5 「교무실 최종 돌파」(2026-11-08 스펙 Part B §2-1). 1층 교무실 + 중앙 현관.
// 책상 섬 12개가 레인 4개를 만드는 solid 가구 스테이지(isSolidPropStage). 보스 = B10 교감 좀비.
STAGE_CONFIGS.stage5 = {
  id: 'stage5', label: 'Stage 5', title: '교무실 최종 돌파',
  floorSurface: 'linoleum', // 교무실 리놀륨 캔버스(ClassroomFloor.jsx FLOOR_SURFACES)
  description: '3분 30초 후 열린 탈출구로 탈출하기',
  durationSec: STAGE_DURATION_SEC,
  clearRecordKey: 'stage5Clears', bestRecordKey: 'stage5BestSurvivalSec',
  bossWarningSec: BOSS_SPAWN_CENTER_SEC, bossType: 'B10',
  // 원거리 E04 도입 추세 72→34→18→12. 실발사 게이트도 12(stage2ProjectileRules.getE04IntroSec).
  e04IntroSec: 12,
  escapePortalSec: ESCAPE_PORTAL_OPEN_SEC,
  matildaWarningSec: MATILDA_WARNING_SEC, matildaSec: MATILDA_SPAWN_SEC,
  // Stage 4와 같은 폭: 반폭 2.34블록 / 반길이 4.0블록.
  mapHalfX: 9.36, mapHalfZ: 16,
  // 교무실 바닥은 절차적 리놀륨(텍스처 파일 없음) + 실내 바닥 무늬 아틀라스.
  entryAssets: Object.freeze({ textures: Object.freeze([indoorFloorAtlasUrl]), models: Object.freeze([]) }),
  slteraPass: true,
  sunWindow: Object.freeze({ rowPeriod: 7.6, rowOpen: 4.2, rowOffset: 2.2, colPeriod: 9, colOpen: 7, colOffset: 3.4, soft: 0.5 }),
  // 탈출구 고정 앵커: 중앙 현관 문 앞(−Z가 화면 위). portalPlacement가 앵커 후보부터 검사한다.
  portalAnchor: Object.freeze({ x: 0, z: -11.4 }),
  survivalMilestones: [
    { atMs: 48_000, gold: 5, label: '교무실 적응 보너스' },
    { atMs: 144_000, gold: 7, label: '레인 돌파 보너스' },
    { atMs: 192_000, gold: 11, label: '교감 조우 보너스' },
    { atMs: 240_000, gold: 22, label: '현관 탈출 보너스' },
  ],
}

for (const id of Object.keys(EXPANSION_STAGES)) STAGE_CONFIGS[id] = getExpansionStageConfig(id)

const NEXT_STAGE_BY_STAGE = {
  stage6: 'stage7', stage7: 'stage8', stage8: 'stage9', stage9: 'stage10',
  stage1: 'stage2',
  stage2: 'stage3',
  stage3: 'stage4',
  stage4: 'stage5',
  stage5: 'stage6',
}

// 1부 「좀비학교 탈출」의 마지막 스테이지(운동장 → 정문): 구출 장면·1부 엔딩 컷·완결 문구가 붙는 자리. 길은 막지 않는다 —
// 다음 스테이지가 있는지는 아래 getNextStageId(공개 목록)만 정한다. 2026-12-23: 여기서 이어 가기를 막던 줄이
// Stage 7·8 공개 뒤에도 남아 있어 Stage 6 결과창에 Stage 7로 가는 길이 없었다.
export const PART1_FINAL_STAGE_ID = 'stage6'

// Stage 4·5는 solid 대형 가구(콜라이더·시야 차단)를 쓰는 스테이지다.
export function isSolidPropStage(stageId) {
  return stageId === 'stage4' || stageId === 'stage5'
}

export function getStageConfig(stageId = DEFAULT_STAGE_ID) {
  return STAGE_CONFIGS[stageId] ?? STAGE_CONFIGS[DEFAULT_STAGE_ID]
}

// 다음 공개 스테이지. 마지막 공개 스테이지와 비공개 스테이지는 null. 스테이지별 예외를 두지 않는다 —
// VISIBLE_STAGE_IDS에 넣는 것만으로 앞 스테이지에서 이어진다(HUD.stageChain.test.jsx가 공개 스테이지를 모두 돈다).
export function getNextStageId(stageId = DEFAULT_STAGE_ID) {
  if (!isStageVisible(stageId)) return null
  const next = NEXT_STAGE_BY_STAGE[stageId] ?? null
  if (!isStageVisible(next)) return null
  // 비플레이어블 스테이지로는 클리어→다음 경로도 진입 금지(로비 카드 게이트와 동일 규칙).
  if (next && STAGE_CONFIGS[next]?.playable === false) return null
  return next
}

// 탈출 성공 화면에서 "다음 스테이지 계속"을 허용할 스테이지. 다음 스테이지의 최소 조건은
// 이전 스테이지 보스 처치(isStageUnlocked의 BossDefeats)이므로, 이번 런에서 보스를 잡지 않고
// 시간 포탈(탈출구)로만 나왔다면 null — 로비 복귀만 허용한다(2026-10-28 Terry).
// 보스를 이번 런에서 잡았다면 그 자체가 해금 증거라 저장소 기록 수화 여부와 무관하게 이어 간다.
export function getClearContinuationStageId(stageId, { bossDefeated = false } = {}) {
  const next = getNextStageId(stageId)
  return next && bossDefeated === true ? next : null
}

export function getStageDurationSec(stageId = DEFAULT_STAGE_ID) {
  return getStageConfig(stageId).durationSec
}

export function getStageBossType(stageId = DEFAULT_STAGE_ID) {
  return getStageConfig(stageId).bossType ?? 'B01'
}

// 클리어 뒤 보너스 판(스테이지 데이터의 clearBonusRound — 지금은 스8 버스 판). 없으면 null. 모르는 스테이지는 stage1로 돌리지 않는다.
export function getStageClearBonusRound(stageId) {
  return (Object.hasOwn(STAGE_CONFIGS, stageId) ? STAGE_CONFIGS[stageId].clearBonusRound : null) ?? null
}

// 그 보너스 판을 여는 스테이지(데이터에서 찾는다). 없으면 null.
export function findStageIdWithClearBonusRound(roundId) {
  return Object.keys(STAGE_CONFIGS).find((id) => STAGE_CONFIGS[id].clearBonusRound?.id === roundId) ?? null
}

// 그 스테이지가 쓰는 판 위 컷 장면 id(스테이지 데이터 storyCuts — 지금은 스6 구출 컷). 없으면 빈 목록. 모르는 스테이지는 stage1로 돌리지 않는다.
const NO_STORY_CUTS = Object.freeze([])
export function getStageStoryCuts(stageId) {
  const cuts = Object.hasOwn(STAGE_CONFIGS, stageId) ? STAGE_CONFIGS[stageId].storyCuts : null
  return Array.isArray(cuts) ? cuts : NO_STORY_CUTS
}

// 맵 경계 반-크기(중심 0 기준). 바닥·벽·카메라 클램프·플레이어 바운드·스폰 클램프가 모두 참조하는 단일 진실.
export const DEFAULT_MAP_HALF_X = 48
export const DEFAULT_MAP_HALF_Z = 48

export function getStageBounds(stageId = DEFAULT_STAGE_ID) {
  const config = getStageConfig(stageId)
  return {
    halfX: config.mapHalfX ?? DEFAULT_MAP_HALF_X,
    halfZ: config.mapHalfZ ?? DEFAULT_MAP_HALF_Z,
  }
}

// Stages that also open on the previous stage's escape (clear), not only on its boss kill.
export const CLEAR_UNLOCKS_NEXT_STAGE = Object.freeze({ stage4: 'stage3Clears' })

export function isStageUnlocked(stageId, records = {}) {
  if (stageId === 'stage1') return true
  if (!Object.hasOwn(STAGE_CONFIGS, stageId)) return false
  // Historical unlock evidence must not be rewritten by the release entry boundary.
  const previousId = Object.keys(STAGE_CONFIGS).find(id => NEXT_STAGE_BY_STAGE[id] === stageId)
  if (!previousId) return false
  // Escape clears (including historical ones) are not per-stage boss evidence.
  // Missing evidence stays locked; never fabricate or backfill boss history.
  const defeats = records[`${previousId}BossDefeats`]
  if (Number.isSafeInteger(defeats) && defeats >= 1) return true
  // Terry 2026-11-22: Stage 3 escape (Nikuo/Sltera ending) also opens Stage 4. Only this pair; the
  // synced stage3Clears record is the evidence, so no new save field is needed.
  const clearKey = CLEAR_UNLOCKS_NEXT_STAGE[stageId]
  const clears = clearKey ? records[clearKey] : undefined
  return Number.isSafeInteger(clears) && clears >= 1
}
