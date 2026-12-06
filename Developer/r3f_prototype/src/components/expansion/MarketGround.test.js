// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { createMarketGround, disposeMarketGround, MARKET_GROUND_DETAILS_RENDER_ORDER } from './marketGround.js'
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

  it('draws the coplanar details after every other ground piece without writing depth', () => {
    expect(details).toBeTruthy()
    expect(details.material.depthWrite).toBe(false)
    expect(details.material.depthTest).toBe(true)
    expect(details.renderOrder).toBe(MARKET_GROUND_DETAILS_RENDER_ORDER)
    for (const m of meshes) {
      if (m === details) continue
      expect(m.material.depthWrite, m.name).toBe(true)
      expect(m.renderOrder, m.name).toBeLessThan(details.renderOrder)
    }
  })

  it('keeps the details above every other ground piece', () => {
    const top = (m) => m.geometry.attributes.position.array[1]
    for (const m of meshes) if (m !== details) expect(top(details) - top(m), m.name).toBeGreaterThanOrEqual(0.006)
  })

  it('disposes', () => { disposeMarketGround(ground) })
})
