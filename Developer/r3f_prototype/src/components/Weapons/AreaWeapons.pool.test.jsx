// @vitest-environment jsdom
// graphics-methodology 3.2·3.3·3.8 (2026-12-21): 플라스크·지우개 폭탄·벨·우산은 발사·폭발·웅덩이·펄스마다 마운트하지 않는다.
// 무기를 집을 때 슬롯을 고정 개수만 마운트하고 사건은 그 슬롯을 다시 쓴다. 예열 뒤에는 재질을 하나도 새로 만들지 않고,
// 피해 호출은 예전과 같은 값·같은 횟수로 들어간다. 무기를 놓으면 공중의 것은 사라지고 다시 집어도 되살아나지 않는다.
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'

vi.mock('../../lib/sfxEvents.js', () => ({ emitSfx: vi.fn(), subscribeSfx: vi.fn(() => () => {}) }))
vi.mock('../../lib/vfxBursts.js', async (orig) => ({ ...(await orig()), spawnVfxBurst: vi.fn() }))
const target = vi.hoisted(() => ({ value: { x: 1.5, z: 0.4 } }))
vi.mock('../../lib/weaponTargeting.js', async (orig) => ({
  ...(await orig()),
  findBestSplashTarget: vi.fn(() => (target.value ? { ...target.value } : null)),
  applyRadialDamage: vi.fn(() => 1),
}))

import { useGameStore } from '../../store/useGameStore.js'
import { WEAPON_CATALOG } from '../../lib/weaponCatalog.js'
import { getRegisteredPrewarm } from '../../lib/runtimePrewarm.js'
import { applyRadialDamage } from '../../lib/weaponTargeting.js'
import { playerPos } from '../../lib/refs.js'
import { FLASK_ZONE_SLOTS, ScienceFlaskSplash } from './Flask.jsx'
import { EraserBombWeapon } from './EraserBomb.jsx'
import { BELL_KNOCKBACK, BellShockwave } from './Bell.jsx'
import { UMBRELLA_PULSE_SLOTS, UmbrellaGuardWeapon } from './UmbrellaGuard.jsx'

extend(THREE)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {} })

