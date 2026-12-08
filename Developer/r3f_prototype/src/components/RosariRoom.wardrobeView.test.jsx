// @vitest-environment jsdom
// Wardrobe view mode: opening the wardrobe frames Rosari close up, she turns on the spot
// (앞 / 3/4 / 옆 / 뒤, drag, ←/→), and closing puts the room camera and her facing back exactly.
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'

const scene = vi.hoisted(() => ({ props: null, resize: null }))
vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children }) => { scene.props = children.props.children.props; return null },
  useFrame: vi.fn(), useThree: vi.fn(),
}))
vi.mock('@react-three/drei', () => ({ Html: ({ children }) => children, useGLTF: Object.assign(vi.fn(), { preload: vi.fn(), clear: vi.fn() }) }))
import RosariRoom, {
  ROSARI_VIEW_ANGLES,
  ROSARI_VIEW_DRAG_RAD_PER_PX,
  ROSARI_VIEW_KEY_STEP,
  enterRosariWardrobeView,
  getRosariCameraLayout,
  getRosariRoomLayout,
  getRosariWardrobeStatPanelLayout,
  getRosariWardrobeViewInsets,
  getRosariWardrobeViewLayout,
  ROSARI_WARDROBE_SHEET_RATIO,
  ROSARI_WARDROBE_SHEET_MAX_RATIO,
  getRosariWardrobeSheetHeight,
  updateRosariViewFacing,
} from './RosariRoom.jsx'
import { _resetGuestOutfitUnlocksForTests, grantOutfitUnlocksFromRecords } from '../lib/outfitUnlocks.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests } from '../lib/firebaseProgress.js'

let container, root
const buttonByText = (text) => [...container.querySelectorAll('button')].find((node) => node.textContent === text)
const angleButton = (name) => container.querySelector(`[data-view-angle="${name}"]`)
const yaw = () => scene.props.viewYawRef.current
const fire = (target, type, data = {}) => act(() => {
  const event = new Event(type, { bubbles: true, cancelable: true })
  Object.assign(event, data)
  target.dispatchEvent(event)
})
const key = (target, value) => act(() => target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, cancelable: true })))
const openWardrobe = () => {
  act(() => scene.props.onNearWardrobeChange(true))
  act(() => buttonByText('옷장 열기').dispatchEvent(new MouseEvent('click', { bubbles: true })))
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  _resetFirebaseProgressForTests()
  _resetGuestOutfitUnlocksForTests()
  grantOutfitUnlocksFromRecords({ stage1Clears: 1 })
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback) { scene.resize = callback }
    observe() {} disconnect() {}
  })
  container = document.createElement('div'); document.body.append(container)
  root = createRoot(container)
  act(() => root.render(<RosariRoom onBack={vi.fn()} />))
})
afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); _resetGuestOutfitUnlocksForTests(); _seedHydratedFirebaseProgressForTests() })

