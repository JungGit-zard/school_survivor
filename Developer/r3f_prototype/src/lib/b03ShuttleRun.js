// 2026-08-23 사용자 지시로 필살기를 전면 개정했다.
//   (1) 왕복 달리기 속도 = 평소 이동속도의 정확히 3배,
//   (2) 접촉 피해 = 플레이어가 "그 순간 가진" 체력의 30%(고정 수치 아님).
// 속도는 상수 duration으로 못박지 않는다 — 레인 길이 ÷ (기본속도 × 3)으로 역산해야
// 맵 halfX가 바뀌어도 화면상 달리는 속도가 사양 그대로 유지된다.
// 배수 3은 2026-08-29 사용자 재지시로 확정된 최종 사양이다. 그 전의 10배는 출발점이
// 아레나 가장자리로 고정이던 시절, 왕복이 너무 길다는 이유로 올린 값이었다. 지금은
// 출발점이 보스의 현재 위치라 평균 편도가 짧아졌고, 사양도 "달리기"가 아니라
// "평소 걷는 애니메이션 그대로 3배 속도로 그 직선 위를 걷는다"로 바뀌었다.
// 2026-11-22 Terry "3스테이지 체육선생 셔틀런필살기는 지금의 이동속도 2배": 3 → 6.
// 평소 속도 0.5225 기준 코스 속도 1.5675 → 3.135 u/s. 예고(1.25초)·스턴·피해·레인 형태는 그대로다.
export const B03_SHUTTLE_SPEED_MULTIPLIER = 6
// ENEMY_STATS를 여기서 import하면 Enemy.jsx ↔ 이 모듈이 순환 참조가 된다.
// 호출부(Enemy.jsx)가 stats.speed를 넘기는 것이 정본이고, 이 값은 그때의 폴백일 뿐이다.
export const B03_SHUTTLE_BASE_SPEED = 0.5225
// B01 삼각자(mathTeacherSpecial.js)와 같은 형태의 비율 피해.
export const B03_SHUTTLE_PLAYER_DAMAGE_RATIO = 0.22 // ×1.5 contact → 33% of current HP (Terry 12-06)
export const B03_SHUTTLE_TELEGRAPH_MS = 1_250
export const B03_SHUTTLE_STUN_MS = 1_200
export const B03_SHUTTLE_LANE_WIDTH = 1.2
// 반환 지점을 벽에 딱 붙이지 않기 위한 여유. 레인 끝을 halfX에서 이만큼 안쪽으로 당긴다.
export const B03_SHUTTLE_LANE_EDGE_INSET = 0.9
// 예고선 깜빡임: 텔레그래프 1.25초 동안 밝기가 1.5번 오르내린다("바닥에 예상루트가 깜빡인후").
// 2026-11-14 Terry "커졌다,작아지는 속도를 절반으로": 3회(2.4Hz) → 1.5회(1.2Hz). 텔레그래프 길이는 그대로.
export const B03_SHUTTLE_TELEGRAPH_BLINKS = 1.5
export const B03_SHUTTLE_TELEGRAPH_BLINK_MIN = 0.25
// 2026-12-05 Terry 승인 보스 필살기 업그레이드: HP 30% 시전만 편도 2 → 3번.
// 두 번째 편도(복귀)가 끝나면 세 번째 레인이 플레이어 쪽으로 1.6 옮겨지고 800ms 동안 다시 깜빡인 뒤 한 번 더 달린다.
// 피해(현재 HP 30%)·속도(×6)는 그대로다. HP 65% 시전은 예전과 같은 2번이다.
export const B03_SHUTTLE_THIRTY_PASS_COUNT = 3
export const B03_SHUTTLE_DEFAULT_PASS_COUNT = 2
export const B03_SHUTTLE_THIRD_LANE_SHIFT = 1.6
export const B03_SHUTTLE_RETELEGRAPH_MS = 800

