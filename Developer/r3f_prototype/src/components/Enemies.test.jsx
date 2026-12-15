import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import {
  countAliveSpecialZombies,
  countPendingZombieSchedules,
  buildLowDensityReinforcementBatch,
  ELITE_BONUS,
  getEliteBonusTextbookXp,
  getKillTextbookXp,
  projectileSplitHostXp,
  getWavePhasesForStage,
  getBurstEventsForStage,
  randomSpawnPos,
  enemySpawnRadius,
  spawnOverlapsObstacle,
  shouldDropTextbook,
  createDeathCollapseEntry,
  TEXTBOOK_DROP_RATE,
  TEXTBOOK_EARLY_BOOST_UNTIL_SEC,
  getTextbookDropRate,
  WAVE_PHASES,
  pickTypeByWeightExcluding,
  formationSpawnPositions,
  createRunZombieCrewEntries,
  createStage2GuardChaseEntries,
  pickMixedReinforcementTypes,
  spawnPosForBurstType,
  coinMonsterSpawnPos,
  RUN_ZOMBIE_CREW_SIZE,
  RUN_ZOMBIE_CREW_DIR,
  STAGE2_GUARD_CHASE_SIZE,
  waveSizeForPhase,
  rawWaveSizeForStage,
  waveSizeForStageAtTime,
  stageExpectedBaseJarmobHp,
  stageExpectedJarmobHp,
  stageBurstJarmobBaseHp,
  stageRunCrewFixedHp,
  stage2GuardChaseFixedHp,
  stageJarmobLoadWindows,
  STAGE_JARMOB_HP_MULTIPLIER,
  STAGE_DENSITY_MULTIPLIER,
  STAGE2_SAME_TYPE_HP_MULTIPLIER,
  sameTypeZombieHpForStage,
  STAGE2_SPAWN_MULTIPLIER,
  STAGE2_OPENING_GREEN_WAVE_MULTIPLIER,
  getWaveSpawnSeconds,
  nextWaveInterval,
  nextWaveTimeForStage,
  firstWaveTimeForStage,
  midWaveTimeForStage,
  rawMidWaveSize,
  midWaveSizeForStage,
  MID_WAVE_STAGES,
  getMidpointSpawnSeconds,
  bossEscortSize,
  stageHpOverride,
  WAVE_INTERVAL_SEC,
  WAVE_INTERVAL_MIN_SEC,
  WAVE_INTERVAL_MAX_SEC,
  STAGE1_SPAWN_MULTIPLIER,
  DOGE_SPAWN_SEC,
  DOGE_SPAWN_POS,
  DOGE_SCALE,
  DOGE_BASE_HP,
  DOGE_COIN_COUNT,
  dogeHpForStage,
  shouldSpawnDoge,
  dogeTreasureCoinPositions,
  isPooledEnemyType,
  shouldScheduleBurst,
  OVERTIME_REINFORCEMENT_START_SEC,
  STAGE3_OVERTIME_REINFORCEMENT_START_SEC,
  OVERTIME_REINFORCEMENT_INTERVAL_SEC,
  OVERTIME_REINFORCEMENT_COUNT,
  OVERTIME_ESCALATION_START_SEC,
  OVERTIME_ESCALATION_SPAWNS_PER_STEP,
  OVERTIME_ESCALATION_RATE,
  MAX_CONCURRENT_ZOMBIES,
  getOvertimeReinforcementStartSec,
  overtimeReinforcementTick,
  shouldScheduleOvertimeReinforcement,
  overtimeReinforcementCountForTick,
  overtimeEscalationSteps,
  overtimeHpMultiplierForTick,
  overtimeHpStatOverride,
  OVERTIME_HP_ESCALATION_RATE,
  overtimeMixedTypesForStage,
  buildOvertimeMixedReinforcementEntries,
  clampZombieSpawnRequest,
  nextPendingSpawnSec,
  runPooledEnemyRuntimeSoak,
} from './Enemies.jsx'

import { advanceSpawnCatchUp, createSpawnCatchUpState } from '../lib/spawnCatchUp.js'
import { CHEST_OPEN_DELAY_MS } from './TreasureChest.jsx'
import { PLAYER_MESH_WORLD_HEIGHT } from '../lib/characterVisualScale.js'
import { STAGE2_SPAWN_TELEGRAPHS, STAGE2_WAVE_PHASES, STAGE3_WAVE_PHASES, STAGE4_WAVE_PHASES } from '../lib/waveTimelines.js'
import { BOSS_BURST_TYPES, STAGE2_MIXED_REINFORCEMENT, getBurstEventsForStage as burstsForStage, getRuntimeBurstEventsForStage, getRuntimeSpawnEventsForStage, isBossType } from '../lib/burstEvents.js'
import { getStageBounds } from '../lib/stageConfig.js'
import { getStageObjectSightObstacles } from './StageObjects/stageObjectColliders.js'
import { ENEMY_STATS, getActiveE04ProjectileCount, resetActiveE04ProjectileCountForTest } from './Enemy.jsx'
import { createEnemyEntityPool, enemyTypeFromCode } from '../lib/enemyEntityPool.js'
import { MAX_ENEMIES } from '../lib/enemyEntityPool.js'
import { playerPos } from '../lib/refs.js'
import { PerspectiveCamera, Vector3 } from 'three'
import { GAME_CAMERA_BACK, GAME_CAMERA_HEIGHT, clampGameplayCameraFocus, getGameplayGroundReach } from '../lib/gameCameraFraming.js'
import { createEnemySimulationRuntime } from '../lib/enemySimulation.js'
import { shouldRetryRewardBurst, REWARD_BURST_RETRY_WINDOW_SEC } from '../lib/burstEvents.js'
import { resolveRangedEnemyVelocity } from './Enemy.jsx'

describe('Team A low-density runtime integration', () => {
  it('executes the real Enemies frame, scheduler and pool drain: pause, exact10, cap deferral and repeat', async () => {
    const refs = []; const effects = []; const rafs = []; const cleanups = []
    let frame; let refCursor = 0
    const state = { phase: 'playing', currentStageId: 'stage1', gameKey: 91, elapsedMs: 0, bossSpawnSec: 150,
      matildaSpawned: false, player: { hp: 1, maxHp: 100, speed: 1 }, weapons: [],
      spawnBoss: vi.fn(), damagePlayer: vi.fn(), recordMissionEvent: vi.fn(), recordMissionEnemyKill: vi.fn() }
    const React = await import('react')
    vi.resetModules()
    vi.doMock('react', () => ({ ...React,
      useRef: (value) => {
        const index = refCursor++
        return refs[index] ?? (refs[index] = { current: value })
      },
      useState: (value) => [value, vi.fn()], useCallback: (callback) => callback,
      useEffect: (callback) => effects.push(callback),
    }))
    vi.doMock('../store/useGameStore.js', () => ({ useGameStore: Object.assign((selector) => selector(state), { getState: () => state }) }))
    vi.doMock('../lib/usePlayingFrame.js', () => ({ usePlayingFrame: (callback) => {
      frame = (delta) => { if (state.phase === 'playing') callback({}, delta) }
    } }))
    // Isolate the reinforcement clock from existing catch-up's immediate table/overtime delivery.
    // The real catch-up/dominance implementations are exercised separately in the regression suite.
    const catchUpModule = await import('../lib/spawnCatchUp.js')
    vi.doMock('../lib/spawnCatchUp.js', () => ({ ...catchUpModule, advanceSpawnCatchUp: vi.fn() }))
    vi.stubGlobal('requestAnimationFrame', (callback) => { rafs.push(callback); return rafs.length })
    vi.stubGlobal('cancelAnimationFrame', vi.fn())
    let pool
    const clearPool = () => {
      if (!pool) return
      for (let index = pool.highestActive; index >= 0; index--) {
        if (pool.active[index]) pool.despawnIndex(index, pool.generation[index])
      }
    }
    try {
      const runtime = await import('./Enemies.jsx')
      const runtimeRefs = await import('../lib/refs.js')
      pool = runtimeRefs.enemyPool
      clearPool()
      runtime.default()
      for (const effect of effects) { const cleanup = effect(); if (typeof cleanup === 'function') cleanups.push(cleanup) }
      const queue = refs.find((ref) => ref.current?.scheduleKind)?.current
      const cache = refs.find((ref) => ref.current?.burstEvents)?.current
      // Isolate this new rule, not replace production catch-up/dominance: exhausted table, fixed game clock, low HP.
      cache.burstEvents = []
      runtimeRefs.playerPos.x = 0; runtimeRefs.playerPos.z = 0
      frame(9.999)
      expect(queue.scheduleCount).toBe(0)
      state.phase = 'paused'; frame(100); state.phase = 'playing'
      frame(0.001)
      expect(queue.scheduleCount).toBe(1)
      expect(runtime.countPendingZombieSchedules(queue)).toBe(1)
      frame(0.001)
      expect(queue.scheduleCount).toBe(1)
      // Another earlier source wins capacity before the consumer; preserve one full-wave request.
      const handle = {}
      for (let i = 0; i < 140; i++) pool.spawnInto(handle, { type: 'E01', x: 100, y: 0, z: 100, hp: 8, maxHp: 8 })
      rafs.shift()()
      expect(queue.lowDensityDeferred).toBe(true)
      expect(pool.activeCount).toBe(140)
      expect(queue.spawnDrain.count).toBe(0)
      clearPool()
      frame(0.001)
      expect(queue.scheduleCount).toBe(1)
      expect(pool.activeCount).toBe(0)
      rafs.shift()()
      expect(pool.activeCount).toBe(20)
      expect(queue.spawnDrain.count).toBe(0)
      expect(queue.scheduleCount).toBe(0)
      const counts = {}
      let totalHp = 0
      for (let index = 0; index <= pool.highestActive; index++) {
        if (!pool.active[index]) continue
        const type = enemyTypeFromCode(pool.type[index])
        counts[type] = (counts[type] ?? 0) + 1
        expect(pool.hp[index]).toBeGreaterThan(0)
        expect(pool.maxHp[index]).toBe(pool.hp[index])
        totalHp += pool.hp[index]
      }
      // 2026-11-21 웨이브 표준(lib/waveComposition.js) v2: 스1 W1(0–30초)은 밥줄 E01 + 특수 E34. 리필 20마리(E07×10 + E01×10)에서
      // E07은 같은 급(중간) 특수가 없어 제 종 그대로지만 v3(11-22) 밥줄 몫 규칙이 밥줄 아닌 몸을 33%로 묶어 넘치는 E07은 밥줄(E01)이 된다.
      expect(counts).toEqual({ E07: 3, E01: 14, E34: 3 })
      // 앞 단계에서 확정된 몸의 장부 빚이 남아 있을 수 있어 합은 원래 묶음 이상, 강화 상한(×2.5) 이하로만 단언한다(정확한 장부는 waveComposition.test.js). 강화 상한은 ×1.6이지만 밥줄은 원래 몸 HP(최대 ×2)를 받는다.
      const authoredHp = 10 * (stageHpOverride('E07', 'stage1')?.hp ?? ENEMY_STATS.E07.hp) + 10 * (stageHpOverride('E01', 'stage1')?.hp ?? ENEMY_STATS.E01.hp)
      expect(totalHp).toBeGreaterThanOrEqual(authoredHp)
      expect(totalHp).toBeLessThanOrEqual(authoredHp * 2.5)
      frame(0.001) // >=4 resets
      clearPool()
      frame(9.999)
      expect(queue.scheduleCount).toBe(0)
      frame(0.001)
      expect(queue.scheduleCount).toBe(1)
      rafs.shift()()
      expect(pool.activeCount).toBe(20) // repeat also delivers in one consumer
      expect(queue.spawnDrain.count).toBe(0)
      clearPool()
      frame(9)
      // The unrelated real gold timer can now be due; it is not a zombie schedule.
      expect(runtime.countPendingZombieSchedules(queue)).toBe(0)
      frame(1)
      expect(runtime.countPendingZombieSchedules(queue)).toBe(1)
      // Restart before dispatch: stale queued callback may not deliver into the new run.
      state.gameKey += 1
      rafs.shift()()
      expect(pool.activeCount).toBe(0)
      const effectStart = effects.length
      refCursor = 0
      runtime.default()
      effects[effectStart]() // production stage/gameKey reset effect
      refs.find((ref) => ref.current?.burstEvents).current.burstEvents = []
      expect(queue.scheduleCount).toBe(0)
      expect(queue.spawnDrain.count).toBe(0)
      expect(queue.lowDensityDeferred).toBe(false)
      frame(9.999)
      expect(queue.scheduleCount).toBe(0)
      frame(0.001)
      expect(queue.scheduleCount).toBe(1)
      rafs.shift()()
      expect(pool.activeCount).toBe(20)
      const restartedCounts = {}
      for (let index = 0; index <= pool.highestActive; index++) {
        if (!pool.active[index]) continue
        const type = enemyTypeFromCode(pool.type[index])
        restartedCounts[type] = (restartedCounts[type] ?? 0) + 1
      }
      // 새 런은 웨이브 구성도 새로 시작한다 — 시계 0초 리필은 다시 같은 구성이다.
      expect(restartedCounts).toEqual({ E07: 3, E01: 14, E34: 3 })
    } finally {
      for (const cleanup of cleanups.reverse()) cleanup()
      clearPool()
      vi.doUnmock('react'); vi.doUnmock('../store/useGameStore.js'); vi.doUnmock('../lib/usePlayingFrame.js')
      vi.doUnmock('../lib/spawnCatchUp.js')
      vi.unstubAllGlobals(); vi.resetModules()
    }
  })

  it('counts globally alive specials, excluding pending removals, invalid/dead bodies and nonzombie events', () => {
    const specials = ['live', 'removing', 'dead', 'invalid', 'reveal'].map((id) => ({ id, type: 'B01' }))
    specials.push({ id: 'doge', type: 'DOGE' })
    const bodies = new Map([
      ['live', { _enemyDead: false, isValid: () => true }],
      ['dead', { _enemyDead: true }],
      ['invalid', { isValid: () => false }],
    ])
    expect(countAliveSpecialZombies(specials, ['removing', 'removing'], bodies)).toBe(2)
  })
  it('recognizes low-density and dominance schedules across a wrapped ring while ignoring gold', () => {
    expect(countPendingZombieSchedules({ scheduleKind: Uint8Array.from([9, 1, 0, 8]), scheduleRead: 3, scheduleCount: 3 })).toBe(2)
  })
  it.each(['stage1', 'stage2', 'stage3', 'stage4'])('builds twenty ordinary-stat safe pooled entries in %s', (stageId) => {
    const prior = { x: playerPos.x, z: playerPos.z }
    playerPos.x = 0; playerPos.z = 0
    try {
      const batch = buildLowDensityReinforcementBatch({ id: stageId, bounds: getStageBounds(stageId), obstacles: getStageObjectSightObstacles(stageId) }, 20, () => 0.25)
      expect(batch).toHaveLength(20)
      expect(batch.filter((entry) => entry.type === 'E07')).toHaveLength(10)
      expect(batch.filter((entry) => entry.type === 'E01')).toHaveLength(10)
      for (const entry of batch) {
        expect(isPooledEnemyType(entry.type)).toBe(true)
        expect(entry.statOverride).toEqual(stageHpOverride(entry.type, stageId))
        expect(spawnOverlapsObstacle(entry.pos[0], entry.pos[2], entry.type, getStageObjectSightObstacles(stageId))).toBe(false)
      }
      expect(buildLowDensityReinforcementBatch({ id: stageId, bounds: getStageBounds(stageId), obstacles: [] }, 7, () => 0.25)).toHaveLength(7)
    } finally { playerPos.x = prior.x; playerPos.z = prior.z }
  })
  it('wires the independent global timer before catch-up and uses bounded ordinary HP drain with run resets', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    expect(source).toContain('const lowDensityReinforcementRef')
    expect(source).toContain('resetLowDensityReinforcementState(lowDensityReinforcementRef.current)')
    expect(source).toContain('aliveEnemyCount: zombieCounts.pooledActive + zombieCounts.specialActive')
    expect(source).toContain('enqueueScheduled(SCHEDULE_LOW_DENSITY_REINFORCEMENT)')
    expect(source).toContain('finishLowDensityReinforcement(lowDensityReinforcementRef.current)')
    expect(source.indexOf('const lowDensity = advanceLowDensityReinforcement')).toBeLessThan(source.indexOf('advanceSpawnCatchUp(catchUp, {'))
    expect(source).toContain('if (count < 20 || batch.length !== 20)')
    expect(source).toContain('queue.lowDensityDeferred = true')
    expect(source).toContain('lowDensityReinforcementRef.current.pending && runtimeQueueRef.current.lowDensityDeferred')
    const lowDensityBranch = source.slice(source.indexOf('} else if (kind === SCHEDULE_LOW_DENSITY_REINFORCEMENT)'), source.indexOf('} else if (kind === SCHEDULE_DOMINANCE_SWARM)'))
    expect(lowDensityBranch).toContain('addEnemies(batch, false, cache.spawnToken)')
    expect(lowDensityBranch).not.toContain('addEnemies(batch, true')
  })
})

describe('coin monster reward contract', () => {
  it('routes E08 through the pooled runtime and guarantees ten gold coins on death', () => {
    expect(isPooledEnemyType('E08')).toBe(true)
    expect(ENEMY_STATS.E08).toBeDefined()
    expect(ELITE_BONUS.E08).toEqual({ textbook: 0, gold: 10 })
    for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4']) {
      expect(getRuntimeSpawnEventsForStage(stageId).filter((event) => event.type === 'E08')).toEqual([
        { sec: 90, type: 'E08', count: 1, rewardEvent: 'coinMonster' },
        { sec: 180, type: 'E08', count: 1, rewardEvent: 'coinMonster' },
      ])
    }
  })
})

