// @vitest-environment jsdom
// 2026-12-21 Terry "마틸다 화면내 정지버그도 고쳐".
// 실제 <Enemy isMatilda>를 마운트하고, RigidBody 대역 대신 **진짜 Rapier 월드**(rapier3d-compat, GameCanvas와 같은
// gravity 0 · timeStep 1/60 · 몸체 linearDamping 8 · 센서 콜라이더)를 매 프레임 한 스텝씩 돌린다.
// 스테이지 1~8 각각에서 마틸다가 등장해 있는 동안 "제자리에 멈춘 채 1.5초 넘게 있는 구간"이 없어야 한다
// (웃음 정지 900ms는 정상 연출이라 허용). 네 경로를 본다:
//   1) 돌진 → 가장자리 도달 → 웃음 → 다시 돌진 순환이 끝까지 이어지는가(장시간·탈출 압박으로 돌진 수가 쌓인 뒤 포함)
//   2) 곰돌이 잠옷이 즉사를 막고 밀어낸(pajamaShove) 뒤에도 다시 쫓아오는가
//   3) (2026-12-22) 두 소품 사이에서 시작한 돌진도 소품 사이를 오가지 않고 맵 가장자리에서 끝나는가
//      — 실제 소품 콜라이더를 월드에 넣고 마틸다 콜라이더의 sensor 값은 Enemy가 넘긴 그대로 쓴다.
//   4) (2026-12-22) 로사리가 마틸다의 가장자리선 바깥(벽에 붙은 자리)에 있어도 제자리에서 웃음만 반복하지 않는가
import React, { act, forwardRef, useImperativeHandle } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'
import { create } from 'zustand'
import RAPIER from '@dimforge/rapier3d-compat'

vi.mock('../store/useGameStore.js', () => ({ useGameStore: create(() => ({
  currentStageId: 'stage1', phase: 'playing', elapsedMs: 0, gameKey: 1,
  bossSpawnSec: 150, weapons: {}, player: { hp: 100, maxHp: 100, speed: 3, invulnerable: false },
  pajamaShove: null,
  damagePlayer: vi.fn(), killPlayer: vi.fn(() => false),
  recordKill: vi.fn(), recordBossKill: vi.fn(), recordBossDefeat: vi.fn(),
})) }))

// 진짜 Rapier 월드. RigidBody 대역은 Enemy가 넘긴 type/linearDamping/lockRotations 그대로 몸체를 만든다.
const physics = vi.hoisted(() => ({ world: null, RAPIER: null }))
vi.mock('@react-three/rapier', () => {
  const CuboidCollider = () => null
  return { CuboidCollider, RigidBody: forwardRef(function Body({ children, position, linearDamping = 0, lockRotations }, ref) {
    const body = React.useMemo(() => {
      const { world, RAPIER: R } = physics
      let desc = R.RigidBodyDesc.dynamic().setTranslation(position[0], position[1], position[2]).setLinearDamping(linearDamping)
      if (lockRotations) desc = desc.lockRotations()
      const handle = world.createRigidBody(desc)
      const { args, sensor } = React.Children.toArray(children).find((child) => child.type === CuboidCollider).props
      world.createCollider(R.ColliderDesc.cuboid(...args).setSensor(!!sensor), handle)
      return {
        handle,
        translation: () => { const t = handle.translation(); return { x: t.x, y: t.y, z: t.z } },
        setLinvel: (v, wake) => handle.setLinvel({ x: v.x, y: v.y, z: v.z }, wake),
        setTranslation: (p, wake) => handle.setTranslation({ x: p.x, y: p.y, z: p.z }, wake),
        linvel: () => handle.linvel(),
      }
    }, [])
    useImperativeHandle(ref, () => body)
    return <group>{children}</group>
  }) }
})
vi.mock('./ZombieMesh.jsx', () => ({ default: () => <group name="offline-enemy-model-boundary" /> }))
import Enemy, { ENEMY_STATS, MATILDA_EDGE_INSET } from './Enemy.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { setRuntimeElapsedMs, resetRuntimeTime } from '../lib/gameRuntimeTime.js'
import { enemyBodies, playerPos } from '../lib/refs.js'
import { getStageBounds } from '../lib/stageConfig.js'
import { getPlayerMovementBounds } from '../lib/playerMovementBounds.js'
import { collidesEnemyObstacle } from '../lib/enemySimulation.js'
import { getStageObjectColliders, getStageObjectSightObstacles } from './StageObjects/stageObjectColliders.js'

