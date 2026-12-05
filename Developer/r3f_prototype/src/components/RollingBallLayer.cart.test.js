// @vitest-environment jsdom
// E112 붕어빵 리어카(Stage 7 치프) 그리기 계약. 2026-12-05, threemini.
// 2026-11-29부터 E112는 임시로 Stage 6 E104의 빨강·흰 공 메시로 그려졌다(RollingBallLayer, 「임시」). 못박는 것:
//  - E112는 든 동안·밀어 낸 뒤·바닥에 놓인 뒤 어느 단계에서도 공 메시를 쓰지 않는다(공 인스턴스 0) — 리어카 메시로만 그린다.
//  - 밀려 가는 리어카 중심 = behavior 공 중심(= 피해 판정 원 중심) 그대로, 리어카는 서 있고(위 벡터 그대로) 진행 방향을 보며
//    바퀴만 돈다(바퀴각 = 이동거리 / 바퀴 반지름).
//  - 리어카 메시: 판정 원(지름 1.6u) 안의 발자국, 툰 재질 + 외곽선 껍질 한 지오메트리(드로콜 1), 바퀴 정점 + 인스턴스 바퀴각,
//    차양 빨강·크림 줄무늬와 붕어빵 색.
//  - 몸 레이어는 든 리어카 소품을 더 이상 그리지 않는다(drawnBy: 'rollingBall').
//  - E104 공은 그대로(공 메시, 리어카 메시 0).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { EnemyEntityPool, ENEMY_TYPE_CODES } from '../lib/enemyEntityPool.js'
import { ENEMY_RUNTIME_HP, ENEMY_SIZE_MULTIPLIER, ENEMY_SPAWN_REVEAL_MS, createEnemySimulationRuntime } from '../lib/enemySimulation.js'
import { clearExpansionAttacks } from '../lib/expansionAttackRuntime.js'
import { E112_CART } from '../lib/villageZombieContent.js'
import { E104_BALL_VISUAL, E112_CART_VISUAL, rollingBallInto } from '../lib/novelZombie2Wave3Visuals.js'
import { CART_PALETTE, createBungeoppangCartGeometry, createBungeoppangCartMaterial } from '../lib/bungeoppangCartGeometry.js'
import { VILLAGE_MINI_VISUALS } from '../lib/villageZombieVisuals.js'
import { NOVEL2_ZOMBIE_STATS } from '../lib/novelZombie2Content.js'

// RollingBallLayer는 drei useGLTF로 GLB를 부른다 — 이 테스트는 GLB 렌더가 필요 없다.
vi.mock('@react-three/drei', () => { const useGLTF = () => null; useGLTF.preload = () => {}; return { useGLTF } })
// 툰 그라디언트(lib/toon.js)는 2D 캔버스로 만든다 — jsdom에는 2D 컨텍스트가 없다.
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '', fillRect() {} })

const DT = 1 / 60
const S7 = { halfX: 9.36, halfZ: 16 }
const S6 = { halfX: 12, halfZ: 20 }

beforeEach(() => { clearExpansionAttacks() })
afterEach(() => { clearExpansionAttacks() })

function spawn(pool, id, x, z, { hp, spawnTimer = ENEMY_SPAWN_REVEAL_MS + 1, scale = 1 } = {}) {
  const life = hp ?? (ENEMY_RUNTIME_HP[ENEMY_TYPE_CODES[id]] || 10)
  const handle = pool.spawn({ type: id, x, y: 0, z, hp: life, maxHp: life, visualScale: scale * ENEMY_SIZE_MULTIPLIER, spawnTimer })
  expect(handle, `${id} spawn`).not.toBeNull()
  return handle
}
function makeStep(runtime, pool, bounds, stageId) {
  return (player) => runtime.step(pool, { delta: DT, playerX: player.x, playerZ: player.z, ...bounds, elapsedSec: 80, activeProjectileCount: 0, stageId, onContact: () => {} })
}
const ballMeshOf = () => new THREE.InstancedMesh(new THREE.SphereGeometry(0.5), new THREE.MeshBasicMaterial(), E104_BALL_VISUAL.capacity)
const cartMeshOf = () => new THREE.InstancedMesh(createBungeoppangCartGeometry(), createBungeoppangCartMaterial(), E112_CART_VISUAL.capacity)

function cartSetup() {
  const pool = new EnemyEntityPool()
  const runtime = createEnemySimulationRuntime()
  const step = makeStep(runtime, pool, S7, 'stage7')
  const cart = spawn(pool, 'E112', 0, -8, { hp: 1e6, spawnTimer: 3000, scale: 1.55 })
  return { pool, runtime, step, cart }
}

