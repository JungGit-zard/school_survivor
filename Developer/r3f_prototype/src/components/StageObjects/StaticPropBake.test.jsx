// @vitest-environment jsdom
// AUDIT gap 1 / 14 / 16 (12-20): Stage 1–5 static props drawn from one merged toon solid + one merged hull
// per render-state run. Counts are scene-graph draw calls (visible, camera layer), GPU stubbed.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend, useThree } from '@react-three/fiber'
import { saveStudioTunings } from '../../lib/graphicsStudioConfig.js'
import { commitFirebaseStudioRuntime } from '../../lib/studioRuntimeState.js'
import { classifyStaticPropMesh, countStaticPropDrawCalls, STATIC_PROP_BAKE_SOLID_CACHE_KEY } from '../../lib/staticPropBake.js'
import { STAGE_OBJECT_PLACEMENTS } from './stageObjectPlacements.js'
import PressureCauldron, { PressureCauldronModel } from './PressureCauldron.jsx'
import { collectStaticShadowMeshes } from '../StagePlanarShadows.jsx'
import StageObjectLayer from './StageObjectLayer.jsx'
import StaticPropBake from './StaticPropBake.jsx'
import Stage5StaffroomDecor from '../Stage5StaffroomDecor.jsx'
import ClassroomDesk from './ClassroomDesk.jsx'
import StageVendingMachine from '../StageVendingMachine.jsx'

vi.mock('../../lib/kaykitFurniture.js', async (importOriginal) => {
  const actual = await importOriginal()
  const { getKaykitTestScene } = await import('../../lib/kaykitFurniture.testUtil.js')
  return { ...actual, useKaykitFurniture: () => actual.getKaykitFurnitureAssets(getKaykitTestScene()) }
})

extend(THREE)
const roots = []

async function mount(element) {
  const root = createRoot(document.createElement('canvas'))
  roots.push(root)
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn() }
  await root.configure({ gl, frameloop: 'never', size: { width: 360, height: 640, top: 0, left: 0 }, dpr: 1 })
  let state
  function Probe() { state = useThree(); return null }
  await act(async () => { root.render(<><Probe />{element}</>); await new Promise((r) => setTimeout(r, 0)) })
  return { state, root }
}

const calls = async (element) => {
  const { state } = await mount(element)
  return countStaticPropDrawCalls(state.scene, state.camera.layers)
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ fillRect() {}, fillText() {}, measureText: () => ({ width: 10 }) }))
  commitFirebaseStudioRuntime({ tunings: {}, sfxTunings: {}, stageBossPreview: {}, decals: {}, propPlacements: {} }, { revision: 1 })
})
afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  vi.restoreAllMocks()
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

