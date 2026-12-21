// @vitest-environment jsdom
// graphics-methodology 3.2·3.3·3.8: 오리요강 폭발은 폭발마다 마운트하지 않는다. 무기 장착 때 폭발 슬롯을 고정 개수만 마운트하고
// 폭발은 그 슬롯을 다시 쓴다. 예열 뒤에는 재질을 하나도 새로 만들지 않고, 폭발 피해(applyRadialDamage)는 예전과 같은 값으로 들어간다.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'

vi.mock('../../lib/sfxEvents.js', () => ({ emitSfx: vi.fn(), subscribeSfx: vi.fn(() => () => {}) }))
// 요강 궤도에 늘 걸리는 죽지 않는 특수 적 하나 — 타격 간격(500 ms)마다 스택이 쌓여 3타마다 터진다.
const fakeEnemy = { translation: () => ({ x: 1, y: 0, z: 0 }) }
vi.mock('../../lib/weaponTargeting.js', async (orig) => ({
  ...(await orig()),
  scanOrbitEnemiesInto: vi.fn((scratch) => { scratch.special[0] = fakeEnemy; scratch.generations[0] = 1; scratch.indices[0] = 0; return 1 }),
  applyRadialDamage: vi.fn(),
}))
vi.mock('../../lib/weaponCollision.js', async (orig) => ({ ...(await orig()), isEnemyHitLive: vi.fn(() => true), applyEnemyHit: vi.fn(() => true) }))

import { useGameStore } from '../../store/useGameStore.js'
import { WEAPON_CATALOG } from '../../lib/weaponCatalog.js'
import { getRegisteredPrewarm } from '../../lib/runtimePrewarm.js'
import { getEffectSlotPool } from '../../lib/effectSlotPool.js'
import { applyRadialDamage } from '../../lib/weaponTargeting.js'
import { COMPASS_BLADE_EXPLOSION_DAMAGE, COMPASS_BLADE_EXPLOSION_RADIUS } from '../../lib/compassBlade.js'
import { playerPos } from '../../lib/refs.js'
import { COMPASS_BLADE_EXPLOSION_SLOTS, CompassBladeWeapon } from './CompassBlade.jsx'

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

it('explodes many times through a fixed set of explosion slots, with no new material after warm-up', async () => {
  const stub = getRegisteredPrewarm('weapon-fx:CompassBlade.jsx').create()
  useGameStore.setState({ phase: 'playing', weapons: { compassBlade: { ...WEAPON_CATALOG.compassBlade.base, active: true, count: 3 } } })
  const store = await mount(<CompassBladeWeapon />)
  const { scene } = store.getState()
  const before = sceneCounts(scene)
  const watermark = nextMaterialId()
  const pool = getEffectSlotPool('compass-blade-explosion')
  expect(pool.capacity).toBe(COMPASS_BLADE_EXPLOSION_SLOTS)

  let maxLive = 0
  await runFrames(store, 20, () => { maxLive = Math.max(maxLive, pool.liveCount()) })
  const after = sceneCounts(scene)
  expect(after.meshes).toBe(before.meshes)
  expect(after.materials).toBe(before.materials)
  expect(nextMaterialId()).toBe(watermark + 1)
  expect(pool.takeovers).toBe(0)
  expect(maxLive).toBeGreaterThan(0)
  expect(maxLive).toBeLessThanOrEqual(3) // 요강 3개, 리스폰 3 s ≫ 폭발 0.34 s

  const calls = applyRadialDamage.mock.calls
  expect(calls.length).toBeGreaterThanOrEqual(6)
  for (const [arg] of calls) {
    expect(arg).toEqual(expect.objectContaining({ damage: COMPASS_BLADE_EXPLOSION_DAMAGE, radius: COMPASS_BLADE_EXPLOSION_RADIUS,
      knockback: 3.2, knockbackMs: 130, canCrit: false, damageType: 'explosive', attackTags: ['radial', 'explosive', 'burst'], vfxKey: 'compassBlade' }))
  }
  // 마지막 폭발까지 끝나면 슬롯은 모두 돌아가고 숨는다.
  await runFrames(store, 0.5)
  expect(pool.liveCount()).toBe(0)
  expect(pool.slots.every((slot) => slot.refs.group && slot.refs.group.visible === false)).toBe(true)
  stub.dispose()
})
