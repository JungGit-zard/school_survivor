// @vitest-environment jsdom
// 2026-12-05 Terry: "스테이지 6부터 보스의 상체와 다리가 완전히 분리되어 나온다" — 상체가 다리 위로 떠올랐다.
// 원인: 파트 그룹의 userData={{...}} prop이 다시 그릴 때마다(피격 플래시·자세 전환) userData를 새 객체로 바꿔
// Studio base(studioPartBasePosition)를 지웠고, StudioTunedGroup이 걷기 들썩임(bob)이 얹힌 지금 높이를 새 base로
// 다시 잡았다. 들썩임은 늘 0 이상이라 다시 잡을 때마다 몸통이 조금씩 올라가 다리에서 떨어졌다(실측 +0.16 모델 단위).
// 이 테스트는 게임과 같은 StudioTunedGroup 안에서 오래 싸우는 보스(재렌더 수십 번 + 걷기)를 흉내 내고
// 몸통 아래와 다리 위가 붙어 있는지, 몸통 피벗이 설계값에서 벗어나지 않는지 본다.
import React, { act } from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend, useThree } from '@react-three/fiber'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import StudioTunedGroup from './StudioTunedGroup.jsx'
import { MiniBossModel } from './MiniBossMesh.jsx'
import { buildMiniBoss } from '../lib/miniBossGeometry.js'
import { MINI_BOSS_TYPES, getMiniBossVisual } from '../lib/miniBossRoster.js'
import { readMiniZombieScene } from '../lib/miniZombieGeometry.js'
import { commitFirebaseStudioRuntime } from '../lib/studioRuntimeState.js'

extend(THREE)
const GLB_URL = resolve(process.cwd(), 'src/assets/models/kenney_mini/mini_zombies_kenney.glb')
let gltf = null
let raw = null
beforeAll(async () => {
  const bytes = readFileSync(GLB_URL)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  loader.register(() => ({ name: 'test_stub_textures', loadTexture: () => Promise.resolve(new THREE.Texture()) }))
  await MeshoptDecoder.ready
  const ab = new ArrayBuffer(bytes.byteLength)
  new Uint8Array(ab).set(bytes)
  gltf = await new Promise((done, fail) => loader.parse(ab, '', done, fail))
  raw = readMiniZombieScene(gltf.scene)
})

const roots = []
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ fillRect() {} }))
  commitFirebaseStudioRuntime({ tunings: {}, sfxTunings: {}, stageBossPreview: {}, decals: {}, propPlacements: {} }, { revision: 1 })
})
afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  vi.restoreAllMocks()
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

// 게임과 같은 감싸기: ZombieMesh가 MiniBossMesh를 StudioTunedGroup(보스 studioItemId) 안에 넣는다.
function Boss({ type, animPhase, hitFlash }) {
  return (
    <StudioTunedGroup itemId={getMiniBossVisual(type).studioItemId}>
      <MiniBossModel type={type} scene={gltf.scene} animPhase={animPhase} hitFlash={hitFlash} />
    </StudioTunedGroup>
  )
}

async function mountBoss(type) {
  const root = createRoot(document.createElement('canvas'))
  roots.push(root)
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn() }
  await root.configure({ gl, frameloop: 'never', size: { width: 360, height: 640, top: 0, left: 0 }, dpr: 1 })
  let state
  function Probe() { state = useThree(); return null }
  const render = async (props) => act(async () => { root.render(<><Probe /><Boss type={type} {...props} /></>); await new Promise((r) => setTimeout(r, 0)) })
  await render({ animPhase: 'normal', hitFlash: false })
  return { state: () => state, render }
}

// 모델 단위(보스 루트 기준) 몸통 아래 · 다리 위 높이. 몸통 회전(자세)은 빼고 본다 — 피벗 위치만의 문제다.
function gap(scene, type) {
  const root = scene.getObjectByName(`miniBoss${type}Root`)
  const torsoRig = scene.getObjectByName(`miniBoss${type}_torsoRig`)
  const saved = torsoRig.rotation.clone()
  torsoRig.rotation.set(0, 0, 0)
  root.updateWorldMatrix(true, true)
  const inRoot = new THREE.Matrix4().copy(root.matrixWorld).invert()
  const box = (name) => {
    const mesh = scene.getObjectByName(name)
    const b = mesh.geometry.boundingBox ?? (mesh.geometry.computeBoundingBox(), mesh.geometry.boundingBox)
    return b.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inRoot, mesh.matrixWorld))
  }
  const torso = box(`miniBoss${type}_torso`)
  const legTop = Math.max(box(`miniBoss${type}_legL`).max.y, box(`miniBoss${type}_legR`).max.y)
  torsoRig.rotation.copy(saved)
  return { torsoBottom: torso.min.y, legTop }
}

const S6_PLUS = MINI_BOSS_TYPES // B10(S5) · B05(S6) · B11(S7, S8 B12가 같은 몸 열쇠를 빌린다) 모두 같은 경로

describe('Mini boss torso stays attached to the legs', () => {
  it.each(S6_PLUS)('%s: torso bottom sits on the leg tops at rest (built geometry)', (type) => {
    const built = buildMiniBoss(raw, type, null)
    const part = (k) => built.parts.find((p) => p.key === k)
    const torsoBottom = part('torso').pivot[1] + part('torso').geometry.boundingBox.min.y
    const legTop = Math.max(...['legL', 'legR'].map((k) => part(k).pivot[1] + part(k).geometry.boundingBox.max.y))
    // 다리 윗부분은 몸통 속으로 조금 들어간다(겹침 = 붙어 있음). 틈은 0이어야 한다.
    expect(torsoBottom).toBeLessThanOrEqual(legTop + 1e-6)
  })

  it.each(S6_PLUS)('%s: torso does not climb off the legs over a long fight (re-renders + walk cycle)', async (type) => {
    const pivotY = buildMiniBoss(raw, type, null).parts.find((p) => p.key === 'torso').pivot[1]
    const boss = await mountBoss(type)
    const phases = ['normal', 'warn', 'normal', 'stun', 'normal', 'charge']
    let t = 1000
    for (let i = 0; i < 60; i += 1) {
      // 피격 플래시 켜기/끄기와 자세 전환 = 게임에서 보스가 맞을 때마다 일어나는 재렌더
      await boss.render({ animPhase: phases[Math.floor(i / 10) % phases.length], hitFlash: i % 2 === 0 })
      // 걷기 박자 여러 지점(들썩임 0~최대)
      await act(async () => { for (let k = 0; k < 3; k += 1) { t += 37; boss.state().advance(t) } })
    }
    await boss.render({ animPhase: 'normal', hitFlash: false })
    for (let k = 0; k < 12; k += 1) {
      await act(async () => { t += 41; boss.state().advance(t) })
      const scene = boss.state().scene
      const torsoRig = scene.getObjectByName(`miniBoss${type}_torsoRig`)
      // 걷기 들썩임은 최대 0.006(모델 단위)뿐 — 피벗에서 그 이상 떠오르면 안 된다.
      expect(torsoRig.position.y - pivotY).toBeGreaterThanOrEqual(-1e-6)
      expect(torsoRig.position.y - pivotY).toBeLessThanOrEqual(0.0061)
      const { torsoBottom, legTop } = gap(scene, type)
      expect(torsoBottom - legTop).toBeLessThanOrEqual(0.0061)
    }
  })
})
