// 코스트런 좀비(CRZ) 버스 판 레이어 — 원본 비율·흰 눈·크기·용량(버퍼보다 많이 그리지 않는다)·미리 만들기 계약(threemini 2026-12-12).
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import {
  COAST_RUN_FLIGHT_PIVOT_Y, COAST_RUN_MODEL_SCALE, buildCoastRunGeometries, coastRunBodyCapacity, createCoastRunMeshes,
  createCoastRunWalkState, drawCoastRunZombies,
} from './CoastRunZombieLayer.jsx'
import { buildKnockFlightGeometries } from './KnockFlightDeathLayer.jsx'
import { BUS_RAMPAGE, createRampageSim } from '../lib/busRampage.js'
import { BUS_RAMPAGE_FLIGHT_CAPACITY, BUS_RAMPAGE_PUFF_CAPACITY, busRampageCoastRunFlightPool } from './BusRampageScene.jsx'
import { COAST_RUN_COLOR_COMBOS, COAST_RUN_PALETTES, COAST_RUN_ZOMBIE_TYPE_CODE, coastRunSkin, coastRunUniform } from '../lib/coastRunZombie.js'
import { createKnockFlightPool, spawnKnockFlightDeath, stepKnockFlightPool } from '../lib/knockFlightDeath.js'

const colorsOf = (geometry) => {
  const a = geometry.attributes.color.array
  const out = new Set()
  for (let i = 0; i < a.length; i += 3) out.add(new THREE.Color(a[i], a[i + 1], a[i + 2]).getHex())
  return out
}
const heightOf = (geometry) => { geometry.computeBoundingBox(); return geometry.boundingBox }

describe('Coast Run zombie geometry (port of sltera-run zHeadGeo / zTorsoGeo / zArmGeo / zLegGeo)', () => {
  const geo = buildCoastRunGeometries()
  it('keeps the source box proportions', () => {
    const head = heightOf(geo.head)
    expect(head.max.x - head.min.x).toBeCloseTo(0.54, 6) // hair cap 0.54 over the 0.52 head
    expect(head.max.y).toBeCloseTo(0.25, 6) // hair top
    const torso = heightOf(geo.torso)
    expect(torso.max.x - torso.min.x).toBeCloseTo(0.58, 6)
    expect(torso.max.y - torso.min.y).toBeCloseTo(0.56, 6)
    const arm = heightOf(geo.arm)
    expect(arm.min.y).toBeCloseTo(-0.63, 6)
    const leg = heightOf(geo.leg)
    expect(leg.min.y).toBeCloseTo(-0.55, 6)
  })
  it('eyes are pure white (no red eyes) and drawn apart from the skin-tinted head', () => {
    expect([...colorsOf(geo.eyes)]).toEqual([0xffffff])
    for (const key of ['head', 'eyes', 'torso', 'arm', 'leg']) expect(colorsOf(geo[key]).has(0xd8353a)).toBe(false)
    const eyes = heightOf(geo.eyes)
    expect(eyes.max.z).toBeCloseTo(0.275, 6) // on the face (+Z), like the source
  })
  it('keeps the source part colours (mouth, hair, collar, tie, sleeves, hands, trousers, shoes)', () => {
    expect(colorsOf(geo.head)).toEqual(new Set([0xffffff, 0x3a1210, 0xefe8c9, 0x46603a]))
    expect(colorsOf(geo.torso)).toEqual(new Set([0xffffff, 0xf0f0ea, 0xb02a30]))
    expect(colorsOf(geo.arm)).toEqual(new Set([0xdedad0, 0x7fae5a]))
    expect(colorsOf(geo.leg)).toEqual(new Set([0x2a2a36, 0x1a1a20]))
  })
  it('stands as tall as the bus round box zombies once scaled (source Z_SCALE 1.05)', () => {
    // assembled standing body: shoe bottom = 0.5 − 0.55, hair top = 1.3 + 0.25 (model units)
    const coastTall = (1.3 + 0.25) - (0.5 - 0.55)
    const { groups } = buildKnockFlightGeometries()
    const skin = heightOf(groups.skin), legs = heightOf(groups.dark)
    const boxTall = skin.max.y - legs.min.y // knock-flight STANDARD body (flailing, close to standing height)
    expect(coastTall * COAST_RUN_MODEL_SCALE / 1.69).toBeGreaterThan(0.97)
    expect(coastTall * COAST_RUN_MODEL_SCALE / 1.69).toBeLessThan(1.03)
    expect(boxTall).toBeGreaterThan(1.4)
    // flight pivot = knock-flight body centre (0.63 above the feet) in Coast Run model units
    expect(COAST_RUN_FLIGHT_PIVOT_Y * COAST_RUN_MODEL_SCALE).toBeCloseTo(0.63, 6)
  })
  it('outline hulls are built (inverted hull, positions only)', () => {
    for (const key of ['headHull', 'torsoHull', 'armHull', 'legHull']) {
      expect(geo[key].attributes.position.count).toBeGreaterThan(0)
      expect(geo[key].attributes.normal).toBeUndefined()
    }
    expect(heightOf(geo.headHull).max.z).toBeGreaterThan(0.275) // head hull wraps the eyes too
  })
})

