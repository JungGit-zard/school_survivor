import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BUFF_STATS,
  EMPTY_BUFFS,
  applyBuffPurchase,
  getActiveBuffSummary,
  getBuffValue,
  getBuffedMoveSpeed,
  getPlayerBuffValue,
  pruneExpiredBuffs,
  setRuntimePlayerBuffs,
} from './playerBuffs.js'
import { applyEnemyHit } from './weaponCollision.js'
import { getPullRadiusSq, stepMagnetPull } from './pickup.js'
import { playerPos } from './refs.js'

const tteok = { itemId: 'spicyTteokbokki', stat: BUFF_STATS.ATTACK, value: 1.15, durationMs: 60_000 }
const orange = { itemId: 'orangePotion', stat: BUFF_STATS.ATTACK, value: 1.20, durationMs: 120_000 }
const potato = { itemId: 'roastedSweetPotato', stat: BUFF_STATS.DAMAGE_TAKEN, value: 0.90, durationMs: 60_000 }
const green = { itemId: 'greenPotion', stat: BUFF_STATS.DAMAGE_TAKEN, value: 0.85, durationMs: 120_000 }
const blue = { itemId: 'bluePotion', stat: BUFF_STATS.MOVE_SPEED, value: 1.12, durationMs: 120_000 }

afterEach(() => setRuntimePlayerBuffs(EMPTY_BUFFS))

describe('playerBuffs — 같은 능력치는 가장 센 것 하나 (B1)', () => {
  it('떡볶이 ×1.15 + 주황 물약 ×1.20 → ×1.20, 센 것이 끝나면 남은 것이 적용된다', () => {
    let buffs = applyBuffPurchase(EMPTY_BUFFS, orange, 0)        // 0 ~ 120s
    buffs = applyBuffPurchase(buffs, tteok, 100_000)             // 100 ~ 160s
    expect(getBuffValue(buffs, BUFF_STATS.ATTACK, 110_000)).toBe(1.20)
    expect(getBuffValue(buffs, BUFF_STATS.ATTACK, 130_000)).toBe(1.15)
    expect(getBuffValue(buffs, BUFF_STATS.ATTACK, 160_000)).toBe(1)
  })

  it('받는 피해는 작은 값이 센 것이다(군고구마 0.90 + 초록 0.85 → 0.85)', () => {
    let buffs = applyBuffPurchase(EMPTY_BUFFS, potato, 0)
    buffs = applyBuffPurchase(buffs, green, 0)
    expect(getBuffValue(buffs, BUFF_STATS.DAMAGE_TAKEN, 1000)).toBe(0.85)
  })

  it('다른 능력치끼리는 함께 적용되고, 요약은 능력치마다 하나', () => {
    let buffs = applyBuffPurchase(EMPTY_BUFFS, tteok, 0)
    buffs = applyBuffPurchase(buffs, orange, 0)
    buffs = applyBuffPurchase(buffs, blue, 0)
    const summary = getActiveBuffSummary(buffs, 30_000)
    expect(summary.map((b) => b.stat)).toEqual([BUFF_STATS.ATTACK, BUFF_STATS.MOVE_SPEED])
    expect(summary[0]).toMatchObject({ itemId: 'orangePotion', value: 1.20, remainingMs: 90_000, remainingSec: 90 })
    expect(getBuffValue(buffs, BUFF_STATS.MOVE_SPEED, 30_000)).toBe(1.12)
  })

  it('같은 품목을 다시 사면 시간이 처음 길이로 되돌아간다(연장 아님)', () => {
    let buffs = applyBuffPurchase(EMPTY_BUFFS, tteok, 0)
    buffs = applyBuffPurchase(buffs, tteok, 50_000)
    expect(buffs).toHaveLength(1)
    expect(buffs[0]).toMatchObject({ startedAtMs: 50_000, expiresAtMs: 110_000 })
    expect(getActiveBuffSummary(buffs, 50_000)[0].remainingMs).toBe(60_000)
  })

  it('끝난 버프는 걷어 내고, 없으면 중립값(배율 1·재생 0)', () => {
    const buffs = applyBuffPurchase(EMPTY_BUFFS, tteok, 0)
    expect(pruneExpiredBuffs(buffs, 60_000)).toBe(EMPTY_BUFFS)
    expect(getBuffValue(undefined, BUFF_STATS.ATTACK, 0)).toBe(1)
    expect(getBuffValue(EMPTY_BUFFS, BUFF_STATS.REGEN, 0)).toBe(0)
  })
})

describe('계산 지점 — 버프가 없으면 오늘과 같은 숫자', () => {
  it('무기 명중(applyEnemyHit): 버프 없으면 피해 그대로, 공격 버프면 모든 무기 같은 배율, 무기 아닌 피해는 빠진다', () => {
    const hit = vi.fn(() => true)
    const rb = { _enemyHit: hit }
    applyEnemyHit(rb, null, 7.3, { knockback: 1 })
    expect(hit).toHaveBeenLastCalledWith(7.3, { knockback: 1 })

    setRuntimePlayerBuffs(applyBuffPurchase(EMPTY_BUFFS, orange, 0))
    expect(getPlayerBuffValue(BUFF_STATS.ATTACK, 0)).toBe(1.20)
    applyEnemyHit(rb, null, 10, {})
    expect(hit.mock.lastCall[0]).toBeCloseTo(12, 10)
    applyEnemyHit(rb, null, 10, { playerAttackBuff: false })
    expect(hit.mock.lastCall[0]).toBe(10)
  })

  it('이동 속도: 버프 없으면 speed 그대로, 파란 물약이면 1.8 상한 값 뒤에 ×1.12', () => {
    expect(getBuffedMoveSpeed(3)).toBe(3)
    expect(getBuffedMoveSpeed(5.4)).toBe(5.4)
    setRuntimePlayerBuffs(applyBuffPurchase(EMPTY_BUFFS, blue, 0))
    expect(getBuffedMoveSpeed(5.4, 0)).toBeCloseTo(6.048, 10)
  })

  it('줍기 반경: 버프 없으면 기본 흡입 반경 그대로, 노란 물약이면 ×2', () => {
    playerPos.set(0, 0, 0)
    const base = Math.sqrt(Math.max(1.2 * 1.2, getPullRadiusSq()))
    const at = (d) => ({ current: { x: d, z: 0 } })
    expect(stepMagnetPull(at(base + 0.01), 1 / 60)).toBe('idle')
    expect(stepMagnetPull(at(base - 0.01), 1 / 60)).toBe('pulled')
    setRuntimePlayerBuffs(applyBuffPurchase(EMPTY_BUFFS, { itemId: 'yellowPotion', stat: BUFF_STATS.PICKUP_RANGE, value: 2, durationMs: 120_000 }, 0))
    expect(stepMagnetPull(at(base * 2 - 0.01), 0)).toBe('pulled')
    expect(stepMagnetPull(at(base * 2 + 0.01), 0)).toBe('idle')
  })
})
