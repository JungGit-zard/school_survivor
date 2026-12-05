// Stage 8 치프 E119 떡메 장사 내려찍기 소리(2026-12-06 soundmini).
// 못박는 것: 1.25초 빨간 원 예고 시작에 e119MalletWindup 한 번, 원이 터지는 순간(예고 → 내려침)에 e119MalletSlam 한 번.
// 숫자·판정은 marketMalletSlam.test.js가 못박는다 — 여기는 소리만 본다(Enemies.jsx처럼 step 직후 cueNovel2Transitions).
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { ENEMY_TYPE_CODES, EnemyEntityPool } from './enemyEntityPool.js'
import { ENEMY_RUNTIME_HP, ENEMY_SIZE_MULTIPLIER, ENEMY_SPAWN_REVEAL_MS, createEnemySimulationRuntime } from './enemySimulation.js'
import { clearExpansionAttacks } from './expansionAttackRuntime.js'
import { MARKET_CHIEF_ABILITY_SFX, NOVEL2_ABILITY_SFX, marketChiefPreloadSfxIds, resetEnemyAbilitySfx } from './enemyAbilitySfx.js'
import { E119_CODE, N2_STATE_ATTACK, N2_STATE_TELEGRAPH } from './novelZombie2Behavior.js'
import { cueNovel2Transitions, resetNovel2Sfx } from './novelZombie2Sfx.js'
import { subscribeSfx } from './sfxEvents.js'
import { POLYPHONY_COOLDOWN, SOUND_MAP, isProtectedSfx } from './sfxRegistry.js'
import { ENEMY_STATS } from '../components/Enemy.jsx'

const DT = 1 / 60
const S8 = { halfX: 9.36, halfZ: 18 }
const WINDUP = 'e119MalletWindup'
const SLAM = 'e119MalletSlam'

let heard
let unsubscribe
let now

beforeEach(() => {
  clearExpansionAttacks()
  heard = []
  now = 0
  resetEnemyAbilitySfx({ now: () => now })
  resetNovel2Sfx()
  unsubscribe = subscribeSfx((event) => heard.push(event))
})

afterEach(() => {
  unsubscribe()
  resetEnemyAbilitySfx()
  resetNovel2Sfx()
  clearExpansionAttacks()
})

function spawn(pool, id, x, z, { spawnTimer = ENEMY_SPAWN_REVEAL_MS + 1 } = {}) {
  const code = ENEMY_TYPE_CODES[id]
  const life = ENEMY_RUNTIME_HP[code] || 10
  const handle = pool.spawn({ type: id, x, y: 0, z, hp: life, maxHp: life, visualScale: (ENEMY_STATS[id]?.scale ?? 1) * ENEMY_SIZE_MULTIPLIER, spawnTimer })
  expect(handle, `${id} spawn`).not.toBeNull()
  return handle
}

// Enemies.jsx 프레임 순서 그대로: 시뮬레이션 step → cueNovel2Transitions(읽기만) → drainBallHits.
function makeStep(runtime, pool) {
  return (player) => {
    now += DT * 1000
    runtime.step(pool, {
      delta: DT, playerX: player.x, playerZ: player.z, ...S8, elapsedSec: 80, activeProjectileCount: 0, stageId: 'stage8',
      onContact: () => {},
    })
    cueNovel2Transitions(pool, runtime.novel2, player.x, player.z)
    runtime.novel2.drainBallHits(() => {})
  }
}

const count = (id) => heard.filter((event) => event.id === id).length

