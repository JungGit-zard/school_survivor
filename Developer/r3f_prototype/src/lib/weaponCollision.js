import { BUFF_STATS, getPlayerBuffValue } from './playerBuffs.js'

// Pool-backed enemies reuse a stable proxy object.  A weapon must therefore
// keep the generation that it observed, not just the proxy reference.
export function captureEnemyGeneration(rb) {
  return Number.isInteger(rb?.index) && Number.isInteger(rb.generation) ? rb.generation : null
}

// A special enemy's <RigidBody> can unmount without passing through the death
// path that nulls _enemyHit, which leaves weapons holding a freed Rapier handle.
// Touching one panics inside wasm, and the panic leaks the wasm-bindgen borrow
// guard on RawRigidBodySet, so every later world.step() throws "recursive use of
// an object detected which would lead to unsafe aliasing in rust" forever.
// isValid() is the only accessor that answers safely on a freed handle; pooled
// proxies have no isValid at all, hence the typeof check (same idiom as
// starlinkCrash.js).
export function isEnemyHitLive(rb, generation = captureEnemyGeneration(rb)) {
  if (!rb?._enemyHit || rb._enemyDead) return false
  if (typeof rb.isValid === 'function' && !rb.isValid()) return false
  return generation === null || rb.generation === generation
}

// Pooled proxies reject two-argument hits. Legacy special enemies keep their
// existing two-argument contract.
// 스8 상점 공격력 버프(매운 떡볶이·주황 물약): 로사리 무기는 전부 이 함수로 맞히므로 여기 한 곳에서 같은 배율을 곱한다
// (치명타·무기별 값보다 먼저, 무기 데이터는 건드리지 않음). 버프가 없으면 배율 1이라 곱하지 않는다.
// 무기가 아닌 피해(위험 요소 등)는 impact.playerAttackBuff === false로 빠진다.
export function applyEnemyHit(rb, generation, damage, impact) {
  if (!isEnemyHitLive(rb, generation)) return false
  if (impact?.playerAttackBuff !== false) {
    const attackMul = getPlayerBuffValue(BUFF_STATS.ATTACK)
    if (attackMul !== 1) damage *= attackMul
  }
  return generation === null
    ? rb._enemyHit(damage, impact) !== false
    : rb._enemyHit(damage, impact, generation) !== false
}

export function isPointInSweptCapsule2D(fromX, fromZ, toX, toZ, radius, pointX, pointZ) {
  if (!Number.isFinite(radius) || radius < 0) return false
  const dx = toX - fromX
  const dz = toZ - fromZ
  const lengthSq = dx * dx + dz * dz
  let t = 0
  if (lengthSq > 0) {
    t = ((pointX - fromX) * dx + (pointZ - fromZ) * dz) / lengthSq
    t = Math.max(0, Math.min(1, t))
  }
  const nearX = fromX + dx * t
  const nearZ = fromZ + dz * t
  const hitX = pointX - nearX
  const hitZ = pointZ - nearZ
  return hitX * hitX + hitZ * hitZ <= radius * radius
}

export function isPointInOrientedBox2D(centerX, centerZ, yaw, halfWidth, halfDepth, pointX, pointZ) {
  const dx = pointX - centerX
  const dz = pointZ - centerZ
  const sin = Math.sin(yaw)
  const cos = Math.cos(yaw)
  const localX = dx * cos - dz * sin
  const localZ = dx * sin + dz * cos
  return Math.abs(localX) <= halfWidth && Math.abs(localZ) <= halfDepth
}
