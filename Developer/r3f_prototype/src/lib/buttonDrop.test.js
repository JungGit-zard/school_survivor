import { beforeEach, describe, expect, it } from 'vitest'
import { BUTTON_DROP_CHANCE, getFieldButtonCount, releaseFieldButton, resetButtonDrops, rollButtonDrop, shouldDropButton, subscribeButtonDrop } from './buttonDrop.js'
import { MAX_RUN_BUTTONS } from './outfitButtonPrices.js'

function mulberry32(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

beforeEach(() => resetButtonDrops())

describe('button drop rate (1/300 per kill)', () => {
  it('chance constant is exactly 1/300', () => {
    expect(BUTTON_DROP_CHANCE).toBeCloseTo(1 / 300, 15)
    expect(shouldDropButton(0)).toBe(true)
    expect(shouldDropButton(BUTTON_DROP_CHANCE - 1e-9)).toBe(true)
    expect(shouldDropButton(BUTTON_DROP_CHANCE)).toBe(false)
    expect(shouldDropButton(NaN)).toBe(false)
  })

  it('seeded rng over 600k kills lands near 2000 drops (±10%) when uncapped', () => {
    const rng = mulberry32(20261129)
    let drops = 0
    for (let i = 0; i < 600_000; i += 1) if (shouldDropButton(rng(), 0, 0)) drops += 1
    expect(drops).toBeGreaterThan(1800)
    expect(drops).toBeLessThan(2200)
  })

  it('a typical 1000-kill stage gives a handful (deterministic seed)', () => {
    const rng = mulberry32(7)
    let dropped = 0
    for (let i = 0; i < 1000; i += 1) if (rollButtonDrop([i, 0, 0], 0, rng)) dropped += 1
    expect(dropped).toBe(getFieldButtonCount())
    expect(dropped).toBeGreaterThanOrEqual(0)
    expect(dropped).toBeLessThan(12)
  })
})

describe('stage cap MAX_RUN_BUTTONS (30)', () => {
  it('collected + on-field never exceeds 30', () => {
    const always = () => 0
    for (let i = 0; i < 50; i += 1) rollButtonDrop([0, 0, 0], 0, always)
    expect(getFieldButtonCount()).toBe(MAX_RUN_BUTTONS)
    releaseFieldButton()
    expect(rollButtonDrop([0, 0, 0], 0, always)).toBe(true)
    resetButtonDrops()
    expect(rollButtonDrop([0, 0, 0], MAX_RUN_BUTTONS, always)).toBe(false)
    expect(rollButtonDrop([0, 0, 0], MAX_RUN_BUTTONS - 1, always)).toBe(true)
    expect(rollButtonDrop([0, 0, 0], MAX_RUN_BUTTONS - 1, always)).toBe(false)
  })

  it('emits the death position to subscribers and ignores bad positions', () => {
    const seen = []
    const off = subscribeButtonDrop((pos) => seen.push(pos))
    expect(rollButtonDrop([3, 1.2, -4], 0, () => 0)).toBe(true)
    expect(rollButtonDrop({ x: 1, z: 2 }, 0, () => 0)).toBe(true)
    expect(rollButtonDrop([NaN, 0, 0], 0, () => 0)).toBe(false)
    off()
    expect(seen).toEqual([[3, 0, -4], [1, 0, 2]])
  })
})