export function getB03ShuttleRunPlayerDamage(currentHp) {
  return Math.max(0, currentHp) * B03_SHUTTLE_PLAYER_DAMAGE_RATIO
}

// 편도 1회 소요시간(ms) = 레인 길이 / (기본 이동속도 × B03_SHUTTLE_SPEED_MULTIPLIER).
// 길이 0(미시전 idle 상태의 기본값)일 때 advance의 나눗셈이 터지지 않도록 하한 1ms를 둔다.
export function getB03ShuttleRunPassDurationMs(startX, endX, baseSpeed = B03_SHUTTLE_BASE_SPEED) {
  const distance = Math.abs(endX - startX)
  const speed = Math.max(0.0001, baseSpeed * B03_SHUTTLE_SPEED_MULTIPLIER)
  return Math.max(1, (distance / speed) * 1000)
}

export function createB03ShuttleRunState({
  phase = 'idle', laneZ = 0, startX = 0, endX = 0,
  baseSpeed = B03_SHUTTLE_BASE_SPEED,
  triggeredSixtyFive = false, triggeredThirty = false,
} = {}) {
  return {
    phase, elapsedMs: 0, passIndex: -1, laneZ, startX, endX,
    passDurationMs: getB03ShuttleRunPassDurationMs(startX, endX, baseSpeed),
    passCount: B03_SHUTTLE_DEFAULT_PASS_COUNT,
    hitPasses: [false, false, false], triggeredSixtyFive, triggeredThirty,
  }
}

function getPassCount(state) {
  return state?.passCount === B03_SHUTTLE_THIRTY_PASS_COUNT ? B03_SHUTTLE_THIRTY_PASS_COUNT : B03_SHUTTLE_DEFAULT_PASS_COUNT
}

// 패스 번호 → 그 패스의 X 진행(짝수 = start → end, 홀수 = end → start).
function getPassX(state, passIndex, local) {
  return passIndex % 2 === 0
    ? state.startX + (state.endX - state.startX) * local
    : state.endX + (state.startX - state.endX) * local
}

// 마지막 패스가 끝난 자리(편도 수가 홀수면 endX, 짝수면 startX). 기절·마지막 착지 링 위치.
export function getB03ShuttleRunFinishX(state) {
  return getPassCount(state) % 2 === 1 ? state.endX : state.startX
}

// 세 번째 레인 Z: 지금 레인에서 플레이어 쪽으로 정확히 1.6 옮긴다(경계 안으로 당김).
// 플레이어 Z를 모르거나 레인 위에 딱 서 있으면 아레나 중앙 쪽으로 옮긴다.
export function getB03ShuttleThirdLaneZ(laneZ, playerZ, halfZ) {
  let dir = Number.isFinite(playerZ) ? Math.sign(playerZ - laneZ) : 0
  if (dir === 0) dir = laneZ > 0 ? -1 : 1
  const shifted = laneZ + dir * B03_SHUTTLE_THIRD_LANE_SHIFT
  return Number.isFinite(halfZ) ? getB03ShuttleRunLaneZ(shifted, halfZ) : shifted
}

// HP 임계에 닿으면 경과 시간과 무관하게 반드시 발현한다(2026-08-23 사용자 지시).
export function getB03ShuttleRunTrigger({ hpRatio = 1, chargeState = 'idle', state } = {}) {
  if (!state || state.phase !== 'idle' || chargeState !== 'chase') return null
  if (hpRatio <= 0.65 && !state.triggeredSixtyFive) return 'sixtyFive'
  if (hpRatio <= 0.30 && !state.triggeredThirty) return 'thirty'
  return null
}

