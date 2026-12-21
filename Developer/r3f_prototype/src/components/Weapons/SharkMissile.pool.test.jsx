// @vitest-environment jsdom
// graphics-methodology 3.2·3.3·3.8: 상어 미사일은 발사마다 마운트하지 않는다. 무기 장착 때 상어 슬롯을 고정 개수만 마운트하고
// 발사는 그 슬롯을 다시 쓴다. 예열 뒤에는 재질을 하나도 새로 만들지 않고, 폭발 피해(applyRadialDamage)는 예전과 같은 값으로 들어간다.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'

vi.mock('../../lib/sfxEvents.js', () => ({ emitSfx: vi.fn(), subscribeSfx: vi.fn(() => () => {}) }))
vi.mock('../../lib/vfxBursts.js', async (orig) => ({ ...(await orig()), spawnVfxBurst: vi.fn() }))
vi.mock('../../lib/weaponTargeting.js', async (orig) => ({ ...(await orig()), applyRadialDamage: vi.fn() }))
vi.mock('../../lib/sharkMissileTargeting.js', async (orig) => ({ ...(await orig()), findSharkMissileClusterTarget: vi.fn(() => ({ x: 3, z: 0 })) }))

import { useGameStore } from '../../store/useGameStore.js'
import { WEAPON_CATALOG } from '../../lib/weaponCatalog.js'
import { getRegisteredPrewarm } from '../../lib/runtimePrewarm.js'
import { getEffectSlotPool } from '../../lib/effectSlotPool.js'
import { applyRadialDamage } from '../../lib/weaponTargeting.js'
import { spawnVfxBurst } from '../../lib/vfxBursts.js'
import { playerPos } from '../../lib/refs.js'
import { SHARK_MISSILE_VISUAL_SLOTS, SharkMissileWeapon } from './SharkMissile.jsx'

extend(THREE)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {} })

const roots = []
afterEach(async () => { for (const r of roots.splice(0)) await act(async () => r.unmount()) })
beforeEach(() => { vi.clearAllMocks(); playerPos.x = 0; playerPos.y = 0; playerPos.z = 0 })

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
  return { meshes: meshes.length, materials: materials.size, visible: meshes.filter((m) => { let n = m; while (n) { if (!n.visible) return false; n = n.parent } return true }).length }
}

async function runFrames(store, seconds, onFrame = () => {}) {
  let t = 0
  for (let frame = 0; frame < Math.round(seconds * 60); frame += 1) {
    t += 1 / 60
    await act(async () => { store.getState().advance(t) })
    onFrame()
  }
}

it('launches and explodes many sharks through a fixed set of slots, with no new material after warm-up', async () => {
  const stub = getRegisteredPrewarm('weapon-fx:SharkMissile.jsx').create()
  const base = WEAPON_CATALOG.sharkMissile.base
  useGameStore.setState({ phase: 'playing', weapons: { sharkMissile: { ...base, active: true, cooldown: 500 } } })
  const store = await mount(<SharkMissileWeapon />)
  const { scene } = store.getState()
  const before = sceneCounts(scene)
  expect(before.visible).toBe(0)
  const watermark = nextMaterialId()
  const pool = getEffectSlotPool('shark-missile')
  expect(pool.capacity).toBe(SHARK_MISSILE_VISUAL_SLOTS)

  let maxVisible = 0
  let maxLive = 0
  await runFrames(store, 20, () => {
    maxVisible = Math.max(maxVisible, sceneCounts(scene).visible)
    maxLive = Math.max(maxLive, pool.liveCount())
  })
  const after = sceneCounts(scene)
  expect(after.meshes).toBe(before.meshes)
  expect(after.materials).toBe(before.materials)
  expect(nextMaterialId()).toBe(watermark + 1)
  expect(maxVisible).toBeGreaterThan(0)
  expect(maxLive).toBe(1) // 한 번에 한 마리(canFireSharkMissile)
  expect(pool.takeovers).toBe(0)

  const calls = applyRadialDamage.mock.calls
  expect(calls.length).toBeGreaterThanOrEqual(6)
  for (const [arg] of calls) {
    expect(arg).toEqual(expect.objectContaining({ radius: base.radius ?? 1.8, damage: base.damage,
      knockback: 3.6, knockbackMs: 150, deathStyleOverride: 'shatter5', canCrit: false, damageType: 'explosive', attackTags: ['radial', 'explosive', 'missile'] }))
  }
  expect(spawnVfxBurst).toHaveBeenCalledTimes(calls.length)
  stub.dispose()
})
