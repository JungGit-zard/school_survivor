// 플레이 순서 (큰 단위) — Terry 2026-12-12 "테스트 모드는 각 스테이지와, 각 스테이지 사이의 게임요소. 슬테라 런, 바이크 런,
// 버스게임, 중간인물 씬 — 큰 단위로 해볼 수 있어야 돼". 게임을 실제 순서대로 위에서 아래로 한 번씩 눌러 지나간다.
// - 스테이지 단위: 그 스테이지를 처음부터(시작 대사가 있으면 대사부터) 샌드박스 판으로. 무적 기본(다른 스테이지 버튼과 같다).
// - 사이 단위: 그 장면 → 탈것·판 → 실제 흐름이 돌아가는 곳까지 한 단위. 「탈출부터」는 그 스테이지를 탈출구 열리기 직전에서
//   시작해 곧 탈출시킨다 — 그 뒤 장면이 실제처럼 이어진다. 「장면부터」는 판 없이 장면부터.
// - 들어갈 수 없는 단위·버튼은 숨기지 않고 회색(준비중)과 한 줄 이유로 둔다. 목록은 언제나 전체 순서를 보인다.
// 순서의 정본은 코드다: 스테이지 순서 = STAGE_CONFIGS(stageN), 사이 장면이 붙는 스테이지 = 각 장면의 스테이지 상수.
// 안전: 판 안 동작은 전부 먼저 qaSandboxRun을 확인한다(아니면 false). 장면 결과(레이서·버스 처치 수)는 아무 데도 쓰지 않는다.
import { STAGE_CONFIGS, PART1_FINAL_STAGE_ID, getStageConfig, isStageVisible } from '../../../lib/stageConfig.js'
import { STAGE_INTRO_IDS, useGameStore } from '../../../store/useGameStore.js'
import { BIKE_BEACH_LEG_RELEASED, BIKE_BEACH_LEG_STAGE_ID, SLTERA_RACER_STAGE_ID, STAGE6_RACER_LEG_RELEASED, STAGE6_RACER_STAGE_ID } from '../../../lib/slteraRacerBonus.js'
import { BUS_RAMPAGE_STAGE_ID } from '../../../lib/busRampage.js'
import { qaTestActions as qa } from '../../../lib/qaTestActions.js'
import { armRunOverlay } from '../runOverlay.js'
import { cutActions } from './cuts.js'
import { whenRunning } from './runUi.js'

const S = 'play-order'
const inSandbox = () => useGameStore.getState().qaSandboxRun === true
// 탈출구가 열리기 몇 초 전에서 시작하나, 판이 돈 뒤 몇 ms 뒤에 탈출하나.
export const ESCAPE_LEAD_SEC = 3
export const ESCAPE_AFTER_MS = 1500

const stageNum = (stageId) => Number(String(stageId).replace(/^stage/, ''))
export const PLAY_ORDER_STAGE_IDS = Object.freeze(Object.keys(STAGE_CONFIGS).filter((id) => /^stage\d+$/.test(id)).sort((a, b) => stageNum(a) - stageNum(b)))

export const flowActions = Object.freeze({
  // 지금 샌드박스 판을 탈출시킨다(스6은 탈출구를 먼저 연다 — cuts.js와 같은 동작).
  escape: () => (inSandbox() ? cutActions.escapeNow() === true : false),
  // 판이 돌기 시작한 뒤 탈출. overlayKey가 있으면 그 장면을 판 위 층에 걸어 둔다(탈출 = 'cleared' 순간 뜬다).
  escapeThenScene: (overlayKey = null) => {
    if (!inSandbox()) return false
    if (overlayKey && !armRunOverlay(overlayKey)) return false
    return whenRunning(() => { flowActions.escape() }, { afterMs: ESCAPE_AFTER_MS })
  },
  // 버스 기사 「탑니다」: 샌드박스 버스 판(스토어 startQaBusRampage). 샌드박스 판 위에서만.
  boardBus: () => (inSandbox() ? qa.startBusRampageRun() === true : false),
})

const nearExit = (stageId) => ({ stageId, startSec: Math.max(0, (getStageConfig(stageId).escapePortalSec ?? 210) - ESCAPE_LEAD_SEC) })
const hasIntro = (stageId) => (STAGE_INTRO_IDS[stageId]?.length ?? 0) > 0

function escapeButton(id, stageId, ko, overlayKey = null, extra = {}) {
  return { id, kind: 'run', ko, run: nearExit(stageId), then: () => { flowActions.escapeThenScene(overlayKey) }, ...extra }
}
const viewButton = (id, ko, view, extra = {}) => ({ id, kind: 'view', ko, view, ...extra })