export function startB03ShuttleRun(state, trigger, { laneZ, startX, endX, baseSpeed = B03_SHUTTLE_BASE_SPEED }) {
  if (!state || (trigger !== 'sixtyFive' && trigger !== 'thirty')) return state
  return {
    ...state, phase: 'telegraph', elapsedMs: 0, passIndex: -1, laneZ, startX, endX,
    passDurationMs: getB03ShuttleRunPassDurationMs(startX, endX, baseSpeed),
    passCount: trigger === 'thirty' ? B03_SHUTTLE_THIRTY_PASS_COUNT : B03_SHUTTLE_DEFAULT_PASS_COUNT,
    hitPasses: [false, false, false],
    triggeredSixtyFive: state.triggeredSixtyFive || trigger === 'sixtyFive',
    triggeredThirty: state.triggeredThirty || trigger === 'thirty',
  }
}

// ctx(선택): { playerZ, halfZ } — 세 번째 레인을 플레이어 쪽으로 옮길 때만 쓴다.
export function advanceB03ShuttleRun(state, deltaMs = 0, ctx = null) {
  if (!state || state.phase === 'idle') return state
  const elapsedMs = state.elapsedMs + Math.max(0, deltaMs)
  if (state.phase === 'telegraph') {
    if (elapsedMs < B03_SHUTTLE_TELEGRAPH_MS) return { ...state, elapsedMs }
    return { ...state, phase: 'active', elapsedMs: elapsedMs - B03_SHUTTLE_TELEGRAPH_MS, passIndex: 0 }
  }
  if (state.phase === 'active') {
    const passCount = getPassCount(state)
    const passIndex = Math.floor(elapsedMs / state.passDurationMs)
    // 3패스 시전: 두 번째 편도가 끝나면 레인을 옮기고 다시 깜빡인다(retelegraph). 경과는 따로 센다.
    if (passCount === B03_SHUTTLE_THIRTY_PASS_COUNT && passIndex >= 2 && !(state.elapsedMs >= state.passDurationMs * 2)) {
      return {
        ...state, phase: 'retelegraph', passIndex: -1,
        elapsedMs: elapsedMs - state.passDurationMs * 2,
        fromLaneZ: state.laneZ,
        laneZ: getB03ShuttleThirdLaneZ(state.laneZ, ctx?.playerZ, ctx?.halfZ),
      }
    }
    if (passIndex < passCount) return { ...state, elapsedMs, passIndex }
    return { ...state, phase: 'stun', elapsedMs: elapsedMs - state.passDurationMs * passCount, passIndex: -1 }
  }
  if (state.phase === 'retelegraph') {
    if (elapsedMs < B03_SHUTTLE_RETELEGRAPH_MS) return { ...state, elapsedMs }
    const activeMs = state.passDurationMs * 2 + (elapsedMs - B03_SHUTTLE_RETELEGRAPH_MS)
    return advanceB03ShuttleRun({ ...state, phase: 'active', elapsedMs: activeMs, passIndex: 2 }, 0, ctx)
  }
  if (state.phase === 'stun') {
    if (elapsedMs < B03_SHUTTLE_STUN_MS) return { ...state, elapsedMs }
    return { ...state, phase: 'idle', elapsedMs: 0, passIndex: -1, hitPasses: [false, false, false] }
  }
  return state
}

export function getB03ShuttleRunX(state) {
  if (state?.phase === 'stun') return getB03ShuttleRunFinishX(state)
  if (state?.phase !== 'active') return state?.startX ?? 0
  const localProgress = Math.min(1, (state.elapsedMs % state.passDurationMs) / state.passDurationMs)
  return getPassX(state, state.passIndex, localProgress)
}

export function getB03ShuttleRunLaneZ(laneZ, halfZ) {
  const inset = B03_SHUTTLE_LANE_WIDTH / 2 + 0.4
  return Math.max(-halfZ + inset, Math.min(halfZ - inset, laneZ))
}

