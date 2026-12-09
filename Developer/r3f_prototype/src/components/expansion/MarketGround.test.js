// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createMarketGround, disposeMarketGround, MARKET_GROUND_DETAILS_RENDER_ORDER, MARKET_GROUND_TILES_RENDER_ORDER } from './marketGround.js'
import { EXPANSION_STAGES } from '../../lib/expansionContent.js'
import { getStageBounds } from '../../lib/stageConfig.js'

vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '', fillRect() {} })

// Floor flicker (Terry 2026-12-06 「바닥이 깜빡거린다」): the details mesh holds overlapping paints at one height. With depth
// writes on they z-fought each other and flipped on any sub-pixel camera move. It must draw after the other ground
// pieces and never write depth, so later paints cover earlier ones by build order.
describe('Stage 8 market ground details layering', () => {
  const { halfX, halfZ } = getStageBounds('stage8')
  const ground = createMarketGround({ halfX, halfZ, obstacles: EXPANSION_STAGES.stage8?.layout?.obstacles ?? [] })
  const meshes = ground.children.filter((m) => m.isMesh)
  const details = meshes.find((m) => m.name === 'market-ground-details')
  const tiles = meshes.find((m) => m.name === 'market-ground-stall-tiles')

  it('draws the coplanar details after every other ground piece without writing depth', () => {
    expect(details).toBeTruthy()
    expect(details.material.depthWrite).toBe(false)
    expect(details.material.depthTest).toBe(true)
    expect(details.renderOrder).toBe(MARKET_GROUND_DETAILS_RENDER_ORDER)
    for (const m of meshes) {
      if (m === details || m === tiles) continue
      expect(m.material.depthWrite, m.name).toBe(true)
      expect(m.renderOrder, m.name).toBeLessThan(tiles.renderOrder)
    }
  })

  // 2026-12-09 layout A2: each stall stands on its own tile laid at the stall's angle; paired stalls' tiles overlap at the seams,
  // so the tiles also draw after the base ground without writing depth (no z-fight), and before the details.
  it('draws the turned stall tiles after the base ground and before the details, without writing depth', () => {
    expect(tiles).toBeTruthy()
    expect(tiles.renderOrder).toBe(MARKET_GROUND_TILES_RENDER_ORDER)
    expect(tiles.renderOrder).toBeLessThan(details.renderOrder)
    expect(tiles.material.depthWrite).toBe(false)
    expect(tiles.material.depthTest).toBe(true)
    // stall-local UVs: the tile joints turn with the stall (the uv of a tile corner is not its world x / tile size)
    const stalls = (EXPANSION_STAGES.stage8?.layout?.obstacles ?? []).filter((o) => /^exp_s8_stall_/.test(o.id))
    expect(tiles.geometry.attributes.position.count).toBe(stalls.length * 4)
  })

  it('the red-brick street path is a textured ribbon from the north gate to past the south gate', () => {
    const path = ground.children.find((m) => m.name === 'market-ground-aisle-paving')
    expect(path.material.map).toBeTruthy()
    const pts = ground.userData.streetPath
    expect(pts[0].z).toBeLessThan(-halfZ)
    expect(pts[pts.length - 1].z).toBeGreaterThan(halfZ)
    // it swings both ways (an S, not a straight lane)
    expect(Math.min(...pts.map((p) => p.x))).toBeLessThan(-1.2)
    expect(Math.max(...pts.map((p) => p.x))).toBeGreaterThan(1.2)
  })

  it('keeps the details above every other ground piece', () => {
    const top = (m) => m.geometry.attributes.position.array[1]
    for (const m of meshes) if (m !== details) expect(top(details) - top(m), m.name).toBeGreaterThanOrEqual(0.006)
  })

  it('disposes', () => { disposeMarketGround(ground) })
})
