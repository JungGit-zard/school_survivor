// @vitest-environment jsdom
// 버스 판 노점 그림(BusRampageStalls.jsx) — 미리 만든 풀 용량 · 부서짐 연출 · 새 판 초기화 · 갈아타기 연기 · 노란 학원 버스 크기.
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { getRampageBoard, RAMPAGE_BUSES } from '../lib/busRampage.js'
import {
  BUS_STALL_DEBRIS_PER_STALL, BUS_STALL_GOODS_PER_STALL, BUS_STALL_PIECE_LIFE_SEC, BUS_SWITCH_PUFF_SEC,
  buildBusRampageStalls, disposeBusRampageStalls, stepBusRampageStalls,
} from './BusRampageStalls.jsx'
import { MASCOT_STALL_BONES } from './expansion/bungeoppangStallModel.js'
import { CLASSIC_CART_BONES } from './expansion/bungeoppangClassicCartModel.js'
import { getVillageBusGeometries } from './VillageBusModel.jsx'
import { YELLOW_BUS_RIDER_SLOT, YELLOW_BUS_ROOF_Y } from './RampageYellowBus.jsx'

vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '', strokeStyle: '', lineWidth: 0, lineJoin: '',
  fillRect() {}, clearRect() {}, fillText() {}, strokeText() {}, save() {}, restore() {}, translate() {}, rotate() {}, beginPath() {}, arc() {}, fill() {}, ellipse() {},
  measureText: (t) => ({ width: t.length * 30 }), createRadialGradient: () => ({ addColorStop() {} }), scale() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, arcTo() {},
})

const BOARD = getRampageBoard()
const DT = 1 / 60
const fakeSim = () => ({ stallBroken: new Uint8Array(3), stallHitVX: new Float32Array(3), stallHitVZ: new Float32Array(3), switchCount: 0, switchX: 0, switchZ: 0 })
const run = (L, sim, sec) => { for (let t = 0; t < sec - 1e-9; t += DT) stepBusRampageStalls(L, sim, DT) }
const pools = (L) => [L.pools.mascot, L.pools.classic, L.pools.goods]
const liveCount = (pool) => pool.t0.reduce((n, v) => n + (v >= 0 ? 1 : 0), 0)

describe('BusRampageStalls — build', () => {
  it('builds the three board stalls from the existing models at their rectangles, no vendors', () => {
    const L = buildBusRampageStalls(BOARD.stalls)
    expect(L.entries.map((e) => e.model)).toEqual(['mascot', 'classic', 'classic'])
    for (const e of L.entries) {
      const d = e.def
      expect(Math.abs(e.stall.position.x - d.x)).toBeLessThanOrEqual(d.halfX)
      expect(Math.abs(e.stall.position.z - d.z)).toBeLessThanOrEqual(d.halfZ)
      expect(e.stall.userData.bones ?? e.stall.userData.body.userData.skeleton.bones).toBeTruthy()
    }
    let vendors = 0
    L.root.traverse((o) => { if (/vendor/i.test(o.name)) vendors += 1 })
    expect(vendors).toBe(0)
    disposeBusRampageStalls(L)
  })
  it('fixed pools sized at mount: 22 pieces + 6 fish per stall; visible for the warm-up compile, hidden after the first frame', () => {
    const L = buildBusRampageStalls(BOARD.stalls)
    expect(L.pools.mascot.n).toBe(1 * BUS_STALL_DEBRIS_PER_STALL)
    expect(L.pools.classic.n).toBe(2 * BUS_STALL_DEBRIS_PER_STALL)
    expect(L.pools.goods.n).toBe(3 * BUS_STALL_GOODS_PER_STALL)
    for (const p of pools(L)) { expect(p.mesh.visible).toBe(true); expect(p.mesh.count).toBe(p.n) }
    expect(L.puff.visible).toBe(true)
    stepBusRampageStalls(L, fakeSim(), DT)
    for (const p of pools(L)) expect(p.mesh.visible).toBe(false)
    expect(L.puff.visible).toBe(false)
    disposeBusRampageStalls(L)
  })
  it('effects carry no outline hull (toon solids only)', () => {
    const L = buildBusRampageStalls(BOARD.stalls)
    for (const p of pools(L)) {
      expect(p.mesh.material).toBeInstanceOf(THREE.MeshToonMaterial)
      expect(p.mesh.material.side).toBe(THREE.FrontSide)
      expect(p.mesh.children).toHaveLength(0)
    }
    expect(L.puff.material).toBeInstanceOf(THREE.MeshToonMaterial)
    disposeBusRampageStalls(L)
  })
})

