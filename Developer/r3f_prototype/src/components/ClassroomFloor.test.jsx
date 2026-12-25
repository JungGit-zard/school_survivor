import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  FLOOR_TILE,
  STAGE1_FLOOR_DEPTH,
  STAGE1_FLOOR_WIDTH,
  STAGE_FLOOR_TILES,
  STAGE2_CORRIDOR_END,
  STAGE2_CORRIDOR_LANES,
  STAGE3_ARENA,
  STAGE4_TILE_AREA_SCALE,
  STAGE4_TILE_LINEAR_SCALE,
  STAGE4_TILES_PER_TEXTURE,
  STAGE4_TILE_REPEAT_X,
  STAGE4_TILE_REPEAT_Z,
  STAGE4_TILE_WORLD_SIZE,
  getStageFloorOcclusion,
} from './ClassroomFloor.jsx'
import { getStageBounds } from '../lib/stageConfig.js'
import { getPlayerMovementBounds } from '../lib/playerMovementBounds.js'
import { GAME_CAMERA_BACK, GAME_CAMERA_HEIGHT } from '../lib/gameCameraFraming.js'
import { STAGE_FLOOR_OCCLUSION, stageFloorOcclusionAt } from '../lib/stageFloorLightBake.js'
import { getStageObjectPlacements } from './StageObjects/stageObjectPlacements.js'

