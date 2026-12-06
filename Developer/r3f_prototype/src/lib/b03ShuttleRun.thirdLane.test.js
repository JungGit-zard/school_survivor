import { describe, expect, it } from 'vitest'
import {
  B03_SHUTTLE_PLAYER_DAMAGE_RATIO, B03_SHUTTLE_RETELEGRAPH_MS, B03_SHUTTLE_SPEED_MULTIPLIER, B03_SHUTTLE_TELEGRAPH_MS,
  B03_SHUTTLE_THIRD_LANE_SHIFT, advanceB03ShuttleRun, consumeB03ShuttleRunPassHit, createB03ShuttleRunState,
  getB03ShuttleRunFacingX, getB03ShuttleRunFinishX, getB03ShuttleRunX, getB03ShuttleStompRing, getB03ShuttleThirdLaneZ,
  startB03ShuttleRun,
} from './b03ShuttleRun.js'

const LANE = { laneZ: 0, startX: -4, endX: 4 }
const ctx = { playerZ: 5, halfZ: 16 }

function run(trigger, frameMs = 1000 / 60) {
  let s = startB03ShuttleRun(createB03ShuttleRunState(), trigger, LANE)
  const phases = []
  for (let i = 0; i < 20_000 && s.phase !== 'idle'; i += 1) {
    s = advanceB03ShuttleRun(s, frameMs, ctx)
    if (phases[phases.length - 1] !== s.phase) phases.push(s.phase)
  }
  return phases
}

describe('B03 shuttle run — HP 30% third lane (12-05)', () => {
  it('HP 65% keeps 2 passes; HP 30% runs 3 passes with an 800ms re-blink before the third', () => {
    expect(run('sixtyFive')).toEqual(['telegraph', 'active', 'stun', 'idle'])
    expect(run('thirty')).toEqual(['telegraph', 'active', 'retelegraph', 'active', 'stun', 'idle'])
    expect(B03_SHUTTLE_RETELEGRAPH_MS).toBe(800)
  })

  it('the third lane shifts exactly 1.6 toward the player (clamped to the arena)', () => {
    expect(B03_SHUTTLE_THIRD_LANE_SHIFT).toBe(1.6)
    expect(getB03ShuttleThirdLaneZ(0, 5, 16)).toBeCloseTo(1.6)
    expect(getB03ShuttleThirdLaneZ(0, -5, 16)).toBeCloseTo(-1.6)
    expect(getB03ShuttleThirdLaneZ(15, 20, 16)).toBeLessThanOrEqual(16 - 0.6 - 0.4 + 1e-9)
    let s = advanceB03ShuttleRun(startB03ShuttleRun(createB03ShuttleRunState(), 'thirty', LANE), B03_SHUTTLE_TELEGRAPH_MS)
    s = advanceB03ShuttleRun(s, s.passDurationMs * 2 + 1, ctx)
    expect(s.phase).toBe('retelegraph')
    expect(s.laneZ).toBeCloseTo(1.6)
    expect(s.fromLaneZ).toBe(0)
    // The turn landing ring stays on the old lane at the start X.
    expect(getB03ShuttleStompRing(s)).toMatchObject({ x: LANE.startX, z: 0 })
  })

  it('third pass runs start -> end again (facing outward), hits once, and ends at endX', () => {
    let s = advanceB03ShuttleRun(startB03ShuttleRun(createB03ShuttleRunState(), 'thirty', LANE), B03_SHUTTLE_TELEGRAPH_MS)
    s = advanceB03ShuttleRun(s, s.passDurationMs * 2 + 1, ctx)
    expect(getB03ShuttleRunX(s)).toBe(LANE.startX)
    s = advanceB03ShuttleRun(s, B03_SHUTTLE_RETELEGRAPH_MS + s.passDurationMs / 2, ctx)
    expect(s.phase).toBe('active')
    expect(s.passIndex).toBe(2)
    expect(getB03ShuttleRunX(s)).toBeCloseTo(0, 1)
    expect(getB03ShuttleRunFacingX(s)).toBeGreaterThan(0)
    const hit = consumeB03ShuttleRunPassHit(s, 1.6, 0, getB03ShuttleRunX(s))
    expect(hit.hit).toBe(true)
    expect(consumeB03ShuttleRunPassHit(hit.state, 1.6, 0, 0).hit).toBe(false)
    // The old lane is no longer dangerous on pass 3.
    expect(consumeB03ShuttleRunPassHit(s, 0, 0, getB03ShuttleRunX(s)).hit).toBe(false)
    s = advanceB03ShuttleRun(hit.state, s.passDurationMs / 2 + 1, ctx)
    expect(s.phase).toBe('stun')
    expect(getB03ShuttleRunFinishX(s)).toBe(LANE.endX)
    expect(getB03ShuttleRunX(s)).toBe(LANE.endX)
    expect(getB03ShuttleStompRing(s).x).toBe(LANE.endX)
  })

  it('damage and speed are unchanged', () => {
    expect(B03_SHUTTLE_PLAYER_DAMAGE_RATIO).toBe(0.22) // Terry 12-06: ×1.5 contact → 33%
    expect(B03_SHUTTLE_SPEED_MULTIPLIER).toBe(6)
  })
})