describe('E08 coin monster spawn stays on screen', () => {
  // Game.jsx와 같은 식으로 카메라와 screenBounds를 만들고, 실제 투영(NDC)으로 화면 안인지 따로 확인한다.
  function viewFor(width, height, stageId, px, pz) {
    const aspect = width / height
    const base = getGameplayGroundReach(30, aspect)
    const { halfX } = getStageBounds(stageId)
    const zoom = base.reachSideNear > halfX ? base.reachSideNear / halfX : 1
    const camera = new PerspectiveCamera(30, aspect, 0.1, 500)
    camera.zoom = zoom
    camera.position.set(px, GAME_CAMERA_HEIGHT, pz + GAME_CAMERA_BACK)
    camera.lookAt(px, 0, pz)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const side = base.reachSideFar / zoom
    return { camera, view: { minX: px - side, maxX: px + side, minZ: pz - base.reachUp / zoom, maxZ: pz + base.reachDown / zoom } }
  }

  it('places every seeded E08 spawn inside the visible view for portrait 390x844 and 16:9 landscape', () => {
    const prior = { x: playerPos.x, z: playerPos.z }
    try {
      for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4', 'stage5']) {
        for (const [width, height] of [[390, 844], [1920, 1080]]) {
          playerPos.x = 0; playerPos.z = 0
          const { camera, view } = viewFor(width, height, stageId, 0, 0)
          let seed = 12345
          const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
          for (let run = 0; run < 200; run += 1) {
            const pos = coinMonsterSpawnPos(getStageBounds(stageId), [], random, getStageObjectSightObstacles(stageId), view)
            expect(pos).not.toBeNull()
            const ndc = new Vector3(pos[0], pos[1], pos[2]).project(camera)
            expect(Math.abs(ndc.x)).toBeLessThan(1)
            expect(Math.abs(ndc.y)).toBeLessThan(1)
            expect(Math.hypot(pos[0], pos[2])).toBeGreaterThanOrEqual(4.5)
          }
        }
      }
    } finally { playerPos.x = prior.x; playerPos.z = prior.z }
  })
})

describe('coin monster reward burst retry', () => {
  it('retries a cap-blocked coin monster on the next tick and fires it exactly once', () => {
    const evt = { sec: 180, type: 'E08', count: 1, rewardEvent: 'coinMonster' }
    let fired = 0
    let spawned = 0
    const capFullUntil = 181
    for (let sec = 179; sec <= 185; sec += 0.5) {
      if (!shouldScheduleBurst(fired, sec, evt.sec)) continue
      fired = 1
      const placed = sec >= capFullUntil
      if (shouldRetryRewardBurst(evt, placed, sec)) { fired = 0; continue }
      if (placed) spawned += 1
    }
    expect(spawned).toBe(1)
    expect(fired).toBe(1)
    // 창을 넘기면 포기하고, 일반 이벤트는 재시도하지 않는다.
    expect(shouldRetryRewardBurst(evt, false, evt.sec + REWARD_BURST_RETRY_WINDOW_SEC)).toBe(false)
    expect(shouldRetryRewardBurst({ sec: 180, type: 'E01', count: 5 }, false, 180)).toBe(false)
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    expect(source).toContain('shouldRetryRewardBurst(evt, batch.length > 0 && clampZombieSpawnRequest(1, totalZombieCounts()) > 0, b)')
  })
})

describe('elite bonus rewards', () => {
  it('B01 bonus textbooks use explicit XP instead of B01 base XP 0', () => {
    expect(getEliteBonusTextbookXp('B01', 0)).toBe(40)
  })

  it('B02 stage 2 boss uses the same boss reward bucket', () => {
    expect(getEliteBonusTextbookXp('B02', 0)).toBe(40)
  })

  it('E06 bonus textbooks keep the existing enemy XP value', () => {
    expect(getEliteBonusTextbookXp('E06', 40)).toBe(40)
  })

  // 최종 보스 B04가 이 표에서 빠져 처치 보상이 0이었다. 네 보스가 같은 보상 버킷을 쓴다.
  it('B04 final boss drops the same reward bucket as B01~B03', () => {
    expect(ELITE_BONUS.B04).toEqual({ textbook: 3, textbookXp: 40, gold: 5 })
    expect(getEliteBonusTextbookXp('B04', 0)).toBe(40)
  })

  it('every boss type has an elite bonus entry', () => {
    for (const bossType of ['B01', 'B02', 'B03', 'B04']) expect(ELITE_BONUS[bossType]).toBeDefined()
  })
})

describe('boss runtime spawn routes', () => {
  it('does not schedule Stage 1 runtime zombie bursts before its first wave or an E01 18 event at any time', () => {
    const firstWaveSec = firstWaveTimeForStage('stage1')
    const runtimeZombieEvents = getRuntimeBurstEventsForStage('stage1')
      .filter((event) => !isBossType(event.type))

    expect(runtimeZombieEvents[0]).toEqual({ sec: firstWaveSec, type: 'E01', count: 10 })
    expect(runtimeZombieEvents.every((event) => event.sec >= firstWaveSec)).toBe(true)
    expect(runtimeZombieEvents).not.toContainEqual(expect.objectContaining({ type: 'E01', count: 18 }))
  })

  const bossStages = [
    ['stage1', 'B01'],
    ['stage2', 'B02'],
    ['stage3', 'B03'],
    ['stage4', 'B04'],
  ]

  it('schedules exactly one current boss event per stage and routes every boss to ZombieMesh', () => {
    const pooledRendererSource = readFileSync(new URL('./ZombieInstanceLayer.jsx', import.meta.url), 'utf8')
    const enemySource = readFileSync(new URL('./Enemy.jsx', import.meta.url), 'utf8')
    const zombieMeshSource = readFileSync(new URL('./ZombieMesh.jsx', import.meta.url), 'utf8')

    // B10(Stage 5 교감 좀비, 2026-11-08)은 확장 DATA.bosses 밖의 authored-attack 보스라 끝에 붙는다.
    // B11(Stage 7 학원 원장, 2026-11-29)은 확장 DATA.bosses 끝 행이라 B09 뒤에 온다.
    // B12(Stage 8 상인회장, 2026-12-05)도 확장 DATA.bosses 끝 행이라 B11 뒤에 온다.
    expect(BOSS_BURST_TYPES).toEqual([...bossStages.map(([, type]) => type), 'B05','B06','B07','B08','B09','B11','B12','B10'])
    expect(pooledRendererSource).toContain('type>=1&&type<=8)||type===13||type===14')
    expect(enemySource).toContain('!useInstanced && <ZombieMesh')
    const previousPlayerPosition = { x: playerPos.x, z: playerPos.z }
    playerPos.x = 0
    playerPos.z = 0
    const bossSeconds = { stage1: 150, stage2: 150, stage3: 150, stage4: 150 }
    for (const [stageId, type] of bossStages) {
      const bosses = getRuntimeBurstEventsForStage(stageId)
        .filter((event) => isBossType(event.type))
      expect(bosses).toEqual([{ sec: bossSeconds[stageId], type, count: 1 }])
      expect(isPooledEnemyType(type)).toBe(false)
      expect(zombieMeshSource).toContain(`if (type === '${type}')`)
      expect(randomSpawnPos(type, getStageBounds(stageId), [], () => 0.25, getStageObjectSightObstacles(stageId))).not.toBeNull()
    }
    playerPos.x = previousPlayerPosition.x
    playerPos.z = previousPlayerPosition.z
    expect(isPooledEnemyType('E06')).toBe(true)
    expect(isPooledEnemyType('RZT')).toBe(true)
  })

  // E07 웃는얼굴 좀비: 버스트 표 → 스폰 위치 → 풀 라우팅까지 한 줄이라도 끊기면
  // '표에는 있는데 게임에는 안 나오는 적'이 된다. 세 링크를 함께 못박는다.
  it('routes the Stage 2 smiling-face zombie burst into the pooled spawn path', () => {
    const stage2 = getBurstEventsForStage('stage2')
    // 2026-08-17 1.3배 사다리 재설계로 마릿수는 6/11 → 5/6이 됐다. 여기서 지키려는 것은
    // 마릿수가 아니라 '표 → 스폰 위치 → 풀 라우팅' 세 링크가 끊기지 않는다는 사실이다.
    // 2026-11-04 투사체 좀비: 60·108초 E07 1마리씩을 E47(종이비행기, hp 16)이 대체한다.
    // 2026-11-14 2차 신규: 60초 E07 1마리를 E94가 더 가져간다(4 → 3 + E94).
    expect(stage2).toContainEqual({ sec: 60, type: 'E07', count: 3 })
    // 2026-10-25 Track B: 108초 E07×6 중 3마리를 신규 E39(선끝접기형)가 대체한다.
    // hp(E39)=hp(E07)=16이라 이 슬롯의 총 HP·마릿수는 그대로다.
    // 2026-11-14 블록 좀비: 108초 E07 1기 → E72(교통지도, hp 16). 2026-11-16 좀비 배치 총검토: E72는 스6 운동장 132초로 옮겼다(#25).
    expect(stage2).toContainEqual({ sec: 108, type: 'E07', count: 1 })
    expect(stage2.some((event) => event.type === 'E72')).toBe(false)
    // 2026-11-14 2차 신규: E94(대걸레 밀기, hp 16)는 60초 E07 1기 자리에서 받았다. 2026-11-16 #22(수정): 60 → 110초. 풀 경로를 탄다.
    expect(stage2).toContainEqual({ sec: 110, type: 'E94', count: 1 })
    expect(isPooledEnemyType('E94')).toBe(true)
    expect(stage2).toContainEqual({ sec: 108, type: 'E39', count: 3 })
    expect(isPooledEnemyType('E07')).toBe(true)
    expect(ENEMY_STATS.E07).toBeDefined()
    // 신규 12종도 같은 세 링크(표 → 스폰 위치 → 풀 라우팅)를 통과해야 한다.
    expect(isPooledEnemyType('E39')).toBe(true)
    expect(ENEMY_STATS.E39).toBeDefined()
    const previous = { x: playerPos.x, z: playerPos.z }
    playerPos.x = 0
    playerPos.z = 0
    expect(randomSpawnPos('E07', getStageBounds('stage2'), [], () => 0.25, getStageObjectSightObstacles('stage2'))).not.toBeNull()
    playerPos.x = previous.x
    playerPos.z = previous.z
  })

  it('routes the Stage 1 150s E07/E01 reinforcement through runtime pooled spawning only in stage1', () => {
    const stage1Runtime = getRuntimeBurstEventsForStage('stage1')
    // 2026-11-15 2차 신규(wave 2): 150초 E07×6 중 1기가 같은 hp의 E90(숙제 걷기 당번)으로 바뀌었다 — 웃는좀비 자리 6은 그대로.
    expect(stage1Runtime).toContainEqual({ sec: 150, type: 'E07', count: 5 })
    expect(stage1Runtime).toContainEqual({ sec: 150, type: 'E90', count: 1 })
    expect(stage1Runtime).toContainEqual(expect.objectContaining({ sec: 150, type: 'E01', count: 6 }))
    for (const stageId of ['stage2', 'stage3', 'stage4']) {
      const runtime = getRuntimeBurstEventsForStage(stageId)
      expect(runtime).not.toContainEqual({ sec: 150, type: 'E07', count: 6 })
      expect(runtime).not.toContainEqual(expect.objectContaining({ sec: 150, type: 'E01', count: 6 }))
    }
    expect(isPooledEnemyType('E07')).toBe(true)
    expect(isPooledEnemyType('E01')).toBe(true)
    expect(ENEMY_STATS.E07).toBeDefined()
    expect(ENEMY_STATS.E01).toBeDefined()
  })

  it('routes the Stage 1 40s E01/E07 fixed reinforcement through the actual scheduled burst consumer', () => {
    const stage1Runtime = getRuntimeBurstEventsForStage('stage1')
    // 2026-11-16 좀비 배치 총검토 #10: 40초 E01 6 → 8(24초 E01 2기를 옮김).
    expect(stage1Runtime).toContainEqual({ sec: 40, type: 'E01', count: 8 })
    expect(stage1Runtime).toContainEqual({ sec: 40, type: 'E07', count: 3 })
    for (const stageId of ['stage2', 'stage3', 'stage4']) {
      const runtime = getRuntimeBurstEventsForStage(stageId)
      // 2026-12-12 스4~8 난이도 재조정: 스4는 자기 40초 밥줄 행 E01×8을 새로 받았다 — 스1 묶음 누수는 짝 E07×3으로 본다.
      if (stageId !== 'stage4') expect(runtime).not.toContainEqual({ sec: 40, type: 'E01', count: 8 })
      expect(runtime).not.toContainEqual({ sec: 40, type: 'E07', count: 3 })
    }

    expect(isPooledEnemyType('E01')).toBe(true)
    expect(isPooledEnemyType('E07')).toBe(true)
    expect(ENEMY_STATS.E01).toBeDefined()
    expect(ENEMY_STATS.E07).toBeDefined()
    expect(shouldScheduleBurst(0, 39.999, 40)).toBe(false)
    expect(shouldScheduleBurst(0, 40, 40)).toBe(true)
    expect(shouldScheduleBurst(1, 40.001, 40)).toBe(false)

    const enemySource = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    expect(enemySource).toContain('burstEvents: getRuntimeSpawnEventsForStage(currentStageId)')
    expect(enemySource).toContain('const evt = cache.burstEvents[Math.trunc(a)]')
    expect(enemySource).toContain('enqueueScheduled(SCHEDULE_BURST, burstIndex, sec)')
    expect(enemySource).toContain('addEnemies(batch, true, cache.spawnToken)')
  })

  it('fires each boss burst once when elapsed time reaches its event second', () => {
    for (const [stageId] of bossStages) {
      const [boss] = getRuntimeBurstEventsForStage(stageId, 173).filter((event) => isBossType(event.type))
      expect(shouldScheduleBurst(0, boss.sec - 0.001, boss.sec)).toBe(false)
      expect(shouldScheduleBurst(0, boss.sec, boss.sec)).toBe(true)
      expect(shouldScheduleBurst(1, boss.sec + 300, boss.sec)).toBe(false)
    }
  })
})

describe('stage 2 mixed timed reinforcements', () => {
  // 2026-08-17 1.3배 사다리 재설계: 4×17(무거운 혼합 풀) → 150s ×8 / 216s ×10(경량 풀).
  // 무거운 풀은 pickMixedReinforcementTypes가 각 타입을 1마리씩 먼저 보장하기 때문에
  // '랜덤 구성'이 아니라 확정 난이도 상승이었다 — 이제 풀은 E01/E03만이다.
  it('adds light-pool mixed ordinary zombies at 150/216s and keeps E04 off the random pool', () => {
    const reinforcements = getRuntimeBurstEventsForStage('stage2')
      .filter((event) => event.reinforcement === STAGE2_MIXED_REINFORCEMENT)
    expect(reinforcements.map((event) => event.sec)).toEqual([150, 216])
    // 2026-11-04 분산 재배치: 8 → 5, 10 → 6. 덜어 낸 7마리는 같은 hp 8의 E37/E34 단발 행으로 옮겼다.
    // 2026-11-14 블록 좀비: 150초 5 → 4(1마리는 E81 PC방 게이머 단발 행, hp 8).
    expect(reinforcements.map((event) => event.count)).toEqual([4, 6])

    for (const event of reinforcements) {
      expect(event.mixedTypes.length).toBeGreaterThan(1)
      expect(event.mixedTypes.every((type) => /^E0[13]$/.test(type))).toBe(true)
      expect(event.mixedTypes.some((type) => isBossType(type) || type === 'RZT' || type === 'RZG')).toBe(false)
      const picked = pickMixedReinforcementTypes(event.mixedTypes, event.count, () => 0)
      expect(picked).toHaveLength(event.count)
      expect(new Set(picked).size).toBeGreaterThan(1)
    }

    playerPos.x = 0
    playerPos.z = 0
    const bounds = getStageBounds('stage2')
    const distanceFromPlayer = (pos) => Math.hypot(pos[0] - playerPos.x, pos[2] - playerPos.z)
    expect(distanceFromPlayer(spawnPosForBurstType('E04', bounds, [], () => 0, []))).toBeGreaterThan(
      distanceFromPlayer(spawnPosForBurstType('E01', bounds, [], () => 0, [])),
    )
  })
})

