import { describe, expect, it, vi } from 'vitest'
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three'
import { installThreeElementsKindGuard } from './threeElementsKindGuard.js'

const m4 = () => new Matrix4().compose(new Vector3(1.5, -2.25, 3.125), new Quaternion().setFromAxisAngle(new Vector3(0.3, 0.8, 0.52).normalize(), 0.7), new Vector3(1.1, 0.9, 2.3))
const m3 = () => new Matrix3().setFromMatrix4(m4())

describe('three elements-kind guard', () => {
  installThreeElementsKindGuard()

  it('is idempotent', () => {
    expect(installThreeElementsKindGuard()).toBe(false)
  })

  it('setFromMatrixColumn / setFromMatrix3Column return the same columns as three r164', () => {
    const a = m4()
    const b = m3()
    for (let i = 0; i < 4; i++) {
      const e = a.elements
      expect(new Vector3().setFromMatrixColumn(a, i).toArray()).toEqual([e[i * 4], e[i * 4 + 1], e[i * 4 + 2]])
    }
    for (let i = 0; i < 3; i++) {
      const e = b.elements
      expect(new Vector3().setFromMatrix3Column(b, i).toArray()).toEqual([e[i * 3], e[i * 3 + 1], e[i * 3 + 2]])
    }
  })

  it('three helpers built on matrix columns keep their results', () => {
    const a = m4()
    const s = new Vector3().setFromMatrixScale(a)
    expect(s.x).toBeCloseTo(1.1, 9)
    expect(s.y).toBeCloseTo(0.9, 9)
    expect(s.z).toBeCloseTo(2.3, 9)
    const r = new Matrix4().extractRotation(a)
    const q = new Quaternion().setFromRotationMatrix(r)
    const q0 = new Quaternion().setFromAxisAngle(new Vector3(0.3, 0.8, 0.52).normalize(), 0.7)
    expect(Math.abs(q.dot(q0))).toBeCloseTo(1, 9)
  })

  it('clone copies every element and keeps the class', () => {
    const a = m4()
    const b = m3()
    const ca = a.clone()
    const cb = b.clone()
    expect(ca).toBeInstanceOf(Matrix4)
    expect(cb).toBeInstanceOf(Matrix3)
    expect(ca.elements).toEqual(a.elements)
    expect(cb.elements).toEqual(b.elements)
    expect(ca.elements).not.toBe(a.elements)
    expect(cb.elements).not.toBe(b.elements)
  })

  it('matrix elements never pass through the shared fromArray load sites', () => {
    const v = vi.spyOn(Vector3.prototype, 'fromArray')
    const f4 = vi.spyOn(Matrix4.prototype, 'fromArray')
    const f3 = vi.spyOn(Matrix3.prototype, 'fromArray')
    try {
      const a = m4()
      new Vector3().setFromMatrixColumn(a, 1)
      new Vector3().setFromMatrix3Column(m3(), 2)
      new Vector3().setFromMatrixScale(a)
      new Matrix4().extractRotation(a)
      a.clone()
      m3().clone()
      expect(v).not.toHaveBeenCalled()
      expect(f4).not.toHaveBeenCalled()
      expect(f3).not.toHaveBeenCalled()
    } finally {
      v.mockRestore(); f4.mockRestore(); f3.mockRestore()
    }
  })
})
