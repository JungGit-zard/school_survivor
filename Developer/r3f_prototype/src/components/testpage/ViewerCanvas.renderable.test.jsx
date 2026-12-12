// @vitest-environment jsdom
// 그래픽 뷰어의 스튜디오 모델 버튼마다 "화면에 무언가 보이는가"를 GPU 없는 가짜 R3F 루트로 확인한다.
// 2026-12-13 폰 QA: 금화·보물 상자·탈출구·스타링크 추락 1·2·비키티 커터·선 긋기 버튼이 빈 화면이었다.
// 뷰어가 실제로 캔버스에 넣는 내용(오버라이드 장면 또는 GraphicsStudioPreview의 장면)을 그대로 마운트하고,
// 뷰어와 같은 phase로 프레임을 돌린 뒤, 보이는 메시가 세로 폰 화면(360x640) 안에 일정 크기 이상 들어오는지 본다.
// 시간에 따라 움직이는 장면(스타링크 추락 등)은 여러 시점에서 재고, 절반 이상에서 보여야 통과한다.
import React, { Suspense, act } from 'react'
import * as THREE from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 미리보기가 가진 <Canvas>는 안의 장면만 그대로 내보낸다(바깥 가짜 R3F 루트에 그려진다). 궤도 조작·HTML 라벨은 GPU·DOM이 필요해 뺀다.
vi.mock('@react-three/fiber', async (importOriginal) => ({
  ...(await importOriginal()),
  Canvas: ({ children }) => <>{children}</>,
}))
vi.mock('@react-three/drei', async (importOriginal) => ({
  ...(await importOriginal()),
  OrbitControls: () => null,
  Html: () => null,
}))

const { createRoot, extend, useThree } = await import('@react-three/fiber')
const { default: GraphicsStudioPreview, getPreviewFrame } = await import('../GraphicsStudioPreview.jsx')
const { ModelScene, STUDIO_VIEW_OVERRIDES, VIEWER_STATIC_PHASE, measureVisibleBox, viewerWantsStaticPhase } = await import('./ViewerCanvas.jsx')
const { default: VISUALS } = await import('./sections/visuals.js')
const { DEFAULT_STUDIO_TUNING, GRAPHICS_STUDIO_CATALOG, normalizeStudioTuning } = await import('../../lib/graphicsStudioConfig.js')
const { useGameStore } = await import('../../store/useGameStore.js')

extend(THREE)

const SIZE = { width: 360, height: 640, top: 0, left: 0 }
const VIEWER_CAMERA = { fov: 30, position: [0, 2, 6], near: 0.05, far: 200 } // ModelCanvas 기본 카메라
const MIN_SCREEN_FRACTION = 0.01 // 화면 넓이의 1% 이상(360x640에서 약 48x48px)
// 텍스처·GLB 파일을 불러와야 그려지는 항목은 jsdom에서 로드가 끝나지 않는다(Suspense 대기 또는 URL 오류).
// 그런 항목은 "파일 대기"로 따로 모으고 크기 검사를 건너뛴다 — 폰 QA에서 비었던 7개는 파일 대기여서는 안 된다.
const WAITING = '__viewer_test_waiting_for_files__'
const FILE_LOAD_ERROR = /parse URL|Failed to fetch|Could not load|fetch failed/i
// KayKit 소품은 GLB를 자기 안의 Suspense·오류 경계(fallback null)로 감싸 밖에서는 대기가 보이지 않는다 → 종류로 가린다.
const LOADS_FILES_INSIDE_OWN_BOUNDARY = (item) => item.previewKind === 'kaykitProp'
// 2026-12-13 폰 QA에서 빈 화면이던 항목 — 아래 검사가 이 항목들을 반드시 포함해야 한다.
const PHONE_QA_EMPTY = [
  'pickup-gold-coin', 'stage-object-treasure-chest', 'stage-object-escape-portal',
  'weapon-starlink-crash-fall', 'weapon-starlink-crash-impact', 'weapon-bikitty-cutter', 'weapon-line-draw',
]

function fake2dContext() {
  const noop = () => {}
  const base = {
    measureText: () => ({ width: 0, actualBoundingBoxAscent: 0, actualBoundingBoxDescent: 0 }),
    createLinearGradient: () => ({ addColorStop: noop }),
    createRadialGradient: () => ({ addColorStop: noop }),
    createPattern: () => null,
    getImageData: (x, y, w = 1, h = 1) => ({ data: new Uint8ClampedArray(Math.max(1, w * h) * 4), width: w, height: h }),
    createImageData: (w = 1, h = 1) => ({ data: new Uint8ClampedArray(Math.max(1, w * h) * 4), width: w, height: h }),
    canvas: null,
  }
  return new Proxy(base, {
    get: (target, prop) => (prop in target ? target[prop] : noop),
    set: (target, prop, value) => { target[prop] = value; return true },
  })
}

