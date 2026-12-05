import { describe, expect, it } from 'vitest'
import { BOSS_PROCEDURAL_FACE_SPECS, getBossFaceLayout } from './BossProceduralFace.jsx'

// layout.size / layout.recipeSize become shader uniform values. A frozen array there pushes every
// three.js matrix into slow boxed storage on V8 (see src/lib/threeElementsKindGuard.js).
describe('boss face uniform arrays', () => {
  it.each(['B01', 'B02', 'B03', 'B04'])('%s layout arrays are mutable copies with the spec values', (type) => {
    const layout = getBossFaceLayout(type)
    const spec = BOSS_PROCEDURAL_FACE_SPECS[type]
    expect(Object.isFrozen(layout.recipeSize)).toBe(false)
    expect(Object.isFrozen(layout.size)).toBe(false)
    expect(layout.recipeSize).not.toBe(spec.recipeSize)
    expect(layout.recipeSize).toEqual([...spec.recipeSize])
    expect(Object.isFrozen(spec.recipeSize)).toBe(true)
  })
})
