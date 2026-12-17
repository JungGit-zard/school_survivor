import * as THREE from 'three'
import { EXPANSION_STAGES } from '../../lib/expansionContent.js'
import { getCachedToonMat, getCachedOutlineMat, inflateScale } from '../../lib/toon.js'
import { captureStudioPartBaseTransforms } from '../StudioTunedGroup.jsx'
import { getExpansionGeometry } from './expansionRig.js'
import { createVillageGround, disposeVillageGround } from './villageGround.js'
import { createVillageGroundDetail } from './villageGroundDetail.js'
import { createVillageProps, disposeVillageProps, VILLAGE_PROP_KINDS } from './villageProps.js'
import { attachVillageDressing, cullVillageDressing, disposeVillageDressing, villageDressingFootprints } from './villageDressing.js'

// Stage 7 「학교 앞 마을」 environment root (2026-11-29, phase A; plan Planner/stage7_village_plan_20261129.md §2·§7).
// One module per area so each can be polished or replaced on its own:
//   villageGround.js   — textured ground (pavers, red school-zone road A, asphalt road B, kerbs, playground, paint)
//   villageProps.js    — hand-built landmarks + the obstacle props drawn on their collider rectangles
//   villageSigns.js    — one canvas atlas for every sign and the road lettering
//   villageDressing.js — CC0 pack pieces (shared Stage 6 GLB) beyond the arena edges
//   villageExitBike.jsx — Nikuo's parked bike at the escape anchor (React sibling, outside the Studio floor group)
// Root child order (Studio part order, append only): 0 props · 1 spectacle (rooftop pigeons) · 2 pack dressing · 3 ground · 4 ground detail.
// Exit bike scale 0.72 → 0.936 (11-29 Terry: 1.3배). At 0.936 it is ≈1.97u long × 0.65u wide around (0, 12.5); the nearest props
// (jungle gym x −4.4, parasol table x 6, store display x halfX−0.38) stay several units clear.
export const VILLAGE_EXIT_BIKE = Object.freeze({ scale: 0.72 * 1.3, yaw: -Math.PI / 2 + 0.42, lean: 0.12 }) // =0.936
// Rooftop/wall-top pigeons (the bounded spectacle; bob/sway in animateExpansionEnvironment).
const PIGEON_SPOTS = Object.freeze([
  [-11.4, 3.52, -6.6], [-13.2, 3.52, -3.4], [11.6, 5.82, -6.9], [13.3, 5.82, -3.0],
  [11.4, 3.52, 10.2], [13.0, 3.52, 13.8], [-6.1, 1.82, -16.6], [8.6, 1.82, -16.6],
])

export function createVillageEnvironment(stageId, art, { halfX, halfZ }) {
  const root = new THREE.Group(); root.name = `${stageId}-${art.theme}-environment`
  const layout = EXPANSION_STAGES[stageId]?.layout ?? {}
  const bounds = []

  // 0 · props (landmarks, obstacle props, signs, traffic lamps, landmark anchors)
  const props = createVillageProps({ halfX, halfZ, layout }); root.add(props)
  root.updateMatrixWorld(true)
  // Decoration claims of the 'outside' props, one box per side of the arena they stand on (a prop may span both sides).
  const v = new THREE.Vector3()
  for (const prop of props.children) {
    if (VILLAGE_PROP_KINDS[prop.userData.villagePropId] !== 'outside') continue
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

  // 1 · spectacle: pigeons on the shop roofs and the school wall
  const spectacle = new THREE.Group(); spectacle.name = `${art.theme}-bounded-spectacle`; root.add(spectacle)
  for (let i = 0; i < art.spectacleCount; i++) {
    const [x, y, z] = PIGEON_SPOTS[i % PIGEON_SPOTS.length]
    const moving = new THREE.Group(); moving.name = `${art.theme}-spectacle-${i}`; moving.position.set(x, y, z)
    moving.userData.expansionPhase = i * 1.71
    // body (+ outline) and head: three meshes per pigeon
    for (const [shape, color, scale, pos, outline] of [
      ['orb', '#9AA3AD', [0.2, 0.17, 0.28], [0, 0.12, 0], true],
      ['orb', '#6F7C8C', [0.12, 0.12, 0.12], [0, 0.27, 0.14], false],
    ]) {
      const mesh = new THREE.Mesh(getExpansionGeometry(shape), getCachedToonMat(color, 0.12))
      mesh.name = `${art.theme}-spectacle-solid`; mesh.scale.set(...scale); mesh.position.set(...pos)
      moving.add(mesh)
      if (!outline) continue
      const hull = new THREE.Mesh(mesh.geometry, getCachedOutlineMat()); hull.scale.copy(mesh.scale).multiplyScalar(inflateScale(1.05)); hull.position.copy(mesh.position); hull.renderOrder = 1
      moving.add(hull)
    }
    spectacle.add(moving)
  }

  // 2 · CC0 pack dressing slot (filled once the shared GLB is loaded — ExpansionStageEnvironment)
  const dressing = new THREE.Group(); dressing.name = 'village-pack-dressing'; dressing.userData.bounds = { halfX, halfZ }; root.add(dressing)
  for (const b of villageDressingFootprints({ halfX, halfZ })) bounds.push(b)

  // 3 · textured ground
  const ground = createVillageGround({ halfX, halfZ, zones: layout.zonesUnits }); root.add(ground)
  // 4 · plaza inlay, decals and leaves
  const groundDetail = createVillageGroundDetail({ layout: ground.userData.layout, obstacles: layout.obstacles }); root.add(groundDetail)

  const [bx, , bz] = layout.portalAnchorUnits ?? [0, 0, halfZ - 3.5]
  Object.assign(root.userData, {
    staticPartCount: (props.userData.parts ?? 0) + (ground.userData.pieces ?? 0),
    decorationBounds: bounds, spectacle, expansionStageId: stageId,
    villageProps: props, villageGround: ground, villageDressingSlot: dressing,
    trafficLampMeshes: props.userData.trafficLampMeshes,
    obstacleVisualIds: (layout.obstacles ?? []).map((o) => o.id),
    exitBike: { position: [bx, 0, bz], ...VILLAGE_EXIT_BIKE },
    attachDressing: (scene) => attachVillageDressing(dressing, scene),
    cullDressing: (camera) => cullVillageDressing(dressing, camera),
    disposeVillage: () => { disposeVillageProps(props); disposeVillageDressing(dressing); disposeVillageGround(ground); disposeVillageGround(groundDetail) },
  })
  captureStudioPartBaseTransforms(root)
  return root
}
