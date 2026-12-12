import { STAGE_CONFIGS, isStageVisible } from './stageConfig.js'
import { isTestSession } from './testSession.js'

// QA 샌드박스 런(2026-11-29, Terry: Stage 7은 일반 플레이어에게 열지 않고 저장·기록·랭킹을 새로 쓰지 않는다).
// 2026-12-01 Stage 7 공개(VISIBLE_STAGE_IDS) 뒤로는 ?qaStage=stage7이 열리지 않는다 — 비공개 초안(stage8~10)만 받는다.
// 2026-12-09 Stage 8 공개 뒤로는 ?qaStage=stage8도 열리지 않는다 — 비공개 초안(stage9~10)만 받는다. 스8은 일반 저장 런이다.
// - DEV 빌드에서만 켜진다. import.meta.env.DEV는 프로덕션 빌드에서 상수 false로 치환돼 이 경로가 통째로 죽는다.
// - 샌드박스 런은 화면 속 플레이(골드 카운터·경험치·레벨업·자판기·보스·탈출·사망)만 정상으로 돌고,
//   진행도·기록·스테이지 결과 칸·보스 장부·조우 기록·미션·해금·골드·랭킹·GA4 어디에도 쓰지 않는다.
// - 판정의 정본은 useGameStore의 qaSandboxRun 상태다. 이 모듈의 플래그는 스토어 밖(조우 기록처럼
//   Enemies.jsx가 직접 부르는 lib)에서 같은 판정을 읽기 위한 거울이며, resetGame이 매 판 시작 때 맞춘다.

let qaSandboxRunActive = false

// env 인자는 테스트 주입용. 기본값은 빌드 상수 import.meta.env.DEV를 그대로 읽는다.
// 테스트 페이지(/test, QA 앱 빌드 — lib/testSession.js)는 프로덕션 빌드에서도 샌드박스를 연다. 그 로드 전체가 쓰기 없는 세션이다.
export function isQaSandboxAllowed(env = import.meta.env) {
  return (env?.DEV === true && env?.PROD !== true) || isTestSession()
}

export function setQaSandboxRunActive(active) {
  qaSandboxRunActive = active === true && isQaSandboxAllowed()
}

export function isQaSandboxRunActive() {
  return qaSandboxRunActive
}

// 샌드박스로 들어갈 수 있는 스테이지: 존재하지만 일반 공개(VISIBLE_STAGE_IDS)되지 않은 스테이지만.
// 공개 스테이지는 일반 흐름(로비 카드·해금)을 타야 한다.
export function isQaSandboxStageId(stageId) {
  return typeof stageId === 'string' && Object.hasOwn(STAGE_CONFIGS, stageId) && (isTestSession() || !isStageVisible(stageId))
}

// DEV 전용 URL 진입: ?qaStage=stage7 (바로 런), ?qaStage=stage7&qaRide=1 (탈것 전환 컷 → 런).
// 허용되지 않으면 null. 프로덕션에서는 항상 null.
export function readQaStageRequest(search = globalThis.location?.search ?? '', env = import.meta.env) {
  if (!isQaSandboxAllowed(env)) return null
  let params
  try { params = new URLSearchParams(search) } catch { return null }
  const stageId = params.get('qaStage')
  if (!isQaSandboxStageId(stageId)) return null
  const ride = ['1', 'true', 'yes'].includes(String(params.get('qaRide') ?? '').toLowerCase())
  return Object.freeze({ stageId, ride })
}

// DEV 전용: ?qaStage6Ride=1 이면 실제 Stage 6 탈출 뒤 6→7 바이크 레이서 구간을 켠다(lib/slteraRacerBonus.js).
// 이건 샌드박스가 아니다 — 실제 Stage 6 판이라 평소처럼 저장·랭킹에 쓰이고, 레이서 킬 × 1점이 더해진다.
export function readQaStage6RideRequest(search = globalThis.location?.search ?? '', env = import.meta.env) {
  if (!isQaSandboxAllowed(env)) return false
  try { return new URLSearchParams(search).get('qaStage6Ride') === '1' } catch { return false }
}

// QA 전환 컷(?qaStage=stage7&qaRide=1)의 레이서 결과 { kills, arrived, rode }를 받는 자리.
// 레이서 킬 점수 가산은 Terry가 승인했다(2026-11-29, Stage 3처럼 1점씩) — 하지만 이 순수 QA 경로에는
// 실제 Stage 6 판이 없어 더할 점수가 없으므로 샌드박스 무기록 규칙대로 아무것도 하지 않는다.
// 실제 Stage 6 판의 가산은 finalizeDeferredStageResult + lib/slteraRacerBonus.js(6→7 구간 스위치)가 맡는다.
export function onQaTransitionRacerResult(_result) {
  return undefined
}

// DEV 전용: ?qaBusRampage=1 이면 로그인 상태가 정해진 뒤 버스 판(lib/busRampage.js)으로 바로 들어간다.
// 샌드박스다 — Stage 8 판이 없어 더할 점수가 없고, 저장·기록·랭킹·GA4 어디에도 쓰지 않는다(store startQaBusRampage).
export function readQaBusRampageRequest(search = globalThis.location?.search ?? '', env = import.meta.env) {
  if (!isQaSandboxAllowed(env)) return false
  try { return new URLSearchParams(search).get('qaBusRampage') === '1' } catch { return false }
}

// DEV 전용: ?qaBeachRide=1 이면 실제 스테이지 탈출 뒤 마을 해변 바이크 구간을 켠다(lib/slteraRacerBonus.js BIKE_BEACH_LEG_*).
// 이건 샌드박스가 아니다 — 실제 판이라 평소처럼 저장·랭킹에 쓰이고, 레이서 킬 × 1점이 더해진다.
export function readQaBeachRideRequest(search = globalThis.location?.search ?? '', env = import.meta.env) {
  if (!isQaSandboxAllowed(env)) return false
  try { return new URLSearchParams(search).get('qaBeachRide') === '1' } catch { return false }
}
