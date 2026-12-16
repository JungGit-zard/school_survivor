// 테스트 페이지 P1: 소환 요청 → Enemies.jsx 기존 경로 연결(순수 부분 lib/qaStartAtSeed.js dispatchQaSpawn)과
// 랭킹 치트 차단(T7) — 샌드박스 판이 아니면 요청·건너뛰기·빈 경기장·VillageBus 시드가 전부 아무 일도 하지 않는다.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { setQaSandboxRunActive } from './qaSandbox.js'
import { drainQaSpawns, isQaArenaEmpty, requestQaSkip, requestQaSpawn, resetQaTestBridge, setQaArenaEmpty, setQaStartSec, takeQaSkipSec, takeQaStartSec } from './qaTestBridge.js'
import { QA_FORMATION_NAMES, dispatchQaSpawn } from './qaStartAtSeed.js'

const handlers = () => ({ enemy: vi.fn(), boss: vi.fn(), formation: vi.fn(), burstRow: vi.fn(), doge: vi.fn(), lineup: vi.fn() })

afterEach(() => {
  resetQaTestBridge()
  setQaSandboxRunActive(false)
})

describe('dispatchQaSpawn — every request kind goes to its one existing path', () => {
  it('enemy: type, clamped count, placement, role and textbooks pass through', () => {
    const h = handlers()
    expect(dispatchQaSpawn({ kind: 'enemy', type: 'E90', count: 99, placement: 'ring', waveRole: 'tank', textbooks: 6 }, h)).toBe('enemy')
    expect(h.enemy).toHaveBeenCalledWith({ type: 'E90', count: 30, placement: 'ring', waveRole: 'tank', textbooks: 6 })
    dispatchQaSpawn({ kind: 'enemy', type: 'XSG' }, h)
    expect(h.enemy).toHaveBeenLastCalledWith({ type: 'XSG', count: 1, placement: 'near', waveRole: undefined, textbooks: 0 })
  })

  it('boss, formation, burstRow, doge and lineup each hit only their handler', () => {
    const cases = [
      [{ kind: 'boss', type: 'B06' }, 'boss', { type: 'B06' }],
      [{ kind: 'formation', name: 'runZombieCrew' }, 'formation', { name: 'runZombieCrew' }],
      [{ kind: 'burstRow', index: 12 }, 'burstRow', { index: 12 }],
      [{ kind: 'doge' }, 'doge', undefined],
      [{ kind: 'lineup' }, 'lineup', undefined],
    ]
    for (const [req, path, arg] of cases) {
      const h = handlers()
      expect(dispatchQaSpawn(req, h)).toBe(path)
      for (const [name, fn] of Object.entries(h)) expect(fn.mock.calls.length, `${path} -> ${name}`).toBe(name === path ? 1 : 0)
      if (arg) expect(h[path]).toHaveBeenCalledWith(arg)
    }
    expect(QA_FORMATION_NAMES).toEqual(['runZombieCrew', 'stage2GuardChase', 'santaSleigh'])
  })

  it('bad requests are dropped', () => {
    const h = handlers()
    for (const req of [null, {}, { kind: 'enemy' }, { kind: 'enemy', type: 'e01; drop' }, { kind: 'boss', type: 7 },
      { kind: 'formation', name: 'conga' }, { kind: 'burstRow', index: -1 }, { kind: 'burstRow', index: 1.5 }, { kind: 'nuke' }]) {
      expect(dispatchQaSpawn(req, h)).toBe(null)
    }
    for (const fn of Object.values(h)) expect(fn).not.toHaveBeenCalled()
  })
})

