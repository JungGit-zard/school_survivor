import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { buildIndoorFloorArt, FLOOR_ART_DECAL_Y, FLOOR_ART_LAYER_Y, getIndoorFloorLayout } from './indoorFloorArt.js'
import { getStageBounds } from './stageConfig.js'
import { createFloorDecalMaterial, createFloorZoneMaterial } from '../components/IndoorFloorArt.jsx'
import { FLASK_ZONE_POOL_Y } from '../components/Weapons/Flask.jsx'
import { STAGE3_COURT_DECAL_Y } from '../components/ClassroomFloor.jsx'

const STAGES = ['stage1', 'stage2', 'stage3', 'stage4', 'stage5']
const floorOf = (stageId) => ({ width: getStageBounds(stageId).halfX * 2, depth: getStageBounds(stageId).halfZ * 2 })

describe('indoor floor art (Stages 1 to 5)', () => {
  it('exists for the five indoor stages only', () => {
    for (const stageId of STAGES) expect(getIndoorFloorLayout(stageId).zones.length).toBeGreaterThan(5)
    for (const stageId of ['stage6', 'stage7', 'stage8', undefined]) expect(buildIndoorFloorArt(stageId, { width: 1, depth: 1 })).toBeNull()
  })

  it('stays two small flat meshes that face up, under the flask puddle and the boss warnings', () => {
    for (const stageId of STAGES) {
      const art = buildIndoorFloorArt(stageId, floorOf(stageId))
      expect((art.zones.index.count + art.decals.index.count) / 3).toBeLessThan(1500)
      for (const geometry of [art.zones, art.decals]) {
        const p = geometry.attributes.position
        const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
        for (let i = 0; i < geometry.index.count; i += 3) {
          a.fromBufferAttribute(p, geometry.index.getX(i)); b.fromBufferAttribute(p, geometry.index.getX(i + 1)); c.fromBufferAttribute(p, geometry.index.getX(i + 2))
          expect(b.sub(a).cross(c.sub(a)).y).toBeGreaterThanOrEqual(0)
        }
        for (let i = 0; i < p.count; i += 1) {
          expect(p.getY(i)).toBeGreaterThan(0)
          expect(p.getY(i)).toBeLessThan(FLASK_ZONE_POOL_Y)
        }
        for (const v of geometry.attributes.uv1.array) expect(v >= 0 && v <= 1).toBe(true)
        geometry.dispose()
      }
    }
  })

  it('keeps the Stage 3 centre decal between the court paint and the court lines', () => {
    expect(Math.max(...FLOOR_ART_LAYER_Y)).toBeLessThan(STAGE3_COURT_DECAL_Y.paint)
    expect(FLOOR_ART_DECAL_Y).toBeGreaterThan(STAGE3_COURT_DECAL_Y.paint)
    expect(FLOOR_ART_DECAL_Y).toBeLessThan(STAGE3_COURT_DECAL_Y.line)
  })

  it('shares the floor lightMap UV and stays in the opaque pass so it never covers a character', () => {
    const { width, depth } = floorOf('stage4')
    const { zones, decals } = buildIndoorFloorArt('stage4', { width, depth })
    for (let i = 0; i < zones.attributes.position.count; i += 1) {
      expect(zones.attributes.uv.getX(i)).toBeCloseTo((zones.attributes.position.getX(i) + width / 2) / width, 5)
      expect(zones.attributes.uv.getY(i)).toBeCloseTo((depth / 2 - zones.attributes.position.getZ(i)) / depth, 5)
    }
    const zoneMat = createFloorZoneMaterial(null, null)
    const decalMat = createFloorDecalMaterial(null, null)
    expect(zoneMat.transparent).toBe(false)
    expect(decalMat.transparent).toBe(false)
    expect(decalMat.depthTest).toBe(true)
    for (const item of [zones, decals, zoneMat, decalMat]) item.dispose()
  })
})
