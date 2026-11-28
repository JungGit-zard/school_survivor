// 마틸다 접촉 즉사 연출 — "손키스 하트" (Terry 2026-11-29).
//
// 판정과 연출을 분리한다.
//   판정: useGameStore.killPlayer('matilda') 한 곳. 접촉 프레임에 phase가 gameover가 되고
//         _onRunEnd(점수·기록·저장)가 그 자리에서 끝난다. 연출 중에는 아무 것도 더 기록되지 않는다.
//         ("한 판에 한 번 막아 주는 의상"은 killPlayer 안, phase를 바꾸기 직전에 끼우면 된다.)
//   연출: 이 모듈의 타임라인 하나를 HUD(타이머·효과음·흑백·결과창)와 GameCanvas 안의
//         MatildaKissDeathFx(하트·팔·버스트 렌더)가 같은 시작 시각으로 읽는다.
//
// 타임라인 (접촉 = 0ms)
//   0      월드 정지. 마틸다가 오른손을 입술로 가져간다.
//   230    손이 입술에 닿은 채 잠깐 멈춤.
//   380    손키스 — 팔을 로사리 쪽으로 뻗고, 입술에서 핑크 하트가 떠난다. (반짝 효과음)
//   820    하트가 로사리에게 닿아 터진다: 작은 하트 버스트 + 흰 섬광 + 사망 스팅 + 크리 흔들림.
//          로사리는 이 순간 기존 쓰러짐 자세가 된다.
//   940    흑백 페이드 시작(520ms).
//   1500   결과창 — 기존 게임오버 흐름 그대로.

export const MATILDA_KISS_HAND_TO_LIPS_MS = 230
export const MATILDA_KISS_BLOW_MS = 380
export const MATILDA_KISS_ARM_EXTEND_MS = 110
export const MATILDA_KISS_HEART_HIT_MS = 820
export const MATILDA_KISS_HIT_SHAKE_MS = 90
export const MATILDA_KISS_GRAYSCALE_DELAY_MS = MATILDA_KISS_HEART_HIT_MS + MATILDA_KISS_HIT_SHAKE_MS + 30
export const MATILDA_KISS_GRAYSCALE_FADE_MS = 520
export const MATILDA_KISS_RESULT_MS = 1500
export const MATILDA_KISS_BURST_MS = 520
// 버스트가 다 흩어질 때까지만 직접 그린다. 그 뒤는 정지 화면 그대로다.
export const MATILDA_KISS_RENDER_UNTIL_MS = MATILDA_KISS_HEART_HIT_MS + MATILDA_KISS_BURST_MS + 60

// 단계: 'none'(연출 없음) → 'kiss'(손키스·하트 비행) → 'hit'(버스트·쓰러짐) → 'grayscale' → 'done'(결과창)
export function getMatildaKissStageAt(elapsedMs) {
  if (!(elapsedMs >= 0)) return 'kiss'
  if (elapsedMs < MATILDA_KISS_HEART_HIT_MS) return 'kiss'
  if (elapsedMs < MATILDA_KISS_GRAYSCALE_DELAY_MS) return 'hit'
  if (elapsedMs < MATILDA_KISS_RESULT_MS) return 'grayscale'
  return 'done'
}

// 로사리가 쓰러진 자세인가. 연출이 없을 때(일반 경로·결과창 바로 복귀)는 기존대로 쓰러져 있다.
export function isMatildaKissPlayerFallen(stage) {
  return stage !== 'kiss'
}

// 캔버스 흑백을 걸 단계인가. 하트가 터지는 순간까지는 컬러여야 한다.
export function isMatildaKissGrayscale(stage) {
  return stage !== 'kiss' && stage !== 'hit'
}

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v)
const easeOutCubic = (t) => 1 - (1 - t) ** 3
const easeInOutSine = (t) => 0.5 - Math.cos(Math.PI * t) / 2

// 한 프레임의 연출 값. out을 재사용한다(매 프레임 할당 없음).
//   lipsBlend   0→1 손이 입술로
//   blowBlend   0→1 팔을 앞으로 뻗기(손키스)
//   heartT      -1 = 아직/이미 없음, 0..1 비행 진행
//   burstT      -1 = 없음, 0..1 버스트 진행
export function sampleMatildaKissFrame(elapsedMs, out) {
  const e = elapsedMs > 0 ? elapsedMs : 0
  out.lipsBlend = easeInOutSine(clamp01(e / MATILDA_KISS_HAND_TO_LIPS_MS))
  out.blowBlend = easeOutCubic(clamp01((e - MATILDA_KISS_BLOW_MS) / MATILDA_KISS_ARM_EXTEND_MS))
  out.heartT = e >= MATILDA_KISS_BLOW_MS && e < MATILDA_KISS_HEART_HIT_MS
    ? (e - MATILDA_KISS_BLOW_MS) / (MATILDA_KISS_HEART_HIT_MS - MATILDA_KISS_BLOW_MS)
    : -1
  out.burstT = e >= MATILDA_KISS_HEART_HIT_MS && e < MATILDA_KISS_HEART_HIT_MS + MATILDA_KISS_BURST_MS
    ? (e - MATILDA_KISS_HEART_HIT_MS) / MATILDA_KISS_BURST_MS
    : -1
  return out
}

// ── 공유 상태: 시작 시각 + 현재 단계(useSyncExternalStore용) ─────────────────
let startedAtMs = null
let stage = 'none'
const listeners = new Set()

function emit() {
  for (const listener of listeners) listener()
}

export function subscribeMatildaKissStage(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getMatildaKissStage() {
  return stage
}

export function getMatildaKissStartedAtMs() {
  return startedAtMs
}

export function beginMatildaKissDeath(nowMs) {
  startedAtMs = nowMs
  setMatildaKissStage('kiss')
}

export function setMatildaKissStage(next) {
  if (stage === next) return
  stage = next
  emit()
}

// 재시작·새 판·로비 복귀·결과창 바로 복귀에서 반드시 부른다.
export function resetMatildaKissDeath() {
  startedAtMs = null
  setMatildaKissStage('none')
}

// ── 마틸다 리그 등록 (MatildaMesh가 게임 안에서만 등록한다) ───────────────────
let matildaRig = null

export function registerMatildaKissRig(rig) {
  matildaRig = rig
  return () => {
    if (matildaRig === rig) matildaRig = null
  }
}

export function getMatildaKissRig() {
  return matildaRig
}
