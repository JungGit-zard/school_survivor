// 마을버스(RampageBus) · 버스기사(BusDriverModel) · Stage 8 탈출구 주차 장면 — 크기·움직임·자리 계약(threemini 2026-12-12).
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { EXPANSION_STAGES } from '../lib/expansionContent.js'
import { RAMPAGE_BUS_HALF_LENGTH as SIM_HALF_LENGTH, RAMPAGE_BUS_HALF_WIDTH as SIM_HALF_WIDTH } from '../lib/busRampage.js'
import {
  RAMPAGE_BUS_HALF_LENGTH, RAMPAGE_BUS_HALF_WIDTH, RAMPAGE_BUS_IMPACT, RAMPAGE_BUS_MODEL_SCALE, RAMPAGE_BUS_RIDER_SLOT, RAMPAGE_BUS_WHEELS,
  getRampageBusGeometries, rampageBusMotion, rampageBusWheelSpin,
} from './RampageBus.jsx'
import { BUS_DRIVER_WHEEL, busDriverWheelCenter } from './BusDriverModel.jsx'
import { STAGE8_EXIT_BUS } from './Stage8ExitBus.jsx'
import { measureGroundView } from './BusRampageScene.jsx'

describe('RampageBus footprint', () => {
  it('re-exports the simulation footprint (single source of truth)', () => {
    expect(RAMPAGE_BUS_HALF_WIDTH).toBe(SIM_HALF_WIDTH)
    expect(RAMPAGE_BUS_HALF_LENGTH).toBe(SIM_HALF_LENGTH)
    expect(RAMPAGE_BUS_MODEL_SCALE).toBeCloseTo(0.8, 6)
  })
  it('every body part, wheel and lamp fits inside the 1.6 × 3.2u box once scaled', () => {
    const geo = getRampageBusGeometries()
    const box = new THREE.Box3()
    for (const key of ['body', 'glass', 'lamps', 'decals']) {
      geo[key].computeBoundingBox()
      box.union(geo[key].boundingBox)
    }
    geo.axle.computeBoundingBox()
    for (const z of [RAMPAGE_BUS_WHEELS.front, RAMPAGE_BUS_WHEELS.rear]) {
      const b = geo.axle.boundingBox.clone().translate(new THREE.Vector3(0, RAMPAGE_BUS_WHEELS.radius, z))
      box.union(b)
    }
    const s = RAMPAGE_BUS_MODEL_SCALE
    expect(Math.max(-box.min.x, box.max.x) * s).toBeLessThanOrEqual(RAMPAGE_BUS_HALF_WIDTH + 1e-6)
    expect(Math.max(-box.min.z, box.max.z) * s).toBeLessThanOrEqual(RAMPAGE_BUS_HALF_LENGTH + 1e-6)
    expect(box.min.y).toBeGreaterThanOrEqual(-1e-6)
  })
  it('Rosari rides at world size with her feet on the bus floor, under the roof', () => {
    const [x, y, z] = RAMPAGE_BUS_RIDER_SLOT
    const feet = y - 0.32
    expect(Math.abs(x)).toBeLessThan(RAMPAGE_BUS_HALF_WIDTH)
    expect(Math.abs(z)).toBeLessThan(RAMPAGE_BUS_HALF_LENGTH)
    expect(feet).toBeGreaterThan(0.3)
    expect(feet + 0.81).toBeLessThan(1.78 * RAMPAGE_BUS_MODEL_SCALE) // gameplay Rosari ≈ 0.80u, roof underside
  })
})

describe('RampageBus motion', () => {
  it('rests still when parked and never allocates a new result object', () => {
    const out = {}
    const m = rampageBusMotion(3, 0, 0, -1, out)
    expect(m).toBe(out)
    expect(m.y).toBeCloseTo(0, 9); expect(m.pitch).toBeCloseTo(0, 9); expect(m.roll).toBeCloseTo(0, 9)
  })
  it('hops up with the nose lifted right after an impact and settles after the hop', () => {
    const mid = { ...rampageBusMotion(0, 0, 0, RAMPAGE_BUS_IMPACT.durationSec / 2, {}) }
    expect(mid.y).toBeGreaterThan(0.1)
    expect(mid.pitch).toBeLessThan(0)
    const after = rampageBusMotion(0, 0, 0, RAMPAGE_BUS_IMPACT.durationSec + 0.01, {})
    expect(after.y).toBe(0)
  })
  it('leans outward on a turn toward +X (steer +)', () => {
    expect(rampageBusMotion(0, 7, 1, -1, {}).roll).toBeGreaterThan(0)
  })
  it('wheels roll forward with world speed on the scaled wheel', () => {
    expect(rampageBusWheelSpin(7, 1)).toBeCloseTo(7 / (RAMPAGE_BUS_WHEELS.radius * RAMPAGE_BUS_MODEL_SCALE), 6)
  })
})

