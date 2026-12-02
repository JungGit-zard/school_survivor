import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import {
  CHRISTMAS_DECOR_COLORS,
  CHRISTMAS_STAR_RADIUS,
  CHRISTMAS_TREE_TOP_Y,
  getChristmasDecorGeometries,
  getChristmasStarMaterial,
} from './ChristmasDecor.jsx'

describe('Christmas decor geometry (shared by title and stages)', () => {
  it('builds three merged parts (tree+gifts, star, snowman); tree and snowman are toon body + outline hull', () => {
    const geos = getChristmasDecorGeometries()
    expect(Object.keys(geos)).toEqual(['treeAndGifts', 'star', 'snowman'])
    for (const part of [geos.treeAndGifts, geos.snowman]) {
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

  // 2026-12-02 Terry "트리의 별은 테두리없이 빛난다"
  it('gives the star no outline hull and an unlit glowing gold material (no bloom pass)', () => {
    const { star } = getChristmasDecorGeometries()
    expect(star.outline).toBeNull()
    const mat = getChristmasStarMaterial()
    expect(mat).toBeInstanceOf(THREE.MeshBasicMaterial)
    expect(mat.vertexColors).toBe(true)
    expect(mat.toneMapped).toBe(false)
    expect(mat.fog).toBe(false)
    // 가운데는 거의 흰 금색, 끝은 진한 금색 — 전부 밝은 노랑 계열(파랑이 빨강보다 훨씬 낮다).
    const col = star.body.getAttribute('color').array
    let maxSum = 0
    let minSum = Infinity
    for (let i = 0; i < col.length; i += 3) {
      expect(col[i]).toBeGreaterThan(0.6)
      expect(col[i]).toBeGreaterThan(col[i + 2])
      const sum = col[i] + col[i + 1] + col[i + 2]
      maxSum = Math.max(maxSum, sum)
      minSum = Math.min(minSum, sum)
    }
    expect(maxSum).toBeGreaterThan(minSum + 0.3)
  })

  it('renders the star without an outline mesh and keeps the set at 6 draw calls', () => {
    const src = readFileSync(resolve(__dirname, 'ChristmasDecor.jsx'), 'utf8')
    expect(src).not.toMatch(/DecorPart name="christmas-star"/)
    expect(src).toMatch(/name="christmas-star-body"/)
    expect(src).toMatch(/material=\{getChristmasStarMaterial\(\)\}/)
    // DecorPart(몸+외곽선) 2개 = 4, 별 몸 1, 후광 스프라이트 1 → 6
    expect((src.match(/<DecorPart /g) || []).length).toBe(2)
    expect((src.match(/<sprite /g) || []).length).toBe(1)
    expect(src).not.toMatch(/EffectComposer|UnrealBloom|postprocessing/)
  })
})
