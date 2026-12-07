import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'

const runtime = vi.hoisted(() => ({ scene: null, frame: null }))
vi.mock('react', async (importOriginal) => ({
  ...await importOriginal(),
  useMemo: (factory) => factory(),
  useRef: (current) => ({ current }),
  useEffect: (effect) => effect(),
}))
vi.mock('@react-three/fiber', () => ({ useFrame: (frame) => { runtime.frame = frame }, useThree: () => ({}) }))
vi.mock('@react-three/drei', () => ({ useGLTF: Object.assign(() => ({ scene: runtime.scene }), { preload: () => {} }) }))

import PlayerV9Model, { PLAYER_V9_WALK, getPlayerV9WalkPose } from './PlayerV9Model.jsx'
import StudioTunedGroup from './StudioTunedGroup.jsx'

// Same minimal mount as PlayerV9Model.test.jsx: real Three groups, no WebGL, no Firebase.
function mountGroups(element) {
  if (!element) return null
  if (element.type === 'primitive') return element.props.object
  if (typeof element.type === 'function' && element.type !== StudioTunedGroup) return mountGroups(element.type(element.props))
  if (element.type !== 'group' && element.type !== 'mesh' && element.type !== StudioTunedGroup) {
    return element.props?.children ? mountGroups(element.props.children) : null
  }
  const group = element.type === 'mesh' ? new THREE.Mesh(undefined, element.props.material) : new THREE.Group()
  group.name = element.props.name ?? ''
  if (element.props.position) group.position.fromArray(element.props.position)
  if (element.props.scale) group.scale.fromArray(element.props.scale)
  if (element.props.rotation) group.rotation.fromArray(element.props.rotation)
  if (typeof element.ref === 'function') element.ref(group)
  else if (element.ref) element.ref.current = group
  for (const child of [element.props.children].flat()) {
    const object = mountGroups(child)
    if (object) group.add(object)
  }
  return group
}

// Authored v9 pivot positions (PLAYER_v9_final.glb) so the leg lift is checked against real bases.
const V9_PIVOTS = {
  grp_head: [0, 1.91, 0.045],
  grp_armL: [-0.34, 1.885, 0.22],
  grp_armR: [0.34, 1.885, 0.22],
  grp_pack: [0, 1.875, -0.13],
  grp_legL: [-0.275, -0.485, 0.005],
  grp_legR: [0.275, -0.485, 0.005],
}

