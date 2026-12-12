// @vitest-environment jsdom
// 2026-12-12 스4~8 재조정 WP2: gainXp가 학습 × 버프 × 의상 배율 하나로 xpCarry에 쌓는다(P4 내림 버그 수정).
import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../lib/firebaseRanking.js', async (importOriginal) => ({
  ...(await importOriginal()),
  submitRun: async () => ({ status: 'skipped' }),
}))
import { useGameStore } from './useGameStore.js'
import { XP_TO_NEXT_START, nextXpThreshold } from '../lib/xpCurve.js'
import { scaleKillTextbookXp } from '../lib/stageXpBonus.js'

function freshRun() {
  useGameStore.getState().resetGame()
  useGameStore.setState({ growthMultiplier: 1 })
}

describe('gainXp carry (P4 fix)', () => {
  beforeEach(freshRun)

  it('growth 0 + default outfit + integer books gives the exact pre-fix xp/level sequence', () => {
    const amounts = [4, 4, 8, 4, 56, 4, 40, 40, 40, 45, 4, 5, 2, 4, 4, 8, 135, 4, 4, 4]
    // Pre-fix reference: floor(amount × 1) then mult-1 carry = amount itself.
    let xp = 0
    let level = 1
    let xpToNext = XP_TO_NEXT_START
    for (const amount of amounts) {
      xp += amount
      while (xp >= xpToNext) { xp -= xpToNext; level += 1; xpToNext = nextXpThreshold(xpToNext) }
      useGameStore.getState().gainXp(amount)
      const { player, xpCarry } = useGameStore.getState()
      expect(player.xp).toBe(xp)
      expect(player.level).toBe(level)
      expect(player.xpToNext).toBe(xpToNext)
      expect(xpCarry).toBe(0)
    }
  })

  it('fractional books (S6 E19 7.5) never leave a fractional player.xp', () => {
    useGameStore.setState((s) => ({ player: { ...s.player, xp: 0, xpToNext: 1e9, level: 1 } }))
    const book = scaleKillTextbookXp(6, 'stage6', 1)
    expect(book).toBe(7.5)
    for (let i = 0; i < 9; i += 1) {
      useGameStore.getState().gainXp(book)
      expect(Number.isInteger(useGameStore.getState().player.xp)).toBe(true)
    }
    // 9 × 7.5 = 67.5 → 67 paid, 0.5 carried
    expect(useGameStore.getState().player.xp).toBe(67)
    expect(useGameStore.getState().xpCarry).toBeCloseTo(0.5)
    useGameStore.getState().gainXp(book)
    expect(useGameStore.getState().player.xp).toBe(75)
    expect(useGameStore.getState().xpCarry).toBeCloseTo(0)
  })

  it('growth Lv10 (x1.4) now pays +40% on 4-XP books instead of +25%', () => {
    useGameStore.setState((s) => ({ player: { ...s.player, xp: 0, xpToNext: 1e9, level: 1 }, growthMultiplier: 1.4 }))
    for (let i = 0; i < 100; i += 1) useGameStore.getState().gainXp(4)
    expect(useGameStore.getState().player.xp).toBe(560)
  })

  it('carry resets on a new run', () => {
    useGameStore.setState((s) => ({ player: { ...s.player, xpToNext: 1e9 }, growthMultiplier: 1.05 }))
    useGameStore.getState().gainXp(4)
    expect(useGameStore.getState().xpCarry).not.toBe(0)
    freshRun()
    expect(useGameStore.getState().xpCarry).toBe(0)
  })
})