describe('BusDriverModel steering wheel', () => {
  it('the wheel rim sits where the seated hands grip it', () => {
    expect(BUS_DRIVER_WHEEL.radius).toBeGreaterThan(0.15)
    expect(BUS_DRIVER_WHEEL.radius).toBeLessThan(0.22)
    const [, y, z] = busDriverWheelCenter()
    expect(y).toBeGreaterThan(0.55)
    expect(z).toBeGreaterThan(0.3)
  })
})

describe('Stage 8 exit bus placement', () => {
  const layout = EXPANSION_STAGES.stage8.layout
  const { bus, driver } = STAGE8_EXIT_BUS
  // heading −π/2: the bus's length runs along x
  const busBox = { minX: bus.x - RAMPAGE_BUS_HALF_LENGTH, maxX: bus.x + RAMPAGE_BUS_HALF_LENGTH, minZ: bus.z - RAMPAGE_BUS_HALF_WIDTH, maxZ: bus.z + RAMPAGE_BUS_HALF_WIDTH }
  it('stays clear of the exit portal ring (radius 1.5 at the anchor)', () => {
    const [ax, , az] = layout.portalAnchorUnits
    const dx = Math.max(busBox.minX - ax, 0, ax - busBox.maxX)
    const dz = Math.max(busBox.minZ - az, 0, az - busBox.maxZ)
    expect(Math.hypot(dx, dz)).toBeGreaterThan(1.5)
    expect(Math.hypot(driver.x - ax, driver.z - az)).toBeGreaterThan(1.5 + 0.3)
  })
  it('does not overlap any Stage 8 obstacle or stall', () => {
    for (const o of [...(layout.obstacles ?? []), ...(layout.breakables ?? [])]) {
      const overlap = busBox.minX < o.xUnits + o.halfXUnits && busBox.maxX > o.xUnits - o.halfXUnits
        && busBox.minZ < o.zUnits + o.halfZUnits && busBox.maxZ > o.zUnits - o.halfZUnits
      expect(overlap, o.id).toBe(false)
    }
  })
})

describe('Stage 7 planters stop the bus (board obstacles = main-game collider boxes)', () => {
  const planter = EXPANSION_STAGES.stage7.layout.obstacles.find((o) => o.id === 'exp_s7_planter_east')
  // Bus box while heading north (π): axis-aligned, half 0.8 × 1.6. Penetration = the smaller axis overlap.
  const penetration = (sim) => {
    const ox = Math.min(sim.busX + RAMPAGE_BUS_HALF_WIDTH, planter.xUnits + planter.halfXUnits) - Math.max(sim.busX - RAMPAGE_BUS_HALF_WIDTH, planter.xUnits - planter.halfXUnits)
    const oz = Math.min(sim.busZ + RAMPAGE_BUS_HALF_LENGTH, planter.zUnits + planter.halfZUnits) - Math.max(sim.busZ - RAMPAGE_BUS_HALF_LENGTH, planter.zUnits - planter.halfZUnits)
    return ox > 0 && oz > 0 ? Math.min(ox, oz) : 0
  }
  const drive = async (x0, steps) => {
    const { createRampageSim, getRampageBoard, stepRampageSim } = await import('../lib/busRampage.js')
    const board = getRampageBoard('stage7')
    expect(board.obstacles.some((o) => o.x === planter.xUnits && o.z === planter.zUnits)).toBe(true)
    const sim = createRampageSim({ ...board, seed: 7, start: { x: x0, z: 5, heading: Math.PI } })
    const view = { centerX: 0, centerZ: 0, halfWidth: 60, up: 60, down: 60 } // everything "visible" → nothing spawns in the way
    let worst = 0
    for (let i = 0; i < steps; i += 1) { stepRampageSim(sim, { x: 0, z: -1 }, 1 / 60, view); worst = Math.max(worst, penetration(sim)) }
    return { sim, worst }
  }
  it('head-on: the bus slides around the planter (never through it)', async () => {
    expect(planter).toBeTruthy()
    const { worst } = await drive(planter.xUnits, 240)
    expect(worst).toBeLessThan(0.35) // at most the rounded-corner depth while it slides off the face
  })
  it('offset: the bus slides past the planter, sinking in no deeper than its rounded corner', async () => {
    const { sim, worst } = await drive(planter.xUnits - 1.0, 240)
    expect(sim.busZ).toBeLessThan(planter.zUnits) // got past it
    expect(worst).toBeLessThan(0.35)
  })
})

