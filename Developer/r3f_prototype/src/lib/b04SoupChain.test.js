import { describe, expect, it } from 'vitest'
import { getStageBounds } from './stageConfig.js'
import { getStageObjectSightObstacles } from '../components/StageObjects/stageObjectColliders.js'
import { getB04SoupBlastCircles } from './b04SoupBlast.js'
import {
  B04_SOUP_CHAIN_EXPLOSION_MS, B04_SOUP_CHAIN_INTERVAL_MS, B04_SOUP_CHAIN_PLAYER_DAMAGE_RATIO, B04_SOUP_CHAIN_RADIUS,
  B04_SOUP_CHAIN_RECOVERY_MS, B04_SOUP_CHAIN_STEP_MS, B04_SOUP_CHAIN_TELEGRAPH_MS, advanceB04SoupChain,
  consumeB04SoupChainHits, countB04SoupChainNewExplosions, createB04SoupChainState, getB04SoupChainCircleStage,
  getB04SoupChainExplodeMs, getB04SoupChainPlayerDamage, startB04SoupChain, tickB04SoupChainCooldown,
} from './b04SoupChain.js'

const CIRCLES = [{ x: 3, z: 0, radius: 1.1 }, { x: -3, z: 0, radius: 1.1 }, { x: 0, z: 3, radius: 1.1 }]

describe('B04 soup chain (phase 2)', () => {
  it('approved numbers: every 20s, 0.4s apart, 1200ms telegraph each, r 1.1, 12% current HP', () => {
    expect(B04_SOUP_CHAIN_INTERVAL_MS).toBe(20_000)
    expect(B04_SOUP_CHAIN_STEP_MS).toBe(400)
    expect(B04_SOUP_CHAIN_TELEGRAPH_MS).toBe(1200)
    expect(B04_SOUP_CHAIN_RADIUS).toBe(1.1)
    expect(B04_SOUP_CHAIN_PLAYER_DAMAGE_RATIO).toBe(0.12)
    expect(getB04SoupChainPlayerDamage(50)).toBeCloseTo(6)
    expect([0, 1, 2].map(getB04SoupChainExplodeMs)).toEqual([1200, 1600, 2000])
  })

  it('cooldown fills only while idle and fires at 20s', () => {
    const s = createB04SoupChainState()
    expect(tickB04SoupChainCooldown(s, 19_999)).toBe(false)
    expect(tickB04SoupChainCooldown(s, 1)).toBe(true)
    startB04SoupChain(s, CIRCLES)
    expect(s.cooldownMs).toBe(0)
    expect(tickB04SoupChainCooldown(s, 50_000)).toBe(false)
  })

  it('circles telegraph and explode in sequence, each hits at most once, then the boss stands 1s', () => {
    const s = startB04SoupChain(createB04SoupChainState(), CIRCLES)
    advanceB04SoupChain(s, 200)
    expect(getB04SoupChainCircleStage(s, 0).stage).toBe('telegraph')
    expect(getB04SoupChainCircleStage(s, 1).stage).toBe('wait')
    advanceB04SoupChain(s, 1000) // 1200
    expect(getB04SoupChainCircleStage(s, 0).stage).toBe('explode')
    expect(getB04SoupChainCircleStage(s, 1).stage).toBe('telegraph')
    expect(consumeB04SoupChainHits(s, { x: 3, z: 0 })).toBe(1)
    expect(consumeB04SoupChainHits(s, { x: 3, z: 0 })).toBe(0)
    // Standing in circle 2 before it explodes is harmless.
    expect(consumeB04SoupChainHits(s, { x: -3, z: 0 })).toBe(0)
    const before = s.elapsedMs
    advanceB04SoupChain(s, 400) // 1600
    expect(countB04SoupChainNewExplosions(s, before)).toBe(1)
    expect(consumeB04SoupChainHits(s, { x: -3, z: 0 })).toBe(1)
    advanceB04SoupChain(s, 400 + B04_SOUP_CHAIN_EXPLOSION_MS) // past last explosion
    expect(s.phase).toBe('recover')
    advanceB04SoupChain(s, B04_SOUP_CHAIN_RECOVERY_MS)
    expect(s.phase).toBe('idle')
    expect(B04_SOUP_CHAIN_RECOVERY_MS).toBeGreaterThanOrEqual(1000)
  })

  it('a player can be in only one circle at a time — worst case stays under the 35% cap', () => {
    // Placement keeps circles apart (existing rule), so at most one circle can catch the player per explosion;
    // three explosions at 12% each would still be 1 - 0.88^3 = 31.9%.
    expect(1 - 0.88 ** 3).toBeLessThan(0.35)
    const bounds = getStageBounds('stage4')
    const circles = getB04SoupBlastCircles({ player: { x: 0, z: 0 }, ...bounds, obstacles: getStageObjectSightObstacles('stage4') })
    expect(circles).toHaveLength(3)
    for (let i = 0; i < 3; i += 1) for (let j = i + 1; j < 3; j += 1) {
      expect(Math.hypot(circles[i].x - circles[j].x, circles[i].z - circles[j].z)).toBeGreaterThan(2 * B04_SOUP_CHAIN_RADIUS)
    }
  })
})