// 출발점은 반드시 보스가 "지금 서 있는" X다. 예전에는 가까운 쪽 벽 좌표를 출발점으로 잡아서,
// 텔레그래프가 끝나는 첫 액티브 프레임에 보스가 최대 6.6유닛을 한 프레임에 순간이동했다
// (2026-08-29 사용자 보고: "완전히 엉뚱한 곳으로 보스가 날아가서"). 도착점만 반대편 끝이다.
// 편도 거리가 짧아지면 소요시간도 같이 줄지만 그게 정상이다 — 사양은 duration이 아니라 속도(×3)다.
export function getB03ShuttleRunLaneX(bossX, halfX, edgeInset = B03_SHUTTLE_LANE_EDGE_INSET) {
  const limit = Math.max(0, halfX - edgeInset)
  const safeBossX = Number.isFinite(bossX) ? bossX : 0
  const startX = Math.max(-limit, Math.min(limit, safeBossX))
  return { startX, endX: startX <= 0 ? limit : -limit }
}

// 필살기 발동 시 레인 전체를 보스 좌표 하나로 확정한다. 레인 Z를 플레이어 Z로 잡던
// 옛 호출부는 바닥 경고선과 실제 주행선이 어긋났다 — 보스는 _vel.z = 0으로 자기 Z를
// 달리는데 선만 플레이어 쪽에 그려졌고, 피격 판정은 레인 Z와 보스 X를 섞어 썼다.
export function getB03ShuttleRunLaneFromBoss(bossX, bossZ, halfX, halfZ) {
  const { startX, endX } = getB03ShuttleRunLaneX(bossX, halfX)
  return { laneZ: getB03ShuttleRunLaneZ(bossZ, halfZ), startX, endX }
}

// 예고선은 "자기가 왕복해서 달릴 코스"만 덮어야 한다. 예전에는 x=0 중심에 폭 halfX*2로
// 아레나 전폭을 칠해서, 보스가 중앙에서 발동하면(코스 0 → +6.6 → 0) 왼쪽 절반이 통째로
// 거짓 경고였다. 폭·중심은 실제 [startX, endX] 구간에서만 나온다.
// startX === endX(레인 길이 0)면 boxGeometry 폭이 0이 되므로 하한을 둔다.
export const B03_SHUTTLE_LANE_MIN_LENGTH = 0.1

export function getB03ShuttleRunLaneGeometry(startX, endX) {
  const safeStartX = Number.isFinite(startX) ? startX : 0
  const safeEndX = Number.isFinite(endX) ? endX : 0
  return {
    centerX: (safeStartX + safeEndX) / 2,
    length: Math.max(B03_SHUTTLE_LANE_MIN_LENGTH, Math.abs(safeEndX - safeStartX)),
  }
}

// 보스가 바라봐야 할 X 방향(+/-). 이걸 회전에 반영하지 않으면 걷기 애니메이션이 돌아도
// 몸은 정면을 유지한 채 옆으로 미끄러져 "달리는 느낌이 전혀 나지 않는" 이동이 된다.
export function getB03ShuttleRunFacingX(state) {
  if (!state || state.phase === 'idle' || state.phase === 'stun') return 0
  const outbound = state.endX - state.startX
  // 다시 깜빡이는 동안(retelegraph)은 세 번째 편도(= 바깥쪽) 방향으로 미리 돌아선다.
  return state.phase === 'active' && state.passIndex % 2 === 1 ? -outbound : outbound
}

// 텔레그래프 경과 시간 → 예고선 불투명도 배수(1 = 원래 밝기, 0.25 = 가장 어두울 때).
// 리액트 state를 매 프레임 갱신하면 리렌더가 폭주하므로, 호출부(useFrame)가 이 값을
// 머티리얼 opacity에 직접 곱해 쓴다.
export function getB03ShuttleTelegraphBlinkFactor(elapsedMs, durationMs = B03_SHUTTLE_TELEGRAPH_MS) {
  const cycles = B03_SHUTTLE_TELEGRAPH_BLINKS * (Math.max(0, elapsedMs) / durationMs)
  const pulse = 0.5 + 0.5 * Math.cos(cycles * Math.PI * 2)
  return B03_SHUTTLE_TELEGRAPH_BLINK_MIN + (1 - B03_SHUTTLE_TELEGRAPH_BLINK_MIN) * pulse
}