let nowMs = 0
beforeEach(() => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => ({ fillRect() {} }) }) })
  vi.spyOn(performance, 'now').mockImplementation(() => nowMs)
  runtime.scene = new THREE.Group()
  const body = new THREE.Group()
  body.name = 'grp_body'
  runtime.scene.add(body)
  const hips = new THREE.Group()
  hips.name = 'grp_hips'
  hips.position.set(0, 1.345, 0.12)
  body.add(hips)
  for (const [name, position] of Object.entries(V9_PIVOTS)) {
    const part = new THREE.Group()
    part.name = name
    part.position.fromArray(position)
    ;(name.startsWith('grp_leg') ? hips : body).add(part)
  }
  // Stand-ins for wardrobe details, glasses and held props: v9 outfits hang them on these anchors
  // (playerV9Outfits.js V9_BODY_NODE / V9_HEAD_NODE / V9_ARM_R_NODE), the backpack is grp_pack.
  for (const [name, anchor] of [['outfit_test_hem', 'grp_body'], ['outfit_test_glasses', 'grp_head'], ['outfit_test_book', 'grp_armR'], ['outfit_test_badge', 'grp_pack']]) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.1), new THREE.MeshBasicMaterial())
    mesh.name = name
    mesh.position.set(0.05, -0.1, 0.2)
    runtime.scene.getObjectByName(anchor).add(mesh)
  }
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('표준 (v9) walk copied from 정밀', () => {
  it('pins the walk parameters: same clock, head bob and arm swing as 정밀, wider leg swing, leading-foot lift', () => {
    expect(PLAYER_V9_WALK).toEqual({ stepRate: 8.0, armSwing: 0.45, legSwing: 0.49, leadFootLift: 0.038, headBob: 0.022 })
    // 정밀 keeps the shared walk: sin(8t)·0.45 swing and |sin(8t)|·0.022 head bob on the same clock.
    const rosari = readFileSync(new URL('./PlayerRosariModel.jsx', import.meta.url), 'utf8')
    expect(rosari).toContain('Math.sin(t * 8.0) * 0.45 * b')
    expect(rosari).toContain('Math.abs(Math.sin(t * 8.0)) * 0.022 * b')
  })

  it('lifts the leading foot at full stride, in phase with the head bob, and nothing at the passing pose', () => {
    const quarter = Math.PI / 2 / PLAYER_V9_WALK.stepRate // sin = +1: right leg fully forward
    const right = getPlayerV9WalkPose(quarter, 1)
    expect(right.legL).toBeCloseTo(0.49, 12)
    expect(right.legR).toBeCloseTo(-0.49, 12)
    expect(right.armSwing).toBeCloseTo(0.45, 12)
    expect(right.liftR).toBeCloseTo(0.038, 12)
    expect(right.liftL).toBe(0)
    expect(right.walkBob).toBeCloseTo(0.022, 12)

    const left = getPlayerV9WalkPose(3 * quarter, 1) // sin = −1: left leg fully forward
    expect(left.liftL).toBeCloseTo(0.038, 12)
    expect(left.liftR).toBe(0)
    expect(left.walkBob).toBeCloseTo(0.022, 12)

    const passing = getPlayerV9WalkPose(0, 1)
    expect(passing.liftL + passing.liftR + passing.walkBob + Math.abs(passing.legL)).toBeCloseTo(0, 12)

    // Two lifts per leg cycle (one per step), shaped sin², so the foot eases up and down.
    const half = getPlayerV9WalkPose(quarter / 2, 1) // sin = √2/2
    expect(half.liftR).toBeCloseTo(0.038 * 0.5, 12)

    const idle = getPlayerV9WalkPose(quarter, 0)
    expect(idle.liftL + idle.liftR + idle.walkBob + Math.abs(idle.legL) + Math.abs(idle.armSwing)).toBe(0)
  })

  it('keeps the body root, torso, outfits, glasses, held props and backpack attached while only the legs move', () => {
    const movingRef = { current: true }
    const root = mountGroups(PlayerV9Model({ groupRef: { current: null }, movingRef, gameplay: true }))
    const model = root.getObjectByName('player-v9-model')
    const rootY = model.position.y
    const names = ['grp_body', 'outfit_test_hem', 'outfit_test_glasses', 'outfit_test_book', 'outfit_test_badge']
    const parentsBefore = Object.fromEntries(names.map((name) => [name, model.getObjectByName(name).parent.name]))
    const localBefore = Object.fromEntries(names.slice(1).map((name) => [name, model.getObjectByName(name).position.clone()]))
    root.updateMatrixWorld(true)
    const bodyWorld = model.getObjectByName('grp_body').matrixWorld.clone()
    const legL = model.getObjectByName('grp_legL')
    const legR = model.getObjectByName('grp_legR')
    const head = model.getObjectByName('grp_head')

    let maxLift = 0
    for (let i = 0; i <= 120; i += 1) {
      const t = 3 + i / 60
      nowMs = t * 1000
      runtime.frame({ clock: { elapsedTime: t } }, 1) // delta 1 → walk blend reaches 1 at once
      const pose = getPlayerV9WalkPose(t, 1)
      expect(model.position.y).toBe(rootY) // no whole-body offset: weapons placed from playerPos cannot drift
      expect(legL.position.y).toBeCloseTo(-0.485 + pose.liftL, 12)
      expect(legR.position.y).toBeCloseTo(-0.485 + pose.liftR, 12)
      expect(legL.rotation.x).toBeCloseTo(pose.legL, 12)
      expect(head.position.y).toBeCloseTo(1.91 + pose.walkBob, 12) // the head bob is not doubled
      root.updateMatrixWorld(true)
      expect(model.getObjectByName('grp_body').matrixWorld.equals(bodyWorld)).toBe(true)
      for (const name of names) expect(model.getObjectByName(name).parent.name).toBe(parentsBefore[name])
      for (const name of names.slice(1)) expect(model.getObjectByName(name).position.equals(localBefore[name])).toBe(true)
      maxLift = Math.max(maxLift, legL.position.y + 0.485, legR.position.y + 0.485)
    }
    expect(maxLift).toBeGreaterThan(0.037)

    // Idle settles the legs back onto their authored bases.
    movingRef.current = false
    for (let i = 0; i < 30; i += 1) {
      nowMs += 1000 / 60
      runtime.frame({ clock: { elapsedTime: nowMs / 1000 } }, 1)
    }
    expect(legL.position.y).toBeCloseTo(-0.485, 12)
    expect(legR.position.y).toBeCloseTo(-0.485, 12)
  })
})