// 스테이지 사이 단위. after = 그 단위가 붙는 스테이지(장면이 쓰는 상수). 같은 스테이지 뒤에 여럿이면 이 순서대로.
const BETWEEN_UNITS = [
  {
    key: 'sltera-run', after: SLTERA_RACER_STAGE_ID,
    ko: `스${stageNum(SLTERA_RACER_STAGE_ID)} 뒤 니쿠오 장면 → 슬테라 런 (체육관 → 급식실) → 로비`,
    buttons: [
      escapeButton('po:sltera-run:escape', SLTERA_RACER_STAGE_ID, `스${stageNum(SLTERA_RACER_STAGE_ID)} 탈출부터 (니쿠오 → 탑니다 = 슬테라 런)`),
      viewButton('po:sltera-run:scene', '니쿠오 장면부터 (판 없이, 끝나면 목록)', () => import('../views/meta/NikuoCutView.jsx')),
    ],
  },
  {
    key: 'bike-beach', after: BIKE_BEACH_LEG_STAGE_ID, released: BIKE_BEACH_LEG_RELEASED,
    ko: `스${stageNum(BIKE_BEACH_LEG_STAGE_ID)} 뒤 니쿠오 장면 → 바이크 해변 런 → 스${stageNum(BIKE_BEACH_LEG_STAGE_ID)} 결과창`,
    buttons: [
      escapeButton('po:bike-beach:escape', BIKE_BEACH_LEG_STAGE_ID, `스${stageNum(BIKE_BEACH_LEG_STAGE_ID)} 탈출부터 (니쿠오 → 탑니다 = 해변 런 → 결과창)`, 'bike-beach'),
      viewButton('po:bike-beach:scene', '해변 니쿠오 장면부터 (판 없이, 끝나면 목록)', () => import('../views/flow/BikeBeachCutView.jsx')),
    ],
  },
  {
    key: 'part1-ending', after: PART1_FINAL_STAGE_ID,
    ko: `스${stageNum(PART1_FINAL_STAGE_ID)} 탈출 → 결승 테이프 · 구출 장면 · 1부 엔딩 → 스${stageNum(PART1_FINAL_STAGE_ID)} 결과창`,
    buttons: [
      escapeButton('po:part1-ending:escape', PART1_FINAL_STAGE_ID, `스${stageNum(PART1_FINAL_STAGE_ID)} 탈출부터 (결승 · 구출 · 1부 엔딩)`),
    ],
  },
  {
    key: 'bike-ride', after: STAGE6_RACER_STAGE_ID, released: STAGE6_RACER_LEG_RELEASED,
    ko: `스${stageNum(STAGE6_RACER_STAGE_ID)}→${stageNum(STAGE6_RACER_STAGE_ID) + 1} 바이크 전환 장면 → 바이크 레이서 (운동장 → 마을)`,
    buttons: [
      viewButton('po:bike-ride:scene', '바이크 전환 장면부터 (니쿠오 → 탑니다 = 레이서, 끝나면 목록)', () => import('../views/meta/RideCutView.jsx')),
      {
        id: 'po:bike-ride:escape', kind: 'run', ko: `스${stageNum(STAGE6_RACER_STAGE_ID)} 탈출부터 (1부 엔딩 뒤 바이크 구간)`, badge: '준비중',
        reason: '실제 스6 탈출 뒤 바이크 구간은 isStage6RacerLegEnabled 스위치(다른 세션 소유)가 개발 빌드에서만 켜져 테스트 페이지에서는 켤 수 없습니다. 위 「바이크 전환 장면부터」로 보세요.',
      },
    ],
  },
  {
    key: 'bus-game', after: BUS_RAMPAGE_STAGE_ID,
    ko: `스${stageNum(BUS_RAMPAGE_STAGE_ID)} 뒤 버스 기사 장면 → 버스 게임 → 스${stageNum(BUS_RAMPAGE_STAGE_ID)} 결과창`,
    buttons: [
      escapeButton('po:bus-game:escape', BUS_RAMPAGE_STAGE_ID, `스${stageNum(BUS_RAMPAGE_STAGE_ID)} 탈출부터 (기사 → 탑니다 = 버스 게임 → 결과창)`, 'bus-offer'),
      { id: 'po:bus-game:direct', kind: 'run', ko: '버스 게임 바로 (기사 장면 없이)', start: (actions) => actions.startBusRampageRun() },
    ],
  },
]

function stageUnit(stageId) {
  const cfg = getStageConfig(stageId)
  const draft = !isStageVisible(stageId)
  return {
    key: stageId, type: 'stage', stageId, ko: `스테이지 ${stageNum(stageId)} — ${cfg.title}${draft ? ' (초안)' : ''}`,
    buttons: [{
      id: `po:stage:${stageId}`, kind: 'run',
      ko: `스테이지 ${stageNum(stageId)} 시작 (${hasIntro(stageId) ? '시작 대사부터' : '바로'})`,
      run: { stageId, intro: hasIntro(stageId) },
      ...(draft ? { badge: '초안' } : {}),
    }],
  }
}

function buildUnits() {
  const units = []
  for (const stageId of PLAY_ORDER_STAGE_IDS) {
    units.push(stageUnit(stageId))
    for (const u of BETWEEN_UNITS) if (u.after === stageId) units.push({ ...u, type: 'between' })
  }
  return units.map((u, i) => Object.freeze({ ...u, no: i + 1 }))
}

// 단위 목록(순서대로). 사이 단위의 released === false면 플레이어에게는 아직 꺼져 있다(버튼에 「미공개」).
export const PLAY_ORDER_UNITS = Object.freeze(buildUnits())

const BUTTONS = PLAY_ORDER_UNITS.flatMap((unit) => unit.buttons.map((b) => ({
  section: S,
  group: `${unit.no}. ${unit.ko}`,
  ...(unit.released === false && !b.badge ? { badge: '미공개' } : {}),
  ...b,
})))

export default BUTTONS