describe('E112 붕어빵 리어카 — 공 메시를 쓰지 않는다', () => {
  it('든·겨눔·구름·바닥 어느 단계에서도 공 인스턴스 0, 리어카 1 — 구르는 리어카 중심 = 피해 원 중심, 서서 가며 바퀴만 돈다', async () => {
    const { syncRollingBalls, createRollingBallState } = await import('./RollingBallLayer.jsx')
    const ctx = cartSetup()
    const balls = ballMeshOf()
    const carts = cartMeshOf()
    const state = createRollingBallState()
    const player = { x: 0, z: 2 }
    const m = new THREE.Matrix4(); const p = new THREE.Vector3(); const q = new THREE.Quaternion(); const s = new THREE.Vector3()
    const up = new THREE.Vector3(); const fwd = new THREE.Vector3()
    const truth = {}
    const phases = new Set()
    let rolling = 0
    let lastWheel = null; let lastX = null; let lastZ = null; let lastPhase = -1
    for (let f = 0; f < 9 / DT; f += 1) {
      ctx.step(player)
      const drawn = syncRollingBalls(balls, ctx.pool, ctx.runtime, state, DT, f * DT, carts)
      expect(balls.count, `frame ${f}`).toBe(0)
      expect(drawn).toBe(1)
      expect(carts.count).toBe(1)
      expect(carts.visible).toBe(true)
      ctx.runtime.novel2.ballStateInto(ctx.pool, ctx.cart.index, truth)
      phases.add(truth.phase)
      carts.getMatrixAt(0, m); m.decompose(p, q, s)
      // 서 있다: 위 벡터는 거의 그대로(덜컹 기우뚱 ≤ rattle), 공처럼 통째로 돌지 않는다.
      up.set(0, 1, 0).applyQuaternion(q)
      expect(up.y).toBeGreaterThan(Math.cos(E112_CART_VISUAL.rattle) - 1e-6)
      expect(s.x).toBeCloseTo(1, 6)
      expect(p.y).toBeLessThanOrEqual(E112_CART_VISUAL.bounce + 1e-6)
      const wheel = carts.geometry.attributes.iWheel.array[0]
      if (truth.phase === 2) {
        rolling += 1
        expect(p.x).toBeCloseTo(truth.x, 6)
        expect(p.z).toBeCloseTo(truth.z, 6)
        if (lastX !== null && lastPhase === 2) {
          const dx = p.x - lastX; const dz = p.z - lastZ; const dist = Math.hypot(dx, dz)
          if (dist > 0.05) {
            // 몸 앞(+z 로컬)이 진행 방향을 본다(돌아서는 중 몇 프레임 제외 — 거의 같은 방향).
            fwd.set(0, 0, 1).applyQuaternion(q)
            expect((fwd.x * dx + fwd.z * dz) / dist).toBeGreaterThan(0.9)
            // 바퀴각 변화 = 이동거리 / 바퀴 반지름(앞으로 가면 +)
            const dw = Math.atan2(Math.sin(wheel - lastWheel), Math.cos(wheel - lastWheel))
            expect(dw).toBeCloseTo((fwd.x * dx + fwd.z * dz) / E112_CART_VISUAL.wheelRadius, 3)
          }
        }
      }
      lastWheel = wheel; lastX = p.x; lastZ = p.z; lastPhase = truth.phase
    }
    expect(rolling).toBeGreaterThan(30)
    expect([...phases].sort()).toEqual(expect.arrayContaining([1, 2, 3])) // 겨눔 → 구름 → 바닥
  })

  it('리어카 메시가 없으면 E112는 아무것도 그리지 않는다(공 메시로 대신 그리지 않는다)', async () => {
    const { syncRollingBalls, createRollingBallState } = await import('./RollingBallLayer.jsx')
    const ctx = cartSetup()
    const balls = ballMeshOf()
    const state = createRollingBallState()
    for (let f = 0; f < 7 / DT; f += 1) {
      ctx.step({ x: 0, z: 2 })
      expect(syncRollingBalls(balls, ctx.pool, ctx.runtime, state, DT)).toBe(0)
      expect(balls.count).toBe(0)
    }
  })

  it('든 리어카는 대장 앞 0.8u(= 밀어 내는 시작점)에 대장 방향 그대로 — 몸 레이어는 든 리어카 소품을 그리지 않는다', () => {
    const ctx = cartSetup()
    const out = {}
    const i = ctx.cart.index
    expect(rollingBallInto(out, ctx.pool, i, ctx.runtime, 0)).toBe(true)
    expect(out).toMatchObject({ held: true, cart: true })
    expect(Math.hypot(out.x - ctx.pool.posX[i], out.z - ctx.pool.posZ[i])).toBeCloseTo(E112_CART_VISUAL.heldAhead, 6)
    expect(E112_CART_VISUAL.radius).toBe(E112_CART.ballRadius)
    const spec = VILLAGE_MINI_VISUALS['v7-bungeoppang-cart'].variants[0].loose[0]
    expect(spec).toMatchObject({ prop: 'v7Cart', hook: 'ballHeld', drawnBy: 'rollingBall' })
  })

  it('바닥에 놓인 리어카(물리 공 세계)도 리어카 메시로 — 공 메시 0', async () => {
    const { syncRollingBalls, createRollingBallState } = await import('./RollingBallLayer.jsx')
    const ctx = cartSetup()
    const balls = ballMeshOf()
    const carts = cartMeshOf()
    const state = createRollingBallState()
    let floorFrames = 0
    for (let f = 0; f < 9 / DT; f += 1) {
      ctx.step({ x: 6, z: 2 })
      syncRollingBalls(balls, ctx.pool, ctx.runtime, state, DT, 0, carts)
      expect(balls.count).toBe(0)
      if (ctx.runtime.novel2.ballPhase[ctx.cart.index] === 3) {
        floorFrames += 1
        expect(carts.count).toBe(1)
      }
    }
    expect(floorFrames).toBeGreaterThan(0)
    expect(state.lcart.some((v) => v === 1)).toBe(true)
  })
})

