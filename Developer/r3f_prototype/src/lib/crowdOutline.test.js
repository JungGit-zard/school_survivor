import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { createCrowdOutlineMaterial, getHeroSafeOutlineMat, installInstanceOutline, pushOutlineBack } from './crowdOutline.js'

describe('crowd outline', () => {
  it('is pushed back in depth after the projection, so it shows on bodies behind and hides on its own body', () => {
    const geometry = new THREE.BoxGeometry(); const material = createCrowdOutlineMaterial()
    installInstanceOutline(geometry, material, 2)
    expect(Array.from(geometry.attributes.instanceOutlineScale.array)).toEqual([1, 1, 1, 1, 1, 1]) // no size set = the geometry's own hull
    const shader = { vertexShader: THREE.ShaderLib.basic.vertexShader, fragmentShader: THREE.ShaderLib.basic.fragmentShader }
    material.onBeforeCompile(shader)
    expect(shader.vertexShader.indexOf('gl_Position.z = outlineBack.z')).toBeGreaterThan(shader.vertexShader.indexOf('#include <project_vertex>'))
    expect(THREE.ShaderChunk.project_vertex).toContain('vec4 mvPosition') // the name the push reads
    expect(pushOutlineBack('void main() {}')).toBe('void main() {}')
    geometry.dispose(); material.dispose()
  })
  it('never draws over Rosari and leaves the stencil alone', () => {
    const m = createCrowdOutlineMaterial()
    // 진한 헐 = 불투명 목록·깊이 씀(lib/toon.js 규칙 3.9). 그리는 순서는 제품 캔버스 정렬이 몸 뒤로 둔다.
    expect([m.stencilRef, m.stencilFunc, m.stencilZPass, m.depthWrite, m.transparent]).toEqual([3, THREE.NotEqualStencilFunc, THREE.KeepStencilOp, true, false])
    // the classic E07 line: off toon bodies (1) and off Rosari (3), on the floor (0)
    const e07 = getHeroSafeOutlineMat(); const draws = (stencil) => (e07.stencilRef & e07.stencilFuncMask) !== (stencil & e07.stencilFuncMask)
    expect([draws(0), draws(1), draws(3)]).toEqual([true, false, false])
  })
})