describe('bridge consumers only work inside a sandbox run (T7)', () => {
  it('outside a sandbox run nothing is queued, drained, skipped or started', () => {
    setQaSandboxRunActive(false)
    expect(requestQaSpawn({ kind: 'doge' })).toBe(false)
    expect(requestQaSkip(120)).toBe(false)
    expect(setQaStartSec(147)).toBe(false)
    expect(setQaArenaEmpty(true)).toBe(false)
    const fn = vi.fn()
    expect(drainQaSpawns(fn)).toBe(0)
    expect(fn).not.toHaveBeenCalled()
    expect(takeQaSkipSec()).toBe(0)
    expect(takeQaStartSec()).toBe(0)
    expect(isQaArenaEmpty()).toBe(false)
  })

  it('a request queued in a sandbox run is dropped if the run stops being a sandbox before the drain', () => {
    setQaSandboxRunActive(true)
    expect(requestQaSpawn({ kind: 'enemy', type: 'E01' })).toBe(true)
    setQaSandboxRunActive(false)
    const fn = vi.fn()
    expect(drainQaSpawns(fn)).toBe(0)
    expect(fn).not.toHaveBeenCalled()
  })

  it('inside a sandbox run the drain hands every request to dispatchQaSpawn once', () => {
    setQaSandboxRunActive(true)
    requestQaSpawn({ kind: 'enemy', type: 'E01', count: 5, placement: 'ring' })
    requestQaSpawn({ kind: 'formation', name: 'santaSleigh' })
    const h = handlers()
    expect(drainQaSpawns((req) => dispatchQaSpawn(req, h))).toBe(2)
    expect(h.enemy).toHaveBeenCalledTimes(1)
    expect(h.formation).toHaveBeenCalledWith({ name: 'santaSleigh' })
    expect(drainQaSpawns(() => { throw new Error('queue must be empty') })).toBe(0)
  })

  it('Enemies.jsx and VillageBus.jsx read the bridge only behind the sandbox check', () => {
    const enemies = readFileSync(new URL('../components/Enemies.jsx', import.meta.url), 'utf8')
    expect(enemies).toContain('if (isQaSandboxRunActive()) runQaFrame(stageRuntime)')
    expect(enemies).toMatch(/if \(isQaSandboxRunActive\(\)\) \{\s*const qaStartSec = takeQaStartSec\(\)/)
    // 빈 경기장은 빈 화면 채우기·우세 스웜도 끈다(웨이브 없음).
    expect(enemies).toContain('!extraSpawnPaused && !stageRuntime.qaArenaEmpty && countPendingZombieSchedules(runtimeQueue) === 0')
    expect(enemies).toContain('dominance.shouldSpawn && !stageRuntime.qaArenaEmpty')
    // 시험 몸은 기존 addEnemies·spawnBoss·enqueueScheduled 경로로만 나온다.
    const qaBlock = enemies.slice(enemies.indexOf('const seedQaClock = '), enemies.indexOf('const runQaFrame = '))
    expect(qaBlock).toContain('addEnemies(batch, true, cache.spawnToken)')
    expect(qaBlock).toContain('spawnBoss()')
    expect(qaBlock).toContain('enqueueScheduled(SCHEDULE_BURST, index,')
    expect(qaBlock).not.toMatch(/enemyPool\.spawnInto/)
    // 프레임 콜백은 요청만 꺼내고, 몸은 다음 RAF에서 만든다.
    const frameStart = enemies.indexOf('usePlayingFrame((_, delta) =>')
    const frame = enemies.slice(frameStart, enemies.indexOf('\n  return (', frameStart))
    expect(frame).not.toContain('spawnQaRequest(')
    expect(enemies.slice(enemies.indexOf('const runQaFrame = '), enemies.indexOf('usePlayingFrame((_, delta) =>'))).toMatch(/requestAnimationFrame\(\(\) => \{[\s\S]*spawnQaRequest\(cache, req\)/)
    const bus = readFileSync(new URL('../components/VillageBus.jsx', import.meta.url), 'utf8')
    expect(bus).toContain('if (cfg && isQaSandboxRunActive()) s.current.bus.nextRoadK = firstRoadPassAtOrAfter(cfg, getRuntimeElapsedMs())')
  })
})