const roots = []
let initialPhase

async function mount(element, camera) {
  const root = createRoot(document.createElement('canvas'))
  roots.push(root)
  const gl = {
    render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(), compile: vi.fn(), compileAsync: vi.fn(async () => {}),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn(), dispose: vi.fn(),
    capabilities: { isWebGL2: true, maxTextureSize: 4096 }, getPixelRatio: () => 1,
    domElement: document.createElement('canvas'), shadowMap: {}, outputColorSpace: THREE.SRGBColorSpace,
  }
  await root.configure({ gl, frameloop: 'never', size: SIZE, dpr: 1, camera })
  let state
  function Probe() { state = useThree(); return null }
  await act(async () => { root.render(<><Probe />{element}</>); await flushAsync() })
  return state
}

let clock = 0
// 가짜 타이머 아래에서도 대기 중인 promise(텍스처·GLB 로드 실패 등)가 처리되게 몇 번 양보한다.
async function flushAsync() {
  for (let i = 0; i < 5; i += 1) await Promise.resolve()
}
async function frames(state, count) {
  await act(async () => {
    for (let i = 0; i < count; i += 1) {
      clock += 1 / 60
      vi.advanceTimersByTime(1000 / 60) // 다시 재생하는 타이머(setInterval·setTimeout)도 같은 시계로
      state.advance(clock)
    }
  })
}

// 보이는 메시의 상자를 화면에 투영해 화면 안에 들어온 넓이 비율(0~1)을 돌려준다.
const _box = new THREE.Box3()
const _frustum = new THREE.Frustum()
const _matrix = new THREE.Matrix4()
function screenFraction(state) {
  const { scene, camera } = state
  scene.updateMatrixWorld(true)
  camera.updateMatrixWorld(true)
  measureVisibleBox(scene, _box)
  if (_box.isEmpty()) return 0
  _frustum.setFromProjectionMatrix(_matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  if (!_frustum.intersectsBox(_box)) return 0
  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity
  const p = new THREE.Vector3()
  for (const x of [_box.min.x, _box.max.x]) for (const y of [_box.min.y, _box.max.y]) for (const z of [_box.min.z, _box.max.z]) {
    p.set(x, y, z).applyMatrix4(camera.matrixWorldInverse)
    if (p.z > -camera.near) p.z = -camera.near // 카메라 뒤 꼭짓점은 화면 가장자리로 본다
    p.applyMatrix4(camera.projectionMatrix)
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y)
  }
  const w = Math.max(0, Math.min(1, maxX) - Math.max(-1, minX))
  const h = Math.max(0, Math.min(1, maxY) - Math.max(-1, minY))
  return (w * h) / 4
}

// 뷰어가 이 스튜디오 항목에 실제로 그리는 캔버스 내용과 카메라.
function viewerContent(item) {
  const override = STUDIO_VIEW_OVERRIDES[item.id]
  if (override) {
    const { Scene } = override
    const fit = override.fit !== false
    return { element: <ModelScene fit={fit} spin={false} lift={override.lift}><Scene /></ModelScene>, camera: VIEWER_CAMERA }
  }
  const frame = getPreviewFrame(item)
  return {
    element: <GraphicsStudioPreview selectedItem={item} tuning={normalizeStudioTuning(DEFAULT_STUDIO_TUNING)} partTunings={{}} decals={[]} />,
    camera: frame.camera,
    target: frame.target, // 실제 화면에서는 OrbitControls가 이 점을 바라보게 한다
  }
}