describe('wardrobe view mode controls', () => {
  it('enters view mode facing front with 44px angle buttons, and leaves it reset with the room camera toggle back', () => {
    expect(container.querySelector('[data-view-angle]')).toBeNull()
    expect(buttonByText('방 전체 보기')).toBeTruthy()
    openWardrobe()
    expect(scene.props.wardrobeOpen).toBe(true)
    expect(yaw()).toBe(0)
    const bar = container.querySelector('[role="group"][aria-label="보는 각도"]')
    const buttons = [...bar.querySelectorAll('button')]
    expect(buttons.map((node) => node.textContent)).toEqual(['앞', '3/4', '옆', '뒤'])
    for (const node of buttons) expect(node.style.minHeight).toBe('44px')
    expect(angleButton('front').getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('[data-wardrobe-rotate-surface]')).not.toBeNull()
    // The room camera toggle would fight the view-mode camera, so it is out while the wardrobe is open.
    expect(buttonByText('방 전체 보기')).toBeUndefined()

    fire(angleButton('back'), 'click')
    expect(yaw()).toBeCloseTo(Math.PI)
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(scene.props.wardrobeOpen).toBe(false)
    expect(yaw()).toBe(0)
    expect(container.querySelector('[data-view-angle]')).toBeNull()
    expect(container.querySelector('[data-wardrobe-rotate-surface]')).toBeNull()
    expect(buttonByText('방 전체 보기')).toBeTruthy()

    openWardrobe()
    expect(yaw()).toBe(0)
    expect(angleButton('front').getAttribute('aria-pressed')).toBe('true')
  })

  it('angle buttons set front / 3/4 / side / back and turn the short way', () => {
    openWardrobe()
    fire(angleButton('threeQuarter'), 'click')
    expect(yaw()).toBeCloseTo(ROSARI_VIEW_ANGLES.threeQuarter)
    expect(angleButton('threeQuarter').getAttribute('aria-pressed')).toBe('true')
    expect(angleButton('front').getAttribute('aria-pressed')).toBe('false')
    fire(angleButton('side'), 'click')
    expect(yaw()).toBeCloseTo(Math.PI / 2)
    fire(angleButton('back'), 'click')
    expect(yaw()).toBeCloseTo(Math.PI)
    fire(angleButton('front'), 'click')
    // Front is 0 or 2π; either is a half turn from π, never more.
    expect(Math.abs(yaw() - Math.PI)).toBeCloseTo(Math.PI)
    expect(Math.cos(yaw())).toBeCloseTo(1)
    // After several full drags the target stays within half a turn of where she already is.
    scene.props.viewYawRef.current = 7 * Math.PI / 2 + 0.1
    fire(angleButton('side'), 'click')
    expect(Math.abs(yaw() - (7 * Math.PI / 2 + 0.1))).toBeLessThanOrEqual(Math.PI)
    expect(Math.sin(yaw())).toBeCloseTo(1)
  })

  it('←/→ turn Rosari while open (window or inside the wardrobe, no double step) and never walk her', () => {
    openWardrobe()
    key(window, 'ArrowRight')
    expect(yaw()).toBeCloseTo(ROSARI_VIEW_KEY_STEP)
    expect(angleButton('front').getAttribute('aria-pressed')).toBe('false')
    // Focus starts on the wardrobe close button: the key goes through the dialog's handler once.
    const closeButton = container.querySelector('[aria-label="옷장 닫기"]')
    key(closeButton, 'ArrowLeft')
    key(closeButton, 'ArrowLeft')
    expect(yaw()).toBeCloseTo(-ROSARI_VIEW_KEY_STEP)
    expect(scene.props.keyboardKeysRef.current).toEqual({ up: false, down: false, left: false, right: false })
    // Up/down still do nothing while the wardrobe is open.
    key(window, 'ArrowUp')
    expect(yaw()).toBeCloseTo(-ROSARI_VIEW_KEY_STEP)
    expect(scene.props.keyboardKeysRef.current.up).toBe(false)
  })

  it('arrow keys do not turn Rosari while the outfit table is on top', () => {
    openWardrobe()
    fire(container.querySelector('[data-outfit-table-open]'), 'click')
    key(window, 'ArrowRight')
    expect(yaw()).toBe(0)
  })

  it('drag / swipe on the scene turns Rosari by horizontal distance, one pointer at a time', () => {
    openWardrobe()
    const surface = container.querySelector('[data-wardrobe-rotate-surface]')
    expect(surface.style.touchAction).toBe('none')
    fire(surface, 'pointerdown', { pointerId: 7, button: 0, clientX: 100 })
    fire(surface, 'pointermove', { pointerId: 7, clientX: 150 })
    expect(yaw()).toBeCloseTo(50 * ROSARI_VIEW_DRAG_RAD_PER_PX)
    // A second finger does not take over or add rotation.
    fire(surface, 'pointerdown', { pointerId: 8, button: 0, clientX: 300 })
    fire(surface, 'pointermove', { pointerId: 8, clientX: 400 })
    expect(yaw()).toBeCloseTo(50 * ROSARI_VIEW_DRAG_RAD_PER_PX)
    fire(surface, 'pointermove', { pointerId: 7, clientX: 120 })
    expect(yaw()).toBeCloseTo(20 * ROSARI_VIEW_DRAG_RAD_PER_PX)
    expect(container.querySelector('[data-view-angle][aria-pressed="true"]')).toBeNull()
    fire(surface, 'pointerup', { pointerId: 7, clientX: 120 })
    fire(surface, 'pointermove', { pointerId: 7, clientX: 500 })
    expect(yaw()).toBeCloseTo(20 * ROSARI_VIEW_DRAG_RAD_PER_PX)
  })
})