describe('ClassroomFloor tiling', () => {
  it('uses the stage01 tile asset as the repeating floor pattern', () => {
    expect(typeof FLOOR_TILE.src).toBe('string')
    expect(FLOOR_TILE.src.length).toBeGreaterThan(0)
    expect(FLOOR_TILE.src).toMatch(/tile_stage01/)
  })

  it('uses a dedicated corridor tile and end-wall asset for Stage 2', () => {
    expect(STAGE_FLOOR_TILES.stage1).toBeUndefined() // 교실 마루는 절차적 표면(classroomPlanks)
    expect(STAGE_FLOOR_TILES.stage2.src).toMatch(/tile_stage02_corridor/)
    expect(STAGE_FLOOR_TILES.stage2.repeat).toBe(70)
    expect(STAGE2_CORRIDOR_END.src).toMatch(/stage02_corridor_end_wall/)
    expect(STAGE2_CORRIDOR_END.displayWidth).toBeCloseTo(STAGE2_CORRIDOR_END.width * 2 / 5)
    expect(STAGE2_CORRIDOR_END.displayHeight).toBeCloseTo(STAGE2_CORRIDOR_END.height * 2 / 5)
    expect(STAGE2_CORRIDOR_END.repeatX).toBe(5)
    expect(STAGE2_CORRIDOR_END.positionZ + STAGE2_CORRIDOR_END.displayHeight / 2)
      .toBeCloseTo(STAGE2_CORRIDOR_END.bottomZ)
    expect(STAGE2_CORRIDOR_END.bottomZ).toBeLessThan(-getStageBounds('stage2').halfZ)
  })

  it('uses one 4 x 4 mint and white ceramic source across the exact Stage 4 combat bounds', () => {
    const { halfX, halfZ } = getStageBounds('stage4')

    expect(STAGE_FLOOR_TILES.stage4.src).toMatch(/tile_stage04_white_ceramic_mint\.webp/)
    expect(STAGE_FLOOR_TILES.stage4.src).not.toMatch(/tile_stage04_cafeteria/)
    expect(STAGE_FLOOR_TILES.stage4.floorWidth).toBe(halfX * 2)
    expect(STAGE_FLOOR_TILES.stage4.floorDepth).toBe(halfZ * 2)
    expect(STAGE_FLOOR_TILES.stage4.floorWidth).toBe(18.72)
    expect(STAGE_FLOOR_TILES.stage4.floorDepth).toBe(32)
    expect(STAGE4_TILE_LINEAR_SCALE).toBeCloseTo(1 / 3)
    expect(STAGE4_TILE_AREA_SCALE).toBeCloseTo(1 / 9)
    expect(STAGE4_TILE_WORLD_SIZE).toBeCloseTo(0.8)
    expect(STAGE4_TILE_REPEAT_X).toBeCloseTo(23.4)
    expect(STAGE4_TILE_REPEAT_Z).toBeCloseTo(40)
    // 2026-12-18: one texture now holds 4 x 4 checker tiles; the 0.8-unit tile on screen is unchanged.
    expect(STAGE4_TILES_PER_TEXTURE).toBe(4)
    expect(STAGE_FLOOR_TILES.stage4.repeatX * STAGE4_TILES_PER_TEXTURE).toBeCloseTo(STAGE4_TILE_REPEAT_X)
    expect(STAGE_FLOOR_TILES.stage4.repeatZ * STAGE4_TILES_PER_TEXTURE).toBeCloseTo(STAGE4_TILE_REPEAT_Z)
    expect(STAGE_FLOOR_TILES.stage4.floorWidth / STAGE_FLOOR_TILES.stage4.repeatX)
      .toBeCloseTo(STAGE_FLOOR_TILES.stage4.floorDepth / STAGE_FLOOR_TILES.stage4.repeatZ)
    expect(STAGE4_TILE_WORLD_SIZE ** 2)
      .toBeCloseTo((2.4 ** 2) * STAGE4_TILE_AREA_SCALE)
    expect(STAGE_FLOOR_TILES.stage4.repeat).toBeUndefined()
  })

  it('keeps Stages 1 to 3 floor dimensions and tile frequencies unchanged', () => {
    expect(FLOOR_TILE.floorWidth).toBe(20)
    expect(FLOOR_TILE.floorDepth).toBe(28.8)
    expect(STAGE_FLOOR_TILES.stage2.repeat).toBe(70)
    expect(STAGE3_ARENA.woodRepeat).toBe(25)
  })

  it('keeps the gym wall on the camera side too low to hide Rosari at the bottom edge', () => {
    const gap = getStageBounds('stage3').halfZ - STAGE3_ARENA.wallThickness / 2 - getPlayerMovementBounds('stage3').maxZ
    expect(STAGE3_ARENA.frontWallHeight - gap * (GAME_CAMERA_HEIGHT / GAME_CAMERA_BACK)).toBeLessThanOrEqual(0.05)
  })

  it('limits Stage 1 visual floor to its exact combat bounds with the existing tile density', () => {
    const { halfX, halfZ } = getStageBounds('stage1')

    expect(STAGE1_FLOOR_WIDTH).toBe(halfX * 2)
    expect(STAGE1_FLOOR_DEPTH).toBe(halfZ * 2)
    expect(FLOOR_TILE.floorWidth).toBe(20)
    expect(FLOOR_TILE.floorDepth).toBe(28.8)
    expect(FLOOR_TILE.floorWidth).not.toBe(200)
    expect(FLOOR_TILE.floorDepth).not.toBe(200)
    expect(FLOOR_TILE.floorWidth / FLOOR_TILE.repeatX).toBeCloseTo(6.9)
    expect(FLOOR_TILE.floorDepth / FLOOR_TILE.repeatZ).toBeCloseTo(6.9)
  })

  it('keeps the existing 200 by 200 floor contract for Stage 2 only', () => {
    expect(STAGE_FLOOR_TILES.stage2.floorSize).toBe(200)
    expect(STAGE_FLOOR_TILES.stage4.floorSize).toBeUndefined()
  })

  it('does not draw blue Stage 2 lane divider lines', () => {
    expect(STAGE2_CORRIDOR_LANES.centerLineColor).toBeUndefined()
  })

  it('uses one cached tile source on one floor mesh and changes only UV repeat, not draw or memory cost', () => {
    const source = readFileSync(new URL('./ClassroomFloor.jsx', import.meta.url), 'utf8')
    expect(source).toContain('useLoader(THREE.TextureLoader, floorTile.src)')
    expect(source).toContain("import stage4TileUrl from '../assets/background_floor/tile_stage04_white_ceramic_mint.webp'")
    expect(source).toContain('tex.repeat.set(tile.userData.floorRepeatX, tile.userData.floorRepeatZ)')
    expect(source).toContain('tex.anisotropy = FLOOR_TEXTURE_ANISOTROPY')
    expect(source).toContain('export const FLOOR_TEXTURE_ANISOTROPY = 4')
    expect(source).toContain('tex.generateMipmaps = true')
    expect(source).toContain('tex.minFilter = THREE.LinearMipmapLinearFilter')
    expect(source).toContain('tex.magFilter = THREE.LinearFilter')
    expect(source).toContain('useMemo(() => buildRepeatingTexture(texture), [texture])')
    // 색 구역 lightMap은 텍스처 슬롯 하나만 더 쓰고 런타임 광원은 늘리지 않는다.
    // 2026-12-05: the material colour carries the tile's optional tint (white = unchanged; stage4 = sRGB 0.8).
    // 2026-12-21: unlit baked-shade floor (lib/stageFloorLightBake.js createUnlitFloorMaterial), same lightMap props.
    expect(source).toContain('createUnlitFloorMaterial({ map: floorTex, color: floorTileTintColor(floorTile), ...stageFloorLightMapProps(lightBake) }, { stageId, grade })')
    expect(source).toContain('useEffect(() => () => floorMat.dispose(), [floorMat])')
    expect(source).toContain('<FloorPlane\n      material={floorMat}')
    expect(source).toContain('useLoader(THREE.TextureLoader, STAGE2_CORRIDOR_END.src)')
    expect(source).not.toContain('new THREE.TextureLoader()')
    expect(source).not.toContain('Array.from({ length: floorTile.repeat')
  })

  it('keeps the optimized Stage 4 ceramic source as WebP only in the project asset tree', () => {
    const webp = join(process.cwd(), 'src/assets/background_floor/tile_stage04_white_ceramic_mint.webp')
    const png = join(process.cwd(), 'src/assets/background_floor/tile_stage04_white_ceramic.png')

    expect(existsSync(webp)).toBe(true)
    expect(existsSync(png)).toBe(false)
    expect(STAGE_FLOOR_TILES.stage4.src).toMatch(/tile_stage04_white_ceramic_mint\.webp/)
  })

  it('bakes prop ground occlusion and the edge band into the Stage 4 floor only', () => {
    for (const stageId of ['stage1', 'stage2', 'stage3']) expect(getStageFloorOcclusion(stageId)).toBeNull()

    const occlusion = getStageFloorOcclusion('stage4')
    const { halfX, halfZ } = getStageBounds('stage4')
    expect(occlusion.halfX).toBe(halfX)
    expect(occlusion.halfZ).toBe(halfZ)
    // 막힌 가구만 음영을 받는다. 통과형 바닥 잡동사니와 가마솥 OBB는 박스 목록에 없다.
    expect(occlusion.boxes.length).toBeGreaterThan(0)
    expect(occlusion.boxes.some(({ type }) => type === 'kitchenClutter' || type === 'pressureCauldron')).toBe(false)
    expect(occlusion.circles).toHaveLength(1)

    const cookLine = getStageObjectPlacements('stage4').find(({ type }) => type === 'kitchenCookLine')
    expect(stageFloorOcclusionAt(occlusion, cookLine.position[0], cookLine.position[2]))
      .toBeCloseTo(1 - STAGE_FLOOR_OCCLUSION.strength)
    expect(stageFloorOcclusionAt(occlusion, 0, halfZ)).toBeLessThan(1)
  })

  it('never draws a ring at the 3.2-unit cauldron warning radius on the Stage 4 floor', () => {
    const occlusion = getStageFloorOcclusion('stage4')
    const [cauldron] = occlusion.circles
    expect(cauldron.radius + STAGE_FLOOR_OCCLUSION.falloff).toBeLessThan(3.2)
    const solo = { ...occlusion, boxes: [] }
    for (let i = 0; i < 64; i += 1) {
      const angle = (i / 64) * Math.PI * 2
      expect(stageFloorOcclusionAt(solo, cauldron.x + 3.2 * Math.cos(angle), cauldron.z + 3.2 * Math.sin(angle))).toBe(1)
    }
  })

  it('re-bakes the Stage 4·5 floor occlusion when Studio prop placements change', () => {
    const source = readFileSync(new URL('./ClassroomFloor.jsx', import.meta.url), 'utf8')
    expect(source).toContain('const placementsVersion = useStagePropPlacementsVersion()')
    expect(source).toContain('const occlusionVersion = isSolidPropStage(stageId) ? placementsVersion : 0')
    // Placement events are global; only a changed stage4/stage5 occlusion input re-bakes.
    expect(source).toContain('JSON.stringify(getStageFloorOcclusion(stageId)), [stageId, occlusionVersion]')
    expect(source).toContain('occlusion: JSON.parse(occlusionKey)')
    expect(source).toContain('[stageId, floorPlaneWidth, floorPlaneDepth, occlusionKey]')
  })
})
