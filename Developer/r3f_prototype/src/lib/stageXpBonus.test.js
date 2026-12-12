import { describe, it, expect } from 'vitest'
import { STAGE_XP_BONUS, STAGE_XP_BONUS_LEVEL_CAP, getStageXpBonus, scaleKillTextbookXp, accrueXp } from './stageXpBonus.js'
import { applyXpMultCarry } from './outfitCatalog.js'

describe('stage XP bonus table (2026-12-12 Stage 4-8 retune)', () => {
  it('pins the per-stage table and the level cap', () => {
    expect(STAGE_XP_BONUS).toEqual({ stage4: 1.5, stage5: 1.75, stage6: 1.25, stage7: 1.75, stage8: 2.0 })
    expect(Object.isFrozen(STAGE_XP_BONUS)).toBe(true)
    expect(STAGE_XP_BONUS_LEVEL_CAP).toBe(10)
  })

  it('is exactly 1 for stage1-3 and unknown stages at every level', () => {
    for (const stageId of ['stage1', 'stage2', 'stage3', 'stage9', 'stage10', 'unknown', undefined, null, 'toString', '__proto__']) {
      for (let level = 1; level <= 30; level += 1) expect(getStageXpBonus(stageId, level)).toBe(1)
    }
  })

  it('returns the table value at L1 and L9, and exactly 1 from L10', () => {
    for (const [stageId, value] of Object.entries(STAGE_XP_BONUS)) {
      expect(getStageXpBonus(stageId, 1)).toBe(value)
      expect(getStageXpBonus(stageId, 9)).toBe(value)
      expect(getStageXpBonus(stageId, 10)).toBe(1)
      expect(getStageXpBonus(stageId, 25)).toBe(1)
    }
  })

  it('scales only positive kill XP; 0 stays 0', () => {
    expect(scaleKillTextbookXp(0, 'stage8', 1)).toBe(0)
    expect(scaleKillTextbookXp(4, 'stage1', 1)).toBe(4)
    expect(scaleKillTextbookXp(4, 'stage4', 1)).toBe(6)
    expect(scaleKillTextbookXp(4, 'stage4', 10)).toBe(4)
    expect(scaleKillTextbookXp(4, 'stage5', 1)).toBe(7)
    expect(scaleKillTextbookXp(6, 'stage6', 1)).toBe(7.5)
    expect(scaleKillTextbookXp(4, 'stage7', 1)).toBe(7)
    expect(scaleKillTextbookXp(4, 'stage8', 1)).toBe(8)
  })
})

describe('accrueXp carry', () => {
  it('equals applyXpMultCarry term for term on integer amounts', () => {
    const mults = [0.95, 1, 1.04, 1.05, 1.08, 1.12, 1.4, 1.4 * 1.08]
    let seed = 12345
    const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
    for (const mult of mults) {
      let carryA = 0
      let carryB = 0
      for (let i = 0; i < 400; i += 1) {
        const amount = 1 + Math.floor(rand() * 60)
        const a = applyXpMultCarry(amount, carryA, mult)
        const b = accrueXp(amount, carryB, mult)
        expect(b.gained).toBe(a.gained)
        expect(Math.abs(b.carry - a.carry)).toBeLessThan(1e-12)
        carryA = a.carry
        carryB = b.carry
      }
      // random starting carries too
      for (let i = 0; i < 200; i += 1) {
        const carry = rand() * 1.8 - 0.9
        const amount = Math.floor(rand() * 80)
        const a = applyXpMultCarry(amount, carry, mult)
        const b = accrueXp(amount, carry, mult)
        expect(b.gained).toBe(a.gained)
        expect(Math.abs(b.carry - a.carry)).toBeLessThan(1e-12)
      }
    }
  })

  it('pays the growth bonus on small books instead of flooring it away', () => {
    let carry = 0
    let total = 0
    for (let i = 0; i < 10; i += 1) {
      const r = accrueXp(4, carry, 1.05)
      total += r.gained
      carry = r.carry
    }
    expect(total).toBe(42)
    expect(carry).toBeCloseTo(0)
  })

  it('handles the 1.12 and 1.4 multipliers (epsilon on 45 x 1.4)', () => {
    expect(accrueXp(20, 0, 1.12).gained).toBe(22)
    expect(accrueXp(45, 0, 1.4).gained).toBe(63)
  })

  it('carries fractional books without leaking fractions into the gained amount', () => {
    const first = accrueXp(7.5, 0, 1)
    expect(Number.isInteger(first.gained)).toBe(true)
    const second = accrueXp(7.5, first.carry, 1)
    expect(first.gained + second.gained).toBe(15)
    expect(second.carry).toBeCloseTo(0)
  })

  it('S4: 100 books of 6 XP pay exactly 600 at mult 1', () => {
    let carry = 0
    let total = 0
    for (let i = 0; i < 100; i += 1) {
      const r = accrueXp(scaleKillTextbookXp(4, 'stage4', 1), carry, 1)
      total += r.gained
      carry = r.carry
    }
    expect(total).toBe(600)
    expect(carry).toBe(0)
  })
})
