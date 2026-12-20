import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import {
  STAGE_ENTRY_PREWARM_ROOT, STAGE_ENTRY_WARMUP_MAX_HOLD_MS, STAGE_ENTRY_WARMUP_MAX_PASSES, drawHiddenPrewarmOnce, isStageEntryWarmupPending, runStageEntryWarmup, uploadSceneTextures, warmAlternateViews,
} from './StageEntryRuntimeDiagnostics.jsx'

// 가짜 렌더러: compile 한 번마다 programs에 add개를 더한다. materials = 그 패스가 기다릴 재질(→ currentProgram).
function fakeGl(adds, materials = new Map()) {
  const programs = []
  let call = 0
  return {
    info: { programs },
    calls: () => call,
    properties: { get: (m) => ({ currentProgram: materials.get(m) }) },
    compile: vi.fn(() => { for (let i = 0; i < (adds[call] ?? 0); i += 1) programs.push({}); call += 1; return new Set(materials.keys()) }),
  }
}

describe('stage-entry shader warm-up', () => {
  it('is pending for a gameKey until its warm-up finished', () => {
    expect(isStageEntryWarmupPending(123456)).toBe(true)
  })

  it('repeats compile until a pass creates no new program (late Suspense children)', async () => {
    const gl = fakeGl([40, 3, 0, 9])
    await expect(runStageEntryWarmup({ gl, scene: {}, camera: {}, isCancelled: () => false })).resolves.toBe('compiled')
    expect(gl.calls()).toBe(3)
  })

  it('a warm cache (restart) releases after one pass', async () => {
    const gl = fakeGl([0])
    await runStageEntryWarmup({ gl, scene: {}, camera: {}, isCancelled: () => false })
    expect(gl.calls()).toBe(1)
  })

  it('never holds forever: pass cap and time cap', async () => {
    const gl = fakeGl(Array(50).fill(1))
    await runStageEntryWarmup({ gl, scene: {}, camera: {}, isCancelled: () => false })
    expect(gl.calls()).toBe(STAGE_ENTRY_WARMUP_MAX_PASSES)
    // 링크가 끝나지 않아도(컨텍스트 손실 등) 시간 상한이 지나면 timeout으로 풀어 준다.
    const hung = fakeGl([0], new Map([[{}, { isReady: () => false }]]))
    let t = 0
    const now = () => { t += STAGE_ENTRY_WARMUP_MAX_HOLD_MS / 4; return t }
    await expect(runStageEntryWarmup({ gl: hung, scene: {}, camera: {}, isCancelled: () => false, now })).resolves.toBe('timeout')
  })

  it('a material disposed while its program is still linking does not hold the next stage (7→8, 12-15)', async () => {
    const leaflet = {}
    const other = {}
    let polls = 0
    const materials = new Map([
      [leaflet, { isReady: () => { materials.delete(leaflet); return false } }], // 이전 보스 소품: 첫 확인 직후 버려진다
      [other, { isReady: () => (polls += 1) > 2 }],
    ])
    await expect(runStageEntryWarmup({ gl: fakeGl([0], materials), scene: {}, camera: {}, isCancelled: () => false })).resolves.toBe('compiled')
    expect(polls).toBe(3) // 살아 있는 재질은 끝까지 기다렸다
  })

  it('draws the hidden prewarm stubs once (driver state variants) and puts them back hidden and culled', () => {
    const scene = new THREE.Scene()
    const root = new THREE.Group(); root.name = STAGE_ENTRY_PREWARM_ROOT; root.visible = false
    const stub = new THREE.Mesh(); root.add(stub); scene.add(root)
    const seen = []
    const gl = { render: vi.fn(() => seen.push([root.visible, stub.frustumCulled])) }
    expect(drawHiddenPrewarmOnce(gl, scene, new THREE.PerspectiveCamera())).toBe(true)
    expect(seen).toEqual([[true, false]])
    expect(root.visible).toBe(false)
    expect(stub.frustumCulled).toBe(true)
  })

  it('compiles and draws each alternate view (bonus round: main hidden, round scene shown) once, then restores visibility and culling (S8 bus round, 12-21 sweep)', async () => {
    const scene = new THREE.Scene()
    const main = new THREE.Group(); main.userData.entryView = 'main'
    const round = new THREE.Group(); round.userData.entryView = 'busRampage'; round.visible = false
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())
    round.add(mesh)
    scene.add(main, round)
    const seen = []
    const gl = fakeGl([0])
    gl.compile.mockImplementation(() => { seen.push(['compile', main.visible, round.visible]); return new Set() })
    gl.render = vi.fn(() => { seen.push(['render', main.visible, round.visible, mesh.frustumCulled]) })
    await expect(warmAlternateViews({ gl, scene, camera: new THREE.PerspectiveCamera() })).resolves.toBe(1)
    expect(seen).toEqual([['compile', false, true], ['render', false, true, false]])
    expect([main.visible, round.visible, mesh.frustumCulled]).toEqual([true, false, true])
    // 다른 화면 구성이 없는 스테이지는 아무것도 하지 않는다.
    const plain = fakeGl([0]); plain.render = vi.fn()
    await expect(warmAlternateViews({ gl: plain, scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera() })).resolves.toBe(0)
    expect(plain.compile).not.toHaveBeenCalled()
  })

  it('uploads the bone texture of hidden skinned meshes at entry (stage 8 exit-bus driver, 12-20 late-load sweep)', () => {
    const bone = new THREE.Bone()
    const mesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())
    mesh.add(bone)
    mesh.bind(new THREE.Skeleton([bone]))
    const hidden = new THREE.Group()
    hidden.visible = false
    hidden.add(mesh)
    const scene = new THREE.Scene()
    scene.add(hidden)
    const uploaded = []
    uploadSceneTextures({ initTexture: (t) => uploaded.push(t) }, scene)
    expect(mesh.skeleton.boneTexture?.isDataTexture).toBe(true)
    expect(uploaded).toContain(mesh.skeleton.boneTexture)
  })
})
