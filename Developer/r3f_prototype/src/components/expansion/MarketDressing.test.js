// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import {
  MARKET_DRESSING_NODES, MARKET_DRESSING_CHUNKS, MARKET_EDGE_SPOTS, MARKET_EDGE_INSET, MARKET_EDGE_SPOT_HALF, MARKET_EDGE_MAX_HEIGHT,
  MARKET_COUNTER_SHELVES, MARKET_COUNTER_MAX_ITEMS, MARKET_COUNTER_MAX_HEIGHT,
  getMarketDressingLayout, marketDressingFootprint, marketDressingFootprints, attachMarketDressing, disposeMarketDressing,
} from './marketDressing.js'

// Stage 8 board (plan §3): arena half 9.36 × 18, player bounds x ±7.36, z −14 … +17.2.
const BOUNDS = { halfX: 9.36, halfZ: 18 }
const GLB = resolve(process.cwd(), 'src/assets/models/market/market_dressing.glb') // vitest runs from Developer/r3f_prototype
const BUDGET = { bytes: 150000, triangles: 14000, chunks: 7 }
const EPS = 1e-6
let scene
beforeAll(async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '', fillRect() {} })
  await MeshoptDecoder.ready
  const bytes = readFileSync(GLB)
  const buffer = new ArrayBuffer(bytes.byteLength) // this realm's ArrayBuffer (GLTFLoader checks instanceof)
  new Uint8Array(buffer).set(bytes)
  scene = await new Promise((done, fail) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(buffer, '', (gltf) => done(gltf.scene), fail))
  scene.updateMatrixWorld(true)
})

const top = (item) => item.p[1] + MARKET_DRESSING_NODES[item.node][1] * item.s[1]
const overlaps = (a, b) => a.minX < b.maxX - EPS && a.maxX > b.minX + EPS && a.minZ < b.maxZ - EPS && a.maxZ > b.minZ + EPS
const inside = (a, b) => a.minX >= b.minX - EPS && a.maxX <= b.maxX + EPS && a.minZ >= b.minZ - EPS && a.maxZ <= b.maxZ + EPS
const nodeTriangles = (name) => {
  const mesh = scene.getObjectByName(name)?.getObjectByProperty('isMesh', true) ?? scene.getObjectByName(name)
  const g = mesh.geometry
  return (g.index ? g.index.count : g.attributes.position.count) / 3
}

