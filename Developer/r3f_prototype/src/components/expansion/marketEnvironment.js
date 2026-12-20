import * as THREE from 'three'
import { EXPANSION_STAGES } from '../../lib/expansionContent.js'
import { captureStudioPartBaseTransforms } from '../StudioTunedGroup.jsx'
import { createMarketGround, disposeMarketGround } from './marketGround.js'
import { createMarketGroundDetail } from './marketGroundDetail.js'
import { getPlayerStartPosition } from '../../lib/playerStartPosition.js'
import { createMarketProps, animateMarketProps, disposeMarketProps, MARKET_PROP_KINDS } from './marketProps.js'
import { attachMarketDressing, cullMarketDressing, disposeMarketDressing, loadMarketDressingScene, peekMarketDressingScene, marketDressingFootprints } from './marketDressing.js'

// Stage 8 「새싹 상점가」 environment root (2026-12-05, phase A; plan Planner/stage8_market_street_plan_20261205.md §3·§4·§11).
// One module per area, like Stage 7:
//   marketGround.js     — textured ground (aisle concrete, red stall-row tiles, sidewalk pavers, plaza granite, gate asphalt)
//   marketProps.js      — landmarks (north/south arch, clock tower, 뻥튀기 machine), shop fronts, stalls (+ vendors), lamps, steam
//   marketStallModel.js — the stall models (designs 1–3 + kit) and the four vendors
//   marketSigns.js      — one canvas atlas for every sign
//   marketDressing.js   — CC0 pack pieces (own GLB, src/assets/models/market/) in the edge strips, past the gates, on counters
// The parked exit bike reuses Stage 7's VillageExitBike (root.userData.exitBike) at the data's portal anchor.
// Root child order (Studio part order, append only): 0 props · 1 spectacle (empty) · 2 pack dressing · 3 ground · 4 ground detail.
export const MARKET_EXIT_BIKE = Object.freeze({ scale: 0.936, yaw: -Math.PI / 2 + 0.42, lean: 0.12 })

export function createMarketEnvironment(stageId, art, { halfX, halfZ }, { layout: layoutOverride = null } = {}) {
  const root = new THREE.Group(); root.name = `${stageId}-${art.theme}-environment`
  const layout = layoutOverride ?? EXPANSION_STAGES[stageId]?.layout ?? {}
  const bounds = []

  // 0 · props
  const props = createMarketProps({ halfX, halfZ, layout }); root.add(props)
  root.updateMatrixWorld(true)
  // decoration claims of the 'outside' props, one box per side of the arena they stand on
  const v = new THREE.Vector3()
  for (const prop of props.children) {
    if (MARKET_PROP_KINDS[prop.userData.marketPropId] !== 'outside') continue
    const sides = new Map()
    prop.traverse((node) => {
      if (!node.isMesh) return
      const pos = node.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld)
        const key = v.z <= -halfZ ? 'top' : v.z >= halfZ ? 'bottom' : v.x < 0 ? 'west' : 'east'
        if (!sides.has(key)) sides.set(key, new THREE.Box3())
        sides.get(key).expandByPoint(v)
      }
    })
    for (const b of sides.values()) bounds.push({ minX: b.min.x, maxX: b.max.x, minZ: b.min.z, maxZ: b.max.z })
  }

  // 1 · spectacle slot (none on this board: the lamps and steam are the moving parts)
  const spectacle = new THREE.Group(); spectacle.name = `${art.theme}-bounded-spectacle`; root.add(spectacle)

  // 2 · CC0 pack dressing slot (filled once the market GLB is loaded — ExpansionStageEnvironment)
  // the counter food sits on the stalls' shelves (centre + angle from the data); the edge stands may be pulled in (layout.marketEdgeInset)
  const dressing = new THREE.Group(); dressing.name = 'market-pack-dressing'; root.add(dressing)
  const racks = (layout.obstacles ?? []).filter((o) => /^exp_s8_rack_/.test(o.id)).map((o) => ({ id: o.id, x: o.drawXUnits ?? o.xUnits, z: o.zUnits })) // drawing centre (the collider leans to the aisle)
  const stalls = (layout.obstacles ?? []).filter((o) => /^exp_s8_stall_/.test(o.id)).map(({ id, xUnits, zUnits, yawDeg }) => ({ id, xUnits, zUnits, yawDeg }))
  dressing.userData.bounds = { halfX, halfZ, stalls, racks, ...(layout.marketEdgeInset != null ? { edgeInset: layout.marketEdgeInset } : {}) }
  // only the pack pieces wholly beyond the arena are decoration claims (edge-strip and counter pieces are inside it)
  for (const b of marketDressingFootprints(dressing.userData.bounds)) if (b.minX >= halfX || b.maxX <= -halfX || b.minZ >= halfZ || b.maxZ <= -halfZ) bounds.push(b)

  // 3 · textured ground
  const [bx, , bz] = layout.portalAnchorUnits ?? [0, 0, halfZ - 3.5]
  const [sx, , sz] = getPlayerStartPosition(stageId) ?? [0, 0, -11]
  const ground = createMarketGround({ halfX, halfZ, obstacles: layout.obstacles ?? [], start: [sx, sz], exit: [bx, bz] }); root.add(ground)
  // 4 · paving checker, plot borders and gate lines (drawn under the path), dropped fruit and leaves
  const groundDetail = createMarketGroundDetail({ ground, obstacles: layout.obstacles ?? [] }); root.add(groundDetail)

  Object.assign(root.userData, {
    staticPartCount: (ground.userData.pieces ?? 0),
    decorationBounds: bounds, spectacle, expansionStageId: stageId,
    marketProps: props, marketGround: ground, marketDressingSlot: dressing,
    obstacleVisualIds: (layout.obstacles ?? []).map((o) => o.id),
    exitBike: { position: [bx, 0, bz], ...MARKET_EXIT_BIKE },
    loadDressingScene: loadMarketDressingScene,
    peekDressingScene: peekMarketDressingScene,
    attachDressing: (scene) => attachMarketDressing(dressing, scene),
    cullDressing: (camera) => cullMarketDressing(dressing, camera),
    animateBoard: (t, reduced) => animateMarketProps(props, t, reduced),
    disposeVillage: () => { disposeMarketProps(props); disposeMarketDressing(dressing); disposeMarketGround(ground); disposeMarketGround(groundDetail) },
  })
  captureStudioPartBaseTransforms(root)
  return root
}