const roots = []
afterEach(async () => { for (const r of roots.splice(0)) await act(async () => r.unmount()) })
beforeEach(() => {
  vi.clearAllMocks()
  target.value = { x: 1.5, z: 0.4 }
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
  return { meshes: meshes.length, materials: materials.size, visible: meshes.filter((m) => { let n = m; while (n) { if (!n.visible) return false; n = n.parent } return true }).length }
}

function setWeapon(id, patch) {
  return act(async () => { useGameStore.setState((s) => ({ weapons: { ...s.weapons, [id]: { ...s.weapons[id], ...patch } } })) })
}

// Mounts the weapon, fires it for `seconds`, and checks the scene never grows and no material is created after warm-up.
async function runPooled({ prewarmKey, id, Weapon, overrides, seconds, stageId = 'stage1', after }) {
  const stub = getRegisteredPrewarm(prewarmKey).create()
  useGameStore.setState({ phase: 'playing', currentStageId: stageId, weapons: { [id]: { ...WEAPON_CATALOG[id].base, active: true, ...overrides } } })
  const store = await mount(<Weapon />)
  const { scene } = store.getState()
  const before = sceneCounts(scene)
  // Only the weapon's own persistent model (the floating bell) is on screen before the first shot.
  const idle = before.visible
  if (id !== 'bell') expect(idle).toBe(0)
  let watermark = nextMaterialId()
  // Re-acquiring a dropped weapon remounts it: StudioTunedGroup makes fresh tuned clones of the model materials
  // (ref-counted, disposed with the old mount — the old code did this on every shot). Slot materials are module-level.
  const rebase = () => { watermark = nextMaterialId() }
  let t = 0
  let maxVisible = 0
  const advance = async (secs) => {
    for (let frame = 0; frame < Math.round(secs * 60); frame += 1) {
      t += 1 / 60
      await act(async () => { store.getState().advance(t) })
      maxVisible = Math.max(maxVisible, sceneCounts(scene).visible - idle)
    }
  }
  await advance(seconds)
  if (after) await after({ advance, scene, idle, rebase })
  const end = sceneCounts(scene)
  expect(end.meshes).toBe(before.meshes)
  expect(end.materials).toBe(before.materials)
  expect(nextMaterialId()).toBe(watermark + 1)
  expect(maxVisible).toBeGreaterThan(0)
  stub.dispose()
  return { scene, advance }
}

const callsWith = (predicate) => applyRadialDamage.mock.calls.map(([arg]) => arg).filter(predicate)

describe('area weapons draw through fixed slot pools', () => {
  it('science flask: flasks, splashes and chemical zones reuse slots; blast and zone-tick damage unchanged', async () => {
    const base = WEAPON_CATALOG.scienceFlask.base
    await runPooled({
      prewarmKey: 'weapon-fx:Flask.jsx', id: 'scienceFlask', Weapon: ScienceFlaskSplash, overrides: { cooldown: 500 }, seconds: 16, stageId: 'stage3',
      after: async ({ advance, scene }) => {
        target.value = null // no new throws: let every zone run out
        await advance(7)
        expect(sceneCounts(scene).visible).toBe(0)
      },
    })
    const blasts = callsWith((a) => a.knockback === 2.8)
    const ticks = callsWith((a) => a.knockback === 0)
    expect(blasts.length).toBeGreaterThanOrEqual(9) // a throw every ~1.55 s flight
    for (const a of blasts) {
      expect(a).toEqual({ x: 1.5, z: 0.4, radius: base.radius, damage: base.damage, knockback: 2.8, knockbackMs: 100,
        canCrit: false, damageType: 'explosive', attackTags: ['radial', 'explosive', 'chemical'], weaponKey: 'scienceFlask' })
    }
    // Each 5 s zone ticks once a second, 4 times, then ends — whether or not it had a visual slot.
    expect(ticks.length).toBe(blasts.length * 4)
    for (const a of ticks) {
      expect(a).toEqual({ x: 1.5, z: 0.4, radius: base.zoneRadius, damage: base.zoneTickDamage, knockback: 0, knockbackMs: 0,
        critChance: base.critChance, critMultiplier: base.critMultiplier, weaponKey: 'scienceFlask' })
    }
    expect(FLASK_ZONE_SLOTS).toBeGreaterThanOrEqual(Math.ceil((base.zoneDurationMs * 1.25 + 4000) / 1550))
  }, 60000)

  it('eraser bomb: erasers and dust reuse slots; impact damage unchanged', async () => {
    const base = WEAPON_CATALOG.eraserBomb.base
    await runPooled({ prewarmKey: 'weapon-fx:EraserBomb.jsx', id: 'eraserBomb', Weapon: EraserBombWeapon, overrides: { cooldown: 500 }, seconds: 16 })
    const hits = callsWith(() => true)
    expect(hits.length).toBeGreaterThanOrEqual(7) // one every 2 s flight
    for (const a of hits) {
      expect(a).toMatchObject({ x: 1.5, z: 0.4, radius: base.radius, damage: base.damage, knockback: 2.5, knockbackMs: 120,
        deathStyleOverride: 'shatter5', canCrit: false, damageType: 'explosive' })
    }
  }, 60000)

  it('bell: pulse rings and notes reuse slots; the shockwave still hits on every ring', async () => {
    const base = WEAPON_CATALOG.bell.base
    await runPooled({ prewarmKey: 'weapon-fx:Bell.jsx', id: 'bell', Weapon: BellShockwave, overrides: { cooldown: 700 }, seconds: 12 })
    const hits = callsWith(() => true)
    // a ring every 0.7 s (the clock's float rounding can push the last one past 12 s) — same count as the old Bell
    expect(hits.length).toBeGreaterThanOrEqual(Math.floor(12 / 0.7) - 1)
    expect(hits.length).toBeLessThanOrEqual(Math.floor(12 / 0.7))
    for (const a of hits) {
      expect(a).toMatchObject({ radius: base.radius, damage: base.damage, knockback: BELL_KNOCKBACK, knockbackMs: 180, vfxKey: 'bell' })
    }
  }, 60000)

  it('umbrella guard: umbrellas and bursts reuse slots; the burst damage is unchanged', async () => {
    const base = WEAPON_CATALOG.umbrellaGuard.base
    await runPooled({ prewarmKey: 'weapon-fx:UmbrellaGuard.jsx', id: 'umbrellaGuard', Weapon: UmbrellaGuardWeapon, overrides: { cooldown: 2000 }, seconds: 12 })
    const bursts = callsWith(() => true)
    expect(bursts.length).toBe(6) // opened at t≈0, 2, 4, ... and each bursts 1.62 s later
    for (const a of bursts) {
      expect(a).toEqual({ x: 0, z: 0, radius: base.radius, damage: base.damage, knockback: base.knockback, knockbackMs: base.knockbackMs,
        canCrit: false, damageType: 'explosive', attackTags: ['radial', 'explosive', 'guard'] })
    }
  }, 60000)

  it('umbrella guard: Rosari shows through the open canopy, only rim and ribs stay solid, and the see-through cloth is warmed up', async () => {
    const stub = getRegisteredPrewarm('weapon-fx:UmbrellaGuard.jsx').create()
    const warmed = new Set()
    stub.object.traverse((o) => { if (o.isMesh) warmed.add(o.material) })
    const { scene } = await runPooled({ prewarmKey: 'weapon-fx:UmbrellaGuard.jsx', id: 'umbrellaGuard', Weapon: UmbrellaGuardWeapon, overrides: {}, seconds: 1 })
    // 머리 위를 덮을 만큼 큰 파츠 = 천 8장과 테두리·살(자루·터짐 고리는 반지름 0.5 미만, 꽃·물방울·터짐 조각은 아주 작게 줄인 공과 상자).
    const wide = []
    scene.traverse((o) => { if (o.isMesh && o.scale.x > 0.1 && o.geometry.type !== 'BoxGeometry') { o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius > 0.5) wide.push(o.material) } })
    const cloth = wide.filter((m) => m.transparent)
    expect(cloth).toHaveLength(8 * UMBRELLA_PULSE_SLOTS)
    for (const m of cloth) {
      expect(m.opacity).toBeLessThanOrEqual(0.35)
      expect(warmed.has(m)).toBe(true)
    }
    const solid = wide.filter((m) => !m.transparent)
    expect(solid).toHaveLength(UMBRELLA_PULSE_SLOTS)
    for (const m of solid) expect(m.side).toBe(THREE.FrontSide) // 검은 외곽선 껍데기(BackSide)가 천 뒤를 채우지 않는다
    stub.dispose()
  }, 60000)

  it('umbrella guard: a new umbrella still replaces one that has not burst yet (no burst, as before)', async () => {
    await runPooled({ prewarmKey: 'weapon-fx:UmbrellaGuard.jsx', id: 'umbrellaGuard', Weapon: UmbrellaGuardWeapon, overrides: { cooldown: 1000 }, seconds: 8 })
    expect(applyRadialDamage).not.toHaveBeenCalled()
  }, 60000)

  it.each([
    ['scienceFlask', 'weapon-fx:Flask.jsx', ScienceFlaskSplash],
    ['eraserBomb', 'weapon-fx:EraserBomb.jsx', EraserBombWeapon],
    ['umbrellaGuard', 'weapon-fx:UmbrellaGuard.jsx', UmbrellaGuardWeapon],
    ['bell', 'weapon-fx:Bell.jsx', BellShockwave],
  ])('%s dropped mid-effect -> re-acquired: nothing from before comes back and no extra damage', async (id, prewarmKey, Weapon) => {
    await runPooled({
      prewarmKey, id, Weapon, overrides: { cooldown: 300 }, seconds: 0.5,
      after: async ({ advance, scene, idle, rebase }) => {
        // the first shot / pulse is on screen
        expect(sceneCounts(scene).visible).toBeGreaterThan(idle)
        const callsBefore = applyRadialDamage.mock.calls.length
        await setWeapon(id, { active: false, cooldown: 1e9 }) // no new shots after this one
        await advance(3)
        await setWeapon(id, { active: true })
        rebase()
        await advance(3)
        expect(sceneCounts(scene).visible).toBe(idle)
        expect(applyRadialDamage.mock.calls.length).toBe(callsBefore)
      },
    })
  }, 60000)
})
