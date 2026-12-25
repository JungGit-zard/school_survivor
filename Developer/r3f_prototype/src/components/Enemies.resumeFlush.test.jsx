import { expect, it, vi } from 'vitest'

// 고친 버그(2026-12-25): 처치 뒤처리(시체·코인·교과서, 보스 제거)는 다음 화면 프레임에서 한다. 그 사이에 레벨업·일시정지가 열리면 미뤄 두는데,
// 다시 시작할 때 "나올 좀비가 남았을 때만" 이어서 처리해서, 잡은 몫은 다음 타격이 있을 때까지 나오지 않았다.
it('레벨업이 열리는 프레임에 잡은 코인 몬스터의 코인 10개는 레벨업이 닫히면 바로 나온다', async () => {
  const React = await import('react')
  vi.resetModules()
  const refs = [], callbacks = [], effects = [], rafs = [], coins = []
  let refIndex = 0, callbackIndex = 0
  const state = { phase: 'playing', currentStageId: 'stage1', gameKey: 77, elapsedMs: 5000, bossSpawnSec: 150,
    matildaSpawned: false, player: { hp: 100, maxHp: 100, speed: 1, level: 1 }, weapons: [], runButtons: 0,
    recordKill: vi.fn(), recordMissionEvent: vi.fn(), recordMissionEnemyKill: vi.fn() }
  vi.doMock('react', () => ({ ...React,
    useRef: (value) => refs[refIndex++] ?? (refs[refIndex - 1] = { current: value }),
    useState: (value) => [value, () => {}],
    useCallback: (callback) => callbacks[callbackIndex++] ?? (callbacks[callbackIndex - 1] = callback),
    useEffect: (callback, deps) => effects.push({ callback, deps }),
  }))
  vi.doMock('../store/useGameStore.js', () => ({ useGameStore: Object.assign((selector) => selector(state), { getState: () => state }) }))
  vi.doMock('../lib/usePlayingFrame.js', () => ({ usePlayingFrame: () => {} }))
  const goldCoin = await import('./GoldCoin.jsx')
  vi.doMock('./GoldCoin.jsx', () => ({ ...goldCoin, spawnPooledGoldCoin: (coin) => coins.push(coin) }))
  vi.stubGlobal('requestAnimationFrame', (callback) => { rafs.push(callback); return rafs.length })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  const nextFrame = () => { for (const callback of rafs.splice(0, rafs.length)) callback() }
  const cleanups = []
  let pool
  try {
    const { default: Enemies } = await import('./Enemies.jsx')
    pool = (await import('../lib/refs.js')).enemyPool
    let previous = []
    const render = () => {
      refIndex = callbackIndex = 0
      effects.length = 0
      Enemies()
      effects.forEach(({ callback, deps }, index) => {
        if (previous[index] && deps && deps.every((dep, at) => Object.is(dep, previous[index][at]))) return
        const cleanup = callback()
        if (typeof cleanup === 'function') cleanups.push(cleanup)
      })
      previous = effects.map(({ deps }) => deps)
    }
    render()
    nextFrame()
    const handle = pool.spawn({ type: 'E08', x: 2, y: 0, z: 0, hp: 1, maxHp: 1 })
    pool.hit(handle, 5, {})
    expect(pool.isHandleAlive(handle)).toBe(false)
    // 같은 프레임에 교과서를 주워 레벨업 창이 열린다.
    state.phase = 'levelup'
    render()
    nextFrame()
    expect(coins).toHaveLength(0)
    state.phase = 'playing'
    render()
    nextFrame()
    expect(coins).toHaveLength(10)
    expect(state.recordKill).toHaveBeenCalledTimes(1)
  } finally {
    for (const cleanup of cleanups.reverse()) cleanup()
    if (pool) for (let i = pool.highestActive; i >= 0; i -= 1) if (pool.active[i]) pool.despawnIndex(i, pool.generation[i])
    for (const id of ['react', '../store/useGameStore.js', '../lib/usePlayingFrame.js', './GoldCoin.jsx']) vi.doUnmock(id)
    vi.unstubAllGlobals()
    vi.resetModules()
  }
}, 120_000)
