import * as THREE from 'three'

const spinAxis = new THREE.Vector3()

// 던진 재료가 날아가는 동안의 회전. 인스턴스 인덱스 해시로 축·위상을 고정하고 각도는
// ageMs로만 굴린다 — 프레임마다 난수를 쓰지 않으므로 같은 상태면 항상 같은 그림이 나온다.
export const CHEF_INGREDIENT_SPIN_RAD_PER_MS = 0.0062

export function applyChefIngredientSpin(target, index, ageMs) {
  const hash = Math.imul((Number.isInteger(index) ? index : 0) + 1, 2654435761) >>> 0
  spinAxis.set(
    ((hash & 255) / 127.5) - 1,
    (((hash >>> 8) & 255) / 127.5) - 1,
    (((hash >>> 16) & 255) / 127.5) - 1,
  )
  if (spinAxis.lengthSq() < 1e-6) spinAxis.set(0, 1, 0)
  spinAxis.normalize()
  const phase = (((hash >>> 24) & 255) / 255) * Math.PI * 2
  const age = Number.isFinite(ageMs) ? ageMs : 0
  target.setFromAxisAngle(spinAxis, phase + age * CHEF_INGREDIENT_SPIN_RAD_PER_MS)
  return target
}

// 2026-12-13 B04 손 재료 → 발사체 이어짐(보스 소품 QA): 발사 직후에는 재료가 손에 들려 있던 자세(보스 정면 yaw로 똑바로 선 채)로 나온다.
// 발사 지점은 보스 몸 가운데라, 무작위 축 회전으로 시작하면 긴 당근 꼬리가 등 뒤로 비죽 나왔다. 똑바로 선 재료의 바닥 발자국은
// 반지름 ≈ 0.22u(3배 크기)라 몸 안에 묻힌다. UPRIGHT_MS 동안 똑바로 날다가(1.6u/s → 약 0.32u, 배 앞을 벗어남)
// BLEND_MS 동안 원래 회전(applyChefIngredientSpin)으로 부드럽게 넘어간다. 그림만 — 위치·판정은 그대로다.
export const CHEF_INGREDIENT_LAUNCH_UPRIGHT_MS = 200
export const CHEF_INGREDIENT_LAUNCH_BLEND_MS = 200
const launchUp = new THREE.Vector3(0, 1, 0)
const launchQuat = new THREE.Quaternion()
const launchSpin = new THREE.Quaternion()

/** 똑바로 선 재료 자세(보스 → 플레이어 방향 yaw). dirX·dirZ = 발사체 속도(풀 velX·velZ). */
export function applyChefIngredientUpright(target, dirX, dirZ) {
  const yaw = Number.isFinite(dirX) && Number.isFinite(dirZ) && (dirX !== 0 || dirZ !== 0) ? Math.atan2(dirX, dirZ) : 0
  return target.setFromAxisAngle(launchUp, yaw)
}

/** 발사 직후 자세 → 날아가는 회전. ageMs가 UPRIGHT+BLEND를 넘으면 applyChefIngredientSpin과 같다. 할당 없음. */
export function applyChefIngredientLaunchSpin(target, index, ageMs, dirX, dirZ) {
  const age = Number.isFinite(ageMs) ? ageMs : Infinity
  if (age >= CHEF_INGREDIENT_LAUNCH_UPRIGHT_MS + CHEF_INGREDIENT_LAUNCH_BLEND_MS) return applyChefIngredientSpin(target, index, ageMs)
  applyChefIngredientUpright(launchQuat, dirX, dirZ)
  if (age <= CHEF_INGREDIENT_LAUNCH_UPRIGHT_MS) return target.copy(launchQuat)
  const u = (age - CHEF_INGREDIENT_LAUNCH_UPRIGHT_MS) / CHEF_INGREDIENT_LAUNCH_BLEND_MS
  applyChefIngredientSpin(launchSpin, index, ageMs)
  return target.slerpQuaternions(launchQuat, launchSpin, u * u * (3 - 2 * u))
}
