// @vitest-environment jsdom
// graphics-methodology 3.2·3.3·3.8: 스턴건 볼트·체인 호는 발사·명중마다 마운트하지 않는다. 무기 장착 때 슬롯을 고정 개수만
// 마운트하고 다시 쓴다. 예열 뒤에는 재질을 하나도 새로 만들지 않고, 명중(applyEnemyHit)은 예전과 같은 대상·순서·값으로 들어간다.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'

vi.mock('../../lib/sfxEvents.js', () => ({ emitSfx: vi.fn(), subscribeSfx: vi.fn(() => () => {}) }))
vi.mock('../../lib/weaponCollision.js', async (orig) => {
  const actual = await orig()
  return { ...actual, applyEnemyHit: vi.fn((...args) => actual.applyEnemyHit(...args)) }
})

import { useGameStore } from '../../store/useGameStore.js'
import { WEAPON_CATALOG } from '../../lib/weaponCatalog.js'
import { getRegisteredPrewarm } from '../../lib/runtimePrewarm.js'
import { getEffectSlotPool } from '../../lib/effectSlotPool.js'
import { applyEnemyHit } from '../../lib/weaponCollision.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { enemyPool, playerPos } from '../../lib/refs.js'
import { STUN_ARC_SLOTS, STUN_BOLT_SLOTS, StunGunWeapon } from './StunGun.jsx'

extend(THREE)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {} })

const roots = []
let nowMs = 0
afterEach(async () => {
  for (const r of roots.splice(0)) await act(async () => r.unmount())
  enemyPool.reset()
  vi.restoreAllMocks()
})
beforeEach(() => {
  vi.clearAllMocks()
  playerPos.x = 0; playerPos.y = 0; playerPos.z = 0
  enemyPool.reset()
  nowMs = 0
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs) // 호 수명(0.26 s)은 performance.now로 잰다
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
  return { meshes: meshes.length, materials: materials.size, visible: meshes.filter((m) => { let n = m; while (n) { if (!n.visible) return false; n = n.parent } return true }).length }
}

it('fires many chained volleys through a fixed set of bolt and arc slots, with no new material after warm-up', async () => {
  const stub = getRegisteredPrewarm('weapon-fx:StunGun.jsx').create()
  // 세 적이 x축에 한 줄: 처음은 가장 가까운 (1,0), 체인은 착탄 지점 기준 (2,0) → (3,0).
  const handles = [1, 2, 3].map((x) => {
    const handle = enemyPool.spawn({ type: 'E01', x, y: 0, z: 0, hp: 1e9, maxHp: 1e9 })
    enemyPool.setHitHandler(handle, () => true)
    return handle
  })
  const targets = handles.map((h) => enemyPool.get(h))
  const base = WEAPON_CATALOG.stunGun.base
  useGameStore.setState((s) => ({ phase: 'playing', weapons: { ...s.weapons, stunGun: { ...base, active: true, chainCount: 3, cooldown: 500 } } }))
  const store = await mount(<StunGunWeapon />)
  const { scene } = store.getState()
  const before = sceneCounts(scene)
  expect(before.visible).toBe(0)
  const watermark = nextMaterialId()

  let t = 0
  let maxVisible = 0
  for (let frame = 0; frame < 60 * 20; frame += 1) {
    t += 1 / 60
    nowMs = t * 1000
    await act(async () => { store.getState().advance(t) })
    maxVisible = Math.max(maxVisible, sceneCounts(scene).visible)
  }
  // 마지막 볼트·호가 끝나도록 발사만 멈추고 조금 더 돌린다.
  useGameStore.setState((s) => ({ weapons: { ...s.weapons, stunGun: { ...s.weapons.stunGun, cooldown: 1e9 } } }))
  for (let frame = 0; frame < 60; frame += 1) {
    t += 1 / 60
    nowMs = t * 1000
    await act(async () => { store.getState().advance(t) })
  }

  const after = sceneCounts(scene)
  expect(after.meshes).toBe(before.meshes)
  expect(after.materials).toBe(before.materials)
  expect(after.visible).toBe(0) // 끝난 볼트·호는 모두 숨었다
  expect(nextMaterialId()).toBe(watermark + 1)
  expect(maxVisible).toBeGreaterThan(0)

  // 발사마다 정확히 세 번(체인 3), 가까운 순서대로, 예전과 같은 인자로 맞았다.
  const fires = emitSfx.mock.calls.filter(([e]) => e?.id === 'stunGunFire').length
  expect(fires).toBeGreaterThanOrEqual(10)
  const calls = applyEnemyHit.mock.calls
  expect(calls.length).toBe(fires * 3)
  calls.forEach(([rb, generation, damage, impact], index) => {
    expect(rb).toBe(targets[index % 3])
    expect(generation).toBe(targets[index % 3].generation)
    expect(damage).toBe(base.damage)
    expect(impact).toEqual({ knockback: 2.2, knockbackMs: 80, critChance: base.critChance, critMultiplier: base.critMultiplier, vfxKey: 'stunGun' })
  })
  const hitSfx = emitSfx.mock.calls.filter(([e]) => e?.id === 'stunGunHit').map(([e]) => e.rate)
  expect(hitSfx.slice(0, 3)).toEqual([0.448, 0.448 * 1.06, 0.448 * 1.12])

  // 그림은 슬롯 안에서만 돌았다(가장 오래된 그림을 넘겨받을 일도 없었다).
  expect(getEffectSlotPool('stungun-bolt').capacity).toBe(STUN_BOLT_SLOTS)
  expect(getEffectSlotPool('stungun-bolt').takeovers).toBe(0)
  expect(getEffectSlotPool('stungun-arc').capacity).toBe(STUN_ARC_SLOTS)
  expect(getEffectSlotPool('stungun-arc').takeovers).toBe(0)
  stub.dispose()
})
