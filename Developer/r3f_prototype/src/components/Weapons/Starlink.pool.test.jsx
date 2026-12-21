// @vitest-environment jsdom
// graphics-methodology 3.2·3.3·3.8: 스타링크 낙뢰·위성 추락은 사건마다 마운트하지 않는다. 무기 장착 때 슬롯을 고정 개수만
// 마운트하고 다시 쓴다. 예열 뒤에는 재질을 하나도 새로 만들지 않고, 낙뢰 피해(applyRadialDamage)·추락 충격(지우개 폭탄 충격)은
// 예전과 같은 값·횟수로 들어간다. 추락 슬롯은 쉬는 동안 장면에서 떼어 둔다.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'

const physicsSteps = vi.hoisted(() => new Set())
vi.mock('@react-three/rapier', async () => {
  const React = await import('react')
  return {
    useBeforePhysicsStep: (cb) => {
      const ref = React.useRef(cb)
      ref.current = cb
      React.useEffect(() => {
        const run = () => ref.current()
        physicsSteps.add(run)
        return () => { physicsSteps.delete(run) }
      }, [])
    },
  }
})
vi.mock('../../lib/sfxEvents.js', () => ({ emitSfx: vi.fn(), subscribeSfx: vi.fn(() => () => {}) }))
vi.mock('../../lib/weaponTargeting.js', async (orig) => ({ ...(await orig()), applyRadialDamage: vi.fn(() => 1) }))
vi.mock('../../lib/eraserBombImpact.js', () => ({ applyEraserBombImpact: vi.fn(() => 0) }))
vi.mock('../../lib/starlinkCrash.js', async (orig) => ({ ...(await orig()), runOverZombiesWithZomlon: vi.fn(() => 0) }))

import { useGameStore } from '../../store/useGameStore.js'
import { WEAPON_CATALOG } from '../../lib/weaponCatalog.js'
import { getRegisteredPrewarm } from '../../lib/runtimePrewarm.js'
import { getEffectSlotPool } from '../../lib/effectSlotPool.js'
import { applyRadialDamage } from '../../lib/weaponTargeting.js'
import { applyEraserBombImpact } from '../../lib/eraserBombImpact.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { enemyBodies, enemyPool, playerPos } from '../../lib/refs.js'
import { STARLINK_STRIKE_SLOTS, StarlinkWeapon } from './Starlink.jsx'
import { STARLINK_CRASH_SLOTS } from './StarlinkSatellite.jsx'

extend(THREE)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {} })

const roots = []
afterEach(async () => {
  for (const r of roots.splice(0)) await act(async () => r.unmount())
  enemyPool.reset()
  enemyBodies.clear()
})
beforeEach(() => {
  vi.clearAllMocks()
  playerPos.x = 0; playerPos.y = 0; playerPos.z = 0
  enemyPool.reset()
  enemyBodies.clear()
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

const sfxCount = (id) => emitSfx.mock.calls.filter(([e]) => e?.id === id).length

it('strikes and a satellite crash run through fixed slots, with no new material after warm-up and the same hits', async () => {
  const stubs = ['weapon-fx:Starlink.jsx', 'weapon-fx:StarlinkSatellite.jsx'].map((key) => getRegisteredPrewarm(key).create())
  const spots = [{ x: 1, z: 0 }, { x: 0, z: 1.5 }, { x: -1, z: -0.5 }]
  for (const { x, z } of spots) {
    const handle = enemyPool.spawn({ type: 'E01', x, y: 0, z, hp: 1e9, maxHp: 1e9 })
    enemyPool.setHitHandler(handle, () => true)
  }
  const base = WEAPON_CATALOG.starlink.base
  useGameStore.setState((s) => ({ phase: 'playing', weapons: { ...s.weapons, starlink: { ...base, active: true, strikeCount: 3, cooldown: 1000 }, eraserBomb: { damage: 31, radius: 1.7 } } }))
  const store = await mount(<StarlinkWeapon />)
  const { scene } = store.getState()
  const before = sceneCounts(scene)
  expect(before.visible).toBe(0)
  const watermark = nextMaterialId()

  let t = 0
  let maxVisible = 0
  let maxMeshes = before.meshes
  const run = async (frames) => {
    for (let frame = 0; frame < frames; frame += 1) {
      t += 1 / 60
      await act(async () => {
        store.getState().advance(t)
        for (const step of physicsSteps) step()
      })
      const counts = sceneCounts(scene)
      maxVisible = Math.max(maxVisible, counts.visible)
      maxMeshes = Math.max(maxMeshes, counts.meshes)
    }
  }
  await run(60 * 24) // 15번째 발사(≈15 s)에 추락, 길어야 ≈5 s
  const after = sceneCounts(scene)
  // 슬롯 트리는 처음 그대로(추락 슬롯은 끝난 뒤 다시 떼어졌다), 재질도 새로 생기지 않았다.
  expect(after.meshes).toBe(before.meshes)
  expect(after.materials).toBe(before.materials)
  expect(nextMaterialId()).toBe(watermark + 1)
  expect(maxVisible).toBeGreaterThan(0)
  expect(maxMeshes).toBeGreaterThan(before.meshes) // 추락하는 동안에만 추락 슬롯이 장면에 붙었다

  // 발사를 멈추면(카드 교체) 남은 낙뢰는 끝까지 떨어진다 — 예전처럼.
  const fires = sfxCount('starlinkFire')
  useGameStore.setState((s) => ({ weapons: { ...s.weapons, starlink: { ...s.weapons.starlink, active: false } } }))
  await run(120)

  expect(fires).toBeGreaterThanOrEqual(20)
  const calls = applyRadialDamage.mock.calls
  expect(calls.length).toBe(fires * 3)
  for (const [arg] of calls) {
    expect(spots).toContainEqual({ x: arg.x, z: arg.z })
    expect(arg).toEqual({ x: arg.x, z: arg.z, radius: base.strikeRadius, damage: base.damage, knockback: 1.4, knockbackMs: 80, critChance: base.critChance, critMultiplier: base.critMultiplier })
  }
  expect(sfxCount('starlinkHit')).toBe(fires * 3)
  // 추락 한 번: 낙하음·폭발음 각 1회, 착지 충격은 물리 스텝에서 지우개 폭탄 위력으로 한 번.
  expect(sfxCount('starlinkFall')).toBe(1)
  expect(sfxCount('starlinkExplosion')).toBe(1)
  expect(applyEraserBombImpact).toHaveBeenCalledTimes(1)
  expect(applyEraserBombImpact.mock.calls[0][0]).toMatchObject({ damage: 31, radius: 1.7, ignoreSightBlock: true })

  expect(getEffectSlotPool('starlink-strike').capacity).toBe(STARLINK_STRIKE_SLOTS)
  expect(getEffectSlotPool('starlink-strike').takeovers).toBe(0)
  expect(getEffectSlotPool('starlink-crash').capacity).toBe(STARLINK_CRASH_SLOTS)
  expect(getEffectSlotPool('starlink-crash').takeovers).toBe(0)
  // 비활성 + 남은 항목 없음 → 슬롯도 내려갔다(예전처럼 null).
  expect(sceneCounts(scene).meshes).toBe(0)
  for (const stub of stubs) stub.dispose()
})
