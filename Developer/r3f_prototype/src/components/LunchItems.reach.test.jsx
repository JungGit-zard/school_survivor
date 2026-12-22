// @vitest-environment jsdom
// 급식(회복 아이템)은 로자리가 닿는 바닥에만 놓이고, 멈춘 시간(일시정지·카드 고르기) 동안에는 사라지는 시계가 흐르지 않는다(2026-12-22).
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'

vi.mock('../lib/vfxBursts.js', async (orig) => ({ ...(await orig()), spawnVfxBurst: vi.fn() }))

import { useGameStore } from '../store/useGameStore.js'
import { playerPos } from '../lib/refs.js'
import { STAGE_CONFIGS } from '../lib/stageConfig.js'
import { getPlayerMovementBounds } from '../lib/playerMovementBounds.js'
import LunchItems, { emitRztLunchFoodDrop } from './LunchItems.jsx'

extend(THREE)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {} })

const roots = []
beforeEach(() => { useGameStore.setState({ phase: 'playing', healPlayer: vi.fn(), recordMissionEvent: vi.fn() }) })
afterEach(async () => { vi.restoreAllMocks(); for (const r of roots.splice(0)) await act(async () => r.unmount()) })

async function mount() {
  const root = createRoot(document.createElement('canvas'))
  roots.push(root)
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(), xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() }, shadowMap: {}, domElement: document.createElement('canvas'), dispose: vi.fn() }
  root.configure({ gl, frameloop: 'never', size: { width: 100, height: 100, top: 0, left: 0 } })
  let store
  await act(async () => { store = root.render(<LunchItems />) })
  let t = 0
  return {
    run: async (seconds, step = 0.25) => { for (let i = 0; i < seconds / step; i += 1) { t += step; await act(async () => { store.getState().advance(t) }) } },
    items: () => store.getState().scene.children,
  }
}

it.each(Object.keys(STAGE_CONFIGS))('%s: a lunch near every wall lands where Rosari can walk', async (stageId) => {
  useGameStore.setState({ currentStageId: stageId })
  const bounds = getPlayerMovementBounds(stageId)
  // 벽 네 곳과 가운데에서 여러 번 뽑는다(고정 난수). 놓인 자리는 언제나 걸을 수 있는 곳이고, 발밑에 바로 생기지도 않는다.
  let seed = 7
  vi.spyOn(Math, 'random').mockImplementation(() => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 })
  for (const [x, z] of [[bounds.maxX, 0], [bounds.minX, 0], [0, bounds.maxZ], [0, bounds.minZ], [bounds.maxX, bounds.maxZ]]) for (let n = 0; n < 4; n += 1) {
    playerPos.x = x; playerPos.z = z
    const game = await mount()
    await game.run(3)
    const [item] = game.items()
    expect(item).toBeTruthy()
    expect(item.position.x).toBeGreaterThanOrEqual(bounds.minX); expect(item.position.x).toBeLessThanOrEqual(bounds.maxX)
    expect(item.position.z).toBeGreaterThanOrEqual(bounds.minZ); expect(item.position.z).toBeLessThanOrEqual(bounds.maxZ)
    expect(Math.hypot(item.position.x - x, item.position.z - z)).toBeGreaterThan(2.7)
  }
})

it('a dropped lunch does not expire while the game is paused', async () => {
  useGameStore.setState({ currentStageId: 'stage1' })
  playerPos.x = 6; playerPos.z = 6
  const game = await mount()
  await game.run(0.5)
  await act(async () => { emitRztLunchFoodDrop([0, 0, 0]) })
  await game.run(0.5)
  expect(game.items().length).toBe(1)
  useGameStore.setState({ phase: 'levelup' })
  await game.run(40, 0.5)
  useGameStore.setState({ phase: 'playing' })
  await game.run(0.5)
  expect(game.items().some((o) => o.position.x === 0 && o.position.z === 0)).toBe(true)
  await game.run(28)
  expect(game.items().some((o) => o.position.x === 0 && o.position.z === 0)).toBe(false)
})