describe('wardrobe sheet layout', () => {
  it('portrait rooms use a bottom sheet capped at 52%; landscape and desktop use the side panel', () => {
    expect(getRosariRoomLayout({ width: 390, height: 844 }).wardrobeSheet).toBe('bottom')
    expect(getRosariRoomLayout({ width: 1280, height: 800 }).wardrobeSheet).toBe('side')
    expect(getRosariRoomLayout({ width: 844, height: 390 }).wardrobeSheet).toBe('side')

    act(() => scene.resize([{ contentRect: { width: 390, height: 844 } }]))
    openWardrobe()
    let dialog = container.querySelector('[role="dialog"][aria-label="로자리 옷장"]')
    expect(dialog.dataset.wardrobeSheet).toBe('bottom')
    expect(dialog.style.maxHeight).toBe('52%')
    expect(dialog.style.maxHeight).toBe(`${ROSARI_WARDROBE_SHEET_RATIO * 100}%`)
    expect(dialog.style.bottom).toBe('4px')
    expect(dialog.style.left).toBe('4px')
    expect(dialog.style.right).toBe('4px')
    expect(dialog.style.top).toBe('')
    expect(scene.props.wardrobeSheet).toBe('bottom')
    // The angle bar sits at the top of the stage, above Rosari, never under the sheet.
    expect(container.querySelector('[data-wardrobe-angle-bar]').style.top).toBe('6px')

    act(() => scene.resize([{ contentRect: { width: 1280, height: 800 } }]))
    dialog = container.querySelector('[role="dialog"][aria-label="로자리 옷장"]')
    expect(dialog.dataset.wardrobeSheet).toBe('side')
    expect(dialog.style.top).toBe('4px')
    expect(dialog.style.right).toBe('4px')
    expect(dialog.style.bottom).toBe('')
    expect(dialog.style.maxHeight).not.toBe('52%')
    expect(scene.props.wardrobeSheet).toBe('side')
    // Existing behaviour is untouched: outfit choice still works in the side panel.
    fire(dialog.querySelector('[data-outfit-id="winter"]'), 'click')
    expect(scene.props.outfitId).toBe('winter')
  })

  // Terry 2026-12-08 "내 단추 보유량 보여야한다": the balance lives in the fixed header in both layouts,
  // never in the scrolling list, and there is exactly one of it.
  it('shows the 단추 balance once, in the wardrobe header (not the scroll area), in both layouts', () => {
    const balances = () => [...container.querySelectorAll('[data-button-balance]')]
    act(() => scene.resize([{ contentRect: { width: 390, height: 844 } }]))
    openWardrobe()
    let dialog = container.querySelector('[role="dialog"][aria-label="로자리 옷장"]')
    expect(balances()).toHaveLength(1)
    expect(dialog.querySelector('[data-wardrobe-scroll] [data-button-balance]')).toBeNull()
    expect(dialog.firstElementChild.contains(balances()[0])).toBe(true)
    expect(balances()[0].querySelector('[data-button-currency-icon]')).not.toBeNull()

    act(() => scene.resize([{ contentRect: { width: 1280, height: 800 } }]))
    dialog = container.querySelector('[role="dialog"][aria-label="로자리 옷장"]')
    expect(dialog.dataset.wardrobeSheet).toBe('side')
    expect(balances()).toHaveLength(1)
    expect(dialog.querySelector('[data-wardrobe-scroll] [data-button-balance]')).toBeNull()
    expect(dialog.firstElementChild.contains(balances()[0])).toBe(true)
    expect(balances()[0].textContent).toBe('단추0')
  })
})

