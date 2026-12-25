import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { buildIndoorFloorArt, FLOOR_ART_DECAL_Y, FLOOR_ART_LAYER_Y, getIndoorFloorLayout } from './indoorFloorArt.js'
import { FLOOR_TILE_ATLAS_URL, floorTileZoneColors, isFloorTileZone } from './floorTileLibrary.js'
import { FLAT_RISE_MAX, RELIEF_SHADOW, rack, solid } from './indoorFloorRelief.js'
import { STAGE_CONFIGS, getStageBounds } from './stageConfig.js'
import { getPlayerMovementBounds } from './playerMovementBounds.js'
import { moveEnemyWithObstacleSlideInto } from './enemySimulation.js'
import { createFloorDecalMaterial, createFloorZoneMaterial } from '../components/IndoorFloorArt.jsx'
import { FLASK_ZONE_POOL_Y } from '../components/Weapons/Flask.jsx'
import { STAGE3_COURT_DECAL_Y } from '../components/ClassroomFloor.jsx'

const STAGES = ['stage1', 'stage2', 'stage3', 'stage4', 'stage5']
// 걸어 다니는 자리 = 맵 경계 안 전부. 로사리는 더 안쪽에서 멈추지만 좀비 몸은 벽선까지 닿는다.
// 소품 콜라이더 안쪽도 빼 주지 않는다(더 엄격한 쪽). 감싸는 사각형으로 보므로 걸치기만 해도 걸린다.
const EPS = 1e-4
const reachesWalkable = ({ halfX, halfZ }, xs, zs) => Math.min(...xs) < halfX - EPS && Math.max(...xs) > -halfX + EPS
  && Math.min(...zs) < halfZ - EPS && Math.max(...zs) > -halfZ + EPS
const tallInside = (bounds, polygons) => polygons.filter(({ pts, rise = 0 }) => rise > FLAT_RISE_MAX && reachesWalkable(bounds, pts.map(([x]) => x), pts.map(([, z]) => z)))
const floorOf = (stageId) => ({ width: getStageBounds(stageId).halfX * 2, depth: getStageBounds(stageId).halfZ * 2 })

describe('indoor floor art (Stages 1 to 5)', () => {
  it('exists for the five indoor stages only', () => {
    for (const stageId of STAGES) expect(getIndoorFloorLayout(stageId).zones.length).toBeGreaterThan(5)
    for (const stageId of ['stage6', 'stage7', 'stage8', undefined]) expect(buildIndoorFloorArt(stageId, { width: 1, depth: 1 })).toBeNull()
  })

  it('stays two small flat meshes that face up, under the flask puddle and the boss warnings', () => {
    for (const stageId of STAGES) {
      const art = buildIndoorFloorArt(stageId, floorOf(stageId))
      const meshes = [art.zones, art.decals, art.tiles, art.prints].filter(Boolean)
      // 타일 도서관(2026-12-23)을 쓰는 스테이지는 타일마다 몸통+무늬 4삼각형. 드로우콜은 2개, 타일이 있으면 4개다.
      expect(meshes.reduce((sum, g) => sum + g.index.count / 3, 0)).toBeLessThan(6500)
      for (const geometry of meshes) {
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

  it('measures the walkable area from the movement code: zombies reach the wall line, Rosari stops inside it', () => {
    for (const stageId of STAGES) {
      const { halfX, halfZ } = getStageBounds(stageId)
      const out = { x: 0, z: 0, blocked: 0 }
      moveEnemyWithObstacleSlideInto(out, 0, 0, 999, 999, 1, 0.2, [], 0, halfX, halfZ)
      expect(out.x + 0.2).toBeCloseTo(halfX)
      expect(out.z + 0.2).toBeCloseTo(halfZ)
      const player = getPlayerMovementBounds(stageId)
      expect(Math.max(-player.minX, player.maxX)).toBeLessThan(halfX)
      expect(Math.max(-player.minZ, player.maxZ)).toBeLessThan(halfZ)
    }
  })

  it('keeps everything that is, or looks, taller than 0.1 unit out of the walkable area', () => {
    for (const stageId of STAGES) {
      const bounds = getStageBounds(stageId)
      const art = buildIndoorFloorArt(stageId, floorOf(stageId))
      for (const geometry of [art.zones, art.decals, art.tiles, art.prints].filter(Boolean)) {
        const p = geometry.attributes.position
        for (let i = 0; i < p.count; i += 1) {
          if (p.getY(i) > FLAT_RISE_MAX) expect(reachesWalkable(bounds, [p.getX(i)], [p.getZ(i)]), `${stageId} vertex ${i}`).toBe(false)
        }
        geometry.dispose()
      }
      // 이 그림은 전부 바닥 높이에 그려지므로 정점 y만으로는 "서 보이는" 물건을 못 잡는다. 그린 높이(rise)를 검사한다.
      const polygons = getIndoorFloorLayout(stageId).decals.filter((item) => !Array.isArray(item))
      expect(tallInside(bounds, polygons).map(({ pts }) => pts[0]), stageId).toEqual([])
      // 그림자를 그리면 높이가 있다는 뜻이다. 높이를 적지 않은 그림자는 검사를 빠져나간다.
      expect(polygons.filter(({ tint, rise }) => tint === RELIEF_SHADOW && !(rise > 0)), stageId).toEqual([])
    }
  })

  it('catches a painted box or shelf that stands in the room, even when only its top reaches in', () => {
    const bounds = getStageBounds('stage1')
    expect(tallInside(bounds, solid(0, 0, 1, 1, 0.4, 0, '#C0A080')).length).toBeGreaterThan(0)
    expect(tallInside(bounds, rack(0, bounds.halfZ + 0.4, 1.7, '#B5804E', [])).length).toBeGreaterThan(0)
    expect(tallInside(bounds, rack(bounds.halfX + 1, 0, 1.7, '#B5804E', []))).toEqual([])
  })

  it('paints no blue floor: the basic zombie wears royal blue and the Stage 5 call lane is the only blue ground sign', () => {
    const hsl = {}
    for (const stageId of STAGES) {
      const { zones, decals } = getIndoorFloorLayout(stageId)
      const tints = [...zones.flatMap((z) => [z.tint, z.tint2, ...floorTileZoneColors(z)]), ...decals.map((d) => (Array.isArray(d) ? d[4] : d.tint))].filter(Boolean)
      for (const tint of tints) {
        new THREE.Color(tint).getHSL(hsl, THREE.SRGBColorSpace)
        expect(hsl.s > 0.12 && hsl.h > 0.5 && hsl.h < 0.75, `${stageId} ${tint}`).toBe(false)
      }
    }
  })

  it('lists the tile atlas in the entry files of exactly the stages whose floor uses it', () => {
    for (const stageId of STAGES) {
      const uses = getIndoorFloorLayout(stageId).zones.some(isFloorTileZone)
      expect(STAGE_CONFIGS[stageId].entryAssets.textures.includes(FLOOR_TILE_ATLAS_URL), stageId).toBe(uses)
    }
  })

  it('draws painted boxes with a top moved north by their height, a south face and a shadow', () => {
    const [shadow, ...faces] = solid(0, 0, 2, 1, 0.3, 0, '#C0A080')
    const top = faces.at(-1)
    expect(Math.max(...shadow.pts.map(([x]) => x))).toBeGreaterThan(1)
    expect(faces).toHaveLength(2)
    expect(top.pts.map(([, z]) => z)).toEqual([-0.8, -0.8, 0.2, 0.2])
    expect(Math.max(...faces[0].pts.map(([, z]) => z))).toBeCloseTo(0.5)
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
