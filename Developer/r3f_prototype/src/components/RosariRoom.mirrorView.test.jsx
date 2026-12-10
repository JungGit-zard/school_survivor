// @vitest-environment jsdom
// Vanity mirror split view (Terry 2026-12-09 "거울 보기 에서는, 상단에 거울에 비친 로자리, 하단에는 로자리 모델링을
// 마음대로 각도 돌려가면서"): top = the mirror close-up as before, bottom = a free-turn viewer of the same Rosari.
// One canvas, two scissored passes; the viewer pass sees only the viewer layer.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { ROSARI_RADIUS, ROSARI_ROOM_FURNITURE } from '../lib/rosariRoom.js'

const scene = vi.hoisted(() => ({ props: null, resize: null }))
vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children }) => { scene.props = children.props.children.props; return null },
  useFrame: vi.fn(), useThree: vi.fn(), useStore: vi.fn(),
}))
vi.mock('@react-three/drei', () => ({ Html: ({ children }) => children, useGLTF: Object.assign(vi.fn(), { preload: vi.fn(), clear: vi.fn() }) }))
import RosariRoom, {
  ROSARI_MIRROR_FRAME_PX,
  ROSARI_MIRROR_MAX_ASPECT,
  ROSARI_MIRROR_VIEWER_LAYER,
  ROSARI_VIEW_ANGLES,
  ROSARI_VIEW_DRAG_RAD_PER_PX,
  ROSARI_VIEW_KEY_STEP,
  ROSARI_VANITY_MIRROR_CLIP_PLANES,
  ROSARI_VANITY_MIRROR_DIRECTION,
  ROSARI_VANITY_MIRROR_YAW,
  createRosariMirrorViewer,
  enterRosariWardrobeView,
  getRosariMirrorSplitLayout,
  getRosariWardrobeViewInsets,
  getRosariWardrobeViewLayout,
  mountRosariModel,
  renderRosariMirrorFrame,
} from './RosariRoom.jsx'