describe('BusRampageStalls — breaking', () => {
  it('a hit stall wrecks at once; its pieces fly the way the bus drove, then shrink away by 2 s; no buffer growth', () => {
    const L = buildBusRampageStalls(BOARD.stalls)
    const sim = fakeSim()
    stepBusRampageStalls(L, sim, DT)
    const refs = pools(L).map((p) => [p.mesh.instanceMatrix.array, p.pos, p.mesh.geometry, p.mesh.material])
    const before = { mascot: L.entries[0], cart: L.entries[1] }
    const startX = []
    sim.stallBroken[1] = 1; sim.stallHitVX[1] = 7; sim.stallHitVZ[1] = 0 // west cart rammed heading east at top speed
    stepBusRampageStalls(L, sim, DT)
    const pool = L.pools.classic
    const s0 = before.cart.boxStart
    for (let i = 0; i < BUS_STALL_DEBRIS_PER_STALL; i += 1) startX.push(pool.pos[(s0 + i) * 3])
    expect(liveCount(pool)).toBe(BUS_STALL_DEBRIS_PER_STALL)
    expect(liveCount(L.pools.goods)).toBe(BUS_STALL_GOODS_PER_STALL)
    expect(liveCount(L.pools.mascot)).toBe(0)
    expect(pool.mesh.visible).toBe(true)
    run(L, sim, 0.3)
    let dx = 0
    for (let i = 0; i < BUS_STALL_DEBRIS_PER_STALL; i += 1) dx += pool.pos[(s0 + i) * 3] - startX[i]
    expect(dx / BUS_STALL_DEBRIS_PER_STALL).toBeGreaterThan(0.6) // carried along +x by the bus
    run(L, sim, 0.6)
    expect(before.cart.stall.userData.bones[CLASSIC_CART_BONES.wreck].scale.y).toBeCloseTo(1, 3) // wreck shape on the ground
    expect(before.mascot.bones[MASCOT_STALL_BONES.base].scale.x).toBe(1) // the others stay whole
    run(L, sim, BUS_STALL_PIECE_LIFE_SEC)
    for (const p of pools(L)) { expect(liveCount(p)).toBe(0); expect(p.mesh.visible).toBe(false) }
    pools(L).forEach((p, k) => {
      expect(p.mesh.instanceMatrix.array).toBe(refs[k][0]); expect(p.pos).toBe(refs[k][1])
      expect(p.mesh.geometry).toBe(refs[k][2]); expect(p.mesh.material).toBe(refs[k][3])
      expect(p.mesh.count).toBe(p.n)
    })
    disposeBusRampageStalls(L)
  })
  it('all three at once fit the pools; the village stall folds and drops its fish sign like the main game', () => {
    const L = buildBusRampageStalls(BOARD.stalls)
    const sim = fakeSim()
    stepBusRampageStalls(L, sim, DT)
    sim.stallBroken.fill(1); sim.stallHitVZ.fill(-7)
    stepBusRampageStalls(L, sim, DT)
    expect(liveCount(L.pools.mascot) + liveCount(L.pools.classic)).toBe(3 * BUS_STALL_DEBRIS_PER_STALL)
    expect(liveCount(L.pools.goods)).toBe(3 * BUS_STALL_GOODS_PER_STALL)
    run(L, sim, 1)
    const b = L.entries[0].bones
    expect(b[MASCOT_STALL_BONES.base].scale.x).toBeLessThan(1e-3)
    expect(b[MASCOT_STALL_BONES.sign].position.y).toBeLessThan(0.2)
    expect(L.entries[0].ud.glow.visible).toBe(false)
    expect(L.entries.every((e) => !e.ud.steamMesh.visible)).toBe(true) // dust done
    disposeBusRampageStalls(L)
  })
  it('a new round (new sim) stands all three back up; a remount onto a finished round shows the wrecks at once', () => {
    const L = buildBusRampageStalls(BOARD.stalls)
    const a = fakeSim()
    stepBusRampageStalls(L, a, DT)
    a.stallBroken.fill(1)
    run(L, a, 0.2)
    const steamColor = L.entries[1].steamBase.color.getHex()
    const b = fakeSim()
    stepBusRampageStalls(L, b, DT)
    for (const p of pools(L)) expect(liveCount(p)).toBe(0)
    expect(L.entries[0].bones[MASCOT_STALL_BONES.base].scale.x).toBe(1)
    expect(L.entries[1].stall.userData.bones[CLASSIC_CART_BONES.wreck].scale.y).toBeLessThan(1e-3)
    expect(L.entries[1].ud.steamMesh.material.color.getHex()).toBe(steamColor)
    expect(L.entries.every((e) => e.breakT < 0)).toBe(true)
    const done = fakeSim(); done.stallBroken[0] = 1; done.stallBroken[2] = 1
    stepBusRampageStalls(L, done, DT)
    expect(L.entries[0].bones[MASCOT_STALL_BONES.base].scale.x).toBeLessThan(1e-3)
    expect(L.entries[2].stall.userData.bones[CLASSIC_CART_BONES.wreck].scale.y).toBeCloseTo(1, 3)
    expect(L.entries[1].breakT).toBe(-1)
    for (const p of pools(L)) expect(liveCount(p)).toBe(0) // no replayed explosion
    disposeBusRampageStalls(L)
  })
})

