import { describe, expect, it } from 'vitest'
import { PLAYER_MESH_DETAIL_GROUPS, resolvePlayerMeshGarmentColor, resolvePlayerMeshOutfitDetails } from './playerMeshOutfits.js'
import { getRosariOutfitAccessoryColor, resolveRosariOutfit } from './rosariOutfits.js'

// The block player is also the title-screen player, so it must wear the same outfit cues the
// room shows (Terry 2026-11-29): same palette, same detail ids, colors from rosariOutfits.js.
const STAGE_OUTFITS = ['raincoat', 'gym', 'apron', 'grad', 'prefect', 'sportsDay', 'labcoat', 'pajama', 'santa', 'kendo', 'baseball', 'marchingBand', 'library']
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
    expect(groupsOf('santa', 'santaHat')).toEqual(['head'])
    expect(groupsOf('santa', 'santaPompom')).toEqual(['head'])
    expect(groupsOf('santa', 'santaSack')).toEqual(['body'])
    expect(groupsOf('labcoat', 'labcoatGoggles')).toEqual(['head'])
    expect(groupsOf('labcoat', 'labcoatGoggleStrap')).toEqual(['head'])
    expect(groupsOf('labcoat', 'labcoatFlask')).toEqual(['slvR'])
    expect(groupsOf('pajama', 'pajamaBearEars')).toEqual(['head'])
    expect(groupsOf('pajama', 'pajamaPillow')).toEqual(['slvL'])
    expect(groupsOf('kendo', 'kendoShinai')).toEqual(['slvR'])
    expect(groupsOf('baseball', 'baseballCapCrown')).toEqual(['head'])
    expect(groupsOf('baseball', 'baseballGlove')).toEqual(['slvL'])
    expect(groupsOf('marchingBand', 'bandShako')).toEqual(['head'])
    expect(groupsOf('marchingBand', 'bandDrum')).toEqual(['body'])
    // Terry 2026-12-03: the drum is ≥1.4× the first one (0.4 wide) and sits on the chest — above the
    // waist band (y ≤ 0.165), below the chin (head bottom y 0.76), in front of the straps (z ≤ 0.35).
    const drum = allDetails('marchingBand').find((d) => d.detail === 'bandDrum')
    expect(drum.size[0]).toBeGreaterThanOrEqual(0.4 * 1.4)
    expect(drum.position[1] - drum.size[1] / 2).toBeGreaterThan(0.165)
    expect(drum.position[1] + drum.size[1] / 2).toBeLessThan(0.76)
    expect(drum.position[2] - drum.size[2] / 2).toBeGreaterThan(0.35)
    expect(groupsOf('library', 'libraryGlasses')).toEqual(['head'])
    expect(groupsOf('library', 'libraryBook')).toEqual(['slvR'])
  })

  // Head-prop hair clipping on the block player. Head-space hair blocks (PlayerMesh.jsx: the hair
  // groups sit at head.baseY + offset and bob with the head): hair top 0.98 × 0.34 × 0.82 at y 0.48,
  // hair clip 0.25 × 0.16 × 0.2 at (0.34, 0.6, 0.28). A head cover that reaches across the crown
  // (its footprint holds the head axis) and overlaps a hair block's height by more than 0.02 must
  // enclose that block in x and z, or the pink hair pokes out through it. (졸업's cap crown sits on
  // the hair top and is left out: it predates this check.)
  const HAIR_BLOCKS = [['hairTop', [0.98, 0.34, 0.82], [0, 0.48, 0]], ['hairClip', [0.25, 0.16, 0.2], [0.34, 0.6, 0.28]]]
  const bounds = (size, position) => ({ min: position.map((p, i) => p - size[i] / 2), max: position.map((p, i) => p + size[i] / 2) })
  it.each(['raincoat', 'apron', 'sportsDay', 'labcoat', 'pajama', 'santa', 'baseball', 'marchingBand'])('%s head covers enclose the block hair they cross', (id) => {
    let checked = 0
    for (const detail of resolvePlayerMeshOutfitDetails(id, 'head')) {
      if (detail.rotation.some((r) => r !== 0)) continue // tipped pieces (lenses, hat tip) sit outside the hair
      const d = bounds(detail.size, detail.position)
      const crossesCrown = d.min[0] < 0 && d.max[0] > 0 && d.min[2] < 0 && d.max[2] > 0
      if (!crossesCrown) continue
      for (const [name, size, position] of HAIR_BLOCKS) {
        const h = bounds(size, position)
        const overlapY = Math.min(d.max[1], h.max[1]) - Math.max(d.min[1], h.min[1])
        if (overlapY <= 0.02) continue
        checked += 1
        expect(d.min[0], `${id} ${detail.detail} vs ${name} (−x)`).toBeLessThan(h.min[0])
        expect(d.max[0], `${id} ${detail.detail} vs ${name} (+x)`).toBeGreaterThan(h.max[0])
        expect(d.min[2], `${id} ${detail.detail} vs ${name} (−z)`).toBeLessThan(h.min[2])
        expect(d.max[2], `${id} ${detail.detail} vs ${name} (+z)`).toBeGreaterThan(h.max[2])
      }
    }
    if (id !== 'sportsDay') expect(checked, id).toBeGreaterThan(0) // the hachimaki sits below the hair top
  })

  it('recolors garments from the shared palette', () => {
    expect(resolvePlayerMeshGarmentColor('blazer', 0x123456, 'raincoat')).toBe(0xc9a227)
    expect(resolvePlayerMeshGarmentColor('blazer', 0x123456, 'prefect')).toBe(0x1f2a4d)
    expect(resolvePlayerMeshGarmentColor('legwear', 0x123456, 'gym')).toBe(0x1b3f8c)
    expect(resolvePlayerMeshGarmentColor('blazer', 0x123456, 'default')).toBe(0x123456)
  })
})
