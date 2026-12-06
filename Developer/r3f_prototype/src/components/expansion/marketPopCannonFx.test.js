// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createMarketEnvironment } from './marketEnvironment.js'
import { EXPANSION_STAGES } from '../../lib/expansionContent.js'
import { EXPANSION_STAGE_VISUALS } from '../../lib/expansionVisuals.js'
import { triCount } from './bungeoppangStallModel.js'
import { getMarketPopMachineAnchors, poseMarketPopDrum } from './marketPopMachineModel.js'
import {
  POP_FX, attachMarketPopDrum, createMarketPopCannonFx, disposeMarketPopCannonFx, marketPopCannonFxWorstCase, resetMarketPopCannonFx,
  updateMarketPopCannonFx,
} from './marketPopCannonFx.js'
import { createPopCannonState, getPopCannonConfig, stepPopCannon } from '../../lib/marketPopCannon.js'

// Stage 8 뻥튀기 「뻥이요!」(H08) dedicated drawing (2026-12-06 threemini): machine model + effect pools. Rules are untouched
// (lib/marketPopCannon.test.js); this checks the picture follows them and stays in budget.

vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '', strokeStyle: '', lineWidth: 0, lineJoin: '',
  fillRect() {}, clearRect() {}, fillText() {}, strokeText() {}, save() {}, restore() {}, translate() {}, rotate() {}, beginPath() {}, arc() {}, fill() {}, ellipse() {},
  measureText: (t) => ({ width: t.length * 30 }), createRadialGradient: () => ({ addColorStop() {} }),
})

const cfg = getPopCannonConfig('stage8')
const layout = EXPANSION_STAGES.stage8.layout
const rect = layout.obstacles.find((o) => o.id === 'exp_s8_pop_machine')
// Before 2026-12-06 the popMachine prop (crude drum + cage + grandpa) was 2 draw calls / 2,368 triangles.
const OLD_PROP = { draws: 2, tris: 2368 }

function board() {
  const root = createMarketEnvironment('stage8', { ...EXPANSION_STAGE_VISUALS.stage8 }, { halfX: 9.36, halfZ: 18 }, { layout })
  return root.userData.marketProps.userData.marketProps.popMachine
}
const mats = (mesh) => (Array.isArray(mesh.material) ? mesh.material : [mesh.material])
const isOutlineMat = (m) => m.side === THREE.BackSide || /outline/.test(m.name ?? '')
function liveInstances(mesh) {
  const out = [], M = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3()
  for (let i = 0; i < mesh.count; i++) { mesh.getMatrixAt(i, M); M.decompose(p, q, s); out.push({ p: p.clone(), s: s.clone() }) }
  return out
}
// Drive the real rule state machine with the game clock and the effects with it.
function run(fx, state, fromMs, toMs, stepMs = 16) {
  const ev = {}
  for (let t = fromMs; t <= toMs; t += stepMs) { stepPopCannon(state, cfg, { nowMs: t }, ev); updateMarketPopCannonFx(fx, state, t) }
}