describe('all-stage overtime mixed ordinary reinforcements', () => {
  it('starts overtime at 240s / 4 minutes on every stage, with deterministic 30s ticks', () => {
    expect(OVERTIME_REINFORCEMENT_START_SEC).toBe(240)
    expect(STAGE3_OVERTIME_REINFORCEMENT_START_SEC).toBe(240)
    expect(getOvertimeReinforcementStartSec('stage1')).toBe(240)
    expect(getOvertimeReinforcementStartSec('stage2')).toBe(240)
    expect(getOvertimeReinforcementStartSec('stage3')).toBe(240)
    expect(getOvertimeReinforcementStartSec('stage4')).toBe(240)
    expect(OVERTIME_REINFORCEMENT_INTERVAL_SEC).toBe(30)
    expect(OVERTIME_REINFORCEMENT_COUNT).toBe(30)
    expect(overtimeReinforcementTick(239.999)).toBeNull()
    expect(overtimeReinforcementTick(240)).toBe(0)
    expect(overtimeReinforcementTick(269.999)).toBe(0)
    expect(overtimeReinforcementTick(270)).toBe(1)
    expect(overtimeReinforcementTick(300)).toBe(2)
    expect(overtimeReinforcementTick(239.999, 'stage3')).toBeNull()
    expect(overtimeReinforcementTick(240, 'stage3')).toBe(0)
    expect(overtimeReinforcementTick(269.999, 'stage3')).toBe(0)
    expect(overtimeReinforcementTick(270, 'stage3')).toBe(1)

    let lastTick = -1
    expect(shouldScheduleOvertimeReinforcement(lastTick, 239.999)).toEqual({ shouldSchedule: false, tick: null })
    let result = shouldScheduleOvertimeReinforcement(lastTick, 300)
    expect(result).toEqual({ shouldSchedule: true, tick: 2 })
    lastTick = result.tick
    expect(shouldScheduleOvertimeReinforcement(lastTick, 300.5)).toEqual({ shouldSchedule: false, tick: 2 })
    expect(shouldScheduleOvertimeReinforcement(-1, 240)).toEqual({ shouldSchedule: true, tick: 0 })
    expect(shouldScheduleOvertimeReinforcement(-1, 239.999, 'stage3')).toEqual({ shouldSchedule: false, tick: null })
    expect(shouldScheduleOvertimeReinforcement(-1, 240, 'stage3')).toEqual({ shouldSchedule: true, tick: 0 })
    expect(shouldScheduleOvertimeReinforcement(0, 240.5, 'stage3')).toEqual({ shouldSchedule: false, tick: 0 })
  })

  it('uses 30 injected-random ordinary E01-E07 picks and preserves the Stage 1 no-E04 rule', () => {
    expect(overtimeMixedTypesForStage('stage1')).toEqual(['E01', 'E02', 'E03', 'E05', 'E06', 'E07'])
    expect(overtimeMixedTypesForStage('stage2')).toEqual(['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07'])
    expect(overtimeMixedTypesForStage('stage3')).toEqual(['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07'])
    expect(overtimeMixedTypesForStage('stage4')).toEqual(['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07'])

    const rolls = [0, 0.19, 0.39, 0.5, 0.79, 0.99]
    let i = 0
    const stage1Types = buildOvertimeMixedReinforcementEntries('stage1', () => rolls[i++ % rolls.length]).map((entry) => entry.type)
    expect(stage1Types).toHaveLength(30)
    expect(stage1Types).toContain('E07')
    expect(stage1Types).not.toContain('E04')
    expect(stage1Types.some((type) => isBossType(type) || type === 'RZT' || type === 'RZG' || type === 'B01')).toBe(false)

    i = 0
    const stage2Types = buildOvertimeMixedReinforcementEntries('stage2', () => rolls[i++ % rolls.length]).map((entry) => entry.type)
    expect(stage2Types).toHaveLength(30)
    expect(stage2Types).toContain('E04')
    expect(stage2Types).toContain('E07')
  })

  it('caps concurrent pooled plus special plus deferred zombies at exactly 150 without deleting existing zombies', () => {
    expect(MAX_ENEMIES).toBe(150)
    expect(MAX_CONCURRENT_ZOMBIES).toBe(150)
    expect(clampZombieSpawnRequest(30, { pooledActive: 120, specialActive: 0, pooledQueued: 0 })).toBe(30)
    expect(clampZombieSpawnRequest(30, { pooledActive: 149, specialActive: 0, pooledQueued: 0 })).toBe(1)
    expect(clampZombieSpawnRequest(30, { pooledActive: 148, specialActive: 1, pooledQueued: 1 })).toBe(0)
    expect(clampZombieSpawnRequest(30, { pooledActive: 150, specialActive: 0, pooledQueued: 0 })).toBe(0)
  })

  it('grows each post-exit overtime reinforcement by 10 percent of the base 30 (linear, from the first 240s wave)', () => {
    expect(OVERTIME_REINFORCEMENT_START_SEC).toBe(240)
    expect(OVERTIME_ESCALATION_START_SEC).toBe(300)
    expect(OVERTIME_ESCALATION_SPAWNS_PER_STEP).toBe(3)
    expect(OVERTIME_ESCALATION_RATE).toBe(0.1)
    expect(overtimeReinforcementTick(240, 'stage1')).toBe(0)
    expect(overtimeReinforcementTick(300, 'stage1')).toBe(2)
    expect(overtimeReinforcementCountForTick(0)).toBe(30)
    expect(overtimeReinforcementCountForTick(1)).toBe(33)
    expect(overtimeReinforcementCountForTick(2)).toBe(36)
    expect(overtimeReinforcementCountForTick(4)).toBe(42)
    expect(overtimeReinforcementCountForTick(5)).toBe(45)
    expect(overtimeReinforcementCountForTick(8)).toBe(54)
  })

  // 마릿수 램프는 MAX_ENEMIES(150) 천장에서 포화한다. 그 위로 압박을 잇는 축은 개체 HP뿐이다.
  it('leaves overtime zombie HP untouched before the five-minute escalation start', () => {
    expect(OVERTIME_HP_ESCALATION_RATE).toBe(0.1)
    // 240~299초 = tick 0·1 — 보강은 이미 돌지만 강화는 아직 시작하지 않는다.
    for (const sec of [240, 269, 270, 299]) {
      const tick = overtimeReinforcementTick(sec, 'stage1')
      expect(overtimeEscalationSteps(tick, 'stage1')).toBe(0)
      expect(overtimeHpMultiplierForTick(tick, 'stage1')).toBe(1)
      // stage1은 스테이지 사다리도 1.0이라 override 자체가 없어야 한다(기존 경로와 완전 동일).
      expect(overtimeHpStatOverride('E01', 'stage1', tick)).toBeUndefined()
      // stage2~4는 스테이지 HP 사다리만 그대로 통과한다.
      for (const stageId of ['stage2', 'stage3', 'stage4']) {
        expect(overtimeHpStatOverride('E02', stageId, tick)).toEqual(stageHpOverride('E02', stageId))
      }
    }
    // 300초 계단 진입 tick(2)도 steps 0 — 배수는 정확히 1이다.
    expect(overtimeReinforcementTick(300, 'stage1')).toBe(2)
    expect(overtimeHpMultiplierForTick(2, 'stage1')).toBe(1)
    expect(overtimeHpStatOverride('E06', 'stage1', 2)).toBeUndefined()
  })

  it('steps overtime zombie HP every three reinforcement ticks while the count grows every tick', () => {
    // HP만 90초 계단(3틱)을 탄다. 마릿수는 계단과 무관하게 매 tick 기본의 10%씩 선형으로 는다.
    const expectedSteps = { 2: 0, 3: 0, 4: 0, 5: 1, 6: 1, 7: 1, 8: 2, 10: 2, 11: 3, 14: 4, 20: 6, 44: 14 }
    for (const [tick, steps] of Object.entries(expectedSteps)) {
      expect(overtimeEscalationSteps(Number(tick), 'stage1')).toBe(steps)
      expect(overtimeHpMultiplierForTick(Number(tick), 'stage1')).toBeCloseTo(1 + steps * 0.1, 10)
      expect(overtimeReinforcementCountForTick(Number(tick)))
        .toBe(Math.round(30 * (1 + Number(tick) * OVERTIME_ESCALATION_RATE)))
    }
    // 초 단위 손익분기 지표 — 계단은 300초부터 90초마다 하나씩 오른다.
    const multAtSec = (sec) => overtimeHpMultiplierForTick(overtimeReinforcementTick(sec, 'stage1'), 'stage1')
    expect(multAtSec(390)).toBeCloseTo(1.1, 10)
    expect(multAtSec(600)).toBeCloseTo(1.3, 10)
    expect(multAtSec(900)).toBeCloseTo(1.6, 10)
    expect(multAtSec(1800)).toBeCloseTo(2.6, 10)
    expect(multAtSec(3600)).toBeCloseTo(4.6, 10)
    // 상한이 없다 — 마릿수와 달리 개체 강화는 150 천장에 막히지 않는다.
    expect(multAtSec(7200)).toBeGreaterThan(multAtSec(3600))
  })

  it('never applies the overtime HP multiplier to bosses', () => {
    // 구조적 배제: 오버타임 혼합 풀에는 보스가 없다.
    for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4']) {
      expect(overtimeMixedTypesForStage(stageId).some((type) => isBossType(type))).toBe(false)
    }
    // 방어적 배제: 풀에 섞여 들어와도 시간 배수를 타지 않고 스테이지 사다리만 탄다.
    for (const bossType of ['B01', 'B02', 'B03', 'B04']) {
      for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4']) {
        for (const tick of [2, 11, 44, 112]) {
          expect(overtimeHpStatOverride(bossType, stageId, tick)).toEqual(stageHpOverride(bossType, stageId))
        }
      }
    }
  })

  it('raises overtime hp and maxHp together so the health bar never overflows', () => {
    // spawnPooledEnemy는 hp/maxHp를 모두 stats.hp에서 쓴다 — statOverride.hp 하나가 둘을 같이 올린다.
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    expect(source).toContain('hp: stats.hp, maxHp: stats.hp')

    const pool = createEnemyEntityPool()
    for (const tick of [2, 5, 11, 44]) {
      for (const type of overtimeMixedTypesForStage('stage1')) {
        const stats = { ...ENEMY_STATS[type], ...(overtimeHpStatOverride(type, 'stage1', tick) ?? {}) }
        const expectedHp = Math.max(1, Math.round(ENEMY_STATS[type].hp * overtimeHpMultiplierForTick(tick, 'stage1')))
        expect(stats.hp).toBe(expectedHp)
        const handle = pool.spawn({ type, x: 0, y: 0, z: 0, hp: stats.hp, maxHp: stats.hp, visualScale: 1 })
        expect(handle).not.toBeNull()
        expect(pool.hp[handle.index]).toBe(pool.maxHp[handle.index])
        expect(pool.hp[handle.index]).toBe(expectedHp)
        pool.despawn(handle)
      }
    }
    expect(pool.validateInvariants()).toBe(true)
  })

  it('wires overtime through the frame scheduler and pooled drain path', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    const playingFrameBody = source.match(/usePlayingFrame\(\(_, delta\) => \{([\s\S]*?)\n  \}\)/)?.[1] ?? ''
    expect(source).toContain('const SCHEDULE_OVERTIME = 7')
    expect(source).toContain('overtimeTickRef.current = -1')
    // 스폰 게이트는 실시간 sec이 아니라 캐치업이 당긴 spawnSec을 읽는다(빈 화면 2초 상한).
    expect(playingFrameBody).toContain('shouldScheduleOvertimeReinforcement(overtimeTickRef.current, spawnSec, stageRuntime.id)')
    expect(playingFrameBody).not.toContain('cache.id')
    expect(source).toContain('enqueueScheduled(SCHEDULE_OVERTIME)')
    expect(source).toContain('pooledActive: enemyPool.activeCount')
    expect(source).toContain('specialActive: countAliveSpecialZombies(enemiesRef.current, runtimeQueueRef.current.specialRemovals, enemyBodies)')
    expect(source).toContain('pooledQueued: runtimeQueueRef.current.spawnDrain.count')
    expect(source).toContain('const overtimeTick = overtimeTickRef.current')
    expect(source).toContain('const requested = overtimeReinforcementCountForTick(overtimeTick)')
    // 마릿수와 개체 HP는 같은 overtimeTick에서 파생해야 한다(마릿수는 매 tick, HP는 90초 계단).
    expect(source).toContain('statOverride: overtimeHpStatOverride(type, cache.id, overtimeTick)')
    expect(source).toContain('const count = clampZombieSpawnRequest(requested, totalZombieCounts())')
    expect(source).toContain('buildOvertimeMixedReinforcementEntries(cache.id, Math.random, count)')
    expect(source).toContain('if (!entry.isMatilda && clampZombieSpawnRequest(1, totalZombieCounts()) <= 0) break')
    expect(source).toContain('addEnemies(batch, true, cache.spawnToken)')
  })

  it('consumes Stage 3 repeating burst descriptors through the existing RAF queue without using one-shot fired slots', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    expect(source).toContain('isRepeatingBurstEvent(evt)')
    expect(source).toContain('repeatingBurstTickAt(evt, eventSpawnSec)')
    expect(source).toContain('enqueueScheduled(SCHEDULE_BURST, burstIndex, tick)')
    expect(source).toContain('scheduledRepeatBurstTicksRef.current[burstIndex] = tick')
    expect(source).toContain('const firstTick = consumedRepeatBurstTicksRef.current[eventIndex] + 1')
    expect(source).toContain('const tickTableSec = repeatingBurstSecAtTick(evt, tick)')
    // 미션 생존 집계는 실시간이 정본이다 — 반복 버스트도 표 시각이 아니라 실시간을 기록한다.
    expect(source).toContain('recordMissionBurstSpawns(store, batch, cache.id, missionSpawnSec)')
    expect(source).toContain('addEnemies(batch, true, cache.spawnToken)')
  })
})

describe('stage 1 E06 spawn pressure', () => {
  it('sets the stage 1 boss visual scale to two thirds of the previous size', () => {
    expect(ENEMY_STATS.B01.scale).toBe(2)
  })

  it('keeps the stage 2 boss at the same gameplay scale as stage 1 boss', () => {
    expect(ENEMY_STATS.B02.scale).toBe(2)
  })

  it('keeps the late giant zombie wave at three percent pressure', () => {
    const giantPhase = WAVE_PHASES.find((phase) => phase.start === 168)

    expect(giantPhase.weights.E06).toBe(0.03)
    expect(Object.values(giantPhase.weights).reduce((sum, weight) => sum + weight, 0)).toBe(1)
  })

  it('keeps E04 out of every stage 1 wave and burst event', () => {
    expect(getWavePhasesForStage('stage1').some((phase) => phase.weights.E04)).toBe(false)
    expect(getBurstEventsForStage('stage1').some((event) => event.type === 'E04')).toBe(false)
  })

  it('introduces E04 only in stage 2 after the 72 second tutorial window', () => {
    const stage2Phases = getWavePhasesForStage('stage2')
    const firstE04Phase = stage2Phases.find((phase) => phase.weights.E04)

    expect(firstE04Phase.start).toBeGreaterThanOrEqual(72)
    expect(getBurstEventsForStage('stage2').filter((event) => event.type === 'E04').every((event) => event.sec >= 72)).toBe(true)
  })
})

describe('late zombie spawn relief', () => {
  it('reduces all stage 1 wave targets from 90 seconds onward to about two thirds', () => {
    expect(WAVE_PHASES.find((phase) => phase.start === 72).target).toBe(34)
    expect(WAVE_PHASES.find((phase) => phase.start === 90).target).toBe(15)
    expect(WAVE_PHASES.find((phase) => phase.start === 108).target).toBe(19)
    expect(WAVE_PHASES.find((phase) => phase.start === 224).target).toBe(17)
  })

  // 2026-08-06 톱니 완화: 90~96 구간은 더 이상 '완화 딥'이 아니다. 72~90과 동일 target으로 맞췄다.
  // (원래 이유였던 '정규화 격자 표본 t=90' 왜곡은 2026-08-07 격자 폐기로 사라졌지만, 6초짜리 구간만
  //  따로 꺼뜨리지 않는다는 연속성 규칙 자체는 유지한다.)
  // 96~120은 2026-08-07 재배분에서 19→17로 내렸다 — 골짜기가 아니라 스1 대비 1.7배 봉우리였고,
  // 그 몫을 120~168s 골짜기로 넘겼다.
  it('keeps stage 2 targets flat across the 72-96 ranged-introduction window', () => {
    const phases = getWavePhasesForStage('stage2')

    expect(phases.find((phase) => phase.start === 72).target).toBe(30)
    expect(phases.find((phase) => phase.start === 90).target).toBe(30)
    expect(phases.find((phase) => phase.start === 96).target).toBe(17)
    expect(phases.find((phase) => phase.start === 224).target).toBe(25)
  })

  it('reduces burst zombie counts after 90 seconds without removing boss events', () => {
    // 2026-11-04 분산 재배치: 108초 혼합 E01×6 중 3마리를 E36(같은 hp 8) 첫 등장으로 옮겼다.
    // 2026-11-14 블록 좀비: 108초 혼합 E01×3 중 1마리를 E77(충돌실험 인형, hp 8) 첫 등장으로 옮겼다.
    expect(getBurstEventsForStage('stage1').find((event) => event.sec === 108 && event.type === 'E01').count).toBe(2)
    // 2026-11-16 좀비 배치 총검토: 108초는 반장 치프 혼자 주인공 — E77은 120초(#8), E36 첫 등장은 60초(#6)로 옮겼다.
    expect(getBurstEventsForStage('stage1').find((event) => event.sec === 120 && event.type === 'E77').count).toBe(1)
    expect(getBurstEventsForStage('stage1').find((event) => event.sec === 60 && event.type === 'E36').count).toBe(3)
    expect(getBurstEventsForStage('stage1').filter((event) => event.sec === 108).map((event) => event.type)).toEqual(['E01', 'E89'])
    // 2026-11-04 투사체 좀비: 216초 E05×3 중 1마리를 E56(보건실 복습, hp 70)이 대체한다.
    expect(getBurstEventsForStage('stage1').find((event) => event.sec === 216 && event.type === 'E05').count).toBe(2)
    // 2026-08-17: 스2 E04는 발사 게이트와 같은 72초 1건만 남았다(216초 1마리는 예산 감축으로 제거).
    expect(getBurstEventsForStage('stage2').filter((event) => event.type === 'E04').map((event) => event.sec)).toEqual([72])
    expect(getBurstEventsForStage('stage2').find((event) => event.sec === 216 && event.type === 'E05').count).toBe(2)
    expect(getBurstEventsForStage('stage1').find((event) => event.sec === 150 && event.type === 'B01').count).toBe(1)
    expect(getBurstEventsForStage('stage2').find((event) => event.sec === 150 && event.type === 'B02').count).toBe(1)
    expect(getBurstEventsForStage('stage2').some((event) => event.sec === 150 && event.type === 'B01')).toBe(false)
  })

  it('halves stage 2 E04 wave pressure while keeping total spawn targets stable', () => {
    const phases = getWavePhasesForStage('stage2')

    expect(phases.find((phase) => phase.start === 72).weights.E04).toBeCloseTo(0.075)
    expect(phases.find((phase) => phase.start === 96).weights.E04).toBeCloseTo(0.15)
    expect(phases.find((phase) => phase.start === 144).weights.E04).toBeCloseTo(0.14)
    expect(phases.find((phase) => phase.start === 150).weights.E04).toBeCloseTo(0.16)
    expect(phases.find((phase) => phase.start === 224).weights.E04).toBeCloseTo(0.12)
    phases.forEach((phase) => {
      expect(Object.values(phase.weights).reduce((sum, weight) => sum + weight, 0)).toBeCloseTo(1)
    })
  })

  it('aligns stage 1 burst pressure with tutorial and relief windows', () => {
    const stage1Bursts = getBurstEventsForStage('stage1')

    // 2026-11-16 좀비 배치 총검토 #9·#10: 24초 E01 2기를 40초로 옮겨 첫 40초 고정 스폰이 19 → 17마리.
    expect(stage1Bursts.filter((event) => event.sec < 40).reduce((sum, event) => sum + event.count, 0)).toBe(17)
    expect(stage1Bursts.some((event) => event.type === 'E02' && event.sec < 60)).toBe(false)
    expect(stage1Bursts.some((event) => event.sec >= 90 && event.sec < 108)).toBe(false)
  })

  it('replaces capped E04 picks with the same phase non-E04 weights instead of forcing E03', () => {
    const originalRandom = Math.random
    Math.random = () => 0.99
    try {
      expect(pickTypeByWeightExcluding({ E02: 0.50, E04: 0.32, E06: 0.18 }, 'E04')).toBe('E06')
    } finally {
      Math.random = originalRandom
    }
  })
})

