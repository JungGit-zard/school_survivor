import { beforeEach, describe, expect, it } from 'vitest'
import { getFieldButtonCount, resetButtonDrops, subscribeButtonDrop } from './buttonDrop.js'
import { MAX_RUN_BUTTONS } from './outfitButtonPrices.js'
import {
  SANTA_BUTTON_KILL_BONUS,
  SANTA_BUTTON_SHARE,
  SANTA_GIFT_TYPE,
  SANTA_KILL_BONUS,
  SANTA_SLEIGH_TYPE,
  pickSantaKillItem,
  rollKillButtonDrop,
  rollSantaKillDrop,
  santaKillBonus,
} from './santaEvent.js'

// Terry 2026-11-29: "모든 산타좀비는 코인1개 혹은 단추1개 드랍".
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

// 한 처치가 내는 아이템 수 = 단추(바닥에 놓인 수) + 코인(bonus.gold).
function itemsFromKill(type, collected, rng) {
  const before = getFieldButtonCount()
  const item = rollKillButtonDrop(type, [1, 0, 2], collected, rng)
  const buttons = getFieldButtonCount() - before
  const coins = item ? santaKillBonus(item).gold : 0
  return { item, buttons, coins }
}

beforeEach(() => resetButtonDrops())

describe('santa kill drop: exactly one coin or one button', () => {
  it('splits 50/50 at roll 0.5', () => {
    expect(SANTA_BUTTON_SHARE).toBe(0.5)
    expect(pickSantaKillItem(0)).toBe('button')
    expect(pickSantaKillItem(0.4999)).toBe('button')
    expect(pickSantaKillItem(0.5)).toBe('coin')
    expect(pickSantaKillItem(0.9999)).toBe('coin')
    expect(pickSantaKillItem(Number.NaN)).toBe('coin')
    expect(pickSantaKillItem(0, false)).toBe('coin')
  })

  it('coin outcome = 1 gold, button outcome = 0 gold, textbook never', () => {
    expect(santaKillBonus('coin')).toEqual({ textbook: 0, gold: 1 })
    expect(santaKillBonus('button')).toEqual({ textbook: 0, gold: 0 })
    expect(SANTA_KILL_BONUS.gold).toBe(1)
    expect(SANTA_BUTTON_KILL_BONUS.gold).toBe(0)
  })

  it('seeded 2000 kills land near 50/50 and every kill yields exactly one item', () => {
    const rng = mulberry32(1129)
    let buttons = 0
    let coins = 0
    for (let i = 0; i < 2000; i += 1) {
      resetButtonDrops() // 상한에 안 막히게(분포만 본다)
      const r = itemsFromKill(i % 2 ? SANTA_GIFT_TYPE : SANTA_SLEIGH_TYPE, 0, rng)
      expect(r.buttons + r.coins).toBe(1)
      buttons += r.buttons
      coins += r.coins
    }
    expect(buttons / 2000).toBeGreaterThan(0.45)
    expect(buttons / 2000).toBeLessThan(0.55)
    expect(buttons + coins).toBe(2000)
  })

  it('button roll goes through the normal button pipeline (subscribers see one drop)', () => {
    const seen = []
    const off = subscribeButtonDrop((pos) => seen.push(pos))
    expect(rollSantaKillDrop([3, 1.2, -4], 0, () => 0)).toBe('button')
    off()
    expect(seen).toEqual([[3, 0, -4]])
    expect(getFieldButtonCount()).toBe(1)
  })

  it('falls back to a coin when the stage button cap is full (collected)', () => {
    expect(itemsFromKill(SANTA_GIFT_TYPE, MAX_RUN_BUTTONS, () => 0)).toEqual({ item: 'coin', buttons: 0, coins: 1 })
  })

  it('falls back to a coin when collected + field buttons reach the cap', () => {
    for (let i = 0; i < 5; i += 1) expect(rollSantaKillDrop([0, 0, 0], MAX_RUN_BUTTONS - 5, () => 0)).toBe('button')
    expect(getFieldButtonCount()).toBe(5)
    expect(itemsFromKill(SANTA_SLEIGH_TYPE, MAX_RUN_BUTTONS - 5, () => 0)).toEqual({ item: 'coin', buttons: 0, coins: 1 })
  })

  it('falls back to a coin when the position is invalid', () => {
    expect(rollSantaKillDrop([Number.NaN, 0, 0], 0, () => 0)).toBe('coin')
    expect(getFieldButtonCount()).toBe(0)
  })

  it('a santa kill never also rolls the general 1/300 button drop', () => {
    // rng 0 would pass both the 50% button share and the 1/300 roll — still only one button.
    expect(itemsFromKill(SANTA_GIFT_TYPE, 0, () => 0)).toEqual({ item: 'button', buttons: 1, coins: 0 })
    // roll 0.9 = coin; an extra 1/300 roll with the same rng would also miss, so use a sequence: coin roll then a 1/300 hit.
    const seq = [0.9, 0]
    expect(itemsFromKill(SANTA_SLEIGH_TYPE, 0, () => seq.shift() ?? 0)).toEqual({ item: 'coin', buttons: 0, coins: 1 })
    expect(seq).toEqual([0]) // rolled exactly once
  })

  it('non-santa kills keep the plain 1/300 roll and return null', () => {
    expect(rollKillButtonDrop('E01', [0, 0, 0], 0, () => 0)).toBeNull()
    expect(getFieldButtonCount()).toBe(1)
    expect(rollKillButtonDrop('E01', [0, 0, 0], 0, () => 0.5)).toBeNull()
    expect(getFieldButtonCount()).toBe(1)
  })
})