extend(THREE)

const STAGES = ['stage1', 'stage2', 'stage3', 'stage4', 'stage5', 'stage6', 'stage7', 'stage8']
const DT = 1 / 60
// 웃음 900ms + 여유. 이보다 오래 한 자리에 있으면 "정지"다.
const MAX_STILL_MS = 1500
const STILL_EPS = 0.001 // 프레임당 이동량(=0.06u/s 미만이면 멈춘 것)

const roots = []
async function mount(element) {
  const root = createRoot(document.createElement('canvas'))
  roots.push(root)
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn() }
  await root.configure({ gl, frameloop: 'never', size: { width: 360, height: 640, top: 0, left: 0 }, dpr: 1 })
  let state
  const { useThree } = await import('@react-three/fiber')
  function Probe() { state = useThree(); return null }
  await act(async () => { root.render(<><Probe />{element}</>); await new Promise((r) => setTimeout(r, 0)) })
  await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
  return { state, root }
}

// 화면 프레임(useFrame)과 물리 스텝을 @react-three/rapier 1.5와 같은 방식으로 엮는다: 고정 timeStep 1/60,
// 누적기(accumulator)에 프레임 delta를 더하고 1/60이 찰 때마다 한 스텝. 60Hz면 거의 매 프레임 1스텝,
// 59.94Hz면 ~1000프레임에 한 번 0스텝, 90Hz(A24)면 프레임 셋 중 하나가 0스텝이다.
let clockMs = 0
let accumulator = 0
async function frame(state, delta) {
  clockMs += delta * 1000
  await act(async () => { setRuntimeElapsedMs(clockMs); useGameStore.setState({ elapsedMs: clockMs }) })
  await act(async () => { for (const { ref } of [...state.internal.subscribers]) ref.current(state, delta) })
  physics.world.timestep = DT
  accumulator += Math.min(delta, 0.5)
  while (accumulator >= DT) { physics.world.step(); accumulator -= DT }
}

// StageObjectColliderLayer와 같은 고정 소품 몸체(루트 회전 + 파트 회전)를 월드에 넣는다.
function addStageProps(stageId) {
  const { world, RAPIER: R } = physics
  const quat = (e) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...(e ?? [0, 0, 0])))
  for (const { position, rotation, parts } of getStageObjectColliders(stageId)) {
    const handle = world.createRigidBody(R.RigidBodyDesc.fixed().setTranslation(...position).setRotation(quat(rotation)))
    for (const part of parts) world.createCollider(R.ColliderDesc.cuboid(...part.args).setTranslation(...part.position).setRotation(quat(part.rotation)), handle)
  }
}

// 가장 가까운 소품 쌍들의 한가운데(마틸다가 들어갈 틈이 있는 곳)와 두 소품을 잇는 방향. 스테이지별 손 목록 없이 배치에서 뽑는다.
function spotsBetweenProps(stageId, count) {
  const { halfX, halfZ } = getStageBounds(stageId)
  const boxes = getStageObjectSightObstacles(stageId)
  const spots = []
  for (let a = 0; a < boxes.length; a += 1) {
    for (let b = a + 1; b < boxes.length; b += 1) {
      const x = (boxes[a].x + boxes[b].x) / 2
      const z = (boxes[a].z + boxes[b].z) / 2
      const gap = Math.hypot(boxes[b].x - boxes[a].x, boxes[b].z - boxes[a].z)
      if (gap < 0.5 || Math.abs(x) > halfX - 2 || Math.abs(z) > halfZ - 2 || collidesEnemyObstacle(x, z, 0.4, boxes, boxes.length)) continue
      spots.push({ x, z, gap, dirX: (boxes[b].x - boxes[a].x) / gap, dirZ: (boxes[b].z - boxes[a].z) / gap })
    }
  }
  return spots.sort((p, q) => p.gap - q.gap).slice(0, count)
}