describe('E112 리어카 메시', () => {
  it('판정 원 안 발자국 · 툰 재질 + 외곽선 껍질 한 지오메트리 · 바퀴 정점 + 인스턴스 바퀴각 · 줄무늬 차양과 붕어빵 색', () => {
    const geometry = createBungeoppangCartGeometry(4)
    expect(geometry.groups.length).toBeLessThanOrEqual(1)
    const flag = geometry.attributes.aOutline
    const pos = geometry.attributes.position
    const wheel = geometry.attributes.aWheel
    const color = geometry.attributes.color
    expect([...new Set(flag.array)].sort()).toEqual([0, 1])
    expect(geometry.attributes.iWheel).toBeInstanceOf(THREE.InstancedBufferAttribute)
    expect(geometry.attributes.iWheel.count).toBe(4)
    const body = new THREE.Box3(); const v = new THREE.Vector3()
    let wheelVerts = 0
    const colours = new Set()
    for (let k = 0; k < pos.count; k += 1) {
      if (flag.getX(k) !== 0) continue
      v.fromBufferAttribute(pos, k); body.expandByPoint(v)
      if (wheel.getX(k) > 0.5) wheelVerts += 1
      colours.add(new THREE.Color(color.getX(k), color.getY(k), color.getZ(k)).getHexString())
    }
    // 바닥에 서고(y 0), 차양 위 1.0~1.16u(미는 치프 키 약 1.16u보다 낮다), 발자국은 판정 원(지름 2 × 0.8u) 안.
    expect(body.min.y).toBeCloseTo(0, 3)
    expect(body.max.y).toBeGreaterThan(1.0); expect(body.max.y).toBeLessThan(1.16)
    for (const corner of [[body.min.x, body.min.z], [body.max.x, body.max.z], [body.min.x, body.max.z], [body.max.x, body.min.z]]) {
      expect(Math.max(Math.abs(corner[0]), Math.abs(corner[1]))).toBeLessThanOrEqual(E112_CART.ballRadius)
    }
    expect(body.max.x - body.min.x).toBeGreaterThan(1.2)
    expect(body.max.z - body.min.z).toBeGreaterThan(1.2)
    expect(wheelVerts).toBeGreaterThan(50)
    for (const hex of [CART_PALETTE.awningRed, CART_PALETTE.awningCream, CART_PALETTE.fish, CART_PALETTE.wood, CART_PALETTE.rubber]) {
      expect(colours, hex).toContain(new THREE.Color(hex).getHexString())
    }
    const material = createBungeoppangCartMaterial()
    expect(material).toBeInstanceOf(THREE.MeshToonMaterial)
    expect(material.gradientMap).toBeTruthy()
    expect(material.vertexColors).toBe(true)
    // 셰이더 주입: 외곽선 껍질 색 + 바퀴 회전
    const shader = { vertexShader: THREE.ShaderLib.toon.vertexShader, fragmentShader: THREE.ShaderLib.toon.fragmentShader }
    material.onBeforeCompile(shader)
    expect(shader.vertexShader).toContain('attribute float iWheel;')
    expect(shader.vertexShader).toContain('aWheel > 0.5')
    expect(shader.fragmentShader).toContain('vCartOutline > 0.5')
  })

  it('E104 공은 그대로 공 메시 — 리어카 메시 0', async () => {
    const { syncRollingBalls, createRollingBallState } = await import('./RollingBallLayer.jsx')
    const pool = new EnemyEntityPool()
    const runtime = createEnemySimulationRuntime()
    const step = makeStep(runtime, pool, S6, 'stage6')
    spawn(pool, 'E104', 0, 8, { hp: NOVEL2_ZOMBIE_STATS.E104.hp, spawnTimer: 3000, scale: NOVEL2_ZOMBIE_STATS.E104.scale })
    const balls = ballMeshOf()
    const carts = cartMeshOf()
    const state = createRollingBallState()
    for (let f = 0; f < 6 / DT; f += 1) {
      step({ x: 0, z: 0 })
      expect(syncRollingBalls(balls, pool, runtime, state, DT, 0, carts)).toBe(1)
      expect(balls.count).toBe(1)
      expect(carts.count).toBe(0)
      expect(carts.visible).toBe(false)
    }
  })
})
