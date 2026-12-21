// @vitest-environment jsdom
// graphics-methodology 3.2·3.3·3.8: 미사일·폭발은 발사마다 마운트하지 않는다. 무기 장착 때 슬롯을 고정 개수만 마운트하고,
// 발사·폭발은 그 슬롯을 다시 쓴다. 예열 뒤에는 재질을 하나도 새로 만들지 않고, 피해(applyRadialDamage)는 예전과 같은 값으로 들어간다.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'

vi.mock('../../lib/sfxEvents.js', () => ({ emitSfx: vi.fn(), subscribeSfx: vi.fn(() => () => {}) }))
vi.mock('../../lib/vfxBursts.js', async (orig) => ({ ...(await orig()), spawnVfxBurst: vi.fn() }))
const target = { x: 3, z: 0 }
vi.mock('../../lib/weaponTargeting.js', async (orig) => ({
  ...(await orig()),
  findBestSplashTarget: vi.fn(() => ({ x: target.x, z: target.z })),
  applyRadialDamage: vi.fn(),
}))

import { useGameStore } from '../../store/useGameStore.js'
import { WEAPON_CATALOG } from '../../lib/weaponCatalog.js'
import { getRegisteredPrewarm } from '../../lib/runtimePrewarm.js'
import { applyRadialDamage } from '../../lib/weaponTargeting.js'
import { playerPos } from '../../lib/refs.js'
import { GuidedMissile, MISSILE_EXPLOSION_SLOTS, MISSILE_VISUAL_SLOTS } from './Missile.jsx'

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

it('fires and explodes many missiles through a fixed set of slots, with no new material after warm-up', async () => {
  // 진입 예열 = 게임이 쓰는 슬롯 재질을 만든다.
  const stub = getRegisteredPrewarm('weapon-fx:Missile.jsx').create()
  useGameStore.setState({ phase: 'playing', weapons: { guidedMissile: { ...WEAPON_CATALOG.guidedMissile.base, active: true, count: 2, cooldown: 500 } } })
  const store = await mount(<GuidedMissile />)
  const { scene } = store.getState()
  const before = sceneCounts(scene)
  expect(before.visible).toBe(0)
  const watermark = nextMaterialId()

  let t = 0
  let maxVisible = 0
  for (let frame = 0; frame < 60 * 20; frame += 1) {
    t += 1 / 60
    await act(async () => { store.getState().advance(t) })
    maxVisible = Math.max(maxVisible, sceneCounts(scene).visible)
  }
  const after = sceneCounts(scene)
  // 슬롯 트리는 처음 그대로: 메시·재질 수가 늘지 않았다(발사·폭발마다 마운트하지 않는다).
  expect(after.meshes).toBe(before.meshes)
  expect(after.materials).toBe(before.materials)
  expect(nextMaterialId()).toBe(watermark + 1)
  // 미사일이 여러 번 터졌고, 피해는 예전 값 그대로 들어갔다.
  const calls = applyRadialDamage.mock.calls
  expect(calls.length).toBeGreaterThanOrEqual(6)
  for (const [arg] of calls) {
    expect(arg).toMatchObject({ x: 3, z: 0, radius: WEAPON_CATALOG.guidedMissile.base.radius ?? 1.6, damage: WEAPON_CATALOG.guidedMissile.base.damage,
      knockback: 3.2, knockbackMs: 120, deathStyleOverride: 'shatter5', canCrit: false, damageType: 'explosive' })
  }
  expect(maxVisible).toBeGreaterThan(0)
  stub.dispose()
})

it('a missile beyond the visual slots still explodes (gameplay never waits for a slot)', async () => {
  const { createEffectSlotPool } = await import('../../lib/effectSlotPool.js')
  const pool = createEffectSlotPool(2, 't')
  const a = {}; const b = {}; const c = {}
  pool.acquire(a); pool.acquire(b)
  const slotA = a.visual
  pool.acquire(c)
  expect(c.visual).toBe(slotA) // 가장 오래된 그림을 넘겨받는다
  expect(a.visual).toBe(null)
  expect(pool.takeovers).toBe(1)
  pool.release(b.visual)
  expect(pool.liveCount()).toBe(1)
  expect(MISSILE_VISUAL_SLOTS).toBeGreaterThanOrEqual(2) // 발사 게이트 count ≤ 2
  expect(MISSILE_EXPLOSION_SLOTS).toBeGreaterThanOrEqual(2)
})