describe('static prop bake', () => {
  // Every registered stage, present and future: no per-stage list anywhere in the bake.
  const STAGES = Object.keys(STAGE_OBJECT_PLACEMENTS)

  it.each(STAGES)('%s props draw far fewer calls baked', async (stageId) => {
    const before = await calls(<StageObjectLayer stageId={stageId} bake={false} />)
    const after = await calls(<StageObjectLayer stageId={stageId} />)
    console.info(`[static-prop-bake] ${stageId} prop draw calls ${before} -> ${after}`)
    expect(after).toBeLessThanOrEqual(before)
    if (before >= 20) expect(after).toBeLessThanOrEqual(Math.ceil(before / 4))
  })

  // Guard: a static, bakeable part may only reach the screen through the bake. The only parts left live are
  // the ones a prop itself marks as moving (userData.noStaticPropBake) or that cannot merge (textures,
  // instancing, transparency). A new stage or prop type that slips past the bake fails here.
  it.each(STAGES)('%s leaves no static bakeable part outside the bake', async (stageId) => {
    const { state } = await mount(<StageObjectLayer stageId={stageId} />)
    const leaks = []
    const visit = (object, live) => {
      if (!object.visible) return
      const isLive = live || object.userData.noStaticPropBake === true
      if (object.isMesh && !isLive && !object.userData.staticPropBaked && object.layers.test(state.camera.layers) && classifyStaticPropMesh(object)) {
        leaks.push(object.name || object.parent?.name || object.type)
      }
      for (const child of object.children) visit(child, isLive)
    }
    visit(state.scene, false)
    expect(leaks).toEqual([])
  })

  // Guard (2026-12-22): the hidden sources of a baked stage must not recompose their matrices every frame. On the A24 that
  // cost about 0.4 ms a frame per 1000 objects, so a stage with more props ran slower although it drew no more calls.
  it.each(STAGES)('%s hidden prop sources cost no matrix work per frame', async (stageId) => {
    const { state } = await mount(<StageObjectLayer stageId={stageId} />)
    state.scene.updateMatrixWorld()
    const composed = vi.spyOn(THREE.Object3D.prototype, 'updateMatrix')
    state.scene.updateMatrixWorld()
    const hidden = composed.mock.contexts.filter((object) => {
      for (let node = object.parent; node; node = node.parent) if (node.userData.staticPropBakeHidden) return true
      return false
    })
    expect(hidden.length).toBe(0)
  })

  it('a pressure cauldron bakes its fixed body; needle, glow lamps and steam stay live', async () => {
    const live = await calls(<PressureCauldronModel />)
    const { state } = await mount(<PressureCauldron />)
    const baked = countStaticPropDrawCalls(state.scene, state.camera.layers)
    console.info(`[static-prop-bake] pressure cauldron draw calls ${live} -> ${baked}`)
    expect(baked).toBeLessThan(live / 4)
    const needleMesh = state.scene.getObjectByName('pressure-cauldron-gauge-and-red-indicator').children.find((child) => child.userData.noStaticPropBake)
    expect(needleMesh).toBeTruthy()
    expect(state.scene.getObjectByName('pressure-cauldron-bake-merged').children.length).toBeGreaterThan(0)
  })

  it('stage 5 staff room decor and the vending machine', async () => {
    const decorBefore = await calls(<Stage5StaffroomDecor />)
    const decorAfter = await calls(<StaticPropBake bakeKey="stage5"><Stage5StaffroomDecor /></StaticPropBake>)
    console.info(`[static-prop-bake] stage5 decor draw calls ${decorBefore} -> ${decorAfter}`)
    expect(decorAfter).toBeLessThan(decorBefore)
    expect(await calls(<StageVendingMachine />)).toBe(2)
  })

  it('a desk is 26 calls live and 2 baked; Studio colour and part moves show up exactly in the bake', async () => {
    expect(await calls(<ClassroomDesk />)).toBe(26)
    const { state } = await mount(<StaticPropBake name="desk-bake"><ClassroomDesk /></StaticPropBake>)
    expect(countStaticPropDrawCalls(state.scene, state.camera.layers)).toBe(2)
    const merged = () => state.scene.getObjectByName('desk-bake-merged').children
    const solid = () => merged().find((mesh) => mesh.name.includes('-solid-'))
    expect(solid().material.customProgramCacheKey()).toBe(STATIC_PROP_BAKE_SOLID_CACHE_KEY)
    const yMax = () => { solid().geometry.computeBoundingBox(); return solid().geometry.boundingBox.max.y }
    const before = yMax()
    await act(async () => {
      saveStudioTunings({ 'stage-object-desk': { positionY: 0.25, color: '#ff0000', colorStrength: 1 } })
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(yMax() - before).toBeCloseTo(0.25, 5)
    // Every live source part's tuned colour is in the baked colour buffer.
    const colors = solid().geometry.attributes.color.array
    const live = []
    state.scene.getObjectByName('desk-bake-source').traverse((o) => { if (o.isMesh && o.material.isMeshToonMaterial) live.push(o.material.color) })
    expect(live.length).toBeGreaterThan(0)
    for (const color of live) {
      let found = false
      for (let i = 0; i < colors.length && !found; i += 3) found = Math.abs(colors[i] - color.r) < 1e-6 && Math.abs(colors[i + 1] - color.g) < 1e-6 && Math.abs(colors[i + 2] - color.b) < 1e-6
      expect(found).toBe(true)
    }
  })

  it('hidden sources still cast the static planar shadow, merged meshes do not', async () => {
    const { state } = await mount(<group name="stage-floor-root"><StaticPropBake name="desk-bake"><ClassroomDesk /></StaticPropBake></group>)
    const casters = collectStaticShadowMeshes(state.scene).meshes
    expect(casters.length).toBeGreaterThan(0)
    expect(casters.every((mesh) => !mesh.userData.staticPropBaked)).toBe(true)
  })
})
