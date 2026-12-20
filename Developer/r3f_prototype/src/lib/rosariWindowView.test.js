import { describe, expect, it } from 'vitest'
import { describeRosariBedroomParts, ROSARI_SHELF_SLOTS } from './rosariBedroomMesh.js'
import { windowSceneFor } from './rosariRoom.js'
import { SANTA_PASS_DURATION_SEC, SANTA_PASS_PERIOD_SEC, createRosariRoomDecor, createRosariWindowOverlay, formatRosariScore, santaSleighPosition, snowFlakePosition } from './rosariWindowView.js'

describe('record shelf display', () => {
  it('puts one trophy per cleared stage and one miniature per defeated boss on the shelf', () => {
    const count = (records) => describeRosariBedroomParts(records).filter((part) => part.prop === 'shelf').length
    const empty = count(null)
    const one = count({ stagesCleared: [2], bossesDefeated: [] })
    const both = count({ stagesCleared: [2], bossesDefeated: ['B02'] })
    expect(one).toBeGreaterThan(empty)
    expect(both).toBeGreaterThan(one)
    expect(ROSARI_SHELF_SLOTS.map((slot) => slot.bossType)).toEqual(['B01', 'B02', 'B03', 'B04', 'B10', 'B05', 'B11'])
    // trophies sit on the shelf top: nothing reaches the picture above (bottom edge y 1.42)
    const all = describeRosariBedroomParts({ stagesCleared: [1, 2, 3, 4, 5, 6, 7], bossesDefeated: ['B01', 'B02', 'B03', 'B04', 'B10', 'B05', 'B11'] })
    for (const part of all.filter((p) => p.prop === 'shelf')) {
      part.geometry.computeBoundingBox()
      expect(part.position[1] + part.geometry.boundingBox.max.y * part.scale[1]).toBeLessThan(1.42)
    }
  })
})

describe('window view', () => {
  it('formats the best score and moves the sleigh across only part of each pass', () => {
    expect(formatRosariScore(1234567.8)).toBe('1,234,567')
    expect(formatRosariScore(-3)).toBe('0')
    expect(santaSleighPosition(0).x).toBeLessThan(0)
    expect(santaSleighPosition(SANTA_PASS_DURATION_SEC / 2).x).toBeGreaterThan(0)
    expect(santaSleighPosition(SANTA_PASS_DURATION_SEC + 0.5)).toBe(null)
    expect(santaSleighPosition(SANTA_PASS_PERIOD_SEC + 1)).not.toBe(null)
  })

  it('builds the decor as one mesh and repaints only when the scene or the score changes', () => {
    const decor = createRosariRoomDecor()
    const overlay = createRosariWindowOverlay()
    try {
      const day = windowSceneFor(new Date(2027, 5, 1, 12))
      expect(decor.update(day, { bestScore: 10 })).toBe(true)
      expect(decor.update(day, { bestScore: 10 })).toBe(false)
      expect(decor.update(windowSceneFor(new Date(2027, 5, 1, 22)), { bestScore: 10 })).toBe(true)
      expect(decor.update(windowSceneFor(new Date(2027, 5, 1, 22)), { bestScore: 11 })).toBe(true)
      // the bed light is tinted by the sky; sky and score card stay untinted
      const colors = decor.mesh.geometry.attributes.color
      expect(colors.getW(0)).toBe(1)
      expect(colors.getW(8)).toBeLessThan(0.5)
      overlay.setScene(day)
      expect(overlay.mesh.visible).toBe(false)
      overlay.setScene(windowSceneFor(new Date(2026, 11, 1, 12)))
      expect(overlay.mesh.visible).toBe(true)
    } finally { decor.dispose(); overlay.dispose() }
  })

  // AUDIT gap 34 (2026-12-20): snow and sleigh move through shader uniforms 12 times a second; the texture is the
  // one-time sleigh sprite and is never re-uploaded.
  it('animates the snow and sleigh through uniforms without re-uploading a texture', () => {
    const overlay = createRosariWindowOverlay()
    try {
      const winter = windowSceneFor(new Date(2026, 11, 1, 12))
      overlay.setScene(winter)
      const { uniforms } = overlay.mesh.material
      const textureVersion = uniforms.uSprite.value.version
      const t = SANTA_PASS_DURATION_SEC / 2
      expect(overlay.tick(t)).toBe(true)
      expect(overlay.tick(t + 0.01)).toBe(false) // still capped at 12 updates a second
      expect(uniforms.uSnow.value).toBe(winter.snow ? 1 : 0)
      if (winter.snow) {
        const flake = snowFlakePosition(7, t)
        expect(uniforms.uFlakes.value[7].toArray()).toEqual([flake.x, flake.y, flake.r])
      }
      const sleigh = santaSleighPosition(t)
      expect(uniforms.uSleigh.value.toArray()).toEqual(winter.santa ? [sleigh.x, sleigh.y, 1] : [0, 0, 0])
      expect(overlay.tick(t + 1)).toBe(true)
      expect(uniforms.uSprite.value.version).toBe(textureVersion)
      expect(winter.snow || winter.santa).toBe(true)
    } finally { overlay.dispose() }
  })
})