// 마틸다를 띄우고 frames 동안 돌린다. onFrame(i, pos)로 중간에 사건(잠옷 밀어내기·로사리 이동)을 넣는다.
async function runMatilda({ stageId, seconds, hz = 60, spawn = [0, 0, -4], speedMult = 1, props = false, onFrame = () => {} }) {
  physics.world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  if (props) addStageProps(stageId)
  accumulator = 0
  const frameDelta = 1 / hz
  const frames = Math.round(seconds * hz)
  useGameStore.setState({ currentStageId: stageId, pajamaShove: null })
  const id = `matilda-${stageId}`
  const statOverride = { hp: 1e9, scale: ENEMY_STATS.B01.scale, charger: true, chargeSpeed: 3 * 1.4 * speedMult, xp: 0 }
  const { state } = await mount(<Enemy id={id} type="B01" spawnPos={spawn} onDeath={vi.fn()} statOverride={statOverride} isMatilda />)
  await frame(state, 0.31) // 등장 연출
  const body = enemyBodies.get(id)
  expect(body).toBeTruthy()
  let stillMs = 0
  let longestStillMs = 0
  let longestStillAt = null
  let last = body.translation()
  let pauses = 0 // 0.5초 이상 섰다가 다시 움직인 횟수(= 가장자리 웃음 → 재돌진 순환 횟수)
  let path = 0
  for (let i = 0; i < frames; i += 1) {
    onFrame(i * frameDelta, last)
    await frame(state, frameDelta)
    const t = body.translation()
    if (Math.hypot(t.x - last.x, t.z - last.z) < STILL_EPS * (frameDelta / DT)) {
      stillMs += frameDelta * 1000
      if (stillMs > longestStillMs) { longestStillMs = stillMs; longestStillAt = { frame: i, x: t.x, z: t.z } }
    } else {
      if (stillMs >= 500) pauses += 1
      stillMs = 0
      path += Math.hypot(t.x - last.x, t.z - last.z)
    }
    last = t
  }
  return { longestStillMs, longestStillAt, body, pauses, path }
}

beforeAll(async () => {
  await RAPIER.init()
  physics.RAPIER = RAPIER
})
afterAll(() => { physics.world = null })

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  resetRuntimeTime()
  clockMs = 1000
  useGameStore.setState({ phase: 'playing', currentStageId: 'stage1', gameKey: 1, elapsedMs: 0, pajamaShove: null })
  vi.clearAllMocks()
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ fillRect() {} }))
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((url, onLoad) => {
    const texture = new THREE.Texture(); queueMicrotask(() => onLoad?.(texture)); return texture
  })
  vi.stubGlobal('requestAnimationFrame', (callback) => { callback(); return 1 })
})
afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  enemyBodies.clear(); resetRuntimeTime(); vi.restoreAllMocks(); vi.unstubAllGlobals()
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

