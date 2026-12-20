// 외곽선 헐 그리기 상태(규칙 3.9): 진한 헐은 불투명 목록, 옅은·사라지는 헐은 투명 패스. 색·두께는 그대로.
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import {
  createOutlineHullMaterial,
  getCachedOutlineMat,
  getLambertToonGradient,
  isSolidOutlineHull,
  outlineHullOpaqueSort,
  outlineMat,
  setOutlineHullOpacity,
} from './toon.js'

describe('outline hull draw state', () => {
  it('ink hulls are opaque-list, depth-writing, blended like NormalBlending, same colour/opacity/stencil as before', () => {
    const m = outlineMat()
    expect(m.transparent).toBe(false)
    expect(m.depthWrite).toBe(true)
    expect(m.opacity).toBe(0.96)
    expect(m.color.getHex()).toBe(0x050209)
    expect(m.side).toBe(THREE.BackSide)
    expect(m.blending).toBe(THREE.CustomBlending)
    expect([m.blendSrc, m.blendDst, m.blendSrcAlpha, m.blendDstAlpha]).toEqual([THREE.SrcAlphaFactor, THREE.OneMinusSrcAlphaFactor, THREE.OneFactor, THREE.OneMinusSrcAlphaFactor])
    expect([m.stencilWrite, m.stencilRef, m.stencilFunc, m.stencilFuncMask, m.stencilZPass]).toEqual([true, 1, THREE.NotEqualStencilFunc, 63, THREE.KeepStencilOp])
    expect(isSolidOutlineHull(m)).toBe(true)
    expect(isSolidOutlineHull(getCachedOutlineMat())).toBe(true)
  })

  it('faint and fading hulls stay in the transparent pass (old state)', () => {
    for (const m of [outlineMat(0.72), outlineMat(0.25), createOutlineHullMaterial({ opacity: 1, fades: true })]) {
      expect(m.transparent).toBe(true)
      expect(m.depthWrite).toBe(false)
      expect(m.blending).toBe(THREE.NormalBlending)
      expect(isSolidOutlineHull(m)).toBe(false)
    }
    // 사라지는 헐은 Studio가 0.96을 줘도 투명 패스에 남는다.
    const fading = outlineMat(0.72)
    setOutlineHullOpacity(fading, 0.96)
    expect(fading.transparent).toBe(true)
  })

  it('Studio opacity changes move a hull between lists and keep the flag through clone()', () => {
    const m = outlineMat()
    setOutlineHullOpacity(m, 0.5)
    expect([m.transparent, m.depthWrite, isSolidOutlineHull(m)]).toEqual([true, false, false])
    setOutlineHullOpacity(m, 1)
    expect([m.transparent, m.depthWrite, isSolidOutlineHull(m)]).toEqual([false, true, true])
    expect(isSolidOutlineHull(m.clone())).toBe(true)
  })

  it('opaque sort draws every non-hull first, then hulls (three painter order inside each group)', () => {
    const body = (id, renderOrder, z, matId) => ({ id, groupOrder: 0, renderOrder, z, material: { id: matId, userData: {} } })
    const hull = (id, renderOrder, z, matId) => ({ id, groupOrder: 0, renderOrder, z, material: { id: matId, userData: { outlineHull: true } } })
    const items = [hull('h1', 1, 5, 10), body('b2', 6, 1, 3), body('b1', 2, 9, 3), hull('h0', 91, 0, 11), body('b0', 2, 1, 3)]
    expect(items.sort(outlineHullOpaqueSort).map((i) => i.id)).toEqual(['b0', 'b1', 'b2', 'h1', 'h0'])
  })

  it('Lambert ramp reproduces max(dotNL, 0)', () => {
    const t = getLambertToonGradient()
    const N = t.image.width
    const sample = (dotNL) => {
      const u = Math.min(Math.max((dotNL * 0.5 + 0.5) * N - 0.5, 0), N - 1)
      const i = Math.floor(u); const f = u - i
      const a = t.image.data[i]; const b = t.image.data[Math.min(i + 1, N - 1)]
      return (a + (b - a) * f) / 255
    }
    for (const d of [-1, -0.3, 0, 0.25, 0.5, 0.8, 1]) expect(Math.abs(sample(d) - Math.max(d, 0))).toBeLessThan(0.01)
    expect(t.magFilter).toBe(THREE.LinearFilter)
  })
})
