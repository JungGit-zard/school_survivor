import { beforeAll, describe, expect, it, vi } from 'vitest'

// Terry 2026-12-15 「마틸다는 무조건 등장」: 좀비가 동시 천장(150)까지 차 있으면 마틸다가 그 판에서 영영 안 나왔다.
// 하네스는 Enemies.bossCapRetry.test.jsx와 같은 방식이다(실제 Enemies 스케줄러를 돌린다).

// 산타 한정 행(lib/santaEvent.js)은 실행 날짜에 따라 붙었다 빠지므로 끈다(Enemies.stage5.test.jsx와 같은 이유).
vi.mock('../lib/santaEvent.js', async (importOriginal) => ({ ...(await importOriginal()), getSantaRuntimeEvents: () => [] }))

// Enemies.jsx 모듈 그래프 첫 로드는 준비 비용이라 beforeAll(별도 제한)에서 한 번 데운다.
beforeAll(async () => {
  await import('./Enemies.jsx')
}, 120_000)

// Headless frame/RAF 하네스(Enemies.stage5.test.jsx와 같은 방식): 실제 Enemies 스케줄러와 풀 드레인을 돌린다.
async function runMatildaScenario(stageId) {
  const React = await import('react')
  vi.resetModules()
  const refs = [], effects = [], cleanups = [], rafs = []
  let frame, refIndex = 0, stateIndex = 0
  const specialUpdates = []
  const state = { phase: 'playing', currentStageId: stageId, gameKey: 1201, elapsedMs: 0, bossSpawnSec: 150,
    matildaSpawned: true, player: { hp: 100, maxHp: 100, speed: 1 }, weapons: [],
    spawnBoss: vi.fn(), damagePlayer: vi.fn(), recordMissionEvent: vi.fn(), recordMissionEnemyKill: vi.fn() }
  vi.doMock('react', () => ({ ...React,
    useRef: value => refs[refIndex++] ?? (refs[refIndex - 1] = { current: value }),
    useState: value => { const index = stateIndex++; return [value, next => { if (index === 0) specialUpdates.push(next) }] },
    useCallback: callback => callback, useEffect: callback => effects.push(callback),
  }))
  vi.doMock('../store/useGameStore.js', () => ({ useGameStore: Object.assign(selector => selector(state), { getState: () => state }) }))
  vi.doMock('../lib/usePlayingFrame.js', () => ({ usePlayingFrame: callback => { frame = delta => { if (state.phase === 'playing') callback({}, delta) } } }))
  const catchUp = await import('../lib/spawnCatchUp.js')
  vi.doMock('../lib/spawnCatchUp.js', () => ({ ...catchUp, advanceSpawnCatchUp: vi.fn() }))
  vi.stubGlobal('requestAnimationFrame', callback => { rafs.push(callback); return rafs.length })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  let pool
  const clearPool = () => { if (pool) for (let i = pool.highestActive; i >= 0; i--) if (pool.active[i]) pool.despawnIndex(i, pool.generation[i]) }
  const flush = () => { let count = 0; while (rafs.length) { expect(++count).toBeLessThan(200); rafs.shift()() } }
  // setSpecialEnemies는 매번 배열 전체를 넘기므로 id로 센다.
  const latestSpecials = () => specialUpdates.filter(Array.isArray).at(-1) ?? []
  const matildas = () => latestSpecials().filter(entry => entry.isMatilda)
  const result = {}
  try {
    const runtime = await import('./Enemies.jsx')
    const runtimeRefs = await import('../lib/refs.js')
    pool = runtimeRefs.enemyPool
    clearPool()
    runtimeRefs.playerPos.set(0, 0, 0)
    runtime.default()
    for (const effect of effects) { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup) }
    // 동시 천장 150을 일반 좀비로 채운 채 대사 5초를 흘린다(elapsedMs는 0에 둬 다른 스폰이 끼지 않게 한다).
    for (let i = 0; i < 150; i += 1) pool.spawn({ type: 'E01', x: -7.7 + (i % 15) * 1.1, z: -13 + Math.floor(i / 15) * 1.1, hp: 20, maxHp: 20, spawnTimer: 300 })
    for (let i = 0; i < 4; i += 1) { frame(1); flush() }
    result.beforeGrace = matildas().length
    for (let i = 0; i < 3; i += 1) { frame(1); flush() }
    result.atGrace = matildas().length
    result.zombies = pool.activeCount
    for (let i = 0; i < 5; i += 1) { frame(1); flush() }
    result.later = matildas().length
  } finally {
    for (const cleanup of cleanups.reverse()) cleanup()
    clearPool()
    vi.doUnmock('react'); vi.doUnmock('../store/useGameStore.js'); vi.doUnmock('../lib/usePlayingFrame.js'); vi.doUnmock('../lib/spawnCatchUp.js')
    vi.unstubAllGlobals(); vi.resetModules()
  }
  return result
}

describe('마틸다는 좀비가 150마리 차 있어도 제시간에 정확히 한 번 나온다', () => {
  it.each(['stage1', 'stage4', 'stage5', 'stage8'])('%s', async (stageId) => {
    expect(await runMatildaScenario(stageId)).toEqual({ beforeGrace: 0, atGrace: 1, zombies: 150, later: 1 })
  }, 120_000)
})
