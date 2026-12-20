// @vitest-environment jsdom
// #18: 궤도 텀블러의 몸통 외 파츠 6개를 파츠당 InstancedMesh 하나로 그린다. 텀블러별 몸통만 일반 메시로 남는다.
import { act } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend } from '@react-three/fiber'
import { useGameStore } from '../../store/useGameStore.js'
import { WEAPON_CATALOG } from '../../lib/weaponCatalog.js'
import { TumblerOrbit } from './Tumbler.jsx'

extend(THREE)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
HTMLCanvasElement.prototype.getContext = () => ({ fillRect() {} })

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
  return store
}

it('draws three orbiting tumblers with 3 body meshes + 6 instanced parts, at the old part positions', async () => {
  useGameStore.setState({ phase: 'playing', weapons: { tumbler: { ...WEAPON_CATALOG.tumbler.base, active: true, count: 3 } } })
  const store = await mount(<TumblerOrbit />)
  await act(async () => { store.getState().advance(0.5) })
  await act(async () => { store.getState().advance(0.55) })
  const { scene } = store.getState()
  scene.updateMatrixWorld(true)

  const pool = scene.getObjectByName('tumbler-pool')
  expect(pool.children).toHaveLength(6)
  const visibleMeshes = []
  scene.traverseVisible((o) => { if (o.isMesh) visibleMeshes.push(o) })
  // 예전: 텀블러당 7개 × 3 = 21 draw call. 지금: 몸통 3 + 인스턴스 6.
  expect(visibleMeshes).toHaveLength(9)
  expect(visibleMeshes.filter((o) => o.isInstancedMesh)).toHaveLength(6)

  // 숨긴 원래 파츠의 월드 행렬 = 인스턴스 행렬이어야 한다(파츠 순서는 traverse 순서로 같다).
  const orbiters = scene.children.filter((o) => o.type === 'Group' && o.visible && o !== pool)
  expect(orbiters).toHaveLength(3)
  const m = new THREE.Matrix4()
  orbiters.forEach((orbiter, slot) => {
    const hidden = []
    orbiter.traverse((o) => { if (o.isMesh && !o.visible) hidden.push(o) })
    expect(hidden).toHaveLength(6)
    hidden.forEach((mesh, part) => {
      pool.children[part].getMatrixAt(slot, m)
      m.premultiply(pool.matrixWorld)
      const a = m.elements
      const b = mesh.matrixWorld.elements
      a.forEach((value, index) => expect(value).toBeCloseTo(b[index], 5))
    })
  })
})
