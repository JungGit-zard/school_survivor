// B04(4스테이지 주방장) 필살기 「프라이팬 뒤집기」 (Terry 2026-12-05 승인 보스 필살기 업그레이드).
// 2페이즈(격노 돌진) 돌진이 끝나면 그냥 멈춰 서던 자리(stun) 앞에 들어간다.
//   1) 프라이팬을 머리 위로 600ms 들어 올린다(치익). 정면 90° 부채꼴(반경 2.2) 예고가 자란다(조준은 이 순간 고정).
//   2) 내려친다(탕!) — 부채꼴 안이면 현재 HP 22% (무적시간 존중, 1회).
//   3) 달걀 프라이 4개가 보스 주위에 떨어져 기름 웅덩이(반경 0.8, 3초)가 된다. 웅덩이는 피해 없이 이동속도 −30%.
//   4) 500ms 숨 고르기 뒤 기존 차저 stun(1200ms) — 공략 구간.
// 등 뒤 270°는 피해가 없다. 판정·타이밍은 이 파일 하나에서 나온다(Enemy.jsx 판정, BossSpecialVisuals.jsx 표시, ZombieMesh.jsx 포즈).
import { isInMathTeacherSwingArc } from './mathTeacherSpecial.js'

export const B04_PAN_WINDUP_MS = 600
export const B04_PAN_RECOVERY_MS = 500
export const B04_PAN_FAN_DEG = 90
export const B04_PAN_FAN_HALF_RAD = (B04_PAN_FAN_DEG / 2) * (Math.PI / 180)
export const B04_PAN_RADIUS = 2.2 // 0.55 블록
export const B04_PAN_PLAYER_DAMAGE_RATIO = 0.22
export const B04_PAN_IMPACT_FLASH_MS = 160

export const B04_PAN_EGG_COUNT = 4
// 보스 정면 기준 각도(도). 대각선 4방향 — 앞뒤 어디로 피해도 웅덩이 사이 빈 길이 남는다.
export const B04_PAN_EGG_ANGLES_DEG = Object.freeze([45, 135, 225, 315])
export const B04_PAN_EGG_DISTANCE = 2.4
export const B04_PAN_EGG_FLIGHT_MS = 400
export const B04_PAN_PUDDLE_RADIUS = 0.8 // 0.2 블록
export const B04_PAN_PUDDLE_MS = 3_000
// 웅덩이 안에서의 이동속도 배수(−30%).
export const B04_PAN_SLOW_MUL = 0.7
// 웅덩이 안에 있는 동안 매 프레임 이 길이로 감속을 다시 건다 → 밖으로 나오면 곧바로 풀린다.
export const B04_PAN_SLOW_REFRESH_MS = 120

export function getB04PanPlayerDamage(currentHp) {
  return Math.max(0, currentHp) * B04_PAN_PLAYER_DAMAGE_RATIO
}

// 판정은 B01 삼각자와 같은 부채꼴 함수(반경·반각만 다르다). yaw 규약: 정면 (sin yaw, cos yaw).
export function isInB04PanFan({ yaw = 0, originX, originZ, targetX, targetZ }) {
  return isInMathTeacherSwingArc({ yaw, originX, originZ, targetX, targetZ, radius: B04_PAN_RADIUS, halfAngleRad: B04_PAN_FAN_HALF_RAD })
}

// 달걀 착지점 4개(아레나 경계 안으로 당김). out 배열을 재사용한다.
export function getB04PanEggTargets({ originX, originZ, yaw = 0, halfX = Infinity, halfZ = Infinity, out = [] }) {
  const margin = B04_PAN_PUDDLE_RADIUS
  for (let i = 0; i < B04_PAN_EGG_COUNT; i += 1) {
    const a = yaw + B04_PAN_EGG_ANGLES_DEG[i] * (Math.PI / 180)
    const x = originX + Math.sin(a) * B04_PAN_EGG_DISTANCE
    const z = originZ + Math.cos(a) * B04_PAN_EGG_DISTANCE
    const egg = out[i] ?? (out[i] = { fromX: 0, fromZ: 0, x: 0, z: 0 })
    egg.fromX = originX
    egg.fromZ = originZ
    egg.x = Math.max(-halfX + margin, Math.min(halfX - margin, x))
    egg.z = Math.max(-halfZ + margin, Math.min(halfZ - margin, z))
  }
  out.length = B04_PAN_EGG_COUNT
  return out
}

// 달걀 경과(ms, 착지 전 비행 포함) → 웅덩이가 살아 있는가.
export function isB04PanPuddleActive(eggsElapsedMs) {
  return eggsElapsedMs >= B04_PAN_EGG_FLIGHT_MS && eggsElapsedMs < B04_PAN_EGG_FLIGHT_MS + B04_PAN_PUDDLE_MS
}

export function isInAnyB04PanPuddle({ eggs, eggsElapsedMs, targetX, targetZ }) {
  if (!eggs || !isB04PanPuddleActive(eggsElapsedMs)) return false
  const r2 = B04_PAN_PUDDLE_RADIUS * B04_PAN_PUDDLE_RADIUS
  for (let i = 0; i < eggs.length; i += 1) {
    const dx = targetX - eggs[i].x
    const dz = targetZ - eggs[i].z
    if (dx * dx + dz * dz <= r2) return true
  }
  return false
}

// 비주얼: 달걀 비행 진행도(0 → 1 착지)와 웅덩이 페이드(마지막 400ms 동안 1 → 0).
export function getB04PanEggFlightProgress(eggsElapsedMs) {
  return Math.min(1, Math.max(0, eggsElapsedMs / B04_PAN_EGG_FLIGHT_MS))
}

export function getB04PanPuddleFade(eggsElapsedMs) {
  const left = B04_PAN_EGG_FLIGHT_MS + B04_PAN_PUDDLE_MS - eggsElapsedMs
  return Math.min(1, Math.max(0, left / 400))
}
