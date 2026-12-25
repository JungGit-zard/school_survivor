// @vitest-environment jsdom
// 스1 수학교사 「삼각자 휘두르기」: 맞는 자리 = 바닥에 그려진 부채꼴(2026-12-25).
// 고친 버그: 휘두르기 전 0.48초 동안 무기에 맞으면 몸만 밀리고 바닥 부채꼴은 그 자리에 남는데, 판정은 밀린 몸 자리에서 했다 —
// 부채꼴 밖에 서 있어도 맞고, 안에 서 있어도 안 맞았다. 실제 <Enemy type="B01">와 진짜 Rapier 몸체를 돌린다.
import React, { act, forwardRef, useImperativeHandle } from 'react'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend, useThree } from '@react-three/fiber'
import { create } from 'zustand'
import RAPIER from '@dimforge/rapier3d-compat'

vi.mock('../store/useGameStore.js', () => ({ useGameStore: create(() => ({
  currentStageId: 'stage1', phase: 'playing', elapsedMs: 0, gameKey: 1,
  bossSpawnSec: 150, weapons: {}, player: { hp: 100, maxHp: 100, speed: 3, invulnerable: false }, pajamaShove: null,
  damagePlayer: vi.fn(), killPlayer: vi.fn(() => false), recordKill: vi.fn(), recordBossKill: vi.fn(), recordBossDefeat: vi.fn(),
})) }))
const physics = vi.hoisted(() => ({ world: null, RAPIER: null }))
vi.mock('@react-three/rapier', () => {
  const CuboidCollider = () => null
  return { CuboidCollider, RigidBody: forwardRef(function Body({ children, position, linearDamping = 0, lockRotations }, ref) {
    const body = React.useMemo(() => {
      const { world, RAPIER: R } = physics
      let desc = R.RigidBodyDesc.dynamic().setTranslation(...position).setLinearDamping(linearDamping)
      if (lockRotations) desc = desc.lockRotations()
      const handle = world.createRigidBody(desc)
      return {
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
import Enemy from './Enemy.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { setRuntimeElapsedMs, resetRuntimeTime } from '../lib/gameRuntimeTime.js'
import { MATH_TEACHER_SWING_ARC_HALF_RAD, MATH_TEACHER_SWING_RADIUS } from '../lib/mathTeacherSpecial.js'
import { enemyBodies, playerPos } from '../lib/refs.js'

extend(THREE)
const DT = 1 / 60
const roots = []
let clockMs = 0

async function mountBoss(id) {
  const root = createRoot(document.createElement('canvas'))
  roots.push(root)
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(), xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() }, renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn() }
  await root.configure({ gl, frameloop: 'never', size: { width: 360, height: 640, top: 0, left: 0 }, dpr: 1 })
  let state
  function Probe() { state = useThree(); return null }
  await act(async () => { root.render(<><Probe /><Enemy id={id} type="B01" spawnPos={[0, 0, -4]} onDeath={vi.fn()} /></>); await new Promise((r) => setTimeout(r, 0)) })
  await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
  return state
}
async function frame(state, delta = DT) {
  clockMs += delta * 1000
  await act(async () => { setRuntimeElapsedMs(clockMs); useGameStore.setState({ elapsedMs: clockMs }) })
  await act(async () => { for (const { ref } of [...state.internal.subscribers]) ref.current(state, delta) })
  physics.world.timestep = DT
  physics.world.step()
}

beforeAll(async () => { await RAPIER.init(); physics.RAPIER = RAPIER })
afterAll(() => { physics.world = null })
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  resetRuntimeTime()
  clockMs = 1000
  vi.clearAllMocks()
  physics.world = new RAPIER.World({ x: 0, y: 0, z: 0 })
  vi.spyOn(Math, 'random').mockReturnValue(0.5)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ fillRect() {} }))
  vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation((url, onLoad) => { const texture = new THREE.Texture(); queueMicrotask(() => onLoad?.(texture)); return texture })
  vi.stubGlobal('requestAnimationFrame', (callback) => { callback(); return 1 })
})
afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  enemyBodies.clear(); playerPos.set(0, 0, 0); resetRuntimeTime(); vi.restoreAllMocks(); vi.unstubAllGlobals()
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

// 부채꼴이 그려지는 순간까지 돌리고, 로사리를 부채꼴 기준 (side, ahead)에 세운 뒤 옆에서 무기 한 방(컴퍼스 칼날 값)을 넣고 휘두르기가 끝날 때까지 돌린다.
async function swingAt(side, ahead) {
  const id = `b01-${side}`
  playerPos.set(0, 0, 0)
  const state = await mountBoss(id)
  await frame(state, 0.31)
  const mark = state.scene.getObjectByName('B01 삼각자 부채꼴 경고')
  expect(mark).toBeTruthy()
  for (let i = 0; i < 60 * 12 && !mark.visible; i += 1) await frame(state)
  expect(mark.visible).toBe(true)
  const yaw = mark.rotation.y + Math.PI / 2
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)]
  const at = (s, a) => ({ x: mark.position.x + sin * a + cos * s, z: mark.position.z + cos * a - sin * s })
  const spot = at(side, ahead)
  playerPos.set(spot.x, 0, spot.z)
  const { damagePlayer } = useGameStore.getState()
  damagePlayer.mockClear()
  const body = enemyBodies.get(id)
  const before = body.translation()
  body._enemyHit(1, { knockback: 3.2, knockbackMs: 130, source: at(-5, 0), ignoreSightBlock: true, canCrit: false })
  for (let i = 0; i < 50; i += 1) await frame(state)
  const after = body.translation()
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeGreaterThan(0.2) // 몸은 정말 밀렸다
  const insideDrawn = Math.hypot(side, ahead) <= MATH_TEACHER_SWING_RADIUS && Math.abs(Math.atan2(side, ahead)) <= MATH_TEACHER_SWING_ARC_HALF_RAD
  return { insideDrawn, hit: damagePlayer.mock.calls.length > 0 }
}

describe('B01 삼각자 휘두르기는 바닥에 그려진 부채꼴만 때린다', () => {
  it('부채꼴 밖(밀린 쪽)에 서 있으면 맞지 않는다', async () => {
    expect(await swingAt(1.5, 0.75)).toEqual({ insideDrawn: false, hit: false })
  }, 60000)
  it('부채꼴 안(밀린 반대쪽)에 서 있으면 맞는다', async () => {
    expect(await swingAt(-1.3, 0.6)).toEqual({ insideDrawn: true, hit: true })
  }, 60000)
})
