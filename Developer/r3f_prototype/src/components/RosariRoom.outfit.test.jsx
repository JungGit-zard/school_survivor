// @vitest-environment jsdom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'

const scene = vi.hoisted(() => ({ props: null }))
vi.mock('@react-three/fiber', () => ({
  Canvas: ({ children }) => { scene.props = children.props.children.props; return null },
  useFrame: vi.fn(), useThree: vi.fn(),
}))
vi.mock('@react-three/drei', () => ({ Html: ({ children }) => children, useGLTF: Object.assign(vi.fn(), { preload: vi.fn(), clear: vi.fn() }) }))
import RosariRoom, { mountRosariModel } from './RosariRoom.jsx'
import { ROSARI_OUTFIT_TORSO_NODE } from '../lib/rosariOutfits.js'
import { _resetGuestOutfitUnlocksForTests, grantOutfitUnlocksFromRecords } from '../lib/outfitUnlocks.js'
import { _resetFirebaseProgressForTests, _seedHydratedFirebaseProgressForTests, getFirebaseProgressRuntimeSnapshot } from '../lib/firebaseProgress.js'
import { _resetGuestSessionSettingsForTests } from '../lib/titleSettings.js'

// 산타 코트(기간 한정, 12-25까지 누구나 보유)가 끼지 않는 날짜로 고정한다. 산타 동작은 lib/santaOutfit.test.js.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 11, 26, 12, 0, 0))
})
afterEach(() => vi.useRealTimers())

