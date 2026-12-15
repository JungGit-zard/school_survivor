// @vitest-environment jsdom
// 2026-12-15 실기기 크래시 회귀 고정: 손 소품의 얼린 userData에 Studio가 기준 자세를 쓰다
// "Cannot add property studioPartBaseScale, object is not extensible"로 보스 등장 순간 게임 화면이 통째로 죽었다.
// 게임과 같은 조합(BossPropRefsContext + 실제 ZombieMesh)으로 보스 1~4를 띄운다.
import { act } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'
vi.mock('../../lib/toon.js', async (importOriginal) => {
  const actual = await importOriginal()
  const T = await import('three')
  return {
    ...actual,
    getCachedToonMat: () => new T.MeshBasicMaterial(),
    getCachedOutlineMat: () => new T.MeshBasicMaterial({ side: T.BackSide }),
  }
})
// 게임에서는 스테이지 4 투사체 층이 이 재질을 만든다. 없으면 B04 손 소품이 마운트되지 않아 검사가 비어 버린다.
vi.mock('../../lib/chefIngredientMaterials.js', async (importOriginal) => {
  const T = await import('three')
  const mats = { body: new T.MeshBasicMaterial(), outline: new T.MeshBasicMaterial() }
  return { ...(await importOriginal()), getChefIngredientMaterials: () => mats }
})
import ZombieMesh from '../ZombieMesh.jsx'
import { BossPropRefsContext, createBossPropRefs } from './bossPropRefs.js'

extend(THREE)
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const roots = []
afterEach(async () => { for (const r of roots.splice(0)) await act(async () => r.unmount()) })

async function mount(element) {
  const root = createRoot(document.createElement('canvas'))
  roots.push(root)
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    shadowMap: {}, domElement: document.createElement('canvas'), dispose: vi.fn() }
  root.configure({ gl, frameloop: 'never', size: { width: 100, height: 100, top: 0, left: 0 } })
  let store
  await act(async () => { store = root.render(element) })
  return store.getState()
}

const REF_NAMES = ['groupRef', 'chargeStateRef', 'chargeStateElapsedRef', 'enemyAgeMsRef', 'mathSwingFanRef', 'compassRef',
  'attendanceSlamRef', 'rollCallRef', 'b02BlockadeRef', 'b03ShuttleRef', 'dodgeRef', 'b04SoupBlastRef', 'soupChainRef',
  'panFanRef', 'panEggsRef', 'chefPhaseRef', 'chefTelegraphElapsedRef', 'b04NextIngredientRef']

it.each([['B01', null], ['B02', null], ['B03', 'b03-held-dodgeballs'], ['B04', 'b04-held-props']])(
  '%s appears in game with its hand props without crashing',
  async (type, propName) => {
    const refs = createBossPropRefs(Object.fromEntries(REF_NAMES.map((name) => [name, { current: null }])))
    const state = await mount(<BossPropRefsContext.Provider value={refs}><ZombieMesh type={type} /></BossPropRefsContext.Provider>)
    const captured = []
    state.scene.traverse((o) => { if (o.userData.studioPartBasePosition) captured.push(o) })
    expect(captured.length).toBeGreaterThan(5)
    if (propName) expect(state.scene.getObjectByName(propName)?.userData.studioPartBasePosition).toBeTruthy()
    // 기준 자세는 오브젝트마다 따로 가져야 한다(얼린 상수를 같이 쓰는 소품끼리 섞이면 안 된다).
    expect(new Set(captured.map((o) => o.userData)).size).toBe(captured.length)
  },
)
