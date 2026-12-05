import { describe, expect, it } from 'vitest'
import {
  B01_COMPASS_COOLDOWN_MS, B01_COMPASS_DRAW_MS, B01_COMPASS_INNER_RADIUS, B01_COMPASS_OUTER_RADIUS,
  B01_COMPASS_PLAYER_DAMAGE_RATIO, B01_COMPASS_RING_RADIUS, B01_COMPASS_STUCK_MS, B01_COMPASS_SWEEP_MS, B01_COMPASS_TOTAL_MS,
  didB01CompassSweepHit, getB01CompassPhase, getB01CompassPlayerDamage, isB01CompassReady, isInB01CompassBand,
} from './b01CompassCircle.js'

const at = (deg, r) => ({ targetX: Math.cos((deg * Math.PI) / 180) * r, targetZ: Math.sin((deg * Math.PI) / 180) * r })

describe('B01 compass circle', () => {
  it('uses the approved timings, radii and damage', () => {
    expect(B01_COMPASS_DRAW_MS).toBe(1000)
    expect(B01_COMPASS_SWEEP_MS).toBe(800)
    expect(B01_COMPASS_STUCK_MS).toBe(1200)
    expect(B01_COMPASS_TOTAL_MS).toBe(3000)
    expect(B01_COMPASS_COOLDOWN_MS).toBe(18_000)
    expect(B01_COMPASS_RING_RADIUS).toBe(2.4)
    expect(B01_COMPASS_INNER_RADIUS).toBe(1.2)
    expect(B01_COMPASS_OUTER_RADIUS).toBe(2.6)
    expect(B01_COMPASS_PLAYER_DAMAGE_RATIO).toBe(0.18)
  })

  it('damage is 18% of the current HP, never lethal on its own and within the 35% single-move cap', () => {
    expect(getB01CompassPlayerDamage(100)).toBeCloseTo(18)
    expect(getB01CompassPlayerDamage(1)).toBeLessThan(1)
    expect(getB01CompassPlayerDamage(-5)).toBe(0)
    expect(B01_COMPASS_PLAYER_DAMAGE_RATIO).toBeLessThanOrEqual(0.35)
  })

  it('is ready only at or below 50% HP and once per 18s cooldown', () => {
    expect(isB01CompassReady({ hpRatio: 0.51, ageMs: 100_000 })).toBe(false)
    expect(isB01CompassReady({ hpRatio: 0.5, ageMs: 0 })).toBe(true)
    expect(isB01CompassReady({ hpRatio: 0.3, ageMs: 20_000, lastStartAgeMs: 5_000 })).toBe(false)
    expect(isB01CompassReady({ hpRatio: 0.3, ageMs: 23_000, lastStartAgeMs: 5_000 })).toBe(true)
  })

  it('phases: draw 0-1000, sweep 1000-1800, stuck 1800-3000 (boss stands >= 1.0s after the hit window)', () => {
    expect(getB01CompassPhase(0).stage).toBe('draw')
    expect(getB01CompassPhase(500).drawProgress).toBeCloseTo(0.5)
    expect(getB01CompassPhase(1000).stage).toBe('sweep')
    expect(getB01CompassPhase(1400).sweepProgress).toBeCloseTo(0.5)
    expect(getB01CompassPhase(1800).stage).toBe('stuck')
    expect(getB01CompassPhase(2999).stage).toBe('stuck')
    expect(getB01CompassPhase(3000).stage).toBe('done')
    expect(B01_COMPASS_STUCK_MS).toBeGreaterThanOrEqual(1000)
  })

  it('band: hugging the boss (< 1.2) and outside 2.6 are safe', () => {
    const band = (r) => isInB01CompassBand({ centerX: 0, centerZ: 0, ...at(30, r) })
    expect(band(0.5)).toBe(false)
    expect(band(1.19)).toBe(false)
    expect(band(1.2)).toBe(true)
    expect(band(2.4)).toBe(true)
    expect(band(2.6)).toBe(true)
    expect(band(2.61)).toBe(false)
  })

  it('the sweep hits only when the leg passes the player angle inside the band', () => {
    const base = { centerX: 0, centerZ: 0, startAngle: 0 }
    // 90° = a quarter turn clockwise (theta = atan2(z, x)).
    expect(didB01CompassSweepHit({ ...base, fromProgress: 0.2, toProgress: 0.3, ...at(90, 2) })).toBe(true)
    expect(didB01CompassSweepHit({ ...base, fromProgress: 0, toProgress: 0.2, ...at(90, 2) })).toBe(false)
    expect(didB01CompassSweepHit({ ...base, fromProgress: 0.2, toProgress: 0.3, ...at(90, 1) })).toBe(false)
    expect(didB01CompassSweepHit({ ...base, fromProgress: 0.2, toProgress: 0.3, ...at(90, 3) })).toBe(false)
    // Start-angle point is hit on the first frame; a full frame-by-frame sweep hits every in-band angle exactly once.
    expect(didB01CompassSweepHit({ ...base, fromProgress: 0, toProgress: 0.01, ...at(0, 2) })).toBe(true)
    for (const deg of [0, 45, 135, 200, 359]) {
      let hits = 0
      for (let f = 0; f < 48; f += 1) {
        if (didB01CompassSweepHit({ ...base, startAngle: 1.1, fromProgress: f / 48, toProgress: (f + 1) / 48, ...at(deg + (1.1 * 180) / Math.PI, 2) })) hits += 1
      }
      expect(hits, `deg ${deg}`).toBe(1)
    }
  })
})
