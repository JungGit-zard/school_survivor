// @vitest-environment jsdom
// graphics-methodology 3.2·3.3·3.8: 치비코 연필은 던질 때마다 마운트하지 않는다. 치비코 장착 때 연필 슬롯을 고정 개수만
// 마운트하고, 던진 연필은 그 슬롯을 다시 쓴다. 많이 던져도 장면의 메시·재질 수가 그대로이고 재질을 새로 만들지 않으며,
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
import { createChibikoAttackConfig } from '../../lib/chibiko.js'
import { applyEnemyHit } from '../../lib/weaponCollision.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { enemyBodies, enemyPool, enemySimulationRuntime, playerPos } from '../../lib/refs.js'
import { CHIBIKO_PENCIL_SLOTS, ChibikoWeapon, getActiveChibikoPool } from './Chibiko.jsx'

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
  playerPos.set(0, 0.32, 0)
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
  const shown = (m) => { let n = m; while (n) { if (!n.visible) return false; n = n.parent } return true }
  return { meshes: meshes.length, materials: materials.size, visible: meshes.filter(shown).length }
}

it('throws many pencils through fixed slots: no new mesh or material, same damage arguments', async () => {
  const base = WEAPON_CATALOG.chibiko.base
  useGameStore.setState({ phase: 'playing', weapons: { chibiko: { ...base, active: true, cooldown: 200, projectileCount: 2 } } })
  const handle = enemyPool.spawn({ type: 'E01', x: 2.5, y: 0, z: 0, hp: 1e9, maxHp: 1e9 })
  enemyPool.setHitHandler(handle, () => true)
  const store = await mount(<ChibikoWeapon />)
  const { scene } = store.getState()
  const pool = getActiveChibikoPool()
  expect(pool.name).toBe('chibiko-pencil')
  expect(pool.capacity).toBe(CHIBIKO_PENCIL_SLOTS)
  const before = sceneCounts(scene)
  const watermark = nextMaterialId()
  const idleVisible = before.visible // the companion model only

  let t = 0
  let maxVisible = 0
  let peakLive = 0
  for (let frame = 0; frame < 60 * 10; frame += 1) {
    t += 1 / 60
    await act(async () => { store.getState().advance(t) })
    maxVisible = Math.max(maxVisible, sceneCounts(scene).visible)
    peakLive = Math.max(peakLive, pool.liveCount())
  }
  const after = sceneCounts(scene)
  expect(after.meshes).toBe(before.meshes)
  expect(after.materials).toBe(before.materials)
  expect(nextMaterialId()).toBe(watermark + 1)
  expect(maxVisible).toBeGreaterThan(idleVisible) // thrown pencils were drawn
  expect(peakLive).toBe(2)
  expect(pool.takeovers).toBe(0) // the fire gate never lets more than CHIBIKO_PENCIL_SLOTS fly

  const fires = vi.mocked(emitSfx).mock.calls.filter(([e]) => e?.id === 'chibikoFire').length
  const calls = vi.mocked(applyEnemyHit).mock.calls
  expect(fires).toBeGreaterThanOrEqual(10)
  expect(calls.length).toBeGreaterThanOrEqual(2 * (fires - 1))
  const attack = createChibikoAttackConfig({ ...base, cooldown: 200, projectileCount: 2 })
  for (const [, , damage, impact] of calls) {
    expect(damage).toBe(attack.damage)
    expect(impact).toMatchObject({ vfxKey: 'chibiko', critChance: base.critChance, critMultiplier: base.critMultiplier })
  }
})

it('dropping Chibiko mid-flight clears its pencils and frees every slot', async () => {
  const base = WEAPON_CATALOG.chibiko.base
  useGameStore.setState({ phase: 'playing', weapons: { chibiko: { ...base, active: true } } })
  const handle = enemyPool.spawn({ type: 'E01', x: 4, y: 0, z: 0, hp: 1e9, maxHp: 1e9 })
  enemyPool.setHitHandler(handle, () => true)
  const store = await mount(<ChibikoWeapon />)
  const pool = getActiveChibikoPool()
  let t = 5 // past the 1.1 s cooldown from lastFire 0
  await act(async () => { store.getState().advance(t) }) // fire frame
  for (let frame = 0; frame < 4; frame += 1) { t += 1 / 60; await act(async () => { store.getState().advance(t) }) }
  expect(vi.mocked(emitSfx).mock.calls.filter(([e]) => e?.id === 'chibikoFire')).toHaveLength(1)
  expect(pool.liveCount()).toBe(1)
  await act(async () => { useGameStore.setState((s) => ({ weapons: { ...s.weapons, chibiko: { ...s.weapons.chibiko, active: false } } })) })
  expect(pool.liveCount()).toBe(0)
  const hitsAtDrop = vi.mocked(applyEnemyHit).mock.calls.length
  await act(async () => { useGameStore.setState((s) => ({ weapons: { ...s.weapons, chibiko: { ...s.weapons.chibiko, active: true } } })) })
  for (let frame = 0; frame < 3; frame += 1) { t += 1 / 60; await act(async () => { store.getState().advance(t) }) }
  // Nothing from before the drop flies again (cooldown still running from the pre-drop throw).
  expect(pool.liveCount()).toBe(0)
  expect(vi.mocked(applyEnemyHit).mock.calls.length).toBe(hitsAtDrop)
})