describe('random-interval discrete wave scheduler', () => {
  it('keeps the 20-40s interval band centered on the 30s average', () => {
    expect(WAVE_INTERVAL_MIN_SEC).toBe(20)
    expect(WAVE_INTERVAL_MAX_SEC).toBe(40)
    expect(WAVE_INTERVAL_SEC).toBe(30)
    // 균등분포 경계: random 0 → 20초, random 1 → 40초, random 0.5 → 30초.
    expect(nextWaveInterval(() => 0)).toBe(20)
    expect(nextWaveInterval(() => 1)).toBe(40)
    expect(nextWaveInterval(() => 0.5)).toBe(30)
  })

  it('fires the first wave at t=5 then accumulates random 20-40s gaps below the last phase end', () => {
    const lastEnd = WAVE_PHASES[WAVE_PHASES.length - 1].end
    // 결정적 random 시퀀스로 스케줄을 재현 — 첫 웨이브는 반드시 5초.
    const rolls = [0, 0.5, 1, 0.25, 0.75, 0, 1, 0.5, 0.5, 0.5, 0.5, 0.5]
    let i = 0
    const random = () => rolls[i++ % rolls.length]
    const secs = getWaveSpawnSeconds(WAVE_PHASES, random)

    expect(secs[0]).toBe(5)
    expect(Math.max(...secs)).toBeLessThan(lastEnd)
    // 인접 발화 간격은 항상 20~40초 범위 안.
    for (let k = 1; k < secs.length; k++) {
      const gap = secs[k] - secs[k - 1]
      expect(gap).toBeGreaterThanOrEqual(WAVE_INTERVAL_MIN_SEC)
      expect(gap).toBeLessThanOrEqual(WAVE_INTERVAL_MAX_SEC)
    }
  })

  it('bounds the wave count for a 240s stage between the min and max interval extremes', () => {
    const lastEnd = WAVE_PHASES[WAVE_PHASES.length - 1].end  // 240
    const maxWaves = getWaveSpawnSeconds(WAVE_PHASES, () => 0).length   // 20초 간격 → 최다
    const minWaves = getWaveSpawnSeconds(WAVE_PHASES, () => 1).length   // 40초 간격 → 최소
    expect(minWaves).toBe(Math.ceil(lastEnd / WAVE_INTERVAL_MAX_SEC))   // 6
    expect(maxWaves).toBe(Math.ceil(lastEnd / WAVE_INTERVAL_MIN_SEC))   // 12
    expect(minWaves).toBeLessThan(maxWaves)
  })

  it('spawns exactly round(target * 0.5) zombies per wave, minimum one', () => {
    // 첫 phase target 24 → 12마리. (사용자 확정: target 절반)
    expect(waveSizeForPhase({ target: 24 })).toBe(12)
    expect(waveSizeForPhase({ target: 34 })).toBe(17)
    expect(waveSizeForPhase({ target: 11 })).toBe(6)
    expect(waveSizeForPhase({ target: 1 })).toBe(1)
    // target 0/누락이어도 최소 1마리는 보장(빈 웨이브 방지).
    expect(waveSizeForPhase({ target: 0 })).toBe(1)
    expect(waveSizeForPhase(undefined)).toBe(1)
  })

  // 2026-07-26 사용자 요청: 1스테이지 1웨이브 수량 70%로 조정(target 24→17).
  // 파생 체인: waveSizeForPhase round(17×0.5)=9 → rawWaveSizeForStage stage1 round(9×1.15)=10.
  // stage1은 밀도배율 앵커(×1)라 waveSizeForStageAtTime도 그대로 10. 기존 14의 ~71%.
  it('locks stage1 wave 1 (t=0 phase) runtime size at 10 (~71% of the previous 14)', () => {
    const wave1Phase = WAVE_PHASES[0]
    expect(wave1Phase.start).toBe(0)
    expect(wave1Phase.target).toBe(17)
    expect(waveSizeForStageAtTime(wave1Phase, 'stage1', 0)).toBe(10)
    // 중간 보강 스폰도 함께 하향: base round(9×0.5)=5 → round(5×1.15)=6 (기존 7에서 하향).
    // stage1은 밀도배율 앵커(×1)라 구조값(raw)과 실제 크기가 같다.
    expect(rawMidWaveSize(wave1Phase, 'stage1')).toBe(6)
    expect(midWaveSizeForStage(wave1Phase, 'stage1')).toBe(6)
  })

  it('keeps only the first two Stage 2 waves at 5s and 30s at 60 percent', () => {
    const opening = { target: 18 }
    const thirtySecond = { target: 22 }
    // 구조적 ×3 프론트로드와 밀도 계산은 유지하고, 최종 실제 산출 수만 원래의 60%로 줄인다.
    const dens = (raw) => Math.max(1, Math.round(raw * STAGE_DENSITY_MULTIPLIER.stage2))
    const beforeHalf = (raw) => Math.round(dens(raw) * STAGE2_SPAWN_MULTIPLIER)

    expect(firstWaveTimeForStage('stage2')).toBe(5)
    expect(firstWaveTimeForStage('stage1')).toBe(5)
    expect(nextWaveTimeForStage(5, 'stage2', () => 0)).toBe(30)
    expect(STAGE2_OPENING_GREEN_WAVE_MULTIPLIER).toBe(0.6)
    expect(rawWaveSizeForStage(opening, 'stage2', 5)).toBe(27)
    expect(rawWaveSizeForStage(thirtySecond, 'stage2', 30)).toBe(33)
    expect(rawWaveSizeForStage(thirtySecond, 'stage2', 20)).toBe(11)
    expect(waveSizeForStageAtTime(opening, 'stage2', 5)).toBe(Math.round(beforeHalf(27) * 0.6))
    expect(waveSizeForStageAtTime(thirtySecond, 'stage2', 30)).toBe(Math.round(beforeHalf(33) * 0.6))
    expect(waveSizeForStageAtTime(thirtySecond, 'stage2', 20)).toBe(beforeHalf(11))
  })

  it('applies the 1.15x spawn multiplier to every stage 1 wave timing only', () => {
    expect(STAGE1_SPAWN_MULTIPLIER).toBe(1.15)
    WAVE_PHASES.forEach((phase) => {
      const baseSize = waveSizeForPhase(phase)
      // stage1은 밀도배율 없음(앵커) → raw = round(base×1.15) 그대로.
      expect(waveSizeForStageAtTime(phase, 'stage1', phase.start))
        .toBe(Math.round(baseSize * STAGE1_SPAWN_MULTIPLIER))
      // stage3: raw는 t=0 오프닝만 ×2 프론트로드, 그 외 배율 없음. 실제 크기는 raw × stage3 밀도배율(√c).
      const raw = phase.start === 0 ? baseSize * 2 : baseSize
      expect(waveSizeForStageAtTime(phase, 'stage3', phase.start))
        .toBe(Math.max(1, Math.round(raw * STAGE_DENSITY_MULTIPLIER.stage3)))
    })
  })

  it('front-loads only the stage3 opening wave (t=0 x2) before applying the density multiplier', () => {
    const opening = { target: 20 }   // waveSize 10
    const later = { target: 30 }     // waveSize 15
    const dens = (raw) => Math.max(1, Math.round(raw * STAGE_DENSITY_MULTIPLIER.stage3))
    // raw: 오프닝 20, 이후 10; later 15(배율 없음). 밀도배율은 √c≈1.23.
    expect(rawWaveSizeForStage(opening, 'stage3', 0)).toBe(20)
    expect(rawWaveSizeForStage(opening, 'stage3', 34)).toBe(10)
    expect(rawWaveSizeForStage(later, 'stage3', 108)).toBe(15)
    expect(waveSizeForStageAtTime(opening, 'stage3', 0)).toBe(dens(20))
    expect(waveSizeForStageAtTime(opening, 'stage3', 34)).toBe(dens(10))
    expect(waveSizeForStageAtTime(later, 'stage3', 108)).toBe(dens(15))
  })

  it('keeps dense stage 1 runtime wave sizes in the reduced 1.15x band (14-20)', () => {
    WAVE_PHASES.filter((p) => p.target >= 24).forEach((phase) => {
      const size = waveSizeForStageAtTime(phase, 'stage1', phase.start)
      expect(size).toBe(Math.round(waveSizeForPhase(phase) * STAGE1_SPAWN_MULTIPLIER))
      expect(size).toBeGreaterThanOrEqual(14)
      expect(size).toBeLessThanOrEqual(20)
    })
  })
})

describe('midpoint reinforcement spawns (stage1 + stage2)', () => {
  it('raises delivered Stage 2 main and midpoint zombie counts by exactly 1.5x', () => {
    expect(STAGE2_SPAWN_MULTIPLIER).toBe(1.5)
    const phase = { target: 24 }
    const stage2Main = waveSizeForStageAtTime(phase, 'stage2', 100)
    const stage2Mid = midWaveSizeForStage(phase, 'stage2')
    const stage2BaseMain = Math.max(1, Math.round(waveSizeForPhase(phase) * STAGE_DENSITY_MULTIPLIER.stage2))
    const stage2BaseMid = Math.max(1, Math.round(rawMidWaveSize(phase, 'stage2') * STAGE_DENSITY_MULTIPLIER.stage2))
    expect(stage2Main).toBe(Math.round(stage2BaseMain * 1.5))
    expect(stage2Mid).toBe(Math.round(stage2BaseMid * 1.5))
    expect(waveSizeForStageAtTime(phase, 'stage1', 100)).toBe(Math.round(waveSizeForPhase(phase) * 1.15))
    const stage3BaseMain = Math.max(1, Math.round(waveSizeForPhase(phase) * STAGE_DENSITY_MULTIPLIER.stage3))
    expect(waveSizeForStageAtTime(phase, 'stage3', 100)).toBe(stage3BaseMain)
  })

  it('schedules a reinforcement at the exact midpoint between two waves, for MID_WAVE_STAGES only', () => {
    expect(midWaveTimeForStage(0, 30, 'stage1')).toBe(15)
    expect(midWaveTimeForStage(30, 60, 'stage1')).toBe(45)
    // 2026-08-07: stage2도 보강 대상에 포함(웨이브 사이 dead air 제거). 대상 정본은 MID_WAVE_STAGES.
    expect(MID_WAVE_STAGES.has('stage2')).toBe(true)
    expect(midWaveTimeForStage(0, 30, 'stage2')).toBe(15)
    // 스3/스4는 여전히 보강 없음 → Infinity(스케줄러가 발화하지 않는 센티넬).
    expect(midWaveTimeForStage(0, 30, 'stage3')).toBe(Infinity)
    expect(midWaveTimeForStage(0, 30, 'stage4')).toBe(Infinity)
  })

  it('sizes the reinforcement at half the main wave, minimum one', () => {
    // 기존 보강값(본 웨이브의 절반)에 Stage 1 ×1.15(하향)를 적용한다.
    expect(rawMidWaveSize({ target: 24 }, 'stage1')).toBe(7)   // base 6 × 1.15
    expect(rawMidWaveSize({ target: 34 }, 'stage1')).toBe(10)  // base 9 × 1.15
    expect(rawMidWaveSize({ target: 15 }, 'stage1')).toBe(5)   // base 4 × 1.15
    expect(rawMidWaveSize({ target: 11 }, 'stage1')).toBe(3)   // base 3 × 1.15
    // 빈 보강 방지: 아주 작은/누락 phase도 최소 1.
    expect(rawMidWaveSize({ target: 1 }, 'stage1')).toBe(1)
    expect(rawMidWaveSize({ target: 0 }, 'stage1')).toBe(1)
    expect(rawMidWaveSize(undefined, 'stage1')).toBe(1)
  })

  // STAGE1_SPAWN_MULTIPLIER는 stage1 전용 밀도 상수다. stage2는 STAGE_DENSITY_MULTIPLIER를
  // 따로 받으므로 여기서 1.15를 곱하면 밀도가 이중 적용된다 — raw는 순수 절반이어야 한다.
  it('never applies the stage1 1.15x density constant to stage2 reinforcements', () => {
    expect(rawMidWaveSize({ target: 24 }, 'stage2')).toBe(6)   // round(12 × 0.5) — ×1.15 없음
    expect(rawMidWaveSize({ target: 34 }, 'stage2')).toBe(9)
    expect(midWaveSizeForStage({ target: 24 }, 'stage2'))
      .toBe(Math.round(Math.max(1, Math.round(6 * STAGE_DENSITY_MULTIPLIER.stage2)) * STAGE2_SPAWN_MULTIPLIER))
  })

  it('derives stage1 midpoints strictly interleaved with the wave schedule', () => {
    // random 0.5 → 항상 30초 간격. 웨이브 5,35,…,215 → 보강은 정확히 그 사이 20,50,…,230.
    expect(getMidpointSpawnSeconds(WAVE_PHASES, 'stage1', () => 0.5))
      .toEqual([20, 50, 80, 110, 140, 170, 200, 230])

    // 임의(변동) 간격에서도 각 보강 시점은 인접 웨이브 사이에 정확히 놓인다.
    const rolls = [0, 0.5, 1, 0.25, 0.75, 0.4, 0.9, 0.1]
    let i = 0
    const random = () => rolls[i++ % rolls.length]
    const waves = getWaveSpawnSeconds(WAVE_PHASES, random)
    i = 0
    const mids = getMidpointSpawnSeconds(WAVE_PHASES, 'stage1', random)
    mids.forEach((mid, k) => {
      expect(mid).toBeGreaterThan(waves[k])
      expect(mid).toBeLessThan(waves[k + 1] ?? WAVE_PHASES.at(-1).end)
    })
  })

  it('derives stage2 midpoints too (stage2 joined MID_WAVE_STAGES on 2026-08-07)', () => {
    // random 0.5 → 30초 간격. 단 stage2는 첫 웨이브가 5초, 그 다음이 30초로 고정된다.
    expect(getMidpointSpawnSeconds(STAGE2_WAVE_PHASES, 'stage2', () => 0.5))
      .toEqual([17.5, 45, 75, 105, 135, 165, 195, 225])
  })

  it('produces no midpoint reinforcements for stage3 or stage4', () => {
    expect(getMidpointSpawnSeconds(STAGE3_WAVE_PHASES, 'stage3', () => 0.5)).toEqual([])
    expect(getMidpointSpawnSeconds(STAGE4_WAVE_PHASES, 'stage4', () => 0.5)).toEqual([])
  })
})

