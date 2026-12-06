// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createMarketEnvironment } from './marketEnvironment.js'
import { createExpansionEnvironment, disposeExpansionEnvironment, animateExpansionEnvironment } from './expansionEnvironment.js'
import {
  MARKET_PROP_IDS, MARKET_PROP_KINDS, MARKET_OVERHEAD_Y, MARKET_SELLING_STALL_IDS, MARKET_UNATTENDED_STALL_IDS, MARKET_REGION_LANDMARKS,
  setMarketStallLamp, setMarketStallSteam, marketPropTriangles,
} from './marketProps.js'
import { MARKET_STALL_BONES, MARKET_VENDOR_HOMES, MARKET_VENDOR_LOOKS, MARKET_STALL_SPECS } from './marketStallModel.js'
import { MARKET_GROUND_PIECES } from './marketGround.js'
import { createMarketStallEffects, marketStallEffectsWorstCase } from './marketStallEffects.js'
import { getMarketBreakableStallDefs } from '../MarketBreakableStalls.jsx'
import { getMarketDressingLayout, MARKET_DRESSING_CHUNKS, MARKET_RACK_KINDS, MARKET_RACK_MAX_HEIGHT, MARKET_DRESSING_NODES, marketDressingFootprint } from './marketDressing.js'
import { EXPANSION_STAGES } from '../../lib/expansionContent.js'
import { EXPANSION_STAGE_VISUALS } from '../../lib/expansionVisuals.js'
import { STAGE_CAMERA_END_REVEAL } from '../../lib/gameCameraFraming.js'
import { getStageLightingProfile } from '../../lib/stageLightingProfile.js'

// Canvas stub so the sign atlas (and its lettering meshes) is built under jsdom.
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '', strokeStyle: '', lineWidth: 0, lineJoin: '',
  fillRect() {}, clearRect() {}, fillText() {}, strokeText() {}, save() {}, restore() {}, translate() {}, rotate() {}, beginPath() {}, arc() {}, fill() {}, ellipse() {},
  measureText: (t) => ({ width: t.length * 30 }), createRadialGradient: () => ({ addColorStop() {} }),
})

// Collider table (plan §3-5 after the 2026-12-05 lane study: centre lane ±1.8, stall rows at |x| 2.6; + 8 display racks in
// front of the shop fronts) — the fixture the board was developed against; the stage data must match it by id.
// [id, x, z, halfX, halfZ]
const PLAN_COLLIDERS = Object.freeze([
  ['exp_s8_stall_wa1', -2.6, -12.6, 0.8, 1.25], ['exp_s8_stall_wa2', -2.6, -10.15, 0.75, 1.2], ['exp_s8_stall_wa3', -2.6, -5.2, 0.7, 1.2],
  ['exp_s8_stall_ea1', 2.6, -12.95, 0.75, 1.2], ['exp_s8_stall_ea2', 2.6, -8.1, 0.8, 1.25], ['exp_s8_stall_ea3', 2.6, -5.65, 0.75, 1.2],
  ['exp_s8_clock_tower', 0, 0, 0.9, 0.9],
  ['exp_s8_stall_wb1', -2.6, 5.35, 0.75, 1.2], ['exp_s8_stall_wb2', -2.6, 7.8, 0.8, 1.25], ['exp_s8_pop_machine', -2.6, 12.15, 0.7, 0.7],
  ['exp_s8_stall_eb1', 2.6, 5.35, 0.75, 1.2], ['exp_s8_stall_eb2', 2.6, 10.55, 1.15, 1.6], ['exp_s8_stall_eb3', 2.6, 13.35, 0.75, 1.2],
  ['exp_s8_rack_w1', -7.1, -13.0, 0.3, 0.8], ['exp_s8_rack_w2', -7.1, -5.3, 0.3, 0.8], ['exp_s8_rack_w3', -7.1, 10.3, 0.3, 0.8], ['exp_s8_rack_w4', -7.1, 16.4, 0.3, 0.8],
  ['exp_s8_rack_e1', 7.1, -13.0, 0.3, 0.8], ['exp_s8_rack_e2', 7.1, -8.2, 0.3, 0.8], ['exp_s8_rack_e3', 7.1, 10.3, 0.3, 0.8], ['exp_s8_rack_e4', 7.1, 16.4, 0.3, 0.8],
])
const fixtureObstacles = PLAN_COLLIDERS.map(([id, xUnits, zUnits, halfXUnits, halfZUnits]) => ({ id, xUnits, zUnits, halfXUnits, halfZUnits }))
const halfX = 9.36, halfZ = 18
// Player movement bounds (playerMovementBounds.js: inset x 2, top 4, bottom 0.8) → plan §3-1.
const PB = { x0: -halfX + 2, x1: halfX - 2, z0: -halfZ + 4, z1: halfZ - 0.8 }
const dataObstacles = (EXPANSION_STAGES.stage8?.layout?.obstacles ?? []).filter((o) => String(o.id).startsWith('exp_s8_'))
const dataLanded = dataObstacles.length > 0
const obstacles = dataLanded ? dataObstacles : fixtureObstacles
const rects = obstacles.map((o) => ({ id: o.id, x0: o.xUnits - o.halfXUnits, x1: o.xUnits + o.halfXUnits, z0: o.zUnits - o.halfZUnits, z1: o.zUnits + o.halfZUnits }))
const inRect = (x, z, r, pad = 0) => x >= r.x0 - pad && x <= r.x1 + pad && z >= r.z0 - pad && z <= r.z1 + pad
const inPlayer = (x, z) => x > PB.x0 + 1e-6 && x < PB.x1 - 1e-6 && z > PB.z0 + 1e-6 && z < PB.z1 - 1e-6

