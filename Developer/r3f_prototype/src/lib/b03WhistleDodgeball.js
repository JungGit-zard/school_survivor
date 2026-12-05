// B03(3스테이지 체육교사) 필살기 「호루라기 피구공」 (Terry 2026-12-05 승인 보스 필살기 업그레이드).
// 일반 돌진이 끝나면 그냥 멈춰 서던 자리(stun)를 대신한다.
//   1) 호루라기를 분다. 돌진했던 정면 기준 −20° / 0° / +20° 세 갈래 레인(길이 6, 폭 0.7)이 900ms 동안 깜빡인다(조준은 이 순간 고정).
//   2) 피구공 3개를 동시에 던진다. 공에 맞으면 현재 HP 12% (무적시간 존중, 공마다 최대 1회).
//   3) 1000ms 동안 숨을 고른다(공략 구간). 등 뒤 180°는 레인이 하나도 없어 항상 안전하다.
// 타이밍·판정·피해는 이 파일 하나에서 나온다 — Enemy.jsx(판정)·BossSpecialVisuals.jsx(레인·공)·ZombieMesh.jsx(포즈)가 공유한다.

export const B03_DODGEBALL_TELEGRAPH_MS = 900
export const B03_DODGEBALL_LANE_ANGLES_DEG = Object.freeze([-20, 0, 20])
export const B03_DODGEBALL_COUNT = B03_DODGEBALL_LANE_ANGLES_DEG.length
export const B03_DODGEBALL_LANE_LENGTH = 6   // 1.5 블록
export const B03_DODGEBALL_LANE_WIDTH = 0.7  // 0.175 블록
// 공은 보스 손 앞(0.5)에서 출발해 레인 끝(6)까지 굴러간다.
export const B03_DODGEBALL_START_DISTANCE = 0.5
export const B03_DODGEBALL_SPEED = 9 // units/s
export const B03_DODGEBALL_FLIGHT_MS =
  ((B03_DODGEBALL_LANE_LENGTH - B03_DODGEBALL_START_DISTANCE) / B03_DODGEBALL_SPEED) * 1000
export const B03_DODGEBALL_RECOVERY_MS = 1_000
export const B03_DODGEBALL_TOTAL_MS = B03_DODGEBALL_TELEGRAPH_MS + B03_DODGEBALL_FLIGHT_MS + B03_DODGEBALL_RECOVERY_MS
export const B03_DODGEBALL_PLAYER_DAMAGE_RATIO = 0.12
// 비주얼: 공 반지름, 튀는 높이, 튀는 횟수(레인 위에서 2번 바닥에 닿는다 → 흙먼지).
export const B03_DODGEBALL_BALL_RADIUS = 0.26
export const B03_DODGEBALL_BOUNCE_HEIGHT = 0.55
export const B03_DODGEBALL_BOUNCES = 2

export function getB03DodgeballPlayerDamage(currentHp) {
  return Math.max(0, currentHp) * B03_DODGEBALL_PLAYER_DAMAGE_RATIO
}

// 레인 방향. yaw는 Enemy.jsx _applyRotation의 atan2(x, z) 규약 → 정면 (sin yaw, cos yaw).
export function getB03DodgeballLaneDir(yaw, index, out = { x: 0, z: 0 }) {
  const a = yaw + (B03_DODGEBALL_LANE_ANGLES_DEG[index] ?? 0) * (Math.PI / 180)
  out.x = Math.sin(a)
  out.z = Math.cos(a)
  return out
}

export function getB03DodgeballLaneYaw(yaw, index) {
  return yaw + (B03_DODGEBALL_LANE_ANGLES_DEG[index] ?? 0) * (Math.PI / 180)
}

// 경과 → 공이 레인 위 어디쯤(보스 중심에서 거리)에 있는가. 던지기 전이면 null.
export function getB03DodgeballDistance(elapsedMs) {
  const flightMs = (elapsedMs || 0) - B03_DODGEBALL_TELEGRAPH_MS
  if (flightMs < 0) return null
  return Math.min(B03_DODGEBALL_LANE_LENGTH, B03_DODGEBALL_START_DISTANCE + (flightMs / 1000) * B03_DODGEBALL_SPEED)
}

// 공 높이(바닥 기준 공 중심). 레인을 B03_DODGEBALL_BOUNCES번의 포물선으로 나눠 튄다.
export function getB03DodgeballHeight(distance) {
  if (distance == null) return B03_DODGEBALL_BALL_RADIUS
  const span = B03_DODGEBALL_LANE_LENGTH - B03_DODGEBALL_START_DISTANCE
  const p = Math.min(1, Math.max(0, (distance - B03_DODGEBALL_START_DISTANCE) / span))
  return B03_DODGEBALL_BALL_RADIUS + Math.abs(Math.sin(p * Math.PI * B03_DODGEBALL_BOUNCES)) * B03_DODGEBALL_BOUNCE_HEIGHT
}

// 바운스(착지) 지점 거리 목록 — 흙먼지 위치.
export function getB03DodgeballBounceDistances() {
  const span = B03_DODGEBALL_LANE_LENGTH - B03_DODGEBALL_START_DISTANCE
  const out = []
  for (let i = 1; i <= B03_DODGEBALL_BOUNCES; i += 1) out.push(B03_DODGEBALL_START_DISTANCE + (span * i) / B03_DODGEBALL_BOUNCES)
  return out
}

// 레인 판정: 대상이 레인 폭 안(중심선에서 0.35 이내)이고, 이번 프레임에 공이 [fromDist, toDist] 구간을 지나며
// 대상의 레인 방향 위치를 덮었는가. 대상이 보스 뒤(along < 0)면 절대 맞지 않는다.
export function didB03DodgeballHit({ originX, originZ, dirX, dirZ, fromDist, toDist, targetX, targetZ }) {
  if (fromDist == null || toDist == null || !(toDist >= fromDist)) return false
  const dx = targetX - originX
  const dz = targetZ - originZ
  const along = dx * dirX + dz * dirZ
  if (along < 0 || along > B03_DODGEBALL_LANE_LENGTH) return false
  const perp = Math.abs(dx * dirZ - dz * dirX)
  if (perp >= B03_DODGEBALL_LANE_WIDTH / 2) return false
  const pad = B03_DODGEBALL_BALL_RADIUS
  return along >= fromDist - pad && along <= toDist + pad
}
