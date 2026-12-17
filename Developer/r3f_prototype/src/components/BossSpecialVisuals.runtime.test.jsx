// @vitest-environment jsdom
// Real R3F host objects + frame callbacks for the 12-05 boss special floor warnings and props. GPU is offline.
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createRoot, extend, useThree } from '@react-three/fiber'
// jsdom has no 2D canvas, so the toon gradient texture cannot be built here — swap the toon/outline materials for plain ones.
vi.mock('../lib/toon.js', async (importOriginal) => {
  const actual = await importOriginal()
  const T = await import('three')
  return {
    ...actual,
    getCachedToonMat: () => new T.MeshBasicMaterial(),
    getCachedOutlineMat: () => new T.MeshBasicMaterial({ side: T.BackSide }),
  }
})
import {
  B01CompassVisual, B02RollCallVisual, B03DodgeballVisual, B04PanEggsVisual, B04SoupChainVisual, BossFanTelegraph,
} from './BossSpecialVisuals.jsx'
import { createB04SoupChainState, startB04SoupChain, advanceB04SoupChain } from '../lib/b04SoupChain.js'
import { getB04PanEggTargets } from '../lib/b04PanFlip.js'
import { TELEGRAPH_GROW } from '../lib/telegraphStyle.js'

// 2026-12-18: one mesh per warning — the light area, growing fill and impact flash are split inside one material.
const growOf = (o) => o.material.userData.telegraphGrow.value
const arcSegments = (state, name) => { const o = state.scene.getObjectByName(name); return o.visible ? o.geometry.drawRange.count / 12 : 0 }

extend(THREE)
const roots = []
async function mount(element) {
  const root = createRoot(document.createElement('canvas'))
  roots.push(root)
  const gl = { render: vi.fn(), setSize: vi.fn(), setPixelRatio: vi.fn(),
    xr: { addEventListener: vi.fn(), removeEventListener: vi.fn() },
    renderLists: { dispose: vi.fn() }, forceContextLoss: vi.fn() }
  await root.configure({ gl, frameloop: 'never', size: { width: 360, height: 640, top: 0, left: 0 }, dpr: 1 })
  let state
  function Probe() { state = useThree(); return null }
  await act(async () => { root.render(<><Probe />{element}</>); await new Promise((r) => setTimeout(r, 0)) })
  return state
}
async function frame(state) {
  await act(async () => { for (const { ref } of [...state.internal.subscribers]) ref.current(state, 1 / 60) })
}
const visible = (state, name) => {
  const o = state.scene.getObjectByName(name)
  let v = !!o
  for (let p = o; p && v; p = p.parent) v = p.visible
  return v
}
const countVisible = (state, name) => {
  let n = 0
  state.scene.traverse((o) => {
    if (o.name !== name) return
    let v = true
    for (let p = o; p && v; p = p.parent) v = p.visible
    if (v) n += 1
  })
  return n
}
afterEach(async () => { for (const r of roots.splice(0)) await act(async () => r.unmount()) })

