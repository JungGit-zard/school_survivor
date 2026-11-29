// 곰돌이 잠옷(pajama, Terry 2026-11-29 단추 옷): 한 판에 한 번 마틸다 접촉 즉사를 막는다.
// 판정은 useGameStore.killPlayer('matilda') 한 곳. 막으면 store가 triggerPajamaGuard()를 부르고,
// PajamaGuardEffect.jsx가 구독해 하트 방패 + "잠옷이 지켜줬다!" 글자를 1초 띄운다.
// HP 0 사망(damagePlayer)은 막지 않는다.

// 막은 뒤 무적 시간(게임 시간). 이 동안 마틸다 즉사와 일반 피해를 모두 받지 않는다.
export const PAJAMA_GUARD_MS = 1500
export const PAJAMA_GUARD_TEXT_MS = 1000
export const PAJAMA_GUARD_KILL_SOURCE = 'matilda'

const listeners = new Set()

export function triggerPajamaGuard() {
  listeners.forEach((fn) => {
    try { fn() } catch { /* 연출 실패가 판정을 막으면 안 된다. */ }
  })
}

export function subscribePajamaGuard(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

// ── Terry 2026-11-29: "마틸다와 접촉하는 순간 화면이 잠깐 멈추면서 잠옷효과 발현" + "보호 직후 마틸다를 옆으로 밀어낸다".
// 순서: 막는 순간 히트스톱(게임 시뮬레이션·애니메이션 정지, BGM은 계속) PAJAMA_HITSTOP_MS 동안 잠옷 효과가
// 실시간으로 뜨고 → 정지가 풀리면 마틸다를 로사리→마틸다 선의 옆(수직)으로 MATILDA_SHOVE_DISTANCE만큼
// MATILDA_SHOVE_MS 동안 미끄러지듯 밀어내고, 로사리는 마틸다 반대쪽으로 넉백된다. 마틸다는 피해를 받지 않는다.
// 히트스톱은 기존 일시정지(phase 'paused')를 pauseSource 'hitstop'으로 쓴다 — 새 전역 시스템 없음.
export const PAJAMA_HITSTOP_MS = 200
export const PAJAMA_HITSTOP_PAUSE_SOURCE = 'hitstop'
export const MATILDA_SHOVE_DISTANCE = 3.5
export const MATILDA_SHOVE_MS = 200

function unit(x, z, fallbackX = 0, fallbackZ = 1) {
  const len = Math.hypot(x, z)
  return len > 1e-6 ? { x: x / len, z: z / len } : { x: fallbackX, z: fallbackZ }
}

// 로사리 넉백 속도(마틸다 반대쪽). 같은 자리면 +z.
export function resolvePajamaKnockback(playerX, playerZ, matildaX, matildaZ, speed) {
  const dir = unit(playerX - matildaX, playerZ - matildaZ)
  return { x: dir.x * speed, y: 0, z: dir.z * speed }
}

// 마틸다를 밀어낼 목표점. 로사리→마틸다 선에 수직인 두 방향 중 맵 안이고 장애물에 막히지 않는 쪽,
// 둘 다 되면 벽에서 더 먼 쪽을 고른다. 결과는 맵 안으로 clamp한다(장애물 관통은 물리 몸체가 푼다).
//   bounds: { halfX, halfZ }, margin: 마틸다 몸 반폭, isPathBlocked(fromX, fromZ, toX, toZ) → bool
export function resolveMatildaShoveTarget({
  matildaX, matildaZ, playerX, playerZ, bounds, margin = 0,
  distance = MATILDA_SHOVE_DISTANCE, isPathBlocked = () => false,
}) {
  const along = unit(matildaX - playerX, matildaZ - playerZ)
  const sides = [{ x: -along.z, z: along.x }, { x: along.z, z: -along.x }]
  const limitX = Math.max(0, (bounds?.halfX ?? Infinity) - margin)
  const limitZ = Math.max(0, (bounds?.halfZ ?? Infinity) - margin)
  const clampX = (v) => Math.min(limitX, Math.max(-limitX, v))
  const clampZ = (v) => Math.min(limitZ, Math.max(-limitZ, v))
  const scored = sides.map((side) => {
    const rawX = matildaX + side.x * distance
    const rawZ = matildaZ + side.z * distance
    const inBounds = Math.abs(rawX) <= limitX && Math.abs(rawZ) <= limitZ
    const x = clampX(rawX)
    const z = clampZ(rawZ)
    const blocked = isPathBlocked(matildaX, matildaZ, x, z) === true
    const clearance = Math.min(limitX - Math.abs(x), limitZ - Math.abs(z))
    const travel = Math.hypot(x - matildaX, z - matildaZ)
    return { side, x, z, score: (blocked ? 0 : 2) + (inBounds ? 1 : 0), clearance, travel }
  })
  scored.sort((a, b) => (b.score - a.score) || (b.travel - a.travel) || (b.clearance - a.clearance))
  const best = scored[0]
  return { x: best.x, z: best.z, sideX: best.side.x, sideZ: best.side.z }
}
