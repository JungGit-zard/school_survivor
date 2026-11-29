import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { CHRISTMAS_DECOR_COLORS, CHRISTMAS_STAR_RADIUS, CHRISTMAS_TREE_TOP_Y, getChristmasDecorGeometries } from './ChristmasDecor.jsx'

describe('Christmas decor geometry (shared by title and stages)', () => {
  it('builds three merged parts (tree+gifts, star, snowman), each one toon body + one outline hull', () => {
    const geos = getChristmasDecorGeometries()
    expect(Object.keys(geos)).toEqual(['treeAndGifts', 'star', 'snowman'])
    for (const part of Object.values(geos)) {
      expect(part.body).toBeInstanceOf(THREE.BufferGeometry)
      expect(part.outline).toBeInstanceOf(THREE.BufferGeometry)
      expect(part.body.getAttribute('color').itemSize).toBe(3)
      expect(part.body.getAttribute('aGlow').itemSize).toBe(1)
      expect(part.body.getAttribute('position').count).toBe(part.body.getAttribute('aGlow').count)
      expect(part.outline.getAttribute('normal')).toBeUndefined()
    }
    // 같은 캐시를 다시 준다(타이틀↔스테이지가 공유).
    expect(getChristmasDecorGeometries()).toBe(geos)
  })

  it('makes the star big, bright gold and on top of the tree', () => {
    const { star, treeAndGifts } = getChristmasDecorGeometries()
    star.body.computeBoundingBox()
    const size = new THREE.Vector3()
    star.body.boundingBox.getSize(size)
    expect(size.x).toBeGreaterThan(0.7)
    expect(CHRISTMAS_STAR_RADIUS).toBeGreaterThanOrEqual(0.4)
    const glow = star.body.getAttribute('aGlow').array
    expect(Math.min(...glow)).toBeGreaterThan(0.9)
    const gold = new THREE.Color(CHRISTMAS_DECOR_COLORS.star)
    expect(gold.r).toBeGreaterThan(gold.b * 3)
    treeAndGifts.body.computeBoundingBox()
    expect(CHRISTMAS_TREE_TOP_Y).toBeCloseTo(treeAndGifts.body.boundingBox.max.y, 1)
  })

  it('stands the snowman on the ground, about 1.9 model units tall to the hat pompom', () => {
    const { snowman } = getChristmasDecorGeometries()
    snowman.body.computeBoundingBox()
    expect(snowman.body.boundingBox.max.y).toBeGreaterThan(1.8)
    expect(snowman.body.boundingBox.min.y).toBeGreaterThanOrEqual(-0.05)
  })
})
