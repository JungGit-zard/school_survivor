// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { createExpansionEnvironment, animateExpansionEnvironment, disposeExpansionEnvironment } from './expansionEnvironment.js'
import { VILLAGE_PROP_IDS, VILLAGE_PROP_KINDS, VILLAGE_OBSTACLE_PROPS, VILLAGE_LANDMARK_PROPS, VILLAGE_EDGE_STRIP, VILLAGE_OVERHEAD_Y, setVillageTrafficLight } from './villageProps.js'
import { VILLAGE_GROUND_PIECES } from './villageGround.js'
import { getVillageDressingLayout } from './villageDressing.js'
import { SCHOOLYARD_DRESSING_NODES, schoolyardDressingFootprint } from './schoolyardDressing.js'
import { EXPANSION_STAGES } from '../../lib/expansionContent.js'
import { EXPANSION_STAGE_VISUALS } from '../../lib/expansionVisuals.js'
import { getStageBounds } from '../../lib/stageConfig.js'
import { getPlayerMovementBounds } from '../../lib/playerMovementBounds.js'
import { getStageVendingPlacement } from '../../lib/stageVending.js'
import { createBungeoppangStallScene, disposeStallObject } from './bungeoppangStallModel.js'
import { getStageObjectColliders, getStageObjectSightObstacles, retireBreakableStageObstacle, restoreBreakableStageObstacle } from '../StageObjects/stageObjectColliders.js'
import { collidesEnemyObstacle } from '../../lib/enemySimulation.js'
import { getStageObjectPlacements } from '../StageObjects/stageObjectPlacements.js'

// Stubbed at module load: the sets are built while the describe blocks are collected.
vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '',
  fillRect() {}, clearRect() {}, fillText() {}, save() {}, restore() {}, translate() {}, rotate() {}, measureText: (t) => ({ width: t.length * 60 }),
})

const EPS = 1e-4
const { halfX, halfZ } = getStageBounds('stage7')
const layout = EXPANSION_STAGES.stage7.layout
const footprint = (o) => ({ x0: o.xUnits - o.halfXUnits, x1: o.xUnits + o.halfXUnits, z0: o.zUnits - o.halfZUnits, z1: o.zUnits + o.halfZUnits })
const inRect = (v, r, pad = EPS) => v.x >= r.x0 - pad && v.x <= r.x1 + pad && v.z >= r.z0 - pad && v.z <= r.z1 + pad
const insideArena = (v) => Math.abs(v.x) < halfX - EPS && Math.abs(v.z) < halfZ - EPS
// Solid (non-outline) mesh vertices of a node, in world space.
function solidVertices(node) {
  const out = [], v = new THREE.Vector3()
  node.updateMatrixWorld(true)
  node.traverse((m) => {
    if (!m.isMesh || /outline/.test(m.name) || m.material?.name === 'schoolyard-prop-outline') return
    const pos = m.geometry.attributes.position
    for (let i = 0; i < pos.count; i++) out.push(v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).clone())
  })
  return out
}

