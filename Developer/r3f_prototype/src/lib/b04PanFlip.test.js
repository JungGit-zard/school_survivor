import { describe, expect, it } from 'vitest'
import {
  B04_PAN_EGG_COUNT, B04_PAN_EGG_FLIGHT_MS, B04_PAN_FAN_DEG, B04_PAN_PLAYER_DAMAGE_RATIO, B04_PAN_PUDDLE_MS,
  B04_PAN_PUDDLE_RADIUS, B04_PAN_RADIUS, B04_PAN_RECOVERY_MS, B04_PAN_SLOW_MUL, B04_PAN_WINDUP_MS,
  getB04PanEggTargets, getB04PanPlayerDamage, isB04PanPuddleActive, isInAnyB04PanPuddle, isInB04PanFan,
} from './b04PanFlip.js'

const fan = (deg, r) => isInB04PanFan({ yaw: 0, originX: 0, originZ: 0, targetX: Math.sin((deg * Math.PI) / 180) * r, targetZ: Math.cos((deg * Math.PI) / 180) * r })

describe('B04 frying-pan flip', () => {
  it('approved numbers', () => {
    expect(B04_PAN_WINDUP_MS).toBe(600)
    expect(B04_PAN_FAN_DEG).toBe(90)
    expect(B04_PAN_RADIUS).toBe(2.2)
    expect(B04_PAN_PLAYER_DAMAGE_RATIO).toBe(0.22)
    expect(B04_PAN_EGG_COUNT).toBe(4)
    expect(B04_PAN_PUDDLE_RADIUS).toBe(0.8)
    expect(B04_PAN_PUDDLE_MS).toBe(3000)
    expect(B04_PAN_SLOW_MUL).toBeCloseTo(0.7)
    // 500 recovery + the chef's 1200 stun = 1700ms standing after the hit (>= 1.0s punish window).
    expect(B04_PAN_RECOVERY_MS + 1200).toBeGreaterThanOrEqual(1000)
  })

  it('22% of current HP, never lethal alone', () => {
    expect(getB04PanPlayerDamage(100)).toBeCloseTo(22)
    expect(getB04PanPlayerDamage(1)).toBeLessThan(1)
  })

  it('front 90 degree fan hits, rear 270 degrees is safe', () => {
    expect(fan(0, 1.5)).toBe(true)
    expect(fan(44, 2.1)).toBe(true)
    expect(fan(46, 1.5)).toBe(false)
    expect(fan(-46, 1.5)).toBe(false)
    expect(fan(0, 2.21)).toBe(false)
    for (const deg of [60, 90, 135, 180, 225, 270, 300]) expect(fan(deg, 1.2), String(deg)).toBe(false)
  })

  it('eggs land on 4 diagonal spots inside the arena and puddles only slow for 3s after landing', () => {
    const eggs = getB04PanEggTargets({ originX: 0, originZ: 0, yaw: 0, halfX: 10, halfZ: 10 })
    expect(eggs).toHaveLength(4)
    for (const e of eggs) expect(Math.hypot(e.x, e.z)).toBeCloseTo(2.4)
    const clamped = getB04PanEggTargets({ originX: 9.5, originZ: 9.5, yaw: 0, halfX: 10, halfZ: 10 })
    for (const e of clamped) {
      expect(Math.abs(e.x)).toBeLessThanOrEqual(10 - B04_PAN_PUDDLE_RADIUS + 1e-9)
      expect(Math.abs(e.z)).toBeLessThanOrEqual(10 - B04_PAN_PUDDLE_RADIUS + 1e-9)
    }
    expect(isB04PanPuddleActive(B04_PAN_EGG_FLIGHT_MS - 1)).toBe(false)
    expect(isB04PanPuddleActive(B04_PAN_EGG_FLIGHT_MS)).toBe(true)
    expect(isB04PanPuddleActive(B04_PAN_EGG_FLIGHT_MS + B04_PAN_PUDDLE_MS)).toBe(false)
    const on = { eggs, eggsElapsedMs: 1000, targetX: eggs[0].x + 0.5, targetZ: eggs[0].z }
    expect(isInAnyB04PanPuddle(on)).toBe(true)
    expect(isInAnyB04PanPuddle({ ...on, targetX: 0, targetZ: 0 })).toBe(false)
    expect(isInAnyB04PanPuddle({ ...on, eggsElapsedMs: 100 })).toBe(false)
  })
})