// Stage boxes as measured in the room (border-box, incl. the 3px border): phone portrait and PC.
const PHONE_STAGE = { width: 396, height: 746 }
let stageBox = PHONE_STAGE
let container, root
const q = (selector) => container.querySelector(selector)
const yaw = () => scene.props.viewYawRef.current
const fire = (target, type, data = {}) => act(() => {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(event, data)
  target.dispatchEvent(event)
})
const key = (value) => act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })))
const openMirror = () => {
  act(() => scene.props.onNearbyPropChange('vanity'))
  fire(q('[data-room-action="mirror"]'), 'click')
}
const px = (value) => parseFloat(value)

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  stageBox = PHONE_STAGE
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback) { scene.resize = callback }
    observe() {} disconnect() {}
  })
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
    const box = this.tagName === 'SECTION' && this.style.position === 'relative' ? stageBox : { width: 412, height: 915 }
    return { x: 0, y: 0, top: 0, left: 0, right: box.width, bottom: box.height, ...box }
  })
  container = document.createElement('div'); document.body.append(container)
  root = createRoot(container)
  act(() => root.render(<RosariRoom onBack={vi.fn()} />))
  act(() => scene.resize([{ contentRect: { width: 412, height: 915 } }]))
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('mirror split view in the room', () => {
  it('opens with the mirror on top and the free-turn viewer below, both framed, caption and angle bar reachable', () => {
    expect(q('[data-room-mirror-frame]')).toBeNull()
    openMirror()
    expect(scene.props.mirrorOpen).toBe(true)
    const split = getRosariMirrorSplitLayout({ width: PHONE_STAGE.width - 6, height: PHONE_STAGE.height - 6 })
    const frame = q('[data-room-mirror-frame]')
    const viewer = q('[data-room-mirror-viewer]')
    expect(frame).not.toBeNull()
    expect(viewer).not.toBeNull()
    expect(px(frame.style.top)).toBe(0)
    expect(px(frame.style.height)).toBe(split.mirror.height)
    expect(px(viewer.style.top)).toBe(split.viewer.y)
    expect(px(viewer.style.height)).toBe(split.viewer.height)
    // The viewer sits below the mirror, and the caption strip (×) below the viewer.
    expect(px(viewer.style.top)).toBeGreaterThan(px(frame.style.top) + px(frame.style.height))
    expect(px(viewer.style.top) + px(viewer.style.height)).toBeLessThanOrEqual(split.height - split.caption)
    expect(viewer.style.touchAction).toBe('none')
    // 앞 / 3/4 / 옆 / 뒤 inside the viewer, 44px tall, front first.
    const bar = q('[data-wardrobe-angle-bar]')
    expect(px(bar.style.top)).toBeGreaterThanOrEqual(split.viewer.y)
    const buttons = [...bar.querySelectorAll('button')]
    expect(buttons.map((node) => node.textContent)).toEqual(['앞', '3/4', '옆', '뒤'])
    for (const node of buttons) expect(node.style.minHeight).toBe('44px')
    expect(q('[data-view-angle="front"]').getAttribute('aria-pressed')).toBe('true')
    const caption = q('[data-room-mirror-caption]')
    expect(caption.textContent).toContain('학교 교복')
    expect(caption.querySelector('button').style.minHeight).toBe('44px')
    // Portrait: the inert move pad collapses so both halves get the height.
    expect(q('[data-room-hud]').dataset.roomHud).toBe('collapsed')
    // The mirror (top) still shows her facing it; the viewer yaw starts at the front.
    expect(yaw()).toBe(0)
  })

  it('drag, angle buttons and ←/→ turn the viewer yaw, never walking her', () => {
    openMirror()
    const viewer = q('[data-room-mirror-viewer]')
    fire(viewer, 'pointerdown', { pointerId: 3, button: 0, clientX: 100 })
    fire(viewer, 'pointermove', { pointerId: 3, clientX: 160 })
    expect(yaw()).toBeCloseTo(60 * ROSARI_VIEW_DRAG_RAD_PER_PX)
    expect(q('[data-view-angle][aria-pressed="true"]')).toBeNull()
    fire(viewer, 'pointerup', { pointerId: 3, clientX: 160 })
    fire(q('[data-view-angle="side"]'), 'click')
    expect(yaw()).toBeCloseTo(ROSARI_VIEW_ANGLES.side)
    fire(q('[data-view-angle="back"]'), 'click')
    expect(yaw()).toBeCloseTo(Math.PI)
    key('ArrowRight')
    expect(yaw()).toBeCloseTo(Math.PI + ROSARI_VIEW_KEY_STEP)
    key('ArrowLeft')
    key('ArrowLeft')
    expect(yaw()).toBeCloseTo(Math.PI - ROSARI_VIEW_KEY_STEP)
    expect(scene.props.keyboardKeysRef.current).toEqual({ up: false, down: false, left: false, right: false })
  })

  it('closing (× or Escape) restores the room exactly: no split, front yaw, full HUD, room camera button back', () => {
    openMirror()
    fire(q('[data-view-angle="back"]'), 'click')
    fire(q('[data-room-mirror-caption] button'), 'click')
    expect(scene.props.mirrorOpen).toBe(false)
    expect(q('[data-room-mirror-frame]')).toBeNull()
    expect(q('[data-room-mirror-viewer]')).toBeNull()
    expect(q('[data-wardrobe-angle-bar]')).toBeNull()
    expect(yaw()).toBe(0)
    expect(q('[data-room-hud]').dataset.roomHud).toBe('full')
    expect([...container.querySelectorAll('button')].some((node) => node.textContent === '방 전체 보기')).toBe(true)
    // Arrow keys walk again once the mirror is closed.
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true, cancelable: true })))
    expect(yaw()).toBe(0)
    expect(scene.props.keyboardKeysRef.current.right).toBe(true)
    act(() => window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', code: 'ArrowRight', bubbles: true, cancelable: true })))

    openMirror()
    expect(q('[data-view-angle="front"]').getAttribute('aria-pressed')).toBe('true')
    key('ArrowRight')
    key('Escape')
    expect(scene.props.mirrorOpen).toBe(false)
    expect(yaw()).toBe(0)
  })

  it('PC (side rail) keeps the full HUD and still splits the stage top / bottom', () => {
    stageBox = { width: 1100, height: 700 }
    act(() => scene.resize([{ contentRect: { width: 1280, height: 800 } }]))
    openMirror()
    expect(q('[data-room-hud]').dataset.roomHud).toBe('full')
    const split = getRosariMirrorSplitLayout({ width: 1094, height: 694 })
    // A centred, mirror-shaped top region (not the full 1094px width), the viewer full width below.
    const frame = q('[data-room-mirror-frame]')
    expect(px(frame.style.width)).toBe(split.mirror.width)
    expect(split.mirror.width).toBeLessThan(1094)
    expect(px(frame.style.left)).toBe(split.mirror.x)
    expect(px(q('[data-room-mirror-viewer]').style.width)).toBe(1094)
    expect(px(q('[data-room-mirror-viewer]').style.top)).toBe(split.viewer.y)
  })
})

