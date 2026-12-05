// B01(1스테이지 수학 선생) 필살기 「컴퍼스 원 그리기」 (Terry 2026-12-05 승인 보스 필살기 업그레이드).
// HP 50% 이하에서, 쿨다운(18초)이 차 있으면 일반 돌진 대신 발동한다.
//   1) 보스 발밑에 큰 나무 컴퍼스를 꽂고 분필 원(반경 2.4)을 1000ms 동안 시계 방향으로 그린다(예고).
//   2) 연필 다리가 그 원을 800ms 동안 한 바퀴 쓸고 지나간다 — 띠(1.2 ~ 2.6) 안에서 다리에 닿으면 현재 HP 18%.
//   3) 컴퍼스가 바닥에 박혀 보스가 1200ms 동안 꼼짝 못 한다(공략 구간).
// 안전지대: 보스에게 바짝 붙기(< 1.2) 또는 바깥(> 2.6). 둘 다 항상 존재한다.
// 모든 타이밍·판정·피해가 이 파일 하나에서 나온다 — Enemy.jsx(판정)·BossSpecialVisuals.jsx(바닥 표시)·ZombieMesh.jsx(포즈)가 공유한다.

export const B01_COMPASS_HP_RATIO = 0.5
export const B01_COMPASS_COOLDOWN_MS = 18_000
export const B01_COMPASS_DRAW_MS = 1_000
export const B01_COMPASS_SWEEP_MS = 800
export const B01_COMPASS_STUCK_MS = 1_200
export const B01_COMPASS_TOTAL_MS = B01_COMPASS_DRAW_MS + B01_COMPASS_SWEEP_MS + B01_COMPASS_STUCK_MS

// 분필 원(예고선) 반경과 실제 피해 띠. world units (1 블록 = 4 units).
export const B01_COMPASS_RING_RADIUS = 2.4   // 0.6 블록
export const B01_COMPASS_INNER_RADIUS = 1.2  // 0.3 블록 — 이보다 안쪽(보스에 붙음)은 안전
export const B01_COMPASS_OUTER_RADIUS = 2.6  // 0.65 블록 — 이보다 바깥은 안전

// 한 번 쓸고 지나가는 단일 타격. 무적시간을 존중한다(연타 기술이 아니다).
export const B01_COMPASS_PLAYER_DAMAGE_RATIO = 0.18

export function getB01CompassPlayerDamage(currentHp) {
  return Math.max(0, currentHp) * B01_COMPASS_PLAYER_DAMAGE_RATIO
}

// 쿨다운은 "마지막 시전 시작" 기준 게임시간(ms). 아직 한 번도 안 썼으면 lastStartAgeMs = -Infinity.
export function isB01CompassReady({ hpRatio = 1, ageMs = 0, lastStartAgeMs = -Infinity } = {}) {
  return hpRatio <= B01_COMPASS_HP_RATIO && ageMs - lastStartAgeMs >= B01_COMPASS_COOLDOWN_MS
}

// 경과 → 단계. drawProgress: 분필 원이 그려진 비율, sweepProgress: 연필 다리가 돈 비율.
export function getB01CompassPhase(elapsedMs) {
  const t = Math.max(0, elapsedMs || 0)
  const drawProgress = Math.min(1, t / B01_COMPASS_DRAW_MS)
  const sweepProgress = Math.min(1, Math.max(0, (t - B01_COMPASS_DRAW_MS) / B01_COMPASS_SWEEP_MS))
  let stage = 'draw'
  if (t >= B01_COMPASS_TOTAL_MS) stage = 'done'
  else if (t >= B01_COMPASS_DRAW_MS + B01_COMPASS_SWEEP_MS) stage = 'stuck'
  else if (t >= B01_COMPASS_DRAW_MS) stage = 'sweep'
  return { stage, drawProgress, sweepProgress }
}

const TAU = Math.PI * 2

// 바닥 각도 규약: theta = atan2(z, x). 탑다운 화면(+X 오른쪽, +Z 아래)에서 theta가 커지면 시계 방향이다.
// 시작 각은 발동 순간 보스 → 플레이어 방향으로 고정한다(조준 고정).
export function getB01CompassAngle(startAngle, progress) {
  return startAngle + Math.min(1, Math.max(0, progress)) * TAU
}

export function isInB01CompassBand({ centerX, centerZ, targetX, targetZ }) {
  const d = Math.hypot(targetX - centerX, targetZ - centerZ)
  return d >= B01_COMPASS_INNER_RADIUS && d <= B01_COMPASS_OUTER_RADIUS
}

// 이번 프레임에 연필 다리가 [fromProgress, toProgress] 구간을 쓸고 지나가며 대상 각도를 지났는가.
// 대상이 띠 밖이면 언제나 false. 한 바퀴(1.0)는 시작 각까지 포함한다.
export function didB01CompassSweepHit({ centerX, centerZ, startAngle, fromProgress, toProgress, targetX, targetZ }) {
  if (!isInB01CompassBand({ centerX, centerZ, targetX, targetZ })) return false
  const from = Math.max(0, Math.min(1, fromProgress))
  const to = Math.max(0, Math.min(1, toProgress))
  if (!(to > from)) return false
  let rel = (Math.atan2(targetZ - centerZ, targetX - centerX) - startAngle) % TAU
  if (rel < 0) rel += TAU
  // relProgress ∈ [0, 1). 프레임 구간 [from, to)들이 한 바퀴를 빈틈·겹침 없이 덮으므로 각 각도는 정확히 한 번 지나간다.
  const relProgress = rel / TAU
  return relProgress >= from && relProgress < to
}