describe('Coast Run layer capacity and prebuild', () => {
  const bodyCapacity = coastRunBodyCapacity(BUS_RAMPAGE.poolCapacity, BUS_RAMPAGE_FLIGHT_CAPACITY)
  const meshes = createCoastRunMeshes(bodyCapacity, BUS_RAMPAGE_PUFF_CAPACITY, { gradient: null })
  it('is sized from the pool: every round slot walking + every flight at once', () => {
    expect(bodyCapacity).toBe(BUS_RAMPAGE.poolCapacity + BUS_RAMPAGE_FLIGHT_CAPACITY)
    expect(busRampageCoastRunFlightPool.capacity).toBe(BUS_RAMPAGE_FLIGHT_CAPACITY)
    expect(busRampageCoastRunFlightPool.puffCapacity).toBe(BUS_RAMPAGE_PUFF_CAPACITY)
    for (const x of [meshes.head, meshes.eyes, meshes.torso, meshes.shadow, meshes.hulls[0], meshes.hulls[1]]) expect(x.instanceMatrix.count).toBe(bodyCapacity)
    for (const x of [meshes.arm, meshes.leg, meshes.hulls[2], meshes.hulls[3]]) expect(x.instanceMatrix.count).toBe(bodyCapacity * 2)
    expect(meshes.puff.instanceMatrix.count).toBe(BUS_RAMPAGE_PUFF_CAPACITY)
  })
  it('is fully built at mount: visible with 0 instances, colour buffers already there (no shader change on first spawn)', () => {
    for (const x of meshes.all) { expect(x.visible).toBe(true); expect(x.count).toBe(0) }
    expect(meshes.head.instanceColor.count).toBe(bodyCapacity)
    expect(meshes.torso.instanceColor.count).toBe(bodyCapacity)
    expect(meshes.puff.instanceColor.count).toBe(BUS_RAMPAGE_PUFF_CAPACITY)
    expect(meshes.eyes.instanceMatrix).toBe(meshes.head.instanceMatrix)
    expect(meshes.hulls[2].instanceMatrix).toBe(meshes.arm.instanceMatrix)
    expect(meshes.eyes.material.color.getHex()).toBe(0xffffff)
    expect(meshes.head.material.vertexColors).toBe(true)
    expect(meshes.hulls[0].material.side).toBe(THREE.BackSide)
  })
  it('a worst-case frame (every slot a Coast Run zombie + a full flight pool + all puffs) stays inside every buffer', () => {
    const sim = createRampageSim({ bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 }, seed: 1 })
    for (let i = 0; i < sim.zAlive.length; i += 1) { sim.zAlive[i] = 1; sim.zType[i] = COAST_RUN_ZOMBIE_TYPE_CODE; sim.zColor[i] = i % COAST_RUN_COLOR_COMBOS; sim.zx[i] = i * 0.1 }
    const pool = createKnockFlightPool(BUS_RAMPAGE_FLIGHT_CAPACITY, BUS_RAMPAGE_PUFF_CAPACITY)
    for (let i = 0; i < pool.capacity * 3; i += 1) spawnKnockFlightDeath(pool, i, NaN, 0, 1, 0, 0.444, COAST_RUN_PALETTES[i % COAST_RUN_COLOR_COMBOS])
    stepKnockFlightPool(pool, 0.016)
    const walk = createCoastRunWalkState(sim.zAlive.length)
    const d = drawCoastRunZombies(meshes, sim, pool, walk, 0.444, 1 / 60)
    expect(d.walking).toBe(BUS_RAMPAGE.poolCapacity)
    expect(d.bodies).toBe(BUS_RAMPAGE.poolCapacity + pool.activeCount)
    expect(d.bodies).toBeLessThanOrEqual(bodyCapacity)
    expect(d.puffs).toBeLessThanOrEqual(BUS_RAMPAGE_PUFF_CAPACITY)
    expect(meshes.arm.count).toBe(d.bodies * 2)
    expect(meshes.hulls[3].count).toBe(d.bodies * 2)
    expect(meshes.eyes.count).toBe(d.bodies)
    for (const x of meshes.all) expect(x.count).toBeLessThanOrEqual(x.instanceMatrix.count)
    // per-instance colours: walker n = its own skin / uniform pair
    const c = new THREE.Color()
    meshes.head.getColorAt(5, c); expect(c.getHex()).toBe(coastRunSkin(5))
    meshes.torso.getColorAt(5, c); expect(c.getHex()).toBe(coastRunUniform(5))
  })
  it('only Coast Run slots are drawn; other bus-round zombies stay with the pooled renderers', () => {
    const sim = createRampageSim({ bounds: { minX: -50, maxX: 50, minZ: -50, maxZ: 50 }, seed: 1 })
    sim.zAlive[0] = 1; sim.zType[0] = 112
    sim.zAlive[1] = 1; sim.zType[1] = COAST_RUN_ZOMBIE_TYPE_CODE
    const pool = createKnockFlightPool(4, 8)
    const d = drawCoastRunZombies(meshes, sim, pool, createCoastRunWalkState(sim.zAlive.length), 0.444, 0)
    expect(d).toMatchObject({ walking: 1, bodies: 1, puffs: 0 })
  })
})