// Projects Rosari's silhouette corners through a camera (incl. view offset) into region pixels.
// front: how far in front of her centre a drawn point can be (the mirror cuts everything past its near plane).
// Her body box in her own frame (x = her right/left, z = her front), turned the way she faces the camera.
function projectRosari(size, layout, position, front = 0.3) {
  const camera = new THREE.PerspectiveCamera(50, size.width / size.height, 0.1, 1000)
  enterRosariWardrobeView(camera, layout)
  camera.updateMatrixWorld()
  const yaw = Math.atan2(layout.position[0] - layout.target[0], layout.position[2] - layout.target[2])
  const c = Math.cos(yaw), sn = Math.sin(yaw)
  const points = []
  for (const x of [-0.5, 0.5]) for (const y of [0, 1.55]) for (const z of [-0.3, front]) {
    const ndc = new THREE.Vector3(position.x + x * c + z * sn, y, position.z - x * sn + z * c).project(camera)
    points.push({ x: (ndc.x + 1) / 2 * size.width, y: (1 - ndc.y) / 2 * size.height })
  }
  return points
}

describe('mirror split layout and framing', () => {
  it.each([
    [{ width: 390, height: 740 }],
    [{ width: 374, height: 677 }],
    [{ width: 1094, height: 694 }],
    [{ width: 344, height: 473 }],
  ])('a %o stage: mirror on top, viewer below, Rosari full-body and centred in each', (size) => {
    const split = getRosariMirrorSplitLayout(size)
    expect(split.mirror.y).toBe(0)
    // The mirror never gets wider than 1.4:1 and stays centred.
    expect(split.mirror.width).toBeLessThanOrEqual(Math.round(split.mirror.height * ROSARI_MIRROR_MAX_ASPECT))
    expect(Math.abs(split.mirror.x * 2 + split.mirror.width - size.width)).toBeLessThanOrEqual(1)
    expect(split.viewer.y).toBeGreaterThan(split.mirror.height)
    expect(split.viewer.y + split.viewer.height).toBeLessThanOrEqual(size.height - split.caption + 0.001)
    const position = { x: -1.1, z: -0.4 }
    const regions = [
      { size, sheet: 'mirror', box: { top: ROSARI_MIRROR_FRAME_PX, bottom: split.mirror.height - ROSARI_MIRROR_FRAME_PX, left: split.mirror.x + ROSARI_MIRROR_FRAME_PX, right: split.mirror.x + split.mirror.width - ROSARI_MIRROR_FRAME_PX } },
      { size: split.viewer, sheet: 'viewer', box: { top: getRosariWardrobeViewInsets(split.viewer, 'viewer').top, bottom: split.viewer.height, left: 0, right: split.viewer.width } },
    ]
    const bodies = []
    for (const region of regions) {
      // Mirror: her shoe tips reach ~0.15 in front of her centre and she stands on the frame's inner bottom
      // edge (the floor cut hides under the frame), so her soles may touch that edge within a pixel.
      const front = region.sheet === 'mirror' ? 0.15 : 0.3
      const slack = region.sheet === 'mirror' ? 1 : 0.5
      const points = projectRosari(region.size, getRosariWardrobeViewLayout(region.size, { position, sheet: region.sheet }), position, front)
      const ys = points.map((point) => point.y)
      const xs = points.map((point) => point.x)
      for (const point of points) {
        expect(point.y).toBeGreaterThanOrEqual(region.box.top - 0.5)
        expect(point.y).toBeLessThanOrEqual(region.box.bottom + slack)
        expect(point.x).toBeGreaterThanOrEqual(region.box.left - 0.5)
        expect(point.x).toBeLessThanOrEqual(region.box.right + 0.5)
      }
      const boxWidth = region.box.right - region.box.left
      expect(Math.abs((Math.max(...xs) + Math.min(...xs)) / 2 - (region.box.left + region.box.right) / 2)).toBeLessThan(boxWidth * 0.1)
      bodies.push(Math.max(...ys) - Math.min(...ys))
    }
    // About the same size top and bottom.
    expect(bodies[1] / bodies[0]).toBeGreaterThan(0.75)
    expect(bodies[1] / bodies[0]).toBeLessThan(1.35)
  })
})