export function consumeB03ShuttleRunPassHit(state, playerZ, playerX, bossX) {
  const passIndex = state?.passIndex
  if (state?.phase !== 'active' || passIndex < 0 || passIndex >= getPassCount(state) || state.hitPasses[passIndex]
    || Math.abs(playerZ - state.laneZ) >= B03_SHUTTLE_LANE_WIDTH / 2
    || !Number.isFinite(playerX) || !Number.isFinite(bossX) || Math.abs(playerX - bossX) >= 0.7) return { state, hit: false }
  const hitPasses = [...state.hitPasses]
  hitPasses[passIndex] = true
  // 수치가 아니라 "맞았는가"만 낸다 — 실제 피해는 비율이라 호출부가 그 순간 플레이어 HP로 계산한다.
  return { state: { ...state, hitPasses }, hit: true }
}

// ── 2026-11-08 "쿵쿵쿵" 홉 이동(사용자 지시) ─────────────────────────────────────
// 사양: 바닥에 코스를 먼저 보여 준 뒤, 보스가 그 코스를 따라 쿵, 쿵, 쿵 뛰어간다.
// 수평 진행은 기존 getB03ShuttleRunX(속도 ×3 선형)를 그대로 쓴다 — 포물선 도약은 공중에서
// 수평 속도가 일정하므로 이게 물리적으로도 맞고, 피격 판정·소요시간·피해 수치가 하나도 안 바뀐다.
// 홉은 순수 시각(높이)이며 한 패스는 정수 개의 홉으로 나눠 패스 끝이 항상 착지와 맞물린다.
export const B03_SHUTTLE_HOP_TARGET_MS = 500
export const B03_SHUTTLE_HOP_HEIGHT = 0.45
export const B03_SHUTTLE_STOMP_RING_MS = 320
// 보스 몸통을 코스로 끌고 갈 때 한 프레임 최대 이동 = 코스 속도 × delta × 이 배수.
// 정상 주행이면 코스와 몸통 차이가 한 프레임 분량이라 그대로 붙고, 무엇에 밀려 벗어났어도
// 한 프레임에 순간이동하지 않고 이 상한으로 따라잡는다.
export const B03_SHUTTLE_BODY_CATCHUP = 2

export function getB03ShuttleHopCount(passDurationMs) {
  const safe = Number.isFinite(passDurationMs) ? passDurationMs : 0
  return Math.max(1, Math.round(safe / B03_SHUTTLE_HOP_TARGET_MS))
}

// 액티브 경과 시간(ms) → 현재 홉 위치. 패스 경계에서는 다음 패스의 0번 홉으로 넘어간다.
function getB03ShuttleHopTiming(state) {
  const passDurationMs = state.passDurationMs
  const hopCount = getB03ShuttleHopCount(passDurationMs)
  const hopDurationMs = passDurationMs / hopCount
  const local = Math.max(0, state.elapsedMs % passDurationMs)
  const hopIndex = Math.min(hopCount - 1, Math.floor(local / hopDurationMs))
  const hopElapsedMs = local - hopIndex * hopDurationMs
  return { hopIndex, hopDurationMs, hopElapsedMs, progress: Math.min(1, hopElapsedMs / hopDurationMs) }
}

// 보스 시각 그룹을 띄울 높이(world units). 액티브가 아니면 항상 0 — 끝나면 바닥에 붙어 있다.
export function getB03ShuttleRunHopHeight(state) {
  if (state?.phase !== 'active' || !(state.passDurationMs > 0)) return 0
  const { progress } = getB03ShuttleHopTiming(state)
  return 4 * B03_SHUTTLE_HOP_HEIGHT * progress * (1 - progress)
}

