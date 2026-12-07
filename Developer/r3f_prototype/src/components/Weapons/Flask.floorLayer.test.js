// @vitest-environment jsdom
// 2026-12-06 Terry: "과학플라스크 효과인 녹색원 영역은 무조건 항상 바닥타일 위에서 보여야 한다".
//
// The chemical puddle is a transparent disc with depthWrite=false, so the only thing that can hide it
// is the depth test against a floor surface whose top is higher than the puddle. At 0.012/0.014 it sat
// under the Stage 3 court paint (0.015, writes depth) and court lines (0.02, opaque), so on the centre
// circle, centre line and side lines the puddle vanished under the floor markings.
//
// The rule pinned here: the puddle height is above the top of every flat floor layer on every stage
// (Stage 1/2/4/5 tile planes at y=0, Stage 3 court markings, Stage 6-8 built ground layers), and stays
// low enough not to visibly cover feet.
import { describe, expect, it, vi } from 'vitest'
import * as THREE from 'three'
import { FLASK_ZONE_CORE_Y, FLASK_ZONE_POLYGON_OFFSET, FLASK_ZONE_POOL_Y } from './Flask.jsx'
import { STAGE3_COURT_DECAL_Y, STAGE3_WALL_RENDER_ORDER } from '../ClassroomFloor.jsx'
import { createExpansionEnvironment, disposeExpansionEnvironment } from '../expansion/expansionEnvironment.js'
import { EXPANSION_STAGE_VISUALS } from '../../lib/expansionVisuals.js'
import { getStageBounds } from '../../lib/stageConfig.js'

vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
  fillStyle: '', font: '', textAlign: '', textBaseline: '',
  fillRect() {}, clearRect() {}, fillText() {}, save() {}, restore() {}, translate() {}, rotate() {}, measureText: (t) => ({ width: t.length * 60 }),
})

// Depth-precision margin between the highest floor layer and the puddle.
const MARGIN = 0.005
// A flat ground layer: nearly no thickness, low, and covering real floor area.
const FLAT_MAX_THICKNESS = 0.005
const FLOOR_TOP_Y = 0.15
const FLOOR_MIN_AREA = 0.5

function flatFloorLayers(root) {
  root.updateMatrixWorld(true)
  const layers = []
  const box = new THREE.Box3()
  root.traverse((node) => {
    if (!node.isMesh || !node.geometry || node.visible === false) return
    if (node.isInstancedMesh) {
      if (node.count === 0) return
      node.computeBoundingBox(); box.copy(node.boundingBox).applyMatrix4(node.matrixWorld)
    } else box.setFromObject(node)
    if (box.isEmpty() || box.max.y > FLOOR_TOP_Y || box.max.y - box.min.y > FLAT_MAX_THICKNESS) return
    const area = (box.max.x - box.min.x) * (box.max.z - box.min.z)
    if (area >= FLOOR_MIN_AREA) layers.push({ name: node.name || node.parent?.name || '(unnamed)', top: box.max.y })
  })
  return layers
}

describe('science flask puddle is always drawn on top of the stage floor', () => {
  it('sits above the Stage 3 court paint and lines, with the core above the pool', () => {
    expect(FLASK_ZONE_POOL_Y).toBeGreaterThanOrEqual(Math.max(STAGE3_COURT_DECAL_Y.paint, STAGE3_COURT_DECAL_Y.line) + MARGIN)
    expect(FLASK_ZONE_CORE_Y).toBeGreaterThan(FLASK_ZONE_POOL_Y)
  })

  // 2026-12-07 Terry: "회색 띠도 녹색 원 아래로 깔아" — the Stage 3 boundary walls skip depth writes and draw
  // first (wall, then its stripe) so the puddle lands on top of the grey wall band.
  it('Stage 3 boundary walls draw before everything else, wall before stripe', () => {
    expect(STAGE3_WALL_RENDER_ORDER.wall).toBeLessThan(STAGE3_WALL_RENDER_ORDER.stripe)
    expect(STAGE3_WALL_RENDER_ORDER.stripe).toBeLessThan(0)
  })

  it('stays low enough to read as a puddle on the floor (feet are not visibly covered)', () => {
    expect(FLASK_ZONE_CORE_Y).toBeLessThanOrEqual(0.04)
  })

  it('pulls the puddle toward the camera with polygon offset against low-precision depth buffers', () => {
    expect(FLASK_ZONE_POLYGON_OFFSET.polygonOffset).toBe(true)
    expect(FLASK_ZONE_POLYGON_OFFSET.polygonOffsetFactor).toBeLessThan(0)
    expect(FLASK_ZONE_POLYGON_OFFSET.polygonOffsetUnits).toBeLessThan(0)
  })

  const builtGroundStages = Object.keys(EXPANSION_STAGE_VISUALS)
  it('covers the built-ground stages (Stage 6 sports field, Stage 7 village, Stage 8 market)', () => {
    expect(builtGroundStages).toEqual(expect.arrayContaining(['stage6', 'stage7', 'stage8']))
  })

  for (const stageId of builtGroundStages) {
    it(`${stageId}: every flat ground layer top is below the puddle`, () => {
      const root = createExpansionEnvironment(stageId, getStageBounds(stageId))
      if (!root) return
      try {
        const layers = flatFloorLayers(root)
        // Stage 9-10 drafts have no built ground layers yet; the released built grounds must have them.
        if (['stage6', 'stage7', 'stage8'].includes(stageId)) expect(layers.length, `${stageId} has no ground layers`).toBeGreaterThan(0)
        const above = layers.filter((layer) => layer.top > FLASK_ZONE_POOL_Y - MARGIN)
        expect(above.map((l) => `${l.name} top=${l.top.toFixed(4)}`)).toEqual([])
      } finally {
        disposeExpansionEnvironment(root)
      }
    })
  }
})