function worldVertices(node, filter = () => true) {
  const out = [], v = new THREE.Vector3()
  node.updateMatrixWorld(true)
  node.traverse((m) => {
    if (!m.isMesh || m.isInstancedMesh || !filter(m)) return
    const pos = m.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) out.push(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).clone())
  })
  return out
}
const isOutline = (m) => /outline/.test(m.name) || m.material?.name === 'schoolyard-prop-outline'

describe('Stage 8 「JY상점가」 board (plan acceptance A 6–8)', () => {
  const art = { ...EXPANSION_STAGE_VISUALS.stage8 }
  const layout = dataLanded ? EXPANSION_STAGES.stage8.layout : { obstacles, landmarksUnits: {}, marketShopFaceUnits: 8.76, marketEdgeInset: 1.31 }
  const root = createMarketEnvironment('stage8', art, { halfX, halfZ }, { layout })
  const props = root.userData.marketProps
  const prop = (id) => props.userData.marketProps[id]

  it('6a · the fixture: 21 colliders (13 stalls/landmarks + 8 racks), 56.47 u² inside the walkable rectangle', () => {
    expect(fixtureObstacles).toHaveLength(21)
    const area = fixtureObstacles.reduce((s, o) => {
      const w = Math.max(0, Math.min(PB.x1, o.xUnits + o.halfXUnits) - Math.max(PB.x0, o.xUnits - o.halfXUnits))
      const d = Math.max(0, Math.min(PB.z1, o.zUnits + o.halfZUnits) - Math.max(PB.z0, o.zUnits - o.halfZUnits))
      return s + w * d
    }, 0)
    expect(area).toBeCloseTo(49.3 + 8 * 0.56 * 1.6, 1) // stalls 49.30 (plan) + racks clipped at the player bound x 7.36
    // every obstacle id has a visual: stalls by spec, landmarks by prop
    for (const o of fixtureObstacles) expect(MARKET_STALL_SPECS[o.id] || MARKET_RACK_KINDS[o.id] || /clock_tower|pop_machine/.test(o.id), o.id).toBeTruthy()
  })

  it.runIf(dataLanded)('6b · the stage data colliders match the table by id (21, same centres and halves)', () => {
    expect(dataObstacles).toHaveLength(21)
    const byId = new Map(dataObstacles.map((o) => [o.id, o]))
    for (const f of fixtureObstacles) {
      const o = byId.get(f.id)
      expect(o, f.id).toBeTruthy()
      for (const k of ['xUnits', 'zUnits', 'halfXUnits', 'halfZUnits']) expect(o[k], `${f.id}.${k}`).toBeCloseTo(f[k], 5)
    }
  })

  it('6c · every lane is at least 2.4 u wide (0.1 u grid over the walkable rectangle)', () => {
    const step = 0.1, nx = Math.round((PB.x1 - PB.x0) / step), nz = Math.round((PB.z1 - PB.z0) / step)
    const free = new Uint8Array(nx * nz)
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const x = PB.x0 + (i + 0.5) * step, z = PB.z0 + (k + 0.5) * step
      free[i * nz + k] = rects.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) ? 0 : 1
    }
    const hRun = new Float32Array(nx * nz), vRun = new Float32Array(nx * nz)
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx;) {
      if (!free[i * nz + k]) { i++; continue }
      let j = i; while (j < nx && free[j * nz + k]) j++
      for (let t = i; t < j; t++) hRun[t * nz + k] = (j - i) * step
      i = j
    }
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz;) {
      if (!free[i * nz + k]) { k++; continue }
      let j = k; while (j < nz && free[i * nz + j]) j++
      for (let t = k; t < j; t++) vRun[i * nz + t] = (j - k) * step
      k = j
    }
    // A run narrower than Rosari (diameter 0.384) is dead space against the wall (e.g. the 0.15 u sliver north of wa1), not a lane.
    const body = 0.384
    let min = Infinity, at = null
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      if (!free[i * nz + k]) continue
      const lanes = [hRun[i * nz + k], vRun[i * nz + k]].filter((r) => r >= body)
      if (!lanes.length) continue
      const w = Math.min(...lanes)
      if (w < min) { min = w; at = [PB.x0 + (i + 0.5) * step, PB.z0 + (k + 0.5) * step] }
    }
    expect(min, `narrowest lane at ${at}`).toBeGreaterThanOrEqual(2.4 - 1e-6)
    expect(min).toBeLessThan(2.6) // the plan's 2.40 gaps exist (the check is not vacuous)
  })

  it('7a · no decoration, shop front or landmark body stands inside the player bounds without a collider', () => {
    const offenders = []
    for (const id of MARKET_PROP_IDS) {
      const p = prop(id); expect(p, id).toBeTruthy()
      const filter = (m) => !isOutline(m) && !/market-vendor/.test(m.parent?.name ?? '') && !/market-vendor/.test(m.name)
      // the vendors (people, plan §5-7 positions) are not decoration: they are excluded here and checked in 7c
      const verts = worldVertices(p, (m) => filter(m) && !hasAncestor(m, /^market-vendor-/))
      for (const v of verts) {
        if (v.y >= MARKET_OVERHEAD_Y || !inPlayer(v.x, v.z)) continue
        if (!rects.some((r) => inRect(v.x, v.z, r, 0.07))) { offenders.push(`${id} (${v.x.toFixed(2)}, ${v.y.toFixed(2)}, ${v.z.toFixed(2)})`); break }
      }
    }
    // lettering (one merged mesh) obeys the same rule
    const letters = props.userData.lettering
    if (letters) for (const v of worldVertices(letters)) if (v.y < MARKET_OVERHEAD_Y && inPlayer(v.x, v.z) && !rects.some((r) => inRect(v.x, v.z, r, 0.07))) { offenders.push(`lettering (${v.x.toFixed(2)}, ${v.z.toFixed(2)})`); break }
    expect(offenders).toEqual([])
  })

  it('7b · pack dressing stays in the edge strips, past the ends, or on an unattended stall counter', () => {
    const items = getMarketDressingLayout(root.userData.marketDressingSlot.userData.bounds)
    expect(items.filter((i) => i.zone === 'rack').length).toBeGreaterThan(20)
    expect(items.length).toBeGreaterThan(0)
    for (const item of items) {
      expect(MARKET_DRESSING_CHUNKS).toContain(item.chunk)
      const b = marketDressingFootprint(item)
      const overlapsPlayer = b.maxX > PB.x0 && b.minX < PB.x1 && b.maxZ > PB.z0 && b.minZ < PB.z1
      if (!overlapsPlayer) continue
      const host = rects.find((r) => b.minX >= r.x0 - 0.02 && b.maxX <= r.x1 + 0.02 && b.minZ >= r.z0 - 0.02 && b.maxZ <= r.z1 + 0.02)
      expect(host, `${item.node} at ${item.p}`).toBeTruthy()
      expect([...MARKET_UNATTENDED_STALL_IDS, ...Object.keys(MARKET_RACK_KINDS)], `${item.node} sits on a selling stall`).toContain(host.id)
      if (item.zone === 'rack') expect(item.p[1] + MARKET_DRESSING_NODES[item.node][1] * item.s[1], `${item.node} too tall`).toBeLessThanOrEqual(MARKET_RACK_MAX_HEIGHT)
    }
  })

  it('7c · the four selling stalls: one group per obstacle id, S7 bone layout, own lettering, one vendor each (all different)', () => {
    const selling = props.userData.sellingStalls
    expect(Object.keys(selling).sort()).toEqual([...MARKET_SELLING_STALL_IDS].sort())
    const looks = new Set()
    for (const id of MARKET_SELLING_STALL_IDS) {
      const s = selling[id]
      expect(s.userData.obstacleId).toBe(id)
      expect(s.userData.bones.map((b) => b.name)).toEqual(['stall-bone-root', 'stall-bone-base', 'stall-bone-awning', 'stall-bone-sign', 'stall-bone-sign-post'])
      expect(MARKET_STALL_BONES).toMatchObject({ root: 0, base: 1, awning: 2, sign: 3, signPost: 4 })
      const skinned = []; s.userData.stall.traverse((n) => { if (n.isSkinnedMesh) skinned.push(n) })
      expect(skinned.length).toBe(3) // body + outline + lettering on one skeleton
      expect(new Set(skinned.map((n) => n.skeleton))).toHaveProperty('size', 1)
      // stall body inside its own rectangle (below the overhead line)
      const r = rects.find((x) => x.id === id)
      for (const v of worldVertices(s.userData.stall, (m) => !isOutline(m))) if (v.y < MARKET_OVERHEAD_Y) expect(inRect(v.x, v.z, r, 0.07), `${id} ${v.x.toFixed(2)},${v.z.toFixed(2)}`).toBe(true)
      // vendor behind the counter (plan §5-7 spot), facing the aisle
      const [hx, hz] = MARKET_VENDOR_HOMES[id]
      expect(s.userData.vendor.position.x).toBeCloseTo(hx, 5); expect(s.userData.vendor.position.z).toBeCloseTo(hz, 5)
      expect(Math.sign(Math.sin(s.userData.vendor.rotation.y))).toBe(-Math.sign(hx))
      looks.add(JSON.stringify(MARKET_VENDOR_LOOKS[s.userData.look]))
    }
    expect(looks.size).toBe(4)
    // unattended stalls: static, no vendor, no skinning
    const un = prop('unattendedStalls')
    expect(un.userData.stallIds.sort()).toEqual([...MARKET_UNATTENDED_STALL_IDS].sort())
    un.traverse((n) => expect(n.isSkinnedMesh ?? false).toBe(false))
    // phase B hooks exist (lamp off, steam off)
    expect(setMarketStallLamp(props, 'exp_s8_stall_ea1', { off: true })).toBe(true)
    expect(setMarketStallSteam(props, 'exp_s8_stall_ea1', false)).toBe(true)
  })

  it.runIf(dataLanded)('6d · the stage data names the same four vendor stalls and vendor spots (layout.marketStalls)', () => {
    const stalls = EXPANSION_STAGES.stage8.layout.marketStalls ?? []
    expect(stalls.filter((s) => s.hasVendor).map((s) => s.obstacleId).sort()).toEqual([...MARKET_SELLING_STALL_IDS].sort())
    for (const s of stalls) expect(s.vendorUnits, s.obstacleId).toEqual(MARKET_VENDOR_HOMES[s.obstacleId])
  })

  it('the 8 display racks are drawn on their rectangles and stay low (≤ 0.95 u, never hiding Rosari behind them for long)', () => {
    const racks = rects.filter((r) => /^exp_s8_rack_/.test(r.id))
    expect(racks).toHaveLength(8)
    const verts = worldVertices(prop('unattendedStalls'), (m) => !isOutline(m))
    for (const r of racks) {
      const inside = verts.filter((v) => inRect(v.x, v.z, r, 0.01))
      expect(inside.length, r.id).toBeGreaterThan(40)
      expect(Math.max(...inside.map((v) => v.y)), r.id).toBeLessThanOrEqual(MARKET_RACK_MAX_HEIGHT)
    }
  })

  it('2026-12-06 Terry: big shells (gates, clock tower, shop buildings, stall structures) have no outline; goods, vendors and small props keep theirs', () => {
    const outlineVerts = (node) => worldVertices(node, isOutline)
    const hasOutline = (node) => { let n = 0; node.traverse((m) => { if (m.isMesh && isOutline(m)) n++ }); return n > 0 }
    // north gate: no outline at all
    expect(hasOutline(prop('northArch'))).toBe(false)
    // south gate: only the parking sign prop (pole + plate, 1.6 u behind the arch) keeps a hull
    const south = outlineVerts(prop('southArch'))
    expect(south.length).toBeGreaterThan(0)
    for (const v of south) expect(v.z).toBeGreaterThan(halfZ + 3 + 1.2)
    // clock tower: only the planter shrubs (y ≤ 0.65) keep a hull — not the shaft, clock head or roof
    const tower = outlineVerts(prop('clockTower'))
    expect(tower.length).toBeGreaterThan(0)
    for (const v of tower) expect(v.y).toBeLessThan(0.7)
    // shop rows: the buildings (3.2–4.4 u tall) lose it; the counters / goods / gacha machines out front keep it (all ≤ 1.4 u)
    for (const side of ['shopsWest', 'shopsEast']) {
      const verts = outlineVerts(prop(side))
      expect(verts.length, side).toBeGreaterThan(0)
      for (const v of verts) expect(v.y, side).toBeLessThan(1.4)
    }
    // selling stall (빨간포차): no hull on the chassis / roof / name board (roof at 2 u), the food on the counter keeps its own
    const pocha = props.userData.sellingStalls.exp_s8_stall_ea1
    const body = pocha.userData.body
    const bodyHull = body.children.find((m) => m.isMesh && isOutline(m))
    expect(bodyHull).toBeTruthy()
    const bodyVerts = worldVertices(body, isOutline)
    expect(Math.max(...bodyVerts.map((v) => v.y))).toBeLessThan(1.5)
    expect(body.userData.stallTriangles.outline).toBeLessThan(body.userData.stallTriangles.solid / 2)
    // the vendor keeps a full outline
    expect(hasOutline(pocha.userData.vendor)).toBe(true)
    // 왕붕어빵 (design 3): the big fish sign and awning (y ≥ 1.66) lose it; grill / warmer / bags / bulb keep it
    const mascot = props.userData.sellingStalls.exp_s8_stall_wa3.userData.body
    expect(Math.max(...worldVertices(mascot, isOutline).map((v) => v.y))).toBeLessThan(1.6)
    // unattended stalls + racks: the racks (small props) still carry a hull
    expect(hasOutline(prop('unattendedStalls'))).toBe(true)
  })

  it('every region has its landmark (north arch, 왕붕어빵 cart, clock tower, 뻥튀기 machine, south arch)', () => {
    const box = (id) => new THREE.Box3().setFromObject(prop(id))
    expect(box(MARKET_REGION_LANDMARKS.northGate).max.z).toBeLessThan(PB.z0 - 1.5) // over the top no-walk strip
    expect(box(MARKET_REGION_LANDMARKS.northGate).max.y).toBeGreaterThan(4)
    expect(box(MARKET_REGION_LANDMARKS.southGate).min.z).toBeGreaterThan(halfZ)
    expect(box(MARKET_REGION_LANDMARKS.plaza).max.y).toBeGreaterThan(4.2)
    expect(box(MARKET_REGION_LANDMARKS.foodAlley).max.y).toBeGreaterThan(2.6)
    expect(box(MARKET_REGION_LANDMARKS.goodsAlley).max.y).toBeGreaterThan(1.4)
    for (const id of MARKET_PROP_IDS) expect(MARKET_PROP_KINDS[id], id).toBeTruthy()
  })

  it('8 · draw calls ≤ 70 and triangles ≤ 95,000 for the whole board (pack chunks and phase-B rage effects included)', () => {
    let draws = 0, tris = 0
    root.traverse((o) => { if (o.isMesh || o.isSprite) draws++ })
    tris += marketPropTriangles(root)
    // pack dressing: at most its chunk count × 2 (solid + outline) once the GLB is attached; its own test caps its triangles
    const dressingDraws = MARKET_DRESSING_CHUNKS.length * 2, dressingTris = 14000 // MarketDressing.test caps placed triangles at 14,000
    // phase B effects (marketStallEffects.js, every mesh full at once — four vendors raging + shutters): 8 draw calls
    const fxWorst = marketStallEffectsWorstCase(createMarketStallEffects(getMarketBreakableStallDefs('stage8')))
    const phaseB = { draws: fxWorst.drawCalls, tris: fxWorst.triangles }
    const total = { draws: draws + dressingDraws + phaseB.draws, tris: tris + dressingTris + phaseB.tris }
    console.info('[stage8 board budget]', { handBuilt: { draws, tris }, total })
    expect(total.draws).toBeLessThanOrEqual(70)
    expect(total.tris).toBeLessThanOrEqual(95000)
  })

  it('ground: every surface is a textured mesh (no flat colour), in Studio order', () => {
    const ground = root.userData.marketGround
    expect(ground.children.map((m) => m.name)).toEqual(MARKET_GROUND_PIECES.map((p) => `market-ground-${p}`))
    for (const m of ground.children) expect(m.material.map, m.name).toBeTruthy()
  })

  it('wiring: market theme, camera end reveal, house lighting; animates and disposes', () => {
    expect(EXPANSION_STAGE_VISUALS.stage8).toMatchObject({ theme: 'market', label: 'JY상점가' })
    expect(STAGE_CAMERA_END_REVEAL.stage8).toEqual({ beyondTop: 5, beyondBottom: 2 })
    // house lighting (plan §10): three near-white spots, no tinted (greenhouse mint/pink) light
    for (const light of getStageLightingProfile('stage8')) {
      const hsl = {}; new THREE.Color(light.color).getHSL(hsl, THREE.SRGBColorSpace)
      expect(hsl.l, light.color).toBeGreaterThan(0.85)
    }
    expect(EXPANSION_STAGE_VISUALS.stage8.ambient).toMatchObject({ intensity: 0.42, keyIntensity: 3.4 })
    const env = createExpansionEnvironment('stage8', { halfX, halfZ })
    expect(env.name).toBe('stage8-market-environment')
    expect(typeof env.userData.loadDressingScene).toBe('function')
    expect(() => animateExpansionEnvironment(env, 1.3, false)).not.toThrow()
    expect(() => animateExpansionEnvironment(env, 1.3, true)).not.toThrow()
    expect(() => disposeExpansionEnvironment(env)).not.toThrow()
  })
})

function hasAncestor(node, re) {
  for (let n = node; n; n = n.parent) if (re.test(n.name ?? '')) return true
  return false
}
