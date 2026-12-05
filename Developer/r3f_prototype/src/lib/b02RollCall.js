// B02(2스테이지 선생 좀비) 필살기 「지각생 호명」 (Terry 2026-12-05 승인 보스 필살기 업그레이드).
// HP 50% 이하, 쿨다운 15초. 보스가 멈춰 서서 출석부를 펼치고 "○○!" 하고 이름을 부른다.
// 0.5초 간격으로 3번, 그 순간 플레이어가 서 있는 자리에 빨간 원(반경 0.9)을 찍는다(조준은 찍는 순간 고정).
// 각 원은 나타나고 1000ms 뒤 분필이 떨어지며 터진다 → 현재 HP 10% (무적시간 존중).
// 보스는 처음부터 끝까지(약 3.2초) 제자리에 서 있다 — 마지막 폭발 뒤 1초가 공략 구간이다.
// 타이밍·판정·피해는 이 파일 하나에서 나온다 — Enemy.jsx(판정)와 BossSpecialVisuals.jsx(바닥 원)가 공유한다.

export const B02_ROLL_CALL_HP_RATIO = 0.5
export const B02_ROLL_CALL_COOLDOWN_MS = 15_000
export const B02_ROLL_CALL_MARK_COUNT = 3
// 출석부를 펼치는 시간 뒤 첫 호명.
export const B02_ROLL_CALL_FIRST_MARK_MS = 200
export const B02_ROLL_CALL_MARK_INTERVAL_MS = 500
// 원이 나타난 뒤 터질 때까지.
export const B02_ROLL_CALL_FUSE_MS = 1_000
// 터진 원이 진하게 번쩍이는 시간(비주얼 전용).
export const B02_ROLL_CALL_IMPACT_FLASH_MS = 160
// 마지막 폭발 뒤 제자리에 서 있는 공략 구간.
export const B02_ROLL_CALL_RECOVERY_MS = 1_000
export const B02_ROLL_CALL_RADIUS = 0.9 // 0.225 블록
export const B02_ROLL_CALL_PLAYER_DAMAGE_RATIO = 0.1

export function getB02RollCallMarkMs(index) {
  return B02_ROLL_CALL_FIRST_MARK_MS + index * B02_ROLL_CALL_MARK_INTERVAL_MS
}

export function getB02RollCallDetonateMs(index) {
  return getB02RollCallMarkMs(index) + B02_ROLL_CALL_FUSE_MS
}

export const B02_ROLL_CALL_TOTAL_MS =
  getB02RollCallDetonateMs(B02_ROLL_CALL_MARK_COUNT - 1) + B02_ROLL_CALL_RECOVERY_MS

export function getB02RollCallPlayerDamage(currentHp) {
  return Math.max(0, currentHp) * B02_ROLL_CALL_PLAYER_DAMAGE_RATIO
}

export function isB02RollCallReady({ hpRatio = 1, ageMs = 0, lastStartAgeMs = -Infinity } = {}) {
  return hpRatio <= B02_ROLL_CALL_HP_RATIO && ageMs - lastStartAgeMs >= B02_ROLL_CALL_COOLDOWN_MS
}

export function isInB02RollCallMark({ markX, markZ, targetX, targetZ }) {
  const dx = targetX - markX
  const dz = targetZ - markZ
  return dx * dx + dz * dz <= B02_ROLL_CALL_RADIUS * B02_ROLL_CALL_RADIUS
}

// 원 하나의 표시 상태. visible: 그려야 하는가, progress: 0 → 1(1 = 터지는 순간), impactAgeMs: 터진 뒤 경과.
export function getB02RollCallMarkState(elapsedMs, index) {
  const t = Math.max(0, elapsedMs || 0)
  const markAt = getB02RollCallMarkMs(index)
  const detonateAt = getB02RollCallDetonateMs(index)
  if (t < markAt) return { visible: false, progress: 0, impactAgeMs: Infinity }
  if (t < detonateAt) return { visible: true, progress: (t - markAt) / B02_ROLL_CALL_FUSE_MS, impactAgeMs: Infinity }
  const impactAgeMs = t - detonateAt
  return { visible: impactAgeMs < B02_ROLL_CALL_IMPACT_FLASH_MS, progress: 1, impactAgeMs }
}
