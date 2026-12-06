// B02(2스테이지 선생 좀비) 필살기 「출석부 내려찍기」 (Terry 2026-12-05).
// B01 삼각자처럼 돌진이 끝나면 발동한다: 출석부를 머리 위로 들어 올렸다가 정면 바닥에 3번 연속으로 내려찍는다.
// 모든 타이밍·판정·피해·포즈가 이 파일 하나에서 나온다 — Enemy.jsx(판정·텔레그래프)와 ZombieMesh.jsx(팔·출석부 포즈)가 같은 함수를 공유한다.

// 내려찍기 횟수.
export const ATTENDANCE_SLAM_COUNT = 3
// 돌진이 멈춘 뒤 첫 번째 내려찍기까지(머리 위로 드는 시간 포함). 바닥 경고 원이 이 동안 0 → 가득 자란다.
// 720: 돌진에 맞은 직후에도 넉백 160 + 반응 250 + 원 탈출 이동 ~317ms로 첫 타를 피할 수 있게 (balanceqa 12-05, 560이면 회피 불가).
export const ATTENDANCE_SLAM_FIRST_LEAD_MS = 720
// 두 번째·세 번째 내려찍기 간격(다시 들어 올림 + 내려찍기).
export const ATTENDANCE_SLAM_INTERVAL_MS = 440
// 각 사이클 마지막 이 시간 동안 출석부가 머리 위에서 바닥으로 떨어진다(나머지는 들어 올리기·버티기).
export const ATTENDANCE_SLAM_DROP_MS = 110
// 마지막 내려찍기 뒤 숨 고르기 → 이후 일반 차저와 같은 stun(1200ms)으로 넘어간다.
export const ATTENDANCE_SLAM_RECOVERY_MS = 420
// 착지 순간 바닥 원이 진하게 번쩍이는 시간(비주얼 전용).
export const ATTENDANCE_SLAM_IMPACT_FLASH_MS = 140

// 판정: 보스 정면으로 1.05 world units 앞에 놓인 반경 0.95 원(0.24 블록).
// 원이 보스 중심 앞 0.10 units에서 시작하므로 등 뒤 반원은 전부 안전지대다(B01처럼 뒤로 돌아 들어가면 맞지 않는다).
export const ATTENDANCE_SLAM_FORWARD_OFFSET = 1.05
export const ATTENDANCE_SLAM_RADIUS = 0.95

// 피해: 한 번 맞을 때마다 "그 순간" 현재 HP의 12%. 무적시간을 무시한다(간격 440ms < 무적 520ms라
// 무적을 존중하면 2타째가 늘 사라진다). 3타 모두 맞으면 1 - 0.88^3 ≈ 31.9% — B01 삼각자 한 방(현재 HP 30%)과 같은 무게다.
// 현재 HP 비율이라 이 기술만으로는 절대 죽지 않는다.
export const ATTENDANCE_SLAM_PLAYER_DAMAGE_RATIO = 0.1 // ×1.5 contact → 15% per slam (Terry 12-06)

export function getAttendanceSlamImpactMs(index) {
  return ATTENDANCE_SLAM_FIRST_LEAD_MS + index * ATTENDANCE_SLAM_INTERVAL_MS
}

export const ATTENDANCE_SLAM_TOTAL_MS =
  getAttendanceSlamImpactMs(ATTENDANCE_SLAM_COUNT - 1) + ATTENDANCE_SLAM_RECOVERY_MS

export function getAttendanceSlamPlayerDamage(currentHp) {
  return Math.max(0, currentHp) * ATTENDANCE_SLAM_PLAYER_DAMAGE_RATIO
}

// 판정 원의 중심. yaw는 Enemy.jsx _applyRotation의 atan2(x, z) 규약 → 정면 벡터 (sin yaw, cos yaw).
export function getAttendanceSlamCenter({ originX, originZ, yaw = 0, out = { x: 0, z: 0 } }) {
  out.x = originX + Math.sin(yaw) * ATTENDANCE_SLAM_FORWARD_OFFSET
  out.z = originZ + Math.cos(yaw) * ATTENDANCE_SLAM_FORWARD_OFFSET
  return out
}

export function isInAttendanceSlamZone({ centerX, centerZ, targetX, targetZ, radius = ATTENDANCE_SLAM_RADIUS }) {
  const dx = targetX - centerX
  const dz = targetZ - centerZ
  return dx * dx + dz * dz <= radius * radius
}

// 경과 시간 → 지금 몇 번째 내려찍기를 준비 중인지 + 그 경고 원이 얼마나 자랐는지 + 방금 착지했는지.
//   slamIndex : 다음(또는 방금 끝난) 내려찍기 번호. 모두 끝났으면 COUNT.
//   progress  : 현재 사이클 경고 원 진행도 0..1(1 = 착지 순간).
//   impactAgeMs : 가장 최근 착지 뒤 경과(아직 첫 착지 전이면 Infinity).
export function getAttendanceSlamPhase(elapsedMs) {
  const t = Math.max(0, elapsedMs || 0)
  let slamIndex = 0
  while (slamIndex < ATTENDANCE_SLAM_COUNT && t >= getAttendanceSlamImpactMs(slamIndex)) slamIndex += 1
  const impactAgeMs = slamIndex > 0 ? t - getAttendanceSlamImpactMs(slamIndex - 1) : Infinity
  if (slamIndex >= ATTENDANCE_SLAM_COUNT) {
    return { slamIndex, progress: 1, impactAgeMs, done: t >= ATTENDANCE_SLAM_TOTAL_MS }
  }
  const cycleStart = slamIndex === 0 ? 0 : getAttendanceSlamImpactMs(slamIndex - 1)
  const cycleLen = getAttendanceSlamImpactMs(slamIndex) - cycleStart
  return { slamIndex, progress: Math.min(1, (t - cycleStart) / cycleLen), impactAgeMs, done: false }
}

// 출석부 높이 0..1 (1 = 머리 위, 0 = 바닥에 찍힌 상태). 사이클마다 들어 올린 뒤 마지막 DROP_MS 동안 떨어진다.
export function getAttendanceSlamLift(elapsedMs) {
  const t = Math.max(0, elapsedMs || 0)
  const { slamIndex } = getAttendanceSlamPhase(t)
  if (slamIndex >= ATTENDANCE_SLAM_COUNT) return 0
  const cycleStart = slamIndex === 0 ? 0 : getAttendanceSlamImpactMs(slamIndex - 1)
  const impact = getAttendanceSlamImpactMs(slamIndex)
  const dropStart = impact - ATTENDANCE_SLAM_DROP_MS
  if (t >= dropStart) return Math.max(0, 1 - (t - dropStart) / ATTENDANCE_SLAM_DROP_MS)
  const raiseLen = Math.max(1, (dropStart - cycleStart) * 0.7)
  const r = Math.min(1, (t - cycleStart) / raiseLen)
  return 1 - (1 - r) * (1 - r)
}