// Projects Rosari's silhouette corners through the real camera (incl. view offset) into stage pixels.
function projectRosari(size, layout, position) {
  const camera = new THREE.PerspectiveCamera(50, size.width / size.height, 0.1, 1000)
  const restore = enterRosariWardrobeView(camera, layout)
  camera.updateMatrixWorld()
  const points = []
  for (const x of [-0.5, 0.5]) for (const y of [0, 1.55]) for (const z of [-0.3, 0.3]) {
    const ndc = new THREE.Vector3(position.x + x, y, position.z + z).project(camera)
    points.push({ x: (ndc.x + 1) / 2 * size.width, y: (1 - ndc.y) / 2 * size.height, y3: y })
  }
  restore()
  return points
}

// 2026-11-30 phone QA (Galaxy A24, 384x700): the 40% sheet left a ~115px list and the 착용 button ~460px
// below it. The inert move pad / hint collapse while the portrait sheet is open, and the action is pinned.
describe('portrait wardrobe on a phone', () => {
  it('collapses the bottom HUD to one button row while the bottom sheet is open, and restores it on close', () => {
    act(() => scene.resize([{ contentRect: { width: 384, height: 700 } }]))
    const hud = () => container.querySelector('[data-room-hud]')
    expect(hud().dataset.roomHud).toBe('full')
    openWardrobe()
    expect(hud().dataset.roomHud).toBe('collapsed')
    expect(hud().firstElementChild.hidden).toBe(true)
    // 옷장 닫기 (focus target when the sheet closes) stays mounted and tappable.
    const close = buttonByText('옷장 닫기')
    expect(close).toBeTruthy()
    expect(close.style.minHeight).toBe('44px')
    fire(close, 'click')
    expect(hud().dataset.roomHud).toBe('full')
    expect(hud().firstElementChild.hidden).toBe(false)

    // Landscape / desktop side panel keeps the full HUD.
    act(() => scene.resize([{ contentRect: { width: 1280, height: 800 } }]))
    openWardrobe()
    expect(hud().dataset.roomHud).toBe('full')
  })

  it('pins the selected outfit action (착용 / 착용 중 / locked) as the last, sticky child of the scroll area', () => {
    act(() => scene.resize([{ contentRect: { width: 384, height: 700 } }]))
    openWardrobe()
    const scroll = container.querySelector('[data-wardrobe-scroll]')
    const bar = () => scroll.querySelector('[data-outfit-action-bar]')
    expect(bar().style.position).toBe('sticky')
    expect(bar().style.bottom).toBe('0px')
    expect(bar().parentElement.lastElementChild).toBe(bar())
    expect(bar().querySelector('[data-outfit-worn-label]').textContent).toBe('착용 중')
    fire(scroll.querySelector('[data-outfit-id="winter"]'), 'click')
    expect(scene.props.outfitId).toBe('winter')
    const wear = bar().querySelector('[data-outfit-wear="winter"]')
    expect(parseInt(wear.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    fire(wear, 'click')
    expect(bar().querySelector('[data-outfit-worn-label]').textContent).toContain('착용 중')
    expect(bar().querySelector('[data-outfit-worn-toast]')).not.toBeNull()
    fire(scroll.querySelector('[data-outfit-id="gym"]'), 'click')
    expect(bar().querySelector('[data-outfit-wear]')).toBeNull()
    expect(bar().querySelector('[data-outfit-action-locked]')).not.toBeNull()
  })

  // Stages measured in the real room (agent-browser, HUD collapsed): 384x700 → 368x533, 360x640 → 344x473, 390x844 → 374x677.
  it.each([
    [{ width: 368, height: 533 }],
    [{ width: 344, height: 473 }],
    [{ width: 374, height: 677 }],
  ])('the %o sheet fits a full card row above the action bar and Rosari stays framed', (size) => {
    const sheet = getRosariWardrobeSheetHeight(size)
    // 2026-12-05: the sheet may grow past 52% (up to 58%) but never below it, and Rosari keeps her free height.
    expect(sheet).toBeGreaterThanOrEqual(size.height * ROSARI_WARDROBE_SHEET_RATIO)
    expect(sheet).toBeLessThanOrEqual(size.height * ROSARI_WARDROBE_SHEET_MAX_RATIO + 0.001)
    // panel padding 6*2 + border 3*2, header 44 + 6, balance ~22, grid margin 4, card 92, action bar ~54.
    expect(sheet - 18 - 50 - 22 - 4 - 92 - 54).toBeGreaterThanOrEqual(0)
    const insets = getRosariWardrobeViewInsets(size, 'bottom')
    expect(size.height - insets.top - insets.bottom).toBeGreaterThanOrEqual(130)
    expect(getRosariWardrobeStatPanelLayout(size, 'bottom')).not.toBeNull()
  })
})

describe('wardrobe view camera', () => {
  it.each([
    [{ width: 374, height: 650 }, 'bottom'],
    [{ width: 219, height: 300 }, 'bottom'],
    [{ width: 1100, height: 640 }, 'side'],
    [{ width: 670, height: 330 }, 'side'],
  ])('frames Rosari full-body, large and centred in the free part of a %o stage (%s)', (size, sheet) => {
    for (const position of [{ x: 0, z: 0.65 }, { x: -2.6, z: -0.3 }]) {
      const layout = getRosariWardrobeViewLayout(size, { position, sheet })
      const insets = getRosariWardrobeViewInsets(size, sheet)
      const points = projectRosari(size, layout, position)
      const free = { left: insets.left, right: size.width - insets.right, top: insets.top, bottom: size.height - insets.bottom }
      for (const point of points) {
        expect(point.x).toBeGreaterThanOrEqual(free.left - 0.5)
        expect(point.x).toBeLessThanOrEqual(free.right + 0.5)
        expect(point.y).toBeGreaterThanOrEqual(free.top - 0.5)
        expect(point.y).toBeLessThanOrEqual(free.bottom + 0.5)
      }
      const heights = points.map((point) => point.y)
      const bodyHeight = Math.max(...heights) - Math.min(...heights)
      // Close up: Rosari fills most of the free height or (narrow stages) most of the free width.
      const widths = points.map((point) => point.x)
      const bodyWidth = Math.max(...widths) - Math.min(...widths)
      expect(Math.max(bodyHeight / (free.bottom - free.top), bodyWidth / (free.right - free.left))).toBeGreaterThan(0.6)
      const centreX = (Math.max(...widths) + Math.min(...widths)) / 2
      expect(Math.abs(centreX - (free.left + free.right) / 2)).toBeLessThan((free.right - free.left) * 0.1)
      // The near plane sits in front of her, so nothing between the camera and Rosari can cover her.
      const camera = new THREE.Vector3(...layout.position)
      const distance = camera.distanceTo(new THREE.Vector3(...layout.target))
      expect(layout.near).toBeLessThan(distance - 0.5)
      expect(layout.near).toBeGreaterThan(0.1)
    }
  })

  // Terry 2026-11-29: the outfit stat card sits on screen to the RIGHT of the front-facing Rosari,
  // never over her and never under the side list panel.
  it.each([
    [{ width: 390, height: 600 }, 'bottom'],
    [{ width: 360, height: 560 }, 'bottom'],
    [{ width: 1280, height: 700 }, 'side'],
    [{ width: 844, height: 300 }, 'side'],
  ])('places the stat card right of Rosari inside the free area of a %o stage (%s)', (size, sheet) => {
    const card = getRosariWardrobeStatPanelLayout(size, sheet)
    expect(card).not.toBeNull()
    const position = { x: 0, z: 0.65 }
    const layout = getRosariWardrobeViewLayout(size, { position, sheet })
    const camera = new THREE.PerspectiveCamera(50, size.width / size.height, 0.1, 1000)
    const restore = enterRosariWardrobeView(camera, layout)
    camera.updateMatrixWorld()
    let rosariRight = -Infinity
    for (const y of [0, 0.72, 1.55]) {
      const ndc = new THREE.Vector3(position.x + 0.42, y, position.z).project(camera)
      rosariRight = Math.max(rosariRight, (ndc.x + 1) / 2 * size.width)
    }
    restore()
    const insets = getRosariWardrobeViewInsets(size, sheet)
    expect(card.left).toBeGreaterThanOrEqual(rosariRight)
    expect(card.left + card.width).toBeLessThanOrEqual(size.width - insets.right)
    expect(card.top).toBeGreaterThanOrEqual(insets.top)
    expect(card.top + card.maxHeight).toBeLessThanOrEqual(size.height - insets.bottom)
    expect(card.width).toBeGreaterThanOrEqual(92)
  })

  it('restores the exact previous room camera on exit', () => {
    const size = { width: 374, height: 650 }
    const position = { x: -2.6, z: -0.3 }
    const camera = new THREE.PerspectiveCamera(50, size.width / size.height, 0.1, 1000)
    const room = getRosariCameraLayout(size, { overview: false, position })
    camera.position.set(...room.position)
    camera.fov = room.fov
    camera.lookAt(...room.target)
    camera.updateProjectionMatrix()
    const before = { position: camera.position.clone(), quaternion: camera.quaternion.clone(), fov: camera.fov, near: camera.near, projection: camera.projectionMatrix.clone() }

    const restore = enterRosariWardrobeView(camera, getRosariWardrobeViewLayout(size, { position, sheet: 'bottom' }))
    expect(camera.position.equals(before.position)).toBe(false)
    expect(camera.view?.enabled).toBe(true)
    expect(camera.near).toBeGreaterThan(before.near)
    restore()
    expect(camera.position.equals(before.position)).toBe(true)
    expect(camera.quaternion.equals(before.quaternion)).toBe(true)
    expect(camera.fov).toBe(before.fov)
    expect(camera.near).toBe(before.near)
    expect(camera.view === null || camera.view.enabled === false).toBe(true)
    expect(camera.projectionMatrix.equals(before.projection)).toBe(true)
  })

  it('turns Rosari smoothly toward the chosen angle and restores her previous facing exactly on exit', () => {
    const rosari = new THREE.Group()
    rosari.rotation.y = 2.4
    rosari.position.set(-1.2, 0, 0.3)
    const state = { savedFacing: null, displayYaw: 0 }
    const frame = (wardrobeOpen, targetYaw) => updateRosariViewFacing(rosari, state, { wardrobeOpen, targetYaw, delta: 1 / 60 })
    frame(true, 0)
    // First frame starts from where she faced: a smooth turn, not a snap.
    expect(rosari.rotation.y).toBeLessThan(2.4)
    expect(rosari.rotation.y).toBeGreaterThan(1.9)
    for (let i = 0; i < 90; i += 1) frame(true, 0)
    expect(rosari.rotation.y).toBeCloseTo(0, 3)
    for (let i = 0; i < 90; i += 1) frame(true, Math.PI)
    expect(rosari.rotation.y).toBeCloseTo(Math.PI, 3)
    frame(false, Math.PI)
    expect(rosari.rotation.y).toBe(2.4)
    expect(rosari.position.toArray()).toEqual([-1.2, 0, 0.3])
    // Closed frames leave her facing to the room movement code.
    rosari.rotation.y = -1
    frame(false, 0)
    expect(rosari.rotation.y).toBe(-1)
    // Reopening snapshots the new facing.
    frame(true, 0)
    frame(false, 0)
    expect(rosari.rotation.y).toBe(-1)
  })
})
