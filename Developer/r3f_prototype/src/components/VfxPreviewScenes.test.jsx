// @vitest-environment jsdom
// VFX 모아보기 장면(H30) 검사: dev 페이지(src/vfxPreview.jsx)는 장면을 이 컴포넌트에서 가져와 그대로 7개를 띄우고,
// 컴포넌트는 import 때 아무것도 하지 않으며(스토어·DOM 쓰기 없음), 7개 장면이 실제 R3F 조정기에서 마운트된다.
// GPU 드라이버와 2D 캔버스만 대역이다.
import fs from 'node:fs'
import path from 'node:path'
import React, { act } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'
import { useGameStore } from '../store/useGameStore.js'

const phaseBefore = useGameStore.getState().phase
const {
  VFX_PREVIEW_SCENES, VFX_PREVIEW_SCENE_IDS, VFX_PREVIEW_BURST_KINDS, VfxScene, clampVfxFreeze, vfxPreviewCamera,
} = await import('./VfxPreviewScenes.jsx')
const { VFX_BURST } = await import('../lib/vfxBursts.js')

extend(THREE)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const roots = []

beforeAll(() => {
  // jsdom에는 2D 캔버스가 없다 — 바닥 무늬 텍스처용 최소 대역.
  // 모든 메서드는 아무것도 안 하고, measureText는 폭을 돌려준다.
  HTMLCanvasElement.prototype.getContext = function getContext() {
    const values = {}
    return new Proxy(values, {
      get: (target, key) => (key in target ? target[key]
        : key === 'measureText' ? () => ({ width: 10 })
        : key === 'getImageData' || key === 'createImageData' ? () => ({ data: new Uint8ClampedArray(4) })
        : key === 'canvas' ? this
        : () => undefined),
      set: (target, key, value) => { target[key] = value; return true },
    })
  }
})
afterEach(async () => {
  await act(async () => { for (const r of roots.splice(0)) r.unmount() })
})

async function mountScene(scene) {
  const canvas = document.createElement('canvas')
  const gl = {
    render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn(),
  }
  const root = createRoot(canvas)
  roots.push(root)
  root.configure({ gl, frameloop: 'never', camera: vfxPreviewCamera(10), size: { width: 360, height: 640, top: 0, left: 0 }, dpr: 1 })
  let scene3d = null
  function Probe() {
    return <group ref={(g) => { if (g) scene3d = g.parent }} />
  }
  await act(async () => {
    root.render(<><VfxScene scene={scene} t={0.4} /><Probe /></>)
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
  return scene3d
}

describe('VfxPreviewScenes (H30)', () => {
  it('importing the scenes writes nothing (no store phase change)', () => {
    expect(useGameStore.getState().phase).toBe(phaseBefore)
  })

  it('keeps the 7 dev-page scenes in order, with Korean names', () => {
    expect([...VFX_PREVIEW_SCENE_IDS]).toEqual(['hits', 'big', 'heal', 'levelup', 'guard', 'portal', 'trails'])
    for (const s of VFX_PREVIEW_SCENES) expect(s.ko).toMatch(/[가-힣]/)
  })

  it('the frozen burst scenes show every pooled burst kind (the onigiri twinkle runs in the trails scene)', () => {
    const kinds = Object.entries(VFX_BURST).filter(([name, v]) => v > 0 && name !== 'ONIGIRI_TWINKLE').map(([, v]) => v)
    expect([...VFX_PREVIEW_BURST_KINDS]).toEqual(expect.arrayContaining(kinds))
  })

  it('the dev page is now a thin mount of this component (same scene list, same URL params)', () => {
    const dev = fs.readFileSync(path.resolve(process.cwd(), 'src/vfxPreview.jsx'), 'utf8')
    expect(dev).toMatch(/from '\.\/components\/VfxPreviewScenes\.jsx'/)
    expect(dev).toMatch(/createRoot\(/)
    expect(dev).toMatch(/Q\.get\('scene'\)/)
    expect(dev).not.toMatch(/const LAYOUTS/)
    expect(clampVfxFreeze('x')).toBe(0.4)
    expect(clampVfxFreeze(2)).toBe(0.99)
    expect(vfxPreviewCamera(10).position).toEqual([0, 10 * 0.72, 10 * 0.72])
  })

  it.each(['hits', 'big', 'heal', 'levelup', 'guard', 'portal', 'trails'])('scene %s mounts in the real R3F reconciler', async (scene) => {
    const parent = await mountScene(scene)
    expect(parent).toBeTruthy()
    let meshes = 0
    parent.traverse((o) => { if (o.isMesh || o.isPoints || o.isInstancedMesh) meshes += 1 })
    expect(meshes).toBeGreaterThan(0)
  })
})
