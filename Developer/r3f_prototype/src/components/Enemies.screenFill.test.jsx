import { beforeAll, describe, expect, it, vi } from 'vitest'

// 2026-12-16 추가 좀비 재설계(Terry 승인): 시간표는 당기지 않고, 화면이 비면 그 시각 구성으로 모자란 만큼만 바로 채운다.
// 실제 Enemies 프레임·RAF 스케줄러·풀 드레인을 돌린다(Enemies.stage5.test.jsx와 같은 하네스).
// 산타 한정 행은 실행 날짜에 따라 붙었다 빠지므로 끈다.
vi.mock('../lib/santaEvent.js', async (importOriginal) => ({ ...(await importOriginal()), getSantaRuntimeEvents: () => [] }))

beforeAll(async () => {
  await import('./Enemies.jsx')
}, 120_000)

async function withRun(stageId, body) {
  const React = await import('react')
  vi.resetModules()
  const refs = [], effects = [], cleanups = [], rafs = []
  let frame, refIndex = 0
  const announce = vi.fn()
  const state = { phase: 'playing', currentStageId: stageId, gameKey: 1601, elapsedMs: 0, bossSpawnSec: 150, bossAliveCount: 0,
    matildaSpawned: false, player: { hp: 100, maxHp: 100, speed: 1 }, weapons: [],
    spawnBoss: vi.fn(), damagePlayer: vi.fn(), recordMissionEvent: vi.fn(), recordMissionEnemyKill: vi.fn() }
  vi.doMock('react', () => ({ ...React,
    useRef: value => refs[refIndex++] ?? (refs[refIndex - 1] = { current: value }),
    useState: value => [value, () => {}], useCallback: callback => callback, useEffect: callback => effects.push(callback),
  }))
  vi.doMock('../store/useGameStore.js', () => ({ useGameStore: Object.assign(selector => selector(state), { getState: () => state }) }))
  vi.doMock('../lib/usePlayingFrame.js', () => ({ usePlayingFrame: callback => { frame = delta => callback({}, delta) } }))
  vi.doMock('../lib/extraPackNotice.js', () => ({ announceExtraPack: announce, resetExtraPackNotice: vi.fn() }))
  vi.stubGlobal('requestAnimationFrame', callback => { rafs.push(callback); return rafs.length })
  vi.stubGlobal('cancelAnimationFrame', vi.fn())
  let pool, spy
  try {
    const runtime = await import('./Enemies.jsx')
    const runtimeRefs = await import('../lib/refs.js')
    pool = runtimeRefs.enemyPool
    const clearPool = () => { for (let i = pool.highestActive; i >= 0; i--) if (pool.active[i]) pool.despawnIndex(i, pool.generation[i]) }
    clearPool()
    runtimeRefs.playerPos.set(0, 0, 0)
    Object.assign(runtimeRefs.screenBounds, { minX: -4, maxX: 4, minZ: -8, maxZ: 6 })
    runtime.default()
    for (const effect of effects) { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup) }
    const cache = refs.find(ref => ref.current?.burstEvents).current
    const fired = refs.find(ref => ref.current instanceof Uint8Array && ref.current.length === 2048).current
    spy = vi.spyOn(pool, 'spawnInto')
    const flush = () => { let count = 0; while (rafs.length) { expect(++count).toBeLessThan(200); rafs.shift()() } }
    const step = (sec, delta = 0.001) => { state.elapsedMs = sec * 1000; frame(delta); flush() }
    // 예정된 행은 전부 지난 것으로 표시해 채우기·우세 무리만 남긴다.
    const muteTimetable = () => { fired.fill(1); cache.burstEvents = cache.burstEvents.filter(evt => !evt.repeatIntervalSec) }
    const spawnedTypes = () => spy.mock.calls.map(([, entry]) => entry.type)
    const dominance = refs.find(ref => ref.current?.emptyFields).current
    await body({ runtime, state, pool, spy, cache, fired, clearPool, step, muteTimetable, spawnedTypes, dominance, announce })
  } finally {
    for (const cleanup of cleanups.reverse()) cleanup()
    spy?.mockRestore()
    if (pool) for (let i = pool.highestActive; i >= 0; i--) if (pool.active[i]) pool.despawnIndex(i, pool.generation[i])
    vi.doUnmock('react'); vi.doUnmock('../store/useGameStore.js'); vi.doUnmock('../lib/usePlayingFrame.js'); vi.doUnmock('../lib/extraPackNotice.js')
    vi.unstubAllGlobals(); vi.resetModules()
  }
}

