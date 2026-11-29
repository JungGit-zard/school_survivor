import { describe, expect, it } from 'vitest'
import { getStageVendingUiState, STAGE_VENDING_LOW_HP_RATIO } from './StageVendingPrompt.jsx'

// Terry 11-30: 자판기는 HP가 낮을 때(최대 HP의 절반 이하)만 뜬다.
describe('stage vending opens only at low HP', () => {
  const base = { phase: 'playing', goldTotal: 999, purchasedItemIds: [], inRange: true, item: { id: 'recoveryDrink', priceGold: 5, maxPurchases: 1 }, signedIn: true }
  it('stays closed above half HP', () => {
    expect(STAGE_VENDING_LOW_HP_RATIO).toBe(0.5)
    expect(getStageVendingUiState({ ...base, player: { hp: 188, maxHp: 190 } })).toBe('full')
    expect(getStageVendingUiState({ ...base, player: { hp: 51, maxHp: 100 } })).toBe('full')
  })
  it('opens at or below half HP', () => {
    expect(getStageVendingUiState({ ...base, player: { hp: 50, maxHp: 100 } })).toBe('available')
    expect(getStageVendingUiState({ ...base, player: { hp: 10, maxHp: 100 } })).toBe('available')
  })
})
