// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createMarketEnvironment } from './marketEnvironment.js'
import { createExpansionEnvironment, disposeExpansionEnvironment, animateExpansionEnvironment } from './expansionEnvironment.js'
import {
  MARKET_PROP_IDS, MARKET_PROP_KINDS, MARKET_OVERHEAD_Y, MARKET_SELLING_STALL_IDS, MARKET_UNATTENDED_STALL_IDS, MARKET_REGION_LANDMARKS,
  setMarketStallLamp, setMarketStallSteam, marketPropTriangles,
} from './marketProps.js'
import {
  MARKET_STALL_BONES, MARKET_VENDOR_LOOKS, MARKET_STALL_SPECS, MARKET_STALL_COLORS, MARKET_ROOF_SLOT, MARKET_ROOF_OPAQUE, MARKET_BODY_SLOT, marketRoofAlpha,
} from './marketStallModel.js'
import { MARKET_SHOP_SAW_DEG, MARKET_ROOF_FADE, animateMarketProps } from './marketProps.js'
import { playerPos } from '../../lib/refs.js'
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

// Collider table — 2026-12-09 layout A2 「각을 섞은 배치」 (Planner/stage8_market_layout_replan_20261206.md §4-1, §4-3): stalls in
// zigzag pairs facing the camera, each turned by its own yawDeg (180 = faces south; rotation.y = (180 − yawDeg)°), halfX = the
// stall's long half, halfZ = its depth half; + 8 display racks in front of the shop fronts. The fixture the board was developed
// against; the stage data must match it by id. [id, x, z, halfX, halfZ, yawDeg]
const PLAN_COLLIDERS = Object.freeze([
  ['exp_s8_stall_wa1', -6.11, 16.4, 1.25, 0.8, 180], ['exp_s8_stall_wa2', -3.69, 16.49, 1.2, 0.75, 182], ['exp_s8_stall_wa3', -1.22, -7.5, 1.2, 0.7, 180],
  ['exp_s8_stall_ea1', 0.3, -13.31, 1.2, 0.75, 183], ['exp_s8_stall_ea2', -3.55, -7.23, 1.25, 0.8, 172], ['exp_s8_stall_ea3', 6.16, 16.45, 1.2, 0.75, 180],
  ['exp_s8_clock_tower', 0, 0, 0.9, 0.9, null],
  ['exp_s8_stall_wb1', -1.34, 11.3, 1.2, 0.75, 170], ['exp_s8_stall_wb2', -3.63, 11.55, 1.25, 0.8, 181], ['exp_s8_pop_machine', 4.0, 12.0, 0.7, 0.7, 180],
  ['exp_s8_stall_eb1', 1.34, 6.8, 1.2, 0.75, 190], ['exp_s8_stall_eb2', -2.42, -12.91, 1.6, 1.15, 178], ['exp_s8_stall_eb3', 3.64, 7.1, 1.2, 0.75, 184],
  ['exp_s8_rack_w1', -7.04, -13.0, 0.36, 0.8, null], ['exp_s8_rack_w2', -7.04, -2.8, 0.36, 0.8, null], ['exp_s8_rack_w3', -7.04, 2.8, 0.36, 0.8, null], ['exp_s8_rack_w4', -7.04, 14.8, 0.36, 0.8, null],
  ['exp_s8_rack_e1', 7.04, -13.0, 0.36, 0.8, null], ['exp_s8_rack_e2', 7.04, -2.8, 0.36, 0.8, null], ['exp_s8_rack_e3', 7.04, 2.8, 0.36, 0.8, null], ['exp_s8_rack_e4', 4.6, 16.4, 0.36, 0.8, null],
])
const fixtureObstacles = PLAN_COLLIDERS.map(([id, xUnits, zUnits, halfXUnits, halfZUnits, yawDeg]) => ({ id, xUnits, zUnits, halfXUnits, halfZUnits, ...(yawDeg != null ? { yawDeg } : {}) }))
const halfX = 9.36, halfZ = 18
// Player movement bounds (playerMovementBounds.js: inset x 2, top 4, bottom 0.8) → plan §3-1.
const PB = { x0: -halfX + 2, x1: halfX - 2, z0: -halfZ + 4, z1: halfZ - 0.8 }
const dataObstacles = (EXPANSION_STAGES.stage8?.layout?.obstacles ?? []).filter((o) => String(o.id).startsWith('exp_s8_'))
const dataLanded = dataObstacles.length > 0
const obstacles = dataLanded ? dataObstacles : fixtureObstacles
// Turned rectangles (OBB): local = R(−rot)(p − c); corners in world.
const rotOf = (o) => (Number.isFinite(o.yawDeg) ? (180 - o.yawDeg) * Math.PI / 180 : 0)
const rects = obstacles.map((o) => {
  const r = rotOf(o), c = Math.cos(r), s = Math.sin(r), hx = o.halfXUnits, hz = o.halfZUnits
  const corners = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]].map(([x, z]) => [o.xUnits + x * c + z * s, o.zUnits - x * s + z * c])
  return { id: o.id, x: o.xUnits, z: o.zUnits, hx, hz, c, s, rot: r, corners }
})
const toLocal = (r, x, z) => { const dx = x - r.x, dz = z - r.z; return [dx * r.c - dz * r.s, dx * r.s + dz * r.c] }
const inRect = (x, z, r, pad = 0) => { const [lx, lz] = toLocal(r, x, z); return Math.abs(lx) <= r.hx + pad && Math.abs(lz) <= r.hz + pad }
const inPlayer = (x, z) => x > PB.x0 + 1e-6 && x < PB.x1 - 1e-6 && z > PB.z0 + 1e-6 && z < PB.z1 - 1e-6
// 2D convex polygon distance (0 when they overlap): SAT overlap test, else the smallest segment–segment distance.
function segDist(a, b, c, d) {
  const pt = (p, q, r) => { const vx = r[0] - q[0], vz = r[1] - q[1], l = vx * vx + vz * vz; const t = l ? Math.max(0, Math.min(1, ((p[0] - q[0]) * vx + (p[1] - q[1]) * vz) / l)) : 0; return Math.hypot(p[0] - q[0] - vx * t, p[1] - q[1] - vz * t) }
  return Math.min(pt(a, c, d), pt(b, c, d), pt(c, a, b), pt(d, a, b))
}
function polyDist(P, Q) {
  const axes = []
  for (const poly of [P, Q]) for (let i = 0; i < 4; i++) { const [ax, az] = poly[i], [bx, bz] = poly[(i + 1) % 4]; axes.push([-(bz - az), bx - ax]) }
  const separated = axes.some(([nx, nz]) => { const p = P.map(([x, z]) => x * nx + z * nz), q = Q.map(([x, z]) => x * nx + z * nz); return Math.max(...p) < Math.min(...q) - 1e-9 || Math.max(...q) < Math.min(...p) - 1e-9 })
  if (!separated) return 0
  let d = Infinity
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) d = Math.min(d, segDist(P[i], P[(i + 1) % 4], Q[j], Q[(j + 1) % 4]))
  return d
}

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

  it('6a · the fixture: 21 colliders (12 stalls/landmarks + clock tower + 8 racks), every one with a visual, stall angles 170–190°', () => {
    expect(fixtureObstacles).toHaveLength(21)
    // every obstacle id has a visual: stalls by spec, landmarks by prop
    for (const o of fixtureObstacles) expect(MARKET_STALL_SPECS[o.id] || MARKET_RACK_KINDS[o.id] || /clock_tower|pop_machine/.test(o.id), o.id).toBeTruthy()
    const stallsF = fixtureObstacles.filter((o) => MARKET_STALL_SPECS[o.id])
    expect(stallsF).toHaveLength(11)
    for (const o of stallsF) { expect(o.yawDeg, o.id).toBeGreaterThanOrEqual(170); expect(o.yawDeg, o.id).toBeLessThanOrEqual(190) }
    expect(new Set(stallsF.map((o) => o.yawDeg)).size).toBeGreaterThanOrEqual(6) // mixed angles, not a ruler-straight row
  })

  it.runIf(dataLanded)('6b · the stage data colliders match the table by id (21, same centres, halves and angles)', () => {
    expect(dataObstacles).toHaveLength(21)
    const byId = new Map(dataObstacles.map((o) => [o.id, o]))
    for (const f of fixtureObstacles) {
      const o = byId.get(f.id)
      expect(o, f.id).toBeTruthy()
      for (const k of ['xUnits', 'zUnits', 'halfXUnits', 'halfZUnits']) expect(o[k], `${f.id}.${k}`).toBeCloseTo(f[k], 5)
      if (MARKET_STALL_SPECS[f.id]) expect(o.yawDeg, `${f.id}.yawDeg`).toBe(f.yawDeg)
    }
  })

  it('6c · turned boxes: every gap between colliders, and between a collider and the player bounds, is ≥ 2.4 u or closed', () => {
    // Plan §2-5 / §9-3: measured on the turned boxes themselves (the old row/column grid counted 0.1 u slivers along a tilted
    // side as lanes). Closed = the boxes touch or overlap (paired-stall seams), or the side facing the wall is fully past it.
    const gaps = []
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
      const d = polyDist(rects[i].corners, rects[j].corners)
      if (d > 0.02) gaps.push({ d, what: `${rects[i].id} ↔ ${rects[j].id}` })
    }
    for (const r of rects) {
      for (const [name, dist] of [['west', (p) => p[0] - PB.x0], ['east', (p) => PB.x1 - p[0]], ['north', (p) => p[1] - PB.z0], ['south', (p) => PB.z1 - p[1]]]) {
        const ds = r.corners.map(dist).sort((a, b) => a - b)
        if (ds[0] > 2.4 + 1e-6 || ds[0] > 6) continue // far from that wall
        if (ds[1] <= 0.02) continue // flush with or beyond the wall along its whole near side
        gaps.push({ d: ds[0] < 0 ? 0 : ds[0], what: `${r.id} ↔ ${name} bound`, wedge: ds[0] <= 0.02 })
      }
    }
    // Boxes that touch each other (or the walls) form one block: a notch between two members of the same block is a pocket
    // open on one side (e.g. north of the south-gate cart between the rack w4 and the 김밥 stall), not a lane between blocks.
    const group = new Map(rects.map((r) => [r.id, r.id]))
    const find = (id) => { while (group.get(id) !== id) id = group.get(id); return id }
    const join = (a, b) => group.set(find(a), find(b))
    group.set('bound', 'bound')
    for (const g of gaps) if (g.d <= 0.02 && !g.wedge) join(...g.what.split(' ↔ ').map((s) => (/bound$/.test(s) ? 'bound' : s)))
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) if (polyDist(rects[i].corners, rects[j].corners) <= 0.02) join(rects[i].id, rects[j].id)
    for (const r of rects) if (['x', 'z'].some((ax) => r.corners.filter((p) => (ax === 'x' ? p[0] <= PB.x0 + 0.02 || p[0] >= PB.x1 - 0.02 : p[1] <= PB.z0 + 0.02 || p[1] >= PB.z1 - 0.02)).length >= 2)) join(r.id, 'bound')
    const blockOf = (what) => what.split(' ↔ ').map((s) => find(/bound$/.test(s) ? 'bound' : s))
    const bad = gaps.filter((g) => { const [a, b] = blockOf(g.what); return a !== b && (g.wedge || g.d < 2.4 - 0.01) })
    expect(bad.map((g) => `${g.what} ${g.d.toFixed(3)}${g.wedge ? ' (wedge)' : ''}`)).toEqual([])
    const narrowest = Math.min(...gaps.map((g) => g.d))
    expect(narrowest).toBeLessThan(2.6) // the plan's 2.46 gaps exist (the check is not vacuous)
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
    expect(items.filter((i) => i.zone === 'counter').length).toBe(12) // 3 unattended kit shelves × 4
    for (const item of items) {
      expect(MARKET_DRESSING_CHUNKS).toContain(item.chunk)
      const b = marketDressingFootprint(item)
      const overlapsPlayer = b.maxX > PB.x0 && b.minX < PB.x1 && b.maxZ > PB.z0 && b.minZ < PB.z1
      if (!overlapsPlayer) continue
      // the item's own turned footprint corners must all lie in one host collider (turned stalls: checked in the stall's frame)
      const [w, , d] = MARKET_DRESSING_NODES[item.node], hw = w * item.s[0] / 2, hd = d * item.s[2] / 2, c = Math.cos(item.r), s = Math.sin(item.r)
      const pts = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, z]) => [item.p[0] + x * c + z * s, item.p[2] - x * s + z * c])
      const host = rects.find((r) => pts.every(([x, z]) => inRect(x, z, r, 0.02)))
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
      // stall body inside its own (turned) rectangle (below the overhead line), turned by the data angle
      const r = rects.find((x) => x.id === id)
      expect(s.userData.stall.rotation.y, id).toBeCloseTo(r.rot, 6)
      for (const v of worldVertices(s.userData.stall, (m) => !isOutline(m))) if (v.y < MARKET_OVERHEAD_Y) expect(inRect(v.x, v.z, r, 0.07), `${id} ${v.x.toFixed(2)},${v.z.toFixed(2)}`).toBe(true)
      // vendor beside the stall (data spot, 0.4 u off a side end), facing the stall's own heading — his face to the camera
      const data = layout.marketStalls?.find((m) => m.obstacleId === id)
      if (data) {
        expect(s.userData.vendor.position.x).toBeCloseTo(data.vendorUnits[0], 5); expect(s.userData.vendor.position.z).toBeCloseTo(data.vendorUnits[1], 5)
        expect(s.userData.vendor.rotation.y).toBeCloseTo((180 - (data.vendorYawDeg ?? 180)) * Math.PI / 180, 6)
      }
      expect(Math.cos(s.userData.vendor.rotation.y), `${id} vendor faces the camera`).toBeGreaterThan(0.97)
      const [vlx, vlz] = toLocal(r, s.userData.vendor.position.x, s.userData.vendor.position.z)
      expect(Math.abs(vlx) - r.hx, `${id} vendor off the end`).toBeGreaterThan(0.2)
      expect(Math.abs(vlz), `${id} vendor beside, not behind`).toBeLessThan(0.5)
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

  it.runIf(dataLanded)('6d · the stage data names the same four vendor stalls; each vendor 0.4 u off a side end, facing like his stall', () => {
    const stalls = EXPANSION_STAGES.stage8.layout.marketStalls ?? []
    expect(stalls.filter((s) => s.hasVendor).map((s) => s.obstacleId).sort()).toEqual([...MARKET_SELLING_STALL_IDS].sort())
    for (const s of stalls.filter((m) => m.hasVendor)) {
      const r = rects.find((x) => x.id === s.obstacleId), o = obstacles.find((x) => x.id === s.obstacleId)
      const [lx, lz] = toLocal(r, s.vendorUnits[0], s.vendorUnits[1])
      expect(Math.abs(lx) - r.hx, s.obstacleId).toBeCloseTo(0.4, 1)
      expect(Math.abs(lz), s.obstacleId).toBeLessThan(0.5)
      expect(s.vendorYawDeg ?? o.yawDeg, s.obstacleId).toBe(o.yawDeg)
    }
  })

  it('the 8 display racks are drawn on their rectangles and stay low (≤ 0.95 u, never hiding Rosari behind them for long)', () => {
    const racks = rects.filter((r) => /^exp_s8_rack_/.test(r.id))
    expect(racks).toHaveLength(8)
    const verts = worldVertices(prop('unattendedStalls'), (m) => !isOutline(m))
    for (const r of racks) {
      // the drawn frame (centre drawXUnits, half width ≤ 0.3 — marketProps buildRackFrame), shrunk: the rack e4 touches the 닭꼬치
      // stall's awning edge. 2026-12-10 the collider is 0.12 wider on the aisle side only (Rosari's shoulder stops at the frame).
      const drawX = obstacles.find((o) => o.id === r.id)?.drawXUnits ?? r.x
      const inside = verts.filter((v) => inRect(v.x, v.z, { ...r, x: drawX, hx: Math.min(r.hx, 0.3) }, -0.02))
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

  it('A2 · roofs fade while Rosari stands behind a stall and come back when she leaves (smooth, per stall, shared material)', () => {
    const fade = props.userData.roofFade
    expect(fade.entries.map((e) => e.id).sort()).toEqual(Object.keys(MARKET_ROOF_SLOT).sort()) // all 11 stalls
    // every stall shell uses the one shell material and carries a slot per vertex (roof = its slot, cart body = its body slot,
    // the rest — racks, kit name boards, string-light masts — opaque); the goods' hulls fade the same way
    const unattended = props.userData.marketProps.unattendedStalls
    const shells = [unattended.children.find((m) => /-solid$/.test(m.name))]
    for (const id of MARKET_SELLING_STALL_IDS) shells.push(props.userData.sellingStalls[id].userData.body.userData.solidMesh)
    for (const m of shells) {
      expect(m.material.name).toBe('market-stall-shell')
      expect(new Set(m.geometry.attributes.marketRoofSlot.array).size).toBeGreaterThan(1)
    }
    const unattendedSlots = new Set(shells[0].geometry.attributes.marketRoofSlot.array)
    expect(unattendedSlots.has(MARKET_ROOF_OPAQUE)).toBe(true) // racks
    expect(unattendedSlots.has(MARKET_BODY_SLOT.exp_s8_stall_eb3)).toBe(true) // 솜사탕 cart body
    for (const id of MARKET_SELLING_STALL_IDS) {
      const slots = new Set(props.userData.sellingStalls[id].userData.body.userData.solidMesh.geometry.attributes.marketRoofSlot.array)
      expect(slots.has(MARKET_ROOF_SLOT[id]), id).toBe(true)
      expect(slots.has(MARKET_BODY_SLOT[id]), id).toBe(true)
    }
    const unattendedHull = unattended.children.find((m) => /-outline$/.test(m.name))
    expect(unattendedHull.material.name).toBe('market-stall-outline')
    expect(new Set(unattendedHull.geometry.attributes.marketRoofSlot.array).has(MARKET_BODY_SLOT.exp_s8_stall_eb3)).toBe(true)
    const alpha = marketRoofAlpha()
    const run = (x, z, seconds, t0) => { playerPos.set(x, 0, z); let t = t0; for (let k = 0; k < seconds * 60; k++) { t += 1 / 60; animateMarketProps(props, t, false) } return t }
    let t = run(0, -11, 0.5, 10) // start spot: in front of every stall
    expect([...alpha.slice(0, 11)].every((a) => a === 1)).toBe(true)
    // 1.2 u north of the 왕붕어빵 cart's back edge, behind its roof
    const wa3 = rects.find((r) => r.id === 'exp_s8_stall_wa3'), slot = MARKET_ROOF_SLOT.exp_s8_stall_wa3
    const behind = [wa3.x, wa3.z - wa3.hz - 0.6]
    t = run(behind[0], behind[1], 0.08, t)
    const mid = alpha[slot]
    expect(mid).toBeLessThan(1); expect(mid).toBeGreaterThan(MARKET_ROOF_FADE.alpha) // eases, no pop
    t = run(behind[0], behind[1], 1, t)
    expect(alpha[slot]).toBeCloseTo(MARKET_ROOF_FADE.alpha, 3)
    for (const [id, s] of Object.entries(MARKET_ROOF_SLOT)) if (id !== 'exp_s8_stall_wa3' && id !== 'exp_s8_stall_ea2') expect(alpha[s], id).toBe(1)
    t = run(0, -11, 1, t)
    expect(alpha[slot]).toBe(1)
    // 2026-12-10: right behind the cart (feet just north of its back edge) the cart body fades with the roof, so she is not hidden
    const bodySlot = MARKET_BODY_SLOT.exp_s8_stall_wa3
    t = run(wa3.x, wa3.z - wa3.hz - 0.25, 1, t)
    expect(alpha[bodySlot]).toBeCloseTo(MARKET_ROOF_FADE.alpha, 3)
    expect(alpha[slot]).toBeCloseTo(MARKET_ROOF_FADE.alpha, 3)
    // same behind the unattended 솜사탕 cart (merged static body)
    const eb3 = rects.find((r) => r.id === 'exp_s8_stall_eb3')
    t = run(eb3.x, eb3.z - eb3.hz - 0.25, 1, t)
    expect(alpha[MARKET_BODY_SLOT.exp_s8_stall_eb3]).toBeCloseTo(MARKET_ROOF_FADE.alpha, 3)
    t = run(0, -11, 1, t)
    expect(Object.values(MARKET_BODY_SLOT).every((s) => alpha[s] === 1)).toBe(true)
    // right in front of the stall (on its apron) nothing fades: the poles reaching the ground do not count, and she is drawn
    // over the cart body there
    t = run(wa3.x, wa3.z + wa3.hz + 0.3, 1, t)
    expect([...alpha.slice(0, 11)].every((a) => a === 1)).toBe(true)
    expect(Object.values(MARKET_BODY_SLOT).every((s) => alpha[s] === 1)).toBe(true)
    playerPos.set(0, 0, 0)
  })

  it('A2 · unattended stalls: the 「잠깐 자리 비움」 cloth is rolled up on the roof (no drop over the front)', () => {
    const solid = props.userData.marketProps.unattendedStalls.children.find((m) => /-solid$/.test(m.name))
    const col = solid.geometry.attributes.color, pos = solid.geometry.attributes.position
    const tarp = new THREE.Color(MARKET_STALL_COLORS.tarp), c = new THREE.Color()
    let n = 0, minY = Infinity
    for (let i = 0; i < pos.count; i++) { c.fromBufferAttribute(col, i); if (Math.abs(c.r - tarp.r) + Math.abs(c.g - tarp.g) + Math.abs(c.b - tarp.b) < 1e-3) { n++; minY = Math.min(minY, pos.getY(i)) } }
    expect(n).toBeGreaterThan(0)
    expect(minY).toBeGreaterThan(1.25) // the tent's curtain roll under its eave is the lowest; the old tarp hung down to 1.32 over the counter
  })

  it('A2 · shop facades: same 35° saw-tooth on both sides — the north end on the face line, the south end stepped back', () => {
    expect(MARKET_SHOP_SAW_DEG).toBe(35)
    const face = layout.marketShopFaceUnits ?? halfX + 0.3, tan = Math.tan(35 * Math.PI / 180)
    for (const side of ['shopsWest', 'shopsEast']) {
      const verts = worldVertices(prop(side), (m) => !isOutline(m)).filter((v) => v.y <= 0.001) // building footprints on the ground
      const near = (z0, z1) => Math.min(...verts.filter((v) => v.z > z0 && v.z < z1).map((v) => Math.abs(v.x)))
      // segment [−9, −3] (facade z −8.96 … −3.04): from |x| = face at its north end to face + 5.92·tan35 at its south end
      expect(near(-9.0, -8.9), side).toBeCloseTo(face, 3)
      expect(near(-3.1, -3.0), side).toBeCloseTo(face + 5.92 * tan, 2)
    }
  })

  it('A2 · ground: the red-brick path never runs under a stall; every stall stands on its own turned tile', () => {
    const ground = root.userData.marketGround
    const path = ground.userData.streetPath
    expect(path.length).toBeGreaterThan(50)
    const stallRects = rects.filter((r) => MARKET_STALL_SPECS[r.id] || /clock_tower|pop_machine/.test(r.id))
    for (const p of path) for (const r of stallRects) expect(inRect(p.x, p.z, r, 0.5), `path (${p.x.toFixed(2)}, ${p.z.toFixed(2)}) under ${r.id}`).toBe(false)
    const tiles = ground.children.find((m) => m.name === 'market-ground-stall-tiles')
    expect(tiles.geometry.attributes.position.count).toBe(11 * 4)
    expect(tiles.material.map).toBeTruthy()
  })
})

function hasAncestor(node, re) {
  for (let n = node; n; n = n.parent) if (re.test(n.name ?? '')) return true
  return false
}