describe('boss entrance escort wave', () => {
  it('keeps the 2:30 B01 burst independent from the fixed general-zombie reinforcement', () => {
    const stage1At150 = getBurstEventsForStage('stage1').filter((event) => event.sec === 150)
    expect(stage1At150).toContainEqual({ sec: 150, type: 'B01', count: 1 })
    // 2026-11-15 wave 2: E07×6 → ×5 + E90(같은 hp 16).
    expect(stage1At150).toContainEqual({ sec: 150, type: 'E07', count: 5 })
    expect(stage1At150).toContainEqual({ sec: 150, type: 'E90', count: 1 })
    expect(stage1At150).toContainEqual({ sec: 150, type: 'E01', count: 6, mixedTypes: ['E01', 'E03'] })
    expect(bossEscortSize('stage1', WAVE_PHASES, 150)).toBe(0)
  })

  it('adds no escort on stage2/stage3 bosses (their boss phases are separately tuned)', () => {
    expect(bossEscortSize('stage2', STAGE2_WAVE_PHASES, 150)).toBe(0)
    expect(bossEscortSize('stage3', STAGE3_WAVE_PHASES, 150)).toBe(0)
    expect(bossEscortSize('stage3', STAGE3_WAVE_PHASES, 147)).toBe(0)
  })

  it('wires the boss escort and midpoint reinforcement into the spawn frame loop', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    expect(source).toContain('getRuntimeSpawnEventsForStage(currentStageId)')
    // 보스와 일반 보강은 모두 명시 버스트 표에서만 발화한다.
    expect(source).not.toContain('bossEscortSize(cache.id, cache.wavePhases, evt.sec)')
    // 중간 보강도 자동 웨이브도 아닌 명시 버스트만 런타임에서 발화한다.
    expect(source).not.toContain('nextMidTimeRef.current = midWaveTimeForStage(waveTime, nextTime, currentStageId)')
    expect(source).not.toContain('midWaveSizeForStage(phase, cache.id)')
  })
})

describe('all zombie HP follows the cumulative 1.2x-per-stage curve', () => {
  it('applies the same cumulative Stage 1 baseline multiplier to every static zombie type', () => {
    expect(STAGE2_SAME_TYPE_HP_MULTIPLIER).toBe(1.2)
    // B11(Stage 7 보스, 2026-11-29)은 확장 보스 행(절대 HP)이라 B05~B09처럼 거른다.
    // B12(Stage 8 보스, 2026-12-05)도 같다.
    expect(Object.keys(ENEMY_STATS).filter(id=>!/^E(?:19|2[0-9]|3[0-3])$|^B(?:0[5-9]|1[12])$/.test(id))).toEqual([
      'E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'RZL', 'RZC', 'RZT', 'RZG', 'E07', 'E08', 'B01', 'B02', 'B03', 'B04',
      // Track B 신규 12종(2026-10-25). 확장 콘텐츠가 아니라 기존 곡선을 그대로 타는 잡몹이므로
      // 위 필터에서 빼지 않고 명단에 넣는다 — 아래 루프가 이 12종의 스테이지 HP 사다리까지 검증한다.
      'E34', 'E35', 'E36', 'E37', 'E38', 'E39', 'E40', 'E41', 'E42', 'E43', 'E44', 'E45',
      // 투사체 좀비 15종(2026-11-04)도 같은 곡선을 타는 잡몹이다.
      'E46', 'E47', 'E48', 'E49', 'E50', 'E51', 'E52', 'E53', 'E54', 'E55', 'E56', 'E57', 'E58', 'E59', 'E60',
      // 2차 10종(2026-11-07, typeCode 65~74).
      'E61', 'E62', 'E63', 'E64', 'E65', 'E66', 'E67', 'E68', 'E69', 'E70',
      // 블록 좀비 18종(2026-11-14, typeCode 76~93)도 같은 곡선을 타는 잡몹이다.
      'E71', 'E72', 'E73', 'E74', 'E75', 'E76', 'E77', 'E78', 'E79', 'E80', 'E81', 'E82', 'E83', 'E84', 'E85', 'E86', 'E87', 'E88',
      // Stage 5 보스 B10 교감 좀비(2026-11-08). B01~B04처럼 같은 누적 곡선을 탄다(stage5 실효 3,241).
      'B10',
      // 2026-11-14 2차 신규 1차분: E89 반장(치프, base 400 × 배수)과 일반 6종은 같은 누적 곡선을 탄다.
      // E105(2인3각)은 Stage 6 절대 HP라 아래 루프에서 확장 배우처럼 따로 다룬다.
      // 2026-11-15 2차분(wave 2): E90·E91(일반, host 같은 hp)·E92·E95(치프, base × 배수)도 같은 곡선을 탄다.
      // 2026-11-16 3차분(wave 3): 치프 E98·E101(base × 배수). E104(스6 치프)는 E105처럼 절대 HP라 아래 루프에서 따로 다룬다.
      // 2026-11-17 3차 둘째 묶음: E100·E102(일반, host 같은 hp 16)는 같은 곡선, E106(스6 기마전)은 E105처럼 절대 HP라 아래 루프에서 따로 다룬다.
      'E89', 'E90', 'E91', 'E92', 'E93', 'E94', 'E95', 'E96', 'E97', 'E98', 'E99', 'E100', 'E101', 'E102', 'E103', 'E104', 'E105', 'E106',
      // 2026-11-22 RDZ 도로 좀비(Sltera 레이서 좀비 이식, typeCode 112) = E01 수치 그대로라 같은 곡선을 탄다.
      'RDZ',
      // 2026-11-24 크리스마스 한정 산타 XSG·XSL(lib/santaEvent.js): 스테이지 무관 고정 HP라 아래 루프에서 E105처럼 따로 다룬다.
      'XSG', 'XSL',
      // 2026-11-29 Stage 7 마을 좀비 E107~E112(lib/villageZombieContent.js): 절대 HP라 아래 루프에서 E105처럼 따로 다룬다.
      'E107', 'E108', 'E109', 'E110', 'E111', 'E112',
      // 2026-12-05 Stage 8 시장 좀비 E113~E119(lib/marketZombieContent.js): 절대 HP라 아래 루프에서 마을 좀비처럼 따로 다룬다.
      'E113', 'E114', 'E115', 'E116', 'E117', 'E118', 'E119',
    ])
    const stageMultipliers = { stage1: 1, stage2: 1.2, stage3: 1.44, stage4: 1.728, stage5: 1.2 ** 4 }
    for (const [stageId, multiplier] of Object.entries(stageMultipliers)) {
      for (const [type, stats] of Object.entries(ENEMY_STATS).filter(([id])=>!/^E(?:19|2[0-9]|3[0-3])$|^B(?:0[5-9]|1[12])$/.test(id))) {
        const expectedHp = Math.round(stats.hp * multiplier)
        expect(sameTypeZombieHpForStage(stats.hp, stageId)).toBe(expectedHp)
        if (type === 'E105' || type === 'E104' || type === 'E106' || type === 'XSG' || type === 'XSL' || /^E1(?:0[7-9]|1[0-9])$/.test(type)) { expect(stageHpOverride(type, stageId)).toBeUndefined(); continue }
        expect(stageHpOverride(type, stageId)).toEqual(stageId === 'stage1' ? undefined : { hp: expectedHp })
      }
    }
  })

  it('applies the same curve to Matilda dynamic HP without changing the non-zombie doge curve', () => {
    expect(sameTypeZombieHpForStage(12.5, 'stage1')).toBe(12.5)
    expect(sameTypeZombieHpForStage(12.5, 'stage2')).toBe(15)
    expect(sameTypeZombieHpForStage(12.5, 'stage3')).toBe(18)
    expect(sameTypeZombieHpForStage(12.5, 'stage4')).toBe(22)
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    expect(source).toContain('sameTypeZombieHpForStage(matildaHpFromWeapons(store.weapons), cache.id)')
    // 2026-08-24 사용자 지시로 돌진 속도를 절반으로 낮췄다(2.8 → 1.4).
    // 소스 문자열 단언이라 "값이 이 자리에 있다"까지만 보증한다 — 실제 이동은 프레임 검증이 아니다.
    expect(source).toContain('chargeSpeed: (player.speed / (player.moveSpeedPassiveMult ?? 1)) * 1.4,')
    expect(source).not.toContain('chargeSpeed: player.speed * 2.8,')
    expect(dogeHpForStage('stage2')).toBe(220)
    expect(dogeHpForStage('stage3')).toBe(242)
    expect(dogeHpForStage('stage4')).toBe(266)
    expect(stageHpOverride('NOPE', 'stage2')).toBeUndefined()
  })
})

describe('jarmob expected total keeps density separate from the user HP curve', () => {
  // 앵커 기준값이 4494 → 4597로 바뀐 이유: 30초 격자 8표본 모델을 폐기하고 지속시간 가중 모델로
  // 교체했다(격자는 stage1 240초 중 표본에 안 걸리는 구간을 통째로 빠뜨렸다).
  // stage1은 프론트로드가 없고 런타임 버스트도 보스뿐이라 앵커 = 웨이브+중간보강 지속시간 가중 부하다.
  it('anchors stage1 base expected jarmob HP in the abb28 10% E02/E03-reduced range', () => {
    const anchor = stageExpectedBaseJarmobHp('stage1')
    expect(anchor).toBeGreaterThanOrEqual(4350)
    expect(anchor).toBeLessThanOrEqual(4500)
  })

  it('uses the current expected-value modifier composition without using total HP to set individual HP', () => {
    for (const stageId of ['stage1', 'stage2', 'stage3', 'stage4']) {
      const hpMultiplier = STAGE_JARMOB_HP_MULTIPLIER[stageId] ?? 1
      const densityMultiplier = STAGE_DENSITY_MULTIPLIER[stageId] ?? 1
      const expected = stageExpectedBaseJarmobHp(stageId) * densityMultiplier * hpMultiplier
        + stageBurstJarmobBaseHp(stageId) * hpMultiplier
        + stageRunCrewFixedHp(stageId)
        + stage2GuardChaseFixedHp(stageId)
      expect(stageExpectedJarmobHp(stageId)).toBeCloseTo(expected, 10)
    }
  })

  // 보스 창(150s)은 150~192 phase가 통째로 덮는다.
  // 이 구간은 bossPressure로 E04 발사까지 막히므로 잡몹 부하를 깎으면 보스전이 가장 헐거워진다.
  it('never lets the stage2 boss window phase fall below its pre-rebalance load', () => {
    const bossPhase = getWavePhasesForStage('stage2').find((phase) => phase.start === 150)
    const perSpawn = Object.entries(bossPhase.weights)
      .reduce((sum, [type, weight]) => sum + weight * ENEMY_STATS[type].hp, 0)
    // abb28 10% E02 감소 적용 후: target 29(웨이브 15마리) x 104.83 = 1572.4
    expect(waveSizeForPhase(bossPhase) * perSpawn).toBeGreaterThanOrEqual(1572.4)
  })

  it('keeps the fixed HP curve separate from the existing density calculation', () => {
    expect(STAGE_JARMOB_HP_MULTIPLIER).toEqual({ stage2: 1.2, stage3: 1.44, stage4: 1.728, stage5: 1.2 ** 4 })
    // 2026-08-17 1.3배 사다리 재설계로 이 파생값이 움직였다. 원인은 명확하다:
    // 밀도 솔버는 (웨이브 base × m² + 버스트 잡몹 base × m + 크루 확정 HP = 앵커 × factor)를 풀어 m을 낸다.
    // 스2 버스트 잡몹 base가 크게 줄자 같은 factor를 맞추려고 웨이브 몫 m이 커졌고(0.64 → 0.92),
    // 스4는 버스트가 늘어 반대로 줄었다.
    // ⚠ 이 값은 게임플레이에 영향이 없다 — 랜덤 웨이브는 런타임에 발화하지 않고(SCHEDULE_WAVE 부재),
    //   실제 스폰은 전부 버스트 표 / 마틸다 / 오버타임 3경로에서만 나온다. 여기서는 파생식이
    //   조용히 NaN이 되거나 0으로 붕괴하지 않는다는 것만 못박는다.
    // 2026-08-19 개정: 스3에서 버스트 잡몹 base 562(110초 E06×1 + 72초 차저 1)를 빼 25초 반복 보강을
    // 상쇄했더니 스3 m이 1.1098 → 1.1460으로 올랐다. 스4는 E04 26→12 회수분을 근접 편성으로 되돌려
    // base 총량이 거의 그대로라 m도 거의 안 움직였다(1.19379 → 1.19396).
    // 2026-11-16 좀비 배치 총검토(배치만 옮김 — 버스트 잡몹 base가 스2 +60·스3 +40·스4 +10, 스5 행 재배치)로 다시 풀린 값.
    // 2026-12-12 스4~8 난이도 재조정: 스4 버스트 잡몹 base 3,238 → 3,186(E01 +72, E04 −4, 184초 E06×2 → E02×2)로 1.19310 → 1.19761.
    expect(STAGE_DENSITY_MULTIPLIER).toEqual({
      stage2: 0.8731323303525842,
      stage3: 1.2015224983072685,
      stage4: 1.1976068211919473,
      // 2026-11-08 Stage 5 교무실: _STAGE_BLEND_IDS에 들어와 분석용 밀도 배율이 생겼다(factor 1.1^5).
      stage5: 1.3106328609614584,
    })
    for (const stageId of ['stage2', 'stage3', 'stage4', 'stage5']) {
      expect(STAGE_DENSITY_MULTIPLIER[stageId]).toBeGreaterThan(0)
      expect(STAGE_DENSITY_MULTIPLIER[stageId]).not.toBe(STAGE_JARMOB_HP_MULTIPLIER[stageId])
    }
    expect(STAGE_DENSITY_MULTIPLIER.stage1).toBeUndefined()
  })
})

describe('stage 3 total-war wiring', () => {
  it('runs the stage3 total-war timeline with early-introduced E04/E05/E06', () => {
    const phases = getWavePhasesForStage('stage3')
    expect(phases).toHaveLength(12)
    expect(phases.find((p) => p.weights.E04).start).toBe(34)
    expect(phases.find((p) => p.weights.E05).start).toBe(52)
    expect(phases.find((p) => p.weights.E06).start).toBe(108)
  })

  it('revives formation bursts at runtime for stage3 (unlike stage1/stage2 boss-only)', () => {
    const runtime = getBurstEventsForStage('stage3')
    // 형태 버스트가 데이터에 존재하고 런타임 목록에도 남는다(스폰 엔진이 formation 분기 처리).
    expect(runtime.some((e) => e.formation)).toBe(true)
    // 체육교사 B03 단일 보스(150). 스1/스2 보스는 등장하지 않는다.
    const bosses = runtime.filter((e) => e.type === 'B01' || e.type === 'B02' || e.type === 'B03')
    expect(bosses).toEqual([{ sec: 150, type: 'B03', count: 1 }])
  })
})

