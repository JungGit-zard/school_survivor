// @vitest-environment jsdom
// graphics-methodology 3.2·3.3·3.8: 선긋기 절단선·긋는 동작 모델은 그을 때마다 마운트하지 않는다. 무기 장착 때 절단선 슬롯과
// 모델 하나를 마운트해 두고 다시 쓴다. 예열 뒤에는 재질을 하나도 새로 만들지 않고, 직격·통과 판정 인자는 예전 그대로다.
import { act } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'

vi.mock('../../lib/sfxEvents.js', () => ({ emitSfx: vi.fn(), subscribeSfx: vi.fn(() => () => {}) }))
vi.mock('../../lib/lineDraw.js', async (orig) => ({
  ...(await orig()),
  applyLineDrawStrike: vi.fn(),
  // 살아 있는 선마다 가끔 적이 가로지른다(번쩍임 슬롯도 돈다).
  updateCutLineCrossings: vi.fn((runtime, { onCut }) => {
    if (Math.random() < 0.05) for (const line of runtime.lines) onCut({ x: line.ax + 0.5, z: line.az + 0.5, line })
  }),
}))

import { useGameStore } from '../../store/useGameStore.js'
import { WEAPON_CATALOG } from '../../lib/weaponCatalog.js'
import { getRegisteredPrewarm } from '../../lib/runtimePrewarm.js'
import { getEffectSlotPool } from '../../lib/effectSlotPool.js'
import { applyLineDrawStrike, updateCutLineCrossings } from '../../lib/lineDraw.js'
import { emitSfx } from '../../lib/sfxEvents.js'
import { playerPos } from '../../lib/refs.js'
import { LINE_DRAW_TRAIL_SLOTS, LineDrawWeapon } from './LineDraw.jsx'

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

it('draws many cut lines and swings through fixed slots, with no new material after warm-up', async () => {
  const stub = getRegisteredPrewarm('weapon-fx:LineDraw.jsx').create()
  const base = WEAPON_CATALOG.lineDraw.base
  // 쿨다운 1000 ms, 지속 2000 ms → 선이 동시에 2~3개 남는다.
  useGameStore.setState({ phase: 'playing', weapons: { lineDraw: { ...base, active: true, cooldown: 1000 } } })
  const store = await mount(<LineDrawWeapon />)
  const { scene } = store.getState()
  const before = sceneCounts(scene)
  expect(before.visible).toBe(0)
  const watermark = nextMaterialId()
  const pool = getEffectSlotPool('line-draw-trail')
  expect(pool.capacity).toBe(LINE_DRAW_TRAIL_SLOTS)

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
  expect(maxLive).toBeGreaterThanOrEqual(2)
  expect(maxLive).toBeLessThanOrEqual(3)
  expect(pool.takeovers).toBe(0)

  // 직격은 긋기마다 한 번, 예전 인자 그대로.
  const strikes = applyLineDrawStrike.mock.calls
  expect(strikes.length).toBeGreaterThanOrEqual(15)
  for (const [arg] of strikes) {
    expect(arg).toEqual(expect.objectContaining({ range: base.range, width: base.width, damage: base.damage, knockback: 0,
      critChance: base.critChance, critMultiplier: base.critMultiplier }))
  }
  expect(emitSfx.mock.calls.filter(([e]) => e.id === 'lineDrawSlash')).toHaveLength(strikes.length)
  for (const [, opts] of updateCutLineCrossings.mock.calls) {
    expect(opts).toEqual(expect.objectContaining({ damage: base.lineCrossDamage, cooldownMs: base.lineCrossCooldownMs, knockback: 0 }))
  }
  expect(emitSfx.mock.calls.filter(([e]) => e.id === 'lineDrawExpire').length).toBeGreaterThan(0)
  stub.dispose()
})
