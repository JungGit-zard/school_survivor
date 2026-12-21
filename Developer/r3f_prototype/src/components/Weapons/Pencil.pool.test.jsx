// @vitest-environment jsdom
// graphics-methodology 3.2·3.3·3.8: 연필은 발사마다 React 컴포넌트를 마운트하지 않는다. 연필 한 자루 = PencilThrow 목록의 항목,
// 그림 = 템플릿 InstancedMesh 풀의 슬롯 하나. 많이 쏴도 장면의 메시·재질 수가 그대로이고 재질을 새로 만들지 않으며,
// 피해(applyEnemyHit)는 예전과 같은 값으로 들어간다.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'

vi.mock('../../lib/sfxEvents.js', () => ({ emitSfx: vi.fn(), subscribeSfx: vi.fn(() => () => {}) }))
vi.mock('../../lib/weaponCollision.js', async (orig) => {
  const real = await orig()
  return { ...real, applyEnemyHit: vi.fn((...args) => real.applyEnemyHit(...args)) }
})

import { useGameStore } from '../../store/useGameStore.js'
import { WEAPON_CATALOG } from '../../lib/weaponCatalog.js'
import { applyEnemyHit } from '../../lib/weaponCollision.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { enemyBodies, enemyPool, enemySimulationRuntime, playerPos } from '../../lib/refs.js'
import { PencilThrow, getActivePencilPool } from './Pencil.jsx'

extend(THREE)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {} })

const roots = []
afterEach(async () => {
  for (const r of roots.splice(0)) await act(async () => r.unmount())
  enemyBodies.clear(); enemyPool.reset(); enemySimulationRuntime.reset()
})
beforeEach(() => {
  vi.clearAllMocks()
  enemyBodies.clear(); enemyPool.reset(); enemySimulationRuntime.reset()
  playerPos.set(0, 0, 0)
})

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
function sceneCounts(scene) {
  const meshes = []
  const materials = new Set()
  scene.traverse((o) => { if (o.isMesh) { meshes.push(o); materials.add(o.material) } })
  return { meshes: meshes.length, materials: materials.size }
}

it('fires many pencils through the instanced pool: no new mesh or material, same damage arguments', async () => {
  const base = WEAPON_CATALOG.pencilThrow.base
  useGameStore.setState({ phase: 'playing', weapons: { pencilThrow: { ...base, active: true, cooldown: 100, pierce: 2 } } })
  // Two unkillable enemies in a line inside the firing circle: every pencil homes, hits, pierces.
  for (const z of [1.2, 1.6]) {
    const handle = enemyPool.spawn({ type: 'E01', x: 0, y: 0, z, hp: 1e9, maxHp: 1e9 })
    enemyPool.setHitHandler(handle, () => true)
  }
  const store = await mount(<PencilThrow />)
  const { scene } = store.getState()
  const before = sceneCounts(scene)
  expect(before.meshes).toBeGreaterThan(0)
  const watermark = nextMaterialId()

  let t = 0
  let peakLive = 0
  for (let frame = 0; frame < 60 * 10; frame += 1) {
    t += 1 / 60
    await act(async () => { store.getState().advance(t) })
    peakLive = Math.max(peakLive, getActivePencilPool().liveCount)
  }
  const after = sceneCounts(scene)
  expect(after.meshes).toBe(before.meshes)
  expect(after.materials).toBe(before.materials)
  expect(nextMaterialId()).toBe(watermark + 1)

  const fires = vi.mocked(emitSfx).mock.calls.filter(([e]) => e?.id === 'pencilFire').length
  const hitSfx = vi.mocked(emitSfx).mock.calls.filter(([e]) => e?.id === 'pencilHit').length
  expect(fires).toBeGreaterThanOrEqual(40)
  expect(peakLive).toBeGreaterThan(0)
  // pierce 2 into a line of two: every pencil lands both hits (one per enemy, never the same enemy twice).
  const calls = vi.mocked(applyEnemyHit).mock.calls
  expect(hitSfx).toBe(calls.length)
  expect(calls.length).toBeGreaterThanOrEqual(2 * (fires - 2))
  for (const [, , damage, impact] of calls) {
    expect(damage).toBe(base.damage)
    expect(impact).toMatchObject({ weaponKey: 'pencilThrow', critChance: base.critChance, critMultiplier: base.critMultiplier })
  }

  // Stop firing; every in-flight pencil finishes (hits spent or 3.5 s lifetime) and gives its slot back.
  useGameStore.setState((s) => ({ weapons: { ...s.weapons, pencilThrow: { ...s.weapons.pencilThrow, active: false } } }))
  for (let frame = 0; frame < 60 * 4; frame += 1) {
    t += 1 / 60
    await act(async () => { store.getState().advance(t) })
  }
  expect(getActivePencilPool().liveCount).toBe(0)
})

it('starts a pencil two render frames after the fire frame (old deferred mount), then flies at catalog speed', async () => {
  const base = WEAPON_CATALOG.pencilThrow.base
  useGameStore.setState({ phase: 'playing', weapons: { pencilThrow: { ...base, active: true, cooldown: 1000 } } })
  const handle = enemyPool.spawn({ type: 'E01', x: 0, y: 0, z: 2, hp: 1e9, maxHp: 1e9 })
  enemyPool.setHitHandler(handle, () => true)
  const store = await mount(<PencilThrow />)
  const pool = getActivePencilPool()
  let t = 5 // past the cooldown from lastFire 0; one fire, the next one only 1 s later
  const step = async () => { t += 1 / 60; await act(async () => { store.getState().advance(t) }) }
  await act(async () => { store.getState().advance(t) }) // fire frame
  expect(vi.mocked(emitSfx).mock.calls.filter(([e]) => e?.id === 'pencilFire')).toHaveLength(1)
  expect(pool.liveCount).toBe(0)
  await step()
  expect(pool.liveCount).toBe(0)
  await step() // first frame of the old Projectile: slot taken + first fixed step
  expect(pool.liveCount).toBe(1)
  const z = pool.slotMatrices[14]
  expect(z).toBeCloseTo(0.35 + base.speed / 60, 4)
})