describe('Stage 8 뻥튀기 machine model', () => {
  it('stands on the data rectangle: the blast origin is the collider centre, the drum is an appended child of the prop', () => {
    expect(cfg.originUnits).toEqual([rect.xUnits, rect.zUnits])
    const prop = board()
    const drum = prop.userData.popDrum
    expect(drum?.name).toBe('market-popMachine-drum')
    expect(prop.children.indexOf(drum)).toBe(prop.children.length - 1)
    expect(prop.children.slice(0, 2).map((c) => c.name)).toEqual(['market-prop-popMachine-solid', 'market-prop-popMachine-outline'])
    // every vertex (body and drum, below the overhead line) inside the 1.4 × 1.4 u collider (+0.07 like MarketProps 7a)
    prop.updateMatrixWorld(true)
    const v = new THREE.Vector3()
    prop.traverse((m) => {
      if (!m.isMesh) return
      const pos = m.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld)
        if (v.y >= 2) continue
        expect(Math.abs(v.x - rect.xUnits), `${m.name} x ${v.x}`).toBeLessThanOrEqual(rect.halfXUnits + 0.07)
        expect(Math.abs(v.z - rect.zUnits), `${m.name} z ${v.z}`).toBeLessThanOrEqual(rect.halfZUnits + 0.07)
      }
    })
  })

  it('the drum keeps the board outline recipe (toon body + inverted hull) and has its own heat material', () => {
    const drum = board().userData.popDrum
    const [solid, hull] = drum.children
    expect(solid.material.type).toBe('MeshToonMaterial')
    expect(solid.material.vertexColors).toBe(true)
    expect(hull.material.name).toBe('schoolyard-prop-outline')
    const base = drum.position.clone()
    poseMarketPopDrum(drum, 0.02, 0.01, -0.02, 1)
    expect(drum.position.x - base.x).toBeCloseTo(0.02, 6)
    expect(solid.material.emissive.r).toBeGreaterThan(0.3)
    expect(solid.material.emissive.g).toBeLessThan(solid.material.emissive.r * 0.4)
    poseMarketPopDrum(drum, 0, 0, 0, 0)
    expect(drum.position.equals(base)).toBe(true)
    expect(solid.material.emissive.getHex()).toBe(0)
  })

  it('budget: ≤ 4 extra draw calls and ≤ 2,500 extra triangles (board prop growth + every effect slot live at once)', () => {
    const prop = board()
    let draws = 0, tris = 0
    prop.traverse((o) => { if (o.isMesh) { draws++; tris += triCount(o.geometry) } })
    const fx = createMarketPopCannonFx(cfg)
    const worst = marketPopCannonFxWorstCase(fx)
    const extra = { draws: draws - OLD_PROP.draws + worst.drawCalls, tris: tris - OLD_PROP.tris + worst.triangles }
    console.info('[stage8 pop cannon budget]', { prop: { draws, tris }, fx: worst, extra })
    expect(extra.draws).toBeLessThanOrEqual(4)
    expect(extra.tris).toBeLessThanOrEqual(2500)
    disposeMarketPopCannonFx(fx)
  })
})