async function measureItem(item) {
  // 뷰어(테스트 세션)와 같은 phase: 보통 'playing', 줍는 것·보물 상자는 멈춤 phase(테스트 페이지는 'playing'으로 열린다).
  useGameStore.setState({ phase: viewerWantsStaticPhase('studio', { itemId: item.id }) ? VIEWER_STATIC_PHASE : 'playing' })
  const { element, camera, target } = viewerContent(item)
  // 모델 안쪽 오류 경계가 삼킨 파일 로드 실패(KayKit GLB 등, 로드가 실패하는 시점은 마운트 뒤다)도 "파일 대기"로 본다.
  const loadErrors = []
  const consoleError = console.error
  console.error = (...args) => {
    if (args.some((arg) => FILE_LOAD_ERROR.test(String(arg?.message ?? arg)))) loadErrors.push(args)
    else consoleError(...args)
  }
  try {
    const state = await mount(<Suspense fallback={<group name={WAITING} />}>{element}</Suspense>, camera)
    const look = () => { if (target) state.camera.lookAt(...target) }
    look()
    await frames(state, 90) // 크기 맞춤(FitGroup)과 첫 동작이 자리 잡을 시간
    await act(async () => { await flushAsync() })
    if (state.scene.getObjectByName(WAITING) || loadErrors.length > 0) return { waiting: true, samples: [] }
    const samples = []
    for (let i = 0; i < 6; i += 1) {
      look()
      samples.push(screenFraction(state))
      await frames(state, 36) // 0.6초 간격 → 3.6초(스타링크 낙하+폭발 한 바퀴)를 훑는다
    }
    return { waiting: loadErrors.length > 0, samples }
  } finally {
    for (const root of roots.splice(0)) await act(async () => root.unmount())
    console.error = consoleError
  }
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fake2dContext())
  // performance.now로 시간을 재는 효과(금화 반짝이 등)도 가짜 프레임 시계를 따르게 한다(실제 시간은 거의 흐르지 않는다).
  vi.spyOn(performance, 'now').mockImplementation(() => clock * 1000)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  initialPhase = useGameStore.getState().phase
})
afterEach(async () => {
  for (const root of roots.splice(0)) await act(async () => root.unmount())
  useGameStore.setState({ phase: initialPhase })
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete globalThis.IS_REACT_ACT_ENVIRONMENT
})

const studioItems = VISUALS
  .filter((b) => b.kind === 'view' && b.props.kind === 'studio' && b.section === 'visuals')
  .map((b) => GRAPHICS_STUDIO_CATALOG.find((item) => item.id === b.props.itemId))

describe('graphics viewer: every Graphics Studio button shows something on a portrait phone screen', () => {
  it('every studio viewer button maps to a catalog item, including the 7 that were empty on the phone', () => {
    expect(studioItems.every(Boolean)).toBe(true)
    for (const id of PHONE_QA_EMPTY) expect(studioItems.map((item) => item.id), id).toContain(id)
    for (const id of Object.keys(STUDIO_VIEW_OVERRIDES)) expect(studioItems.map((item) => item.id), id).toContain(id)
  })

  it('the coin and chest viewers keep the game logic paused (no pickup, no opening, no gold)', () => {
    expect(viewerWantsStaticPhase('studio', { itemId: 'pickup-gold-coin' })).toBe(true)
    expect(viewerWantsStaticPhase('studio', { itemId: 'stage-object-treasure-chest' })).toBe(true)
    expect(viewerWantsStaticPhase('studio', { itemId: 'player' })).toBe(false)
    expect(viewerWantsStaticPhase('misc', { itemId: 'pickup-gold-coin' })).toBe(false)
  })

  it.each(PHONE_QA_EMPTY)('%s is framed and visible (phone QA regression)', async (id) => {
    const { waiting, samples } = await measureItem(GRAPHICS_STUDIO_CATALOG.find((item) => item.id === id))
    expect(waiting, `${id} waits for files`).toBe(false)
    const shown = samples.filter((f) => f >= MIN_SCREEN_FRACTION).length
    expect(shown, `${id} screen fractions ${samples.map((f) => f.toFixed(3)).join(', ')}`).toBeGreaterThanOrEqual(samples.length / 2)
  })

  it('no studio viewer button draws an empty screen', async () => {
    const empty = []
    const waitingForFiles = []
    let measured = 0
    for (const item of studioItems) {
      if (PHONE_QA_EMPTY.includes(item.id)) continue
      if (LOADS_FILES_INSIDE_OWN_BOUNDARY(item)) { waitingForFiles.push(item.id); continue }
      let result
      try {
        result = await measureItem(item)
      } catch (error) {
        const message = String(error?.message ?? error)
        if (FILE_LOAD_ERROR.test(message)) waitingForFiles.push(item.id)
        else empty.push(`${item.id}: threw ${message}`)
        continue
      }
      if (result.waiting) { waitingForFiles.push(item.id); continue }
      measured += 1
      const { samples } = result
      const shown = samples.filter((f) => f >= MIN_SCREEN_FRACTION).length
      if (shown < samples.length / 2) empty.push(`${item.id}: ${samples.map((f) => f.toFixed(3)).join(', ')}`)
    }
    expect(empty).toEqual([])
    // 거의 다 실제로 재어야 의미가 있다(파일 대기는 텍스처·GLB를 쓰는 소수뿐).
    expect(measured, `waiting for files: ${waitingForFiles.join(', ')}`).toBeGreaterThan(studioItems.length * 0.75)
  }, 600000)
})
