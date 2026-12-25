import { describe, expect, it, vi } from 'vitest'

// 무기 검열 2026-12-24: 벽(장애물) 뒤 좀비에 막힌 타격은 false로 돌아와야 한다. 예전에는 피해 없이 true가 돌아와
// 무기가 "맞혔다"고 여겼다 — 소리가 나고, 텀블러 내구도가 닳고, 오리요강이 쌓이고, 연필·비행기가 사라졌다.
// 실제 Enemies의 피격 처리기를 등록시켜 본다(하네스는 Enemies.matildaAlways.test.jsx와 같은 방식).
vi.mock('../lib/santaEvent.js', async (importOriginal) => ({ ...(await importOriginal()), getSantaRuntimeEvents: () => [] }))

describe('실제 좀비 피격 처리기', () => {
  it('벽 뒤는 false·피해 0, 트인 곳은 true·피해, 둔화 타격은 그 좀비에만 남는다', async () => {
    const React = await import('react')
    vi.resetModules()
    const refs = [], effects = [], cleanups = []
    let refIndex = 0
    const state = { phase: 'playing', currentStageId: 'stage7', gameKey: 1, elapsedMs: 0, bossSpawnSec: 150, matildaSpawned: false,
      player: { hp: 100, maxHp: 100, speed: 1 }, weapons: {}, spawnBoss: vi.fn(), damagePlayer: vi.fn(), recordMissionEvent: vi.fn(), recordMissionEnemyKill: vi.fn(), recordKill: vi.fn() }
    vi.doMock('react', () => ({ ...React,
      useRef: value => refs[refIndex++] ?? (refs[refIndex - 1] = { current: value }),
      useState: value => [value, () => {}], useCallback: callback => callback, useEffect: callback => effects.push(callback),
    }))
    vi.doMock('../store/useGameStore.js', () => ({ useGameStore: Object.assign(selector => selector(state), { getState: () => state }) }))
    vi.doMock('../lib/usePlayingFrame.js', () => ({ usePlayingFrame: () => {} }))
    vi.stubGlobal('requestAnimationFrame', () => 1)
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const { default: Enemies } = await import('./Enemies.jsx')
    const { enemyPool, playerPos } = await import('../lib/refs.js')
    const { applyEnemyHit } = await import('../lib/weaponCollision.js')
    try {
      playerPos.set(-3.5, 0, 0)
      Enemies()
      for (const effect of effects) { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup) }
      const at = (x, z) => enemyPool.spawn({ type: 'E01', x, y: 0, z, hp: 100, maxHp: 100 })
      const hidden = at(-3.5, -6)
      const seen = at(-1, -6)
      const hit = ({ index, generation }, impact) => applyEnemyHit(enemyPool.proxies[index], generation, 5, { canCrit: false, ...impact })
      expect(hit(hidden)).toBe(false)
      expect(enemyPool.hp[hidden.index]).toBe(100)
      expect(hit(hidden, { ignoreSightBlock: true })).toBe(true)
      expect(enemyPool.hp[hidden.index]).toBe(95)
      expect(hit(seen)).toBe(true)
      expect(enemyPool.hp[seen.index]).toBe(95)
      vi.spyOn(Math, 'random').mockReturnValue(0.5)
      hit(seen, { slowMs: 1000, slowChance: 0.1 })
      expect(enemyPool.slowTimer[seen.index]).toBe(0)
      hit(seen, { slowMs: 1000 })
      expect(enemyPool.slowTimer[seen.index]).toBe(1000)
      expect(enemyPool.slowTimer[hidden.index]).toBe(0)
    } finally {
      vi.restoreAllMocks()
      for (const cleanup of cleanups.reverse()) cleanup()
      enemyPool.reset()
      vi.doUnmock('react'); vi.doUnmock('../store/useGameStore.js'); vi.doUnmock('../lib/usePlayingFrame.js')
      vi.unstubAllGlobals(); vi.resetModules()
    }
  }, 120_000)
})