describe('E119 떡메 내려찍기 소리', () => {
  it('예고 시작에 windup 한 번, 원이 터질 때 slam 한 번 — 예고·내려침 동안 다시 울리지 않는다', () => {
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const step = makeStep(runtime, pool)
    const chief = spawn(pool, 'E119', 0, -4, { spawnTimer: 3000 })
    const player = { x: 0.4, z: 0 }

    // 예고 진입 프레임까지: 그 전에는 둘 다 없고, 진입 프레임에 windup만 한 번.
    for (let f = 0; f < 3 / DT && pool.state[chief.index] !== N2_STATE_TELEGRAPH; f += 1) {
      step(player)
      if (pool.state[chief.index] !== N2_STATE_TELEGRAPH) expect(count(WINDUP) + count(SLAM)).toBe(0)
    }
    expect(pool.state[chief.index]).toBe(N2_STATE_TELEGRAPH)
    expect(count(WINDUP)).toBe(1)
    expect(count(SLAM)).toBe(0)
    const windup = heard.find((event) => event.id === WINDUP)
    expect(windup.volume).toBeGreaterThan(0)
    expect(windup.volume).toBeLessThanOrEqual(MARKET_CHIEF_ABILITY_SFX.E119.telegraph.volume)

    // 예고 1.25초 동안 slam 없음 → 내려침 진입 프레임에 slam 한 번.
    let slamFrameState = -1
    for (let f = 0; f < 1.5 / DT; f += 1) {
      const before = count(SLAM)
      step(player)
      if (count(SLAM) > before) slamFrameState = pool.state[chief.index]
    }
    expect(slamFrameState).toBe(N2_STATE_ATTACK)
    expect(count(WINDUP)).toBe(1)
    expect(count(SLAM)).toBe(1)

    // 8초 주기 다음 내려침까지 한 바퀴 더: 다시 windup 1 + slam 1(합계 2 + 2).
    for (let f = 0; f < 9 / DT && count(SLAM) < 2; f += 1) step(player)
    expect(count(WINDUP)).toBe(2)
    expect(count(SLAM)).toBe(2)
  })

  it('같은 프레임에 두 마리가 예고·내려침해도 각 소리는 한 번으로 접힌다', () => {
    const n = 4
    const pool = {
      active: new Uint8Array(n), generation: new Uint16Array(n), type: new Uint8Array(n), state: new Uint8Array(n),
      posX: new Float32Array(n), posZ: new Float32Array(n), highestActive: 1,
    }
    const rt = { slotGen: new Int32Array(n).fill(3), ballHits: [] }
    for (const index of [0, 1]) { pool.active[index] = 1; pool.generation[index] = 3; pool.type[index] = E119_CODE }
    const frame = () => { now += 16; cueNovel2Transitions(pool, rt, 0, 0) }
    frame() // 처음 본 프레임은 기록만
    pool.state[0] = N2_STATE_TELEGRAPH; pool.state[1] = N2_STATE_TELEGRAPH
    frame()
    expect(count(WINDUP)).toBe(1)
    for (let k = 0; k < 62; k += 1) frame() // 예고 기간(상태 전이만 보는 가짜 풀 — 길이는 판정과 무관)
    pool.state[0] = N2_STATE_ATTACK; pool.state[1] = N2_STATE_ATTACK
    frame()
    expect(count(SLAM)).toBe(1)
    expect(count(WINDUP)).toBe(1)
  })

  it('전용 음원 2종: 회피 정보(보호 클래스)·쿨다운·스8 미리 받기에 들어 있고 스테이지 1~6 표와 섞이지 않는다', () => {
    expect(SOUND_MAP[WINDUP]).toBe('/sfx/enemies/e119MalletWindup.ogg')
    expect(SOUND_MAP[SLAM]).toBe('/sfx/enemies/e119MalletSlam.ogg')
    for (const id of [WINDUP, SLAM]) {
      expect(isProtectedSfx(id), id).toBe(true)
      expect(POLYPHONY_COOLDOWN[id], id).toBeGreaterThanOrEqual(120)
    }
    expect(MARKET_CHIEF_ABILITY_SFX.E119.telegraph.id).toBe(WINDUP)
    expect(MARKET_CHIEF_ABILITY_SFX.E119.hit.id).toBe(SLAM)
    expect(marketChiefPreloadSfxIds()).toEqual([WINDUP, SLAM])
    expect(NOVEL2_ABILITY_SFX.E119).toBeUndefined()
  })
})