describe('mirror camera cuts the vanity away', () => {
  // HEAD showed only the vanity: walking up to it from the room, the desk and the round mirror sat
  // between the mirror camera and Rosari. The mirror now looks straight on and its near plane stands
  // at her collider front, which the vanity (or any furniture) can never cross.
  it('keeps her body and the room behind her, and clips everything past her collider front', () => {
    const size = { width: 390, height: 740 }
    const position = { x: -2.68, z: 1.1725 - ROSARI_RADIUS } // where she stops in front of the vanity collider (front face z 1.1725)
    const layout = getRosariWardrobeViewLayout(size, { position, sheet: 'mirror' })
    expect(layout.position[1]).toBeCloseTo(layout.target[1])
    const camera = new THREE.PerspectiveCamera(50, size.width / size.height, 0.1, 1000)
    enterRosariWardrobeView(camera, layout)
    camera.updateMatrixWorld()
    // dz = distance from her centre towards the mirror camera
    const [vx, vz] = ROSARI_VANITY_MIRROR_DIRECTION
    const depth = (dz, y = 0.72) => new THREE.Vector3(position.x - vx * dz, y, position.z - vz * dz).project(camera).z
    for (const y of [0.05, 0.72, 1.3]) {
      expect(depth(0.15, y)).toBeGreaterThan(-1) // her chest / knees / face: drawn
      expect(depth(-1.5, y)).toBeGreaterThan(-1) // the room behind her: drawn
      expect(depth(ROSARI_RADIUS + 0.001, y)).toBeLessThan(-1) // the vanity back face and beyond: cut
    }
    // the vanity itself (desk corners, mirror ring, flower) is clipped out of the mirror pass by its own box; the floor under it,
    // the side wall and the other furniture are not
    const vanity = ROSARI_ROOM_FURNITURE.vanity
    const clipped = (x, y, z) => ROSARI_VANITY_MIRROR_CLIP_PLANES.every((p) => p.distanceToPoint(new THREE.Vector3(x, y, z)) < 0)
    for (const dx of [-0.64, 0, 0.64]) for (const dz of [-0.275, 0.275]) for (const y of [0.05, 0.45, 0.66]) expect(clipped(vanity.x + dx, y, vanity.z + dz)).toBe(true)
    expect(clipped(vanity.x, 1.02 + 0.39, vanity.z - 0.12)).toBe(true) // top of the mirror ring
    expect(clipped(vanity.x, 0.005, vanity.z)).toBe(false) // floor
    expect(clipped(-3.66, 1.0, vanity.z)).toBe(false) // left wall
    expect(clipped(position.x, 0.72, position.z)).toBe(false) // where she stands
  })

  // 2026-12-10 QA: the mirror showed the wardrobe and shelf straight behind her. The vanity stands in the front-left corner and
  // its mirror looks out across the room, so behind her it must show the far side opposite the vanity: the window and the bed.
  it('looks from the vanity across the room: the window and the bed are behind her in the mirror, the wardrobe is not', () => {
    const size = { width: 390, height: 740 }
    const split = getRosariMirrorSplitLayout(size)
    const position = { x: -2.68, z: 0.89 }
    const layout = getRosariWardrobeViewLayout(size, { position, sheet: 'mirror' })
    const camera = new THREE.PerspectiveCamera(50, size.width / size.height, 0.1, 1000)
    enterRosariWardrobeView(camera, layout)
    camera.updateMatrixWorld()
    // camera on the vanity side of her, looking along the mirror direction (towards the back-right corner)
    const look = new THREE.Vector3(...layout.target).sub(new THREE.Vector3(...layout.position)).setY(0).normalize()
    expect(look.x).toBeCloseTo(ROSARI_VANITY_MIRROR_DIRECTION[0], 5)
    expect(look.z).toBeCloseTo(ROSARI_VANITY_MIRROR_DIRECTION[1], 5)
    expect(look.x).toBeGreaterThan(0.5); expect(look.z).toBeLessThan(-0.3)
    // she turns to face that camera
    expect(Math.sin(ROSARI_VANITY_MIRROR_YAW)).toBeCloseTo(-look.x, 5)
    expect(Math.cos(ROSARI_VANITY_MIRROR_YAW)).toBeCloseTo(-look.z, 5)
    const onMirror = (x, y, z) => {
      const ndc = new THREE.Vector3(x, y, z).project(camera)
      const px = (ndc.x + 1) / 2 * size.width, py = (1 - ndc.y) / 2 * size.height
      return ndc.z < 1 && ndc.z > -1 && px > split.mirror.x && px < split.mirror.x + split.mirror.width && py > 0 && py < split.mirror.height
    }
    const { window: win, bed, wardrobe } = ROSARI_ROOM_FURNITURE
    expect(onMirror(win.x, win.y, bed.z - bed.depth / 2)).toBe(true) // window over the bed head
    expect(onMirror(bed.x, 0.5, bed.z)).toBe(true)
    expect(onMirror(wardrobe.x, 1.0, wardrobe.z)).toBe(false)
  })
})