describe('Rosari wardrobe outfit selection', () => {
  let container, root
  const buttonByText = (text) => [...container.querySelectorAll('button')].find((node) => node.textContent === text)
  const optionFor = (id) => container.querySelector(`[role="group"] [data-outfit-id="${id}"]`)
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    // Guest session; Stage 1 escaped this session, so 동복 is owned and the other four stay locked.
    _resetFirebaseProgressForTests()
    _resetGuestOutfitUnlocksForTests()
    grantOutfitUnlocksFromRecords({ stage1Clears: 1 })
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    container = document.createElement('div'); document.body.append(container)
    root = createRoot(container)
    act(() => root.render(<RosariRoom onBack={vi.fn()} />))
  })
  afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); _resetGuestOutfitUnlocksForTests(); _seedHydratedFirebaseProgressForTests() })

  it('starts in the default school uniform and switches the room model to 동복 from the wardrobe', () => {
    expect(scene.props.outfitId).toBe('default')
    act(() => scene.props.onNearWardrobeChange(true))
    act(() => buttonByText('옷장 열기').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    const dialog = container.querySelector('[role="dialog"]')
    expect(dialog.textContent).toContain('현재 착용: 학교 교복')
    const group = dialog.querySelector('[role="group"][aria-label="의상 선택"]')
    const options = [...group.querySelectorAll('button[data-outfit-id]')]
    expect(options.map((node) => node.dataset.outfitId)).toEqual(['default', 'winter', 'raincoat', 'gym', 'apron', 'grad', 'prefect', 'sportsDay', 'labcoat', 'pajama', 'kendo', 'baseball', 'marchingBand', 'library'])
    expect(options[0].textContent).toBe('학교 교복')
    expect(options[1].textContent).toBe('동복')
    expect(options[0].getAttribute('aria-pressed')).toBe('true')
    for (const option of options) expect(parseInt(option.style.minHeight, 10)).toBeGreaterThanOrEqual(44)
    // prefect(Stage 5 클리어)·sportsDay(Stage 6 클리어)는 임시 외형으로 목록에 오르지만 기록이 없으면 잠겨 있다.
    for (const id of ['raincoat', 'gym', 'apron', 'grad', 'prefect', 'sportsDay']) expect(optionFor(id).getAttribute('aria-disabled')).toBe('true')

    // A locked outfit is never worn, but tapping it shows Rosari in it (Terry 2026-12-08): preview only,
    // no 착용 button, the worn outfit stays the school uniform.
    act(() => optionFor('gym').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(scene.props.outfitId).toBe('gym')
    expect(dialog.textContent).toContain('현재 착용: 학교 교복')
    expect(dialog.querySelector('[data-outfit-wear]')).toBeNull()

    // Tapping a card only selects it: Rosari previews it, nothing is worn yet, a 착용 button appears.
    act(() => optionFor('winter').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(scene.props.outfitId).toBe('winter')
    expect(dialog.textContent).toContain('현재 착용: 학교 교복')
    expect(optionFor('winter').getAttribute('aria-pressed')).toBe('true')
    expect(optionFor('default').getAttribute('aria-pressed')).toBe('false')
    expect(dialog.querySelector('[data-outfit-worn-badge]').closest('div').querySelector('[data-outfit-id]').dataset.outfitId).toBe('default')
    const wear = dialog.querySelector('[data-outfit-wear="winter"]')
    expect(wear.textContent).toBe('착용')
    expect(parseInt(wear.style.minHeight, 10)).toBeGreaterThanOrEqual(44)

    // 착용 wears it: 착용 중 badge + label, a short 입었어요! confirmation.
    act(() => wear.dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(scene.props.outfitId).toBe('winter')
    expect(dialog.textContent).toContain('현재 착용: 동복')
    expect(dialog.querySelector('[data-outfit-wear]')).toBeNull()
    expect(dialog.querySelector('[data-outfit-worn-label]').textContent).toContain('착용 중')
    expect(dialog.querySelector('[data-outfit-worn-toast]').textContent).toBe('입었어요!')
    expect(dialog.querySelector('[data-outfit-worn-badge]').closest('div').querySelector('[data-outfit-id]').dataset.outfitId).toBe('winter')

    act(() => optionFor('default').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    act(() => dialog.querySelector('[data-outfit-wear="default"]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(scene.props.outfitId).toBe('default')
  })

  it('every locked card, condition-locked or 단추 shop, previews on the room model and is never worn', () => {
    act(() => scene.props.onNearWardrobeChange(true))
    act(() => buttonByText('옷장 열기').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    const dialog = container.querySelector('[role="dialog"]')
    const locked = [...dialog.querySelectorAll('[role="group"] [data-outfit-locked="true"]')].map((node) => node.dataset.outfitId)
    expect(locked).toEqual(['raincoat', 'gym', 'apron', 'grad', 'prefect', 'sportsDay', 'labcoat', 'pajama', 'kendo', 'baseball', 'marchingBand', 'library'])
    for (const id of locked) {
      act(() => optionFor(id).dispatchEvent(new MouseEvent('click', { bubbles: true })))
      expect(scene.props.outfitId, id).toBe(id)
      expect(dialog.querySelector('[data-outfit-wear]'), id).toBeNull()
      expect(dialog.textContent).toContain('현재 착용: 학교 교복')
    }
    act(() => buttonByText('옷장 닫기').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(scene.props.outfitId).toBe('default')
  })

  it('closing the wardrobe without 착용 puts Rosari back in what she is wearing', () => {
    act(() => scene.props.onNearWardrobeChange(true))
    act(() => buttonByText('옷장 열기').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    act(() => optionFor('winter').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(scene.props.outfitId).toBe('winter')
    act(() => buttonByText('옷장 닫기').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(scene.props.outfitId).toBe('default')
    act(() => buttonByText('옷장 열기').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    expect(scene.props.outfitId).toBe('default')
    expect(optionFor('default').getAttribute('aria-pressed')).toBe('true')
    expect(container.querySelector('[data-outfit-wear]')).toBeNull()
  })

  it('opens the outfit feature table from inside the wardrobe and closes it with Escape before the wardrobe', () => {
    act(() => scene.props.onNearWardrobeChange(true))
    act(() => buttonByText('옷장 열기').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    act(() => container.querySelector('[data-outfit-table-open]').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    const table = container.querySelector('[data-outfit-feature-table]')
    expect(table).not.toBeNull()
    // 단추 옷(labcoat·pajama 2026-11-29, kendo·baseball·marchingBand·library 2026-12-02)까지 14벌.
    // 산타 코트는 이 파일의 날짜에서 기간 밖이면 빠진다.
    expect(table.querySelectorAll('tbody tr')).toHaveLength(14)
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(container.querySelector('[data-outfit-feature-table]')).toBeNull()
    expect(container.querySelector('[role="dialog"][aria-label="로자리 옷장"]')).not.toBeNull()
    act(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })))
    expect(container.querySelector('[role="dialog"][aria-label="로자리 옷장"]')).toBeNull()
  })
})

describe('Rosari wardrobe 산타 코트 (seasonal, never saved)', () => {
  let container, root
  const optionFor = (id) => container.querySelector(`[role="group"] [data-outfit-id="${id}"]`)
  const buttonByText = (text) => [...container.querySelectorAll('button')].find((node) => node.textContent === text)
  function mount() {
    container = document.createElement('div'); document.body.append(container)
    root = createRoot(container)
    act(() => root.render(<RosariRoom onBack={vi.fn()} />))
    act(() => scene.props.onNearWardrobeChange(true))
    act(() => buttonByText('옷장 열기').dispatchEvent(new MouseEvent('click', { bubbles: true })))
  }
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    _resetGuestSessionSettingsForTests()
    _seedHydratedFirebaseProgressForTests({ uid: 'coat-room-user' })
  })
  afterEach(() => { act(() => root.unmount()); container.remove(); vi.unstubAllGlobals(); _resetGuestSessionSettingsForTests(); _seedHydratedFirebaseProgressForTests() })

  it('in season: everyone can wear it, nothing is written and no save-failed alert shows', async () => {
    vi.setSystemTime(new Date(2026, 11, 20, 12, 0, 0))
    mount()
    expect(optionFor('santa')).not.toBeNull()
    expect(optionFor('santa').getAttribute('aria-disabled')).toBeNull()
    act(() => optionFor('santa').dispatchEvent(new MouseEvent('click', { bubbles: true })))
    await act(async () => { container.querySelector('[data-outfit-wear="santa"]').dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(scene.props.outfitId).toBe('santa')
    expect(container.querySelector('[role="alert"]')).toBeNull()
    expect(getFirebaseProgressRuntimeSnapshot().progress.titleSettings?.playerOutfit).toBeUndefined()
    expect(getFirebaseProgressRuntimeSnapshot().progress.outfitUnlocks ?? {}).not.toHaveProperty('santa')
  })

  it('after the season: not offered in the wardrobe', () => {
    mount()
    expect(optionFor('santa')).toBeNull()
    expect(scene.props.outfitId).toBe('default')
  })
})

describe('mountRosariModel outfit lifecycle', () => {
  function fixture() {
    const source = new THREE.Group()
    // Same extent as the GLB torso exterior: x -0.40..0.43, y 1.233..1.959, z -0.22..0.326.
    const geometry = new THREE.BoxGeometry(0.83, 0.726, 0.546).translate(0.015, 1.596, 0.053)
    const material = new THREE.MeshStandardMaterial({ name: 'jacket.002', color: '#de4a5c' })
    const torso = new THREE.Mesh(geometry, material)
    torso.name = ROSARI_OUTFIT_TORSO_NODE
    source.add(torso)
    // The bob under its pivot, at the GLB's head height (pivot y 1.88; bob local y 0.08..1.269),
    // so the scale check sees the true top of the head.
    const hairPivot = new THREE.Group()
    hairPivot.name = 'removable_hair_pivot'
    hairPivot.position.set(0, 1.88, 0)
    const bob = new THREE.Mesh(new THREE.BoxGeometry(1.29, 1.189, 1.174).translate(0.0125, 0.6745, -0.002), new THREE.MeshStandardMaterial({ name: 'hair' }))
    bob.name = 'continuous_fitted_reference_bob'
    hairPivot.add(bob)
    source.add(hairPivot)
    // The right mitten (GLB local bounds x 0..0.212, y 0.128..0.354, z -0.085..0.234): the
    // raincoat umbrella and the lunch-duty ladle are held in it.
    const rightHand = new THREE.Mesh(new THREE.BoxGeometry(0.212, 0.226, 0.319).translate(0.106, 0.241, 0.0745), new THREE.MeshStandardMaterial({ name: 'skin.003' }))
    rightHand.name = 'right_simple_lowpoly_hand_mitten'
    source.add(rightHand)
    const cachedDisposed = vi.fn()
    geometry.addEventListener('dispose', cachedDisposed)
    material.addEventListener('dispose', cachedDisposed)
    return { source, torso, material, cachedDisposed, gl: { getSize: (v) => v.set(390, 844) } }
  }

  it('winter accessories get toon stencil + outline hulls and are fully disposed on cleanup without touching cached GLB resources', () => {
    const f = fixture()
    const parent = new THREE.Group()
    const cleanup = mountRosariModel(parent, f.source, {}, f.gl, 'winter')
    const clone = parent.children[0]
    const torso = clone.getObjectByName(ROSARI_OUTFIT_TORSO_NODE)
    const accessories = torso.children.filter((node) => node.name.startsWith('outfit_winter_'))
    expect(accessories).toHaveLength(3)
    const disposed = new Set()
    const owned = []
    for (const accessory of accessories) {
      expect(accessory.material).toBeInstanceOf(THREE.MeshToonMaterial)
      expect(accessory.material.stencilWrite).toBe(true)
      expect(accessory.children.some((child) => child.userData.isOutline)).toBe(true)
      for (const resource of [accessory.geometry, accessory.material]) {
        owned.push(resource)
        resource.addEventListener('dispose', () => disposed.add(resource))
      }
    }
    expect(f.source.getObjectByName(ROSARI_OUTFIT_TORSO_NODE).children).toHaveLength(0)
    expect(`#${f.material.color.getHexString()}`).toBe('#de4a5c')
    cleanup()
    expect(parent.children).toHaveLength(0)
    expect(owned.every((resource) => disposed.has(resource))).toBe(true)
    expect(f.cachedDisposed).not.toHaveBeenCalled()
  })

  it('outfit choice does not change the approved room character scale', () => {
    // Every wardrobe outfit (locked ones are previewed on this model too), incl. the 단추 shop and 산타.
    const ids = ['default', 'winter', 'raincoat', 'gym', 'apron', 'grad', 'prefect', 'sportsDay', 'labcoat', 'pajama', 'kendo', 'baseball', 'marchingBand', 'library', 'santa']
    const scales = ids.map((outfitId) => {
      const f = fixture()
      const parent = new THREE.Group()
      const cleanup = mountRosariModel(parent, f.source, {}, f.gl, outfitId)
      const scale = parent.scale.y
      cleanup()
      return scale
    })
    // A hood or mortarboard rises above the bob; it must not shrink the character.
    ids.forEach((id, i) => expect(scales[i], id).toBeCloseTo(scales[0], 6))
  })

  // Approved redesign (Terry 2026-11-14). Order is the clone's traversal order: torso, hair pivot, right hand.
  const HAND = 'right_simple_lowpoly_hand_mitten'
  it.each([
    // placket on the torso, hood on the hair, umbrella handle/canopy/strap/tip in the hand
    ['raincoat', [ROSARI_OUTFIT_TORSO_NODE, 'removable_hair_pivot', HAND, HAND, HAND, HAND]],
    ['gym', [ROSARI_OUTFIT_TORSO_NODE]],
    // kerchief + nape knot on the hair, ladle handle + bowl in the hand
    ['apron', ['removable_hair_pivot', 'removable_hair_pivot', HAND, HAND]],
    // crown, board, tassel and the tassel cord, then the diploma scroll + ribbon in the hand
    ['grad', ['removable_hair_pivot', 'removable_hair_pivot', 'removable_hair_pivot', 'removable_hair_pivot', HAND, HAND]],
  ])('%s details get toon materials + outline hulls and are fully disposed on cleanup', (outfitId, parents) => {
    const f = fixture()
    const parent = new THREE.Group()
    const cleanup = mountRosariModel(parent, f.source, {}, f.gl, outfitId)
    const details = []
    parent.children[0].traverse((node) => { if (node.name.startsWith(`outfit_${outfitId}_`)) details.push(node) })
    expect(details.map((node) => node.parent.name)).toEqual(parents)
    const disposed = new Set()
    const owned = []
    for (const detail of details) {
      expect(detail.material).toBeInstanceOf(THREE.MeshToonMaterial)
      expect(detail.material.stencilWrite).toBe(true)
      expect(detail.children.some((child) => child.userData.isOutline)).toBe(true)
      for (const resource of [detail.geometry, detail.material]) {
        owned.push(resource)
        resource.addEventListener('dispose', () => disposed.add(resource))
      }
    }
    expect(f.source.getObjectByName('removable_hair_pivot').children).toHaveLength(1)
    expect(f.source.getObjectByName(HAND).children).toHaveLength(0)
    cleanup()
    expect(owned.every((resource) => disposed.has(resource))).toBe(true)
    expect(f.cachedDisposed).not.toHaveBeenCalled()
  })
})
