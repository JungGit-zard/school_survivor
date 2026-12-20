// 컷신 · 스토리 · 탈것 · 특수 모드(P4). 판으로 들어가는 버튼은 샌드박스 판을 열고, 판이 돌기 시작하면 그 장면을 부른다.
// 컷만 보는 버튼은 컴포넌트를 바로 띄운다(views/meta/*) — 판 없이, 점수·저장 없이(onResult는 아무것도 쓰지 않는다).
// 버스 판은 P0이 먼저 넣어 둔 그대로 둔다. 스5 바이크 구간은 트렁크 d5670efc 뒤 판 위 장면 층으로 켰다(플레이 순서 섹션과 같은 길).
import { SLTERA_STAGE_IDS } from '../../../lib/slteraEvent.js'
import { requestSlteraInstantPass } from '../../../lib/slteraInstantSpawn.js'
import { qaTestActions as qa } from '../../../lib/qaTestActions.js'
import { useGameStore } from '../../../store/useGameStore.js'
import { inSandbox, runUiActions, whenRunning } from './runUi.js'
import { BIKE_BEACH_LEG_STAGE_ID } from '../../../lib/slteraRacerBonus.js'
import { getStageConfig } from '../../../lib/stageConfig.js'
import { BUS_RAMPAGE_STAGE_ID } from '../../../lib/busRampage.js'
import { armRunOverlay } from '../runOverlay.js'

const S = 'cuts-rides'

export const cutActions = Object.freeze({
  // 슬테라를 지금 출발시킨다(이 판에 슬테라가 있는 스1~스6만). 차와 바이크는 한 번씩 번갈아 나온다.
  slteraNow: () => (inSandbox() ? requestSlteraInstantPass() === true : false),
  // 탈출 성공 → 스3이면 니쿠오 컷, 스6이면 결승 테이프·구출 컷·1부 엔딩. 스6은 탈출구를 먼저 연다.
  escapeNow: () => {
    if (!inSandbox()) return false
    if (useGameStore.getState().currentStageId === 'stage6') qa.openPortal()
    return qa.clearNow()
  },
})

function runThen(id, stageId, group, ko, fn, extra = {}) {
  return { id, section: S, group, ko, kind: 'run', run: { stageId }, then: () => { whenRunning(fn) }, ...extra }
}

const view = (id, group, ko, load, props) => ({ id, section: S, group, ko, kind: 'view', view: load, ...(props ? { props } : {}) })
const nikuoCutView = () => import('../views/meta/NikuoCutView.jsx')
const racerView = () => import('../views/meta/RacerView.jsx')

const STORY = '컷신 · 스토리'
const RIDES = '탈것 · 레이서'
const MODES = '특수 모드'

export default [
  runThen('c-nikuo:full', 'stage3', STORY, '스3 탈출 → 니쿠오 컷 (탑니다/타지 않습니다)', cutActions.escapeNow),
  view('c-nikuo:cut', STORY, '니쿠오 컷만 바로 보기 (판 없이)', nikuoCutView),
  view('c-nikuo-fail', STORY, '니쿠오 컷 실패 에필로그 (탑니다 → 레이서에서 도착 전에 나가기)', nikuoCutView),
  runThen('c-s6-finale', 'stage6', STORY, '스6 결승 테이프 + 구출 컷 + 1부 엔딩', cutActions.escapeNow),
  runThen('c-part1', 'stage6', STORY, '1부 엔딩 대사만 (구출 컷에서 「건너뛰기」)', cutActions.escapeNow),
  view('c-ride-cut', STORY, '6→7 바이크 전환 컷 (끝나면 목록으로)', () => import('../views/meta/RideCutView.jsx')),
  {
    id: 'c-ride-leg', section: S, group: STORY, ko: '스6 클리어 → 바이크 구간 (실제 흐름)', kind: 'note', badge: '준비중',
    reason: '스6 → 바이크 구간 스위치(isStage6RacerLegEnabled)가 아직 개발 빌드에서만 켜집니다. 다른 세션이 테스트 세션도 받게 바꾸면 이 버튼이 켜집니다. 지금은 「6→7 바이크 전환 컷」 또는 「플레이 순서」의 바이크 전환 단위로 보세요.',
  },

  view('c-racer-gym', RIDES, '슬테라 레이서 (체육관 → 급식실)', racerView, { which: 'gym' }),
  view('c-racer-bike', RIDES, '바이크 레이서 (운동장 → 마을)', racerView, { which: 'bike' }),
  ...SLTERA_STAGE_IDS.map((stageId) => runThen(
    `c-sltera:${stageId}`, stageId, RIDES, `슬테라 질주 지금 — 스${stageId.slice(5)} (판 안 「슬테라 지금」 한 번 더 = 다른 탈것)`,
    cutActions.slteraNow,
  )),
  runThen('c-exit-bike', 'stage7', RIDES, '스7 출구 니쿠오 바이크 (탈출구 열기)', runUiActions.portal),
  runThen('v-knock', 'stage1', '슬테라', '날아가 펑 (슬테라에 치인 좀비) — 스1', cutActions.slteraNow, { section: 'visuals' }),
  {
    id: 'c-sltera:now', section: S, group: '판 안', ko: '슬테라 지금 (차·바이크 번갈아)', kind: 'action', inRun: true,
    action: () => cutActions.slteraNow(),
  },

  {
    // 3d_work 91d4110f: 스토어 startQaBusRampage()(샌드박스 — 저장·기록·랭킹·GA4 없음).
    id: 'c-bus-rampage', section: S, group: MODES, ko: '스8 버스 판 바로 시작', kind: 'run',
    start: (actions) => actions.startBusRampageRun(),
  },
  // 실제 흐름(2026-12-21): 스8 판 → 탈출 → 기사 제안 컷(이때 버스 판 장면이 붙는다) → 탑니다/타지 않습니다 → 버스 판 → 종점 → 결과창.
  // 「바로 시작」은 판 시작 때 버스 판을 켜 진입 예열이 장면을 함께 준비한다 — 클리어 뒤에 붙는 길은 이 버튼으로 본다(늦은 로드 쓸기).
  runThen(
    'c-s8-bus-offer', BUS_RAMPAGE_STAGE_ID, MODES, '스8 탈출 → 기사 컷 → 탑니다 → 버스 판 (실제 흐름)',
    () => (inSandbox() ? qa.clearIntoBonusRoundOffer() : false),
  ),
  {
    // 트렁크 d5670efc(스위치 BIKE_BEACH_LEG_RELEASED 꺼짐): 스5 탈출 → 니쿠오 해변 장면 → 바이크 해변 레이서 → 스5 결과창.
    // 샌드박스 판에는 랭킹 보류가 없어 HUD가 이 컷을 띄우지 않는다 — 테스트 페이지의 판 위 장면 층(runOverlay)이 같은 컷을 띄운다.
    id: 'c-s5-bike', section: S, group: MODES, ko: '스5 탈출 → 니쿠오 해변 장면 → 바이크 해변 런 → 결과창', kind: 'run', badge: '미공개',
    run: { stageId: BIKE_BEACH_LEG_STAGE_ID, startSec: Math.max(0, (getStageConfig(BIKE_BEACH_LEG_STAGE_ID).escapePortalSec ?? 210) - 3) },
    then: () => { if (armRunOverlay('bike-beach')) whenRunning(cutActions.escapeNow, { afterMs: 1500 }) },
  },
]