describe('BusRampageScene lifecycle', () => {
  const hooks = () => {
    const calls = { resetPool: 0, resetFlights: 0, startAudio: 0, releaseSlots: 0, stopAudio: 0 }
    return {
      calls,
      begin: { resetPool: () => { calls.resetPool += 1 }, resetFlights: () => { calls.resetFlights += 1 }, startAudio: () => { calls.startAudio += 1 } },
      cleanup: { releaseSlots: () => { calls.releaseSlots += 1 }, stopAudio: () => { calls.stopAudio += 1 } },
    }
  }
  it('remounting onto a finished round ({ done: true }) starts no audio and resets nothing', async () => {
    const { _resetBusRampageSceneForTests, beginBusRampageIfNeeded, runnerForMount, cleanupBusRampageOnUnmount } = await import('./BusRampageScene.jsx')
    _resetBusRampageSceneForTests()
    const h = hooks()
    const r = runnerForMount(1)
    expect(beginBusRampageIfNeeded(r, { active: false, done: true, kills: 12, remainingSec: 0 }, 1, h.begin)).toBe(false)
    expect(h.calls).toMatchObject({ resetPool: 0, resetFlights: 0, startAudio: 0 })
    expect(r.finished).toBe(true)
    expect(r.audioStopped).toBe(true)
    cleanupBusRampageOnUnmount(r, h.cleanup)
    expect(h.calls).toMatchObject({ releaseSlots: 0, stopAudio: 0 })
  })
  it('the offer cut (no round yet) does nothing; the round starts once; a remount after it keeps the same finished round', async () => {
    const { _resetBusRampageSceneForTests, beginBusRampageIfNeeded, runnerForMount, cleanupBusRampageOnUnmount } = await import('./BusRampageScene.jsx')
    _resetBusRampageSceneForTests()
    const h = hooks()
    const r = runnerForMount(2)
    expect(beginBusRampageIfNeeded(r, null, 2, h.begin)).toBe(false)
    expect(r.started).toBe(false)
    expect(beginBusRampageIfNeeded(r, { active: true, done: false }, 2, h.begin)).toBe(true)
    expect(beginBusRampageIfNeeded(r, { active: true, done: false }, 2, h.begin)).toBe(false)
    expect(h.calls).toMatchObject({ resetPool: 1, resetFlights: 1, startAudio: 1 })
    r.sim.done = true; r.finished = true; r.audioStopped = true // round ran out
    cleanupBusRampageOnUnmount(r, h.cleanup)
    expect(h.calls).toMatchObject({ releaseSlots: 0, stopAudio: 0 })
    const again = runnerForMount(2)
    expect(again).toBe(r) // terminus pose kept
    expect(beginBusRampageIfNeeded(again, { active: false, done: true }, 2, h.begin)).toBe(false)
    expect(h.calls.startAudio).toBe(1)
    expect(runnerForMount(3)).not.toBe(r) // a new run gets a fresh round
  })
  it('unmounting never writes the player position (the new run sets its own start)', async () => {
    const { _resetBusRampageSceneForTests, beginBusRampageIfNeeded, runnerForMount, cleanupBusRampageOnUnmount } = await import('./BusRampageScene.jsx')
    const { playerPos } = await import('../lib/refs.js')
    _resetBusRampageSceneForTests()
    const h = hooks()
    const r = runnerForMount(4)
    beginBusRampageIfNeeded(r, { active: true, done: false }, 4, h.begin)
    playerPos.set(5, 0.32, 7) // e.g. resetGame already placed the next run's start
    cleanupBusRampageOnUnmount(r, h.cleanup) // quit mid-round
    expect(playerPos.toArray()).toEqual([5, 0.32, 7])
    expect(h.calls).toMatchObject({ releaseSlots: 1, stopAudio: 1 })
  })
  it('a hit body starts outside the bus box on the side it is knocked toward', async () => {
    const { flightStartOutsideBus, BUS_RAMPAGE_FLIGHT_CLEARANCE } = await import('./BusRampageScene.jsx')
    // bus at origin heading +Z; zombie inside the front-right of the box, knocked forward-right
    const p = flightStartOutsideBus(0, 0, 0, -0.5, 1.2, -0.6, 1, {})
    const outside = Math.abs(p.x) >= RAMPAGE_BUS_HALF_WIDTH + BUS_RAMPAGE_FLIGHT_CLEARANCE - 1e-6 || Math.abs(p.z) >= RAMPAGE_BUS_HALF_LENGTH + BUS_RAMPAGE_FLIGHT_CLEARANCE - 1e-6
    expect(outside).toBe(true)
    expect(p.z).toBeGreaterThan(1.2) // pushed along the knock direction
    const q = flightStartOutsideBus(0, 0, 0, 3, 3, 1, 0, {}) // already outside: unchanged
    expect(q).toEqual({ x: 3, z: 3 })
  })
})

describe('BusRampageScene ground view', () => {
  it('measures the play camera footprint on the ground around the focus', () => {
    const camera = new THREE.PerspectiveCamera(30, 412 / 860, 1, 500)
    camera.position.set(2, 17, 5 + 17); camera.lookAt(2, 0, 5); camera.updateMatrixWorld(); camera.updateProjectionMatrix()
    const g = measureGroundView(camera, {})
    expect(g.minX).toBeLessThan(2); expect(g.maxX).toBeGreaterThan(2)
    expect(g.minZ).toBeLessThan(5); expect(g.maxZ).toBeGreaterThan(5)
    expect(5 - g.minZ).toBeGreaterThan(g.maxZ - 5) // perspective: more ground ahead (up-screen) than below
  })
})
