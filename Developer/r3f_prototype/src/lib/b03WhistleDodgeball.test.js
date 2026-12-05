import { describe, expect, it } from 'vitest'
import {
  B03_DODGEBALL_COUNT, B03_DODGEBALL_FLIGHT_MS, B03_DODGEBALL_LANE_ANGLES_DEG, B03_DODGEBALL_LANE_LENGTH,
  B03_DODGEBALL_LANE_WIDTH, B03_DODGEBALL_PLAYER_DAMAGE_RATIO, B03_DODGEBALL_RECOVERY_MS, B03_DODGEBALL_TELEGRAPH_MS,
  B03_DODGEBALL_TOTAL_MS, didB03DodgeballHit, getB03DodgeballDistance, getB03DodgeballHeight, getB03DodgeballLaneDir,
  getB03DodgeballPlayerDamage,
} from './b03WhistleDodgeball.js'

// Simulate a full throw frame by frame and count hits on a target (yaw 0 = facing +Z).
function simulate(targetX, targetZ, frameMs = 1000 / 60, yaw = 0) {
  const hit = [false, false, false]
  let prev = 0
  for (let t = frameMs; t <= B03_DODGEBALL_TOTAL_MS + frameMs; t += frameMs) {
    const to = getB03DodgeballDistance(t)
    if (to != null) {
      const from = getB03DodgeballDistance(prev) ?? 0.5
      for (let i = 0; i < 3; i += 1) {
        if (hit[i]) continue
        const dir = getB03DodgeballLaneDir(yaw, i)
        if (didB03DodgeballHit({ originX: 0, originZ: 0, dirX: dir.x, dirZ: dir.z, fromDist: from, toDist: to, targetX, targetZ })) hit[i] = true
      }
    }
    prev = t
  }
  return hit.filter(Boolean).length
}

describe('B03 whistle dodgeball', () => {
  it('approved numbers: 3 lanes at -20/0/+20, length 6, width 0.7, 900ms blink, 12% current HP, 1000ms recovery', () => {
    expect(B03_DODGEBALL_COUNT).toBe(3)
    expect([...B03_DODGEBALL_LANE_ANGLES_DEG]).toEqual([-20, 0, 20])
    expect(B03_DODGEBALL_LANE_LENGTH).toBe(6)
    expect(B03_DODGEBALL_LANE_WIDTH).toBe(0.7)
    expect(B03_DODGEBALL_TELEGRAPH_MS).toBe(900)
    expect(B03_DODGEBALL_PLAYER_DAMAGE_RATIO).toBe(0.12)
    expect(B03_DODGEBALL_RECOVERY_MS).toBe(1000)
    expect(B03_DODGEBALL_TOTAL_MS).toBeCloseTo(900 + B03_DODGEBALL_FLIGHT_MS + 1000)
    expect(getB03DodgeballPlayerDamage(50)).toBeCloseTo(6)
  })

  it('no ball before the whistle telegraph ends; balls reach the lane end', () => {
    expect(getB03DodgeballDistance(B03_DODGEBALL_TELEGRAPH_MS - 1)).toBeNull()
    expect(getB03DodgeballDistance(B03_DODGEBALL_TELEGRAPH_MS)).toBeCloseTo(0.5)
    expect(getB03DodgeballDistance(B03_DODGEBALL_TELEGRAPH_MS + B03_DODGEBALL_FLIGHT_MS + 100)).toBe(6)
    expect(getB03DodgeballHeight(0.5)).toBeCloseTo(0.26)
  })

  it('a player on the centre lane is hit exactly once; standing between lanes far out is safe', () => {
    expect(simulate(0, 3)).toBe(1)
    // At 5u the -20/0/+20 lanes are ~1.7u apart: halfway between two lanes is clear of both.
    const mid = (10 * Math.PI) / 180
    expect(simulate(Math.sin(mid) * 5, Math.cos(mid) * 5)).toBe(0)
  })

  it('the rear 180 degrees is always safe', () => {
    for (const [x, z] of [[0, -0.3], [0, -2], [1, -1], [-3, -0.01], [0.2, -5]]) {
      expect(simulate(x, z), `${x},${z}`).toBe(0)
    }
  })

  it('beyond the 6u lane end is safe; even at 30fps a lane cannot be skipped', () => {
    expect(simulate(0, 6.5)).toBe(0)
    expect(simulate(0, 4, 1000 / 30)).toBe(1)
  })

  it('total damage of one throw stays within the 35% cap even if all balls connect', () => {
    let hp = 100
    for (let i = 0; i < 3; i += 1) hp -= getB03DodgeballPlayerDamage(hp)
    expect(100 - hp).toBeLessThanOrEqual(35)
  })
})