function getB03ShuttleLaneXAtActiveMs(state, activeMs) {
  const passDurationMs = state.passDurationMs
  const passIndex = Math.min(getPassCount(state) - 1, Math.max(0, Math.floor(activeMs / passDurationMs)))
  const local = Math.min(1, Math.max(0, (activeMs - passIndex * passDurationMs) / passDurationMs))
  return getPassX(state, passIndex, local)
}

// 착지 충격 링: 직전 착지점에 바닥 링 하나가 퍼지며 사라진다. 상태에서 바로 유도하므로
// 잔여 이펙트가 쌓일 수 없다 — 링은 언제나 0개 또는 1개이고, idle이면 반드시 null이다.
// 출발 도약(0번 패스 0번 홉)은 착지가 아니라 링이 없다. 마지막 착지는 stun 첫 구간에서 보인다.
export function getB03ShuttleStompRing(state) {
  if (!state || !(state.passDurationMs > 0)) return null
  if (state.phase === 'stun') {
    if (state.elapsedMs >= B03_SHUTTLE_STOMP_RING_MS) return null
    return { x: getB03ShuttleRunFinishX(state), z: state.laneZ, progress: Math.max(0, state.elapsedMs) / B03_SHUTTLE_STOMP_RING_MS }
  }
  // 두 번째 편도 끝 착지(레인을 옮기기 직전 자리). 링은 옮기기 전 레인에 남는다.
  if (state.phase === 'retelegraph') {
    if (state.elapsedMs >= B03_SHUTTLE_STOMP_RING_MS) return null
    return { x: state.startX, z: state.fromLaneZ ?? state.laneZ, progress: Math.max(0, state.elapsedMs) / B03_SHUTTLE_STOMP_RING_MS }
  }
  if (state.phase !== 'active') return null
  const { hopIndex, hopElapsedMs } = getB03ShuttleHopTiming(state)
  // 첫 패스와, 레인을 옮긴 세 번째 패스의 출발 도약은 착지가 아니다.
  if ((state.passIndex === 0 || state.passIndex === 2) && hopIndex === 0) return null
  if (hopElapsedMs >= B03_SHUTTLE_STOMP_RING_MS) return null
  const x = getB03ShuttleLaneXAtActiveMs(state, state.elapsedMs - hopElapsedMs)
  return { x, z: state.laneZ, progress: hopElapsedMs / B03_SHUTTLE_STOMP_RING_MS }
}

// 착지 '쿵' SFX 엣지(2026-11-08 soundmini). 링은 착지마다 progress 0에서 새로 시작하므로
// 직전 프레임에 링이 없었거나 progress가 줄었으면 이번 프레임이 새 착지다. 히치로 링 사이 공백을
// 건너뛰어도(progress 감소) 잡힌다. 출발 도약은 링이 없어 소리도 없다. 움직임은 건드리지 않는다.
export function isB03ShuttleNewLanding(previousProgress, ring) {
  if (!ring) return false
  return previousProgress == null || ring.progress < previousProgress
}

// 몸통 좌표를 목표 쪽으로 최대 maxStep만큼만 옮긴다(XZ 거리 기준). 순간이동 차단의 마지막 방어선.
export function stepB03ShuttleBodyToward(currentX, currentZ, targetX, targetZ, maxStep) {
  const dx = targetX - currentX
  const dz = targetZ - currentZ
  const distance = Math.hypot(dx, dz)
  const limit = Math.max(0, Number.isFinite(maxStep) ? maxStep : 0)
  if (distance <= limit || distance === 0) return { x: targetX, z: targetZ }
  const scale = limit / distance
  return { x: currentX + dx * scale, z: currentZ + dz * scale }
}

export function getB03ShuttleBodyMaxStep(baseSpeed, deltaMs) {
  const speed = Math.max(0.0001, (Number.isFinite(baseSpeed) ? baseSpeed : B03_SHUTTLE_BASE_SPEED) * B03_SHUTTLE_SPEED_MULTIPLIER)
  return speed * Math.max(0, deltaMs) / 1000 * B03_SHUTTLE_BODY_CATCHUP
}