describe('Stage 7 학교 앞 마을 props, landmarks and dressing', () => {
  const root = createExpansionEnvironment('stage7', { halfX, halfZ })
  const props = root.userData.villageProps
  const prop = (id) => props.userData.villageProps[id]
  const passable = props.userData.passableFootprints
  const obstacleRects = layout.obstacles.map(footprint)
  const passableRects = Object.values(passable).flat().map(({ x, z, hx, hz }) => ({ x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz }))

  it('uses the village theme and a neutral daylight ambient (no orange tint on the zombies)', () => {
    expect(EXPANSION_STAGE_VISUALS.stage7).toMatchObject({ theme: 'village', label: '학교 앞 마을' })
    expect(root.name).toBe('stage7-village-environment')
    const { ambient, canvasBackground } = EXPANSION_STAGE_VISUALS.stage7
    // 2026-12-04 Terry "그래픽 스타일이 갑자기 너무달라": the sunset orange ambient/key/rim tinted every zombie.
    // Ambient and key are now near-neutral (low saturation) and the ambient stays dim like Stage 1-5.
    for (const hex of [ambient.color, ambient.keyColor]) {
      const hsl = {}
      new THREE.Color(hex).getHSL(hsl, THREE.SRGBColorSpace)
      expect(hsl.s * Math.min(hsl.l, 1 - hsl.l) * 2, hex).toBeLessThan(0.15) // HSV-ish chroma
    }
    expect(ambient.intensity).toBeLessThanOrEqual(0.45)
    expect(canvasBackground).toMatch(/^#[0-9A-F]{6}$/i)
  })

  it('every layout obstacle has a visible prop drawn on exactly its collider footprint', () => {
    expect(Object.values(VILLAGE_OBSTACLE_PROPS).sort()).toEqual(layout.obstacles.map((o) => o.id).sort())
    expect(root.userData.obstacleVisualIds).toEqual(layout.obstacles.map((o) => o.id))
    for (const o of layout.obstacles) {
      const id = Object.keys(VILLAGE_OBSTACLE_PROPS).find((k) => VILLAGE_OBSTACLE_PROPS[k] === o.id)
      const node = prop(id)
      expect(node?.userData.obstacleId, o.id).toBe(o.id)
      const verts = solidVertices(node), r = footprint(o)
      expect(verts.length, o.id).toBeGreaterThan(0)
      for (const v of verts) expect(inRect(v, r, 0.002), `${o.id} vertex ${v.x.toFixed(2)},${v.z.toFixed(2)}`).toBe(true)
      const box = new THREE.Box3().setFromPoints(verts)
      expect(box.max.x - box.min.x, o.id).toBeGreaterThanOrEqual(o.halfXUnits * 2 * 0.75)
      expect(box.max.z - box.min.z, o.id).toBeGreaterThanOrEqual(o.halfZUnits * 2 * 0.75)
      expect(box.max.y, o.id).toBeGreaterThan(0.4)
    }
  })

  it('nothing raised inside the arena except obstacle props, small passable decor, the edge strip and overhead roofs', () => {
    const offenders = []
    // ankle-high sprouts and leaves (2026-12-18, height pinned in OutdoorGroundDetail.test.js) are ground cover, not props
    const check = (node, label) => {
      for (const v of solidVertices(node)) {
        if (v.y <= 0.05 || !insideArena(v)) continue
        const ok = obstacleRects.some((r) => inRect(v, r, 0.002)) || passableRects.some((r) => inRect(v, r))
          || Math.abs(v.x) >= halfX - VILLAGE_EDGE_STRIP - EPS || v.y >= VILLAGE_OVERHEAD_Y - EPS
        if (!ok) offenders.push(`${label} ${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)}`)
      }
    }
    for (const child of root.children) if (child.name !== 'village-ground-detail') check(child, child.name)
    expect(offenders.slice(0, 5)).toEqual([])
    // The edge strip is beyond the player's reach; passable decor never overlaps a collider.
    const move = getPlayerMovementBounds('stage7')
    expect(halfX - VILLAGE_EDGE_STRIP).toBeGreaterThan(move.maxX + 1)
    for (const p of passableRects) for (const o of obstacleRects) expect(p.x1 <= o.x0 || p.x0 >= o.x1 || p.z1 <= o.z0 || p.z0 >= o.z1).toBe(true)
  })

  it('prop kinds hold: outside props stand beyond the arena, edge props stay in the edge strip or overhead', () => {
    expect(VILLAGE_PROP_IDS.every((id) => ['outside', 'edge', 'obstacle', 'passable'].includes(VILLAGE_PROP_KINDS[id]))).toBe(true)
    expect(props.children.slice(0, VILLAGE_PROP_IDS.length).map((c) => c.userData.villagePropId)).toEqual([...VILLAGE_PROP_IDS])
    for (const id of VILLAGE_PROP_IDS) {
      const verts = solidVertices(prop(id))
      expect(verts.length, id).toBeGreaterThan(0)
      if (VILLAGE_PROP_KINDS[id] === 'outside') for (const v of verts) expect(insideArena(v), `${id} ${v.x},${v.z}`).toBe(false)
      if (VILLAGE_PROP_KINDS[id] === 'edge') for (const v of verts) if (insideArena(v) && v.y > 0.05) expect(Math.abs(v.x) >= halfX - VILLAGE_EDGE_STRIP - EPS || v.y >= VILLAGE_OVERHEAD_Y - EPS, `${id} ${v.x},${v.y},${v.z}`).toBe(true)
    }
    // Passable roofs/canopies are fully overhead.
    for (const id of ['busStopRoof', 'parasolCanopy']) for (const v of solidVertices(prop(id))) expect(v.y, id).toBeGreaterThanOrEqual(VILLAGE_OVERHEAD_Y - EPS)
    // Storefront bodies never shrink the walkable ground.
    for (const id of ['stationeryShop', 'snackBar', 'convenienceStore']) {
      const box = new THREE.Box3().setFromPoints(solidVertices(prop(id)))
      expect(Math.min(Math.abs(box.min.x), Math.abs(box.max.x)), id).toBeGreaterThanOrEqual(halfX - VILLAGE_EDGE_STRIP)
    }
    // The vending machine spot (8.55, 10) stays clear of every prop.
    const vend = getStageVendingPlacement('stage7').position
    const vendRect = { x0: vend.x - 0.45, x1: vend.x + 0.45, z0: vend.z - 0.45, z1: vend.z + 0.45 }
    for (const id of VILLAGE_PROP_IDS) for (const v of solidVertices(prop(id))) if (v.y < VILLAGE_OVERHEAD_Y) expect(inRect(v, vendRect, 0), `${id} at the vending machine`).toBe(false)
  })

  it('covers every landmark in layout.landmarksUnits: an anchor at the data position and a prop/ground piece that draws it', () => {
    expect(Object.keys(VILLAGE_LANDMARK_PROPS).sort()).toEqual(Object.keys(layout.landmarksUnits).sort())
    const anchors = props.userData.villageLandmarks
    for (const [id, [x, z]] of Object.entries(layout.landmarksUnits)) {
      expect(anchors[id]?.position.toArray(), id).toEqual([x, 0, z])
      const drawer = VILLAGE_LANDMARK_PROPS[id]
      if (drawer.startsWith('ground:')) expect(root.getObjectByName(`village-ground-${drawer.slice(7)}`), id).toBeTruthy()
      else if (drawer === 'bike') expect(root.userData.exitBike.position, id).toEqual([layout.portalAnchorUnits[0], 0, layout.portalAnchorUnits[2]])
      else expect(solidVertices(prop(drawer)).length, id).toBeGreaterThan(0)
    }
    expect(layout.landmarksUnits.exitBike).toEqual([layout.portalAnchorUnits[0], layout.portalAnchorUnits[2]])
    // 11-29 Terry: 1.3배 — exit bike 0.72 → 0.936. Its ground footprint (bike mesh ≈2.10 × 0.69 local, at that scale and yaw,
    // +0.1u) holds no solid prop vertex below the overhead line and no layout obstacle.
    const { position: [bx, , bz], scale: bs, yaw } = root.userData.exitBike
    expect(bs).toBeCloseTo(0.72 * 1.3, 12)
    const fx = Math.sin(yaw), fz = Math.cos(yaw), hl = 1.05 * bs + 0.1, hw = 0.35 * bs + 0.1
    const inBike = (x, z) => Math.abs((x - bx) * fx + (z - bz) * fz) <= hl && Math.abs((x - bx) * fz - (z - bz) * fx) <= hw
    for (const id of VILLAGE_PROP_IDS) for (const v of solidVertices(prop(id))) if (v.y < VILLAGE_OVERHEAD_Y) expect(inBike(v.x, v.z), `${id} under the exit bike`).toBe(false)
    const bikeR = Math.hypot(hl, hw)
    for (const o of layout.obstacles) expect(Math.hypot(Math.max(0, Math.abs(o.xUnits - bx) - o.halfXUnits), Math.max(0, Math.abs(o.zUnits - bz) - o.halfZUnits)), o.id).toBeGreaterThan(bikeR)
    // Big and readable: landmark props rise well above an actor.
    for (const id of ['schoolGate', 'trafficLights', 'stationeryShop', 'snackBar', 'convenienceStore', 'utilityPole', 'busStopRoof']) {
      const box = new THREE.Box3().setFromPoints(solidVertices(prop(id)))
      expect(box.max.y, id).toBeGreaterThan(2.3)
    }
    // Signs/lettering are one mesh (atlas) when a 2D canvas is available.
    expect(root.getObjectByName('village-prop-lettering')?.isMesh).toBe(true)
  })

  it('pack dressing (shared Stage 6 GLB) stands entirely beyond the arena and only uses nodes the GLB has', () => {
    for (const item of getVillageDressingLayout({ halfX, halfZ })) {
      expect(SCHOOLYARD_DRESSING_NODES[item.node], item.node).toBeTruthy()
      const b = schoolyardDressingFootprint(item)
      expect(b.minX >= halfX || b.maxX <= -halfX || b.minZ >= halfZ || b.maxZ <= -halfZ, `${item.node} ${item.p}`).toBe(true)
    }
  })

  it('school-zone lights can switch green → yellow → red (bus warning hook) and the set stays cheap to draw', () => {
    const lamps = root.userData.trafficLampMeshes
    expect(Object.keys(lamps).sort()).toEqual(['green', 'red', 'yellow'])
    expect(setVillageTrafficLight(root, 'yellow')).toBe(true)
    expect(lamps.yellow.material.emissiveIntensity).toBe(1)
    expect(lamps.green.material.emissiveIntensity).toBeLessThan(0.2)
    setVillageTrafficLight(root, 'green')
    expect(lamps.green.material.emissiveIntensity).toBe(1)
    let meshes = 0; root.traverse((n) => { if (n.isMesh) meshes++ })
    expect(meshes).toBeLessThanOrEqual(90) // props 2/prop + lamps 3 + lettering 1 + ground ~17 + pigeons (before the pack chunks)
    for (let f = 0; f < 120; f++) animateExpansionEnvironment(root, f / 60)
    disposeExpansionEnvironment(root)
  })
})

// 2026-12-05 Terry: 붕어빵 노점(시안 3) + 주인아저씨 — 부서지는 장애물 하나(layout.breakables)가 둘을 함께 덮는다.
describe('Stage 7 붕어빵 노점 (breakable obstacle)', () => {
  const stallData = (layout.breakables ?? []).find((b) => b.kind === 'bungeoppangStall')
  const r = stallData && footprint(stallData)

  it('exists at the alley east end with a sane rectangle that stays clear of everything else', () => {
    expect(stallData?.id).toBe('exp_s7_bungeoppang_stall')
    expect(stallData.halfXUnits * 4).toBeCloseTo(stallData.halfXBlocks * 16, 6)
    expect(stallData.xUnits).toBeCloseTo(stallData.xBlocks * 4, 6)
    // east boundary, between the 분식집 end wall (z −1.6) and road B (z 3)
    expect(r.x1).toBeLessThanOrEqual(halfX + EPS)
    expect(r.x1).toBeGreaterThan(halfX - 0.1)
    expect(r.z0).toBeGreaterThan(-1.6)
    expect(r.z1).toBeLessThan(layout.zonesUnits.roadB[0])
    expect(stallData.halfXUnits * 2).toBeGreaterThan(1.5); expect(stallData.halfXUnits * 2).toBeLessThan(2.6)
    expect(stallData.halfZUnits * 2).toBeGreaterThan(2); expect(stallData.halfZUnits * 2).toBeLessThan(3)
    // Rosari can touch its front (it is breakable by her bumps) and the walkable alley loses almost nothing.
    const move = getPlayerMovementBounds('stage7')
    expect(r.x0).toBeLessThan(move.maxX + 0.19)
    expect(move.maxX - r.x0).toBeLessThan(0.2)
    const overlaps = (a, b) => !(a.x1 <= b.x0 || a.x0 >= b.x1 || a.z1 <= b.z0 || a.z0 >= b.z1)
    for (const o of layout.obstacles.map(footprint)) expect(overlaps(r, o)).toBe(false)
    for (const p of Object.values(getVillagePassableFootprintsSafe()).flat()) expect(overlaps(r, { x0: p.x - p.hx, x1: p.x + p.hx, z0: p.z - p.hz, z1: p.z + p.hz })).toBe(false)
    const vend = getStageVendingPlacement('stage7').position
    expect(Math.hypot(Math.max(0, Math.abs(vend.x - stallData.xUnits) - stallData.halfXUnits), Math.max(0, Math.abs(vend.z - stallData.zUnits) - stallData.halfZUnits))).toBeGreaterThan(2)
    for (const [ax, az] of layout.ambushAnchorsUnits) expect(Math.hypot(Math.max(0, Math.abs(ax - stallData.xUnits) - stallData.halfXUnits), Math.max(0, Math.abs(az - stallData.zUnits) - stallData.halfZUnits))).toBeGreaterThan(1)
    for (const st of getStageObjectPlacements('stage7').filter((p) => p.type === 'unconsciousStudent')) expect(Math.hypot(Math.max(0, Math.abs(st.position[0] - stallData.xUnits) - stallData.halfXUnits), Math.max(0, Math.abs(st.position[2] - stallData.zUnits) - stallData.halfZUnits))).toBeGreaterThan(1.5)
  })

  it('cart and vendor are drawn inside that one rectangle, cheaply', () => {
    const scene = createBungeoppangStallScene(stallData)
    scene.root.updateMatrixWorld(true)
    const verts = [...solidVertices(scene.stall.userData.body), ...solidVertices(scene.vendor)]
    expect(verts.length).toBeGreaterThan(0)
    for (const v of verts) expect(inRect(v, r, 0.002), `stall vertex ${v.x.toFixed(2)},${v.z.toFixed(2)}`).toBe(true)
    const box = new THREE.Box3().setFromPoints(verts)
    expect(box.max.y).toBeGreaterThan(2.3) // big fish sign reads as a landmark
    expect(box.max.x - box.min.x).toBeGreaterThanOrEqual(stallData.halfXUnits * 2 * 0.7)
    expect(box.max.z - box.min.z).toBeGreaterThanOrEqual(stallData.halfZUnits * 2 * 0.75)
    // vendor stands behind the cart (east of it) and faces the alley (−x)
    expect(scene.home.x).toBeGreaterThan(scene.origin.x + 0.5)
    expect(Math.sin(scene.vendor.rotation.y)).toBeCloseTo(-1, 6)
    const { stall, vendor } = scene.root.userData.stats
    expect(stall.drawCalls).toBeLessThanOrEqual(7)
    expect(vendor.drawCalls).toBe(2)
    expect(vendor.triangles).toBeLessThan(2500)
    disposeStallObject(scene.root)
  })

  it('blocks zombies while standing; breaking retires it; the Rapier collider belongs to the stall component', () => {
    const obstacles = getStageObjectSightObstacles('stage7')
    const entry = obstacles.find((o) => o.id === stallData.id)
    expect(entry).toBeTruthy()
    expect(collidesEnemyObstacle(stallData.xUnits, stallData.zUnits, 0.28, obstacles, obstacles.length)).toBe(true)
    expect(getStageObjectColliders('stage7').some((c) => c.id.startsWith(stallData.id))).toBe(false)
    retireBreakableStageObstacle(stallData.id)
    expect(collidesEnemyObstacle(stallData.xUnits, stallData.zUnits, 0.28, obstacles, obstacles.length)).toBe(false)
    expect(collidesEnemyObstacle(r.x0 + 0.05, stallData.zUnits, 0.28, obstacles, obstacles.length)).toBe(false)
    restoreBreakableStageObstacle(stallData.id)
    expect(collidesEnemyObstacle(stallData.xUnits, stallData.zUnits, 0.28, obstacles, obstacles.length)).toBe(true)
  })
})

function getVillagePassableFootprintsSafe() {
  const root = createExpansionEnvironment('stage7', { halfX, halfZ })
  const out = root.userData.villageProps.userData.passableFootprints
  disposeExpansionEnvironment(root)
  return out
}
