// @vitest-environment jsdom
// 마틸다 접촉 즉사는 같은 커밋에서 프레임 루프를 멈춘다(GameCanvas frameloop 'never') — 그 뒤 Player의 useFrame은 돌지 않는다.
// 피격 무적 점멸의 '꺼진' 프레임에서 잡히면 로자리가 손키스 장면 내내 보이지 않았다(2026-12-22).
import React, { act, forwardRef, useImperativeHandle } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend, useThree } from '@react-three/fiber'

const body = vi.hoisted(() => ({ x: 0, y: 0.32, z: 0, vx: 0, vz: 0 }))
vi.mock('@react-three/rapier', () => ({
  RigidBody: forwardRef(function Body({ children }, ref) {
    useImperativeHandle(ref, () => ({
      translation: () => ({ x: body.x, y: body.y, z: body.z }),
      setTranslation: (t) => { body.x = t.x; body.z = t.z },
      setLinvel: (v) => { body.vx = v.x; body.vz = v.z },
    }), [])
    return <group>{children}</group>
  }),
  CuboidCollider: () => null,
}))
vi.mock('./PlayerV9Model.jsx', () => ({ default: () => <group name="player-model" /> }))
vi.mock('./PlayerRosariModel.jsx', () => ({ default: () => <group name="player-model" /> }))
vi.mock('./PlayerMesh.jsx', () => ({ default: () => <group name="player-model" /> }))
vi.mock('./MiniHealthBar.jsx', () => ({ default: () => null }))

import Player from './Player.jsx'
import { useGameStore } from '../store/useGameStore.js'
import { _seedHydratedFirebaseProgressForTests, _setFirebaseProgressClientForTests } from '../lib/firebaseProgress.js'

extend(THREE)
let root
let state

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  _setFirebaseProgressClientForTests({ save: async () => {}, load: async () => null })
  _seedHydratedFirebaseProgressForTests()
  useGameStore.getState().resetGame('stage1')
  root = createRoot(document.createElement('canvas'))
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(), xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() }, renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn() }
  await root.configure({ gl, frameloop: 'never', size: { width: 360, height: 640, top: 0, left: 0 }, dpr: 1 })
  function Probe() { state = useThree(); return null }
  await act(async () => { root.render(<><Probe /><Player /></>) })
})
afterEach(async () => {
  vi.restoreAllMocks()
  await act(async () => root.unmount())
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

it('shows Rosari in the frozen Matilda death scene even when the catch lands on a blink-off frame', () => {
  const rosari = state.scene.getObjectByName('player-model').parent
  vi.spyOn(performance, 'now').mockReturnValue(80) // floor(80 / 80) % 2 = 1 → blink off
  act(() => useGameStore.setState((s) => ({ player: { ...s.player, invulnerable: true } })))
  act(() => { for (const { ref } of [...state.internal.subscribers]) ref.current(state, 1 / 60) })
  expect(rosari.visible).toBe(false)
  act(() => { useGameStore.getState().killPlayer('matilda', { x: 0, z: 1 }) })
  expect(useGameStore.getState().phase).toBe('gameover')
  expect(rosari.visible).toBe(true) // no frame callback ran after the catch
})
