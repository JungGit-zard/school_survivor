import { pushOffRosari } from './rosariClearZone.js'
import { emitVfx } from './vfxEvents.js'
import { VFX_BURST, spawnVfxBurst } from './vfxBursts.js'

// 타격 별은 로자리 얼굴·몸을 덮지 않게 옆으로 비켜 그린다(그림만). 치명타 별은 크므로 더 멀리.
const SPARK_CLEAR_RADIUS = 0.3
const CRITICAL_CLEAR_RADIUS = 0.55
const clearOf = (x, y, z, radius) => pushOffRosari({ x, z }, x, y, z, radius)

export const COMMON_ENEMY_HIT_SPARK = {
  type: 'hitSpark',
  color: 0xfff0a6,
  life: 180,
  baseScale: 0.16,
  growScale: 0.22,
}

export const COMMON_ENEMY_CRITICAL_HIT_BURST = {
  type: 'criticalHitBurst',
  life: 180,
  baseScale: 0.226,
  growScale: 0.414,
}

export const COMMON_ENEMY_HIT_KNOCKBACK = {
  speed: 0.85,
  durationMs: 70,
}

export function createEnemyHitSparkEvent({ x, z, y = 0.46 }) {
  return {
    ...COMMON_ENEMY_HIT_SPARK,
    y,
    ...clearOf(x, y, z, SPARK_CLEAR_RADIUS),
  }
}

export function createEnemyCriticalHitBurstEvent({ x, z, y = 0.58, strong = false }) {
  return {
    ...COMMON_ENEMY_CRITICAL_HIT_BURST,
    y,
    ...clearOf(x, y, z, CRITICAL_CLEAR_RADIUS),
    strong,
  }
}

export function resolveEnemyHitKnockback(impact = {}) {
  return {
    speed: impact.knockback ?? COMMON_ENEMY_HIT_KNOCKBACK.speed,
    durationMs: impact.knockbackMs ?? COMMON_ENEMY_HIT_KNOCKBACK.durationMs,
    source: impact.source,
  }
}

// 2026-12-20 opt #7: zombie hit sparks and critical stars draw from the pooled BurstVfxLayer (spark / critStar layers,
// one draw call each however many are live) instead of mounting a VFXLayer React component per hit. Same position
// (already pushed off Rosari above), size curve, colour, opacity and life. BurstVfxLayer turns the pool off while a
// Studio part/group tuning exists for these items (a pool can't move single parts), and then the old mount is used.
export const STRONG_CRITICAL_STAR_SCALE = 1.18
let pooledHitVfx = false // BurstVfxLayer turns it on when mounted (no layer = nothing would draw the pool)
export function setPooledEnemyHitVfx(enabled) { pooledHitVfx = !!enabled }
export function isPooledEnemyHitVfx() { return pooledHitVfx }

/** Draw one createEnemyHitSparkEvent / createEnemyCriticalHitBurstEvent result. */
export function spawnEnemyHitVfx(event) {
  if (!event) return false
  if (pooledHitVfx && event.type === 'hitSpark') return spawnVfxBurst(VFX_BURST.SPARK, event.x, event.y ?? 0.42, event.z, 1)
  if (pooledHitVfx && event.type === 'criticalHitBurst') return spawnVfxBurst(VFX_BURST.CRIT_STAR, event.x, event.y ?? 0.72, event.z, event.strong ? STRONG_CRITICAL_STAR_SCALE : 1)
  emitVfx(event)
  return true
}