describe('dancing doge event monster', () => {
  it('spawns once at the 60s mark for every stage', () => {
    expect(DOGE_SPAWN_SEC).toBe(60)
    // 60초 이전엔 스폰하지 않는다.
    expect(shouldSpawnDoge(59.9, false)).toBe(false)
    // 60초 도달 시 스폰(스테이지 무관 — 순수 시간 게이트).
    expect(shouldSpawnDoge(60, false)).toBe(true)
    expect(shouldSpawnDoge(75, false)).toBe(true)
    // 이미 스폰됐으면 재스폰하지 않는다(1회성).
    expect(shouldSpawnDoge(120, true)).toBe(false)
  })

  it('spawns at the stage center (0,0)', () => {
    expect(DOGE_SPAWN_POS[0]).toBe(0)
    expect(DOGE_SPAWN_POS[2]).toBe(0)
  })

  it('sizes the doge to twice the player world height', () => {
    // DOGE_SCALE × doge raw height(1.5) = 주인공 월드 키의 2배.
    expect(DOGE_SCALE * 1.5).toBeCloseTo(2 * PLAYER_MESH_WORLD_HEIGHT, 2)
  })

  it('follows the ascending +10% per-stage HP curve (base 200; x1.0 / x1.10 / x1.21 / x1.331)', () => {
    expect(DOGE_BASE_HP).toBe(200)
    expect(dogeHpForStage('stage1')).toBe(200)
    expect(dogeHpForStage('stage2')).toBe(Math.round(200 * 1.10))   // 220
    expect(dogeHpForStage('stage3')).toBe(Math.round(200 * 1.21))   // 242
    expect(dogeHpForStage('stage4')).toBe(Math.round(200 * 1.331))  // 266
    // 도지 HP는 60초 시점 이벤트 보너스몹 답게 기본값은 거대좀비 E06(320)보다 낮다.
    expect(DOGE_BASE_HP).toBeLessThan(ENEMY_STATS.E06.hp)
  })

  it('applies the cumulative 1.2x zombie HP multiplier (1.0/1.2/1.44/1.728) and keeps stage4 kitchen-specific wave shape', () => {
    // 모든 정적 좀비의 개별 HP는 스테이지마다 직전 ×1.2다(B01 base 1150로 반올림 오차 없이 검증).
    const base = ENEMY_STATS.B01.hp
    const ratio = (s) => (stageHpOverride('B01', s)?.hp ?? base) / base
    expect(ratio('stage1')).toBeCloseTo(1.0, 2)
    expect(ratio('stage2')).toBeCloseTo(1.2, 2)
    expect(ratio('stage3')).toBeCloseTo(1.44, 2)
    expect(ratio('stage4')).toBeCloseTo(1.728, 2)
    expect(ratio('stage2') / ratio('stage1')).toBeCloseTo(1.2, 2)
    expect(ratio('stage3') / ratio('stage2')).toBeCloseTo(1.2, 2)
    expect(ratio('stage4') / ratio('stage3')).toBeCloseTo(1.2, 2)
    // stage4 급식실 특유 형태 유지(조기·고비중 E04, 좁은 맵 저target, B04 단일 보스).
    expect(STAGE4_WAVE_PHASES.some((phase) => (phase.weights.E04 ?? 0) >= 0.2)).toBe(true)
    expect(STAGE4_WAVE_PHASES.some((phase) => phase.target < 20)).toBe(true)
    expect(getBurstEventsForStage('stage4').some((event) => event.type === 'B04')).toBe(true)
  })

  it('scatters a jackpot of gold coins around the opened chest, more than a boss drop', () => {
    // 잭팟 규모: 보스 골드 드랍(5)보다 확실히 많다.
    expect(DOGE_COIN_COUNT).toBe(12)
    expect(DOGE_COIN_COUNT).toBeGreaterThan(5)

    const center = [5, 0, -3]
    const positions = dogeTreasureCoinPositions(center, DOGE_COIN_COUNT, () => 0.5)
    expect(positions).toHaveLength(DOGE_COIN_COUNT)
    // 모든 코인은 상자 중심 주변 좁은 반경(<=1.5) 안에 흩어진다.
    positions.forEach(([x, , z]) => {
      const r = Math.hypot(x - center[0], z - center[2])
      expect(r).toBeGreaterThan(0)
      expect(r).toBeLessThanOrEqual(1.5)
    })
    // 좌표가 서로 달라야 GoldCoin이 좌표 시드로 사방으로 튄다(뭉침 방지).
    const distinct = new Set(positions.map(([x, , z]) => `${x.toFixed(3)},${z.toFixed(3)}`))
    expect(distinct.size).toBe(DOGE_COIN_COUNT)
  })

  it('opens the dropped chest 1.5 seconds after it lands', () => {
    expect(CHEST_OPEN_DELAY_MS).toBe(1500)
  })

  it('models the dropped chest after the brown wood and gray metal reference', () => {
    const source = readFileSync(new URL('./TreasureChest.jsx', import.meta.url), 'utf8')
    expect(source).toContain('const CHEST_METAL = 0x7f8790')
    expect(source).toContain('const CHEST_METAL_DARK = 0x555c64')
    expect(source).toContain('const CHEST_WOOD_LIGHT = 0xa6733b')
    expect(source).toContain('3단 박스로 둥근 아치형 보물상자 실루엣')
    expect(source).toContain('잠금판 + 열쇠구멍')
    expect(source).toContain('리벳')
    expect(source).toContain("emitSfx({ id: 'chestOpen'")
    expect(source).not.toContain('CHEST_GOLD')
  })

  it('wires the doge event, chest drop, and coin jackpot into the spawn frame loop', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    // 60초 스폰 게이트가 프레임 루프에 배선돼 있다.
    expect(source).toContain('shouldSpawnDoge(spawnSec, dogeSpawnedRef.current)')
    expect(source).toContain('spawnDoge()')
    // 처치 → 상자, 상자 오픈 → 코인 산포 체인.
    expect(source).toContain("emitSfx({ id: 'chestDrop'")
    expect(source).toContain('setChests((prev) => [...prev, { id: ++_chestId, pos }])')
    expect(source).toContain('for (const coinPos of dogeTreasureCoinPositions(pos)) dropGoldCoin(coinPos)')
    // 오픈 순간 상자를 목록에서 빼면 "퍽" 버스트가 렌더되지 않는다 — 상자는 버스트 뒤 스스로 사라진다.
    expect(source).not.toContain('setChests((prev) => prev.filter((c) => c.id !== chestId))')
    // 도지/상자 개체를 렌더한다.
    expect(source).toContain('<DancingDogeEvent')
    expect(source).toContain('<TreasureChest')
    // 황금고블린 도주 배선: 스폰 시 도주 방향/경계 전달, 경계 이탈 시 보상 없이 제거.
    expect(source).toContain('dogeEscapeDirection(DOGE_SPAWN_POS, bounds)')
    expect(source).toContain('escapeDir={d.dir} bounds={d.bounds}')
    expect(source).toContain('onEscape={onDogeEscape}')
  })
})

describe('enemy spawn placement', () => {
  it('resamples hallway spawns instead of clamping a crowd onto one boundary line', () => {
    playerPos.x = 0
    playerPos.z = 0
    const rolls = [0.25, 1, 0, 1]
    const random = () => rolls.shift() ?? 0

    const pos = randomSpawnPos('E01', { halfX: 6, halfZ: 48 }, [], random)

    expect(pos[0]).toBeCloseTo(0)
    expect(pos[2]).toBeCloseTo(6.5)
  })

  it('rejects a third spawn point that would extend a straight line', () => {
    playerPos.x = 0
    playerPos.z = 0
    const taken = [
      [0, 0.24, 7],
      [0, 0.24, 13],
    ]
    const rolls = [0, 0.5, 0.125, 0.5]
    const random = () => rolls.shift() ?? 0

    const pos = randomSpawnPos('E01', { halfX: 10, halfZ: 48 }, taken, random)

    expect(pos[0]).not.toBeCloseTo(0)
  })

  it('does not use a straight-line fallback when every ring candidate repeats the same line', () => {
    playerPos.x = 0
    playerPos.z = 0
    const taken = [
      [0, 0.24, 7],
      [0, 0.24, 13],
    ]
    const random = () => 0

    const pos = randomSpawnPos('E01', { halfX: 10, halfZ: 48 }, taken, random)

    expect(pos[0]).not.toBeCloseTo(0)
  })

  it('큰 배치에서도 형태선 검사가 산출을 상한시키지 않는다 (36/45 요청 대부분 전달)', () => {
    // 회귀 방지: formsSpawnLine이 taken 전체를 검사하던 시절 이 루프는 배치 크기와 무관하게
    // ~14마리에서 포화했다(스2 프론트로드 36/45마리가 통째로 폐기됨).
    playerPos.x = 0
    playerPos.z = 0
    const deliverCount = (requested) => {
      let seed = 1
      const random = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
      const taken = []
      for (let i = 0; i < requested; i += 1) {
        const pos = randomSpawnPos('E01', { halfX: 7.5, halfZ: 19.2 }, taken, random)  // stage2 복도
        if (pos) taken.push(pos)
      }
      return taken.length
    }

    expect(deliverCount(36)).toBeGreaterThanOrEqual(34)
    expect(deliverCount(45)).toBeGreaterThanOrEqual(43)
  })

  it('type별 반경으로 obstacle 스폰을 거절하고 안전 후보가 없으면 null을 반환한다', () => {
    playerPos.x = 0
    playerPos.z = 0
    const obstacle = [{ x: 0, z: 6.5, halfX: 0.1, halfZ: 0.1 }]
    const pos = randomSpawnPos('E06', { halfX: 10, halfZ: 48 }, [], () => 0.25, obstacle)
    expect(enemySpawnRadius('E06')).toBeCloseTo(0.28 * 1.6 * (4 / 3), 6)
    expect(enemySpawnRadius('B01', 3)).toBeCloseTo(0.28 * 3 * (4 / 3), 6)
    const matilda = randomSpawnPos('B01', { halfX: 10, halfZ: 48 }, [], () => 0.25, [], 3)
    expect(matilda[1]).toBeCloseTo(0.24 * 3 * (4 / 3), 6)
    expect(pos).not.toBeNull()
    expect(spawnOverlapsObstacle(pos[0], pos[2], 'E06', obstacle)).toBe(false)
    const blocked = [{ x: 0, z: 0, halfX: 100, halfZ: 100 }]
    expect(randomSpawnPos('E01', { halfX: 10, halfZ: 48 }, [], () => 0, blocked)).toBeNull()
  })
})

describe('formation spawns', () => {
  const bounds = { halfX: 7.5, halfZ: 19.2 }  // stage2 복도
  const player = { x: 0, z: 0 }
  const SPAWN_INSET = 1.5
  const inBounds = (pos) =>
    Math.abs(pos[0]) <= bounds.halfX - SPAWN_INSET + 1e-6 &&
    Math.abs(pos[2]) <= bounds.halfZ - SPAWN_INSET + 1e-6

  it('returns exactly count positions inside spawn bounds for every formation', () => {
    for (const formation of ['swarm', 'ring', 'pincer', 'column', 'gauntlet']) {
      const positions = formationSpawnPositions(formation, 6, bounds, player, () => 0.5)
      expect(positions).toHaveLength(6)
      positions.forEach((pos) => expect(inBounds(pos)).toBe(true))
    }
  })

  it('spawns a swarm at the corridor end far from the player', () => {
    const near = formationSpawnPositions('swarm', 4, bounds, { x: 0, z: 15 }, () => 0)
    near.forEach((pos) => expect(pos[2]).toBeLessThan(0))  // 플레이어가 +Z 근처면 -Z 끝에서 등장
  })

  it('stacks a column into multiple Z rows so it reads as a marching block', () => {
    const positions = formationSpawnPositions('column', 9, bounds, player, () => 0.5)
    const distinctRows = new Set(positions.map((pos) => Math.round(pos[2] * 100) / 100))
    expect(distinctRows.size).toBeGreaterThanOrEqual(2)  // 여러 Z-행 = 밀집 블록
    // 블록 폭은 벽까지 꽉 채우지 않는다(swarm의 느슨한 한 줄과 구분).
    const maxAbsX = Math.max(...positions.map((pos) => Math.abs(pos[0])))
    expect(maxAbsX).toBeLessThan(bounds.halfX - SPAWN_INSET)
  })

  it('lines a gauntlet along both walls with a runnable gap down the middle', () => {
    const positions = formationSpawnPositions('gauntlet', 8, bounds, player, () => 0.5)
    const left = positions.filter((pos) => pos[0] < 0)
    const right = positions.filter((pos) => pos[0] > 0)
    expect(left.length).toBeGreaterThan(0)
    expect(right.length).toBeGreaterThan(0)
    // 두 줄 모두 벽 쪽(큰 |x|)에 붙어 가운데가 비어야 한다.
    positions.forEach((pos) => expect(Math.abs(pos[0])).toBeGreaterThan(bounds.halfX - SPAWN_INSET - 1.5))
  })

  it('does not telegraph retired formation bursts', () => {
    expect(STAGE2_SPAWN_TELEGRAPHS).toEqual([])
    expect(burstsForStage('stage2').some((evt) => evt.formation)).toBe(true)
  })

  it('creates the stage3 run zombie crew followers as a narrow two-lane trailing formation behind one leader', () => {
    const stage3Arena = { halfX: 18, halfZ: 18 }
    const entries = createRunZombieCrewEntries(stage3Arena, () => 0.5)
    const leader = entries[0]
    const dirLength = Math.hypot(RUN_ZOMBIE_CREW_DIR.x, RUN_ZOMBIE_CREW_DIR.z)
    const forward = { x: RUN_ZOMBIE_CREW_DIR.x / dirLength, z: RUN_ZOMBIE_CREW_DIR.z / dirLength }
    const right = { x: -forward.z, z: forward.x }

    expect(entries).toHaveLength(RUN_ZOMBIE_CREW_SIZE)
    expect(entries[0]).toMatchObject({ type: 'RZL', runCrewRole: 'leader', runCrewDir: RUN_ZOMBIE_CREW_DIR })
    expect(entries.slice(1).every((entry) => entry.type === 'RZC' && entry.runCrewRole === 'crew')).toBe(true)
    const localFollowers = entries.slice(1).map((entry) => {
      const dx = entry.pos[0] - leader.pos[0]
      const dz = entry.pos[2] - leader.pos[2]
      return {
        behind: -(dx * forward.x + dz * forward.z),
        side: dx * right.x + dz * right.z,
      }
    })
    const rows = [...new Set(localFollowers.map(({ behind }) => behind.toFixed(6)))].map((behind) =>
      localFollowers.filter((follower) => follower.behind.toFixed(6) === behind),
    )

    expect(localFollowers.every(({ behind }) => behind >= 1.2)).toBe(true)
    expect(rows).toHaveLength(6)
    expect(rows.every((row) => row.length === 2)).toBe(true)
    expect(localFollowers.map(({ behind, side }) => `${behind.toFixed(6)}:${side.toFixed(6)}`)).toHaveLength(new Set(localFollowers.map(({ behind, side }) => `${behind.toFixed(6)}:${side.toFixed(6)}`)).size)
    const sides = localFollowers.map(({ side }) => side).sort((a, b) => a - b)
    const expectedSides = [-0.42, -0.42, -0.42, -0.42, -0.42, -0.42, 0.42, 0.42, 0.42, 0.42, 0.42, 0.42]
    expect(sides).toHaveLength(expectedSides.length)
    sides.forEach((side, index) => expect(side).toBeCloseTo(expectedSides[index], 6))
    expect(Math.max(...sides.map(Math.abs))).toBeLessThan(0.5)
    for (let rowIndex = 1; rowIndex < rows.length; rowIndex += 1) {
      expect(rows[rowIndex][0].behind - rows[rowIndex - 1][0].behind).toBeCloseTo(0.92, 6)
    }
  })

  it('sends the run zombie crew straight down the screen from just above the top edge of the view', () => {
    // Stage 3 arena (halfX 7.5, halfZ 19.2), player mid-map, phone-portrait-like view.
    const arena = { halfX: 7.5, halfZ: 19.2 }
    const view = { minX: -4.2, maxX: 4.2, minZ: -12.4, maxZ: 7.2 }
    const entries = createRunZombieCrewEntries(arena, () => 0.5, [], { x: 1, z: 0 }, view)
    const leader = entries[0]

    expect(RUN_ZOMBIE_CREW_DIR).toEqual({ x: 0, z: 1 })
    expect(entries).toHaveLength(RUN_ZOMBIE_CREW_SIZE)
    // random 0.5 → lane offset 0: the leader runs down the player's column, just above the top edge.
    expect(leader.pos[0]).toBeCloseTo(1, 6)
    expect(leader.pos[2]).toBeLessThan(view.minZ)
    expect(leader.pos[2]).toBeGreaterThan(view.minZ - 2)
    // Followers trail above (further -z) the leader and every body stays inside the runner despawn window.
    entries.slice(1).forEach((entry) => {
      expect(entry.pos[2]).toBeLessThan(leader.pos[2])
      expect(Math.abs(entry.pos[0] - leader.pos[0])).toBeLessThan(0.5)
    })
    entries.forEach((entry) => expect(Math.abs(entry.pos[2])).toBeLessThan(arena.halfZ + 6))
  })

  it('clears every Stage 3 run crew body within 60 s instead of sticking on the center-line hoops (player standing at x=0, near top and bottom)', () => {
    const arena = getStageBounds('stage3')
    const obstacles = getStageObjectSightObstacles('stage3')
    // The crew lane at x=0 must actually cross a prop, or this test proves nothing about pass-through.
    expect(obstacles.some((o) => Math.abs(o.x) <= o.halfX + 0.5)).toBe(true)
    const reach = getGameplayGroundReach(30, 0.46)
    for (const playerZ of [-15, 15]) {
      const focusZ = clampGameplayCameraFocus(playerZ, reach.reachUp, reach.reachDown, arena.halfZ)
      const view = { minX: -reach.reachSideFar, maxX: reach.reachSideFar, minZ: focusZ - reach.reachUp, maxZ: focusZ + reach.reachDown }
      const pool = createEnemyEntityPool()
      const runtime = createEnemySimulationRuntime()
      const entries = createRunZombieCrewEntries(arena, () => 0.5, obstacles, { x: 0, z: playerZ }, view)
      expect(entries).toHaveLength(RUN_ZOMBIE_CREW_SIZE)
      for (const entry of entries) {
        pool.spawn({ type: entry.type, x: entry.pos[0], y: 0, z: entry.pos[2], hp: 100000, maxHp: 100000, visualScale: 1,
          spawnTimer: 300, runDirX: entry.runCrewDir.x, runDirZ: entry.runCrewDir.z })
      }
      const ctx = { delta: 1 / 60, playerX: 0, playerZ, halfX: arena.halfX, halfZ: arena.halfZ, elapsedSec: 72, obstacles, obstacleCount: obstacles.length }
      for (let frame = 0; frame < 60 * 60; frame += 1) runtime.step(pool, ctx)
      let crewLeft = 0
      for (let index = 0; index < MAX_ENEMIES; index += 1) {
        if (pool.active[index] && (pool.type[index] === 7 || pool.type[index] === 8)) crewLeft += 1
      }
      expect(crewLeft).toBe(0)
    }
  })

  it('keeps the run zombie crew inside the despawn window and the map lanes when the view is pinned to the map top', () => {
    const arena = { halfX: 7.5, halfZ: 19.2 }
    const view = { minX: -4.2, maxX: 4.2, minZ: -19.2, maxZ: 0.4 }
    const entries = createRunZombieCrewEntries(arena, () => 0.999, [], { x: 7, z: -15 }, view)
    entries.forEach((entry) => {
      expect(Math.abs(entry.pos[2])).toBeLessThan(arena.halfZ + 6)
      expect(Math.abs(entry.pos[0])).toBeLessThanOrEqual(arena.halfX)
    })
  })

  it('creates the Stage 2 guard chase as one fugitive ahead of six guards for every map edge', () => {
    const stage2Arena = { halfX: 12, halfZ: 16 }
    for (let edge = 0; edge < 4; edge += 1) {
      const entries = createStage2GuardChaseEntries(stage2Arena, (() => {
        const values = [edge / 4 + 0.01, 0.2, 0.8]
        let index = 0
        return () => values[index++]
      })())
      expect(entries).toHaveLength(STAGE2_GUARD_CHASE_SIZE)
      expect(entries[0]).toMatchObject({ type: 'RZT', runCrewRole: 'fugitive' })
      expect(entries.slice(1).every((entry) => entry.type === 'RZG' && entry.runCrewRole === 'guard')).toBe(true)
      const dir = entries[0].runCrewDir
      expect(Math.hypot(dir.x, dir.z)).toBeCloseTo(1, 6)
      for (const guard of entries.slice(1)) {
        expect(guard.runCrewDir).toEqual(dir)
        const behind = (entries[0].pos[0] - guard.pos[0]) * dir.x + (entries[0].pos[2] - guard.pos[2]) * dir.z
        expect(behind).toBeGreaterThan(0)
      }
    }
  })

  it('keeps Stage 2 guard chase speed while doubling fugitive scale and raising its HP fivefold', () => {
    expect(ENEMY_STATS.RZT).toMatchObject({ hp: 140, speed: 1.4025, damage: 6, scale: 1.76, contactDist: 0.22 })
    expect(ENEMY_STATS.RZG).toMatchObject({ hp: 48, speed: 1.3475, damage: 9 })
    expect(STAGE2_GUARD_CHASE_SIZE).toBe(7)
    expect(ENEMY_STATS.RZL.speed).toBe(1.48225)
    expect(ENEMY_STATS.RZC.speed).toBe(1.3189)
  })

  it('blows the coach whistle once per run-zombie crew burst (crew-level, not per entity)', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    expect(source).toMatch(/RUN_ZOMBIE_CREW_FORMATION\)\s*\{\s*emitSfx\(\{ id: 'rzlWhistle', volume: 0\.5 \}\)/)
  })

  it('keeps the run zombie crew on its dedicated spawn layer before general formation spawning', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    const runCrewBranch = source.indexOf('evt.formation === RUN_ZOMBIE_CREW_FORMATION')
    const runCrewFactory = source.indexOf('createRunZombieCrewEntries(cache.bounds, Math.random, cache.obstacles, { x: playerPos.x, z: playerPos.z }, screenBounds)')
    const runCrewReturn = source.indexOf('return', runCrewFactory)
    const generalFormation = source.indexOf('formationSpawnPositions(evt.formation', runCrewReturn)
    expect(runCrewBranch).toBeGreaterThan(-1)
    expect(runCrewFactory).toBeGreaterThan(runCrewBranch)
    expect(runCrewReturn).toBeGreaterThan(runCrewFactory)
    expect(generalFormation).toBeGreaterThan(runCrewReturn)
  })
})