describe('Matilda never freezes on screen (Terry 2026-12-21)', () => {
  // speedMult 4 ≈ 돌진 100회째 속도(탈출 압박으로 돌진 수가 쌓인 장기전, lib/matildaDashSpeed.js 3.97x).
  // 화면 주사율 60 / 59.94 / 90Hz(A24) 세 가지로 돌린다 — 물리 스텝이 프레임마다 정확히 하나일 때가 최악이다.
  const CASES = STAGES.flatMap((s) => [1, 4].flatMap((m) => [60, 59.94, 90].map((hz) => [s, m, hz])))
  it.each(CASES)('%s x%d dash speed @%sHz: the dash -> edge -> laugh -> dash loop never stalls (40 s, Rosari strafing)', async (stageId, speedMult, hz) => {
    const bounds = getStageBounds(stageId)
    // 로사리는 맵 안쪽 원을 돈다 — 돌진 방향이 매번 바뀌어 대각선·축 평행 돌진이 모두 나온다.
    const radius = Math.min(bounds.halfX, bounds.halfZ) * 0.4
    const { longestStillMs, longestStillAt, pauses } = await runMatilda({
      stageId, seconds: 40, speedMult, hz,
      onFrame: (sec) => { const a = sec * 0.7; playerPos.set(Math.cos(a) * radius, 0, Math.sin(a) * radius) },
    })
    expect(longestStillMs, `${stageId} still at ${JSON.stringify(longestStillAt)}`).toBeLessThan(MAX_STILL_MS)
    // 순환이 실제로 여러 번 돌았다(가장자리 웃음 후 다시 돌진).
    expect(pauses).toBeGreaterThanOrEqual(5)
  }, 120000)

  it.each(STAGES)('%s: after the pajama shove Matilda chases again', async (stageId) => {
    playerPos.set(0, 0, 3)
    const { longestStillMs, longestStillAt, path } = await runMatilda({
      stageId, seconds: 8,
      onFrame: (sec, pos) => {
        if (Math.abs(sec - 0.5) < 1e-6) {
          useGameStore.setState({ pajamaShove: { token: 1, matildaId: `matilda-${stageId}`, matildaX: pos.x, matildaZ: pos.z, playerX: 0, playerZ: 3 } })
        }
      },
    })
    expect(longestStillMs, `${stageId} still at ${JSON.stringify(longestStillAt)}`).toBeLessThan(MAX_STILL_MS)
    expect(path).toBeGreaterThan(15)
  }, 120000)

  it.each(STAGES)('%s: a dash that starts between two props still ends at the map edge', async (stageId) => {
    const bounds = getStageBounds(stageId)
    const spots = spotsBetweenProps(stageId, 3)
    expect(spots.length).toBeGreaterThan(0)
    for (const spot of spots) {
      playerPos.set(spot.x + spot.dirX * 6, 0, spot.z + spot.dirZ * 6)
      let edgeAt = null
      // 웃음 0.9초 + 맵 대각선을 돌진 속도(감쇠 뒤 약 3.7u/s)로 지나는 시간이면 끝나야 한다.
      const seconds = 1.5 + (2 * Math.hypot(bounds.halfX, bounds.halfZ)) / 3.5
      await runMatilda({
        stageId, seconds, spawn: [spot.x, 0, spot.z], props: true,
        onFrame: (sec, pos) => {
          const reached = Math.min(bounds.halfX - Math.abs(pos.x), bounds.halfZ - Math.abs(pos.z)) <= MATILDA_EDGE_INSET + 0.05
          if (reached && edgeAt === null) edgeAt = sec
        },
      })
      expect(edgeAt, `${stageId} trapped at ${JSON.stringify(spot)}`).not.toBeNull()
      for (const root of roots.splice(0)) await act(async () => root.unmount())
      enemyBodies.clear()
    }
  }, 240000)

  it.each(STAGES)('%s: Rosari running along a wall never leaves Matilda laughing on the spot', async (stageId) => {
    const move = getPlayerMovementBounds(stageId)
    // 아래쪽 벽(모든 스테이지에서 마틸다 가장자리선보다 바깥)을 좌우로 뛴다.
    const span = (move.maxX - move.minX) / 2
    const { longestStillMs, longestStillAt, pauses } = await runMatilda({
      stageId, seconds: 30, props: true,
      onFrame: (sec) => { playerPos.set((move.minX + move.maxX) / 2 + Math.sin((sec * 3) / span) * span, 0, move.maxZ) },
    })
    expect(longestStillMs, `${stageId} still at ${JSON.stringify(longestStillAt)}`).toBeLessThan(MAX_STILL_MS)
    expect(pauses).toBeGreaterThanOrEqual(3)
  }, 240000)
})
