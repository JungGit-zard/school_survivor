// @vitest-environment jsdom
// AUDIT gap 20 (2026-12-20): Matilda's 31 parts reuse cached box geometry and Matilda-private shared materials,
// so a mid-run spawn builds no new materials and an unmount disposes nothing that the next spawn needs.
import React, { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import MatildaMesh, { getMatildaMaterialCount } from './MatildaMesh.jsx'

async function mount(element) {
  const { createRoot, extend } = await import('@react-three/fiber')
  extend(THREE)
  const root = createRoot(document.createElement('canvas'))
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn() }
  let scene = null
  await root.configure({ gl, frameloop: 'never', size: { width: 64, height: 64, top: 0, left: 0 }, dpr: 1, onCreated: (state) => { scene = state.scene } })
  await act(async () => { root.render(element) })
  return { root, scene }
}

const meshesOf = (scene) => { const out = []; scene.traverse((o) => { if (o.isMesh) out.push(o) }); return out }

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ fillRect() {} }))
})
afterEach(() => { vi.restoreAllMocks(); delete globalThis.IS_REACT_ACT_ENVIRONMENT })

describe('MatildaMesh shared resources', () => {
  it('reuses geometry and materials across spawns and never disposes them on unmount', async () => {
    const first = await mount(<MatildaMesh faceTextureUrl={null} />)
    const firstMeshes = meshesOf(first.scene)
    expect(firstMeshes).toHaveLength(62) // 31 parts x (hull + body), unchanged
    const materials = new Set(firstMeshes.map((m) => m.material))
    const materialCount = getMatildaMaterialCount()
    expect(materials.size).toBe(materialCount)
    expect(materialCount).toBeLessThan(20)
    const hulls = firstMeshes.filter((m) => m.material.side === THREE.BackSide)
    expect(new Set(hulls.map((m) => m.material)).size).toBe(1)
    expect(hulls[0].material.opacity).toBe(0.96)
    const dispose = vi.spyOn(hulls[0].material, 'dispose')
    await act(async () => first.root.unmount())
    expect(dispose).not.toHaveBeenCalled()

    const second = await mount(<MatildaMesh faceTextureUrl={null} />)
    const secondMeshes = meshesOf(second.scene)
    expect(getMatildaMaterialCount()).toBe(materialCount)
    secondMeshes.forEach((mesh, i) => {
      expect(mesh.material).toBe(firstMeshes[i].material)
      expect(mesh.geometry).toBe(firstMeshes[i].geometry)
    })
    await act(async () => second.root.unmount())
  })
})