describe('XP textbook drops', () => {
  it('drops a textbook for normal enemies when the 30 percent roll succeeds', () => {
    expect(TEXTBOOK_DROP_RATE).toBe(0.3)
    expect(shouldDropTextbook({ xp: 6, type: 'E01' }, 0.29)).toBe(true)
  })

  it('does not drop a textbook for normal enemies when the roll misses', () => {
    expect(shouldDropTextbook({ xp: 6, type: 'E01' }, 0.3)).toBe(false)
  })

  it('does not drop random textbooks for zero-XP enemies', () => {
    expect(shouldDropTextbook({ xp: 0, type: 'B01' }, 0)).toBe(false)
  })

  // 2026-08-24 사용자 지시: 초반 2분은 교과서 드랍이 2배다.
  it('doubles the rate before the two minute mark and restores it after', () => {
    expect(TEXTBOOK_EARLY_BOOST_UNTIL_SEC).toBe(120)
    expect(getTextbookDropRate(0)).toBeCloseTo(0.6)
    expect(getTextbookDropRate(119.9)).toBeCloseTo(0.6)
    // 경계는 배타적이다 — 정확히 120초부터 평소 확률로 돌아온다.
    expect(getTextbookDropRate(120)).toBeCloseTo(0.3)
    expect(getTextbookDropRate(240)).toBeCloseTo(0.3)
  })

  it('lets a roll that misses the base rate still drop inside the boost window', () => {
    // 0.45는 평소라면 빗나가는 값인데, 부스트 구간에서는 맞는다. 이 한 줄이 부스트의 전부다.
    expect(shouldDropTextbook({ xp: 6, type: 'E01' }, 0.45, 60)).toBe(true)
    expect(shouldDropTextbook({ xp: 6, type: 'E01' }, 0.45, 180)).toBe(false)
  })

  it('keeps the boost from ever exceeding a certain drop', () => {
    // 배수를 올리다 1.0을 넘겨도 확률이 1을 넘지 않아야 roll 비교가 깨지지 않는다.
    expect(getTextbookDropRate(0)).toBeLessThanOrEqual(1)
  })

  it('falls back to the base rate when no elapsed time is supplied', () => {
    // 호출부가 시간을 안 넘기면 부스트가 조용히 켜지면 안 된다 — 기본은 평소 확률이다.
    expect(getTextbookDropRate()).toBeCloseTo(0.3)
    expect(shouldDropTextbook({ xp: 6, type: 'E01' }, 0.45)).toBe(false)
  })
})

describe('enemy death visuals', () => {
  it('routes every zombie type through the same random collapse effect', () => {
    const types = Object.keys(ENEMY_STATS)

    types.forEach((type, index) => {
      const entry = createDeathCollapseEntry(index + 1, {
        type,
        pos: [index, 0.2, index + 2],
        visualScale: 0.5 + index * 0.1,
        intensity: index % 2 === 0 ? 'strong' : 'weak',
        deathStyleMix: 'slump',
      })

      expect(entry).toMatchObject({
        id: index + 1,
        type,
        position: [index, 0.2, index + 2],
        visualScale: 0.5 + index * 0.1,
        intensity: index % 2 === 0 ? 'strong' : 'weak',
      })
      expect(entry).not.toHaveProperty('deathStyleMix')
    })
  })

  it('passes through a forced shatter style for explosive weapon kills', () => {
    const entry = createDeathCollapseEntry(99, {
      type: 'E01',
      pos: [1, 0.2, 2],
      visualScale: 0.5,
      intensity: 'strong',
      styleOverride: 'shatter5',
    })

    expect(entry.styleOverride).toBe('shatter5')
  })
})

describe('enemy spawn audio ownership', () => {
  it('lets Enemy own Matilda and boss spawn sounds so each spawn plays once', () => {
    const enemiesSource = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    const enemySource = readFileSync(new URL('./Enemy.jsx', import.meta.url), 'utf8')

    expect(enemiesSource).not.toContain("emitSfx({ id: 'matildaSpawn' })")
    expect(enemiesSource).not.toContain("emitSfx({ id: 'bossSpawn' })")
    expect(enemySource).toContain('emitEnemySpawnSfx(type, isMatilda)')
  })
})

describe('pooled standard enemy runtime wiring', () => {
  it('routes a pooled hit spark to the body while keeping its damage number above the head', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    const hitHandlerStart = source.indexOf('pooledHitBridgeRef.current =')
    const hitHandlerEnd = source.indexOf('\n\n  useEffect(() => {', hitHandlerStart)
    const hitHandler = source.slice(hitHandlerStart, hitHandlerEnd)
    const flushStart = source.indexOf('while (queue.hitQueue.drainInto(queue.hitScratch))')
    const flushEnd = source.indexOf('\n      while (queue.deathCount > 0)', flushStart)
    const hitFlush = source.slice(flushStart, flushEnd)

    // 풀 적도 특수 Enemy와 같은 높이 계약을 지킨다: spark=몸통(0.42), 숫자=머리 위(0.95).
    expect(hitHandler).toMatch(/enqueuePooledHit\(\s*x,\s*0\.42\s*\*\s*enemyPool\.visualScale\[index\],\s*0\.95\s*\*\s*enemyPool\.visualScale\[index\]/)
    // flush 단계에서는 두 높이 채널을 각각 소비해야 하며, 예전 단일 hit.y 재사용은 금지한다.
    expect(hitFlush).toContain('hit.critical')
    expect(hitFlush).toMatch(/createEnemyCriticalHitBurstEvent\(\{\s*x:\s*hit\.x,\s*y:\s*Math\.max\(0\.46,\s*hit\.(?:sparkY|bodyY)\s*\+\s*0\.1\),\s*z:\s*hit\.z\s*\}\)/)
    expect(hitFlush).toMatch(/createEnemyHitSparkEvent\(\{\s*x:\s*hit\.x,\s*y:\s*Math\.max\(0\.34,\s*hit\.(?:sparkY|bodyY)\),\s*z:\s*hit\.z\s*\}\)/)
    expect(hitFlush).toMatch(/emitDamageNumber\(\{\s*x:\s*hit\.x,\s*y:\s*Math\.max\(0\.8,\s*hit\.(?:damageNumberY|numberY)\)/)
  })

  it('stagger-checks obstacle sight by LOD while refreshing a new pool generation immediately', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    const frameStart = source.indexOf('usePlayingFrame((_, delta) =>')
    const frameEnd = source.indexOf('\n  return (', frameStart)
    const frame = source.slice(frameStart, frameEnd)
    expect(source).toContain('const sightGenerationRef       = useRef(new Uint16Array(MAX_ENEMIES))')
    expect(frame).toContain('shouldRefreshEnemySight(tier, index, sightFrame, sightGeneration[index], generation)')
    expect(frame).toContain('sightGeneration[index] = generation')
    expect(frame).toContain('enemySightBlocked[index] = 0')
    expect(frame).toContain('getPooledEnemyRenderTier(screenBounds')
  })

  it('runs a 3-minute churn harness with zero event drops and bounded proxy/projectile/special counts', () => {
    const result = runPooledEnemyRuntimeSoak()
    expect(result.ok).toBe(true)
    expect(result.eventDropped).toBe(0)
    expect(result.hitDropped).toBe(0)
    expect(result.active).toBeLessThanOrEqual(MAX_ENEMIES)
    expect(result.liveProxy).toBe(result.active)
    expect(result.projectiles).toBeLessThanOrEqual(32)
    expect(result.enemyBodies).toBeLessThanOrEqual(3)
    expect(result.dynamicSpecial).toBeLessThanOrEqual(3)
  })

  it('formation과 9 RZ crew는 동일 obstacle AABB와 겹치지 않는 후보만 만든다', () => {
    const obstacles = [{ x: 0, z: 0, halfX: 1.2, halfZ: 1.2 }]
    const positions = formationSpawnPositions('ring', 8, { halfX: 12, halfZ: 12 }, { x: 0, z: 0 }, () => 0.5, obstacles, 'E02')
    expect(positions).toHaveLength(8)
    positions.forEach((pos) => expect(spawnOverlapsObstacle(pos[0], pos[2], 'E02', obstacles)).toBe(false))
    const crew = createRunZombieCrewEntries({ halfX: 18, halfZ: 18 }, () => 0.5, [{ x: -17.3, z: -17.3, halfX: 1.2, halfZ: 1.2 }], { x: 0, z: 0 })
    expect(crew).toHaveLength(RUN_ZOMBIE_CREW_SIZE)
    crew.forEach((entry) => expect(spawnOverlapsObstacle(entry.pos[0], entry.pos[2], entry.type, [{ x: -17.3, z: -17.3, halfX: 1.2, halfZ: 1.2 }])).toBe(false))
  })

  it('renders only bounded special enemies through Enemy and keeps standard spawn work out of the frame callback', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    const frameStart = source.indexOf('usePlayingFrame((_, delta) =>')
    const frameEnd = source.indexOf('\n  return (', frameStart)
    const frameSource = source.slice(frameStart, frameEnd)
    expect(source).toContain('specialEnemies.map')
    expect(source).not.toContain('{enemies.map')
    expect(source).toContain('MAX_SPECIAL_ENEMIES = 3')
    expect(source).toContain('scheduleKind: new Uint8Array(64)')
    expect(source).toContain('deathType: new Uint8Array(MAX_RUNTIME_QUEUE)')
    expect(frameSource).not.toContain('buildWaveBatch(')
    expect(frameSource).not.toContain('addEnemies(')
    expect(frameSource).not.toContain('spawnDoge(')
    expect(frameSource).not.toContain('dropGoldCoin(')
  })

  it('queues explicit burst regular entries and drains at most three per RAF with stage-reset protection', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    expect(source).toContain('createPooledEnemySpawnDrainQueue()')
    expect(source).toContain('drainPooledEnemySpawnQueue(runtimeQueueRef.current.spawnDrain, cache.spawnToken, spawnPooledEnemy)')
    expect(source).toContain('resetPooledEnemySpawnDrainQueue(queue.spawnDrain)')
    expect(source).toContain("cache.gameKey !== store.gameKey")
    expect(source).toContain("useGameStore.getState().phase !== 'playing'")
    expect(source).toContain('const evt = cache.burstEvents[Math.trunc(a)]')
    expect(source).toContain('addEnemies(batch, true, cache.spawnToken)')
    expect(source).not.toContain('addEnemies(buildWaveBatch(phase, size, b, cache.bounds, cache.obstacles), true, cache.spawnToken)')
  })

  it('keeps the special Enemy frame state setters deferred and uses the fixed projectile pool', () => {
    const source = readFileSync(new URL('./Enemy.jsx', import.meta.url), 'utf8')
    const enemyStart = source.indexOf('export default function Enemy(')
    const frameStart = source.indexOf('useFrame((_, delta) =>', enemyStart)
    const frameEnd = source.indexOf('\n  if (dead.current) return null', frameStart)
    const frameSource = source.slice(frameStart, frameEnd)
    expect(frameSource).not.toContain('setHp(')
    expect(frameSource).not.toContain('setHitFlash(')
    expect(frameSource).not.toContain('setSpawnRevealed(')
    expect(frameSource).not.toContain('setAnimPhase(')
    expect(frameSource).not.toContain('setProjectiles(')
    expect(frameSource).toContain("queueVisualState('spawnRevealed', true)")
    expect(frameSource).toContain('enemyProjectilePool.spawnInto(enemyHandleScratch')
    expect(frameSource).not.toContain('resolveChefBossActiveStats(')
    expect(frameSource).not.toContain('getStageBounds(currentStageId)')
    expect(frameSource).toContain('chefActiveStats.phase2')
    expect(frameSource).toContain('stageCombatConfig.bounds')
    expect(source).not.toContain('function EnemyProjectile(')
    expect(source).not.toContain('_activeE04ProjectileIds')
  })

  it('B04만 주방 재료 kind를 순환시키고 E04는 기본 구체를 유지한다', () => {
    const source = readFileSync(new URL('./Enemy.jsx', import.meta.url), 'utf8')
    // B04 전용 순환 카운터. 프레임 난수가 아니라 발사 순서로만 재료가 바뀐다.
    expect(source).toContain('const chefProjectileKindRef = useRef(0)')
    expect(source).toContain('chefProjectileKindRef.current = 0')
    expect(source).toContain('chefIngredientKindAt(chefProjectileKindRef.current++)')
    // 같은 발사 지점에서 chefBoss가 아니면 kind 0(기본 청록 구체)을 그대로 넘긴다.
    expect(source).toContain(': ENEMY_PROJECTILE_KIND_SPHERE')
    expect(source).toContain('_fireDir.x, _fireDir.z, active.rangedDmg, active.rangedSpeed, projectileKind)')
    // 비주얼 전용 변경이다 — 데미지/속도/쿨다운 정본은 그대로여야 한다.
    expect(source).toContain('chefPhase1: { ranged: true, rangedCooldown: 2600, rangedDmg: 14, rangedSpeed: 1.6, preferDist: 5.0, minDist: 3.0 }')

    // 풀 경로(E04 전용)는 kind 인자를 붙이지 않아 기본값 0을 유지한다.
    const enemiesSource = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    expect(enemiesSource).toContain('enemyProjectilePool.spawnInto(enemyHandleScratch, runtimeEvent.x, runtimeEvent.y, runtimeEvent.z, runtimeEvent.value, runtimeEvent.aux)')
  })

  it('keeps Matilda out of the world until the shared gameplay-time dialogue grace expires', () => {
    const enemiesSource = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    const zombieMeshSource = readFileSync(new URL('./ZombieMesh.jsx', import.meta.url), 'utf8')
    const matildaMeshSource = readFileSync(new URL('./MatildaMesh.jsx', import.meta.url), 'utf8')
    const effectStart = enemiesSource.indexOf('// 마틸다 등장 대사를 읽는 동안')
    const effectEnd = enemiesSource.indexOf('\n\n  const dropTextbook', effectStart)
    const effectSource = enemiesSource.slice(effectStart, effectEnd)
    const frameStart = enemiesSource.indexOf('usePlayingFrame((_, delta) =>')
    const frameEnd = enemiesSource.indexOf('\n\n    const sec =', frameStart)
    const frameSource = enemiesSource.slice(frameStart, frameEnd)
    const schedulerStart = enemiesSource.indexOf('runtimeQueueRef.current.processScheduled = (kind, a, b) =>')
    const schedulerEnd = enemiesSource.indexOf('\n\n  // 도지 처치', schedulerStart)
    const schedulerSource = enemiesSource.slice(schedulerStart, schedulerEnd)
    const matildaBranchStart = schedulerSource.indexOf('kind === SCHEDULE_MATILDA')
    const matildaBranchEnd = schedulerSource.indexOf('} else if (kind === SCHEDULE_BURST', matildaBranchStart)
    const matildaBranch = schedulerSource.slice(matildaBranchStart, matildaBranchEnd)

    expect(enemiesSource).toContain("import { advanceMatildaEntryGrace, canSpawnMatildaEntry, cancelMatildaEntryGrace, createMatildaEntryGrace } from '../lib/matildaEntryGrace.js'")
    expect(effectSource).toContain('createMatildaEntryGrace({')
    expect(effectSource).toContain('delayMs: (matildaSec - matildaWarningSec) * 1000')
    expect(effectSource).toContain('cancelMatildaEntryGrace(entry)')
    expect(frameSource).toContain('advanceMatildaEntryGrace(matildaEntry, delta)')
    expect(frameSource).toContain('enqueueScheduled(SCHEDULE_MATILDA)')
    expect(frameSource).not.toContain('addEnemies(')
    expect(schedulerSource).toContain('kind === SCHEDULE_MATILDA')
    expect(schedulerSource).toContain('canSpawnMatildaEntry(entry, store)')
    expect(schedulerSource.indexOf('addEnemies([')).toBeGreaterThan(schedulerSource.indexOf('kind === SCHEDULE_MATILDA'))
    expect(matildaBranch).toContain("randomSpawnPos('B01'")
    expect(matildaBranch).toContain("type: 'B01'")
    expect(matildaBranch).toContain('statOverride: matildaStats')
    expect(matildaBranch).toContain('isMatilda: true')
    expect(matildaBranch).not.toContain('spawnBoss()')
    expect(isPooledEnemyType('B01')).toBe(false)
    expect(zombieMeshSource).toContain("import MatildaMesh from './MatildaMesh.jsx'")
    expect(zombieMeshSource).toContain('<MatildaMesh movementPose={animPhase !== \'stun\'} kissRig />')
    expect(matildaMeshSource).toContain("import matildaFaceTextureUrl from '../assets/character/matilda_face_texture.webp'")
  })
})

