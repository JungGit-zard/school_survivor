// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { BACKGROUND_OUTLINE_SCALE, ROSARI_OUTLINE_WORLD, backgroundOutline } from './backgroundOutline.js'
import { PLAYER_OUTLINE_THICKNESS } from './playerV9Outline.js'
import { PLAYER_ROSARI_SCALE } from '../components/PlayerRosariModel.jsx'
import { createStallBuilder, buildVendorParts } from '../components/expansion/bungeoppangStallModel.js'
import { createPropBuilder } from '../components/expansion/schoolyardProps.js'
import { SCHOOLYARD_DRESSING_OUTLINE } from '../components/expansion/schoolyardDressing.js'
import { BACKGROUND_PROP_OUTLINE_PADDING, STAGE_PROP_MAX_PLACEMENT_SCALE, getPropOutlineScale } from '../components/StageObjects/propRendering.js'
import { KAYKIT_BACKGROUND_OUTLINE_THICKNESS, KAYKIT_MAX_PLACEMENT_SCALE, KAYKIT_OUTLINE_THICKNESS } from './kaykitFurniture.js'

beforeAll(() => vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ fillStyle: '', fillRect() {} }))

// Terry 12-10: background outlines 30% thinner and never wider on screen than Rosari's line.
const outlineSize = (group) => {
  const hull = group.children.find((m) => /-outline$/.test(m.name))
  hull.geometry.computeBoundingBox()
  return hull.geometry.boundingBox
}

describe('backgroundOutline (Terry 12-10)', () => {
  it("measures Rosari's gameplay line in world units", () => {
    expect(ROSARI_OUTLINE_WORLD).toBeCloseTo(PLAYER_OUTLINE_THICKNESS * PLAYER_ROSARI_SCALE * 0.9, 12)
    expect(ROSARI_OUTLINE_WORLD).toBeCloseTo(0.024 * (0.89244 / 3.14358) * 0.9, 6)
  })

  it('is 0.7x the old width and never wider than Rosari', () => {
    expect(BACKGROUND_OUTLINE_SCALE).toBe(0.7)
    expect(backgroundOutline(0.005)).toBeCloseTo(0.0035, 12)
    expect(backgroundOutline(0.03)).toBeLessThanOrEqual(ROSARI_OUTLINE_WORLD)
    expect(backgroundOutline(0.03)).toBeCloseTo(ROSARI_OUTLINE_WORLD, 12)
    for (const t of [0.001, 0.01, 0.02, 0.0225, 0.045, 0.06, 0.1]) expect(backgroundOutline(t)).toBeLessThanOrEqual(Math.min(0.7 * t, ROSARI_OUTLINE_WORLD) + 1e-12)
  })

  it('caps in local units under a placement scale', () => {
    expect(backgroundOutline(0.03, 2)).toBeCloseTo(ROSARI_OUTLINE_WORLD / 2, 12)
    expect(backgroundOutline(0.03, 0.4) * 0.4).toBeCloseTo(ROSARI_OUTLINE_WORLD, 12)
    expect(backgroundOutline(0.001, 0.4)).toBeCloseTo(0.0007, 12)
    expect(backgroundOutline(0.03, 0)).toBeCloseTo(ROSARI_OUTLINE_WORLD, 12)
  })

  it('stall builder: background hulls are capped, the vendor (character) keeps the old 0.03', () => {
    const b = createStallBuilder()
    b.box([1, 1, 1], [0, 0, 0], '#ffffff')
    const box = outlineSize(b.build('bg'))
    expect((box.max.x - box.min.x - 1) / 2).toBeCloseTo(ROSARI_OUTLINE_WORLD, 6)

    const c = createStallBuilder({ character: true })
    c.box([1, 1, 1], [0, 0, 0], '#ffffff')
    const cbox = outlineSize(c.build('character'))
    expect((cbox.max.x - cbox.min.x - 1) / 2).toBeCloseTo(0.03, 6)
    expect(c.outlineWidth(0.02)).toBe(0.02)
    expect(b.outlineWidth(0.02)).toBeCloseTo(ROSARI_OUTLINE_WORLD, 12)

    const vendor = buildVendorParts()
    expect(vendor).toBeTruthy()
  })

  it('prop builder and dressing packs use the background width', () => {
    const b = createPropBuilder()
    b.box([1, 1, 1], [0, 0, 0], '#ffffff')
    const box = outlineSize(b.build('bg'))
    expect((box.max.x - box.min.x - 1) / 2).toBeLessThanOrEqual(ROSARI_OUTLINE_WORLD + 1e-9)
    expect(SCHOOLYARD_DRESSING_OUTLINE).toBeLessThanOrEqual(ROSARI_OUTLINE_WORLD)
  })

  it('stage furniture: background padding stays under the cap at the biggest placement scale; the default keeps 0.045', () => {
    expect((BACKGROUND_PROP_OUTLINE_PADDING / 2) * STAGE_PROP_MAX_PLACEMENT_SCALE).toBeLessThanOrEqual(ROSARI_OUTLINE_WORLD + 1e-12)
    expect(getPropOutlineScale(1)).toBeCloseTo(1.045, 12)
    expect(KAYKIT_OUTLINE_THICKNESS).toBe(0.0225)
    expect(KAYKIT_BACKGROUND_OUTLINE_THICKNESS * KAYKIT_MAX_PLACEMENT_SCALE).toBeLessThanOrEqual(ROSARI_OUTLINE_WORLD + 1e-12)
  })
})