describe('mirror split render pass', () => {
  function fakeGl() {
    const calls = []
    let clear = new THREE.Color('#123456')
    let alpha = 1
    return {
      calls,
      getClearColor: (target) => target.copy(clear),
      getClearAlpha: () => alpha,
      setClearColor: (color, a) => { clear = new THREE.Color(color); alpha = a; calls.push(['clearColor', `#${clear.getHexString()}`]) },
      clear: () => calls.push(['clear']),
      setScissorTest: (on) => calls.push(['scissorTest', on]),
      setViewport: (...args) => calls.push(['viewport', ...args]),
      setScissor: (...args) => calls.push(['scissor', ...args]),
      render: (renderScene, camera) => calls.push(['render', renderScene, camera, renderScene.getObjectByName('rosari').rotation.y, renderScene.background]),
    }
  }

  it('draws the room in the top region, then Rosari alone in the bottom region at the viewer yaw, and puts everything back', () => {
    const size = { width: 390, height: 740 }
    const split = getRosariMirrorSplitLayout(size)
    const roomScene = new THREE.Scene()
    roomScene.background = new THREE.Color('#ffe7ef')
    const rosari = new THREE.Group()
    rosari.name = 'rosari'
    rosari.position.set(-1.1, 0.012, -0.4)
    rosari.rotation.y = 0
    roomScene.add(rosari)
    const roomCamera = new THREE.PerspectiveCamera()
    const viewer = createRosariMirrorViewer()
    const gl = fakeGl()
    const frame = (targetYaw) => renderRosariMirrorFrame(gl, { scene: roomScene, camera: roomCamera, root: rosari, viewer, targetYaw, delta: 1 / 60, size })

    frame(0)
    const renders = gl.calls.filter((call) => call[0] === 'render')
    expect(renders).toHaveLength(2)
    // Pass 1: room camera, scissor = top region (GL y counts from the bottom).
    expect(renders[0][2]).toBe(roomCamera)
    const scissors = gl.calls.filter((call) => call[0] === 'scissor')
    expect(scissors[0]).toEqual(['scissor', split.mirror.x, size.height - split.mirror.height, split.mirror.width, split.mirror.height])
    // Pass 2: viewer camera that sees only the viewer layer, aimed at her spot, own background.
    expect(renders[1][2]).toBe(viewer.camera)
    expect(viewer.camera.layers.mask).toBe(1 << ROSARI_MIRROR_VIEWER_LAYER)
    expect(renders[1][4]).toBe(viewer.background)
    const bottomY = size.height - split.viewer.y - split.viewer.height
    expect(scissors[1]).toEqual(['scissor', 0, bottomY, size.width, split.viewer.height])
    expect(gl.calls).toContainEqual(['viewport', 0, bottomY, size.width, split.viewer.height])
    expect(viewer.camera.aspect).toBeCloseTo(split.viewer.width / split.viewer.height)
    const forward = new THREE.Vector3()
    viewer.camera.getWorldDirection(forward)
    const toRosari = new THREE.Vector3(-1.1, 0.72, -0.4).sub(viewer.camera.position).normalize()
    expect(forward.dot(toRosari)).toBeGreaterThan(0.999)
    // Everything put back: GL state, background, her room facing.
    expect(gl.calls.at(-1)).toEqual(['clearColor', '#123456'])
    expect(gl.calls.filter((call) => call[0] === 'scissorTest').at(-1)).toEqual(['scissorTest', false])
    expect(gl.calls).toContainEqual(['viewport', 0, 0, size.width, size.height])
    expect(roomScene.background.getHexString()).toBe('ffe7ef')
    expect(rosari.rotation.y).toBe(0)

    // Turning the viewer to the back: the bottom pass eases to π; the mirror pass keeps her facing it.
    for (let i = 0; i < 120; i += 1) frame(Math.PI)
    const last = gl.calls.filter((call) => call[0] === 'render').slice(-2)
    expect(last[0][3]).toBe(0)
    expect(last[1][3]).toBeCloseTo(Math.PI, 3)
    expect(rosari.rotation.y).toBe(0)
  })

  it('the first turn is smooth, not a snap', () => {
    const viewer = createRosariMirrorViewer()
    const rosari = new THREE.Group()
    rosari.name = 'rosari'
    const roomScene = new THREE.Scene().add(rosari)
    const gl = { getClearColor: (t) => t, getClearAlpha: () => 1, setClearColor() {}, clear() {}, setScissorTest() {}, setViewport() {}, setScissor() {}, render: vi.fn() }
    renderRosariMirrorFrame(gl, { scene: roomScene, camera: new THREE.PerspectiveCamera(), root: rosari, viewer, targetYaw: Math.PI / 2, delta: 1 / 60, size: { width: 390, height: 740 } })
    expect(viewer.yaw).toBeGreaterThan(0)
    expect(viewer.yaw).toBeLessThan(Math.PI / 2 * 0.3)
  })

  it('every mesh of the room Rosari clone (surfaces and outline hulls) joins the viewer layer and stays on layer 0', () => {
    const source = new THREE.Group()
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.3, 0.3).translate(0, 0.65, 0), new THREE.MeshStandardMaterial({ name: 'body' }))
    body.name = 'body'
    source.add(body)
    const parent = new THREE.Group()
    const cleanup = mountRosariModel(parent, source, {}, { getSize: (v) => v.set(390, 844) })
    let meshes = 0
    parent.traverse((node) => {
      if (!node.isMesh) return
      meshes += 1
      expect(node.layers.isEnabled(ROSARI_MIRROR_VIEWER_LAYER)).toBe(true)
      expect(node.layers.isEnabled(0)).toBe(true)
    })
    expect(meshes).toBe(2)
    cleanup()
    // The source (cached GLB) is never touched.
    expect(body.layers.isEnabled(ROSARI_MIRROR_VIEWER_LAYER)).toBe(false)
  })
})
