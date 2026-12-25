import { beforeAll, describe, expect, it, vi } from 'vitest'

// 2026-12-12 스4~8 난이도 재조정(final-spec.json risks R1): 150초에 동시 천장(150)이 차 있으면 B04·B10이 조용히 사라졌다.
// 예전 보스 분기는 spawnBoss()(store가 보스를 산 것으로 센다)를 먼저 부르고 addEnemies가 천장에서 끊겨 아무것도 놓지 않았다 —
// 잡을 보스가 없으니 다음 스테이지가 열리지 않는다. 확장 보스(B05~B12)처럼 자리가 날 때까지 다음 틱에 다시 시도하는지 본다.
// 스4는 이번 재조정으로 몸이 69 → 137기라 150초 천장이 실제로 가까워졌다. 2026-12-16: B01~B03에도 같은 재시도를 붙였다.

// 산타 한정 행(lib/santaEvent.js)은 실행 날짜에 따라 붙었다 빠지므로 끈다(Enemies.stage5.test.jsx와 같은 이유).
vi.mock('../lib/santaEvent.js', async (importOriginal) => ({ ...(await importOriginal()), getSantaRuntimeEvents: () => [] }))

// Enemies.jsx 모듈 그래프 첫 로드는 준비 비용이라 beforeAll(별도 제한)에서 한 번 데운다.
beforeAll(async () => {
  await import('./Enemies.jsx')
}, 120_000)

// Headless frame/RAF 하네스(Enemies.stage5.test.jsx와 같은 방식): 실제 Enemies 스케줄러와 풀 드레인을 돌린다.
// afterBoss: 보스가 나온 뒤(156초) 같은 판에서 이어서 볼 것이 있으면 넘긴다. 돌려준 값은 result.afterBoss.
async function runBossCapScenario(stageId, bossType, afterBoss = null) {
  const React = await import('react')
  vi.resetModules()
  const refs = [], effects = [], cleanups = [], rafs = []
  let frame, refIndex = 0, stateIndex = 0
  const specialUpdates = []
  const state = { phase: 'playing', currentStageId: stageId, gameKey: 1201, elapsedMs: 0, bossSpawnSec: 150,
    matildaSpawned: false, player: { hp: 100, maxHp: 100, speed: 1 }, weapons: [],
    spawnBoss: vi.fn(), damagePlayer: vi.fn(), recordMissionEvent: vi.fn(), recordMissionEnemyKill: vi.fn() }
  vi.doMock('react', () => ({ ...React,
    useRef: value => refs[refIndex++] ?? (refs[refIndex - 1] = { current: value }),
    useState: value => { const index = stateIndex++; return [value, next => { if (index === 0) specialUpdates.push(next) }] },
    useCallback: callback => callback, useEffect: callback => effects.push(callback),
  }))
  vi.doMock('../store/useGameStore.js', () => ({ useGameStore: Object.assign(selector => selector(state), { getState: () => state }) }))
  vi.doMock('../lib/usePlayingFrame.js', () => ({ usePlayingFrame: callback => { frame = delta => { if (state.phase === 'playing') callback({}, delta) } } }))
  const screenFill = await import('../lib/screenFill.js')
  vi.doMock('../lib/screenFill.js', () => ({ ...screenFill, advanceScreenFill: () => 0 }))
  vi.stubGlobal('requestAnimationFrame', callback => { rafs.push(callback); return rafs.length })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  let pool
  const clearPool = () => { if (pool) for (let i = pool.highestActive; i >= 0; i--) if (pool.active[i]) pool.despawnIndex(i, pool.generation[i]) }
  const fillPool = () => { for (let i = 0; i < 150; i += 1) pool.spawn({ type: 'E01', x: -7.7 + (i % 15) * 1.1, z: -13 + Math.floor(i / 15) * 1.1, hp: 20, maxHp: 20, spawnTimer: 300 }) }
  const flush = () => { let count = 0; while (rafs.length) { expect(++count).toBeLessThan(200); rafs.shift()() } }
  // setSpecialEnemies는 매번 배열 전체를 넘기므로 id로 센다.
  const bossIds = () => new Set(specialUpdates.flatMap(update => Array.isArray(update) ? update : [])
    .filter(entry => entry.type === bossType).map(entry => entry.id))
  const result = {}
  try {
    const runtime = await import('./Enemies.jsx')
    const runtimeRefs = await import('../lib/refs.js')
    pool = runtimeRefs.enemyPool
    clearPool()
    runtimeRefs.playerPos.set(0, 0, 0)
    runtime.default()
    for (const effect of effects) { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup) }
    // 149초까지 표대로 흘린다. 풀은 매초 비워 천장이 보스 전에 차지 않게 한다.
    for (let sec = 1; sec <= 149; sec += 1) {
      state.elapsedMs = sec * 1000; frame(0.016); flush()
      for (let d = 0; d < 3; d += 1) { frame(0.016); flush() }
      clearPool()
    }
    // 150초: 동시 천장 150을 채운다 → 보스는 자리를 못 받는다.
    fillPool()
    state.elapsedMs = 150_000; frame(0.016); flush()
    state.elapsedMs = 150_500; frame(0.016); flush()
    result.spawnBossWhileFull = state.spawnBoss.mock.calls.length
    result.bossesWhileFull = bossIds().size
    // 152초: 자리가 비면 같은 이벤트가 다시 시도돼 보스가 정확히 1기 나온다.
    clearPool()
    state.elapsedMs = 152_000; frame(0.016); flush()
    for (let d = 0; d < 3; d += 1) { frame(0.016); flush() }
    result.spawnBossAfterFree = state.spawnBoss.mock.calls.length
    result.bossesAfterFree = bossIds().size
    // 이후 틱에서도 다시 나오지 않는다(재시도는 성공 뒤 멈춘다).
    for (let sec = 153; sec <= 156; sec += 1) { state.elapsedMs = sec * 1000; frame(0.016); flush() }
    result.spawnBossLater = state.spawnBoss.mock.calls.length
    result.bossesLater = bossIds().size
    if (afterBoss) result.afterBoss = await afterBoss({ state, pool, fillPool, clearPool, step: () => { frame(0.016); flush() } })
  } finally {
    for (const cleanup of cleanups.reverse()) cleanup()
    clearPool()
    vi.doUnmock('react'); vi.doUnmock('../store/useGameStore.js'); vi.doUnmock('../lib/usePlayingFrame.js'); vi.doUnmock('../lib/screenFill.js')
    vi.unstubAllGlobals(); vi.resetModules()
  }
  return result
}