describe('bus switch puff + school bus size', () => {
  it('a switch puffs once at the switch spot for 0.6 s', () => {
    const L = buildBusRampageStalls(BOARD.stalls)
    const sim = fakeSim()
    stepBusRampageStalls(L, sim, DT)
    sim.switchCount = 1; sim.switchX = -3; sim.switchZ = -8
    stepBusRampageStalls(L, sim, DT)
    expect(L.puff.visible).toBe(true)
    expect([L.puff.position.x, L.puff.position.z]).toEqual([-3, -8])
    run(L, sim, BUS_SWITCH_PUFF_SEC)
    expect(L.puff.visible).toBe(false)
    disposeBusRampageStalls(L)
  })
  it('the parked school bus is the Stage 7 yellow bus model, filling its 4 × 2 u collision box; Rosari stands on its roof', () => {
    const geo = getVillageBusGeometries()
    geo.body.computeBoundingBox()
    const bb = geo.body.boundingBox
    const Y = RAMPAGE_BUSES[1]
    expect(Math.max(-bb.min.x, bb.max.x)).toBeLessThanOrEqual(Y.halfW + 1e-6)
    expect(Math.max(-bb.min.z, bb.max.z)).toBeLessThanOrEqual(Y.halfL + 1e-6)
    expect(Math.max(-bb.min.x, bb.max.x)).toBeGreaterThan(Y.halfW * 0.85)
    expect(Math.max(-bb.min.z, bb.max.z)).toBeGreaterThan(Y.halfL * 0.9)
    expect(bb.max.y).toBeGreaterThan(YELLOW_BUS_ROOF_Y - 0.02)
    expect(bb.max.y).toBeLessThan(YELLOW_BUS_ROOF_Y + 0.2) // only the roof light bars / AC stick up past the roof skin
    const [x, y, z] = YELLOW_BUS_RIDER_SLOT
    expect(y - 0.32).toBeCloseTo(YELLOW_BUS_ROOF_Y, 6) // feet on the roof
    expect(Math.abs(x)).toBeLessThan(Y.halfW)
    expect(Math.abs(z)).toBeLessThan(Y.halfL)
  })
})
