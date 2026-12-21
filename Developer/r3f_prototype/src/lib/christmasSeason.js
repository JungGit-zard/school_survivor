// 2026-11-29 Terry: "12월 25일 자정까지는 타이틀 배경을 크리스마스의 밤으로 바꿔"
//                   "대형트리 넣고 하늘엔 보름달과 산타썰매 실루엣 넣어" / "트리에 선물상자도 몇 개 놔둬"
//                   "크리스마스 3단 눈사람" / "트리 꼭대기에 큰 별 달아"
//                   "12월 25일 자정까지 모든 스테이지에 보이게 해" (트리·선물·눈사람 + 내리는 눈, 밤하늘은 타이틀만)
//
// 기간은 산타 좀비 이벤트와 같은 끝(lib/santaEvent.js — 플레이어 기기 현지 2026-12-26 00:00 전).
// 새 날짜 상수는 만들지 않는다. 기간이 끝나면 타이틀·스테이지 모두 오늘(낮 타이틀, 장식 없음)과 완전히 같다.
//
// 순수 데이터 + 순수 함수. three / React / Firebase / storage import 없음.
import { isSantaEventActive } from './santaEvent.js'

// 크리스마스 장식(트리·선물·눈사람)·게임 화면 눈이 보이는 기간.
export function isChristmasSeason(date = new Date()) {
  return isSantaEventActive(date)
}

// 타이틀이 "크리스마스의 밤"(남색 밤하늘·보름달·산타 썰매·밤 조명·트리·눈사람)인지.
export function isChristmasNightTitle(date = new Date()) {
  return isChristmasSeason(date)
}

// 게임 화면 눈: 타이틀(폰 40개, 12-11 절반)보다 적게 — 좀비·투사체가 가려지지 않게. 메시 1개 = 드로콜 1회.
export const GAMEPLAY_SNOW_COUNT_PHONE = 18
export const GAMEPLAY_SNOW_COUNT_WIDE = 26
export function gameplaySnowCount({ width = 0, height = 0 } = {}) {
  return Math.min(width, height) < 600 ? GAMEPLAY_SNOW_COUNT_PHONE : GAMEPLAY_SNOW_COUNT_WIDE
}

// 스테이지 장식 한 세트(트리 + 발밑 선물 4개 + 옆 눈사람)의 크기·배치.
// 장식은 그림뿐이다: 콜라이더 없음(로사리·좀비·마틸다가 그냥 지나간다), 적 풀·조준·스폰과 무관.
// 그래도 보이는 자리가 시작점·프롭·퀘스트 학생·출구·위험 지대 위에 놓이지 않게 고른다(테스트가 검사).
export const CHRISTMAS_STAGE_DECOR_SCALE = 0.6
// 모델 단위 기준 발자국 반지름(트리 아래 선물까지 포함 / 눈사람). 월드 반지름 = × CHRISTMAS_STAGE_DECOR_SCALE.
export const CHRISTMAS_TREE_FOOTPRINT = 1.05
export const CHRISTMAS_SNOWMAN_FOOTPRINT = 0.42
// 시작점 근처(플레이 화면에 바로 보이는 자리). 트리 중심 x,z(월드) + 눈사람 위치(트리 기준, 모델 단위 [dx, dz]).
//  - stage1 교실, stage2 복도, stage3 체육관, stage6 운동장: 시작점 왼쪽 위(화면 왼쪽 위), 눈사람은 트리 왼쪽
//  - stage4 급식실: 시작점(0,0,7) 왼쪽 위, 가운데 압력솥 폭발 반경(3.2u) 밖
//  - stage5 방송실 교실: 서쪽 책상 열 사이 가로 통로(호출 레인 L1·L2 사이 — 레인 위가 아니다), 눈사람은 트리 앞
const SNOWMAN_LEFT = Object.freeze([-1.75, 0.45])
export const CHRISTMAS_STAGE_DECOR = Object.freeze({
  // stage1 교실: 왼쪽 앞 책상(-2.9, -4.6)과 시작점 사이 빈 마루(책걸상 배치 F, 2026-12-22 — 라이브와 같은 자리).
  stage1: Object.freeze({ x: -1.4, z: -2.8, snowman: SNOWMAN_LEFT }),
  stage2: Object.freeze({ x: -1.4, z: -2.8, snowman: SNOWMAN_LEFT }),
  stage3: Object.freeze({ x: -1.4, z: -2.8, snowman: SNOWMAN_LEFT }),
  stage4: Object.freeze({ x: -1.4, z: 4.2, snowman: SNOWMAN_LEFT }),
  stage5: Object.freeze({ x: -4.2, z: -0.4, snowman: Object.freeze([0, 1.6]) }),
  stage6: Object.freeze({ x: -1.4, z: -2.8, snowman: SNOWMAN_LEFT }),
  // 2026-12-05 그래픽 전수 검토: stage7 학교 앞 마을에도 눈은 내리는데 트리·눈사람이 없었다. 장식만 추가한다
  // (산타 좀비 스폰은 공개 스테이지 1~6 그대로 — 스폰·밸런스 변경 아님). 시작점 위쪽 골목(보도블록, z -9..3),
  // 서쪽 화분(-3.5, -3) 안쪽.
  stage7: Object.freeze({ x: -1.4, z: -2.8, snowman: SNOWMAN_LEFT }),
})

// 트리·눈사람 중심(월드 x,z)과 반지름. 배치 안전 검사·출구 위치 고르기가 같은 값을 쓴다.
export function christmasStageDecorPieces(stageId) {
  const set = CHRISTMAS_STAGE_DECOR[stageId]
  if (!set) return []
  const s = CHRISTMAS_STAGE_DECOR_SCALE
  return [
    { id: 'tree', x: set.x, z: set.z, radius: CHRISTMAS_TREE_FOOTPRINT * s },
    { id: 'snowman', x: set.x + set.snowman[0] * s, z: set.z + set.snowman[1] * s, radius: CHRISTMAS_SNOWMAN_FOOTPRINT * s },
  ]
}

const NO_DECOR = Object.freeze([])
// 장식이 있는 스테이지: 산타 이벤트 스테이지 1~6 + stage7(장식만, 산타 좀비 없음).
export const CHRISTMAS_DECOR_STAGE_IDS = Object.freeze(['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7'])
// 기간 안이고 장식 스테이지면 그 스테이지 장식 세트 하나, 아니면 빈 목록.
export function getChristmasStageDecor(stageId, date = new Date()) {
  if (!isChristmasSeason(date) || !CHRISTMAS_DECOR_STAGE_IDS.includes(stageId) || !CHRISTMAS_STAGE_DECOR[stageId]) return NO_DECOR
  return [CHRISTMAS_STAGE_DECOR[stageId]]
}

// 출구(탈출구) 무작위 위치가 장식 위에 생기지 않게 프롭처럼 피할 점들(기간 밖이면 빈 목록).
export function getChristmasDecorPortalObstacles(stageId, date = new Date()) {
  if (getChristmasStageDecor(stageId, date).length === 0) return NO_DECOR
  return christmasStageDecorPieces(stageId).map(({ id, x, z }) => ({ id: `christmas-${id}`, position: [x, 0, z] }))
}