describe('스테이지 1~5 보스는 동시 천장(150)에서 사라지지 않고 자리가 날 때까지 다시 시도한다', () => {
  it.each([['stage1', 'B01'], ['stage2', 'B02'], ['stage3', 'B03'], ['stage4', 'B04'], ['stage5', 'B10']])('%s %s', async (stageId, bossType) => {
    const result = await runBossCapScenario(stageId, bossType)
    expect(result).toEqual({
      spawnBossWhileFull: 0, bossesWhileFull: 0,
      spawnBossAfterFree: 1, bossesAfterFree: 1,
      spawnBossLater: 1, bossesLater: 1,
    })
  }, 120_000)
})

// 2026-12-25: 교감 좀비가 부르는 순간(HP 85·50·25%) 천장이 차 있으면 셋이 영영 오지 않았다. 스6~8 소환은 이미 자리가 날 때까지 기다린다.
describe('스테이지 5 교무회의 소집은 동시 천장(150)에서 사라지지 않고 자리가 날 때까지 기다린다', () => {
  it('셋이 설 자리가 나면 셋이 한 번 오고, 그 전에 보스가 죽으면 아무도 안 온다', async () => {
    const { afterBoss } = await runBossCapScenario('stage5', 'B10', async ({ state, pool, fillPool, clearPool, step }) => {
      const { pushBossSummon } = await import('../lib/bossSummonQueue.js')
      const spy = vi.spyOn(pool, 'spawnInto')
      const born = () => spy.mock.calls.splice(0).map(([, entry]) => entry.type)
      const free = (count) => { for (let i = 0; i < 150 && count > 0; i += 1) if (pool.active[i]) { pool.despawnIndex(i, pool.generation[i]); count -= 1 } }
      const seen = {}
      const call = () => { clearPool(); fillPool(); born(); pushBossSummon(state.gameKey, 0, -4); step(); step() }
      state.bossAliveCount = 1
      call()
      seen.full = born()
      free(2); step(); step()
      seen.twoFree = born()
      // 보스도 한 자리를 차지한다(특수 적) — 그래서 넷을 비워야 셋이 선다.
      free(2); step(); step()
      seen.threeFree = born()
      step(); step()
      seen.later = born()
      call()
      state.bossAliveCount = 0
      clearPool(); step(); step()
      seen.bossDead = born()
      spy.mockRestore()
      return seen
    })
    expect(afterBoss).toEqual({ full: [], twoFree: [], threeFree: ['E54', 'E86', 'E103'], later: [], bossDead: [] })
  }, 120_000)
})
