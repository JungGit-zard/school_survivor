import { describe, expect, it } from 'vitest'
import {
  B02_ROLL_CALL_COOLDOWN_MS, B02_ROLL_CALL_FUSE_MS, B02_ROLL_CALL_MARK_COUNT, B02_ROLL_CALL_MARK_INTERVAL_MS,
  B02_ROLL_CALL_PLAYER_DAMAGE_RATIO, B02_ROLL_CALL_RADIUS, B02_ROLL_CALL_RECOVERY_MS, B02_ROLL_CALL_TOTAL_MS,
  getB02RollCallDetonateMs, getB02RollCallMarkMs, getB02RollCallMarkState, getB02RollCallPlayerDamage,
  isB02RollCallReady, isInB02RollCallMark,
} from './b02RollCall.js'

describe('B02 roll call (지각생 호명)', () => {
  it('marks 3 times 0.5s apart and each mark detonates 1000ms after it appears', () => {
    expect(B02_ROLL_CALL_MARK_COUNT).toBe(3)
    expect(B02_ROLL_CALL_MARK_INTERVAL_MS).toBe(500)
    expect(B02_ROLL_CALL_FUSE_MS).toBe(1000)
    for (let i = 0; i < 3; i += 1) {
      expect(getB02RollCallDetonateMs(i) - getB02RollCallMarkMs(i)).toBe(1000)
      if (i > 0) expect(getB02RollCallMarkMs(i) - getB02RollCallMarkMs(i - 1)).toBe(500)
    }
  })

  it('boss stands about 3 seconds with a >= 1.0s punish window after the last detonation', () => {
    expect(B02_ROLL_CALL_TOTAL_MS).toBeGreaterThanOrEqual(3000)
    expect(B02_ROLL_CALL_TOTAL_MS).toBeLessThanOrEqual(3500)
    expect(B02_ROLL_CALL_TOTAL_MS - getB02RollCallDetonateMs(2)).toBe(B02_ROLL_CALL_RECOVERY_MS)
    expect(B02_ROLL_CALL_RECOVERY_MS).toBeGreaterThanOrEqual(1000)
  })

  it('10% current HP per mark: three hits stay under the 35% single-move cap and never kill', () => {
    expect(B02_ROLL_CALL_PLAYER_DAMAGE_RATIO).toBe(0.1)
    expect(getB02RollCallPlayerDamage(80)).toBeCloseTo(8)
    let hp = 100
    for (let i = 0; i < 3; i += 1) hp -= getB02RollCallPlayerDamage(hp)
    expect(100 - hp).toBeLessThanOrEqual(35)
    expect(hp).toBeGreaterThan(0)
  })

  it('cooldown 15s, only at or below 50% HP', () => {
    expect(B02_ROLL_CALL_COOLDOWN_MS).toBe(15_000)
    expect(isB02RollCallReady({ hpRatio: 0.6, ageMs: 99_999 })).toBe(false)
    expect(isB02RollCallReady({ hpRatio: 0.5, ageMs: 0 })).toBe(true)
    expect(isB02RollCallReady({ hpRatio: 0.4, ageMs: 14_999, lastStartAgeMs: 0 })).toBe(false)
    expect(isB02RollCallReady({ hpRatio: 0.4, ageMs: 15_000, lastStartAgeMs: 0 })).toBe(true)
  })

  it('mark circle radius 0.9 — stepping 0.9 away is safe', () => {
    expect(B02_ROLL_CALL_RADIUS).toBe(0.9)
    expect(isInB02RollCallMark({ markX: 1, markZ: 1, targetX: 1.5, targetZ: 1.5 })).toBe(true)
    expect(isInB02RollCallMark({ markX: 1, markZ: 1, targetX: 1.91, targetZ: 1 })).toBe(false)
  })

  it('mark visual state grows 0 -> 1 and flashes briefly after detonation', () => {
    expect(getB02RollCallMarkState(getB02RollCallMarkMs(0) - 1, 0).visible).toBe(false)
    expect(getB02RollCallMarkState(getB02RollCallMarkMs(0) + 500, 0).progress).toBeCloseTo(0.5)
    const boom = getB02RollCallMarkState(getB02RollCallDetonateMs(0) + 10, 0)
    expect(boom.visible).toBe(true)
    expect(boom.impactAgeMs).toBe(10)
    expect(getB02RollCallMarkState(getB02RollCallDetonateMs(0) + 1000, 0).visible).toBe(false)
  })
})
