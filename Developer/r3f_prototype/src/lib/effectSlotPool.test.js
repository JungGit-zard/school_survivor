import { describe, expect, it } from 'vitest'
import { GAMEPLAY_FIXED_STEP, consumeGameplayFixedSteps, createGameplayFixedStepClock } from './gameplayFrameTime.js'
import { createEffectSlotPool, createSlotMaterials, runEntryFixedSteps, runEntryVisualFrame } from './effectSlotPool.js'

describe('effect slot pool', () => {
  it('reuses free slots first and takes over the oldest only when all are busy', () => {
    const pool = createEffectSlotPool(3, 't')
    const e = Array.from({ length: 5 }, (_, i) => ({ i }))
    pool.acquire(e[0]); pool.acquire(e[1]); pool.acquire(e[2])
    expect(new Set(pool.slots.map((s) => s.owner)).size).toBe(3)
    pool.release(e[1].visual)
    expect(e[1].visual).toBe(null)
    const freed = pool.slots.find((s) => !s.live)
    pool.acquire(e[3])
    expect(e[3].visual).toBe(freed) // a free slot, no takeover
    expect(pool.takeovers).toBe(0)
    const oldest = e[0].visual
    pool.acquire(e[4])
    expect(e[4].visual).toBe(oldest)
    expect(e[0].visual).toBe(null)
    expect(pool.takeovers).toBe(1)
    expect(pool.slots).toHaveLength(3) // never grows
    pool.releaseAll()
    expect(pool.liveCount()).toBe(0)
  })

  it('per-slot materials are made once and returned forever', () => {
    let made = 0
    const mats = createSlotMaterials(4, [() => ({ id: ++made }), () => ({ id: ++made })])
    const first = mats.all()
    expect(first).toHaveLength(8)
    expect(mats.all()).toEqual(first)
    expect(mats.get()[2][1]).toBe(first[5])
    expect(made).toBe(8)
  })
})

describe('entries step exactly like the old per-event components', () => {
  it('an entry fired in frame N first steps in frame N + startDelayFrames, on its own fixed-step clock', () => {
    const deltas = [0.021, 0.013, 0.034, 0.016, 0.05, 0.007]
    const entry = { bornFrame: 1, startDelayFrames: 1, clock: null }
    const old = createGameplayFixedStepClock() // the old component's clock, created on mount (frame 2)
    for (let frame = 1; frame <= deltas.length; frame += 1) {
      const got = []
      runEntryFixedSteps(entry, frame, deltas[frame - 1], (_, d) => got.push(d))
      const want = frame >= 2 ? consumeGameplayFixedSteps(old, deltas[frame - 1]) : 0
      expect(got).toEqual(Array(want).fill(GAMEPLAY_FIXED_STEP))
    }
  })

  it('the deferred-list delay (2) and the visual-frame form (steps × fixed step once per frame)', () => {
    const entry = { bornFrame: 10, startDelayFrames: 2, clock: null }
    const seen = []
    expect(runEntryVisualFrame(entry, 11, 0.05, (_, d) => seen.push(d))).toBe(0)
    expect(runEntryVisualFrame(entry, 12, 0.05, (_, d) => seen.push(d))).toBe(3)
    expect(seen).toEqual([3 * GAMEPLAY_FIXED_STEP])
  })
})