const place = (pool, count, x, z) => { for (let i = 0; i < count; i += 1) pool.spawn({ type: 'E01', x: x + i * 0.1, y: 0, z, hp: 8, maxHp: 8, spawnTimer: 99_999 }) }

describe('추가 좀비 — 빈 화면 채우기', () => {
  it.each(['stage1', 'stage5', 'stage8'])('%s: 화면을 계속 비워도 시간표와 오버타임이 앞당겨지지 않는다', async (stageId) => {
    await withRun(stageId, async ({ cache, fired, clearPool, step, spy }) => {
      for (let sec = 1; sec < 240; sec += 1) {
        clearPool()
        step(sec)
        cache.burstEvents.forEach((evt, index) => {
          if (evt.sec > sec) expect(fired[index], `${evt.type}@${evt.sec} t=${sec}`).toBe(0)
        })
      }
      // 240초 전에는 없던 30마리 오버타임이 240초에 온다.
      clearPool(); spy.mockClear(); step(239.9)
      const before = spy.mock.calls.length
      clearPool(); spy.mockClear(); step(240)
      expect(before).toBeLessThan(30)
      expect(spy.mock.calls.length).toBeGreaterThanOrEqual(30)
    })
  })

  it.each(['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8', 'stage9', 'stage10'])('%s: 시작 0.5초 안에 첫 웨이브 밥줄이 나온다', async (stageId) => {
    const { getStageWave } = await import('../lib/waveComposition.js')
    const { getBurstEventsForStage } = await import('../lib/burstEvents.js')
    const { screenFillConfig } = await import('../lib/screenFill.js')
    const fodder = getStageWave(stageId, 0)?.fodder ?? getBurstEventsForStage(stageId)[0].type
    await withRun(stageId, async ({ step, spawnedTypes }) => {
      step(0.1)
      expect(spawnedTypes()).toEqual([])
      step(0.5)
      expect(spawnedTypes()).toEqual(Array(screenFillConfig(stageId).openingQuota).fill(fodder))
    })
  })

  // 우세 무리도 채우기와 같은 거름: 그 스테이지 표에 아직 안 나온 종은 내지 않는다.
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('스테이지 %i: 우세 무리에 첫 등장 전인 종이 없다', async (n) => {
    const stageId = `stage${n}`
    const { composeDominanceSpawnType, createStageRosterRotation } = await import('./Enemies.jsx')
    const { getStageWave, noteWaveSpawn } = await import('../lib/waveComposition.js')
    const { createDominanceSwarmSpawnPlan } = await import('../lib/dominanceSwarmRespawn.js')
    const { getBurstEventsForStage } = await import('../lib/burstEvents.js')
    const events = getBurstEventsForStage(stageId)
    const cache = { id: stageId, rosterRotation: createStageRosterRotation(stageId) }
    let specials = 0
    for (let sec = 15; sec < 240; sec += 3) {
      for (const { type: host } of createDominanceSwarmSpawnPlan({ spawnCount: 12 }, { stageId })) {
        const type = composeDominanceSpawnType(cache, host, sec)
        noteWaveSpawn(cache.rosterRotation, { type }, sec)
        if (type === getStageWave(stageId, sec).fodder) continue
        specials += 1
        expect(events.some(evt => evt.sec <= sec && (evt.type === type || evt.mixedTypes?.includes(type))), `${type} t=${sec}`).toBe(true)
      }
    }
    // 스테이지 8은 가벼운 특수가 없어 우세 무리가 원래 밥줄 E113만 낸다.
    expect(specials > 0).toBe(n !== 8)
  })

  it('화면 안 + 근처 + 대기를 뺀 모자란 만큼만 부르고, 먼 곳에 낀 좀비는 막지 못한다', async () => {
    const { screenFillQuota } = await import('../lib/screenFill.js')
    await withRun('stage1', async ({ pool, spy, clearPool, step, muteTimetable }) => {
      muteTimetable()
      const quota = screenFillQuota(45)
      place(pool, 3, 0, -3) // 화면 안
      place(pool, 2, 5, 0) // 화면 바로 밖
      place(pool, 9, -6, 18) // 멀리 낀 무리
      spy.mockClear(); step(45)
      expect(spy).toHaveBeenCalledTimes(quota - 5)
      // 막 부른 몸이 아직 화면 밖이어도 다음 프레임들이 또 부르지 않는다.
      for (let i = 1; i <= 30; i += 1) step(45 + i / 100)
      expect(spy).toHaveBeenCalledTimes(quota - 5)
      // 화면 안이 4마리면 부르지 않는다.
      clearPool(); place(pool, 4, 0, -3); spy.mockClear(); step(46)
      expect(spy).not.toHaveBeenCalled()
    })
  })

  // 2026-12-16: 도망만 다니는 플레이어 뒤에 채우기가 쌓여 동시 150 천장을 채우던 결함. 맵 전체 상한은 2초 낌 규칙에도 걸린다.
  it.each(['stage1', 'stage6', 'stage8'])('%s: 화면이 계속 비어도 채우기는 맵 전체 상한까지만 부른다', async (stageId) => {
    const { screenFillCeiling: ceiling } = await import('../lib/screenFill.js')
    await withRun(stageId, async ({ pool, clearPool, step, muteTimetable, dominance }) => {
      muteTimetable(); clearPool(); dominance.lastEvaluateMs = Infinity
      place(pool, ceiling(20) - 2, -6, 18) // 멀리 뒤처진 무리
      step(20)
      expect(pool.activeCount).toBe(ceiling(20)) // 남은 자리 2만큼만
      for (let sec = 20.5; sec < 120; sec += 0.5) {
        for (let i = pool.highestActive; i >= 0; i -= 1) if (pool.active[i]) pool.posZ[i] = 18 // 모두 화면 밖에 둔다
        step(sec, 0.5)
        expect(pool.activeCount, `t=${sec}`).toBeLessThanOrEqual(ceiling(sec))
      }
    })
  })

  // 크게 도는 플레이어 뒤에 무리가 남으면 상한에 막혀 화면이 비던 결함(2026-12-16). 새 몸 대신 뒤처진 밥줄을 화면 바로 밖으로 옮긴다.
  it.each(['stage1', 'stage6', 'stage8'])('%s: 상한에 막히면 뒤처진 단순 좀비만 화면 밖 자리로 옮기고, 특수종·세일 손님은 그대로 둔다', async (stageId) => {
    const { screenFillCeiling: ceiling, screenFillQuota, SCREEN_FILL } = await import('../lib/screenFill.js')
    const { getBurstEventsForStage } = await import('../lib/burstEvents.js')
    const fodder = getBurstEventsForStage(stageId)[0].type
    await withRun(stageId, async ({ pool, spy, clearPool, step, muteTimetable, dominance }) => {
      const { screenBounds: B } = await import('../lib/refs.js')
      const { enemyTypeFromCode } = await import('../lib/enemyEntityPool.js')
      muteTimetable(); clearPool(); dominance.lastEvaluateMs = Infinity
      const specials = ['E04', 'E05', 'E06', 'E08', 'E79', 'E100', 'E114']
      const sec = 64
      for (let i = 0; i < ceiling(sec); i += 1) {
        const type = specials[i] ?? fodder
        const saleCrowd = i === specials.length ? { shopIndex: 0, goalX: -6, goalZ: 12, untilSec: 999 } : undefined
        pool.spawn({ type, x: -6 + (i % 8) * 0.3, y: 0, z: 10.5 + Math.floor(i / 8) * 0.4, hp: 5, maxHp: 8, saleCrowd, spawnTimer: 99_999 })
      }
      const before = Array.from({ length: ceiling(sec) }, (_, i) => [pool.posX[i], pool.posZ[i], pool.type[i], pool.generation[i]])
      const moved = () => before.flatMap(([x, z], i) => Math.hypot(pool.posX[i] - x, pool.posZ[i] - z) > 1 ? [i] : [])
      // 못 잡고 도망만 다니는 판은 옮기지 않는다.
      spy.mockClear(); step(sec - 1)
      expect(moved()).toEqual([])
      for (let i = 0; i < SCREEN_FILL.moveMinKills; i += 1) dominance.kills.push({ t: (sec - 1) * 1000 })
      step(sec)
      expect(spy).not.toHaveBeenCalled()
      expect(pool.activeCount).toBe(before.length)
      const first = moved()
      expect(first.length).toBeGreaterThan(5)
      expect(first.length).toBeLessThanOrEqual(screenFillQuota(sec))
      for (const i of first) {
        expect(enemyTypeFromCode(pool.type[i])).toBe(fodder)
        expect(i).not.toBe(specials.length) // 세일 손님
        expect([pool.type[i], pool.generation[i], pool.hp[i]]).toEqual([before[i][2], before[i][3], 5])
        expect(pool.posX[i] < B.minX || pool.posX[i] > B.maxX || pool.posZ[i] < B.minZ || pool.posZ[i] > B.maxZ, `화면 안 ${pool.posX[i]},${pool.posZ[i]}`).toBe(true)
      }
      // 간격(moveCooldownSec) 안에는 다시 옮기지 않는다.
      const spots = first.map(i => pool.posX[i])
      step(sec + SCREEN_FILL.moveCooldownSec / 2)
      first.forEach((i, n) => expect(Math.abs(pool.posX[i] - spots[n])).toBeLessThan(1))
      expect(moved()).toEqual(first)
    })
  })

  it('보스가 나온 직후 7초는 채우지 않고, 그 뒤에는 보스전 중에도 채운다', async () => {
    await withRun('stage1', async ({ state, spy, clearPool, step, muteTimetable }) => {
      muteTimetable()
      step(149); clearPool(); spy.mockClear()
      state.bossAliveCount = 1
      for (let sec = 150; sec < 157; sec += 0.5) step(sec)
      expect(spy).not.toHaveBeenCalled()
      step(157.1)
      expect(spy.mock.calls.length).toBeGreaterThan(0)
    })
  })

  it.each([['stage6', 'E19'], ['stage7', 'RDZ'], ['stage8', 'E113']])('%s: 채우기와 우세 무리가 그 스테이지 웨이브 종으로만 나오고, 알림은 우세 무리에만 뜬다', async (stageId, fodder) => {
    const { getStageWave } = await import('../lib/waveComposition.js')
    const { getBurstEventsForStage } = await import('../lib/burstEvents.js')
    const events = getBurstEventsForStage(stageId)
    await withRun(stageId, async ({ spy, clearPool, step, muteTimetable, spawnedTypes, dominance, announce }) => {
      muteTimetable()
      for (const sec of [12, 45, 100, 200]) {
        clearPool(); spy.mockClear(); dominance.lastEvaluateMs = Infinity // 채우기만 본다
        step(sec)
        const wave = getStageWave(stageId, sec)
        const types = spawnedTypes()
        expect(types.length).toBeGreaterThan(5)
        expect(types.filter(type => type === wave.fodder).length / types.length).toBeGreaterThanOrEqual(0.6)
        for (const type of types) {
          if (type === wave.fodder) continue
          expect(wave.specials, `${type} t=${sec}`).toContain(type)
          expect(events.some(evt => evt.sec <= sec && (evt.type === type || evt.mixedTypes?.includes(type))), `${type} t=${sec} 첫 등장 전`).toBe(true)
        }
      }
      expect(announce).not.toHaveBeenCalled()
      clearPool(); spy.mockClear(); dominance.lastEvaluateMs = -Infinity
      for (let i = 0; i < 30; i += 1) dominance.kills.push({ t: 99_000 })
      step(100)
      expect(announce).toHaveBeenCalledTimes(1)
      const wave = getStageWave(stageId, 100)
      for (const type of spawnedTypes()) expect([fodder, ...wave.specials]).toContain(type)
    })
  })

  it.each(['stage9', 'stage10'])('%s(웨이브 표 없는 초안)도 자기 종으로 채운다', async (stageId) => {
    const { EXPANSION_STAGES } = await import('../lib/expansionContent.js')
    await withRun(stageId, async ({ spy, step, muteTimetable, spawnedTypes }) => {
      muteTimetable(); spy.mockClear(); step(50)
      expect(spawnedTypes().length).toBeGreaterThan(5)
      for (const type of spawnedTypes()) expect(EXPANSION_STAGES[stageId].enemyIds).toContain(type)
    })
  })

  it('테스트 페이지 「빈 경기장」은 채우기도 끈다', async () => {
    await withRun('stage1', async ({ cache, spy, step, muteTimetable }) => {
      muteTimetable(); cache.qaArenaEmpty = true
      for (let sec = 10; sec < 60; sec += 1) step(sec)
      expect(spy).not.toHaveBeenCalled()
    })
  })
})