describe('boss special visuals (12-05)', () => {
  it('fan telegraph: hidden when idle, grows with progress, flashes at impact; rotated to the locked yaw', async () => {
    const fanRef = { current: { active: false, x: 1, z: 2, yaw: 0, progress: 0, impactAgeMs: Infinity } }
    const state = await mount(<BossFanTelegraph fanRef={fanRef} radius={1.575} halfAngleRad={(70 * Math.PI) / 180} name="fan" />)
    await frame(state)
    expect(state.scene.getObjectByName('fan').visible).toBe(false)
    fanRef.current.active = true
    fanRef.current.progress = 0.5
    await frame(state)
    const g = state.scene.getObjectByName('fan')
    expect(g.visible).toBe(true)
    expect(g.position.x).toBe(1)
    expect(g.rotation.y).toBeCloseTo(-Math.PI / 2)
    const mark = g.getObjectByName('boss-fan-mark')
    expect(g.children).toHaveLength(1)
    expect(growOf(mark)).toBeCloseTo(0.5)
    const windup = mark.material.opacity
    fanRef.current.impactAgeMs = 0
    await frame(state)
    expect(growOf(mark)).toBe(TELEGRAPH_GROW.full)
    expect(mark.material.opacity).toBeGreaterThan(windup)
  })

  it('compass: chalk ring draws clockwise segment by segment, then the sweep flash, with a toon+outline compass prop', async () => {
    const compassRef = { current: { active: true, x: 0, z: 0, startAngle: 0, elapsedMs: 500 } }
    const state = await mount(<B01CompassVisual compassRef={compassRef} />)
    await frame(state)
    expect(visible(state, 'b01-compass-area')).toBe(true)
    expect(arcSegments(state, 'b01-compass-chalk')).toBe(18)
    expect(arcSegments(state, 'b01-compass-sweep')).toBe(0)
    compassRef.current.elapsedMs = 1400
    await frame(state)
    expect(arcSegments(state, 'b01-compass-chalk')).toBe(36)
    expect(arcSegments(state, 'b01-compass-sweep')).toBe(18)
    // Segment i covers floor angle [i, i+1] * 10 degrees (theta = atan2(z, x)): the 18 swept ones are the z >= 0 half, facing up.
    const sweep = state.scene.getObjectByName('b01-compass-sweep')
    sweep.updateMatrixWorld(true)
    const p = sweep.geometry.attributes.position
    const at = (i) => new THREE.Vector3().fromBufferAttribute(p, sweep.geometry.index.getX(i)).applyMatrix4(sweep.matrixWorld)
    for (let i = 0; i < 18 * 12; i += 3) {
      const [a, b, c] = [at(i), at(i + 1), at(i + 2)]
      expect(Math.min(a.z, b.z, c.z)).toBeGreaterThan(-1e-5)
      expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThan(0)
    }
    expect(visible(state, 'b01CompassPencilLeg')).toBe(true)
    // Outline mesh (inflated, BackSide outline material) sits under each prop mesh.
    const leg = state.scene.getObjectByName('b01CompassPencilLeg')
    expect(leg.children).toHaveLength(2)
    expect(leg.children[0].scale.x).toBeGreaterThan(1)
  })

  it('roll call: three marks appear in order; no chalk stick (the B02WorldProps attendance book replaces it)', async () => {
    const rollRef = { current: { active: true, elapsedMs: 0, marks: [{ x: 1, z: 0 }, { x: 2, z: 0 }, { x: 3, z: 0 }] } }
    const state = await mount(<B02RollCallVisual rollRef={rollRef} />)
    rollRef.current.elapsedMs = 750
    await frame(state)
    expect(countVisible(state, 'b02-roll-call-mark')).toBe(2)
    rollRef.current.elapsedMs = 1100
    await frame(state)
    expect(countVisible(state, 'b02RollCallChalk')).toBe(0)
  })

  it('dodgeball: 3 blinking lanes during the whistle, then 3 balls bouncing down their lanes', async () => {
    const dodgeRef = { current: { active: true, x: 0, z: 0, yaw: 0, elapsedMs: 300 } }
    const state = await mount(<B03DodgeballVisual dodgeRef={dodgeRef} />)
    await frame(state)
    expect(countVisible(state, 'b03-dodgeball-lane-mark')).toBe(3)
    const lane = state.scene.getObjectByName('b03-dodgeball-lane-mark')
    expect(growOf(lane)).toBeGreaterThan(0)
    expect(lane.material.userData.telegraphLane.value.z).toBeGreaterThan(0) // arrows point down the lane
    expect(countVisible(state, 'b03-dodgeball')).toBe(0)
    dodgeRef.current.elapsedMs = 1200
    await frame(state)
    expect(countVisible(state, 'b03-dodgeball')).toBe(3)
    expect(growOf(lane)).toBe(0)
  })

  it('pan eggs: eggs fly, then oil puddles with a blue slow edge for 3s', async () => {
    const eggs = getB04PanEggTargets({ originX: 0, originZ: 0, yaw: 0 })
    const panRef = { current: { eggsActive: true, eggsElapsedMs: 100, eggs } }
    const state = await mount(<B04PanEggsVisual panRef={panRef} />)
    await frame(state)
    expect(countVisible(state, 'b04-fried-egg')).toBe(4)
    expect(countVisible(state, 'b04-pan-oil-puddle')).toBe(0)
    panRef.current.eggsElapsedMs = 1500
    await frame(state)
    expect(countVisible(state, 'b04-pan-oil-puddle')).toBe(4)
    expect(countVisible(state, 'b04-pan-slow-edge')).toBe(4)
    panRef.current.eggsElapsedMs = 5000
    await frame(state)
    expect(countVisible(state, 'b04-pan-oil-puddle')).toBe(0)
  })

  it('soup chain: circles light up one after another', async () => {
    const chainRef = { current: startB04SoupChain(createB04SoupChainState(), [{ x: 3, z: 0, radius: 1.1 }, { x: -3, z: 0, radius: 1.1 }, { x: 0, z: 3, radius: 1.1 }]) }
    advanceB04SoupChain(chainRef.current, 500)
    const state = await mount(<B04SoupChainVisual chainRef={chainRef} />)
    await frame(state)
    expect(countVisible(state, 'b04-soup-chain-mark')).toBe(2)
    advanceB04SoupChain(chainRef.current, 800) // 1300
    await frame(state)
    expect(state.scene.getObjectsByProperty('name', 'b04-soup-chain-mark').filter((o) => o.visible && growOf(o) === TELEGRAPH_GROW.full)).toHaveLength(1)
  })
})
