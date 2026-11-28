import { describe, expect, it } from 'vitest'
import { PLAYER_MESH_DETAIL_GROUPS, resolvePlayerMeshGarmentColor, resolvePlayerMeshOutfitDetails } from './playerMeshOutfits.js'
import { getRosariOutfitAccessoryColor, resolveRosariOutfit } from './rosariOutfits.js'

// The block player is also the title-screen player, so it must wear the same outfit cues the
// room shows (Terry 2026-11-29): same palette, same detail ids, colors from rosariOutfits.js.
const STAGE_OUTFITS = ['raincoat', 'gym', 'apron', 'grad', 'prefect', 'sportsDay']
const allDetails = (id) => PLAYER_MESH_DETAIL_GROUPS.flatMap((group) => resolvePlayerMeshOutfitDetails(id, group))

describe('block player (title) outfit details', () => {
  it('default, 동복 and unknown ids add no detail blocks', () => {
    for (const id of ['default', 'winter', 'nope', undefined]) expect(allDetails(id), String(id)).toEqual([])
  })

  it.each(STAGE_OUTFITS)('%s: detail blocks are room details with room colors, within the 100-triangle budget', (id) => {
    const details = allDetails(id)
    expect(details.length).toBeGreaterThan(0)
    for (const detail of details) {
      expect(resolveRosariOutfit(id).accessories, detail.detail).toContain(detail.detail)
      expect(detail.color, detail.detail).toBe(parseInt(getRosariOutfitAccessoryColor(detail.detail).slice(1), 16))
      expect(detail.size.every((v) => v > 0), detail.detail).toBe(true)
    }
    // plain boxes: 12 triangles each
    expect(details.length * 12).toBeLessThanOrEqual(100)
  })

  it('keeps each cue on the part that carries it', () => {
    const groupsOf = (id, detail) => [...new Set(allDetails(id).filter((d) => d.detail === detail).map((d) => d.group))]
    expect(groupsOf('raincoat', 'hood')).toEqual(['head'])
    expect(groupsOf('raincoat', 'umbrellaCanopy')).toEqual(['slvR'])
    expect(groupsOf('gym', 'gymStripeSleeveLeft')).toEqual(['slvL'])
    expect(groupsOf('gym', 'gymStripeSleeveRight')).toEqual(['slvR'])
    expect(groupsOf('apron', 'headScarf')).toEqual(['head'])
    expect(groupsOf('apron', 'ladleBowl')).toEqual(['slvR'])
    expect(groupsOf('grad', 'capBoard')).toEqual(['head'])
    expect(groupsOf('grad', 'diplomaScroll')).toEqual(['slvR'])
    expect(groupsOf('prefect', 'prefectArmband')).toEqual(['slvL'])
    expect(groupsOf('sportsDay', 'headband')).toEqual(['head'])
  })

  it('recolors garments from the shared palette', () => {
    expect(resolvePlayerMeshGarmentColor('blazer', 0x123456, 'raincoat')).toBe(0xc9a227)
    expect(resolvePlayerMeshGarmentColor('blazer', 0x123456, 'prefect')).toBe(0x1f2a4d)
    expect(resolvePlayerMeshGarmentColor('legwear', 0x123456, 'gym')).toBe(0x1b3f8c)
    expect(resolvePlayerMeshGarmentColor('blazer', 0x123456, 'default')).toBe(0x123456)
  })
})