describe('ranged enemy movement', () => {
  it('keeps E04 moving sideways at preferred range instead of standing still', () => {
    const velocity = resolveRangedEnemyVelocity({
      dirX: 1,
      dirZ: 0,
      dist: ENEMY_STATS.E04.preferDist - 0.5,
      minDist: ENEMY_STATS.E04.minDist,
      preferDist: ENEMY_STATS.E04.preferDist,
      speed: ENEMY_STATS.E04.speed,
      strafeSign: 1,
    })

    expect(Math.hypot(velocity.x, velocity.z)).toBeGreaterThan(0)
  })

  it('uses one global E04 projectile budget and suppresses E04 fire for the full boss phase', () => {
    resetActiveE04ProjectileCountForTest()
    expect(getActiveE04ProjectileCount()).toBe(0)

    const source = readFileSync(new URL('./Enemy.jsx', import.meta.url), 'utf8')
    expect(source).toContain('fireArgs.activeProjectileCount = enemyProjectilePool.activeCount')
    expect(source).toContain('enemyProjectilePool.spawnInto(enemyHandleScratch')
    expect(source).toContain('stageCombatConfig.bossPressureStartSec')
    expect(source).toContain('stageCombatConfig.bossPressureEndSec')
    // 스2/스3는 보스 구간(bossWarning~escapePortal) E04 발사 억제를 유지한다.
    // 발사 하한과 bossPressure 하한은 같은 스폰 시계(e04GateSec)를 본다 — 갈리면 발사 창이
    // 공집합이 되어 E04가 한 발도 못 쏜다. 상한(탈출 포탈)만 실시간 elapsedSec이다.
    expect(source).toContain('const e04GateSec = elapsedSec + getSpawnCatchUpOffsetSec()')
    expect(source).toContain('elapsedSec >= stageCombatConfig.bossPressureStartSec && elapsedSec < stageCombatConfig.bossPressureEndSec')
    expect(source).toContain('fireArgs.elapsedSec = e04GateSec')
    // 스4는 원거리 "안전지대 소멸" 시그니처라 보스 구간에도 발사(bossPressure 미적용).
    expect(source).toContain("currentStageId === 'stage4'")
    expect(source).toContain('fireArgs.introSec = stageCombatConfig.e04IntroSec')
  })
})

describe('nextPendingSpawnSec — 스폰 캐치업 점프 폭', () => {
  const flagsFor = (events, firedIndices = []) => {
    const flags = new Uint8Array(events.length)
    for (const index of firedIndices) flags[index] = 1
    return flags
  }
  const repeatTicksFor = (events, ticks = {}) => {
    const scheduled = new Int16Array(events.length).fill(-1)
    for (const [index, tick] of Object.entries(ticks)) scheduled[Number(index)] = tick
    return scheduled
  }

  it('아직 안 터진 단발 이벤트 중 가장 이른 시각을 고른다', () => {
    const events = [{ sec: 5 }, { sec: 24 }, { sec: 40 }, { sec: 60 }]
    expect(nextPendingSpawnSec(events, flagsFor(events), repeatTicksFor(events), 10)).toBe(24)
  })

  it('이미 발화한 이벤트는 후보에서 빠진다', () => {
    const events = [{ sec: 5 }, { sec: 24 }, { sec: 40 }, { sec: 60 }]
    const flags = flagsFor(events, [0, 1, 2])
    expect(nextPendingSpawnSec(events, flags, repeatTicksFor(events), 10)).toBe(60)
  })

  it('현재 spawnSec과 같은 시각은 후보가 아니다 — 이번 프레임에 이미 터진다', () => {
    const events = [{ sec: 40 }, { sec: 60 }]
    expect(nextPendingSpawnSec(events, flagsFor(events), repeatTicksFor(events), 40)).toBe(60)
  })

  it('반복 이벤트는 마지막으로 예약된 tick의 다음 tick 시각을 후보로 낸다', () => {
    const events = [
      { sec: 25, repeatIntervalSec: 25, endExclusiveSec: 150 },
      { sec: 200 },
    ]
    // tick 1(=50초)까지 예약됐다 → 다음 후보는 tick 2 = 75초.
    expect(nextPendingSpawnSec(events, flagsFor(events), repeatTicksFor(events, { 0: 1 }), 55)).toBe(75)
  })

  it('반복 이벤트가 소진되면 그 이벤트는 후보를 내지 않는다', () => {
    const events = [
      { sec: 25, repeatIntervalSec: 25, endExclusiveSec: 150 },
      { sec: 200 },
    ]
    // tickCount = ceil((150-25)/25) = 5 → 마지막 tick 4. 그 다음 tick 5는 null.
    expect(nextPendingSpawnSec(events, flagsFor(events), repeatTicksFor(events, { 0: 4 }), 130)).toBe(200)
  })

  it('표가 소진되면 무한 반복인 오버타임 보강이 후보가 된다', () => {
    const events = [{ sec: 5 }, { sec: 216 }]
    const flags = flagsFor(events, [0, 1])
    expect(nextPendingSpawnSec(events, flags, repeatTicksFor(events), 220, 'stage1', -1))
      .toBe(getOvertimeReinforcementStartSec('stage1'))
  })

  it('오버타임 진입 후에는 다음 tick 시각을 낸다', () => {
    const events = []
    const start = getOvertimeReinforcementStartSec('stage1')
    expect(nextPendingSpawnSec(events, new Uint8Array(0), new Int16Array(0), start + 5, 'stage1', 0))
      .toBe(start + OVERTIME_REINFORCEMENT_INTERVAL_SEC)
  })

  it('단발·반복·오버타임 세 후보 중 최솟값을 고른다', () => {
    const events = [
      { sec: 25, repeatIntervalSec: 25, endExclusiveSec: 150 },  // 다음 tick 100
      { sec: 216 },                                              // 단발
    ]
    const start = getOvertimeReinforcementStartSec('stage1')
    expect(start).toBeGreaterThan(216)
    expect(nextPendingSpawnSec(events, flagsFor(events), repeatTicksFor(events, { 0: 2 }), 80, 'stage1', -1)).toBe(100)
  })

  it('남은 후보가 하나도 없으면 null이다 — 없는 스폰을 만들지 않는다', () => {
    const events = [{ sec: 5 }, { sec: 216 }]
    const flags = flagsFor(events, [0, 1])
    const start = getOvertimeReinforcementStartSec('stage1')
    // 오버타임 tick 0(=start)까지 이미 발화했고 spawnSec이 그 다음 tick도 넘었다고 가정.
    const spawnSec = start + OVERTIME_REINFORCEMENT_INTERVAL_SEC + 1
    expect(nextPendingSpawnSec(events, flags, repeatTicksFor(events), spawnSec, 'stage1', 0)).toBeNull()
  })

  it('스테이지1 실표에서 첫 프레임 후보는 5초 오프닝이다', () => {
    const events = getBurstEventsForStage('stage1')
    expect(nextPendingSpawnSec(events, flagsFor(events), repeatTicksFor(events), 0, 'stage1', -1)).toBe(5)
  })
  it('스테이지3 실표에서도 첫 빈 화면 후보는 5초 오프닝이다', () => {
    const events = getBurstEventsForStage('stage3')
    expect(nextPendingSpawnSec(events, flagsFor(events), repeatTicksFor(events), 0, 'stage3', -1)).toBe(5)
  })

  it('스테이지3에서 5초 오프닝을 지운 뒤 빈 화면이면 24/25초 후속 스케줄을 후보로 잡는다', () => {
    const events = getBurstEventsForStage('stage3')
    const flags = flagsFor(events)
    flags[events.findIndex((event) => event.sec === 5 && event.type === 'E01')] = 1
    expect(nextPendingSpawnSec(events, flags, repeatTicksFor(events), 7, 'stage3', -1)).toBe(24)
  })

  it('빈 화면 캐치업은 보스 예고 3초 앞에서 멈추지 않고 실제 보스/보강 시각까지 당긴다', () => {
    const events = [{ sec: 150, type: 'B03', count: 1 }]
    expect(nextPendingSpawnSec(events, flagsFor(events), repeatTicksFor(events), 145, 'stage3', -1)).toBe(240)
  })

})

describe('Stage 2 immediate low-density catch-up', () => {
  it.each([0, 1, 2, 3])('pulls a real Stage 2 ordinary event on the first frame with %i visible enemies', (liveEnemyCount) => {
    const events = getRuntimeSpawnEventsForStage('stage2')
    const flags = Uint8Array.from(events, (event) => event.sec <= 30 ? 1 : 0)
    const next = nextPendingSpawnSec(events, flags, new Int16Array(events.length).fill(-1), 30, 'stage2', -1)
    const state = createSpawnCatchUpState()
    expect(next).toBeGreaterThan(30)
    expect(advanceSpawnCatchUp(state, { liveEnemyCount, spawnSec: 30, nextPendingSpawnSec: next })).toBeGreaterThan(0)
    expect(30 + state.offsetSec).toBe(next)
    expect(events.some((event) => !isBossType(event.type) && event.sec === next)).toBe(true)
  })
})

describe('스폰 캐치업 배선 — 화면 3마리 이하 즉시 당겨오기', () => {
  const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
  const playingFrameBody = source.match(/usePlayingFrame\(\(_, delta\) => \{([\s\S]*?)\n  \}\)/)?.[1] ?? ''

  it('프레임 루프가 실시간 sec에서 spawnSec을 파생한다', () => {
    expect(playingFrameBody).toContain('const spawnSec = sec + catchUp.offsetSec')
    expect(playingFrameBody).toContain('advanceSpawnCatchUp(catchUp, {')
    expect(playingFrameBody).toContain('publishSpawnCatchUpOffsetSec(catchUp.offsetSec)')
  })

  it('화면에 보이는 적을 세고 생성 대기 중에는 연속 당겨오기를 막는다', () => {
    expect(playingFrameBody).toContain('const visibleEnemyCount = countVisiblePooledEnemies(enemyPool, screenBounds, playerPos.x, playerPos.z)')
    expect(playingFrameBody).toContain('+ countVisibleEnemyBodies(enemyBodies, screenBounds, playerPos.x, playerPos.z)')
    // 골드 스케줄은 좀비가 아니다 — 통짜 scheduleCount를 세면 빈 화면이 4초까지 늘어난다.
    expect(playingFrameBody).not.toContain('+ catchUpQueue.spawnDrain.count')
    // 도지도 HP를 가진 적이라 춤추는 동안 화면은 비어 있지 않다.
    expect(playingFrameBody).toContain('liveEnemyCount: visibleEnemyCount')
    expect(playingFrameBody).toContain('nextPendingSpawnSec: visibleEnemyCount <= LOW_DENSITY_ENEMY_THRESHOLD')
    expect(playingFrameBody).toContain('queuedEnemyCount: catchUpQueue.spawnDrain.count + countPendingZombieSchedules(catchUpQueue)')
  })

  it('스테이지 리셋에서 오프셋이 0으로 돌아간다', () => {
    expect(source).toContain('resetSpawnCatchUpState(spawnCatchUpRef.current)')
    expect(source).toContain('publishSpawnCatchUpOffsetSec(0)')
  })

  it('적 AI 시뮬레이션 입력과 미션 스폰 기록은 실시간 sec을 유지한다 — 런 길이 불변', () => {
    expect(playingFrameBody).toContain('context.elapsedSec = sec')
    expect(playingFrameBody).toContain('enqueueScheduled(SCHEDULE_BURST, burstIndex, sec)')
    // 보스 압박 하한은 spawnSec, 상한(탈출 포탈)은 실시간 sec.
    expect(playingFrameBody).toContain("sec >= bossSpawnSec && sec < (stageConfig.escapePortalSec ?? 210)")
  })

  it('빈 화면 캐치업으로 스케줄을 당긴 직후 플레이어가 우세하면 약한 애들을 추가로 얹는다', () => {
    const recordEmptyIndex = playingFrameBody.indexOf('if (visibleEnemyCount === 0) recordEmptyField(dominanceSwarmRef.current, sec * 1000)')
    const catchUpIndex = playingFrameBody.indexOf('advanceSpawnCatchUp(catchUp, {')
    const spawnSecIndex = playingFrameBody.indexOf('const spawnSec = sec + catchUp.offsetSec')
    const dominanceIndex = playingFrameBody.indexOf('const dominance = evaluateDominanceSwarm(dominanceSwarmRef.current, {')
    const dominanceEnqueueIndex = playingFrameBody.indexOf('enqueueScheduled(SCHEDULE_DOMINANCE_SWARM, dominance.spawnCount, dominance.dominanceScore)')
    const burstLoopIndex = playingFrameBody.indexOf('for (let burstIndex = 0; burstIndex < burstEvents.length; burstIndex += 1)')

    expect(recordEmptyIndex).toBeGreaterThanOrEqual(0)
    expect(catchUpIndex).toBeGreaterThan(recordEmptyIndex)
    expect(spawnSecIndex).toBeGreaterThan(catchUpIndex)
    expect(dominanceIndex).toBeGreaterThan(spawnSecIndex)
    expect(dominanceEnqueueIndex).toBeGreaterThan(dominanceIndex)
    // 보너스 약몹은 일반 스케줄을 대체하지 않고, 같은 프레임의 버스트 발화 전에 추가 큐로 얹힌다.
    expect(burstLoopIndex).toBeGreaterThan(dominanceEnqueueIndex)
    expect(source).toContain('const SCHEDULE_DOMINANCE_SWARM = 8')
    expect(source).toContain('createDominanceSwarmSpawnPlan({ spawnCount: count }, { stageId: cache.id }, Math.random)')
  })

  it('HUD 보스 경고가 같은 오프셋만큼 앞당겨진다', () => {
    const hud = readFileSync(new URL('./HUD.jsx', import.meta.url), 'utf8')
    expect(hud).toContain('const warningSec = tableWarningSec')
  })
})

// 2026-12-12 스4~8 재조정 WP3: 처치 교과서 값은 드롭 시점에 스테이지 보너스를 받는다(기본값만, 고정 책 제외).
describe('stage XP bonus at textbook drop time', () => {
  it('keeps Stage 1 E01 at 4 and scales Stage 4 E01 to 6 below level 10 only', () => {
    expect(getKillTextbookXp('E01', 4, 'stage1', 1)).toBe(4)
    expect(getKillTextbookXp('E01', 4, 'stage4', 1)).toBe(6)
    expect(getKillTextbookXp('E01', 4, 'stage4', 10)).toBe(4)
  })

  it('scales Stage 8 E113 fodder books to 8 at level 1', () => {
    expect(getKillTextbookXp('E113', 4, 'stage8', 1)).toBe(8)
  })

  it('never scales fixed books: chief E98 45 and boss B04 40 in Stage 4', () => {
    expect(getKillTextbookXp('E98', 10, 'stage4', 1)).toBe(45)
    expect(getKillTextbookXp('B04', 0, 'stage4', 1)).toBe(40)
    expect(getKillTextbookXp('B10', 0, 'stage5', 1)).toBe(40)
  })

  it('scales the E06 guaranteed book (own XP fallback) in Stage 4 at level 5', () => {
    expect(getKillTextbookXp('E06', 56, 'stage4', 5)).toBe(84)
  })

  it('keeps 0-XP copies at 0', () => {
    expect(getKillTextbookXp('E01', 0, 'stage8', 1)).toBe(0)
  })

  it('floors the E66 split host XP so growth-0 Stage 1-3 XP stays identical', () => {
    expect(projectileSplitHostXp(5)).toBe(2)
    expect(projectileSplitHostXp(8)).toBe(4)
  })

  it('wires both death paths and the B04/B10 cap retry through the real Enemies source', () => {
    const source = readFileSync(new URL('./Enemies.jsx', import.meta.url), 'utf8')
    expect(source).toContain('getKillTextbookXp(type, dropData.xp, dropStageId, dropLevel)')
    expect(source).toContain('value: scaleKillTextbookXp(dropData.xp, dropStageId, dropLevel)')
    expect(source).toContain('getKillTextbookXp(dropData.type, dropData.xp, store.currentStageId, dropLevel)')
    expect(source).toContain('dropTextbook(dropData.pos, scaleKillTextbookXp(dropData.xp, store.currentStageId, dropLevel))')
    expect(source).toContain('projectileSplitHostXp(slotXp)')
    expect(source).toContain("(isExpansionBoss(evt.type) || evt.type === 'B04' || evt.type === 'B10') && (!bossBatch.length || clampZombieSpawnRequest(1,totalZombieCounts())<=0)")
  })
})
