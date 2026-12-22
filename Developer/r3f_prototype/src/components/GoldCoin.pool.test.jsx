// @vitest-environment jsdom
// graphics-methodology 3.2·3.3·3.8: 황금 코인은 코인마다 마운트하지 않는다(Studio 템플릿 1벌 + InstancedMesh 풀), 반짝임은 고정 InstancedMesh,
// 체력 막대는 공유 재질 + 잔상 재질 빈 목록. 예열 뒤에는 재질을 새로 만들지 않고, 코인 수집(골드·효과음)은 예전과 같다.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'

vi.mock('../lib/sfxEvents.js', () => ({ emitSfx: vi.fn(), subscribeSfx: vi.fn(() => () => {}) }))
vi.mock('../lib/vfxBursts.js', async (orig) => ({ ...(await orig()), spawnVfxBurst: vi.fn() }))

import { useGameStore } from '../store/useGameStore.js'
import { getRegisteredPrewarm } from '../lib/runtimePrewarm.js'
import { emitSfx } from '../lib/sfxEvents.js'
import { playerPos } from '../lib/refs.js'
import { setMagnetMultiplier } from '../lib/pickup.js'
import { GoldCoinLayer, getGoldCoinLayerStats, spawnPooledGoldCoin } from './GoldCoin.jsx'
import MiniHealthBar, { getHealthBarTrailPoolStats } from './MiniHealthBar.jsx'

extend(THREE)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {} })

const roots = []
afterEach(async () => { for (const r of roots.splice(0)) await act(async () => r.unmount()) })
beforeEach(() => { vi.clearAllMocks(); playerPos.x = 50; playerPos.y = 0; playerPos.z = 50 })

async function mount(element) {
  const root = createRoot(document.createElement('canvas'))
  roots.push(root)
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    shadowMap: {}, domElement: document.createElement('canvas'), dispose: vi.fn() }
  root.configure({ gl, frameloop: 'never', size: { width: 100, height: 100, top: 0, left: 0 } })
  let store
  await act(async () => { store = root.render(element) })
  return store
}
const nextMaterialId = () => { const m = new THREE.MeshBasicMaterial(); m.dispose(); return m.id }
function counts(scene) {
  let meshes = 0
  const materials = new Set()
  scene.traverse((o) => { if (o.isMesh) { meshes += 1; materials.add(o.material) } })
  return { meshes, materials: materials.size }
}

it('drops and collects many coins through one instanced pool, with no new mesh or material after warm-up', async () => {
  const Prewarm = getRegisteredPrewarm('gold-coin-shine').Component
  const gainGold = vi.fn()
  useGameStore.setState({ phase: 'playing', gainGold, recordMissionEvent: vi.fn() })
  const store = await mount(<><Prewarm /><GoldCoinLayer /></>)
  const { scene } = store.getState()
  let t = 0
  const frame = async () => { t += 1 / 60; await act(async () => { store.getState().advance(t) }) }
  // 첫 코인이 프레임 콜백을 붙인다(판 도중 한 번) — 그 뒤부터 센다.
  await act(async () => { spawnPooledGoldCoin({ id: 1, pos: [0, 0, 0], value: 1 }) })
  for (let i = 0; i < 5; i += 1) await frame()
  const before = counts(scene)
  const watermark = nextMaterialId()

  let id = 1
  for (let wave = 0; wave < 6; wave += 1) {
    for (let k = 0; k < 10; k += 1) spawnPooledGoldCoin({ id: ++id, pos: [k * 0.7 - 3, 0, wave * 0.5], value: 2 })
    for (let i = 0; i < 40; i += 1) await frame()
  }
  expect(getGoldCoinLayerStats().coins).toBe(61) // 아무도 줍지 않았다: 전부 바닥에 남아 그려진다(그림을 뺏지 않는다)
  expect(getGoldCoinLayerStats().liveSlots).toBe(61)
  // 로자리가 코인 위로 간다 → 자석·수집. 골드는 코인 값 그대로.
  // 자석 버프로 판 전체를 끌어온다(코인은 좌표 시드로 사방에 흩어진다).
  playerPos.x = 0; playerPos.z = 1
  setMagnetMultiplier(100)
  try { for (let i = 0; i < 600; i += 1) await frame() } finally { setMagnetMultiplier(0) }
  expect(getGoldCoinLayerStats().coins).toBe(0)
  expect(gainGold.mock.calls.reduce((sum, [v]) => sum + v, 0)).toBe(1 + 60 * 2)
  expect(vi.mocked(emitSfx).mock.calls.filter(([e]) => e?.id === 'coinCollect')).toHaveLength(61)

  // 빈 칸 재사용: 같은 수를 다시 떨어뜨려도 풀이 더 늘지 않는다.
  const capacity = getGoldCoinLayerStats().capacity
  expect(capacity).toBeGreaterThanOrEqual(61)
  for (let k = 0; k < 61; k += 1) spawnPooledGoldCoin({ id: ++id, pos: [k * 0.1, 0, 0], value: 1 })
  await frame()
  expect(getGoldCoinLayerStats()).toMatchObject({ coins: 61, liveSlots: 61, capacity })

  const after = counts(scene)
  expect(after.materials).toBe(before.materials)
  // 풀이 64칸으로 한 번 늘어날 때 파츠 InstancedMesh를 다시 만든다(메시 수는 같고 재질은 같은 객체).
  expect(after.meshes).toBe(before.meshes)
  expect(nextMaterialId()).toBe(watermark + 1)
})

it('health bars share their materials and reuse trail materials across mounts', async () => {
  getRegisteredPrewarm('ui-mini-health-bar').create()
  // <mesh>가 처음 만들어질 때 THREE.Mesh 기본 재질(쓰이지 않고 버려짐)이 하나씩 생기므로 id 수위 대신
  // "막대가 실제로 그리는 재질이 전부 예열 전에 있던 것"을 본다.
  const watermark = nextMaterialId()
  const seen = new Set()
  for (let round = 0; round < 5; round += 1) {
    const store = await mount(<>{[0, 1, 2, 3].map((i) => <MiniHealthBar key={i} current={5} max={10} />)}<MiniHealthBar hero current={50} max={100} /></>)
    const mats = new Set()
    store.getState().scene.traverse((o) => { if (o.isMesh) mats.add(o.material) })
    expect(mats.size).toBe(3 + 3 + 5) // 일반 공유 3 + 로자리 공유 3 + 잔상 5(막대마다 하나: 일반 4 + 로자리 1)
    for (const m of mats) { expect(m.id).toBeLessThan(watermark); seen.add(m) }
    await act(async () => roots.pop().unmount())
  }
  expect(seen.size).toBe(11) // 다섯 판 내내 같은 11개
  const stats = getHealthBarTrailPoolStats()
  expect(stats.mini).toEqual({ all: 8, free: 8 })
  expect(stats.hero).toEqual({ all: 2, free: 2 })
})
