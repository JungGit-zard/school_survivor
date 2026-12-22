// @vitest-environment jsdom
// 좀비가 없어도 높은 소품(스8 시계탑·남문 아치) 뒤에 서면 로자리가 완전히 사라졌다(2026-12-22): 비쳐 보이는 몸이
// 좀비·보스가 가까울 때만 켜졌다. 가려진 픽셀에만 그려지므로 늘 켜 둔다.
import React, { act, useRef } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend, useThree } from '@react-three/fiber'
import { HeroSeeThrough } from './HeroSight.jsx'
import { enemyPool } from '../lib/refs.js'

extend(THREE)
let root; let state
beforeEach(() => { globalThis.IS_REACT_ACT_ENVIRONMENT = true; enemyPool.reset?.(); })
afterEach(async () => { await act(async () => root.unmount()); delete globalThis.IS_REACT_ACT_ENVIRONMENT })

it('keeps her see-through body on while no enemy is near, so a tall prop cannot hide her', async () => {
  root = createRoot(document.createElement('canvas'))
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(), xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() }, renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn() }
  await root.configure({ gl, frameloop: 'never', size: { width: 360, height: 640, top: 0, left: 0 }, dpr: 1 })
  function Scene() {
    state = useThree(); const ref = useRef()
    return <group ref={ref}><mesh><boxGeometry /><meshToonMaterial color="pink" /></mesh><HeroSeeThrough rootRef={ref} buildKey="t" /></group>
  }
  await act(async () => { root.render(<Scene />) })
  for (let i = 0; i < 30; i += 1) act(() => { for (const { ref } of [...state.internal.subscribers]) ref.current(state, 1 / 60) })
  const copies = []
  state.scene.traverse((o) => { if (o.userData.heroSight) copies.push(o) })
  expect(copies).toHaveLength(3)
  expect(copies.every((o) => o.geometry.attributes.position.count > 3)).toBe(true) // 임시 삼각형이 아니라 실제 몸
  expect(copies.map((o) => o.visible)).toEqual([true, true, true])
  expect(copies.filter((o) => o.material.name !== 'hero-sight-fill').every((o) => o.material.depthFunc === THREE.GreaterDepth)).toBe(true) // 가려진 곳에만
})
