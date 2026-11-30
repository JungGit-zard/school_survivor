// Stage 7 노란 학원 버스(H07)·B11 '학원 차량 호출' 소리 배정 정본 (2026-12-01 soundmini, Terry "다 만들어").
// 음원은 전부 scripts/generate_sfx.mjs 자체 합성(events/stage7BusHorn, events/stage7BusPass).
// - 예고(도로 2.0초 / 보스 세로 1.5초) 시작에 경적 '빠앙- 빠아아앙' 1.1초 — 두 예고 모두 경적이 끝난 뒤 버스가 들어온다.
// - 주행 시작에 엔진 통과음. 음원은 가운데(1.55초)에서 가장 크고 도플러로 음이 떨어진다. 버스가 길 한가운데를
//   지나는 순간(통과 시간의 절반)과 맞도록 재생 속도를 정한다: 도로 버스 약 3.1초 → 1.0배,
//   보스 세로 버스 약 4.75초 → 약 0.65배(더 낮고 무겁게, 더 길게).
// 치기 '뻥'은 슬테라와 같은 만화 충돌음(slteraCrash)을 그대로 쓴다(VillageBus.jsx).

export const STAGE7_BUS_HORN_SFX = 'stage7BusHorn'
export const STAGE7_BUS_PASS_SFX = 'stage7BusPass'
// 음원 안에서 버스가 가장 가까운 시점(ms). generate_sfx.mjs 'events/stage7BusPass'의 tc와 같아야 한다.
export const STAGE7_BUS_PASS_CENTER_MS = 1550
export const STAGE7_BUS_PASS_RATE_MIN = 0.6
export const STAGE7_BUS_PASS_RATE_MAX = 1.25

export function getStage7BusPassRate(passDurationMs) {
  const half = Number(passDurationMs) / 2
  if (!Number.isFinite(half) || half <= 0) return 1
  const rate = STAGE7_BUS_PASS_CENTER_MS / half
  return Math.min(STAGE7_BUS_PASS_RATE_MAX, Math.max(STAGE7_BUS_PASS_RATE_MIN, rate))
}

// emitSfx에 그대로 넘기는 이벤트. 매 버스마다 한 번씩만 불리므로 객체를 새로 만들어도 된다.
export function getStage7BusHornCue() {
  return { id: STAGE7_BUS_HORN_SFX, volume: 0.75 }
}

export function getStage7BusPassCue(passDurationMs) {
  return { id: STAGE7_BUS_PASS_SFX, volume: 0.6, rate: getStage7BusPassRate(passDurationMs) }
}
