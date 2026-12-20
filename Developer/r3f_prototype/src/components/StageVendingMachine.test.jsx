import { describe, expect, it } from 'vitest'
import { Matrix4, Euler, Quaternion, Vector3 } from 'three'
import { buildVendingMachineGeometries, getVendingMachineParts } from './StageVendingMachine.jsx'

const matrixOf = (part) => new Matrix4().compose(
  new Vector3(...part.position),
  new Quaternion().setFromEuler(new Euler(...(part.rotation ?? [0, 0, 0]))),
  new Vector3(1, 1, 1),
)

describe('approved vending silhouette geometry', () => {
  it('three colored bottles lie fully in front of glass, without intersection', () => {
    const parts = getVendingMachineParts()
    const glass = parts.find((part) => part.size?.join(',') === '0.52,1.05,0.035')
    const bottles = parts.filter((part) => part.size?.join(',') === '0.11,0.3,0.04')
    expect(bottles).toHaveLength(3)
    const glassFront = new Vector3(0, 0, 0.035 / 2).applyMatrix4(matrixOf(glass)).z
    for (const bottle of bottles) {
      expect(new Vector3(0, 0, -0.04 / 2).applyMatrix4(matrixOf(bottle)).z).toBeGreaterThan(glassFront)
    }
  })
  it('coin disk cylinder axis faces front Z rather than up Y', () => {
    const coin = getVendingMachineParts().find((part) => part.cylinder)
    expect(Math.abs(new Vector3(0, 1, 0).transformDirection(matrixOf(coin)).z)).toBeCloseTo(1)
  })
  // Gap 16 (12-20): toon + outline, merged — one solid and one hull, and sold out keeps the same buffers.
  it('draws as one merged toon solid plus one merged outline hull', () => {
    const { solid, hull } = buildVendingMachineGeometries(false)
    const sold = buildVendingMachineGeometries(true)
    expect(solid.attributes.position.count).toBe(sold.solid.attributes.position.count)
    expect(solid.attributes.bakedEmissive).toBeTruthy()
    expect(hull.attributes.color.itemSize).toBe(4)
    expect(Array.from(solid.attributes.color.array)).not.toEqual(Array.from(sold.solid.attributes.color.array))
  })
})
