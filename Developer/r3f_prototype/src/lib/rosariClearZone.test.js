// 피해 숫자·타격 별은 로자리 얼굴·몸·체력바를 덮지 않는다(2026-12-18).
import { describe, expect, it } from 'vitest'
import { ROSARI_CLEAR_ZONE, pushOffRosari } from './rosariClearZone.js'

const K = Math.SQRT1_2
const player = { x: 3, z: -2 }
// 화면 평면(발밑 원점)에서 타원까지의 값: 1 이상이면 밖.
const outside = (x, y, z, r) => {
  const u = (x - player.x) / (ROSARI_CLEAR_ZONE.halfWidth + r)
  const v = ((y - (z - player.z)) * K - ROSARI_CLEAR_ZONE.centerUp) / (ROSARI_CLEAR_ZONE.halfHeight + r)
  return Math.hypot(u, v)
}

describe('pushOffRosari', () => {
  it('moves anything that would cover her to the edge of her silhouette, whatever its height', () => {
    const out = { x: 0, z: 0 }
    for (let dx = -1; dx <= 1; dx += 0.1) for (let dz = -1; dz <= 1; dz += 0.1) for (const y of [0.34, 0.8, 1.4]) {
      pushOffRosari(out, player.x + dx, y, player.z + dz, 0.3, 0.3, player)
      expect(outside(out.x, y, out.z, 0.3)).toBeGreaterThan(0.999)
    }
  })

  it('leaves far hits alone and goes sideways from the exact middle', () => {
    const out = { x: 0, z: 0 }
    expect(pushOffRosari(out, 9, 0.5, -2, 0.3, 0.3, player)).toEqual({ x: 9, z: -2 })
    pushOffRosari(out, player.x, ROSARI_CLEAR_ZONE.centerUp / K, player.z, 0.3, 0.3, player)
    expect(out.x).toBeCloseTo(player.x + ROSARI_CLEAR_ZONE.halfWidth + 0.3, 6)
  })
})