describe('Stage 8 뻥튀기 effects follow lib/marketPopCannon (40 s bang)', () => {
  const [ox, oz] = cfg.originUnits
  const A = getMarketPopMachineAnchors(ox, oz)

  it('no outline on any effect; two pools, made once', () => {
    const fx = createMarketPopCannonFx(cfg)
    const meshes = []; fx.root.traverse((o) => { if (o.isMesh) meshes.push(o) })
    expect(meshes.map((m) => m.name).sort()).toEqual(['market-pop-bits', 'market-pop-mist'])
    for (const m of meshes) for (const mat of mats(m)) expect(isOutlineMat(mat), m.name).toBe(false)
    expect(fx.mist.material.transparent).toBe(true)
    expect(fx.mist.material.opacity).toBeLessThan(0.8) // the steam column never hides zombies or Rosari
    disposeMarketPopCannonFx(fx)
  })

  it('idle → warning (shake, heat, needle up, pale-yellow dashed ring r 2.5) → bang (column, grains) → grains gone', () => {
    const fx = createMarketPopCannonFx(cfg)
    const drum = board().userData.popDrum
    attachMarketPopDrum(fx, drum)
    const base = drum.position.clone()
    const state = createPopCannonState()
    const mistObjects = fx.mist.instanceMatrix, bitsObjects = fx.bits.instanceMatrix

    // idle (30 s): wisps + needle only, drum cold and still
    run(fx, state, 29000, 30000)
    expect(fx.mist.count).toBe(POP_FX.wisps)
    expect(fx.bits.count).toBe(1)
    expect(drum.position.distanceTo(base)).toBe(0)
    expect(drum.userData.popDrumMaterial.emissive.getHex()).toBe(0)
    const needleIdle = liveInstances(fx.bits)[0].p.clone()

    // warning: 38.5 s … 40 s — at 39.7 s
    run(fx, state, 30016, 39700)
    expect(state.phase).toBe('warning')
    expect(drum.position.distanceTo(base)).toBeGreaterThan(0)
    expect(drum.position.distanceTo(base)).toBeLessThan(0.05)
    expect(drum.userData.popDrumMaterial.emissive.r).toBeGreaterThan(0.3)
    const live = liveInstances(fx.mist)
    const ring = live.filter((i) => i.p.y < 0.1)
    expect(ring).toHaveLength(POP_FX.ringDashes)
    for (const d of ring) expect(Math.hypot(d.p.x - ox, d.p.z - oz)).toBeCloseTo(cfg.radiusUnits, 5)
    const needleHigh = liveInstances(fx.bits)[0].p
    expect(needleHigh.x).toBeGreaterThan(needleIdle.x) // swung clockwise towards the red zone (upper right)

    // the bang at 40 s: steam column 1.5–2 u above the lid, ring flicks out and goes, grains fly
    run(fx, state, 39716, 40500)
    expect(state.popCount).toBe(1)
    const puffs = liveInstances(fx.mist).filter((i) => i.p.y > 0.1)
    const top = Math.max(...puffs.map((i) => i.p.y))
    expect(top - A.lid[1]).toBeGreaterThan(1.0)
    expect(top - A.lid[1]).toBeLessThanOrEqual(2.0)
    expect(fx.bits.count).toBe(1 + POP_FX.grains)
    run(fx, state, 40516, 40700)
    expect(liveInstances(fx.mist).filter((i) => i.p.y < 0.1)).toHaveLength(0) // ring gone after the bang

    // 1.5 s after: every grain on the floor, inside the radius; column gone (wisps back)
    run(fx, state, 40716, 41500)
    const grains = liveInstances(fx.bits).slice(1)
    expect(grains).toHaveLength(POP_FX.grains)
    for (const g of grains) {
      expect(g.p.y).toBeLessThan(0.1)
      expect(Math.hypot(g.p.x - ox, g.p.z - oz)).toBeLessThanOrEqual(cfg.radiusUnits)
    }
    expect(fx.mist.count).toBe(POP_FX.wisps)
    expect(drum.userData.popDrumMaterial.emissive.r).toBeLessThan(0.2) // cooled down (1.2 s)

    // 2–3 s on the floor, then gone (before the next warning at 98.5 s)
    run(fx, state, 41516, 42200)
    expect(fx.bits.count).toBe(1 + POP_FX.grains)
    run(fx, state, 42216, 44600)
    expect(fx.bits.count).toBe(1)
    expect(drum.position.distanceTo(base)).toBe(0)
    expect(drum.userData.popDrumMaterial.emissive.getHex()).toBe(0)

    // the same buffers the whole time (pool reuse, nothing re-created)
    expect(fx.mist.instanceMatrix).toBe(mistObjects)
    expect(fx.bits.instanceMatrix).toBe(bitsObjects)
    expect(fx.mist.count).toBeLessThanOrEqual(marketPopCannonFxWorstCase(fx).mistCapacity)

    resetMarketPopCannonFx(fx)
    expect(fx.mist.count + fx.bits.count).toBe(0)
    disposeMarketPopCannonFx(fx)
  })

  it('the next bang (100 s) reuses the pools and lands the grains somewhere else', () => {
    const fx = createMarketPopCannonFx(cfg)
    const state = createPopCannonState()
    run(fx, state, 39000, 41500)
    const first = liveInstances(fx.bits).slice(1).map((g) => g.p.clone())
    run(fx, state, 98000, 101500)
    expect(state.popCount).toBe(2)
    const second = liveInstances(fx.bits).slice(1).map((g) => g.p)
    expect(second).toHaveLength(POP_FX.grains)
    expect(second.some((p, i) => p.distanceTo(first[i]) > 0.05)).toBe(true)
    disposeMarketPopCannonFx(fx)
  })
})