describe('stage8 free-pack market dressing', () => {
  it('ships one compact untextured GLB holding exactly the nodes the layout uses, at their declared sizes', () => {
    expect(statSync(GLB).size).toBeLessThanOrEqual(BUDGET.bytes)
    const used = new Set(getMarketDressingLayout(BOUNDS).map((item) => item.node))
    expect([...used].sort()).toEqual(Object.keys(MARKET_DRESSING_NODES).sort())
    expect(scene.children.map((n) => n.name).sort()).toEqual(Object.keys(MARKET_DRESSING_NODES).sort())
    for (const [name, size] of Object.entries(MARKET_DRESSING_NODES)) {
      const box = new THREE.Box3().setFromObject(scene.getObjectByName(name)), got = box.getSize(new THREE.Vector3())
      size.forEach((v, axis) => expect(got.getComponent(axis), `${name} axis ${axis}`).toBeCloseTo(v, 2))
      expect(box.min.y, name).toBeCloseTo(0, 2)
    }
    scene.traverse((o) => {
      if (!o.isMesh) return
      expect(o.geometry.attributes.color, o.name).toBeDefined()
      expect(o.material.map ?? null, o.name).toBeNull()
    })
    const json = JSON.parse(new TextDecoder().decode(readFileSync(GLB).subarray(20, 20 + readFileSync(GLB).readUInt32LE(12))))
    expect(json.images ?? []).toHaveLength(0)
    expect(json.textures ?? []).toHaveLength(0)
  })

  it('edge stands stay in their 1 × 1 u spots beyond the player bounds, low, clear of the counters and the vending machine', () => {
    const ex = BOUNDS.halfX - MARKET_EDGE_INSET
    expect(ex).toBeCloseTo(8.7, 6)
    const spots = [...MARKET_EDGE_SPOTS.west.map((z) => [-ex, z]), ...MARKET_EDGE_SPOTS.east.map((z) => [ex, z])]
      .map(([x, z]) => ({ minX: x - MARKET_EDGE_SPOT_HALF, maxX: x + MARKET_EDGE_SPOT_HALF, minZ: z - MARKET_EDGE_SPOT_HALF, maxZ: z + MARKET_EDGE_SPOT_HALF }))
    const keepClear = [
      { minX: -9.36, maxX: -8.0, minZ: -1, maxZ: 1 }, { minX: 8.0, maxX: 9.36, minZ: -1, maxZ: 1 }, // pharmacy / stationery counters
      { minX: 7.36, maxX: 9.36, minZ: -6.8, maxZ: -5.2 }, // vending machine (8.55, −6.0) ± 0.8
    ]
    const edge = getMarketDressingLayout(BOUNDS).filter((item) => item.zone === 'edge')
    const filled = new Set()
    for (const item of edge) {
      const b = marketDressingFootprint(item), where = `${item.node} @ ${item.p}`
      const spot = spots.findIndex((s) => inside(b, s))
      expect(spot, where).toBeGreaterThanOrEqual(0)
      filled.add(spot)
      const ax = [Math.abs(b.minX), Math.abs(b.maxX)]
      expect(Math.min(...ax), where).toBeGreaterThanOrEqual(7.45 - EPS)
      expect(Math.max(...ax), where).toBeLessThanOrEqual(9.3 + EPS)
      expect(Math.sign(b.minX), where).toBe(Math.sign(b.maxX))
      expect(top(item), where).toBeLessThanOrEqual(MARKET_EDGE_MAX_HEIGHT + EPS)
      for (const k of keepClear) expect(overlaps(b, k), where).toBe(false)
      expect(item.chunk.startsWith(item.p[0] < 0 ? 'west' : 'east'), where).toBe(true)
      expect(item.chunk.endsWith(item.p[2] < 0 ? 'North' : 'South'), where).toBe(true)
    }
    expect(filled.size).toBe(16) // every planned spot is dressed
  })

  it('counter food sits on the three decorative shelves: at most 4 items each, ≤ 0.35 u tall, fully on the shelf', () => {
    const counter = getMarketDressingLayout(BOUNDS).filter((item) => item.zone === 'counter')
    const perStall = {}
    for (const item of counter) {
      const shelf = MARKET_COUNTER_SHELVES[item.stallId], where = `${item.stallId} ${item.node} @ ${item.p}`
      expect(shelf, where).toBeDefined()
      perStall[item.stallId] = (perStall[item.stallId] ?? 0) + 1
      expect(item.p[1], where).toBeCloseTo(shelf.y, 6)
      expect(MARKET_DRESSING_NODES[item.node][1] * item.s[1], where).toBeLessThanOrEqual(MARKET_COUNTER_MAX_HEIGHT + EPS)
      expect(inside(marketDressingFootprint(item), shelf), where).toBe(true)
    }
    expect(Object.keys(perStall).sort()).toEqual(Object.keys(MARKET_COUNTER_SHELVES).sort())
    for (const n of Object.values(perStall)) expect(n).toBeLessThanOrEqual(MARKET_COUNTER_MAX_ITEMS)
    // Every non-counter piece stays outside the player bounds (no collider needed).
    const player = { minX: -7.36, maxX: 7.36, minZ: -14, maxZ: 17.2 }
    for (const item of getMarketDressingLayout(BOUNDS).filter((i) => i.zone !== 'counter')) expect(overlaps(marketDressingFootprint(item), player), `${item.node} @ ${item.p}`).toBe(false)
  })

  it('outside pieces: past the north arch in camera view, past the south edge low enough not to hide the exit', () => {
    const outside = getMarketDressingLayout(BOUNDS).filter((item) => item.zone === 'outside')
    expect(outside.filter((i) => i.chunk === 'top').filter((i) => /stall|booth/.test(i.node))).toHaveLength(4)
    for (const item of outside) {
      const b = marketDressingFootprint(item), where = `${item.node} @ ${item.p}`
      if (item.chunk === 'top') {
        expect(b.maxZ, where).toBeLessThanOrEqual(-19.3 + EPS) // beyond the red arch (z −18.6)
        expect(b.minZ, where).toBeGreaterThanOrEqual(-23.5 - EPS)
        expect(Math.max(Math.abs(b.minX), Math.abs(b.maxX)), where).toBeLessThanOrEqual(9.0) // clear of the arch posts (x ±9.6)
      } else {
        expect(item.chunk, where).toBe('bottom')
        if (b.minZ < 22.6) {
          expect(b.minZ, where).toBeGreaterThanOrEqual(18 - EPS)
          expect(b.maxZ, where).toBeLessThanOrEqual(20 + EPS)
          expect(top(item), where).toBeLessThan(b.minZ - 17.4) // 45° camera: never covers the south end / exit
          expect(Math.max(Math.abs(b.minX), Math.abs(b.maxX)), where).toBeLessThanOrEqual(7 + EPS)
          expect(overlaps(b, { minX: -1.8, maxX: 1.8, minZ: 17, maxZ: 21 }), where).toBe(false) // exit path
        }
      }
    }
    expect(marketDressingFootprints(BOUNDS)).toHaveLength(getMarketDressingLayout(BOUNDS).length)
  })

  it('builds ≤ 7 culled chunks (2 draw calls each) within the triangle budget and disposes them', () => {
    expect(MARKET_DRESSING_CHUNKS.length).toBeLessThanOrEqual(BUDGET.chunks)
    const layout = getMarketDressingLayout(BOUNDS)
    for (const item of layout) expect(MARKET_DRESSING_CHUNKS, `${item.node} @ ${item.p}`).toContain(item.chunk)
    const placedTriangles = layout.reduce((t, item) => t + nodeTriangles(item.node), 0)
    expect(placedTriangles).toBeLessThanOrEqual(BUDGET.triangles)

    const slot = new THREE.Group()
    slot.userData.bounds = { ...BOUNDS }
    const stats = attachMarketDressing(slot, scene)
    expect(stats.missing).toEqual([])
    expect(attachMarketDressing(slot, scene)).toBe(stats) // idempotent
    expect(slot.children.map((c) => c.name)).toEqual(MARKET_DRESSING_CHUNKS.map((c) => `market-dressing-${c}`))
    expect(stats.solid).toBe(placedTriangles)
    // stall / booth-sized pieces have no outline (2026-12-06); every other piece keeps a hull of the same triangle count
    const shellTriangles = layout.filter((item) => item.outline === false).reduce((t, item) => t + nodeTriangles(item.node), 0)
    expect(shellTriangles).toBeGreaterThan(0)
    expect(layout.filter((item) => item.outline === false).map((item) => item.node).sort()).toEqual(['booth_drinks', 'booth_snack', 'stall_green', 'stall_red'])
    expect(stats.outline).toBe(stats.solid - shellTriangles)
    let meshes = 0
    slot.traverse((mesh) => { if (mesh.isMesh) { meshes++; expect(mesh.frustumCulled, mesh.name).toBe(true) } })
    expect(meshes).toBe(MARKET_DRESSING_CHUNKS.length * 2)
    for (const chunk of MARKET_DRESSING_CHUNKS) expect(stats.chunks[chunk].solid, chunk).toBeGreaterThan(0)
    const listeners = []
    slot.traverse((mesh) => { if (mesh.isMesh) { const l = vi.fn(); mesh.geometry.addEventListener('dispose', l); listeners.push(l) } })
    disposeMarketDressing(slot)
    for (const l of listeners) expect(l).toHaveBeenCalledTimes(1)
  })
})
